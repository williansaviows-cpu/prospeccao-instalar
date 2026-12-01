//! O motor: junta o banco, o relógio e os encaixes, e guarda as regras que valem para tudo (campos
//! fixos, horário, pausas, parada e volta, chave de parar tudo, avisos e registro).

use crate::acesso::{Acesso, Falha};
use crate::banco;
use crate::erro::{erro, Erro, R};
use crate::ia::Ia;
use crate::segredo::GuardaSegredo;
use crate::tempo::{self, Hora, Relogio};
use rusqlite::{params, Connection, OptionalExtension};
use serde_json::{json, Value};
use std::path::PathBuf;
use std::sync::Arc;

/// Quem pede. Os atos que são só da pessoa (D52, D55) valem só com `Tela`: ligar o envio direto, dar o
/// «ok» (da fila e de mensagem avulsa), voltar depois de parada por limite ou verificação, soltar o
/// «parar tudo», ligar campanha (nova, desligada ou parada), tirar alguém da lista de quem nunca contatar
/// e mudar o número de erro. O programa de linha de comando sempre se apresenta como `Comando`, e não há
/// opção que o mude. Limite declarado (LEIA): quem chama a biblioteca é quem se declara; a garantia é do
/// programa de linha de comando, não de um programa que ligue a biblioteca e diga ser a tela.
#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Chamador {
    Tela,
    Comando,
}

pub const ROTINAS: [&str; 3] = ["montar-fila", "ler-respostas", "enviar"];

/// A chave da configuração onde fica quais rotinas rodam sozinhas enquanto o aplicativo está aberto (nasce vazia: nenhuma
/// roda sozinha até a pessoa ligar a chave dela na tela). Junção 12, passo 7: mora no motor, para o comando desligar.
pub const CHAVE_ROTINAS_SOZINHAS: &str = "tela-rotinas";

/// Campos fixos (garantidos por programa) e o padrão de cada um.
pub const PADRAO_LIMITE_CONVITES: f64 = 15.0;
pub const PADRAO_LIMITE_MENSAGENS: f64 = 40.0;
pub const PADRAO_LIMITE_VISITAS: f64 = 60.0;
pub const PADRAO_PAUSA_MINUTOS: f64 = 5.0;
pub const PADRAO_LIMITE_TROCAS: f64 = 3.0;
pub const PADRAO_HORARIO: (&str, &str, &str) = ("09:00", "18:00", "seg,ter,qua,qui,sex");
/// O prazo curto da pergunta «está respondendo?» do botão da tela (o mesmo que o aplicativo usa hoje, 10 s).
pub const PRAZO_CURTO_DE_RESPONDER_S: u64 = 10;

/// A chave da marca do último «desligar a IA» (junção 11, passo 3).
pub const MARCA_IA_DESLIGADA: &str = "ia-desligada-em";

pub struct Motor {
    pub db: Connection,
    pub relogio: Arc<dyn Relogio>,
    pub acesso: Box<dyn Acesso>,
    pub ia: Option<Box<dyn Ia>>,
    pub segredo: Option<Box<dyn GuardaSegredo>>,
    pub pasta: PathBuf,
    /// Só para o mutante que «zera o limite ao reabrir»: ações feitas por esta instância.
    pub feitas_nesta_instancia: std::cell::Cell<i64>,
    /// Junção 13, passo 2 (D97 (d)): o que a última mudança de campo geral por comando fez, para a resposta do comando.
    pub volta_por_comando: std::cell::RefCell<Option<serde_json::Value>>,
    /// Junção 11, passo 3 (segundo acréscimo (w)): a marca do último «desligar a IA» que esta abertura conhece (a do
    /// banco quando ela abriu ou pôs a IA em uso). Outra abertura que desliga a IA muda a marca do banco; daí em diante
    /// esta abertura não pede nada à IA que tem na memória (`ia_em_uso`).
    pub ia_desligada_vista: std::cell::RefCell<Option<String>>,
}

impl Motor {
    pub fn abrir(
        pasta: PathBuf,
        relogio: Arc<dyn Relogio>,
        acesso: Box<dyn Acesso>,
        ia: Option<Box<dyn Ia>>,
        segredo: Option<Box<dyn GuardaSegredo>>,
    ) -> R<Motor> {
        let db = banco::abrir(&pasta)?;
        let vista = banco::ler_config(&db, MARCA_IA_DESLIGADA)?;
        let m = Motor { db, relogio, acesso, ia, segredo, pasta, feitas_nesta_instancia: std::cell::Cell::new(0), volta_por_comando: std::cell::RefCell::new(None), ia_desligada_vista: std::cell::RefCell::new(vista) };
        // D116, décimo sétimo acréscimo (bn): a sobra do que voltou, de quem saiu antes do conserto, é descartada ao abrir
        m.descartar_sobra_do_que_voltou()?;
        // ordem prospeccao-erros-e-modelo-da-ia@1, passo 2: a pendência de parte da página já gravada sem ação esperando se
        // fecha na primeira abertura (o aviso dela, na primeira leitura dos avisos)
        m.fechar_partes_sem_acao()?;
        // D118, décimo nono acréscimo (bs): quem parou em «erro» no convite a quem já é conexão volta ao passo do convite
        m.devolver_parados_por_ja_conexao()?;
        // D129, vigésimo nono acréscimo (da): quem está em «erro» por falha de ligação antiga volta à fila, uma vez
        m.devolver_parados_por_ligacao()?;
        // D125, vigésimo terceiro acréscimo (ch): quem ficou em «respondeu» só por mensagens anteriores à campanha volta à sequência
        if crate::mutante::ativo("M-CX-16") {
            m.acertar_envios_com_anexo_guardados()?; // mutante: o acerto antes do desfazer
        }
        m.desfazer_respostas_antigas()?;
        // D126, vigésimo quarto acréscimo (cl): depois do desfazer, a mensagem com anexo dada por falha e já guardada acerta a ação
        if !crate::mutante::ativo("M-CX-16") {
            m.acertar_envios_com_anexo_guardados()?;
        }
        // D120, vigésimo acréscimo (bw): a espera de e-mail de um convite de agenda cujo e-mail já se acha deixa de esperar
        m.resolver_esperas_de_email()?;
        Ok(m)
    }

    /// A IA em uso nesta abertura, se nenhuma outra abertura a desligou depois (junção 11, passo 3): todo pedido à IA
    /// passa por aqui. A IA desligada por comando, com o aplicativo aberto, deixa de receber pedidos na hora.
    pub fn ia_em_uso(&self) -> Option<&dyn Ia> {
        let ia = self.ia.as_deref()?;
        if !crate::mutante::ativo("M-J11-04") {
            let agora = banco::ler_config(&self.db, MARCA_IA_DESLIGADA).ok().flatten();
            if agora != *self.ia_desligada_vista.borrow() {
                return None;
            }
        }
        Some(ia)
    }

    /// Põe a IA em uso nesta abertura (a pessoa a escolheu na tela, ou ela é ligada de novo ao abrir) e anota a marca
    /// do último «desligar» que esta abertura conhece.
    pub fn por_ia(&mut self, ia: Box<dyn Ia>) {
        self.ia = Some(ia);
        *self.ia_desligada_vista.borrow_mut() = banco::ler_config(&self.db, MARCA_IA_DESLIGADA).ok().flatten();
    }

