//! `prospeccao-ponte`: a ponte da mensagem nativa do Chrome entre a extensão e o motor.
//!
//! Uso:
//!   prospeccao-ponte registrar [--pasta-chrome PASTA]   registra a ponte no Chrome do usuário (sem administrador)
//!   prospeccao-ponte desregistrar [--pasta-chrome PASTA]
//!   prospeccao-ponte onde                               mostra onde fica o registro e o arquivo da ponte
//!   prospeccao-ponte ajuda [--tabela]
//!   prospeccao-ponte chrome-extension://…               (quem chama assim é o Chrome, não a pessoa)
//!
//! Quando o Chrome a abre, a ponte escuta só em 127.0.0.1, numa porta livre, e deixa a porta e o número
//! da sessão em `<pasta de dados>/ponte-extensao.json` (a mesma pasta de dados do motor). Cada pedido
//! do motor (uma linha JSON com o número da sessão) vai à extensão pela saída padrão, no formato do
//! Chrome (4 bytes de tamanho + JSON), e a resposta volta pela mesma conexão. Quando o Chrome fecha a
//! conexão, a ponte apaga o arquivo e sai (e a extensão abre outra ao religar).
//!
//! Prazo (décima sexta medida: a extensão parou de responder depois que o Mac dormiu): cada pedido tem um prazo
//! (`prazo_ms` no pedido; sem ele, 150 s). Sem resposta da extensão nele, a ponte devolve a falha própria
//! `{"erro": "a extensão não respondeu …", "falha": "nao_respondeu"}` e esquece o pedido; nunca o deixa pendurado.

use ligacao::{numero_de_sessao, ARQUIVO_PONTE, NOME_PONTE};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::TcpListener;
use std::path::{Path, PathBuf};
use std::sync::mpsc::{channel, Sender};
use std::sync::{Arc, Mutex};
use std::time::Duration;

/// O identificador da extensão, fixado pela chave pública do manifesto (campo «key»). Conferido contra o
/// manifesto pelo teste da extensão (`extensao/testes`).
pub const ID_EXTENSAO: &str = "gpepjchohkmdfanpigmaoilcgcchhehf";

/// Prazo de um pedido sem `prazo_ms` (e os limites do que o pedido pode pedir).
const PRAZO_PADRAO_MS: u64 = 150_000;
const PRAZO_MIN_MS: u64 = 1_000;
const PRAZO_MAX_MS: u64 = 600_000;

const COMANDOS: &[(&str, &str, &str)] = &[
    ("registrar", "registra a ponte no Chrome do usuário (Mac: arquivo na pasta do Chrome; Windows: chave do usuário no registro), sem administrador", "muda configuração local do usuário"),
    ("desregistrar", "tira o registro feito por «registrar»", "muda configuração local do usuário"),
    ("onde", "mostra onde fica o registro e o arquivo da ponte", "só lê"),
    ("ajuda", "mostra os comandos (com --tabela, em tabela)", "só lê"),
    ("chrome-extension://…", "modo ponte, aberto pelo Chrome: passa os pedidos do motor à extensão", "abre porta local em 127.0.0.1"),
];

fn ajuda(tabela: bool) {
    if tabela {
        println!("| comando | o que faz | classe do ato |\n|---|---|---|");
        for (c, o, k) in COMANDOS {
            println!("| {c} | {o} | {k} |");
        }
    } else {
        println!("prospeccao-ponte: a ponte da mensagem nativa do Chrome entre a extensão e o motor.\n");
        for (c, o, _) in COMANDOS {
            println!("  {c:<22} {o}");
        }
    }
}

fn pasta_dados() -> PathBuf {
    motor::banco::pasta_padrao().unwrap_or_else(|_| std::env::temp_dir().join("prospeccao"))
}

fn arg_valor(args: &[String], nome: &str) -> Option<String> {
    args.iter().position(|a| a == nome).and_then(|i| args.get(i + 1)).cloned()
}

fn pasta_registro(pasta_chrome: Option<&str>) -> Option<PathBuf> {
    if let Some(p) = pasta_chrome {
        return Some(PathBuf::from(p).join("NativeMessagingHosts"));
    }
    if cfg!(target_os = "macos") {
        std::env::var_os("HOME").map(|h| PathBuf::from(h).join("Library/Application Support/Google/Chrome/NativeMessagingHosts"))
    } else if cfg!(target_os = "windows") {
        None // no Windows o Chrome lê o registro do usuário; o arquivo fica na pasta de dados
    } else {
        std::env::var_os("HOME").map(|h| PathBuf::from(h).join(".config/google-chrome/NativeMessagingHosts"))
    }
}

