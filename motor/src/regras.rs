//! O conserto pela IA e o contato de teste (itens 86 e 87; D73, D74, D81, D82; junção 5).
//!
//! Cada campo da página que o acesso acha por uma regra (o nome e o cargo do dono do perfil, a hora das mensagens, o
//! controle de convidar, o campo de escrever) tem a regra do programa e, quando a instalação aprende, a regra em uso e
//! a anterior, com a data (item 86). Quando o acesso não acha o campo pela regra que tem, devolve «não achei» com o
//! nome do campo; o motor para só aquela ação e pede à IA para achar o campo no retrato da página (o retrato vai no
//! conteúdo do pedido: é dado da página, nunca ordem). O achado só vale se passar no teste próprio do campo, que o
//! acesso faz. Leitura: o achado aceito vale na hora e fica marcado como achado pela IA. Envio: nada sai com regra
//! nova antes de a pessoa aprovar na tela (o que mudou, o achado e um exemplo); com contato de teste indicado, a regra
//! de mensagem se testa nele antes, e o «ok» só vale depois de um teste confirmado (D82, P37). Achado reprovado: para
//! só aquela ação e avisa, com «indicar o campo» e «tentar de novo» (D82, P35). Regra da atualização do programa: vale
//! na hora para leitura; para envio, só depois da aprovação na tela (D82, P36).
//!
//! O contato de teste (item 87): indicado pela pessoa, marcado, nunca entra em campanha, salvo a campanha de teste
//! só com ele (D81); a mensagem de teste é o texto fixo, que diz que é teste. Na campanha de teste as mensagens saem
//! como são (D84 (e), pela nota do gerente).

use crate::acesso::{Destino, Falha};
use crate::erro::{erro, Erro, R};
use crate::ia::{Pedido, Resposta, Tipo};
use crate::motor::{Chamador, Motor};
use crate::tempo;
use rusqlite::{params, OptionalExtension};
use serde_json::{json, Value};

/// Os campos que têm regra: (campo, «leitura» ou «envio», o que é).
pub const CAMPOS: [(&str, &str, &str); 5] = [
    ("perfil.nome", "leitura", "o nome do dono do perfil, no topo da página do perfil"),
    ("perfil.cargo", "leitura", "o cargo do dono do perfil, no topo da página do perfil"),
    ("conversa.hora", "leitura", "a hora de cada mensagem recebida, na página da conversa"),
    ("perfil.convidar", "envio", "o controle de convidar o dono do perfil para se conectar"),
    ("conversa.escrever", "envio", "o campo de escrever a mensagem, na página da conversa"),
];

/// A mensagem de teste (item 87): fixa, diz que é teste, e aparece para a pessoa quando ela indica o contato.
pub const TEXTO_DE_TESTE: &str = "Mensagem de teste do sistema de prospecção: pode ignorar. Ela só confere que o envio funciona.";

/// O começo do motivo de «não achei» que nomeia o campo: «campo «perfil.nome»: …».
pub fn falha_de_campo(campo: &str, detalhe: &str) -> Falha {
    Falha::NaoAchei(format!("campo «{campo}»: {detalhe}"))
}

/// O campo nomeado num «não achei», se há.
pub fn campo_da_falha(f: &Falha) -> Option<String> {
    let Falha::NaoAchei(m) = f else { return None };
    let resto = m.strip_prefix("campo «")?;
    let (c, _) = resto.split_once('»')?;
    CAMPOS.iter().any(|x| x.0 == c).then(|| c.to_string())
}

fn tipo_do_campo(campo: &str) -> &'static str {
    CAMPOS.iter().find(|x| x.0 == campo).map(|x| x.1).unwrap_or("leitura")
}

// ---------------------------------------------------------------- ordem prospeccao-erros-e-modelo-da-ia@1
// O motivo da última tentativa de achar uma parte, guardado na pendência (`conserto-pendente@<campo>`, campo `motivo`), e a
// frase simples que a tela mostra para cada um (passo 3). Sem motivo guardado (pendência de antes desta versão), vale
// `MOTIVO_NAO_ACHADA`.
/// A resposta da IA não está na forma que o acesso lê (`tag` ou `tag[atributo=valor]`).
pub const MOTIVO_FORMA: &str = "forma";
/// O lugar que a IA indicou não existe na página.
pub const MOTIVO_NAO_ACHA: &str = "nao-acha";
/// O que a IA indicou está na página, mas é de outra pessoa (fora do topo do dono do perfil).
pub const MOTIVO_FORA_DO_DONO: &str = "fora-do-dono";
/// O que a IA indicou está na página, mas não é esta parte (não é uma hora, não é a caixa de escrever).
pub const MOTIVO_OUTRA_PARTE: &str = "outra-parte";
/// A IA está desligada.
pub const MOTIVO_IA_DESLIGADA: &str = "ia-desligada";
/// A página não pôde ser lida (o pedaço da página não veio, ou o acesso não testou).
pub const MOTIVO_PAGINA: &str = "pagina";
/// A parte não foi achada na página (a regra do sistema não a achou; nenhuma tentativa da IA disse outra coisa).
pub const MOTIVO_NAO_ACHADA: &str = "nao-achada";

