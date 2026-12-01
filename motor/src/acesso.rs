//! Acesso ao canal (encaixe). O motor pede operações; quem as cumpre é o acesso ligado: a extensão do
//! Chrome (parte 4, o único acesso de verdade, D46) ou o acesso de ensaio, que fala com o LinkedIn de
//! mentira pelas mesmas operações. Trocar o acesso não muda o motor (itens 8, 30, 65).
//!
//! As operações são as que a extensão terá: ler a busca aberta na aba, ler um perfil (abrir o perfil
//! é a visita), mandar convite com ou sem nota, mandar mensagem (com anexo), ler a lista de conversas,
//! abrir uma conversa e ler os convites ainda pendentes. Nenhuma lê cookie, senha ou sessão (itens 37
//! e 56): o acesso devolve só os campos abaixo.

use crate::erro::{Erro, R};
use crate::html::Doc;
use crate::http;
use serde_json::{json, Value};
use std::sync::Mutex;

#[derive(Debug, Clone, PartialEq)]
pub struct ResultadoBusca {
    pub nome: String,
    pub perfil_url: String,
    pub grau: Option<u8>,
    pub titulo: String,
}

#[derive(Debug, Clone, Default, PartialEq)]
pub struct Perfil {
    pub nome: String,
    pub titulo: String,
    pub sobre: String,
    pub destaques: Vec<String>,
    pub servicos: Vec<String>,
    pub publicacoes: Vec<String>,
    /// Cargo, empresa e local do topo do perfil (D78, C17-01), quando o acesso os lê; vazio = não lido.
    pub cargo: String,
    pub empresa: String,
    pub local: String,
    /// D118 (décimo nono acréscimo (br)): o grau da conexão (1, 2 ou 3) que a leitura do perfil mostrou, quando o acesso o
    /// lê (a extensão: o texto de grau que aparece no topo); `None` = não lido. O motor o guarda no contato na visita; não
    /// entra no `json` do perfil guardado.
    pub grau: Option<u8>,
}

/// Uma pessoa lida numa busca ou lista aberta, com os campos que vierem (item 19; C26-06): o que o acesso
/// não leu fica vazio.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct PessoaLida {
    pub nome: String,
    pub perfil_url: String,
    pub cargo: String,
    pub empresa: String,
    pub local: String,
}

/// O começo do motivo de toda recusa de operação que o acesso ligado ainda não tem (implementação padrão das
/// operações acrescentadas): o motor a mostra como «ainda não disponível», sem erro da ação.
pub const AINDA_NAO_DISPONIVEL: &str = "ainda não disponível";

/// O que o acesso viu quando a pessoa já é conexão (junção 12, passo 2; D94 (a)).
pub const JA_CONEXAO_PELO_PERFIL: &str = "o perfil não tem o controle de convidar, tem o link de mensagem do dono, e a pessoa está na lista de conexões";

impl Perfil {
    pub fn json(&self) -> Value {
        let mut v = json!({"nome": self.nome, "titulo": self.titulo, "sobre": self.sobre, "destaques": self.destaques,
               "servicos": self.servicos, "publicacoes": self.publicacoes});
        for (k, x) in [("cargo", &self.cargo), ("empresa", &self.empresa), ("local", &self.local)] {
            if !x.is_empty() {
                v[k] = json!(x);
            }
        }
        v
    }
    pub fn de_json(v: &Value) -> Perfil {
        let lista = |k: &str| -> Vec<String> {
            v.get(k).and_then(|x| x.as_array()).map(|a| a.iter().filter_map(|s| s.as_str().map(String::from)).collect()).unwrap_or_default()
        };
        let txt = |k: &str| v.get(k).and_then(|x| x.as_str()).unwrap_or("").to_string();
        Perfil { nome: txt("nome"), titulo: txt("titulo"), sobre: txt("sobre"), destaques: lista("destaques"),
                 servicos: lista("servicos"), publicacoes: lista("publicacoes"), cargo: txt("cargo"), empresa: txt("empresa"),
                 local: txt("local"), grau: v.get("grau").and_then(|x| x.as_u64()).filter(|g| (1..=3).contains(g)).map(|g| g as u8) }
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct ItemConversa {
    pub conversa: String,
    pub nome: String,
    pub trecho: String,
    pub hora: String,
    pub nao_lida: bool,
    pub patrocinada: bool,
}

#[derive(Debug, Clone, PartialEq)]
pub struct MensagemLida {
    pub urn: String,
    pub do_contato: bool,
    pub texto: String,
    pub hora: String,
    pub anexo: Option<String>,
    /// a mensagem tem imagem (medida de 24/11/2026: a imagem enviada aparece sem nome de arquivo; `anexo` fica nulo e nenhum
    /// nome se inventa). Mensagem com anexo = `anexo` com o nome ou `imagem`.
    pub imagem: bool,
}

#[derive(Debug, Clone)]
pub struct Anexo {
    pub nome: String,
    pub tipo: String,
    pub bytes: Vec<u8>,
}

/// Para onde vai a mensagem: a conversa já conhecida ou o perfil (chave) do contato.
#[derive(Debug, Clone)]
pub enum Destino {
    Conversa(String),
    Pessoa(String),
}

#[derive(Debug, Clone)]
pub struct Recibo {
    pub urn: Option<String>,
    pub conversa: Option<String>,
}

/// O começo do motivo da recusa que a página deu ao convite, com o texto dela entre «» (extensão 0.17.0: `{falha:
/// recusa, texto_da_pagina, motivo}`, com o motivo «a página recusou o convite: «…»; nada foi enviado»).
pub const RECUSA_DA_PAGINA: &str = "a página recusou o convite:";

/// O texto que a página deu na recusa, tirado do motivo (o que está entre o primeiro «« e o último »»).
/// A recusa da página porque a pessoa não é conexão (correção da junção 12, passo 2; quarto acréscimo (ag)): a mensagem a
/// quem não está conectado. No LinkedIn de mentira, o código «sem-conexao»; a forma que a extensão dá na página de verdade
/// não está medida (fica para a rodada da extensão, como a D94 (f)).
pub fn recusa_por_nao_ser_conexao(f: &Falha) -> bool {
    matches!(f, Falha::Recusa(t) if t.starts_with("sem-conexao"))
}

pub fn texto_da_recusa(motivo: &str) -> Option<String> {
    let resto = motivo.strip_prefix(RECUSA_DA_PAGINA)?.trim_start();
    let resto = resto.strip_prefix('«')?;
    let fim = resto.rfind('»')?;
    Some(resto[..fim].to_string())
}

/// A frase que a falha de não achar um controle da página diz à pessoa (D90; nota do gerente à D89 (t)): nesta primeira
/// versão o sistema acha os botões e os avisos do LinkedIn pelos textos em português, e com a página em outro idioma
/// ele não os acha.
pub const IDIOMA_PODE_SER_A_CAUSA: &str = "O idioma da página pode ser a causa: o sistema acha os botões e os avisos do LinkedIn pelos textos em português. Se o seu LinkedIn estiver em outro idioma, mude para português nas configurações do LinkedIn e tente de novo.";

/// A frase da primeira abertura, da Ajuda e do guia de instalação (D90): o LinkedIn da pessoa precisa estar em português.
pub const LINKEDIN_EM_PORTUGUES: &str = "O seu LinkedIn precisa estar em português. Nesta primeira versão, o sistema acha os botões e os avisos da página pelos textos em português; com o LinkedIn em outro idioma, convites e mensagens não saem. Se o seu estiver em outro idioma, mude para português nas configurações do LinkedIn antes de ligar o acesso.";

/// O motivo de «não achei» com a frase do idioma no fim (o defeito plantado M-J10-04 a tira).
pub fn com_o_idioma(motivo: &str) -> String {
    if crate::mutante::ativo("M-J10-04") {
        return motivo.to_string();
    }
    format!("{} {IDIOMA_PODE_SER_A_CAUSA}", motivo.trim_end())
}

/// O que o canal respondeu quando a operação não saiu.
#[derive(Debug, Clone, PartialEq)]
pub enum Falha {
    /// O canal pede verificação: parar tudo e chamar a pessoa (item 25).
    Verificacao,
    /// O canal avisou limite: parar e chamar a pessoa (item 25).
    Limite,
    /// Recusa comum (pessoa sem conexão, conversa patrocinada etc.): a ação falha, sem recibo.
    Recusa(String),
    /// Sem resposta do canal.
    Rede(String),
    /// A página não carregou (ou não terminou de carregar) no prazo: leitura ou ação que não aconteceu,
    /// tenta-se de novo na rodada seguinte; não é erro da ação nem «não há» (junção motor e extensão).
    NaoCarregou(String),
    /// A página carregou, mas o lugar onde a coisa mora não apareceu: nunca vira lista vazia nem «ninguém
    /// respondeu»; tenta-se de novo na rodada seguinte, sem contar como erro da ação.
    NaoAchei(String),
    /// A nota do convite é maior que o limite de caracteres que a página diz (décima segunda medida: «Restrinja
    /// a nota pessoal a 300 caracteres.»; 200 na conta grátis). Leva o limite lido. Nada saiu: a ação volta para
    /// a pessoa, sem contar como erro da IA nem do envio.
    NotaLonga(u32),
    /// O LinkedIn não deixa convidar de novo quem teve o convite retirado há menos de 3 semanas (vigésima quarta
    /// medida: «Você pode reenviar um convite 3 semanas após retirá-lo.»). Nada saiu; não é passageira: o motor não
    /// repete a tentativa e só volta a pôr convite a essa pessoa na fila 21 dias depois da retirada. Acréscimo
    /// (junção 3); leva o motivo que o acesso leu.
    RetiradoHaPouco(String),
    /// Junção 12, passo 2 (D94 (a)): a pessoa já é conexão: o perfil não tem o controle de convidar e tem o link de
    /// mensagem do dono (ou a página disse que já são conectados). Nada saiu; não é falha: o motor pula o convite, dá a
    /// pessoa como quem aceitou naquele momento e segue para o próximo passo. Leva o que o acesso viu.
    JaConexao(String),
}

/// O tipo da falha numa palavra, para a tela dizer o que fazer sem ler o texto (junção 4): «acesso-desligado»,
/// «extensao-nao-respondeu», «busca-escondida», «sem-busca-aberta», «ainda-nao-disponivel», «verificacao»,
/// «limite», «nao-carregou», «nao-achei», «rede», «nota-longa», «retirado-ha-pouco» ou «recusa».
pub fn tipo_da_falha(f: &Falha) -> &'static str {
    match f {
        Falha::Verificacao => "verificacao",
        Falha::Limite => "limite",
        Falha::NotaLonga(_) => "nota-longa",
        Falha::RetiradoHaPouco(_) => "retirado-ha-pouco",
        Falha::JaConexao(_) => "ja-conexao",
        Falha::Rede(_) => "rede",
        Falha::NaoAchei(_) => "nao-achei",
        Falha::NaoCarregou(t) if t.starts_with("a extensão não respondeu") => "extensao-nao-respondeu",
        Falha::NaoCarregou(t) if t.contains("a importação não terminou") && !crate::mutante::ativo("M-J26") => "busca-escondida",
        Falha::NaoCarregou(_) => "nao-carregou",
        Falha::Recusa(t) if t.starts_with(AINDA_NAO_DISPONIVEL) => "ainda-nao-disponivel",
        Falha::Recusa(t) if t.contains("acesso ao LinkedIn está desligado") || t.starts_with("nenhum acesso") => "acesso-desligado",
        Falha::Recusa(t) if t.contains("nenhuma aba") => "sem-busca-aberta",
        Falha::Recusa(_) => "recusa",
    }
}

impl Falha {
    /// «Não carregou» e «não achei»: a página não deixou ler ou agir agora (passageiro).
    pub fn passageira(&self) -> bool {
        matches!(self, Falha::NaoCarregou(_) | Falha::NaoAchei(_))
    }
}

impl From<Erro> for Falha {
    fn from(e: Erro) -> Self {
        Falha::Rede(e.0)
    }
}

pub type RA<T> = Result<T, Falha>;

/// A conversa aberta com o que diz de quem ela é. `conversa`: o identificador da conversa (o da página,
/// quando a lista só deu uma chave do item); `perfil`: o perfil do outro participante (a chave do endereço
/// do perfil ou o identificador interno da pessoa), lido na página da conversa, nunca pelo nome mostrado.
#[derive(Debug, Clone, PartialEq, Default)]
pub struct ConversaAberta {
    pub conversa: Option<String>,
    pub perfil: Option<String>,
    pub mensagens: Vec<MensagemLida>,
}

pub trait Acesso {
    fn tipo(&self) -> &'static str;
    fn ler_busca_aberta(&self) -> RA<Vec<ResultadoBusca>>;
    fn ler_perfil(&self, chave: &str) -> RA<Perfil>;
    fn enviar_convite(&self, chave: &str, nota: Option<&str>) -> RA<Recibo>;
    fn enviar_mensagem(&self, destino: &Destino, texto: &str, anexo: Option<&Anexo>) -> RA<Recibo>;
    fn ler_lista_conversas(&self) -> RA<Vec<ItemConversa>>;
    fn abrir_conversa(&self, conversa: &str) -> RA<Vec<MensagemLida>>;
    fn ler_convites_pendentes(&self) -> RA<Vec<String>>;

