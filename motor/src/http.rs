//! Cliente HTTP mínimo, só para endereço da própria máquina (127.0.0.1 ou localhost). É o que o acesso
//! de ensaio usa para falar com o LinkedIn de mentira: recusar qualquer outro endereço garante, por
//! programa, que o ensaio nunca toca o LinkedIn de verdade.

use crate::erro::{Erro, R};
use std::io::{Read, Write};
use std::net::TcpStream;
use std::time::Duration;

pub struct Resposta {
    pub status: u16,
    pub cabecalhos: Vec<(String, String)>,
    pub corpo: String,
}

impl Resposta {
    pub fn cabecalho(&self, nome: &str) -> Option<&str> {
        self.cabecalhos.iter().find(|(k, _)| k.eq_ignore_ascii_case(nome)).map(|(_, v)| v.as_str())
    }
}

/// `base` como «http://127.0.0.1:8770». Só endereço local.
pub fn local(base: &str) -> R<String> {
    let resto = base.trim().trim_end_matches('/');
    let resto = resto.strip_prefix("http://").ok_or_else(|| Erro(format!("endereço «{base}»: só http local")))?;
    let host = resto.rsplit_once(':').map(|(h, _)| h).unwrap_or(resto);
    if host != "127.0.0.1" && host != "localhost" {
        return Err(Erro(format!("endereço «{base}»: o acesso de ensaio só fala com a própria máquina")));
    }
    Ok(resto.to_string())
}

pub fn pedir(metodo: &str, base: &str, caminho: &str, corpo: Option<&str>) -> R<Resposta> {
    pedir_com(metodo, base, caminho, corpo, &[])
}

/// O mesmo pedido com cabeçalhos a mais (junção 5: a agenda de ensaio pede `Authorization`). Só endereço local.
pub fn pedir_com(metodo: &str, base: &str, caminho: &str, corpo: Option<&str>, extra: &[(String, String)]) -> R<Resposta> {
    let alvo = local(base)?;
    let mut s = TcpStream::connect(&alvo).map_err(|e| Erro(format!("sem conexão com {alvo}: {e}")))?;
    s.set_read_timeout(Some(Duration::from_secs(60))).ok();
    s.set_write_timeout(Some(Duration::from_secs(60))).ok();
    let corpo = corpo.unwrap_or("");
    // o tipo do corpo: JSON, salvo quando o pedido traz o seu (acréscimo: a renovação do acesso da agenda vai em formulário)
    let tipo = if extra.iter().any(|(k, _)| k.eq_ignore_ascii_case("content-type")) { "" } else { "Content-Type: application/json; charset=utf-8\r\n" };
    let pedido = format!(
        "{metodo} {caminho} HTTP/1.1\r\nHost: {alvo}\r\nConnection: close\r\n{tipo}{}Content-Length: {}\r\n\r\n",
        extra.iter().map(|(k, v)| format!("{k}: {v}\r\n")).collect::<String>(),
        corpo.as_bytes().len()
    );
    s.write_all(pedido.as_bytes())?;
    s.write_all(corpo.as_bytes())?;
    let mut bruto = Vec::new();
    s.read_to_end(&mut bruto)?;
    let fim = bruto
        .windows(4)
        .position(|w| w == b"\r\n\r\n")
        .ok_or_else(|| Erro("resposta HTTP sem cabeçalho".into()))?;
    let cab = String::from_utf8_lossy(&bruto[..fim]).to_string();
    let corpo = String::from_utf8_lossy(&bruto[fim + 4..]).to_string();
    let mut linhas = cab.split("\r\n");
    let primeira = linhas.next().unwrap_or("");
    let status: u16 = primeira
        .split_whitespace()
        .nth(1)
        .and_then(|x| x.parse().ok())
        .ok_or_else(|| Erro(format!("status HTTP ilegível: {primeira}")))?;
    let cabecalhos = linhas
        .filter_map(|l| l.split_once(':').map(|(k, v)| (k.trim().to_string(), v.trim().to_string())))
        .collect();
    Ok(Resposta { status, cabecalhos, corpo })
}

#[cfg(test)]
mod testes {
    #[test]
    fn so_endereco_local() {
        assert!(super::local("http://127.0.0.1:8770").is_ok());
        assert!(super::local("http://localhost:1").is_ok());
        assert!(super::local("https://www.exemplo.test").is_err());
        assert!(super::local("http://10.0.0.1:80").is_err());
    }
}
