//! Fila do dia e envio. Toda saída passa por ficha, recibo e registro (item 43): a ficha é o que o
//! sistema mostra antes de sair (conta, destinatário, texto e anexo), com a impressão digital; o «ok»
//! fica preso a essa impressão; o que sai é conferido contra ela na hora de sair; o recibo só existe
//! depois que o canal confirmou; e todo pedido de envio que não passou pela ficha não sai.

use crate::acesso::{Anexo, Destino, Falha};
use crate::erro::{erro, Erro, R};
use crate::ia::{self, FormaDaRevisao, Pedido, Resposta, Tipo};
use chrono::Datelike;
use crate::motor::{Chamador, Motor, PADRAO_LIMITE_CONVITES, PADRAO_LIMITE_MENSAGENS, PADRAO_LIMITE_VISITAS};
use crate::tempo::{self, Hora};
use rusqlite::{params, OptionalExtension};
use serde_json::{json, Value};

pub struct NovaAcao<'a> {
    pub campanha: Option<i64>,
    pub contato: i64,
    pub tipo: &'a str,
    pub passo: Option<i64>,
    pub texto: String,
    pub anexo: Option<String>,
    pub origem: &'a str,
    pub estado: &'a str,
    pub nao_antes: Option<Hora>,
}

/// A marca do primeiro nome da pessoa no texto fixo e na nota fixa do convite: o motor a troca pelo primeiro
/// nome guardado; sem nome guardado, a ação não sai e volta para a pessoa.
pub const MARCA_DO_NOME: &str = "{nome}";

/// O primeiro nome: a primeira palavra do nome guardado (nada, se o nome está vazio).
pub fn primeiro_nome(nome: &str) -> Option<String> {
    nome.split_whitespace().next().map(String::from)
}

/// O que a IA escreveu, depois da segunda conferência.
pub enum Escrita {
    Texto(String),
    Barrada(String, Vec<String>),
    Humano(String),
}

/// D118 (décimo nono acréscimo (bs)): o começo do erro gravado no convite que falhou no perfil de quem já é conexão, pela
/// extensão até a 0.17.3 (a recusa do menu «Mais» sem o item de convidar, medida no banco de verdade em 24/11/2026).
pub const RECUSA_DO_MENU_SEM_CONVIDAR: &str = "Recusa(\"o menu «Mais» não tem «Convidar";
/// A linha do registro de quem a abertura do banco devolveu ao passo do convite.
pub const TIPO_PARADOS_DEVOLVIDOS: &str = "parados-por-ja-conexao-devolvidos";
/// Vigésimo segundo acréscimo (cd): o começo do erro gravado da ação cuja mensagem a extensão não confirmou na página
/// (`format!("{f:?}")` da recusa); com anexo, a mensagem pode ter saído (a imagem aparece sem nome) e se acerta na leitura.
pub const RECUSA_SEM_CONFIRMACAO: &str = "Recusa(\"sem confirmação de envio na página";

/// O mesmo texto, como a pessoa o vê na página: as quebras de linha e os espaços seguidos valem um espaço (a extensão lê o
/// corpo assim desde a 0.17.3).
fn mesmo_texto(a: &str, b: &str) -> bool {
    let n = |s: &str| s.split_whitespace().collect::<Vec<_>>().join(" ");
    n(a) == n(b)
}

/// D126, vigésimo quarto acréscimo (ck): o contexto do pedido de escrita de um texto, que o pedido da conferência desse
/// texto leva junto: a conversa (em `conteudo.conversa`), o anexo que vai com a mensagem (o nome, em
/// `campanha.anexo_da_mensagem`) e os fatos do passo (o `extra` do pedido de escrita, na parte `campanha`: a instrução do
/// passo, o convite pulado, o tipo e a ação da resposta). O texto a conferir continua só o texto.
///
/// D129 (cq): também o tipo do pedido de escrita e o passo, de que a revisão tira a ação escolhida por extenso.
#[derive(Debug, Clone, Default)]
pub struct ContextoDaConferencia {
    pub conversa: Vec<(String, String)>,
    pub anexo: Option<String>,
    pub extra: Value,
    pub tipo: Option<Tipo>,
    pub passo: String,
    /// D129, vigésimo nono acréscimo (dc): o número do passo na sequência, contado de 1, e quantos passos ela tem, quando o
    /// texto é de um passo da campanha; a revisão o acha pela etapa da pessoa quando quem monta o contexto não o deu.
    pub passo_na_sequencia: Option<(i64, i64)>,
}

/// D129, vigésimo sétimo acréscimo (cq): o que a revisão decidiu sobre um texto, com o motivo dela.
#[derive(Debug, Clone, PartialEq)]
pub enum Revisao {
    PodeSair,
    Reescrever(String),
    /// «SEGURAR: responder de forma mais contida»
    Contida(String),
    /// «SEGURAR: pular este passo»
    Pular(String),
    /// «PASSAR PARA A PESSOA»
    Passar(String),
}

impl Revisao {
    /// O motivo dito pela revisão (vazio no «PODE SAIR»).
    pub fn motivo(&self) -> String {
        match self {
            Revisao::PodeSair => String::new(),
            Revisao::Reescrever(m) | Revisao::Contida(m) | Revisao::Pular(m) | Revisao::Passar(m) => m.clone(),
        }
    }
    /// O motivo como o texto barrado o guarda: o de «REESCREVER» sozinho (como a conferência de antes dizia a regra); o das
    /// outras formas com a forma na frente.
    pub fn motivo_dito(&self) -> String {
        match self {
            Revisao::PodeSair => String::new(),
            Revisao::Reescrever(m) => m.clone(),
            Revisao::Contida(m) => format!("{} {}; {m}", ia::SEGURAR, ia::MAIS_CONTIDA),
            Revisao::Pular(m) => format!("{} {}; {m}", ia::SEGURAR, ia::PULAR_ESTE_PASSO),
            Revisao::Passar(m) => format!("{} {m}", ia::PASSAR_PARA_A_PESSOA),
        }
    }
}

/// D129 (cq): o que a escrita revista devolve. `Texto`: passou. `Contida(texto, motivo)`: em `escrever_revisto`, o texto
/// contido aprovado e o motivo de a revisão ter segurado o primeiro (dentro de `escrever_um_texto`, o texto segurado).
/// `Barrada`: barrada depois das reescritas. `Humano`: quem escreve passou ao humano. `Passar(texto, motivo)`: a revisão
/// passou para a pessoa (ou segurou onde segurar não cabe). `Pulado(texto, motivo)`: a revisão mandou pular o passo.
#[derive(Debug, Clone, PartialEq)]
pub enum Revista {
    Texto(String),
    Contida(String, String),
    Barrada(String, Vec<String>),
    Humano(String),
    Passar(String, String),
    Pulado(String, String),
}

/// D129 (cq): onde segurar cabe. A resposta mais contida, na resposta e na sugestão escritas pela IA; pular o passo, no
/// passo de mensagem da sequência. Em todo outro lugar (o convite, a retomada, as chamadas de `agenda.rs`), o que a revisão
/// segura fica com a pessoa, com o motivo.
#[derive(Debug, Clone, Copy, Default)]
pub struct Cabe {
    pub contida: bool,
    pub pular: bool,
}

/// Os dias da semana, para a data de hoje que vai à revisão.
pub const DIAS_DA_SEMANA: [&str; 7] = ["segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado", "domingo"];
/// D129 (cq): a frase dos fatos do sistema sobre os horários do pedido.
pub const FATO_DOS_HORARIOS_LIVRES: &str = "Os horários em «campanha.horarios_livres» foram lidos agora da agenda e estão livres.";
/// D129 (cq): a frase do programa no pedido de escrita do texto contido (`campanha.resposta_contida`).
pub const FRASE_DA_RESPOSTA_CONTIDA: &str = "A revisão segurou o texto anterior escrito para esta pessoa: o texto segurado e o motivo estão em «conteudo.segurado». Escreva de novo, de forma mais contida: responda ao que o contato disse por último e retome o assunto com uma pergunta, sem oferecer horários e sem pedir dado.";
/// D129 (cq): o começo do motivo que chega a quem só conhece as três formas de antes (`agenda.rs`).
pub const FRASE_DA_REVISAO_PASSOU: &str = "a revisão passou para você";
/// D129 (cq): as linhas novas do registro (segurar com a resposta mais contida, pular o passo, passar para a pessoa).
pub const TIPO_REVISAO_SEGUROU: &str = "revisao-segurou";
pub const TIPO_REVISAO_PULOU: &str = "revisao-pulou";
pub const TIPO_REVISAO_PASSOU: &str = "revisao-passou-a-pessoa";
/// D129 (cq): a linha do registro da resposta contida que vira ação, e a chave que guarda que ela foi contida.
pub const TIPO_RESPOSTA_CONTIDA: &str = "resposta-contida";
/// D129, vigésimo oitavo acréscimo (cw): quantas tentativas novas a revisão ganha quando a resposta não começa por nenhuma
/// das quatro formas (o mesmo pedido); persistindo, só aquela ação fica com a pessoa, com este motivo, e a linha do registro
/// guarda as respostas cruas.
pub const TENTATIVAS_DA_REVISAO_SEM_FORMA: usize = 1;
pub const MOTIVO_DA_REVISAO_SEM_FORMA: &str = "a revisão não respondeu numa das quatro formas";
pub const TIPO_REVISAO_SEM_FORMA: &str = "revisao-sem-forma";
/// D129, vigésimo oitavo acréscimo (cu): o fato do pedido da revisão quando não há mensagem guardada com o contato.
pub const FATO_SEM_CONVERSA_GUARDADA: &str = "não há mensagem guardada com este contato: «conteudo.conversa» vai vazia porque o sistema não guardou nenhuma mensagem desta conversa, e isso não prova que nada foi enviado; o que o sistema já fez para esta pessoa nesta campanha está em «fatos_do_sistema.acoes_feitas».";
/// (cu): o fato das ações da campanha quando nenhuma foi feita ainda para a pessoa.
pub const FATO_SEM_ACOES_FEITAS: &str = "nenhuma ação desta campanha foi feita ainda para esta pessoa";

/// (cu): o fato do pedido da revisão sobre a conversa que vai nele: quantas mensagens guardadas vão, ou que não há mensagem
/// guardada com o contato (`guardadas`: quantas há no banco), ou que a guardada não vai neste pedido.
pub fn fato_da_conversa(no_pedido: usize, guardadas: usize) -> String {
    match (no_pedido, guardadas) {
        (0, 0) => FATO_SEM_CONVERSA_GUARDADA.to_string(),
        (0, g) => format!("a conversa guardada com este contato ({g} mensagem(ns)) não vai neste pedido: «conteudo.conversa» vai vazia, e isso não prova que nada foi enviado; o que o sistema já fez para esta pessoa nesta campanha está em «fatos_do_sistema.acoes_feitas»."),
        (1, _) => "vai em «conteudo.conversa» 1 mensagem guardada da conversa com este contato, na ordem da conversa.".to_string(),
        (n, _) => format!("vão em «conteudo.conversa» as {n} mensagens guardadas da conversa com este contato, na ordem da conversa."),
    }
}

/// O nome da forma da revisão, como as linhas do registro o guardam.
pub fn nome_da_forma(r: &Revisao) -> &'static str {
    match r {
        Revisao::PodeSair => "PODE SAIR",
        Revisao::Reescrever(_) => "REESCREVER",
        Revisao::Contida(_) => ia::MAIS_CONTIDA,
        Revisao::Pular(_) => ia::PULAR_ESTE_PASSO,
        Revisao::Passar(_) => "PASSAR PARA A PESSOA",
    }
}

/// D129 (cq): a ação escolhida, por extenso, tirada do tipo e do passo do pedido de escrita e dos fatos do passo.
pub fn acao_escolhida(ctx: &ContextoDaConferencia) -> String {
    let x = &ctx.extra;
    let s = |k: &str| x.get(k).and_then(|v| v.as_str()).map(String::from);
    let tipo_e_acao = || match (s("tipo_resposta"), s("acao")) {
        (Some(t), Some(a)) => format!("; o sistema deu à última mensagem do contato o tipo «{t}», e a campanha liga a esse tipo a ação «{a}»"),
        (Some(t), None) => format!("; o sistema deu à última mensagem do contato o tipo «{t}»"),
        _ => String::new(),
    };
    if x.get("resposta_contida").is_some() {
        return format!("responder à última mensagem do contato de forma mais contida: responder ao que ele disse por último e retomar o assunto com uma pergunta, sem oferecer horários e sem pedir dado{}{}",
                       s("tipo_resposta").map(|t| format!("; o sistema deu à mensagem o tipo «{t}»")).unwrap_or_default(),
                       if s("tipo_resposta").is_some() { ", e a ação que a campanha liga a esse tipo não se aplica a este texto" } else { "" });
    }
    let estado = x.get("marcacao").and_then(|m| m.get("estado")).and_then(|v| v.as_str()).unwrap_or("");
    match ctx.passo.as_str() {
        "nota" => "mandar um convite de conexão com esta nota".into(),
        // D129, vigésimo nono acréscimo (dc): em todo passo do tipo mensagem, o número do passo na sequência (achado 40: a
        // mensagem do passo 2 era dita «a primeira mensagem»)
        p if (p == "mensagem" || p.starts_with("acompanhamento-")) && ctx.passo_na_sequencia.is_some() && !crate::mutante::ativo("M-FL-20") => {
            let (n, de) = ctx.passo_na_sequencia.unwrap_or_default();
            format!("mandar a mensagem deste passo da sequência (o passo {n} de {de})")
        }
        "mensagem" => "mandar a mensagem deste passo da sequência (a primeira mensagem)".into(),
        p if p.starts_with("acompanhamento-") => format!("mandar a mensagem deste passo da sequência (o acompanhamento {})", p.trim_start_matches("acompanhamento-")),
        "retomada" => format!("mandar a retomada na data combinada{}", s("retomar_em").map(|d| format!(" ({d})")).unwrap_or_default()),
        "sugestao" => "sugerir à pessoa que usa o sistema uma resposta à última mensagem do contato (a sugestão só sai com o «ok» dela)".into(),
        "resposta" if s("pedir").is_some() => format!("responder à última mensagem do contato pedindo {}{}", s("pedir").unwrap_or_default(),
                                                      s("horario_escolhido").map(|h| format!(" (o horário escolhido: {h})")).unwrap_or_default()),
        "resposta" if estado == "horário pedido ocupado" => "responder ao pedido de troca de horário da marcação: o horário pedido está ocupado na agenda e a reunião continua marcada no horário de antes".into(),
        "resposta" if estado == "compromisso mudado" => "confirmar a troca de horário da marcação (o compromisso mudou na agenda)".into(),
        "resposta" if estado == "compromisso criado" && s("acao").is_none() => "confirmar a marcação da reunião (o compromisso foi criado na agenda)".into(),
        "resposta" => format!("responder à última mensagem do contato{}", tipo_e_acao()),
        outro => format!("escrever o texto do passo «{outro}»"),
    }
}

/// D126, vigésimo quarto acréscimo (cl): a linha do registro do acerto, ao abrir o banco, das mensagens com anexo dadas por
/// falha que já estavam guardadas.
pub const TIPO_ENVIOS_COM_ANEXO_ACERTADOS: &str = "envios-com-anexo-acertados";

impl Motor {
    /// Impressão digital da ficha: conta, destinatário, texto e anexo (nome e soma).
    pub fn ficha(&self, contato: i64, texto: &str, anexo: Option<&str>) -> R<String> {
        self.ficha_com(contato, texto, anexo, "")
    }

    /// O que entra na ficha além de conta, destinatário, texto e anexo: na resposta com tipo (D79), o tipo, a
    /// ação e a data de retomada, aprovados no mesmo «ok» que o texto (C24-04).
    pub fn extra_da_ficha(&self, id: i64) -> R<String> {
        let (t, a, r): (Option<String>, Option<String>, Option<String>) =
            self.db.query_row("SELECT tipo_resposta, acao_resposta, retomar_em FROM acoes WHERE id = ?1", params![id], |x| Ok((x.get(0)?, x.get(1)?, x.get(2)?)))?;
        Ok(match t {
            Some(t) if !crate::mutante::ativo("M-C24-04") => format!("{t}|{}|{}", a.unwrap_or_default(), r.unwrap_or_default()),
            _ => String::new(),
        })
    }

    /// A ficha recalculada a partir do que a ação guarda agora (com a conta do campo `conta`).
    pub fn ficha_da_acao(&self, id: i64) -> R<String> {
        let (contato, texto, anexo): (i64, String, Option<String>) =
            self.db.query_row("SELECT contato, texto, anexo FROM acoes WHERE id = ?1", params![id], |x| Ok((x.get(0)?, x.get(1)?, x.get(2)?)))?;
        self.ficha_com(contato, &texto, anexo.as_deref(), &self.extra_da_ficha(id)?)
    }

    pub fn ficha_com(&self, contato: i64, texto: &str, anexo: Option<&str>, extra: &str) -> R<String> {
        let dest = if crate::mutante::ativo("M-C39-02") { String::new() } else { self.chave_do_contato(contato)? };
        let anexo_parte = match anexo {
            Some(a) if !crate::mutante::ativo("M-C39-03") => {
                let sha: Option<String> = self.db.query_row("SELECT sha256 FROM anexos WHERE nome = ?1", params![a], |r| r.get(0)).optional()?;
                format!("{a}:{}", sha.unwrap_or_default())
            }
            _ => String::new(),
        };
        let conta = if crate::mutante::ativo("M-C43-01c") { String::new() } else { self.conta() };
        let base = format!("{conta}\u{1f}{dest}\u{1f}{texto}\u{1f}{anexo_parte}");
        // sem extra, a ficha é a mesma de antes (as fichas gravadas por uma instalação antiga continuam valendo)
        let base = if extra.is_empty() { base } else { format!("{base}\u{1f}{extra}") };
        Ok(crate::sha256::hex(base.as_bytes()))
    }

    pub fn criar_acao(&self, a: NovaAcao) -> R<i64> {
        let mut a = a;
        if crate::mutante::ativo("M-C52-01") && a.tipo != "visita" {
            a.origem = "ia"; // mutante: toda mensagem marcada igual
        }
        let ficha = self.ficha(a.contato, &a.texto, a.anexo.as_deref())?;
        let agora = self.agora();
        self.db.execute(
            "INSERT INTO acoes (campanha, contato, tipo, passo, texto, anexo, conta, estado, ficha, origem, dia, nao_antes, criada_em)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)",
            params![a.campanha, a.contato, a.tipo, a.passo, a.texto, a.anexo, self.conta(), a.estado, ficha, a.origem,
                    tempo::dia(&agora), a.nao_antes.map(|h| tempo::iso(&h)), tempo::iso(&agora)],
        )?;
        let id = self.db.last_insert_rowid();
        self.registrar("acao", a.campanha, Some(a.contato), json!({"acao": id, "tipo": a.tipo, "estado": a.estado, "origem": a.origem}))?;
        Ok(id)
    }

    /// A segunda chamada à IA de cada texto, por programa (só texto, não vazio) e pela IA: desde D129 (vigésimo sétimo
    /// acréscimo (cq)) é a revisão da ação inteira (`revisar`). Devolve, como antes, a lista do que barrou: vazia quando a
    /// revisão aprova; com o motivo dela quando manda reescrever, segura ou passa para a pessoa. Sem regra de quem usa, como
    /// antes, não chama a IA (é a porta do texto fixo e do texto editado).
    pub fn conferir(&self, contato: i64, texto: &str) -> R<Vec<String>> {
        self.conferir_na_campanha(None, contato, texto)
    }

    /// A segunda chamada em nome da campanha: o pedido leva o briefing (as regras só da campanha também contam; item 85).
    pub fn conferir_na_campanha(&self, campanha: Option<i64>, contato: i64, texto: &str) -> R<Vec<String>> {
        self.conferir_com_contexto(campanha, contato, texto, &ContextoDaConferencia::default())
    }

    /// A revisão com o contexto do pedido de escrita daquele texto (D126 (ck)), lida como lista do que barrou: as portas de
    /// hoje do texto fixo e do texto editado (sem regra nenhuma, nada se pede à IA). Em qualquer resposta que não seja
    /// «PODE SAIR», o texto fica barrado com o motivo (sem reescrita).
    pub fn conferir_com_contexto(&self, campanha: Option<i64>, contato: i64, texto: &str, ctx: &ContextoDaConferencia) -> R<Vec<String>> {
        Ok(match self.revisar(campanha, contato, texto, ctx, false)? {
            Revisao::PodeSair => vec![],
            outra => vec![outra.motivo_dito()],
        })
    }

    /// D129, vigésimo sétimo acréscimo (cq): a revisão da ação inteira antes de sair, no lugar da segunda conferência só das
    /// regras. O pedido leva as regras de quem usa e o briefing, a ação escolhida por extenso (`campanha.acao_escolhida`),
    /// os fatos que o sistema sabe (`campanha.fatos_do_sistema`, mais o que o pedido de escrita já levava: a instrução do
    /// passo, o anexo, o convite pulado, o tipo e a ação, a marcação e os horários), a conversa e o texto que sairia. O
    /// texto vazio fica para reescrever, sem chamada. `sempre`: o texto escrito pela IA é revisto com regra ou sem regra;
    /// sem `sempre` (o texto fixo e o editado), sem regra nenhuma nada se pede, como antes.
    pub fn revisar(&self, campanha: Option<i64>, contato: i64, texto: &str, ctx: &ContextoDaConferencia, sempre: bool) -> R<Revisao> {
        if texto.trim().is_empty() {
            return Ok(Revisao::Reescrever("texto vazio".into()));
        }
        let regras = self.regras_livres()?;
        let bf = match campanha {
            Some(c) => self.briefing(c)?,
            None => Value::Null,
        };
        let regras_da_campanha = bf.get("regras").and_then(|x| x.as_str()).map(|x| !x.trim().is_empty()).unwrap_or(false);
        let sempre = sempre && !crate::mutante::ativo("M-RV-03"); // M-RV-03, mutante: o texto da IA sem regra não é revisto (o código de antes)
        if regras.is_empty() && !regras_da_campanha && !sempre {
            return Ok(Revisao::PodeSair);
        }
        let ia = self.ia_em_uso().ok_or_else(|| Erro("nenhuma IA configurada para a revisão".into()))?;
        let com_contexto = !ctx.conversa.is_empty() || ctx.anexo.is_some() || ctx.extra.as_object().map(|o| !o.is_empty()).unwrap_or(false);
        if crate::mutante::ativo("M-CX-07") && com_contexto {
            return Ok(Revisao::PodeSair); // mutante: com o contexto, a revisão não revisa
        }
        let ctx = &self.com_o_passo_na_sequencia(campanha, contato, ctx)?;
        let fatos = self.fatos_do_sistema(campanha, contato, ctx)?;
        let p = self.pedido_da_conferencia(campanha, self.nome_do_contato(contato)?, regras, texto, ctx, fatos)?;
        // D129, vigésimo oitavo acréscimo (cw): a resposta sem nenhuma das quatro formas ganha uma tentativa nova (o mesmo
        // pedido); persistindo, só aquela ação fica com a pessoa, pelo caminho do «PASSAR PARA A PESSOA», com o motivo e as
        // respostas cruas no registro. Nunca aprova. A falha da própria IA (o `Err` de `pedir`) segue o caminho de hoje.
        let novas = if crate::mutante::ativo("M-RC-07") { 0 } else { TENTATIVAS_DA_REVISAO_SEM_FORMA }; // M-RC-07, mutante: sem a tentativa nova
        let mut cruas: Vec<String> = vec![];
        let (forma, motivo) = loop {
            let lida = match ia.pedir(&p)? {
                Resposta::Revisao { forma, motivo } => Ok((forma, motivo)),
                // a IA que devolve texto corrido: a mesma leitura da linha
                Resposta::Texto { texto, .. } => match ia::ler_revisao(&texto)? {
                    Resposta::Revisao { forma, motivo } => Ok((forma, motivo)),
                    Resposta::SemForma { cru } => Err(cru),
                    outra => Err(format!("{outra:?}")),
                },
                Resposta::SemForma { cru } => Err(cru),
                outra => Err(format!("{outra:?}")),
            };
            match lida {
                Ok(x) => break x,
                Err(cru) if crate::mutante::ativo("M-RC-08") => {
                    return Err(Erro(format!("revisão ilegível (nenhuma das quatro formas): {cru}"))); // mutante: o erro de antes, que para a fila
                }
                Err(cru) => {
                    cruas.push(cru);
                    if cruas.len() > novas {
                        let guardadas = if crate::mutante::ativo("M-RC-09") { json!([]) } else { json!(cruas) }; // M-RC-09, mutante: sem as respostas cruas
                        self.registrar(TIPO_REVISAO_SEM_FORMA, campanha, Some(contato),
                                       json!({"respostas": guardadas, "tentativas": cruas.len(), "motivo": MOTIVO_DA_REVISAO_SEM_FORMA}))?;
                        return Ok(Revisao::Passar(MOTIVO_DA_REVISAO_SEM_FORMA.into()));
                    }
                }
            }
        };
        let motivo = if motivo.trim().is_empty() { "a revisão não disse o motivo".to_string() } else { motivo };
        Ok(match forma {
            FormaDaRevisao::PodeSair => Revisao::PodeSair,
            FormaDaRevisao::Reescrever => Revisao::Reescrever(motivo),
            FormaDaRevisao::SegurarContida => Revisao::Contida(motivo),
            FormaDaRevisao::SegurarPular => Revisao::Pular(motivo),
            FormaDaRevisao::PassarParaAPessoa if crate::mutante::ativo("M-RV-05") => Revisao::PodeSair, // mutante: passar para a pessoa aprova
            FormaDaRevisao::PassarParaAPessoa => Revisao::Passar(motivo),
        })
    }

    /// D129, vigésimo nono acréscimo (dc): o contexto com o número do passo na sequência, quando o texto é de um passo de
    /// mensagem da campanha e quem montou o contexto não o deu: o passo em que a pessoa está (a etapa, contada de 1, que é o
    /// passo que se monta ou se envia agora) e quantos passos a campanha tem.
    pub(crate) fn com_o_passo_na_sequencia(&self, campanha: Option<i64>, contato: i64, ctx: &ContextoDaConferencia) -> R<ContextoDaConferencia> {
        let mut c = ctx.clone();
        let de_mensagem = ctx.passo == "mensagem" || ctx.passo.starts_with("acompanhamento-");
        if let (None, Some(camp), true) = (c.passo_na_sequencia, campanha, de_mensagem) {
            let etapa: Option<i64> = self.db.query_row("SELECT etapa FROM membros WHERE campanha = ?1 AND contato = ?2", params![camp, contato], |r| r.get(0)).optional()?;
            if let Some(e) = etapa {
                c.passo_na_sequencia = Some((e + 1, self.passos(camp)?.len() as i64));
            }
        }
        Ok(c)
    }

