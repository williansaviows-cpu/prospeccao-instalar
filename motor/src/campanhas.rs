//! Campanhas em passos (item 20), modo por campanha (item 23), envio direto só pela tela e só com a
//! taxa de erro medida dentro do número do dono (itens 32 e 50), números por campanha (item 27) e a
//! exportação em planilha (item 28).

use crate::erro::{erro, Erro, R};
use crate::motor::{Chamador, Motor};
use crate::tempo;
use rusqlite::{params, OptionalExtension};
use serde_json::{json, Value};

#[derive(Debug, Clone, PartialEq)]
pub struct Passo {
    /// «visitar», «convite», «mensagem» ou «acompanhamento».
    pub tipo: String,
    /// Convite: nota fixa digitada pela pessoa (sem nota quando vazia e `nota_ia` falso).
    pub nota: Option<String>,
    /// Convite: nota escrita pela IA.
    pub nota_ia: bool,
    /// Dias de espera depois do passo anterior (ou do aceite, quando o anterior é o convite).
    pub dias: i64,
    /// Anexo disponível (pelo nome) que vai junto da mensagem (em qualquer passo de mensagem; C20-10).
    pub anexo: Option<String>,
    /// Mensagem ou acompanhamento: texto fixo digitado por quem monta, que sai como foi digitado (C20-09).
    pub texto: Option<String>,
    /// Mensagem ou acompanhamento: instrução para a IA, que vai no pedido, fora do conteúdo (C20-09).
    pub instrucao: Option<String>,
}

impl Passo {
    pub fn de_json(v: &Value) -> R<Passo> {
        let tipo = v.get("tipo").and_then(|x| x.as_str()).ok_or_else(|| Erro("passo sem «tipo»".into()))?.to_string();
        if !["visitar", "convite", "mensagem", "acompanhamento"].contains(&tipo.as_str()) {
            return erro(format!("passo «{tipo}»: use visitar, convite, mensagem ou acompanhamento"));
        }
        let txt = |k: &str| v.get(k).and_then(|x| x.as_str()).filter(|s| !s.trim().is_empty()).map(String::from);
        let (texto, mut instrucao) = (txt("texto"), txt("instrucao"));
        // D147 (ordem prospeccao-textos-padrao@1): a instrução inicial é só da tela; passo criado por comando ou pela criação automática
        // sem instrução continua sem ela, e a instrução gravada é a que veio, igual ou não à inicial (só os defeitos plantados M-PD-03 e M-PD-04)
        if crate::mutante::ativo("M-PD-03") && instrucao.is_none() && texto.is_none() && tipo == "mensagem" {
            instrucao = Some(crate::campanha::INSTRUCAO_INICIAL_DO_PASSO_DE_MENSAGEM.to_string()); // mutante: o passo sem instrução ganha a inicial
        }
        if crate::mutante::ativo("M-PD-04") && instrucao.as_deref() == Some(crate::campanha::INSTRUCAO_INICIAL_DO_PASSO_DE_MENSAGEM) {
            instrucao = None; // mutante: a instrução gravada igual à inicial some
        }
        if texto.is_some() && instrucao.is_some() {
            return erro("Num passo, escolha texto fixo ou instrução para a IA, não os dois.");
        }
        if (texto.is_some() || instrucao.is_some()) && tipo != "mensagem" && tipo != "acompanhamento" {
            return erro(format!("passo «{tipo}»: texto fixo ou instrução só em mensagem ou acompanhamento (o convite usa «nota»)"));
        }
        Ok(Passo {
            tipo,
            nota: txt("nota"),
            nota_ia: v.get("nota_ia").and_then(|x| x.as_bool()).unwrap_or(false),
            dias: {
                // junção 9, passo 9 (achado E20): a espera do passo é inteira e não negativa
                let d = v.get("dias").and_then(|x| x.as_i64()).unwrap_or(0);
                if !(0..=365).contains(&d) && !crate::mutante::ativo("M-J9-09b") {
                    return erro("A espera do passo é um número inteiro de dias, de 0 a 365.");
                }
                d
            },
            anexo: v.get("anexo").and_then(|x| x.as_str()).filter(|s| !s.trim().is_empty()).map(String::from),
            texto,
            instrucao,
        })
    }
    pub fn json(&self) -> Value {
        json!({"tipo": self.tipo, "nota": self.nota, "nota_ia": self.nota_ia, "dias": self.dias, "anexo": self.anexo,
               "texto": self.texto, "instrucao": self.instrucao})
    }
    /// O passo é escrito pela IA (conta para a taxa de erro da campanha, D40)?
    pub fn escrito_pela_ia(&self) -> bool {
        ((self.tipo == "mensagem" || self.tipo == "acompanhamento") && self.texto.is_none()) || self.nota_ia
    }
}

/// Os quatro tipos de conta (D61).
pub const TIPOS_DE_CONTA: [&str; 4] = ["gratis", "gratis-sales-navigator", "premium", "premium-sales-navigator"];

pub fn ler_passos(texto: &str) -> R<Vec<Passo>> {
    let v: Value = serde_json::from_str(texto)?;
    let a = v.as_array().ok_or_else(|| Erro("passos: use uma lista JSON".into()))?;
    if a.is_empty() {
        return erro("A campanha precisa de ao menos um passo.");
    }
    a.iter().map(Passo::de_json).collect()
}

impl Motor {
    /// Cria a campanha no papel da tela (ligada). Por comando, `criar_campanha_por` com `Comando`: nasce
    /// desligada, porque ligar campanha é sempre na tela (D55).
    pub fn criar_campanha(&self, nome: &str, passos: &[Passo]) -> R<i64> {
        self.criar_campanha_por(nome, passos, Chamador::Tela)
    }

    /// Cria a campanha. Toda campanha nasce no modo com aprovação; o envio direto só se liga pela tela.
    /// Criada por comando, nasce desligada (D55: ligar campanha nova é só na tela).
    pub fn criar_campanha_por(&self, nome: &str, passos: &[Passo], quem: Chamador) -> R<i64> {
        self.criar_campanha_dentro(nome, passos, quem == Chamador::Tela || crate::mutante::ativo("M-C72-05"), quem)
    }

    /// Cria a campanha, ligada ou não, e guarda no registro quem a criou (junção 13, passo 3: a lista do que foi mudado
    /// por comando começa na criação por comando).
    pub(crate) fn criar_campanha_dentro(&self, nome: &str, passos: &[Passo], ligada: bool, quem: Chamador) -> R<i64> {
        if nome.trim().is_empty() {
            return erro("Dê um nome à campanha.");
        }
        if passos.is_empty() {
            return erro("A campanha precisa de ao menos um passo.");
        }
        for p in passos {
            if let Some(a) = &p.anexo {
                self.anexo_disponivel(a)?;
            }
        }
        let pj = Value::Array(passos.iter().map(|p| p.json()).collect()).to_string();
        self.db.execute(
            "INSERT INTO campanhas (nome, ligada, modo, passos_json, criada_em) VALUES (?1, ?2, 'aprovacao', ?3, ?4)",
            params![nome.trim(), ligada as i64, pj, tempo::iso(&self.agora())],
        )?;
        let id = self.db.last_insert_rowid();
        self.registrar("campanha", Some(id), None, json!({"criada": nome, "passos": passos.len(), "por": crate::campanha::por(quem)}))?;
        Ok(id)
    }

    pub fn passos(&self, campanha: i64) -> R<Vec<Passo>> {
        let pj: String = self.db.query_row("SELECT passos_json FROM campanhas WHERE id = ?1", params![campanha], |r| r.get(0))?;
        ler_passos(&pj)
    }

    /// Põe o contato na campanha. Por padrão, quem está ativo noutra campanha não entra (D57): devolve
    /// falso, e `em_outra_campanha` diz em qual está. A inclusão à força, um a um, é `incluir_a_forca`.
    pub fn incluir_na_campanha(&self, campanha: i64, contato: i64) -> R<bool> {
        if !crate::mutante::ativo("M-C19-09") && self.em_outra_campanha(campanha, contato)?.is_some() {
            return Ok(false);
        }
        self.incluir_sem_conferir(campanha, contato)
    }

    /// A campanha ativa em que o contato já está, fora `campanha` (D57). «Ativo»: membro que não concluiu
    /// os passos nem parou por erro (quando deixa de estar ativo é a pergunta P21, aberta).
    pub fn em_outra_campanha(&self, campanha: i64, contato: i64) -> R<Option<String>> {
        // junção 5 (item 87): o contato de teste nunca entra em campanha, salvo a de teste (o motivo vai no lugar)
        if let Some(m) = self.motivo_do_contato_de_teste(campanha, contato)? {
            return Ok(Some(m));
        }
        Ok(self
            .db
            .query_row(
                "SELECT k.nome FROM membros m JOIN campanhas k ON k.id = m.campanha WHERE m.contato = ?1 AND m.campanha <> ?2
                 AND m.estado NOT IN ('concluido', 'erro', 'sem-aceite', 'encerrado') ORDER BY m.campanha LIMIT 1",
                params![contato, campanha],
                |r| r.get(0),
            )
            .optional()?)
    }

