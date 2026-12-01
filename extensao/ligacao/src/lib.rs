//! Ligação da extensão do Chrome com o motor (parte 4).
//!
//! `AcessoExtensao` cumpre a interface `Acesso` do motor (`motor/src/acesso.rs`) de FORA do motor: cada
//! operação vira um pedido à extensão, que a cumpre na aba do LinkedIn e devolve só os campos da
//! interface (nenhum cookie, senha ou sessão). Dois canais:
//!
//! - **mensagem nativa do Chrome** (principal): o Chrome abre a ponte (`prospeccao-ponte`) quando a
//!   extensão chama `connectNative`; a ponte escuta só em 127.0.0.1 numa porta livre e deixa o endereço
//!   e o número da sessão em `<pasta de dados>/ponte-extensao.json`; o motor lê esse arquivo e fala com a
//!   ponte, que passa o pedido à extensão e devolve a resposta;
//! - **HTTP local** (reserva medida): o motor escuta em 127.0.0.1:47615 e a extensão vem buscar o
//!   próximo pedido (`GET /proxima`) e entrega a resposta (`POST /resposta`).
//!
//! Falhas da página viram as falhas do motor: «verificacao» e «limite» param tudo (item 25); «area» e
//! «nao_carregou» (a página ou o lugar das mensagens não carregou, ou não terminou de carregar, no prazo)
//! viram `Falha::NaoCarregou`; «nao_achei» (a leitura não achou na página o lugar onde a coisa mora: nunca
//! vira lista vazia) vira `Falha::NaoAchei`; «rede» vira `Falha::Rede`; o resto, `Falha::Recusa`.
//!
//! Conversas (extensão 0.6.0, junção com o motor): o item da lista de conversas não traz identificador
//! (medido em 19/11/2026); a extensão devolve em `conversa` uma chave do item (`item-…`), que só vale
//! enquanto o item estiver igual na página, e a ligação diz ao motor que a lista é assim
//! (`lista_sem_identificador`). `abrir_conversa_conferida` abre pela chave do item ou pelo identificador da
//! conversa e devolve o identificador do endereço e o identificador interno do participante (o do link do
//! cabeçalho, que começa por «ACo» na página de verdade); com a pessoa esperada, a extensão recusa sem ler
//! quando a conversa é de outra pessoa. `id_interno_do_perfil` devolve o `recipient` do link «Enviar
//! mensagem» lido no perfil, que o motor guarda no contato e usa para conferir o dono, nunca o nome.
//!
//! Convite (extensão 0.7.0, décima segunda medida): «nota_longa» (a nota maior que o limite de caracteres
//! lido na página; nada saiu) vira `Falha::NotaLonga(<limite>)`; `limite_da_nota` devolve o limite lido no
//! último convite com nota. `ler_convites_pendentes` aceita da extensão cada convite como objeto (`chave`,
//! `perfil_url`, `nome`, `tempo`, `nota`) e entrega ao motor a chave do perfil.
//!
//! Aceite e extensão que não responde (extensão 0.9.0, décima sexta medida): `convite_aceito` lê o `estado` da
//! extensão, que decide pela lista de conexões e pela de convites enviados, sem abrir o perfil: «aceito» vira
//! `Some(true)`, «nenhuma» (não está em nenhuma das duas, lidas inteiras) vira `Some(false)` e «pendente» vira
//! `None` (ainda não aceito); resposta SEM `estado` (a 0.8.0, que decidia pelo perfil e deu falso aceite na
//! página de verdade) vira `None`, nunca aceite. «a extensão não respondeu» (a ponte ou a extensão com o prazo
//! vencido, ou o canal sem resposta no prazo) vira `Falha::NaoCarregou` (passageira: tenta-se de novo na rodada
//! seguinte), nunca falha comum de rede. «nao_conexao» (a primeira mensagem a quem a lista de conexões não
//! confirma) vira `Falha::Recusa` com o motivo.
//!
//! Junção 2 (extensão 0.11.0, décima oitava a vigésima medidas): `convite_aceito_com` passa à extensão a data do
//! convite (`desde`) e o nome da pessoa (`nome`), que o motor guarda; a extensão confere o aceite sem aba à vista (a
//! lista de convites enviados, as conexões já carregadas, a busca de 1º grau pelo nome). «sem_nome» (sem nome para a
//! busca) vira `Falha::NaoAchei`, nunca «não aceitou»; «conexoes_so_a_vista» (a lista de conexões além das carregadas,
//! numa aba nunca mostrada) e «busca_sales_escondida» (a busca do Sales Navigator com a aba escondida) viram
//! `Falha::NaoCarregou` (passageiras). `ler_pessoas_abertas` lê a busca do Sales Navigator que a pessoa deixou aberta
//! (`ler_busca_sales`, nunca pela metade) e o perfil comum de cada lead (`perfil_comum_do_lead`, uma visita por lead);
//! sem aba do Sales Navigator, a busca comum (`ler_busca_aberta`).

//!
//! Junção 3 (extensão 0.12.0, vigésima terceira a vigésima quinta medidas): `retirar_convite` pede a retirada pela lista
//! de convites enviados (recibo só depois do aviso e do sumiço do item); «retirado_ha_pouco» (o aviso das 3 semanas ao
//! convidar de novo) vira `Falha::RetiradoHaPouco`, que não é passageira; «sem_convite» vira `Falha::Recusa`.
//! `buscar_pessoas` pede a busca de pessoas pelos termos (D80, item 5). Extensão sem a operação: «ainda não disponível».
//!
//! Quem já é conexão (extensão 0.17.4; D94 e D118): no convite, a extensão olha o topo do perfil antes de procurar o
//! controle de convidar; com o texto de grau que aparece dizendo 1º grau, nada é clicado e a resposta «ja_conexao» vira
//! `Falha::JaConexao`, que o motor trata como convite pulado (a pessoa conta como quem aceitou e segue). A leitura do
//! perfil traz o grau (`grau`, o do texto que aparece; `null` = não se sabe), que entra no `Perfil` e o motor guarda no
//! contato.
//!
//! A conta entrada (extensão 0.16.0, trigésima primeira medida): `conta_ligada` responde à pergunta que o motor faz ao
//! ligar o acesso (`perguntar_conta_entrada`) e antes de cada ação que não é visita (`perceber_conta`), pela operação
//! `conta_entrada` da extensão (o endereço final do próprio perfil). A conta lida fica guardada por `prazo_conta`
//! (`PRAZO_DA_CONTA`, 5 minutos), para o próprio perfil não ser aberto a cada ação: dentro do prazo a resposta é a
//! guardada, SEM abrir a página. Por isso a conta trocada no Chrome dentro do prazo só é percebida na primeira pergunta
//! depois de ele vencer; até lá o motor segue com a conta de antes. «Não sei» (`conta: null`), a resposta sem a forma
//! da chave e a extensão sem a operação (0.15.1 e antes) viram `None` («não sei») e não ficam guardados; a falha da
//! página vira a falha do motor e apaga a guardada.

use motor::acesso::{Acesso, Anexo, ConversaAberta, Destino, Falha, ItemConversa, MensagemLida, Perfil, PessoaLida, Recibo, ResultadoBusca, RA, AINDA_NAO_DISPONIVEL};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Condvar, Mutex};
use std::time::{Duration, Instant};

pub const ARQUIVO_PONTE: &str = "ponte-extensao.json";
pub const PORTA_HTTP_RESERVA: u16 = 47615;
pub const NOME_PONTE: &str = "com.prospeccao.ponte";
/// O começo do motivo de toda falha «a extensão não respondeu» (ponte, extensão ou canal sem resposta no prazo).
pub const NAO_RESPONDEU: &str = "a extensão não respondeu";
/// Quanto vale a conta entrada lida pela extensão (0.16.0): dentro do prazo, a resposta guardada, sem abrir o próprio
/// perfil de novo. Trocada a conta no Chrome dentro do prazo, o motor só a percebe depois que ele vence.
pub const PRAZO_DA_CONTA: Duration = Duration::from_secs(300);

/// Um canal até a extensão: manda um pedido `{op, args}` e espera o resultado.
pub trait Canal: Send + Sync {
    fn pedir(&self, op: &str, args: Value, prazo: Duration) -> Result<Value, String>;
    fn nome(&self) -> &'static str;
}

// ------------------------------------------------------------------ canal 1: a ponte nativa
pub struct CanalPonte {
    pub pasta_dados: PathBuf,
    seq: Mutex<u64>,
}

impl CanalPonte {
    pub fn novo(pasta_dados: &Path) -> Self {
        CanalPonte { pasta_dados: pasta_dados.to_path_buf(), seq: Mutex::new(0) }
    }
    fn endereco(&self) -> Result<(u16, String), String> {
        let f = self.pasta_dados.join(ARQUIVO_PONTE);
        let txt = std::fs::read_to_string(&f).map_err(|_| "a ponte da extensão não está aberta (o Chrome com a extensão está aberto?)".to_string())?;
        let v: Value = serde_json::from_str(&txt).map_err(|e| format!("arquivo da ponte ilegível: {e}"))?;
        let porta = v["porta"].as_u64().ok_or("arquivo da ponte sem porta")? as u16;
        Ok((porta, v["sessao"].as_str().unwrap_or("").to_string()))
    }
}

impl Canal for CanalPonte {
    fn nome(&self) -> &'static str {
        "mensagem-nativa"
    }
    fn pedir(&self, op: &str, args: Value, prazo: Duration) -> Result<Value, String> {
        let (porta, sessao) = self.endereco()?;
        let id = {
            let mut s = self.seq.lock().unwrap();
            *s += 1;
            *s
        };
        let mut c = TcpStream::connect(("127.0.0.1", porta)).map_err(|e| format!("a ponte não respondeu: {e}"))?;
        // a ponte devolve «a extensão não respondeu» no prazo pedido; a leitura daqui espera um pouco mais
        c.set_read_timeout(Some(prazo + Duration::from_secs(5))).ok();
        let linha = json!({"sessao": sessao, "id": id, "op": op, "args": args, "prazo_ms": prazo.as_millis() as u64}).to_string();
        c.write_all(linha.as_bytes()).and_then(|_| c.write_all(b"\n")).map_err(|e| format!("ponte: {e}"))?;
        let mut r = String::new();
        BufReader::new(c).read_line(&mut r).map_err(|e| format!("{NAO_RESPONDEU} (sem resposta da ponte no prazo: {e})"))?;
        let v: Value = serde_json::from_str(r.trim()).map_err(|e| format!("resposta ilegível da ponte: {e}"))?;
        if let Some(e) = v.get("erro").and_then(|x| x.as_str()) {
            // a ponte com o prazo vencido: falha própria, com o mesmo começo de motivo
            if v.get("falha").and_then(|x| x.as_str()) == Some("nao_respondeu") && !e.starts_with(NAO_RESPONDEU) {
                return Err(format!("{NAO_RESPONDEU}: {e}"));
            }
            return Err(e.to_string());
        }
        Ok(v["resultado"].clone())
    }
}

// ------------------------------------------------------------------ canal 2: HTTP local (reserva)
#[derive(Default)]
struct Caixa {
    proximo: Option<Value>,
    respostas: HashMap<u64, Value>,
}

pub struct CanalHttp {
    caixa: Arc<(Mutex<Caixa>, Condvar)>,
    seq: Mutex<u64>,
    pub porta: u16,
}

impl CanalHttp {
    /// Escuta só em 127.0.0.1. Porta 0 = livre (só para teste; a extensão procura a 47615).
    pub fn abrir(porta: u16) -> Result<CanalHttp, String> {
        let l = TcpListener::bind(("127.0.0.1", porta)).map_err(|e| format!("HTTP local {porta}: {e}"))?;
        let porta = l.local_addr().map_err(|e| e.to_string())?.port();
        let caixa: Arc<(Mutex<Caixa>, Condvar)> = Arc::new((Mutex::new(Caixa::default()), Condvar::new()));
        let cx = caixa.clone();
        std::thread::spawn(move || {
            for s in l.incoming().flatten() {
                let cx = cx.clone();
                std::thread::spawn(move || {
                    let _ = atender_http(s, &cx);
                });
            }
        });
        Ok(CanalHttp { caixa, seq: Mutex::new(0), porta })
    }
}