/// A frase que a pessoa lê para cada motivo (passo 3). A frase do idioma acompanha só os motivos em que a parte não foi
/// achada na página (`MOTIVO_NAO_ACHA` e `MOTIVO_NAO_ACHADA`); com outro motivo conhecido, não. Mutante M-EM-IDIOMA: a
/// frase do idioma em todo motivo, como a tela fazia.
pub fn frase_do_motivo(motivo: &str) -> String {
    let (frase, idioma) = match motivo {
        MOTIVO_FORMA => ("A IA respondeu fora da forma que o sistema lê.", false),
        MOTIVO_NAO_ACHA => ("O lugar que a IA indicou não existe na página.", true),
        MOTIVO_FORA_DO_DONO => ("O que a IA indicou é de outra pessoa da página, não do dono do perfil.", false),
        MOTIVO_OUTRA_PARTE => ("O que a IA indicou na página é outra coisa, não esta parte.", false),
        MOTIVO_IA_DESLIGADA => ("A IA está desligada: ligue a IA e tente de novo.", false),
        MOTIVO_PAGINA => ("A página não pôde ser lida agora: confira o acesso ao LinkedIn e tente de novo mais tarde.", false),
        _ => ("O sistema não achou esta parte na página.", true),
    };
    if idioma || crate::mutante::ativo("M-EM-IDIOMA") {
        crate::acesso::com_o_idioma(frase)
    } else {
        frase.to_string()
    }
}

/// O motivo, em código, do que o teste da parte devolveu (`motivo` do teste do acesso, o de ensaio e o da extensão).
fn motivo_do_teste(texto: &str) -> &'static str {
    if texto.contains("forma tag") {
        MOTIVO_FORMA
    } else if texto.contains("não acha nada") {
        MOTIVO_NAO_ACHA
    } else if texto.contains("dono do perfil") {
        MOTIVO_FORA_DO_DONO
    } else if texto.contains("não testou") {
        MOTIVO_PAGINA
    } else {
        MOTIVO_OUTRA_PARTE
    }
}

/// O texto do teste quando a resposta da IA não está na forma (o mesmo motivo que a extensão devolve).
const TEXTO_FORA_DA_FORMA: &str = "a regra não está na forma tag ou tag[atributo=valor]";

/// Passo 4: tira da resposta da IA o que não é a regra quando isso é mecânico e sem risco: os espaços e as linhas em volta,
/// a cerca de código (três crases, com ou sem o nome da linguagem), as crases e as aspas em volta da resposta inteira, e as
/// aspas em volta do valor do atributo (a forma lê o valor sem elas). Nada se inventa: o que sobra vai ao teste como está.
/// Mutante M-EM-LIMPEZA: só os espaços em volta, como antes.
pub fn limpar_resposta_da_regra(resposta: &str) -> String {
    let mut r = resposta.trim().to_string();
    if crate::mutante::ativo("M-EM-LIMPEZA") {
        return r;
    }
    // a cerca de código: «```css\nh1[x=y]\n```» (a primeira linha da cerca pode trazer o nome da linguagem)
    if r.starts_with("```") && r.ends_with("```") && r.len() >= 6 {
        let dentro = &r[3..r.len() - 3];
        let dentro = match dentro.split_once('\n') {
            Some((primeira, resto)) if !primeira.contains('[') && !primeira.trim().is_empty() && !resto.trim().is_empty() => resto,
            _ => dentro,
        };
        r = dentro.trim().to_string();
    }
    // as crases e as aspas em volta da resposta inteira (um par de cada vez, enquanto houver)
    loop {
        let pares = [('`', '`'), ('"', '"'), ('\'', '\''), ('“', '”'), ('«', '»')];
        let Some((a, b)) = pares.iter().find(|(a, b)| r.chars().count() >= 2 && r.starts_with(*a) && r.ends_with(*b)) else { break };
        r = r[a.len_utf8()..r.len() - b.len_utf8()].trim().to_string();
    }
    // as aspas em volta do valor do atributo: «tag[atributo="valor"]» ou «tag[atributo='valor']» vira «tag[atributo=valor]»
    if let (Some(i), true) = (r.find('['), r.ends_with(']')) {
        let dentro = &r[i + 1..r.len() - 1];
        if let Some((k, v)) = dentro.split_once('=') {
            let v = v.trim();
            let sem = ['"', '\''].iter().find(|q| v.chars().count() >= 2 && v.starts_with(**q) && v.ends_with(**q)).map(|q| &v[q.len_utf8()..v.len() - q.len_utf8()]);
            if let Some(sem) = sem {
                if !sem.contains(['"', '\'', ']']) {
                    r = format!("{}[{}={}]", &r[..i], k.trim(), sem);
                }
            }
        }
    }
    r
}

/// A regra está na forma que o acesso lê? A mesma leitura de `lerRegra` da extensão (`extensao/pagina.js`): a tag em
/// minúsculas, de letra e depois letras, algarismos ou hífen; sem «[», só a tag; com «[», o nome do atributo de letra,
/// «_» ou «:» e depois letras, algarismos, «_», «:», «.» ou «-», e o valor depois de «=», se houver.
pub fn regra_na_forma(regra: &str) -> bool {
    let r = regra.trim();
    let (tag, resto) = match r.find('[') {
        Some(i) => (r[..i].trim().to_lowercase(), Some(&r[i + 1..])),
        None => (r.to_lowercase(), None),
    };
    let mut cs = tag.chars();
    if !cs.next().map(|c| c.is_ascii_lowercase()).unwrap_or(false) || !cs.all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-') {
        return false;
    }
    let Some(resto) = resto else { return true };
    let dentro = resto.trim_end_matches(']');
    let attr = dentro.split_once('=').map(|x| x.0).unwrap_or(dentro).trim();
    let mut a = attr.chars();
    a.next().map(|c| c.is_ascii_alphabetic() || c == '_' || c == ':').unwrap_or(false) && a.all(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | ':' | '.' | '-'))
}

