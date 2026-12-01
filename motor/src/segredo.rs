//! Guarda de segredo (encaixe). Nenhuma chave ou senha fica em arquivo em claro (item 55): fora do
//! ecossistema do dono, o segredo vai ao cofre do sistema operacional (as Chaves do Mac, o cofre de
//! credenciais do Windows). O banco guarda só o NOME do segredo, nunca o valor. A porta única do cofre
//! do ecossistema do dono é outra implementação deste encaixe, que fica para a parte que a liga.

use crate::erro::{Erro, R};
use std::path::Path;

/// O nome do serviço no cofre do sistema que a pasta padrão usa (e que toda pasta usava até a junção 17).
pub const SERVICO_DA_PASTA_PADRAO: &str = "prospeccao";

/// O nome do serviço no cofre do sistema para a pasta de dados `pasta`, com a pasta padrão do usuário
/// (`banco::pasta_do_usuario`).
pub fn servico_da_pasta(pasta: &Path) -> String {
    match crate::banco::pasta_do_usuario() {
        Ok(padrao) => servico_da_pasta_com_padrao(pasta, &padrao),
        Err(_) => servico_da_pasta_com_padrao(pasta, Path::new("")),
    }
}

/// O nome do serviço no cofre do sistema para `pasta`, dada a pasta padrão `padrao` (o teste passa a sua). Décimo
/// acréscimo à nota do gerente à D89, (au): duas pastas de dados no mesmo usuário da máquina não dividem a mesma
/// entrada. A pasta padrão fica com «prospeccao», o nome de sempre, e continua achando o que já guardou; qualquer
/// outra pasta ganha «prospeccao-» e os 16 primeiros algarismos da soma SHA-256 do caminho inteiro dela (o caminho
/// não vai ao cofre por extenso). A mesma pasta escrita de outro jeito («…/./prospeccao», um atalho) é a mesma: o
/// caminho se compara resolvido, quando a pasta existe.
pub fn servico_da_pasta_com_padrao(pasta: &Path, padrao: &Path) -> String {
    if crate::mutante::ativo("M-J17-01") {
        return SERVICO_DA_PASTA_PADRAO.to_string(); // mutante: o nome fixo de antes, para toda pasta
    }
    let resolvida = |p: &Path| -> std::path::PathBuf {
        let abs = if p.is_absolute() { p.to_path_buf() } else { std::env::current_dir().map(|d| d.join(p)).unwrap_or_else(|_| p.to_path_buf()) };
        std::fs::canonicalize(&abs).unwrap_or(abs)
    };
    let p = resolvida(pasta);
    // (mutante M-J17-04: a pasta padrão também ganha o nome novo e perde o que já guardou)
    if !padrao.as_os_str().is_empty() && p == resolvida(padrao) && !crate::mutante::ativo("M-J17-04") {
        return SERVICO_DA_PASTA_PADRAO.to_string();
    }
    let soma = crate::sha256::hex(p.to_string_lossy().as_bytes());
    format!("{SERVICO_DA_PASTA_PADRAO}-{}", &soma[..16])
}

pub trait GuardaSegredo {
    fn gravar(&self, nome: &str, valor: &str) -> R<()>;
    fn ler(&self, nome: &str) -> R<String>;
    fn apagar(&self, nome: &str) -> R<()>;
    fn tipo(&self) -> &'static str;
}

/// Cofre do sistema operacional. `servico` separa as pastas de dados (`servico_da_pasta`; a padrão é «prospeccao»).
pub struct CofreDoSistema {
    pub servico: String,
}

impl CofreDoSistema {
    pub fn novo(servico: &str) -> Self {
        CofreDoSistema { servico: servico.to_string() }
    }
    /// O cofre do sistema da pasta de dados `pasta` (`servico_da_pasta`): os três pontos que abrem o cofre (o
    /// aplicativo de janela, o modo local e o programa de comando) usam este.
    pub fn da_pasta(pasta: &Path) -> Self {
        CofreDoSistema::novo(&servico_da_pasta(pasta))
    }
    fn entrada(&self, nome: &str) -> R<keyring::Entry> {
        keyring::Entry::new(&self.servico, nome).map_err(|e| Erro(format!("cofre do sistema: {e}")))
    }
}

impl GuardaSegredo for CofreDoSistema {
    fn gravar(&self, nome: &str, valor: &str) -> R<()> {
        self.entrada(nome)?.set_password(valor).map_err(|e| Erro(format!("cofre do sistema: {e}")))
    }
    fn ler(&self, nome: &str) -> R<String> {
        self.entrada(nome)?.get_password().map_err(|e| Erro(format!("cofre do sistema: {e}")))
    }
    fn apagar(&self, nome: &str) -> R<()> {
        self.entrada(nome)?.delete_credential().map_err(|e| Erro(format!("cofre do sistema: {e}")))
    }
    fn tipo(&self) -> &'static str {
        "cofre-do-sistema"
    }
}