fn atender_http(mut s: TcpStream, cx: &Arc<(Mutex<Caixa>, Condvar)>) -> std::io::Result<()> {
    s.set_read_timeout(Some(Duration::from_secs(10)))?;
    let mut leitor = BufReader::new(s.try_clone()?);
    let mut primeira = String::new();
    leitor.read_line(&mut primeira)?;
    let mut tamanho = 0usize;
    let mut origem = String::new();
    loop {
        let mut l = String::new();
        if leitor.read_line(&mut l)? == 0 || l == "\r\n" || l == "\n" {
            break;
        }
        let lw = l.to_ascii_lowercase();
        if let Some(v) = lw.strip_prefix("content-length:") {
            tamanho = v.trim().parse().unwrap_or(0);
        }
        if let Some(v) = lw.strip_prefix("origin:") {
            origem = v.trim().to_string();
        }
    }
    // só a extensão fala com este canal: pedido de página comum (origem http/https) é recusado
    let de_extensao = origem.is_empty() || origem.starts_with("chrome-extension://");
    let mut corpo = vec![0u8; tamanho];
    leitor.read_exact(&mut corpo)?;
    let (status, resp) = if !de_extensao {
        (403, String::new())
    } else if primeira.starts_with("GET /proxima") {
        let (m, cv) = &**cx;
        let mut c = m.lock().unwrap();
        let fim = Instant::now() + Duration::from_secs(2);
        while c.proximo.is_none() && Instant::now() < fim {
            c = cv.wait_timeout(c, Duration::from_millis(200)).unwrap().0;
        }
        match c.proximo.take() {
            Some(p) => (200, p.to_string()),
            None => (204, String::new()),
        }
    } else if primeira.starts_with("POST /resposta") {
        let v: Value = serde_json::from_slice(&corpo).unwrap_or(json!({}));
        if let Some(id) = v["id"].as_u64() {
            let (m, cv) = &**cx;
            m.lock().unwrap().respostas.insert(id, v["resultado"].clone());
            cv.notify_all();
        }
        (200, "{}".to_string())
    } else {
        (404, String::new())
    };
    let txt = match status {
        200 => "OK",
        204 => "No Content",
        403 => "Forbidden",
        _ => "Not Found",
    };
    write!(s, "HTTP/1.1 {status} {txt}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{resp}", resp.len())?;
    Ok(())
}

impl Canal for CanalHttp {
    fn nome(&self) -> &'static str {
        "http-local"
    }
    fn pedir(&self, op: &str, args: Value, prazo: Duration) -> Result<Value, String> {
        let id = {
            let mut s = self.seq.lock().unwrap();
            *s += 1;
            *s
        };
        let (m, cv) = &*self.caixa;
        let fim = Instant::now() + prazo;
        let mut c = m.lock().unwrap();
        while c.proximo.is_some() && Instant::now() < fim {
            c = cv.wait_timeout(c, Duration::from_millis(100)).unwrap().0;
        }
        // C33-02: a hora em que o pedido vence (a extensão parada que o buscou e só volta depois não o cumpre)
        let vence_em = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
            + prazo.as_millis() as u64;
        c.proximo = Some(json!({"id": id, "op": op, "args": args, "vence_em": vence_em}));
        cv.notify_all();
        loop {
            if let Some(r) = c.respostas.remove(&id) {
                return Ok(r);
            }
            if Instant::now() >= fim {
                c.proximo = None;
                return Err(format!("{NAO_RESPONDEU} (não buscou o pedido no prazo pelo HTTP local)"));
            }
            c = cv.wait_timeout(c, Duration::from_millis(200)).unwrap().0;
        }
    }
}

// ------------------------------------------------------------------ o acesso por extensão
pub struct AcessoExtensao {
    pub canal: Box<dyn Canal>,
    pub prazo: Duration,
    /// Ponto observável da passagem da extensão para o motor (observador O7 dos casos).
    pub passagem: Mutex<Vec<String>>,
    /// Quanto vale a conta entrada lida (`PRAZO_DA_CONTA`; os testes encurtam).
    pub prazo_conta: Duration,
    /// A conta entrada lida e quando (só a lida com a forma da chave; «não sei» nunca fica guardado).
    conta_lida: Mutex<Option<(String, Instant)>>,
}

impl AcessoExtensao {
    pub fn pela_ponte(pasta_dados: &Path) -> Self {
        Self::com(Box::new(CanalPonte::novo(pasta_dados)))
    }
    pub fn pelo_http(porta: u16) -> Result<Self, String> {
        Ok(Self::com(Box::new(CanalHttp::abrir(porta)?)))
    }
    pub fn com(canal: Box<dyn Canal>) -> Self {
        AcessoExtensao { canal, prazo: Duration::from_secs(120), passagem: Mutex::new(vec![]), prazo_conta: PRAZO_DA_CONTA, conta_lida: Mutex::new(None) }
    }

    /// Pedido cru à extensão (para configurar e para o número do menu, que a interface não tem), com o prazo da
    /// ligação (`prazo`).
    pub fn pedir(&self, op: &str, args: Value) -> RA<Value> {
        self.pedir_em(op, args, self.prazo)
    }

    /// O mesmo pedido com um prazo dado (junção 6: a pergunta curta «está respondendo?» leva o prazo dela ao canal).
    pub fn pedir_em(&self, op: &str, args: Value, prazo: Duration) -> RA<Value> {
        let t0 = Instant::now();
        let v = self.canal.pedir(op, args, prazo);
        if std::env::var("ENSAIO_VERBOSO").is_ok() {
            let r = match &v {
                Ok(x) => x.to_string().chars().take(160).collect::<String>(),
                Err(e) => format!("ERRO {e}"),
            };
            eprintln!("  {op} {} ms → {r}", t0.elapsed().as_millis());
        }
        // décima sexta medida: «a extensão não respondeu» é passageira (tenta-se de novo), nunca falha comum de rede
        let v = v.map_err(|e| if e.starts_with(NAO_RESPONDEU) { Falha::NaoCarregou(e) } else { Falha::Rede(e) })?;
        if let Some(f) = v.get("falha").and_then(|x| x.as_str()) {
            let motivo = v.get("motivo").and_then(|x| x.as_str()).unwrap_or("").to_string();
            return Err(match f {
                "verificacao" => Falha::Verificacao,
                "limite" => Falha::Limite,
                "area" => Falha::NaoCarregou(format!("área de mensagens não carregou: {motivo}")),
                "nao_carregou" => Falha::NaoCarregou(motivo),
                "nao_achei" => Falha::NaoAchei(motivo),
                // décima segunda medida: a nota maior que o limite lido na página (a extensão manda o limite)
                "nota_longa" => match v.get("limite").and_then(|x| x.as_u64()) {
                    Some(l) => Falha::NotaLonga(l as u32),
                    None => Falha::Recusa(motivo),
                },
                "rede" => Falha::Rede(motivo),
                "nao_respondeu" => Falha::NaoCarregou(format!("{NAO_RESPONDEU}: {motivo}")),
                "nao_conexao" => Falha::Recusa(format!("não é conexão: {motivo}")),
                // D94 e D118 (extensão 0.17.4): no convite, o topo do perfil diz 1º grau: nada foi clicado
                "ja_conexao" => Falha::JaConexao(motivo),
                // junção 2: as falhas próprias da 0.11.0
                "sem_nome" => Falha::NaoAchei(format!("sem nome para a busca de 1º grau: {motivo}")),
                "conexoes_so_a_vista" => Falha::NaoCarregou(format!("a lista de conexões só carrega mais com a aba à vista: {motivo}")),
                "busca_sales_escondida" => Falha::NaoCarregou(format!("a importação não terminou: {motivo}")),
                // junção 3: as falhas próprias da 0.12.0
                "retirado_ha_pouco" => Falha::RetiradoHaPouco(motivo),
                "sem_convite" => Falha::Recusa(format!("sem convite pendente a retirar: {motivo}")),
                // junção 5: a resposta na caixa do Sales Navigator que seria mensagem paga nova (nada saiu)
                "mensagem_paga" => Falha::Recusa(format!("mensagem paga: {motivo}")),
                _ => Falha::Recusa(motivo),
            });
        }
        Ok(v)
    }

    /// O número de não lidas no menu do topo, só como informação: NÃO é sinal confiável de resposta nova
    /// (medido: no feed vem sem número havendo não lida, e varia com a página). Resposta nova se percebe pela
    /// lista de conversas.
    pub fn nao_lidas_no_menu_nao_confiavel(&self) -> RA<Option<u64>> {
        Ok(self.pedir("ler_menu", json!({}))?["nao_lidas"].as_u64())
    }

    /// Abre a conversa (pela chave do item da lista ou pelo identificador) e devolve, além das mensagens,
    /// o identificador do endereço e a chave do perfil do participante; com `pessoa`, a extensão recusa sem
    /// ler quando a conversa é de outra pessoa. A interface `Acesso` do motor não tem estes campos.
    pub fn abrir_conversa_com_dono(&self, conversa: &str, pessoa: Option<&str>) -> RA<(Option<String>, Option<String>, Vec<MensagemLida>)> {
        let v = self.pedir("abrir_conversa", json!({"conversa": conversa, "pessoa": pessoa}))?;
        let id = v.get("conversa").and_then(|x| x.as_str()).map(String::from);
        let dono = v.get("perfil").and_then(|p| p.get("chave")).and_then(|x| x.as_str()).map(String::from);
        Ok((id, dono, mensagens_de(&v)))
    }

    fn enviar(&self, d: Value, texto: &str, anexo: Option<&Anexo>) -> RA<Recibo> {
        let a = anexo.map(|a| json!({"nome": a.nome, "tipo": a.tipo, "base64": base64(&a.bytes)}));
        let v = self.pedir("enviar_mensagem", json!({"destino": d, "texto": texto, "anexo": a}))?;
        let urn = v.get("urn").and_then(|x| x.as_str()).filter(|s| !s.is_empty()).map(String::from);
        let Some(urn) = urn else {
            return Err(Falha::Recusa("a extensão não devolveu o identificador da mensagem".into()));
        };
        let conversa = v.get("conversa").and_then(|x| x.as_str()).map(String::from).or_else(|| conversa_do_urn(&urn));
        Ok(Recibo { urn: Some(urn), conversa })
    }

    /// «Está respondendo?» com o prazo dado. Extensão anterior, sem a operação: a pergunta inofensiva `tipo`, no que
    /// sobrou do mesmo prazo; se ela responde, a extensão está respondendo (sem a versão, com `sem_operacao_propria`).
    fn esta_respondendo_com(&self, prazo: Duration) -> RA<Value> {
        let fim = Instant::now() + prazo;
        match self.pedir_em("esta_respondendo", json!({}), prazo) {
            Err(Falha::Rede(m)) if m.contains("operação desconhecida") => {
                let resta = fim.saturating_duration_since(Instant::now()).max(Duration::from_millis(100));
                let t = self.pedir_em("tipo", json!({}), resta)?;
                Ok(json!({"respondendo": t.is_string(), "sem_operacao_propria": true}))
            }
            r => r,
        }
    }

    fn passar(&self, op: &str, v: &impl std::fmt::Debug) {
        self.passagem.lock().unwrap().push(format!("{op}: {v:?}"));
    }

    /// A conta entrada pela extensão, sem a guarda: a pergunta `conta_entrada` (0.16.0). `None` = «não sei».
    fn ler_conta_entrada(&self) -> RA<Option<String>> {
        let v = match self.pedir("conta_entrada", json!({})) {
            // a extensão anterior à 0.16.0 não tem a operação: «não sei», como o acesso sem a operação
            Err(Falha::Rede(m)) if m.contains("operação desconhecida") => return Ok(None),
            r => r?,
        };
        Ok(v.get("conta").and_then(|x| x.as_str()).map(|s| s.trim().to_string()).filter(|s| forma_de_conta(s)))
    }
}

/// A conta devolvida tem a forma de uma chave de perfil: não vazia, nunca o atalho «me», sem barra, «?», «#», «%» nem
/// espaço (a extensão já devolve a chave na forma única; a ligação confere de novo antes de o motor guardar).
fn forma_de_conta(s: &str) -> bool {
    !s.is_empty() && s != "me" && !s.chars().any(|c| matches!(c, '/' | '?' | '#' | '%') || c.is_whitespace() || c.is_control())
}

/// As mensagens da resposta de `abrir_conversa`: `{conversa, perfil, mensagens: [...]}` (0.5.0) ou a lista
/// pura (0.4.0).
fn mensagens_de(v: &Value) -> Vec<MensagemLida> {
    let lista = v.get("mensagens").and_then(|x| x.as_array()).or_else(|| v.as_array()).cloned().unwrap_or_default();
    lista
        .iter()
        .map(|x| MensagemLida {
            urn: txt(x, "urn"),
            do_contato: x["do_contato"].as_bool().unwrap_or(false),
            texto: txt(x, "texto"),
            hora: txt(x, "hora"),
            anexo: x["anexo"].as_str().map(String::from),
            // 0.17.5: a mensagem com imagem (sem nome de arquivo); a extensão anterior não manda o campo: sem imagem
            imagem: x["imagem"].as_bool().unwrap_or(false),
        })
        .collect()
}