    pub fn agora(&self) -> Hora {
        self.relogio.agora()
    }

    // ---------- configuração ----------
    pub fn cfg(&self, k: &str) -> R<Option<String>> {
        banco::ler_config(&self.db, k)
    }
    pub fn definir(&self, k: &str, v: &str) -> R<()> {
        banco::gravar_config(&self.db, k, v)
    }
    pub fn num(&self, k: &str, padrao: f64) -> f64 {
        self.cfg(k).ok().flatten().and_then(|v| v.parse().ok()).unwrap_or(padrao)
    }
    pub fn item_ligado(&self, item: &str) -> bool {
        !matches!(self.cfg(&format!("desligado:{item}")), Ok(Some(_)))
    }
    /// Os atos que são só da pessoa (D52): por comando, recusa sem mudar nada e registra a recusa.
    pub fn exigir_tela(&self, quem: Chamador, ato: &str, mutante_que_aceita: &str, campanha: Option<i64>) -> R<()> {
        if quem == Chamador::Tela || crate::mutante::ativo(mutante_que_aceita) {
            return Ok(());
        }
        self.registrar("recusa", campanha, None, json!({"pedido": ato, "por": "comando", "motivo": "ato só da pessoa, na tela"}))?;
        erro(format!("«{ato}» é ato só da pessoa, na tela; por comando é recusado e nada mudou"))
    }

    pub fn mudar_item(&self, item: &str, ligado: bool, quem: Chamador) -> R<()> {
        if let Some(c) = item.strip_prefix("modo-envio:") {
            let id = self.campanha_id(c)?;
            return if ligado { self.ligar_envio_direto(id, quem) } else { self.desligar_envio_direto(id) };
        }
        if let Some(c) = item.strip_prefix("campanha:") {
            let id = self.campanha_id(c)?;
            return self.ligar_campanha(id, ligado, quem);
        }
        if let Some(r) = item.strip_prefix("rotina:") {
            return self.ligar_rotina_por(r, ligado, quem);
        }
        // junção 14, passo 4 (C60-03; oitavo acréscimo (am)): a chave de rodar sozinha de cada rotina também é um item;
        // ligar por comando é recusado, desligar vale, pela mesma função da tela
        if let Some(r) = item.strip_prefix("rotina-sozinha:") {
            return self.definir_rotina_sozinha(r, ligado, quem);
        }
        if let Some(r) = item.strip_prefix("regra:") {
            let id: i64 = r.parse().map_err(|_| Erro(format!("regra «{r}»: use o número")))?;
            let n = self.db.execute("UPDATE regras SET ligada = ?1 WHERE id = ?2", params![ligado as i64, id])?;
            if n == 0 {
                return erro(format!("regra {id} não existe"));
            }
            self.registrar("item", None, None, json!({"item": item, "ligado": ligado}))?;
            // junção 13, passo 2 (D97 (a)): ligar e desligar uma regra de texto mudam o que a IA escreve
            if crate::mutante::ativo("M-J13-06") || (crate::mutante::ativo("M-J13-10") && !ligado) {
                return Ok(());
            }
            return self.campo_geral_mudado(crate::campanhas::CAMPO_REGRAS, quem);
        }
        let fixos = ["limite-convites", "limite-mensagens", "limite-visitas", "horario", "pausa", "periodo-volta",
                     "limite-trocas", "assuntos-humano", "sugestao-fora", "nunca-contatar", "erro-maximo", "primeira-mensagem"];
        if !fixos.contains(&item) {
            return erro(format!("item «{item}» não existe; veja «itens listar»"));
        }
        if item == "sugestao-fora" {
            self.definir("sugestao-fora", if ligado { "1" } else { "0" })?;
        } else if ligado {
            banco::apagar_config(&self.db, &format!("desligado:{item}"))?;
        } else {
            self.definir(&format!("desligado:{item}"), "1")?;
        }
        self.registrar("item", None, None, json!({"item": item, "ligado": ligado}))?;
        // junção 13, passo 2 (D97 (a)): os assuntos que passam à pessoa vão a todo pedido à IA
        if item == "assuntos-humano" {
            self.campo_geral_mudado(crate::campanhas::CAMPO_ASSUNTOS, quem)?;
        }
        Ok(())
    }

    /// O caminho da primeira mensagem a quem ainda não tem conversa: «pagina-nova» ou «bolha», escolhido
    /// por `config definir primeira-mensagem <caminho>`; com o item desligado (ou sem escolha), `None` = o
    /// padrão do acesso (na extensão, a página de mensagem nova).
    pub fn primeira_mensagem(&self) -> R<Option<String>> {
        if !self.item_ligado("primeira-mensagem") {
            return Ok(None);
        }
        self.cfg("primeira-mensagem")
    }

    pub fn sugestao_fora(&self) -> bool {
        matches!(self.cfg("sugestao-fora"), Ok(Some(v)) if v == "1")
    }

    pub fn limite_trocas(&self) -> i64 {
        if crate::mutante::ativo("M-C46-02") {
            return 3;
        }
        self.num("limite-trocas", PADRAO_LIMITE_TROCAS) as i64
    }

    pub fn assuntos_humano(&self) -> Vec<String> {
        if !self.item_ligado("assuntos-humano") {
            return vec![];
        }
        self.cfg("assuntos-humano")
            .ok()
            .flatten()
            .and_then(|v| serde_json::from_str::<Vec<String>>(&v).ok())
            .unwrap_or_default()
    }

    pub fn regras_livres(&self) -> R<Vec<String>> {
        let mut st = self.db.prepare("SELECT texto FROM regras WHERE ligada = 1 ORDER BY id")?;
        let v = st.query_map([], |r| r.get::<_, String>(0))?.collect::<Result<Vec<_>, _>>()?;
        Ok(v)
    }

    /// Tipo de conta do LinkedIn (D61): grátis ou premium, com ou sem Sales Navigator. Fica guardado e
    /// escolhe o limite por dia configurado para aquele tipo (`limite-convites@premium`, por exemplo); sem
    /// limite configurado para o tipo, vale o limite geral da pessoa e, sem ele, o padrão do programa.
    /// Nenhum número por tipo de conta vem do programa (pergunta P23 aberta).
    pub fn tipo_conta(&self) -> String {
        self.cfg("tipo-conta").ok().flatten().unwrap_or_else(|| "gratis".into())
    }

    pub fn limite_do_dia(&self, item: &str, padrao: f64) -> f64 {
        let por_tipo = format!("{item}@{}", self.tipo_conta());
        match self.cfg(&por_tipo).ok().flatten().and_then(|v| v.parse::<f64>().ok()) {
            Some(n) => n,
            None => self.num(item, padrao),
        }
    }

    pub fn conta(&self) -> String {
        self.cfg("conta").ok().flatten().unwrap_or_default()
    }

    // ---------- registro, registro legível e avisos ----------
    pub fn registrar(&self, tipo: &str, campanha: Option<i64>, contato: Option<i64>, detalhe: Value) -> R<()> {
        self.db.execute(
            "INSERT INTO registro (hora, tipo, campanha, contato, detalhe) VALUES (?1, ?2, ?3, ?4, ?5)",
            params![tempo::iso(&self.agora()), tipo, campanha, contato, detalhe.to_string()],
        )?;
        Ok(())
    }