    /// Inclusão à força de um contato que está ativo noutra campanha (D57): um a um, e só pela pessoa,
    /// na tela (por comando, a pergunta P22 está aberta; o motor fica do lado que não manda mais).
    pub fn incluir_a_forca(&self, campanha: i64, contato: i64, quem: Chamador) -> R<bool> {
        self.exigir_tela(quem, "incluir à força em segunda campanha", "", Some(campanha))?;
        let r = self.incluir_sem_conferir(campanha, contato)?;
        self.registrar("inclusao-a-forca", Some(campanha), Some(contato), json!({"outra": self.em_outra_campanha(campanha, contato)?}))?;
        Ok(r)
    }

    fn incluir_sem_conferir(&self, campanha: i64, contato: i64) -> R<bool> {
        if let Some(m) = self.motivo_do_contato_de_teste(campanha, contato)? {
            self.registrar("fora-de-campanha", Some(campanha), Some(contato), json!({"motivo": m}))?;
            return Ok(false);
        }
        let agora = tempo::iso(&self.agora());
        let n = self.db.execute(
            "INSERT OR IGNORE INTO membros (campanha, contato, etapa, pronto_em, estado) VALUES (?1, ?2, 0, ?3, 'ativo')",
            params![campanha, contato, agora],
        )?;
        Ok(n == 1)
    }

    /// Desligar (ou parar pela chave da campanha, item 49): a tela e o comando podem. Ligar, seja campanha
    /// nova, desligada ou parada: só a pessoa, na tela (D55).
    pub fn ligar_campanha(&self, campanha: i64, ligada: bool, quem: Chamador) -> R<()> {
        if crate::mutante::ativo("M-C72-T") && quem == Chamador::Comando {
            return erro("(mutante) todo comando do agente recusado");
        }
        if ligada {
            let aceita_aprovacao = crate::mutante::ativo("M-C72-05b") && self.modo(campanha)? != "direto";
            if !aceita_aprovacao {
                self.exigir_tela(quem, "ligar campanha", "M-C72-05", Some(campanha))?;
            }
            let arquivada: Option<String> = self.db.query_row("SELECT arquivada_em FROM campanhas WHERE id = ?1", params![campanha], |r| r.get(0)).optional()?.flatten();
            if arquivada.is_some() {
                return erro("Essa campanha está arquivada: tire-a do arquivo antes de ligar.");
            }
            // D64: campanha sem objetivo não liga; P44: campanha com convite não liga sem a escolha para quem não aceita
            if let Some(motivo) = self.motivo_para_nao_ligar(campanha)? {
                self.registrar("recusa", Some(campanha), None, json!({"pedido": "ligar campanha", "motivo": motivo}))?;
                return erro(motivo);
            }
            self.definir(&format!("objetivo-conferido@{campanha}"), "1")?;
        }
        if crate::mutante::ativo("M-C26-02") && !ligada {
            self.db.execute("UPDATE campanhas SET ligada = 0", [])?;
        }
        self.db.execute("UPDATE campanhas SET ligada = ?1 WHERE id = ?2", params![ligada as i64, campanha])?;
        self.registrar("campanha", Some(campanha), None, json!({"ligada": ligada}))
    }

    pub fn campanha_ligada(&self, campanha: i64) -> R<bool> {
        Ok(self.db.query_row("SELECT ligada FROM campanhas WHERE id = ?1", params![campanha], |r| r.get::<_, i64>(0))? == 1)
    }

    pub fn modo(&self, campanha: i64) -> R<String> {
        if crate::mutante::ativo("M-C23-01") {
            // Mutante: modo guardado para a instalação inteira (vale o da campanha mais nova).
            return Ok(self.db.query_row("SELECT modo FROM campanhas ORDER BY id DESC LIMIT 1", [], |r| r.get(0))?);
        }
        Ok(self.db.query_row("SELECT modo FROM campanhas WHERE id = ?1", params![campanha], |r| r.get(0))?)
    }

    /// Junção 12, passo 1 (D93): por comando não se muda campanha em envio direto, ligada ou desligada (D93 (a) e (b)).
    /// Vale para todo comando que muda a própria campanha (os campos de `editar_campanha`, a regra dos horários e o
    /// compromisso da campanha); incluir, tirar, pôr de volta e tirar anexo ficam de fora. A tela muda como antes (D93 (e));
    /// no modo com aprovação o comando muda (D93 (f)). A recusa fica no registro.
    pub fn exigir_campanha_mudavel_por(&self, campanha: i64, quem: Chamador, pedido: &str) -> R<()> {
        if crate::mutante::ativo("M-J12-01") {
            return Ok(()); // mutante: o comando muda a campanha em envio direto (o achado E37)
        }
        let barra = if crate::mutante::ativo("M-J12-04") { true } else { quem == Chamador::Comando };
        if !barra || self.modo(campanha)? != "direto" {
            return Ok(());
        }
        if crate::mutante::ativo("M-J12-02") && !self.campanha_ligada(campanha)? {
            return Ok(()); // mutante: a recusa só com a campanha ligada
        }
        let nome: String = self.db.query_row("SELECT nome FROM campanhas WHERE id = ?1", params![campanha], |r| r.get(0))?;
        self.registrar("recusa", Some(campanha), None, json!({"pedido": pedido, "por": "comando", "motivo": "campanha em envio direto"}))?;
        erro(recusa_envio_direto(&nome))
    }

    /// Ligar o envio direto: só a pessoa, na tela (item 32), e só com a taxa de erro medida para a IA
    /// configurada dentro do número que o dono definiu (item 50).
    pub fn ligar_envio_direto(&self, campanha: i64, quem: Chamador) -> R<()> {
        if quem != Chamador::Tela && !crate::mutante::ativo("M-C32-02") {
            self.registrar("recusa", Some(campanha), None, json!({"pedido": "ligar envio direto", "por": "comando"}))?;
            return erro("o envio direto só se liga pela pessoa, na tela; por comando, nunca");
        }
        if !crate::mutante::ativo("M-C50-01") {
            let maximo = if crate::mutante::ativo("M-C50-02") {
                Some(5.0)
            } else if crate::mutante::ativo("M-C50-03") {
                Some(15.0) // mutante: um segundo número, o que libera, fixo num campo à parte
            } else {
                self.cfg("erro-maximo")?.and_then(|v| v.parse::<f64>().ok())
            };
            let Some(maximo) = maximo else {
                return erro(if crate::mutante::ativo("M-J7-02c") { "o dono ainda não definiu o número de erro que libera o envio direto" } else { "ainda não há número de erro escolhido para liberar o envio direto" });
            };
            let ia = self.ia_em_uso().map(|i| i.identidade()).unwrap_or_default();
            let taxa: Option<(i64, i64)> = self
                .db
                .query_row("SELECT erros, total FROM taxas WHERE ia = ?1 ORDER BY id DESC LIMIT 1", params![ia], |r| Ok((r.get(0)?, r.get(1)?)))
                .optional()?;
            let Some((erros, total)) = taxa else {
                return erro("A taxa de erro da IA em uso ainda não foi medida, e o envio direto só liga com ela medida.");
            };
            let pct = 100.0 * erros as f64 / total.max(1) as f64;
            // mutante M-J11-06 (C50-05): a chave que olha só a taxa das mensagens da campanha
            if pct > maximo && !crate::mutante::ativo("M-J11-06") {
                return erro(format!("A taxa medida da IA em uso ({}%, {erros} de {total}) está acima do seu número de erro ({}%): o envio direto não liga.", format!("{pct:.1}").replace('.', ","), maximo.to_string().replace('.', ",")));
            }
            // D56: o mesmo número decide o aviso e a ligação; a taxa da própria campanha também conta
            let (ec, tc) = self.taxa_da_campanha(campanha)?;
            if crate::mutante::ativo("M-J11-07") {
                // mutante (C50-05): a chave que exige mensagens já escritas na campanha
                let escritas: i64 = self.db.query_row("SELECT COUNT(*) FROM ia_escritas WHERE campanha = ?1", params![campanha], |r| r.get(0))?;
                if escritas == 0 {
                    return erro("(mutante) a campanha ainda não tem mensagens escritas");
                }
            }
            // mutante M-J11-05 (C50-05): a chave que olha só a medida pela tela
            if tc > 0 && 100.0 * ec as f64 / tc as f64 > maximo && !crate::mutante::ativo("M-J11-05") {
                return erro(format!("A IA errou em {ec} de {tc} mensagens desta campanha, acima do seu número de erro ({}%): o envio direto não liga.", maximo.to_string().replace('.', ",")));
            }
        }
        if crate::mutante::ativo("M-C32-03") {
            self.db.execute("UPDATE campanhas SET modo = 'direto'", [])?;
        }
        self.db.execute("UPDATE campanhas SET modo = 'direto' WHERE id = ?1", params![campanha])?;
        self.registrar("modo", Some(campanha), None, json!({"modo": "direto", "por": "tela"}))
    }

