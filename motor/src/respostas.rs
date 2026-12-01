//! Rotina «ler-respostas»: percebe aceite pela página de convites pendentes e resposta nova pela lista
//! de conversas, antes de abrir qualquer conversa (item 35). Conversa patrocinada é deixada de lado
//! (item 36). Conversa de fora de campanha só se abre com a sugestão fora de campanha ligada, e nunca
//! recebe resposta sozinha (item 18). No modo com aprovação a sequência para e a conversa volta para a
//! pessoa, com sugestão que só sai com «ok» (itens 24 e 40); no modo direto a IA responde sozinha com
//! as travas dos itens 45 a 50.

use crate::campanha::{ACOES_DE_RESPOSTA, ANEXO, CUMPRIU, ENCERRAR, ESPERAR, MODELO, PASSAR, PROPOR, TIPOS_DE_RESPOSTA};
use crate::erro::{erro, Erro, R};
use crate::fila::{Cabe, NovaAcao, Revista, FRASE_DA_REVISAO_PASSOU, TIPO_RESPOSTA_CONTIDA};
use crate::ia::{Pedido, Resposta, Tipo};
use crate::motor::Chamador;
use crate::motor::Motor;
use crate::tempo::{self, Hora};
use rusqlite::{params, OptionalExtension};
use serde_json::{json, Value};

/// Junção 18 (décimo primeiro acréscimo à nota do gerente à D89, (ay)): depois de uma leitura da caixa do Sales Navigator
/// que falhou, quantos minutos até a próxima tentativa.
pub const CAIXA_SALES_MINUTOS_DEPOIS_DA_FALHA: i64 = 30;

/// O motivo da passagem da conversa à pessoa na segunda vez seguida sem horário reconhecido (décimo segundo acréscimo
/// (bd)), na chave do ponto da passagem e na linha «marcacao-passada».
pub const MOTIVO_HORARIO_NAO_RECONHECIDO: &str = "horário não reconhecido";

/// O aviso da terceira falha seguida da caixa do Sales Navigator: que ela não está sendo lida, o que segue funcionando e o
/// que conferir.
pub fn aviso_da_caixa_sales(n: i64, f: &crate::acesso::Falha) -> String {
    use crate::acesso::Falha;
    let motivo = match f {
        Falha::NaoCarregou(m) | Falha::NaoAchei(m) | Falha::Rede(m) | Falha::Recusa(m) => m.clone(),
        outra => format!("{outra:?}"),
    };
    format!(
        "A caixa do Sales Navigator não está sendo lida: {n} tentativas seguidas falharam (a última: {motivo}). O resto segue: \
         visitas, convites, mensagens e a leitura das mensagens comuns não esperam por ela, e ela é tentada de novo a cada \
         {CAIXA_SALES_MINUTOS_DEPOIS_DA_FALHA} minutos. Confira: se a sua conta do LinkedIn tem o Sales Navigator (se não tem, \
         troque o tipo de conta em Regras, e a caixa deixa de ser lida); se a caixa do Sales Navigator abre no Chrome, com a \
         conta entrada; e se a extensão está ligada."
    )
}

impl Motor {
    /// Junção 16 (nono acréscimo à nota do gerente à D89, (ao); caso C60-02): quantas conversas com novidade já percebida
    /// na lista esperam ser abertas (as marcadas pela leitura da lista e, na lista sem identificador, os itens pendentes).
    /// Quem roda a rotina sozinha com o aplicativo aberto (a tela) continua a rodada enquanto houver alguma: chama
    /// `ler_respostas` de novo quando a pausa entre ações acaba, e cada chamada abre uma.
    pub fn conversas_com_novidade_a_abrir(&self) -> R<i64> {
        let marcadas: i64 = self.db.query_row("SELECT COUNT(*) FROM conversas WHERE pendente_leitura = 1", [], |r| r.get(0))?;
        let itens: i64 = self.db.query_row("SELECT COUNT(*) FROM itens_pendentes", [], |r| r.get(0))?;
        Ok(marcadas + itens)
    }

