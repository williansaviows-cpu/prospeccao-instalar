//! Campanha completa (ordem `prospeccao-motor-campanha-completa@1`; decisões D77 a D79; item 85).
//!
//! - O briefing (objetivo, quem a pessoa é e o que oferece, tom de voz, regras só da campanha) mora na
//!   configuração, na chave `briefing@<campanha>` (a mesma que a tela de hoje grava) e vai em todo pedido à
//!   IA feito em nome da campanha, fora do conteúdo (item 85).
//! - A configuração da campanha que não é briefing (tipos de resposta ligados a ações, forma de marcar a
//!   reunião, o que fazer com quem não aceita o convite) mora na coluna `config_json` da campanha.
//! - As perguntas ao operador ainda abertas (P38 a P44) têm a opção conservadora construída como padrão,
//!   trocável pelo campo `opcao-pNN` (só na tela).
//! - Campanha nova, pela tela ou pela função de criar automaticamente, nasce DESLIGADA; ligar é só na tela
//!   (D55) e confere o objetivo (D64) e, quando há convite, a escolha para quem não aceita (P44).

use crate::acesso::AINDA_NAO_DISPONIVEL;
use crate::campanhas::{ler_passos, Passo};
use crate::erro::{erro, Erro, R};
use crate::fila::NovaAcao;
use crate::ia::{Pedido, Resposta, Tipo};
use crate::motor::{Chamador, Motor};
use crate::tempo::{self, Hora};
use rusqlite::{params, OptionalExtension};
use serde_json::{json, Value};

/// Os quatro campos do briefing (item 85, D64), na ordem da tela.
pub const CAMPOS_DO_BRIEFING: [&str; 4] = ["objetivo", "quem", "tom", "regras"];

/// D130 a D132, trigésimo primeiro acréscimo (df): o texto inicial da comunicação geral de quem usa. Vale enquanto a pessoa não grava
/// o seu. Desde a D147 (27/11/2026; ordem prospeccao-textos-padrao@1) é, à letra, o texto 1 de `textos-padrao-aprovados-2026-11-27.md`
/// (caixa do gerente), o que o operador gravou e testou: 15 parágrafos separados por uma linha em branco, que são os dez da D132, as
/// quatro frases da D143 e, no fim, o parágrafo da primeira mensagem da D145. Quem já gravou o seu texto não é mexido.
pub const COMUNICACAO_GERAL_INICIAL: &str = concat!(
    "Escreva como uma pessoa atenta e educada escreveria para esta pessoa, neste momento da conversa.",
    "\n\n",
    "Responda primeiro ao que ela disse ou pediu. Quando ela pedir algo específico, trate exatamente disso antes de qualquer outra coisa.",
    "\n\n",
    "Avance um passo de cada vez: uma pergunta ou um pedido por mensagem.",
    "\n\n",
    "Pedidos e perguntas soam como convite, não como cobrança: a pessoa deve ficar à vontade para dizer não ou propor outra coisa.",
    "\n\n",
    "Diga o que é possível antes do que não é. Quando algo que ela pediu não der, diga com gentileza e ofereça o mais próximo.",
    "\n\n",
    "Fale do ponto de vista dela, do que importa para ela decidir. Não explique como o sistema ou o processo funcionam por dentro.",
    "\n\n",
    "Não presuma: não trate como combinado o que ela ainda não aceitou, nem afirme o que você não sabe.",
    "\n\n",
    "Seja claro: ela deve entender o que está sendo proposto e o que fazer em seguida, lendo uma vez só.",
    "\n\n",
    "Não repita o que já foi dito.",
    "\n\n",
    "Antes de enviar, leia como quem recebe: se soar grosseiro, frio, insistente, confuso ou estranho, reescreva.",
    "\n\n",
    "Cumprimente só na primeira mensagem; na continuação da mesma conversa, vá direto ao assunto.",
    "\n\n",
    "Não diga o que a pessoa já sabe ou acabou de dizer. Se ela escolheu um horário que você ofereceu, só confirme.",
    "\n\n",
    "Com uma opção só, escreva em frase, sem lista. Numa lista de horários do mesmo dia, diga o dia uma vez e depois só as horas.",
    "\n\n",
    "Não prometa o que você não vai fazer em seguida, e não pergunte por algo que não foi mandado.",
    "\n\n",
    "Na primeira mensagem para quem não conhece você: afirme sobre a pessoa só o que o perfil dela diz, com as datas do perfil, sem deduzir nada. Dê na própria mensagem algo útil para ela, tirado do que você sabe do seu ofício, sem ensinar a ela o ofício dela e sem sugerir que ela descuidou de algo. Não pergunte sobre dinheiro, família ou saúde. Peça pouco: uma pergunta que se responde em uma linha, sem reunião e sem material. Se nada no perfil tiver ligação verdadeira com o que você oferece, não force a ligação: diga quem você é e pergunte se o assunto faz sentido.",
);
/// D147 (ordem prospeccao-textos-padrao@1): a instrução com que nasce, na tela, o passo de mensagem que a pessoa acrescenta a uma
/// campanha, à letra do texto 2 de `textos-padrao-aprovados-2026-11-27.md`. É só a sugestão que a tela põe no campo: quem usa muda ou
/// apaga, e o que gravar é o que vale. Campanha criada por comando ou pela criação automática não a leva.
pub const INSTRUCAO_INICIAL_DO_PASSO_DE_MENSAGEM: &str = "Primeira mensagem depois da conexão. Se a pessoa acabou de aceitar o convite de conexão, agradeça em poucas palavras; se já era conexão, não agradeça. Não convide para reunião nesta mensagem. Mensagem curta, em português, sem promessa de resultado.";
/// D147: a instrução com que nasce, na tela, o passo de acompanhamento que a pessoa acrescenta, à letra do texto 3 do mesmo arquivo.
pub const INSTRUCAO_INICIAL_DO_PASSO_DE_ACOMPANHAMENTO: &str = "Em uma frase, retome a pergunta da primeira mensagem com outras palavras, sem repetir o que ela já disse e sem cobrar resposta. Não convide para reunião.";
/// D147: as duas instruções iniciais, por tipo de passo, como a tela as recebe do motor (a casa delas é só aqui).
pub fn instrucoes_iniciais_dos_passos() -> Value {
    let (m, a) = (INSTRUCAO_INICIAL_DO_PASSO_DE_MENSAGEM, INSTRUCAO_INICIAL_DO_PASSO_DE_ACOMPANHAMENTO);
    if crate::mutante::ativo("M-PD-01") {
        return json!({"mensagem": a, "acompanhamento": m}); // mutante: as duas trocadas de tipo
    }
    if crate::mutante::ativo("M-PD-02") {
        return json!({"mensagem": m.rsplit_once(". ").map(|(ate, _)| format!("{ate}.")).unwrap_or_default(), "acompanhamento": a}); // mutante: a instrução da mensagem sem a última frase
    }
    json!({"mensagem": m, "acompanhamento": a})
}
/// (df): a frase do programa que vai ao lado da comunicação geral, no pedido à IA: o que vale quando a campanha diz algo mais
/// específico.
pub const FRASE_DA_COMUNICACAO_GERAL: &str = "A comunicação geral de quem usa, em «campanha.comunicacao_geral», vale para toda campanha; onde a campanha diz algo mais específico, vale o que a campanha diz.";
thread_local! {
    /// Só para o defeito plantado M-CG-08 (a marca das regras calculada sem a comunicação geral).
    pub(crate) static SEM_COMUNICACAO_NA_MARCA: std::cell::Cell<bool> = const { std::cell::Cell::new(false) };
}
/// (df): a chave da configuração onde a comunicação geral gravada pela pessoa mora (nos dados locais da instalação).
pub const CHAVE_DA_COMUNICACAO_GERAL: &str = "comunicacao-geral";

/// A lista genérica de tipos de resposta, à letra da D79.
pub const TIPOS_DE_RESPOSTA: [&str; 8] = ["cumpriu o objetivo", "abertura", "pergunta", "objeção", "adiamento", "indicação", "recusa", "ambíguo"];

/// A lista genérica de ações (D79, à letra).
pub const ACOES_DE_RESPOSTA: [&str; 6] = [
    "responder com modelo",
    "propor o próximo passo do objetivo",
    "esperar e retomar em data",
    "mandar anexo",
    "passar para a pessoa",
    "agradecer e encerrar",
];
pub const PASSAR: &str = "passar para a pessoa";
pub const ESPERAR: &str = "esperar e retomar em data";
pub const ENCERRAR: &str = "agradecer e encerrar";
pub const PROPOR: &str = "propor o próximo passo do objetivo";
pub const MODELO: &str = "responder com modelo";
pub const ANEXO: &str = "mandar anexo";
pub const CUMPRIU: &str = "cumpriu o objetivo";

/// As três formas de marcar a reunião (D78, P31): horários fixos da campanha, link de agenda, passar à pessoa.
pub const FORMAS_DE_REUNIAO: [&str; 3] = ["horarios", "link", "pessoa"];
/// Junção 5 (D81, D82): a quarta forma, «agenda»: os horários livres das agendas ligadas na instalação (somadas), lidos
/// na hora de propor. Fora da lista de cima para não mudar o que a tela de hoje lê; `definir_reuniao` aceita as quatro.
pub const FORMA_AGENDA: &str = "agenda";
pub const FORMAS_DE_REUNIAO_COM_AGENDA: [&str; 4] = ["horarios", "link", "pessoa", "agenda"];

/// O que fazer com quem não aceita o convite (D78, P30): sair depois de N dias, retirar o convite depois de N
/// dias, mensagem paga (P40: «ainda não disponível»).
pub const ESCOLHAS_SEM_ACEITE: [&str; 3] = ["sair", "retirar", "mensagem-paga"];