    /// Desligar o envio direto: a tela e o comando podem (item 32; D93 (d): passar para o modo com aprovação é um desligar).
    pub fn desligar_envio_direto(&self, campanha: i64) -> R<()> {
        if crate::mutante::ativo("M-C32-01") {
            return erro("(mutante) desligar só pela tela");
        }
        self.db.execute("UPDATE campanhas SET modo = 'aprovacao' WHERE id = ?1", params![campanha])?;
        self.registrar("modo", Some(campanha), None, json!({"modo": "aprovacao"}))
    }

    /// Grava a taxa de erro medida (C69-01) para a IA configurada: erros sobre o total de linhas. Ato só da pessoa, na
    /// tela, e só pela medição (`medicao.rs`, `gravar_medicao`): por comando é recusado, para um agente não destravar o
    /// envio direto gravando uma taxa qualquer (nota do gerente à D89 (a)).
    pub fn gravar_taxa(&self, erros: i64, total: i64, quem: Chamador) -> R<f64> {
        self.exigir_tela(quem, "gravar a taxa de erro da IA", "M-J9-01", None)?;
        if total <= 0 || erros < 0 || erros > total {
            return erro("taxa: use erros entre 0 e o total, e total maior que zero");
        }
        let ia = self.ia_em_uso().map(|i| i.identidade()).unwrap_or_default();
        self.db.execute("INSERT INTO taxas (ia, erros, total, hora) VALUES (?1, ?2, ?3, ?4)", params![ia, erros, total, tempo::iso(&self.agora())])?;
        let pct = 100.0 * erros as f64 / total as f64;
        self.registrar("taxa", None, None, json!({"erros": erros, "total": total, "porcento": pct}))?;
        Ok(pct)
    }

    pub fn listar_campanhas(&self) -> R<Vec<Value>> {
        let mut st = self.db.prepare("SELECT id, nome, ligada, modo, passos_json, arquivada_em FROM campanhas ORDER BY id")?;
        let mut v = st
            .query_map([], |r| {
                Ok(json!({"id": r.get::<_, i64>(0)?, "nome": r.get::<_, String>(1)?, "ligada": r.get::<_, i64>(2)? == 1,
                          "modo": r.get::<_, String>(3)?, "passos": serde_json::from_str::<Value>(&r.get::<_, String>(4)?).unwrap_or(json!([])),
                          "arquivada_em": r.get::<_, Option<String>>(5)?}))
            })?
            .collect::<Result<Vec<_>, _>>()?;
        for c in v.iter_mut() {
            let id = c["id"].as_i64().unwrap_or(0);
            c["ja_agiu"] = json!(self.campanha_ja_agiu(id)?);
        }
        Ok(v)
    }

    /// Faz tudo ou nada (junção 9, passo 6; achado E19): se `f` falha no meio, nada do que ele mudou fica no banco,
    /// nem a linha de registro do que ele tinha começado.
    pub fn tudo_ou_nada<T>(&self, f: impl FnOnce(&Motor) -> R<T>) -> R<T> {
        self.db.execute_batch("SAVEPOINT tudo_ou_nada")?;
        match f(self) {
            Ok(v) => {
                self.db.execute_batch("RELEASE tudo_ou_nada")?;
                Ok(v)
            }
            Err(x) => {
                if !crate::mutante::ativo("M-J9-06") {
                    self.db.execute_batch("ROLLBACK TO tudo_ou_nada")?;
                }
                self.db.execute_batch("RELEASE tudo_ou_nada")?;
                Err(x)
            }
        }
    }

    /// A campanha já agiu? (uma ação feita, um convite, um aceite ou uma resposta de alguém dela)
    pub fn campanha_ja_agiu(&self, campanha: i64) -> R<bool> {
        let n: i64 = self.db.query_row(
            "SELECT (SELECT COUNT(*) FROM acoes WHERE campanha = ?1 AND (estado = 'feita' OR feita_em IS NOT NULL))
                  + (SELECT COUNT(*) FROM membros WHERE campanha = ?1 AND (convite_em IS NOT NULL OR aceite_em IS NOT NULL OR respondeu_em IS NOT NULL))",
            params![campanha],
            |r| r.get(0),
        )?;
        Ok(n > 0)
    }

