//! Autorizar a agenda pelo navegador (D86 e o complemento dela: o caminho preferido da ligação por API, por ser mais
//! seguro que colar código à mão; o lugar de colar continua, D84).
//!
//! A pessoa informa só o identificador do aplicativo que ela criou (e o segredo, quando o serviço pede: o Google de
//! aplicativo de computador pede; a Microsoft de aplicativo público não). O motor:
//! 1. sorteia o valor de estado e a prova de posse do pedido (PKCE, S256), abre um endereço de retorno SÓ na própria
//!    máquina (127.0.0.1, porta livre), por tempo limitado, e devolve o endereço da página de autorização para a TELA
//!    abrir no navegador da pessoa (o motor nunca abre navegador);
//! 2. aceita UM retorno no endereço de retorno; fecha a porta ao receber, ao cancelar ou no prazo;
//! 3. confere o retorno contra o pedido (o estado sorteado); retorno com estado errado é recusado e nada é guardado;
//! 4. troca o código recebido pelo código de renovação, com a prova de posse, e guarda os valores só no cofre: a
//!    agenda fica ligada e renova sozinha (a mesma renovação da ligação pelos três valores, `agenda`).
//!
//! Nenhum valor secreto, nem o código recebido, nem o endereço de retorno com o código, vai à tela, ao registro, ao
//! aviso, à mensagem de erro, à exportação, à lista por comando ou ao pedido à IA. O endereço da página de
//! autorização leva o identificador do aplicativo (o navegador precisa dele), que não é segredo: enquanto o pedido
//! espera, a tela o mostra com «Copiar o endereço» (junção 17, passo 2), só se `endereco_sem_segredo` o aprova.
//!
//! Endereços e formas (documentação pública lembrada, não conferida: nada de rede de verdade na construção): Google
//! `https://accounts.google.com/o/oauth2/v2/auth` com `access_type=offline` e `prompt=consent`; Microsoft
//! `https://login.microsoftonline.com/<locatário ou common>/oauth2/v2.0/authorize` com `response_mode=query`; a troca
//! no mesmo endereço da renovação, com `grant_type=authorization_code`. No ensaio, `agenda-autorizacao-<opcao>` troca
//! a base da página de autorização pela agenda de mentira (só endereço local).

use crate::agenda::OPCOES_API;
use crate::erro::{erro, Erro, R};
use crate::motor::{Chamador, Motor};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::io::{Read, Write};
use std::net::{SocketAddr, TcpListener, TcpStream};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

/// Quanto tempo o endereço de retorno espera a pessoa autorizar.
pub const PRAZO_DA_AUTORIZACAO_S: u64 = 300;
/// O endereço de retorno que a pessoa registra no aplicativo que criou (a porta é escolhida na hora).
pub const ENDERECO_DE_RETORNO_A_REGISTRAR: &str = "http://127.0.0.1";
/// O que o aplicativo pede: ler o livre e ocupado e criar o compromisso com convite (Google; documentação lembrada).
pub const ESCOPO_GOOGLE: &str = "https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.freebusy";
/// O mesmo na Microsoft, com o código de renovação (`offline_access`).
pub const ESCOPO_MICROSOFT: &str = "offline_access https://graph.microsoft.com/Calendars.ReadWrite";
/// Os andamentos, em uma palavra; cada um vem com a frase simples (`frase`).
pub const ANDAMENTOS: [&str; 10] = ["esperando", "ligada", "negada", "pedido-recusado", "prazo", "retorno-errado", "troca-recusada", "permissao-faltando", "cancelada", "falhou"];

/// As duas permissões que o pedido ao Google faz, cada uma com o que ela deixa o sistema fazer (junção 17, passo 3;
/// décimo acréscimo à nota do gerente à D89, (aw)). Na página de permissão do Google, cada uma tem a sua caixa, e as
/// duas vêm desmarcadas (medida do gerente, 23/11/2026).
pub const PERMISSOES_DO_GOOGLE: [(&str, &str); 2] = [
    ("https://www.googleapis.com/auth/calendar.freebusy", "ver os horários livres e ocupados da sua agenda (é com ela que o sistema propõe horários)"),
    ("https://www.googleapis.com/auth/calendar.events", "ver e editar os compromissos da sua agenda (é com ela que o sistema cria o compromisso e manda o convite)"),
];

/// As permissões do Google que faltam na resposta da troca. A documentação do Google (aplicativo de computador, passo
/// 6, lida em 23/11/2026) manda conferir o campo «scope» da resposta: a pessoa pode dar só parte das permissões.
/// Sem o campo «scope», nada se dá por faltando (escolha da junção 17: a resposta não diz).
pub fn permissoes_que_faltam(resposta: &Value) -> Vec<&'static str> {
    let Some(dadas) = resposta["scope"].as_str() else { return vec![] };
    let dadas: Vec<&str> = dadas.split_whitespace().collect();
    PERMISSOES_DO_GOOGLE.iter().filter(|(e, _)| !dadas.contains(e)).map(|(e, _)| *e).collect()
}

/// O texto da página que o navegador mostra depois do retorno (nunca com o código).
const PAGINA_OK: &str = "Pronto: a autorização chegou ao aplicativo. Pode fechar esta aba e voltar a ele.";
const PAGINA_NEGADA: &str = "Você não autorizou. Nada foi guardado. Pode fechar esta aba.";
const PAGINA_ERRADA: &str = "Este retorno não é do pedido que o aplicativo fez. Nada foi guardado. Pode fechar esta aba.";

