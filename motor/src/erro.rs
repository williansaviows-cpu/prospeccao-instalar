//! Erro único do motor: uma frase que diz o que houve, em português.

#[derive(Debug, Clone, PartialEq)]
pub struct Erro(pub String);

pub type R<T> = Result<T, Erro>;

impl std::fmt::Display for Erro {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(&self.0)
    }
}

impl std::error::Error for Erro {}

impl From<rusqlite::Error> for Erro {
    fn from(e: rusqlite::Error) -> Self {
        Erro(format!("banco: {e}"))
    }
}

impl From<std::io::Error> for Erro {
    fn from(e: std::io::Error) -> Self {
        Erro(format!("arquivo: {e}"))
    }
}

impl From<serde_json::Error> for Erro {
    fn from(e: serde_json::Error) -> Self {
        Erro(format!("json: {e}"))
    }
}

impl From<String> for Erro {
    fn from(e: String) -> Self {
        Erro(e)
    }
}

impl From<&str> for Erro {
    fn from(e: &str) -> Self {
        Erro(e.to_string())
    }
}

pub fn erro<T>(s: impl Into<String>) -> R<T> {
    Err(Erro(s.into()))
}