/// Estados de membro que esta parte acrescenta.
pub const FORA: &str = "fora";
pub const SEM_ACEITE: &str = "sem-aceite";
pub const ENCERRADO: &str = "encerrado";
pub const ADIADO: &str = "adiado";
pub const RETOMANDO: &str = "retomando";

/// Dias até a retomada quando a ação é «esperar e retomar em data» e nem a IA nem a pessoa deram a data.
pub const PADRAO_DIAS_ADIAMENTO: i64 = 30;

impl Motor {
    /// Dias até a retomada do adiamento sem data: a escolha de quem usa (`adiamento-dias`, junção 9, passo 13), ou o
    /// padrão do sistema.
    pub fn dias_de_adiamento(&self) -> i64 {
        if crate::mutante::ativo("M-J9-13") {
            return PADRAO_DIAS_ADIAMENTO;
        }
        self.cfg("adiamento-dias").ok().flatten().and_then(|t| t.parse::<i64>().ok()).filter(|d| *d >= 1).unwrap_or(PADRAO_DIAS_ADIAMENTO)
    }
}

/// As perguntas abertas: (pergunta, campo que troca a opção, opção construída, opções que o campo aceita).
/// A primeira opção de cada lista é a conservadora que a ordem nomeia; P40 e P42 têm só ela construída.
pub const PERGUNTAS_ABERTAS: [(&str, &str, &str, &[&str]); 7] = [
    ("P38", "opcao-p38", "a pessoa escolhe ao pôr de volta: retomar de onde parou ou encerrar", &["pessoa-escolhe", "retomar"]),
    ("P39", "opcao-p39", "a espera conta do mais recente entre a resposta dela e o nosso último toque", &["mais-recente", "nosso-toque", "resposta-dela", "so-o-passo"]),
    ("P40", "opcao-p40", "a mensagem paga aparece como «ainda não disponível»", &["indisponivel"]),
    ("P41", "opcao-p41", "toda resposta espera a pessoa confirmar o tipo, mesmo em modo direto", &["sempre-confirma", "direto-sem-confirmar"]),
    ("P42", "opcao-p42", "o botão de criar automaticamente também busca as pessoas e as põe na campanha desmarcadas, sem contatar ninguém", &["pessoas-desmarcadas", "so-campos"]),
    ("P43", "opcao-p43", "o texto fixo que descumpre uma regra fica parado e só sai quando a pessoa declara, na tela, que aprova; não conta na taxa de erro da IA", &["pede-aprovacao", "nao-confere", "confere-e-conta"]),
    ("P44", "opcao-p44", "a campanha com convite não liga sem a escolha do que fazer com quem não aceita", &["nao-liga-sem-escolha", "liga-sem-escolha"]),
];

/// A decisão do operador (D80, 20/11/2026) que fechou cada uma das sete escolhas: a primeira opção de cada uma em
/// Junção 5 (D84 (g); P51 pela ordem): o que fazer com quem teve o convite sumido da lista de enviados sem virar
/// conexão (pode ter sido recusa: nunca é retirada feita pelo sistema). Opção trocável só na tela; o padrão é tratar a
/// pessoa como quem não aceitou, no dia em que se vê o sumiço (sai da campanha, sem retirada, que não há o que retirar).
pub const OPCAO_CONVITE_SUMIDO: &str = "opcao-p51";
pub const OPCOES_CONVITE_SUMIDO: [&str; 3] = ["como-quem-nao-aceitou", "esperar-o-prazo", "parar-e-perguntar"];

/// `PERGUNTAS_ABERTAS` é o padrão decidido; trocar continua possível só na tela. Junção 7, passo 2: o mesmo texto,
/// dito como o padrão do sistema (`PADROES_DO_SISTEMA`), é o que vai à tela, no campo `padrao`: para quem instala,
/// ninguém decidiu nada, e cada escolha começa no padrão do sistema. `decisao` continua na saída, igual, para não
/// quebrar quem a lê.
pub const PADROES_DO_SISTEMA: [(&str, &str); 7] = DECISOES_D80;
pub const DECISOES_D80: [(&str, &str); 7] = [
    ("P38", "Ao pôr a pessoa de volta, o sistema pergunta se retoma de onde parou ou encerra."),
    ("P39", "A espera depois de uma resposta conta do mais recente entre a resposta da pessoa e a nossa última mensagem."),
    ("P40", "A mensagem paga para quem não aceita o convite fica para depois e aparece como «ainda não disponível»."),
    ("P41", "Em campanha de envio direto os passos saem sozinhos, mas toda resposta espera a pessoa confirmar o tipo."),
    ("P42", "O botão de criar campanha automaticamente também busca e põe as pessoas na lista, desmarcadas."),
    ("P43", "Texto fixo que descumpre uma regra não sai sozinho: o sistema avisa e a pessoa pode declarar que aprova; não conta como erro da IA."),
    ("P44", "A campanha não liga sem a escolha do que fazer com quem não aceita o convite."),
];

/// Os campos de uma campanha que a tela mostra e a criação automática preenche (C26-07).
pub const CAMPOS_DA_CAMPANHA: [&str; 9] = ["nome", "objetivo", "quem", "tom", "regras", "passos", "acoes_por_tipo", "reuniao", "sem_aceite"];

fn texto_de(v: &Value, k: &str) -> String {
    v.get(k).and_then(|x| x.as_str()).unwrap_or("").trim().to_string()
}

impl Motor {
    // ---------------------------------------------------------------- perguntas abertas (P38 a P44)
    /// A opção em vigor para a pergunta aberta `pergunta` («P38» a «P44»): a do campo `opcao-pNN`, ou a
    /// conservadora (a primeira da lista).
    /// A opção do convite sumido (P51): a guardada, ou o padrão «como-quem-nao-aceitou».
    pub fn opcao_convite_sumido(&self) -> String {
        match self.cfg(OPCAO_CONVITE_SUMIDO).ok().flatten() {
            Some(v) if OPCOES_CONVITE_SUMIDO.contains(&v.as_str()) => v,
            _ => OPCOES_CONVITE_SUMIDO[0].to_string(),
        }
    }

    /// Troca a opção do convite sumido: só na tela (por comando é recusado), como as outras opções trocáveis.
    pub fn definir_opcao_convite_sumido(&self, valor: &str, quem: Chamador) -> R<()> {
        if quem == Chamador::Comando {
            return erro("trocar o que fazer com quem teve o convite sumido é ato só da pessoa, na tela; por comando é recusado");
        }
        if !OPCOES_CONVITE_SUMIDO.contains(&valor) {
            return erro(format!("convite sumido: use {}", OPCOES_CONVITE_SUMIDO.join(", ")));
        }
        self.definir(OPCAO_CONVITE_SUMIDO, valor)?;
        self.registrar("opcao", None, None, json!({"campo": OPCAO_CONVITE_SUMIDO, "valor": valor}))
    }

    /// Junção 11, passo 6 (C20-19; D85 «trocável»): a opção do convite sumido de uma campanha: a dela, se a pessoa
    /// escolheu na tela da campanha; senão, a da instalação (`opcao_convite_sumido`).
    pub fn opcao_convite_sumido_da(&self, campanha: i64) -> String {
        if !crate::mutante::ativo("M-J11-10") {
            if let Ok(c) = self.config_da_campanha(campanha) {
                if let Some(v) = c["convite_sumido"].as_str().filter(|v| OPCOES_CONVITE_SUMIDO.contains(v)) {
                    return v.to_string();
                }
            }
        }
        self.opcao_convite_sumido()
    }

    /// A escolha do convite sumido de uma campanha, na tela dela (por comando é recusada, como a da instalação);
    /// vazio volta a valer a da instalação.
    pub fn definir_convite_sumido_da_campanha(&self, campanha: i64, valor: &str, quem: Chamador) -> R<()> {
        if quem == Chamador::Comando {
            return erro("trocar o que fazer com quem teve o convite sumido é ato só da pessoa, na tela; por comando é recusado");
        }
        let mut c = self.config_da_campanha(campanha)?;
        if valor.trim().is_empty() {
            if let Some(o) = c.as_object_mut() {
                o.remove("convite_sumido");
            }
        } else if !OPCOES_CONVITE_SUMIDO.contains(&valor) {
            return erro("Escolha uma das três opções para o convite que some.");
        } else {
            c["convite_sumido"] = json!(valor);
        }
        self.gravar_config_da_campanha(campanha, &c)?;
        self.registrar("campanha-editada", Some(campanha), None, json!({"campo": "convite_sumido", "valor": valor, "por": por(quem)}))
    }

    pub fn opcao(&self, pergunta: &str) -> String {
        let Some((_, campo, _, opcoes)) = PERGUNTAS_ABERTAS.iter().find(|x| x.0 == pergunta) else { return String::new() };
        match self.cfg(campo).ok().flatten() {
            Some(v) if opcoes.contains(&v.as_str()) => v,
            _ => opcoes[0].to_string(),
        }
    }

    /// Troca a opção de uma pergunta aberta (decisão do operador): só na tela (D52), como o número de erro.
    pub fn definir_opcao(&self, pergunta: &str, valor: &str, quem: Chamador) -> R<()> {
        let Some((_, campo, _, opcoes)) = PERGUNTAS_ABERTAS.iter().find(|x| x.0 == pergunta) else {
            return erro(format!("a escolha «{pergunta}» não existe"));
        };
        self.exigir_tela(quem, "trocar a opção de uma pergunta aberta", "", None)?;
        if !opcoes.contains(&valor) {
            return erro(format!("{pergunta}: use {}", opcoes.join(", ")));
        }
        self.definir(campo, valor)?;
        self.registrar("opcao", None, None, json!({"pergunta": pergunta, "valor": valor}))
    }