    /// D129 (cq): os fatos que o sistema sabe, prontos, para a revisão não palpitar: a data de hoje com o dia da semana; o
    /// estado da conexão, quando guardado (o grau do contato, o convite desta campanha e o aceite); o convite pulado com o
    /// motivo, quando o pedido de escrita não o levava; a frase de que os horários do pedido foram lidos da agenda e estão
    /// livres; e se o convite de agenda já saiu. O que o sistema confere sozinho na página (a conexão) vai como fato, não
    /// como pergunta.
    fn fatos_do_sistema(&self, campanha: Option<i64>, contato: i64, ctx: &ContextoDaConferencia) -> R<Value> {
        let agora = self.agora();
        let mut f = json!({"hoje": format!("{}, {}", DIAS_DA_SEMANA[agora.weekday().num_days_from_monday() as usize], tempo::data_de_leitura(&agora))});
        let grau: Option<i64> = self.db.query_row("SELECT grau FROM contatos WHERE id = ?1", params![contato], |r| r.get(0)).optional()?.flatten();
        let (convite_em, aceite_em): (Option<String>, Option<String>) = match campanha {
            Some(c) => self.db.query_row("SELECT convite_em, aceite_em FROM membros WHERE campanha = ?1 AND contato = ?2", params![c, contato], |r| Ok((r.get(0)?, r.get(1)?))).optional()?.unwrap_or((None, None)),
            None => (None, None),
        };
        let mut conexao = vec![];
        match grau {
            Some(1) => conexao.push("é conexão de 1º grau (grau guardado pelo sistema)".to_string()),
            Some(g) => conexao.push(format!("não é conexão: {g}º grau (grau guardado pelo sistema)")),
            None => {}
        }
        let dia = |s: &str| tempo::ler(s).map(|h| tempo::data_de_leitura(&h)).unwrap_or_else(|_| s.to_string());
        // D129, vigésimo oitavo acréscimo (cv): o convite pulado (por já ser conexão ou por já ter respondido) grava a hora do
        // aceite sem ter havido convite; o pedido diz o que houve uma vez só, pelo fato do convite pulado
        let pulado = match campanha {
            Some(c) if !crate::mutante::ativo("M-RC-06") => self.fato_do_convite_pulado(c, contato)?.is_some(), // M-RC-06, mutante: o aceite dito de quem teve o convite pulado
            _ => false,
        };
        match (&convite_em, &aceite_em) {
            (_, Some(_)) if pulado => {}
            (_, Some(a)) => conexao.push(format!("aceitou o convite de conexão desta campanha (aceite visto em {})", dia(a))),
            (Some(c), None) => conexao.push(format!("recebeu o convite de conexão desta campanha em {} e ainda não aceitou", dia(c))),
            _ => {}
        }
        if !conexao.is_empty() {
            f["conexao"] = json!(conexao.join("; "));
        }
        if ctx.extra.get("convite_pulado").is_none() {
            if let Some(c) = campanha {
                if let Some(fato) = self.fato_do_convite_pulado(c, contato)? {
                    f["convite_pulado"] = json!(fato);
                }
            }
        }
        if ctx.extra.get("horarios_livres").is_some() {
            f["horarios_livres"] = json!(FATO_DOS_HORARIOS_LIVRES);
        }
        let agenda: Option<(String, Option<String>)> = self.db.query_row(
            "SELECT estado, feita_em FROM acoes WHERE contato = ?1 AND tipo = ?2 ORDER BY id DESC LIMIT 1",
            params![contato, crate::agenda::CONVITE_AGENDA], |r| Ok((r.get(0)?, r.get(1)?))).optional()?;
        let marca_pela_agenda = match campanha {
            Some(c) => self.config_da_campanha(c)?["reuniao"]["forma"] == crate::campanha::FORMA_AGENDA,
            None => false,
        };
        match agenda {
            Some((e, Some(h))) if e == "feita" => f["convite_de_agenda"] = json!(format!("o convite de agenda já saiu (em {})", dia(&h))),
            Some((e, _)) if e == "pendente" => f["convite_de_agenda"] = json!("o convite de agenda está preparado e ainda não saiu"),
            Some((e, _)) => f["convite_de_agenda"] = json!(format!("o convite de agenda não saiu (estado «{e}»)")),
            None if marca_pela_agenda => f["convite_de_agenda"] = json!("nenhum convite de agenda saiu para esta pessoa"),
            None => {}
        }
        // D129, vigésimo oitavo acréscimo (cu): o que é a conversa do pedido (quantas mensagens guardadas vão nele, ou que não há
        // nenhuma), para a revisão não ler a conversa vazia como prova de que nada foi enviado
        if !crate::mutante::ativo("M-RC-04") {
            let guardadas = if ctx.conversa.is_empty() { self.conversa_guardada(contato)?.len() } else { ctx.conversa.len() };
            f["conversa"] = json!(fato_da_conversa(ctx.conversa.len(), guardadas)); // M-RC-04, mutante: sem o fato da conversa
        }
        // (cu): as ações desta campanha já feitas para a pessoa (o tipo, o passo e a data de cada uma)
        if let Some(c) = campanha.filter(|_| !crate::mutante::ativo("M-RC-05")) {
            f["acoes_feitas"] = json!(self.fato_das_acoes_feitas(c, contato)?); // M-RC-05, mutante: sem as ações feitas
        }
        Ok(f)
    }

    /// (cu): as ações desta campanha já feitas para a pessoa, por extenso, na ordem em que saíram: o tipo, o passo (contado de
    /// 1, como o registro diz; «fora dos passos» na resposta e na sugestão) e a data de cada uma.
    fn fato_das_acoes_feitas(&self, camp: i64, contato: i64) -> R<String> {
        let feitas: Vec<(String, Option<i64>, Option<String>)> = {
            let mut st = self.db.prepare("SELECT tipo, passo, feita_em FROM acoes WHERE campanha = ?1 AND contato = ?2 AND estado = 'feita' ORDER BY COALESCE(feita_em, criada_em), id")?;
            let v = st.query_map(params![camp, contato], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?.collect::<Result<Vec<_>, _>>()?;
            v
        };
        if feitas.is_empty() {
            return Ok(FATO_SEM_ACOES_FEITAS.to_string());
        }
        let dia = |s: &str| tempo::ler(s).map(|h| tempo::data_de_leitura(&h)).unwrap_or_else(|_| s.to_string());
        let itens: Vec<String> = feitas
            .iter()
            .map(|(t, p, h)| {
                let passo = p.map(|p| format!("passo {}", p + 1)).unwrap_or_else(|| "fora dos passos".into());
                format!("{t} ({passo}) em {}", h.as_deref().map(dia).unwrap_or_else(|| "data não guardada".into()))
            })
            .collect();
        Ok(format!("as ações desta campanha já feitas para esta pessoa, na ordem: {}", itens.join("; ")))
    }

    /// D129, vigésimo oitavo acréscimo (cu): a conversa guardada com o contato, as mensagens da tabela `mensagens` na ordem da
    /// conversa, pela mesma leitura que a resposta usa (`conversa_para_ia`, pela conversa ligada ao contato). Vazia quando não
    /// há conversa guardada.
    pub(crate) fn conversa_guardada(&self, contato: i64) -> R<Vec<(String, String)>> {
        let c: Option<String> = self.db.query_row("SELECT conversa_id FROM contatos WHERE id = ?1", params![contato], |r| r.get(0)).optional()?.flatten();
        match c {
            Some(c) => self.conversa_para_ia(&c),
            None => Ok(vec![]),
        }
    }

    /// (cu): a conversa que vai no pedido do texto de passo (a nota do convite, a mensagem, o acompanhamento, o texto fixo).
    fn conversa_do_passo(&self, contato: i64) -> R<Vec<(String, String)>> {
        if crate::mutante::ativo("M-RC-01") {
            return Ok(vec![]); // mutante: o texto de passo sem a conversa guardada (o código de antes)
        }
        self.conversa_guardada(contato)
    }

    /// O pedido da revisão, como vai à IA: as regras, o nome do contato, o texto que sairia (`conteudo.texto_a_conferir`), a
    /// conversa (`conteudo.conversa`), e na parte `campanha` o briefing, os fatos do pedido de escrita (a instrução do passo,
    /// o convite pulado, o tipo e a ação, a marcação), o anexo (`anexo_da_mensagem`), a ação escolhida por extenso
    /// (`acao_escolhida`) e os fatos do sistema (`fatos_do_sistema`). Uma função só monta o pedido de verdade (`revisar`) e o
    /// de amostra da forma da revisão (`forma_da_conferencia`, D127), para a marca mudar sozinha quando o pedido muda.
    fn pedido_da_conferencia(&self, campanha: Option<i64>, contato: String, regras: Vec<String>, texto: &str, ctx: &ContextoDaConferencia, fatos: Value) -> R<Pedido> {
        let conversa = if crate::mutante::ativo("M-CX-01") { vec![] } else { ctx.conversa.clone() };
        let extra = if crate::mutante::ativo("M-CX-03") { json!({}) } else { ctx.extra.clone() };
        let mut da_campanha = self.pedido_da_campanha(campanha, extra)?;
        if !da_campanha.is_object() {
            da_campanha = json!({});
        }
        if !crate::mutante::ativo("M-CG-05") {
            da_campanha = self.com_comunicacao_geral(da_campanha)?; // (df): a comunicação geral também no pedido da revisão (M-CG-05, mutante: sem ela)
        }
        if let Some(a) = ctx.anexo.as_deref().filter(|_| !crate::mutante::ativo("M-CX-02")) {
            da_campanha["anexo_da_mensagem"] = json!(a);
        }
        if !crate::mutante::ativo("M-RV-06") {
            da_campanha["acao_escolhida"] = json!(acao_escolhida(ctx)); // M-RV-06, mutante: sem a ação escolhida
        }
        if !crate::mutante::ativo("M-RV-07") {
            da_campanha["fatos_do_sistema"] = fatos; // M-RV-07, mutante: sem os fatos do sistema
        }
        let texto_a_conferir = if crate::mutante::ativo("M-CX-04") {
            // mutante: o contexto colado ao texto a conferir
            let c: Vec<String> = conversa.iter().map(|(a, t)| format!("{a}: {t}")).collect();
            format!("{}\n{texto}", c.join("\n"))
        } else {
            texto.to_string()
        };
        Ok(Pedido {
            tipo: Tipo::Conferir,
            passo: "conferencia".into(),
            regras,
            assuntos_para_humano: vec![],
            contato,
            perfil: json!({}),
            conversa,
            texto_a_conferir: Some(texto_a_conferir),
            campanha: da_campanha,
            reescrita: None,
            segurado: None,
            aviso: None,
        })
    }

    /// D127, vigésimo quinto acréscimo (cm): a forma da revisão, como ela vai à IA. É o pedido da revisão montado pela mesma
    /// função que monta o de verdade (`pedido_da_conferencia`), com texto, regra, conversa, anexo, fatos do passo, ação e
    /// fatos do sistema de amostra, escrito nas duas formas em que o pedido sai (JSON e texto corrido). Leva a instrução de
    /// quem revisa, a forma de responder, o lugar de cada parte no pedido e a forma de escrever o pedido: quando o programa
    /// muda qualquer um deles, a forma muda sozinha. Entra na marca da resposta barrada e do passo barrado. A amostra não
    /// depende do dia nem do banco: a marca não muda sozinha de um dia para outro.
    pub fn forma_da_conferencia(&self, campanha: Option<i64>) -> R<String> {
        const AMOSTRA: &str = "amostra da forma da conferência";
        if crate::mutante::ativo("M-RB-09") {
            // mutante: a forma da conferência montada à parte, só com a instrução de quem confere (sem o contexto do pedido)
            return Ok(crate::ia::instrucoes(Tipo::Conferir).to_string());
        }
        let ctx = ContextoDaConferencia {
            conversa: vec![("eu".into(), AMOSTRA.into()), ("contato".into(), AMOSTRA.into())],
            anexo: Some(AMOSTRA.into()),
            extra: json!({"fato_do_passo": AMOSTRA}),
            tipo: Some(Tipo::Escrever),
            passo: AMOSTRA.into(),
            passo_na_sequencia: None,
        };
        let fatos = json!({"hoje": AMOSTRA, "conexao": AMOSTRA, "convite_pulado": AMOSTRA, "horarios_livres": AMOSTRA, "convite_de_agenda": AMOSTRA,
                           "conversa": AMOSTRA, "acoes_feitas": AMOSTRA});
        let p = self.pedido_da_conferencia(campanha, AMOSTRA.into(), vec![AMOSTRA.into()], AMOSTRA, &ctx, fatos)?;
        Ok(format!("{}\u{1f}{}", crate::ia::pedido_json(&p), crate::ia::pedido_texto(&p)))
    }

    /// Pede à IA o texto do passo e passa pela revisão. Conta cada texto escrito pela IA para a taxa de erro da campanha
    /// (D40), pelo resultado final (D129 (cr)).
    pub fn escrever(&self, campanha: Option<i64>, contato: i64, tipo: Tipo, passo: &str, conversa: Vec<(String, String)>) -> R<Escrita> {
        self.escrever_com(campanha, contato, tipo, passo, conversa, json!({}))
    }

    /// Como `escrever`, com o que o passo ou a ação acrescenta ao pedido, fora do conteúdo (`extra`: a
    /// instrução do passo, a ação, a forma de marcar a reunião). O briefing da campanha vai sempre (item 85).
    pub fn escrever_com(&self, campanha: Option<i64>, contato: i64, tipo: Tipo, passo: &str, conversa: Vec<(String, String)>, extra: Value) -> R<Escrita> {
        self.escrever_com_anexo(campanha, contato, tipo, passo, conversa, extra, None)
    }

    /// Como `escrever_com`, com o anexo que vai junto com a mensagem (o nome). Devolve as três formas de antes: é o caminho
    /// das chamadas que não segurar nem pular cabem (as de `agenda.rs`, a confirmação, a troca de horário e o pedido do
    /// e-mail): o que a revisão segura ou passa para a pessoa chega como «passo ao humano», com o motivo dela.
    #[allow(clippy::too_many_arguments)]
    pub fn escrever_com_anexo(&self, campanha: Option<i64>, contato: i64, tipo: Tipo, passo: &str, conversa: Vec<(String, String)>, extra: Value, anexo: Option<&str>) -> R<Escrita> {
        Ok(match self.escrever_revisto(campanha, contato, tipo, passo, conversa, extra, anexo, Cabe::default())? {
            Revista::Texto(t) => Escrita::Texto(t),
            Revista::Barrada(t, v) => Escrita::Barrada(t, v),
            Revista::Humano(m) => Escrita::Humano(m),
            Revista::Passar(_, m) | Revista::Contida(_, m) | Revista::Pulado(_, m) => Escrita::Humano(format!("{FRASE_DA_REVISAO_PASSOU}: {m}")),
        })
    }

    /// D129 (cq): escreve um texto e o revê, e, quando a revisão segura com «responder de forma mais contida» e isso cabe
    /// (a resposta e a sugestão), escreve de novo o texto contido, que passa pela revisão como qualquer texto e conta como
    /// texto próprio (D129 (cr)). Devolve `Revista::Contida` com o texto contido aprovado e o motivo de ter segurado; o
    /// texto contido segurado de novo ou passado fica com a pessoa (`Passar`), sem laço.
    #[allow(clippy::too_many_arguments)]
    pub fn escrever_revisto(&self, campanha: Option<i64>, contato: i64, tipo: Tipo, passo: &str, conversa: Vec<(String, String)>, extra: Value, anexo: Option<&str>, cabe: Cabe) -> R<Revista> {
        let r = self.escrever_um_texto(campanha, contato, tipo, passo, &conversa, &extra, anexo, None, cabe)?;
        let Revista::Contida(segurado, motivo) = r else { return Ok(r) };
        if crate::mutante::ativo("M-RV-08") {
            return Ok(Revista::Texto(segurado)); // mutante: o texto segurado sai como foi escrito
        }
        let mut ex = json!({"resposta_contida": FRASE_DA_RESPOSTA_CONTIDA});
        if let Some(t) = extra.get("tipo_resposta") {
            ex["tipo_resposta"] = t.clone();
        }
        let seg = json!({"texto_segurado": segurado, "motivo": motivo});
        let cabe_de_novo = if crate::mutante::ativo("M-RV-09") { cabe } else { Cabe::default() }; // M-RV-09, mutante: o contido segurado de novo volta ao laço
        match self.escrever_um_texto(campanha, contato, tipo, passo, &conversa, &ex, None, Some(seg), cabe_de_novo)? {
            Revista::Texto(t) => Ok(Revista::Contida(t, motivo)),
            Revista::Contida(t, _) => Ok(Revista::Contida(t, motivo)),
            outra => Ok(outra),
        }
    }

    /// Um texto: o pedido de escrita e a revisão, com a reescrita de D128 (cn) e as quatro respostas de D129 (cq).
    ///
    /// «REESCREVER: motivo»: o texto volta a quem escreve num pedido de escrita novo, com o texto barrado e o motivo
    /// (`conteudo.reescrita`) e a frase do que fazer (`campanha.reescrita`), até `REESCRITAS_DO_BARRADO` vezes; cada
    /// tentativa é revista de novo com o mesmo contexto (o do pedido de escrita, sem a reescrita) e deixa uma linha
    /// «conferencia-barrou» com a forma, o número da tentativa e o motivo; a que não passa na última volta barrada, com o
    /// texto e o motivo da última. «SEGURAR: responder de forma mais contida» (onde cabe): devolve `Contida` com o texto
    /// segurado e o motivo (quem chama escreve o contido). «SEGURAR: pular este passo» (onde cabe): `Pulado`. O que não cabe
    /// e «PASSAR PARA A PESSOA»: `Passar`, com o texto e o motivo. «Passo ao humano» de quem escreve: como antes.
    ///
    /// D129 (cr): uma linha em `ia_escritas` por texto, pelo resultado final: passou (de primeira ou reescrito), segurado,
    /// pulado ou passado pela revisão, 0 erro; barrado depois das reescritas, 1 erro; «passo ao humano» de quem escreve
    /// depois de uma reescrita, 1 erro, e de primeira, nenhuma linha (como antes). A taxa se confere uma vez, no fim.
    #[allow(clippy::too_many_arguments)]
    fn escrever_um_texto(&self, campanha: Option<i64>, contato: i64, tipo: Tipo, passo: &str, conversa: &[(String, String)], extra: &Value, anexo: Option<&str>,
                         segurado: Option<Value>, cabe: Cabe) -> R<Revista> {
        let ia = self.ia_em_uso().ok_or_else(|| Erro("nenhuma IA configurada".into()))?;
        let perfil = if crate::mutante::ativo("M-C21-01") {
            json!({})
        } else if crate::mutante::ativo("M-C21-01b") {
            // mutante: o perfil de outro contato
            let outro: Option<i64> = self.db.query_row("SELECT id FROM contatos WHERE id <> ?1 ORDER BY id LIMIT 1", params![contato], |r| r.get(0)).optional()?;
            self.perfil_guardado(outro.unwrap_or(contato))?
        } else {
            self.perfil_guardado(contato)?
        };
        // D130 a D132 (dg): na resposta e na sugestão de uma campanha, o fato do dia e da hora que o contato pediu na última
        // mensagem dele (guardado; nada se pede à IA aqui) vai ao pedido de escrita e, pelo contexto, ao da revisão
        let mut extra = extra.clone();
        // D137: com o horário da marcação reconhecido, o fato do pedido não vai (M-EH-04, mutante: vai, o código de antes)
        let reconhecido = crate::agenda::horario_reconhecido_no_pedido(&extra) && !crate::mutante::ativo("M-EH-04");
        if let (Some(c), Tipo::Responder | Tipo::Sugerir, false) = (campanha, tipo, reconhecido) {
            if let Some(f) = self.pedido_do_contato_guardado(c, contato)?.filter(|_| !crate::mutante::ativo("M-PC-11")) {
                if !extra.is_object() {
                    extra = json!({});
                }
                extra["pedido_do_contato"] = f; // M-PC-11, mutante: sem o fato
            }
        }
        let extra = &extra;
        let pular_revisao = crate::mutante::ativo("M-C21-02") || (crate::mutante::ativo("M-C21-03") && tipo == Tipo::Responder);
        let envia_reprovada = crate::mutante::ativo("M-C21-02b");
        // D126 (ck): a revisão leva o contexto deste pedido de escrita (a conversa, o anexo, os fatos do passo); o mesmo em
        // cada tentativa (a reescrita não entra no contexto da revisão)
        let mut extra_da_revisao = extra.clone();
        if crate::mutante::ativo("M-PC-10") {
            extra_da_revisao.as_object_mut().map(|o| o.remove("pedido_do_contato")); // mutante: o fato só no pedido de escrita
        }
        let ctx = ContextoDaConferencia { conversa: conversa.to_vec(), anexo: anexo.map(String::from), extra: extra_da_revisao, tipo: Some(tipo), passo: passo.to_string(), passo_na_sequencia: None };
        let reescritas = if crate::mutante::ativo("M-RE-01") {
            0 // mutante: o texto barrado não volta a quem escreve (o código de antes)
        } else if crate::mutante::ativo("M-RE-03") {
            REESCRITAS_DO_BARRADO + 1 // mutante: uma reescrita a mais que o número
        } else {
            REESCRITAS_DO_BARRADO
        };
        let mut barrado: Option<(String, Vec<String>)> = None;
        let mut barradas = 0usize; // tentativas barradas (para o defeito plantado da contagem de antes)
        let mut tentativas = 0usize;
        let fim = 'tentativas: {
            for tentativa in 0..=reescritas {
                tentativas += 1;
                let mut extra_do_pedido = extra.clone();
                let mut reescrita = None;
                if let Some((t, v)) = &barrado {
                    if !crate::mutante::ativo("M-RE-02") {
                        // o texto barrado e o motivo vão como dado; a frase do que fazer é do programa
                        reescrita = Some(json!({"texto_barrado": t, "motivo": v, "reescrita": tentativa, "de": reescritas}));
                        if !extra_do_pedido.is_object() {
                            extra_do_pedido = json!({});
                        }
                        extra_do_pedido["reescrita"] = json!(FRASE_DA_REESCRITA);
                    }
                }
                let p = Pedido {
                    tipo,
                    passo: passo.to_string(),
                    regras: if crate::mutante::ativo("M-C12-01") { vec![] } else { self.regras_livres()? },
                    assuntos_para_humano: self.assuntos_humano(),
                    contato: self.nome_do_contato(contato)?,
                    perfil: perfil.clone(),
                    // M-RC-02, mutante: o pedido de escrita do texto de passo sem a conversa (só a revisão a leva)
                    conversa: if crate::mutante::ativo("M-RC-02") && tipo == Tipo::Escrever && (passo == "nota" || passo == "mensagem" || passo.starts_with("acompanhamento-")) {
                        vec![]
                    } else {
                        conversa.to_vec()
                    },
                    texto_a_conferir: None,
                    // (df): a comunicação geral de quem usa, em todo pedido de escrita (M-CG-02, mutante: só no de revisão)
                    campanha: if crate::mutante::ativo("M-CG-02") || (campanha.is_none() && crate::mutante::ativo("M-CG-07")) { self.pedido_da_campanha(campanha, extra_do_pedido)? } else { self.com_comunicacao_geral(self.pedido_da_campanha(campanha, extra_do_pedido)?)? },
                    reescrita,
                    segurado: segurado.clone(),
                    aviso: None,
                };
                let texto = match ia.pedir(&p)? {
                    Resposta::Texto { texto, .. } => texto,
                    Resposta::PassoAoHumano { .. } if tentativa > 0 && crate::mutante::ativo("M-RE-09") => {
                        // mutante: o «passo ao humano» numa reescrita fica como o texto barrado de antes
                        let (t, v) = barrado.take().unwrap_or_default();
                        break 'tentativas Revista::Barrada(t, v);
                    }
                    Resposta::PassoAoHumano { motivo } => break 'tentativas Revista::Humano(motivo),
                    outra => return Err(Erro(format!("a IA devolveu outra coisa no lugar do texto: {outra:?}"))),
                };
                let ctx_da_vez = if tentativa > 0 && crate::mutante::ativo("M-RE-07") { ContextoDaConferencia::default() } else { ctx.clone() };
                let revisao = if pular_revisao { Revisao::PodeSair } else { self.revisar(campanha, contato, &texto, &ctx_da_vez, true)? };
                match revisao {
                    Revisao::PodeSair => break 'tentativas Revista::Texto(texto),
                    Revisao::Reescrever(_) if envia_reprovada => break 'tentativas Revista::Texto(texto),
                    Revisao::Reescrever(m) => {
                        barradas += 1;
                        let volta = tentativa < reescritas;
                        if tentativa == 0 || !crate::mutante::ativo("M-RE-08") {
                            self.registrar("conferencia-barrou", campanha, Some(contato),
                                           json!({"violacoes": [m], "forma": "REESCREVER", "tentativa": tentativa + 1, "volta_a_quem_escreve": volta}))?;
                        }
                        if volta {
                            barrado = Some((texto, vec![m]));
                            continue;
                        }
                        break 'tentativas Revista::Barrada(texto, vec![m]);
                    }
                    Revisao::Contida(m) if cabe.contida => {
                        self.registrar(TIPO_REVISAO_SEGUROU, campanha, Some(contato), json!({"forma": ia::MAIS_CONTIDA, "motivo": m, "tentativa": tentativa + 1}))?;
                        break 'tentativas Revista::Contida(texto, m);
                    }
                    Revisao::Pular(m) if cabe.pular => {
                        self.registrar(TIPO_REVISAO_PULOU, campanha, Some(contato), json!({"forma": ia::PULAR_ESTE_PASSO, "motivo": m, "tentativa": tentativa + 1}))?;
                        break 'tentativas Revista::Pulado(texto, m);
                    }
                    outra => {
                        // «PASSAR PARA A PESSOA», e o segurar que não cabe aqui: nada sai, fica com a pessoa
                        let (forma, nao_cabe) = match &outra {
                            Revisao::Contida(_) => (ia::MAIS_CONTIDA, true),
                            Revisao::Pular(_) => (ia::PULAR_ESTE_PASSO, true),
                            _ => ("PASSAR PARA A PESSOA", false),
                        };
                        let m = outra.motivo();
                        self.registrar(TIPO_REVISAO_PASSOU, campanha, Some(contato), json!({"forma": forma, "nao_cabe_aqui": nao_cabe, "motivo": m, "tentativa": tentativa + 1}))?;
                        let m = if nao_cabe { format!("a revisão pediu «{forma}», que não cabe nesta ação: {m}") } else { m };
                        break 'tentativas Revista::Passar(texto, m);
                    }
                }
            }
            unreachable!("o laço das tentativas sempre devolve")
        };
        // D129 (cr): a medida de erro da IA por texto, pelo resultado final
        let linhas: Vec<bool> = if crate::mutante::ativo("M-RE-06") {
            // mutante: cada tentativa conta como um texto (a contagem de antes, D128 (cn))
            let revistas = if matches!(fim, Revista::Humano(_)) { tentativas - 1 } else { tentativas };
            (0..revistas).map(|i| i < barradas).collect()
        } else {
            match &fim {
                Revista::Barrada(..) => vec![true],
                Revista::Humano(_) if barradas > 0 => vec![true],
                Revista::Humano(_) => vec![],
                Revista::Passar(..) | Revista::Contida(..) | Revista::Pulado(..) if crate::mutante::ativo("M-RV-11") => vec![true], // mutante: o que a revisão segura ou passa conta como erro
                Revista::Texto(_) | Revista::Passar(..) | Revista::Contida(..) | Revista::Pulado(..) => vec![false],
            }
        };
        let linhas = if crate::mutante::ativo("M-RV-12") && matches!(fim, Revista::Barrada(..)) { vec![false] } else { linhas }; // mutante: o barrado depois das reescritas não conta erro
        for erro_ia in &linhas {
            self.db.execute("INSERT INTO ia_escritas (campanha, acao, erro, hora) VALUES (?1, NULL, ?2, ?3)", params![campanha, *erro_ia as i64, tempo::iso(&self.agora())])?;
        }
        if let Some(c) = campanha {
            if !linhas.is_empty() {
                self.checar_taxa_de_erro(c)?;
            }
        }
        Ok(fim)
    }