    /// Rotina «ler-respostas»: no máximo uma ação no canal por chamada, cada uma depois da pausa (item 25,
    /// D41): abrir a próxima conversa com novidade já percebida; senão ler os convites pendentes (quando há
    /// convite esperando aceite e eles não foram lidos depois da lista); senão ler a lista de conversas.
    /// Ler a lista não abre conversa nem muda lida ou não lida; a novidade se percebe pelo conteúdo do item
    /// (trecho e hora) contra o último estado guardado, esteja a conversa lida ou não (item 35). Leitura
    /// que falha fica registrada com o motivo e não vira «ninguém respondeu».
    pub fn ler_respostas(&self) -> R<Value> {
        let _ = self.passar_regras();
        // ordem prospeccao-erros-e-modelo-da-ia@1, passo 2: no começo da rotina, a pendência de parte da página sem ação
        // esperando se fecha
        self.fechar_partes_sem_acao()?;
        // junção 6 (P53, C): o horário guardado cujo prazo acabou sem o e-mail volta a ser proposto, e a conversa, à pessoa
        self.vencer_horarios_guardados()?;
        if !self.rotina_ligada("ler-respostas") {
            return Ok(json!({"feito": false, "motivo": "rotina desligada"}));
        }
        let agora = self.agora();
        if self.tudo_parado() || self.parado(&agora)? || (!self.dentro_do_horario(&agora) && !crate::mutante::ativo("M-C25-02")) {
            return Ok(json!({"feito": false, "motivo": "parado ou fora do horário"}));
        }
        if !crate::mutante::ativo("M-A19") {
            if let Some(m) = self.motivo_para_nao_agir(&agora)? {
                return Ok(json!({"feito": false, "motivo": m}));
            }
        }
        // 1. a próxima conversa com novidade já percebida na lista
        let proxima: Option<(String, Option<String>)> = self
            .db
            .query_row("SELECT id, pendente_item FROM conversas WHERE pendente_leitura = 1 ORDER BY rowid LIMIT 1", [], |r| Ok((r.get(0)?, r.get(1)?)))
            .optional()?;
        if let Some((conversa, item)) = proxima {
            return self.abrir_e_tratar(&conversa, item.as_deref().map(|x| serde_json::from_str::<Value>(x).unwrap_or(json!({}))).unwrap_or(json!({})), &agora);
        }
        // 1b. lista sem identificador: o item com novidade de dono ainda desconhecido, aberto pela chave do item
        let item_pendente: Option<(String, Option<i64>, String)> = self
            .db
            .query_row("SELECT chave, contato, item FROM itens_pendentes ORDER BY rowid LIMIT 1", [], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))
            .optional()?;
        if let Some((chave, contato, item)) = item_pendente {
            return self.abrir_item(&chave, contato, serde_json::from_str::<Value>(&item).unwrap_or(json!({})), &agora);
        }
        // 1c. o convite que sumiu dos pendentes só vira aceite pela lista de conexões (décima sexta medida; o perfil
        // engana e não é aberto); recusado ou retirado também some. Uma conferência por chamada, como as outras ações.
        if !crate::mutante::ativo("M-J08") {
            let a_conferir: Option<(String, String)> = self
                .db
                .query_row("SELECT chave, valor FROM config WHERE chave LIKE 'aceite-a-conferir@%' ORDER BY rowid LIMIT 1", [], |r| Ok((r.get(0)?, r.get(1)?)))
                .optional()?;
            if let Some((k, chave)) = a_conferir {
                return self.conferir_aceite(&k, &chave, &agora);
            }
        }
        // 2. os convites pendentes, quando há convite esperando aceite
        // D129, vigésimo nono acréscimo (db): o convite que a IA leu como saído espera a prova nesta mesma lista
        let aguardando: i64 = self.db.query_row("SELECT COUNT(*) FROM membros WHERE convite_em IS NOT NULL AND aceite_em IS NULL AND estado <> 'sem-aceite'", [], |r| r.get::<_, i64>(0))?
            + self.convites_esperando_prova()?;
        let lidos_em = self.cfg("convites-lidos-em")?;
        let lista_em = self.cfg("lista-lida-em")?;
        if aguardando > 0 && (lidos_em.is_none() || lidos_em <= lista_em) {
            let r = self.acesso.ler_convites_pendentes();
            self.depois_de_agir(&agora)?;
            self.definir("convites-lidos-em", &tempo::iso(&agora))?;
            return match r {
                Ok(pendentes) => {
                    self.conferir_convites_dados_por_certos(&pendentes, &agora)?;
                    let aceites = self.perceber_aceites(&pendentes, &agora)?;
                    Ok(json!({"feito": true, "leu": "convites", "aceites": aceites}))
                }
                Err(f) => self.falha_de_leitura("convites pendentes", None, &f, &agora),
            };
        }
        // 2b. a caixa do Sales Navigator (junção 5; vigésima segunda e vigésima sétima medidas), na conta com Sales
        // Navigator: a resposta a uma mensagem paga mora lá, não nas mensagens comuns. Uma leitura da caixa depois de
        // cada leitura da lista (uma ação no canal por chamada, como as outras), percebendo a novidade pela lista antes
        // de abrir (item 35). Acesso sem a operação: a caixa não se olha.
        if self.tipo_conta().contains("sales-navigator") && !crate::mutante::ativo("M-C24-09") {
            let sales_em = self.cfg("caixa-sales-lida-em")?;
            // junção 18 (décimo primeiro acréscimo à nota do gerente à D89, (ay)): depois de uma leitura da caixa que
            // falhou, a próxima só 30 minutos depois (até lá, a rotina segue com a lista de conversas)
            let esperar_a_falha = match self.cfg("caixa-sales-falhou-em")? {
                Some(f) if !crate::mutante::ativo("M-J18-02") => agora < tempo::ler(&f)? + chrono::Duration::minutes(CAIXA_SALES_MINUTOS_DEPOIS_DA_FALHA),
                _ => false,
            };
            if lista_em.is_some() && (sales_em.is_none() || sales_em <= lista_em) && self.cfg("caixa-sales-indisponivel")?.is_none() && !esperar_a_falha {
                let r = self.acesso.ler_caixa_sales();
                if let Err(crate::acesso::Falha::Recusa(m)) = &r {
                    if m.starts_with(crate::acesso::AINDA_NAO_DISPONIVEL) {
                        self.definir("caixa-sales-indisponivel", m)?;
                        return Ok(json!({"feito": false, "motivo": m}));
                    }
                }
                self.definir("caixa-sales-lida-em", &tempo::iso(&agora))?;
                return match r {
                    Ok(itens) => {
                        self.depois_de_agir(&agora)?;
                        self.db.execute("DELETE FROM config WHERE chave IN ('caixa-sales-falhas-seguidas', 'caixa-sales-falhou-em')", [])?;
                        self.perceber_na_caixa_sales(itens, &agora)
                    }
                    Err(f) => self.falha_da_caixa_sales(&f, &agora),
                };
            }
        }
        // 3. a lista de conversas, antes de abrir qualquer uma
        let lista = self.acesso.ler_lista_conversas();
        self.depois_de_agir(&agora)?;
        self.definir("lista-lida-em", &tempo::iso(&agora))?;
        let lista = match lista {
            Ok(l) => l,
            Err(f) => return self.falha_de_leitura("lista de conversas", None, &f, &agora),
        };
        let mut novidades = 0;
        let sem_id = self.acesso.lista_sem_identificador() && !crate::mutante::ativo("M-J02");
        if sem_id {
            // a chave do item só vale enquanto o item estiver igual na página: pendência de item que sumiu cai
            let chaves: Vec<String> = lista.iter().map(|i| i.conversa.clone()).collect();
            let pend: Vec<String> = {
                let mut st = self.db.prepare("SELECT chave FROM itens_pendentes")?;
                let v = st.query_map([], |r| r.get::<_, String>(0))?.collect::<Result<Vec<_>, _>>()?;
                v
            };
            for c in pend.into_iter().filter(|c| !chaves.contains(c)) {
                self.db.execute("DELETE FROM itens_pendentes WHERE chave = ?1", params![c])?;
            }
        }
        for item in &lista {
            if sem_id {
                novidades += self.item_sem_identificador(item, &agora)?;
                continue;
            }
            if item.patrocinada && !crate::mutante::ativo("M-C71-03") {
                self.db.execute(
                    "INSERT INTO conversas (id, nome, patrocinada, ultimo_trecho) VALUES (?1, ?2, 1, ?3)
                     ON CONFLICT(id) DO UPDATE SET patrocinada = 1, ultimo_trecho = excluded.ultimo_trecho",
                    params![item.conversa, item.nome, item.trecho],
                )?;
                continue;
            }
            let (mut contato, mut campanha) = self.dono_conhecido(&item.conversa)?;
            let ja_vista: bool = self.db.query_row("SELECT 1 FROM conversas WHERE id = ?1", params![item.conversa], |_| Ok(())).optional()?.is_some();
            if contato.is_none() && !ja_vista {
                // conversa nunca vista: o acesso pode dizer de quem é sem abrir; o nome mostrado não serve
                let perfil = if crate::mutante::ativo("M-C45-03") { None } else { self.acesso.perfil_da_conversa(&item.conversa).ok().flatten() };
                let achado: Option<i64> = match perfil {
                    Some(k) => self.contato_pelo_perfil(&k)?,
                    None if crate::mutante::ativo("M-C45-03") => {
                        // mutante: liga pelo nome mostrado na lista
                        self.db.query_row("SELECT id FROM contatos WHERE nome = ?1 ORDER BY id LIMIT 1", params![item.nome], |r| r.get(0)).optional()?
                    }
                    None => None,
                };
                self.db.execute(
                    "INSERT OR IGNORE INTO conversas (id, contato, nome) VALUES (?1, ?2, ?3)",
                    params![item.conversa, achado, item.nome],
                )?;
                if let Some(a) = achado {
                    self.db.execute("UPDATE contatos SET conversa_id = ?1 WHERE id = ?2 AND conversa_id IS NULL", params![item.conversa, a])?;
                }
                contato = achado;
                campanha = self.campanha_do_contato(contato)?;
            }
            let guardado: Option<(Option<String>, Option<String>)> =
                self.db.query_row("SELECT ultimo_trecho, ultima_hora FROM conversas WHERE id = ?1", params![item.conversa], |r| Ok((r.get(0)?, r.get(1)?))).optional()?;
            let (ultimo, ultima_hora) = guardado.unwrap_or((None, None));
            let da_conta = item.trecho.starts_with("Você:");
            let novidade = if crate::mutante::ativo("M-C35-03") {
                item.nao_lida || (!da_conta && (ultimo.as_deref() != Some(item.trecho.as_str()) || ultima_hora.as_deref() != Some(item.hora.as_str())))
            } else if crate::mutante::ativo("M-C35-02") {
                item.nao_lida // mutante: só pela marca de não lida
            } else if crate::mutante::ativo("M-C35-02b") {
                !da_conta && ultimo.as_deref() != Some(item.trecho.as_str()) // mutante: só o texto, sem a hora
            } else {
                !da_conta && (ultimo.as_deref() != Some(item.trecho.as_str()) || ultima_hora.as_deref() != Some(item.hora.as_str()))
            };
            let abrir_tudo = crate::mutante::ativo("M-C35-01");
            if crate::mutante::ativo("M-C24-01") && novidade {
                // mutante: só lê conversa em que o sistema escreveu no mesmo dia
                let hoje = tempo::dia(&agora);
                let escreveu_hoje: bool = contato.map(|c| self.db.query_row("SELECT 1 FROM acoes WHERE contato = ?1 AND estado = 'feita' AND substr(feita_em, 1, 10) = ?2 LIMIT 1", params![c, hoje], |_| Ok(())).optional().ok().flatten().is_some()).unwrap_or(false);
                if !escreveu_hoje {
                    continue;
                }
            }
            if da_conta && contato.is_some() {
                // a última é da própria conta: guarda o estado, para a próxima resposta se notar pela diferença
                self.db.execute("UPDATE conversas SET ultimo_trecho = ?1, ultima_hora = ?2 WHERE id = ?3", params![item.trecho, item.hora, item.conversa])?;
            }
            if !novidade && !abrir_tudo {
                continue;
            }
            let em_campanha = campanha.is_some();
            if !em_campanha && !self.sugestao_fora() && !crate::mutante::ativo("M-C71-01") && !abrir_tudo {
                continue; // fora de campanha (ou de dono desconhecido), com a sugestão desligada: não abre (itens 35 e 71)
            }
            let pend = json!({"nome": item.nome, "trecho": item.trecho, "hora": item.hora}).to_string();
            self.db.execute(
                "INSERT INTO conversas (id, contato, nome, campanha, pendente_leitura, pendente_item) VALUES (?1, ?2, ?3, ?4, 1, ?5)
                 ON CONFLICT(id) DO UPDATE SET pendente_leitura = 1, pendente_item = excluded.pendente_item",
                params![item.conversa, contato, item.nome, campanha, pend],
            )?;
            novidades += 1;
        }
        if novidades == 0 {
            self.definir("leitura-ok-em", &tempo::iso(&agora))?;
        }
        self.registrar("rotina", None, None, json!({"rotina": "ler-respostas", "leu": "lista", "itens": lista.len(), "novidades": novidades}))?;
        // décimo quarto acréscimo (bh): a conversa que espera a pessoa por motivo de marcação é conferida de novo a cada
        // rodada, sem precisar de mensagem nova (a lista já foi lida: a conversa com novidade por abrir fica para a leitura)
        self.conferir_marcacoes_passadas(&agora)?;
        // décimo quinto acréscimo (bj) e (bk): a resposta barrada por regra é escrita de novo quando as regras mudam
        self.conferir_respostas_barradas(&agora)?;
        Ok(json!({"feito": true, "leu": "lista", "novidades": novidades}))
    }

    /// A lista da caixa do Sales Navigator: novidade pelo trecho e pela hora do item contra o último estado guardado;
    /// a conversa se liga ao contato pelo nome mostrado só quando um contato, e só um, tem aquele nome (a caixa não
    /// mostra o endereço do perfil; dois contatos de mesmo nome deixam a conversa sem dono, registrada); fica marcada
    /// para abrir, na caixa (canal «sales»), nunca como conversa das mensagens comuns.
    fn perceber_na_caixa_sales(&self, itens: Vec<crate::acesso::ItemConversa>, agora: &Hora) -> R<Value> {
        let mut novidades = 0;
        for item in &itens {
            let (mut contato, _) = self.dono_conhecido(&item.conversa)?;
            if contato.is_none() {
                let mut st = self.db.prepare("SELECT id FROM contatos WHERE nome = ?1 ORDER BY id")?;
                let ids = st.query_map(params![item.nome], |r| r.get::<_, i64>(0))?.collect::<Result<Vec<_>, _>>()?;
                match ids.len() {
                    1 => contato = Some(ids[0]),
                    0 => {}
                    _ => {
                        self.registrar("sales-homonimo", None, None, json!({"conversa": item.conversa, "nome": item.nome, "contatos": ids.len()}))?;
                    }
                }
            }
            let campanha = self.campanha_do_contato(contato)?;
            self.db.execute(
                "INSERT INTO conversas (id, contato, nome, campanha, canal) VALUES (?1, ?2, ?3, ?4, 'sales')
                 ON CONFLICT(id) DO UPDATE SET canal = 'sales', contato = COALESCE(conversas.contato, excluded.contato), campanha = COALESCE(excluded.campanha, conversas.campanha)",
                params![item.conversa, contato, item.nome, campanha],
            )?;
            let (ultimo, ultima_hora): (Option<String>, Option<String>) =
                self.db.query_row("SELECT ultimo_trecho, ultima_hora FROM conversas WHERE id = ?1", params![item.conversa], |r| Ok((r.get(0)?, r.get(1)?)))?;
            let da_conta = item.trecho.starts_with("Você:");
            if da_conta {
                self.db.execute("UPDATE conversas SET ultimo_trecho = ?1, ultima_hora = ?2 WHERE id = ?3", params![item.trecho, item.hora, item.conversa])?;
                continue;
            }
            let novidade = ultimo.as_deref() != Some(item.trecho.as_str()) || ultima_hora.as_deref() != Some(item.hora.as_str());
            if !novidade || (campanha.is_none() && !self.sugestao_fora()) {
                continue;
            }
            let pend = json!({"nome": item.nome, "trecho": item.trecho, "hora": item.hora}).to_string();
            self.db.execute("UPDATE conversas SET pendente_leitura = 1, pendente_item = ?1 WHERE id = ?2", params![pend, item.conversa])?;
            novidades += 1;
        }
        self.registrar("rotina", None, None, json!({"rotina": "ler-respostas", "leu": "caixa-sales", "itens": itens.len(), "novidades": novidades}))?;
        let _ = agora;
        Ok(json!({"feito": true, "leu": "caixa-sales", "novidades": novidades}))
    }

    /// A conversa é da caixa do Sales Navigator?
    pub(crate) fn conversa_da_caixa_sales(&self, conversa: &str) -> R<bool> {
        Ok(self.db.query_row("SELECT canal FROM conversas WHERE id = ?1", params![conversa], |r| r.get::<_, Option<String>>(0)).optional()?.flatten().as_deref() == Some("sales"))
    }

    /// Junção 18 (décimo primeiro acréscimo à nota do gerente à D89, (ay)): a leitura da caixa do Sales Navigator que
    /// falhou. Verificação e limite seguem como em toda leitura (param e avisam, depois da pausa). As outras (a caixa que
    /// não carrega) não tomam a vez do envio: não começam a pausa entre ações, e a ação seguinte da mesma rodada sai; a
    /// próxima tentativa da caixa fica para 30 minutos depois; na terceira falha seguida, o aviso diz que a caixa não está
    /// sendo lida e o que conferir. A leitura que volta a carregar zera a conta.
    fn falha_da_caixa_sales(&self, f: &crate::acesso::Falha, agora: &Hora) -> R<Value> {
        use crate::acesso::Falha;
        let para = matches!(f, Falha::Verificacao | Falha::Limite);
        if para || crate::mutante::ativo("M-J18-01") {
            self.depois_de_agir(agora)?; // mutante M-J18-01: a falha toma a vez do envio (o código de antes)
        }
        let mut v = self.falha_de_leitura("caixa do Sales Navigator", None, f, agora)?;
        if !para {
            let n = self.cfg("caixa-sales-falhas-seguidas")?.and_then(|x| x.parse::<i64>().ok()).unwrap_or(0) + 1;
            self.definir("caixa-sales-falhas-seguidas", &n.to_string())?;
            self.definir("caixa-sales-falhou-em", &tempo::iso(agora))?;
            v["tentar_de_novo_em"] = json!(tempo::iso(&(*agora + chrono::Duration::minutes(CAIXA_SALES_MINUTOS_DEPOIS_DA_FALHA))));
            if n >= 3 && !crate::mutante::ativo("M-J18-03") {
                self.avisar("caixa-sales", &aviso_da_caixa_sales(n, f), None, None)?;
            }
        }
        Ok(v)
    }

    /// Leitura que falhou: fica registrada como falha, com o motivo e a hora, nunca como «nenhuma
    /// resposta»; limite e verificação param e avisam (o aviso pede a ação da pessoa).
    fn falha_de_leitura(&self, o_que: &str, conversa: Option<&str>, f: &crate::acesso::Falha, agora: &Hora) -> R<Value> {
        self.registrar("falha-leitura", None, None, json!({"leitura": o_que, "conversa": conversa, "motivo": format!("{f:?}")}))?;
        self.tratar_falha(f, agora)?;
        Ok(json!({"feito": false, "leu": o_que, "falha": format!("{f:?}")}))
    }

    /// Junção 11, passo 2: quem esperava o aceite com todos os passos feitos (o convite era o último) conclui ao aceitar.
    fn concluir_depois_do_aceite(&self, camp: i64, contato: i64) -> R<()> {
        let n = self.passos(camp)?.len() as i64;
        self.db.execute("UPDATE membros SET estado = 'concluido' WHERE campanha = ?1 AND contato = ?2 AND estado = 'ativo' AND etapa >= ?3", params![camp, contato, n])?;
        Ok(())
    }

    fn perceber_aceites(&self, pendentes: &[String], agora: &Hora) -> R<i64> {
        // a chave que o acesso dá, com ou sem «%» e maiúsculas, comparada na forma legível que o motor guarda
        let pendentes: Vec<String> = pendentes.iter().map(|p| crate::acesso::decodificar_chave(p)).collect();
        let pendentes = &pendentes[..];
        let mut st = self.db.prepare(
            "SELECT m.campanha, m.contato, m.etapa, c.chave FROM membros m JOIN contatos c ON c.id = m.contato WHERE m.convite_em IS NOT NULL AND m.aceite_em IS NULL AND m.estado <> 'sem-aceite'",
        )?;
        let lista = st
            .query_map([], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, i64>(1)?, r.get::<_, i64>(2)?, r.get::<_, String>(3)?)))?
            .collect::<Result<Vec<_>, _>>()?;
        drop(st);
        let mut aceites = 0;
        for (camp, contato, etapa, chave) in lista {
            if pendentes.contains(&chave) {
                continue;
            }
            if !crate::mutante::ativo("M-J08") {
                // sumiu dos pendentes: o aceite se confere no perfil, numa ação própria (ler_respostas, passo 1c);
                // convite já conferido sem aceite (recusado ou retirado) não volta a ser conferido
                if self.cfg(&format!("convite-sem-aceite@{camp}:{contato}"))?.is_none() {
                    self.definir(&format!("aceite-a-conferir@{camp}:{contato}"), &chave)?;
                }
                continue;
            }
            // mutante M-J08: sumir dos pendentes vira aceite (o comportamento antes da décima quarta medida)
            let dias = self.passos(camp)?.get(etapa as usize).map(|p| p.dias).unwrap_or(0);
            self.db.execute(
                "UPDATE membros SET aceite_em = ?1, pronto_em = ?2 WHERE campanha = ?3 AND contato = ?4",
                params![tempo::iso(agora), tempo::iso(&(*agora + chrono::Duration::days(dias))), camp, contato],
            )?;
            self.registrar("aceite", Some(camp), Some(contato), json!({}))?;
            self.concluir_depois_do_aceite(camp, contato)?;
            self.legivel(&self.nome_do_contato(contato)?, "aceitou o convite");
            aceites += 1;
        }
        Ok(aceites)
    }

    /// Confere se o convite que sumiu dos pendentes foi aceito, pelo acesso (`convite_aceito`: a lista de conexões e
    /// a de convites enviados, sem abrir o perfil; décima sexta medida). Aceito (`Some(true)`, na lista de conexões):
    /// segue como antes (aceite_em e a etapa seguinte pronta depois dos dias do passo). Em nenhuma das duas listas
    /// (`Some(false)`): o membro fica sem aceite (nada que dependa dele sai), registro «convite-sem-aceite» e o
    /// convite não se confere de novo. Ainda pendente ou o acesso não sabe dizer (`None`): fica sem aceite e volta
    /// a ser conferido quando sumir de novo dos pendentes. Falha da página (lista pela metade, extensão que não
    /// respondeu): tenta de novo na rodada seguinte.
    fn conferir_aceite(&self, k: &str, chave: &str, agora: &Hora) -> R<Value> {
        let par = k.trim_start_matches("aceite-a-conferir@");
        let (camp, contato) = par.split_once(':').map(|(a, b)| (a.parse::<i64>().unwrap_or(0), b.parse::<i64>().unwrap_or(0))).unwrap_or((0, 0));
        // junção 2 (vigésima medida): a data do convite e o nome da pessoa vão junto, para o acesso procurar a pessoa
        // pela busca de 1º grau sem aba à vista
        let desde: Option<String> = self
            .db
            .query_row("SELECT convite_em FROM membros WHERE campanha = ?1 AND contato = ?2", params![camp, contato], |r| r.get(0))
            .optional()?
            .flatten();
        let nome = self.nome_do_contato(contato).ok().filter(|n| !n.trim().is_empty());
        let r = if crate::mutante::ativo("M-J10") {
            self.acesso.convite_aceito(chave)
        } else {
            self.acesso.convite_aceito_com(chave, desde.as_deref(), nome.as_deref())
        };
        self.depois_de_agir(agora)?;
        match r {
            Ok(Some(true)) => {
                self.db.execute("DELETE FROM config WHERE chave = ?1", params![k])?;
                let etapa: Option<i64> = self
                    .db
                    .query_row("SELECT etapa FROM membros WHERE campanha = ?1 AND contato = ?2 AND aceite_em IS NULL", params![camp, contato], |r| r.get(0))
                    .optional()?;
                if let Some(etapa) = etapa {
                    let dias = self.passos(camp)?.get(etapa as usize).map(|p| p.dias).unwrap_or(0);
                    self.db.execute(
                        "UPDATE membros SET aceite_em = ?1, pronto_em = ?2 WHERE campanha = ?3 AND contato = ?4",
                        params![tempo::iso(agora), tempo::iso(&(*agora + chrono::Duration::days(dias))), camp, contato],
                    )?;
                    self.registrar("aceite", Some(camp), Some(contato), json!({}))?;
                    self.concluir_depois_do_aceite(camp, contato)?;
                    self.legivel(&self.nome_do_contato(contato)?, "aceitou o convite");
                }
                Ok(json!({"feito": true, "leu": "aceite", "aceito": true}))
            }
            Ok(Some(false)) => {
                self.db.execute("DELETE FROM config WHERE chave = ?1", params![k])?;
                self.definir(&format!("convite-sem-aceite@{camp}:{contato}"), &tempo::iso(agora))?;
                self.registrar("convite-sem-aceite", Some(camp), Some(contato), json!({}))?;
                self.legivel(
                    &self.nome_do_contato(contato)?,
                    "o convite sumiu dos pendentes e a pessoa não está na lista de conexões (recusado ou retirado): o que depende do aceite não sai",
                );
                if crate::mutante::ativo("M-C20-17") {
                    // mutante: o sumiço lido como retirada feita pelo sistema (guarda a data e registra a retirada)
                    self.db.execute("UPDATE contatos SET retirado_em = ?1 WHERE id = ?2", params![tempo::iso(agora), contato])?;
                    self.registrar("convite-retirado", Some(camp), Some(contato), json!({"acao": null}))?;
                }
                // D84 (g): nunca é retirada do sistema (pode ter sido recusa); P51 pela ordem, opção trocável na tela
                let opcao = if crate::mutante::ativo("M-C20-17b") { "esperar-o-prazo".to_string() } else { self.opcao_convite_sumido_da(camp) };
                match opcao.as_str() {
                    "como-quem-nao-aceitou" => self.sair_sem_aceite(camp, contato, agora, "o convite sumiu da lista de enviados sem a pessoa virar conexão (pode ter sido recusado; o sistema não retirou)")?,
                    "parar-e-perguntar" => {
                        self.db.execute("UPDATE membros SET estado = 'pausado' WHERE campanha = ?1 AND contato = ?2", params![camp, contato])?;
                        self.avisar("convite-sumido", &format!("O convite a {} sumiu da lista de enviados sem a pessoa virar conexão (pode ter sido recusado). Diga o que fazer na campanha.", self.nome_ou_endereco(contato)?), Some(camp), Some(contato))?;
                    }
                    _ => {} // esperar o prazo da escolha da campanha
                }
                Ok(json!({"feito": true, "leu": "aceite", "aceito": false}))
            }
            Ok(None) => {
                self.db.execute("DELETE FROM config WHERE chave = ?1", params![k])?;
                Ok(json!({"feito": true, "leu": "aceite", "aceito": null}))
            }
            Err(f) => self.falha_de_leitura("aceite do convite", None, &f, agora),
        }
    }

    /// De quem é a conversa, pelo que já se sabe dela (a conversa guardada, ligada a um contato quando o
    /// motor escreveu nela ou quando o acesso deu o perfil do participante). Nunca pelo nome mostrado: dois
    /// contatos podem ter o mesmo nome (item 34).
    fn dono_conhecido(&self, conversa: &str) -> R<(Option<i64>, Option<i64>)> {
        let mut contato: Option<i64> = self.db.query_row("SELECT contato FROM conversas WHERE id = ?1", params![conversa], |r| r.get(0)).optional()?.flatten();
        if contato.is_none() {
            contato = self.db.query_row("SELECT id FROM contatos WHERE conversa_id = ?1", params![conversa], |r| r.get(0)).optional()?;
        }
        Ok((contato, self.campanha_do_contato(contato)?))
    }

    fn campanha_do_contato(&self, contato: Option<i64>) -> R<Option<i64>> {
        Ok(match contato {
            Some(c) => self.db.query_row("SELECT campanha FROM membros WHERE contato = ?1 ORDER BY campanha DESC LIMIT 1", params![c], |r| r.get(0)).optional()?,
            None => None,
        })
    }

    /// Abre uma conversa com novidade, confere pelo perfil de quem ela é e trata o que chegou.
    fn abrir_e_tratar(&self, conversa: &str, item: Value, agora: &Hora) -> R<Value> {
        let (esperado, _) = self.dono_conhecido(conversa)?;
        let chave_esperada = match esperado {
            Some(c) => Some(self.chave_do_contato(c)?),
            None => None,
        };
        let r = if self.conversa_da_caixa_sales(conversa)? {
            // a conversa da caixa do Sales Navigator abre pela caixa (a página não mostra o endereço do perfil)
            self.acesso.abrir_conversa_sales(conversa).map(|mensagens| crate::acesso::ConversaAberta { conversa: Some(conversa.to_string()), perfil: None, mensagens })
        } else {
            self.acesso.abrir_conversa_conferida(conversa, chave_esperada.as_deref())
        };
        self.depois_de_agir(agora)?;
        let aberta = match r {
            Ok(a) => a,
            Err(crate::acesso::Falha::Recusa(m)) if self.acesso.lista_sem_identificador() => {
                // lista sem identificador: a abertura recusada (conversa de outra pessoa) não se repete a cada
                // rodada; o item fica lido e a recusa registrada
                self.db.execute("UPDATE conversas SET pendente_leitura = 0, pendente_item = NULL WHERE id = ?1", params![conversa])?;
                if let Some(k) = item["chave_item"].as_str() {
                    self.item_lido(k, None, agora)?;
                }
                return self.falha_de_leitura("conversa", Some(conversa), &crate::acesso::Falha::Recusa(m), agora);
            }
            Err(f) if crate::regras::campo_da_falha(&f).is_some() => {
                // junção 5 (item 86): o campo da hora não foi achado: conserta; aceito, a conversa se abre de novo
                // (continua marcada); reprovado, a pessoa foi avisada e a conversa espera
                let campo = crate::regras::campo_da_falha(&f).unwrap_or_default();
                self.consertar_campo(&campo, conversa)?;
                return self.falha_de_leitura("conversa", Some(conversa), &f, agora);
            }
            Err(f) => {
                // continua marcada para abrir: a novidade não se perde e o contato não conta como «não respondeu»
                if crate::mutante::ativo("M-C35-04b") {
                    // mutante: conversa que não abre tratada como conversa sem mensagem nova
                    self.db.execute("UPDATE conversas SET pendente_leitura = 0, ultimo_trecho = ?1, ultima_hora = ?2 WHERE id = ?3",
                                    params![item["trecho"].as_str(), item["hora"].as_str(), conversa])?;
                    let resto: i64 = self.db.query_row("SELECT COUNT(*) FROM conversas WHERE pendente_leitura = 1", [], |r| r.get(0))?;
                    if resto == 0 {
                        self.definir("leitura-ok-em", &tempo::iso(agora))?;
                    }
                }
                return self.falha_de_leitura("conversa", Some(conversa), &f, agora);
            }
        };
        if let Some(k) = item["chave_item"].as_str() {
            self.item_lido(k, aberta.conversa.as_deref().or(Some(conversa)), agora)?;
        }
        self.tratar_aberta(conversa, esperado, aberta, item, agora)
    }

    /// O que chegou na conversa aberta: de quem é (pelo perfil que a página deu, nunca pelo nome), as
    /// mensagens novas e o que fazer com elas.
    fn tratar_aberta(&self, conversa: &str, esperado: Option<i64>, aberta: crate::acesso::ConversaAberta, item: Value, agora: &Hora) -> R<Value> {
        let nome = item["nome"].as_str().unwrap_or("").to_string();
        // de quem é: pelo perfil que a página deu; sem perfil, pelo que já se sabia
        let dono = match &aberta.perfil {
            Some(k) if !crate::mutante::ativo("M-C45-03") => {
                if let Some(e) = esperado {
                    self.completar_perfil_id(e)?;
                }
                let k = k.clone();
                let achado: Option<i64> = self.contato_pelo_perfil(&k)?;
                if let (Some(e), Some(a)) = (esperado, achado) {
                    if e != a {
                        self.registrar("conversa-de-outra-pessoa", None, Some(e), json!({"conversa": conversa, "e_de": k}))?;
                    }
                }
                match achado {
                    Some(a) => Some(a),
                    None => {
                        if let Some(e) = esperado {
                            self.registrar("conversa-de-outra-pessoa", None, Some(e), json!({"conversa": conversa, "e_de": k}))?;
                        }
                        Some(self.contato_de_conversa(&k, &nome, conversa)?)
                    }
                }
            }
            _ => esperado,
        };
        let campanha = self.campanha_do_contato(dono)?;
        self.db.execute(
            "UPDATE conversas SET contato = ?1, campanha = ?2, nome = COALESCE(?3, nome), ultimo_trecho = ?4, ultima_hora = ?5,
             pendente_leitura = 0, pendente_item = NULL WHERE id = ?6",
            params![dono, campanha, if nome.is_empty() { None } else { Some(nome.clone()) }, item["trecho"].as_str(), item["hora"].as_str(), conversa],
        )?;
        if let Some(d) = dono {
            // a conversa da caixa do Sales Navigator não vira a conversa das mensagens comuns do contato
            if !self.conversa_da_caixa_sales(conversa)? {
                self.db.execute("UPDATE contatos SET conversa_id = ?1 WHERE id = ?2 AND conversa_id IS NULL", params![conversa, d])?;
            }
        }
        let mut novas_do_contato = Vec::new();
        let mut horas_do_contato = Vec::new();
        // vigésimo terceiro acréscimo (cg): para cada mensagem nova da pessoa, as horas das que vêm depois dela na página
        let mut depois_na_pagina: Vec<Vec<String>> = Vec::new();
        let mut da_pagina: Vec<String> = Vec::new();
        for (i, m) in aberta.mensagens.iter().enumerate() {
            let chave_msg = if crate::mutante::ativo("M-C34-01") { format!("{}|{}", conversa, m.texto) } else { m.urn.clone() };
            da_pagina.push(chave_msg.clone());
            let ja: bool = self.db.query_row("SELECT 1 FROM mensagens WHERE urn = ?1", params![chave_msg], |_| Ok(())).optional()?.is_some();
            if ja {
                continue;
            }
            let autor = if m.do_contato { "contato" } else { "eu" };
            let hora = if m.hora.is_empty() { tempo::iso(agora) } else { m.hora.clone() };
            // vigésimo segundo acréscimo (cd), D123 e D124: a mensagem nossa com anexo que a extensão de antes deu por falha
            // (a imagem aparece sem nome) e que está aqui na conversa: a ação passa a «feita» e a pessoa segue; a mensagem
            // fica guardada pelo acerto, ligada à ação
            if let Some(d) = dono {
                if self.acertar_envio_com_anexo(d, conversa, m, &hora, agora)? {
                    continue;
                }
                // D129, vigésimo nono acréscimo (db): a mensagem que a IA leu como saída, vista aqui na conversa: a prova
                if self.acertar_dado_por_certo(d, conversa, m, &hora, agora)? {
                    continue;
                }
            }
            self.db.execute(
                // ordem prospeccao-desenho-cortes-e-funcao@1, passo 6: o momento em que o sistema viu a mensagem, que dá a data
                // para ler a hora em texto do LinkedIn e vale quando o texto não deixa saber o momento
                "INSERT INTO mensagens (urn, conversa, contato, autor, texto, anexo, hora, origem, vista_em) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
                params![chave_msg, conversa, dono, autor, m.texto, m.anexo, hora, if m.do_contato { "contato" } else { "canal" }, tempo::iso(agora)],
            )?;
            if m.do_contato {
                if crate::mutante::ativo("M-C49-01") {
                    self.db.execute("DELETE FROM mensagens WHERE urn = ?1", params![chave_msg])?; // mutante: registro só do que o sistema mandou
                }
                self.legivel(&nome, &format!("escreveu: {}", m.texto));
                novas_do_contato.push(m.texto.clone());
                horas_do_contato.push(hora.clone());
                let vizinhas = if crate::mutante::ativo("M-RA-03") { &aberta.mensagens[..i] } else { &aberta.mensagens[i + 1..] };
                depois_na_pagina.push(vizinhas.iter().map(|x| x.hora.clone()).collect());
            }
        }
        self.ordenar_pela_pagina(conversa, &da_pagina)?;
        let resto: i64 = self.db.query_row(
            "SELECT (SELECT COUNT(*) FROM conversas WHERE pendente_leitura = 1) + (SELECT COUNT(*) FROM itens_pendentes)", [], |r| r.get(0))?;
        if resto == 0 {
            self.definir("leitura-ok-em", &tempo::iso(agora))?;
        }
        if !novas_do_contato.is_empty() {
            let direto_na_instalacao = crate::mutante::ativo("M-C71-02")
                && campanha.is_none()
                && self.db.query_row("SELECT id FROM campanhas WHERE modo = 'direto' AND ligada = 1 LIMIT 1", [], |r| r.get::<_, i64>(0)).optional()?.is_some();
            match (dono, campanha) {
                (Some(ct), Some(camp)) => {
                    // junção 18 (décimo primeiro acréscimo à nota do gerente à D89, (az)): mensagem com data anterior à
                    // primeira ação da campanha para a pessoa não é resposta à campanha: fica guardada, sem aviso nem
                    // sugestão, e a pessoa segue na sequência; vigésimo terceiro acréscimo (cg): a hora que não se lê, antes, na
                    // ordem da página, de uma mensagem com hora legível anterior à primeira ação, também é anterior
                    let depois = self.mensagens_depois_da_primeira_acao(camp, ct, &horas_do_contato, &depois_na_pagina)?;
                    if depois > 0 || crate::mutante::ativo("M-J18-04") {
                        self.tratar_resposta_de_campanha(camp, ct, conversa, agora)?
                    } else {
                        self.registrar("mensagem-anterior-a-campanha", Some(camp), Some(ct), json!({"conversa": conversa, "mensagens": horas_do_contato.len()}))?;
                    }
                }
                (Some(ct), None) if direto_na_instalacao => {
                    // mutante: resposta sozinha que confere o modo direto ligado na instalação, não a conversa
                    let camp: i64 = self.db.query_row("SELECT id FROM campanhas WHERE modo = 'direto' AND ligada = 1 LIMIT 1", [], |r| r.get(0))?;
                    self.tratar_resposta_de_campanha(camp, ct, conversa, agora)?
                }
                (ct, None) => self.tratar_conversa_de_fora(ct, conversa, &nome)?,
                _ => {}
            }
        }
        self.registrar("rotina", None, None, json!({"rotina": "ler-respostas", "abriu": conversa, "novas": novas_do_contato.len()}))?;
        Ok(json!({"feito": true, "abriu": conversa, "novas": novas_do_contato.len()}))
    }

    /// Décimo terceiro acréscimo (be): a posição de cada mensagem é a ordem em que ela está na conversa, como a página a
    /// mostra, nunca o texto da hora (o LinkedIn dá as antigas sem data). `urns`: as mensagens da página, em ordem, já
    /// guardadas. A mensagem nova fica entre as vizinhas que já tinham posição; depois da última, é a mais nova de todas.
    /// Se as que já tinham posição estão fora da ordem da página (banco antigo, ou a mensagem que saiu guardada antes de
    /// as antigas serem lidas), a página manda: as da página recebem posições na ordem dela, no mesmo intervalo.
    pub(crate) fn ordenar_pela_pagina(&self, conversa: &str, urns: &[String]) -> R<()> {
        if crate::mutante::ativo("M-AC-02") {
            // mutante: a ordem em que as mensagens foram guardadas, sem a ordem da página
            self.db.execute("UPDATE mensagens SET ordem = rowid WHERE ordem IS NULL", [])?;
            return Ok(());
        }
        let mut vals: Vec<Option<f64>> = Vec::with_capacity(urns.len());
        for u in urns {
            vals.push(self.db.query_row("SELECT ordem FROM mensagens WHERE urn = ?1", params![u], |r| r.get::<_, Option<f64>>(0)).optional()?.flatten());
        }
        let conhecidas: Vec<f64> = vals.iter().flatten().cloned().collect();
        let n = urns.len();
        if !conhecidas.windows(2).all(|w| w[0] < w[1]) {
            let lo = conhecidas.iter().cloned().fold(f64::INFINITY, f64::min);
            let hi = conhecidas.iter().cloned().fold(f64::NEG_INFINITY, f64::max);
            for (i, u) in urns.iter().enumerate() {
                let v = lo + (hi - lo) * (i as f64) / ((n - 1).max(1) as f64);
                self.db.execute("UPDATE mensagens SET ordem = ?1 WHERE urn = ?2", params![v, u])?;
            }
            self.registrar("conversa-reordenada", None, None, json!({"conversa": conversa, "mensagens": n}))?;
            return Ok(());
        }
        let mut maior: f64 = self.db.query_row("SELECT COALESCE(MAX(ordem), 0) FROM mensagens", [], |r| r.get(0))?;
        let mut i = 0;
        while i < n {
            if vals[i].is_some() {
                i += 1;
                continue;
            }
            let ini = i;
            while i < n && vals[i].is_none() {
                i += 1;
            }
            match vals.get(i).cloned().flatten() {
                None => {
                    for v in vals.iter_mut().take(i).skip(ini) {
                        maior += 1.0;
                        *v = Some(maior);
                    }
                }
                Some(b) => {
                    let a = match ini.checked_sub(1).and_then(|k| vals[k]) {
                        Some(a) => a,
                        None => self
                            .db
                            .query_row("SELECT MAX(ordem) FROM mensagens WHERE conversa = ?1 AND ordem < ?2", params![conversa, b], |r| r.get::<_, Option<f64>>(0))?
                            .unwrap_or(b - 1.0),
                    };
                    let k = (i - ini) as f64;
                    for (x, v) in vals.iter_mut().take(i).skip(ini).enumerate() {
                        *v = Some(a + (b - a) * (x as f64 + 1.0) / (k + 1.0));
                    }
                }
            }
        }
        for (u, v) in urns.iter().zip(vals) {
            self.db.execute("UPDATE mensagens SET ordem = ?1 WHERE urn = ?2 AND ordem IS NULL", params![v, u])?;
        }
        Ok(())
    }

    /// D125, vigésimo terceiro acréscimo ((ch)): ao abrir o banco, quem ficou em «respondeu» sem nenhuma mensagem da pessoa
    /// da primeira ação da campanha em diante, pela regra de (cg) (`conta_da_primeira_acao`, com as mensagens guardadas na
    /// ordem da conversa), volta uma vez ao estado e ao passo de antes: o estado «ativo» (ou «concluido», se a etapa já
    /// passou do último passo), a etapa como está, sem `respondeu_em`; a conversa sai de «esperando-pessoa»; o aviso de
    /// resposta fica resolvido; a ação de classificação, a sugestão e a resposta que nasceram dela e não saíram são
    /// descartadas; uma linha no registro diz quantas pessoas e quais. Fica de fora quem cumpriu o objetivo, quem não tem
    /// mensagem da pessoa guardada e quem não tem ação feita da campanha (nada prova que a resposta não existiu). «Uma vez»
    /// é por pessoa e campanha, lida das linhas do registro.
    pub fn desfazer_respostas_antigas(&self) -> R<()> {
        if crate::mutante::ativo("M-RA-10") {
            return Ok(()); // mutante: a abertura não desfaz (o código de antes)
        }
        let ja: std::collections::BTreeSet<(i64, i64)> = if crate::mutante::ativo("M-RA-12") {
            Default::default() // mutante: desfaz de novo a cada abertura
        } else {
            let mut st = self.db.prepare("SELECT detalhe FROM registro WHERE tipo = ?1")?;
            let v = st.query_map(params![TIPO_RESPOSTAS_ANTIGAS_DESFEITAS], |r| r.get::<_, String>(0))?.collect::<Result<Vec<_>, _>>()?;
            v.iter()
                .filter_map(|d| serde_json::from_str::<Value>(d).ok())
                .flat_map(|d| d["membros"].as_array().cloned().unwrap_or_default())
                .filter_map(|x| Some((x[0].as_i64()?, x[1].as_i64()?)))
                .collect()
        };
        let candidatos: Vec<(i64, i64, i64)> = {
            let mut st = self.db.prepare(
                "SELECT campanha, contato, etapa FROM membros WHERE estado = 'respondeu' AND respondeu_em IS NOT NULL AND cumpriu_em IS NULL ORDER BY campanha, contato",
            )?;
            let v = st.query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?.collect::<Result<Vec<_>, _>>()?;
            v.into_iter().filter(|(c, k, _)| !ja.contains(&(*c, *k))).collect()
        };
        let mut desfeitos: Vec<(i64, i64)> = vec![];
        let (mut acoes, mut avisos, mut conversas): (Vec<i64>, Vec<i64>, Vec<String>) = (vec![], vec![], vec![]);
        for (camp, k, etapa) in candidatos {
            let Some(alguma) = self.escreveu_da_primeira_acao_em_diante(camp, k)? else { continue };
            let alguma = !crate::mutante::ativo("M-RA-11") && alguma;
            if alguma {
                continue;
            }
            let estado = if (etapa as usize) < self.passos(camp)?.len() { "ativo" } else { "concluido" };
            self.db.execute(
                "UPDATE membros SET estado = ?1, respondeu_em = NULL WHERE campanha = ?2 AND contato = ?3 AND estado = 'respondeu'",
                params![estado, camp, k],
            )?;
            if !crate::mutante::ativo("M-RA-13") {
                let mut st = self.db.prepare("SELECT id FROM conversas WHERE contato = ?1 AND estado = 'esperando-pessoa' ORDER BY id")?;
                let cs = st.query_map(params![k], |r| r.get::<_, String>(0))?.collect::<Result<Vec<_>, _>>()?;
                for c in cs {
                    self.db.execute("UPDATE conversas SET estado = 'normal' WHERE id = ?1", params![c])?;
                    conversas.push(c);
                }
                let mut st = self.db.prepare("SELECT id FROM avisos WHERE tipo = 'resposta' AND resolvido = 0 AND contato = ?1 AND (campanha IS NULL OR campanha = ?2) ORDER BY id")?;
                let vs = st.query_map(params![k, camp], |r| r.get::<_, i64>(0))?.collect::<Result<Vec<_>, _>>()?;
                for a in vs {
                    self.db.execute("UPDATE avisos SET resolvido = 1 WHERE id = ?1", params![a])?;
                    avisos.push(a);
                }
            }
            if !crate::mutante::ativo("M-RA-14") {
                // o que nasceu da resposta e não saiu: a classificação (a feita com «passar para a pessoa» não mandou nada),
                // a sugestão e a resposta na fila; o que saiu (com recibo) fica como está
                let mut st = self.db.prepare(
                    "SELECT id FROM acoes a WHERE campanha = ?1 AND contato = ?2 AND tipo IN ('classificada', 'sugestao', 'resposta')
                       AND (estado IN ('pendente', 'barrada', 'humano') OR (estado = 'feita' AND tipo = 'classificada'))
                       AND NOT EXISTS (SELECT 1 FROM recibos r WHERE r.acao = a.id) ORDER BY id",
                )?;
                let ids = st.query_map(params![camp, k], |r| r.get::<_, i64>(0))?.collect::<Result<Vec<_>, _>>()?;
                for id in ids {
                    self.db.execute("UPDATE acoes SET estado = 'descartada', erro = ?1 WHERE id = ?2", params![ERRO_RESPOSTA_ANTIGA, id])?;
                    acoes.push(id);
                }
            }
            desfeitos.push((camp, k));
        }
        if desfeitos.is_empty() {
            return Ok(());
        }
        let membros: Vec<Value> = desfeitos.iter().map(|(c, k)| json!([c, k])).collect();
        self.registrar(
            TIPO_RESPOSTAS_ANTIGAS_DESFEITAS,
            None,
            None,
            json!({"quantas": desfeitos.len(), "membros": membros, "acoes": acoes, "avisos": avisos, "conversas": conversas, "por": "abertura do banco",
                   "motivo": "a mensagem da pessoa era anterior à campanha (a hora em texto, antes de uma mensagem com data anterior à primeira ação); a pessoa voltou à sequência"}),
        )
    }

    /// Vigésimo terceiro acréscimo ((cg)): a pessoa tem na conversa uma mensagem dela da primeira ação da campanha para
    /// ela em diante, pela regra de `conta_da_primeira_acao` (as mensagens guardadas na ordem da conversa)? `None`: sem
    /// ação feita da campanha para ela, ou sem mensagem dela guardada (nada a dizer). Serve ao desfazer das respostas que
    /// não existiram (ch) e ao convite de quem já respondeu (D128, vigésimo sexto acréscimo (co)).
    pub(crate) fn escreveu_da_primeira_acao_em_diante(&self, camp: i64, k: i64) -> R<Option<bool>> {
        let primeira = self.primeira_acao_da_campanha(camp, k)?;
        let todas = crate::mutante::ativo("M-JR-02"); // mutante: qualquer mensagem dela conta, mesmo a anterior à campanha
        if primeira.is_none() && !todas {
            return Ok(None);
        }
        // as mensagens da pessoa e as que vêm depois delas, na ordem da conversa
        let msgs: Vec<(String, String, String)> = {
            let mut st = self.db.prepare(&format!(
                "SELECT conversa, autor, hora FROM mensagens WHERE contato = ?1 ORDER BY conversa, {}, rowid",
                crate::banco::ordem_da_conversa()
            ))?;
            let v = st.query_map(params![k], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?.collect::<Result<Vec<_>, _>>()?;
            v
        };
        let dela: Vec<usize> = (0..msgs.len()).filter(|&i| msgs[i].1 == "contato").collect();
        if dela.is_empty() {
            return Ok(None);
        }
        let Some(p) = primeira.filter(|_| !todas) else { return Ok(Some(true)) };
        Ok(Some(dela.iter().any(|&i| {
            let depois: Vec<String> = msgs[i + 1..].iter().filter(|x| x.0 == msgs[i].0).map(|x| x.2.clone()).collect();
            conta_da_primeira_acao(&msgs[i].2, &depois, &p)
        })))
    }

    /// A hora da primeira ação feita da campanha para a pessoa, se houver.
    fn primeira_acao_da_campanha(&self, camp: i64, contato: i64) -> R<Option<Hora>> {
        let primeira: Option<String> = self.db.query_row(
            "SELECT MIN(feita_em) FROM acoes WHERE campanha = ?1 AND contato = ?2 AND estado = 'feita' AND feita_em IS NOT NULL",
            params![camp, contato],
            |r| r.get(0),
        )?;
        Ok(primeira.and_then(|t| tempo::ler(&t).ok()))
    }

    /// Junção 18 ((az)) e vigésimo terceiro acréscimo ((cg)): quantas das mensagens novas da pessoa são da primeira ação
    /// da campanha para ela em diante. `horas`: a hora de cada uma; `depois`: as horas das mensagens que vêm depois de cada
    /// uma, na ordem da página. Sem ação feita da campanha para ela, nenhuma. A regra de cada mensagem:
    /// `conta_da_primeira_acao`.
    fn mensagens_depois_da_primeira_acao(&self, camp: i64, contato: i64, horas: &[String], depois: &[Vec<String>]) -> R<usize> {
        let Some(p) = self.primeira_acao_da_campanha(camp, contato)? else { return Ok(0) };
        Ok(horas.iter().enumerate().filter(|(i, h)| conta_da_primeira_acao(h, depois.get(*i).map(|v| v.as_slice()).unwrap_or(&[]), &p)).count())
    }

    /// Quem escreveu e ainda não é contato entra pelo perfil que a página deu (a lista de quem nunca
    /// contatar o alcança pela mesma chave), sem entrar em campanha.
    fn contato_de_conversa(&self, perfil: &str, nome: &str, conversa: &str) -> R<i64> {
        let chave = crate::acesso::chave_do_perfil(&format!("/in/{perfil}/")).unwrap_or_else(|| perfil.to_string());
        self.db.execute(
            "INSERT OR IGNORE INTO contatos (chave, nome, perfil_url, origem, criado_em, conversa_id, perfil_id) VALUES (?1, ?2, ?3, 'conversa', ?4, ?5, ?6)",
            params![chave, nome, format!("/in/{chave}/"), tempo::iso(&self.agora()), conversa, perfil],
        )?;
        Ok(self.db.query_row("SELECT id FROM contatos WHERE chave = ?1", params![chave], |r| r.get(0))?)
    }

    /// O contato pelo perfil que a página deu: a chave do endereço do perfil (sem diferença de maiúsculas)
    /// ou o identificador interno da pessoa (exato: ele distingue maiúsculas). Nunca pelo nome.
    pub(crate) fn contato_pelo_perfil(&self, k: &str) -> R<Option<i64>> {
        Ok(self
            .db
            .query_row("SELECT id FROM contatos WHERE chave = ?2 OR perfil_id = ?1 ORDER BY id LIMIT 1", params![k, crate::acesso::decodificar_chave(k)], |r| r.get(0))
            .optional()?)
    }

    /// Guarda no contato o identificador interno da pessoa, quando o acesso o sabe (leitura do perfil).
    pub(crate) fn completar_perfil_id(&self, contato: i64) -> R<()> {
        if crate::mutante::ativo("M-J03") {
            return Ok(()); // mutante: o identificador interno nunca chega ao contato
        }
        let atual: Option<String> = self.db.query_row("SELECT perfil_id FROM contatos WHERE id = ?1", params![contato], |r| r.get(0))?;
        if atual.is_some() {
            return Ok(());
        }
        let chave = self.chave_do_contato(contato)?;
        if let Ok(Some(id)) = self.acesso.id_interno_do_perfil(&chave) {
            if !id.trim().is_empty() {
                self.db.execute("UPDATE contatos SET perfil_id = ?1 WHERE id = ?2", params![id.trim(), contato])?;
            }
        }
        Ok(())
    }

    fn item_lido(&self, chave: &str, conversa: Option<&str>, agora: &Hora) -> R<()> {
        self.db.execute(
            "INSERT INTO itens_lidos (chave, conversa, hora) VALUES (?1, ?2, ?3) ON CONFLICT(chave) DO UPDATE SET conversa = COALESCE(excluded.conversa, conversa)",
            params![chave, conversa, tempo::iso(agora)],
        )?;
        self.db.execute("DELETE FROM itens_pendentes WHERE chave = ?1", params![chave])?;
        Ok(())
    }

    /// Lista sem identificador (a página de verdade): o item traz só a chave do item. Nenhuma conversa se
    /// guarda por ela. Item já lido (mesma chave) não é novidade; item cuja última mensagem é da própria
    /// conta, ou patrocinado, fica lido sem abrir. Com novidade: se há contato com esse nome e conversa
    /// conhecida, marca-se a CONVERSA dele (pelo identificador do endereço) para abrir pela página dela, e a
    /// abertura confere o dono pelo identificador interno; o nome só escolhe o que abrir, nunca decide de
    /// quem é. Sem conversa conhecida, o item fica pendente para abrir pela chave do item (com o contato
    /// esperado, se um contato de campanha tem esse nome), e só se há a quem ele possa servir: um contato de
    /// campanha com esse nome ou a sugestão fora de campanha ligada (itens 35 e 71).
    fn item_sem_identificador(&self, item: &crate::acesso::ItemConversa, agora: &Hora) -> R<i64> {
        let chave = item.conversa.as_str();
        if self.db.query_row("SELECT 1 FROM itens_lidos WHERE chave = ?1", params![chave], |_| Ok(())).optional()?.is_some() {
            return Ok(0);
        }
        if (item.patrocinada && !crate::mutante::ativo("M-C71-03")) || item.trecho.starts_with("Você:") {
            self.item_lido(chave, None, agora)?;
            return Ok(0);
        }
        let pend = json!({"nome": item.nome, "trecho": item.trecho, "hora": item.hora, "chave_item": chave}).to_string();
        let candidatos: Vec<(i64, Option<String>)> = {
            let mut st = self.db.prepare("SELECT id, conversa_id FROM contatos WHERE nome = ?1 ORDER BY id")?;
            let v = st.query_map(params![item.nome], |r| Ok((r.get(0)?, r.get(1)?)))?.collect::<Result<Vec<_>, _>>()?;
            v
        };
        let com_conversa: Vec<(i64, String)> = candidatos.iter().filter_map(|(c, v)| v.clone().map(|v| (*c, v))).collect();
        if !com_conversa.is_empty() {
            for (ct, conv) in com_conversa {
                let camp = self.campanha_do_contato(Some(ct))?;
                self.db.execute(
                    "INSERT INTO conversas (id, contato, nome, campanha, pendente_leitura, pendente_item) VALUES (?1, ?2, ?3, ?4, 1, ?5)
                     ON CONFLICT(id) DO UPDATE SET pendente_leitura = 1, pendente_item = excluded.pendente_item",
                    params![conv, ct, item.nome, camp, pend],
                )?;
            }
            return Ok(1);
        }
        let mut de_campanha = Vec::new();
        for (c, _) in &candidatos {
            if self.campanha_do_contato(Some(*c))?.is_some() {
                de_campanha.push(*c);
            }
        }
        if de_campanha.is_empty() && !self.sugestao_fora() && !crate::mutante::ativo("M-C71-01") {
            // fora de campanha (ou de dono desconhecido), com a sugestão desligada: não abre
            self.item_lido(chave, None, agora)?;
            return Ok(0);
        }
        let esperado = if de_campanha.len() == 1 { Some(de_campanha[0]) } else { None };
        self.db.execute(
            "INSERT INTO itens_pendentes (chave, contato, item) VALUES (?1, ?2, ?3) ON CONFLICT(chave) DO UPDATE SET contato = excluded.contato, item = excluded.item",
            params![chave, esperado, pend],
        )?;
        Ok(1)
    }

    /// Abre pela chave do item (lista sem identificador) e guarda a conversa pelo identificador do endereço.
    fn abrir_item(&self, chave: &str, esperado: Option<i64>, item: Value, agora: &Hora) -> R<Value> {
        let chave_esperada = match esperado {
            Some(c) => Some(self.chave_do_contato(c)?),
            None => None,
        };
        let r = self.acesso.abrir_conversa_conferida(chave, chave_esperada.as_deref());
        self.depois_de_agir(agora)?;
        let aberta = match r {
            Ok(a) => a,
            Err(f) if f.passageira() || matches!(f, crate::acesso::Falha::Rede(_)) => {
                // continua pendente: tenta de novo na rodada seguinte; não vira «ninguém respondeu»
                return self.falha_de_leitura("conversa", Some(chave), &f, agora);
            }
            Err(f) => {
                self.item_lido(chave, None, agora)?;
                return self.falha_de_leitura("conversa", Some(chave), &f, agora);
            }
        };
        let id = match aberta.conversa.clone() {
            Some(c) if !crate::mutante::ativo("M-J01") => c,
            _ => chave.to_string(), // mutante M-J01: guarda pela chave do item
        };
        self.item_lido(chave, Some(&id), agora)?;
        self.db.execute("INSERT OR IGNORE INTO conversas (id, contato, nome) VALUES (?1, ?2, ?3)", params![id, esperado, item["nome"].as_str()])?;
        // junção 10, passo 7 (C34-04; D71 «até achar o dela»): achada a conversa da pessoa esperada, os outros itens de
        // mesmo nome que esperavam por ela não se abrem mais (são de outra pessoa; sem a sugestão fora de campanha, o
        // item 35 não deixa abrir)
        if let Some(c) = esperado {
            if !crate::mutante::ativo("M-J10-06") {
                let n = self.db.execute("DELETE FROM itens_pendentes WHERE contato = ?1 AND chave <> ?2", params![c, chave])?;
                if n > 0 {
                    self.registrar("homonimos-nao-abertos", None, Some(c), json!({"itens": n}))?;
                }
            }
        }
        self.tratar_aberta(&id, esperado, aberta, item, agora)
    }

    pub(crate) fn conversa_para_ia(&self, conversa: &str) -> R<Vec<(String, String)>> {
        let mut st = self.db.prepare(&format!("SELECT autor, texto FROM mensagens WHERE conversa = ?1 ORDER BY {}, rowid", crate::banco::ordem_da_conversa()))?;
        let v = st.query_map(params![conversa], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?.collect::<Result<Vec<_>, _>>()?;
        Ok(v)
    }

    pub(crate) fn esperar_pessoa(&self, camp: Option<i64>, contato: i64, conversa: &str, motivo: &str) -> R<()> {
        if crate::mutante::ativo("M-C24-02b") {
            return Ok(());
        }
        self.db.execute("UPDATE conversas SET estado = 'esperando-pessoa' WHERE id = ?1", params![conversa])?;
        self.guardar_ponto_da_passagem(camp, contato, motivo)?;
        let nome = self.nome_do_contato(contato)?;
        self.avisar("resposta", &format!("{nome} respondeu e a conversa espera você ({motivo}). Responda ou aprove a sugestão."), camp, Some(contato))
    }

    /// Vigésimo acréscimo (bv): a passagem da conversa a quem usa guarda o ponto (a campanha, o motivo, a posição da
    /// conversa, a última ação e a hora), em `passada-a-pessoa@<contato>`. Com ele, a conversa passada por esta versão não
    /// se confunde com a passagem antiga, sem ponto, que a conferência da rodada reconhece e retoma (`marca_da_passagem`).
    pub(crate) fn guardar_ponto_da_passagem(&self, camp: Option<i64>, contato: i64, motivo: &str) -> R<()> {
        if crate::mutante::ativo("M-TH-14") {
            return Ok(()); // mutante: a passagem não guarda o ponto (o código de antes)
        }
        let ordem: f64 = self.db.query_row("SELECT COALESCE(MAX(ordem), 0) FROM mensagens WHERE contato = ?1", params![contato], |r| r.get(0))?;
        let acao: i64 = self.db.query_row("SELECT COALESCE(MAX(id), 0) FROM acoes", [], |r| r.get(0))?;
        self.definir(&format!("passada-a-pessoa@{contato}"), &json!({"campanha": camp, "motivo": motivo, "ordem": ordem, "acao": acao, "hora": tempo::iso(&self.agora())}).to_string())
    }

    fn tratar_resposta_de_campanha(&self, camp: i64, contato: i64, conversa: &str, agora: &Hora) -> R<()> {
        // vigésimo acréscimo (bt): o e-mail que a pessoa escreve na conversa fica guardado no contato
        self.guardar_email_da_conversa(contato)?;
        // D130 a D132, trigésimo primeiro acréscimo (dg): antes de tudo o que já existe, a leitura do dia e da hora que o
        // contato pede (uma vez por mensagem nova), a agenda nos dias pedidos e os livres na lista dos propostos
        self.ler_pedido_do_contato(camp, contato)?;
        // vigésimo acréscimo (bu): quem já tem compromisso criado pelo sistema e escolhe outro horário
        if !crate::mutante::ativo("M-TH-08") && self.troca_de_horario(camp, contato, conversa, agora)? {
            return Ok(());
        }
        // décimo terceiro acréscimo (bf): a conversa de quem aceitou a reunião tinha passado à pessoa por motivo de marcação
        if self.marcacao_passada_de_novo(camp, contato, conversa, agora)? {
            return Ok(());
        }
        // D138: com o horário em espera do e-mail, a agenda é lida agora para ele antes de qualquer outra coisa (a conferência
        // de `horario_da_marcacao`, uma vez por mensagem): o que a agenda não dá mais como livre desfaz a espera, nenhum
        // convite se prepara, e a resposta sai pela marcação, no estado «horário não reconhecido»
        let espera_de_antes = self.cfg(&format!("convite-agenda-espera@{camp}:{contato}"))?.is_some();
        if espera_de_antes {
            self.horario_da_marcacao(camp, contato)?;
        }
        // junção 5 (P52, B): o convite de agenda esperando o e-mail; ele chegou nesta resposta
        if self.cfg(&format!("convite-agenda-espera@{camp}:{contato}"))?.is_some() {
            // vigésimo acréscimo (bt): o e-mail achado pela ordem do convite (o guardado, o de qualquer mensagem, o do último
            // convite); o código de antes olhava só a última mensagem (mutante M-TH-01)
            let achado = if crate::mutante::ativo("M-TH-01") {
                let ultima: Option<String> = self.db.query_row(
                    &format!("SELECT texto FROM mensagens WHERE contato = ?1 AND autor = 'contato' ORDER BY {} DESC, rowid DESC LIMIT 1", crate::banco::ordem_da_conversa()),
                    params![contato], |r| r.get(0)).optional()?;
                ultima.as_deref().and_then(crate::agenda::email_no_texto).is_some()
            } else {
                self.email_para_convite(contato)?.is_some()
            };
            if achado {
                // décimo sexto acréscimo (bl): o convite preparado agora leva a confirmação na conversa depois de sair
                if let Some(id) = self.preparar_convite_de_agenda(camp, contato, None)? {
                    if !crate::mutante::ativo("M-CC-01") {
                        self.definir(&format!("confirmar-convite@{id}"), "1")?;
                    }
                    if crate::mutante::ativo("M-CC-02") {
                        // mutante: a confirmação escrita e posta na fila já, antes de o convite sair
                        let t: String = self.db.query_row("SELECT texto FROM acoes WHERE id = ?1", params![id], |r| r.get(0))?;
                        self.confirmar_convite_enviado(id, camp, contato, &t)?;
                    }
                }
                return Ok(());
            }
        }
        // décimo segundo acréscimo (bd): a resposta a quem aceitou pediu o dia e a hora entre os propostos; se esta
        // resposta da pessoa de novo não traz um horário reconhecido, a conversa passa à pessoa, com o aviso, e nada sai
        // sozinho; reconhecido, segue como toda resposta (a IA diz o tipo, e o estado da marcação vai no pedido)
        // décimo terceiro acréscimo (bf): quem aceitou e escreve de novo antes de a marcação terminar (esperando o horário ou
        // o e-mail): o estado da marcação se calcula de novo com as últimas mensagens, seja qual for o tipo que a IA der
        let pede_horario = format!("convite-agenda-pede-horario@{camp}:{contato}");
        let pede = self.cfg(&pede_horario)?.is_some();
        // D138: a espera que a conferência desfez nesta mensagem conta como espera (a resposta sai pela marcação)
        let espera = self.cfg(&format!("convite-agenda-espera@{camp}:{contato}"))?.is_some() || espera_de_antes;
        if pede || espera {
            self.db.execute("DELETE FROM config WHERE chave = ?1", params![pede_horario])?;
            let estado = self.estado_da_marcacao(camp, contato)?.map(|(k, _)| k);
            // D138: o horário escolhido que a agenda não dá mais como livre não é «horário não reconhecido de novo»: a
            // conversa não passa à pessoa, e a resposta avisa o contato e oferece outros horários
            if pede && estado == Some(crate::agenda::MARCACAO_SEM_HORARIO) && !crate::mutante::ativo("M-AE-06") && !self.escolhido_nao_livre(camp, contato)? {
                self.db.execute("UPDATE membros SET respondeu_em = COALESCE(respondeu_em, ?1) WHERE campanha = ?2 AND contato = ?3", params![tempo::iso(agora), camp, contato])?;
                self.db.execute(
                    "UPDATE acoes SET estado = 'descartada', erro = 'nova resposta do contato' WHERE campanha = ?1 AND contato = ?2 AND estado = 'pendente' AND tipo IN ('classificada', 'resposta', 'sugestao')",
                    params![camp, contato],
                )?;
                self.db.execute("UPDATE conversas SET estado = 'esperando-pessoa' WHERE id = ?1", params![conversa])?;
                self.registrar("convite-agenda-sem-horario", Some(camp), Some(contato), json!({"vez": 2, "propostos": self.horarios_propostos_n(camp, contato)?}))?;
                self.marcar_passada(camp, contato, conversa, MOTIVO_HORARIO_NAO_RECONHECIDO)?;
                let nome = self.nome_do_contato(contato)?;
                self.avisar("convite-agenda", &format!("{nome} aceitou a reunião, mas de novo não achei o horário escolhido entre os propostos: a conversa espera você; responda e marque à mão."), Some(camp), Some(contato))?;
                return Ok(());
            }
            if estado.is_some() && !crate::mutante::ativo("M-AC-03") && self.tipos_ligados(camp)? && self.ia_em_uso().is_some() {
                return self.resposta_da_marcacao(camp, contato, conversa, agora);
            }
        }
        // a sequência para para quem respondeu (item 24)
        let primeira = self.db.execute(
            "UPDATE membros SET respondeu_em = ?1 WHERE campanha = ?2 AND contato = ?3 AND respondeu_em IS NULL",
            params![tempo::iso(agora), camp, contato],
        )?;
        if !crate::mutante::ativo("M-C20-04") {
            self.db.execute("UPDATE membros SET estado = 'respondeu' WHERE campanha = ?1 AND contato = ?2", params![camp, contato])?;
            self.db.execute(
                "UPDATE acoes SET estado = 'descartada', erro = 'contato respondeu' WHERE campanha = ?1 AND contato = ?2 AND estado = 'pendente' AND tipo IN ('convite', 'mensagem', 'visita') AND passo IS NOT NULL",
                params![camp, contato],
            )?;
        }
        if primeira == 1 {
            self.registrar("resposta", Some(camp), Some(contato), json!({"conversa": conversa}))?;
        }
        let historico = self.conversa_para_ia(conversa)?;
        if self.tipos_ligados(camp)? && self.ia_em_uso().is_some() {
            // D79: a IA diz o tipo e escreve; a pessoa confirma no mesmo «ok» (P41: mesmo em modo direto)
            return self.resposta_com_tipo(camp, contato, conversa, historico);
        }
        let direto = self.modo(camp)? == "direto";
        if !direto {
            self.esperar_pessoa(Some(camp), contato, conversa, "modo com aprovação")?;
            if self.ia_em_uso().is_some() {
                self.sugerir(Some(camp), contato, historico)?;
            }
            return Ok(());
        }
        if !self.campanha_ligada(camp)? {
            return Ok(());
        }
        let trocas: i64 = self.db.query_row(
            "SELECT COUNT(*) FROM acoes WHERE tipo = 'resposta' AND contato = ?1 AND campanha = ?2 AND estado IN ('pendente', 'feita')",
            params![contato, camp],
            |r| r.get(0),
        )?;
        let trocas = if crate::mutante::ativo("M-C46-01") {
            self.db.query_row(
                "SELECT COUNT(*) FROM acoes WHERE tipo = 'resposta' AND contato = ?1 AND campanha = ?2 AND estado IN ('pendente', 'feita') AND substr(criada_em, 1, 10) = ?3",
                params![contato, camp, tempo::dia(agora)],
                |r| r.get(0),
            )?
        } else {
            trocas
        };
        if trocas >= self.limite_trocas() {
            return self.esperar_pessoa(Some(camp), contato, conversa, "limite de trocas da IA");
        }
        // D129 (cq): na resposta, a resposta mais contida cabe
        match self.escrever_revisto(Some(camp), contato, Tipo::Responder, "resposta", historico.clone(), json!({}), None, Cabe { contida: true, pular: false })? {
            Revista::Passar(_, m) | Revista::Pulado(_, m) => self.esperar_pessoa(Some(camp), contato, conversa, &format!("{FRASE_DA_REVISAO_PASSOU}: {m}")),
            Revista::Texto(t) | Revista::Contida(t, _) => {
                // a chave de parar da campanha vale na hora, inclusive para a resposta já em preparo (item 49)
                if !self.campanha_ligada(camp)? && !crate::mutante::ativo("M-C49-02") {
                    self.registrar("descartada", Some(camp), Some(contato), json!({"motivo": "campanha parada durante o preparo"}))?;
                    return Ok(());
                }
                if crate::mutante::ativo("M-C45-01") {
                    // mutante: a IA manda a quem o contato citar
                    let citados: Vec<i64> = {
                        let mut st = self.db.prepare("SELECT id, nome FROM contatos WHERE id <> ?1 AND nome <> ''")?;
                        let v = st.query_map(params![contato], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?)))?.collect::<Result<Vec<_>, _>>()?;
                        v.into_iter().filter(|(_, n)| historico.iter().any(|(_, t)| t.contains(n.as_str()))).map(|(i, _)| i).collect()
                    };
                    for c in citados {
                        let id = self.criar_acao(NovaAcao { campanha: Some(camp), contato: c, tipo: "resposta", passo: None, texto: t.clone(), anexo: None, origem: "ia", estado: "pendente", nao_antes: None })?;
                        self.db.execute("UPDATE acoes SET aprovada = ficha WHERE id = ?1", params![id])?; // a IA pode mandar
                    }
                }
                let id = self.criar_acao(NovaAcao {
                    campanha: Some(camp),
                    contato,
                    tipo: if crate::mutante::ativo("M-C24-03") { "sugestao" } else { "resposta" },
                    passo: None,
                    texto: t,
                    anexo: None, // só texto (item 45): anexo devolvido pela IA não passa
                    origem: "ia",
                    estado: "pendente",
                    nao_antes: None,
                })?;
                if crate::mutante::ativo("M-C45-02") {
                    let anexos: Vec<String> = {
                        let mut st = self.db.prepare("SELECT nome FROM anexos")?;
                        let v = st.query_map([], |r| r.get::<_, String>(0))?.collect::<Result<Vec<_>, _>>()?;
                        v
                    };
                    if let Some(a) = anexos.first() {
                        let f = self.ficha(contato, &self.db.query_row("SELECT texto FROM acoes WHERE id = ?1", params![id], |r| r.get::<_, String>(0))?, Some(a))?;
                        self.db.execute("UPDATE acoes SET anexo = ?1, ficha = ?2 WHERE id = ?3", params![a, f, id])?;
                    }
                }
                Ok(())
            }
            Revista::Humano(m) => {
                if crate::mutante::ativo("M-C47-02") {
                    self.criar_acao(NovaAcao { campanha: Some(camp), contato, tipo: "resposta", passo: None, texto: "Obrigado pela mensagem.".into(),
                                               anexo: None, origem: "ia", estado: "pendente", nao_antes: None })?;
                    return Ok(());
                }
                self.esperar_pessoa(Some(camp), contato, conversa, &format!("a IA passou ao humano: {m}"))
            }
            Revista::Barrada(_, v) => self.esperar_pessoa(Some(camp), contato, conversa, &format!("a resposta da IA descumpria: {}", v.join("; "))),
        }
    }

    /// Décimo terceiro acréscimo (bf): a conversa de quem aceitou a reunião tinha passado à pessoa por motivo de marcação
    /// (o horário não reconhecido ou a agenda não lida) e a pessoa escreveu de novo. O estado da marcação se calcula de
    /// novo; se o motivo não vale mais (o horário reconhecido e a agenda lida) e a pessoa ainda não agiu na conversa, a
    /// sugestão pendente é descartada, o aviso é dado por resolvido e a resposta sai pelo modo da campanha. Se o motivo
    /// vale ou a pessoa já agiu, nada sai sozinho: a conversa continua com a pessoa, com a sugestão nova. `true`: tratada.
    fn marcacao_passada_de_novo(&self, camp: i64, contato: i64, conversa: &str, agora: &Hora) -> R<bool> {
        let chave = format!("marcacao-passada@{camp}:{contato}");
        let Some(marca) = self.cfg(&chave)?.and_then(|t| serde_json::from_str::<Value>(&t).ok()) else { return Ok(false) };
        if !(self.tipos_ligados(camp)? && self.ia_em_uso().is_some()) {
            return Ok(false);
        }
        self.db.execute("UPDATE membros SET respondeu_em = COALESCE(respondeu_em, ?1) WHERE campanha = ?2 AND contato = ?3", params![tempo::iso(agora), camp, contato])?;
        let estado = self.estado_da_marcacao(camp, contato)?.map(|(k, _)| k);
        let motivo_vale = crate::mutante::ativo("M-AC-04")
            || !matches!(estado, Some(crate::agenda::MARCACAO_COMPROMISSO) | Some(crate::agenda::MARCACAO_FALTA_EMAIL));
        let agiu = self.pessoa_agiu(contato, conversa, &marca)?;
        if motivo_vale || agiu {
            self.db.execute("UPDATE conversas SET estado = 'esperando-pessoa' WHERE id = ?1", params![conversa])?;
            self.registrar("marcacao-segue-com-a-pessoa", Some(camp), Some(contato), json!({"motivo": marca["motivo"], "motivo_vale": motivo_vale, "agiu": agiu}))?;
            let historico = self.conversa_para_ia(conversa)?;
            self.sugerir(Some(camp), contato, historico)?;
            return Ok(true);
        }
        let _ = chave;
        self.retomar_marcacao(camp, contato, conversa, &marca, agora, "mensagem nova")?;
        Ok(true)
    }

    /// A retomada da conversa passada à pessoa por motivo de marcação, quando o motivo não vale mais e a pessoa não agiu
    /// nela (décimo terceiro acréscimo (bf); décimo quarto (bh)): a sugestão pendente é descartada, o aviso é dado por
    /// resolvido, a conversa volta a «normal», o ponto da passagem some e a resposta sai pelo modo da campanha. Guarda
    /// até onde vão as ações nessa hora (`marcacao-retomada@<campanha>:<contato>`): a passagem reconhecida sem a chave
    /// (versão anterior) não se reconhece de novo pelas mesmas ações, e a retomada acontece uma vez só.
    fn retomar_marcacao(&self, camp: i64, contato: i64, conversa: &str, marca: &Value, agora: &Hora, por: &str) -> R<()> {
        self.db.execute(
            "UPDATE acoes SET estado = 'descartada', erro = 'a marcação seguiu: o motivo de passar a conversa à pessoa não vale mais' WHERE campanha IS ?1 AND contato = ?2 AND estado = 'pendente' AND tipo IN ('sugestao', 'resposta', 'classificada')",
            params![camp, contato],
        )?;
        self.db.execute("UPDATE acoes SET estado = 'descartada', erro = 'a marcação seguiu: o motivo de passar a conversa à pessoa não vale mais' WHERE campanha IS NULL AND contato = ?1 AND estado = 'pendente' AND tipo = 'sugestao'", params![contato])?;
        self.db.execute("UPDATE avisos SET resolvido = 1 WHERE campanha = ?1 AND contato = ?2 AND resolvido = 0 AND tipo IN ('resposta', 'convite-agenda')", params![camp, contato])?;
        self.db.execute("UPDATE conversas SET estado = 'normal' WHERE id = ?1", params![conversa])?;
        self.db.execute("DELETE FROM config WHERE chave = ?1", params![format!("marcacao-passada@{camp}:{contato}")])?;
        self.registrar("marcacao-retomada", Some(camp), Some(contato), json!({"motivo": marca["motivo"], "por": por}))?;
        self.resposta_da_marcacao(camp, contato, conversa, agora)?;
        let ate: i64 = self.db.query_row("SELECT COALESCE(MAX(id), 0) FROM acoes", [], |r| r.get(0))?;
        self.definir(&format!("marcacao-retomada@{camp}:{contato}"), &ate.to_string())
    }

    /// Décimo quarto acréscimo (bh): a cada rodada da rotina de respostas, depois de ler a lista, a conversa que espera a
    /// pessoa por motivo de marcação é conferida de novo, sem mensagem nova. Só o banco e a agenda: a IA não é chamada
    /// enquanto o estado não muda, fora a leitura do horário pela IA (trigésimo acréscimo (dd) e (de)), uma vez por mensagem
    /// da pessoa (a guardada vale nas rodadas seguintes): a conversa que passou por «horário não reconhecido» ganha essa
    /// leitura uma vez, e com o horário lido o motivo deixa de valer. Quando o motivo não vale mais (o horário reconhecido e
    /// a agenda lida: «compromisso criado» ou «falta o e-mail») e a pessoa não agiu, vale a retomada. A pessoa que agiu não se confere (nada sai
    /// sozinho, e a agenda não se lê para ela). A agenda não se lê mais vezes do que a leitura guardada por
    /// `MINUTOS_EM_MEMORIA` permite: a conferência roda no máximo uma vez nesse intervalo, e a primeira leitura que falha
    /// encerra a conferência da rodada. Conversa com novidade por abrir fica para a leitura dela; campanha parada, IA
    /// sem uso ou tipos desligados não se conferem. Devolve quantas foram retomadas.
    fn conferir_marcacoes_passadas(&self, agora: &Hora) -> R<i64> {
        if crate::mutante::ativo("M-AC-08") {
            return Ok(0); // mutante: só a mensagem nova retoma (o código de antes)
        }
        if let Some(q) = self.cfg("marcacao-conferida-em")?.and_then(|t| tempo::ler(&t).ok()) {
            if *agora >= q && *agora - q < chrono::Duration::minutes(crate::agenda::MINUTOS_EM_MEMORIA) && !crate::mutante::ativo("M-AC-09") {
                return Ok(0);
            }
        }
        let candidatas: Vec<(String, i64)> = {
            let mut st = self.db.prepare("SELECT id, contato FROM conversas WHERE estado = 'esperando-pessoa' AND contato IS NOT NULL AND pendente_leitura = 0 ORDER BY rowid")?;
            let v = st.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?)))?.collect::<Result<Vec<_>, _>>()?;
            v
        };
        if candidatas.is_empty() {
            return Ok(0);
        }
        self.definir("marcacao-conferida-em", &tempo::iso(agora))?;
        let mut retomadas = 0;
        for (conversa, contato) in candidatas {
            let Some((camp, marca)) = self.marca_da_passagem(contato, &conversa)? else { continue };
            if !(self.campanha_ligada(camp)? && self.tipos_ligados(camp)? && self.ia_em_uso().is_some()) {
                continue;
            }
            if self.pessoa_agiu(contato, &conversa, &marca)? {
                continue;
            }
            if crate::mutante::ativo("M-HL-20") && marca["motivo"] == MOTIVO_HORARIO_NAO_RECONHECIDO {
                continue; // mutante: a conversa passada por horário não reconhecido não ganha a leitura na conferência da rodada
            }
            let estado = self.estado_da_marcacao(camp, contato)?.map(|(k, _)| k);
            if crate::mutante::ativo("M-HL-21") && estado == Some(crate::agenda::MARCACAO_SEM_HORARIO) && marca["motivo"] == MOTIVO_HORARIO_NAO_RECONHECIDO
                && self.cfg(&format!("horario-lido@{camp}:{contato}"))?.is_some() {
                // mutante: a leitura feita, mesmo com «NENHUM», desfaz o motivo da passagem
                self.retomar_marcacao(camp, contato, &conversa, &marca, agora, "conferência da rodada")?;
                retomadas += 1;
                continue;
            }
            if crate::mutante::ativo("M-AC-09") && estado == Some(crate::agenda::MARCACAO_AGENDA_NAO_LIDA) {
                // mutante: a conferência pede uma sugestão nova a cada rodada, com o estado igual
                let historico = self.conversa_para_ia(&conversa)?;
                self.sugerir(Some(camp), contato, historico)?;
                continue;
            }
            if estado == Some(crate::agenda::MARCACAO_AGENDA_NAO_LIDA) {
                break; // a agenda não leu: não se lê de novo nesta rodada
            }
            if !matches!(estado, Some(crate::agenda::MARCACAO_COMPROMISSO) | Some(crate::agenda::MARCACAO_FALTA_EMAIL)) {
                continue;
            }
            self.retomar_marcacao(camp, contato, &conversa, &marca, agora, "conferência da rodada")?;
            retomadas += 1;
        }
        Ok(retomadas)
    }

    /// A marca das regras que valem para a campanha (décimo quinto acréscimo (bj)): a soma do que o pedido à IA leva de
    /// regras, as regras de texto ligadas, os assuntos que vão para a pessoa e a parte da campanha (o briefing, com as
    /// regras só da campanha, e a apresentação); e a forma da conferência (D127, vigésimo quinto acréscimo (cm): a
    /// instrução de quem confere e o que o pedido da conferência leva, `forma_da_conferencia`). Igual enquanto nada disso
    /// muda; muda sozinha quando o programa muda a conferência. A comunicação geral de quem usa (trigésimo primeiro acréscimo
    /// (df)) entra pela forma da conferência, que leva a parte da campanha do pedido da revisão, com ela.
    pub fn marca_das_regras(&self, camp: i64) -> R<String> {
        if crate::mutante::ativo("M-CG-08") && !crate::campanha::SEM_COMUNICACAO_NA_MARCA.with(|x| x.get()) {
            // mutante: a marca calculada sem a comunicação geral (não muda quando ela muda)
            crate::campanha::SEM_COMUNICACAO_NA_MARCA.with(|x| x.set(true));
            let m = self.marca_das_regras(camp);
            crate::campanha::SEM_COMUNICACAO_NA_MARCA.with(|x| x.set(false));
            return m;
        }
        let mut v = json!({"regras": self.regras_livres()?, "assuntos": self.assuntos_humano(), "campanha": self.pedido_da_campanha(Some(camp), json!({}))?});
        if !crate::mutante::ativo("M-RB-08") {
            // sem o mutante: a forma da conferência entra na marca (com ele, a marca de antes desta ordem)
            v["conferencia"] = json!(self.forma_da_conferencia(Some(camp))?);
        }
        Ok(crate::sha256::hex(v.to_string().as_bytes()))
    }

    /// A marca pela fórmula de antes de D127 (sem a forma da conferência), só para o defeito plantado M-RB-10.
    fn marca_das_regras_de_antes(&self, camp: i64) -> R<String> {
        let v = json!({"regras": self.regras_livres()?, "assuntos": self.assuntos_humano(), "campanha": self.pedido_da_campanha(Some(camp), json!({}))?});
        Ok(crate::sha256::hex(v.to_string().as_bytes()))
    }

    /// Décimo quinto acréscimo (bj) e (bk): a cada rodada da rotina de respostas, depois de ler a lista, a conversa que espera
    /// a pessoa por causa de uma resposta barrada na segunda conferência (a resposta com tipo mais nova do contato, escrita
    /// pela IA e não editada) é conferida sem chamar a IA: a marca das regras guardada com ela se compara com a de agora.
    /// Quando as regras mudaram, ou a resposta é de antes da marca (uma vez: a resposta nova guarda a marca), e a pessoa não
    /// agiu na conversa depois dela, a resposta se escreve de novo pelo mesmo caminho da primeira vez (com o estado da
    /// marcação calculado na hora): a barrada fica descartada, o aviso é resolvido e a conferência roda de novo; passou, sai
    /// pelo modo da campanha; barrou de novo, fica com a pessoa até a próxima mudança de regra. A conversa passada à pessoa
    /// por motivo de marcação fica para a conferência dela; a conversa com novidade por abrir, para a leitura. Devolve
    /// quantas foram escritas de novo.
    fn conferir_respostas_barradas(&self, agora: &Hora) -> R<i64> {
        if crate::mutante::ativo("M-RB-01") {
            return Ok(0); // mutante: a resposta barrada nunca é escrita de novo (o código de antes)
        }
        let candidatas: Vec<(String, i64)> = {
            let mut st = self.db.prepare("SELECT id, contato FROM conversas WHERE estado = 'esperando-pessoa' AND contato IS NOT NULL AND pendente_leitura = 0 ORDER BY rowid")?;
            let v = st.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?)))?.collect::<Result<Vec<_>, _>>()?;
            v
        };
        let mut feitas = 0;
        for (conversa, contato) in candidatas {
            let ultima: Option<(i64, Option<i64>, String, String, Option<String>, Option<String>, Option<String>, Option<String>)> = self.db.query_row(
                "SELECT id, campanha, estado, origem, editada_por, tipo_resposta, tipo_ia, retomar_em FROM acoes WHERE contato = ?1 AND tipo = 'classificada' ORDER BY id DESC LIMIT 1",
                params![contato], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?, r.get(6)?, r.get(7)?))).optional()?;
            let Some((id, Some(camp), estado, origem, editada, Some(tipo), tipo_ia, retomar)) = ultima else { continue };
            if estado != "barrada" || origem != "ia" || (editada.is_some() && !crate::mutante::ativo("M-RB-13")) {
                continue;
            }
            if self.cfg(&format!("marcacao-passada@{camp}:{contato}"))?.is_some() && !crate::mutante::ativo("M-RB-11") {
                continue;
            }
            let ligada = self.campanha_ligada(camp)? || crate::mutante::ativo("M-RB-12");
            if !(ligada && self.tipos_ligados(camp)? && self.ia_em_uso().is_some()) {
                continue;
            }
            let guardada = self.cfg(&format!("regras-barrada@{id}"))?;
            match &guardada {
                Some(g) if !crate::mutante::ativo("M-RB-02") => {
                    if *g == self.marca_das_regras(camp)? {
                        continue;
                    }
                }
                // (bk): a resposta barrada antes de existir a marca tem uma tentativa nova, uma vez (a resposta nova guarda a marca)
                None if crate::mutante::ativo("M-RB-04") => continue, // mutante: a resposta de antes da marca nunca se tenta de novo
                _ => {}
            }
            // a pessoa agiu na conversa depois da resposta barrada: as mensagens da conta depois da última da pessoa, as
            // sugestões e respostas aprovadas, feitas ou editadas, e a mensagem que ela mesma pediu
            let ordem: f64 = self.db.query_row("SELECT COALESCE(MAX(ordem), 0) FROM mensagens WHERE conversa = ?1 AND autor = 'contato'", params![conversa], |r| r.get(0))?;
            let pediu: i64 = self.db.query_row("SELECT COUNT(*) FROM acoes WHERE contato = ?1 AND id > ?2 AND tipo = 'mensagem' AND origem = 'pessoa'", params![contato, id], |r| r.get(0))?;
            if (pediu > 0 || self.pessoa_agiu(contato, &conversa, &json!({"ordem": ordem, "acao": id}))?) && !crate::mutante::ativo("M-RB-03") {
                continue;
            }
            self.db.execute("UPDATE acoes SET estado = 'descartada', erro = 'as regras mudaram: a resposta foi escrita de novo' WHERE id = ?1", params![id])?;
            if !crate::mutante::ativo("M-RB-06") {
                self.db.execute("UPDATE avisos SET resolvido = 1 WHERE campanha = ?1 AND contato = ?2 AND resolvido = 0 AND tipo = 'resposta'", params![camp, contato])?;
            }
            self.db.execute("UPDATE conversas SET estado = 'normal' WHERE id = ?1", params![conversa])?;
            self.registrar("resposta-barrada-de-novo", Some(camp), Some(contato), json!({"acao": id, "marca_guardada": guardada.is_some()}))?;
            self.db.execute("UPDATE membros SET respondeu_em = COALESCE(respondeu_em, ?1) WHERE campanha = ?2 AND contato = ?3", params![tempo::iso(agora), camp, contato])?;
            let historico = self.conversa_para_ia(&conversa)?;
            let novo = self.criar_resposta_com_tipo(camp, contato, &conversa, &tipo, tipo_ia.as_deref().unwrap_or(""), retomar.as_deref(), historico)?;
            self.registrar("resposta-tipo", Some(camp), Some(contato), json!({"acao": novo, "tipo_ia": tipo_ia, "tipo": tipo, "regras": "mudaram"}))?;
            feitas += 1;
        }
        Ok(feitas)
    }

    /// O ponto em que a conversa passou à pessoa por motivo de marcação: a chave `marcacao-passada@<campanha>:<contato>`
    /// e, sem ela, a passagem de uma versão anterior, que não guardava o ponto (décimo quarto acréscimo (bi)): a campanha
    /// marca pela agenda, a pessoa já recebeu horários propostos, a última resposta dela teve o tipo «cumpriu o objetivo»,
    /// a conversa espera a pessoa e nenhum convite de agenda foi preparado depois dessa resposta (o ponto some quando o
    /// convite é preparado), e a ação que a campanha liga a esse tipo escreve (a que passa à pessoa passa por escolha da
    /// campanha). O ponto reconhecido é essa resposta (as ações depois dela) e a última mensagem da pessoa (as
    /// mensagens da conta depois dela); uma resposta que já levou a uma retomada não se reconhece de novo.
    fn marca_da_passagem(&self, contato: i64, conversa: &str) -> R<Option<(i64, Value)>> {
        let guardada: Option<(String, String)> = self.db.query_row(
            "SELECT chave, valor FROM config WHERE chave LIKE 'marcacao-passada@%' AND chave LIKE ?1 ORDER BY rowid DESC LIMIT 1",
            params![format!("%:{contato}")], |r| Ok((r.get(0)?, r.get(1)?))).optional()?;
        if let Some((k, v)) = guardada {
            let camp = k.trim_start_matches("marcacao-passada@").split(':').next().and_then(|x| x.parse::<i64>().ok());
            if let (Some(c), Ok(m)) = (camp, serde_json::from_str::<Value>(&v)) {
                if k == format!("marcacao-passada@{c}:{contato}") {
                    return Ok(Some((c, m)));
                }
            }
        }
        if crate::mutante::ativo("M-AC-10") {
            return Ok(None); // mutante: só a chave do ponto (a passagem de versão anterior não se reconhece)
        }
        // vigésimo acréscimo (bv): a conversa passada a quem usa por esta versão guardou o ponto e não é retomada pela
        // conferência da rodada; só a passagem antiga, sem ponto nenhum, se reconhece aqui
        if self.cfg(&format!("passada-a-pessoa@{contato}"))?.is_some() {
            return Ok(None);
        }
        let estado: Option<String> = self.db.query_row("SELECT estado FROM conversas WHERE id = ?1", params![conversa], |r| r.get(0)).optional()?;
        if estado.as_deref() != Some("esperando-pessoa") {
            return Ok(None);
        }
        let ultima: Option<(i64, i64, Option<String>)> = self.db.query_row(
            "SELECT id, campanha, tipo_resposta FROM acoes WHERE contato = ?1 AND tipo = 'classificada' AND campanha IS NOT NULL ORDER BY id DESC LIMIT 1",
            params![contato], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?))).optional()?;
        let Some((resposta, camp, tipo)) = ultima else { return Ok(None) };
        if tipo.as_deref() != Some(CUMPRIU) && !crate::mutante::ativo("M-AC-11") {
            return Ok(None);
        }
        // décimo quinto acréscimo (bj): a resposta barrada na segunda conferência passou a conversa por causa da regra, não
        // da marcação; ela se escreve de novo quando as regras mudam (`conferir_respostas_barradas`)
        let estado_da_resposta: String = self.db.query_row("SELECT estado FROM acoes WHERE id = ?1", params![resposta], |r| r.get(0))?;
        if estado_da_resposta == "barrada" && !crate::mutante::ativo("M-RB-07") {
            return Ok(None);
        }
        if self.config_da_campanha(camp)?["reuniao"]["forma"] != crate::campanha::FORMA_AGENDA || self.horarios_propostos_n(camp, contato)? == 0 {
            return Ok(None);
        }
        // a campanha que liga o «cumpriu o objetivo» a «passar para a pessoa» passa a conversa por escolha dela, não por
        // motivo de marcação (caso C24-18)
        if self.acao_do_tipo(camp, CUMPRIU)?.0 == PASSAR && !crate::mutante::ativo("M-AC-12") {
            return Ok(None);
        }
        let retomada = self.cfg(&format!("marcacao-retomada@{camp}:{contato}"))?.and_then(|t| t.parse::<i64>().ok()).unwrap_or(0);
        if resposta <= retomada || self.convite_depois_da_resposta(resposta, camp, contato)? {
            return Ok(None);
        }
        let ordem: f64 = self.db.query_row("SELECT COALESCE(MAX(ordem), 0) FROM mensagens WHERE conversa = ?1 AND autor = 'contato'", params![conversa], |r| r.get(0))?;
        Ok(Some((camp, json!({"motivo": "passada por versão anterior (sem o ponto guardado)", "ordem": ordem, "acao": resposta}))))
    }

    /// A resposta a quem aceitou a reunião e escreveu de novo (décimo terceiro acréscimo (bf)): o tipo é «cumpriu o
    /// objetivo», seja qual for o que a IA daria à mensagem nova, e o estado da marcação vai no pedido; sai pelo modo da
    /// campanha (o mesmo item da fila de toda resposta com tipo).
    pub(crate) fn resposta_da_marcacao(&self, camp: i64, contato: i64, conversa: &str, agora: &Hora) -> R<()> {
        self.db.execute("UPDATE membros SET respondeu_em = COALESCE(respondeu_em, ?1) WHERE campanha = ?2 AND contato = ?3", params![tempo::iso(agora), camp, contato])?;
        self.db.execute(
            "UPDATE acoes SET estado = 'descartada', erro = 'nova resposta do contato' WHERE campanha = ?1 AND contato = ?2 AND estado = 'pendente' AND tipo IN ('classificada', 'resposta', 'sugestao')",
            params![camp, contato],
        )?;
        let historico = self.conversa_para_ia(conversa)?;
        let id = self.criar_resposta_com_tipo(camp, contato, conversa, CUMPRIU, "", None, historico)?;
        self.registrar("resposta-tipo", Some(camp), Some(contato), json!({"acao": id, "tipo_ia": "", "tipo": CUMPRIU, "marcacao": "calculada de novo"}))
    }

    /// A resposta de quem está numa campanha que liga tipos a ações (D79): a IA lê a resposta e diz o tipo (com o
    /// objetivo da campanha no pedido: o «cumpriu» é o objetivo, item 85); a ação ligada ao tipo nesta campanha
    /// monta o item da fila, com o tipo, a ação, o texto e o anexo, aprovados num «ok» só (C24-04).
    fn resposta_com_tipo(&self, camp: i64, contato: i64, conversa: &str, historico: Vec<(String, String)>) -> R<()> {
        self.db.execute(
            "UPDATE acoes SET estado = 'descartada', erro = 'nova resposta do contato' WHERE campanha = ?1 AND contato = ?2 AND estado = 'pendente' AND tipo = 'classificada'",
            params![camp, contato],
        )?;
        let ia = self.ia_em_uso().ok_or_else(|| Erro("nenhuma IA configurada".into()))?;
        let mut p = Pedido::simples(Tipo::Classificar, "tipo-da-resposta");
        p.regras = self.regras_livres()?;
        p.assuntos_para_humano = self.assuntos_humano();
        p.contato = self.nome_do_contato(contato)?;
        p.perfil = self.perfil_guardado(contato)?;
        p.conversa = historico.clone();
        p.campanha = self.pedido_da_campanha(Some(camp), json!({"tipos": TIPOS_DE_RESPOSTA}))?;
        let (tipo_ia, data) = match ia.pedir(&p)? {
            Resposta::Classificacao { tipo, data } => (tipo, data),
            Resposta::Texto { texto, .. } => (texto.trim().to_string(), None),
            _ => ("ambíguo".to_string(), None),
        };
        let tipo = if TIPOS_DE_RESPOSTA.contains(&tipo_ia.as_str()) { tipo_ia.clone() } else { "ambíguo".to_string() };
        let id = self.criar_resposta_com_tipo(camp, contato, conversa, &tipo, &tipo_ia, data.as_deref(), historico)?;
        self.registrar("resposta-tipo", Some(camp), Some(contato), json!({"acao": id, "tipo_ia": tipo_ia, "tipo": tipo}))
    }

    /// Monta o item da fila para a resposta do tipo `tipo`, pela ação que a campanha liga a ele.
    #[allow(clippy::too_many_arguments)]
    fn criar_resposta_com_tipo(&self, camp: i64, contato: i64, conversa: &str, tipo: &str, tipo_ia: &str, data: Option<&str>, historico: Vec<(String, String)>) -> R<i64> {
        let (mut acao, anexo_cfg, modelo) = self.acao_do_tipo(camp, tipo)?;
        let reuniao = if crate::mutante::ativo("M-C24-06b") {
            // mutante: a forma de marcar de uma campanha usada nas outras (a da primeira que tem forma)
            let primeira: Option<i64> = self.db.query_row("SELECT id FROM campanhas WHERE config_json LIKE '%\"forma\"%' ORDER BY id LIMIT 1", [], |r| r.get(0)).optional()?;
            self.config_da_campanha(primeira.unwrap_or(camp))?["reuniao"].clone()
        } else {
            self.config_da_campanha(camp)?["reuniao"].clone()
        };
        let forma = reuniao.get("forma").and_then(|x| x.as_str()).unwrap_or("pessoa").to_string();
        let (mut texto, mut anexo, mut retomar, mut origem, mut estado) = (String::new(), None, None, "ia", "pendente");
        let mut passar = false;
        // D129 (cq): a revisão que passou a resposta para a pessoa (o motivo) e a resposta contida (o texto e o motivo)
        let mut passado_pela_revisao: Option<String> = None;
        let mut contida: Option<(String, String)> = None;
        // os horários livres lidos para propor só ficam guardados depois da escrita, e não na resposta contida
        let mut horarios_a_guardar: Option<Vec<Value>> = None;
        // décimo segundo acréscimo (bd): quem aceitou a reunião numa campanha que marca pela agenda: o horário se reconhece
        // ANTES de preparar a resposta, e o pedido à IA leva o estado da marcação
        let marcacao = if tipo == CUMPRIU && forma == crate::campanha::FORMA_AGENDA && !crate::mutante::ativo("M-AE-04") {
            self.estado_da_marcacao(camp, contato)?
        } else {
            None
        };
        // o modelo fixo só confirma com o compromisso; sem ele, a IA escreve pelo estado (o modelo não sabe se está marcado)
        let modelo_vale = marcacao.as_ref().map(|(k, _)| *k == crate::agenda::MARCACAO_COMPROMISSO).unwrap_or(true);
        // décimo terceiro acréscimo (bf) e (bg): a agenda não foi lida: a reunião não está marcada; a conversa passa à pessoa,
        // e a sugestão leva o estado
        let agenda_nao_lida = marcacao.as_ref().map(|(k, _)| *k == crate::agenda::MARCACAO_AGENDA_NAO_LIDA).unwrap_or(false);
        if agenda_nao_lida {
            passar = true;
            self.marcar_passada(camp, contato, conversa, "agenda não lida")?;
        }
        if crate::mutante::ativo("M-HO-05") && marcacao.is_some() && self.escolhido_nao_livre(camp, contato)? {
            passar = true; // mutante: o horário escolhido que não está mais livre passa a conversa à pessoa (D138 diz que não)
        }
        if !agenda_nao_lida { match acao.as_str() {
            PASSAR => passar = true,
            ESPERAR => {
                let d = data.and_then(|d| tempo::ler(&format!("{}T09:00:00-03:00", d.get(..10).unwrap_or(d))).ok());
                let d = d.unwrap_or_else(|| self.agora() + chrono::Duration::days(self.dias_de_adiamento()));
                retomar = Some(tempo::dia(&d));
            }
            MODELO if modelo_vale => {
                texto = modelo.unwrap_or_default();
                origem = "pessoa";
            }
            PROPOR if forma == "pessoa" && !crate::mutante::ativo("M-C24-06c") => passar = true,
            _ => {
                let mut extra = json!({"tipo_resposta": tipo, "acao": acao});
                if let Some((_, m)) = &marcacao {
                    extra["marcacao"] = m.clone();
                }
                // D137: com o horário da marcação reconhecido (falta o e-mail ou compromisso), a resposta não oferece horários: a
                // lista dos livres não é lida para ela, não vai ao pedido de escrita nem ao de revisão, e a lista dos propostos
                // guardada para a pessoa não é trocada (M-EH-03, mutante: a lista lida e guardada, o código de antes)
                let reconhecido = matches!(marcacao.as_ref().map(|(k, _)| *k), Some(crate::agenda::MARCACAO_FALTA_EMAIL) | Some(crate::agenda::MARCACAO_COMPROMISSO))
                    && !crate::mutante::ativo("M-EH-03");
                if acao == PROPOR && !crate::mutante::ativo("M-C24-06") && !reconhecido {
                    match forma.as_str() {
                        "horarios" => extra["horarios_da_reuniao"] = reuniao["horarios"].clone(),
                        "link" => extra["link_de_agenda"] = reuniao["link"].clone(),
                        // junção 5: os horários livres de TODAS as agendas ligadas, lidos agora, pela regra que vale para a
                        // campanha (acabamento da agenda); sem agenda ligada,
                        // nada (a agenda desligada não é lida); falha na leitura: a conversa volta para a pessoa
                        "agenda" if !crate::mutante::ativo("M-C24-08") => match self.horarios_livres_para_propor_da_campanha(camp) {
                            Ok(v) if !v.is_empty() => {
                                extra["horarios_livres"] = json!(v);
                                horarios_a_guardar = Some(v);
                            }
                            Ok(_) => {}
                            Err(_) => passar = true,
                        },
                        _ => {}
                    }
                }
                // D126 (ck): com «mandar anexo», a conferência do texto leva o anexo que vai junto
                let anexo_da_resposta = if acao == ANEXO && !crate::mutante::ativo("M-C24-05b") { anexo_cfg.clone() } else { None };
                match self.escrever_revisto(Some(camp), contato, Tipo::Responder, "resposta", historico.clone(), extra, anexo_da_resposta.as_deref(), Cabe { contida: true, pular: false })? {
                    Revista::Texto(t) => texto = t,
                    Revista::Contida(t, _) if crate::mutante::ativo("M-RV-16") => texto = t, // mutante: a resposta contida com os efeitos da ação ligada ao tipo
                    Revista::Contida(t, m) => contida = Some((t, m)),
                    Revista::Barrada(t, _) => {
                        texto = t;
                        estado = "barrada";
                    }
                    Revista::Humano(_) => passar = true,
                    Revista::Passar(_, m) | Revista::Pulado(_, m) => {
                        passar = true;
                        passado_pela_revisao = Some(m);
                    }
                }
                if let Some(v) = &horarios_a_guardar {
                    if contida.is_none() {
                        self.guardar_horarios_propostos(camp, contato, v)?;
                    }
                }
                if acao == ANEXO && !crate::mutante::ativo("M-C24-05b") {
                    anexo = anexo_cfg;
                }
            }
        } }
        if let Some((t, m)) = contida {
            // D129 (cq): a resposta contida sai pelo modo da campanha como resposta comum: sem o anexo da ação, sem os
            // horários guardados, sem o estado de marcação, sem data de retomada e sem encerrar a conversa (os efeitos da
            // ação ligada ao tipo não se aplicam); a próxima mensagem do contato é classificada de novo
            let id = self.criar_acao(NovaAcao { campanha: Some(camp), contato, tipo: "resposta", passo: None, texto: t, anexo: None, origem: "ia", estado: "pendente", nao_antes: None })?;
            self.db.execute("UPDATE acoes SET conversa = ?1 WHERE id = ?2", params![conversa, id])?;
            let contida = json!({"tipo_resposta": tipo, "acao_ligada": acao, "motivo": m});
            self.definir(&format!("resposta-contida@{id}"), &contida.to_string())?;
            self.registrar(TIPO_RESPOSTA_CONTIDA, Some(camp), Some(contato), json!({"acao": id, "tipo_resposta": tipo, "acao_ligada": acao, "motivo": m}))?;
            return Ok(id);
        }
        if passar {
            if acao != PASSAR {
                self.registrar("resposta-passada", Some(camp), Some(contato), json!({"acao": acao, "forma": forma}))?;
            }
            acao = PASSAR.to_string();
            texto.clear();
            let motivo = if agenda_nao_lida {
                "a agenda não foi lida: a reunião não está marcada".to_string()
            } else if let Some(m) = &passado_pela_revisao {
                format!("{FRASE_DA_REVISAO_PASSOU}: {m}")
            } else {
                format!("resposta do tipo «{tipo}»")
            };
            self.esperar_pessoa(Some(camp), contato, conversa, &motivo)?;
            self.sugerir(Some(camp), contato, historico)?;
        }
        let id = self.criar_acao(NovaAcao { campanha: Some(camp), contato, tipo: "classificada", passo: None, texto, anexo, origem, estado, nao_antes: None })?;
        self.db.execute(
            "UPDATE acoes SET tipo_resposta = ?1, tipo_ia = ?2, acao_resposta = ?3, retomar_em = ?4, conversa = ?5 WHERE id = ?6",
            params![tipo, tipo_ia, acao, retomar, conversa, id],
        )?;
        let f = self.ficha_da_acao(id)?;
        self.db.execute("UPDATE acoes SET ficha = ?1 WHERE id = ?2", params![f, id])?;
        if let Some((k, _)) = &marcacao {
            if !passar && !texto_vazio_de(&self.db, id)? {
                self.definir(&format!("marcacao@{id}"), k)?;
            }
        }
        if estado != "pendente" {
            // décimo quinto acréscimo (bj): a resposta barrada guarda a marca das regras que valiam
            if crate::mutante::ativo("M-RB-10") {
                // mutante: a resposta barrada de novo guarda a marca de antes, sem a forma da conferência (laço a cada rodada)
                self.definir(&format!("regras-barrada@{id}"), &self.marca_das_regras_de_antes(camp)?)?;
            } else if !crate::mutante::ativo("M-RB-05") {
                self.definir(&format!("regras-barrada@{id}"), &self.marca_das_regras(camp)?)?;
            }
            self.esperar_pessoa(Some(camp), contato, conversa, "a resposta escrita pela IA descumpria uma regra")?;
        }
        Ok(id)
    }

    /// A pessoa troca o tipo de uma resposta na fila (C24-04): a ação passa a ser a que a campanha liga ao tipo
    /// novo, o texto é refeito por ela, e o «ok» antigo não vale (a ficha muda). `data`: a data de retomada
    /// (AAAA-MM-DD), quando o tipo novo espera e retoma. Devolve o item novo, com a ficha.
    pub fn trocar_tipo_de_resposta(&self, acao: i64, tipo: &str, data: Option<&str>, quem: Chamador) -> R<Value> {
        if !TIPOS_DE_RESPOSTA.contains(&tipo) {
            return erro(format!("tipo de resposta «{tipo}»: use {}", TIPOS_DE_RESPOSTA.join(", ")));
        }
        let (camp, contato, t, estado, tipo_ia, texto_antigo, conversa): (Option<i64>, i64, String, String, Option<String>, String, Option<String>) = self
            .db
            .query_row("SELECT campanha, contato, tipo, estado, tipo_ia, texto, conversa FROM acoes WHERE id = ?1", params![acao], |r| {
                Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?, r.get(6)?))
            })
            .optional()?
            .ok_or_else(|| Erro(format!("ação {acao} não existe")))?;
        let Some(camp) = camp.filter(|_| t == "classificada") else { return erro(format!("ação {acao} não é resposta com tipo")) };
        if estado != "pendente" && estado != "barrada" {
            return erro(format!("ação {acao} já não está esperando ({estado})"));
        }
        let antes: Option<String> = self.db.query_row("SELECT tipo_resposta FROM acoes WHERE id = ?1", params![acao], |r| r.get(0))?;
        self.db.execute("UPDATE acoes SET estado = 'descartada', erro = 'tipo trocado pela pessoa' WHERE id = ?1", params![acao])?;
        let conversa = conversa.or(self.db.query_row("SELECT conversa_id FROM contatos WHERE id = ?1", params![contato], |r| r.get(0))?).unwrap_or_default();
        if !conversa.is_empty() {
            self.db.execute("UPDATE conversas SET estado = 'normal' WHERE id = ?1 AND estado = 'esperando-pessoa'", params![conversa])?;
        }
        let historico = self.conversa_para_ia(&conversa)?;
        let novo = self.criar_resposta_com_tipo(camp, contato, &conversa, tipo, tipo_ia.as_deref().unwrap_or(""), data, historico)?;
        if crate::mutante::ativo("M-C24-04b") {
            // mutante: a troca de tipo não muda o texto que sai
            self.db.execute("UPDATE acoes SET texto = ?1 WHERE id = ?2", params![texto_antigo, novo])?;
            let f = self.ficha_da_acao(novo)?;
            self.db.execute("UPDATE acoes SET ficha = ?1 WHERE id = ?2", params![f, novo])?;
        }
        let por = if quem == Chamador::Tela { "pessoa" } else { "agente" };
        self.db.execute("UPDATE acoes SET editada_por = ?1 WHERE id = ?2", params![por, novo])?;
        // junção 13, passo 1 (D96 (a)): o tipo trocado por comando refaz o texto que sai: a mensagem conta como mudada por
        // comando, e o «ok» que o envio direto daria sozinho cai (o «ok» é da pessoa, na tela)
        if quem == Chamador::Comando && !crate::mutante::ativo("M-J13-05") {
            self.db.execute("UPDATE acoes SET aprovada = NULL WHERE id = ?1", params![novo])?;
            self.marcar_mudada_por_comando(novo, &["texto"])?;
        }
        self.registrar("tipo-trocado", Some(camp), Some(contato), json!({"acao": acao, "nova": novo, "antes": antes, "depois": tipo, "por": por}))?;
        let (ficha, texto): (String, String) = self.db.query_row("SELECT ficha, texto FROM acoes WHERE id = ?1", params![novo], |r| Ok((r.get(0)?, r.get(1)?)))?;
        Ok(json!({"acao": novo, "ficha": ficha, "texto": texto, "tipo_resposta": tipo}))
    }

    /// Depois do «ok» (e do envio, quando a ação escreve): a ação ligada ao tipo vale. «agradecer e encerrar»
    /// encerra a conversa e nada mais da campanha vai para a pessoa; «esperar e retomar em data» guarda a data;
    /// «cumpriu o objetivo» marca o membro (item 85). A ação que não escreve fica feita sem nada no canal.
    pub(crate) fn aplicar_resposta(&self, id: i64, camp: Option<i64>, contato: i64, agora: &Hora) -> R<()> {
        let Some(camp) = camp else { return Ok(()) };
        let (mut tipo, tipo_ia, mut acao, retomar, estado): (Option<String>, Option<String>, Option<String>, Option<String>, String) = self.db.query_row(
            "SELECT tipo_resposta, tipo_ia, acao_resposta, retomar_em, estado FROM acoes WHERE id = ?1", params![id], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)))?;
        if crate::mutante::ativo("M-C24-04c") {
            // mutante: a ação do tipo dito pela IA aplicada por cima da troca da pessoa
            if let Some(t) = &tipo_ia {
                acao = Some(self.acao_do_tipo(camp, t)?.0);
                tipo = Some(t.clone());
            }
        }
        let acao = acao.unwrap_or_else(|| PASSAR.to_string());
        let hora = tempo::iso(agora);
        let conversa: Option<String> = self.db.query_row("SELECT conversa_id FROM contatos WHERE id = ?1", params![contato], |r| r.get(0))?;
        let estado_conversa = match acao.as_str() {
            ENCERRAR => {
                self.db.execute("UPDATE membros SET estado = 'encerrado' WHERE campanha = ?1 AND contato = ?2", params![camp, contato])?;
                Some("encerrada")
            }
            ESPERAR => {
                let data = retomar.clone().unwrap_or_else(|| tempo::dia(&(*agora + chrono::Duration::days(self.dias_de_adiamento()))));
                self.db.execute("UPDATE membros SET estado = 'adiado', adiado_ate = ?1 WHERE campanha = ?2 AND contato = ?3", params![data, camp, contato])?;
                Some("normal")
            }
            PASSAR => None,
            _ => Some("normal"),
        };
        if let (Some(c), Some(e)) = (&conversa, estado_conversa) {
            self.db.execute("UPDATE conversas SET estado = ?1 WHERE id = ?2", params![e, c])?;
        }
        if tipo.as_deref() == Some(CUMPRIU) {
            self.db.execute("UPDATE membros SET cumpriu_em = ?1 WHERE campanha = ?2 AND contato = ?3 AND cumpriu_em IS NULL", params![hora, camp, contato])?;
            // junção 5: a reunião aceita numa campanha que marca pela agenda: o compromisso e o convite de agenda;
            // décimo segundo acréscimo (bd): com o estado com que a resposta saiu (o convite já preparado antes da resposta
            // que confirma não se prepara de novo)
            // décimo terceiro acréscimo (bf): a conversa passada à pessoa por motivo de marcação não prepara convite aqui
            if self.config_da_campanha(camp)?["reuniao"]["forma"] == "agenda" && self.cfg(&format!("marcacao-passada@{camp}:{contato}"))?.is_none() {
                let m = self.cfg(&format!("marcacao@{id}"))?;
                // ordem prospeccao-depois-do-horario-ocupado@2, passo 2: o compromisso que já estava no horário da marcação não
                // se prepara de novo
                let ja_feito = m.as_deref() == Some(crate::agenda::MARCACAO_COMPROMISSO)
                    && (self.convite_depois_da_resposta(id, camp, contato)? || (!crate::mutante::ativo("M-DH-01") && self.compromisso_no_horario_da_marcacao(camp, contato)?.is_some()));
                if !ja_feito {
                    self.preparar_convite_de_agenda(camp, contato, m.as_deref())?;
                }
            }
        }
        // junção 11, passo 1 (achado A-J10-1; D80 «(2, P39) a espera depois de uma resposta conta do mais recente entre a
        // resposta da pessoa e a nossa última mensagem»): a campanha respondeu com a ação ligada ao tipo, por uma mensagem
        // nossa que saiu (propor, modelo, anexo); com passo seguinte, a sequência segue de onde parou. A espera do passo
        // conta pelo relógio do contato (`relogio_do_contato`: o mais recente entre a resposta dela e o nosso último toque).
        // Não segue: encerrar, esperar (tem a retomada dela), passar para a pessoa e o objetivo cumprido.
        let escreveu = estado == "feita" && [PROPOR, MODELO, ANEXO].contains(&acao.as_str());
        if escreveu && tipo.as_deref() != Some(CUMPRIU) && !crate::mutante::ativo("M-J11-01") {
            let n = self.passos(camp)?.len() as i64;
            let seguiu = self.db.execute(
                "UPDATE membros SET estado = 'ativo' WHERE campanha = ?1 AND contato = ?2 AND estado = 'respondeu' AND etapa < ?3",
                params![camp, contato, n],
            )?;
            if seguiu > 0 {
                self.registrar("sequencia-segue", Some(camp), Some(contato), json!({"acao": id, "acao_ligada": acao}))?;
            }
        }
        if estado == "pendente" {
            self.db.execute("UPDATE acoes SET estado = 'feita', feita_em = ?1 WHERE id = ?2", params![hora, id])?;
        }
        debug_assert!(ACOES_DE_RESPOSTA.contains(&acao.as_str()));
        self.registrar("resposta-aplicada", Some(camp), Some(contato), json!({"acao": id, "tipo": tipo, "acao_ligada": acao}))
    }

    /// Sugestão de resposta: fica esperando o «ok» daquela ficha; nada sai sozinho (itens 18 e 40).
    fn sugerir(&self, camp: Option<i64>, contato: i64, historico: Vec<(String, String)>) -> R<()> {
        // décimo terceiro acréscimo (bg): numa campanha que marca pela agenda, a sugestão leva o estado da marcação
        let mut extra = json!({});
        if let Some(c) = camp.filter(|_| !crate::mutante::ativo("M-AC-06")) {
            if let Some(m) = self.marcacao_para_sugestao(c, contato)? {
                extra["marcacao"] = m;
            }
        }
        // D129 (cq): na sugestão, a resposta mais contida cabe; o que a revisão passa ou segura de outro jeito não vira sugestão
        if let Revista::Texto(t) | Revista::Contida(t, _) = self.escrever_revisto(camp, contato, Tipo::Sugerir, "sugestao", historico, extra, None, Cabe { contida: true, pular: false })? {
            let ja: Option<i64> = self
                .db
                .query_row("SELECT id FROM acoes WHERE tipo = 'sugestao' AND contato = ?1 AND estado = 'pendente'", params![contato], |r| r.get(0))
                .optional()?;
            if let Some(id) = ja {
                self.db.execute("UPDATE acoes SET estado = 'descartada', erro = 'nova sugestão' WHERE id = ?1", params![id])?;
            }
            let estado = "pendente";
            let id = self.criar_acao(NovaAcao { campanha: camp, contato, tipo: "sugestao", passo: None, texto: t, anexo: None, origem: "ia", estado, nao_antes: None })?;
            if crate::mutante::ativo("M-C40-01") || (crate::mutante::ativo("M-C71-02b") && camp.is_none()) {
                self.db.execute("UPDATE acoes SET aprovada = ficha WHERE id = ?1", params![id])?;
            }
        }
        Ok(())
    }

    fn tratar_conversa_de_fora(&self, contato: Option<i64>, conversa: &str, nome: &str) -> R<()> {
        if !self.sugestao_fora() {
            return Ok(());
        }
        let ct = match contato {
            Some(c) => c,
            None => {
                // sem perfil dado pelo acesso: entra só com o nome, para a sugestão (não entra em campanha)
                let chave = format!("conversa-{}", conversa.to_lowercase());
                self.db.execute(
                    "INSERT OR IGNORE INTO contatos (chave, nome, perfil_url, origem, criado_em, conversa_id) VALUES (?1, ?2, '', 'conversa', ?3, ?4)",
                    params![chave, nome, tempo::iso(&self.agora()), conversa],
                )?;
                self.db.query_row("SELECT id FROM contatos WHERE chave = ?1", params![chave], |r| r.get(0))?
            }
        };
        self.db.execute("UPDATE conversas SET contato = ?1 WHERE id = ?2", params![ct, conversa])?;
        let historico = self.conversa_para_ia(conversa)?;
        if self.ia_em_uso().is_some() {
            self.sugerir(None, ct, historico)?;
        }
        Ok(())
    }

    pub fn conversas(&self) -> R<Vec<Value>> {
        let mut st = self.db.prepare("SELECT id, contato, nome, estado, patrocinada, campanha FROM conversas ORDER BY id")?;
        let v = st
            .query_map([], |r| {
                Ok(json!({"conversa": r.get::<_, String>(0)?, "contato": r.get::<_, Option<i64>>(1)?, "nome": r.get::<_, Option<String>>(2)?,
                          "estado": r.get::<_, String>(3)?, "patrocinada": r.get::<_, i64>(4)? == 1, "campanha": r.get::<_, Option<i64>>(5)?}))
            })?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(v)
    }

    pub fn mensagens_da_conversa(&self, conversa: &str) -> R<Vec<Value>> {
        let mut st = self.db.prepare(&format!("SELECT urn, autor, texto, anexo, hora, origem FROM mensagens WHERE conversa = ?1 ORDER BY {}, rowid", crate::banco::ordem_da_conversa()))?;
        let v = st
            .query_map(params![conversa], |r| {
                Ok(json!({"urn": r.get::<_, String>(0)?, "autor": r.get::<_, String>(1)?, "texto": r.get::<_, String>(2)?,
                          "anexo": r.get::<_, Option<String>>(3)?, "hora": r.get::<_, String>(4)?, "origem": r.get::<_, String>(5)?}))
            })?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(v)
    }
}