    /// Abre a conversa pela chave do item da lista (que pode não ser o identificador da conversa: na
    /// página de verdade o item da lista não traz identificador) e devolve o identificador e o perfil do
    /// outro participante. `pessoa`: a chave do perfil esperado, quando o motor já sabe de quem deveria
    /// ser; o acesso pode recusar sem ler se a conversa for de outra pessoa. Acréscimo com implementação
    /// padrão (o acesso que não sabe o perfil devolve `perfil: None`, e o motor não liga a conversa a
    /// contato nenhum por isso).
    fn abrir_conversa_conferida(&self, chave_do_item: &str, pessoa: Option<&str>) -> RA<ConversaAberta> {
        let _ = pessoa;
        let mensagens = self.abrir_conversa(chave_do_item)?;
        Ok(ConversaAberta { conversa: Some(chave_do_item.to_string()), perfil: None, mensagens })
    }

    /// O perfil do outro participante de uma conversa da lista, sem abrir a conversa nem mudar lida ou não
    /// lida. Acréscimo com implementação padrão `None` («não sei»): sem ele, conversa que o motor nunca viu
    /// fica de dono desconhecido e, com a sugestão fora de campanha desligada, não se abre.
    fn perfil_da_conversa(&self, chave_do_item: &str) -> RA<Option<String>> {
        let _ = chave_do_item;
        Ok(None)
    }

    /// Manda a mensagem só se a conversa de destino for de `pessoa` (a chave do perfil do contato): o
    /// acesso confere o participante antes de escrever e recusa (`Falha::Recusa`) se for outra pessoa,
    /// mesmo de mesmo nome. Acréscimo com implementação padrão: o acesso que não confere manda como
    /// `enviar_mensagem`.
    fn enviar_mensagem_conferida(&self, destino: &Destino, pessoa: &str, texto: &str, anexo: Option<&Anexo>) -> RA<Recibo> {
        let _ = pessoa;
        self.enviar_mensagem(destino, texto, anexo)
    }

    /// O identificador interno da pessoa (na página de verdade, o que começa por «ACo», o mesmo do
    /// `recipient` do link «Enviar mensagem» do perfil e do link do participante na página da conversa)
    /// cujo perfil tem a chave `chave`, quando o acesso o sabe (de uma leitura do perfil). Acréscimo com
    /// implementação padrão `None`: o motor guarda o que vier na coluna `perfil_id` do contato e confere o
    /// dono da conversa por ela, nunca pelo nome.
    fn id_interno_do_perfil(&self, chave: &str) -> RA<Option<String>> {
        let _ = chave;
        Ok(None)
    }

    /// O item da lista de conversas traz só uma chave do item, que muda quando o item muda (a página de
    /// verdade não tem identificador no item; medido em 19/11/2026), e não o identificador da conversa?
    /// Padrão `false` (o item traz o identificador, como no acesso de ensaio). Com `true`, o motor nunca
    /// guarda conversa pela chave do item: usa a chave só para pedir a abertura e guarda a conversa pelo
    /// identificador do endereço que a abertura devolve.
    fn lista_sem_identificador(&self) -> bool {
        false
    }

    /// O caminho da primeira mensagem a quem ainda não tem conversa («pagina-nova» ou «bolha»), como a
    /// pessoa escolheu no motor; `None` = o padrão do acesso. Acréscimo com implementação padrão que não
    /// faz nada (o acesso de ensaio tem um caminho só).
    fn escolher_primeira_mensagem(&self, caminho: Option<&str>) -> RA<()> {
        let _ = caminho;
        Ok(())
    }

    /// O limite de caracteres da nota do convite que a página disse no último convite com nota (`None` =
    /// ainda não lido ou o acesso não sabe). Acréscimo com implementação padrão `None`; o motor guarda o que
    /// vier, por conta.
    fn limite_da_nota(&self) -> RA<Option<u32>> {
        Ok(None)
    }

    /// O convite à pessoa cujo perfil tem a chave `chave` foi aceito? Décima sexta medida: só quando o endereço
    /// do perfil dela está na LISTA DE CONEXÕES (o perfil engana: grau escrito e link de mensagem aparecem também
    /// para quem não aceitou). Sumir da lista de pendentes não basta (recusado ou retirado também some).
    /// `Some(true)` está na lista de conexões; `Some(false)` não está nem nela nem na de convites enviados, as duas
    /// lidas inteiras (recusado ou retirado); `None` ainda pendente (está na de convites enviados) ou o acesso não
    /// sabe dizer. Lista que não carregou inteira é falha, nunca resposta. NÃO abre o perfil (não é visita).
    /// Acréscimo com implementação padrão `None`: o motor só dá por aceito o que o acesso confirmar.
    fn convite_aceito(&self, chave: &str) -> RA<Option<bool>> {
        let _ = chave;
        Ok(None)
    }

    /// O mesmo `convite_aceito`, com a data do convite (`desde`, como o motor a guarda) e o nome da pessoa (`nome`),
    /// para o acesso procurar a pessoa sem aba à vista (vigésima medida, 20/11/2026: numa aba nunca mostrada a lista de
    /// conexões só traz as 10 primeiras; fora delas, a busca de pessoas só de 1º grau pelo nome, conferindo a chave do
    /// cartão). Sem nome para buscar o acesso devolve falha, nunca «não aceitou». Acréscimo (junção 2) com implementação
    /// padrão: `convite_aceito(chave)`, sem a data e o nome.
    fn convite_aceito_com(&self, chave: &str, desde: Option<&str>, nome: Option<&str>) -> RA<Option<bool>> {
        let _ = (desde, nome);
        self.convite_aceito(chave)
    }

    /// Retira o convite ainda pendente à pessoa cujo perfil tem a chave `chave` (C20-08: a escolha «retirar o
    /// convite» para quem não aceita). Escreve no LinkedIn: o motor só a pede com o «ok» que o modo da campanha
    /// pedir. Acréscimo com implementação padrão que recusa com «ainda não disponível» (`AINDA_NAO_DISPONIVEL`):
    /// a extensão de hoje não tem a operação, e o motor devolve a ação à pessoa, sem erro do envio.
    fn retirar_convite(&self, chave: &str) -> RA<Recibo> {
        let _ = chave;
        Err(Falha::Recusa(format!("{AINDA_NAO_DISPONIVEL}: retirar o convite (o acesso ligado não tem esta operação)")))
    }

    /// Busca pessoas por termos (o público e a região da campanha criada pelo botão; D80, item 5) e devolve o que a
    /// página de resultados mostra, sem visitar, convidar nem escrever a ninguém. Acréscimo (junção 3) com
    /// implementação padrão que recusa com «ainda não disponível»: a campanha automática fica só com os campos e diz
    /// por quê.
    fn buscar_pessoas(&self, termos: &str) -> RA<Vec<PessoaLida>> {
        let _ = termos;
        Err(Falha::Recusa(format!("{AINDA_NAO_DISPONIVEL}: buscar pessoas (o acesso ligado não tem esta operação)")))
    }

    /// A pergunta com nome próprio «está respondendo?»: o acesso responde sem ler nem mexer em página nenhuma
    /// (`{"respondendo": true, ...}`, com a versão quando sabe). Acréscimo (junção 4) com implementação padrão que
    /// recusa com «ainda não disponível».
    fn esta_respondendo(&self) -> RA<serde_json::Value> {
        Err(Falha::Recusa(format!("{AINDA_NAO_DISPONIVEL}: perguntar se está respondendo (o acesso ligado não tem esta operação)")))
    }

    /// A mesma pergunta com um prazo dado (acabamento da agenda; pedido da tela: o botão «Testar a extensão» não
    /// fica parado o prazo longo das leituras). Sem resposta no prazo: `Falha::NaoCarregou` com «não respondeu no
    /// prazo». Acréscimo com implementação padrão que pergunta pela `esta_respondendo`, sem prazo próprio: o acesso
    /// que fala com a extensão a sobrescreve para pedir com o prazo (a ligação já pede cada operação com um prazo).
    fn esta_respondendo_em(&self, prazo: std::time::Duration) -> RA<serde_json::Value> {
        let _ = prazo;
        self.esta_respondendo()
    }