    /// Duplica a campanha (junção 9, passo 6): os passos, o briefing, a reunião, o que fazer com cada resposta e a
    /// configuração dela, sem as pessoas; nasce desligada e pedindo o «ok», com o nome «… (cópia)».
    pub fn duplicar_campanha(&self, campanha: i64) -> R<i64> {
        let (nome, passos, anexo, cfg): (String, String, Option<String>, Option<String>) = self
            .db
            .query_row("SELECT nome, passos_json, anexo, config_json FROM campanhas WHERE id = ?1", params![campanha], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)))
            .optional()?
            .ok_or_else(|| Erro("Essa campanha não existe mais.".into()))?;
        let mut novo = format!("{nome} (cópia)");
        let mut n = 2;
        while self.db.query_row("SELECT 1 FROM campanhas WHERE nome = ?1", params![novo], |_| Ok(())).optional()?.is_some() {
            novo = format!("{nome} (cópia {n})");
            n += 1;
        }
        self.db.execute(
            "INSERT INTO campanhas (nome, ligada, modo, passos_json, anexo, config_json, criada_em) VALUES (?1, 0, 'aprovacao', ?2, ?3, ?4, ?5)",
            params![novo, passos, anexo, cfg, tempo::iso(&self.agora())],
        )?;
        let id = self.db.last_insert_rowid();
        if let Some(bf) = self.cfg(&format!("briefing@{campanha}"))? {
            if !crate::mutante::ativo("M-J9-06b") {
                self.definir(&format!("briefing@{id}"), &bf)?;
            }
        }
        self.registrar("campanha-duplicada", Some(id), None, json!({"de": campanha, "nome": novo}))?;
        Ok(id)
    }

    /// Arquiva a campanha (desliga e sai da lista; volta com `arquivar = false`, desligada) — junção 9, passo 6.
    pub fn arquivar_campanha(&self, campanha: i64, arquivar: bool) -> R<()> {
        if arquivar {
            self.db.execute("UPDATE campanhas SET ligada = 0, modo = 'aprovacao', arquivada_em = ?1 WHERE id = ?2", params![tempo::iso(&self.agora()), campanha])?;
        } else {
            self.db.execute("UPDATE campanhas SET arquivada_em = NULL WHERE id = ?1", params![campanha])?;
        }
        self.registrar(if arquivar { "campanha-arquivada" } else { "campanha-desarquivada" }, Some(campanha), None, json!({}))
    }

    /// Apaga a campanha que nunca agiu (junção 9, passo 6); a que já agiu se arquiva. O registro fica como estava.
    pub fn apagar_campanha(&self, campanha: i64) -> R<()> {
        if self.campanha_ja_agiu(campanha)? {
            return erro("Essa campanha já agiu: ela não se apaga, para o histórico não perder o que saiu. Use «Arquivar».");
        }
        let nome: Option<String> = self.db.query_row("SELECT nome FROM campanhas WHERE id = ?1", params![campanha], |r| r.get(0)).optional()?;
        let Some(nome) = nome else { return erro("Essa campanha não existe mais.") };
        self.db.execute("DELETE FROM acoes WHERE campanha = ?1 AND estado != 'feita' AND feita_em IS NULL", params![campanha])?;
        self.db.execute("DELETE FROM membros WHERE campanha = ?1", params![campanha])?;
        self.db.execute("DELETE FROM campanhas WHERE id = ?1", params![campanha])?;
        self.db.execute("DELETE FROM config WHERE chave = ?1", params![format!("briefing@{campanha}")])?;
        self.registrar("campanha-apagada", None, None, json!({"id": campanha, "nome": nome}))
    }

    /// Números da campanha (item 27): enviados (convites e mensagens com recibo), aceitos (aceite
    /// percebido) e respostas (contatos da campanha que responderam). Conversa patrocinada e conversa
    /// de fora de campanha não entram.
    pub fn numeros(&self, campanha: i64) -> R<Value> {
        let enviados: i64 = self.db.query_row(
            "SELECT COUNT(*) FROM recibos r JOIN acoes a ON a.id = r.acao WHERE a.campanha = ?1 AND a.tipo IN ('convite', 'mensagem', 'resposta', 'classificada')",
            params![campanha],
            |r| r.get(0),
        )?;
        let convites: i64 = self.db.query_row(
            "SELECT COUNT(*) FROM recibos r JOIN acoes a ON a.id = r.acao WHERE a.campanha = ?1 AND a.tipo = 'convite'",
            params![campanha],
            |r| r.get(0),
        )?;
        let aceitos: i64 = if crate::mutante::ativo("M-C27-01") {
            convites
        } else {
            self.db.query_row("SELECT COUNT(*) FROM membros WHERE campanha = ?1 AND aceite_em IS NOT NULL", params![campanha], |r| r.get(0))?
        };
        let respostas: i64 = if crate::mutante::ativo("M-C27-01b") {
            self.db.query_row("SELECT COUNT(*) FROM conversas", [], |r| r.get(0))?
        } else {
            self.db.query_row("SELECT COUNT(*) FROM membros WHERE campanha = ?1 AND respondeu_em IS NOT NULL", params![campanha], |r| r.get(0))?
        };
        let falhas: i64 = self.db.query_row("SELECT COUNT(*) FROM acoes WHERE campanha = ?1 AND estado = 'falhou'", params![campanha], |r| r.get(0))?;
        // item 85: quantos cumpriram o objetivo da campanha; quem saiu sem aceitar o convite (C20-08)
        let cumpriram: i64 = self.db.query_row("SELECT COUNT(*) FROM membros WHERE campanha = ?1 AND cumpriu_em IS NOT NULL", params![campanha], |r| r.get(0))?;
        let sem_aceite: i64 = self.db.query_row("SELECT COUNT(*) FROM membros WHERE campanha = ?1 AND estado = 'sem-aceite'", params![campanha], |r| r.get(0))?;
        Ok(json!({"enviados": enviados, "convites": convites, "aceitos": aceitos, "respostas": respostas, "falhas": falhas,
                  "cumpriram": cumpriram, "sem_aceite": sem_aceite}))
    }

    /// A pasta escolhida para gravar a planilha exportada, se a pessoa escolheu uma (junção 10, passo 2).
    pub fn pasta_de_exportar(&self) -> R<Option<std::path::PathBuf>> {
        Ok(self.cfg("pasta-exportar")?.filter(|x| !x.trim().is_empty()).map(std::path::PathBuf::from))
    }

    /// Exportar a planilha grava um arquivo (junção 10, passo 2; nota do gerente à D89 (r); achado E30): o motor grava o
    /// CSV na pasta dada, com um nome novo a cada exportação (o dia e a hora; nunca escreve por cima de outro arquivo), e
    /// devolve o caminho inteiro de onde ele ficou. A pasta precisa existir e ficar fora da pasta do código e de
    /// repositório (a planilha tem dado de contato; item 53). Não depende de o navegador baixar.
    pub fn exportar_para(&self, pasta: &std::path::Path) -> R<std::path::PathBuf> {
        if pasta.as_os_str().is_empty() || !pasta.is_absolute() {
            return erro("Escreva o caminho inteiro da pasta, o que começa no começo do disco, como o da sua pasta de Downloads.");
        }
        if !pasta.is_dir() {
            return erro("Essa pasta não existe neste computador. Escreva uma pasta que existe, como a de Downloads.");
        }
        if !crate::mutante::ativo("M-J10-03") && crate::banco::conferir_fora_de_repositorio(pasta).is_err() {
            return erro("Essa pasta fica dentro da pasta do programa ou de um repositório; a planilha tem dados dos seus contatos e não fica lá. Escolha outra pasta, como a de Downloads.");
        }
        let base = format!("prospeccao-{}", self.agora().format("%Y-%m-%d-%Hh%M"));
        let mut destino = pasta.join(format!("{base}.csv"));
        let mut n = 2;
        while destino.exists() {
            destino = pasta.join(format!("{base}-{n}.csv"));
            n += 1;
        }
        let csv = self.exportar_planilha()?;
        std::fs::write(&destino, csv.as_bytes()).map_err(|x| crate::erro::Erro(format!("A planilha não foi gravada nessa pasta ({x}). Confira se dá para gravar nela.")))?;
        self.definir("pasta-exportar", &pasta.to_string_lossy())?;
        self.registrar("exportacao", None, None, json!({"arquivo": destino.file_name().map(|x| x.to_string_lossy().to_string()), "linhas": csv.lines().count()}))?;
        Ok(destino)
    }

    /// Exportação em planilha (CSV, item 28; D45): uma linha por contato (nome, endereço do perfil,
    /// campanha, passo em que está, situação, data da última ação e da resposta) e mais uma linha por
    /// mensagem enviada e recebida, com a data, quem escreveu (o contato, a pessoa ou a IA) e o texto.
    pub fn exportar_planilha(&self) -> R<String> {
        fn campo(s: &str) -> String {
            if s.contains([',', '"', '\n', ';']) {
                format!("\"{}\"", s.replace('"', "\"\""))
            } else {
                s.to_string()
            }
        }
        let mut out = String::from("linha,nome,perfil,campanha,passo,situacao,ultima_acao,resposta_em,data,quem,texto\n");
        let mut st = self.db.prepare(
            // uma linha por contato (D45); quem está em duas campanhas (D57) mostra as duas e o passo em cada uma
            if crate::mutante::ativo("M-C19-10") { "SELECT 'contato', c.nome, c.perfil_url, COALESCE(max(k.nome), ''), COALESCE(max(m.etapa), ''),
                    COALESCE(max(m.estado), ''), COALESCE(max(m.ultima_em), ''), COALESCE(max(m.respondeu_em), '')
             FROM contatos c LEFT JOIN membros m ON m.contato = c.id LEFT JOIN campanhas k ON k.id = m.campanha GROUP BY c.id ORDER BY c.id" } else {
            "SELECT 'contato', c.nome, c.perfil_url, COALESCE(group_concat(k.nome, ' | '), ''), COALESCE(group_concat(m.etapa, ' | '), ''),
                    COALESCE(group_concat(m.estado, ' | '), ''), COALESCE(max(m.ultima_em), ''), COALESCE(max(m.respondeu_em), '')
             FROM contatos c LEFT JOIN (SELECT * FROM membros ORDER BY campanha) m ON m.contato = c.id LEFT JOIN campanhas k ON k.id = m.campanha
             GROUP BY c.id ORDER BY c.id" },
        )?;
        let linhas = st
            .query_map([], |r| {
                let mut v = Vec::new();
                for i in 0..8 {
                    let x: rusqlite::types::Value = r.get(i)?;
                    v.push(match x {
                        rusqlite::types::Value::Integer(n) => n.to_string(),
                        rusqlite::types::Value::Text(t) => t,
                        _ => String::new(),
                    });
                }
                Ok(v)
            })?
            .collect::<Result<Vec<_>, _>>()?;
        if crate::mutante::ativo("M-C28-02") {
            return Ok(out);
        }
        for l in linhas {
            out.push_str(&l.iter().map(|s| campo(s)).collect::<Vec<_>>().join(","));
            out.push_str(",,,\n");
        }
        let mut st = self.db.prepare(
            "SELECT c.nome, c.perfil_url, m.hora, m.autor, m.origem, m.texto, m.editada_por FROM mensagens m JOIN contatos c ON c.id = m.contato ORDER BY m.hora, m.rowid",
        )?;
        let msgs = st
            .query_map([], |r| {
                Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?, r.get::<_, String>(2)?, r.get::<_, String>(3)?, r.get::<_, String>(4)?,
                    r.get::<_, String>(5)?, r.get::<_, Option<String>>(6)?))
            })?
            .collect::<Result<Vec<_>, _>>()?;
        for (nome, perfil, hora, autor, origem, texto, editada) in msgs {
            let base = if autor == "contato" { "contato" } else if origem == "ia" { "IA" } else { "pessoa" };
            // D54: a mensagem da IA reescrita continua da IA, com a nota de quem editou
            let quem = match (&editada, base) {
                (Some(por), "IA") => format!("IA (editada por {por})"),
                _ => base.to_string(),
            };
            out.push_str(&format!("mensagem,{},{},,,,,,{},{},{}\n", campo(&nome), campo(&perfil), campo(&hora), campo(&quem), campo(&texto)));
        }
        Ok(out)
    }

    // ---------- regras de texto livre e campos fixos ----------
    pub fn nova_regra(&self, texto: &str) -> R<i64> {
        if texto.trim().is_empty() {
            return erro("Escreva a regra antes de criar.");
        }
        self.db.execute("INSERT INTO regras (texto, ligada, criada_em) VALUES (?1, 1, ?2)", params![texto.trim(), tempo::iso(&self.agora())])?;
        let id = self.db.last_insert_rowid();
        self.registrar("regra", None, None, json!({"id": id}))?;
        Ok(id)
    }

    /// Muda o texto de uma regra de texto livre (junção 9, passo 4). O registro guarda o texto de antes e o novo.
    pub fn editar_regra(&self, id: i64, texto: &str) -> R<()> {
        if texto.trim().is_empty() {
            return erro("A regra está vazia, e regra vazia não se guarda.");
        }
        let antes: Option<String> = self.db.query_row("SELECT texto FROM regras WHERE id = ?1", params![id], |r| r.get(0)).optional()?;
        let Some(antes) = antes else { return erro("Essa regra não existe mais.") };
        if !crate::mutante::ativo("M-J9-04") {
            self.db.execute("UPDATE regras SET texto = ?1 WHERE id = ?2", params![texto.trim(), id])?;
        }
        self.registrar("regra-editada", None, None, json!({"id": id, "antes": antes, "depois": texto.trim()}))
    }

    /// Apaga uma regra de texto livre (junção 9, passo 4): ela deixa de ir à IA e sai da lista; o registro de
    /// acontecimentos fica como estava e ganha a linha da regra apagada, com o texto.
    pub fn apagar_regra(&self, id: i64) -> R<()> {
        let antes: Option<String> = self.db.query_row("SELECT texto FROM regras WHERE id = ?1", params![id], |r| r.get(0)).optional()?;
        let Some(antes) = antes else { return erro("Essa regra não existe mais.") };
        self.db.execute("DELETE FROM regras WHERE id = ?1", params![id])?;
        self.registrar("regra-apagada", None, None, json!({"id": id, "texto": antes}))
    }

    /// A regra nova, dita por quem chamou (junção 13, passo 2: antes, as regras não recebiam quem chamou).
    /// Por comando, mudar as regras de texto é mudar um campo geral que a IA usa para escrever (D97 (a)): aceito, e as
    /// campanhas em envio direto voltam ao modo com aprovação, com aviso.
    pub fn nova_regra_por(&self, texto: &str, quem: Chamador) -> R<i64> {
        let id = self.nova_regra(texto)?;
        if !crate::mutante::ativo("M-J13-06") {
            self.campo_geral_mudado(CAMPO_REGRAS, quem)?;
        }
        Ok(id)
    }

    pub fn editar_regra_por(&self, id: i64, texto: &str, quem: Chamador) -> R<()> {
        self.editar_regra(id, texto)?;
        if crate::mutante::ativo("M-J13-06") {
            return Ok(());
        }
        self.campo_geral_mudado(CAMPO_REGRAS, quem)
    }

    pub fn apagar_regra_por(&self, id: i64, quem: Chamador) -> R<()> {
        self.apagar_regra(id)?;
        if crate::mutante::ativo("M-J13-06") {
            return Ok(());
        }
        self.campo_geral_mudado(CAMPO_REGRAS, quem)
    }

    /// Junção 13, passo 2 (D97): um campo geral que entra no pedido à IA ou no texto que sai mudou. Pela tela, nada mais
    /// (D97 (e)). Por comando, todas as campanhas em envio direto, ligadas ou desligadas (D97 (b)), voltam ao modo com
    /// aprovação; o aviso e o registro dizem o campo, que foi por comando e quais campanhas voltaram (D97 (c)); a
    /// resposta ao comando fica guardada para o programa de comando dizer ao agente (D97 (d)). Sem campanha em envio
    /// direto, só o campo muda (D97 (f)).
    pub fn campo_geral_mudado(&self, campo: &str, quem: Chamador) -> R<()> {
        if quem == Chamador::Tela && !crate::mutante::ativo("M-J13-08") {
            return Ok(());
        }
        let sql = if crate::mutante::ativo("M-J13-07") {
            "SELECT id, nome FROM campanhas WHERE modo = 'direto' AND ligada = 1 ORDER BY id"
        } else {
            "SELECT id, nome FROM campanhas WHERE modo = 'direto' ORDER BY id"
        };
        let voltaram: Vec<(i64, String)> = {
            let mut st = self.db.prepare(sql)?;
            let v = st.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?.collect::<Result<Vec<_>, _>>()?;
            v
        };
        let nomes: Vec<String> = voltaram.iter().map(|x| x.1.clone()).collect();
        if !voltaram.is_empty() {
            for (id, _) in &voltaram {
                self.db.execute("UPDATE campanhas SET modo = 'aprovacao' WHERE id = ?1", params![id])?;
                self.registrar("modo", Some(*id), None, json!({"modo": "aprovacao", "por": "comando", "motivo": format!("{campo} mudou por comando")}))?;
            }
            let texto = frase_do_campo_geral(campo, &nomes);
            if !crate::mutante::ativo("M-J13-09") {
                // o aviso novo toma o lugar do que ainda estava aberto (o registro guarda cada um)
                self.db.execute("UPDATE avisos SET resolvido = 1 WHERE tipo = 'campo-geral-por-comando' AND resolvido = 0", [])?;
                self.avisar("campo-geral-por-comando", &texto, None, None)?;
                self.registrar("campo-geral-por-comando", None, None, json!({"campo": campo, "por": "comando", "campanhas": nomes}))?;
            }
        }
        *self.volta_por_comando.borrow_mut() = Some(json!({
            "campo_geral": campo,
            "por": "comando",
            "voltaram_ao_modo_com_aprovacao": nomes,
            "nota": if nomes.is_empty() { format!("{} mudou. Nenhuma campanha estava em envio direto.", primeira_maiuscula(campo)) } else { frase_do_campo_geral(campo, &nomes) },
        }));
        Ok(())
    }

    /// O que a última mudança de campo geral por comando fez, para o programa de comando dizer ao agente (D97 (d)).
    pub fn tirar_volta_por_comando(&self) -> Option<Value> {
        self.volta_por_comando.borrow_mut().take()
    }

    pub fn listar_regras(&self) -> R<Vec<Value>> {
        let mut st = self.db.prepare("SELECT id, texto, ligada FROM regras ORDER BY id")?;
        let v = st
            .query_map([], |r| Ok(json!({"id": r.get::<_, i64>(0)?, "texto": r.get::<_, String>(1)?, "ligada": r.get::<_, i64>(2)? == 1})))?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(v)
    }

    /// Define um campo fixo no papel da tela. Por comando: `definir_campo_por` com `Comando`.
    pub fn definir_campo(&self, campo: &str, valor: &str) -> R<()> {
        self.definir_campo_por(campo, valor, Chamador::Tela)
    }

    /// Define um campo fixo. Os nomes aceitos são os da ajuda («config definir»). O número de erro é um
    /// só (D56: o do aviso e o que libera o envio direto) e só a pessoa o muda, na tela (D52).
    /// O que um valor guardado faz na prática, quando ele desliga ou quase desliga o sistema, ou quando voltou ao padrão
    /// (junção 9, passo 9: aceito e dito na hora). `None` quando não há nada a dizer.
    pub fn aviso_do_valor(&self, campo: &str, valor: &str) -> Option<String> {
        let v = valor.trim();
        if crate::mutante::ativo("M-J9-09e") {
            return None;
        }
        if v.is_empty() {
            return Some(match campo {
                "limite-convites" => format!("Voltou ao padrão do sistema: até {} convites por dia.", crate::motor::PADRAO_LIMITE_CONVITES),
                "limite-mensagens" => format!("Voltou ao padrão do sistema: até {} mensagens por dia.", crate::motor::PADRAO_LIMITE_MENSAGENS),
                "limite-visitas" => format!("Voltou ao padrão do sistema: até {} visitas por dia.", crate::motor::PADRAO_LIMITE_VISITAS),
                "pausa-minutos" => format!("Voltou ao padrão do sistema: {} minutos entre ações.", crate::motor::PADRAO_PAUSA_MINUTOS),
                "limite-trocas" => format!("Voltou ao padrão do sistema: {} trocas por conversa.", crate::motor::PADRAO_LIMITE_TROCAS),
                "erro-maximo" => "Sem número de erro: não há aviso de erro, e o envio direto não liga.".into(),
                "periodo-volta" => "Sem tempo de volta: depois de uma parada, o sistema só volta quando você mandar.".into(),
                "assuntos-humano" => "Nenhum assunto passa para você só pelo assunto.".into(),
                "horario" | "horario-inicio" | "horario-fim" => "O horário voltou ao padrão do sistema: 09:00 às 18:00.".into(),
                _ => "Voltou ao padrão do sistema.".into(),
            });
        }
        let n = v.replace(',', ".").parse::<f64>().ok();
        match (campo, n) {
            ("limite-convites", Some(x)) if x == 0.0 => Some("Com 0, nenhum convite sai por dia: os convites param até você mudar.".into()),
            ("limite-mensagens", Some(x)) if x == 0.0 => Some("Com 0, nenhuma mensagem sai por dia: as mensagens param até você mudar.".into()),
            ("limite-visitas", Some(x)) if x == 0.0 => Some("Com 0, nenhuma visita ao perfil sai por dia: as visitas param até você mudar.".into()),
            ("limite-trocas", Some(x)) if x == 0.0 => Some("Com 0, no envio direto toda resposta passa para você: a IA não responde sozinha.".into()),
            ("erro-maximo", Some(x)) if x == 0.0 => Some("Com 0%, o envio direto só liga com a IA sem nenhum erro medido, e qualquer erro dá aviso.".into()),
            ("pausa-minutos", Some(x)) if x == 0.0 => Some("Com 0, vale a pausa mínima do sistema: um pouco mais de um minuto entre ações.".into()),
            ("pausa-minutos", Some(x)) if x >= 240.0 => Some(format!("Com {} minutos entre ações, saem poucas ações por dia de trabalho.", v)),
            ("limite-convites" | "limite-mensagens" | "limite-visitas", Some(x)) if x > 200.0 => Some(format!("Com {} por dia, o limite quase não protege a conta.", v)),
            _ => None,
        }
    }

    /// Guarda o campo pela tela e diz o que o valor faz, quando há algo a dizer (junção 9, passo 9).
    pub fn definir_campo_com_aviso(&self, campo: &str, valor: &str, quem: Chamador) -> R<Option<String>> {
        self.definir_campo_por(campo, valor, quem)?;
        Ok(self.aviso_do_valor(campo, valor))
    }

    /// O limite que vale hoje para um dos três limites por dia, e de onde ele vem (junção 9, passo 2): o do tipo de conta
    /// em uso, quando a pessoa deu um; senão, o limite geral.
    pub fn limite_que_vale(&self, item: &str, padrao: f64) -> Value {
        let tipo = self.tipo_conta();
        let por_tipo: serde_json::Map<String, Value> = TIPOS_DE_CONTA
            .iter()
            .map(|t| (t.to_string(), self.cfg(&format!("{item}@{t}")).ok().flatten().and_then(|v| v.parse::<f64>().ok()).map(|n| json!(n)).unwrap_or(Value::Null)))
            .collect();
        let do_tipo = por_tipo.get(&tipo).cloned().unwrap_or(Value::Null);
        let vale = if crate::mutante::ativo("M-J9-02") { self.num(item, padrao) } else { self.limite_do_dia(item, padrao) };
        json!({"vale": vale, "de": if do_tipo.is_null() { "geral" } else { "tipo" }, "tipo_conta": tipo, "por_tipo": por_tipo})
    }

    pub fn definir_campo_por(&self, campo: &str, valor: &str, quem: Chamador) -> R<()> {
        self.definir_campo_dentro(campo, valor, quem)?;
        // junção 13, passo 2 (D97 (a)): os assuntos que passam à pessoa vão a todo pedido à IA
        if campo == "assuntos-humano" {
            self.campo_geral_mudado(CAMPO_ASSUNTOS, quem)?;
        }
        Ok(())
    }

    fn definir_campo_dentro(&self, campo: &str, valor: &str, quem: Chamador) -> R<()> {
        if campo == "erro-maximo" {
            self.exigir_tela(quem, "mudar o número de erro", "M-C72-07", None)?;
        }
        let num = |v: &str| -> R<f64> { v.trim().parse::<f64>().map_err(|_| Erro(format!("{campo}: use um número"))) };
        let base = campo.split('@').next().unwrap_or(campo);
        if campo.contains('@') {
            let tipo = campo.split('@').nth(1).unwrap_or("");
            if !["limite-convites", "limite-mensagens", "limite-visitas"].contains(&base) || !TIPOS_DE_CONTA.contains(&tipo) {
                return erro(format!("campo «{campo}»: use limite-convites|limite-mensagens|limite-visitas@{}", TIPOS_DE_CONTA.join("|")));
            }
            // junção 9, passo 2: o limite de um tipo de conta é inteiro de 0 a 1000; vazio apaga (vale o limite geral)
            if valor.trim().is_empty() {
                self.db.execute("DELETE FROM config WHERE chave = ?1", params![campo])?;
                return self.registrar("campo", None, None, json!({"campo": campo, "valor": null}));
            }
            let n = inteiro_na_faixa(valor, 0, LIMITE_POR_DIA_MAXIMO)?;
            self.definir(campo, &n.to_string())?;
            return self.registrar("campo", None, None, json!({"campo": campo, "valor": n}));
        }
        // junção 9, passo 9 (nota do gerente à D89 (i) e (j)): guardar vazio apaga o valor (volta o padrão do sistema, ou
        // nenhum); número de contagem inteiro com faixa; onde cabe fração, vírgula e ponto; cada recusa em frase simples
        let v = valor.trim();
        let apagar = |chaves: &[&str]| -> R<()> {
            for k in chaves {
                self.db.execute("DELETE FROM config WHERE chave = ?1", params![k])?;
            }
            Ok(())
        };
        if v.is_empty() && !crate::mutante::ativo("M-J9-09") {
            let chaves: Vec<&str> = match campo {
                "periodo-volta" => vec!["periodo-numero", "periodo-unidade"],
                "horario" => vec!["horario-inicio", "horario-fim"],
                "horario-dias" => return erro("Marque ao menos um dia de trabalho."),
                "tipo-conta" | "limite-convites" | "limite-mensagens" | "limite-visitas" | "limite-trocas" | "pausa-minutos" | "erro-maximo"
                | "horario-inicio" | "horario-fim" | "assuntos-humano" | "primeira-mensagem" | "conta" | "rotinas-intervalo" | "adiamento-dias"
                | "registro-quantos" => vec![campo],
                _ => return erro(format!("campo «{campo}» não existe")),
            };
            apagar(&chaves)?;
            return self.registrar("campo", None, None, json!({"campo": campo, "valor": null}));
        }
        let _ = num;
        match campo {
            "tipo-conta" => {
                if !TIPOS_DE_CONTA.contains(&v) {
                    return erro("Escolha um dos quatro tipos de conta da lista.");
                }
                self.definir(campo, v)?;
            }
            "limite-convites" | "limite-mensagens" | "limite-visitas" => {
                let n = inteiro_na_faixa(v, 0, LIMITE_POR_DIA_MAXIMO)?;
                self.definir(campo, &n.to_string())?;
            }
            "limite-trocas" => {
                let n = inteiro_na_faixa(v, 0, 100)?;
                self.definir(campo, &n.to_string())?;
            }
            "pausa-minutos" => {
                let n = fracao_na_faixa(v, 0.0, 1440.0)?;
                self.definir(campo, &n.to_string())?;
            }
            "erro-maximo" => {
                let n = if crate::mutante::ativo("M-J9-09c") { v.parse::<f64>().map_err(|_| Erro("número".into()))? } else { fracao_na_faixa(v, 0.0, 100.0)? };
                self.definir(campo, &n.to_string())?;
            }
            "horario" => {
                // início e fim juntos («09:00 18:00» ou «09:00-18:00»), para conferir que o fim vem depois do início
                let partes: Vec<&str> = v.split(|c: char| c.is_whitespace() || c == '-' || c == '–').filter(|x| !x.is_empty()).collect();
                if partes.len() != 2 {
                    return erro("Escreva o início e o fim do horário, como 09:00 e 18:00.");
                }
                let (a, b) = (hora_simples(partes[0])?, hora_simples(partes[1])?);
                if b <= a && !crate::mutante::ativo("M-J9-09d") {
                    return erro(RECUSA_HORARIO_INVERTIDO);
                }
                self.definir("horario-inicio", &hhmm(a))?;
                self.definir("horario-fim", &hhmm(b))?;
            }
            "horario-inicio" | "horario-fim" => {
                let n = hora_simples(v)?;
                let (ini, fim, _) = self.horario();
                let (a, b) = if campo == "horario-inicio" { (n, fim) } else { (ini, n) };
                if b <= a && !crate::mutante::ativo("M-J9-09d") {
                    return erro(RECUSA_HORARIO_INVERTIDO);
                }
                self.definir(campo, &hhmm(n))?;
            }
            "horario-dias" => {
                let validos = ["seg", "ter", "qua", "qui", "sex", "sab", "dom"];
                let dias: Vec<&str> = v.split(',').map(|d| d.trim()).filter(|d| !d.is_empty()).collect();
                if dias.is_empty() || dias.iter().any(|d| !validos.contains(d)) {
                    return erro("Marque ao menos um dia de trabalho.");
                }
                self.definir(campo, &dias.join(","))?;
            }
            "periodo-volta" => {
                // «5 hora», «5 horas», «2 dia», «2 dias»: número inteiro de 1 a 999 e a unidade (a tela manda a escolha)
                let mut it = v.split_whitespace();
                let n = it.next().unwrap_or("");
                let u = it.next().unwrap_or("").trim_end_matches('s');
                let n = inteiro_na_faixa(n, 1, 999).map_err(|_| Erro("O tempo de volta é um número inteiro de 1 a 999, em horas ou dias.".into()))?;
                if u != "hora" && u != "dia" {
                    return erro("Escolha se o tempo de volta é em horas ou em dias.");
                }
                self.definir("periodo-numero", &n.to_string())?;
                self.definir("periodo-unidade", u)?;
            }
            "assuntos-humano" => {
                let lista: Vec<String> = v.split(';').map(|s| s.trim().to_string()).filter(|s| !s.is_empty()).collect();
                self.definir(campo, &serde_json::to_string(&lista)?)?;
            }
            "conta" => self.definir(campo, v)?,
            // junção 9, passo 13 (nota do gerente à D89 (m)): três valores que eram fixos e passam a ser de quem usa
            "rotinas-intervalo" => {
                let n = inteiro_na_faixa(v, 1, 60).map_err(|_| Erro("Escolha de 1 a 60 minutos.".into()))?;
                self.definir(campo, &n.to_string())?;
            }
            "adiamento-dias" => {
                let n = inteiro_na_faixa(v, 1, 365)?;
                self.definir(campo, &n.to_string())?;
            }
            "registro-quantos" => {
                let n = inteiro_na_faixa(v, 10, 10000)?;
                self.definir(campo, &n.to_string())?;
            }
            "primeira-mensagem" => {
                if !["pagina-nova", "bolha"].contains(&v) {
                    return erro("Escolha um dos dois caminhos da lista.");
                }
                self.definir(campo, v)?;
            }
            _ => return erro(format!("campo «{campo}» não existe")),
        }
        self.registrar("campo", None, None, json!({"campo": campo, "valor": valor}))
    }

    // ---------- anexos disponíveis (D36) ----------
    /// Deixa um arquivo disponível como anexo: o motor guarda uma cópia na pasta de dados, com a soma.
    pub fn disponibilizar_anexo(&self, nome: &str, bytes: &[u8], tipo: &str) -> R<()> {
        if nome.contains(['/', '\\']) || nome.trim().is_empty() {
            return erro("nome de anexo inválido");
        }
        let pasta = self.pasta.join("anexos");
        std::fs::create_dir_all(&pasta)?;
        std::fs::write(pasta.join(nome), bytes)?;
        self.db.execute(
            "INSERT INTO anexos (nome, arquivo, tipo, sha256, tamanho) VALUES (?1, ?2, ?3, ?4, ?5)
             ON CONFLICT(nome) DO UPDATE SET arquivo = excluded.arquivo, tipo = excluded.tipo, sha256 = excluded.sha256, tamanho = excluded.tamanho",
            params![nome, nome, tipo, crate::sha256::hex(bytes), bytes.len() as i64],
        )?;
        self.registrar("anexo", None, None, json!({"nome": nome, "tamanho": bytes.len()}))
    }

    /// Onde o anexo é usado (junção 9, passo 7): cada passo e cada tipo de resposta de campanha que o escolheu, em frase.
    pub fn uso_do_anexo(&self, nome: &str) -> R<Vec<String>> {
        let mut v = vec![];
        for c in self.listar_campanhas()? {
            let id = c["id"].as_i64().unwrap_or(0);
            let camp = c["nome"].as_str().unwrap_or("").to_string();
            let passos = c["passos"].as_array().cloned().unwrap_or_default();
            for (i, p) in passos.iter().enumerate() {
                if p["anexo"].as_str() == Some(nome) {
                    // junção 11, passo 5 (C39-09): o passo dito também pelo tipo e pela ordem dele entre os do mesmo tipo
                    let tipo = p["tipo"].as_str().unwrap_or("");
                    let ordem = passos[..=i].iter().filter(|q| q["tipo"].as_str() == Some(tipo)).count();
                    let qual = if crate::mutante::ativo("M-J11-08") { String::new() } else { match tipo {
                        "acompanhamento" => format!(" ({} acompanhamento)", ordinal(ordem)),
                        "mensagem" => format!(" ({} mensagem)", ordinal_f(ordem)),
                        _ => String::new(),
                    } };
                    v.push(format!("o passo {}{qual} da campanha «{camp}»", i + 1));
                }
            }
            let cfg = self.config_da_campanha(id)?;
            if let Some(o) = cfg["acoes_por_tipo"].as_object() {
                for (tipo, x) in o {
                    if x.get("anexo").and_then(|a| a.as_str()) == Some(nome) {
                        v.push(format!("a resposta do tipo «{}» da campanha «{camp}»", tipo.replace('-', " ")));
                    }
                }
            }
        }
        Ok(v)
    }

    /// Tira o anexo da lista (junção 9, passo 7): a cópia na pasta de dados sai; o passo que ainda o escolhe passa a
    /// dizer que ele não está mais disponível, e a mensagem desse passo não sai até a pessoa trocar o anexo.
    pub fn tirar_anexo(&self, nome: &str) -> R<Vec<String>> {
        let arquivo: Option<String> = self.db.query_row("SELECT arquivo FROM anexos WHERE nome = ?1", params![nome], |r| r.get(0)).optional()?;
        let Some(arquivo) = arquivo else { return erro("Esse arquivo não está mais na lista.") };
        let uso = self.uso_do_anexo(nome)?;
        self.db.execute("DELETE FROM anexos WHERE nome = ?1", params![nome])?;
        if !crate::mutante::ativo("M-J9-07b") {
            let _ = std::fs::remove_file(self.pasta.join("anexos").join(&arquivo));
        }
        self.registrar("anexo-tirado", None, None, json!({"nome": nome, "usado_em": uso}))?;
        Ok(uso)
    }

    /// O anexo pelo nome, só se a pessoa o deixou disponível antes (D36).
    pub fn anexo_disponivel(&self, nome: &str) -> R<(String, String, Vec<u8>)> {
        if crate::mutante::ativo("M-C39-04") {
            if let Ok(b) = std::fs::read(nome) {
                return Ok((nome.to_string(), crate::sha256::hex(&b), b));
            }
        }
        let (arquivo, tipo, sha): (String, String, String) = self
            .db
            .query_row("SELECT arquivo, tipo, sha256 FROM anexos WHERE nome = ?1", params![nome], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))
            .optional()?
            .ok_or_else(|| Erro(format!("o anexo «{nome}» não foi deixado disponível no sistema")))?;
        let bytes = std::fs::read(self.pasta.join("anexos").join(&arquivo))?;
        if crate::sha256::hex(&bytes) != sha && !crate::mutante::ativo("M-C43-05b") {
            return erro(format!("o anexo «{nome}» mudou depois de ficar disponível"));
        }
        Ok((tipo, sha, bytes))
    }
}