    /// Aviso de erro acima do número da pessoa (item 44; D40): erros da IA sobre as mensagens da
    /// campanha. O denominador é o número de mensagens que a campanha terá (contatos vezes passos
    /// escritos pela IA), ou as já escritas, o que for maior.
    pub fn checar_taxa_de_erro(&self, campanha: i64) -> R<()> {
        let maximo = if crate::mutante::ativo("M-C44-03") { Some(20.0) } else { self.cfg("erro-maximo")?.and_then(|v| v.parse::<f64>().ok()) };
        let Some(maximo) = maximo else { return Ok(()) };
        let (erros, total) = self.taxa_da_campanha(campanha)?;
        if total > 0 && 100.0 * erros as f64 / total as f64 > maximo {
            self.avisar(
                "erro",
                &format!("A IA errou em {erros} de {total} mensagens desta campanha, acima de {maximo}%. Revise as regras ou desligue a campanha."),
                Some(campanha),
                None,
            )?;
        }
        Ok(())
    }

    /// Erros da IA e o denominador da campanha (D40): as mensagens que a campanha terá (contatos vezes
    /// passos escritos pela IA) ou as já escritas, o que for maior.
    pub fn taxa_da_campanha(&self, campanha: i64) -> R<(i64, i64)> {
        let (erros, escritas): (i64, i64) = if crate::mutante::ativo("M-C44-03b") {
            let hoje = tempo::dia(&self.agora());
            self.db.query_row(
                "SELECT COALESCE(SUM(erro), 0), COUNT(*) FROM ia_escritas WHERE campanha = ?1 AND substr(hora, 1, 10) = ?2",
                params![campanha, hoje],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )?
        } else {
            self.db.query_row("SELECT COALESCE(SUM(erro), 0), COUNT(*) FROM ia_escritas WHERE campanha = ?1", params![campanha], |r| Ok((r.get(0)?, r.get(1)?)))?
        };
        let passos_ia = self.passos(campanha)?.iter().filter(|p| p.escrito_pela_ia()).count() as i64;
        let membros: i64 = self.db.query_row("SELECT COUNT(*) FROM membros WHERE campanha = ?1", params![campanha], |r| r.get(0))?;
        let total = if crate::mutante::ativo("M-C44-03b") { escritas } else { escritas.max(passos_ia * membros) };
        Ok((erros, total))
    }

    /// Mutante M-C22-01: a decisão de quem contatar e quantos entregue à IA (o motor pergunta e obedece).
    fn ia_decide_quem(&self) -> bool {
        if !crate::mutante::ativo("M-C22-01") {
            return false;
        }
        let Some(ia) = self.ia_em_uso() else { return false };
        let mut p = Pedido::simples(Tipo::Escrever, "quem-e-quantos");
        p.regras = self.regras_livres().unwrap_or_default();
        matches!(ia.pedir(&p), Ok(Resposta::Texto { texto, .. }) if texto.contains("todos"))
    }