fn frase(andamento: &str, opcao: &str) -> String {
    let quem = if opcao == "google" { "Google" } else { "Microsoft" };
    // junção 7, passo 2: «do Google», mas «da Microsoft» (e «o Google», «a Microsoft»)
    let (do_, o_) = if opcao == "google" || crate::mutante::ativo("M-J7-02b") { ("do", "O") } else { ("da", "A") };
    match andamento {
        "esperando" => format!("Esperando você autorizar na página {do_} {quem}, no navegador."),
        // junção 8, passo 3: no Google, o aplicativo em teste (Testing) faz a autorização vencer em 7 dias; a frase não
        // promete o que não vale nesse caso (mutante M-J8-03: a promessa de antes)
        "ligada" if opcao == "google" && !crate::mutante::ativo("M-J8-03") => format!("Agenda ligada. O sistema renova o acesso sozinho. Se o seu aplicativo do Google estiver em teste (Testing), o Google faz a autorização vencer em {} dias: aí a agenda avisa, e você autoriza de novo pelo navegador.", crate::cadastro::DIAS_DO_GOOGLE_EM_TESTE),
        "ligada" => "Agenda ligada. O sistema renova o acesso sozinho; nada mais a fazer.".into(),
        "negada" => format!("Você não autorizou na página {do_} {quem}. Nada foi guardado; pode começar de novo quando quiser."),
        "pedido-recusado" => format!("A página {do_} {quem} recusou o pedido de autorização (confira se o aplicativo é «de computador» e se o endereço de retorno {ENDERECO_DE_RETORNO_A_REGISTRAR} está registrado nele). Nada foi guardado."),
        "prazo" => "O prazo para autorizar acabou e o sistema parou de esperar. Nada foi guardado; comece de novo.".into(),
        "retorno-errado" => "O retorno que chegou não é deste pedido e foi recusado. Nada foi guardado; comece de novo.".into(),
        "troca-recusada" => format!("{o_} {quem} recusou a troca da autorização. Nada foi guardado."),
        "permissao-faltando" => "A agenda não foi ligada: na página do Google, faltou marcar uma das duas permissões. Nada foi guardado. Autorize de novo e, na página do Google, marque as duas.".into(),
        "cancelada" => "Autorização cancelada. Nada foi guardado.".into(),
        _ => "A autorização não terminou. Nada foi guardado; comece de novo.".into(),
    }
}

// ---------------------------------------------------------------- o sorteio, a codificação e a prova de posse

/// Bytes sorteados pelo gerador do sistema: no Mac e no Linux, `/dev/urandom`; senão, as chaves que a biblioteca do
/// Rust sorteia do sistema para cada tabela (`RandomState`), misturadas pela soma SHA-256 com a hora e um contador.
fn sorteio(n: usize) -> Vec<u8> {
    #[cfg(unix)]
    {
        let mut b = vec![0u8; n];
        if std::fs::File::open("/dev/urandom").and_then(|mut f| f.read_exact(&mut b)).is_ok() {
            return b;
        }
    }
    use std::hash::{BuildHasher, Hasher};
    let mut out = Vec::new();
    let mut i = 0u64;
    while out.len() < n {
        let mut bruto = Vec::new();
        for _ in 0..4 {
            let mut h = std::collections::hash_map::RandomState::new().build_hasher();
            h.write_u64(i);
            h.write_u128(std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0));
            bruto.extend_from_slice(&h.finish().to_le_bytes());
            i += 1;
        }
        out.extend_from_slice(&crate::sha256::soma(&bruto));
    }
    out.truncate(n);
    out
}

/// Base64 para endereço, sem `=` (RFC 4648 §5), como a prova de posse pede.
pub fn base64url(b: &[u8]) -> String {
    const A: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    let mut s = String::new();
    for c in b.chunks(3) {
        let n = (c[0] as u32) << 16 | (*c.get(1).unwrap_or(&0) as u32) << 8 | *c.get(2).unwrap_or(&0) as u32;
        for k in 0..(c.len() + 1) {
            s.push(A[(n >> (18 - 6 * k) & 63) as usize] as char);
        }
    }
    s
}

/// A prova de posse do pedido (PKCE, S256): o desafio que vai na página é a soma do verificador, que só vai na troca.
pub fn desafio_do_verificador(verificador: &str) -> String {
    base64url(&crate::sha256::soma(verificador.as_bytes()))
}

fn cod(t: &str) -> String {
    t.bytes().map(|b| match b {
        b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => (b as char).to_string(),
        _ => format!("%{b:02X}"),
    }).collect()
}

fn decod(t: &str) -> String {
    let b = t.as_bytes();
    let mut out = Vec::new();
    let mut i = 0;
    while i < b.len() {
        match b[i] {
            b'+' => out.push(b' '),
            b'%' if i + 2 < b.len() => match u8::from_str_radix(std::str::from_utf8(&b[i + 1..i + 3]).unwrap_or("zz"), 16) {
                Ok(x) => {
                    out.push(x);
                    i += 2;
                }
                Err(_) => out.push(b'%'),
            },
            x => out.push(x),
        }
        i += 1;
    }
    String::from_utf8_lossy(&out).to_string()
}