    /// A caixa do Sales Navigator (vigésima segunda e vigésima sétima medidas): a lista de conversas, cada uma com o
    /// identificador da caixa, o nome, o trecho da última mensagem e a hora do item; lista vazia só quando a página
    /// diz que a caixa está vazia (a caixa que não carregou é falha, nunca lista vazia). Só lê. Acréscimo (junção 5)
    /// com implementação padrão que recusa com «ainda não disponível»: o motor então não olha a caixa.
    fn ler_caixa_sales(&self) -> RA<Vec<ItemConversa>> {
        Err(Falha::Recusa(format!("{AINDA_NAO_DISPONIVEL}: ler a caixa do Sales Navigator (o acesso ligado não tem esta operação)")))
    }

    /// Abre uma conversa da caixa do Sales Navigator pelo identificador e devolve as mensagens, com o autor pela forma
    /// medida («Você» ou o nome da pessoa). Só lê. Acréscimo (junção 5) com implementação padrão «ainda não disponível».
    fn abrir_conversa_sales(&self, conversa: &str) -> RA<Vec<MensagemLida>> {
        let _ = conversa;
        Err(Falha::Recusa(format!("{AINDA_NAO_DISPONIVEL}: abrir conversa da caixa do Sales Navigator (o acesso ligado não tem esta operação)")))
    }

    /// Responde numa conversa da caixa do Sales Navigator que JÁ EXISTE e em que a pessoa já respondeu, com o texto e
    /// o anexo numa mensagem só; `nome` é o nome da pessoa, conferido na conversa antes de escrever. Nunca inicia
    /// mensagem paga nova: sem a resposta da pessoa na conversa, recusa e nada sai. Escreve no LinkedIn: o motor só a
    /// pede com o «ok» que o modo da campanha pedir. Acréscimo (junção 5) com implementação padrão «ainda não
    /// disponível» (a ação volta para a pessoa, sem erro do envio).
    fn responder_sales(&self, conversa: &str, nome: &str, texto: &str, anexo: Option<&Anexo>) -> RA<Recibo> {
        let _ = (conversa, nome, texto, anexo);
        Err(Falha::Recusa(format!("{AINDA_NAO_DISPONIVEL}: responder na caixa do Sales Navigator (o acesso ligado não tem esta operação)")))
    }

    /// Itens 86 e 87 (junção 5): as regras aprendidas em uso, `{campo: regra}`, entregues pelo motor; o acesso acha
    /// cada campo pela regra em uso e, sem ela, pela do programa. Quando não acha, devolve `NaoAchei` com
    /// «campo «<campo>»: …» (`regras::falha_de_campo`). Padrão: não faz nada (o acesso sem regras aprendidas).
    fn usar_regras(&self, regras: &Value) -> RA<()> {
        let _ = regras;
        Ok(())
    }

    /// O retrato do pedaço da página onde o campo mora, para a IA achar o campo (vai no conteúdo do pedido). Padrão:
    /// «ainda não disponível».
    fn retrato_para_achar(&self, campo: &str, alvo: &str) -> RA<String> {
        let _ = (campo, alvo);
        Err(Falha::Recusa(format!("{AINDA_NAO_DISPONIVEL}: retrato da página (o acesso ligado não tem esta operação)")))
    }

    /// O teste próprio do campo para uma regra achada: `{passou, valor, motivo}`. Padrão: «ainda não disponível».
    fn testar_regra(&self, campo: &str, alvo: &str, regra: &str) -> RA<Value> {
        let _ = (campo, alvo, regra);
        Err(Falha::Recusa(format!("{AINDA_NAO_DISPONIVEL}: testar a regra de um campo (o acesso ligado não tem esta operação)")))
    }

    /// A conta do LinkedIn entrada agora no navegador (o identificador do endereço do perfil da conta), quando o
    /// acesso sabe dizer (C43-06: quem assina é a conta ligada; troca de conta percebida). Acréscimo com
    /// implementação padrão `None` («não sei»): o motor segue com a conta guardada no campo `conta`.
    fn conta_ligada(&self) -> RA<Option<String>> {
        Ok(None)
    }

    /// A busca ou a lista de pessoas aberta, com cargo, empresa e local quando a página os mostra (item 19;
    /// C26-06). Acréscimo com implementação padrão: a leitura de `ler_busca_aberta`, com o título como cargo.
    fn ler_pessoas_abertas(&self) -> RA<Vec<PessoaLida>> {
        Ok(self
            .ler_busca_aberta()?
            .into_iter()
            .map(|r| PessoaLida { nome: r.nome, perfil_url: r.perfil_url, cargo: r.titulo, ..Default::default() })
            .collect())
    }

    /// O grau da conexão (1, 2 ou 3) que a última leitura de busca mostrou para o perfil `perfil_url` (junção 12, passo 2;
    /// D94 (a)): o motor o guarda no contato ao importar, e quem é de 1º grau tem o convite pulado. Acréscimo com
    /// implementação padrão `None` («não sei»): o acesso que não lê o grau não muda nada.
    fn grau_lido(&self, perfil_url: &str) -> Option<u8> {
        let _ = perfil_url;
        None
    }
}

/// Decodifica a chave de um perfil escrita com «%» (como o endereço a traz quando o nome tem acento) e a põe
/// em minúsculas: «jos%C3%A9-amostra» e «José-Amostra» dão «josé-amostra», a forma que a extensão já lê da
/// página. Sequência que não forma texto válido fica como estava.
pub fn decodificar_chave(s: &str) -> String {
    if !s.contains('%') {
        return s.to_lowercase();
    }
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' && i + 2 < b.len() && s.is_char_boundary(i + 1) && s.is_char_boundary(i + 3) {
            if let Ok(x) = u8::from_str_radix(&s[i + 1..i + 3], 16) {
                out.push(x);
                i += 3;
                continue;
            }
        }
        out.push(b[i]);
        i += 1;
    }
    match String::from_utf8(out) {
        Ok(t) => t.to_lowercase(),
        _ => s.to_lowercase(),
    }
}

/// Chave estável de um perfil a partir do endereço, escrito de qualquer forma: com ou sem «https://»,
/// «www.», barra no fim, parâmetros ou maiúsculas, o mesmo perfil dá a mesma chave (item 19, «sem
/// duplicar»).
pub fn chave_do_perfil(endereco: &str) -> Option<String> {
    let s = endereco.trim();
    if crate::mutante::ativo("M-C19-04b") {
        return if s.is_empty() { None } else { Some(s.to_string()) };
    }
    let s = s.split(['?', '#']).next().unwrap_or("");
    let i = s.find("/in/")?;
    let resto = &s[i + 4..];
    let slug = resto.split('/').next().unwrap_or("").trim().to_lowercase();
    // vigésima medida (junção 3): o endereço pode trazer símbolo fora do ASCII («®»), legível ou codificado. Vale todo
    // caractere que não seja espaço, controle ou separador de endereço (barra, «?», «#») nem aspas e sinais de HTML
    let aceita = |c: char| {
        if crate::mutante::ativo("M-J12") {
            return c.is_alphanumeric() || c == '-' || c == '_' || c == '%'; // mutante: a regra de antes
        }
        !c.is_whitespace() && !c.is_control() && !matches!(c, '/' | '?' | '#' | '"' | '\'' | '<' | '>' | '\\')
    };
    if slug.is_empty() || !slug.chars().all(aceita) {
        return None;
    }
    Some(decodificar_chave(&slug))
}

fn id_da_conversa_no_urn(urn: &str) -> Option<String> {
    // urn:li:msg_message:(urn:li:fsd_profile:X,<conversa>-m<n>)
    let dentro = urn.rsplit_once(',')?.1.trim_end_matches(')');
    Some(dentro.rsplit_once("-m")?.0.to_string())
}

/// Acesso de ensaio: fala com o LinkedIn de mentira (só na própria máquina) pelas mesmas operações da
/// extensão. A «aba aberta» é a página que a pessoa deixou aberta no Chrome; no ensaio, quem a abre é
/// quem roda o ensaio.
/// Uma regra de campo na forma «tag» ou «tag[atributo=valor]»: o primeiro elemento que casa, a partir de `raiz`.
pub fn achar_pela_regra(d: &Doc, raiz: usize, regra: &str) -> Option<usize> {
    let r = regra.trim();
    let (tag, attr) = match r.split_once('[') {
        Some((t, resto)) => {
            let dentro = resto.trim_end_matches(']');
            let (k, v) = dentro.split_once('=').unwrap_or((dentro, ""));
            (t.trim().to_string(), Some((k.trim().to_string(), v.trim().trim_matches('"').to_string())))
        }
        None => (r.to_string(), None),
    };
    if tag.is_empty() {
        return None;
    }
    d.achar(raiz, &|n| n.tag == tag && attr.as_ref().map(|(k, v)| n.attr(k) == Some(v.as_str())).unwrap_or(true)).first().copied()
}

pub struct AcessoEnsaio {
    pub base: String,
    pub aba_aberta: Mutex<String>,
    pub passagem: Mutex<Vec<String>>,
    /// Junção 5 (itens 86 e 87): as regras aprendidas em uso, entregues pelo motor.
    pub regras: Mutex<Value>,
    /// Junção 12, passo 2 (D94 (a)): o grau de cada perfil que a última busca lida mostrou (pela chave do perfil).
    pub graus: Mutex<std::collections::HashMap<String, u8>>,
}

impl AcessoEnsaio {
    /// A regra em uso de um campo, se a instalação aprendeu uma.
    fn regra(&self, campo: &str) -> Option<String> {
        self.regras.lock().unwrap()[campo].as_str().map(String::from)
    }

    /// O pedaço da página onde o campo mora (sem contar visita): o topo do perfil ou a caixa de escrever.
    fn pedaco(&self, campo: &str, alvo: &str) -> RA<String> {
        let caminho = match campo {
            "perfil.nome" | "perfil.cargo" | "perfil.convidar" => format!("/_dados/perfil-topo?pessoa={}", codificar(alvo)),
            "conversa.escrever" => format!("/_dados/caixa-de-escrever?alvo={}", codificar(alvo)),
            "conversa.hora" => {
                let r = http::pedir("GET", &self.base, &format!("/messaging/thread/{alvo}/"), None)?;
                return Ok(r.corpo);
            }
            _ => return Err(Falha::Recusa(format!("campo desconhecido: {campo}"))),
        };
        let r = http::pedir("GET", &self.base, &caminho, None)?;
        let v: Value = serde_json::from_str(&r.corpo).unwrap_or(json!({}));
        v["html"].as_str().map(String::from).ok_or_else(|| Falha::NaoCarregou(format!("o pedaço da página de {campo} não veio")))
    }