    /// As sete escolhas (antes perguntas abertas, decididas pela D80), cada uma com a opção em vigor, o padrão
    /// decidido (`construida`, a primeira), as aceitas e a decisão (`decidida`, `decisao`). Mesma lista de antes, com
    /// os dois campos a mais.
    pub fn perguntas_abertas(&self) -> Vec<Value> {
        PERGUNTAS_ABERTAS
            .iter()
            .map(|(p, campo, desc, op)| {
                let decisao = DECISOES_D80.iter().find(|x| x.0 == *p).map(|x| x.1).unwrap_or("");
                let padrao = if crate::mutante::ativo("M-J7-02") {
                    format!("Decidido pelo dono: {decisao}") // mutante: a decisão do dono volta como texto do produto
                } else {
                    PADROES_DO_SISTEMA.iter().find(|x| x.0 == *p).map(|x| x.1).unwrap_or("").to_string()
                };
                json!({"pergunta": p, "campo": campo, "construida": op[0], "o_que_faz": desc, "opcoes": op, "em_vigor": self.opcao(p),
                       "decidida": !decisao.is_empty(), "decisao": decisao, "padrao": padrao})
            })
            .collect()
    }

    /// As mesmas sete escolhas, pelo nome de agora: configuração com o padrão decidido pela D80 (junção 3).
    pub fn configuracoes_decididas(&self) -> Vec<Value> {
        self.perguntas_abertas()
    }

    // ---------------------------------------------------------------- briefing (item 85)
    /// O briefing da campanha, com os quatro campos (vazio quando não preenchido).
    pub fn briefing(&self, campanha: i64) -> R<Value> {
        let guardado = self.cfg(&format!("briefing@{campanha}"))?.and_then(|t| serde_json::from_str::<Value>(&t).ok()).unwrap_or(json!({}));
        let mut o = serde_json::Map::new();
        for k in CAMPOS_DO_BRIEFING {
            o.insert(k.into(), json!(texto_de(&guardado, k)));
        }
        Ok(Value::Object(o))
    }

    /// Grava os campos do briefing que vierem em `bf` (os outros ficam como estavam). O objetivo de campanha
    /// ligada não se apaga, nem pela tela nem por comando; trocar o texto pode (D71, C26-05).
    pub fn gravar_briefing(&self, campanha: i64, bf: &Value, quem: Chamador) -> R<()> {
        self.exigir_campanha_mudavel_por(campanha, quem, "mudar o briefing da campanha")?; // D93
        let mut atual = self.briefing(campanha)?;
        for k in CAMPOS_DO_BRIEFING {
            if let Some(v) = bf.get(k) {
                atual[k] = json!(v.as_str().unwrap_or("").trim());
            }
        }
        let vazio = texto_de(&atual, "objetivo").is_empty();
        if crate::mutante::ativo("M-C26-05b") && bf.get("objetivo").is_some() && self.campanha_ligada(campanha)? {
            return erro("(mutante) objetivo de campanha ligada não muda");
        }
        if vazio && self.campanha_ligada(campanha)? && !crate::mutante::ativo("M-C26-05") {
            self.registrar("recusa", Some(campanha), None, json!({"pedido": "apagar o objetivo", "por": if quem == Chamador::Tela { "tela" } else { "comando" },
                                                                  "motivo": "campanha ligada (D71)"}))?;
            return erro("o objetivo de campanha ligada não se apaga; troque o texto, ou desligue a campanha antes");
        }
        self.definir(&format!("briefing@{campanha}"), &atual.to_string())?;
        self.registrar("briefing", Some(campanha), None, json!({"campos": bf.as_object().map(|o| o.keys().cloned().collect::<Vec<_>>()).unwrap_or_default(),
                                                                 "por": if quem == Chamador::Tela { "tela" } else { "comando" }}))
    }

    /// O que vai à IA em nome da campanha, fora do conteúdo: o nome, os quatro campos do briefing e o que o
    /// pedido acrescentar (`extra`: instrução do passo, ação, forma de reunião, tipos).
    /// Como quem assina se apresenta (C09-01; D81): digitada UMA vez na instalação, pela tela, e levada a todo pedido
    /// à IA de toda campanha (no campo `apresentacao` da parte da campanha, fora do conteúdo). Mora nos dados locais
    /// da instalação (configuração `apresentacao`), nunca no programa. Vazia: o pedido vai sem ela.
    pub fn apresentacao(&self) -> R<String> {
        if crate::mutante::ativo("M-C09-01") {
            return Ok("Apresentação escrita no programa".into()); // mutante: a apresentação fixa no código
        }
        Ok(self.cfg("apresentacao")?.unwrap_or_default())
    }

    /// Grava a apresentação de quem assina (a tela; o comando também pode, porque não é ato só da pessoa da D52). A
    /// troca vale no pedido seguinte, sem reiniciar e sem campanha nova.
    pub fn definir_apresentacao(&self, texto: &str, quem: Chamador) -> R<()> {
        let t = texto.trim();
        if crate::mutante::ativo("M-C09-01b") && self.cfg("apresentacao")?.is_some() {
            return Ok(()); // mutante: a troca não vale (fica a primeira)
        }
        self.definir("apresentacao", t)?;
        self.registrar("apresentacao", None, None, json!({"quem": format!("{quem:?}"), "tamanho": t.chars().count()}))?;
        // junção 13, passo 2 (D97 (a)): como a pessoa se apresenta vai a todo pedido à IA
        self.campo_geral_mudado(crate::campanhas::CAMPO_APRESENTACAO, quem)
    }

    /// D130 a D132, trigésimo primeiro acréscimo (df): a comunicação geral de quem usa, como vale agora: `{texto, inicial}`, com
    /// `inicial` verdadeiro enquanto a pessoa não gravou o seu (vale `COMUNICACAO_GERAL_INICIAL`). Gravada vazia, o texto vem
    /// vazio e o pedido sai sem o campo. Mora nos dados locais da instalação (`comunicacao-geral`), como a apresentação.
    pub fn comunicacao_geral(&self) -> R<Value> {
        if crate::mutante::ativo("M-CG-01") {
            return Ok(json!({"texto": "", "inicial": true})); // mutante: sem a comunicação geral (o código de antes)
        }
        // D145: o parágrafo da primeira mensagem é o último parágrafo do texto inicial (só os defeitos plantados M-AB-02 e M-AB-03 o separam)
        let (ate_o_paragrafo, paragrafo) = COMUNICACAO_GERAL_INICIAL.rsplit_once("\n\n").unwrap_or((COMUNICACAO_GERAL_INICIAL, ""));
        Ok(match self.cfg(CHAVE_DA_COMUNICACAO_GERAL)? {
            Some(t) if t.is_empty() && crate::mutante::ativo("M-CG-06") => json!({"texto": COMUNICACAO_GERAL_INICIAL, "inicial": true}), // mutante: gravada vazia vale a inicial
            Some(t) if crate::mutante::ativo("M-AB-03") => json!({"texto": format!("{t}\n\n{paragrafo}"), "inicial": false}), // mutante: o parágrafo também no texto gravado
            Some(t) if !crate::mutante::ativo("M-CG-03") => json!({"texto": t, "inicial": false}),
            _ if crate::mutante::ativo("M-AB-02") => json!({"texto": ate_o_paragrafo, "inicial": true}), // mutante: o texto inicial sem o parágrafo da primeira mensagem
            // D147, mutante M-PD-05: o texto inicial sem as quatro frases da D143 (parágrafos 11 a 14)
            _ if crate::mutante::ativo("M-PD-05") => {
                let ps: Vec<&str> = COMUNICACAO_GERAL_INICIAL.split("\n\n").collect();
                json!({"texto": format!("{}\n\n{}", ps[..10].join("\n\n"), ps[ps.len() - 1]), "inicial": true})
            }
            _ => json!({"texto": COMUNICACAO_GERAL_INICIAL, "inicial": true}), // M-CG-03, mutante: o texto gravado não vale
        })
    }

    /// (df): grava a comunicação geral de quem usa (a tela vai chamar; o comando também pode, pelo contrato da apresentação). As
    /// pontas em branco saem; vazio vale como gravado vazio (o pedido sai sem o campo). A troca vale no pedido seguinte, entra
    /// na marca das regras e, por comando, leva as campanhas em envio direto ao modo com aprovação (D97).
    pub fn definir_comunicacao_geral(&self, texto: &str, quem: Chamador) -> R<()> {
        let t = texto.trim();
        self.definir(CHAVE_DA_COMUNICACAO_GERAL, t)?;
        self.registrar("comunicacao-geral", None, None, json!({"quem": format!("{quem:?}"), "tamanho": t.chars().count()}))?;
        self.campo_geral_mudado(crate::campanhas::CAMPO_COMUNICACAO_GERAL, quem)
    }

    /// (df): a parte da campanha do pedido de escrita e do de revisão, com a comunicação geral de quem usa (`comunicacao_geral`)
    /// e a frase do que prevalece ao lado (`comunicacao_geral_e_a_campanha`), também no pedido sem campanha. Texto vazio: sem
    /// os dois campos.
    pub(crate) fn com_comunicacao_geral(&self, parte: Value) -> R<Value> {
        if SEM_COMUNICACAO_NA_MARCA.with(|x| x.get()) {
            return Ok(parte); // M-CG-08, mutante: a marca das regras sem a comunicação geral
        }
        let texto = self.comunicacao_geral()?["texto"].as_str().unwrap_or("").to_string();
        if texto.is_empty() {
            return Ok(parte);
        }
        let mut v = if parte.is_object() { parte } else { json!({}) };
        v["comunicacao_geral"] = json!(texto);
        if !crate::mutante::ativo("M-CG-04") {
            v["comunicacao_geral_e_a_campanha"] = json!(FRASE_DA_COMUNICACAO_GERAL); // M-CG-04, mutante: sem a frase do que prevalece
        }
        Ok(v)
    }