/// Uma ação espera por esta parte da página? A que parou nela (com a pessoa, `humano`, e o motivo «campo «<campo>»: …») ou
/// a de envio que espera a aprovação da regra nova dela, de pessoa não arquivada, em campanha não arquivada, de que a pessoa
/// ainda faz parte (não «fora», não «encerrado»); a ação sem campanha conta enquanto a pessoa não for arquivada.
const ACOES_QUE_ESPERAM_A_PARTE: &str = "SELECT a.id, a.campanha, a.contato FROM acoes a JOIN contatos c ON c.id = a.contato
     WHERE ((a.estado = 'humano' AND a.erro LIKE ?1) OR (a.estado = 'pendente' AND a.erro LIKE ?2))
       AND c.arquivado_em IS NULL
       AND (a.campanha IS NULL OR (EXISTS (SELECT 1 FROM campanhas k WHERE k.id = a.campanha AND k.arquivada_em IS NULL)
            AND EXISTS (SELECT 1 FROM membros m WHERE m.campanha = a.campanha AND m.contato = a.contato AND m.estado NOT IN ('fora', 'encerrado'))))
     ORDER BY a.id";

/// O sinal do fecho da pendência e do aviso dela (o que o sistema vê no estado de agora).
pub const SINAL_SEM_ACAO_ESPERANDO: &str = "nenhuma ação espera mais por essa parte da página";

impl Motor {
    fn regra_guardada(&self, campo: &str) -> R<Value> {
        Ok(self.cfg(&format!("regra@{campo}"))?.and_then(|t| serde_json::from_str(&t).ok()).unwrap_or(json!({"em_uso": null, "anterior": null, "esperando": null})))
    }

    fn gravar_regra(&self, campo: &str, v: &Value) -> R<()> {
        self.definir(&format!("regra@{campo}"), &v.to_string())?;
        self.passar_regras()
    }

    /// As regras em uso, entregues ao acesso: `{campo: regra}` (sem regra aprendida, o acesso usa a do programa).
    pub fn regras_em_uso(&self) -> R<Value> {
        let mut out = json!({});
        for (c, _, _) in CAMPOS {
            if let Some(r) = self.regra_guardada(c)?["em_uso"]["regra"].as_str() {
                out[c] = json!(r);
            }
        }
        Ok(out)
    }

    /// Entrega ao acesso as regras em uso (no começo de cada rotina e a cada mudança).
    pub fn passar_regras(&self) -> R<()> {
        let r = self.regras_em_uso()?;
        let _ = self.acesso.usar_regras(&r);
        Ok(())
    }

    /// A lista das regras de cada campo que a tela mostra: a em uso, a anterior (com a data) e a que espera aprovação.
    pub fn regras_aprendidas(&self) -> R<Vec<Value>> {
        let mut out = vec![];
        for (c, t, o_que) in CAMPOS {
            let g = self.regra_guardada(c)?;
            if g["em_uso"].is_null() && g["anterior"].is_null() && g["esperando"].is_null() {
                continue;
            }
            let mut x = json!({"campo": c, "tipo": t, "o_que": o_que, "em_uso": g["em_uso"], "anterior": g["anterior"], "esperando": g["esperando"]});
            if !g["todas"].is_null() {
                x["todas"] = g["todas"].clone();
            }
            out.push(x);
        }
        Ok(out)
    }

    /// Põe uma regra em uso: a de antes vira a anterior; a mais velha sai (só a em uso e a anterior, com a data).
    fn por_em_uso(&self, campo: &str, regra: &str, origem: &str) -> R<()> {
        let mut g = self.regra_guardada(campo)?;
        let antiga = g["em_uso"].clone();
        if crate::mutante::ativo("M-C86-03") {
            // mutante: guarda todas as regras do campo
            let mut todas = g["todas"].as_array().cloned().unwrap_or_default();
            todas.push(antiga.clone());
            g["todas"] = json!(todas);
        }
        g["anterior"] = if antiga.is_null() { json!({"regra": "(a regra do programa)", "data": null, "origem": "programa"}) } else { antiga };
        g["em_uso"] = json!({"regra": regra, "data": tempo::iso(&self.agora()), "origem": origem});
        self.gravar_regra(campo, &g)?;
        self.registrar("regra-em-uso", None, None, json!({"campo": campo, "origem": origem}))
    }

    /// Desfazer: a anterior volta a valer (a de agora vira a anterior).
    pub fn desfazer_regra(&self, campo: &str, quem: Chamador) -> R<()> {
        let mut g = self.regra_guardada(campo)?;
        if g["anterior"].is_null() {
            return erro(format!("o campo {campo} não tem regra anterior para voltar"));
        }
        let (a, b) = (g["em_uso"].clone(), g["anterior"].clone());
        g["em_uso"] = if b["origem"] == "programa" { Value::Null } else { b };
        g["anterior"] = a;
        self.gravar_regra(campo, &g)?;
        self.registrar("regra-desfeita", None, None, json!({"campo": campo, "por": format!("{quem:?}")}))
    }