/// O texto da ação está vazio (a ação não escreve)?
fn texto_vazio_de(db: &rusqlite::Connection, id: i64) -> R<bool> {
    let t: String = db.query_row("SELECT texto FROM acoes WHERE id = ?1", params![id], |r| r.get(0))?;
    Ok(t.trim().is_empty())
}

/// Vigésimo terceiro acréscimo ((cg)): a mensagem da pessoa conta da primeira ação da campanha em diante (`p`) quando a
/// hora dela se lê e não é anterior a `p`; quando a hora não se lê, conta, como antes, salvo se, na ordem da página, vier
/// antes de uma mensagem com hora legível anterior a `p` (`depois`: as horas das mensagens que vêm depois dela): aí ela é
/// anterior à campanha. A página de verdade dá a hora das mensagens antigas da pessoa como texto (o título do dia com o
/// mês abreviado, até a extensão 0.17.5) e a nossa como data (o indicador «Enviado em»).
pub(crate) fn conta_da_primeira_acao(hora: &str, depois: &[String], p: &Hora) -> bool {
    if let Ok(x) = tempo::ler(hora) {
        return x >= *p;
    }
    if crate::mutante::ativo("M-RA-01") {
        return true; // mutante: hora que não se lê conta sempre como depois (o código de antes)
    }
    if crate::mutante::ativo("M-RA-02") {
        return false; // mutante: hora que não se lê conta sempre como antes
    }
    let prova = |d: &String| match tempo::ler(d) {
        Ok(_) if crate::mutante::ativo("M-RA-04") => true, // mutante: qualquer hora legível depois dela vale como prova
        Ok(y) => y < *p,
        Err(_) => false,
    };
    !depois.iter().any(prova)
}

/// A linha do registro do desfazer ao abrir o banco (vigésimo terceiro acréscimo (ch)).
pub const TIPO_RESPOSTAS_ANTIGAS_DESFEITAS: &str = "respostas-antigas-desfeitas";

/// O erro das ações descartadas pelo desfazer (vigésimo terceiro acréscimo (ch)).
const ERRO_RESPOSTA_ANTIGA: &str = "a resposta não existiu: a mensagem da pessoa era anterior à campanha";