    pub fn pedido_da_campanha(&self, campanha: Option<i64>, extra: Value) -> R<Value> {
        let Some(c) = campanha else { return Ok(if extra.is_object() && !extra.as_object().unwrap().is_empty() { extra } else { Value::Null }) };
        let nome: String = self.db.query_row("SELECT nome FROM campanhas WHERE id = ?1", params![c], |r| r.get(0))?;
        let bf = if crate::mutante::ativo("M-C26-07d") {
            self.cfg(&format!("proposta@{c}"))?.and_then(|t| serde_json::from_str::<Value>(&t).ok()).unwrap_or(self.briefing(c)?)
        } else {
            self.briefing(c)?
        };
        let mut v = json!({"nome": nome});
        for k in CAMPOS_DO_BRIEFING {
            v[k] = bf[k].clone();
        }
        // quem assina, digitado uma vez na instalação (C09-01): em todo pedido de toda campanha
        let ap = if crate::mutante::ativo("M-C09-01c") { self.cfg(&format!("apresentacao@{c}"))?.unwrap_or_default() } else { self.apresentacao()? };
        if !ap.is_empty() {
            v["apresentacao"] = json!(ap);
        }
        if crate::mutante::ativo("M-C85-01") {
            v.as_object_mut().unwrap().remove("objetivo");
        }
        if crate::mutante::ativo("M-C85-01b") {
            v["objetivo"] = json!("aceitou reunião");
        }
        if let Some(o) = extra.as_object() {
            for (k, x) in o {
                if !x.is_null() {
                    v[k] = x.clone();
                }
            }
        }
        Ok(v)
    }

    // ---------------------------------------------------------------- configuração da campanha
    /// A configuração da campanha que não é briefing: `acoes_por_tipo` (tipo → {acao, anexo, modelo}),
    /// `reuniao` ({forma, horarios, link}) e `sem_aceite` ({escolha, dias}).
    pub fn config_da_campanha(&self, campanha: i64) -> R<Value> {
        let t: Option<String> = self.db.query_row("SELECT config_json FROM campanhas WHERE id = ?1", params![campanha], |r| r.get(0))?;
        let mut v = t.and_then(|x| serde_json::from_str::<Value>(&x).ok()).unwrap_or(json!({}));
        for k in ["acoes_por_tipo", "reuniao", "sem_aceite"] {
            if !v.get(k).map(|x| x.is_object()).unwrap_or(false) {
                v[k] = json!({});
            }
        }
        Ok(v)
    }

    pub(crate) fn gravar_config_da_campanha(&self, campanha: i64, v: &Value) -> R<()> {
        self.db.execute("UPDATE campanhas SET config_json = ?1 WHERE id = ?2", params![v.to_string(), campanha])?;
        Ok(())
    }

    /// Liga a cada tipo de resposta uma ação, nesta campanha (D79, C24-05). `mapa`: {"tipo": "ação"} ou
    /// {"tipo": {"acao": "...", "anexo": "nome", "modelo": "texto"}}. Tipo que a campanha não liga fica com
    /// «passar para a pessoa». «mandar anexo» pede um anexo deixado disponível (D36); «responder com modelo»
    /// pede o texto do modelo.
    pub fn definir_acoes_por_tipo(&self, campanha: i64, mapa: &Value, quem: Chamador) -> R<()> {
        self.exigir_campanha_mudavel_por(campanha, quem, "mudar o que fazer com cada tipo de resposta")?; // D93
        let o = mapa.as_object().ok_or_else(|| Erro("acoes_por_tipo: use {\"tipo\": \"ação\"}".into()))?;
        let mut limpo = serde_json::Map::new();
        for (tipo, regra) in o {
            if !TIPOS_DE_RESPOSTA.contains(&tipo.as_str()) {
                return erro(format!("tipo de resposta «{tipo}»: use {}", TIPOS_DE_RESPOSTA.join(", ")));
            }
            let (acao, anexo, modelo) = match regra {
                Value::String(a) => (a.clone(), String::new(), String::new()),
                Value::Object(_) => (texto_de(regra, "acao"), texto_de(regra, "anexo"), texto_de(regra, "modelo")),
                _ => return erro(format!("tipo «{tipo}»: a ação é um texto ou {{acao, anexo, modelo}}")),
            };
            if !ACOES_DE_RESPOSTA.contains(&acao.as_str()) {
                return erro(format!("ação «{acao}»: use {}", ACOES_DE_RESPOSTA.join(", ")));
            }
            if acao == ANEXO {
                if anexo.is_empty() {
                    return erro(format!("Na resposta do tipo «{}», escolha o arquivo a mandar.", tipo.replace('-', " ")));
                }
                self.anexo_disponivel(&anexo)?;
            }
            if acao == MODELO && modelo.is_empty() {
                return erro(format!("Na resposta do tipo «{}», escreva o texto do modelo.", tipo.replace('-', " ")));
            }
            let mut r = json!({"acao": acao});
            if !anexo.is_empty() {
                r["anexo"] = json!(anexo);
            }
            if !modelo.is_empty() {
                r["modelo"] = json!(modelo);
            }
            limpo.insert(tipo.clone(), r);
        }
        let mut c = self.config_da_campanha(campanha)?;
        c["acoes_por_tipo"] = Value::Object(limpo);
        self.gravar_config_da_campanha(campanha, &c)?;
        self.registrar("acoes-por-tipo", Some(campanha), None, json!({"tipos": o.len(), "por": por(quem)}))
    }

    /// A forma de marcar a reunião desta campanha (D78): «horarios» (com o texto dos horários fixos), «link»
    /// (com o link de agenda) ou «pessoa» (passar à pessoa).
    pub fn definir_reuniao(&self, campanha: i64, forma: &str, valor: &str, quem: Chamador) -> R<()> {
        self.exigir_campanha_mudavel_por(campanha, quem, "mudar como a pessoa marca a reunião")?; // D93
        if !FORMAS_DE_REUNIAO_COM_AGENDA.contains(&forma) {
            return erro(format!("forma de marcar a reunião: use {}", FORMAS_DE_REUNIAO_COM_AGENDA.join(", ")));
        }
        if forma != "pessoa" && forma != FORMA_AGENDA && valor.trim().is_empty() {
            return erro(if forma == "link" { "Para mandar um link, escreva o link em «Link a mandar».".to_string() } else { "Para mandar horários fixos, escreva os horários em «Horários fixos».".to_string() });
        }
        // junção 10, passo 10 (C19-20; nota do gerente à D89 (h)): o link de agendamento da campanha só na forma certa
        if forma == "link" && !crate::agenda::link_valido(valor) && !crate::mutante::ativo("M-J10-11") {
            return erro(crate::agenda::RECUSA_LINK);
        }
        let mut c = self.config_da_campanha(campanha)?;
        c["reuniao"] = match forma {
            "horarios" => json!({"forma": forma, "horarios": valor.trim()}),
            "link" => json!({"forma": forma, "link": valor.trim()}),
            _ => json!({"forma": forma}),
        };
        self.gravar_config_da_campanha(campanha, &c)?;
        self.registrar("reuniao", Some(campanha), None, json!({"forma": forma, "por": por(quem)}))
    }

    /// O que fazer com quem não aceita o convite, nesta campanha (D78, P30): «sair» ou «retirar» depois de
    /// `dias` dias do convite. «mensagem-paga» é recusada com «ainda não disponível» (P40).
    pub fn definir_sem_aceite(&self, campanha: i64, escolha: &str, dias: i64, quem: Chamador) -> R<()> {
        self.exigir_campanha_mudavel_por(campanha, quem, "mudar o que fazer com quem não aceita o convite")?; // D93
        if !ESCOLHAS_SEM_ACEITE.contains(&escolha) {
            return erro(format!("quem não aceita: use {}", ESCOLHAS_SEM_ACEITE.join(", ")));
        }
        if escolha == "mensagem-paga" && self.opcao("P40") == "indisponivel" {
            return erro(format!("mensagem paga: {AINDA_NAO_DISPONIVEL}; fica para uma próxima versão"));
        }
        if dias < 1 {
            return erro("Em «Quem não aceita o convite», o número de dias é inteiro, 1 ou mais.");
        }
        let mut c = self.config_da_campanha(campanha)?;
        c["sem_aceite"] = json!({"escolha": escolha, "dias": dias});
        self.gravar_config_da_campanha(campanha, &c)?;
        self.registrar("sem-aceite", Some(campanha), None, json!({"escolha": escolha, "dias": dias, "por": por(quem)}))
    }

    /// As escolhas para quem não aceita, cada uma dizendo se está disponível (para a tela listar).
    pub fn escolhas_sem_aceite(&self) -> Vec<Value> {
        ESCOLHAS_SEM_ACEITE
            .iter()
            .map(|e| {
                let disponivel = *e != "mensagem-paga" || self.opcao("P40") != "indisponivel";
                json!({"escolha": e, "disponivel": disponivel, "motivo": if disponivel { Value::Null } else { json!(format!("{AINDA_NAO_DISPONIVEL}: fica para uma próxima versão")) }})
            })
            .collect()
    }

    /// A regra da campanha para o tipo: (ação, anexo, modelo). Tipo não ligado: «passar para a pessoa».
    pub fn acao_do_tipo(&self, campanha: i64, tipo: &str) -> R<(String, Option<String>, Option<String>)> {
        let c = if crate::mutante::ativo("M-C24-05") {
            // mutante: a ação ligada ao tipo vale para a conta inteira (a da primeira campanha que liga o tipo)
            let primeira: Option<i64> = self.db.query_row(
                "SELECT id FROM campanhas WHERE config_json LIKE ?1 ORDER BY id LIMIT 1", params![format!("%\"{tipo}\"%")], |r| r.get(0)).optional()?;
            self.config_da_campanha(primeira.unwrap_or(campanha))?
        } else {
            self.config_da_campanha(campanha)?
        };
        let r = &c["acoes_por_tipo"][tipo];
        let acao = r.get("acao").and_then(|x| x.as_str()).unwrap_or(PASSAR).to_string();
        let anexo = r.get("anexo").and_then(|x| x.as_str()).map(String::from);
        let modelo = r.get("modelo").and_then(|x| x.as_str()).map(String::from);
        Ok((acao, anexo, modelo))
    }