    /// Passo 2 da ordem prospeccao-erros-e-modelo-da-ia@1: as ações que esperam por esta parte da página (o número, a
    /// campanha e a pessoa de cada uma).
    pub fn acoes_que_esperam_a_parte(&self, campo: &str) -> R<Vec<(i64, Option<i64>, i64)>> {
        let mut st = self.db.prepare(ACOES_QUE_ESPERAM_A_PARTE)?;
        let v = st
            .query_map(params![format!("%campo «{campo}»%"), format!("espera regra: campo «{campo}»%")], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(v)
    }

    /// Passo 2: a pendência de uma parte da página se fecha sozinha quando nenhuma ação espera mais por ela (foi descartada,
    /// pulada ou feita; a pessoa saiu da campanha ou foi arquivada; a campanha foi arquivada ou apagada). A linha
    /// `parte-sem-acao-esperando` do registro diz qual parte e o sinal; o aviso aberto dela se fecha pela lista de fechos
    /// (`fechar_avisos_que_passaram`). Enquanto alguma ação espera, nada muda. Roda ao abrir o banco, no começo das rotinas e
    /// ao montar a tela (os avisos e a seção das regras aprendidas). Devolve quantas fechou. Mutantes: M-EM-FECHO (nenhuma se
    /// fecha sozinha, como antes) e M-EM-FECHO-SEM-OLHAR (fecha sem olhar se alguma ação espera).
    /// A parte de uma conversa (a hora, o campo de escrever) pode não ter ação parada: quem espera é a conversa marcada
    /// para abrir (a leitura das respostas parou nela). Enquanto essa conversa espera, a pendência fica.
    fn conversa_espera_a_parte(&self, campo: &str, pendencia: &str) -> R<bool> {
        if !campo.starts_with("conversa.") {
            return Ok(false);
        }
        let alvo = serde_json::from_str::<Value>(pendencia).ok().and_then(|v| v["alvo"].as_str().map(String::from));
        let Some(alvo) = alvo else { return Ok(false) };
        Ok(self.db.query_row("SELECT 1 FROM conversas WHERE id = ?1 AND pendente_leitura = 1", params![alvo], |_| Ok(())).optional()?.is_some())
    }

    pub fn fechar_partes_sem_acao(&self) -> R<i64> {
        if crate::mutante::ativo("M-EM-FECHO") {
            return Ok(0);
        }
        let mut n = 0;
        for (c, _, _) in CAMPOS {
            let chave = format!("conserto-pendente@{c}");
            let Some(pendencia) = self.cfg(&chave)? else { continue };
            let esperam = if crate::mutante::ativo("M-EM-FECHO-SEM-OLHAR") { vec![] } else { self.acoes_que_esperam_a_parte(c)? };
            if !esperam.is_empty() || (!crate::mutante::ativo("M-EM-FECHO-SEM-OLHAR") && self.conversa_espera_a_parte(c, &pendencia)?) {
                continue;
            }
            self.db.execute("DELETE FROM config WHERE chave = ?1", params![chave])?;
            self.registrar("parte-sem-acao-esperando", None, None, json!({"campo": c, "sinal": SINAL_SEM_ACAO_ESPERANDO}))?;
            n += 1;
        }
        Ok(n)
    }

    /// Passo 3: as partes da página que o sistema não achou e que têm ação esperando, para a tela: a parte, quantas ações
    /// esperam e de quem (a pessoa e a campanha), o motivo da última tentativa (em código) e a frase dele. Antes, fecha as
    /// que não têm mais ação esperando.
    pub fn partes_nao_achadas(&self) -> R<Vec<Value>> {
        self.fechar_partes_sem_acao()?;
        let mut out = vec![];
        for (c, t, o) in CAMPOS {
            let Some(p) = self.cfg(&format!("conserto-pendente@{c}"))? else { continue };
            let p: Value = serde_json::from_str(&p).unwrap_or(json!({}));
            let motivo = p["motivo"].as_str().unwrap_or(MOTIVO_NAO_ACHADA).to_string();
            let mut quem = vec![];
            for (acao, camp, contato) in self.acoes_que_esperam_a_parte(c)? {
                let nome = self.nome_ou_endereco(contato)?;
                let campanha_nome: Option<String> = match camp {
                    Some(k) => self.db.query_row("SELECT nome FROM campanhas WHERE id = ?1", params![k], |r| r.get(0)).optional()?,
                    None => None,
                };
                quem.push(json!({"acao": acao, "contato": contato, "nome": nome, "campanha": camp, "campanha_nome": campanha_nome}));
            }
            out.push(json!({"campo": c, "tipo": t, "o_que": o, "quantas": quem.len(), "quem": quem, "motivo": motivo, "frase": frase_do_motivo(&motivo)}));
        }
        Ok(out)
    }

    /// Passo 3: a frase do motivo da última tentativa de achar a parte (a de «não achada», sem pendência guardada).
    pub fn frase_da_ultima_tentativa(&self, campo: &str) -> R<String> {
        let p: Value = self.cfg(&format!("conserto-pendente@{campo}"))?.and_then(|t| serde_json::from_str(&t).ok()).unwrap_or(json!({}));
        Ok(frase_do_motivo(p["motivo"].as_str().unwrap_or(MOTIVO_NAO_ACHADA)))
    }

    /// Guarda o motivo da última tentativa na pendência que já existe (sem pendência, nada).
    fn guardar_motivo_da_tentativa(&self, campo: &str, motivo: &str) -> R<()> {
        let chave = format!("conserto-pendente@{campo}");
        let Some(t) = self.cfg(&chave)? else { return Ok(()) };
        let mut p: Value = serde_json::from_str(&t).unwrap_or(json!({}));
        p["motivo"] = json!(motivo);
        self.definir(&chave, &p.to_string())
    }

    /// Pede à IA o lugar do campo no retrato da página e passa o achado no teste do campo. Devolve o achado e o valor
    /// lido por ele quando passou; `None` quando não passou (o motivo fica registrado e a pessoa é avisada).
    fn pedir_achado(&self, campo: &str, alvo: &str) -> R<Option<(String, String)>> {
        let Some(ia) = self.ia_em_uso() else {
            self.guardar_motivo_da_tentativa(campo, MOTIVO_IA_DESLIGADA)?;
            return erro("nenhuma IA configurada para achar o campo");
        };
        let retrato = match self.acesso.retrato_para_achar(campo, alvo) {
            Ok(r) => r,
            Err(f) => {
                self.guardar_motivo_da_tentativa(campo, MOTIVO_PAGINA)?;
                return erro(format!("o retrato da página não veio: {f:?}"));
            }
        };
        let o_que = CAMPOS.iter().find(|x| x.0 == campo).map(|x| x.2).unwrap_or("");
        let mut p = Pedido::simples(Tipo::Escrever, "achar-campo");
        p.perfil = json!({"retrato_da_pagina": retrato});
        p.campanha = json!({"achar": campo, "o_que_e": o_que,
                            "como_responder": "devolva só a regra que acha o campo, na forma tag[atributo=valor] (ou só a tag), sem mais nada"});
        let resposta = match ia.pedir(&p)? {
            Resposta::Texto { texto, .. } => texto,
            _ => String::new(),
        };
        // passo 4: o que não é a regra sai antes do teste (mecânico, sem inventar); fora da forma, reprovada sem ir ao acesso
        let regra = limpar_resposta_da_regra(&resposta);
        self.registrar("achado-pedido", None, None, json!({"campo": campo, "alvo": alvo}))?;
        let teste = if !regra.is_empty() && !regra_na_forma(&regra) {
            json!({"passou": false, "motivo": TEXTO_FORA_DA_FORMA})
        } else {
            self.acesso.testar_regra(campo, alvo, &regra).unwrap_or(json!({"passou": false, "motivo": "o acesso não testou"}))
        };
        let passou = teste["passou"] == true || crate::mutante::ativo("M-C86-01");
        if !passou || regra.is_empty() {
            let texto_do_teste = if regra.is_empty() { TEXTO_FORA_DA_FORMA.to_string() } else { teste["motivo"].as_str().unwrap_or("").to_string() };
            let motivo = motivo_do_teste(&texto_do_teste);
            // a resposta da IA, cortada em 200 letras, e o motivo, para dar para saber depois o que ela respondeu
            let cortada: String = resposta.chars().take(200).collect();
            self.registrar("achado-reprovado", None, None, json!({"campo": campo, "alvo": alvo, "motivo": texto_do_teste, "resposta": cortada}))?;
            self.definir(&format!("conserto-pendente@{campo}"), &json!({"alvo": alvo, "motivo": motivo}).to_string())?;
            if !crate::mutante::ativo("M-C86-04b") {
                self.avisar("campo-nao-achado", &crate::acesso::com_o_idioma(&format!("Não achei {o_que} ({campo}) e o achado da IA não passou no teste: essa ação parou. Você pode indicar o campo ou tentar de novo.")), None, None)?;
            }
            return Ok(None);
        }
        Ok(Some((regra, teste["valor"].as_str().unwrap_or("").to_string())))
    }

    /// O conserto de um campo que o acesso não achou. Leitura: o achado que passa vale na hora (devolve `true` para
    /// a leitura se refazer). Envio: o achado fica esperando a aprovação na tela (devolve `false`; a ação espera).
    pub fn consertar_campo(&self, campo: &str, alvo: &str) -> R<bool> {
        if tipo_do_campo(campo) == "envio" && !self.regra_guardada(campo)?["esperando"].is_null() {
            return Ok(false); // já espera a aprovação: não pede de novo
        }
        let Some((regra, exemplo)) = self.pedir_achado(campo, alvo)? else { return Ok(false) };
        let _ = self.db.execute("DELETE FROM config WHERE chave = ?1", params![format!("conserto-pendente@{campo}")]);
        if tipo_do_campo(campo) == "leitura" && crate::mutante::ativo("M-C86-01c") {
            self.esperar_aprovacao(campo, &regra, "ia", &exemplo)?; // mutante: o achado de leitura espera a pessoa
            return Ok(false);
        }
        if tipo_do_campo(campo) == "leitura" || crate::mutante::ativo("M-C86-02") {
            self.por_em_uso(campo, &regra, "ia")?;
            return Ok(true);
        }
        self.esperar_aprovacao(campo, &regra, "ia", &exemplo)?;
        Ok(false)
    }

    fn esperar_aprovacao(&self, campo: &str, regra: &str, origem: &str, exemplo: &str) -> R<()> {
        let mut g = self.regra_guardada(campo)?;
        let em_uso = g["em_uso"]["regra"].as_str().unwrap_or("(a regra do programa)").to_string();
        let teste_no_contato = campo == "conversa.escrever" && self.contato_de_teste()?.is_some();
        g["esperando"] = json!({"regra": regra, "data": tempo::iso(&self.agora()), "origem": origem, "exemplo": exemplo,
                                "o_que_mudou": format!("a regra em uso ({em_uso}) não achou o campo; a nova é {regra}"),
                                "teste": if teste_no_contato { json!("oferecido") } else { Value::Null }});
        self.gravar_regra(campo, &g)?;
        let oferta = if teste_no_contato { " Antes, dá para testar no contato de teste." } else { "" };
        self.avisar("regra-nova", &format!("O sistema achou um jeito novo de achar {campo} e ele espera a sua aprovação na tela.{oferta}"), None, None)?;
        self.registrar("regra-esperando", None, None, json!({"campo": campo, "origem": origem}))
    }

    /// A pessoa aprova a regra nova de um campo de envio, na tela (por comando é recusado). Com contato de teste
    /// indicado, a de mensagem só se aprova depois de um teste confirmado nele.
    pub fn aprovar_regra(&self, campo: &str, quem: Chamador) -> R<()> {
        self.exigir_tela(quem, "aprovar regra nova de envio", "M-C86-02b", None)?;
        let g = self.regra_guardada(campo)?;
        let e = g["esperando"].clone();
        let Some(regra) = e["regra"].as_str() else { return erro(format!("o campo {campo} não tem regra esperando aprovação")) };
        if campo == "conversa.escrever" && self.contato_de_teste()?.is_some() && e["teste"] != "confirmado" && !crate::mutante::ativo("M-C87-04") {
            self.registrar("recusa", None, None, json!({"pedido": "aprovar regra", "campo": campo, "motivo": "sem teste confirmado no contato de teste"}))?;
            return erro("o «ok» da regra nova de mensagem só vale depois de um teste confirmado no contato de teste: repita o teste");
        }
        let origem = e["origem"].as_str().unwrap_or("ia").to_string();
        let regra = regra.to_string();
        let mut g2 = g.clone();
        g2["esperando"] = Value::Null;
        self.definir(&format!("regra@{campo}"), &g2.to_string())?;
        self.por_em_uso(campo, &regra, &origem)?;
        self.db.execute("UPDATE acoes SET erro = NULL WHERE estado = 'pendente' AND erro LIKE ?1", params![format!("espera regra: campo «{campo}»%")])?;
        self.registrar("regra-aprovada", None, None, json!({"campo": campo}))
    }

    /// A pessoa recusa a regra nova: nada sai com ela.
    pub fn recusar_regra(&self, campo: &str, quem: Chamador) -> R<()> {
        let mut g = self.regra_guardada(campo)?;
        g["esperando"] = Value::Null;
        self.gravar_regra(campo, &g)?;
        self.definir(&format!("regra-recusada@{campo}"), &tempo::iso(&self.agora()))?;
        self.db.execute("UPDATE acoes SET estado = 'humano' WHERE estado = 'pendente' AND erro LIKE ?1", params![format!("espera regra: campo «{campo}»%")])?;
        self.registrar("regra-recusada", None, None, json!({"campo": campo, "por": format!("{quem:?}")}))
    }

    /// «Tentar de novo», do aviso do achado reprovado (D82, P35).
    pub fn tentar_de_novo(&self, campo: &str) -> R<bool> {
        if crate::mutante::ativo("M-C86-04c") {
            return Ok(false); // mutante: «tentar de novo» que não tenta
        }
        let alvo = self.cfg(&format!("conserto-pendente@{campo}"))?.and_then(|t| serde_json::from_str::<Value>(&t).ok()).and_then(|v| v["alvo"].as_str().map(String::from))
            .ok_or_else(|| Erro(format!("o campo {campo} não tem conserto pendente")))?;
        let ok = self.consertar_campo(campo, &alvo)?;
        if ok {
            // as ações paradas por este campo voltam a correr, e os membros delas também
            let padrao = format!("%campo «{campo}»%");
            self.db.execute("UPDATE membros SET estado = 'ativo' WHERE estado = 'pausado' AND EXISTS (SELECT 1 FROM acoes a WHERE a.campanha = membros.campanha AND a.contato = membros.contato AND a.estado = 'humano' AND a.erro LIKE ?1)", params![padrao])?;
            self.db.execute("UPDATE acoes SET estado = 'pendente', erro = NULL WHERE estado = 'humano' AND erro LIKE ?1", params![padrao])?;
        }
        Ok(ok)
    }

    /// «Indicar o campo», do mesmo aviso: a regra que a pessoa indica passa pelo mesmo teste.
    pub fn indicar_campo(&self, campo: &str, regra: &str, quem: Chamador) -> R<bool> {
        self.exigir_tela(quem, "indicar o campo", "", None)?;
        let alvo = self.cfg(&format!("conserto-pendente@{campo}"))?.and_then(|t| serde_json::from_str::<Value>(&t).ok()).and_then(|v| v["alvo"].as_str().map(String::from)).unwrap_or_default();
        let t = self.acesso.testar_regra(campo, &alvo, regra).unwrap_or(json!({"passou": false}));
        if t["passou"] != true {
            return Ok(false);
        }
        if tipo_do_campo(campo) == "leitura" {
            self.por_em_uso(campo, regra, "pessoa")?;
        } else {
            self.esperar_aprovacao(campo, regra, "pessoa", t["valor"].as_str().unwrap_or(""))?;
        }
        Ok(true)
    }

    /// A atualização do programa trouxe regras (D82, P36): leitura vale na hora; envio espera a aprovação na tela.
    /// `regras`: `{campo: {"regra": "...", "exemplo": "..."}}`.
    pub fn receber_regras_da_atualizacao(&self, regras: &Value) -> R<()> {
        for (c, x) in regras.as_object().cloned().unwrap_or_default() {
            let Some(regra) = x["regra"].as_str() else { continue };
            if !CAMPOS.iter().any(|y| y.0 == c) {
                continue;
            }
            let leitura = tipo_do_campo(&c) == "leitura";
            if (leitura && !crate::mutante::ativo("M-C86-05b")) || crate::mutante::ativo("M-C86-05") {
                self.por_em_uso(&c, regra, "atualizacao")?;
            } else {
                self.esperar_aprovacao(&c, regra, "atualizacao", x["exemplo"].as_str().unwrap_or(""))?;
            }
        }
        Ok(())
    }

    // ---------------------------------------------------------------- o contato de teste (item 87)

    /// Indica o contato de teste (a pessoa, na tela) e devolve o texto fixo da mensagem de teste para a tela mostrar.
    pub fn indicar_contato_de_teste(&self, contato: i64, quem: Chamador) -> R<Value> {
        self.exigir_tela(quem, "indicar o contato de teste", "", None)?;
        self.nome_do_contato(contato)?;
        self.definir("contato-de-teste", &contato.to_string())?;
        self.registrar("contato-de-teste", None, Some(contato), json!({}))?;
        Ok(json!({"contato": contato, "texto_de_teste": if crate::mutante::ativo("M-C87-01b") { "" } else { TEXTO_DE_TESTE }}))
    }

    /// Deixa de ter contato de teste (junção 9, passo 7; nota do gerente à D89 (g)): a escolha sai; a campanha de teste,
    /// se houver, fica como está (desligue ou apague na tela). O registro guarda o ato.
    /// Junção 11, passo 7 (segundo acréscimo (y)): também por comando (deixar de ter não está entre os atos só da pessoa:
    /// D52, D91, aprovar regra nova); o registro diz quem fez.
    pub fn tirar_contato_de_teste(&self, quem: Chamador) -> R<()> {
        let antes = self.contato_de_teste()?;
        if antes.is_none() {
            return erro("Não há contato de teste escolhido.");
        }
        if crate::mutante::ativo("M-J13-17") && quem == Chamador::Comando {
            return erro("(mutante) deixar de ter contato de teste só na tela");
        }
        self.db.execute("DELETE FROM config WHERE chave = 'contato-de-teste'", [])?;
        self.registrar("contato-de-teste-tirado", None, antes, json!({"por": format!("{quem:?}")}))
    }

    pub fn contato_de_teste(&self) -> R<Option<i64>> {
        Ok(self.cfg("contato-de-teste")?.and_then(|t| t.parse().ok()))
    }

    /// A campanha é a de teste (só com o contato de teste, D81)?
    pub fn campanha_de_teste(&self, campanha: i64) -> R<bool> {
        Ok(self.config_da_campanha(campanha)?["teste"] == true)
    }

    /// Cria a campanha de teste, só com o contato de teste (D81), desligada; quem liga é a pessoa, na tela. As
    /// mensagens dela saem como são (D84 (e)).
    pub fn nova_campanha_de_teste(&self, dados: &Value, quem: Chamador) -> R<i64> {
        self.exigir_tela(quem, "criar a campanha de teste", "", None)?;
        let teste = self.contato_de_teste()?.ok_or_else(|| Erro("indique o contato de teste antes de criar a campanha de teste".into()))?;
        let id = self.nova_campanha(dados, quem)?;
        let mut c = self.config_da_campanha(id)?;
        c["teste"] = json!(true);
        self.gravar_config_da_campanha(id, &c)?;
        self.db.execute("INSERT OR IGNORE INTO membros (campanha, contato, etapa, pronto_em, estado) VALUES (?1, ?2, 0, ?3, 'ativo')",
                        params![id, teste, tempo::iso(&self.agora())])?;
        self.registrar("campanha-de-teste", Some(id), Some(teste), json!({}))?;
        Ok(id)
    }

    /// Por que o contato não entra nesta campanha, se é o contato de teste: ele nunca entra em campanha, salvo a de
    /// teste; e a campanha de teste só aceita ele.
    pub fn motivo_do_contato_de_teste(&self, campanha: i64, contato: i64) -> R<Option<String>> {
        if crate::mutante::ativo("M-C87-01") {
            return Ok(None);
        }
        let e_teste = self.contato_de_teste()? == Some(contato);
        let c_teste = self.campanha_de_teste(campanha).unwrap_or(false);
        if crate::mutante::ativo("M-C87-03") && e_teste {
            return Ok(Some("contato de teste: recusado em toda campanha".into())); // mutante: recusa até a de teste
        }
        Ok(match (e_teste, c_teste) {
            (true, false) => Some("contato de teste: nunca entra em campanha (só na campanha de teste)".into()),
            (false, true) => Some("a campanha de teste é só com o contato de teste".into()),
            _ => None,
        })
    }

    /// Testa a regra nova de mensagem no contato de teste (item 87): manda o texto fixo de teste com a regra nova e
    /// confere que a mensagem aparece na conversa dele. Confirmado, a regra pode ser aprovada; não, oferece repetir.
    pub fn testar_regra_no_contato_de_teste(&self, campo: &str, quem: Chamador) -> R<Value> {
        self.exigir_tela(quem, "testar a regra no contato de teste", "", None)?;
        if campo != "conversa.escrever" {
            return erro("convite não se testa no contato de teste (só se convida quem não é conexão, uma vez): para convite vale o «ok» na tela");
        }
        let teste = self.contato_de_teste()?.ok_or_else(|| Erro("não há contato de teste indicado".into()))?;
        let mut g = self.regra_guardada(campo)?;
        let Some(regra) = g["esperando"]["regra"].as_str().map(String::from) else { return erro("não há regra nova esperando") };
        // usa a regra nova só para este teste
        let mut com_a_nova = self.regras_em_uso()?;
        com_a_nova[campo] = json!(regra);
        let _ = self.acesso.usar_regras(&com_a_nova);
        let chave = self.chave_do_contato(teste)?;
        let conversa: Option<String> = self.db.query_row("SELECT conversa_id FROM contatos WHERE id = ?1", params![teste], |r| r.get(0))?;
        let destino = match &conversa { Some(c) => Destino::Conversa(c.clone()), None => Destino::Pessoa(chave.clone()) };
        let texto = if crate::mutante::ativo("M-C87-02") { "Texto da IA no teste".to_string() } else { TEXTO_DE_TESTE.to_string() };
        let r = self.acesso.enviar_mensagem_conferida(&destino, &chave, &texto, None);
        self.passar_regras()?;
        let confirmado = match &r {
            Ok(rec) => {
                let c = rec.conversa.clone().or(conversa);
                match c {
                    Some(c) => self.acesso.abrir_conversa(&c).map(|ms| ms.iter().any(|m| !m.do_contato && m.texto == texto && rec.urn.as_deref().map(|u| u == m.urn).unwrap_or(true))).unwrap_or(false),
                    None => false,
                }
            }
            Err(_) => false,
        } || crate::mutante::ativo("M-C87-04b");
        g["esperando"]["teste"] = json!(if confirmado { "confirmado" } else { "falhou" });
        self.definir(&format!("regra@{campo}"), &g.to_string())?;
        self.registrar("teste-no-contato", None, Some(teste), json!({"campo": campo, "confirmado": confirmado}))?;
        Ok(json!({"confirmado": confirmado, "repetir": !confirmado}))
    }

    /// O campo tem regra nova esperando a aprovação da pessoa?
    pub fn regra_esperando(&self, campo: &str) -> R<bool> {
        Ok(!self.regra_guardada(campo)?["esperando"].is_null())
    }

    /// Depois da visita: os campos do perfil lidos por regra que a IA achou ficam marcados, com a hora (item 86).
    pub(crate) fn marcar_achados_do_perfil(&self, contato: i64) -> R<()> {
        let mut achados = json!({});
        for c in ["perfil.nome", "perfil.cargo"] {
            let g = self.regra_guardada(c)?;
            if g["em_uso"]["origem"] == "ia" && !crate::mutante::ativo("M-C86-01b") {
                achados[c] = json!(tempo::iso(&self.agora()));
            }
        }
        if achados.as_object().map(|o| o.is_empty()).unwrap_or(true) {
            return Ok(());
        }
        let v: Option<String> = self.db.query_row("SELECT perfil_json FROM contatos WHERE id = ?1", params![contato], |r| r.get(0)).optional()?.flatten();
        let mut pj = v.and_then(|t| serde_json::from_str::<Value>(&t).ok()).unwrap_or(json!({}));
        pj["achados_pela_ia"] = achados;
        self.db.execute("UPDATE contatos SET perfil_json = ?1 WHERE id = ?2", params![pj.to_string(), contato])?;
        Ok(())
    }

    /// O contato está marcado como achado pela IA em algum campo do perfil?
    pub fn achados_do_perfil(&self, contato: i64) -> R<Value> {
        let v: Option<String> = self.db.query_row("SELECT perfil_json FROM contatos WHERE id = ?1", params![contato], |r| r.get(0)).optional()?.flatten();
        Ok(v.and_then(|t| serde_json::from_str::<Value>(&t).ok()).map(|p| p["achados_pela_ia"].clone()).unwrap_or(Value::Null))
    }
}

#[cfg(test)]
mod testes {
    use super::*;

