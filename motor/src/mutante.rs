//! Mutantes: defeitos de propósito, um por identificador, para provar que cada caso de aceitação cai
//! quando a regra que ele protege é quebrada. Só existem no programa de ensaio (característica
//! «mutantes»); no programa de uso, `ativo` é sempre falso e o compilador some com o desvio.

#[cfg(feature = "mutantes")]
static ATIVO: std::sync::Mutex<Option<String>> = std::sync::Mutex::new(None);

/// Liga um mutante (ou nenhum, com `None`). Só no programa de ensaio.
#[cfg(feature = "mutantes")]
pub fn ligar(id: Option<&str>) {
    *ATIVO.lock().unwrap() = id.map(|s| s.to_string());
}

/// O mutante `id` está ligado?
#[inline]
pub fn ativo(_id: &str) -> bool {
    #[cfg(feature = "mutantes")]
    {
        return ATIVO.lock().unwrap().as_deref() == Some(_id);
    }
    #[cfg(not(feature = "mutantes"))]
    {
        false
    }
}

/// O mutante ligado agora (para o ensaio passar ao programa de comando que ele roda; C28-01).
pub fn qual() -> Option<String> {
    #[cfg(feature = "mutantes")]
    {
        return ATIVO.lock().unwrap().clone();
    }
    #[cfg(not(feature = "mutantes"))]
    {
        None
    }
}