    /// A campanha liga tipos de resposta a ações (alguma que não seja só «passar para a pessoa»)? Sem isso, a
    /// resposta segue como nos casos das versões 1 a 5 (volta para a pessoa, com sugestão; LEIA dos casos).
    pub fn tipos_ligados(&self, campanha: i64) -> R<bool> {
        Ok(self.config_da_campanha(campanha)?["acoes_por_tipo"].as_object().map(|o| !o.is_empty()).unwrap_or(false))
    }

    // ---------------------------------------------------------------- campanha pela tela (item 26)
    /// Cria a campanha pela tela (ou por comando): nasce DESLIGADA, sempre (D55). `dados`: {nome, passos,
    /// objetivo, quem, tom, regras, acoes_por_tipo, reuniao: {forma, horarios|link}, sem_aceite: {escolha,
    /// dias}}; só nome e passos são obrigatórios aqui (ligar confere o resto).
    pub fn nova_campanha(&self, dados: &Value, quem: Chamador) -> R<i64> {
        let nome = texto_de(dados, "nome");
        let passos: Vec<Passo> = match dados.get("passos") {
            Some(Value::String(t)) => ler_passos(t)?,
            Some(v @ Value::Array(_)) => ler_passos(&v.to_string())?,
            _ => return erro("A campanha precisa de ao menos um passo."),
        };
        // nasce desligada, pela tela também (D55); o registro guarda quem a criou
        let id = self.criar_campanha_dentro(&nome, &passos, crate::mutante::ativo("M-C72-05"), quem)?;
        if crate::mutante::ativo("M-C26-07") {
            self.db.execute("UPDATE campanhas SET ligada = 1 WHERE id = ?1", params![id])?;
        }
        let mut bf = json!({});
        for k in CAMPOS_DO_BRIEFING {
            if let Some(v) = dados.get(k) {
                bf[k] = v.clone();
            }
        }
        self.definir(&format!("briefing@{id}"), &json!({}).to_string())?;
        self.gravar_briefing(id, &bf, quem)?;
        self.aplicar_config(id, dados, quem)?;
        self.registrar("campanha-nova", Some(id), None, json!({"por": por(quem), "ligada": self.campanha_ligada(id)?}))?;
        Ok(id)
    }

    fn aplicar_config(&self, id: i64, dados: &Value, quem: Chamador) -> R<()> {
        if let Some(m) = dados.get("acoes_por_tipo").filter(|x| !x.is_null()) {
            self.definir_acoes_por_tipo(id, m, quem)?;
        }
        if let Some(r) = dados.get("reuniao").filter(|x| x.is_object()) {
            let forma = texto_de(r, "forma");
            if !forma.is_empty() {
                let valor = if forma == "link" { texto_de(r, "link") } else { texto_de(r, "horarios") };
                self.definir_reuniao(id, &forma, &valor, quem)?;
            }
        }
        if let Some(s) = dados.get("sem_aceite").filter(|x| x.is_object()) {
            let e = texto_de(s, "escolha");
            if !e.is_empty() {
                self.definir_sem_aceite(id, &e, s.get("dias").and_then(|x| x.as_i64()).unwrap_or(0), quem)?;
            }
        }
        Ok(())
    }