    /// Registro legível do que acontece nas conversas (item 59): um arquivo de texto na pasta de dados,
    /// uma linha por acontecimento, que outro programa lê com o aplicativo fechado. O sistema não precisa
    /// dele para funcionar: se a escrita falhar, segue.
    pub fn legivel(&self, quem: &str, o_que: &str) {
        use std::io::Write;
        if crate::mutante::ativo("M-C59-01") {
            return;
        }
        let linha = format!("{} · {} · {}\n", tempo::iso(&self.agora()), quem, o_que.replace('\n', " "));
        if let Ok(mut f) = std::fs::OpenOptions::new().create(true).append(true).open(self.pasta.join("registro-das-conversas.txt")) {
            let _ = f.write_all(linha.as_bytes());
        }
    }

    /// Avisos só quando pedem uma ação (item 44): verificação, limite, resposta esperando a pessoa e erro
    /// acima do número dela. Um aviso aberto por assunto: repetir não cria outro.
    pub fn avisar(&self, tipo: &str, acao: &str, campanha: Option<i64>, contato: Option<i64>) -> R<()> {
        let aberto: Option<i64> = self
            .db
            .query_row(
                "SELECT id FROM avisos WHERE tipo = ?1 AND resolvido = 0 AND campanha IS ?2 AND contato IS ?3",
                params![tipo, campanha, contato],
                |r| r.get(0),
            )
            .optional()?;
        if aberto.is_some() {
            return Ok(());
        }
        self.db.execute(
            "INSERT INTO avisos (tipo, acao_pedida, campanha, contato, hora) VALUES (?1, ?2, ?3, ?4, ?5)",
            params![tipo, acao, campanha, contato, tempo::iso(&self.agora())],
        )?;
        self.registrar("aviso", campanha, contato, json!({"tipo": tipo, "acao": acao}))
    }

    /// Os avisos abertos, o mais recente primeiro (ordem prospeccao-desenho-telas-nomes-e-textos@2, passo 1). Antes de
    /// ler, fecha os que o sistema vê que a causa passou (`fechar_avisos_que_passaram`). Cada aviso vem também em partes
    /// (`partes`: `aconteceu` e `fazer`, cada uma uma lista de frases), com o lugar onde se resolve (`onde`) e se ele se
    /// fecha sozinho (`fecha_sozinho`). Mutantes: M-DT-02 (a ordem de antes), M-DT-03 (nenhum se fecha sozinho), M-DT-04
    /// (sem as partes).
    pub fn avisos_abertos(&self) -> R<Vec<Value>> {
        if !crate::mutante::ativo("M-DT-03") {
            self.fechar_avisos_que_passaram()?;
        }
        let ordem = if crate::mutante::ativo("M-DT-02") { "id" } else { "hora DESC, id DESC" };
        let mut st = self.db.prepare(&format!("SELECT id, tipo, acao_pedida, campanha, contato, hora FROM avisos WHERE resolvido = 0 ORDER BY {ordem}"))?;
        let v = st
            .query_map([], |r| {
                Ok(json!({"id": r.get::<_, i64>(0)?, "tipo": r.get::<_, String>(1)?, "acao": r.get::<_, String>(2)?,
                          "campanha": r.get::<_, Option<i64>>(3)?, "contato": r.get::<_, Option<i64>>(4)?, "hora": r.get::<_, String>(5)?}))
            })?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(v
            .into_iter()
            .map(|mut a| {
                let tipo = a["tipo"].as_str().unwrap_or("").to_string();
                let f = fecho_do_aviso(&tipo);
                if !crate::mutante::ativo("M-DT-04") {
                    let (aconteceu, fazer) = partes_do_aviso(a["acao"].as_str().unwrap_or(""));
                    a["partes"] = json!({"aconteceu": aconteceu, "fazer": fazer});
                }
                a["onde"] = json!(f.map(|x| x.onde));
                a["fecha_sozinho"] = json!(f.map(|x| x.sinal.is_some()).unwrap_or(false));
                a
            })
            .collect())
    }