fn txt(v: &Value, k: &str) -> String {
    v.get(k).and_then(|x| x.as_str()).unwrap_or("").to_string()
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

/// A conversa a partir do identificador da mensagem, na forma que o LinkedIn de mentira usa
/// (`…,<conversa>-m<n>)`), a mesma leitura do acesso de ensaio.
pub fn conversa_do_urn(urn: &str) -> Option<String> {
    let dentro = urn.rsplit_once(',')?.1.trim_end_matches(')');
    Some(dentro.rsplit_once("-m")?.0.to_string())
}

impl Acesso for AcessoExtensao {
    fn tipo(&self) -> &'static str {
        "extensao"
    }

    fn ler_busca_aberta(&self) -> RA<Vec<ResultadoBusca>> {
        let v = self.pedir("ler_busca_aberta", json!({}))?;
        let out: Vec<ResultadoBusca> = v
            .as_array()
            .cloned()
            .unwrap_or_default()
            .iter()
            .map(|x| ResultadoBusca { nome: txt(x, "nome"), perfil_url: txt(x, "perfil_url"), grau: x["grau"].as_u64().map(|g| g as u8), titulo: txt(x, "titulo") })
            .collect();
        self.passar("ler_busca_aberta", &out);
        Ok(out)
    }

    /// Junção 2 (C19-13): a busca do Sales Navigator que a pessoa deixou aberta, inteira (a extensão nunca a devolve pela
    /// metade: com a aba escondida, `Falha::NaoCarregou` «a importação não terminou», com quantos leu), e o perfil comum
    /// de cada lead pelo menu dele (uma visita por lead). Sem aba do Sales Navigator, a busca comum aberta, como antes.
    fn ler_pessoas_abertas(&self) -> RA<Vec<PessoaLida>> {
        let v = match self.pedir("ler_busca_sales", json!({})) {
            Err(Falha::Recusa(m)) if m.contains("nenhuma aba com a busca de pessoas do Sales Navigator") => None,
            Err(Falha::Rede(m)) if m.contains("operação desconhecida") => None,
            r => Some(r?),
        };
        let Some(v) = v else {
            let out: Vec<PessoaLida> = self
                .ler_busca_aberta()?
                .into_iter()
                .map(|r| PessoaLida { nome: r.nome, perfil_url: r.perfil_url, cargo: r.titulo, ..Default::default() })
                .collect();
            return Ok(out);
        };
        let itens = v.get("itens").and_then(|x| x.as_array()).cloned().ok_or_else(|| Falha::NaoAchei("a busca do Sales Navigator sem a lista de itens".into()))?;
        let mut out = Vec::new();
        for x in &itens {
            let lead = txt(x, "lead_url");
            let p = self.pedir("perfil_comum_do_lead", json!({"lead": lead}))?;
            let perfil_url = txt(&p, "perfil_url");
            if perfil_url.is_empty() {
                return Err(Falha::NaoAchei(format!("o perfil comum do lead {lead}")));
            }
            out.push(PessoaLida { nome: txt(x, "nome"), perfil_url, cargo: txt(x, "cargo"), empresa: txt(x, "empresa"), local: txt(x, "local") });
        }
        self.passar("ler_pessoas_abertas", &out);
        Ok(out)
    }

    fn ler_perfil(&self, chave: &str) -> RA<Perfil> {
        let mut v = self.pedir("ler_perfil", json!({"chave": chave}))?;
        // junção 2 (C17-01): o cargo do perfil é a linha do cargo do topo, que a extensão devolve em `titulo`
        if v.get("cargo").map(|c| c.is_null()).unwrap_or(true) {
            if let Some(t) = v.get("titulo").cloned() {
                v["cargo"] = t;
            }
        }
        let p = Perfil::de_json(&v);
        self.passar("ler_perfil", &p);
        Ok(p)
    }

    fn enviar_convite(&self, chave: &str, nota: Option<&str>) -> RA<Recibo> {
        self.pedir("enviar_convite", json!({"chave": chave, "nota": nota}))?;
        Ok(Recibo { urn: None, conversa: None })
    }

    /// Junção 3: a retirada pela lista de convites enviados; recibo só com `retirada.retirado` verdadeiro (a extensão o
    /// dá depois do aviso, do sumiço do item e do contador um a menos).
    fn retirar_convite(&self, chave: &str) -> RA<Recibo> {
        let v = match self.pedir("retirar_convite", json!({"chave": chave})) {
            Err(Falha::Rede(m)) if m.contains("operação desconhecida") => {
                return Err(Falha::Recusa(format!("{AINDA_NAO_DISPONIVEL}: retirar o convite (a extensão instalada não tem esta operação)")))
            }
            r => r?,
        };
        if v.get("retirada").and_then(|r| r.get("retirado")).and_then(|x| x.as_bool()) != Some(true) {
            return Err(Falha::Recusa("a extensão não confirmou a retirada".into()));
        }
        self.passar("retirar_convite", &v);
        Ok(Recibo { urn: None, conversa: None })
    }

    /// Junção 5 (vigésima sétima medida): a lista da caixa do Sales Navigator, sem abrir conversa (`quantas: 0`); a
    /// caixa vazia só com `vazia: true` da extensão; a lista que não chegou é a falha «não carregou» da 0.14.0.
    /// Extensão sem a operação: «ainda não disponível» (o motor então não olha a caixa).
    /// Extensão 0.17.7 (achado 76): a lista vem inteira, para qualquer número de conversas (`quantas` só limita quantas a
    /// extensão abre). A lista vazia com conversas na caixa (`na_lista` maior que zero: a 0.17.6, que devolvia só as
    /// abertas) continua falha, nunca caixa vazia, com o motivo próprio (a extensão cortou a lista), separado do «não sei
    /// se carregou».
    fn ler_caixa_sales(&self) -> RA<Vec<ItemConversa>> {
        let v = match self.pedir("ler_caixa_sales", json!({"quantas": 0})) {
            Err(Falha::Rede(m)) if m.contains("operação desconhecida") => {
                return Err(Falha::Recusa(format!("{AINDA_NAO_DISPONIVEL}: ler a caixa do Sales Navigator (a extensão instalada não tem esta operação)")))
            }
            r => r?,
        };
        let Some(lista) = v.get("conversas").and_then(|x| x.as_array()) else {
            return Err(Falha::NaoCarregou("a extensão não devolveu a lista da caixa do Sales Navigator".into()));
        };
        let na_lista = v.get("na_lista").and_then(|x| x.as_u64()).unwrap_or(0);
        if lista.is_empty() && na_lista > 0 {
            return Err(Falha::NaoCarregou(format!(
                "a extensão viu {na_lista} conversa(s) na caixa do Sales Navigator e devolveu a lista sem nenhuma (a extensão anterior à 0.17.7 corta a lista pelo número de conversas a abrir): atualize a extensão"
            )));
        }
        if lista.is_empty() && v.get("vazia").and_then(|x| x.as_bool()) != Some(true) {
            // lista vazia sem a certeza da extensão (a 0.13.0 lia sem esperar): não é caixa vazia
            return Err(Falha::NaoCarregou("a caixa do Sales Navigator veio sem conversas e sem o aviso de caixa vazia: não sei se carregou".into()));
        }
        let out: Vec<ItemConversa> = lista
            .iter()
            .map(|x| ItemConversa { conversa: txt(x, "conversa"), nome: txt(x, "nome"), trecho: txt(x, "trecho"), hora: txt(x, "hora"), nao_lida: false, patrocinada: false })
            .collect();
        self.passar("ler_caixa_sales", &out);
        Ok(out)
    }

    fn abrir_conversa_sales(&self, conversa: &str) -> RA<Vec<MensagemLida>> {
        let v = match self.pedir("ler_conversa_sales", json!({"conversa": conversa})) {
            Err(Falha::Rede(m)) if m.contains("operação desconhecida") => {
                return Err(Falha::Recusa(format!("{AINDA_NAO_DISPONIVEL}: abrir conversa da caixa do Sales Navigator (a extensão instalada não tem esta operação)")))
            }
            r => r?,
        };
        let out: Vec<MensagemLida> = v
            .get("mensagens")
            .and_then(|x| x.as_array())
            .cloned()
            .unwrap_or_default()
            .iter()
            .map(|x| MensagemLida {
                urn: txt(x, "urn"),
                do_contato: x["autor"] == "pessoa",
                texto: txt(x, "texto"),
                hora: x["datahora_utc"].as_str().map(String::from).unwrap_or_else(|| txt(x, "hora")),
                anexo: x["anexo"].as_str().map(String::from),
                imagem: false,
            })
            .collect();
        self.passar("abrir_conversa_sales", &out);
        Ok(out)
    }

    fn responder_sales(&self, conversa: &str, nome: &str, texto: &str, anexo: Option<&Anexo>) -> RA<Recibo> {
        let a = anexo.map(|a| json!({"nome": a.nome, "tipo": a.tipo, "base64": base64(&a.bytes)}));
        let v = match self.pedir("responder_sales", json!({"conversa": conversa, "texto": texto, "anexo": a, "nome": nome})) {
            Err(Falha::Rede(m)) if m.contains("operação desconhecida") => {
                return Err(Falha::Recusa(format!("{AINDA_NAO_DISPONIVEL}: responder na caixa do Sales Navigator (a extensão instalada não tem esta operação)")))
            }
            r => r?,
        };
        // o recibo só com a mensagem nova na conversa (a extensão a devolve depois de vê-la, com o texto e o anexo)
        let Some(m) = v.get("mensagem").filter(|m| m.is_object()) else {
            return Err(Falha::Recusa("a extensão não confirmou a mensagem na conversa da caixa".into()));
        };
        if txt(m, "texto").trim() != texto.trim() || anexo.map(|a| m["anexo"].as_str() != Some(a.nome.as_str())).unwrap_or(false) {
            return Err(Falha::Recusa("a mensagem na conversa da caixa não é a pedida".into()));
        }
        let rec = Recibo { urn: v.get("urn").and_then(|x| x.as_str()).map(String::from), conversa: Some(conversa.to_string()) };
        self.passar("responder_sales", &rec);
        Ok(rec)
    }

    /// Junção 3 (D80, item 5): a busca de pessoas pelos termos, sem visitar ninguém.
    /// Junção 4: a pergunta com nome próprio «está respondendo?» (a operação `esta_respondendo` da 0.13.0, que não lê
    /// nem mexe em página). Extensão anterior, sem a operação: a pergunta inofensiva `tipo`; se ela responde, a
    /// extensão está respondendo (sem a versão, com `sem_operacao_propria`).
    fn esta_respondendo(&self) -> RA<Value> {
        self.esta_respondendo_com(self.prazo)
    }

    /// Junção 6: a mesma pergunta com o prazo dado, levado ao canal (a ponte e o HTTP local esperam só ele); sem
    /// resposta no prazo, «a extensão não respondeu» (`Falha::NaoCarregou`, tipo `extensao-nao-respondeu`).
    fn esta_respondendo_em(&self, prazo: Duration) -> RA<Value> {
        self.esta_respondendo_com(prazo)
    }

    /// Extensão 0.16.0 (trigésima primeira medida): a conta do LinkedIn entrada no Chrome, pelo endereço final do próprio
    /// perfil, guardada por `prazo_conta`. Ver o cabeçalho deste arquivo («A conta entrada»).
    fn conta_ligada(&self) -> RA<Option<String>> {
        if let Some((c, quando)) = self.conta_lida.lock().unwrap().clone() {
            if quando.elapsed() < self.prazo_conta {
                return Ok(Some(c));
            }
        }
        let r = self.ler_conta_entrada();
        *self.conta_lida.lock().unwrap() = match &r {
            Ok(Some(c)) => Some((c.clone(), Instant::now())),
            _ => None,
        };
        self.passar("conta_ligada", &r);
        r
    }

    fn buscar_pessoas(&self, termos: &str) -> RA<Vec<PessoaLida>> {
        let v = match self.pedir("buscar_pessoas", json!({"termos": termos})) {
            Err(Falha::Rede(m)) if m.contains("operação desconhecida") => {
                return Err(Falha::Recusa(format!("{AINDA_NAO_DISPONIVEL}: buscar pessoas (a extensão instalada não tem esta operação)")))
            }
            r => r?,
        };
        let lista = v.as_array().cloned().ok_or_else(|| Falha::NaoAchei("a busca de pessoas sem a lista".into()))?;
        let txt = |x: &Value, k: &str| x.get(k).and_then(|y| y.as_str()).unwrap_or("").to_string();
        Ok(lista.iter().map(|x| PessoaLida { nome: txt(x, "nome"), perfil_url: txt(x, "perfil_url"), cargo: txt(x, "titulo"), ..Default::default() }).collect())
    }

    fn enviar_mensagem(&self, destino: &Destino, texto: &str, anexo: Option<&Anexo>) -> RA<Recibo> {
        let d = match destino {
            Destino::Conversa(c) => json!({"conversa": c}),
            Destino::Pessoa(p) => json!({"pessoa": p}),
        };
        self.enviar(d, texto, anexo)
    }

    fn ler_lista_conversas(&self) -> RA<Vec<ItemConversa>> {
        let v = self.pedir("ler_lista_conversas", json!({}))?;
        let out: Vec<ItemConversa> = v
            .as_array()
            .cloned()
            .unwrap_or_default()
            .iter()
            .map(|x| ItemConversa {
                conversa: txt(x, "conversa"),
                nome: txt(x, "nome"),
                trecho: txt(x, "trecho"),
                hora: txt(x, "hora"),
                nao_lida: x["nao_lida"].as_bool().unwrap_or(false),
                patrocinada: x["patrocinada"].as_bool().unwrap_or(false),
            })
            .collect();
        self.passar("ler_lista_conversas", &out);
        Ok(out)
    }

    fn abrir_conversa(&self, conversa: &str) -> RA<Vec<MensagemLida>> {
        let v = self.pedir("abrir_conversa", json!({"conversa": conversa}))?;
        let out = mensagens_de(&v);
        self.passar("abrir_conversa", &out);
        Ok(out)
    }

    fn abrir_conversa_conferida(&self, chave_do_item: &str, pessoa: Option<&str>) -> RA<ConversaAberta> {
        let v = self.pedir("abrir_conversa", json!({"conversa": chave_do_item, "pessoa": pessoa}))?;
        let c = ConversaAberta {
            conversa: v.get("conversa").and_then(|x| x.as_str()).map(String::from),
            perfil: v.get("perfil").and_then(|p| p.get("chave")).and_then(|x| x.as_str()).map(String::from),
            mensagens: mensagens_de(&v),
        };
        self.passar("abrir_conversa_conferida", &c);
        Ok(c)
    }

    fn perfil_da_conversa(&self, chave_do_item: &str) -> RA<Option<String>> {
        let v = self.pedir("perfil_da_conversa", json!({"conversa": chave_do_item}))?;
        Ok(v.get("perfil").and_then(|x| x.as_str()).map(String::from))
    }

    fn enviar_mensagem_conferida(&self, destino: &Destino, pessoa: &str, texto: &str, anexo: Option<&Anexo>) -> RA<Recibo> {
        let d = match destino {
            Destino::Conversa(c) => json!({"conversa": c, "pessoa": pessoa}),
            Destino::Pessoa(p) => json!({"pessoa": p}),
        };
        self.enviar(d, texto, anexo)
    }

    fn id_interno_do_perfil(&self, chave: &str) -> RA<Option<String>> {
        let v = self.pedir("id_interno", json!({"chave": chave}))?;
        Ok(v.get("id").and_then(|x| x.as_str()).filter(|s| !s.is_empty()).map(String::from))
    }

    fn lista_sem_identificador(&self) -> bool {
        true
    }

    fn escolher_primeira_mensagem(&self, caminho: Option<&str>) -> RA<()> {
        self.pedir("configurar", json!({"primeira_mensagem": caminho.unwrap_or("pagina-nova")}))?;
        Ok(())
    }

    fn limite_da_nota(&self) -> RA<Option<u32>> {
        let v = self.pedir("limite_nota", json!({}))?;
        Ok(v.get("limite").and_then(|x| x.as_u64()).map(|l| l as u32))
    }

    /// Décima sexta medida (0.9.0): o aceite pela lista de conexões, sem abrir o perfil. `estado` «aceito»
    /// (está na lista de conexões) → `Some(true)`; «nenhuma» (não está nem nela nem na de convites enviados,
    /// lidas inteiras) → `Some(false)`; «pendente» (está na de convites enviados) → `None` (ainda não aceito).
    /// Extensão antiga: sem a operação, ou a 0.8.0, que responde sem `estado` (o sinal do perfil, que deu falso
    /// aceite na página de verdade) → `None`, e o motor não dá o convite por aceito.
    fn convite_aceito(&self, chave: &str) -> RA<Option<bool>> {
        self.convite_aceito_com(chave, None, None)
    }

    /// Junção 2: o mesmo pedido, com `desde` (a data do convite) e `nome` (o nome da pessoa) quando o motor os tem.
    fn convite_aceito_com(&self, chave: &str, desde: Option<&str>, nome: Option<&str>) -> RA<Option<bool>> {
        let mut args = json!({"chave": chave});
        if let Some(d) = desde {
            args["desde"] = json!(d);
        }
        if let Some(n) = nome.filter(|n| !n.trim().is_empty()) {
            args["nome"] = json!(n);
        }
        let v = match self.pedir("convite_aceito", args) {
            Err(Falha::Rede(m)) if m.contains("operação desconhecida") => return Ok(None),
            r => r?,
        };
        let a = match v.get("estado").and_then(|x| x.as_str()) {
            Some("aceito") if v.get("aceito").and_then(|x| x.as_bool()) == Some(true) => Some(true),
            Some("nenhuma") => Some(false),
            _ => None,
        };
        self.passar("convite_aceito", &(chave, a));
        Ok(a)
    }

    fn ler_convites_pendentes(&self) -> RA<Vec<String>> {
        let v = self.pedir("ler_convites_pendentes", json!({}))?;
        // 0.7.0: cada convite é um objeto com a chave do perfil; 0.6.0 e antes: a chave pura
        let out: Vec<String> = v
            .as_array()
            .cloned()
            .unwrap_or_default()
            .iter()
            .filter_map(|x| x.as_str().map(String::from).or_else(|| x.get("chave").and_then(|c| c.as_str()).map(String::from)))
            .collect();
        self.passar("ler_convites_pendentes", &out);
        Ok(out)
    }

    /// Itens 86 e 87 (extensão 0.15.0): as regras em uso, inteiras, passadas à extensão, que acha por elas o nome, o
    /// cargo, a hora, o controle de convidar e o campo de escrever (e diz «campo «<campo>»: …» quando não acha).
    /// Extensão anterior, sem a operação: «ainda não disponível» (ela segue só com as regras do programa).
    fn usar_regras(&self, regras: &Value) -> RA<()> {
        match self.pedir("usar_regras", json!({"regras": regras})) {
            Err(Falha::Rede(m)) if m.contains("operação desconhecida") => {
                Err(Falha::Recusa(format!("{AINDA_NAO_DISPONIVEL}: usar as regras aprendidas (a extensão instalada não tem esta operação)")))
            }
            Err(f) => Err(f),
            Ok(_) => {
                self.passar("usar_regras", regras);
                Ok(())
            }
        }
    }

    /// O retrato só do pedaço da página onde o campo mora (a extensão abre a página do alvo e copia o pedaço, sem
    /// roteiro, estilo, imagem nem texto digitado; nunca cookie, nunca a página inteira).
    fn retrato_para_achar(&self, campo: &str, alvo: &str) -> RA<String> {
        let v = match self.pedir("retrato_para_achar", json!({"campo": campo, "alvo": alvo})) {
            Err(Falha::Rede(m)) if m.contains("operação desconhecida") => {
                return Err(Falha::Recusa(format!("{AINDA_NAO_DISPONIVEL}: retrato da página (a extensão instalada não tem esta operação)")))
            }
            r => r?,
        };
        let Some(r) = v.get("retrato").and_then(|x| x.as_str()).filter(|x| !x.is_empty()) else {
            return Err(Falha::NaoCarregou(format!("a extensão não devolveu o retrato do pedaço da página de {campo}")));
        };
        self.passar("retrato_para_achar", &(campo, r.len()));
        Ok(r.to_string())
    }

    /// O teste próprio do campo para a regra proposta, feito no navegador: `{passou, valor, motivo}`.
    fn testar_regra(&self, campo: &str, alvo: &str, regra: &str) -> RA<Value> {
        let v = match self.pedir("testar_regra", json!({"campo": campo, "alvo": alvo, "regra": regra})) {
            Err(Falha::Rede(m)) if m.contains("operação desconhecida") => {
                return Err(Falha::Recusa(format!("{AINDA_NAO_DISPONIVEL}: testar a regra de um campo (a extensão instalada não tem esta operação)")))
            }
            r => r?,
        };
        // «passou» só com o verdadeiro explícito da extensão
        let t = json!({"passou": v.get("passou") == Some(&json!(true)), "valor": txt(&v, "valor"), "motivo": txt(&v, "motivo")});
        self.passar("testar_regra", &t);
        Ok(t)
    }
}