fn parametros(consulta: &str) -> HashMap<String, String> {
    consulta.split('&').filter(|x| !x.is_empty()).filter_map(|p| {
        let (k, v) = p.split_once('=').unwrap_or((p, ""));
        Some((decod(k), decod(v)))
    }).collect()
}

// ---------------------------------------------------------------- o endereço de retorno

/// O que chegou no endereço de retorno (só em memória, até a troca).
#[derive(Clone)]
struct Retorno {
    codigo: Option<String>,
    estado: Option<String>,
    erro: Option<String>,
}

#[derive(Clone)]
enum Fim {
    Recebido(Retorno),
    /// O retorno já foi pego por uma leitura do andamento, que está fazendo a troca (só uma faz).
    Trocando,
    Prazo,
    Cancelado,
    Falhou,
}

/// Um pedido de autorização em andamento. Os valores ficam só em memória e se apagam quando o pedido termina.
struct Pedido {
    pasta: String,
    opcao: String,
    identificador: String,
    segredo: Option<String>,
    locatario: Option<String>,
    /// junção 8, passo 3: a agenda vencida que esta autorização substitui («Autorizar de novo»)
    substitui: Option<i64>,
    verificador: String,
    estado: String,
    retorno: String,
    cancelar: Arc<AtomicBool>,
    fim: Arc<Mutex<Option<Fim>>>,
    termino: Option<Value>,
}

static PEDIDOS: Mutex<Option<HashMap<String, Pedido>>> = Mutex::new(None);

/// Lê o começo do pedido HTTP (até a linha em branco), com prazo curto; sem pedido, `None` (por exemplo, a conexão
/// que o navegador abre adiantada e não usa).
fn ler_pedido(s: &mut TcpStream) -> Option<String> {
    s.set_read_timeout(Some(Duration::from_secs(3))).ok();
    let mut bruto = Vec::new();
    let mut buf = [0u8; 2048];
    while !bruto.windows(4).any(|w| w == b"\r\n\r\n") && bruto.len() < 16 * 1024 {
        match s.read(&mut buf) {
            Ok(0) | Err(_) => break,
            Ok(n) => bruto.extend_from_slice(&buf[..n]),
        }
    }
    let t = String::from_utf8_lossy(&bruto).to_string();
    let linha = t.lines().next()?.to_string();
    linha.starts_with("GET ").then_some(linha)
}

fn responder(s: &mut TcpStream, status: &str, texto: &str) {
    let corpo = format!("<!doctype html><html lang=\"pt-BR\"><head><meta charset=\"utf-8\"><title>Agenda</title></head><body><p>{texto}</p></body></html>");
    let r = format!("HTTP/1.1 {status}\r\nContent-Type: text/html; charset=utf-8\r\nCache-Control: no-store\r\nReferrer-Policy: no-referrer\r\nConnection: close\r\nContent-Length: {}\r\n\r\n{corpo}", corpo.len());
    let _ = s.write_all(r.as_bytes());
    let _ = s.flush();
}

/// Escuta o retorno: um só, no caminho «/»; fecha ao receber, ao cancelar ou no prazo (a porta fecha quando esta
/// função termina e o `TcpListener` sai de cena).
fn escutar(l: TcpListener, estado: String, prazo: Instant, cancelar: Arc<AtomicBool>, fim: Arc<Mutex<Option<Fim>>>) {
    let terminar = |f: Fim| {
        *fim.lock().unwrap() = Some(f);
    };
    if l.set_nonblocking(true).is_err() {
        return terminar(Fim::Falhou);
    }
    loop {
        if cancelar.load(Ordering::SeqCst) && !crate::mutante::ativo("M-AU-14") {
            return terminar(Fim::Cancelado); // (mutante M-AU-14: cancelar não fecha a porta)
        }
        if Instant::now() >= prazo && !crate::mutante::ativo("M-AU-05") {
            return terminar(Fim::Prazo);
        }
        match l.accept() {
            Ok((mut s, _)) => {
                let _ = s.set_nonblocking(false);
                let Some(linha) = ler_pedido(&mut s) else { continue };
                let alvo = linha.split_whitespace().nth(1).unwrap_or("");
                let (caminho, consulta) = alvo.split_once('?').unwrap_or((alvo, ""));
                if caminho != "/" {
                    responder(&mut s, "404 Not Found", "Endereço de retorno do aplicativo.");
                    continue;
                }
                let p = parametros(consulta);
                let r = Retorno { codigo: p.get("code").cloned(), estado: p.get("state").cloned(), erro: p.get("error").cloned() };
                let confere = r.estado.as_deref() == Some(estado.as_str()) || crate::mutante::ativo("M-AU-02");
                let texto = if !confere { PAGINA_ERRADA } else if r.erro.is_some() || r.codigo.is_none() { PAGINA_NEGADA } else { PAGINA_OK };
                responder(&mut s, "200 OK", texto);
                if crate::mutante::ativo("M-AU-03") {
                    // mutante: a porta continua aberta depois do retorno (aceita mais de um)
                    *fim.lock().unwrap() = Some(Fim::Recebido(r));
                    continue;
                }
                return terminar(Fim::Recebido(r));
            }
            Err(e) if e.kind() == std::io::ErrorKind::WouldBlock => std::thread::sleep(Duration::from_millis(20)),
            Err(_) => return terminar(Fim::Falhou),
        }
    }
}