    /// Fecha cada aviso aberto cuja causa o sistema vê que passou, pelo sinal do tipo dele (`FECHO_DOS_AVISOS`), e grava
    /// a linha `aviso-fechado` no registro com o sinal. Nada aqui muda o que abre um aviso. Devolve quantos fechou.
    pub fn fechar_avisos_que_passaram(&self) -> R<i64> {
        // ordem prospeccao-erros-e-modelo-da-ia@1, passo 2: antes, a pendência da parte da página sem ação esperando se fecha
        self.fechar_partes_sem_acao()?;
        let abertos: Vec<(i64, String, Option<i64>, Option<i64>, String)> = {
            let mut st = self.db.prepare("SELECT id, tipo, campanha, contato, hora FROM avisos WHERE resolvido = 0 ORDER BY id")?;
            let v = st.query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)))?.collect::<Result<Vec<_>, _>>()?;
            v
        };
        let mut n = 0;
        for (id, tipo, camp, contato, hora) in abertos {
            let Some(f) = fecho_do_aviso(&tipo) else { continue };
            let Some(sinal) = f.sinal else { continue };
            if self.causa_do_aviso_passou(&tipo, camp, contato, &hora)? {
                self.db.execute("UPDATE avisos SET resolvido = 1 WHERE id = ?1", params![id])?;
                self.registrar("aviso-fechado", camp, contato, json!({"tipo": tipo, "sinal": sinal}))?;
                n += 1;
            }
        }
        Ok(n)
    }

    /// O sinal de cada tipo que se fecha sozinho, lido do estado de agora.
    fn causa_do_aviso_passou(&self, tipo: &str, camp: Option<i64>, contato: Option<i64>, hora: &str) -> R<bool> {
        let existe = |sql: &str, p: &[&dyn rusqlite::ToSql]| -> R<bool> { Ok(self.db.query_row(sql, p, |_| Ok(())).optional()?.is_some()) };
        Ok(match tipo {
            "verificacao" | "limite" => self.cfg("parada")?.is_none(),
            "erro" => match (camp, self.cfg("erro-maximo")?.and_then(|v| v.parse::<f64>().ok())) {
                (_, None) => true,
                (None, _) => false,
                (Some(c), Some(max)) => {
                    let (erros, total) = self.taxa_da_campanha(c)?;
                    total == 0 || 100.0 * erros as f64 / total as f64 <= max
                }
            },
            "sem-nome" | "revisao" | "ligacao" | "aviso-nao-reconhecido" | "recusa-da-pagina" | "anexo-tirado" | "nota-longa" | "texto-fixo" => match contato {
                None => false,
                Some(p) => !existe(
                    &format!("SELECT 1 FROM acoes WHERE contato = ?1 AND campanha IS ?2 AND estado IN {}", crate::contatos::ESTADOS_DO_QUE_VOLTOU),
                    &[&p, &camp],
                )?,
            },
            "convite-barrado" => match contato {
                None => false,
                // mutante M-DT-09 (ordem prospeccao-desenho-cortes-e-funcao@1, passo 6): fecha sem esperar a data
                Some(p) => crate::mutante::ativo("M-DT-09") || self.convite_livre_em(p)?.map(|l| l <= self.agora()).unwrap_or(true),
            },
            "resposta" => match contato {
                None => false,
                Some(p) => !existe("SELECT 1 FROM conversas WHERE contato = ?1 AND estado = 'esperando-pessoa'", &[&p])?,
            },
            "conversa-nao-achada" => match contato {
                None => false,
                Some(p) => existe("SELECT 1 FROM contatos WHERE id = ?1 AND conversa_id IS NOT NULL", &[&p])?,
            },
            "convite-sumido" => match (camp, contato) {
                (Some(c), Some(p)) => !existe("SELECT 1 FROM membros WHERE campanha = ?1 AND contato = ?2 AND estado = 'pausado'", &[&c, &p])?,
                _ => false,
            },
            "regra-nova" => self.regras_aprendidas()?.iter().all(|g| g["esperando"].is_null()),
            // ordem prospeccao-erros-e-modelo-da-ia@1, passo 2: sem nenhuma parte pendente; ou, no aviso de uma pessoa, sem
            // ação dela nessa campanha esperando por parte pendente (a pendência que segue por outra pessoa não o prende)
            "campo-nao-achado" => {
                let nenhuma = !existe("SELECT 1 FROM config WHERE chave LIKE 'conserto-pendente@%'", &[])?;
                nenhuma
                    || match contato {
                        None => false,
                        Some(p) => !crate::regras::CAMPOS.iter().map(|x| x.0).try_fold(false, |achou, c| -> R<bool> {
                            Ok(achou
                                || (self.cfg(&format!("conserto-pendente@{c}"))?.is_some()
                                    && self.acoes_que_esperam_a_parte(c)?.iter().any(|(_, k, q)| *q == p && *k == camp)))
                        })?,
                    }
            }
            "caixa-sales" => self.cfg("caixa-sales-falhas-seguidas")?.and_then(|x| x.parse::<i64>().ok()).unwrap_or(0) < 3,
            crate::agenda::TIPO_DO_AVISO_DA_AUTORIZACAO => self.listar_agendas()?.iter().all(|x| x["autorizacao_vencida"] != true),
            "agenda" => {
                // a linha do registro que o próprio aviso gravou (a mais nova do tipo, até a hora dele); a leitura que conta
                // é uma que veio DEPOIS dela e é a última tentativa de ler (com o relógio parado, a hora sozinha não diz a ordem)
                let do_aviso: i64 = self
                    .db
                    .query_row(
                        "SELECT COALESCE(MAX(seq), 0) FROM registro WHERE tipo = 'aviso' AND hora <= ?1 AND detalhe LIKE '%\"tipo\":\"agenda\"%'",
                        params![hora],
                        |r| r.get(0),
                    )?;
                let ultima: Option<(String, i64)> = self
                    .db
                    .query_row("SELECT tipo, seq FROM registro WHERE tipo IN ('agenda-leitura', 'agenda-falha') ORDER BY seq DESC LIMIT 1", [], |r| Ok((r.get(0)?, r.get(1)?)))
                    .optional()?;
                matches!(ultima, Some((t, s)) if t == "agenda-leitura" && s > do_aviso)
            }
            _ => false,
        })
    }

    pub fn resolver_aviso(&self, id: i64) -> R<()> {
        self.db.execute("UPDATE avisos SET resolvido = 1 WHERE id = ?1", params![id])?;
        Ok(())
    }

    // ---------- horário, parada, pausa ----------
    pub fn horario(&self) -> (u32, u32, Vec<String>) {
        let ini = self.cfg("horario-inicio").ok().flatten().unwrap_or(PADRAO_HORARIO.0.into());
        let fim = self.cfg("horario-fim").ok().flatten().unwrap_or(PADRAO_HORARIO.1.into());
        let dias = if crate::mutante::ativo("M-J12-18") { PADRAO_HORARIO.2.into() } else { self.cfg("horario-dias").ok().flatten().unwrap_or(PADRAO_HORARIO.2.into()) };
        (
            tempo::ler_hhmm(&ini).unwrap_or(540),
            tempo::ler_hhmm(&fim).unwrap_or(1080),
            dias.split(',').map(|s| s.trim().to_string()).filter(|s| !s.is_empty()).collect(),
        )
    }

    pub fn dentro_do_horario(&self, h: &Hora) -> bool {
        if !self.item_ligado("horario") {
            return true;
        }
        let (ini, fim, dias) = self.horario();
        let m = tempo::minuto_do_dia(h);
        let dia_ok = crate::mutante::ativo("M-C25-02b") || dias.iter().any(|d| d == tempo::dia_da_semana(h));
        dia_ok && m >= ini && m < fim
    }

    /// Parada por aviso de limite ou por pedido de verificação (item 25, D32). Devolve verdadeiro se o
    /// motor está parado agora; a volta pelo período cadastrado acontece aqui.
    pub fn parado(&self, agora: &Hora) -> R<bool> {
        let Some(p) = self.cfg("parada")? else { return Ok(false) };
        let v: Value = serde_json::from_str(&p)?;
        let volta = v.get("volta_em").and_then(|x| x.as_str()).map(tempo::ler).transpose()?;
        let desde = tempo::ler(v["desde"].as_str().unwrap_or(""))?;
        let volta = if crate::mutante::ativo("M-C25-04b") && volta.is_none() {
            Some(desde + chrono::Duration::days(1))
        } else {
            volta
        };
        if let Some(vt) = volta {
            if *agora >= vt {
                banco::apagar_config(&self.db, "parada")?;
                self.registrar("volta", None, None, json!({"como": "periodo", "motivo": v["motivo"]}))?;
                return Ok(false);
            }
        }
        Ok(true)
    }

    pub fn parar_por(&self, motivo: &str, agora: &Hora) -> R<()> {
        let volta_em = if self.item_ligado("periodo-volta") {
            match (self.cfg("periodo-numero")?, self.cfg("periodo-unidade")?) {
                (Some(n), Some(u)) => {
                    let n: i64 = n.parse().unwrap_or(0);
                    let em_dias = (u == "dia" || u == "dias") ^ crate::mutante::ativo("M-C25-08") ^ crate::mutante::ativo("M-C25-09");
                    let d = if crate::mutante::ativo("M-C25-08b") {
                        None
                    } else if em_dias {
                        Some(chrono::Duration::days(n))
                    } else {
                        Some(chrono::Duration::hours(n))
                    };
                    d.map(|d| tempo::iso(&(*agora + d)))
                }
                _ => None,
            }
        } else {
            None
        };
        self.definir("parada", &json!({"motivo": motivo, "desde": tempo::iso(agora), "volta_em": volta_em}).to_string())?;
        self.registrar("parada", None, None, json!({"motivo": motivo, "volta_em": volta_em}))?;
        if crate::mutante::ativo("M-C44-01") && motivo == "verificacao" {
            return Ok(()); // mutante: verificação registrada sem aviso
        }
        let acao = if motivo == "verificacao" {
            "O LinkedIn pediu verificação. Resolva a verificação no Chrome e mande o sistema voltar (ou espere o período de volta cadastrado)."
        } else {
            "O LinkedIn avisou limite. O sistema parou; mande voltar quando quiser (ou espere o período de volta cadastrado)."
        };
        self.avisar(motivo, acao, None, None)
    }

    /// O gesto da pessoa: voltar depois da parada (D32). Só na tela (D52).
    pub fn voltar(&self, quem: Chamador) -> R<()> {
        self.exigir_tela(quem, "voltar depois da parada", "M-C72-03", None)?;
        if crate::mutante::ativo("M-C25-07") {
            return Ok(());
        }
        if self.cfg("parada")?.is_some() {
            banco::apagar_config(&self.db, "parada")?;
            self.registrar("volta", None, None, json!({"como": "gesto da pessoa"}))?;
            self.db.execute("UPDATE avisos SET resolvido = 1 WHERE tipo IN ('limite', 'verificacao') AND resolvido = 0", [])?;
        }
        Ok(())
    }

    /// Acionar a chave de parar tudo: a tela e o comando podem. Soltar: só a pessoa, na tela (D52).
    pub fn parar_tudo(&self, parar: bool, quem: Chamador) -> R<()> {
        if !parar {
            self.exigir_tela(quem, "soltar o parar tudo", "M-C72-04", None)?;
        }
        self.definir("parar-tudo", if parar { "1" } else { "0" })?;
        self.registrar("parar-tudo", None, None, json!({"parado": parar}))
    }

    pub fn tudo_parado(&self) -> bool {
        matches!(self.cfg("parar-tudo"), Ok(Some(v)) if v == "1")
    }

    pub fn rotina_ligada(&self, r: &str) -> bool {
        self.db.query_row("SELECT ligada FROM rotinas WHERE nome = ?1", params![r], |x| x.get::<_, i64>(0)).map(|v| v == 1).unwrap_or(false)
    }

    /// Ligar ou desligar uma rotina, dito quem pede (junção 14, passo 3; oitavo acréscimo (am), D55 «por comando só se
    /// desliga»): ligar é só da pessoa, na tela, e por comando é recusado sem mudar nada; desligar, a tela e o comando
    /// podem. Mandar a rotina rodar uma vez por comando (`rotina montar-fila`, `rotina enviar`) não passa por aqui.
    pub fn ligar_rotina_por(&self, r: &str, ligada: bool, quem: Chamador) -> R<()> {
        if !ROTINAS.contains(&r) {
            return erro(format!("rotina «{r}» não existe; são: {}", ROTINAS.join(", ")));
        }
        if ligada {
            self.exigir_tela(quem, "ligar uma rotina", "M-J14-01", None)
                .map_err(|x| Erro(format!("{}. Por comando, a rotina se desliga ou se manda rodar uma vez.", x.0)))?;
        }
        self.ligar_rotina(r, ligada)
    }

    /// Ligar ou desligar uma rotina, sem perguntar quem pede: é o caminho da tela (e do ensaio, como a pessoa). O
    /// comando passa por `ligar_rotina_por`.
    pub fn ligar_rotina(&self, r: &str, ligada: bool) -> R<()> {
        if !ROTINAS.contains(&r) {
            return erro(format!("rotina «{r}» não existe; são: {}", ROTINAS.join(", ")));
        }
        if crate::mutante::ativo("M-C60-01") && !ligada {
            for x in ROTINAS {
                self.db.execute("UPDATE rotinas SET ligada = 0 WHERE nome = ?1", params![x])?;
            }
        }
        self.db.execute("UPDATE rotinas SET ligada = ?1 WHERE nome = ?2", params![ligada as i64, r])?;
        self.registrar("rotina", None, None, json!({"rotina": r, "ligada": ligada}))
    }

    /// Quais rotinas a pessoa ligou para rodar sozinhas enquanto o aplicativo está aberto (a chave «Rodar sozinha» de
    /// Regras › Rotinas, guardada em `CHAVE_ROTINAS_SOZINHAS`). Junção 12, passo 7: a tela e o comando leem por aqui.
    pub fn rotinas_sozinhas(&self) -> serde_json::Map<String, Value> {
        self.cfg(CHAVE_ROTINAS_SOZINHAS).ok().flatten().and_then(|t| serde_json::from_str::<Value>(&t).ok()).and_then(|v| v.as_object().cloned()).unwrap_or_default()
    }

    /// A rotina `r` roda sozinha?
    pub fn rotina_roda_sozinha(&self, r: &str) -> R<bool> {
        if !ROTINAS.contains(&r) {
            return erro(format!("rotina «{r}» não existe; são: {}", ROTINAS.join(", ")));
        }
        Ok(self.rotinas_sozinhas().get(r).and_then(|x| x.as_bool()).unwrap_or(false))
    }

    /// A chave «Rodar sozinha» de uma rotina (junção 12, passo 7; terceiro acréscimo (ac)): ligar é só da pessoa, na tela
    /// (por comando é recusado e nada muda), e também deixa a rotina ligada no motor; desligar, a tela e o comando podem,
    /// e só para de rodar sozinha (a rotina ainda roda quando mandada). O aplicativo aberto lê a chave a cada rodada.
    pub fn definir_rotina_sozinha(&self, r: &str, ligada: bool, quem: Chamador) -> R<()> {
        if !ROTINAS.contains(&r) {
            return erro(format!("rotina «{r}» não existe; são: {}", ROTINAS.join(", ")));
        }
        if ligada {
            self.exigir_tela(quem, "ligar uma rotina para rodar sozinha", "M-J12-16", None)?;
        }
        if !ligada && crate::mutante::ativo("M-J12-17") {
            return Ok(()); // mutante: desligar não vale (a rotina continua rodando sozinha)
        }
        let mut v = self.rotinas_sozinhas();
        v.insert(r.to_string(), json!(ligada));
        self.definir(CHAVE_ROTINAS_SOZINHAS, &Value::Object(v).to_string())?;
        if ligada {
            self.ligar_rotina(r, true)?;
        }
        self.registrar("rotina", None, None, json!({"rotina": r, "sozinha": ligada, "por": if quem == Chamador::Tela { "tela" } else { "comando" }}))
    }

    /// Pode fazer algo que o canal registra (visita, convite, mensagem, abrir conversa)? Devolve o motivo
    /// quando não pode.
    pub fn motivo_para_nao_agir(&self, agora: &Hora) -> R<Option<String>> {
        if self.tudo_parado() {
            return Ok(Some("chave de parar tudo".into()));
        }
        if self.parado(agora)? {
            return Ok(Some("parado por aviso do canal".into()));
        }
        if !crate::mutante::ativo("M-C25-02") && !self.dentro_do_horario(agora) {
            return Ok(Some("fora do horário de trabalho".into()));
        }
        if !crate::mutante::ativo("M-C25-06") {
            if let Some(p) = self.cfg("proxima-acao-em")? {
                if *agora < tempo::ler(&p)? {
                    return Ok(Some("pausa entre ações".into()));
                }
            }
        }
        Ok(None)
    }

    /// Depois de cada ação no canal, a pausa da pessoa, com variação (D41). A pausa que a pessoa digita
    /// é o intervalo mínimo: o sistema varia só para cima (de 100% a 160% dela) e nunca age mais rápido
    /// do que ela mandou (D44); nunca menos de 61 segundos.
    pub fn depois_de_agir(&self, agora: &Hora) -> R<()> {
        self.feitas_nesta_instancia.set(self.feitas_nesta_instancia.get() + 1);
        let pausa_min = if self.item_ligado("pausa") && !crate::mutante::ativo("M-C25-03b") {
            self.num("pausa-minutos", PADRAO_PAUSA_MINUTOS)
        } else {
            PADRAO_PAUSA_MINUTOS
        };
        let fator = if crate::mutante::ativo("M-C25-03") {
            1.0
        } else if crate::mutante::ativo("M-D44") {
            0.6 + 0.8 * self.sorteio()? // mutante: a pausa como centro (age mais rápido que a pessoa)
        } else {
            1.0 + 0.6 * self.sorteio()?
        };
        let segundos = ((pausa_min * 60.0 * fator) as i64).max(61);
        let prox = *agora + chrono::Duration::seconds(segundos);
        self.definir("proxima-acao-em", &tempo::iso(&prox))
    }

    /// Número entre 0 e 1, de um gerador guardado no banco (xorshift), para a variação da pausa.
    fn sorteio(&self) -> R<f64> {
        let mut s: u64 = self.cfg("sorteio")?.and_then(|v| v.parse().ok()).unwrap_or_else(|| {
            let t = self.agora().timestamp() as u64;
            t.wrapping_mul(0x9E3779B97F4A7C15) | 1
        });
        s ^= s << 13;
        s ^= s >> 7;
        s ^= s << 17;
        self.definir("sorteio", &s.to_string())?;
        Ok((s >> 11) as f64 / (1u64 << 53) as f64)
    }

    /// O que fazer quando o canal recusa: limite e verificação param o motor e chamam a pessoa.
    pub fn tratar_falha(&self, f: &Falha, agora: &Hora) -> R<()> {
        match f {
            Falha::Verificacao if !crate::mutante::ativo("M-C25-05") => self.parar_por("verificacao", agora),
            Falha::Limite if !crate::mutante::ativo("M-C25-04") => self.parar_por("limite", agora),
            _ => Ok(()),
        }
    }

    // ---------- a lista de itens (tudo o que a tela mostra ou muda, item 31) ----------
    pub fn itens(&self) -> R<Vec<Value>> {
        let mut v = Vec::new();
        let mut st = self.db.prepare("SELECT id, nome, ligada, modo FROM campanhas ORDER BY id")?;
        let camps = st
            .query_map([], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?, r.get::<_, i64>(2)?, r.get::<_, String>(3)?)))?
            .collect::<Result<Vec<_>, _>>()?;
        for (id, nome, ligada, modo) in camps {
            v.push(json!({"tipo": "campanha", "id": format!("campanha:{nome}"), "ligado": ligada == 1, "valor": id}));
            v.push(json!({"tipo": "modo-envio", "id": format!("modo-envio:{nome}"), "ligado": modo == "direto", "valor": modo}));
        }
        let mut st = self.db.prepare("SELECT id, texto, ligada FROM regras ORDER BY id")?;
        for r in st.query_map([], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?, r.get::<_, i64>(2)?)))? {
            let (id, texto, ligada) = r?;
            v.push(json!({"tipo": "regra", "id": format!("regra:{id}"), "ligado": ligada == 1, "valor": texto}));
        }
        let (ini, fim, dias) = self.horario();
        let fixos: Vec<(&str, Value)> = vec![
            ("limite-convites", json!(self.num("limite-convites", PADRAO_LIMITE_CONVITES))),
            ("limite-mensagens", json!(self.num("limite-mensagens", PADRAO_LIMITE_MENSAGENS))),
            ("limite-visitas", json!(self.num("limite-visitas", PADRAO_LIMITE_VISITAS))),
            ("horario", json!({"inicio": format!("{:02}:{:02}", ini / 60, ini % 60), "fim": format!("{:02}:{:02}", fim / 60, fim % 60), "dias": dias})),
            ("pausa", json!(self.num("pausa-minutos", PADRAO_PAUSA_MINUTOS))),
            ("periodo-volta", json!({"numero": self.cfg("periodo-numero")?, "unidade": self.cfg("periodo-unidade")?})),
            ("limite-trocas", json!(self.num("limite-trocas", PADRAO_LIMITE_TROCAS))),
            ("primeira-mensagem", json!(self.cfg("primeira-mensagem")?.unwrap_or_else(|| "pagina-nova".into()))),
            ("assuntos-humano", json!(self.cfg("assuntos-humano")?.and_then(|x| serde_json::from_str::<Value>(&x).ok()).unwrap_or(json!([])))),
            ("nunca-contatar", json!(self.db.query_row("SELECT COUNT(*) FROM nunca_contatar", [], |r| r.get::<_, i64>(0))?)),
            ("erro-maximo", json!(self.cfg("erro-maximo")?)),
            ("tipo-conta", json!(self.tipo_conta())),
            // junção 9, passo 13: o intervalo das rotinas (minutos), o adiamento sem data (dias) e quantos acontecimentos
            // o Registro mostra
            ("rotinas-intervalo", json!(self.cfg("rotinas-intervalo")?.and_then(|t| t.parse::<i64>().ok()).unwrap_or(1))),
            ("adiamento-dias", json!(self.dias_de_adiamento())),
            ("registro-quantos", json!(self.cfg("registro-quantos")?.and_then(|t| t.parse::<i64>().ok()).unwrap_or(120))),
        ];
        for (k, val) in fixos {
            let mut it = json!({"tipo": k, "id": k, "ligado": self.item_ligado(k), "valor": val});
            // junção 9, passo 2: o limite que vale hoje (o do tipo de conta em uso, ou o geral) e o de cada tipo
            let padrao = match k {
                "limite-convites" => Some(PADRAO_LIMITE_CONVITES),
                "limite-mensagens" => Some(PADRAO_LIMITE_MENSAGENS),
                "limite-visitas" => Some(PADRAO_LIMITE_VISITAS),
                _ => None,
            };
            if let Some(p) = padrao {
                it["limite"] = self.limite_que_vale(k, p);
            }
            v.push(it);
        }
        v.push(json!({"tipo": "sugestao-fora", "id": "sugestao-fora", "ligado": self.sugestao_fora(), "valor": null}));
        for r in ROTINAS {
            v.push(json!({"tipo": "rotina", "id": format!("rotina:{r}"), "ligado": self.rotina_ligada(r), "valor": null}));
            v.push(json!({"tipo": "rotina-sozinha", "id": format!("rotina-sozinha:{r}"), "ligado": self.rotina_roda_sozinha(r).unwrap_or(false), "valor": null}));
        }
        v.push(json!({"tipo": "parar-tudo", "id": "parar-tudo", "ligado": self.tudo_parado(), "valor": null}));
        Ok(v)
    }

    pub fn campanha_id(&self, nome_ou_id: &str) -> R<i64> {
        if let Ok(id) = nome_ou_id.parse::<i64>() {
            if self.db.query_row("SELECT 1 FROM campanhas WHERE id = ?1", params![id], |_| Ok(())).optional()?.is_some() {
                return Ok(id);
            }
        }
        self.db
            .query_row("SELECT id FROM campanhas WHERE nome = ?1", params![nome_ou_id], |r| r.get(0))
            .optional()?
            .ok_or_else(|| Erro(format!("campanha «{nome_ou_id}» não existe")))
    }

    pub fn contato_id(&self, chave_ou_endereco: &str) -> R<i64> {
        let chave = crate::acesso::chave_do_perfil(chave_ou_endereco).unwrap_or_else(|| chave_ou_endereco.trim().to_lowercase());
        self.db
            .query_row("SELECT id FROM contatos WHERE chave = ?1", params![chave], |r| r.get(0))
            .optional()?
            .ok_or_else(|| Erro(format!("contato «{chave_ou_endereco}» não existe")))
    }

    pub fn chave_do_contato(&self, id: i64) -> R<String> {
        Ok(self.db.query_row("SELECT chave FROM contatos WHERE id = ?1", params![id], |r| r.get(0))?)
    }

    /// Pergunta ao acesso ligado, pela operação com nome próprio, se ele está respondendo (junção 4). Nunca
    /// falha: `{respondendo: true, tipo, versao?}` ou `{respondendo: false, tipo, falha: <tipo_da_falha>, motivo}`.
    pub fn acesso_esta_respondendo(&self) -> serde_json::Value {
        self.resposta_de_responder(self.acesso.esta_respondendo())
    }

    /// A mesma pergunta com prazo (acabamento da agenda): sem resposta em `segundos`, `{respondendo: false, falha:
    /// «nao_carregou», motivo}`; a resposta traz `prazo_s`. O prazo vai ao acesso (`esta_respondendo_em`).
    pub fn acesso_esta_respondendo_em(&self, segundos: u64) -> serde_json::Value {
        let segundos = segundos.clamp(1, 120);
        let r = if crate::mutante::ativo("M-AA-R1") {
            self.acesso.esta_respondendo() // mutante: o prazo curto ignorado (a pergunta espera o prazo longo)
        } else {
            self.acesso.esta_respondendo_em(std::time::Duration::from_secs(segundos))
        };
        let mut v = self.resposta_de_responder(r);
        v["prazo_s"] = json!(segundos);
        v
    }

    /// A pergunta com o prazo curto do botão da tela (`PRAZO_CURTO_DE_RESPONDER_S`, 10 s).
    pub fn acesso_esta_respondendo_curto(&self) -> serde_json::Value {
        self.acesso_esta_respondendo_em(PRAZO_CURTO_DE_RESPONDER_S)
    }

    fn resposta_de_responder(&self, r: crate::acesso::RA<serde_json::Value>) -> serde_json::Value {
        let tipo = self.acesso.tipo();
        match r {
            Ok(v) if v.get("respondendo").and_then(|x| x.as_bool()) == Some(true) => {
                let mut r = json!({"respondendo": true, "tipo": tipo});
                if let Some(ver) = v.get("versao") {
                    r["versao"] = ver.clone();
                }
                r
            }
            Ok(v) => json!({"respondendo": false, "tipo": tipo, "falha": "recusa", "motivo": format!("resposta sem «respondendo»: {v}")}),
            Err(_) if crate::mutante::ativo("M-J28") => json!({"respondendo": true, "tipo": tipo}), // mutante: disse que responde sem resposta
            Err(f) => {
                let motivo = match &f {
                    crate::acesso::Falha::Recusa(t) | crate::acesso::Falha::Rede(t) | crate::acesso::Falha::NaoCarregou(t) | crate::acesso::Falha::NaoAchei(t) => t.clone(),
                    outra => format!("{outra:?}"),
                };
                json!({"respondendo": false, "tipo": tipo, "falha": crate::acesso::tipo_da_falha(&f), "motivo": motivo})
            }
        }
    }

    pub fn nome_do_contato(&self, id: i64) -> R<String> {
        Ok(self.db.query_row("SELECT nome FROM contatos WHERE id = ?1", params![id], |r| r.get(0))?)
    }

    /// Guarda o segredo pelo encaixe (nunca em arquivo). O banco guarda só o nome.
    pub fn gravar_segredo(&self, nome: &str, valor: &str) -> R<()> {
        let g = self.segredo.as_ref().ok_or_else(|| Erro("nenhuma guarda de segredo ligada".into()))?;
        g.gravar(nome, valor)?;
        if crate::mutante::ativo("M-C55-01") {
            // mutante: a configuração gravada num arquivo de texto com a chave
            let _ = std::fs::write(self.pasta.join("configuracao-da-ia.txt"), format!("{nome}={valor}\n"));
        }
        self.registrar("segredo", None, None, json!({"nome": nome, "guarda": g.tipo()}))
    }
}