    /// O controle de convidar o dono pelo topo do perfil: a regra do programa (o link do dono, o «Pendente» ou o menu
    /// «Mais» com o item de convidar) ou a regra em uso; sem nenhum, «não achei» com o campo.
    fn conferir_controle_de_convidar(&self, chave: &str) -> RA<()> {
        let html = self.pedaco("perfil.convidar", chave)?;
        // junção 12, passo 2 (D94 (a)): quem já é conexão tem, no topo do perfil (a primeira seção), o link de mensagem do
        // dono e nenhum controle de convidar
        // (recortado do texto: da primeira «<section» ao primeiro «</section>»; o quadro lateral, com o link de mensagem de
        // outras pessoas de 1º grau, vem depois e não conta)
        let topo = html.find("<section").map(|i| &html[i..]).map(|t| &t[..t.find("</section>").unwrap_or(t.len())]).unwrap_or("");
        let link_de_mensagem = !crate::mutante::ativo("M-J12-06") && (topo.contains("href=\"/messaging/compose/") || topo.contains("href=\"/messaging/thread/new/"));
        if let Some(r) = self.regra("perfil.convidar") {
            let d = Doc::ler(&html);
            let sec = d.achar(0, &|n| n.tag == "section").first().copied().unwrap_or(0);
            return match achar_pela_regra(&d, sec, &r) {
                Some(_) => Ok(()),
                None if link_de_mensagem && self.na_lista_de_conexoes(chave, topo) => Err(Falha::JaConexao(JA_CONEXAO_PELO_PERFIL.into())),
                None => Err(crate::regras::falha_de_campo("perfil.convidar", "a regra em uso não achou o controle de convidar")),
            };
        }
        // a regra do programa: o link do DONO (vanityName igual à chave), o «Pendente» ou o menu «Mais ações» do topo;
        // os botões «Convidar <outra pessoa>» das sugestões não contam (décima segunda medida)
        // (o link de convidar só existe para o dono; as sugestões têm botões, não links)
        let programa = html.contains("custom-invite/?vanityName=") || html.contains("Pendente; clique") || html.contains("aria-label=\"Mais ações\"");
        if programa {
            Ok(())
        } else if link_de_mensagem && self.na_lista_de_conexoes(chave, topo) {
            Err(Falha::JaConexao(JA_CONEXAO_PELO_PERFIL.into()))
        } else {
            Err(crate::regras::falha_de_campo("perfil.convidar", "a regra do programa não achou o controle de convidar do dono"))
        }
    }

    /// Junção 12, passo 2 (D94 (a)): a pessoa está na lista de conexões (a décima sexta medida: o perfil engana, e o link
    /// de mensagem aparece também para quem não é conexão, com a aba escondida ou na conta com Sales Navigator). Sem
    /// resposta certa, «não».
    /// O nome do dono vem do topo do perfil (o título de segundo nível da primeira seção), para a busca de 1º grau pelo
    /// nome quando a pessoa não está entre as conexões que a lista traz ao abrir (a vigésima medida: só as 10 primeiras).
    fn na_lista_de_conexoes(&self, chave: &str, topo: &str) -> bool {
        if crate::mutante::ativo("M-J12-10") {
            return true;
        }
        let d = Doc::ler(topo);
        let nome = d.achar(0, &|n| n.tag == "h2" || n.attr("data-papel") == Some("nome-do-dono")).first().map(|&i| d.texto(i).trim().to_string()).filter(|n| !n.is_empty());
        let nome = if crate::mutante::ativo("M-J12-19") { None } else { nome };
        matches!(self.convite_aceito_com(chave, None, nome.as_deref()), Ok(Some(true)))
    }

    /// O campo de escrever pela caixa: a regra do programa (`div[role=textbox][contenteditable]`) ou a em uso.
    fn conferir_campo_de_escrever(&self, alvo: &str) -> RA<()> {
        let html = self.pedaco("conversa.escrever", alvo)?;
        let d = Doc::ler(&html);
        let achou = match self.regra("conversa.escrever") {
            Some(r) => achar_pela_regra(&d, 0, &r).is_some(),
            None => !d.achar(0, &|n| n.attr("role") == Some("textbox") && n.attr("contenteditable") == Some("true")).is_empty(),
        };
        if achou { Ok(()) } else { Err(crate::regras::falha_de_campo("conversa.escrever", "não achei o campo de escrever")) }
    }

    pub fn novo(base: &str) -> R<Self> {
        http::local(base)?;
        Ok(AcessoEnsaio { base: base.trim_end_matches('/').to_string(), aba_aberta: Mutex::new(String::new()), passagem: Mutex::new(vec![]), regras: Mutex::new(json!({})), graus: Mutex::new(Default::default()) })
    }

    pub fn abrir_aba(&self, caminho: &str) {
        *self.aba_aberta.lock().unwrap() = caminho.to_string();
    }

    fn pagina(&self, caminho: &str) -> RA<Doc> {
        let r = http::pedir("GET", &self.base, caminho, None)?;
        if r.status == 302 {
            if r.cabecalho("location").map(|l| l.contains("/checkpoint/")).unwrap_or(false) {
                return Err(Falha::Verificacao);
            }
        }
        if caminho.starts_with("/checkpoint/") {
            return Err(Falha::Verificacao);
        }
        if r.status != 200 {
            return Err(Falha::Recusa(format!("página {caminho}: {}", r.status)));
        }
        Ok(Doc::ler(&r.corpo))
    }

    /// A página e a configuração que ela traz para o roteiro (`window.__MENTIRA__`), do LinkedIn de mentira.
    fn pagina_com_config(&self, caminho: &str) -> RA<(Doc, Value)> {
        let r = http::pedir("GET", &self.base, caminho, None)?;
        if r.status == 302 && r.cabecalho("location").map(|l| l.contains("/checkpoint/")).unwrap_or(false) {
            return Err(Falha::Verificacao);
        }
        if r.status != 200 {
            return Err(Falha::Recusa(format!("página {caminho}: {}", r.status)));
        }
        let cfg: Value = r
            .corpo
            .split_once("window.__MENTIRA__=")
            .and_then(|(_, d)| d.split_once(";</script>"))
            .and_then(|(j, _)| serde_json::from_str(&j.replace("<\\/", "</")).ok())
            .unwrap_or(json!({}));
        Ok((Doc::ler(&r.corpo), cfg))
    }

    fn acao(&self, caminho: &str, corpo: Value) -> RA<Value> {
        let r = http::pedir("POST", &self.base, caminho, Some(&corpo.to_string()))?;
        let v: Value = serde_json::from_str(&r.corpo).unwrap_or(json!({}));
        if r.status == 200 {
            return Ok(v);
        }
        let codigo = v.get("erro").and_then(|x| x.as_str()).unwrap_or("").to_string();
        // nota maior que o limite: o LinkedIn de mentira diz «<tamanho> > <limite>»
        let limite_nota = v.get("detalhe").and_then(|x| x.as_str()).and_then(|d| d.rsplit_once(" > ")).and_then(|(_, l)| l.trim().parse::<u32>().ok());
        match (r.status, codigo.as_str()) {
            (403, _) | (_, "verificacao") => Err(Falha::Verificacao),
            (429, _) | (_, "limite") => Err(Falha::Limite),
            (_, "nota-longa") if limite_nota.is_some() => Err(Falha::NotaLonga(limite_nota.unwrap_or(0))),
            // vigésima quarta medida: o convite barrado por 3 semanas depois de retirado
            // junção 10, passo 7 (C39-07): a página recusou o convite e disse por quê (no LinkedIn de mentira, a nota do
            // mês); a mesma forma que a extensão 0.17.0 dá ao motor, com o texto da página
            (_, "notas-do-mes") => Err(Falha::Recusa(format!("{RECUSA_DA_PAGINA} «{}»; nada foi enviado", v.get("detalhe").and_then(|x| x.as_str()).unwrap_or("")))),
            // junção 12, passo 2 (D94 (a)): a página disse que já são conectados
            (_, "ja-conectado") if !crate::mutante::ativo("M-J12-06") => Err(Falha::JaConexao("a página disse que a pessoa já é conexão".into())),
            (_, "retirado-ha-pouco") => Err(Falha::RetiradoHaPouco(format!("o LinkedIn só deixa convidar de novo 3 semanas depois da retirada ({})", v.get("detalhe").and_then(|x| x.as_str()).unwrap_or("")))),
            _ => Err(Falha::Recusa(format!("{codigo} ({})", r.status))),
        }
    }

    /// Ponto observável da passagem do acesso para o motor (observador O7 dos casos): uma linha por
    /// operação, com o que foi entregue.
    fn passar(&self, op: &str, v: &impl std::fmt::Debug) {
        self.passagem.lock().unwrap().push(format!("{op}: {v:?}"));
    }

    /// A chave do perfil de cada item de uma lista da página (`[role="listitem"]` dentro de
    /// `[data-testid="lazy-column"]`, o primeiro link `/in/`), conferida com o contador da página (o texto
    /// `<antes><N><depois>`): sem a coluna ou o contador, «não achei»; menos itens que o contador, «não carregou».
    fn lista_de_perfis(&self, caminho: &str, antes: &str, depois: &str, nome: &str) -> RA<Vec<String>> {
        let d = self.pagina(caminho)?;
        let n = d
            .achar(0, &|x| x.tag == "#texto")
            .into_iter()
            .filter_map(|i| {
                let t = d.texto(i);
                let t = t.trim();
                t.strip_prefix(antes).and_then(|r| r.strip_suffix(depois)).and_then(|r| r.parse::<usize>().ok())
            })
            .next();
        let cols = d.achar(0, &|x| x.attr("data-testid") == Some("lazy-column"));
        let (Some(n), false) = (n, cols.is_empty()) else {
            return Err(Falha::NaoAchei(format!("não achei na página: {nome} (o contador e a coluna)")));
        };
        let mut out = Vec::new();
        for col in cols {
            for it in d.achar(col, &|x| x.attr("role") == Some("listitem")) {
                if let Some(&a) = d.achar(it, &|x| x.tag == "a" && x.attr("href").map(|h| h.starts_with("/in/")).unwrap_or(false)).first() {
                    if let Some(k) = d.attr(a, "href").and_then(chave_do_perfil) {
                        out.push(k);
                    }
                }
            }
        }
        if out.len() < n {
            return Err(Falha::NaoCarregou(format!("{nome}: lidos {} de {n} (o contador da página diz {n})", out.len())));
        }
        Ok(out)
    }