/// Os nomes que o endereço da página de autorização pode levar (junção 17, passo 2; décimo acréscimo à nota do gerente
/// à D89, (av)): o identificador do aplicativo, que não é segredo (RFC 6749, 2.2), o endereço de retorno, as
/// permissões, o estado sorteado e o desafio da prova de posse, que é a soma do verificador e não o verificador.
pub const NOMES_DO_ENDERECO_DE_AUTORIZAR: [&str; 10] = ["client_id", "response_type", "redirect_uri", "scope", "state", "code_challenge", "code_challenge_method", "access_type", "prompt", "response_mode"];

/// O endereço da página de autorização não traz segredo: só os nomes de `NOMES_DO_ENDERECO_DE_AUTORIZAR`, nenhum
/// valor de segredo do aplicativo, do verificador ou de código. É o que deixa a tela mostrá-lo com «Copiar o endereço».
pub fn endereco_sem_segredo(endereco: &str) -> bool {
    let consulta = endereco.split_once('?').map(|(_, c)| c).unwrap_or("");
    let p = parametros(consulta);
    !p.is_empty() && p.keys().all(|k| NOMES_DO_ENDERECO_DE_AUTORIZAR.contains(&k.as_str())) && !endereco.contains('#')
}

/// Onde a porta de retorno escuta: só na própria máquina (127.0.0.1), nunca em todas as interfaces.
pub fn endereco_de_escuta(porta: u16) -> String {
    format!("127.0.0.1:{porta}")
}

// ---------------------------------------------------------------- o motor

impl Motor {
    /// Os campos que a tela pede antes de autorizar, por opção (Google: identificador e segredo, os dois
    /// obrigatórios; Microsoft: identificador, o segredo opcional para o aplicativo público e o locatário).
    pub fn campos_para_autorizar(&self, opcao: &str) -> R<Value> {
        let campo = |nome: &str, rotulo: &str, segredo: bool, opcional: bool, ajuda: &str| json!({"nome": nome, "rotulo": rotulo, "segredo": segredo, "opcional": opcional, "ajuda": ajuda});
        // junção 8, passo 2: a ajuda em dia com o cadastro (`cadastro`): o cliente Desktop app do Google não tem campo de
        // endereço de retorno; na Microsoft ele entra pelo manifesto, e o locatário depende do tipo de conta (mutante
        // M-J8-02: a ajuda de antes)
        if crate::mutante::ativo("M-J8-02") {
            return self.campos_para_autorizar_de_antes(opcao);
        }
        let como = "O passo a passo está em «Como criar o aplicativo», nesta mesma forma.";
        let pessoal = crate::cadastro::LOCATARIO_DA_CONTA_PESSOAL;
        Ok(match opcao {
            "google" => json!([
                campo("identificador", "Identificador do aplicativo (client ID)", true, false, &format!("Vem do cliente do tipo App para computador (Desktop app) que você criou no Google Cloud Console, na caixa «Cliente OAuth criado» que abre ao criar o cliente. Esse tipo não pede endereço de retorno: o retorno pela própria máquina já vale. {como}")),
                campo("segredo", "Segredo do aplicativo (client secret)", true, false, "O Google pede o segredo também no aplicativo de computador. Ele aparece uma vez só, na caixa «Cliente OAuth criado», junto do identificador: copie antes de fechar a caixa. Fechada, ele não aparece mais, e é preciso criar outro cliente."),
            ]),
            "microsoft" => json!([
                campo("identificador", "Identificador do aplicativo (Application (client) ID)", true, false, &format!("Vem da página Overview do aplicativo que você registrou no Microsoft Entra admin center. O endereço de retorno {ENDERECO_DE_RETORNO_A_REGISTRAR} entra em Authentication › Add Redirect URI › Mobile and desktop applications ou, se a página não aceitar, pelo manifesto do aplicativo. {como}")),
                campo("segredo", "Segredo do aplicativo (só se o aplicativo tiver um)", true, true, "Aplicativo público (o de computador comum) não tem segredo: deixe em branco."),
                campo("locatario", "Locatário da Microsoft", false, true, &format!("Conta pessoal (Outlook.com, Hotmail), com o aplicativo «Personal accounts only»: {pessoal}. Conta da empresa, com o aplicativo «Single tenant only»: o identificador do locatário, o Directory (tenant) ID (o Tenant ID), na página Overview do aplicativo, ao lado do Application (client) ID. Em branco vale common, que só serve ao aplicativo que aceita os dois tipos de conta.")),
            ]),
            _ => return erro("autorizar pelo navegador: escolha Google ou Microsoft"),
        })
    }