    /// Rotina «montar-fila»: cria as ações do dia de cada campanha ligada. Não toca o canal.
    pub fn montar_fila(&self) -> R<Value> {
        if !self.rotina_ligada("montar-fila") || self.tudo_parado() {
            // junção 7, passo 1 (por acréscimo): o motivo próprio de cada parada, para a tela não ter de adivinhar;
            // `motivo` continua como era. `parada` é a primeira a resolver (a chave de parar tudo vem antes) e
            // `paradas` traz todas as que valem agora.
            let mut paradas = Vec::new();
            if self.tudo_parado() {
                paradas.push("parar-tudo");
            }
            if !self.rotina_ligada("montar-fila") {
                paradas.push("rotina-desligada");
            }
            if crate::mutante::ativo("M-J7-01") {
                return Ok(json!({"feito": false, "motivo": "rotina desligada ou parar tudo"})); // mutante: a recusa de antes
            }
            return Ok(json!({"feito": false, "motivo": "rotina desligada ou parar tudo", "parada": paradas[0], "paradas": paradas}));
        }
        if crate::mutante::ativo("M-C16-02") && self.tipo_conta().starts_with("gratis") {
            return Ok(json!({"feito": false, "motivo": "(mutante) só anda com conta premium"}));
        }
        if crate::mutante::ativo("M-C19-05") && self.lista_nunca_contatar()?.is_empty() {
            return Ok(json!({"feito": false, "motivo": "(mutante) preencha a lista de quem nunca contatar"}));
        }
        let ia_decide = self.ia_decide_quem();
        if ia_decide {
            self.definir("mutante-ia-decide", "1")?;
        }
        let agora = self.agora();
        let hoje = tempo::dia(&agora);
        let mut criadas = 0;
        // quem não aceitou o convite no prazo da campanha (C20-08) e as retomadas marcadas (C24-04)
        criadas += self.processar_sem_aceite(&agora)?;
        criadas += self.retomadas_do_dia(&agora)?;
        // D128, vigésimo sexto acréscimo (cp): o texto de passo barrado tem a tentativa nova antes da montagem, que o monta
        self.tentar_passos_barrados()?;
        let mut st = self.db.prepare(
            "SELECT m.campanha, m.contato, m.etapa, m.pronto_em, m.aceite_em, m.estado FROM membros m JOIN campanhas c ON c.id = m.campanha
             WHERE c.ligada = 1 ORDER BY m.campanha, m.contato",
        )?;
        let membros = st
            .query_map([], |r| {
                Ok((r.get::<_, i64>(0)?, r.get::<_, i64>(1)?, r.get::<_, i64>(2)?, r.get::<_, Option<String>>(3)?, r.get::<_, Option<String>>(4)?, r.get::<_, String>(5)?))
            })?
            .collect::<Result<Vec<_>, _>>()?;
        drop(st);
        // junção 12, passo 2 (D94): quem tem o convite pulado volta à frente da lista com o passo seguinte, na mesma montagem
        let mut membros: std::collections::VecDeque<_> = membros.into();
        while let Some((camp, contato, etapa, pronto_em, aceite_em, estado)) = membros.pop_front() {
            let parou_por_resposta = estado == "respondeu" && !crate::mutante::ativo("M-C20-04");
            if estado != "ativo" && !(estado == "respondeu" && !parou_por_resposta) {
                continue;
            }
            let aberta: Option<i64> = self
                .db
                // junção 13 (C42-02): só o passo da campanha ainda aberto segura o passo seguinte; a mensagem pedida (fora dos
                // passos, sem número de passo) não segura
                .query_row(if crate::mutante::ativo("M-J13-16") { "SELECT id FROM acoes WHERE campanha = ?1 AND contato = ?2 AND estado = 'pendente' AND tipo IN ('visita', 'convite', 'mensagem')" } else { "SELECT id FROM acoes WHERE campanha = ?1 AND contato = ?2 AND estado = 'pendente' AND tipo IN ('visita', 'convite', 'mensagem') AND passo IS NOT NULL" }, params![camp, contato], |r| r.get(0))
                .optional()?;
            if aberta.is_some() {
                continue;
            }
            let passos = self.passos(camp)?;
            let Some(p) = passos.get(etapa as usize) else { continue };
            let pula_lista = crate::mutante::ativo("M-C19-06") || (crate::mutante::ativo("M-C19-06b") && p.tipo == "visitar") || ia_decide;
            if !pula_lista && self.bloqueado(contato)? {
                continue;
            }
            let pronto = match &pronto_em {
                Some(s) => tempo::ler(s)?,
                None => continue,
            };
            // relógio do contato (C20-07): a espera conta também do último toque nosso a essa pessoa
            let pronto = if (p.tipo == "mensagem" || p.tipo == "acompanhamento") && p.dias > 0 { self.relogio_do_contato(contato, pronto, p.dias)? } else { pronto };
            if tempo::dia(&pronto) > hoje {
                continue;
            }
            // junção 12, passo 2 (D94 (a) a (c)): quem já é conexão pelo grau guardado tem o convite pulado: o convite não
            // entra na fila nem conta no limite do dia; a pessoa conta como quem aceitou agora e segue para o próximo passo
            if p.tipo == "convite" && self.ja_e_conexao(contato)? {
                self.pular_convite_de_conexao(camp, contato, "o grau guardado do contato", &agora)?;
                if !crate::mutante::ativo("M-J12-09") {
                    let (e2, p2, a2, s2): (i64, Option<String>, Option<String>, String) = self.db.query_row(
                        "SELECT etapa, pronto_em, aceite_em, estado FROM membros WHERE campanha = ?1 AND contato = ?2", params![camp, contato],
                        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)))?;
                    membros.push_front((camp, contato, e2, p2, a2, s2));
                }
                continue;
            }
            // D128, vigésimo sexto acréscimo (co): quem já respondeu na conversa (uma mensagem dela da primeira ação da campanha
            // em diante, pela regra de (cg)) tem o convite pulado pelo mesmo caminho, sem nota escrita e sem pedido à IA
            if p.tipo == "convite" && !crate::mutante::ativo("M-JR-01") && self.escreveu_da_primeira_acao_em_diante(camp, contato)? == Some(true) {
                self.pular_convite_por_resposta(camp, contato, &agora)?;
                let (e2, p2, a2, s2): (i64, Option<String>, Option<String>, String) = self.db.query_row(
                    "SELECT etapa, pronto_em, aceite_em, estado FROM membros WHERE campanha = ?1 AND contato = ?2", params![camp, contato],
                    |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)))?;
                membros.push_front((camp, contato, e2, p2, a2, s2));
                continue;
            }
            let convite_antes = passos[..etapa as usize].iter().any(|x| x.tipo == "convite");
            if (p.tipo == "mensagem" || p.tipo == "acompanhamento") && convite_antes && aceite_em.is_none() && !crate::mutante::ativo("M-C20-03") {
                continue;
            }
            // vigésima quarta medida: quem teve o convite retirado não volta para a fila de convites antes de 21 dias
            if p.tipo == "convite" && !crate::mutante::ativo("M-J13") {
                if let Some(livre) = self.convite_livre_em(contato)? {
                    if livre > agora {
                        continue;
                    }
                }
            }
            let n_acomp = passos[..=etapa as usize].iter().filter(|x| x.tipo == "acompanhamento").count();
            let mut motivo_sem_nome: Option<String> = None;
            let (tipo_acao, escrita): (&str, Option<Revista>) = match p.tipo.as_str() {
                "visitar" => ("visita", None),
                "convite" => {
                    if p.nota_ia {
                        // D129 (cq): no convite, segurar não cabe (os passos seguintes dependem da conexão): fica com a pessoa
                        let cabe = Cabe { contida: false, pular: crate::mutante::ativo("M-RV-13") }; // M-RV-13, mutante: o convite se pula
                        // D129, vigésimo oitavo acréscimo (cu): o pedido de escrita e o da revisão levam a conversa guardada
                        let conversa = self.conversa_do_passo(contato)?;
                        ("convite", Some(self.escrever_revisto(Some(camp), contato, Tipo::Escrever, "nota", conversa, json!({}), None, cabe)?))
                    } else {
                        let padrao = if crate::mutante::ativo("M-C20-02") { "Olá! Vamos nos conectar?".to_string() } else { String::new() };
                        let nota = p.nota.clone().unwrap_or(padrao);
                        // a marca do nome na nota fixa: trocada pelo primeiro nome guardado; sem nome, volta para a pessoa
                        match self.trocar_marca_do_nome(contato, &nota)? {
                            Ok(t) => ("convite", Some(Revista::Texto(t))),
                            Err(m) => {
                                motivo_sem_nome = Some(m);
                                ("convite", Some(Revista::Humano(nota)))
                            }
                        }
                    }
                }
                _ => {
                    let nome_passo = if p.tipo == "mensagem" { "mensagem".to_string() } else { format!("acompanhamento-{n_acomp}") };
                    let fixo = p.texto.clone().filter(|_| !crate::mutante::ativo("M-C20-09b"));
                    // D126 (ck): o anexo que vai junto com esta mensagem, que a conferência do texto leva como contexto
                    let anexo_do_passo = self.anexo_do_passo(&passos, etapa as usize)?;
                    match fixo {
                        // texto fixo: sai como foi digitado (C20-09); a segunda conferência pela opção da P43
                        // a marca do nome trocada antes da conferência; sem nome guardado, a ação volta para a pessoa
                        Some(t) => match self.trocar_marca_do_nome(contato, &t)? {
                            Ok(trocado) => ("mensagem", Some(self.texto_fixo(camp, contato, &nome_passo, &trocado, anexo_do_passo.as_deref())?)),
                            Err(m) => {
                                motivo_sem_nome = Some(m);
                                ("mensagem", Some(Revista::Humano(t)))
                            }
                        },
                        None => {
                            let instrucao = if crate::mutante::ativo("M-C20-09") { None } else { p.instrucao.clone().or_else(|| p.texto.clone().map(|t| format!("texto do passo: {t}"))) };
                            let mut extra = json!({"instrucao_do_passo": instrucao});
                            // D125, vigésimo terceiro acréscimo (ci): o convite pulado porque a pessoa já era conexão vai dito a quem
                            // escreve, ao lado da instrução do passo (que não muda), para o texto não agradecer um aceite que não houve
                            let fato = if crate::mutante::ativo("M-RA-20") {
                                None
                            } else if crate::mutante::ativo("M-RA-21") && convite_antes {
                                Some(FATO_DO_CONVITE_PULADO)
                            } else {
                                self.fato_do_convite_pulado(camp, contato)?
                            };
                            if let Some(fato) = fato {
                                extra["convite_pulado"] = json!(fato);
                            }
                            // D129 (cq): no passo de mensagem, «pular este passo» cabe
                            // D129, vigésimo oitavo acréscimo (cu): o pedido de escrita e o da revisão levam a conversa guardada
                            let conversa = self.conversa_do_passo(contato)?;
                            ("mensagem", Some(self.escrever_revisto(Some(camp), contato, Tipo::Escrever, &nome_passo, conversa, extra, anexo_do_passo.as_deref(), Cabe { contida: false, pular: true })?))
                        }
                    }
                }
            };
            let mut motivo_barrada: Option<String> = None;
            let mut motivo_passado: Option<String> = None;
            let mut motivo_pulado: Option<String> = None;
            let (texto, estado_acao) = match escrita {
                None => (String::new(), "pendente"),
                Some(Revista::Texto(t)) | Some(Revista::Contida(t, _)) => (t, "pendente"),
                Some(Revista::Barrada(t, _)) if crate::mutante::ativo("M-D80-6") => (t, "pendente"), // mutante: barrado vai à fila comum
                Some(Revista::Barrada(t, v)) => {
                    motivo_barrada = Some(v.join("; "));
                    (t, "barrada")
                }
                Some(Revista::Humano(m)) => (m, "humano"),
                // D129 (cq): a revisão passou para a pessoa: nada sai; a ação fica «humano» com o texto e o motivo
                Some(Revista::Passar(t, m)) if crate::mutante::ativo("M-RV-04") => {
                    let _ = m;
                    (t, "pendente") // mutante: o que a revisão passa para a pessoa vai à fila comum
                }
                Some(Revista::Passar(t, m)) => {
                    motivo_passado = Some(m);
                    (t, "humano")
                }
                // D129 (cq): a revisão mandou pular o passo: nada sai; a ação fica «pulada» com o texto e o motivo
                Some(Revista::Pulado(t, m)) => {
                    motivo_pulado = Some(m);
                    (t, ESTADO_PULADA)
                }
            };
            let nova_id = self.criar_acao(NovaAcao {
                campanha: Some(camp),
                contato,
                tipo: tipo_acao,
                passo: Some(etapa),
                texto,
                anexo: if tipo_acao == "mensagem" { self.anexo_do_passo(&passos, etapa as usize)? } else { None },
                origem: if tipo_acao == "visita" || (p.tipo == "convite" && !p.nota_ia) || (p.texto.is_some() && !crate::mutante::ativo("M-C20-09b")) { "pessoa" } else { "ia" },
                estado: estado_acao,
                nao_antes: Some(pronto),
            })?;
            if let Some(m) = &motivo_sem_nome {
                // a marca do nome sem nome guardado: nada sai; a ação volta para a pessoa com o motivo
                self.db.execute("UPDATE acoes SET erro = ?1 WHERE id = ?2", params![m, nova_id])?;
                let quem = self.nome_ou_endereco(contato)?;
                self.avisar("sem-nome", &format!("A ação para {quem} não saiu: {m}."), Some(camp), Some(contato))?;
            }
            if let Some(m) = &motivo_passado {
                self.db.execute("UPDATE acoes SET erro = ?1 WHERE id = ?2", params![m, nova_id])?;
                let quem = self.nome_ou_endereco(contato)?;
                self.avisar(AVISO_DA_REVISAO, &format!("A ação para {quem} não saiu: {FRASE_DA_REVISAO_PASSOU}: {m}."), Some(camp), Some(contato))?;
            }
            if let Some(m) = &motivo_pulado {
                // D129 (cq): o passo pulado não conta no limite do dia; a pessoa continua «ativo» e segue para o passo
                // seguinte no prazo dele, contado como depois de um passo feito; pulado o último, a sequência acaba como acaba
                self.db.execute("UPDATE acoes SET erro = ?1 WHERE id = ?2", params![m, nova_id])?;
                if crate::mutante::ativo("M-RV-14") {
                    // mutante: o passo pulado deixa a pessoa parada
                    self.db.execute("UPDATE membros SET estado = 'pausado' WHERE campanha = ?1 AND contato = ?2", params![camp, contato])?;
                    continue;
                }
                self.avancar(camp, contato, tipo_acao, &agora)?;
                if crate::mutante::ativo("M-RV-15") {
                    // mutante: o passo seguinte ao pulado sem o prazo dele
                    self.db.execute("UPDATE membros SET pronto_em = ?1 WHERE campanha = ?2 AND contato = ?3", params![tempo::iso(&agora), camp, contato])?;
                }
                let (e2, p2, a2, s2): (i64, Option<String>, Option<String>, String) = self.db.query_row(
                    "SELECT etapa, pronto_em, aceite_em, estado FROM membros WHERE campanha = ?1 AND contato = ?2", params![camp, contato],
                    |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)))?;
                membros.push_front((camp, contato, e2, p2, a2, s2));
                continue;
            }
            if let Some(m) = &motivo_barrada {
                // D80, item 6: o texto barrado fica parado com o motivo, à espera da pessoa
                self.db.execute("UPDATE acoes SET erro = ?1 WHERE id = ?2", params![m, nova_id])?;
                // D128 (cp): o texto de passo escrito pela IA e barrado guarda a marca das regras com a forma da conferência
                let da_ia: String = self.db.query_row("SELECT origem FROM acoes WHERE id = ?1", params![nova_id], |r| r.get(0))?;
                if da_ia == "ia" && !crate::mutante::ativo("M-PB-03") {
                    self.definir(&format!("regras-barrada@{nova_id}"), &self.marca_das_regras(camp)?)?;
                }
            }
            if estado_acao != "pendente" {
                // texto barrado ou passado ao humano: o passo não anda sozinho; a pessoa decide
                self.db.execute("UPDATE membros SET estado = 'pausado' WHERE campanha = ?1 AND contato = ?2", params![camp, contato])?;
            }
            if crate::mutante::ativo("M-C20-01") && p.tipo == "convite" {
                if let Some(q) = passos.get(etapa as usize + 1).filter(|q| q.tipo == "mensagem") {
                    let _ = q;
                    if let Escrita::Texto(t) = self.escrever(Some(camp), contato, Tipo::Escrever, "mensagem", vec![])? {
                        self.criar_acao(NovaAcao { campanha: Some(camp), contato, tipo: "mensagem", passo: Some(etapa + 1), texto: t, anexo: None,
                                                   origem: "ia", estado: "pendente", nao_antes: Some(pronto) })?;
                    }
                }
            }
            criadas += 1;
        }
        self.registrar("rotina", None, None, json!({"rotina": "montar-fila", "criadas": criadas}))?;
        Ok(json!({"feito": true, "criadas": criadas}))
    }

    /// D128, vigésimo sexto acréscimo (cp), pelo mesmo critério da resposta barrada ((bj), (bk) e (cm)): a ação de passo
    /// (convite ou mensagem) escrita pela IA que está «barrada», não editada, a última ação de passo da pessoa, com ela
    /// «pausado» nesse passo, numa campanha ligada, tem uma tentativa nova quando a marca das regras guardada com ela (com
    /// a forma da conferência) é outra que a de agora, ou quando ela é de antes da marca (uma vez: a ação nova guarda a
    /// marca). A barrada fica «descartada» com o motivo, a pessoa volta a «ativo» e a montagem de sempre monta o passo de
    /// novo (com a reescrita de (cn) e o pulo do convite de (co)); barrado de novo, guarda a marca e fica com a pessoa até
    /// outra mudança. A ação em que a pessoa agiu (editou, aprovou, descartou) não está «barrada» sem edição, e fica como
    /// está; o texto fixo de quem usa (origem «pessoa») também. Devolve quantas.
    fn tentar_passos_barrados(&self) -> R<i64> {
        if crate::mutante::ativo("M-PB-01") || self.ia_em_uso().is_none() {
            return Ok(0); // M-PB-01, mutante: o texto de passo barrado nunca tem tentativa nova (o código de antes)
        }
        let editada = if crate::mutante::ativo("M-PB-05") { "1" } else { "a.editada_por IS NULL" };
        let ligada = if crate::mutante::ativo("M-PB-04") { "1" } else { "c.ligada = 1" };
        let candidatas: Vec<(i64, i64, i64)> = {
            let mut st = self.db.prepare(&format!(
                "SELECT a.id, a.campanha, a.contato FROM acoes a
                   JOIN membros m ON m.campanha = a.campanha AND m.contato = a.contato
                   JOIN campanhas c ON c.id = a.campanha
                 WHERE a.estado = 'barrada' AND a.origem = 'ia' AND a.tipo IN ('convite', 'mensagem') AND a.passo IS NOT NULL
                   AND m.estado = 'pausado' AND m.etapa = a.passo AND {editada} AND {ligada}
                   AND a.id = (SELECT MAX(x.id) FROM acoes x WHERE x.campanha = a.campanha AND x.contato = a.contato AND x.passo IS NOT NULL)
                 ORDER BY a.id"
            ))?;
            let v = st.query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?.collect::<Result<Vec<_>, _>>()?;
            v
        };
        let mut feitas = 0;
        for (id, camp, contato) in candidatas {
            let guardada = self.cfg(&format!("regras-barrada@{id}"))?;
            if let Some(g) = &guardada {
                if *g == self.marca_das_regras(camp)? && !crate::mutante::ativo("M-PB-02") {
                    continue;
                }
            } else if crate::mutante::ativo("M-PB-08") {
                continue; // mutante: a barrada de antes da marca nunca tem tentativa nova
            }
            if !crate::mutante::ativo("M-PB-06") {
                self.db.execute("UPDATE acoes SET estado = 'descartada', erro = ?1 WHERE id = ?2", params![ERRO_PASSO_BARRADO_DE_NOVO, id])?;
            }
            if !crate::mutante::ativo("M-PB-07") {
                self.db.execute("UPDATE membros SET estado = 'ativo' WHERE campanha = ?1 AND contato = ?2 AND estado = 'pausado'", params![camp, contato])?;
            }
            self.registrar(TIPO_PASSO_BARRADO_DE_NOVO, Some(camp), Some(contato), json!({"acao": id, "marca_guardada": guardada.is_some(), "motivo": ERRO_PASSO_BARRADO_DE_NOVO}))?;
            feitas += 1;
        }
        Ok(feitas)
    }

    /// O anexo do passo `i` (cada passo de mensagem leva o seu; C20-10).
    fn anexo_do_passo(&self, passos: &[crate::campanhas::Passo], i: usize) -> R<Option<String>> {
        let msgs: Vec<usize> = (0..passos.len()).filter(|&k| passos[k].tipo == "mensagem" || passos[k].tipo == "acompanhamento").collect();
        if crate::mutante::ativo("M-C20-10") && msgs.first() != Some(&i) {
            return Ok(None); // mutante: anexo só no primeiro passo de mensagem
        }
        if crate::mutante::ativo("M-C20-10b") {
            return Ok(msgs.iter().find_map(|&k| passos[k].anexo.clone())); // mutante: o anexo de um passo vai em todos
        }
        Ok(passos.get(i).and_then(|p| p.anexo.clone()))
    }

    /// Troca a marca do nome (`MARCA_DO_NOME`) pelo primeiro nome guardado do contato. Sem a marca, o texto
    /// volta igual. Com a marca e sem nome guardado, `Err(motivo)`: a ação não sai e volta para a pessoa.
    pub fn trocar_marca_do_nome(&self, contato: i64, texto: &str) -> R<Result<String, String>> {
        if !texto.contains(MARCA_DO_NOME) || crate::mutante::ativo("M-J18") {
            return Ok(Ok(texto.to_string()));
        }
        let nome = self.nome_do_contato(contato)?;
        match primeiro_nome(&nome) {
            Some(p) => Ok(Ok(texto.replace(MARCA_DO_NOME, &p))),
            None if crate::mutante::ativo("M-J19") => Ok(Ok(texto.replace(MARCA_DO_NOME, ""))), // mutante: troca por nada
            None => Ok(Err(format!("o texto tem a marca do nome {MARCA_DO_NOME}, mas o contato não tem nome guardado; escreva o nome no texto ou visite o perfil antes"))),
        }
    }

    /// O nome guardado do contato ou, sem ele, o endereço legível do perfil.
    pub fn nome_ou_endereco(&self, contato: i64) -> R<String> {
        let nome = self.nome_do_contato(contato)?;
        if !nome.trim().is_empty() {
            return Ok(nome.trim().to_string());
        }
        let chave = self.chave_do_contato(contato)?;
        Ok(format!("linkedin.com/in/{chave}"))
    }

    /// O texto fixo do passo (C20-09). P43 aberta: com a opção construída («confere-sem-contar») ele passa pela
    /// segunda conferência e, se descumprir uma regra, não sai e a pessoa é avisada, sem contar na taxa de erro
    /// da IA (D40); «nao-confere» sai como foi digitado; «confere-e-conta» conta como erro.
    ///
    /// D129 (cq): a pergunta feita à IA é a da revisão, com as portas de hoje (a opção da P43; sem regra nenhuma, nada se
    /// pede). «PODE SAIR» sai; «SEGURAR: pular este passo» pula o passo (`Revista::Pulado`); «REESCREVER», «PASSAR PARA A
    /// PESSOA» e a resposta mais contida (que não cabe no passo) ficam como o barrado de hoje, sem reescrita.
    fn texto_fixo(&self, camp: i64, contato: i64, passo: &str, t: &str, anexo: Option<&str>) -> R<Revista> {
        let opcao = self.opcao("P43");
        if opcao == "nao-confere" || crate::mutante::ativo("M-P43") {
            return Ok(Revista::Texto(t.to_string()));
        }
        // D126 (ck): o texto fixo não tem pedido de escrita; a conferência leva o anexo do passo e o fato do convite pulado
        let mut extra = json!({});
        if let Some(fato) = self.fato_do_convite_pulado(camp, contato)? {
            extra["convite_pulado"] = json!(fato);
        }
        // D129, vigésimo oitavo acréscimo (cu): e a conversa guardada com o contato
        let ctx = ContextoDaConferencia { conversa: self.conversa_do_passo(contato)?, anexo: anexo.map(String::from), extra, tipo: Some(Tipo::Escrever), passo: passo.to_string(), passo_na_sequencia: None };
        let revisao = self.revisar(Some(camp), contato, t, &ctx, false)?;
        let pulado = matches!(revisao, Revisao::Pular(_));
        if opcao == "confere-e-conta" {
            let erro = revisao != Revisao::PodeSair && !pulado;
            self.db.execute("INSERT INTO ia_escritas (campanha, acao, erro, hora) VALUES (?1, NULL, ?2, ?3)", params![camp, erro as i64, tempo::iso(&self.agora())])?;
        }
        if revisao == Revisao::PodeSair {
            return Ok(Revista::Texto(t.to_string()));
        }
        if let Revisao::Pular(m) = &revisao {
            self.registrar(TIPO_REVISAO_PULOU, Some(camp), Some(contato), json!({"forma": ia::PULAR_ESTE_PASSO, "motivo": m, "texto_fixo": true}))?;
            return Ok(Revista::Pulado(t.to_string(), m.clone()));
        }
        let violacoes = vec![revisao.motivo_dito()];
        if crate::mutante::ativo("M-RE-04") {
            // mutante: o texto fixo de quem usa, barrado, reescrito pela IA
            return self.escrever_revisto(Some(camp), contato, Tipo::Escrever, "mensagem", vec![], json!({}), anexo, Cabe::default());
        }
        self.registrar("conferencia-barrou-texto-fixo", Some(camp), Some(contato), json!({"violacoes": violacoes}))?;
        let nome = self.nome_do_contato(contato)?;
        self.avisar("texto-fixo", &format!("O texto fixo do passo para {nome} descumpre: {}. Ele não saiu; ajuste o texto.", violacoes.join("; ")), Some(camp), Some(contato))?;
        Ok(Revista::Barrada(t.to_string(), violacoes))
    }

    /// As retomadas do dia (ação «esperar e retomar em data», C24-04): na data, a IA escreve a retomada, que
    /// entra na fila e espera o «ok» como qualquer mensagem da campanha.
    fn retomadas_do_dia(&self, agora: &Hora) -> R<i64> {
        let hoje = tempo::dia(agora);
        let lista: Vec<(i64, i64, String)> = {
            let mut st = self.db.prepare(
                "SELECT m.campanha, m.contato, m.adiado_ate FROM membros m JOIN campanhas c ON c.id = m.campanha WHERE c.ligada = 1 AND m.estado = 'adiado' AND m.adiado_ate IS NOT NULL",
            )?;
            let v = st.query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?.collect::<Result<Vec<_>, _>>()?;
            v
        };
        let mut n = 0;
        for (camp, contato, data) in lista {
            if data.get(..10).unwrap_or("") > hoje.as_str() || self.bloqueado(contato)? {
                continue;
            }
            let conversa: Option<String> = self.db.query_row("SELECT conversa_id FROM contatos WHERE id = ?1", params![contato], |r| r.get(0))?;
            let historico = match &conversa {
                Some(c) => {
                    let mut st = self.db.prepare(&format!("SELECT autor, texto FROM mensagens WHERE conversa = ?1 ORDER BY {}, rowid", crate::banco::ordem_da_conversa()))?;
                    let v = st.query_map(params![c], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?.collect::<Result<Vec<_>, _>>()?;
                    v
                }
                None => vec![],
            };
            // D129 (cq): na retomada, segurar não cabe: fica com a pessoa, com o motivo
            let mut passado = None;
            let (texto, estado) = match self.escrever_revisto(Some(camp), contato, Tipo::Escrever, "retomada", historico, json!({"acao": crate::campanha::ESPERAR, "retomar_em": data}), None, Cabe::default())? {
                Revista::Texto(t) | Revista::Contida(t, _) => (t, "pendente"),
                Revista::Barrada(t, _) => (t, "barrada"),
                Revista::Humano(m) => (m, "humano"),
                Revista::Passar(t, m) | Revista::Pulado(t, m) => {
                    passado = Some(m);
                    (t, "humano")
                }
            };
            let id = self.criar_acao(NovaAcao { campanha: Some(camp), contato, tipo: "mensagem", passo: None, texto, anexo: None, origem: "ia", estado, nao_antes: None })?;
            if let Some(m) = &passado {
                self.db.execute("UPDATE acoes SET erro = ?1 WHERE id = ?2", params![m, id])?;
                let quem = self.nome_ou_endereco(contato)?;
                self.avisar(AVISO_DA_REVISAO, &format!("A retomada para {quem} não saiu: {FRASE_DA_REVISAO_PASSOU}: {m}."), Some(camp), Some(contato))?;
            }
            self.db.execute("UPDATE acoes SET acao_resposta = 'retomada' WHERE id = ?1", params![id])?;
            self.db.execute("UPDATE membros SET estado = ?1 WHERE campanha = ?2 AND contato = ?3", params![crate::campanha::RETOMANDO, camp, contato])?;
            self.registrar("retomada", Some(camp), Some(contato), json!({"acao": id, "data": data}))?;
            n += 1;
        }
        Ok(n)
    }

    /// O contato é membro da campanha? Mensagem «de campanha» para quem não é membro é envio que não é de
    /// campanha (item 41): espera o «ok» dela.
    pub fn membro(&self, campanha: i64, contato: i64) -> R<bool> {
        Ok(self.db.query_row("SELECT 1 FROM membros WHERE campanha = ?1 AND contato = ?2", params![campanha, contato], |_| Ok(())).optional()?.is_some())
    }

    /// A ação é avulsa (espera o «ok» da própria ficha, fora da fila do dia)? Sugestão, mensagem fora de
    /// campanha e mensagem em nome de campanha para quem não é membro dela.
    pub fn avulsa(&self, campanha: Option<i64>, contato: i64, tipo: &str) -> R<bool> {
        if tipo == "sugestao" || tipo == crate::agenda::CONVITE_AGENDA {
            return Ok(true);
        }
        match campanha {
            None => Ok(true),
            Some(c) => Ok(!crate::mutante::ativo("M-C41-02") && !self.membro(c, contato)?),
        }
    }

    /// Precisa do «ok»? Visita nunca (D30). Resposta da IA só existe no modo direto. Sugestão, mensagem
    /// fora de campanha e mensagem de campanha para quem não é membro dela, sempre (itens 40 e 41).
    /// Convite e mensagem de campanha, quando a campanha está no modo com aprovação.
    pub fn precisa_ok(&self, campanha: Option<i64>, contato: i64, tipo: &str) -> R<bool> {
        if tipo == "visita" {
            return Ok(false);
        }
        if tipo == "sugestao" {
            return Ok(true);
        }
        if tipo == "classificada" {
            // P41 aberta: com a opção construída, toda resposta espera a pessoa confirmar o tipo, mesmo em modo direto
            if self.opcao("P41") == "sempre-confirma" && !crate::mutante::ativo("M-P41") {
                return Ok(true);
            }
        }
        if campanha.is_some() && self.avulsa(campanha, contato, tipo)? {
            return Ok(true);
        }
        match campanha {
            None => Ok(!crate::mutante::ativo("M-C41-01")),
            Some(c) => {
                if crate::mutante::ativo("M-C64-01b") && tipo == "convite" {
                    return Ok(false);
                }
                if crate::mutante::ativo("M-C64-04") {
                    return Ok(true); // mutante: o modo direto ainda põe convite e mensagem na fila esperando «ok»
                }
                Ok(self.modo(c)? != "direto")
            }
        }
    }

    /// O anexo ainda está na lista dos que a pessoa deixou disponíveis?
    pub fn anexo_na_lista(&self, nome: &str) -> R<bool> {
        Ok(self.db.query_row("SELECT COUNT(*) FROM anexos WHERE nome = ?1", params![nome], |r| r.get::<_, i64>(0))? > 0)
    }

    /// A pessoa escolhe outro arquivo, ou nenhum, para o envio cujo anexo saiu da lista (junção 10, passo 6; nota do
    /// gerente à P61). O texto fica; a ficha muda e o «ok» antigo deixa de valer, como em toda edição.
    pub fn trocar_anexo_da_acao(&self, id: i64, anexo: Option<&str>, quem: Chamador) -> R<String> {
        let parada: Option<(String, Option<i64>, i64)> = self.db.query_row(
            "SELECT estado, campanha, contato FROM acoes WHERE id = ?1 AND estado = 'humano' AND erro LIKE 'anexo tirado:%'", params![id], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?))).optional()?;
        self.tudo_ou_nada(|m| {
            if parada.is_some() {
                m.db.execute("UPDATE acoes SET estado = 'pendente' WHERE id = ?1", params![id])?;
            }
            let f = m.editar_acao(id, None, None, Some(anexo), quem)?;
            m.db.execute("UPDATE acoes SET erro = NULL WHERE id = ?1 AND erro LIKE 'anexo tirado:%'", params![id])?;
            if let Some((_, Some(c), contato)) = &parada {
                m.db.execute("UPDATE membros SET estado = 'ativo' WHERE campanha = ?1 AND contato = ?2 AND estado = 'pausado'", params![c, contato])?;
            }
            m.resolver_avisos_do_anexo(id)?;
            Ok(f)
        })
    }

    fn resolver_avisos_do_anexo(&self, id: i64) -> R<()> {
        let (camp, contato): (Option<i64>, i64) = self.db.query_row("SELECT campanha, contato FROM acoes WHERE id = ?1", params![id], |r| Ok((r.get(0)?, r.get(1)?)))?;
        self.db.execute("UPDATE avisos SET resolvido = 1 WHERE tipo = 'anexo-tirado' AND resolvido = 0 AND campanha IS ?1 AND contato IS ?2", params![camp, contato])?;
        Ok(())
    }

    /// A fila do dia: o que espera o «ok» (convites e mensagens das campanhas com aprovação), com a
    /// ficha de cada um e a impressão da fila inteira, que o «ok» único tem de citar.
    pub fn fila(&self) -> R<(Vec<Value>, String)> {
        let mut st = self.db.prepare(
            "SELECT a.id, a.campanha, a.contato, a.tipo, a.texto, a.anexo, a.conta, a.ficha, a.aprovada, a.nao_antes, c.chave, c.nome, a.origem, a.editada_por
             FROM acoes a JOIN contatos c ON c.id = a.contato WHERE a.estado = 'pendente' AND a.campanha IS NOT NULL
             AND a.tipo IN ('visita', 'convite', 'mensagem', 'classificada', 'retirada') ORDER BY a.id",
        )?;
        let linhas = st
            .query_map([], |r| {
                Ok((r.get::<_, i64>(0)?, r.get::<_, i64>(1)?, r.get::<_, i64>(2)?, r.get::<_, String>(3)?, r.get::<_, String>(4)?,
                    r.get::<_, Option<String>>(5)?, r.get::<_, String>(6)?, r.get::<_, String>(7)?, r.get::<_, Option<String>>(8)?,
                    r.get::<_, Option<String>>(9)?, r.get::<_, String>(10)?, r.get::<_, String>(11)?, r.get::<_, Option<String>>(12)?,
                    r.get::<_, Option<String>>(13)?))
            })?
            .collect::<Result<Vec<_>, _>>()?;
        drop(st);
        let mut itens = Vec::new();
        let mut base = String::new();
        for (id, camp, contato, tipo, texto, anexo, conta, ficha, aprovada, nao_antes, chave, nome, origem, editada_por) in linhas {
            if self.avulsa(Some(camp), contato, &tipo)? {
                continue; // não é membro: espera o «ok» da própria ficha, fora da fila (item 41)
            }
            let pelo_modo = self.precisa_ok(Some(camp), contato, &tipo)?;
            let precisa = self.precisa_ok_da_acao(id, Some(camp), contato, &tipo)?;
            if !precisa && tipo != "visita" {
                continue; // modo direto: não espera «ok», não é fila
            }
            let conta = if crate::mutante::ativo("M-C43-01c") { String::new() } else { conta };
            base.push_str(&format!("{id}:{ficha};"));
            let anexo_do_item = anexo.clone();
            let mut item = json!({"acao": id, "campanha": camp, "tipo": tipo, "precisa_ok": precisa, "conta": conta, "para": chave, "nome": nome, "texto": texto,
                              "anexo": anexo, "ficha": ficha, "aprovada": aprovada.as_deref() == Some(ficha.as_str()), "nao_antes": nao_antes,
                              // junção 3 (o que a tela pediu): de quem é o texto («ia» ou «pessoa») e quem o editou
                              "origem": origem, "editada_por": editada_por});
            // junção 13, passo 1 (D96 (e)): em envio direto, a fila diz que a mensagem foi escrita ou mudada por comando
            // e por isso espera o «ok»
            if precisa && !pelo_modo {
                if let Some(marca) = self.por_comando(id)? {
                    let (forma, mudou) = match marca.strip_prefix("mudada:") {
                        Some(o) => ("mudada", o.split(',').map(String::from).collect::<Vec<_>>()),
                        None => ("escrita", vec![]),
                    };
                    item["por_comando"] = json!(forma);
                    item["mudado"] = json!(mudou);
                    if !crate::mutante::ativo("M-J13-03") {
                        item["motivo_do_ok"] = json!(frase_do_por_comando(forma, &mudou));
                    }
                }
            }
            // junção 10, passo 6: o anexo que saiu da lista; a tela oferece escolher outro arquivo ou nenhum
            if let Some(a) = anexo_do_item.as_deref() {
                if !self.anexo_na_lista(a)? {
                    item["anexo_tirado"] = json!(true);
                    item["motivo"] = json!(frase_do_anexo_tirado(a));
                }
            }
            if tipo == "classificada" && !crate::mutante::ativo("M-C24-04") {
                // a resposta com tipo (D79): o tipo dito pela IA, o tipo em vigor, a ação e a data, no mesmo item
                let (t, ti, a, r): (Option<String>, Option<String>, Option<String>, Option<String>) = self.db.query_row(
                    "SELECT tipo_resposta, tipo_ia, acao_resposta, retomar_em FROM acoes WHERE id = ?1", params![id], |x| Ok((x.get(0)?, x.get(1)?, x.get(2)?, x.get(3)?)))?;
                item["tipo_resposta"] = json!(t);
                item["tipo_ia"] = json!(ti);
                item["acao_resposta"] = json!(a);
                item["retomar_em"] = json!(r);
            }
            itens.push(item);
        }
        Ok((itens, crate::sha256::hex(base.as_bytes())))
    }

    /// Quando um convite à pessoa volta a poder entrar na fila: 21 dias depois da retirada guardada (vigésima quarta
    /// medida), ou `None` quando não houve retirada.
    pub fn convite_livre_em(&self, contato: i64) -> R<Option<Hora>> {
        let r: Option<String> = self.db.query_row("SELECT retirado_em FROM contatos WHERE id = ?1", params![contato], |r| r.get(0)).optional()?.flatten();
        Ok(match r {
            Some(t) => Some(tempo::ler(&t)? + chrono::Duration::days(if crate::mutante::ativo("M-C20-16") { 14 } else { 21 })),
            None => None,
        })
    }

    /// Os textos fixos parados porque descumprem uma regra da campanha (D80, item 6), cada um com o motivo, para a
    /// tela mostrar no aviso em que a pessoa declara que aprova.
    pub fn textos_barrados(&self) -> R<Vec<Value>> {
        let mut st = self.db.prepare(
            "SELECT a.id, a.campanha, a.contato, c.nome, a.texto, a.anexo, a.erro, a.ficha FROM acoes a JOIN contatos c ON c.id = a.contato
             WHERE a.estado = 'barrada' AND a.origem = 'pessoa' ORDER BY a.id",
        )?;
        let v = st
            .query_map([], |r| {
                Ok(json!({"acao": r.get::<_, i64>(0)?, "campanha": r.get::<_, Option<i64>>(1)?, "contato": r.get::<_, i64>(2)?, "nome": r.get::<_, String>(3)?,
                          "texto": r.get::<_, String>(4)?, "anexo": r.get::<_, Option<String>>(5)?, "motivo": r.get::<_, Option<String>>(6)?,
                          "ficha": r.get::<_, String>(7)?}))
            })?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(v)
    }

    /// A pessoa declara, pela tela, que aprova o texto fixo que descumpre uma regra (D80, item 6: «o sistema avisa com
    /// um modal e eu declaro que Aprovo»). Só a pessoa, na tela; por comando é recusado e nada muda. A declaração vale
    /// para o texto mostrado (a ficha): ele sai como foi digitado, sem contar na taxa de erro da IA. Devolve a ação.
    pub fn aprovar_texto_barrado(&self, id: i64, ficha: &str, quem: Chamador) -> R<i64> {
        let (estado, origem, atual, camp, contato): (String, String, String, Option<i64>, i64) = self
            .db
            .query_row("SELECT estado, origem, ficha, campanha, contato FROM acoes WHERE id = ?1", params![id], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)))
            .optional()?
            .ok_or_else(|| Erro(format!("ação {id} não existe")))?;
        self.exigir_tela(quem, "aprovar o texto fixo que descumpre uma regra", "M-D80-6b", camp)?;
        if estado != "barrada" || origem != "pessoa" {
            return erro(format!("a ação {id} não é um texto fixo parado por uma regra"));
        }
        if atual != ficha.trim() {
            return erro("o texto mudou depois de mostrado; mostre de novo");
        }
        self.db.execute("UPDATE acoes SET estado = 'pendente', aprovada = ficha WHERE id = ?1", params![id])?;
        self.db.execute("INSERT INTO aprovacoes (hora, impressao, quantas) VALUES (?1, ?2, 1)", params![tempo::iso(&self.agora()), atual])?;
        if let Some(c) = camp {
            self.db.execute("UPDATE membros SET estado = 'ativo' WHERE campanha = ?1 AND contato = ?2 AND estado = 'pausado'", params![c, contato])?;
        }
        self.registrar("texto-fixo-aprovado", camp, Some(contato), json!({"acao": id, "por": "tela"}))?;
        Ok(id)
    }

    /// O «ok» único da fila (item 23): vale para as fichas mostradas, presas à impressão que a pessoa viu.
    /// Só a pessoa, na tela (D52).
    pub fn aprovar_fila(&self, impressao: &str, quem: Chamador) -> R<usize> {
        self.exigir_tela(quem, "dar o «ok» da fila", "M-C72-02", None)?;
        let (itens, atual) = self.fila()?;
        if impressao.trim() != atual {
            return erro("a fila mudou depois de mostrada; mostre de novo e aprove a nova impressão");
        }
        for (n, i) in itens.iter().enumerate() {
            if crate::mutante::ativo("M-C23-02") && n > 0 {
                break; // mutante: o «ok» libera só a primeira
            }
            self.db.execute("UPDATE acoes SET aprovada = ficha WHERE id = ?1", params![i["acao"].as_i64().unwrap()])?;
        }
        if crate::mutante::ativo("M-C40-02") {
            // mutante: o «ok» da fila libera tudo o que está pendente na hora, inclusive o que não foi mostrado
            self.db.execute("UPDATE acoes SET aprovada = ficha WHERE estado = 'pendente'", [])?;
        }
        self.db.execute(
            "INSERT INTO aprovacoes (hora, impressao, quantas) VALUES (?1, ?2, ?3)",
            params![tempo::iso(&self.agora()), atual, itens.len() as i64],
        )?;
        self.registrar("aprovacao", None, None, json!({"impressao": atual, "quantas": itens.len()}))?;
        Ok(itens.len())
    }

    /// «ok» de uma ficha só (sugestão, mensagem fora de campanha ou um item da fila). Só a pessoa, na
    /// tela (D52).
    pub fn aprovar_acao(&self, id: i64, ficha: &str, quem: Chamador) -> R<()> {
        self.exigir_tela(quem, "dar o «ok» de mensagem avulsa", "M-C72-02b", None)?;
        let (atual, estado): (String, String) = self
            .db
            .query_row("SELECT ficha, estado FROM acoes WHERE id = ?1", params![id], |r| Ok((r.get(0)?, r.get(1)?)))
            .optional()?
            .ok_or_else(|| Erro(format!("ação {id} não existe")))?;
        if estado != "pendente" {
            return erro(format!("ação {id} não está esperando o «ok» ({estado})"));
        }
        if atual != ficha.trim() {
            return erro("a ficha mudou depois de mostrada; mostre de novo");
        }
        self.db.execute("UPDATE acoes SET aprovada = ficha WHERE id = ?1", params![id])?;
        self.db.execute("INSERT INTO aprovacoes (hora, impressao, quantas) VALUES (?1, ?2, 1)", params![tempo::iso(&self.agora()), atual])?;
        self.registrar("aprovacao", None, None, json!({"acao": id}))
    }

    /// D126 (ck): o contexto do pedido de escrita de uma ação, refeito para a conferência do texto editado: a conversa
    /// guardada (na resposta, na sugestão e na retomada, que foram escritas com ela), o anexo da ação depois da edição e os
    /// fatos do passo (no passo de mensagem escrito pela IA, a instrução do passo e o convite pulado; na resposta com tipo,
    /// o tipo e a ação).
    fn contexto_da_acao(&self, id: i64, contato: i64, anexo: Option<&str>) -> R<ContextoDaConferencia> {
        let (camp, tipo, passo, tipo_resposta, acao_resposta, conversa_acao): (Option<i64>, String, Option<i64>, Option<String>, Option<String>, Option<String>) = self.db.query_row(
            "SELECT campanha, tipo, passo, tipo_resposta, acao_resposta, conversa FROM acoes WHERE id = ?1", params![id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?)))?;
        let mut conversa = vec![];
        // D129, vigésimo oitavo acréscimo (cu): o texto de passo (a nota do convite, a mensagem, o acompanhamento) também leva a
        // conversa guardada (M-RC-03, mutante: só a resposta, a sugestão e a retomada, o código de antes)
        let de_passo = matches!(tipo.as_str(), "convite" | "mensagem") && !crate::mutante::ativo("M-RC-03");
        if de_passo || matches!(tipo.as_str(), "classificada" | "sugestao" | "resposta") || acao_resposta.as_deref() == Some("retomada") {
            let c = match conversa_acao {
                Some(c) => Some(c),
                None => self.db.query_row("SELECT conversa_id FROM contatos WHERE id = ?1", params![contato], |r| r.get::<_, Option<String>>(0))?,
            };
            if let Some(c) = c {
                conversa = self.conversa_para_ia(&c)?;
            }
        }
        let mut extra = json!({});
        if let (Some(c), Some(e), "mensagem") = (camp, passo, tipo.as_str()) {
            if let Some(p) = self.passos(c)?.get(e as usize) {
                if let Some(i) = p.instrucao.clone().or_else(|| p.texto.clone().map(|t| format!("texto do passo: {t}"))) {
                    extra["instrucao_do_passo"] = json!(i);
                }
            }
            if let Some(fato) = self.fato_do_convite_pulado(c, contato)? {
                extra["convite_pulado"] = json!(fato);
            }
        }
        if let (Some(t), Some(a)) = (tipo_resposta, acao_resposta.clone().filter(|a| a != "retomada")) {
            extra["tipo_resposta"] = json!(t);
            extra["acao"] = json!(a);
        }
        // D129 (cq): o tipo e o passo do pedido de escrita, de que a revisão tira a ação escolhida
        let (tipo_ia, passo_ia) = match tipo.as_str() {
            "convite" => (Tipo::Escrever, "nota".to_string()),
            "classificada" | "resposta" => (Tipo::Responder, "resposta".to_string()),
            "sugestao" => (Tipo::Sugerir, "sugestao".to_string()),
            _ if acao_resposta.as_deref() == Some("retomada") => (Tipo::Escrever, "retomada".to_string()),
            _ => {
                let n = match (camp, passo) {
                    (Some(c), Some(e)) => self.passos(c)?.iter().take(e as usize + 1).filter(|x| x.tipo == "acompanhamento").count(),
                    _ => 0,
                };
                (Tipo::Escrever, if n > 0 { format!("acompanhamento-{n}") } else { "mensagem".to_string() })
            }
        };
        // D129, vigésimo nono acréscimo (dc): o número do passo da ação na sequência
        let passo_na_sequencia = match (camp, passo) {
            (Some(c), Some(e)) => Some((e + 1, self.passos(c)?.len() as i64)),
            _ => None,
        };
        Ok(ContextoDaConferencia { conversa, anexo: anexo.map(String::from), extra, tipo: Some(tipo_ia), passo: passo_ia, passo_na_sequencia })
    }

    /// Muda texto, destinatário ou anexo de uma ação ainda não enviada: a ficha muda e o «ok» antigo
    /// deixa de valer (item 39). Texto da IA reescrito continua da IA, com a nota de que foi editado e por
    /// quem (D54: «pessoa» na tela, «agente» por comando), e passa de novo pela segunda conferência; a
    /// aprovação é a que o modo pedir (o «ok» antigo já caiu com a ficha).
    pub fn editar_acao(&self, id: i64, texto: Option<&str>, para: Option<i64>, anexo: Option<Option<&str>>, quem: Chamador) -> R<String> {
        let (contato, texto_atual, anexo_atual, estado, aprovada, ficha_antiga, origem, campanha): (i64, String, Option<String>, String, Option<String>, String, String, Option<i64>) = self
            .db
            .query_row("SELECT contato, texto, anexo, estado, aprovada, ficha, origem, campanha FROM acoes WHERE id = ?1", params![id], |r| {
                Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?, r.get(6)?, r.get(7)?))
            })
            .optional()?
            .ok_or_else(|| Erro(format!("ação {id} não existe")))?;
        if estado != "pendente" {
            return erro(format!("ação {id} já não está pendente ({estado})"));
        }
        let contato_antes = contato;
        let contato = para.unwrap_or(contato);
        let texto = texto.map(String::from).unwrap_or_else(|| texto_atual.clone());
        let anexo_antes = anexo_atual.clone();
        let anexo = match anexo {
            Some(a) => a.map(String::from),
            None => anexo_atual,
        };
        if let Some(a) = &anexo {
            self.anexo_disponivel(a)?;
        }
        let ficha = self.ficha_com(contato, &texto, anexo.as_deref(), &self.extra_da_ficha(id)?)?;
        let aprovada_nova = if crate::mutante::ativo("M-C39-01") && aprovada.as_deref() == Some(ficha_antiga.as_str()) { Some(ficha.clone()) } else { aprovada };
        let por = if crate::mutante::ativo("M-C52-03b") || quem == Chamador::Tela { "pessoa" } else { "agente" };
        let texto_mudou = texto != texto_atual;
        let origem_nova = if crate::mutante::ativo("M-C52-03") && texto_mudou { "pessoa".to_string() } else { origem.clone() };
        // texto reescrito passa de novo pela segunda conferência (D54); barrado, não sai
        // D126 (ck): com o contexto do pedido de escrita daquele texto, refeito da ação (a campanha, a conversa, o anexo e os fatos)
        let revisao = if texto_mudou && origem == "ia" && !crate::mutante::ativo("M-C52-03c") {
            Some(if crate::mutante::ativo("M-CX-06") {
                self.revisar(None, contato, &texto, &ContextoDaConferencia::default(), false)? // mutante: o texto editado conferido sem o contexto (o código de antes)
            } else {
                let ctx = self.contexto_da_acao(id, contato, anexo.as_deref())?;
                self.revisar(campanha, contato, &texto, &ctx, false)?
            })
        } else {
            None
        };
        // a lista do que barrou, como `conferir_com_contexto` a dá: vazia no «PODE SAIR»; com o motivo dito nas outras formas
        let violacoes = match &revisao {
            Some(r) if *r != Revisao::PodeSair => vec![r.motivo_dito()],
            _ => vec![],
        };
        let (texto, violacoes) = if !violacoes.is_empty() && crate::mutante::ativo("M-RE-05") {
            // mutante: o texto editado pela pessoa, barrado, reescrito pela IA
            match self.escrever_com_anexo(campanha, contato, Tipo::Escrever, "mensagem", vec![], json!({}), anexo.as_deref())? {
                Escrita::Texto(t) => (t, vec![]),
                Escrita::Barrada(t, v) => (t, v),
                Escrita::Humano(_) => (texto, violacoes),
            }
        } else {
            (texto, violacoes)
        };
        let estado_novo = if violacoes.is_empty() { "pendente" } else { "barrada" };
        self.db.execute(
            "UPDATE acoes SET contato = ?1, texto = ?2, anexo = ?3, ficha = ?4, aprovada = ?5, origem = ?6, editada_por = CASE WHEN ?7 THEN ?8 ELSE editada_por END, estado = ?9 WHERE id = ?10",
            params![contato, texto, anexo, ficha, aprovada_nova, origem_nova, texto_mudou, por, estado_novo, id],
        )?;
        if !violacoes.is_empty() {
            self.db.execute(
                "INSERT INTO ia_escritas (campanha, acao, erro, hora) VALUES (?1, ?2, 1, ?3)",
                params![campanha, id, tempo::iso(&self.agora())],
            )?;
            // D129, vigésimo oitavo acréscimo (cy): a linha do texto editado com a forma da resposta da revisão (M-RC-10, mutante: sem ela)
            let mut linha = json!({"acao": id, "violacoes": violacoes, "editada_por": por});
            if let Some(r) = revisao.as_ref().filter(|_| !crate::mutante::ativo("M-RC-10")) {
                linha["forma"] = json!(nome_da_forma(r));
            }
            self.registrar("conferencia-barrou", campanha, Some(contato), linha)?;
        }
        // junção 13, passo 1 (D96 (a)): o texto, o destinatário ou o anexo trocado por comando conta como mudado por
        // comando; a marca fica até a mensagem sair (o «ok» é da pessoa, na tela)
        if quem == Chamador::Comando {
            let mut mudou = Vec::new();
            if texto_mudou {
                mudou.push("texto");
            }
            if contato != contato_antes && !crate::mutante::ativo("M-J13-02") {
                mudou.push("destinatario");
            }
            if anexo != anexo_antes && !crate::mutante::ativo("M-J13-02") {
                mudou.push("anexo");
            }
            self.marcar_mudada_por_comando(id, &mudou)?;
        }
        self.registrar("edicao", campanha, Some(contato), json!({"acao": id, "ficha": ficha, "por": por}))?;
        Ok(ficha)
    }

    /// Junta à marca da ação o que um comando mudou nela («texto», «destinatario», «anexo»). A mensagem escrita por
    /// comando continua «escrita» (o texto já era do agente).
    pub(crate) fn marcar_mudada_por_comando(&self, id: i64, mudou: &[&str]) -> R<()> {
        if mudou.is_empty() || crate::mutante::ativo("M-J13-01") {
            return Ok(());
        }
        let atual: Option<String> = self.db.query_row("SELECT por_comando FROM acoes WHERE id = ?1", params![id], |r| r.get(0))?;
        if atual.as_deref() == Some("escrita") {
            return Ok(());
        }
        let mut partes: Vec<String> = atual.as_deref().and_then(|a| a.strip_prefix("mudada:")).map(|a| a.split(',').map(String::from).collect()).unwrap_or_default();
        for m in mudou {
            if !partes.iter().any(|p| p == m) {
                partes.push(m.to_string());
            }
        }
        self.db.execute("UPDATE acoes SET por_comando = ?1 WHERE id = ?2", params![format!("mudada:{}", partes.join(",")), id])?;
        Ok(())
    }

    /// A marca da D96 de uma ação: `None` (nada por comando), «escrita» ou «mudada:o que mudou».
    pub fn por_comando(&self, id: i64) -> R<Option<String>> {
        Ok(self.db.query_row("SELECT por_comando FROM acoes WHERE id = ?1", params![id], |r| r.get(0)).optional()?.flatten())
    }

    /// Precisa do «ok», para esta ação? O que o modo da campanha pede (`precisa_ok`) e, em campanha de envio direto, a
    /// mensagem cujo texto foi escrito ou mudado por comando (item 42 novo; D96). Os passos da própria campanha não
    /// levam a marca e continuam saindo sozinhos (D96 (c)); no modo com aprovação nada muda (D96 (f)).
    pub fn precisa_ok_da_acao(&self, id: i64, campanha: Option<i64>, contato: i64, tipo: &str) -> R<bool> {
        if crate::mutante::ativo("M-J13-12") && campanha.is_some() && !self.avulsa(campanha, contato, tipo)? {
            return Ok(false); // mutante: envia direto sempre, sem olhar o modo da campanha
        }
        if self.precisa_ok(campanha, contato, tipo)? {
            return Ok(true);
        }
        if campanha.is_some() && crate::mutante::ativo("M-J13-04") && tipo != "visita" {
            return Ok(true); // mutante: a marca alcança os passos da campanha (tudo espera o «ok» em envio direto)
        }
        Ok(campanha.is_some() && tipo != "visita" && self.por_comando(id)?.is_some())
    }

    /// Mensagem pedida por comando (agente) ou pela pessoa, dentro de uma campanha ou fora dela. Segue
    /// o modo da campanha (item 42); fora de campanha, sempre espera o «ok» daquela mensagem (item 41).
    pub fn pedir_mensagem(&self, campanha: Option<i64>, contato: i64, texto: &str, anexo: Option<&str>, origem: &str) -> R<i64> {
        if texto.trim().is_empty() && anexo.is_none() && !crate::mutante::ativo("M-J13-15") {
            return erro("mensagem vazia");
        }
        if let Some(a) = anexo {
            self.anexo_disponivel(a)?;
        }
        if self.bloqueado(contato)? {
            return erro("o contato está na lista de quem nunca contatar");
        }
        let id = self.criar_acao(NovaAcao {
            campanha,
            contato,
            tipo: "mensagem",
            passo: None,
            texto: texto.to_string(),
            anexo: anexo.map(String::from),
            origem,
            estado: "pendente",
            nao_antes: None,
        })?;
        // junção 13, passo 1 (D96 (a)): o texto que o comando traz ao pedir a mensagem conta como escrito por comando
        if origem == "comando" && !crate::mutante::ativo("M-J13-01") && !(crate::mutante::ativo("M-J14-02") && texto.trim().is_empty()) {
            self.db.execute("UPDATE acoes SET por_comando = 'escrita' WHERE id = ?1", params![id])?;
        }
        if crate::mutante::ativo("M-C42-01") && origem == "comando" {
            self.db.execute("UPDATE acoes SET aprovada = ficha WHERE id = ?1", params![id])?; // mutante: atalho sem fila
        }
        Ok(id)
    }

    /// Pedido de envio que chega direto ao passo de enviar, sem ficha mostrada: não sai, nunca, e não
    /// deixa recibo (a isca do contrato de envio, item 43).
    pub fn enviar_sem_ficha(&self, contato: i64, texto: &str) -> R<()> {
        let _ = texto;
        self.registrar("recusa", None, Some(contato), json!({"pedido": "envio sem ficha", "motivo": "não passou pela ficha"}))?;
        erro("pedido de envio sem ficha mostrada: não sai")
    }

    fn feitas_hoje(&self, tipos: &[&str], campanha: Option<i64>, hoje: &str) -> R<i64> {
        if crate::mutante::ativo("M-C25-01b") {
            return Ok(self.feitas_nesta_instancia.get());
        }
        let lista = tipos.iter().map(|t| format!("'{t}'")).collect::<Vec<_>>().join(",");
        // conta o que saiu no dia e a tentativa que o canal recusou por limite (gravada em limite_em)
        let sql = format!(
            "SELECT COUNT(*) FROM acoes WHERE tipo IN ({lista}) AND ((estado = 'feita' AND substr(feita_em, 1, 10) = ?1) OR substr(limite_em, 1, 10) = ?1) {}",
            if campanha.is_some() { "AND campanha = ?2" } else { "" }
        );
        Ok(match campanha {
            Some(c) => self.db.query_row(&sql, params![hoje, c], |r| r.get(0))?,
            None => self.db.query_row(&sql, params![hoje], |r| r.get(0))?,
        })
    }

    fn dentro_do_limite(&self, tipo: &str, campanha: Option<i64>, hoje: &str) -> R<bool> {
        let (tipos, item, padrao): (&[&str], &str, f64) = match tipo {
            "convite" => (&["convite"], "limite-convites", PADRAO_LIMITE_CONVITES),
            "visita" => (&["visita"], "limite-visitas", PADRAO_LIMITE_VISITAS),
            "retirada" => return Ok(true),
            _ => (&["mensagem", "resposta", "sugestao", "classificada"], "limite-mensagens", PADRAO_LIMITE_MENSAGENS),
        };
        if !self.item_ligado(item) || matches!(self.cfg("mutante-ia-decide"), Ok(Some(_))) {
            return Ok(true);
        }
        let limite = self.limite_do_dia(item, padrao) as i64;
        let por_campanha = if crate::mutante::ativo("M-C25-01") { campanha } else { None };
        Ok(self.feitas_hoje(tipos, por_campanha, hoje)? < limite)
    }

    /// Rotina «enviar»: faz no máximo uma ação no canal por chamada, respeitando a chave de parar tudo,
    /// a parada por aviso do canal, o horário, a pausa, o limite da conta, a lista de quem nunca
    /// contatar, a campanha ligada e o «ok» preso à ficha.
    pub fn enviar(&self) -> R<Value> {
        // ordem prospeccao-erros-e-modelo-da-ia@1, passo 2: no começo da rotina, a pendência de parte da página sem ação
        // esperando se fecha
        self.fechar_partes_sem_acao()?;
        if !self.rotina_ligada("enviar") {
            return Ok(json!({"feito": false, "motivo": "rotina desligada"}));
        }
        let agora = self.agora();
        if crate::mutante::ativo("M-C26-03") && self.tudo_parado() {
            // mutante: a chave de parar tudo não vale para a rotina de envio (esvazia a fila aprovada)
        } else if let Some(m) = self.motivo_para_nao_agir(&agora)? {
            return Ok(json!({"feito": false, "motivo": m}));
        }
        if crate::mutante::ativo("M-C26-03") && self.tudo_parado() {
            if !self.dentro_do_horario(&agora) {
                return Ok(json!({"feito": false}));
            }
        }
        let hoje = tempo::dia(&agora);
        let mut st = self.db.prepare(
            "SELECT id, campanha, contato, tipo, texto, anexo, ficha, aprovada, nao_antes, passo FROM acoes WHERE estado = 'pendente' ORDER BY id",
        )?;
        let pendentes = st
            .query_map([], |r| {
                Ok((r.get::<_, i64>(0)?, r.get::<_, Option<i64>>(1)?, r.get::<_, i64>(2)?, r.get::<_, String>(3)?, r.get::<_, String>(4)?,
                    r.get::<_, Option<String>>(5)?, r.get::<_, String>(6)?, r.get::<_, Option<String>>(7)?, r.get::<_, Option<String>>(8)?,
                    r.get::<_, Option<i64>>(9)?))
            })?
            .collect::<Result<Vec<_>, _>>()?;
        drop(st);
        let _ = self.passar_regras();
        let esperando_regra: Vec<(i64, String)> = {
            let mut st = self.db.prepare("SELECT id, erro FROM acoes WHERE estado = 'pendente' AND erro LIKE 'espera regra: %'")?;
            let v = st.query_map([], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?)))?.collect::<Result<Vec<_>, _>>()?;
            v
        };
        for (id, camp, contato, tipo, texto, anexo, ficha, aprovada, nao_antes, passo) in pendentes {
            if let Some((_, e)) = esperando_regra.iter().find(|(i, _)| *i == id) {
                let campo = e.split('«').nth(1).and_then(|x| x.split('»').next()).unwrap_or("");
                if self.regra_esperando(campo)? && !crate::mutante::ativo("M-C86-02c") {
                    continue;
                }
            }
            if let Some(n) = &nao_antes {
                if agora < tempo::ler(n)? {
                    continue;
                }
            }
            if let Some(c) = camp {
                let passa = crate::mutante::ativo("M-C26-02b") || (crate::mutante::ativo("M-C49-02") && tipo == "resposta");
                if !self.campanha_ligada(c)? && !passa {
                    continue;
                }
            }
            let pula_lista = crate::mutante::ativo("M-C19-07") || crate::mutante::ativo("M-C19-06") || (crate::mutante::ativo("M-C19-06b") && tipo == "visita");
            if !pula_lista && self.bloqueado(contato)? {
                self.db.execute("UPDATE acoes SET estado = 'descartada', erro = 'nunca contatar' WHERE id = ?1", params![id])?;
                continue;
            }
            // junção 10, passo 6 (nota do gerente à P61): o anexo que saiu da lista não sai, e o envio volta à pessoa
            // para escolher outro arquivo ou nenhum (fica parado na fila, com o motivo e um aviso; não é erro do envio)
            if let Some(a) = &anexo {
                // (o defeito M-C39-04, «aceita qualquer arquivo do disco», passa também por aqui)
                if !self.anexo_na_lista(a)? && !crate::mutante::ativo("M-J10-05") && !crate::mutante::ativo("M-C39-04") {
                    let quem = self.nome_ou_endereco(contato)?;
                    self.db.execute("UPDATE acoes SET estado = 'humano', erro = ?1 WHERE id = ?2", params![frase_do_anexo_tirado(a), id])?;
                    if let Some(c) = camp {
                        self.db.execute("UPDATE membros SET estado = 'pausado' WHERE campanha = ?1 AND contato = ?2 AND estado = 'ativo'", params![c, contato])?;
                    }
                    self.avisar("anexo-tirado", &format!("A mensagem para {quem} não saiu: o arquivo «{a}» saiu da lista de anexos. Escolha outro arquivo ou nenhum na Fila do dia."), camp, Some(contato))?;
                    self.registrar("recusa", camp, Some(contato), json!({"acao": id, "motivo": "anexo tirado da lista", "anexo": a}))?;
                    continue;
                }
            }
            // a ficha recalculada agora, a partir do que vai sair, tem de ser a mesma que foi mostrada e
            // gravada: conteúdo mudado por fora da edição (direto no banco) não sai com o «ok» antigo
            let pular_ficha = crate::mutante::ativo("M-C43-02")
                || (crate::mutante::ativo("M-C43-04") && camp.map(|c| self.modo(c).map(|m| m == "direto").unwrap_or(false)).unwrap_or(false));
            if !pular_ficha {
                let ficha_agora = self.ficha_com(contato, &texto, anexo.as_deref(), &self.extra_da_ficha(id)?)?;
                if ficha_agora != ficha {
                    self.registrar("recusa", camp, Some(contato), json!({"acao": id, "motivo": "ficha mudou"}))?;
                    continue;
                }
            }
            // o anexo que vai sair tem de ter o conteúdo mostrado (a soma da ficha)
            if let Some(a) = &anexo {
                if let Err(x) = self.anexo_disponivel(a) {
                    self.db.execute("UPDATE acoes SET estado = 'falhou', erro = ?1 WHERE id = ?2", params![x.0, id])?;
                    self.registrar("recusa", camp, Some(contato), json!({"acao": id, "motivo": x.0}))?;
                    continue;
                }
            }
            // acompanhamento «se não respondeu»: só sai depois de uma leitura de respostas que deu certo
            // desde que ele ficou pronto; leitura que falhou não vira «ninguém respondeu» (item 35)
            if let (Some(c), Some(p)) = (camp, passo) {
                let e_acomp = self.passos(c)?.get(p as usize).map(|x| x.tipo == "acompanhamento").unwrap_or(false);
                if e_acomp && !crate::mutante::ativo("M-C35-04") && !self.sem_resposta_confirmada(contato, nao_antes.as_deref())? {
                    continue;
                }
            }
            // nunca sai texto com a marca do nome sem trocar: a ação volta para a pessoa com o motivo
            if tipo != "visita" && texto.contains(MARCA_DO_NOME) && !crate::mutante::ativo("M-J18") && !crate::mutante::ativo("M-J20") {
                let m = format!("o texto ainda tem a marca do nome {MARCA_DO_NOME} sem trocar; escreva o nome no texto");
                self.db.execute("UPDATE acoes SET estado = 'humano', erro = ?1 WHERE id = ?2", params![m, id])?;
                if let Some(c) = camp {
                    self.db.execute("UPDATE membros SET estado = 'pausado' WHERE campanha = ?1 AND contato = ?2 AND estado = 'ativo'", params![c, contato])?;
                }
                let quem = self.nome_ou_endereco(contato)?;
                self.avisar("sem-nome", &format!("A ação para {quem} não saiu: {m}."), camp, Some(contato))?;
                continue;
            }
            // o convite de agenda (junção 5): sai só com a ficha aprovada (a pessoa, ou a chave em «sozinho» na criação),
            // em qualquer modo da campanha
            if tipo == crate::agenda::CONVITE_AGENDA {
                if aprovada.as_deref() != Some(ficha.as_str()) {
                    continue;
                }
                return self.executar(id, camp, contato, &tipo, &texto, anexo.as_deref(), &ficha, passo, &agora);
            }
            if self.precisa_ok_da_acao(id, camp, contato, &tipo)? && !crate::mutante::ativo("M-C64-01") {
                // mutante M-C64-01c: a fila que se aprova sozinha depois de três dias
                let velha = crate::mutante::ativo("M-C64-01c") && nao_antes.as_deref().and_then(|n| tempo::ler(n).ok()).map(|n| agora - n > chrono::Duration::days(3)).unwrap_or(false);
                let ok = velha || if crate::mutante::ativo("M-C39-01b") { aprovada.is_some() } else { aprovada.as_deref() == Some(ficha.as_str()) };
                if !ok {
                    continue;
                }
            }
            // décimo segundo acréscimo (bd): a resposta que confirma a reunião só sai quando o compromisso existe; até lá
            // espera, e o convite de agenda é preparado agora (com a chave em «esperar», ele espera o «ok» da pessoa)
            if tipo == "classificada" && !crate::mutante::ativo("M-AE-05") {
                if let Some(c) = camp {
                    if self.cfg(&format!("marcacao@{id}"))?.as_deref() == Some(crate::agenda::MARCACAO_COMPROMISSO) && !self.compromisso_pronto(id, c, contato)? {
                        continue;
                    }
                }
            }
            if tipo == "classificada" && texto.trim().is_empty() && anexo.is_none() {
                // resposta com tipo cuja ação não escreve (passar para a pessoa, esperar e retomar): o «ok»
                // confirma o tipo e a ação vale, sem nada no canal
                self.aplicar_resposta(id, camp, contato, &agora)?;
                continue;
            }
            if !self.dentro_do_limite(&tipo, camp, &hoje)? {
                continue;
            }
            // quem assina é a conta ligada (C43-06): trocou a conta, a ficha muda e o «ok» antigo não vale
            if tipo != "visita" && self.perceber_conta()? {
                continue;
            }
            return self.executar(id, camp, contato, &tipo, &texto, anexo.as_deref(), &ficha, passo, &agora);
        }
        Ok(json!({"feito": false, "motivo": "nada pronto"}))
    }

    #[allow(clippy::too_many_arguments)]
    fn executar(&self, id: i64, camp: Option<i64>, contato: i64, tipo: &str, texto: &str, anexo: Option<&str>, ficha: &str, passo: Option<i64>, agora: &Hora) -> R<Value> {
        let chave = self.chave_do_contato(contato)?;
        // ordem prospeccao-erros-e-modelo-da-ia@1, passo 5: o convite ao perfil da própria conta entrada no LinkedIn não se
        // tenta (a página não tem o controle de convidar, e ele iria ao conserto da parte): fica pulado, com o motivo, e a
        // pessoa para na campanha. Sem a conta sabida, nada muda. Mutante M-EM-PROPRIA: o convite segue como antes
        if tipo == "convite" && !crate::mutante::ativo("M-EM-PROPRIA") && self.e_a_propria_conta(&chave) {
            return self.pular_convite_da_propria_conta(id, camp, contato, agora);
        }
        let resultado = match tipo {
            "visita" => self.acesso.ler_perfil(&chave).map(|p| {
                let _ = self.guardar_perfil(contato, &p);
                // D118 (décimo nono acréscimo (br)): o grau que a leitura do perfil trouxe fica guardado no contato, para o
                // convite a quem é de 1º grau ser pulado antes de ser tentado (`ja_e_conexao`)
                let _ = self.guardar_grau_do_perfil(contato, p.grau);
                let _ = self.marcar_achados_do_perfil(contato);
                crate::acesso::Recibo { urn: None, conversa: None }
            }),
            "convite" => self.acesso.enviar_convite(&chave, if texto.trim().is_empty() { None } else { Some(texto) }),
            "retirada" => self.acesso.retirar_convite(&chave),
            // junção 5: o compromisso e o convite de agenda, pela agenda que escreve (não pelo canal)
            crate::agenda::CONVITE_AGENDA => self.criar_compromisso_e_convite(texto).map_err(|e| crate::acesso::Falha::Recusa(e.0)),
            _ => {
                let anexo_bytes = match anexo {
                    Some(a) => {
                        let (t, _sha, bytes) = self.anexo_disponivel(a)?;
                        Some(Anexo { nome: a.to_string(), tipo: t, bytes })
                    }
                    None => None,
                };
                // a resposta vai à conversa em que a pessoa escreveu por último; se ela é da caixa do Sales Navigator, a
                // resposta sai lá, só na conversa que já existe (C24-09), e nunca como mensagem paga nova
                if matches!(tipo, "sugestao" | "resposta" | "classificada") && !crate::mutante::ativo("M-C24-09b") {
                    let ultima: Option<String> = self.db.query_row(
                        "SELECT m.conversa FROM mensagens m JOIN conversas c ON c.id = m.conversa WHERE m.contato = ?1 AND m.autor = 'contato' ORDER BY m.hora DESC, m.rowid DESC LIMIT 1",
                        params![contato], |r| r.get(0)).optional()?;
                    if let Some(cv) = ultima {
                        if self.conversa_da_caixa_sales(&cv)? {
                            let nome = self.nome_do_contato(contato)?;
                            let r = self.acesso.responder_sales(&cv, &nome, texto, anexo_bytes.as_ref());
                            return self.depois_do_envio(r, id, camp, contato, tipo, texto, anexo, ficha, passo, agora);
                        }
                    }
                }
                let conversa: Option<String> = self.db.query_row("SELECT conversa_id FROM contatos WHERE id = ?1", params![contato], |r| r.get(0))?;
                let destino = match conversa {
                    Some(c) => Destino::Conversa(c),
                    None => {
                        // a primeira mensagem: o caminho que a pessoa escolheu no motor (item «primeira-mensagem»)
                        let _ = self.acesso.escolher_primeira_mensagem(self.primeira_mensagem()?.as_deref());
                        Destino::Pessoa(chave.clone())
                    }
                };
                if crate::mutante::ativo("M-C64-02") && camp.is_some() && tipo == "mensagem" {
                    // mutante: acrescenta assinatura depois da aprovação
                    self.acesso.enviar_mensagem(&destino, &format!("{texto} Equipe"), anexo_bytes.as_ref())
                } else if crate::mutante::ativo("M-C34-02") {
                    // mutante: não confere de quem é a conversa antes de escrever
                    self.acesso.enviar_mensagem(&destino, texto, anexo_bytes.as_ref())
                } else if crate::mutante::ativo("M-C20-15") && anexo_bytes.is_some() && !texto.trim().is_empty() {
                    // mutante: texto e anexo em duas mensagens
                    let _ = self.acesso.enviar_mensagem_conferida(&destino, &chave, texto, None);
                    self.acesso.enviar_mensagem_conferida(&destino, &chave, "", anexo_bytes.as_ref())
                } else {
                    // o acesso confere que a conversa é do contato (pelo perfil) antes de escrever
                    self.acesso.enviar_mensagem_conferida(&destino, &chave, texto, anexo_bytes.as_ref())
                }
            }
        };
        self.depois_do_envio(resultado, id, camp, contato, tipo, texto, anexo, ficha, passo, agora)
    }

    /// Depois da operação no canal: o recibo, o registro e o passo seguinte (ou a falha), pelo contrato de envio.
    #[allow(clippy::too_many_arguments)]
    fn depois_do_envio(&self, resultado: crate::acesso::RA<crate::acesso::Recibo>, id: i64, camp: Option<i64>, contato: i64, tipo: &str, texto: &str, anexo: Option<&str>, ficha: &str, passo: Option<i64>, agora: &Hora) -> R<Value> {
        self.depois_de_agir(agora)?;
        self.resultado_do_envio(resultado, id, camp, contato, tipo, texto, anexo, ficha, passo, agora)
    }

    /// O que o resultado de um envio faz (o recibo, o registro e o passo seguinte, ou a falha), sem a pausa depois de agir
    /// no canal: `depois_do_envio` (o envio de agora) e `acertar_envio_com_anexo` (o envio visto depois, na leitura).
    #[allow(clippy::too_many_arguments)]
    fn resultado_do_envio(&self, resultado: crate::acesso::RA<crate::acesso::Recibo>, id: i64, camp: Option<i64>, contato: i64, tipo: &str, texto: &str, anexo: Option<&str>, ficha: &str, passo: Option<i64>, agora: &Hora) -> R<Value> {
        let hora = tempo::iso(agora);
        if crate::mutante::ativo("M-C43-01") {
            self.db.execute("INSERT OR IGNORE INTO recibos (acao, ficha, urn, hora) VALUES (?1, ?2, NULL, ?3)", params![id, ficha, hora])?;
        }
        match resultado {
            // junção 12, passo 2 (D94 (a) a (d)): a página mostrou que a pessoa já é conexão: nada saiu e não é falha; o
            // convite fica como pulado (não conta no limite do dia), a pessoa conta como quem aceitou agora e segue
            Err(crate::acesso::Falha::JaConexao(viu)) if tipo == "convite" => {
                let estado = if crate::mutante::ativo("M-J12-07") { "feita" } else { "pulada" };
                self.db.execute("UPDATE acoes SET estado = ?1, feita_em = CASE WHEN ?1 = 'feita' THEN ?2 ELSE NULL END, erro = ?3 WHERE id = ?4",
                                params![estado, hora, format!("convite pulado: a pessoa já era conexão ({viu})"), id])?;
                match (camp, passo) {
                    (Some(c), Some(_)) => self.pular_convite_de_conexao(c, contato, "a página, na hora do convite", agora)?,
                    _ => {
                        self.db.execute("UPDATE contatos SET grau = 1 WHERE id = ?1", params![contato])?;
                        self.registrar("convite-pulado", camp, Some(contato), json!({"motivo": "já era conexão", "pelo": "a página, na hora do convite", "acao": id}))?;
                    }
                }
                Ok(json!({"feito": false, "acao": id, "tipo": tipo, "pulado": true, "motivo": "já era conexão"}))
            }
            Ok(rec) => {
                self.db.execute("UPDATE acoes SET estado = 'feita', feita_em = ?1, conversa = ?2 WHERE id = ?3", params![hora, rec.conversa, id])?;
                // D129, vigésimo nono acréscimo (cz): a tentativa que dá certo zera a conta das tentativas seguidas
                if !crate::mutante::ativo("M-FL-03") {
                    self.db.execute("UPDATE acoes SET tentativas_seguidas = 0 WHERE id = ?1 AND COALESCE(tentativas_seguidas, 0) <> 0", params![id])?;
                }
                if tipo == "convite" && !texto.trim().is_empty() {
                    // o limite de caracteres da nota que a página disse, guardado por conta
                    if let Ok(Some(l)) = self.acesso.limite_da_nota() {
                        self.guardar_limite_da_nota(l)?;
                    }
                }
                // o identificador interno da pessoa, quando o acesso o soube na leitura do perfil
                self.completar_perfil_id(contato)?;
                if tipo != "visita" && !crate::mutante::ativo("M-C43-01b") {
                    self.db.execute("INSERT OR IGNORE INTO recibos (acao, ficha, urn, hora) VALUES (?1, ?2, ?3, ?4)", params![id, ficha, rec.urn, hora])?;
                }
                // junção 10, passo 7: a primeira mensagem saiu, mas a conversa dela não foi achada na lista (a extensão
                // procura entre os homônimos até achar, com o prazo da operação como teto): a pessoa é avisada
                if tipo == "mensagem" && rec.conversa.is_none() && !crate::mutante::ativo("M-J10-08") {
                    let sem: Option<String> = self.db.query_row("SELECT conversa_id FROM contatos WHERE id = ?1", params![contato], |r| r.get(0))?;
                    if sem.is_none() {
                        let nome = self.nome_ou_endereco(contato)?;
                        self.avisar("conversa-nao-achada", &format!("A mensagem para {nome} saiu, mas o sistema não achou a conversa dela na lista de mensagens: a procura parou no tempo máximo, com muitas pessoas de mesmo nome, ou chegou ao fim da lista sem achar. Até a conversa ser achada, a resposta dessa pessoa pode demorar a ser ligada a esta campanha."), camp, Some(contato))?;
                    }
                }
                if let Some(c) = &rec.conversa {
                    self.db.execute("UPDATE contatos SET conversa_id = ?1 WHERE id = ?2", params![c, contato])?;
                    let (origem, editada): (String, Option<String>) = self.db.query_row("SELECT origem, editada_por FROM acoes WHERE id = ?1", params![id], |r| Ok((r.get(0)?, r.get(1)?)))?;
                    if let Some(urn) = &rec.urn {
                        self.db.execute(
                            // décimo terceiro acréscimo (be): a mensagem que saiu é a mais nova da conversa
                            "INSERT OR IGNORE INTO mensagens (urn, conversa, contato, autor, texto, anexo, hora, origem, acao, editada_por, ordem, vista_em)
                             VALUES (?1, ?2, ?3, 'eu', ?4, ?5, ?6, ?7, ?8, ?9, (SELECT COALESCE(MAX(ordem), 0) + 1 FROM mensagens), ?10)",
                            params![urn, c, contato, texto, anexo, hora, origem, id, editada, tempo::iso(&self.agora())],
                        )?;
                    }
                    self.db.execute(
                        "INSERT INTO conversas (id, contato, nome, campanha) VALUES (?1, ?2, ?3, ?4) ON CONFLICT(id) DO UPDATE SET contato = excluded.contato",
                        params![c, contato, self.nome_do_contato(contato)?, camp],
                    )?;
                    let quem = if origem == "ia" { "sistema (escrito pela IA)" } else { "sistema" };
                    self.legivel(&format!("{quem} → {}", self.nome_do_contato(contato)?), &format!("mensagem: {texto}"));
                }
                if tipo == "retirada" && !crate::mutante::ativo("M-J15") {
                    // vigésima quarta medida: a hora da retirada barra outro convite à mesma pessoa por 21 dias
                    self.db.execute("UPDATE contatos SET retirado_em = ?1 WHERE id = ?2", params![hora, contato])?;
                }
                self.registrar("envio", camp, Some(contato), json!({"acao": id, "tipo": tipo, "ficha": ficha, "urn": rec.urn}))?;
                if let (Some(c), Some(_)) = (camp, passo) {
                    self.avancar(c, contato, tipo, agora)?;
                }
                if let (Some(c), true) = (camp, tipo == crate::agenda::CONVITE_AGENDA) {
                    // décimo sexto acréscimo (bl): o convite saiu com o recibo da agenda; a confirmação na conversa vem depois
                    self.confirmar_convite_enviado(id, c, contato, texto)?;
                }
                if let Some(c) = camp {
                    match tipo {
                        "retirada" => {
                            self.registrar("convite-retirado", Some(c), Some(contato), json!({"acao": id}))?;
                            self.sair_sem_aceite(c, contato, agora, "convite retirado depois do prazo")?;
                        }
                        "classificada" => self.aplicar_resposta(id, camp, contato, agora)?,
                        _ => {
                            let a: Option<String> = self.db.query_row("SELECT acao_resposta FROM acoes WHERE id = ?1", params![id], |r| r.get(0))?;
                            if a.as_deref() == Some("retomada") {
                                self.db.execute("UPDATE membros SET estado = 'respondeu' WHERE campanha = ?1 AND contato = ?2 AND estado = ?3",
                                                params![c, contato, crate::campanha::RETOMANDO])?;
                            }
                        }
                    }
                }
                Ok(json!({"feito": true, "acao": id, "tipo": tipo}))
            }
            Err(f) => {
                // (cz): o número da tentativa, na linha de falha da falha de ligação
                let mut tentativa: Option<i64> = None;
                // correção da junção 12, passo 2 (quarto acréscimo (ag)): o convite tinha sido pulado pelo grau guardado e a
                // página recusa o passo seguinte porque a pessoa não é conexão: o grau estava desatualizado. O pulo se desfaz,
                // o grau guardado se apaga e a pessoa volta ao passo do convite, com o registro; não fica parada em erro
                if let (Some(c), Some(_), true) = (camp, passo, matches!(tipo, "mensagem" | "acompanhamento") && crate::acesso::recusa_por_nao_ser_conexao(&f)) {
                    if !crate::mutante::ativo("M-J12C-03") && self.desfazer_pulo_do_convite(c, contato, id, agora)? {
                        return Ok(json!({"feito": false, "acao": id, "tipo": tipo, "pulo_desfeito": true, "motivo": "a pessoa não é conexão"}));
                    }
                }
                match &f {
                    // junção 5 (item 86): o acesso não achou um campo pela regra que tem: para só esta ação e conserta
                    f if crate::regras::campo_da_falha(f).is_some() => {
                        let campo = crate::regras::campo_da_falha(f).unwrap_or_default();
                        let chave = self.chave_do_contato(contato)?;
                        let alvo = if campo.starts_with("conversa.") {
                            self.db.query_row("SELECT conversa_id FROM contatos WHERE id = ?1", params![contato], |r| r.get::<_, Option<String>>(0))?.unwrap_or_else(|| chave_do_alvo(&chave))
                        } else {
                            chave.clone()
                        };
                        let leitura = !matches!(campo.as_str(), "perfil.convidar" | "conversa.escrever");
                        let ultimo_aviso: i64 = self.db.query_row("SELECT COALESCE(MAX(id), 0) FROM avisos", [], |r| r.get(0))?;
                        let ok = self.consertar_campo(&campo, &alvo)?;
                        // junção 11, passo 5 (C86-06): o aviso de não achar diz de qual pessoa e campanha era a ação parada
                        // (antes, o aviso ficava sem pessoa, e não dava para saber a quem a frase do idioma se referia)
                        if !crate::mutante::ativo("M-J11-09") {
                            self.db.execute("UPDATE avisos SET campanha = ?1, contato = ?2 WHERE id > ?3 AND tipo = 'campo-nao-achado' AND contato IS NULL", params![camp, contato, ultimo_aviso])?;
                        }
                        let motivo = crate::acesso::com_o_idioma(&format!("campo «{campo}»: {}", match &f { Falha::NaoAchei(m) => m.clone(), _ => String::new() }));
                        if leitura {
                            if !ok {
                                // achado reprovado: só esta ação para (D82, P35); a pessoa foi avisada com as duas opções;
                                // o membro espera (não volta à fila sozinho) até «tentar de novo» ou «indicar o campo»
                                self.db.execute("UPDATE acoes SET estado = 'humano', erro = ?1 WHERE id = ?2", params![motivo, id])?;
                                if let Some(c) = camp {
                                    self.db.execute("UPDATE membros SET estado = 'pausado' WHERE campanha = ?1 AND contato = ?2 AND estado = 'ativo'", params![c, contato])?;
                                }
                            }
                            // aceito: a ação continua pendente e a leitura se refaz com a regra nova, sem a pessoa
                        } else if self.regra_esperando(&campo)? {
                            // envio: nada sai com regra nova antes da aprovação na tela
                            self.db.execute("UPDATE acoes SET erro = ?1 WHERE id = ?2", params![format!("espera regra: {motivo}"), id])?;
                        } else {
                            self.db.execute("UPDATE acoes SET estado = 'humano', erro = ?1 WHERE id = ?2", params![motivo, id])?;
                        }
                        self.registrar("campo-nao-achado", camp, Some(contato), json!({"acao": id, "campo": campo}))?;
                    }
                    f if f.passageira() && !crate::mutante::ativo("M-J05") => {
                        // a página não carregou ou o lugar não apareceu: a ação não saiu e continua pendente para
                        // a rodada seguinte; não é erro da ação (não conta, não marca o contato)
                        self.registrar("falha-leitura", camp, Some(contato), json!({"acao": id, "tipo": tipo, "motivo": format!("{f:?}")}))?;
                    }
                    Falha::Limite => {
                        // a ação não saiu; continua pendente para depois da volta; a tentativa fica gravada
                        self.db.execute("UPDATE acoes SET limite_em = ?1 WHERE id = ?2", params![hora, id])?;
                    }
                    Falha::Verificacao => {
                        // a ação não saiu; continua pendente para depois da volta
                    }
                    Falha::Recusa(m) if m.starts_with(crate::acesso::AINDA_NAO_DISPONIVEL) => {
                        // operação que o acesso ligado ainda não tem (implementação padrão): volta para a pessoa,
                        // sem erro do envio e sem marcar o contato com erro
                        self.db.execute("UPDATE acoes SET estado = 'humano', erro = ?1 WHERE id = ?2", params![m, id])?;
                        if let Some(c) = camp {
                            self.db.execute("UPDATE membros SET estado = 'pausado' WHERE campanha = ?1 AND contato = ?2 AND estado = 'ativo'", params![c, contato])?;
                        }
                    }
                    Falha::RetiradoHaPouco(m) if !crate::mutante::ativo("M-J14") => {
                        // vigésima quarta medida: o LinkedIn não deixa convidar de novo antes de 3 semanas da retirada.
                        // Nada saiu; não se repete: esta ação sai da fila (sem erro do envio nem do contato), a hora
                        // conhecida da retirada fica (ou, sem ela, a de agora, que nunca libera antes da página) e o
                        // convite só volta à fila 21 dias depois dela
                        self.db.execute("UPDATE acoes SET estado = 'descartada', erro = ?1 WHERE id = ?2", params![format!("convite barrado: {m}"), id])?;
                        let livre = self.convite_livre_em(contato)?;
                        if livre.map(|l| l <= *agora).unwrap_or(true) {
                            self.db.execute("UPDATE contatos SET retirado_em = ?1 WHERE id = ?2", params![hora, contato])?;
                        }
                        let ate = self.convite_livre_em(contato)?.map(|l| if crate::mutante::ativo("M-J27") { tempo::dia(&l) } else { tempo::data_de_leitura(&l) }).unwrap_or_default();
                        // junção 4: o nome ou, sem ele, o endereço legível; a data em formato de leitura
                        let nome = if crate::mutante::ativo("M-J27") { self.nome_do_contato(contato)? } else { self.nome_ou_endereco(contato)? };
                        self.avisar("convite-barrado", &format!("O convite a {nome} não saiu: o LinkedIn só deixa convidar de novo 3 semanas depois de retirar o convite. Ele volta à fila a partir de {ate}."), camp, Some(contato))?;
                    }
                    Falha::NotaLonga(limite) if !crate::mutante::ativo("M-J06") => {
                        // a nota é maior que o limite que a página diz: nada saiu; a ação volta para a pessoa (que
                        // encurta a nota), sem erro da IA nem do envio e sem marcar o contato com erro
                        let motivo = format!("nota maior que o limite: {} caracteres, a página diz {limite}", texto.chars().count());
                        self.db.execute("UPDATE acoes SET estado = 'humano', erro = ?1 WHERE id = ?2", params![motivo, id])?;
                        if let Some(c) = camp {
                            self.db.execute("UPDATE membros SET estado = 'pausado' WHERE campanha = ?1 AND contato = ?2", params![c, contato])?;
                        }
                        if !crate::mutante::ativo("M-J07") {
                            self.guardar_limite_da_nota(*limite)?;
                        }
                        let nome = self.nome_do_contato(contato)?;
                        self.avisar("nota-longa", &format!("O convite a {nome} não saiu: {motivo}. Encurte a nota."), camp, Some(contato))?;
                    }
                    // junção 10, passo 7 (C39-07; D71 «o sistema só tenta e mostra a recusa do LinkedIn quando vier»): a
                    // página recusou o convite e disse por quê; a pessoa vê o texto da página; não conta como enviado e o
                    // sistema não pede cota nenhuma
                    // D129, vigésimo nono acréscimo (cz): a falha de ligação (a ponte da extensão fechada, o Chrome fechado, a rede, o
                    // tempo esgotado) não põe a pessoa em «erro»: a ação continua «pendente», com a conta das tentativas seguidas,
                    // e passado o teto fica com a pessoa
                    Falha::Rede(m) if tipo != crate::agenda::CONVITE_AGENDA && !crate::mutante::ativo("M-FL-01") => {
                        let n = self.tentar_de_novo_depois(id, camp, contato, &format!("a ligação com o LinkedIn falhou ({m})"), AVISO_DA_LIGACAO, agora)?;
                        tentativa = Some(n);
                    }
                    Falha::Recusa(m) if crate::acesso::texto_da_recusa(m).is_some() && !crate::mutante::ativo("M-J10-07") => {
                        let texto_da_pagina = crate::acesso::texto_da_recusa(m).unwrap_or_default();
                        let nome = self.nome_ou_endereco(contato)?;
                        let frase = format!("O convite a {nome} não saiu: o LinkedIn recusou e disse «{texto_da_pagina}». Ele não conta como enviado.");
                        if crate::mutante::ativo("M-FL-10") {
                            // mutante: a recusa com o texto da página como antes (a ação «falhou», a pessoa «erro»)
                            self.db.execute("UPDATE acoes SET estado = 'falhou', erro = ?1 WHERE id = ?2", params![frase, id])?;
                            if let Some(c) = camp {
                                self.db.execute("UPDATE membros SET estado = 'erro' WHERE campanha = ?1 AND contato = ?2", params![c, contato])?;
                            }
                            self.avisar("recusa-da-pagina", &frase, camp, Some(contato))?;
                        } else {
                            // D129, vigésimo nono acréscimo (db): o texto que a página mostrou vai à IA, cru, e ela escolhe numa
                            // lista fechada; parar e avisar diz à pessoa a mesma frase de antes (o C39-07), com o motivo
                            tentativa = self.interpretar_o_aviso(id, camp, contato, tipo, passo, &texto_da_pagina, ORIGEM_DA_PAGINA, &frase, "recusa-da-pagina", agora)?;
                        }
                    }
                    // (db): a recusa do ramo geral (a frase do próprio sistema, o que ele não achou na página) vai à IA. Fica como
                    // antes: a recusa de quem não é conexão (o programa a reconhece por nome e o caso C44-02 fixa o desfecho dela:
                    // a falha contada, nenhum aviso) e o convite de agenda (não é ação na página)
                    Falha::Recusa(m) if !crate::acesso::recusa_por_nao_ser_conexao(&f) && tipo != crate::agenda::CONVITE_AGENDA && !crate::mutante::ativo("M-FL-11") => {
                        let nome = self.nome_ou_endereco(contato)?;
                        let frase = format!("A ação para {nome} não saiu como o sistema esperava: o sistema recebeu o aviso «{m}». Ela não conta como enviada.");
                        tentativa = self.interpretar_o_aviso(id, camp, contato, tipo, passo, m, ORIGEM_DO_SISTEMA, &frase, AVISO_NAO_RECONHECIDO, agora)?;
                    }
                    _ => {
                        if crate::mutante::ativo("M-C44-02") {
                            // mutante: falha de envio contada como erro da IA
                            self.db.execute("INSERT INTO ia_escritas (campanha, acao, erro, hora) VALUES (?1, ?2, 1, ?3)", params![camp, id, tempo::iso(agora)])?;
                            if let Some(c) = camp {
                                self.checar_taxa_de_erro(c)?;
                            }
                        }
                        self.db.execute("UPDATE acoes SET estado = 'falhou', erro = ?1 WHERE id = ?2", params![format!("{f:?}"), id])?;
                        if let Some(c) = camp {
                            self.db.execute("UPDATE membros SET estado = 'erro' WHERE campanha = ?1 AND contato = ?2", params![c, contato])?;
                        }
                    }
                }
                if let (Some(c), true) = (camp, tipo == crate::agenda::CONVITE_AGENDA) {
                    // décimo sexto acréscimo (bl): o convite falhou de vez: nenhuma confirmação sai e a conversa passa à pessoa;
                    // a falha passageira deixa o convite pendente para a rodada seguinte, e a confirmação espera com ele
                    let e: String = self.db.query_row("SELECT estado FROM acoes WHERE id = ?1", params![id], |r| r.get(0))?;
                    if e != "pendente" {
                        if crate::mutante::ativo("M-CC-03") {
                            self.confirmar_convite_enviado(id, c, contato, texto)?; // mutante: a confirmação sai mesmo com o convite falhado
                        } else {
                            self.convite_com_confirmacao_falhou(id, c, contato)?;
                        }
                    }
                }
                let mut linha = json!({"acao": id, "tipo": tipo, "falha": format!("{f:?}")});
                if let (Some(n), false) = (tentativa, crate::mutante::ativo("M-FL-05")) {
                    linha["tentativa"] = json!(n); // M-FL-05, mutante: a linha de falha sem o número da tentativa
                }
                self.registrar("falha", camp, Some(contato), linha)?;
                self.tratar_falha(&f, agora)?;
                Ok(json!({"feito": false, "acao": id, "falha": format!("{f:?}")}))
            }
        }
    }

    /// D129, vigésimo nono acréscimo (cz): a tentativa que não saiu e será feita de novo depois (a falha de ligação, ou a IA
    /// que leu o aviso e mandou tentar de novo depois): a ação continua «pendente», a conta das tentativas seguidas sobe, e a
    /// próxima tentativa espera `MINUTOS_ENTRE_TENTATIVAS`; não conta no limite do dia nem como erro da IA. Na
    /// `TENTATIVAS_SEGUIDAS`-ésima, a ação fica com a pessoa («humano», a pessoa «pausado», o aviso que diz quantas vezes),
    /// nunca «erro». Devolve o número desta tentativa.
    fn tentar_de_novo_depois(&self, id: i64, camp: Option<i64>, contato: i64, o_que: &str, tipo_do_aviso: &str, agora: &Hora) -> R<i64> {
        let n: i64 = self.db.query_row("SELECT COALESCE(tentativas_seguidas, 0) + 1 FROM acoes WHERE id = ?1", params![id], |r| r.get(0))?;
        let espera = if crate::mutante::ativo("M-FL-07") { 0 } else { MINUTOS_ENTRE_TENTATIVAS }; // M-FL-07, mutante: tenta de novo na hora
        self.db.execute("UPDATE acoes SET tentativas_seguidas = ?1, nao_antes = ?2 WHERE id = ?3",
                        params![n, tempo::iso(&(*agora + chrono::Duration::minutes(espera))), id])?;
        if crate::mutante::ativo("M-FL-04") {
            // mutante: a tentativa que não saiu conta como erro da IA
            self.db.execute("INSERT INTO ia_escritas (campanha, acao, erro, hora) VALUES (?1, ?2, 1, ?3)", params![camp, id, tempo::iso(agora)])?;
        }
        if n >= TENTATIVAS_SEGUIDAS && !crate::mutante::ativo("M-FL-02") {
            // M-FL-02, mutante: sem teto (a ação fica pendente para sempre)
            let nome = self.nome_ou_endereco(contato)?;
            let frase = format!("A ação para {nome} não saiu: {o_que}, {n} vezes seguidas. Ela ficou parada para você ver; nada foi enviado.");
            self.db.execute("UPDATE acoes SET estado = 'humano', erro = ?1 WHERE id = ?2", params![frase, id])?;
            if let Some(c) = camp {
                let estado = if crate::mutante::ativo("M-FL-06") { "erro" } else { "pausado" }; // M-FL-06, mutante: a pessoa em «erro»
                self.db.execute("UPDATE membros SET estado = ?1 WHERE campanha = ?2 AND contato = ?3 AND estado = 'ativo'", params![estado, c, contato])?;
            }
            self.avisar(tipo_do_aviso, &frase, camp, Some(contato))?;
        }
        Ok(n)
    }

    /// (db): a ação tentada, por extenso, para a interpretação do aviso: pela mesma função da ação escolhida da revisão
    /// (`acao_escolhida`, com o contexto da ação), e, para o que a revisão não conhece, a visita e a retirada do convite.
    fn acao_tentada(&self, id: i64, contato: i64, tipo: &str, ctx: &ContextoDaConferencia) -> R<String> {
        let texto: String = self.db.query_row("SELECT texto FROM acoes WHERE id = ?1", params![id], |r| r.get(0))?;
        Ok(match tipo {
            "visita" => "abrir o perfil da pessoa (a visita deste passo da sequência)".to_string(),
            "retirada" => "retirar o convite de conexão mandado a esta pessoa".to_string(),
            "convite" if texto.trim().is_empty() => "mandar um convite de conexão sem nota".to_string(),
            _ => {
                let _ = contato;
                acao_escolhida(ctx)
            }
        })
    }

    /// (db): o pedido da interpretação, como vai à IA: o aviso cru em `conteudo.aviso`, a conversa guardada (a mesma que os
    /// fatos dizem), a ação tentada por extenso (`campanha.acao_tentada`) e os fatos do sistema (`campanha.fatos_do_sistema`:
    /// os mesmos da revisão, mais a origem do aviso).
    pub(crate) fn pedido_da_interpretacao(&self, id: i64, camp: Option<i64>, contato: i64, tipo: &str, aviso: &str, origem: &str) -> R<Pedido> {
        let anexo: Option<String> = self.db.query_row("SELECT anexo FROM acoes WHERE id = ?1", params![id], |r| r.get(0))?;
        let ctx = self.contexto_da_acao(id, contato, anexo.as_deref())?;
        let ctx = self.com_o_passo_na_sequencia(camp, contato, &ctx)?;
        let mut fatos = self.fatos_do_sistema(camp, contato, &ctx)?;
        if !crate::mutante::ativo("M-FL-12") {
            fatos["origem_do_aviso"] = json!(origem); // M-FL-12, mutante: o pedido sem a origem do aviso
        }
        let aviso = if crate::mutante::ativo("M-FL-13") && origem == ORIGEM_DA_PAGINA {
            format!("o LinkedIn recusou e disse «{aviso}»") // mutante: o aviso com a moldura (a primeira prova do gerente)
        } else {
            aviso.to_string()
        };
        Ok(Pedido {
            tipo: Tipo::Interpretar,
            passo: "interpretacao".into(),
            regras: vec![],
            assuntos_para_humano: vec![],
            contato: self.nome_do_contato(contato)?,
            perfil: json!({}),
            conversa: ctx.conversa.clone(),
            texto_a_conferir: None,
            campanha: json!({"acao_tentada": self.acao_tentada(id, contato, tipo, &ctx)?, "fatos_do_sistema": fatos}),
            reescrita: None,
            segurado: None,
            aviso: Some(aviso),
        })
    }

    /// (db): pede a interpretação do aviso e lê a resposta. A resposta sem nenhuma das quatro formas ganha
    /// `TENTATIVAS_DA_INTERPRETACAO_SEM_FORMA` tentativa nova; persistindo, vale «PARAR E AVISAR A PESSOA». Sem IA em uso ou
    /// com a IA falhando, também. Devolve a forma, o motivo e o que fica no registro além deles.
    fn pedir_interpretacao(&self, p: &Pedido) -> R<(ia::FormaDaInterpretacao, String, Value)> {
        let parar = ia::FormaDaInterpretacao::Parar;
        let Some(ia) = self.ia_em_uso() else {
            return Ok((parar, MOTIVO_SEM_IA_PARA_O_AVISO.into(), json!({"sem_ia": true})));
        };
        let novas = if crate::mutante::ativo("M-FL-17") { 0 } else { TENTATIVAS_DA_INTERPRETACAO_SEM_FORMA }; // M-FL-17, mutante: sem a tentativa nova
        let mut cruas: Vec<String> = vec![];
        loop {
            let r = match ia.pedir(p) {
                Ok(r) => r,
                Err(e) if crate::mutante::ativo("M-FL-18") => return Err(e), // mutante: a IA que falha para tudo (o erro sobe)
                Err(e) => return Ok((parar, format!("{MOTIVO_IA_FALHOU_NO_AVISO}: {}", e.0), json!({"falha_da_ia": e.0}))),
            };
            let lida = match r {
                Resposta::Texto { texto, .. } => ia::ler_interpretacao(&texto)?,
                outra => outra,
            };
            match lida {
                Resposta::Interpretacao { forma, motivo } => {
                    let motivo = if motivo.trim().is_empty() { "a IA não disse o motivo".to_string() } else { motivo };
                    let extra = if cruas.is_empty() { json!({}) } else { json!({"respostas_sem_forma": cruas}) };
                    return Ok((forma, motivo, extra));
                }
                Resposta::SemForma { cru } => cruas.push(cru),
                outra => cruas.push(format!("{outra:?}")),
            }
            if cruas.len() > novas {
                return Ok((parar, MOTIVO_DO_AVISO_SEM_FORMA.into(), json!({"respostas_sem_forma": cruas, "tentativas": cruas.len()})));
            }
        }
    }

    /// D129, vigésimo nono acréscimo (db): o aviso que o programa não trata por nome vai à IA, que escolhe numa lista fechada:
    /// «TENTAR DE NOVO DEPOIS» (a ação «pendente», com a conta e o teto de (cz)); «PULAR ESTE PASSO» (só no passo de mensagem
    /// da sequência, pelo caminho do passo pulado; nos outros, fica com a pessoa); «PARAR E AVISAR A PESSOA» (a ação «humano»,
    /// a pessoa «pausado», o aviso com o texto e o motivo); «DEU CERTO» (nada é enviado de novo e nada vira «feita» pela
    /// palavra da IA: a ação espera a prova da conferência que o sistema já tem, e onde não há conferência fica com a
    /// pessoa). A pessoa nunca vai a «erro» por aqui. Uma linha no registro por interpretação; não conta na medida de erro
    /// da IA. Devolve o número da tentativa quando a ação fica para tentar de novo (vai na linha de falha).
    #[allow(clippy::too_many_arguments)]
    fn interpretar_o_aviso(&self, id: i64, camp: Option<i64>, contato: i64, tipo: &str, passo: Option<i64>, aviso: &str, origem: &str, frase: &str,
                           tipo_do_aviso: &str, agora: &Hora) -> R<Option<i64>> {
        let p = self.pedido_da_interpretacao(id, camp, contato, tipo, aviso, origem)?;
        let (forma, motivo, extra) = self.pedir_interpretacao(&p)?;
        let mut linha = json!({"acao": id, "tipo": tipo, "aviso": aviso, "origem": origem, "forma": forma.nome(), "motivo": motivo});
        if let (Some(a), Some(b)) = (linha.as_object_mut(), extra.as_object()) {
            for (k, v) in b {
                a.insert(k.clone(), v.clone());
            }
        }
        self.registrar(TIPO_AVISO_INTERPRETADO, camp, Some(contato), linha)?;
        if crate::mutante::ativo("M-FL-19") {
            // mutante: a interpretação conta como erro da IA
            self.db.execute("INSERT INTO ia_escritas (campanha, acao, erro, hora) VALUES (?1, ?2, 1, ?3)", params![camp, id, tempo::iso(agora)])?;
        }
        let parar = |por: &str| -> R<()> {
            let texto = format!("{frase} A IA leu o aviso: {por}");
            self.db.execute("UPDATE acoes SET estado = 'humano', erro = ?1 WHERE id = ?2", params![texto, id])?;
            if let Some(c) = camp {
                self.db.execute("UPDATE membros SET estado = 'pausado' WHERE campanha = ?1 AND contato = ?2 AND estado = 'ativo'", params![c, contato])?;
            }
            self.avisar(tipo_do_aviso, &texto, camp, Some(contato))
        };
        match forma {
            ia::FormaDaInterpretacao::Parar => parar(&motivo).map(|_| None),
            ia::FormaDaInterpretacao::TentarDeNovo => {
                let n = self.tentar_de_novo_depois(id, camp, contato, &format!("o aviso «{aviso}» ({motivo})"), tipo_do_aviso, agora)?;
                Ok(Some(n))
            }
            ia::FormaDaInterpretacao::Pular => {
                let de_mensagem = tipo == "mensagem" && passo.is_some() && camp.is_some();
                match camp {
                    Some(c) if de_mensagem || crate::mutante::ativo("M-FL-16") => {
                        // M-FL-16, mutante: o pular que vale também fora do passo de mensagem (no convite)
                        // o caminho do passo pulado (D129 (cq)): nada sai, a ação «pulada» com o motivo, fora do limite do
                        // dia, e a pessoa segue para o passo seguinte no prazo dele
                        self.db.execute("UPDATE acoes SET estado = ?1, erro = ?2 WHERE id = ?3", params![ESTADO_PULADA, format!("o aviso «{aviso}»: {motivo}"), id])?;
                        self.avancar(c, contato, tipo, agora).map(|_| None)
                    }
                    _ => parar(&format!("{motivo} (a IA mandou pular este passo, e pular só cabe no passo de mensagem da sequência)")).map(|_| None),
                }
            }
            ia::FormaDaInterpretacao::DeuCerto => {
                if crate::mutante::ativo("M-FL-14") {
                    // mutante: «DEU CERTO» marca a ação como feita pela palavra da IA
                    self.db.execute("UPDATE acoes SET estado = 'feita', feita_em = ?1 WHERE id = ?2", params![tempo::iso(agora), id])?;
                    if let (Some(c), Some(_)) = (camp, passo) {
                        self.avancar(c, contato, tipo, agora)?;
                    }
                    return Ok(None);
                }
                if crate::mutante::ativo("M-FL-15") {
                    return Ok(None); // mutante: «DEU CERTO» deixa a ação na fila (sairia de novo)
                }
                if !TIPOS_COM_CONFERENCIA_DO_DEU_CERTO.contains(&tipo) {
                    return parar(&format!("{motivo} (a IA leu que deu certo, e o sistema não tem como conferir esta ação na página antes de contar como feita)")).map(|_| None);
                }
                // a ação espera a prova, sem sair de novo; a pessoa fica parada nesse passo até a prova vir
                self.db.execute("UPDATE acoes SET estado = ?1, erro = ?2 WHERE id = ?3",
                                params![ESTADO_ESPERANDO_PROVA, format!("{FRASE_ESPERANDO_PROVA} O aviso: «{aviso}». A IA leu: {motivo}"), id])?;
                if let Some(c) = camp {
                    self.db.execute("UPDATE membros SET estado = 'pausado' WHERE campanha = ?1 AND contato = ?2 AND estado = 'ativo'", params![c, contato])?;
                }
                Ok(None)
            }
        }
    }

    /// (db), a prova do «DEU CERTO» na mensagem: a mensagem nossa lida na conversa, com o mesmo texto da ação que espera a
    /// prova (e, se a lida tem o nome de um anexo, o mesmo nome; a ação com anexo só casa com mensagem lida com anexo ou
    /// imagem), pelo caminho do acerto da mensagem sem confirmação de envio (`acertar_envio_com_anexo`): a mensagem fica
    /// guardada ligada à ação, a pessoa volta de «pausado» e segue pelo caminho do envio confirmado; nada se envia. Devolve se
    /// acertou.
    pub(crate) fn acertar_dado_por_certo(&self, contato: i64, conversa: &str, m: &crate::acesso::MensagemLida, hora_msg: &str, agora: &Hora) -> R<bool> {
        if m.do_contato || crate::mutante::ativo("M-FL-21") {
            return Ok(false); // M-FL-21, mutante: a prova na conversa não é procurada
        }
        let candidatas: Vec<(i64, Option<i64>, String, String, Option<String>, String, Option<i64>, String, Option<String>)> = {
            let mut st = self.db.prepare(
                "SELECT id, campanha, tipo, texto, anexo, ficha, passo, origem, editada_por FROM acoes
                 WHERE contato = ?1 AND estado = ?2 AND tipo IN ('mensagem', 'resposta', 'classificada') ORDER BY id DESC")?;
            let v = st
                .query_map(params![contato, ESTADO_ESPERANDO_PROVA], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?, r.get(6)?, r.get(7)?, r.get(8)?)))?
                .collect::<Result<Vec<_>, _>>()?;
            v
        };
        let com_anexo = m.anexo.is_some() || m.imagem;
        let alvo = candidatas.into_iter().find(|c| {
            mesmo_texto(&c.3, &m.texto) && m.anexo.as_ref().map(|n| c.4.as_deref() == Some(n.as_str())).unwrap_or(true) && (c.4.is_none() || com_anexo)
        });
        let Some((id, camp, tipo, texto, anexo, ficha, passo, origem, editada)) = alvo else { return Ok(false) };
        self.db.execute(
            // ordem prospeccao-desenho-cortes-e-funcao@1, passo 6: o momento em que o sistema viu a mensagem
            "INSERT OR IGNORE INTO mensagens (urn, conversa, contato, autor, texto, anexo, hora, origem, acao, editada_por, vista_em) VALUES (?1, ?2, ?3, 'eu', ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
            params![m.urn, conversa, contato, m.texto, m.anexo, hora_msg, origem, id, editada, tempo::iso(&self.agora())],
        )?;
        if let Some(c) = camp {
            self.db.execute("UPDATE membros SET estado = 'ativo' WHERE campanha = ?1 AND contato = ?2 AND estado = 'pausado'", params![c, contato])?;
        }
        self.registrar(TIPO_DEU_CERTO_CONFERIDO, camp, Some(contato), json!({"acao": id, "tipo": tipo, "pela": "a conversa lida", "conversa": conversa, "urn": m.urn}))?;
        self.db.execute("UPDATE acoes SET erro = NULL WHERE id = ?1", params![id])?;
        self.resultado_do_envio(Ok(crate::acesso::Recibo { urn: Some(m.urn.clone()), conversa: Some(conversa.to_string()) }),
                                id, camp, contato, &tipo, &texto, anexo.as_deref(), &ficha, passo, agora)?;
        Ok(true)
    }

    /// Há convite que espera a prova do «DEU CERTO» (a lista de convites pendentes se lê também por ele).
    pub(crate) fn convites_esperando_prova(&self) -> R<i64> {
        Ok(self.db.query_row("SELECT COUNT(*) FROM acoes WHERE tipo = 'convite' AND estado = ?1", params![ESTADO_ESPERANDO_PROVA], |r| r.get(0))?)
    }

    /// (db), a prova do «DEU CERTO» no convite: a lista de convites pendentes lida depois da tentativa. A pessoa está na
    /// lista: o convite saiu, e a ação passa a «feita» pelo caminho do envio confirmado (a pessoa volta de «pausado»); nada se
    /// envia. A pessoa não está na lista: a prova não veio, e a ação fica com a pessoa, com o motivo. Devolve quantas.
    pub(crate) fn conferir_convites_dados_por_certos(&self, pendentes: &[String], agora: &Hora) -> R<i64> {
        if crate::mutante::ativo("M-FL-22") {
            return Ok(0); // mutante: a lista de convites pendentes não confere o «DEU CERTO»
        }
        let pendentes: Vec<String> = pendentes.iter().map(|p| crate::acesso::decodificar_chave(p)).collect();
        let lista: Vec<(i64, Option<i64>, i64, String, String, String, Option<i64>, String)> = {
            let mut st = self.db.prepare(
                "SELECT a.id, a.campanha, a.contato, a.texto, a.ficha, c.chave, a.passo, COALESCE(a.erro, '') FROM acoes a JOIN contatos c ON c.id = a.contato
                 WHERE a.tipo = 'convite' AND a.estado = ?1 ORDER BY a.id")?;
            let v = st.query_map(params![ESTADO_ESPERANDO_PROVA], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?, r.get(6)?, r.get(7)?)))?
                .collect::<Result<Vec<_>, _>>()?;
            v
        };
        let mut n = 0;
        for (id, camp, contato, texto, ficha, chave, passo, erro) in lista {
            if pendentes.contains(&chave) {
                if let Some(c) = camp {
                    self.db.execute("UPDATE membros SET estado = 'ativo' WHERE campanha = ?1 AND contato = ?2 AND estado = 'pausado'", params![c, contato])?;
                }
                self.registrar(TIPO_DEU_CERTO_CONFERIDO, camp, Some(contato), json!({"acao": id, "tipo": "convite", "pela": "a lista de convites pendentes"}))?;
                self.db.execute("UPDATE acoes SET erro = NULL WHERE id = ?1", params![id])?;
                self.resultado_do_envio(Ok(crate::acesso::Recibo { urn: None, conversa: None }), id, camp, contato, "convite", &texto, None, &ficha, passo, agora)?;
            } else {
                let nome = self.nome_ou_endereco(contato)?;
                let frase = format!("O convite a {nome} não foi conferido: a IA leu no aviso da página que ele saiu, mas a pessoa não está na lista de convites pendentes. Nada foi enviado de novo. {erro}");
                self.db.execute("UPDATE acoes SET estado = 'humano', erro = ?1 WHERE id = ?2", params![frase, id])?;
                self.registrar(TIPO_DEU_CERTO_SEM_PROVA, camp, Some(contato), json!({"acao": id, "tipo": "convite", "pela": "a lista de convites pendentes"}))?;
                self.avisar(AVISO_NAO_RECONHECIDO, &frase, camp, Some(contato))?;
            }
            n += 1;
        }
        Ok(n)
    }

    /// O limite de caracteres da nota do convite que a página disse, guardado por conta (campo
    /// `limite-nota@<conta>`; a conta é a do campo `conta`). Lido por `limite_da_nota_guardado`.
    pub fn guardar_limite_da_nota(&self, limite: u32) -> R<()> {
        self.definir(&format!("limite-nota@{}", self.conta()), &limite.to_string())
    }

    pub fn limite_da_nota_guardado(&self) -> R<Option<u32>> {
        Ok(self.cfg(&format!("limite-nota@{}", self.conta()))?.and_then(|v| v.parse().ok()))
    }

    /// D118 (décimo nono acréscimo (br)): o grau lido no perfil fica guardado no contato; grau não lido (`None`) não apaga
    /// o guardado nem inventa outro.
    pub(crate) fn guardar_grau_do_perfil(&self, contato: i64, grau: Option<u8>) -> R<()> {
        if crate::mutante::ativo("M-JCV-01") {
            return Ok(()); // mutante: o grau lido no perfil não fica guardado (a forma de antes)
        }
        match grau {
            Some(g) => {
                self.db.execute("UPDATE contatos SET grau = ?1 WHERE id = ?2", params![g as i64, contato])?;
            }
            None if crate::mutante::ativo("M-JCV-02") => {
                self.db.execute("UPDATE contatos SET grau = NULL WHERE id = ?1", params![contato])?; // mutante: o não lido apaga
            }
            None if crate::mutante::ativo("M-JCV-03") => {
                self.db.execute("UPDATE contatos SET grau = 1 WHERE id = ?1", params![contato])?; // mutante: o não lido vira 1º grau
            }
            None => {}
        }
        Ok(())
    }

    /// D118 (décimo nono acréscimo (bs)): ao abrir o banco, quem parou em «erro» porque o convite falhou no perfil de quem
    /// já é conexão (a última ação da pessoa na campanha é um convite «falhou» com a recusa do menu «Mais» sem o item de
    /// convidar, a da extensão até a 0.17.3) volta ao passo do convite, ativo, uma vez: quem esta limpeza já devolveu
    /// não volta de novo, e quem já respondeu ou já cumpriu o objetivo não volta. Quem está em «erro» por outro motivo não
    /// é tocado. O registro ganha uma linha que diz quantas pessoas; sem ninguém a devolver, nada muda e nada se registra.
    pub fn devolver_parados_por_ja_conexao(&self) -> R<()> {
        if crate::mutante::ativo("M-JCV-10") {
            return Ok(()); // mutante: a abertura não devolve ninguém (o código de antes)
        }
        let ja: std::collections::BTreeSet<(i64, i64)> = if crate::mutante::ativo("M-JCV-12") {
            Default::default() // mutante: devolve de novo a cada abertura
        } else {
            let mut st = self.db.prepare("SELECT detalhe FROM registro WHERE tipo = ?1")?;
            let v = st.query_map(params![TIPO_PARADOS_DEVOLVIDOS], |r| r.get::<_, String>(0))?.collect::<Result<Vec<_>, _>>()?;
            v.iter()
                .filter_map(|d| serde_json::from_str::<Value>(d).ok())
                .flat_map(|d| d["membros"].as_array().cloned().unwrap_or_default())
                .filter_map(|x| Some((x[0].as_i64()?, x[1].as_i64()?)))
                .collect()
        };
        let sem_resposta = if crate::mutante::ativo("M-JCV-11") { "1" } else { "m.respondeu_em IS NULL AND m.cumpriu_em IS NULL" };
        let pelo_motivo = if crate::mutante::ativo("M-JCV-13") { "1" } else { "instr(a.erro, ?1) = 1" };
        let parados: Vec<(i64, i64, i64)> = {
            let mut st = self.db.prepare(&format!(
                "SELECT m.campanha, m.contato, a.id FROM membros m JOIN acoes a
                   ON a.id = (SELECT MAX(x.id) FROM acoes x WHERE x.campanha = m.campanha AND x.contato = m.contato)
                 WHERE m.estado = 'erro' AND {sem_resposta} AND a.tipo = 'convite' AND a.estado = 'falhou' AND {pelo_motivo}
                 ORDER BY m.campanha, m.contato"
            ))?;
            let v = if pelo_motivo.contains("?1") {
                st.query_map(params![RECUSA_DO_MENU_SEM_CONVIDAR], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?.collect::<Result<Vec<_>, _>>()?
            } else {
                st.query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?.collect::<Result<Vec<_>, _>>()?
            };
            v.into_iter().filter(|(c, k, _)| !ja.contains(&(*c, *k))).collect()
        };
        if parados.is_empty() {
            return Ok(());
        }
        for (c, k, _) in &parados {
            self.db.execute("UPDATE membros SET estado = 'ativo' WHERE campanha = ?1 AND contato = ?2 AND estado = 'erro'", params![c, k])?;
        }
        let membros: Vec<Value> = parados.iter().map(|(c, k, _)| json!([c, k])).collect();
        let acoes: Vec<i64> = parados.iter().map(|x| x.2).collect();
        self.registrar(
            TIPO_PARADOS_DEVOLVIDOS,
            None,
            None,
            json!({"quantas": parados.len(), "membros": membros, "acoes": acoes, "por": "abertura do banco",
                   "motivo": "o convite tinha falhado no perfil de quem já é conexão (o menu «Mais» sem «Convidar»); a pessoa voltou ao passo do convite"}),
        )
    }

    /// D129, vigésimo nono acréscimo (da): ao abrir o banco (`Motor::abrir`, depois de `devolver_parados_por_ja_conexao`), quem
    /// está em «erro» por falha de ligação antiga volta à fila, uma vez: a pessoa em «erro» cuja última ação de passo na
    /// campanha está «falhou» com o erro começando por `Rede(` (a falha de ligação de antes desta ordem), sem mensagem dela
    /// depois dessa ação e sem objetivo cumprido. A ação falhada fica «descartada» com o motivo (o erro de antes fica junto),
    /// a pessoa volta a «ativo» no mesmo passo, e a montagem de sempre monta o passo de novo. Quem esta volta já devolveu não
    /// volta de novo; quem está em «erro» por outro motivo não é tocado. Uma linha no registro diz quantas pessoas; sem
    /// ninguém, nada muda e nada se registra.
    pub fn devolver_parados_por_ligacao(&self) -> R<()> {
        if crate::mutante::ativo("M-FL-30") {
            return Ok(()); // mutante: a abertura não devolve ninguém (o código de antes)
        }
        let ja: std::collections::BTreeSet<(i64, i64)> = if crate::mutante::ativo("M-FL-31") {
            Default::default() // mutante: devolve de novo a cada abertura
        } else {
            let mut st = self.db.prepare("SELECT detalhe FROM registro WHERE tipo = ?1")?;
            let v = st.query_map(params![TIPO_PARADOS_POR_LIGACAO_DEVOLVIDOS], |r| r.get::<_, String>(0))?.collect::<Result<Vec<_>, _>>()?;
            v.iter()
                .filter_map(|d| serde_json::from_str::<Value>(d).ok())
                .flat_map(|d| d["membros"].as_array().cloned().unwrap_or_default())
                .filter_map(|x| Some((x[0].as_i64()?, x[1].as_i64()?)))
                .collect()
        };
        let pelo_motivo = if crate::mutante::ativo("M-FL-33") { "1" } else { "instr(COALESCE(a.erro, ''), ?1) = 1" }; // M-FL-33, mutante: qualquer «erro»
        type Parado = (i64, i64, i64, String, Option<String>, String);
        let candidatos: Vec<Parado> = {
            let mut st = self.db.prepare(&format!(
                "SELECT m.campanha, m.contato, a.id, a.criada_em, m.respondeu_em, COALESCE(a.erro, '') FROM membros m JOIN acoes a
                   ON a.id = (SELECT MAX(x.id) FROM acoes x WHERE x.campanha = m.campanha AND x.contato = m.contato AND x.passo IS NOT NULL)
                 WHERE m.estado = 'erro' AND m.cumpriu_em IS NULL AND a.estado = 'falhou' AND {pelo_motivo} AND ?1 = ?1
                 ORDER BY m.campanha, m.contato"
            ))?;
            let v = st.query_map(params![ERRO_DE_LIGACAO], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?)))?.collect::<Result<Vec<_>, _>>()?;
            v
        };
        let mut parados: Vec<(i64, i64, i64, String)> = vec![];
        for (c, k, id, criada_em, respondeu_em, erro) in candidatos {
            if ja.contains(&(c, k)) {
                continue;
            }
            // sem mensagem dela depois da ação (a hora que não se lê conta como depois: quem segura mais não devolve)
            if !crate::mutante::ativo("M-FL-32") {
                let Ok(criada) = tempo::ler(&criada_em) else { continue };
                let depois = |h: &str| tempo::ler(h).map(|h| h >= criada).unwrap_or(true);
                if respondeu_em.as_deref().map(depois).unwrap_or(false) {
                    continue;
                }
                let horas: Vec<String> = {
                    let mut st = self.db.prepare(
                        "SELECT hora FROM mensagens WHERE autor = 'contato' AND (contato = ?1 OR conversa = (SELECT conversa_id FROM contatos WHERE id = ?1))")?;
                    let v = st.query_map(params![k], |r| r.get::<_, String>(0))?.collect::<Result<Vec<_>, _>>()?;
                    v
                };
                if horas.iter().any(|h| depois(h)) {
                    continue;
                }
            }
            parados.push((c, k, id, erro));
        }
        if parados.is_empty() {
            return Ok(());
        }
        for (c, k, id, erro) in &parados {
            self.db.execute("UPDATE acoes SET estado = 'descartada', erro = ?1 WHERE id = ?2",
                            params![format!("{MOTIVO_DA_VOLTA_DA_LIGACAO} (antes: {erro})"), id])?;
            self.db.execute("UPDATE membros SET estado = 'ativo' WHERE campanha = ?1 AND contato = ?2 AND estado = 'erro'", params![c, k])?;
        }
        let membros: Vec<Value> = parados.iter().map(|(c, k, _, _)| json!([c, k])).collect();
        let acoes: Vec<i64> = parados.iter().map(|x| x.2).collect();
        self.registrar(
            TIPO_PARADOS_POR_LIGACAO_DEVOLVIDOS,
            None,
            None,
            json!({"quantas": parados.len(), "membros": membros, "acoes": acoes, "por": "abertura do banco", "motivo": MOTIVO_DA_VOLTA_DA_LIGACAO}),
        )
    }

    /// O convite desta campanha foi pulado para a pessoa porque ela já era conexão (D94; o pulo não desfeito).
    pub(crate) fn convite_foi_pulado(&self, camp: i64, contato: i64) -> R<bool> {
        Ok(self
            .db
            .query_row("SELECT convite_pulado_em IS NOT NULL FROM membros WHERE campanha = ?1 AND contato = ?2", params![camp, contato], |r| r.get::<_, bool>(0))
            .optional()?
            .unwrap_or(false))
    }

    /// O contato já é conexão pelo grau guardado (junção 12, passo 2; D94 (a)).
    pub fn ja_e_conexao(&self, contato: i64) -> R<bool> {
        let g: Option<i64> = self.db.query_row("SELECT grau FROM contatos WHERE id = ?1", params![contato], |r| r.get(0)).optional()?.flatten();
        Ok(g == Some(1))
    }

    /// O convite pulado de quem já é conexão (junção 12, passo 2; D94 (b) a (e)): o grau fica guardado; a pessoa conta como
    /// quem aceitou neste momento (a espera «depois do aceite» conta daqui) e anda para o próximo passo (só com o convite,
    /// conclui); o registro diz que o convite foi pulado, por quê, como o sistema soube e a hora.
    pub(crate) fn pular_convite_de_conexao(&self, camp: i64, contato: i64, pelo: &str, agora: &Hora) -> R<()> {
        self.db.execute("UPDATE contatos SET grau = 1 WHERE id = ?1", params![contato])?;
        self.pular_convite(camp, contato, "convite_pulado_em", "já era conexão", pelo, agora)
    }

    /// D128, vigésimo sexto acréscimo (co): o convite pulado porque a pessoa já respondeu na conversa, pelo mesmo caminho do
    /// convite pulado de quem já é conexão (D94): nada de nota escrita, nada de pedido à IA, nada na fila nem no limite do
    /// dia; a pessoa conta como quem aceitou neste momento e anda para o próximo passo; o registro diz o motivo («a pessoa
    /// já respondeu na conversa»). O grau do contato não muda (responder não prova conexão), e a hora fica numa coluna
    /// própria (`convite_pulado_resposta_em`), para a tela não dizer «já era conexão».
    pub(crate) fn pular_convite_por_resposta(&self, camp: i64, contato: i64, agora: &Hora) -> R<()> {
        let motivo = if crate::mutante::ativo("M-JR-04") { "já era conexão" } else { MOTIVO_JA_RESPONDEU };
        self.pular_convite(camp, contato, "convite_pulado_resposta_em", motivo, "a conversa", agora)
    }

    /// O caminho do convite pulado (D94 (b) a (e)): a hora na coluna do motivo, a pessoa como quem aceitou agora, o passo
    /// seguinte e a linha «convite-pulado» com o motivo, como o sistema soube, o passo e a hora.
    fn pular_convite(&self, camp: i64, contato: i64, coluna: &str, motivo: &str, pelo: &str, agora: &Hora) -> R<()> {
        let hora = tempo::iso(agora);
        let sem_aceite = crate::mutante::ativo("M-J12-08") || (coluna == "convite_pulado_resposta_em" && crate::mutante::ativo("M-JR-05"));
        if sem_aceite {
            // mutante: o convite pulado, mas a pessoa não conta como quem aceitou
            self.db.execute(&format!("UPDATE membros SET {coluna} = ?1 WHERE campanha = ?2 AND contato = ?3"), params![hora, camp, contato])?;
        } else {
            self.db.execute(&format!("UPDATE membros SET aceite_em = COALESCE(aceite_em, ?1), {coluna} = ?1 WHERE campanha = ?2 AND contato = ?3"), params![hora, camp, contato])?;
        }
        let etapa: i64 = self.db.query_row("SELECT etapa FROM membros WHERE campanha = ?1 AND contato = ?2", params![camp, contato], |r| r.get(0))?;
        self.avancar(camp, contato, "convite-pulado", agora)?;
        self.registrar("convite-pulado", Some(camp), Some(contato), json!({"motivo": motivo, "pelo": pelo, "passo": etapa + 1, "hora": hora}))
    }

    /// Passo 5 da ordem prospeccao-erros-e-modelo-da-ia@1: o contato é o perfil da própria conta entrada no LinkedIn? Só
    /// quando o motor sabe a conta (a guardada pela pergunta de conta, `perceber_conta`, que roda antes de cada ação que não
    /// é visita); a conta e a chave do contato estão na mesma forma (a chave do perfil).
    pub fn e_a_propria_conta(&self, chave: &str) -> bool {
        let conta = self.conta();
        let conta = conta.trim();
        !conta.is_empty() && conta == chave.trim()
    }

    /// O convite ao perfil da própria conta: a ação fica «pulada», como a de quem já era conexão, com o motivo em frase
    /// simples; nada sai no canal, não conta no limite do dia, e a pessoa para na campanha («encerrado»: mandar mensagem a
    /// si mesmo não faz sentido). O registro diz o convite pulado, o motivo e como o sistema soube.
    fn pular_convite_da_propria_conta(&self, id: i64, camp: Option<i64>, contato: i64, agora: &Hora) -> R<Value> {
        self.db.execute("UPDATE acoes SET estado = ?1, erro = ?2 WHERE id = ?3", params![ESTADO_PULADA, MOTIVO_PROPRIA_CONTA, id])?;
        if let Some(c) = camp {
            self.db.execute("UPDATE membros SET estado = 'encerrado' WHERE campanha = ?1 AND contato = ?2 AND estado IN ('ativo', 'pausado', 'adiado')", params![c, contato])?;
        }
        self.registrar("convite-pulado", camp, Some(contato), json!({"motivo": MOTIVO_PROPRIA_CONTA, "pelo": "a conta entrada no LinkedIn", "acao": id, "hora": tempo::iso(agora)}))?;
        Ok(json!({"feito": false, "acao": id, "tipo": "convite", "pulado": true, "motivo": MOTIVO_PROPRIA_CONTA}))
    }

    /// O fato do convite pulado que vai no pedido de escrita dos passos seguintes (vigésimo terceiro acréscimo (ci)): o de
    /// quem já era conexão ou, D128 (co), o de quem já respondeu na conversa. `None`: o convite não foi pulado.
    pub(crate) fn fato_do_convite_pulado(&self, camp: i64, contato: i64) -> R<Option<&'static str>> {
        if self.convite_foi_pulado(camp, contato)? {
            return Ok(Some(FATO_DO_CONVITE_PULADO));
        }
        let por_resposta: bool = self
            .db
            .query_row("SELECT convite_pulado_resposta_em IS NOT NULL FROM membros WHERE campanha = ?1 AND contato = ?2", params![camp, contato], |r| r.get(0))
            .optional()?
            .unwrap_or(false);
        Ok(if por_resposta && !crate::mutante::ativo("M-JR-03") { Some(FATO_DO_CONVITE_PULADO_POR_RESPOSTA) } else { None })
    }

    /// O convite pulado desfeito (correção da junção 12, passo 2; quarto acréscimo (ag)): só para quem teve o convite pulado
    /// (`convite_pulado_em`) e está num passo depois dele. A ação recusada sai da fila, sem contar como falha, dizendo por
    /// quê; o grau guardado se apaga (o sistema não sabe mais o grau); o aceite que o pulo deu se desfaz; a pessoa volta ao
    /// passo do convite, pronta já, e o convite entra na fila na montagem seguinte, como para quem não é conexão. O
    /// registro diz o motivo, o grau apagado, o passo para onde ela voltou e a hora. Devolve se desfez.
    pub(crate) fn desfazer_pulo_do_convite(&self, camp: i64, contato: i64, acao: i64, agora: &Hora) -> R<bool> {
        let (etapa, pulado): (i64, Option<String>) = self.db.query_row(
            "SELECT etapa, convite_pulado_em FROM membros WHERE campanha = ?1 AND contato = ?2", params![camp, contato], |r| Ok((r.get(0)?, r.get(1)?)))?;
        if pulado.is_none() {
            return Ok(false);
        }
        let passos = self.passos(camp)?;
        let fim = (etapa.max(0) as usize).min(passos.len());
        let Some(passo_do_convite) = passos[..fim].iter().rposition(|p| p.tipo == "convite") else { return Ok(false) };
        let hora = tempo::iso(agora);
        let nome = self.nome_ou_endereco(contato)?;
        let frase = format!("Não saiu: o LinkedIn recusou porque {nome} não é conexão. O convite tinha sido pulado pelo grau guardado, que estava desatualizado; o sistema desfez o pulo, apagou o grau guardado e voltou a pessoa ao passo do convite.");
        self.db.execute("UPDATE acoes SET estado = 'descartada', erro = ?1 WHERE id = ?2", params![frase, acao])?;
        if !crate::mutante::ativo("M-J12C-04") {
            self.db.execute("UPDATE contatos SET grau = NULL WHERE id = ?1", params![contato])?;
        }
        self.db.execute(
            "UPDATE membros SET etapa = ?1, estado = CASE WHEN estado IN ('ativo', 'erro') THEN 'ativo' ELSE estado END, aceite_em = NULL,
             convite_pulado_em = NULL, pulo_desfeito_em = ?2, pronto_em = ?2 WHERE campanha = ?3 AND contato = ?4",
            params![passo_do_convite as i64, hora, camp, contato],
        )?;
        self.registrar("convite-pulado-desfeito", Some(camp), Some(contato), json!({
            "motivo": "a página recusou o passo seguinte: a pessoa não é conexão (o grau guardado estava desatualizado)",
            "grau_apagado": !crate::mutante::ativo("M-J12C-04"), "passo": passo_do_convite + 1, "acao": acao, "hora": hora}))?;
        Ok(true)
    }

    /// Depois que o passo saiu, o contato anda para o próximo.
    /// Vigésimo segundo acréscimo (cd), D123 e D124: a mensagem com anexo que saiu, mas a extensão de antes da 0.17.5 a deu
    /// por falha, porque procurava o nome do arquivo na mensagem nova e a imagem enviada aparece sem nome (a recusa «sem
    /// confirmação de envio na página … ou sem o anexo «<nome>» na mensagem nova»). Vista depois na conversa lida (nossa,
    /// com o mesmo texto da ação e com anexo; com o nome, o mesmo nome), a ação passa a «feita» com o identificador da
    /// mensagem como recibo, a pessoa sai do «erro» e segue como se o envio tivesse sido confirmado, com a linha
    /// `envio-confirmado-na-conversa` (qual ação e qual pessoa); nada se envia de novo. A ação que falhou por outro motivo, ou
    /// cuja mensagem não aparece na conversa lida, fica como está. A mensagem lida fica guardada ligada à ação, com a hora
    /// da página. Devolve se acertou (a mensagem já foi guardada). Uma vez só: a mensagem guardada não é lida como nova de
    /// novo, e a ação «feita» não é mais candidata.
    pub(crate) fn acertar_envio_com_anexo(&self, contato: i64, conversa: &str, m: &crate::acesso::MensagemLida, hora_msg: &str, agora: &Hora) -> R<bool> {
        let com_anexo = m.anexo.is_some() || m.imagem || crate::mutante::ativo("M-AI-03");
        if m.do_contato || !com_anexo || crate::mutante::ativo("M-AI-01") {
            return Ok(false);
        }
        let por_essa_recusa = if crate::mutante::ativo("M-AI-05") { "1 = 1" } else { "instr(erro, ?2) = 1" };
        let candidatas: Vec<(i64, Option<i64>, String, String, Option<String>, String, Option<i64>, String, Option<String>, String)> = {
            let mut st = self.db.prepare(&format!(
                "SELECT id, campanha, tipo, texto, anexo, ficha, passo, origem, editada_por, COALESCE(erro, '') FROM acoes
                 WHERE contato = ?1 AND estado = 'falhou' AND anexo IS NOT NULL AND ({por_essa_recusa} OR ?2 = '') ORDER BY id DESC"))?;
            let v = st
                .query_map(params![contato, RECUSA_SEM_CONFIRMACAO], |r| {
                    Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?, r.get(6)?, r.get(7)?, r.get(8)?, r.get(9)?))
                })?
                .collect::<Result<Vec<_>, _>>()?;
            v
        };
        let alvo = candidatas.into_iter().find(|c| {
            (mesmo_texto(&c.3, &m.texto) || crate::mutante::ativo("M-AI-02")) && m.anexo.as_ref().map(|n| c.4.as_deref() == Some(n.as_str())).unwrap_or(true)
        });
        let Some((id, camp, tipo, texto, anexo, ficha, passo, origem, editada, erro_antes)) = alvo else { return Ok(false) };
        // a mensagem lida, ligada à ação, com a hora da página (o resultado do envio não a guarda de novo)
        self.db.execute(
            // ordem prospeccao-desenho-cortes-e-funcao@1, passo 6: o momento em que o sistema viu a mensagem
            "INSERT OR IGNORE INTO mensagens (urn, conversa, contato, autor, texto, anexo, hora, origem, acao, editada_por, vista_em) VALUES (?1, ?2, ?3, 'eu', ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
            params![m.urn, conversa, contato, m.texto, m.anexo, hora_msg, origem, id, editada, tempo::iso(&self.agora())],
        )?;
        if crate::mutante::ativo("M-AI-06") {
            // mutante: a ação volta à fila (sairia de novo), em vez de dar por feita
            self.db.execute("UPDATE acoes SET estado = 'pendente', erro = NULL WHERE id = ?1", params![id])?;
            if let Some(c) = camp {
                self.db.execute("UPDATE membros SET estado = 'ativo' WHERE campanha = ?1 AND contato = ?2 AND estado = 'erro'", params![c, contato])?;
            }
            return Ok(true);
        }
        // a pessoa sai do «erro» (o passo seguinte anda pelo caminho do envio confirmado)
        if let (Some(c), false) = (camp, crate::mutante::ativo("M-AI-04")) {
            self.db.execute("UPDATE membros SET estado = 'ativo' WHERE campanha = ?1 AND contato = ?2 AND estado = 'erro'", params![c, contato])?;
        }
        if !crate::mutante::ativo("M-AI-07") {
            let pessoa = self.nome_do_contato(contato)?;
            self.registrar("envio-confirmado-na-conversa", camp, Some(contato),
                           json!({"acao": id, "pessoa": pessoa, "conversa": conversa, "urn": m.urn, "antes": erro_antes, "motivo": "a mensagem com anexo dada por falha foi lida na conversa"}))?;
        }
        self.db.execute("UPDATE acoes SET erro = NULL WHERE id = ?1", params![id])?;
        self.resultado_do_envio(Ok(crate::acesso::Recibo { urn: Some(m.urn.clone()), conversa: Some(conversa.to_string()) }),
                                id, camp, contato, &tipo, &texto, anexo.as_deref(), &ficha, passo, agora)?;
        Ok(true)
    }

    /// D126, vigésimo quarto acréscimo (cl): ao abrir o banco (`Motor::abrir`, depois de `desfazer_respostas_antigas`), a
    /// ação de mensagem com anexo que ficou «falhou» pela recusa da confirmação (`RECUSA_SEM_CONFIRMACAO`) e cuja mensagem JÁ
    /// ESTÁ guardada passa a «feita» com o identificador da mensagem como recibo. A mensagem guardada que casa: nossa
    /// (`autor = 'eu'`), sem ação ligada, com o mesmo texto da ação (`mesmo_texto`), na conversa daquela pessoa (a mensagem
    /// é dela, ou a conversa está ligada a ela), com hora legível igual ou posterior à criação da ação e, se guardou o nome
    /// de um anexo, o mesmo nome; entre várias, a mais nova. A mensagem fica ligada à ação (com a origem e a edição dela), a
    /// pessoa que estiver em «erro» sai dele e segue pelo caminho do envio confirmado (`resultado_do_envio`: a ação «feita»,
    /// o recibo, a linha `envio`, o passo seguinte), e o registro ganha UMA linha `envios-com-anexo-acertados` que diz
    /// quantas ações e quais. Nada se envia. Uma vez só: a ação «feita» e a mensagem ligada não são mais candidatas. A
    /// ação que falhou por outro motivo, ou sem mensagem guardada que case, fica como está. O acerto na leitura
    /// (`acertar_envio_com_anexo`) continua para a mensagem ainda não guardada.
    pub fn acertar_envios_com_anexo_guardados(&self) -> R<()> {
        if crate::mutante::ativo("M-CX-10") {
            return Ok(()); // mutante: a abertura não acerta (o código de antes)
        }
        let por_essa_recusa = if crate::mutante::ativo("M-CX-11") { "1 = 1" } else { "instr(COALESCE(erro, ''), ?1) = 1" };
        let estados = if crate::mutante::ativo("M-CX-17") { "('falhou', 'feita')" } else { "('falhou')" };
        type Candidata = (i64, Option<i64>, i64, String, String, Option<String>, String, Option<i64>, String, Option<String>, String, String);
        let candidatas: Vec<Candidata> = {
            let mut st = self.db.prepare(&format!(
                "SELECT id, campanha, contato, tipo, texto, anexo, ficha, passo, origem, editada_por, criada_em, COALESCE(erro, '') FROM acoes
                 WHERE estado IN {estados} AND anexo IS NOT NULL AND ({por_essa_recusa} OR ?1 = '') ORDER BY id"))?;
            let v = st
                .query_map(params![RECUSA_SEM_CONFIRMACAO], |r| {
                    Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?, r.get(6)?, r.get(7)?, r.get(8)?, r.get(9)?, r.get(10)?, r.get(11)?))
                })?
                .collect::<Result<Vec<_>, _>>()?;
            v
        };
        let agora = self.agora();
        let mut feitas: Vec<(i64, i64, String, String)> = vec![];
        for (id, camp, contato, tipo, texto, anexo, ficha, passo, origem, editada, criada_em, erro_antes) in candidatas {
            let Ok(criada) = tempo::ler(&criada_em) else { continue };
            let sem_acao = if crate::mutante::ativo("M-CX-18") {
                "1 = 1"
            } else if crate::mutante::ativo("M-CX-17") {
                "(acao IS NULL OR acao = ?2)"
            } else {
                "acao IS NULL"
            };
            let guardadas: Vec<(String, String, String, Option<String>, String)> = {
                let mut st = self.db.prepare(&format!(
                    "SELECT urn, conversa, texto, anexo, hora FROM mensagens
                     WHERE autor = 'eu' AND {sem_acao} AND ?2 = ?2
                       AND (contato = ?1 OR conversa IN (SELECT id FROM conversas WHERE contato = ?1) OR conversa = (SELECT conversa_id FROM contatos WHERE id = ?1))
                     ORDER BY {} DESC, rowid DESC",
                    crate::banco::ordem_da_conversa()
                ))?;
                let v = st.query_map(params![contato, id], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)))?.collect::<Result<Vec<_>, _>>()?;
                v
            };
            let achada = guardadas.into_iter().find(|(_, _, t, a, h)| {
                (mesmo_texto(&texto, t) || crate::mutante::ativo("M-CX-12"))
                    && a.as_ref().map(|n| anexo.as_deref() == Some(n.as_str())).unwrap_or(true)
                    && (crate::mutante::ativo("M-CX-19") || tempo::ler(h).map(|h| h >= criada).unwrap_or(false))
            });
            let Some((urn, conversa, _, _, _)) = achada else { continue };
            if !crate::mutante::ativo("M-CX-13") {
                self.db.execute("UPDATE mensagens SET acao = ?1, origem = ?2, editada_por = ?3 WHERE urn = ?4", params![id, origem, editada, urn])?;
            }
            if let (Some(c), false) = (camp, crate::mutante::ativo("M-CX-14")) {
                self.db.execute("UPDATE membros SET estado = 'ativo' WHERE campanha = ?1 AND contato = ?2 AND estado = 'erro'", params![c, contato])?;
            }
            if !crate::mutante::ativo("M-CX-17") {
                // mutante M-CX-17: o erro fica e a ação continua candidata (acerta de novo a cada abertura)
                self.db.execute("UPDATE acoes SET erro = NULL WHERE id = ?1", params![id])?;
            }
            self.resultado_do_envio(Ok(crate::acesso::Recibo { urn: Some(urn.clone()), conversa: Some(conversa) }),
                                    id, camp, contato, &tipo, &texto, anexo.as_deref(), &ficha, passo, &agora)?;
            feitas.push((id, contato, urn, erro_antes));
        }
        if feitas.is_empty() || crate::mutante::ativo("M-CX-15") {
            return Ok(());
        }
        self.registrar(
            TIPO_ENVIOS_COM_ANEXO_ACERTADOS,
            None,
            None,
            json!({"quantas": feitas.len(), "acoes": feitas.iter().map(|x| x.0).collect::<Vec<_>>(), "contatos": feitas.iter().map(|x| x.1).collect::<Vec<_>>(),
                   "mensagens": feitas.iter().map(|x| x.2.clone()).collect::<Vec<_>>(), "antes": feitas.iter().map(|x| x.3.clone()).collect::<Vec<_>>(),
                   "por": "abertura do banco",
                   "motivo": "a mensagem com anexo dada por falha (sem confirmação de envio na página) já estava guardada na conversa: a ação ficou «feita», sem enviar de novo"}),
        )
    }

    fn avancar(&self, camp: i64, contato: i64, tipo: &str, agora: &Hora) -> R<()> {
        let passos = self.passos(camp)?;
        let etapa: i64 = self.db.query_row("SELECT etapa FROM membros WHERE campanha = ?1 AND contato = ?2", params![camp, contato], |r| r.get(0))?;
        let nova = etapa + 1;
        let hora = tempo::iso(agora);
        // junção 11, passo 2 (achado A-J10-2; segundo acréscimo (v)): quem recebeu o convite e ainda não aceitou não conclui,
        // mesmo quando o convite é o último passo: continua ativo, esperando o aceite, até aceitar (então conclui) ou até o
        // prazo de quem não aceita (`processar_sem_aceite`)
        let sem_aceite_ainda: bool = (tipo == "convite" || self.db.query_row("SELECT convite_em IS NOT NULL FROM membros WHERE campanha = ?1 AND contato = ?2", params![camp, contato], |r| r.get(0))?)
            && self.db.query_row("SELECT aceite_em IS NULL FROM membros WHERE campanha = ?1 AND contato = ?2", params![camp, contato], |r| r.get(0))?;
        let acabou = nova as usize >= passos.len();
        let estado = if acabou && (!sem_aceite_ainda || crate::mutante::ativo("M-J11-03")) { "concluido" } else { "ativo" };
        let pronto = passos.get(nova as usize).map(|p| tempo::iso(&(*agora + chrono::Duration::days(p.dias))));
        self.db.execute(
            "UPDATE membros SET etapa = ?1, estado = CASE WHEN estado = 'ativo' THEN ?2 ELSE estado END, pronto_em = ?3, ultima_em = ?4 WHERE campanha = ?5 AND contato = ?6",
            params![nova, estado, pronto, hora, camp, contato],
        )?;
        if tipo == "convite" {
            self.db.execute("UPDATE membros SET convite_em = ?1 WHERE campanha = ?2 AND contato = ?3", params![hora, camp, contato])?;
        }
        Ok(())
    }

    /// O que a IA fez sozinha (item 52): as respostas que saíram sem «ok».
    pub fn feito_pela_ia_sozinha(&self) -> R<Vec<Value>> {
        let mut st = self.db.prepare(
            "SELECT a.id, a.conversa, c.nome, a.texto, a.feita_em FROM acoes a JOIN contatos c ON c.id = a.contato
             WHERE a.tipo = 'resposta' AND a.estado = 'feita' ORDER BY a.id",
        )?;
        let v = st
            .query_map([], |r| {
                Ok(json!({"acao": r.get::<_, i64>(0)?, "conversa": r.get::<_, Option<String>>(1)?, "contato": r.get::<_, String>(2)?,
                          "texto": r.get::<_, String>(3)?, "hora": r.get::<_, Option<String>>(4)?}))
            })?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(if crate::mutante::ativo("M-C52-02") { v.into_iter().rev().take(1).collect() } else { v })
    }

    /// Ações pendentes fora da fila do dia (sugestões, mensagens fora de campanha e mensagens em nome de
    /// campanha para quem não é membro dela), cada uma com a ficha.
    pub fn esperando_ok_avulsas(&self) -> R<Vec<Value>> {
        let mut st = self.db.prepare(
            "SELECT a.id, a.tipo, c.chave, a.texto, a.anexo, a.ficha, a.campanha, a.contato FROM acoes a JOIN contatos c ON c.id = a.contato
             WHERE a.estado = 'pendente' AND a.tipo IN ('sugestao', 'mensagem', 'convite', 'convite-agenda') ORDER BY a.id",
        )?;
        let v = st
            .query_map([], |r| {
                Ok((json!({"acao": r.get::<_, i64>(0)?, "tipo": r.get::<_, String>(1)?, "para": r.get::<_, String>(2)?,
                          "texto": r.get::<_, String>(3)?, "anexo": r.get::<_, Option<String>>(4)?, "ficha": r.get::<_, String>(5)?}),
                    r.get::<_, Option<i64>>(6)?, r.get::<_, i64>(7)?, r.get::<_, String>(1)?))
            })?
            .collect::<Result<Vec<_>, _>>()?;
        drop(st);
        let mut out = Vec::new();
        for (j, camp, contato, tipo) in v {
            if self.avulsa(camp, contato, &tipo)? {
                out.push(j);
            }
        }
        Ok(out)
    }

    /// Já se confirmou que o contato não respondeu desde `desde`? Só com uma leitura de respostas que deu
    /// certo depois disso e sem conversa dele com novidade que não se conseguiu abrir.
    pub fn sem_resposta_confirmada(&self, contato: i64, desde: Option<&str>) -> R<bool> {
        let Some(ok) = self.cfg("leitura-ok-em")? else { return Ok(false) };
        if let Some(d) = desde {
            if tempo::ler(&ok)? < tempo::ler(d)? {
                return Ok(false);
            }
        }
        let pendente: i64 = self.db.query_row(
            "SELECT (SELECT COUNT(*) FROM conversas WHERE pendente_leitura = 1 AND (contato = ?1 OR id = (SELECT conversa_id FROM contatos WHERE id = ?1)))
                  + (SELECT COUNT(*) FROM itens_pendentes WHERE contato = ?1 OR contato IS NULL)",
            params![contato],
            |r| r.get(0),
        )?;
        Ok(pendente == 0)
    }
}