    /// A campanha inteira, como a tela mostra: os campos (`CAMPOS_DA_CAMPANHA`), o estado, o modo e a conta
    /// dos campos preenchidos sobre o total.
    pub fn campanha(&self, id: i64) -> R<Value> {
        let (nome, ligada, modo, pj): (String, i64, String, String) = self
            .db
            .query_row("SELECT nome, ligada, modo, passos_json FROM campanhas WHERE id = ?1", params![id], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)))
            .optional()?
            .ok_or_else(|| Erro(format!("campanha {id} não existe")))?;
        let bf = self.briefing(id)?;
        let c = self.config_da_campanha(id)?;
        let mut v = json!({"id": id, "nome": nome, "ligada": ligada == 1, "modo": modo,
                           "passos": serde_json::from_str::<Value>(&pj).unwrap_or(json!([])),
                           "acoes_por_tipo": c["acoes_por_tipo"], "reuniao": c["reuniao"], "sem_aceite": c["sem_aceite"],
                           "convite_sumido": c["convite_sumido"]});
        for k in CAMPOS_DO_BRIEFING {
            v[k] = bf[k].clone();
        }
        let preenchido = |x: &Value| match x {
            Value::String(s) => !s.trim().is_empty(),
            Value::Array(a) => !a.is_empty(),
            Value::Object(o) => !o.is_empty(),
            Value::Null => false,
            _ => true,
        };
        let vazios: Vec<&str> = CAMPOS_DA_CAMPANHA.iter().copied().filter(|k| !preenchido(&v[*k])).collect();
        v["campos_preenchidos"] = json!(CAMPOS_DA_CAMPANHA.len() - vazios.len());
        v["campos_total"] = json!(CAMPOS_DA_CAMPANHA.len());
        v["campos_vazios"] = json!(vazios);
        Ok(v)
    }

    /// Edita um campo da campanha (pela tela ou por comando): `nome`, `passos`, um dos quatro do briefing,
    /// `acoes_por_tipo`, `reuniao` ou `sem_aceite`. O objetivo de campanha ligada não se apaga (D71). Ligar
    /// não é edição: é `ligar_campanha`, só na tela.
    pub fn editar_campanha(&self, id: i64, campo: &str, valor: &Value, quem: Chamador) -> R<()> {
        // junção 12, passo 1 (D93): por comando, campanha em envio direto não muda
        self.exigir_campanha_mudavel_por(id, quem, &format!("mudar o campo «{campo}» da campanha"))?;
        if crate::mutante::ativo("M-C26-07c") && self.cfg(&format!("proposta@{id}"))?.is_some() {
            return erro("(mutante) campo travado depois da proposta");
        }
        match campo {
            "nome" => {
                let n = valor.as_str().unwrap_or("").trim().to_string();
                if n.is_empty() {
                    return erro("Dê um nome à campanha.");
                }
                self.db.execute("UPDATE campanhas SET nome = ?1 WHERE id = ?2", params![n, id])?;
            }
            "passos" => {
                let p = match valor {
                    Value::String(t) => ler_passos(t)?,
                    v => ler_passos(&v.to_string())?,
                };
                for x in &p {
                    if let Some(a) = &x.anexo {
                        self.anexo_disponivel(a)?;
                    }
                }
                self.db.execute("UPDATE campanhas SET passos_json = ?1 WHERE id = ?2", params![Value::Array(p.iter().map(|x| x.json()).collect()).to_string(), id])?;
            }
            "objetivo" | "quem" | "tom" | "regras" => return self.gravar_briefing(id, &json!({campo: valor.as_str().unwrap_or("")}), quem),
            "acoes_por_tipo" => return self.definir_acoes_por_tipo(id, valor, quem),
            "reuniao" if valor.is_null() || (texto_de(valor, "forma").is_empty() && !crate::mutante::ativo("M-J16")) => return self.apagar_da_config(id, "reuniao", quem),
            "sem_aceite" if valor.is_null() || (texto_de(valor, "escolha").is_empty() && !crate::mutante::ativo("M-J16")) => return self.apagar_da_config(id, "sem_aceite", quem),
            "reuniao" => {
                let forma = texto_de(valor, "forma");
                let v = if forma == "link" { texto_de(valor, "link") } else { texto_de(valor, "horarios") };
                return self.definir_reuniao(id, &forma, &v, quem);
            }
            "sem_aceite" => return self.definir_sem_aceite(id, &texto_de(valor, "escolha"), valor.get("dias").and_then(|x| x.as_i64()).unwrap_or(0), quem),
            "convite_sumido" => return self.definir_convite_sumido_da_campanha(id, valor.as_str().unwrap_or(""), quem),
            _ => return erro(format!("campo «{campo}» não existe; são: {}", CAMPOS_DA_CAMPANHA.join(", "))),
        }
        self.registrar("campanha-editada", Some(id), None, json!({"campo": campo, "por": por(quem)}))
    }

    /// Apaga a forma de marcar a reunião ou a escolha para quem não aceita (o que a tela pediu, junção 3): volta a
    /// «nenhuma». A escolha para quem não aceita de campanha LIGADA com convite não se apaga (ela não ligaria sem ela).
    fn apagar_da_config(&self, id: i64, campo: &str, quem: Chamador) -> R<()> {
        if campo == "sem_aceite" && self.campanha_ligada(id)? && self.passos(id)?.iter().any(|p| p.tipo == "convite") && self.opcao("P44") == "nao-liga-sem-escolha" {
            return erro("a escolha do que fazer com quem não aceita não se apaga com a campanha ligada; desligue a campanha antes");
        }
        let mut c = self.config_da_campanha(id)?;
        if let Some(o) = c.as_object_mut() {
            o.remove(campo);
        }
        self.gravar_config_da_campanha(id, &c)?;
        self.registrar("campanha-editada", Some(id), None, json!({"campo": campo, "apagado": true, "por": por(quem)}))
    }

    /// Por que a campanha não liga agora (D64; P44), ou `None` quando pode ligar.
    pub fn motivo_para_nao_ligar(&self, id: i64) -> R<Option<String>> {
        let conferido = self.cfg(&format!("objetivo-conferido@{id}"))?.is_some();
        let pula = crate::mutante::ativo("M-C26-04") || (crate::mutante::ativo("M-C26-04b") && conferido);
        if !pula && texto_de(&self.briefing(id)?, "objetivo").is_empty() {
            return Ok(Some("Campanha sem objetivo preenchido não liga. Preencha o objetivo no briefing.".into()));
        }
        let tem_convite = crate::mutante::ativo("M-J10-14") || self.passos(id)?.iter().any(|p| p.tipo == "convite");
        if tem_convite && self.opcao("P44") == "nao-liga-sem-escolha" && !crate::mutante::ativo("M-J10-13") {
            let s = &self.config_da_campanha(id)?["sem_aceite"];
            if texto_de(s, "escolha").is_empty() {
                return Ok(Some("Campanha com convite não liga sem a escolha do que fazer com quem não aceita o convite.".into()));
            }
        }
        Ok(None)
    }

    // ---------------------------------------------------------------- pessoas da campanha (C26-06)
    /// A lista de pessoas da campanha, como a tela mostra: nome, cargo, empresa e local, a caixa de seleção
    /// (`dentro`), o estado, a etapa e as datas do convite e do aceite.
    pub fn pessoas_da_campanha(&self, campanha: i64) -> R<Vec<Value>> {
        let mut st = self.db.prepare(
            "SELECT c.id, c.nome, c.chave, c.titulo, c.cargo, c.empresa, c.local, c.perfil_json, m.estado, m.etapa, m.convite_em, m.aceite_em, m.respondeu_em, m.saiu_em, m.convite_pulado_em, m.pulo_desfeito_em
             FROM membros m JOIN contatos c ON c.id = m.contato WHERE m.campanha = ?1 ORDER BY c.id",
        )?;
        let linhas = st
            .query_map(params![campanha], |r| {
                Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?, r.get::<_, String>(2)?, r.get::<_, String>(3)?, r.get::<_, Option<String>>(4)?,
                    r.get::<_, Option<String>>(5)?, r.get::<_, Option<String>>(6)?, r.get::<_, Option<String>>(7)?, r.get::<_, String>(8)?,
                    r.get::<_, i64>(9)?, r.get::<_, Option<String>>(10)?, r.get::<_, Option<String>>(11)?, r.get::<_, Option<String>>(12)?,
                    r.get::<_, Option<String>>(13)?, r.get::<_, Option<String>>(14)?, r.get::<_, Option<String>>(15)?))
            })?
            .collect::<Result<Vec<_>, _>>()?;
        drop(st);
        let mut out = Vec::new();
        for (id, nome, chave, titulo, cargo, empresa, local, pj, estado, etapa, convite, aceite, respondeu, saiu, pulado, desfeito) in linhas {
            let p = pj.and_then(|t| serde_json::from_str::<Value>(&t).ok()).unwrap_or(Value::Null);
            let campo = |col: Option<String>, k: &str| -> String {
                col.filter(|x| !x.is_empty()).unwrap_or_else(|| p.get(k).and_then(|x| x.as_str()).unwrap_or("").to_string())
            };
            let mut v = json!({"contato": id, "nome": nome, "chave": chave, "cargo": campo(cargo, "cargo"), "empresa": campo(empresa, "empresa"),
                               "local": campo(local, "local"), "dentro": estado != FORA, "estado": estado, "etapa": etapa,
                               "convite_em": convite, "aceite_em": aceite, "respondeu_em": respondeu, "saiu_em": saiu});
            // junção 11, passo 2: quem recebeu o convite e ainda espera o aceite, dito pelo motor (a tela não deduz)
            v["esperando_aceite"] = json!(v["estado"] == "ativo" && !v["convite_em"].is_null() && v["aceite_em"].is_null());
            // junção 12, passo 2 (D94 (e)): a pessoa já era conexão e o convite foi pulado (a hora), dito pelo motor
            v["convite_pulado_em"] = json!(pulado);
            // correção da junção 12, passo 2 (quarto acréscimo (ag)): o convite pulado pelo grau guardado foi desfeito porque
            // a página disse que a pessoa não é conexão (a hora), dito pelo motor
            v["pulo_desfeito_em"] = json!(desfeito);
            if v["cargo"] == "" {
                v["cargo"] = json!(titulo);
            }
            if crate::mutante::ativo("M-C26-06c") {
                for k in ["cargo", "empresa", "local"] {
                    v.as_object_mut().unwrap().remove(k);
                }
            }
            out.push(v);
        }
        Ok(out)
    }

    /// Tira a pessoa da campanha pela caixa de seleção (C26-06): nenhum passo dela entra em fila nem sai; o
    /// que estava na fila sai da fila, e o que voltou para quem usa nesta campanha é descartado (D116); o histórico (etapa, convite, aceite, ações e registro) fica. O estado
    /// anterior fica guardado (`fora@<campanha>@<contato>`, a mesma chave da tela de hoje) para a volta.
    pub fn tirar_da_campanha(&self, campanha: i64, contato: i64, quem: Chamador) -> R<bool> {
        let atual = self.estado_do_membro(campanha, contato)?;
        if atual == FORA {
            return Ok(false);
        }
        if crate::mutante::ativo("M-C26-06") {
            self.db.execute("DELETE FROM acoes WHERE campanha = ?1 AND contato = ?2", params![campanha, contato])?;
            self.db.execute("DELETE FROM registro WHERE campanha = ?1 AND contato = ?2", params![campanha, contato])?;
        }
        // D116, décimo sétimo acréscimo (bm): o que voltou para quem usa nesta campanha é descartado e os avisos da pessoa
        // aqui se dão por resolvidos; parada só por isso, a pessoa posta de volta retoma do passo em que estava
        let (voltou, avisos) = if crate::mutante::ativo("M-SV-04") { (vec![], 0) } else { self.descartar_o_que_voltou(Some(campanha), contato)? };
        let guardado = if atual == "pausado" && !voltou.is_empty() && !crate::mutante::ativo("M-SV-10") { "ativo".to_string() } else { atual.clone() };
        self.definir(&format!("fora@{campanha}@{contato}"), &guardado)?;
        if !crate::mutante::ativo("M-C26-06b") {
            self.db.execute("UPDATE membros SET estado = ?1 WHERE campanha = ?2 AND contato = ?3", params![FORA, campanha, contato])?;
            let n = self.db.execute(
                "UPDATE acoes SET estado = 'descartada', erro = 'tirado da campanha' WHERE campanha = ?1 AND contato = ?2 AND estado = 'pendente'",
                params![campanha, contato],
            )?;
            self.registrar("tirado-da-campanha", Some(campanha), Some(contato), json!({"por": por(quem), "estado_antes": atual, "saiu_da_fila": n,
                "o_que_voltou_descartado": voltou, "avisos_resolvidos": avisos}))?;
        }
        Ok(true)
    }

    /// Põe a pessoa de volta na campanha (C26-06). P38 aberta: com a opção construída («pessoa-escolhe»), a
    /// pessoa diz `escolha` = «retomar» (de onde parou, com as esperas contando dali) ou «encerrar» (fica
    /// marcada, sem passos); com «retomar», a escolha não é pedida.
    pub fn por_de_volta(&self, campanha: i64, contato: i64, escolha: Option<&str>, quem: Chamador) -> R<bool> {
        let atual = self.estado_do_membro(campanha, contato)?;
        if atual != FORA {
            return Ok(false);
        }
        let escolha = if crate::mutante::ativo("M-J10-17") { Some("retomar") } else { escolha };
        let escolha = match (self.opcao("P38").as_str(), escolha) {
            ("pessoa-escolhe", None) => return erro("ao pôr de volta, escolha retomar (de onde parou) ou encerrar"),
            (_, Some(e)) if e != "retomar" && e != "encerrar" => return erro("ao pôr de volta: use retomar ou encerrar"),
            (_, Some(e)) => e.to_string(),
            (_, None) => "retomar".into(),
        };
        let antes = self.cfg(&format!("fora@{campanha}@{contato}"))?.unwrap_or_else(|| "ativo".into());
        let novo = if escolha == "encerrar" { ENCERRADO.to_string() } else { antes.clone() };
        self.db.execute("UPDATE membros SET estado = ?1 WHERE campanha = ?2 AND contato = ?3", params![novo, campanha, contato])?;
        self.registrar("posto-de-volta-na-campanha", Some(campanha), Some(contato), json!({"por": por(quem), "escolha": escolha, "estado": novo}))?;
        Ok(true)
    }

    pub fn estado_do_membro(&self, campanha: i64, contato: i64) -> R<String> {
        self.db
            .query_row("SELECT estado FROM membros WHERE campanha = ?1 AND contato = ?2", params![campanha, contato], |r| r.get(0))
            .optional()?
            .ok_or_else(|| Erro("essa pessoa não está nesta campanha".into()))
    }

    // ---------------------------------------------------------------- quem não aceita (C20-08)
    /// Para cada membro de campanha ligada com convite sem aceite há `dias` dias ou mais (contados por dia do
    /// calendário): «sair» tira da campanha como «sem aceite», sem retirar o convite e sem outro passo;
    /// «retirar» põe na fila a retirada do convite (escreve no LinkedIn: espera o «ok» como o convite), e a
    /// pessoa sai quando a retirada sair. Sem escolha, nada acontece (P44: a campanha com convite nem liga).
    pub fn processar_sem_aceite(&self, agora: &Hora) -> R<i64> {
        let mut st = self.db.prepare(
            "SELECT m.campanha, m.contato, m.convite_em FROM membros m JOIN campanhas c ON c.id = m.campanha
             WHERE c.ligada = 1 AND m.estado = 'ativo' AND m.convite_em IS NOT NULL AND m.aceite_em IS NULL ORDER BY m.campanha, m.contato",
        )?;
        let lista = st.query_map([], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, i64>(1)?, r.get::<_, String>(2)?)))?.collect::<Result<Vec<_>, _>>()?;
        drop(st);
        if crate::mutante::ativo("M-C20-08c") {
            return Ok(0);
        }
        let hoje = tempo::dia(agora);
        let mut feitos = 0;
        for (camp, contato, convite_em) in lista {
            if self.cfg(&format!("aceite-a-conferir@{camp}:{contato}"))?.is_some() {
                continue; // o convite sumiu dos pendentes e o aceite ainda se confere: espera a conferência
            }
            let s = self.config_da_campanha(camp)?["sem_aceite"].clone();
            let escolha = texto_de(&s, "escolha");
            let dias = if crate::mutante::ativo("M-C20-08") { 21 } else { s.get("dias").and_then(|x| x.as_i64()).unwrap_or(0) };
            if escolha.is_empty() || dias < 1 {
                continue;
            }
            let limite = tempo::ler(&convite_em)? + chrono::Duration::days(dias);
            if tempo::dia(&limite) > hoje {
                continue;
            }
            // D84 (g): o convite que já sumiu da lista de enviados sem conexão não tem o que retirar: no prazo, a pessoa
            // sai como quem não aceitou (opção «esperar o prazo» do convite sumido), sem pedir retirada à página
            let sumiu = self.cfg(&format!("convite-sem-aceite@{camp}:{contato}"))?.is_some();
            let retirar = (escolha == "retirar" && !sumiu) || crate::mutante::ativo("M-C20-08b");
            if retirar {
                let ja: Option<i64> = self
                    .db
                    .query_row("SELECT id FROM acoes WHERE campanha = ?1 AND contato = ?2 AND tipo = 'retirada' AND estado <> 'descartada'", params![camp, contato], |r| r.get(0))
                    .optional()?;
                if ja.is_none() {
                    self.criar_acao(NovaAcao { campanha: Some(camp), contato, tipo: "retirada", passo: None, texto: String::new(), anexo: None,
                                               origem: "pessoa", estado: "pendente", nao_antes: None })?;
                    feitos += 1;
                }
                if escolha == "retirar" {
                    continue;
                }
            }
            self.sair_sem_aceite(camp, contato, agora, "saiu depois do prazo sem aceite")?;
            feitos += 1;
        }
        Ok(feitos)
    }

    pub(crate) fn sair_sem_aceite(&self, camp: i64, contato: i64, agora: &Hora, como: &str) -> R<()> {
        self.db.execute(
            "UPDATE membros SET estado = ?1, saiu_em = ?2 WHERE campanha = ?3 AND contato = ?4",
            params![SEM_ACEITE, tempo::iso(agora), camp, contato],
        )?;
        self.db.execute(
            "UPDATE acoes SET estado = 'descartada', erro = 'saiu sem aceite' WHERE campanha = ?1 AND contato = ?2 AND estado = 'pendente' AND tipo <> 'retirada'",
            params![camp, contato],
        )?;
        self.registrar("saiu-sem-aceite", Some(camp), Some(contato), json!({"como": como}))?;
        self.legivel(&self.nome_do_contato(contato)?, &format!("saiu da campanha sem aceitar o convite ({como})"));
        Ok(())
    }

    // ---------------------------------------------------------------- relógio do contato (C20-07; P39)
    /// A hora em que o passo com espera de `dias` fica pronto, pelo relógio do contato: a espera conta do mais
    /// recente entre o último toque nosso a essa pessoa (convite, mensagem de campanha ou avulsa, resposta) e a
    /// última resposta dela (P39, opção construída); nunca antes da hora do passo (`pronto`).
    pub fn relogio_do_contato(&self, contato: i64, pronto: Hora, dias: i64) -> R<Hora> {
        let opcao = self.opcao("P39");
        if opcao == "so-o-passo" || crate::mutante::ativo("M-C20-07") {
            return Ok(pronto);
        }
        let filtro = if crate::mutante::ativo("M-C20-07b") { "AND campanha IS NOT NULL" } else { "" };
        let toque: Option<String> = self.db.query_row(
            &format!("SELECT MAX(feita_em) FROM acoes WHERE contato = ?1 AND estado = 'feita' AND tipo IN ('convite', 'mensagem', 'resposta', 'sugestao', 'classificada') {filtro}"),
            params![contato],
            |r| r.get(0),
        )?;
        let resposta: Option<String> = self.db.query_row("SELECT MAX(hora) FROM mensagens WHERE contato = ?1 AND autor = 'contato'", params![contato], |r| r.get(0))?;
        let ler = |x: Option<String>| x.and_then(|t| tempo::ler(&t).ok());
        let (t, r) = (ler(toque), ler(resposta));
        // mutante M-J11-02 (C20-11): a espera contada só da resposta dela
        let opcao = if crate::mutante::ativo("M-J11-02") { "resposta-dela".to_string() } else { opcao };
        let base = match opcao.as_str() {
            "nosso-toque" => t,
            "resposta-dela" => r.or(t),
            _ => match (t, r) {
                (Some(a), Some(b)) => Some(a.max(b)),
                (a, b) => a.or(b),
            },
        };
        Ok(match base {
            Some(b) => pronto.max(b + chrono::Duration::days(dias)),
            None => pronto,
        })
    }

    // ---------------------------------------------------------------- criar campanha automaticamente (C26-07)
    /// O botão «criar campanha automaticamente» (D79): pede à IA, pela interface de IA de sempre, a proposta
    /// inteira a partir da descrição, do público e da região, e grava a campanha DESLIGADA com todos os campos
    /// preenchidos e editáveis. Não escolhe pessoas (P42, opção construída). Proposta com campo vazio não se
    /// grava: o motor não inventa o que a IA deixou em branco, e diz quais faltaram.
    pub fn criar_campanha_automatica(&self, descricao: &str, publico: &str, regiao: &str, quem: Chamador) -> R<Value> {
        if descricao.trim().is_empty() {
            return erro("Escreva a descrição da campanha.");
        }
        let ia = self.ia_em_uso().ok_or_else(|| Erro("Ligue a IA antes: é ela quem propõe a campanha.".into()))?;
        let mut p = Pedido::simples(Tipo::Criar, "campanha");
        p.regras = self.regras_livres()?;
        // junção 9, passo 12: com agenda ligada de onde ler horários, a IA pode propor marcar pela agenda (D79 (e), D82)
        let formas: Vec<&str> = if self.agenda_de_horarios_ligada()? && !crate::mutante::ativo("M-J9-12") { FORMAS_DE_REUNIAO_COM_AGENDA.to_vec() } else { FORMAS_DE_REUNIAO.to_vec() };
        p.campanha = json!({"descricao": descricao.trim(), "publico": publico.trim(), "regiao": regiao.trim(), "campos": CAMPOS_DA_CAMPANHA,
                            "tipos": TIPOS_DE_RESPOSTA, "acoes": ACOES_DE_RESPOSTA, "formas_de_reuniao": formas,
                            "escolhas_sem_aceite": ["sair", "retirar"], "passos": passos_no_pedido()});
        let mut proposta = match ia.pedir(&p)? {
            Resposta::Proposta { campanha } => campanha,
            Resposta::PassoAoHumano { motivo } => return erro(format!("a IA passou ao humano: {motivo}")),
            outra => return erro(format!("a IA não devolveu a proposta da campanha: {outra:?}")),
        };
        if crate::mutante::ativo("M-C26-07b") {
            proposta["tom"] = json!("");
        }
        // junção 18 ((ba)): texto ou instrução num passo de visita ou de convite não recusa a campanha inteira
        let ajustes = ajustar_passos_da_proposta(&mut proposta);
        let vazio = |k: &str| match proposta.get(k) {
            Some(Value::String(s)) => s.trim().is_empty(),
            Some(Value::Array(a)) => a.is_empty(),
            Some(Value::Object(o)) => o.is_empty(),
            _ => true,
        };
        let faltam: Vec<&str> = CAMPOS_DA_CAMPANHA.iter().copied().filter(|k| vazio(k)).collect();
        if !faltam.is_empty() {
            self.registrar("recusa", None, None, json!({"pedido": "criar campanha automaticamente", "motivo": "proposta com campos vazios", "vazios": faltam}))?;
            return erro(format!("a proposta da IA deixou campos vazios ({}); nada foi gravado", faltam.join(", ")));
        }
        // nome único: a proposta pode repetir o nome de outra campanha
        let mut nome = texto_de(&proposta, "nome");
        let mut n = 2;
        while self.db.query_row("SELECT 1 FROM campanhas WHERE nome = ?1", params![nome], |_| Ok(())).optional()?.is_some() {
            nome = format!("{} ({n})", texto_de(&proposta, "nome"));
            n += 1;
        }
        proposta["nome"] = json!(nome);
        let id = self.nova_campanha(&proposta, quem)?;
        let mut bf = json!({});
        for k in CAMPOS_DO_BRIEFING {
            bf[k] = proposta[k].clone();
        }
        self.definir(&format!("proposta@{id}"), &bf.to_string())?;
        let pessoas = self.pessoas_da_proposta(id, &proposta, publico, regiao)?;
        self.registrar("campanha-automatica", Some(id), None, json!({"por": por(quem), "pessoas": pessoas, "ajustes": ajustes}))?;
        let mut v = self.campanha(id)?;
        if !ajustes.is_empty() && !crate::mutante::ativo("M-J18-07") {
            v["ajustes"] = json!(ajustes);
            v["ajustado"] = json!(frase_dos_ajustes(&ajustes));
        }
        v["pessoas_postas"] = pessoas;
        Ok(v)
    }

    /// D80, item 5: a campanha criada pelo botão também pede as pessoas ao acesso (a busca pelos termos da proposta, ou
    /// pelo público e a região) e as põe na campanha DESMARCADAS (fora da campanha, como a caixa de seleção sem marca),
    /// sem visitar, convidar ou escrever a ninguém: a campanha nasce desligada e quem está desmarcado não entra em
    /// fila. Quem está na lista de nunca contatar não entra. Sem acesso que busque (ou com a busca falhando), a campanha
    /// fica só com os campos e o motivo vai em `motivo`. Com a escolha «so-campos», não busca.
    fn pessoas_da_proposta(&self, id: i64, proposta: &Value, publico: &str, regiao: &str) -> R<Value> {
        if self.opcao("P42") == "so-campos" {
            return Ok(json!({"postas": 0, "motivo": "a escolha em vigor é preencher só os campos"}));
        }
        let termos = {
            let t = texto_de(proposta, "busca");
            if t.is_empty() { format!("{} {}", publico.trim(), regiao.trim()).trim().to_string() } else { t }
        };
        if termos.is_empty() {
            return Ok(json!({"postas": 0, "motivo": "sem público nem região para buscar pessoas"}));
        }
        let achadas = match self.acesso.buscar_pessoas(&termos) {
            Ok(v) => v,
            Err(f) => {
                let motivo = match &f {
                    crate::acesso::Falha::Recusa(m) if m.starts_with(AINDA_NAO_DISPONIVEL) => "o acesso ao LinkedIn ligado ainda não busca pessoas; a campanha ficou só com os campos".to_string(),
                    crate::acesso::Falha::Recusa(m) if m.contains("nenhum acesso") => "nenhum acesso ao LinkedIn ligado; a campanha ficou só com os campos".to_string(),
                    _ => "a busca de pessoas não terminou; a campanha ficou só com os campos".to_string(),
                };
                return Ok(json!({"postas": 0, "motivo": motivo, "termos": termos}));
            }
        };
        self.importar_pessoas(&achadas, "campanha-automatica")?;
        let mut postas = 0;
        for p in &achadas {
            let Some(chave) = crate::acesso::chave_do_perfil(&p.perfil_url) else { continue };
            let Some(contato) = self.db.query_row("SELECT id FROM contatos WHERE chave = ?1", params![chave], |r| r.get::<_, i64>(0)).optional()? else { continue };
            if self.bloqueado(contato)? {
                continue;
            }
            let estado = if crate::mutante::ativo("M-D80-5") { "ativo" } else { FORA }; // mutante: entra marcada
            let agora = crate::tempo::iso(&self.agora());
            let n = self.db.execute(
                "INSERT OR IGNORE INTO membros (campanha, contato, etapa, pronto_em, estado) VALUES (?1, ?2, 0, ?3, ?4)",
                params![id, contato, agora, estado],
            )?;
            if n == 1 {
                self.definir(&format!("fora@{id}@{contato}"), "ativo")?;
                postas += 1;
            }
        }
        Ok(json!({"postas": postas, "desmarcadas": true, "termos": termos, "motivo": Value::Null}))
    }

    // ---------------------------------------------------------------- a conta que assina (C43-06)
    /// Confere a conta entrada no navegador (`conta_ligada` do acesso) contra a guardada. Trocou: a guardada
    /// passa a ser a nova, toda ação pendente ganha a ficha com a conta nova (o «ok» dado na outra conta deixa
    /// de valer, item 39) e fica no registro. Devolve verdadeiro quando trocou.
    pub fn perceber_conta(&self) -> R<bool> {
        if crate::mutante::ativo("M-C43-06") {
            return Ok(false);
        }
        let Ok(Some(ligada)) = self.acesso.conta_ligada() else { return Ok(false) };
        self.guardar_conta_lida(&ligada)
    }

    /// Junção 7, passo 4: a conta entrada no LinkedIn, perguntada ao acesso na hora (a mesma operação de leitura
    /// `conta_ligada` que o envio usa antes de cada ação), para a tela dizer a conta logo ao ligar o acesso, sem esperar
    /// a primeira ação. Guarda como o envio guardaria (`perceber_conta`: trocou, o «ok» dado na outra deixa de valer).
    /// `{lida: true, conta, mudou}` ou `{lida: false, conta (a guardada, talvez vazia), motivo}`: «não sei» nunca vira
    /// «a conta é esta».
    pub fn perguntar_conta_entrada(&self) -> R<Value> {
        let guardada = self.conta();
        match self.acesso.conta_ligada() {
            Ok(Some(c)) if !c.trim().is_empty() => {
                if crate::mutante::ativo("M-J7-04") {
                    return Ok(json!({"lida": false, "conta": guardada, "motivo": "(mutante) a conta perguntada não foi guardada"}));
                }
                let mudou = self.guardar_conta_lida(&c)?;
                Ok(json!({"lida": true, "conta": self.conta(), "mudou": mudou}))
            }
            Ok(_) => Ok(json!({"lida": false, "conta": guardada,
                               "motivo": "o acesso ligado não sabe dizer a conta entrada; ela é lida na primeira ação com o acesso ligado"})),
            Err(f) => Ok(json!({"lida": false, "conta": guardada, "falha": crate::acesso::tipo_da_falha(&f),
                                "motivo": "a conta entrada não pôde ser lida agora; ela é lida na primeira ação com o acesso ligado"})),
        }
    }

    /// Guarda a conta lida no navegador, se mudou (o corpo de `perceber_conta`).
    fn guardar_conta_lida(&self, ligada: &str) -> R<bool> {
        let ligada = ligada.trim().to_string();
        let guardada = self.conta();
        if ligada.is_empty() || ligada == guardada {
            return Ok(false);
        }
        self.definir("conta", &ligada)?;
        let pendentes: Vec<i64> = {
            let mut st = self.db.prepare("SELECT id FROM acoes WHERE estado = 'pendente'")?;
            let v = st.query_map([], |r| r.get::<_, i64>(0))?.collect::<Result<Vec<_>, _>>()?;
            v
        };
        for id in pendentes {
            let f = self.ficha_da_acao(id)?;
            self.db.execute("UPDATE acoes SET ficha = ?1, conta = ?2 WHERE id = ?3", params![f, ligada, id])?;
        }
        self.registrar("conta-trocada", None, None, json!({"antes": guardada, "agora": ligada}))?;
        self.legivel("sistema", &format!("a conta entrada no navegador mudou de {guardada} para {ligada}: o «ok» dado antes não vale para ela"));
        Ok(true)
    }
}