    /// Junção 2 (décima sétima e vigésima medidas): as conexões já carregadas na abertura da lista, sem clicar em nada
    /// (numa aba nunca mostrada só as 10 primeiras existem e o botão «Carregar mais» não aparece). O contador é um texto
    /// «<N> conexões» com ponto de milhar; a coluna `[data-testid="lazy-column"]` não tem item de lista: cada filho
    /// direto com link `/in/` é o bloco de uma conexão. Sem o contador ou a coluna, «não achei»; menos blocos que os da
    /// abertura (10, ou o contador se for menor), «não carregou» (lista incompleta, nunca «não está»).
    fn conexoes_carregadas(&self) -> RA<(Vec<String>, usize)> {
        let d = self.pagina("/mynetwork/invite-connect/connections/")?;
        let n = d
            .achar(0, &|x| x.tag == "#texto")
            .into_iter()
            .filter_map(|i| {
                let t = d.texto(i);
                let t = t.trim();
                t.strip_suffix(" conexões").or_else(|| t.strip_suffix(" conexão")).map(|r| r.replace('.', "")).and_then(|r| r.parse::<usize>().ok())
            })
            .next();
        let col = d.achar(0, &|x| x.attr("data-testid") == Some("lazy-column")).first().copied();
        let (Some(n), Some(col)) = (n, col) else {
            return Err(Falha::NaoAchei("não achei na página: a lista de conexões (o contador «<N> conexões» e a coluna)".into()));
        };
        let mut out = Vec::new();
        for &b in &d.nos[col].filhos {
            if let Some(&a) = d.achar(b, &|x| x.tag == "a" && x.attr("href").map(|h| h.starts_with("/in/")).unwrap_or(false)).first() {
                // a chave que `chave_do_perfil` não aceita (símbolo fora do ASCII, «®»: vigésima medida) entra decodificada,
                // para a conta das carregadas não mentir; nenhum contato do motor tem essa chave
                let href = d.attr(a, "href").unwrap_or("");
                let bruta = href.trim_start_matches("/in/").split(['/', '?', '#']).next().unwrap_or("");
                out.push(chave_do_perfil(href).unwrap_or_else(|| decodificar_chave(bruta)));
            }
        }
        let minimo = n.min(10);
        if out.len() < minimo && !crate::mutante::ativo("M-C20-06") {
            return Err(Falha::NaoCarregou(format!("a lista de conexões: lidas {} de {minimo} da abertura (o contador da página diz {n}): a lista não terminou de carregar", out.len())));
        }
        Ok((out, n))
    }

    /// Junção 2 (vigésima medida): a busca de pessoas só de 1º grau pelo nome
    /// (`/search/results/people/?keywords=<nome>&network=%5B%22F%22%5D`). Cada cartão `[role="listitem"]` dentro de
    /// `main`, com o link `/in/<chave>` e «• 1°»; nenhum, «Nenhum resultado». Nenhum dos dois: «não achei». Devolve as
    /// chaves dos cartões de 1º grau.
    fn busca_primeiro_grau(&self, nome: &str) -> RA<Vec<String>> {
        let d = self.pagina(&format!("/search/results/people/?keywords={}&network=%5B%22F%22%5D", codificar(nome)))?;
        let main = d.achar(0, &|x| x.tag == "main").first().copied().unwrap_or(0);
        let cartoes = d.achar(main, &|x| x.attr("role") == Some("listitem"));
        let mut out = Vec::new();
        for c in &cartoes {
            let grau1 = d.achar(*c, &|x| x.tag == "#texto").into_iter().any(|i| {
                let t = d.texto(i);
                let t = t.trim().trim_start_matches(['•', '·']).trim();
                t == "1°" || t == "1º"
            });
            if let Some(&a) = d.achar(*c, &|x| x.tag == "a" && x.attr("href").map(|h| h.starts_with("/in/")).unwrap_or(false)).first() {
                if let (Some(k), true) = (d.attr(a, "href").and_then(chave_do_perfil), grau1) {
                    out.push(k);
                }
            }
        }
        if cartoes.is_empty() && !d.texto(main).contains("Nenhum resultado") {
            return Err(Falha::NaoAchei(format!("não achei na página: os resultados da busca de 1º grau pelo nome «{nome}»")));
        }
        Ok(out)
    }
}

/// Codifica um texto para ir num parâmetro do endereço (o nome na busca de 1º grau).
fn codificar(s: &str) -> String {
    let mut out = String::new();
    for b in s.bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => out.push(b as char),
            _ => out.push_str(&format!("%{b:02X}")),
        }
    }
    out
}

fn base64(bytes: &[u8]) -> String {
    const T: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut s = String::new();
    for c in bytes.chunks(3) {
        let b = [c[0], *c.get(1).unwrap_or(&0), *c.get(2).unwrap_or(&0)];
        let n = ((b[0] as u32) << 16) | ((b[1] as u32) << 8) | b[2] as u32;
        s.push(T[(n >> 18) as usize & 63] as char);
        s.push(T[(n >> 12) as usize & 63] as char);
        s.push(if c.len() > 1 { T[(n >> 6) as usize & 63] as char } else { '=' });
        s.push(if c.len() > 2 { T[n as usize & 63] as char } else { '=' });
    }
    s
}

fn grau_do_texto(t: &str) -> Option<u8> {
    if t.contains("Conexão de 1º grau") {
        Some(1)
    } else if t.contains("Conexão de 2º grau") {
        Some(2)
    } else if t.contains("Conexão de 3º+ grau") {
        Some(3)
    } else {
        None
    }
}