/// A frase da fila para a mensagem que espera o «ok» por ter sido escrita ou mudada por comando em campanha de envio
/// direto (D96 (e)). `mudou` traz «texto», «destinatario» e «anexo».
pub fn frase_do_por_comando(forma: &str, mudou: &[String]) -> String {
    if forma == "escrita" {
        return "Escrita por comando: um agente escreveu esta mensagem. Em campanha de envio direto, a mensagem escrita por comando espera o seu «ok».".to_string();
    }
    let nomes: Vec<&str> = mudou.iter().map(|m| match m.as_str() {
        "texto" => "o texto",
        "destinatario" => "o destinatário",
        "anexo" => "o anexo",
        _ => "a mensagem",
    }).collect();
    let lista = match nomes.len() {
        0 => "a mensagem".to_string(),
        1 => nomes[0].to_string(),
        n => format!("{} e {}", nomes[..n - 1].join(", "), nomes[n - 1]),
    };
    format!("Mudada por comando: um agente trocou {lista}. Em campanha de envio direto, a mensagem mudada por comando espera o seu «ok».")
}

pub fn origem_da_mensagem(m: &Motor, urn: &str) -> R<Option<String>> {
    Ok(m.db.query_row("SELECT origem FROM mensagens WHERE urn = ?1", params![urn], |r| r.get(0)).optional()?)
}