fn manifesto_ponte() -> Result<Value, String> {
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    Ok(json!({
        "name": NOME_PONTE,
        "description": "Ponte entre a extensao do Chrome e o motor de prospeccao local",
        "path": exe.to_string_lossy(),
        "type": "stdio",
        "allowed_origins": [format!("chrome-extension://{ID_EXTENSAO}/")]
    }))
}

fn registrar(args: &[String]) -> Result<(), String> {
    let m = manifesto_ponte()?;
    let texto = serde_json::to_string_pretty(&m).unwrap();
    let pasta_chrome = arg_valor(args, "--pasta-chrome");
    if cfg!(target_os = "windows") && pasta_chrome.is_none() {
        let pasta = pasta_dados();
        std::fs::create_dir_all(&pasta).map_err(|e| e.to_string())?;
        let arq = pasta.join(format!("{NOME_PONTE}.json"));
        std::fs::write(&arq, texto).map_err(|e| e.to_string())?;
        let chave = format!(r"HKCU\Software\Google\Chrome\NativeMessagingHosts\{NOME_PONTE}");
        let st = std::process::Command::new("reg").args(["add", &chave, "/ve", "/t", "REG_SZ", "/d", &arq.to_string_lossy(), "/f"]).status().map_err(|e| e.to_string())?;
        if !st.success() {
            return Err("reg add falhou".into());
        }
        println!("{}", json!({"registrado": true, "chave": chave, "manifesto": arq, "extensao": ID_EXTENSAO}));
        return Ok(());
    }
    let pasta = pasta_registro(pasta_chrome.as_deref()).ok_or("não sei onde registrar neste sistema")?;
    std::fs::create_dir_all(&pasta).map_err(|e| e.to_string())?;
    let arq = pasta.join(format!("{NOME_PONTE}.json"));
    std::fs::write(&arq, texto).map_err(|e| e.to_string())?;
    println!("{}", json!({"registrado": true, "manifesto": arq, "extensao": ID_EXTENSAO}));
    Ok(())
}

fn desregistrar(args: &[String]) -> Result<(), String> {
    let pasta_chrome = arg_valor(args, "--pasta-chrome");
    if cfg!(target_os = "windows") && pasta_chrome.is_none() {
        let chave = format!(r"HKCU\Software\Google\Chrome\NativeMessagingHosts\{NOME_PONTE}");
        let _ = std::process::Command::new("reg").args(["delete", &chave, "/f"]).status();
        let _ = std::fs::remove_file(pasta_dados().join(format!("{NOME_PONTE}.json")));
    } else if let Some(p) = pasta_registro(pasta_chrome.as_deref()) {
        let _ = std::fs::remove_file(p.join(format!("{NOME_PONTE}.json")));
    }
    println!("{}", json!({"registrado": false}));
    Ok(())
}

// ------------------------------------------------------------------ o modo ponte (aberto pelo Chrome)
fn ler_quadro(r: &mut impl Read) -> Option<Value> {
    let mut t = [0u8; 4];
    r.read_exact(&mut t).ok()?;
    let n = u32::from_ne_bytes(t) as usize;
    let mut b = vec![0u8; n];
    r.read_exact(&mut b).ok()?;
    serde_json::from_slice(&b).ok()
}

fn escrever_quadro(w: &mut impl Write, v: &Value) -> std::io::Result<()> {
    let b = v.to_string().into_bytes();
    w.write_all(&(b.len() as u32).to_ne_bytes())?;
    w.write_all(&b)?;
    w.flush()
}

fn gravar_endereco(arq: &Path, porta: u16, sessao: &str) -> std::io::Result<()> {
    if let Some(p) = arq.parent() {
        std::fs::create_dir_all(p)?;
    }
    let tmp = arq.with_extension("tmp");
    std::fs::write(&tmp, json!({"porta": porta, "sessao": sessao, "pid": std::process::id()}).to_string())?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(&tmp, std::fs::Permissions::from_mode(0o600))?;
    }
    std::fs::rename(&tmp, arq)
}