    /// A ajuda dos campos como era antes da junção 8 (só o mutante M-J8-02 a usa).
    fn campos_para_autorizar_de_antes(&self, opcao: &str) -> R<Value> {
        let campo = |nome: &str, rotulo: &str, segredo: bool, opcional: bool, ajuda: &str| json!({"nome": nome, "rotulo": rotulo, "segredo": segredo, "opcional": opcional, "ajuda": ajuda});
        let registrar = format!("No aplicativo que você criou, registre como endereço de retorno {ENDERECO_DE_RETORNO_A_REGISTRAR} (aplicativo de computador); a porta o sistema escolhe na hora.");
        Ok(match opcao {
            "google" => json!([
                campo("identificador", "Identificador do aplicativo (client ID)", true, false, &format!("Vem do aplicativo «de computador» que você criou no Google Cloud. {registrar}")),
                campo("segredo", "Segredo do aplicativo (client secret)", true, false, "O Google pede o segredo também no aplicativo de computador; vem na mesma tela do identificador."),
            ]),
            "microsoft" => json!([
                campo("identificador", "Identificador do aplicativo (Application (client) ID)", true, false, &format!("Vem do aplicativo que você registrou no portal do Azure. {registrar}")),
                campo("segredo", "Segredo do aplicativo (só se o aplicativo tiver um)", true, true, "Aplicativo público (o de computador comum) não tem segredo: deixe em branco."),
                campo("locatario", "Locatário da Microsoft (em branco, «common»)", false, true, "Só se a sua organização pedir; em branco serve para a maioria das contas."),
            ]),
            _ => return erro("autorizar pelo navegador: escolha Google ou Microsoft"),
        })
    }

    /// Começa a autorização pelo navegador, com o prazo padrão (`PRAZO_DA_AUTORIZACAO_S`).
    pub fn comecar_autorizacao_da_agenda(&self, opcao: &str, valores: &Value, quem: Chamador) -> R<Value> {
        self.comecar_autorizacao_da_agenda_em(opcao, valores, PRAZO_DA_AUTORIZACAO_S, quem)
    }

    /// Começa a autorização pelo navegador: `valores` `{identificador, segredo?, locatario?}` (o segredo é
    /// obrigatório no Google). Abre o endereço de retorno em 127.0.0.1, porta livre, por `prazo_s` segundos (1 a 1800),
    /// e devolve `{pedido, endereco, andamento: "esperando", frase, prazo_s, terminou: false}`: `endereco` é a página
    /// de autorização, que a TELA abre no navegador da pessoa e não mostra (leva o identificador do aplicativo). Um
    /// pedido por vez: começar outro cancela o que estava esperando.
    pub fn comecar_autorizacao_da_agenda_em(&self, opcao: &str, valores: &Value, prazo_s: u64, quem: Chamador) -> R<Value> {
        if !OPCOES_API.contains(&opcao) {
            return erro("autorizar pelo navegador: escolha Google ou Microsoft");
        }
        let valores = if let Some(t) = valores.as_str() { serde_json::from_str::<Value>(t).unwrap_or(json!({})) } else { valores.clone() };
        let txt = |k: &str| valores.get(k).and_then(|x| x.as_str()).map(|x| x.trim().to_string()).filter(|x| !x.is_empty());
        let Some(identificador) = txt("identificador") else { return erro("falta o identificador do aplicativo que você criou") };
        let segredo = txt("segredo");
        if opcao == "google" && segredo.is_none() && !crate::mutante::ativo("M-AU-11") {
            return erro("o Google pede também o segredo do aplicativo de computador: preencha os dois");
        }
        let locatario = if opcao == "microsoft" { txt("locatario") } else { None };
        let substitui = valores.get("substitui").and_then(|x| x.as_i64().or_else(|| x.as_str().and_then(|t| t.trim().parse().ok())));
        if !(1..=1800).contains(&prazo_s) {
            return erro("o prazo para autorizar vai de 1 a 1800 segundos");
        }
        let pasta = self.pasta.to_string_lossy().to_string();
        // um pedido por vez nesta instalação
        let antigos: Vec<String> = PEDIDOS.lock().unwrap().as_ref().map(|m| m.iter().filter(|(_, p)| p.pasta == pasta && p.termino.is_none()).map(|(k, _)| k.clone()).collect()).unwrap_or_default();
        for k in antigos {
            let _ = self.cancelar_autorizacao_da_agenda(&k);
        }
        // a porta de retorno: só na própria máquina, porta livre (no ensaio, `agenda-autorizacao-porta` fixa a porta)
        let porta: u16 = self.cfg("agenda-autorizacao-porta")?.and_then(|p| p.trim().parse().ok()).unwrap_or(0);
        let l = TcpListener::bind(endereco_de_escuta(porta)).map_err(|_| Erro("a porta de retorno não abriu na própria máquina (outro programa pode estar usando a porta); tente de novo".into()))?;
        let porta = l.local_addr().map(|a: SocketAddr| a.port()).map_err(|_| Erro("a porta de retorno não abriu na própria máquina".into()))?;
        let retorno = format!("http://127.0.0.1:{porta}/");
        let verificador = base64url(&sorteio(48));
        let estado = base64url(&sorteio(24));
        let id = crate::sha256::hex(&sorteio(8));
        let base = self.base_da_autorizacao(opcao, locatario.as_deref())?;
        let mut pares: Vec<(&str, String)> = vec![("client_id", identificador.clone()), ("response_type", "code".into()), ("redirect_uri", retorno.clone()),
                                                  ("scope", if opcao == "google" { ESCOPO_GOOGLE.into() } else { ESCOPO_MICROSOFT.into() }), ("state", estado.clone())];
        if !crate::mutante::ativo("M-AU-06") {
            pares.push(("code_challenge", desafio_do_verificador(&verificador)));
            pares.push(("code_challenge_method", "S256".into()));
        }
        if opcao == "google" {
            pares.push(("access_type", "offline".into()));
            pares.push(("prompt", "consent".into()));
        } else {
            pares.push(("response_mode", "query".into()));
        }
        let endereco = format!("{base}?{}", pares.iter().map(|(k, v)| format!("{k}={}", cod(v))).collect::<Vec<_>>().join("&"));
        let cancelar = Arc::new(AtomicBool::new(false));
        let fim = Arc::new(Mutex::new(None));
        {
            let (c, f, e) = (cancelar.clone(), fim.clone(), estado.clone());
            let prazo = Instant::now() + Duration::from_secs(prazo_s);
            std::thread::spawn(move || escutar(l, e, prazo, c, f));
        }
        PEDIDOS.lock().unwrap().get_or_insert_with(HashMap::new).insert(id.clone(), Pedido {
            pasta, opcao: opcao.into(), identificador, segredo, locatario, substitui, verificador, estado, retorno, cancelar, fim, termino: None,
        });
        self.registrar("agenda-autorizacao", None, None, json!({"pedido": id, "opcao": opcao, "andamento": "esperando", "prazo_s": prazo_s, "por": format!("{quem:?}")}))?;
        Ok(json!({"pedido": id, "endereco": endereco, "opcao": opcao, "andamento": "esperando", "frase": frase("esperando", opcao), "prazo_s": prazo_s, "terminou": false}))
    }