impl Acesso for AcessoEnsaio {
    fn tipo(&self) -> &'static str {
        "ensaio"
    }

    fn grau_lido(&self, perfil_url: &str) -> Option<u8> {
        chave_do_perfil(perfil_url).and_then(|k| self.graus.lock().unwrap().get(&k).copied())
    }

    fn ler_busca_aberta(&self) -> RA<Vec<ResultadoBusca>> {
        let aba = self.aba_aberta.lock().unwrap().clone();
        let aba = if crate::mutante::ativo("M-C19-01b") { "/search/results/people/?keywords=".to_string() } else { aba };
        if !aba.starts_with("/search/results/people/") {
            return Err(Falha::Recusa("a aba aberta não é uma busca de pessoas".into()));
        }
        let d = self.pagina(&aba)?;
        let mut out = Vec::new();
        for ul in d.achar(0, &|n| n.tag == "ul" && n.attr("role") == Some("list")) {
            for li in d.achar(ul, &|n| n.tag == "li") {
                let link = d.achar(li, &|n| n.tag == "a" && n.attr("href").map(|h| h.starts_with("/in/")).unwrap_or(false));
                let Some(&a) = link.first() else { continue };
                let texto_li = d.texto(li);
                let nome = d.texto(a);
                // título: o bloco de texto puro que não é o nome, o grau nem o botão
                let titulo = d
                    .achar(li, &|n| n.tag == "div")
                    .into_iter()
                    .find(|&x| d.nos[x].filhos.iter().all(|&f| d.nos[f].tag == "#texto") && !d.nos[x].filhos.is_empty())
                    .map(|x| d.texto(x))
                    .unwrap_or_default();
                out.push(ResultadoBusca {
                    nome,
                    perfil_url: format!("{}{}", self.base, d.attr(a, "href").unwrap_or("")),
                    grau: grau_do_texto(&texto_li),
                    titulo,
                });
            }
        }
        if crate::mutante::ativo("M-C19-01a") {
            out.truncate(1);
        }
        {
            let mut g = self.graus.lock().unwrap();
            for r in &out {
                if let (Some(k), Some(x)) = (chave_do_perfil(&r.perfil_url), r.grau) {
                    g.insert(k, x);
                }
            }
        }
        self.passar("ler_busca_aberta", &out);
        Ok(out)
    }

    fn ler_perfil(&self, chave: &str) -> RA<Perfil> {
        let d = self.pagina(&format!("/in/{chave}/"))?;
        let mut p = Perfil::default();
        // décima quinta medida: sem título de primeiro nível; o nome é o título de segundo nível da primeira seção
        let primeira = d.achar(0, &|n| n.tag == "section").first().copied();
        // junção 5 (item 86): o nome pela regra em uso; sem ela, a do programa (o h2 da primeira seção)
        let nome_el = match (self.regra("perfil.nome"), primeira) {
            (Some(r), _) => achar_pela_regra(&d, 0, &r),
            (None, Some(s)) => d.achar(s, &|n| n.tag == "h2").first().copied(),
            _ => None,
        };
        if nome_el.is_none() && primeira.is_some() {
            return Err(crate::regras::falha_de_campo("perfil.nome", "não achei o nome do dono do perfil"));
        }
        if let Some(cargo_r) = self.regra("perfil.cargo") {
            if let Some(x) = achar_pela_regra(&d, 0, &cargo_r) {
                p.cargo = d.texto(x);
            }
        }
        if let Some(h1) = nome_el {
            p.nome = d.texto(h1);
            if let Some(sec) = d.ancestral(h1, &|n| n.tag == "section") {
                p.titulo = d
                    .achar(sec, &|n| n.tag == "div")
                    .into_iter()
                    .find(|&x| d.nos[x].filhos.iter().all(|&f| d.nos[f].tag == "#texto") && !d.nos[x].filhos.is_empty())
                    .map(|x| d.texto(x))
                    .unwrap_or_default();
                // décima sexta medida: depois do cargo, a empresa como link e o local, antes do ponto «·»
                if self.regra("perfil.cargo").is_some() {
                    p.titulo = p.cargo.clone();
                }
                if p.titulo.is_empty() && self.regra("perfil.cargo").is_none() {
                    // sem o cargo pela regra do programa: só é «não achei» quando há, antes do ponto «·», um texto que
                    // a regra não explica (nem grau, nem empresa, nem o local logo antes do ponto); perfil sem cargo é
                    // perfil sem cargo
                    let folhas: Vec<(usize, String)> = d.achar(sec, &|n| n.filhos.iter().any(|&f| d.nos[f].tag == "#texto")).into_iter()
                        .map(|x| (x, d.texto(x).trim().to_string())).filter(|(_, t)| !t.is_empty()).collect();
                    let ponto = folhas.iter().position(|(_, t)| t == "·").unwrap_or(folhas.len());
                    let sem_explicacao = folhas.iter().take(ponto).enumerate().any(|(i, (x, t))| {
                        let e_nome = Some(*x) == nome_el || nome_el.map(|n| d.ancestral(*x, &|_| true).is_some() && d.texto(n) == *t).unwrap_or(false);
                        let e_grau = t.starts_with('·') || t.starts_with('•');
                        let e_empresa = d.ancestral(*x, &|n| n.tag == "a").is_some() || d.nos[*x].tag == "a";
                        let e_local = i + 1 == ponto;
                        !(e_nome || e_grau || e_empresa || e_local)
                    });
                    if sem_explicacao {
                        return Err(crate::regras::falha_de_campo("perfil.cargo", "não achei o cargo do dono do perfil"));
                    }
                }
                if !crate::mutante::ativo("M-C17-01b") {
                    p.cargo = p.titulo.clone();
                    p.empresa = d
                        .achar(sec, &|n| n.tag == "a" && n.attr("href").map(|h| h.starts_with("/company/")).unwrap_or(false))
                        .first()
                        .map(|&x| d.texto(x))
                        .unwrap_or_default();
                    let spans: Vec<String> = d.achar(sec, &|n| n.tag == "span").into_iter().map(|x| d.texto(x).trim().to_string()).collect();
                    if let Some(i) = spans.iter().position(|t| t == "·") {
                        if let Some(l) = i.checked_sub(1).and_then(|j| spans.get(j)) {
                            if !l.starts_with('·') && !l.starts_with('•') && !l.is_empty() {
                                p.local = l.clone();
                            }
                        }
                    }
                }
            }
        }
        for h2 in d.achar(0, &|n| n.tag == "h2") {
            let titulo = d.texto(h2);
            let Some(sec) = d.ancestral(h2, &|n| n.tag == "section") else { continue };
            if Some(sec) == primeira {
                continue;
            }
            let itens = |d: &Doc| -> Vec<String> { d.achar(sec, &|n| n.tag == "li").into_iter().map(|x| d.texto(x)).collect() };
            match titulo.as_str() {
                "Sobre" => p.sobre = d.texto(sec).trim_start_matches("Sobre").trim().to_string(),
                "Destaques" => p.destaques = itens(&d),
                "Serviços" => p.servicos = itens(&d),
                "Atividade" | "Atividades" => {
                    if !crate::mutante::ativo("M-C17-01") {
                        p.publicacoes = d
                            .achar(sec, &|n| n.tag == "article")
                            .into_iter()
                            .map(|a| d.achar(a, &|n| n.tag == "p").into_iter().map(|x| d.texto(x)).collect::<Vec<_>>().join(" "))
                            .collect();
                    }
                }
                _ => {}
            }
        }
        self.passar("ler_perfil", &p);
        Ok(p)
    }

    fn enviar_convite(&self, chave: &str, nota: Option<&str>) -> RA<Recibo> {
        self.conferir_controle_de_convidar(chave)?;
        let mut corpo = json!({"pessoa": chave});
        if let Some(n) = nota {
            corpo["nota"] = json!(n);
        }
        let v = self.acao("/_acoes/convite", corpo)?;
        Ok(Recibo { urn: v.get("convite").and_then(|x| x.as_str()).map(String::from), conversa: None })
    }

    fn enviar_mensagem(&self, destino: &Destino, texto: &str, anexo: Option<&Anexo>) -> RA<Recibo> {
        self.conferir_campo_de_escrever(match destino { Destino::Conversa(c) => c, Destino::Pessoa(p) => p })?;
        let mut corpo = json!({"texto": texto});
        match destino {
            Destino::Conversa(c) => corpo["conversa"] = json!(c),
            Destino::Pessoa(p) => corpo["pessoa"] = json!(p),
        }
        if let Some(a) = anexo {
            corpo["anexo"] = json!({"nome": a.nome, "tipo": a.tipo, "conteudo_base64": base64(&a.bytes)});
        }
        let v = self.acao("/_acoes/mensagem", corpo)?;
        let urn = v.get("urn").and_then(|x| x.as_str()).map(String::from);
        let conversa = urn.as_deref().and_then(id_da_conversa_no_urn);
        Ok(Recibo { urn, conversa })
    }

    fn ler_lista_conversas(&self) -> RA<Vec<ItemConversa>> {
        let d = self.pagina("/messaging/")?;
        let mut out = Vec::new();
        for ul in d.achar(0, &|n| n.tag == "ul" && n.attr("aria-label") == Some("Lista de conversas")) {
            for a in d.achar(ul, &|n| n.tag == "a" && n.attr("href").map(|h| h.starts_with("/messaging/thread/")).unwrap_or(false)) {
                let href = d.attr(a, "href").unwrap_or("");
                let conversa = href.trim_start_matches("/messaging/thread/").trim_end_matches('/').to_string();
                let nome = d.achar(a, &|n| n.tag == "h3").first().map(|&x| d.texto(x)).unwrap_or_default();
                let trecho = d.achar(a, &|n| n.tag == "p").first().map(|&x| d.texto(x)).unwrap_or_default();
                let hora = d.achar(a, &|n| n.tag == "time").first().and_then(|&x| d.attr(x, "datetime")).unwrap_or("").to_string();
                let tudo = d.texto(a);
                out.push(ItemConversa {
                    conversa,
                    nome,
                    trecho,
                    hora,
                    nao_lida: tudo.contains("Não lida"),
                    patrocinada: tudo.split_whitespace().any(|w| w == "Patrocinado"),
                });
            }
        }
        self.passar("ler_lista_conversas", &out);
        Ok(out)
    }

    fn abrir_conversa(&self, conversa: &str) -> RA<Vec<MensagemLida>> {
        let d = self.pagina(&format!("/messaging/thread/{conversa}/"))?;
        let mut out = Vec::new();
        let mut hora_do_grupo = String::new();
        for m in d.achar(0, &|n| n.attr("data-event-urn").is_some()) {
            let urn = d.attr(m, "data-event-urn").unwrap_or("").to_string();
            // décima nona medida (junção 2): a mensagem só com anexo não tem corpo; o anexo é um botão com o nome do arquivo
            // (`p.ui-attachment__filename`); o `p` dentro do botão não é o corpo
            let fora_de_botao = |x: usize| d.ancestral(x, &|n| n.tag == "button").is_none();
            let texto = d.achar(m, &|n| n.tag == "p").into_iter().find(|&x| fora_de_botao(x)).map(|x| d.texto(x)).unwrap_or_default();
            let anexo = d
                .achar(m, &|n| n.tag == "p" && n.tem_classe("ui-attachment__filename"))
                .first()
                .map(|&x| d.texto(x).trim().to_string())
                .or_else(|| {
                    d.achar(m, &|n| n.attr("role") == Some("group") && n.attr("aria-label").map(|l| l.starts_with("Anexo: ")).unwrap_or(false))
                        .first()
                        .and_then(|&x| d.attr(x, "aria-label"))
                        .map(|l| l.trim_start_matches("Anexo: ").to_string())
                });
            // décima terceira medida: a hora do grupo fica no item (li) da PRIMEIRA mensagem do grupo; as seguintes
            // não têm hora própria e valem a do item anterior que tem
            let regra_hora = self.regra("conversa.hora").unwrap_or_else(|| "time".into());
            if let Some(h) = d
                .ancestral(m, &|n| n.tag == "li")
                .and_then(|li| achar_pela_regra(&d, li, &regra_hora))
                .and_then(|t| d.attr(t, "datetime").or_else(|| d.attr(t, "data-quando")))
            {
                hora_do_grupo = h.to_string();
            }
            let hora = hora_do_grupo.clone();
            // medida de 24/11/2026 (vigésimo segundo acréscimo): a imagem enviada, sem nome (`img.msg-s-event-listitem__image`)
            let imagem = !d.achar(m, &|n| n.tag == "img" && n.tem_classe("msg-s-event-listitem__image")).is_empty();
            out.push(MensagemLida { urn, do_contato: d.nos[m].tem_classe("msg-s-event-listitem--other"), texto, hora, anexo, imagem });
        }
        // junção 5 (item 86): mensagem recebida sem hora pela regra em uso: o campo da hora não foi achado
        if out.iter().any(|x| x.do_contato && x.hora.is_empty()) {
            return Err(crate::regras::falha_de_campo("conversa.hora", "não achei a hora das mensagens recebidas"));
        }
        self.passar("abrir_conversa", &out);
        Ok(out)
    }

    /// No LinkedIn de mentira o perfil do outro participante vem pela rota de dados da própria página
    /// (`/_dados/conversa-pessoa`), o equivalente do link para o perfil no cabeçalho da conversa medido
    /// na página de verdade. Abre primeiro (a abertura é o que a página registra) e depois pergunta.
    fn abrir_conversa_conferida(&self, chave_do_item: &str, pessoa: Option<&str>) -> RA<ConversaAberta> {
        let _ = pessoa;
        let mensagens = self.abrir_conversa(chave_do_item)?;
        let r = http::pedir("GET", &self.base, &format!("/_dados/conversa-pessoa?conversa={chave_do_item}"), None)?;
        let v: Value = serde_json::from_str(&r.corpo).unwrap_or(json!({}));
        let perfil = v.get("pessoa").and_then(|p| p.get("id")).and_then(|x| x.as_str()).map(String::from);
        let c = ConversaAberta { conversa: Some(chave_do_item.to_string()), perfil, mensagens };
        self.passar("abrir_conversa_conferida", &(&c.conversa, &c.perfil));
        Ok(c)
    }

    fn perfil_da_conversa(&self, chave_do_item: &str) -> RA<Option<String>> {
        let r = http::pedir("GET", &self.base, &format!("/_dados/conversa-pessoa?conversa={chave_do_item}"), None)?;
        let v: Value = serde_json::from_str(&r.corpo).unwrap_or(json!({}));
        Ok(v.get("pessoa").and_then(|p| p.get("id")).and_then(|x| x.as_str()).map(String::from))
    }

    fn enviar_mensagem_conferida(&self, destino: &Destino, pessoa: &str, texto: &str, anexo: Option<&Anexo>) -> RA<Recibo> {
        if let Destino::Conversa(c) = destino {
            let r = http::pedir("GET", &self.base, &format!("/_dados/conversa-pessoa?conversa={c}"), None)?;
            let v: Value = serde_json::from_str(&r.corpo).unwrap_or(json!({}));
            let dono = v.get("pessoa").and_then(|p| p.get("id")).and_then(|x| x.as_str()).unwrap_or("");
            if !dono.eq_ignore_ascii_case(pessoa) {
                return Err(Falha::Recusa(format!("a conversa {c} é de outra pessoa ({dono}), não de {pessoa}")));
            }
        }
        self.enviar_mensagem(destino, texto, anexo)
    }

    /// Décima sexta medida: aceito só com o endereço do perfil na lista de conexões; pendente quando está na de
    /// convites enviados; nenhuma das duas (lidas inteiras) = sem aceite. Sem abrir o perfil. Mutante M-J09: o
    /// sinal antigo do perfil (a décima quarta medida), que dá falso aceite no perfil com as armadilhas.
    fn convite_aceito(&self, chave: &str) -> RA<Option<bool>> {
        if crate::mutante::ativo("M-J09") {
            let d = self.pagina(&format!("/in/{chave}/"))?;
            let Some(sec) = d.achar(0, &|n| n.tag == "section").first().copied() else {
                return Err(Falha::NaoAchei("não achei na página: o cartão do topo do perfil".into()));
            };
            // como o navegador vê a página (o que a 0.8.0 lia): o conteúdo de <template> não está no documento
            let no_doc = |i: usize| d.ancestral(i, &|n| n.tag == "template").is_none();
            let um = d.achar(sec, &|n| n.tag == "span").into_iter().any(|x| d.texto(x) == "· 1º");
            let link = d.achar(sec, &|n| n.tag == "a" && n.attr("href").map(|h| h.contains("/messaging/compose/") && h.contains("recipient=")).unwrap_or(false)).into_iter().any(no_doc);
            let convida = d.achar(sec, &|n| n.attr("href").map(|h| h.contains("/preload/custom-invite/")).unwrap_or(false)).into_iter().any(no_doc);
            let pendente = d.achar(sec, &|n| n.attr("aria-label").map(|l| l.starts_with("Pendente;")).unwrap_or(false)).into_iter().any(no_doc);
            return Ok(Some(um && link && !convida && !pendente));
        }
        self.convite_aceito_com(chave, None, None)
    }

    /// Junção 2 (vigésima medida, 20/11/2026), sem nada que dependa de aba à vista: (1) a lista de convites enviados,
    /// inteira: está nela, `None` (pendente); (2) as conexões já carregadas (as 10 do topo, sem clicar), pela chave:
    /// `Some(true)`; (3) a busca de pessoas só de 1º grau pelo nome, conferindo a chave do cartão: o cartão dela,
    /// `Some(true)`; nenhum cartão com a chave dela, `Some(false)` (recusado ou retirado). Sem nome para buscar: falha
    /// («não achei»), nunca `Some(false)`. `desde` não decide (só vai na passagem). Mutante M-J09: o sinal antigo do
    /// perfil; M-J11: a lista de conexões lida como itens de lista (a forma da 0.9.0).
    fn convite_aceito_com(&self, chave: &str, desde: Option<&str>, nome: Option<&str>) -> RA<Option<bool>> {
        if crate::mutante::ativo("M-J09") {
            let d = self.pagina(&format!("/in/{chave}/"))?;
            let Some(sec) = d.achar(0, &|n| n.tag == "section").first().copied() else {
                return Err(Falha::NaoAchei("não achei na página: o cartão do topo do perfil".into()));
            };
            // como o navegador vê a página (o que a 0.8.0 lia): o conteúdo de <template> não está no documento
            let no_doc = |i: usize| d.ancestral(i, &|n| n.tag == "template").is_none();
            let um = d.achar(sec, &|n| n.tag == "span").into_iter().any(|x| d.texto(x) == "· 1º");
            let link = d.achar(sec, &|n| n.tag == "a" && n.attr("href").map(|h| h.contains("/messaging/compose/") && h.contains("recipient=")).unwrap_or(false)).into_iter().any(no_doc);
            let convida = d.achar(sec, &|n| n.attr("href").map(|h| h.contains("/preload/custom-invite/")).unwrap_or(false)).into_iter().any(no_doc);
            let pendente = d.achar(sec, &|n| n.attr("aria-label").map(|l| l.starts_with("Pendente;")).unwrap_or(false)).into_iter().any(no_doc);
            return Ok(Some(um && link && !convida && !pendente));
        }
        let k = decodificar_chave(chave);
        let pend = self.lista_de_perfis("/mynetwork/invitation-manager/sent/", "Pessoas ", "", "a lista de convites enviados")?;
        if pend.contains(&k) {
            self.passar("convite_aceito", &(chave, desde, nome, "pendente", None::<bool>));
            return Ok(None);
        }
        let (carregadas, _) = if crate::mutante::ativo("M-J11") {
            (self.lista_de_perfis("/mynetwork/invite-connect/connections/", "", " conexões", "a lista de conexões")?, 0)
        } else {
            self.conexoes_carregadas()?
        };
        if carregadas.contains(&k) {
            self.passar("convite_aceito", &(chave, desde, nome, "conexoes-carregadas", Some(true)));
            return Ok(Some(true));
        }
        let Some(nome) = nome.map(str::trim).filter(|n| !n.is_empty()) else {
            return Err(Falha::NaoAchei(format!("{k}: fora da lista de convites enviados e das {} conexões carregadas, e sem nome para a busca de 1º grau: sem procurar a pessoa não há resposta", carregadas.len())));
        };
        let achadas = self.busca_primeiro_grau(nome)?;
        let r = Some(achadas.contains(&k));
        self.passar("convite_aceito", &(chave, desde, Some(nome), "busca-primeiro-grau", r));
        Ok(r)
    }

    /// Vigésima quarta medida: a retirada pela página (o botão «Retirar» do modal da lista de convites enviados), que o
    /// LinkedIn de mentira agora tem (`/_acoes/retirar`).
    fn retirar_convite(&self, chave: &str) -> RA<Recibo> {
        let v = self.acao("/_acoes/retirar", json!({"pessoa": chave}))?;
        self.passar("retirar_convite", &(chave, &v));
        Ok(Recibo { urn: v.get("convite").and_then(|x| x.as_str()).map(String::from), conversa: None })
    }

    /// D80, item 5: a busca de pessoas pelos termos (a página de resultados do LinkedIn de mentira), lida como a busca
    /// aberta, sem visitar ninguém.
    /// Junção 4: a pergunta «está respondendo?» do acesso de ensaio, sem página nenhuma.
    /// A caixa do Sales Navigator do LinkedIn de mentira pela forma da vigésima sétima medida: a lista chega depois
    /// da página, pelo roteiro dela; o acesso de ensaio (que não roda roteiro) lê os itens que o roteiro vai pôr no
    /// painel (`salesLista.html` da configuração da página), e com a falha «a lista nunca chega» devolve a falha
    /// «não carregou», nunca lista vazia.
    fn ler_caixa_sales(&self) -> RA<Vec<ItemConversa>> {
        let mut r = http::pedir("GET", &self.base, "/sales/inbox", None)?;
        if r.status == 302 {
            let destino = r.cabecalho("location").unwrap_or("").to_string();
            if destino.contains("/checkpoint/") {
                return Err(Falha::Verificacao);
            }
            r = http::pedir("GET", &self.base, &destino, None)?;
        }
        if r.status != 200 {
            return Err(Falha::Recusa(format!("página /sales/inbox: {}", r.status)));
        }
        let cfg: Value = r
            .corpo
            .split_once("window.__MENTIRA__=")
            .and_then(|(_, d)| d.split_once(";</script>"))
            .and_then(|(j, _)| serde_json::from_str(&j.replace("<\\/", "</")).ok())
            .unwrap_or(json!({}));
        let lista = &cfg["salesLista"];
        if lista["nunca"].as_bool().unwrap_or(false) || lista["html"].as_str().is_none() {
            return Err(Falha::NaoCarregou("a lista da caixa do Sales Navigator não chegou: não sei se está vazia".into()));
        }
        let d = Doc::ler(lista["html"].as_str().unwrap_or(""));
        let mut out = Vec::new();
        for a in d.achar(0, &|n| n.tag == "a" && n.attr("href").map(|h| h.starts_with("/sales/inbox/")).unwrap_or(false)) {
            let conversa = d.attr(a, "href").unwrap_or("").trim_start_matches("/sales/inbox/").trim_end_matches('/').to_string();
            let nome = d.achar(a, &|n| n.attr("data-anonymize") == Some("person-name")).first().map(|&x| d.texto(x)).unwrap_or_default();
            let trecho = d.achar(a, &|n| n.attr("data-anonymize") == Some("general-blurb")).first().map(|&x| d.texto(x)).unwrap_or_default();
            let hora = d.achar(a, &|n| n.tag == "time").first().map(|&x| d.texto(x)).unwrap_or_default();
            out.push(ItemConversa { conversa, nome, trecho, hora, nao_lida: false, patrocinada: false });
        }
        if out.is_empty() && !d.texto(0).contains("Nenhuma conversa ainda.") {
            return Err(Falha::NaoCarregou("a lista da caixa do Sales Navigator não chegou: não sei se está vazia".into()));
        }
        self.passar("ler_caixa_sales", &out);
        Ok(out)
    }

    /// Vigésima oitava medida (corrige a vigésima sétima): cada MENSAGEM é um `li` › `article` (o primeiro `article`
    /// da página envolve a caixa inteira e não é mensagem; a lista é `li` › `a`, sem `article`). As mensagens podem
    /// chegar depois da página (`salesMensagens` da configuração da página, só teste): o acesso de ensaio, que não roda
    /// roteiro, lê as que o roteiro vai pôr; com «nunca chegam», devolve «não carregou», nunca conversa vazia.
    fn abrir_conversa_sales(&self, conversa: &str) -> RA<Vec<MensagemLida>> {
        let (d, cfg) = self.pagina_com_config(&format!("/sales/inbox/{conversa}"))?;
        let atrasadas = &cfg["salesMensagens"];
        if atrasadas["nunca"].as_bool().unwrap_or(false) {
            return Err(Falha::NaoCarregou("as mensagens da conversa da caixa do Sales Navigator não chegaram".into()));
        }
        // mutante M-SN-28a: as mensagens que chegam depois da página não são lidas (a conversa sai vazia)
        let extra = atrasadas["html"].as_str().filter(|_| !crate::mutante::ativo("M-SN-28a")).map(Doc::ler);
        let mut out = Vec::new();
        for d in std::iter::once(&d).chain(extra.iter()) {
            for art in mensagens_da_caixa(d) {
                let i = out.len();
                let da_pessoa = !d.achar(art, &|n| n.attr("data-anonymize") == Some("person-name")).is_empty();
                let hora = d.achar(art, &|n| n.tag == "time").first().and_then(|&x| d.attr(x, "datetime")).unwrap_or("").to_string();
                let texto = d.achar(art, &|n| n.tag == "p" && n.attr("data-anonymize") == Some("general-blurb")).first().map(|&x| d.texto(x)).unwrap_or_default();
                // o assunto (antes do corpo) e o nome do anexo (depois) têm a mesma marca: separa-os a posição
                let corpo = d.achar(art, &|n| n.tag == "p" && n.attr("data-anonymize") == Some("general-blurb")).first().copied();
                let anexo = d
                    .achar(art, &|n| n.tag == "h3" && n.attr("data-anonymize") == Some("general-blurb"))
                    .into_iter()
                    .find(|&h| corpo.map(|c| h > c).unwrap_or(false))
                    .map(|h| d.texto(h));
                out.push(MensagemLida { urn: format!("sn:{conversa}:{i}:{hora}"), do_contato: da_pessoa, texto, hora, anexo, imagem: false });
            }
        }
        self.passar("abrir_conversa_sales", &out);
        Ok(out)
    }

    fn responder_sales(&self, conversa: &str, nome: &str, texto: &str, anexo: Option<&Anexo>) -> RA<Recibo> {
        let (d, cfg) = self.pagina_com_config(&format!("/sales/inbox/{conversa}"))?;
        // vigésima oitava medida: o nome da conversa aberta no `h2[aria-label="Conversa com <nome>"]`, com
        // `[data-anonymize="person-name"]` dentro (a forma da vigésima sétima, o nome no próprio `h2`, também vale)
        let titulo = nome_da_conversa_da_caixa(&d);
        if titulo != nome {
            return Err(Falha::Recusa(format!("a conversa aberta é de «{titulo}», não de «{nome}»; nada foi enviado")));
        }
        let atrasadas = cfg["salesMensagens"]["html"].as_str().map(Doc::ler);
        let respondeu = std::iter::once(&d).chain(atrasadas.iter())
            .any(|d| mensagens_da_caixa(d).into_iter().any(|art| !d.achar(art, &|n| n.attr("data-anonymize") == Some("person-name")).is_empty()));
        if !respondeu {
            return Err(Falha::Recusa("a pessoa ainda não respondeu nesta conversa: escrever aqui seria outra mensagem paga; nada foi enviado".into()));
        }
        let mut corpo = json!({"conversa": conversa, "texto": texto});
        if let Some(a) = anexo {
            corpo["anexo"] = json!({"nome": a.nome, "tipo": a.tipo, "conteudo_base64": base64(&a.bytes)});
        }
        let v = self.acao("/_acoes/sales-mensagem", corpo)?;
        let rec = Recibo { urn: v["urn"].as_str().map(|u| u.to_string()), conversa: Some(conversa.to_string()) };
        self.passar("responder_sales", &rec);
        Ok(rec)
    }

    fn usar_regras(&self, regras: &Value) -> RA<()> {
        *self.regras.lock().unwrap() = regras.clone();
        Ok(())
    }

    fn retrato_para_achar(&self, campo: &str, alvo: &str) -> RA<String> {
        self.pedaco(campo, alvo)
    }

    /// O teste próprio de cada campo: o nome e o cargo do DONO (dentro da primeira seção do perfil, não nas
    /// sugestões); o controle de convidar do dono (na primeira seção); a hora (um instante legível); o campo de
    /// escrever (dentro do formulário, de escrever).
    fn testar_regra(&self, campo: &str, alvo: &str, regra: &str) -> RA<Value> {
        let html = self.pedaco(campo, alvo)?;
        let d = Doc::ler(&html);
        let Some(x) = achar_pela_regra(&d, 0, regra) else { return Ok(json!({"passou": false, "motivo": "a regra não acha nada na página"})) };
        let primeira = d.achar(0, &|n| n.tag == "section").first().copied();
        let no_dono = primeira.map(|s| d.ancestral(x, &|n| n.tag == "section") == Some(s)).unwrap_or(false);
        let (passou, valor, motivo) = match campo {
            "perfil.nome" | "perfil.cargo" => (no_dono && !d.texto(x).trim().is_empty(), d.texto(x), "fora do topo do dono do perfil"),
            "perfil.convidar" => (no_dono, d.texto(x), "não é o controle do dono do perfil"),
            "conversa.hora" => {
                let v = d.attr(x, "datetime").or_else(|| d.attr(x, "data-quando")).unwrap_or("").to_string();
                (crate::tempo::ler(&v).is_ok(), v, "não é uma hora")
            }
            "conversa.escrever" => (d.ancestral(x, &|n| n.tag == "form").is_some() && (d.nos[x].tag == "textarea" || d.attr(x, "contenteditable") == Some("true")), String::new(), "não é campo de escrever"),
            _ => (false, String::new(), "campo desconhecido"),
        };
        Ok(json!({"passou": passou, "valor": valor, "motivo": if passou { "" } else { motivo }}))
    }

    fn esta_respondendo(&self) -> RA<serde_json::Value> {
        Ok(serde_json::json!({"respondendo": true, "versao": "ensaio"}))
    }

    fn buscar_pessoas(&self, termos: &str) -> RA<Vec<PessoaLida>> {
        let antes = self.aba_aberta.lock().unwrap().clone();
        self.abrir_aba(&format!("/search/results/people/?keywords={}", codificar(termos.trim())));
        let r = self.ler_busca_aberta();
        self.abrir_aba(&antes);
        let out: Vec<PessoaLida> = r?.into_iter().map(|x| PessoaLida { nome: x.nome, perfil_url: x.perfil_url, cargo: x.titulo, ..Default::default() }).collect();
        self.passar("buscar_pessoas", &(termos, out.len()));
        Ok(out)
    }

    fn ler_convites_pendentes(&self) -> RA<Vec<String>> {
        // décima terceira medida: cada convite é um `[role="listitem"]` dentro de `[data-testid="lazy-column"]`,
        // sem `ul` nem `li`, com o link do perfil; menos itens que o contador «Pessoas N» é falha
        let out = self.lista_de_perfis("/mynetwork/invitation-manager/sent/", "Pessoas ", "", "a lista de convites enviados")?;
        self.passar("ler_convites_pendentes", &out);
        Ok(out)
    }
}