/// Número aleatório da sessão da ponte (sem biblioteca: o semeador aleatório da biblioteca padrão).
pub fn numero_de_sessao() -> String {
    use std::hash::{BuildHasher, Hasher};
    let mut s = String::new();
    for i in 0..2u64 {
        let mut h = std::collections::hash_map::RandomState::new().build_hasher();
        h.write_u64(i ^ std::process::id() as u64);
        h.write_u128(std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0));
        s.push_str(&format!("{:016x}", h.finish()));
    }
    s
}

#[cfg(test)]
mod testes {
    use super::*;
    #[test]
    fn conversa_do_identificador() {
        assert_eq!(conversa_do_urn("urn:li:msg_message:(urn:li:fsd_profile:FICT0000,2-FICT0007-m12)").as_deref(), Some("2-FICT0007"));
    }
    #[test]
    fn falhas_da_pagina_viram_falhas_do_motor() {
        struct Fixo(Value);
        impl Canal for Fixo {
            fn pedir(&self, _: &str, _: Value, _: Duration) -> Result<Value, String> {
                Ok(self.0.clone())
            }
            fn nome(&self) -> &'static str {
                "fixo"
            }
        }
        let a = |v: Value| AcessoExtensao::com(Box::new(Fixo(v)));
        assert_eq!(a(json!({"falha": "verificacao"})).ler_perfil("x").unwrap_err(), Falha::Verificacao);
        assert_eq!(a(json!({"falha": "limite"})).enviar_convite("x", None).unwrap_err(), Falha::Limite);
        match a(json!({"falha": "area", "motivo": "m"})).enviar_mensagem(&Destino::Pessoa("x".into()), "t", None) {
            Err(Falha::NaoCarregou(m)) => assert!(m.starts_with("área de mensagens não carregou")),
            outro => panic!("{outro:?}"),
        }
        // sem identificador de mensagem não há recibo
        assert!(matches!(a(json!({"urn": null})).enviar_mensagem(&Destino::Pessoa("x".into()), "t", None), Err(Falha::Recusa(_))));
        // «não achei» é falha, nunca lista vazia
        match a(json!({"falha": "nao_achei", "motivo": "não achei na página: a lista de conversas"})).ler_lista_conversas() {
            Err(Falha::NaoAchei(m)) => assert!(m.contains("não achei")),
            outro => panic!("{outro:?}"),
        }
        // «a página não carregou» tem tipo próprio, nunca falha comum de rede
        assert_eq!(a(json!({"falha": "nao_carregou", "motivo": "m"})).abrir_conversa_conferida("item-00", None).unwrap_err(), Falha::NaoCarregou("m".into()));
        assert_eq!(a(json!({"falha": "rede", "motivo": "m"})).ler_perfil("x").unwrap_err(), Falha::Rede("m".into()));
        // a nota maior que o limite lido na página: falha própria, com o limite
        assert_eq!(a(json!({"falha": "nota_longa", "limite": 200, "motivo": "m"})).enviar_convite("x", Some("n")).unwrap_err(), Falha::NotaLonga(200));
    }
    #[test]
    fn convites_pendentes_na_forma_nova() {
        struct Fixo(Value);
        impl Canal for Fixo {
            fn pedir(&self, _: &str, _: Value, _: Duration) -> Result<Value, String> {
                Ok(self.0.clone())
            }
            fn nome(&self) -> &'static str {
                "fixo"
            }
        }
        let v = json!([{"chave": "carla-modelo", "perfil_url": "https://www.linkedin.com/in/carla-modelo/", "nome": "Carla Modelo", "tempo": "Enviados há 1 minuto", "nota": null}]);
        assert_eq!(AcessoExtensao::com(Box::new(Fixo(v))).ler_convites_pendentes().unwrap(), vec!["carla-modelo".to_string()]);
        assert_eq!(AcessoExtensao::com(Box::new(Fixo(json!(["davi-teste"])))).ler_convites_pendentes().unwrap(), vec!["davi-teste".to_string()]);
        assert_eq!(AcessoExtensao::com(Box::new(Fixo(json!({"limite": 300})))).limite_da_nota().unwrap(), Some(300));
    }
    #[test]
    fn convite_aceito_pelo_sinal_completo() {
        struct Fixo(Value);
        impl Canal for Fixo {
            fn pedir(&self, _: &str, _: Value, _: Duration) -> Result<Value, String> {
                Ok(self.0.clone())
            }
            fn nome(&self) -> &'static str {
                "fixo"
            }
        }
        let a = |v: Value| AcessoExtensao::com(Box::new(Fixo(v))).convite_aceito("carla-modelo");
        // 0.9.0: pela lista de conexões
        assert_eq!(a(json!({"aceito": true, "estado": "aceito"})).unwrap(), Some(true));
        assert_eq!(a(json!({"aceito": false, "estado": "nenhuma"})).unwrap(), Some(false));
        assert_eq!(a(json!({"aceito": false, "estado": "pendente"})).unwrap(), None, "pendente não é aceito nem «sem aceite»");
        assert_eq!(a(json!({"falha": "nao_carregou", "motivo": "lidas 2 de 3"})).unwrap_err(), Falha::NaoCarregou("lidas 2 de 3".into()));
        // 0.8.0 (o sinal do perfil, sem `estado`): nunca vira aceite
        assert_eq!(a(json!({"aceito": true, "grau": 1, "id_interno": "ACoFICT"})).unwrap(), None);
        assert_eq!(a(json!({"aceito": false, "grau": 2})).unwrap(), None);
        assert_eq!(a(json!({"falha": "nao_achei", "motivo": "m"})).unwrap_err(), Falha::NaoAchei("m".into()));
        assert_eq!(a(json!({"falha": "rede", "motivo": "operação desconhecida: convite_aceito"})).unwrap(), None);
    }
    /// Junção 2: o pedido leva `desde` e `nome`; as falhas próprias da 0.11.0 viram falhas do motor que não dizem «não
    /// aceitou»; `ler_pessoas_abertas` lê a busca do Sales Navigator e o perfil comum de cada lead.
    #[test]
    fn juncao_2_aceite_com_data_e_nome_e_sales_navigator() {
        struct PorOp(Mutex<Vec<(String, Value)>>, HashMap<&'static str, Value>);
        impl Canal for PorOp {
            fn pedir(&self, op: &str, args: Value, _: Duration) -> Result<Value, String> {
                self.0.lock().unwrap().push((op.to_string(), args));
                Ok(self.1.get(op).cloned().unwrap_or(json!({"falha": "rede", "motivo": format!("operação desconhecida: {op}")})))
            }
            fn nome(&self) -> &'static str {
                "por-op"
            }
        }
        let canal = |m: Vec<(&'static str, Value)>| Box::new(PorOp(Mutex::new(vec![]), m.into_iter().collect()));
        // o pedido leva a data e o nome
        let c = canal(vec![("convite_aceito", json!({"aceito": true, "estado": "aceito"}))]);
        let ptr: *const PorOp = &*c;
        let a = AcessoExtensao::com(c);
        assert_eq!(a.convite_aceito_com("eva-ficticia-®", Some("2026-11-19T10:00:00-03:00"), Some("Eva Ficticia")).unwrap(), Some(true));
        let pedidos = unsafe { (*ptr).0.lock().unwrap().clone() };
        assert_eq!(pedidos[0].1, json!({"chave": "eva-ficticia-®", "desde": "2026-11-19T10:00:00-03:00", "nome": "Eva Ficticia"}));
        // sem nome para a busca: falha, nunca «não aceitou»
        let a = AcessoExtensao::com(canal(vec![("convite_aceito", json!({"falha": "sem_nome", "motivo": "m"}))]));
        assert!(matches!(a.convite_aceito_com("x", None, None), Err(Falha::NaoAchei(_))));
        let a = AcessoExtensao::com(canal(vec![("ler_conexoes", json!({"falha": "conexoes_so_a_vista", "motivo": "m"}))]));
        assert!(matches!(a.pedir("ler_conexoes", json!({})), Err(Falha::NaoCarregou(_))));
        // o Sales Navigator: a busca inteira e o perfil comum de cada lead
        let item = |n: &str| json!({"nome": n, "cargo": "Diretora fictícia", "empresa": "Empresa Modelo", "local": "Cidade Fictícia", "lead_url": format!("https://www.linkedin.com/sales/lead/ACw{n},NAME_SEARCH,ABCD")});
        let a = AcessoExtensao::com(canal(vec![
            ("ler_busca_sales", json!({"total": 2, "itens": [item("Um"), item("Dois")]})),
            ("perfil_comum_do_lead", json!({"perfil_url": "https://www.linkedin.com/in/lead-ficticio/"})),
        ]));
        let p = a.ler_pessoas_abertas().unwrap();
        assert_eq!(p.len(), 2);
        assert_eq!((p[0].nome.as_str(), p[0].perfil_url.as_str(), p[0].cargo.as_str(), p[0].empresa.as_str(), p[0].local.as_str()),
            ("Um", "https://www.linkedin.com/in/lead-ficticio/", "Diretora fictícia", "Empresa Modelo", "Cidade Fictícia"));
        // a busca escondida: a importação não terminou (nunca pela metade)
        let a = AcessoExtensao::com(canal(vec![("ler_busca_sales", json!({"falha": "busca_sales_escondida", "motivo": "4 de 14"}))]));
        assert!(matches!(a.ler_pessoas_abertas(), Err(Falha::NaoCarregou(m)) if m.contains("não terminou") && m.contains("4 de 14")));
        // sem aba do Sales Navigator: a busca comum aberta
        let a = AcessoExtensao::com(canal(vec![
            ("ler_busca_sales", json!({"falha": "recusa", "motivo": "nenhuma aba com a busca de pessoas do Sales Navigator aberta"})),
            ("ler_busca_aberta", json!([{"nome": "Ana Ficticia", "perfil_url": "https://www.linkedin.com/in/ana-ficticia/", "grau": 2, "titulo": "Cargo"}])),
        ]));
        let p = a.ler_pessoas_abertas().unwrap();
        assert_eq!((p.len(), p[0].cargo.as_str()), (1, "Cargo"));
        // o cargo do perfil vem da linha do cargo do topo (`titulo` na extensão)
        let a = AcessoExtensao::com(canal(vec![("ler_perfil", json!({"nome": "Ana Ficticia", "titulo": "Diretora fictícia", "local": "Cidade Fictícia"}))]));
        assert_eq!(a.ler_perfil("ana-ficticia").unwrap().cargo, "Diretora fictícia");
    }
    /// Junção 3: a retirada com recibo só confirmada; o aviso das 3 semanas é a falha própria; a busca de pessoas;
    /// extensão sem as operações: «ainda não disponível».
    #[test]
    fn juncao_3_retirar_convite_e_buscar_pessoas() {
        struct PorOp(HashMap<&'static str, Value>);
        impl Canal for PorOp {
            fn pedir(&self, op: &str, _: Value, _: Duration) -> Result<Value, String> {
                Ok(self.0.get(op).cloned().unwrap_or(json!({"falha": "rede", "motivo": format!("operação desconhecida: {op}")})))
            }
            fn nome(&self) -> &'static str {
                "por-op"
            }
        }
        let a = |m: Vec<(&'static str, Value)>| AcessoExtensao::com(Box::new(PorOp(m.into_iter().collect())));
        assert!(a(vec![("retirar_convite", json!({"urn": null, "retirada": {"retirado": true, "aviso": "O convite enviado a Eva foi retirado."}}))]).retirar_convite("eva-ficticia").is_ok());
        assert!(matches!(a(vec![("retirar_convite", json!({"urn": null}))]).retirar_convite("eva-ficticia"), Err(Falha::Recusa(_))));
        assert!(matches!(a(vec![("retirar_convite", json!({"falha": "sem_convite", "motivo": "m"}))]).retirar_convite("x"), Err(Falha::Recusa(m)) if m.contains("sem convite")));
        assert!(matches!(a(vec![]).retirar_convite("x"), Err(Falha::Recusa(m)) if m.starts_with(AINDA_NAO_DISPONIVEL)));
        let r = a(vec![("enviar_convite", json!({"falha": "retirado_ha_pouco", "motivo": "3 semanas"}))]).enviar_convite("x", None);
        assert_eq!(r.unwrap_err(), Falha::RetiradoHaPouco("3 semanas".into()));
        assert!(!Falha::RetiradoHaPouco("m".into()).passageira());
        let p = a(vec![("buscar_pessoas", json!([{"nome": "Ana Ficticia", "perfil_url": "https://www.linkedin.com/in/ana-ficticia/", "grau": 2, "titulo": "Cargo fictício"}]))])
            .buscar_pessoas("grupo ensaio").unwrap();
        assert_eq!((p.len(), p[0].nome.as_str(), p[0].cargo.as_str()), (1, "Ana Ficticia", "Cargo fictício"));
        assert!(matches!(a(vec![]).buscar_pessoas("x"), Err(Falha::Recusa(m)) if m.starts_with(AINDA_NAO_DISPONIVEL)));
    }
    #[test]
    fn juncao_5_caixa_do_sales_navigator() {
        struct PorOp(HashMap<&'static str, Value>);
        impl Canal for PorOp {
            fn pedir(&self, op: &str, _: Value, _: Duration) -> Result<Value, String> {
                Ok(self.0.get(op).cloned().unwrap_or(json!({"falha": "rede", "motivo": format!("operação desconhecida: {op}")})))
            }
            fn nome(&self) -> &'static str {
                "por-op"
            }
        }
        let a = |m: Vec<(&'static str, Value)>| AcessoExtensao::com(Box::new(PorOp(m.into_iter().collect())));
        let l = a(vec![("ler_caixa_sales", json!({"conversas": [{"conversa": "2-abc=", "nome": "Eva Ficticia", "trecho": "Oi", "hora": "10:48"}], "vazia": false}))]).ler_caixa_sales().unwrap();
        assert_eq!((l.len(), l[0].conversa.as_str(), l[0].nome.as_str(), l[0].hora.as_str()), (1, "2-abc=", "Eva Ficticia", "10:48"));
        assert!(a(vec![("ler_caixa_sales", json!({"conversas": [], "vazia": true}))]).ler_caixa_sales().unwrap().is_empty());
        // a 0.13.0 (lista vazia sem a certeza) e a lista que não chegou: falha, nunca caixa vazia
        assert!(matches!(a(vec![("ler_caixa_sales", json!({"conversas": [], "lidas": 0}))]).ler_caixa_sales(), Err(Falha::NaoCarregou(_))));
        // achado 76: a lista inteira, qualquer número de conversas (a 0.17.7); a cortada pela 0.17.6 (na_lista maior que
        // zero e nenhuma conversa) é falha com o motivo próprio, nunca caixa vazia
        let tres = json!({"conversas": [{"conversa": "2-a=", "nome": "Eva Ficticia", "trecho": "Oi", "hora": "10:48"}, {"conversa": "2-b==", "nome": "Gabriel Ficticio", "trecho": "Você: Olá", "hora": "09:12"},
            {"conversa": "2-c=", "nome": "Iara Ficticia", "trecho": "Pode ser", "hora": "08:30"}], "lidas": 0, "na_lista": 3, "vazia": false});
        let l3 = a(vec![("ler_caixa_sales", tres)]).ler_caixa_sales().unwrap();
        assert_eq!(l3.iter().map(|x| x.conversa.as_str()).collect::<Vec<_>>(), vec!["2-a=", "2-b==", "2-c="]);
        let cortada = a(vec![("ler_caixa_sales", json!({"conversas": [], "lidas": 0, "na_lista": 1, "vazia": false}))]).ler_caixa_sales();
        assert!(matches!(&cortada, Err(Falha::NaoCarregou(m)) if m.contains("devolveu a lista sem nenhuma") && m.contains("0.17.7")), "{cortada:?}");
        assert!(matches!(a(vec![("ler_caixa_sales", json!({"falha": "nao_carregou", "motivo": "não sei"}))]).ler_caixa_sales(), Err(Falha::NaoCarregou(_))));
        assert!(matches!(a(vec![]).ler_caixa_sales(), Err(Falha::Recusa(m)) if m.starts_with(AINDA_NAO_DISPONIVEL)));
        let ms = a(vec![("ler_conversa_sales", json!({"mensagens": [{"urn": "sn:1", "autor": "eu", "texto": "A", "hora": "10:00", "datahora_utc": "2026-11-20T13:00:00.000Z"},
                                                                       {"urn": "sn:2", "autor": "pessoa", "nome": "Eva", "texto": "B", "hora": "10:01", "anexo": null}]}))])
            .abrir_conversa_sales("2-abc=").unwrap();
        assert_eq!((ms[0].do_contato, ms[1].do_contato, ms[0].hora.as_str()), (false, true, "2026-11-20T13:00:00.000Z"));
        let r = a(vec![("responder_sales", json!({"urn": "sn:3", "conversa": "2-abc=", "mensagem": {"autor": "eu", "texto": "Resposta", "anexo": null}}))])
            .responder_sales("2-abc=", "Eva Ficticia", "Resposta", None).unwrap();
        assert_eq!((r.urn.as_deref(), r.conversa.as_deref()), (Some("sn:3"), Some("2-abc=")));
        assert!(matches!(a(vec![("responder_sales", json!({"falha": "mensagem_paga", "motivo": "sem resposta"}))]).responder_sales("2-abc=", "Eva", "x", None),
                         Err(Falha::Recusa(m)) if m.contains("mensagem paga")));
        assert!(matches!(a(vec![("responder_sales", json!({"urn": "sn:3"}))]).responder_sales("2-abc=", "Eva", "x", None), Err(Falha::Recusa(_))));
        assert!(matches!(a(vec![]).responder_sales("x", "Eva", "x", None), Err(Falha::Recusa(m)) if m.starts_with(AINDA_NAO_DISPONIVEL)));
    }
    #[test]
    fn conserto_pela_ia_regras_retrato_e_teste() {
        struct Gravado(Mutex<Vec<(String, Value)>>, HashMap<&'static str, Value>);
        impl Canal for Gravado {
            fn pedir(&self, op: &str, args: Value, _: Duration) -> Result<Value, String> {
                self.0.lock().unwrap().push((op.to_string(), args));
                Ok(self.1.get(op).cloned().unwrap_or(json!({"falha": "rede", "motivo": format!("operação desconhecida: {op}")})))
            }
            fn nome(&self) -> &'static str {
                "gravado"
            }
        }
        let novo = |m: Vec<(&'static str, Value)>| Arc::new(Gravado(Mutex::new(vec![]), m.into_iter().collect()));
        struct Ref(Arc<Gravado>);
        impl Canal for Ref {
            fn pedir(&self, op: &str, args: Value, d: Duration) -> Result<Value, String> {
                self.0.pedir(op, args, d)
            }
            fn nome(&self) -> &'static str {
                "ref"
            }
        }
        let g = novo(vec![("usar_regras", json!({"ok": true})), ("retrato_para_achar", json!({"campo": "perfil.nome", "retrato": "<main><section><p>Ana</p></section></main>"})),
                          ("testar_regra", json!({"passou": true, "valor": "Ana Ficticia", "motivo": ""}))]);
        let a = AcessoExtensao::com(Box::new(Ref(g.clone())));
        let regras = json!({"perfil.nome": "p[data-papel=nome-do-dono]"});
        a.usar_regras(&regras).unwrap();
        assert_eq!(a.retrato_para_achar("perfil.nome", "ana-ficticia").unwrap(), "<main><section><p>Ana</p></section></main>");
        let t = a.testar_regra("perfil.nome", "ana-ficticia", "p[data-papel=nome-do-dono]").unwrap();
        assert_eq!((t["passou"].as_bool(), t["valor"].as_str()), (Some(true), Some("Ana Ficticia")));
        let pedidos = g.0.lock().unwrap().clone();
        assert_eq!(pedidos[0], ("usar_regras".to_string(), json!({"regras": regras})));
        assert_eq!(pedidos[1].1, json!({"campo": "perfil.nome", "alvo": "ana-ficticia"}));
        assert_eq!(pedidos[2].1, json!({"campo": "perfil.nome", "alvo": "ana-ficticia", "regra": "p[data-papel=nome-do-dono]"}));
        // «passou» só com o verdadeiro explícito; o «não achei» do campo chega ao motor com o nome do campo
        let b = AcessoExtensao::com(Box::new(Ref(novo(vec![("testar_regra", json!({"passou": "sim", "motivo": "a regra não acha nada na página"})),
                                                         ("ler_perfil", json!({"falha": "nao_achei", "motivo": "campo «perfil.nome»: a regra em uso não achou"})),
                                                         ("retrato_para_achar", json!({"retrato": ""}))]))));
        assert_eq!(b.testar_regra("perfil.nome", "x", "p").unwrap()["passou"], json!(false));
        let f = b.ler_perfil("x").unwrap_err();
        assert_eq!(motor::regras::campo_da_falha(&f).as_deref(), Some("perfil.nome"));
        assert!(matches!(b.retrato_para_achar("perfil.nome", "x"), Err(Falha::NaoCarregou(_))));
        // extensão anterior, sem as operações: «ainda não disponível», nunca de conta feita
        let c = AcessoExtensao::com(Box::new(Ref(novo(vec![]))));
        assert!(matches!(c.usar_regras(&json!({})), Err(Falha::Recusa(m)) if m.starts_with(AINDA_NAO_DISPONIVEL)));
        assert!(matches!(c.retrato_para_achar("perfil.nome", "x"), Err(Falha::Recusa(m)) if m.starts_with(AINDA_NAO_DISPONIVEL)));
        assert!(matches!(c.testar_regra("perfil.nome", "x", "p"), Err(Falha::Recusa(m)) if m.starts_with(AINDA_NAO_DISPONIVEL)));
    }
    #[test]
    fn juncao_4_esta_respondendo() {
        struct PorOp(HashMap<&'static str, Value>);
        impl Canal for PorOp {
            fn pedir(&self, op: &str, _: Value, _: Duration) -> Result<Value, String> {
                Ok(self.0.get(op).cloned().unwrap_or(json!({"falha": "rede", "motivo": format!("operação desconhecida: {op}")})))
            }
            fn nome(&self) -> &'static str {
                "por-op"
            }
        }
        let a = |m: Vec<(&'static str, Value)>| AcessoExtensao::com(Box::new(PorOp(m.into_iter().collect())));
        let v = a(vec![("esta_respondendo", json!({"respondendo": true, "versao": "0.13.0"}))]).esta_respondendo().unwrap();
        assert_eq!((v["respondendo"].clone(), v["versao"].clone()), (json!(true), json!("0.13.0")));
        let antiga = a(vec![("tipo", json!("extensao"))]).esta_respondendo().unwrap();
        assert_eq!((antiga["respondendo"].clone(), antiga["sem_operacao_propria"].clone()), (json!(true), json!(true)));
        struct Mudo;
        impl Canal for Mudo {
            fn pedir(&self, _: &str, _: Value, _: Duration) -> Result<Value, String> {
                Err("a extensão não respondeu no prazo (3.0 s)".into())
            }
            fn nome(&self) -> &'static str {
                "mudo"
            }
        }
        let e = AcessoExtensao::com(Box::new(Mudo)).esta_respondendo().unwrap_err();
        assert_eq!(motor::acesso::tipo_da_falha(&e), "extensao-nao-respondeu");
        let busca = a(vec![("ler_busca_sales", json!({"falha": "busca_sales_escondida", "motivo": "(2 de 25 itens preenchidos)"}))]).ler_pessoas_abertas().unwrap_err();
        assert_eq!(motor::acesso::tipo_da_falha(&busca), "busca-escondida");
    }
    #[test]
    fn juncao_6_esta_respondendo_leva_o_prazo_ao_canal() {
        // a extensão de ensaio pelo canal HTTP local (o mesmo canal de verdade, de reserva): busca o pedido e
        // responde depois de `atraso`; a ligação nasce com o prazo longo de sempre (120 s)
        fn extensao(porta: u16, atraso: Duration) {
            std::thread::spawn(move || loop {
                let mut s = match TcpStream::connect(("127.0.0.1", porta)) { Ok(s) => s, Err(_) => return };
                let _ = write!(s, "GET /proxima HTTP/1.1\r\nHost: x\r\nContent-Length: 0\r\n\r\n");
                let mut r = String::new();
                let _ = std::io::Read::read_to_string(&mut s, &mut r);
                let Some(corpo) = r.split("\r\n\r\n").nth(1).filter(|c| !c.is_empty()) else { continue };
                let v: Value = serde_json::from_str(corpo).unwrap_or(json!({}));
                std::thread::sleep(atraso);
                let resp = json!({"id": v["id"], "resultado": {"respondendo": true, "versao": "ensaio"}}).to_string();
                if let Ok(mut s) = TcpStream::connect(("127.0.0.1", porta)) {
                    let _ = write!(s, "POST /resposta HTTP/1.1\r\nHost: x\r\nContent-Length: {}\r\n\r\n{resp}", resp.len());
                    let _ = std::io::Read::read_to_string(&mut s, &mut String::new());
                }
            });
        }
        // a extensão que demora (3 s) e a pergunta curta de 1 s: volta «não respondeu» no prazo curto, não no longo
        let canal = CanalHttp::abrir(0).unwrap();
        extensao(canal.porta, Duration::from_secs(3));
        let lenta = AcessoExtensao::com(Box::new(canal));
        assert_eq!(lenta.prazo, Duration::from_secs(120));
        let t0 = Instant::now();
        let r = lenta.esta_respondendo_em(Duration::from_secs(1));
        let d = t0.elapsed();
        assert!(d < Duration::from_millis(2500), "a pergunta curta esperou {d:?} (o prazo era 1 s)");
        let f = r.unwrap_err();
        assert_eq!(motor::acesso::tipo_da_falha(&f), "extensao-nao-respondeu", "{f:?}");
        // pelo motor: a mesma pergunta pela função que a tela chama, com o canal lento e o prazo de 1 s
        let pasta = std::env::temp_dir().join(format!("ligacao-juncao-6-{}", numero_de_sessao()));
        let m = motor::Motor::abrir(pasta.clone(), Arc::new(motor::tempo::RelogioSistema), Box::new(lenta), None, None).unwrap();
        let t0 = Instant::now();
        let v = m.acesso_esta_respondendo_em(1);
        let d = t0.elapsed();
        drop(m);
        let _ = std::fs::remove_dir_all(&pasta);
        assert!(d < Duration::from_millis(2500) && v["respondendo"] == json!(false) && v["falha"] == json!("extensao-nao-respondeu") && v["prazo_s"] == json!(1),
                "pelo motor: {v} em {d:?}");
        // a extensão que responde no prazo: responde, e a pergunta sem prazo próprio continua com o prazo da ligação
        let canal = CanalHttp::abrir(0).unwrap();
        extensao(canal.porta, Duration::from_millis(100));
        let rapida = AcessoExtensao::com(Box::new(canal));
        let t1 = Instant::now();
        let v = rapida.esta_respondendo_em(Duration::from_secs(10)).unwrap();
        assert!(t1.elapsed() < Duration::from_secs(3));
        assert_eq!((v["respondendo"].clone(), v["versao"].clone()), (json!(true), json!("ensaio")));
        assert_eq!(rapida.esta_respondendo().unwrap()["respondendo"], json!(true));
    }
    #[test]
    fn extensao_que_nao_responde_e_passageira() {
        struct Erro(&'static str);
        impl Canal for Erro {
            fn pedir(&self, _: &str, _: Value, _: Duration) -> Result<Value, String> {
                Err(self.0.to_string())
            }
            fn nome(&self) -> &'static str {
                "erro"
            }
        }
        let e = AcessoExtensao::com(Box::new(Erro("a extensão não respondeu no prazo (3.0 s)"))).ler_perfil("x").unwrap_err();
        assert!(matches!(&e, Falha::NaoCarregou(m) if m.starts_with(NAO_RESPONDEU)), "{e:?}");
        assert!(e.passageira());
        assert_eq!(AcessoExtensao::com(Box::new(Erro("a ponte não respondeu: recusada"))).ler_perfil("x").unwrap_err(), Falha::Rede("a ponte não respondeu: recusada".into()));
        struct Fixo(Value);
        impl Canal for Fixo {
            fn pedir(&self, _: &str, _: Value, _: Duration) -> Result<Value, String> {
                Ok(self.0.clone())
            }
            fn nome(&self) -> &'static str {
                "fixo"
            }
        }
        let f = AcessoExtensao::com(Box::new(Fixo(json!({"falha": "nao_respondeu", "motivo": "a página não respondeu (ler_perfil)"})))).ler_perfil("x").unwrap_err();
        assert!(matches!(&f, Falha::NaoCarregou(m) if m.starts_with(NAO_RESPONDEU)), "{f:?}");
        let n = AcessoExtensao::com(Box::new(Fixo(json!({"falha": "nao_conexao", "motivo": "fora da lista de conexões"})))).enviar_mensagem(&Destino::Pessoa("x".into()), "t", None).unwrap_err();
        assert_eq!(n, Falha::Recusa("não é conexão: fora da lista de conexões".into()));
    }
    #[test]
    fn conversa_aberta_na_forma_nova() {
        struct Fixo(Value);
        impl Canal for Fixo {
            fn pedir(&self, _: &str, _: Value, _: Duration) -> Result<Value, String> {
                Ok(self.0.clone())
            }
            fn nome(&self) -> &'static str {
                "fixo"
            }
        }
        let v = json!({"conversa": "2-FICT0007", "perfil": {"nome": "Ana Fictícia", "chave": "ana-ficticia"},
                       "mensagens": [{"urn": "u1", "do_contato": true, "texto": "Oi", "hora": "", "anexo": null}]});
        let a = AcessoExtensao::com(Box::new(Fixo(v)));
        let m = a.abrir_conversa("item-00").unwrap();
        assert_eq!((m.len(), m[0].texto.as_str(), m[0].do_contato), (1, "Oi", true));
        let (id, dono, m2) = a.abrir_conversa_com_dono("item-00", Some("ana-ficticia")).unwrap();
        assert_eq!((id.as_deref(), dono.as_deref(), m2.len()), (Some("2-FICT0007"), Some("ana-ficticia"), 1));
        // pela interface do motor: o identificador do endereço e o do participante chegam ao motor
        let c = a.abrir_conversa_conferida("item-00", Some("ana-ficticia")).unwrap();
        assert_eq!((c.conversa.as_deref(), c.perfil.as_deref(), c.mensagens.len()), (Some("2-FICT0007"), Some("ana-ficticia"), 1));
        assert!(a.lista_sem_identificador());
    }
    #[test]
    fn sessoes_diferentes() {
        assert_ne!(numero_de_sessao(), numero_de_sessao());
        assert_eq!(numero_de_sessao().len(), 32);
    }

    /// A extensão de mentira da conta entrada: responde a `conta_entrada` com a resposta de agora (trocável) e conta
    /// quantas vezes foi perguntada (cada pergunta abriria o próprio perfil na aba de trabalho).
    struct ContaDeMentira(Arc<(Mutex<Value>, Mutex<usize>)>);
    impl Canal for ContaDeMentira {
        fn pedir(&self, op: &str, _: Value, _: Duration) -> Result<Value, String> {
            if op != "conta_entrada" {
                return Ok(json!({"falha": "rede", "motivo": format!("operação desconhecida: {op}")}));
            }
            *self.0 .1.lock().unwrap() += 1;
            Ok(self.0 .0.lock().unwrap().clone())
        }
        fn nome(&self) -> &'static str {
            "conta"
        }
    }
    fn conta_de_mentira(v: Value) -> (Arc<(Mutex<Value>, Mutex<usize>)>, AcessoExtensao) {
        let x = Arc::new((Mutex::new(v), Mutex::new(0)));
        (x.clone(), AcessoExtensao::com(Box::new(ContaDeMentira(x))))
    }
    fn perguntas(x: &Arc<(Mutex<Value>, Mutex<usize>)>) -> usize {
        *x.1.lock().unwrap()
    }
    fn responder(x: &Arc<(Mutex<Value>, Mutex<usize>)>, v: Value) {
        *x.0.lock().unwrap() = v;
    }

    #[test]
    fn conta_entrada_lida_nao_sei_e_forma() {
        // a conta lida pela extensão chega ao motor
        let (x, a) = conta_de_mentira(json!({"conta": "conta-ficticia", "endereco_final": "/in/conta-ficticia/"}));
        assert_eq!(a.conta_ligada().unwrap().as_deref(), Some("conta-ficticia"));
        assert_eq!(perguntas(&x), 1);
        // «não sei» da extensão (endereço final sem a forma do perfil) é «não sei» no motor, e não fica guardado
        let (x, a) = conta_de_mentira(json!({"conta": null, "endereco_final": "/login/", "motivo": "não sei a conta entrada"}));
        assert_eq!(a.conta_ligada().unwrap(), None);
        assert_eq!(a.conta_ligada().unwrap(), None);
        assert_eq!(perguntas(&x), 2, "o «não sei» ficou guardado");
        // a resposta sem a forma da chave nunca vira conta (o atalho, endereço, vazio, espaço)
        for v in [json!({"conta": "me"}), json!({"conta": "/in/conta-ficticia/"}), json!({"conta": ""}), json!({"conta": "conta ficticia"}),
                  json!({"conta": "a?b"}), json!({"conta": 7}), json!({})] {
            let (_, a) = conta_de_mentira(v.clone());
            assert_eq!(a.conta_ligada().unwrap(), None, "{v}");
        }
        // a extensão 0.15.1 e anteriores, sem a operação: «não sei»
        let (_, a) = conta_de_mentira(json!(null));
        assert_eq!(a.conta_ligada().unwrap(), None);
        struct SemOp;
        impl Canal for SemOp {
            fn pedir(&self, op: &str, _: Value, _: Duration) -> Result<Value, String> {
                Ok(json!({"falha": "rede", "motivo": format!("operação desconhecida: {op}")}))
            }
            fn nome(&self) -> &'static str {
                "sem-op"
            }
        }
        assert_eq!(AcessoExtensao::com(Box::new(SemOp)).conta_ligada().unwrap(), None);
        // o pedido de verificação é a falha do motor (para tudo), nunca «não sei» nem conta
        let (_, a) = conta_de_mentira(json!({"falha": "verificacao", "motivo": "pedido de verificação"}));
        assert!(matches!(a.conta_ligada(), Err(Falha::Verificacao)));
    }

    #[test]
    fn conta_entrada_guardada_pelo_prazo() {
        let (x, mut a) = conta_de_mentira(json!({"conta": "conta-ficticia"}));
        a.prazo_conta = Duration::from_millis(400);
        assert_eq!(a.conta_ligada().unwrap().as_deref(), Some("conta-ficticia"));
        // a conta troca no Chrome DENTRO do prazo: a resposta é a guardada, sem abrir o perfil de novo
        responder(&x, json!({"conta": "outra-conta-ficticia"}));
        assert_eq!(a.conta_ligada().unwrap().as_deref(), Some("conta-ficticia"));
        assert_eq!(perguntas(&x), 1, "abriu o perfil dentro do prazo");
        // vencido o prazo, a pergunta seguinte lê de novo e acha a outra
        std::thread::sleep(Duration::from_millis(450));
        assert_eq!(a.conta_ligada().unwrap().as_deref(), Some("outra-conta-ficticia"));
        assert_eq!(perguntas(&x), 2);
        // o prazo de uso é o de PRAZO_DA_CONTA
        assert_eq!(AcessoExtensao::com(Box::new(ContaDeMentira(Arc::new((Mutex::new(json!({})), Mutex::new(0)))))).prazo_conta, Duration::from_secs(300));
        // a falha apaga a guardada: a pergunta seguinte lê de novo
        std::thread::sleep(Duration::from_millis(450));
        responder(&x, json!({"falha": "nao_carregou", "motivo": "a página não carregou"}));
        assert!(a.conta_ligada().is_err());
        responder(&x, json!({"conta": "outra-conta-ficticia"}));
        assert_eq!(a.conta_ligada().unwrap().as_deref(), Some("outra-conta-ficticia"));
        assert_eq!(perguntas(&x), 4);
    }

    /// A pergunta do motor (junção 7, `perguntar_conta_entrada`, e `perceber_conta`, antes de cada ação) pela ligação:
    /// a conta lida, a conta trocada dentro do prazo (a guardada) e depois dele, e o «não sei».
    #[test]
    fn motor_pergunta_a_conta_pela_ligacao() {
        let (x, mut a) = conta_de_mentira(json!({"conta": "conta-ficticia"}));
        a.prazo_conta = Duration::from_millis(400);
        let pasta = std::env::temp_dir().join(format!("prospeccao-ligacao-conta-{}", numero_de_sessao()));
        let relogio = Arc::new(motor::tempo::RelogioFixo::novo(motor::tempo::ler("2026-11-21T09:00:00-03:00").unwrap()));
        let m = motor::Motor::abrir(pasta.clone(), relogio, Box::new(a), None, None).unwrap();
        let r1 = m.perguntar_conta_entrada().unwrap();
        assert_eq!((&r1["lida"], &r1["conta"], &r1["mudou"]), (&json!(true), &json!("conta-ficticia"), &json!(true)), "{r1}");
        responder(&x, json!({"conta": "outra-conta-ficticia"}));
        let r2 = m.perguntar_conta_entrada().unwrap();
        assert_eq!((&r2["lida"], &r2["conta"], &r2["mudou"]), (&json!(true), &json!("conta-ficticia"), &json!(false)), "dentro do prazo: {r2}");
        assert!(!m.perceber_conta().unwrap(), "antes da ação, dentro do prazo, a troca não é percebida");
        std::thread::sleep(Duration::from_millis(450));
        assert!(m.perceber_conta().unwrap(), "antes da ação, depois do prazo, a troca é percebida");
        assert_eq!(m.conta(), "outra-conta-ficticia");
        std::thread::sleep(Duration::from_millis(450));
        responder(&x, json!({"conta": null, "endereco_final": "/login/", "motivo": "não sei a conta entrada"}));
        let r4 = m.perguntar_conta_entrada().unwrap();
        assert_eq!((&r4["lida"], &r4["conta"]), (&json!(false), &json!("outra-conta-ficticia")), "«não sei»: {r4}");
        assert!(r4["motivo"].as_str().unwrap_or("").contains("não sabe dizer"), "{r4}");
        assert_eq!(m.conta(), "outra-conta-ficticia", "o «não sei» mudou a conta guardada");
        assert_eq!(perguntas(&x), 3);
        drop(m);
        let _ = std::fs::remove_dir_all(&pasta);
    }
    #[test]
    fn c33_02_o_pedido_leva_vence_em() {
        // C33-02: o pedido pelo HTTP local leva a hora em que vence (milissegundos desde 1970), para a extensão que o
        // buscou e só volta depois (o Chrome parado) não o cumprir
        let canal = CanalHttp::abrir(0).unwrap();
        let porta = canal.porta;
        let visto = Arc::new(Mutex::new(None::<Value>));
        let v2 = visto.clone();
        std::thread::spawn(move || {
            for _ in 0..60 {
                let mut s = match TcpStream::connect(("127.0.0.1", porta)) { Ok(s) => s, Err(_) => return };
                let _ = write!(s, "GET /proxima HTTP/1.1\r\nHost: x\r\nContent-Length: 0\r\n\r\n");
                let mut r = String::new();
                let _ = std::io::Read::read_to_string(&mut s, &mut r);
                if let Some(c) = r.split("\r\n\r\n").nth(1).filter(|c| !c.is_empty()) {
                    *v2.lock().unwrap() = serde_json::from_str(c).ok();
                    return;
                }
                std::thread::sleep(Duration::from_millis(50));
            }
        });
        let ms = || std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_millis() as u64;
        let antes = ms();
        let r = canal.pedir("tipo", json!({}), Duration::from_millis(1500));
        assert!(r.is_err(), "ninguém respondeu: tinha de ser «não respondeu»");
        let v = visto.lock().unwrap().clone().expect("o pedido não chegou à extensão de ensaio");
        let vence = v["vence_em"].as_u64().expect("o pedido sem vence_em");
        assert!(vence >= antes + 1500 && vence <= antes + 2500, "vence_em {vence}, pedido às {antes} com prazo de 1,5 s");
    }

    /// D94 e D118 (extensão 0.17.4; décimo nono acréscimo (bq) e (br)), o caminho inteiro pela ligação até o motor: a
    /// extensão responde «ja_conexao» ao convite e a ligação entrega `Falha::JaConexao`; o membro anda para o passo
    /// seguinte, com o registro do convite pulado; o convite a quem não é conexão segue saindo (o controle). E o grau que a
    /// leitura do perfil traz fica guardado no contato: com 1, o convite é pulado sem ser pedido à extensão; sem grau
    /// lido, o grau guardado não se apaga nem se inventa.
    struct ExtensaoDeMao(Arc<Mutex<Vec<(String, Value)>>>, HashMap<String, Value>);
    impl Canal for ExtensaoDeMao {
        fn pedir(&self, op: &str, args: Value, _: Duration) -> Result<Value, String> {
            self.0.lock().unwrap().push((op.to_string(), args.clone()));
            let chave = args["chave"].as_str().unwrap_or("");
            Ok(self.1.get(&format!("{op}:{chave}")).or_else(|| self.1.get(op)).cloned()
                .unwrap_or(json!({"falha": "rede", "motivo": format!("operação desconhecida: {op}")})))
        }
        fn nome(&self) -> &'static str {
            "extensao-de-mao"
        }
    }
    fn motor_pela_extensao(respostas: Vec<(&str, Value)>, gente: &[(&str, &str)], passos: Value) -> (motor::Motor, Arc<Mutex<Vec<(String, Value)>>>, Arc<motor::tempo::RelogioFixo>, std::path::PathBuf, i64, Vec<i64>) {
        let pedidos = Arc::new(Mutex::new(vec![]));
        let canal = ExtensaoDeMao(pedidos.clone(), respostas.into_iter().map(|(k, v)| (k.to_string(), v)).collect());
        let pasta = std::env::temp_dir().join(format!("prospeccao-ligacao-ja-conexao-{}", numero_de_sessao()));
        // terça-feira, 24/11/2026, 09:00
        let relogio = Arc::new(motor::tempo::RelogioFixo::novo(motor::tempo::ler("2026-11-24T09:00:00-03:00").unwrap()));
        let m = motor::Motor::abrir(pasta.clone(), relogio.clone(), Box::new(AcessoExtensao::com(Box::new(canal))), None, None).unwrap();
        m.definir_campo("conta", "conta-ficticia").unwrap();
        m.definir_campo_por("horario-dias", "seg,ter,qua,qui,sex,sab,dom", motor::Chamador::Tela).unwrap();
        let mut ids = vec![];
        for (nome, chave) in gente {
            m.acrescentar_contato(&format!("https://www.linkedin.com/in/{chave}/"), nome, "", "ensaio").unwrap();
            ids.push(m.contato_id(chave).unwrap());
        }
        let p = motor::campanhas::ler_passos(&passos.to_string()).unwrap();
        let camp = m.criar_campanha("A", &p).unwrap();
        m.definir(&format!("briefing@{camp}"), r#"{"objetivo": "Objetivo de ensaio"}"#).unwrap();
        for k in &ids {
            m.incluir_na_campanha(camp, *k).unwrap();
        }
        (m, pedidos, relogio, pasta, camp, ids)
    }
    fn rodar_o_dia(m: &motor::Motor, relogio: &motor::tempo::RelogioFixo, dia: &str) {
        relogio.fixar(motor::tempo::ler(&format!("{dia}T09:00:00-03:00")).unwrap());
        m.montar_fila().unwrap();
        let (_, imp) = m.fila().unwrap();
        m.aprovar_fila(&imp, motor::Chamador::Tela).unwrap();
        let fim = motor::tempo::ler(&format!("{dia}T18:00:00-03:00")).unwrap();
        while motor::tempo::Relogio::agora(relogio) < fim {
            m.enviar().unwrap();
            relogio.adiantar_segundos(60);
        }
    }
    fn membro(m: &motor::Motor, camp: i64, k: i64) -> (i64, String, bool) {
        m.db.query_row("SELECT etapa, estado, aceite_em IS NOT NULL FROM membros WHERE campanha = ?1 AND contato = ?2", [camp, k],
                       |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?))).unwrap()
    }
    fn acoes_de(m: &motor::Motor, k: i64) -> Vec<String> {
        let mut st = m.db.prepare("SELECT tipo || ':' || estado FROM acoes WHERE contato = ?1 ORDER BY id").unwrap();
        let v = st.query_map([k], |r| r.get::<_, String>(0)).unwrap().collect::<Result<Vec<_>, _>>().unwrap();
        v
    }
    fn pedidos_de(p: &Arc<Mutex<Vec<(String, Value)>>>, op: &str) -> Vec<String> {
        p.lock().unwrap().iter().filter(|x| x.0 == op).map(|x| x.1["chave"].as_str().unwrap_or("?").to_string()).collect()
    }

    #[test]
    fn ja_conexao_chega_ao_motor_e_o_membro_anda() {
        // a falha da página vira a falha do motor
        let um = |v: Value| AcessoExtensao::com(Box::new(ExtensaoDeMao(Arc::new(Mutex::new(vec![])), [("enviar_convite".to_string(), v)].into_iter().collect())));
        let motivo = "o topo do perfil de «Ana Ficticia» diz 1º grau (o texto de grau que aparece na tela): já é conexão; nada foi clicado";
        assert_eq!(um(json!({"falha": "ja_conexao", "motivo": motivo})).enviar_convite("ana-ficticia", None).unwrap_err(), Falha::JaConexao(motivo.into()));
        // pelo motor: Ana já é conexão (a extensão responde «ja_conexao»); Bruno não é (o convite sai)
        let (m, pedidos, relogio, pasta, camp, ids) = motor_pela_extensao(
            vec![("enviar_convite:ana-ficticia", json!({"falha": "ja_conexao", "motivo": motivo})),
                 ("enviar_convite:bruno-exemplo", json!({"urn": null, "conversa": null, "convite": {"pendente": true}}))],
            &[("Ana Ficticia", "ana-ficticia"), ("Bruno Exemplo", "bruno-exemplo")],
            json!([{"tipo": "convite"}, {"tipo": "mensagem", "texto": "Olá. MARCADOR-JCV"}]));
        rodar_o_dia(&m, &relogio, "2026-11-24");
        let (ana, bruno) = (ids[0], ids[1]);
        assert_eq!(pedidos_de(&pedidos, "enviar_convite"), vec!["ana-ficticia", "bruno-exemplo"]);
        let ma = membro(&m, camp, ana);
        assert!(ma.0 == 1 && ma.1 == "ativo" && ma.2, "Ana não andou para o passo seguinte como quem aceitou: {ma:?}");
        let aa = acoes_de(&m, ana);
        assert_eq!(aa.first().map(String::as_str), Some("convite:pulada"), "as ações de Ana: {aa:?}");
        let reg: String = m.db.query_row("SELECT detalhe FROM registro WHERE tipo = 'convite-pulado' AND contato = ?1", [ana], |r| r.get(0)).unwrap();
        assert!(reg.contains("a página, na hora do convite"), "o registro do convite pulado: {reg}");
        let grau: Option<i64> = m.db.query_row("SELECT grau FROM contatos WHERE id = ?1", [ana], |r| r.get(0)).unwrap();
        assert_eq!(grau, Some(1));
        // o controle: o convite a Bruno saiu e ele espera o aceite no passo seguinte
        let mb = membro(&m, camp, bruno);
        assert!(mb.0 == 1 && mb.1 == "ativo" && !mb.2, "Bruno: {mb:?}");
        assert_eq!(acoes_de(&m, bruno), vec!["convite:feita"]);
        // no dia seguinte, a mensagem a Ana entra na fila (a pessoa seguiu); a Bruno, não (sem aceite)
        relogio.fixar(motor::tempo::ler("2026-11-25T09:00:00-03:00").unwrap());
        m.montar_fila().unwrap();
        let (itens, _) = m.fila().unwrap();
        let msgs: Vec<String> = itens.iter().filter(|x| x["tipo"] == "mensagem").map(|x| x["para"].as_str().unwrap_or("?").to_string()).collect();
        assert_eq!(msgs, vec!["ana-ficticia"]);
        drop(m);
        let _ = std::fs::remove_dir_all(&pasta);
    }

    #[test]
    fn imagem_da_mensagem_chega_ao_motor_sem_nome() {
        // 0.17.5 (medida de 24/11/2026): a mensagem com imagem vem com `imagem` e o `anexo` nulo; o arquivo, com o nome; a
        // extensão anterior não manda `imagem`
        let v = json!({"conversa": "2-abc", "mensagens": [
            {"urn": "u1", "do_contato": false, "texto": "Segue a imagem.", "hora": "", "anexo": null, "imagem": true},
            {"urn": "u2", "do_contato": false, "texto": "", "hora": "", "anexo": "arquivo.pdf", "imagem": false},
            {"urn": "u3", "do_contato": true, "texto": "Oi", "hora": "", "anexo": null}]});
        let ms = mensagens_de(&v);
        assert_eq!(ms.iter().map(|m| (m.anexo.clone(), m.imagem)).collect::<Vec<_>>(),
                   vec![(None, true), (Some("arquivo.pdf".to_string()), false), (None, false)]);
    }

    #[test]
    fn grau_lido_no_perfil_fica_guardado_e_o_convite_e_pulado() {
        // a leitura do perfil traz o grau no `Perfil`; `null` e grau fora de 1 a 3 são «não lido»
        let um = |v: Value| AcessoExtensao::com(Box::new(ExtensaoDeMao(Arc::new(Mutex::new(vec![])), [("ler_perfil".to_string(), v)].into_iter().collect())));
        assert_eq!(um(json!({"nome": "Ana Ficticia", "grau": 1})).ler_perfil("ana-ficticia").unwrap().grau, Some(1));
        assert_eq!(um(json!({"nome": "Ana Ficticia", "grau": null})).ler_perfil("ana-ficticia").unwrap().grau, None);
        assert_eq!(um(json!({"nome": "Ana Ficticia", "grau": 7})).ler_perfil("ana-ficticia").unwrap().grau, None);
        // pelo motor: a visita lê o perfil pela extensão; Ana 1º grau, Bruno 2º, Carla sem grau lido (sem grau guardado),
        // Davi sem grau lido (com o 1 guardado antes)
        let (m, pedidos, relogio, pasta, _camp, ids) = motor_pela_extensao(
            vec![("ler_perfil:ana-ficticia", json!({"nome": "Ana Ficticia", "titulo": "Cargo fictício", "grau": 1})),
                 ("ler_perfil:bruno-exemplo", json!({"nome": "Bruno Exemplo", "titulo": "Cargo fictício", "grau": 2})),
                 ("ler_perfil:carla-modelo", json!({"nome": "Carla Modelo", "titulo": "Cargo fictício", "grau": null})),
                 ("ler_perfil:davi-teste", json!({"nome": "Davi Teste", "titulo": "Cargo fictício", "grau": null})),
                 ("enviar_convite", json!({"urn": null, "conversa": null, "convite": {"pendente": true}}))],
            &[("Ana Ficticia", "ana-ficticia"), ("Bruno Exemplo", "bruno-exemplo"), ("Carla Modelo", "carla-modelo"), ("Davi Teste", "davi-teste")],
            json!([{"tipo": "visitar"}, {"tipo": "convite"}, {"tipo": "mensagem", "texto": "Olá. MARCADOR-JCV"}]));
        m.db.execute("UPDATE contatos SET grau = 1 WHERE id = ?1", [ids[3]]).unwrap();
        rodar_o_dia(&m, &relogio, "2026-11-24");
        assert_eq!(pedidos_de(&pedidos, "ler_perfil"), vec!["ana-ficticia", "bruno-exemplo", "carla-modelo", "davi-teste"]);
        let graus: Vec<Option<i64>> = ids.iter().map(|k| m.db.query_row("SELECT grau FROM contatos WHERE id = ?1", [*k], |r| r.get(0)).unwrap()).collect();
        assert_eq!(graus, vec![Some(1), Some(2), None, Some(1)], "os graus guardados depois das visitas");
        // no dia seguinte: o convite a Ana e a Davi pulado pelo grau guardado, sem pedido à extensão; Bruno e Carla convidados
        rodar_o_dia(&m, &relogio, "2026-11-25");
        assert_eq!(pedidos_de(&pedidos, "enviar_convite"), vec!["bruno-exemplo", "carla-modelo"]);
        let pulados: Vec<i64> = {
            let mut st = m.db.prepare("SELECT contato FROM registro WHERE tipo = 'convite-pulado' AND detalhe LIKE '%o grau guardado do contato%' ORDER BY seq").unwrap();
            let v = st.query_map([], |r| r.get(0)).unwrap().collect::<Result<Vec<_>, _>>().unwrap();
            v
        };
        assert_eq!(pulados, vec![ids[0], ids[3]]);
        drop(m);
        let _ = std::fs::remove_dir_all(&pasta);
    }
}