/// Junção 18 (décimo primeiro acréscimo à nota do gerente à D89, (ba)): a proposta da IA com texto ou instrução num passo
/// que não os leva não é recusada inteira. Visita: o texto e a instrução saem. Convite: o texto vira a nota quando a nota
/// veio vazia (e a IA não ficou de escrevê-la); senão, sai; a instrução sai (escolha do executor: a nota é texto fixo ou
/// escrita pela IA, e uma instrução não é texto a mandar). Devolve, passo a passo, o que foi ajustado, na forma que a
/// campanha diz à pessoa.
pub fn ajustar_passos_da_proposta(proposta: &mut Value) -> Vec<String> {
    let mut ajustes = Vec::new();
    if crate::mutante::ativo("M-J18-05") {
        return ajustes; // mutante: o código de antes (a proposta segue como veio, e o passo recusa a campanha inteira)
    }
    let Some(passos) = proposta.get_mut("passos").and_then(|p| p.as_array_mut()) else { return ajustes };
    for (i, p) in passos.iter_mut().enumerate() {
        let Some(o) = p.as_object_mut() else { continue };
        let tem = |o: &serde_json::Map<String, Value>, k: &str| o.get(k).and_then(|x| x.as_str()).map(|s| !s.trim().is_empty()).unwrap_or(false);
        let tipo = o.get("tipo").and_then(|x| x.as_str()).unwrap_or("").to_string();
        let n = i + 1;
        match tipo.as_str() {
            "visitar" => {
                let mut tirados = Vec::new();
                if tem(o, "texto") {
                    tirados.push("o texto");
                }
                if tem(o, "instrucao") {
                    tirados.push("a instrução");
                }
                o.remove("texto");
                o.remove("instrucao");
                if !tirados.is_empty() {
                    ajustes.push(format!("passo {n} (visita): visita não leva texto, e o sistema tirou {} que a IA pôs", tirados.join(" e ")));
                }
            }
            "convite" => {
                if tem(o, "texto") {
                    let texto = o.get("texto").and_then(|x| x.as_str()).unwrap_or("").trim().to_string();
                    let nota_ia = o.get("nota_ia").and_then(|x| x.as_bool()).unwrap_or(false);
                    if !tem(o, "nota") && !nota_ia && !crate::mutante::ativo("M-J18-06") {
                        o.insert("nota".into(), json!(texto));
                        ajustes.push(format!("passo {n} (convite): o texto que a IA pôs virou a nota do convite"));
                    } else {
                        ajustes.push(format!("passo {n} (convite): a IA pôs um texto além da nota; ficou a nota, e o sistema tirou o texto"));
                    }
                }
                if tem(o, "instrucao") {
                    ajustes.push(format!("passo {n} (convite): o convite leva só a nota, e o sistema tirou a instrução que a IA pôs"));
                }
                o.remove("texto");
                o.remove("instrucao");
            }
            _ => {}
        }
    }
    ajustes
}