/// Como cada tipo de aviso se fecha e onde ele se resolve (ordem prospeccao-desenho-telas-nomes-e-textos@2, passo 1).
/// `sinal`: o que o sistema vê no estado de agora quando a causa passou (o aviso se fecha sozinho na próxima leitura);
/// `None`: o sistema não vê a causa passar, e `por_que_nao` diz por quê (a pessoa dispensa o aviso). `onde`: o lugar da
/// tela em que se resolve (a tela traduz o nome do lugar).
pub struct FechoDoAviso {
    pub tipo: &'static str,
    pub sinal: Option<&'static str>,
    pub por_que_nao: Option<&'static str>,
    pub onde: &'static str,
}

pub const FECHO_DOS_AVISOS: &[FechoDoAviso] = &[
    FechoDoAviso { tipo: "verificacao", sinal: Some("a parada acabou (a pessoa mandou voltar ou o período de volta passou)"), por_que_nao: None, onde: "parada" },
    FechoDoAviso { tipo: "limite", sinal: Some("a parada acabou (a pessoa mandou voltar ou o período de volta passou)"), por_que_nao: None, onde: "parada" },
    FechoDoAviso { tipo: "erro", sinal: Some("a taxa de erro da IA na campanha ficou no número da pessoa ou abaixo, ou o número foi tirado"), por_que_nao: None, onde: "campanha" },
    FechoDoAviso { tipo: "sem-nome", sinal: Some("nenhuma ação dessa pessoa nessa campanha espera mais a pessoa (saiu de «Voltou para você»)"), por_que_nao: None, onde: "fila-voltou" },
    FechoDoAviso { tipo: "revisao", sinal: Some("nenhuma ação dessa pessoa nessa campanha espera mais a pessoa (saiu de «Voltou para você»)"), por_que_nao: None, onde: "fila-voltou" },
    FechoDoAviso { tipo: "ligacao", sinal: Some("nenhuma ação dessa pessoa nessa campanha espera mais a pessoa (saiu de «Voltou para você»)"), por_que_nao: None, onde: "fila-voltou" },
    FechoDoAviso { tipo: "aviso-nao-reconhecido", sinal: Some("nenhuma ação dessa pessoa nessa campanha espera mais a pessoa (saiu de «Voltou para você»)"), por_que_nao: None, onde: "fila-voltou" },
    FechoDoAviso { tipo: "recusa-da-pagina", sinal: Some("nenhuma ação dessa pessoa nessa campanha espera mais a pessoa (saiu de «Voltou para você»)"), por_que_nao: None, onde: "fila-voltou" },
    FechoDoAviso { tipo: "anexo-tirado", sinal: Some("nenhuma ação dessa pessoa nessa campanha espera mais a pessoa (saiu de «Voltou para você»)"), por_que_nao: None, onde: "fila-voltou" },
    FechoDoAviso { tipo: "nota-longa", sinal: Some("nenhuma ação dessa pessoa nessa campanha espera mais a pessoa (saiu de «Voltou para você»)"), por_que_nao: None, onde: "fila-voltou" },
    FechoDoAviso { tipo: "texto-fixo", sinal: Some("nenhum texto fixo dessa pessoa nessa campanha está mais barrado"), por_que_nao: None, onde: "fila-sair" },
    FechoDoAviso { tipo: "convite-barrado", sinal: Some("chegou a data em que o LinkedIn deixa convidar de novo"), por_que_nao: None, onde: "fila-sair" },
    FechoDoAviso { tipo: "resposta", sinal: Some("nenhuma conversa dessa pessoa espera mais a pessoa"), por_que_nao: None, onde: "conversas" },
    FechoDoAviso { tipo: "conversa-nao-achada", sinal: Some("a conversa da pessoa foi achada e ligada a ela"), por_que_nao: None, onde: "conversas" },
    FechoDoAviso { tipo: "convite-sumido", sinal: Some("a pessoa não está mais parada na campanha (a pessoa disse o que fazer)"), por_que_nao: None, onde: "campanha-pessoas" },
    FechoDoAviso { tipo: "regra-nova", sinal: Some("nenhuma regra aprendida espera mais a aprovação"), por_que_nao: None, onde: "regras-aprendidas" },
    FechoDoAviso { tipo: "campo-nao-achado", sinal: Some(crate::regras::SINAL_SEM_ACAO_ESPERANDO), por_que_nao: None, onde: "regras-aprendidas" },
    FechoDoAviso { tipo: "caixa-sales", sinal: Some("a caixa do Sales Navigator voltou a ser lida (menos de 3 falhas seguidas)"), por_que_nao: None, onde: "regras-acesso" },
    FechoDoAviso { tipo: "agenda-autorizacao-vencida", sinal: Some("nenhuma agenda tem mais a autorização vencida"), por_que_nao: None, onde: "regras-agenda" },
    FechoDoAviso { tipo: "agenda", sinal: Some("a última tentativa de ler a agenda, depois do aviso, deu certo"), por_que_nao: None, onde: "regras-agenda" },
    FechoDoAviso { tipo: "convite-agenda", sinal: None, por_que_nao: Some("o que falta é marcar à mão, fora do sistema, e o sistema não vê o compromisso marcado à mão"), onde: "fila-agenda" },
    FechoDoAviso { tipo: "horario-guardado", sinal: None, por_que_nao: Some("o aviso conta um fato que já aconteceu (o horário voltou a ser proposto); não há causa que passe"), onde: "conversas" },
    FechoDoAviso { tipo: "campo-geral-por-comando", sinal: None, por_que_nao: Some("o aviso conta uma mudança feita por comando; não há causa que passe, só a pessoa saber"), onde: "regras" },
];