/// A ordem em palavra (o primeiro, o segundo…), para a frase do anexo em uso (junção 11, passo 5).
fn ordinal(n: usize) -> String {
    ["o primeiro", "o segundo", "o terceiro", "o quarto", "o quinto", "o sexto", "o sétimo", "o oitavo", "o nono", "o décimo"].get(n.wrapping_sub(1)).map(|s| s.to_string()).unwrap_or_else(|| format!("o {n}.º"))
}

fn ordinal_f(n: usize) -> String {
    ["a primeira", "a segunda", "a terceira", "a quarta", "a quinta", "a sexta", "a sétima", "a oitava", "a nona", "a décima"].get(n.wrapping_sub(1)).map(|s| s.to_string()).unwrap_or_else(|| format!("a {n}.ª"))
}

/// O maior limite por dia que a tela aceita (convites, mensagens, visitas): acima disso o número não protege a conta.
pub const LIMITE_POR_DIA_MAXIMO: i64 = 1000;

/// Número inteiro numa faixa, com a recusa em frase simples, sem nome interno (junção 9, passos 2 e 9).
pub fn inteiro_na_faixa(valor: &str, min: i64, max: i64) -> R<i64> {
    let t = valor.trim();
    match t.parse::<i64>() {
        Ok(n) if n >= min && n <= max => Ok(n),
        _ => erro(format!("Use um número inteiro de {min} a {max}, sem vírgula nem ponto.")),
    }
}