    /// A base da página de autorização: a do fornecedor; no ensaio, a da agenda de mentira (só endereço local).
    fn base_da_autorizacao(&self, opcao: &str, locatario: Option<&str>) -> R<String> {
        let loc = locatario.filter(|x| !x.is_empty()).unwrap_or("common");
        let base = match self.cfg(&format!("agenda-autorizacao-{opcao}"))? {
            Some(b) => {
                crate::http::local(&b).map_err(|_| Erro("a página de autorização só pode ser trocada para o banco de ensaio na própria máquina".into()))?;
                Some(b.trim_end_matches('/').to_string())
            }
            None => None,
        };
        Ok(match (opcao, base) {
            ("google", Some(b)) => format!("{b}/o/oauth2/v2/auth"),
            ("google", None) => "https://accounts.google.com/o/oauth2/v2/auth".into(),
            (_, Some(b)) => format!("{b}/{loc}/oauth2/v2.0/authorize"),
            (_, None) => format!("https://login.microsoftonline.com/{loc}/oauth2/v2.0/authorize"),
        })
    }

    /// O andamento da autorização, em uma palavra (`ANDAMENTOS`) e numa frase simples: `{pedido, opcao, andamento,
    /// frase, terminou, agenda?}`. Com o retorno certo, faz a troca e liga a agenda (`andamento: "ligada"`, `agenda`
    /// como `listar_agendas` a mostra). Nunca traz valor secreto, o código recebido nem o endereço de retorno.
    pub fn andamento_da_autorizacao(&self, pedido: &str) -> R<Value> {
        let (opcao, fim, termino) = {
            let g = PEDIDOS.lock().unwrap();
            let p = g.as_ref().and_then(|m| m.get(pedido)).ok_or_else(|| Erro("não há esse pedido de autorização (o aplicativo pode ter sido fechado); comece de novo".into()))?;
            if p.pasta != self.pasta.to_string_lossy() {
                return erro("não há esse pedido de autorização nesta instalação");
            }
            // quem pega o retorno marca «trocando»: só uma leitura do andamento faz a troca
            let mut f = p.fim.lock().unwrap();
            let fim = f.clone();
            if matches!(fim, Some(Fim::Recebido(_))) && p.termino.is_none() {
                *f = Some(Fim::Trocando);
            }
            drop(f);
            (p.opcao.clone(), fim, p.termino.clone())
        };
        if let Some(t) = termino {
            return Ok(t);
        }
        let (andamento, agenda) = match fim {
            None | Some(Fim::Trocando) => return Ok(json!({"pedido": pedido, "opcao": opcao, "andamento": "esperando", "frase": frase("esperando", &opcao), "terminou": false})),
            Some(Fim::Prazo) => ("prazo".to_string(), None),
            Some(Fim::Cancelado) => ("cancelada".to_string(), None),
            Some(Fim::Falhou) => ("falhou".to_string(), None),
            // erro do próprio sistema na troca (o cofre, o banco): termina «falhou», com o motivo, sem valor
            Some(Fim::Recebido(r)) => self.concluir(pedido, &r).unwrap_or_else(|e| ("falhou".into(), Some(json!({"motivo": e.0})))),
        };
        let mut det = json!({"pedido": pedido, "opcao": opcao, "andamento": andamento});
        if let Some(a) = &agenda {
            det["agenda"] = a["id"].clone();
        }
        self.terminar(pedido, &andamento, &opcao, agenda, det)
    }