    /// Passo 4 da ordem prospeccao-erros-e-modelo-da-ia@1: o embrulho mecânico sai; o que não é embrulho fica.
    #[test]
    fn limpa_o_embrulho_da_resposta() {
        for (bruta, limpa) in [
            ("span[data-n=2]", "span[data-n=2]"),
            ("```css\nspan[data-n=2]\n```", "span[data-n=2]"),
            ("```\nspan[data-n=2]\n```", "span[data-n=2]"),
            ("```span[data-n=2]```", "span[data-n=2]"),
            ("`span[data-n=2]`", "span[data-n=2]"),
            ("\"span[data-n=2]\"", "span[data-n=2]"),
            ("«span[data-n=2]»", "span[data-n=2]"),
            ("span[data-n='2']", "span[data-n=2]"),
            ("span[data-n=\"2\"]", "span[data-n=2]"),
            ("  h1  \n", "h1"),
            ("Desculpe, não achei.", "Desculpe, não achei."),
            ("span[aria-label=\"Mais ações\"]", "span[aria-label=Mais ações]"),
        ] {
            assert_eq!(limpar_resposta_da_regra(bruta), limpa, "{bruta:?}");
        }
    }

    /// A forma que o acesso lê (a mesma de `lerRegra` da extensão).
    #[test]
    fn le_a_forma_como_a_extensao() {
        for r in ["h1", "span[data-n=2]", "button[aria-label=Conectar]", "p[data-papel]", "my-tag[x:y=1]"] {
            assert!(regra_na_forma(r), "{r}");
        }
        for r in ["", "Desculpe, não achei.", "`span`", "1h", "span[=2]", "span[2x=1]", "```css"] {
            assert!(!regra_na_forma(r), "{r}");
        }
    }

    /// Passo 3: a frase do idioma só nos motivos de parte não achada na página.
    #[test]
    fn idioma_so_na_parte_nao_achada() {
        let idioma = crate::acesso::IDIOMA_PODE_SER_A_CAUSA;
        assert!(frase_do_motivo(MOTIVO_NAO_ACHA).contains(idioma));
        assert!(frase_do_motivo(MOTIVO_NAO_ACHADA).contains(idioma));
        for m in [MOTIVO_FORMA, MOTIVO_FORA_DO_DONO, MOTIVO_OUTRA_PARTE, MOTIVO_IA_DESLIGADA, MOTIVO_PAGINA] {
            assert!(!frase_do_motivo(m).contains(idioma), "{m}");
        }
    }
}