/// Junção 18 ((ba)): a frase que a campanha criada diz à pessoa quando a proposta da IA foi ajustada.
pub fn frase_dos_ajustes(ajustes: &[String]) -> String {
    format!("A IA pôs texto onde o passo não leva, e o sistema ajustou antes de criar a campanha: {}. Confira os passos antes de ligar.", ajustes.join("; "))
}

/// Junção 18 ((ba)): o que o pedido de criar diz dos passos, com o que cada tipo leva (visita não leva texto).
pub fn passos_no_pedido() -> &'static str {
    if crate::mutante::ativo("M-J18-08") {
        return "lista de {tipo: visitar|convite|mensagem|acompanhamento, dias, nota|texto|instrucao}"; // mutante: o pedido de antes
    }
    "lista de {tipo: visitar|convite|mensagem|acompanhamento, dias, e o que o tipo leva}: visita não leva texto (no passo visitar, só dias); convite leva «nota» (o texto fixo da nota) ou «nota_ia»: true (a IA escreve a nota na hora), nunca «texto» nem «instrucao»; mensagem e acompanhamento levam «texto» (fixo) ou «instrucao» (para a IA escrever), um dos dois"
}

pub(crate) fn por(quem: Chamador) -> &'static str {
    if quem == Chamador::Tela {
        "tela"
    } else {
        "comando"
    }
}