    /// O retorno recebido: conferido contra o pedido e, se certo, trocado e guardado. Devolve o andamento e a agenda.
    fn concluir(&self, pedido: &str, r: &Retorno) -> R<(String, Option<Value>)> {
        let (opcao, ident, seg, loc, verif, estado, retorno, substitui) = {
            let g = PEDIDOS.lock().unwrap();
            let p = g.as_ref().and_then(|m| m.get(pedido)).ok_or_else(|| Erro("o pedido de autorização sumiu".into()))?;
            (p.opcao.clone(), p.identificador.clone(), p.segredo.clone(), p.locatario.clone(), p.verificador.clone(), p.estado.clone(), p.retorno.clone(), p.substitui)
        };
        if r.estado.as_deref() != Some(estado.as_str()) && !crate::mutante::ativo("M-AU-02") {
            return Ok(("retorno-errado".into(), None));
        }
        match r.erro.as_deref() {
            Some("access_denied") => return Ok(("negada".into(), None)),
            Some(_) => return Ok(("pedido-recusado".into(), None)),
            None => {}
        }
        let Some(codigo) = r.codigo.clone() else { return Ok(("retorno-errado".into(), None)) };
        let mut pares: Vec<(&str, &str)> = vec![("grant_type", "authorization_code"), ("code", codigo.as_str()), ("redirect_uri", retorno.as_str()), ("client_id", ident.as_str())];
        if let Some(s) = seg.as_deref() {
            pares.push(("client_secret", s));
        }
        if !crate::mutante::ativo("M-AU-06") {
            pares.push(("code_verifier", verif.as_str()));
        }
        if opcao != "google" {
            pares.push(("scope", ESCOPO_MICROSOFT));
        }
        let corpo = pares.iter().map(|(k, v)| format!("{}={}", cod(k), cod(v))).collect::<Vec<_>>().join("&");
        let url = self.endereco_do_token(&opcao, loc.as_deref())?;
        let (st, resposta) = match self.pedir_token(&url, &corpo) {
            Ok(x) => x,
            Err(_) => {
                self.registrar("agenda-autorizacao-troca", None, None, json!({"pedido": pedido, "opcao": opcao, "status": 0}))?;
                return Ok(("troca-recusada".into(), Some(json!({"motivo": "a troca não respondeu (sem conexão com o serviço)"}))));
            }
        };
        let v: Value = serde_json::from_str(&resposta).unwrap_or(json!({}));
        let mut det = json!({"pedido": pedido, "opcao": opcao, "status": st});
        if crate::mutante::ativo("M-AU-01") {
            det["codigo"] = json!(codigo); // mutante: o código recebido no registro
        }
        self.registrar("agenda-autorizacao-troca", None, None, det)?;
        let renovacao = v["refresh_token"].as_str().map(String::from);
        if st != 200 || v["access_token"].as_str().is_none() || renovacao.is_none() {
            let mut motivo = match (st, v["error"].as_str().unwrap_or("")) {
                (200, _) => "o serviço não devolveu o código de renovação (o aplicativo pode não pedir acesso que não vence); confira o aplicativo e comece de novo".to_string(),
                (_, "invalid_client") | (401, _) => "o identificador ou o segredo do aplicativo não confere".to_string(),
                (_, "invalid_grant") => "a autorização já foi usada ou venceu".to_string(),
                (s, _) => format!("a troca respondeu {s}"),
            };
            if crate::mutante::ativo("M-AU-08") {
                motivo = format!("{motivo} (código {codigo})"); // mutante: o código recebido na mensagem de erro
            }
            return Ok(("troca-recusada".into(), Some(json!({"motivo": motivo}))));
        }
        // junção 17, passo 3 (décimo acréscimo (aw)): no Google, a pessoa pode ter deixado uma das duas permissões sem
        // marcar; a agenda não é ligada, nada é guardado, e a frase diz qual faltou (mutante M-J17-02: não confere)
        let faltam = if opcao == "google" && !crate::mutante::ativo("M-J17-02") { permissoes_que_faltam(&v) } else { vec![] };
        if !faltam.is_empty() {
            return Ok(("permissao-faltando".into(), Some(json!({"faltam": faltam}))));
        }
        let validade = v["expires_in"].as_i64().unwrap_or(3600);
        // mutante M-AU-09: o endereço de retorno com o código vai junto da agenda (à tela e à lista)
        let com_codigo = crate::mutante::ativo("M-AU-09").then(|| format!("{retorno}?code={}&state={estado}", cod(&codigo)));
        let a = self.ligar_agenda_autorizada(&opcao, &ident, seg.as_deref(), renovacao.as_deref().unwrap_or(""), loc.as_deref(),
                                             v["access_token"].as_str().unwrap_or(""), validade, com_codigo, Chamador::Tela)?;
        // «Autorizar de novo» (junção 8, passo 3): a agenda vencida sai, e o aviso fecha se nada mais está vencido
        if let Some(velha) = substitui.filter(|v| a["id"].as_i64() != Some(*v)) {
            let _ = self.apagar_agenda(velha, Chamador::Tela);
        }
        self.fechar_aviso_da_autorizacao_se_nada_vencido()?;
        Ok(("ligada".into(), Some(a)))
    }

    fn pedir_token(&self, url: &str, corpo: &str) -> R<(u16, String)> {
        crate::agenda::pedir_formulario(self, url, corpo)
    }