/// O fecho de um tipo de aviso (`None` para tipo que a tabela não conhece: a pessoa dispensa).
pub fn fecho_do_aviso(tipo: &str) -> Option<&'static FechoDoAviso> {
    if crate::mutante::ativo("M-DT-05") && tipo == "convite-agenda" {
        return Some(&FECHO_DOS_AVISOS[0]); // mutante: fecha sozinho um tipo em que o sistema não vê a causa passar
    }
    FECHO_DOS_AVISOS.iter().find(|f| f.tipo == tipo)
}

/// Os verbos com que as frases dos avisos do motor dizem o que a pessoa faz (a forma de mando, no começo da frase).
const VERBOS_DE_FAZER: &[&str] = &[
    "resolva", "mande", "revise", "ajuste", "encurte", "escolha", "responda", "diga", "marque", "confira", "toque", "veja", "visite", "troque", "indique", "aprove",
    "ligue", "desligue", "abra", "espere", "você pode",
];

/// O texto do aviso em partes (passo 1): as frases do que aconteceu e as do que a pessoa faz. Corta em frases no ponto
/// final seguido de espaço e no ponto e vírgula, e também nos dois pontos quando o que vem depois é uma frase de fazer;
/// nada dentro de «…» é cortado. Uma frase vai para `fazer` quando começa por um verbo de fazer, ou pela palavra «Em»
/// seguida, na mesma frase, de um verbo de fazer («Em Regras › «Agenda», toque em…»). Nenhuma palavra é trocada.
pub fn partes_do_aviso(texto: &str) -> (Vec<String>, Vec<String>) {
    let mut frases: Vec<String> = Vec::new();
    let mut atual = String::new();
    let mut dentro = 0i32;
    let cs: Vec<char> = texto.chars().collect();
    let mut i = 0;
    while i < cs.len() {
        let c = cs[i];
        atual.push(c);
        match c {
            '«' => dentro += 1,
            '»' => dentro = (dentro - 1).max(0),
            _ => {}
        }
        let seguinte_espaco = cs.get(i + 1).map(|x| *x == ' ').unwrap_or(true);
        if dentro == 0 && seguinte_espaco && (c == '.' || c == ';' || c == '?' || c == '!') {
            frases.push(atual.trim().trim_end_matches(';').trim().to_string());
            atual.clear();
        } else if dentro == 0 && c == ':' && seguinte_espaco {
            let resto: String = cs[i + 1..].iter().collect();
            if comeca_por_fazer(resto.trim_start()) {
                frases.push(atual.trim().trim_end_matches(':').trim().to_string());
                atual.clear();
            }
        }
        i += 1;
    }
    if !atual.trim().is_empty() {
        frases.push(atual.trim().to_string());
    }
    let frases: Vec<String> = frases.into_iter().filter(|f| !f.is_empty()).map(|f| maiuscula_e_ponto(&f)).collect();
    let mut aconteceu = Vec::new();
    let mut fazer = Vec::new();
    for f in frases {
        if comeca_por_fazer(&f) {
            fazer.push(f);
        } else {
            aconteceu.push(f);
        }
    }
    if aconteceu.is_empty() && !fazer.is_empty() {
        aconteceu.push(fazer.remove(0));
    }
    (aconteceu, fazer)
}

fn comeca_por_fazer(f: &str) -> bool {
    let baixa = f.to_lowercase();
    let primeira = |v: &str| baixa.starts_with(v) && baixa[v.len()..].chars().next().map(|c| !c.is_alphanumeric()).unwrap_or(true);
    if VERBOS_DE_FAZER.iter().any(|v| primeira(v)) {
        return true;
    }
    if baixa.starts_with("em ") {
        let palavras: Vec<&str> = baixa.split(|c: char| !c.is_alphanumeric() && c != 'ê' && c != 'ç').collect();
        return palavras.iter().any(|p| VERBOS_DE_FAZER.contains(p));
    }
    false
}

fn maiuscula_e_ponto(f: &str) -> String {
    let mut cs = f.chars();
    let mut s = match cs.next() {
        Some(c) => c.to_uppercase().collect::<String>() + cs.as_str(),
        None => String::new(),
    };
    if !s.ends_with('.') && !s.ends_with('?') && !s.ends_with('!') && !s.ends_with('»') {
        s.push('.');
    }
    s
}
