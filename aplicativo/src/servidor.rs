//! Servidor HTTP mínimo da tela, comum à ponte de ensaio e ao modo local: serve a pasta `ui/` e atende
//! `POST /pedido` pelo núcleo da tela (`tela::pedir`). Escuta SÓ em 127.0.0.1 (o endereço vem fixo daqui,
//! não de argumento) e recusa pedido cujo cabeçalho Host não seja o próprio endereço local, para que uma
//! página de fora não use o navegador da máquina como ponte (troca de nome de domínio).

use crate::tela::{pedir, tirar_endereco_da_autorizacao, Pedido};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::sync::Mutex;

/// As páginas de autorização da agenda esperando a aba que a tela abre (pedido → endereço), em memória e de uso
/// único: a aba pede `/autorizar/<pedido>` e é levada à página do Google ou da Microsoft. O endereço nunca vai a
/// arquivo nem a registro; à tela vai só pela resposta, em `endereco_para_copiar`, se não traz segredo (junção 17).
static PAGINAS_DE_AUTORIZACAO: Mutex<Option<HashMap<String, String>>> = Mutex::new(None);
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::PathBuf;
use std::sync::mpsc::Sender;

/// Abre a escuta em 127.0.0.1 na porta pedida (0: o sistema escolhe). Devolve a escuta e a porta.
pub fn escutar(porta: u16) -> std::io::Result<(TcpListener, u16)> {
    let l = TcpListener::bind(("127.0.0.1", porta))?;
    let p = l.local_addr()?.port();
    Ok((l, p))
}

/// Atende para sempre (uma linha de execução por conexão).
pub fn servir(l: TcpListener, porta: u16, tx: Sender<Pedido>, ui: PathBuf) {
    for s in l.incoming().flatten() {
        let tx = tx.clone();
        let ui = ui.clone();
        std::thread::spawn(move || {
            let _ = s.set_read_timeout(Some(std::time::Duration::from_secs(30)));
            let _ = atender(s, porta, &tx, &ui);
        });
    }
}

fn host_local(host: &str, porta: u16) -> bool {
    host == format!("127.0.0.1:{porta}") || host == format!("localhost:{porta}")
}

fn atender(mut s: TcpStream, porta: u16, tx: &Sender<Pedido>, ui: &PathBuf) -> std::io::Result<()> {
    let mut r = BufReader::new(s.try_clone()?);
    let mut linha = String::new();
    r.read_line(&mut linha)?;
    let mut partes = linha.split_whitespace();
    let metodo = partes.next().unwrap_or("").to_string();
    let caminho = partes.next().unwrap_or("/").split('?').next().unwrap_or("/").to_string();
    let mut tamanho = 0usize;
    let mut host = String::new();
    loop {
        let mut h = String::new();
        r.read_line(&mut h)?;
        if h.trim().is_empty() {
            break;
        }
        if let Some((k, v)) = h.split_once(':') {
            if k.eq_ignore_ascii_case("content-length") {
                tamanho = v.trim().parse().unwrap_or(0);
            }
            if k.eq_ignore_ascii_case("host") {
                host = v.trim().to_string();
            }
        }
    }
    let mut corpo = vec![0u8; tamanho.min(40 * 1024 * 1024)];
    r.read_exact(&mut corpo)?;
    let (codigo, tipo, bytes): (&str, &str, Vec<u8>) = if !host_local(&host, porta) {
        ("403 Forbidden", "text/plain; charset=utf-8", "só atende pelo endereço local da máquina".as_bytes().to_vec())
    } else if metodo == "POST" && caminho == "/pedido" {
        let v: Value = serde_json::from_slice(&corpo).unwrap_or(Value::Null);
        let nome = v["nome"].as_str().unwrap_or("");
        let mut resp = pedir(tx, nome, v.get("args").cloned().unwrap_or(json!({})));
        // a autorização da agenda: a tela recebe só o caminho da aba que ela abre; o endereço fica aqui, uma vez
        if let Some(endereco) = tirar_endereco_da_autorizacao(nome, &mut resp) {
            if let Some(p) = resp["dado"]["pedido"].as_str().map(String::from) {
                PAGINAS_DE_AUTORIZACAO.lock().map(|mut g| g.get_or_insert_with(HashMap::new).insert(p.clone(), endereco)).ok();
                resp["dado"]["abrir"] = json!(format!("/autorizar/{p}"));
            }
        }
        ("200 OK", "application/json; charset=utf-8", resp.to_string().into_bytes())
    } else if metodo == "GET" && caminho.starts_with("/autorizar/") {
        // a aba que a tela abriu vai à página de autorização (uma vez só; depois, nada)
        let p = caminho.trim_start_matches("/autorizar/");
        let endereco = PAGINAS_DE_AUTORIZACAO.lock().ok().and_then(|mut g| g.as_mut().and_then(|m| m.remove(p)));
        return match endereco {
            Some(e) => {
                write!(s, "HTTP/1.1 302 Found\r\nLocation: {e}\r\nReferrer-Policy: no-referrer\r\nCache-Control: no-store\r\nContent-Length: 0\r\nConnection: close\r\n\r\n")?;
                s.flush()
            }
            None => {
                let b = "Esta página de autorização já foi aberta ou o pedido acabou. Volte ao aplicativo e toque em «Tentar de novo».".as_bytes();
                write!(s, "HTTP/1.1 404 Not Found\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Length: {}\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n", b.len())?;
                s.write_all(b)?;
                s.flush()
            }
        };
    } else {
        let nome = if caminho == "/" { "index.html".to_string() } else { caminho.trim_start_matches('/').to_string() };
        if nome.contains("..") {
            ("404 Not Found", "text/plain", b"nao".to_vec())
        } else {
            match std::fs::read(ui.join(&nome)) {
                Ok(b) => {
                    let t = if nome.ends_with(".html") {
                        "text/html; charset=utf-8"
                    } else if nome.ends_with(".css") {
                        "text/css; charset=utf-8"
                    } else if nome.ends_with(".js") {
                        "text/javascript; charset=utf-8"
                    } else {
                        "application/octet-stream"
                    };
                    ("200 OK", t, b)
                }
                Err(_) => ("404 Not Found", "text/plain", b"nao".to_vec()),
            }
        }
    };
    write!(s, "HTTP/1.1 {codigo}\r\nContent-Type: {tipo}\r\nContent-Length: {}\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n", bytes.len())?;
    s.write_all(&bytes)?;
    s.flush()
}