/// As mensagens da caixa do Sales Navigator (vigésima oitava medida): todo `li` › `article`. O `article` de fora (a
/// caixa inteira) não é mensagem, e o item da lista (`li` › `a`) não tem `article`.
fn mensagens_da_caixa(d: &Doc) -> Vec<usize> {
    d.achar(0, &|n| n.tag == "article")
        .into_iter()
        .filter(|&a| d.nos[a].pai.map(|p| d.nos[p].tag == "li").unwrap_or(false))
        .collect()
}

/// O nome da conversa aberta na caixa: o `h2` com o rótulo «Conversa com <nome>» (vigésima oitava medida), pelo
/// `[data-anonymize="person-name"]` de dentro ou pelo rótulo; a forma anterior (o nome no próprio `h2`) também vale.
fn nome_da_conversa_da_caixa(d: &Doc) -> String {
    // mutante M-SN-28b: só a forma da vigésima sétima (o nome no próprio `h2`)
    let rotulado = d.achar(0, &|n| n.tag == "h2" && n.attr("aria-label").map(|r| r.starts_with("Conversa com ")).unwrap_or(false)).first().copied();
    if let Some(h) = rotulado.filter(|_| !crate::mutante::ativo("M-SN-28b")) {
        if let Some(&x) = d.achar(h, &|n| n.attr("data-anonymize") == Some("person-name")).first() {
            return d.texto(x);
        }
        return d.attr(h, "aria-label").unwrap_or("").trim_start_matches("Conversa com ").trim().to_string();
    }
    d.achar(0, &|n| n.tag == "h2" && n.attr("data-anonymize") == Some("person-name")).first().map(|&x| d.texto(x)).unwrap_or_default()
}