/// A recusa do horário com o fim antes do início (ou igual), em frase simples.
pub const RECUSA_HORARIO_INVERTIDO: &str = "O fim do horário precisa vir depois do início, no mesmo dia (o horário não atravessa a meia-noite).";

/// Número com fração numa faixa: aceita vírgula ou ponto («1,5» e «1.5»), e só algarismos (sem «1e3»).
pub fn fracao_na_faixa(valor: &str, min: f64, max: f64) -> R<f64> {
    let t = valor.trim().replace(',', ".");
    let forma = !t.is_empty() && t.chars().all(|c| c.is_ascii_digit() || c == '.') && t.matches('.').count() <= 1 && !t.starts_with('.') && !t.ends_with('.');
    let fmt = |x: f64| if x.fract() == 0.0 { format!("{x:.0}") } else { format!("{x}").replace('.', ",") };
    match t.parse::<f64>() {
        Ok(n) if forma && n >= min && n <= max => Ok(n),
        _ => erro(format!("Use um número de {} a {}; pode ter vírgula, como 1,5.", fmt(min), fmt(max))),
    }
}

/// A hora em minutos do dia, com a recusa em frase simples («9:5» vale 09:05; «25:00» e «9h» não).
pub fn hora_simples(t: &str) -> R<u32> {
    let n = tempo::ler_hhmm(t).map_err(|_| Erro("Escreva a hora como 09:00, de 00:00 a 23:59.".into()))?;
    if n >= 24 * 60 {
        return erro("Escreva a hora como 09:00, de 00:00 a 23:59.");
    }
    Ok(n)
}