fn ponte() -> Result<(), String> {
    let arq = pasta_dados().join(ARQUIVO_PONTE);
    let l = TcpListener::bind(("127.0.0.1", 0)).map_err(|e| e.to_string())?;
    let porta = l.local_addr().map_err(|e| e.to_string())?.port();
    let sessao = numero_de_sessao();
    gravar_endereco(&arq, porta, &sessao).map_err(|e| e.to_string())?;

    let saida = Arc::new(Mutex::new(std::io::stdout()));
    let espera: Arc<Mutex<HashMap<u64, Sender<Value>>>> = Arc::new(Mutex::new(HashMap::new()));
    let seq = Arc::new(Mutex::new(0u64));

    // o que a extensão responde
    {
        let espera = espera.clone();
        let arq = arq.clone();
        std::thread::spawn(move || {
            let mut entrada = std::io::stdin();
            while let Some(v) = ler_quadro(&mut entrada) {
                if let Some(id) = v["id"].as_u64() {
                    if let Some(tx) = espera.lock().unwrap().remove(&id) {
                        let _ = tx.send(v["resultado"].clone());
                    }
                }
            }
            // o Chrome fechou a conexão (extensão desligada ou Chrome fechado)
            let _ = std::fs::remove_file(&arq);
            std::process::exit(0);
        });
    }

    for s in l.incoming().flatten() {
        let (saida, espera, seq, sessao) = (saida.clone(), espera.clone(), seq.clone(), sessao.clone());
        std::thread::spawn(move || {
            let mut escrita = match s.try_clone() {
                Ok(x) => x,
                Err(_) => return,
            };
            let mut linha = String::new();
            if BufReader::new(s).read_line(&mut linha).is_err() {
                return;
            }
            let v: Value = serde_json::from_str(linha.trim()).unwrap_or(json!({}));
            let responder = |w: &mut std::net::TcpStream, r: Value| {
                let _ = w.write_all(format!("{r}\n").as_bytes());
            };
            if v["sessao"].as_str() != Some(sessao.as_str()) {
                return responder(&mut escrita, json!({"erro": "sessão da ponte não confere"}));
            }
            let id = {
                let mut n = seq.lock().unwrap();
                *n += 1;
                *n
            };
            let (tx, rx) = channel();
            espera.lock().unwrap().insert(id, tx);
            let prazo = v["prazo_ms"].as_u64().unwrap_or(PRAZO_PADRAO_MS).clamp(PRAZO_MIN_MS, PRAZO_MAX_MS);
            // C33-02: o pedido leva a hora em que vence (milissegundos desde 1970, o relógio da máquina, o mesmo do
            // Chrome). A extensão parada (o computador dormindo) lê o pedido quando volta; vencido, não o cumpre: a ponte
            // já respondeu «nao_respondeu» ao motor, que pede de novo (a 0.16.0 cumpria o velho e o novo: duas mensagens)
            let vence_em = vence_em(prazo);
            let pedido = json!({"id": id, "op": v["op"], "args": v["args"], "vence_em": vence_em});
            if escrever_quadro(&mut *saida.lock().unwrap(), &pedido).is_err() {
                return responder(&mut escrita, json!({"erro": "a extensão não está ligada"}));
            }
            match rx.recv_timeout(Duration::from_millis(prazo)) {
                Ok(r) => responder(&mut escrita, json!({"id": v["id"], "resultado": r})),
                Err(_) => {
                    espera.lock().unwrap().remove(&id);
                    let s = prazo as f64 / 1000.0;
                    responder(&mut escrita, json!({"id": v["id"], "falha": "nao_respondeu", "erro": format!("a extensão não respondeu no prazo ({s:.1} s)")}))
                }
            }
        });
    }
    Ok(())
}

/// A hora em que um pedido de `prazo_ms` vence, em milissegundos desde 1970 (C33-02).
fn vence_em(prazo_ms: u64) -> u64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0) + prazo_ms
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    if args.iter().any(|a| a.starts_with("chrome-extension://")) {
        if let Err(e) = ponte() {
            eprintln!("ponte: {e}");
            std::process::exit(1);
        }
        return;
    }
    let r = match args.first().map(String::as_str) {
        Some("registrar") => registrar(&args),
        Some("desregistrar") => desregistrar(&args),
        Some("onde") => {
            println!("{}", json!({"registro": pasta_registro(arg_valor(&args, "--pasta-chrome").as_deref()), "arquivo_da_ponte": pasta_dados().join(ARQUIVO_PONTE), "extensao": ID_EXTENSAO}));
            Ok(())
        }
        Some("ajuda") | None => {
            ajuda(args.iter().any(|a| a == "--tabela"));
            Ok(())
        }
        Some(outro) => Err(format!("comando desconhecido: {outro} (veja «prospeccao-ponte ajuda»)")),
    };
    if let Err(e) = r {
        eprintln!("{e}");
        std::process::exit(1);
    }
}