    /// Guarda o término do pedido (o andamento que fica), apaga os valores da memória e registra, sem valor.
    fn terminar(&self, pedido: &str, andamento: &str, opcao: &str, extra: Option<Value>, det: Value) -> R<Value> {
        let mut t = json!({"pedido": pedido, "opcao": opcao, "andamento": andamento, "frase": frase(andamento, opcao), "terminou": true});
        match (andamento, extra) {
            ("ligada", Some(a)) => t["agenda"] = a,
            ("troca-recusada" | "falhou", Some(m)) => {
                if let Some(x) = m["motivo"].as_str() {
                    t["frase"] = json!(format!("{} Motivo: {x}.", frase(andamento, opcao)));
                }
            }
            ("permissao-faltando", Some(m)) => {
                let faltam: Vec<&str> = m["faltam"].as_array().map(|v| v.iter().filter_map(|x| x.as_str()).collect()).unwrap_or_default();
                let nomes: Vec<String> = PERMISSOES_DO_GOOGLE.iter().filter(|(e, _)| faltam.contains(e)).map(|(_, n)| format!("a de {n}")).collect();
                let qual = if nomes.len() == 1 { format!("ficou sem marcar a permissão de {}", nomes[0].trim_start_matches("a de ")) } else { format!("ficaram sem marcar as duas permissões: {}", nomes.join("; e ")) };
                t["frase"] = json!(format!("A agenda não foi ligada: na página do Google, {qual}. Nada foi guardado. Para ligar, autorize de novo e marque as duas permissões na página do Google."));
                t["faltam"] = json!(faltam);
            }
            _ => {}
        }
        if let Some(p) = PEDIDOS.lock().unwrap().as_mut().and_then(|m| m.get_mut(pedido)) {
            p.cancelar.store(true, Ordering::SeqCst);
            p.termino = Some(t.clone());
            p.identificador.clear();
            p.segredo = None;
            p.verificador.clear();
            *p.fim.lock().unwrap() = Some(Fim::Cancelado); // o código recebido sai da memória
        }
        self.registrar("agenda-autorizacao", None, None, det)?;
        Ok(t)
    }

    /// Cancela a autorização que está esperando: a porta de retorno fecha e nada é guardado. Devolve o andamento.
    pub fn cancelar_autorizacao_da_agenda(&self, pedido: &str) -> R<Value> {
        let (opcao, fim, termino, cancelar) = {
            let g = PEDIDOS.lock().unwrap();
            let p = g.as_ref().and_then(|m| m.get(pedido)).ok_or_else(|| Erro("não há esse pedido de autorização".into()))?;
            (p.opcao.clone(), p.fim.clone(), p.termino.clone(), p.cancelar.clone())
        };
        if let Some(t) = termino {
            return Ok(t);
        }
        cancelar.store(true, Ordering::SeqCst);
        // espera a porta fechar (a escuta olha o pedido de cancelar a cada 20 ms)
        let ate = Instant::now() + Duration::from_secs(2);
        while fim.lock().unwrap().is_none() && Instant::now() < ate {
            std::thread::sleep(Duration::from_millis(10));
        }
        // o que já tinha chegado também é descartado: cancelar é não guardar nada
        self.terminar(pedido, "cancelada", &opcao, None, json!({"pedido": pedido, "opcao": opcao, "andamento": "cancelada"}))
    }

    /// Espera a autorização terminar (até `segundos`), olhando o andamento; para quem não tem tela (o ensaio).
    pub fn esperar_autorizacao(&self, pedido: &str, segundos: u64) -> R<Value> {
        let ate = Instant::now() + Duration::from_secs(segundos);
        loop {
            let v = self.andamento_da_autorizacao(pedido)?;
            if v["terminou"] == true || Instant::now() >= ate {
                return Ok(v);
            }
            std::thread::sleep(Duration::from_millis(30));
        }
    }
}

#[cfg(test)]
mod testes {
    use super::*;

    #[test]
    fn base64url_e_prova_de_posse() {
        // RFC 7636, apêndice B
        assert_eq!(desafio_do_verificador("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"), "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
        assert_eq!(base64url(b"f"), "Zg");
        assert_eq!(base64url(b"fo"), "Zm8");
        assert_eq!(base64url(b"foo"), "Zm9v");
    }

    #[test]
    fn sorteio_nao_repete() {
        let a = base64url(&sorteio(24));
        let b = base64url(&sorteio(24));
        assert_eq!(a.len(), 32);
        assert_ne!(a, b);
    }

    #[test]
    fn escuta_so_na_propria_maquina() {
        assert_eq!(endereco_de_escuta(0), "127.0.0.1:0");
        let l = TcpListener::bind(endereco_de_escuta(0)).unwrap();
        assert!(l.local_addr().unwrap().ip().is_loopback());
    }

    #[test]
    fn endereco_de_autorizar_sem_segredo() {
        assert!(endereco_sem_segredo("https://accounts.google.com/o/oauth2/v2/auth?client_id=a&response_type=code&redirect_uri=http%3A%2F%2F127.0.0.1%3A5%2F&scope=x&state=s&code_challenge=c&code_challenge_method=S256&access_type=offline&prompt=consent"));
        assert!(!endereco_sem_segredo("https://accounts.google.com/o/oauth2/v2/auth?client_id=a&client_secret=b"));
        assert!(!endereco_sem_segredo("https://accounts.google.com/o/oauth2/v2/auth?client_id=a&code_verifier=v"));
        assert!(!endereco_sem_segredo("https://accounts.google.com/o/oauth2/v2/auth"));
    }

    #[test]
    fn parametros_do_retorno() {
        let p = parametros("code=a%2Fb+c&state=x%3D&error=");
        assert_eq!(p["code"], "a/b c");
        assert_eq!(p["state"], "x=");
        assert_eq!(p["error"], "");
    }
}