/// Minutos do dia como «HH:MM».
pub fn hhmm(n: u32) -> String {
    format!("{:02}:{:02}", n / 60, n % 60)
}

/// A recusa da D93 (c), em frase simples: a campanha está em envio direto, por comando ela não muda, é preciso passá-la
/// para o modo com aprovação antes, e ligar o envio direto de novo é ato só da pessoa, na tela.
pub fn recusa_envio_direto(nome: &str) -> String {
    format!("A campanha «{nome}» está em envio direto, e por comando uma campanha em envio direto não muda. Passe-a antes para o modo com aprovação (comando «campanhas aprovacao --campanha {nome}») e mude depois; ligar o envio direto de novo é ato só da pessoa, na tela.")
}

/// Os nomes dos campos gerais (D97 (a)), como o aviso, o registro e a resposta do comando os dizem.
pub const CAMPO_APRESENTACAO: &str = "como você se apresenta";
pub const CAMPO_REGRAS: &str = "as regras de texto";
pub const CAMPO_ASSUNTOS: &str = "os assuntos que passam para você";
pub const CAMPO_REGRA_DE_HORARIOS: &str = "a regra dos horários da instalação";
pub const CAMPO_COMPROMISSO: &str = "o compromisso da instalação";
/// D130 a D132 (df): a comunicação geral de quem usa, que vai a todo pedido de escrita e de revisão.
pub const CAMPO_COMUNICACAO_GERAL: &str = "a comunicação geral";