#[cfg(test)]
mod testes_tipo_da_falha {
    use super::*;
    #[test]
    fn tipo_da_falha_em_uma_palavra() {
        let casos = [
            (Falha::Recusa("o acesso ao LinkedIn está desligado na tela".into()), "acesso-desligado"),
            (Falha::Recusa("nenhum acesso".into()), "acesso-desligado"),
            (Falha::NaoCarregou("a extensão não respondeu no prazo".into()), "extensao-nao-respondeu"),
            (Falha::NaoCarregou("a importação não terminou: (2 de 25 itens preenchidos)".into()), "busca-escondida"),
            (Falha::Recusa("nenhuma aba com busca de pessoas aberta".into()), "sem-busca-aberta"),
            (Falha::Recusa(format!("{AINDA_NAO_DISPONIVEL}: x")), "ainda-nao-disponivel"),
            (Falha::Verificacao, "verificacao"),
            (Falha::Limite, "limite"),
            (Falha::NaoCarregou("página".into()), "nao-carregou"),
            (Falha::NaoAchei("lugar".into()), "nao-achei"),
            (Falha::Rede("x".into()), "rede"),
            (Falha::Recusa("outra".into()), "recusa"),
        ];
        for (f, t) in casos {
            assert_eq!(tipo_da_falha(&f), t, "{f:?}");
        }
    }
}

#[cfg(test)]
mod testes {
    use super::*;
    #[test]
    fn mesma_chave_para_formas_diferentes() {
        let formas = [
            "https://www.linkedin-de-mentira.test/in/carla-modelo",
            "https://www.linkedin-de-mentira.test/in/carla-modelo/",
            "http://www.linkedin-de-mentira.test/in/Carla-Modelo?origem=planilha",
            "www.linkedin-de-mentira.test/in/carla-modelo/#x",
        ];
        for f in formas {
            assert_eq!(chave_do_perfil(f).as_deref(), Some("carla-modelo"), "{f}");
        }
        assert_eq!(chave_do_perfil("https://exemplo.test/empresa/x"), None);
    }
    #[test]
    fn conversa_do_urn() {
        assert_eq!(id_da_conversa_no_urn("urn:li:msg_message:(urn:li:fsd_profile:FICT0000,2-FICT0007-m12)").as_deref(), Some("2-FICT0007"));
    }
    #[test]
    fn chave_com_acento_legivel() {
        assert_eq!(chave_do_perfil("https://www.linkedin.com/in/jos%C3%A9-amostra/").as_deref(), Some("josé-amostra"));
        assert_eq!(chave_do_perfil("https://www.linkedin.com/in/José-Amostra").as_deref(), Some("josé-amostra"));
        assert_eq!(chave_do_perfil("https://www.linkedin.com/in/ana-ficticia/").as_deref(), Some("ana-ficticia"));
        assert_eq!(decodificar_chave("jos%zz"), "jos%zz");
    }
    #[test]
    fn chave_com_simbolo_fora_do_ascii() {
        // vigésima medida (junção 3): «®» no endereço, legível ou codificado, dá a mesma chave legível
        assert_eq!(chave_do_perfil("https://www.linkedin.com/in/eva-ficticia-®/").as_deref(), Some("eva-ficticia-®"));
        assert_eq!(chave_do_perfil("https://www.linkedin.com/in/eva-ficticia-%C2%AE/").as_deref(), Some("eva-ficticia-®"));
        assert_eq!(chave_do_perfil("https://www.linkedin.com/in/EVA-Ficticia-%c2%ae").as_deref(), Some("eva-ficticia-®"));
        assert_eq!(chave_do_perfil("https://www.linkedin.com/in/a<b/"), None);
        assert_eq!(chave_do_perfil("https://www.linkedin.com/in/ /"), None);
    }
    #[test]
    fn base64_confere() {
        assert_eq!(base64(b"Man"), "TWFu");
        assert_eq!(base64(b"Ma"), "TWE=");
        assert_eq!(base64(b"M"), "TQ==");
    }
}