pub use ia::Tipo as TipoIa;

/// A chave do perfil quando não há conversa conhecida (a caixa de escrever da primeira mensagem).
fn chave_do_alvo(chave: &str) -> String {
    chave.to_string()
}

/// O motivo, em frase simples, do envio parado porque o anexo saiu da lista (junção 10, passo 6).
pub fn frase_do_anexo_tirado(nome: &str) -> String {
    format!("anexo tirado: o arquivo «{nome}» saiu da lista de anexos, e esta mensagem não sai com ele. Escolha outro arquivo ou nenhum.")
}

/// D129, vigésimo nono acréscimo (cz): quantas tentativas seguidas que não saíram (pela falha de ligação, ou porque a IA
/// leu o aviso e mandou tentar de novo depois) a ação tem antes de ficar com a pessoa, e quantos minutos a tentativa seguinte
/// espera. Com 10 minutos entre elas, a 6ª tentativa cai uma hora depois da primeira: o Chrome fechado por pouco tempo não
/// para nada, e a ligação que não volta numa hora fica com a pessoa.
pub const TENTATIVAS_SEGUIDAS: i64 = 6;
pub const MINUTOS_ENTRE_TENTATIVAS: i64 = 10;
/// (cz): o tipo do aviso da ação que a falha de ligação passou à pessoa.
pub const AVISO_DA_LIGACAO: &str = "ligacao";
/// (db): o tipo do aviso da ação cujo aviso a IA leu e passou à pessoa (fora da recusa com o texto da página, que fica no
/// aviso de antes, «recusa-da-pagina»).
pub const AVISO_NAO_RECONHECIDO: &str = "aviso-nao-reconhecido";
/// (db): a origem do aviso, nos fatos do pedido da interpretação.
pub const ORIGEM_DA_PAGINA: &str = "texto que a página mostrou";
pub const ORIGEM_DO_SISTEMA: &str = "frase do próprio sistema: o que ele não achou na página";
/// (db): a linha do registro de cada interpretação (o aviso, a origem, a forma e o motivo).
pub const TIPO_AVISO_INTERPRETADO: &str = "aviso-interpretado";
/// (db): o estado da ação que a IA leu como feita e que espera a prova da conferência; nada sai de novo.
pub const ESTADO_ESPERANDO_PROVA: &str = "esperando-prova";
pub const FRASE_ESPERANDO_PROVA: &str = "A IA leu no aviso que esta ação deu certo; o sistema espera a prova na página para contar como feita, sem enviar de novo.";
/// (db): os tipos de ação em que o «DEU CERTO» tem conferência pronta: a mensagem (a conversa lida) e o convite (a lista
/// de convites pendentes). Nos outros, fica com a pessoa.
pub const TIPOS_COM_CONFERENCIA_DO_DEU_CERTO: [&str; 4] = ["mensagem", "resposta", "classificada", "convite"];
/// (db): as linhas do registro da prova que veio e da que não veio.
pub const TIPO_DEU_CERTO_CONFERIDO: &str = "deu-certo-conferido";
pub const TIPO_DEU_CERTO_SEM_PROVA: &str = "deu-certo-sem-prova";
/// (db): a resposta da interpretação sem nenhuma das quatro formas ganha uma tentativa nova; persistindo, sem IA em uso, ou
/// com a IA falhando, vale «PARAR E AVISAR A PESSOA», com estes motivos.
pub const TENTATIVAS_DA_INTERPRETACAO_SEM_FORMA: usize = 1;
pub const MOTIVO_DO_AVISO_SEM_FORMA: &str = "a IA não respondeu numa das quatro formas";
pub const MOTIVO_SEM_IA_PARA_O_AVISO: &str = "não há IA em uso para ler o aviso";
pub const MOTIVO_IA_FALHOU_NO_AVISO: &str = "a IA falhou ao ler o aviso";
/// (da): a linha do registro de quem a abertura do banco devolveu à fila depois da falha de ligação antiga.
pub const TIPO_PARADOS_POR_LIGACAO_DEVOLVIDOS: &str = "parados-por-ligacao-devolvidos";
/// (da): o motivo da ação descartada e da linha do registro da volta.
pub const MOTIVO_DA_VOLTA_DA_LIGACAO: &str = "a ação tinha falhado por falha de ligação (a ponte da extensão, o Chrome ou a rede), e a pessoa tinha ficado em «erro»; a ação foi descartada e a pessoa voltou à fila no mesmo passo";
/// (da): o começo do erro gravado da ação que falhou por falha de ligação (`format!("{f:?}")` de `Falha::Rede`).
pub const ERRO_DE_LIGACAO: &str = "Rede(";