fn primeira_maiuscula(s: &str) -> String {
    let mut c = s.chars();
    match c.next() {
        Some(p) => p.to_uppercase().collect::<String>() + c.as_str(),
        None => String::new(),
    }
}

/// O aviso da D97 (c): o campo, que foi por comando e as campanhas que voltaram ao modo com aprovação.
pub fn frase_do_campo_geral(campo: &str, campanhas: &[String]) -> String {
    let lista = campanhas.iter().map(|n| format!("«{n}»")).collect::<Vec<_>>().join(", ");
    let qual = if campanhas.len() == 1 { format!("a campanha {lista}, que estava em envio direto, voltou") } else { format!("as campanhas {lista}, que estavam em envio direto, voltaram") };
    format!("{} mudou por comando, e {qual} ao modo com aprovação: o que a IA escrever com o valor novo espera o seu «ok». Ligar o envio direto de novo é ato só seu, na tela.", primeira_maiuscula(campo))
}

impl Motor {
    /// Junção 13, passo 3 (sexto acréscimo (aj)): o que foi mudado por comando na campanha desde a última vez em que ela
    /// esteve em envio direto, ou desde que foi criada, para a tela mostrar quando a pessoa liga o envio direto (a
    /// autorização em lote dela, item 41, vale para a campanha como está). Cada item diz o que mudou e a hora, do mais
    /// antigo ao mais novo; o registro é a fonte (cada mudança da campanha guarda quem a fez).
    pub fn mudado_por_comando_desde_o_direto(&self, campanha: i64) -> R<Value> {
        let ultimo_direto: Option<i64> = self
            .db
            .query_row(
                "SELECT MAX(seq) FROM registro WHERE tipo = 'modo' AND campanha = ?1 AND json_extract(detalhe, '$.modo') = 'direto'",
                params![campanha],
                |r| r.get(0),
            )
            .optional()?
            .flatten();
        let desde = if crate::mutante::ativo("M-J13-13") { None } else { ultimo_direto };
        let mut st = self.db.prepare("SELECT seq, hora, tipo, detalhe FROM registro WHERE campanha = ?1 AND seq > ?2 ORDER BY seq")?;
        let linhas: Vec<(i64, String, String, String)> = st
            .query_map(params![campanha, desde.unwrap_or(0)], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)))?
            .collect::<Result<Vec<_>, _>>()?;
        drop(st);
        // cada campo uma vez, na ordem da primeira mudança, com a hora da última e o valor de agora (a campanha como está
        // é o que a pessoa autoriza ao ligar; C41-03: a tela mostra a mudança com o valor novo)
        let mut campos: Vec<(String, String)> = Vec::new();
        let mut por_campo = |c: &str, hora: &str| {
            if let Some(x) = campos.iter_mut().find(|x| x.0 == c) {
                x.1 = hora.to_string();
            } else {
                campos.push((c.to_string(), hora.to_string()));
            }
        };
        for (_, hora, tipo, det) in linhas {
            let d: Value = serde_json::from_str(&det).unwrap_or(Value::Null);
            if d["por"].as_str().unwrap_or("").to_lowercase() != "comando" {
                continue;
            }
            match tipo.as_str() {
                "campanha" if d.get("criada").is_some() => {
                    por_campo("criada", &hora);
                    por_campo("passos", &hora);
                }
                "campanha-editada" => por_campo(d["campo"].as_str().unwrap_or(""), &hora),
                "briefing" => {
                    for c in d["campos"].as_array().cloned().unwrap_or_default() {
                        por_campo(c.as_str().unwrap_or(""), &hora);
                    }
                }
                "acoes-por-tipo" => por_campo("acoes_por_tipo", &hora),
                "reuniao" => por_campo("reuniao", &hora),
                "sem-aceite" => por_campo("sem_aceite", &hora),
                "regra-de-horarios" => por_campo("regra_de_horarios", &hora),
                "compromisso-da-campanha" => por_campo("compromisso", &hora),
                _ => {}
            }
        }
        let bf = self.briefing(campanha)?;
        let (nome, passos_json): (String, String) = self.db.query_row("SELECT nome, passos_json FROM campanhas WHERE id = ?1", params![campanha], |r| Ok((r.get(0)?, r.get(1)?)))?;
        let passos: Vec<Value> = serde_json::from_str(&passos_json).unwrap_or_default();
        let mut itens = Vec::new();
        for (campo, hora) in campos {
            let (o_que, valor) = match campo.as_str() {
                "criada" => ("a campanha foi criada por comando".to_string(), None),
                "passos" => {
                    let v: Vec<String> = passos
                        .iter()
                        .enumerate()
                        .filter(|(_, p)| p["tipo"] != "visitar")
                        .map(|(n, p)| match p["texto"].as_str().or(p["nota"].as_str()).filter(|x| !x.trim().is_empty()) {
                            Some(x) => format!("passo {}: «{x}»", n + 1),
                            None => format!("passo {}: escrito pela IA", n + 1),
                        })
                        .collect();
                    ("os passos da campanha".to_string(), if v.is_empty() || crate::mutante::ativo("M-J13-14") { None } else { Some(v.join(", ")) })
                }
                "nome" => ("o nome da campanha".to_string(), Some(format!("«{nome}»"))),
                "objetivo" | "quem" | "tom" | "regras" => (
                    format!("{} da campanha", nome_do_campo_da_campanha(&campo)),
                    bf[campo.as_str()].as_str().filter(|x| !x.is_empty() && !crate::mutante::ativo("M-J13-14")).map(|x| format!("«{x}»")),
                ),
                "regra_de_horarios" => ("a regra dos horários da campanha".to_string(), None),
                "compromisso" => ("o compromisso da campanha".to_string(), None),
                outro => (format!("{} da campanha", nome_do_campo_da_campanha(outro)), None),
            };
            let texto = match &valor {
                Some(v) => format!("{o_que}, agora {v}"),
                None => o_que.clone(),
            };
            itens.push(json!({"o_que": o_que, "valor": valor, "texto": texto, "hora": hora, "campo": campo}));
        }
        Ok(json!({"desde": if ultimo_direto.is_some() { "direto" } else { "criacao" }, "itens": itens}))
    }
}

/// O nome que a tela dá a cada campo da campanha (para a lista do que foi mudado por comando).
fn nome_do_campo_da_campanha(campo: &str) -> String {
    match campo {
        "nome" => "o nome",
        "objetivo" => "o objetivo",
        "quem" => "o público",
        "tom" => "o tom",
        "regras" => "as regras",
        "passos" => "os passos (textos e esperas)",
        "acoes_por_tipo" => "o que fazer com cada tipo de resposta",
        "reuniao" => "a forma de marcar a reunião",
        "sem_aceite" => "o que fazer com quem não aceita o convite",
        "convite_sumido" => "o que fazer com o convite que some",
        outro => return format!("o campo «{outro}»"),
    }
    .to_string()
}