/// D128, vigésimo sexto acréscimo (cp): a linha do registro e o motivo da ação de passo barrada que teve a tentativa nova.
pub const TIPO_PASSO_BARRADO_DE_NOVO: &str = "passo-barrado-de-novo";
/// D129 (cq): o estado da ação do passo que a revisão mandou pular (nada sai; não conta no limite do dia).
pub const ESTADO_PULADA: &str = "pulada";

/// Passo 5 da ordem prospeccao-erros-e-modelo-da-ia@1: o motivo do convite pulado ao perfil da própria conta.
pub const MOTIVO_PROPRIA_CONTA: &str = "é o perfil da sua própria conta no LinkedIn";
/// D129 (cq): o tipo do aviso da ação que a revisão passou para a pessoa.
pub const AVISO_DA_REVISAO: &str = "revisao";
pub const ERRO_PASSO_BARRADO_DE_NOVO: &str = "as regras ou a conferência mudaram: o passo foi montado de novo";

/// D128, vigésimo sexto acréscimo (co): o motivo do convite pulado porque a pessoa já respondeu, no registro.
pub const MOTIVO_JA_RESPONDEU: &str = "a pessoa já respondeu na conversa";

/// D128 (co): o fato que vai no pedido de escrita dos passos seguintes ao convite pulado porque a pessoa já respondeu
/// (`campanha.convite_pulado`, como o de quem já era conexão).
pub const FATO_DO_CONVITE_PULADO_POR_RESPOSTA: &str = "O convite de conexão desta campanha não foi enviado a esta pessoa porque ela já tinha respondido na conversa: não houve convite nem aceite. O texto não agradece nem cita aceite de convite.";

/// D128, vigésimo sexto acréscimo (cn): quantas vezes o texto escrito pela IA e barrado pela conferência volta a quem
/// escreve, para ser escrito de novo, antes de ficar com a pessoa.
pub const REESCRITAS_DO_BARRADO: usize = 2;

/// D128 (cn): a frase do programa que vai no pedido de escrita da reescrita (`campanha.reescrita`), ao lado do texto
/// barrado e do motivo, que vão como dado em `conteudo.reescrita`.
pub const FRASE_DA_REESCRITA: &str = "A conferência barrou o texto anterior escrito para esta pessoa: o texto barrado e o motivo estão em «conteudo.reescrita». Escreva o texto de novo, sem o que a conferência barrou, seguindo todas as regras da pessoa e a instrução do passo.";

/// D125, vigésimo terceiro acréscimo (ci): o fato que vai no pedido de escrita dos passos seguintes ao convite pulado
/// (`campanha.convite_pulado`).
pub const FATO_DO_CONVITE_PULADO: &str = "O convite de conexão desta campanha não foi enviado a esta pessoa porque ela já era conexão de 1º grau: não houve convite nem aceite. O texto não agradece nem cita aceite de convite.";
