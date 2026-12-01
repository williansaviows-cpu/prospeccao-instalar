//! Uma cópia só do aplicativo por pasta de dados (ordem prospeccao-aplicativo-instalado-no-mac@1, passo 3).
//!
//! Duas cópias trabalhando no mesmo banco rodariam as rotinas duas vezes. Quem abre primeiro toma uma trava no arquivo
//! `aplicativo.trava` da pasta de dados (a trava de arquivo do próprio sistema, que some sozinha quando o programa
//! termina, de qualquer jeito) e escuta numa porta só do próprio computador, cujo número grava em `aplicativo.porta`
//! (arquivo à parte: no Windows a trava de arquivo impede outro programa de ler o arquivo travado). Quem abre depois
//! não toma a trava: manda «frente» à porta da primeira, para a janela dela vir para a frente, e sai. Sem dependência
//! nova: só a biblioteca padrão. Cada pasta de dados tem a sua trava, e duas pastas diferentes abrem as duas.

use std::fs::{File, OpenOptions, TryLockError};
use std::io::{Read, Write};
use std::net::{Ipv4Addr, SocketAddr, TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::time::Duration;

pub const NOME_DA_TRAVA: &str = "aplicativo.trava";
pub const NOME_DA_PORTA: &str = "aplicativo.porta";
const PEDIDO_DE_FRENTE: &[u8] = b"frente\n";

/// Defeitos plantados do ensaio: só no programa de ensaio (compilação de depuração), nunca no de uso.
fn mutante(id: &str) -> bool {
    cfg!(debug_assertions) && std::env::var("PROSPECCAO_MUTANTE_APP").map(|v| v == id).unwrap_or(false)
}

/// Quem abriu primeiro: segura a trava e escuta os pedidos das outras cópias.
pub struct PrimeiraCopia {
    trava: File,
    ouvinte: TcpListener,
}

pub enum Entrada {
    Primeira(PrimeiraCopia),
    /// Já havia outra cópia nesta pasta de dados. `avisou`: o pedido de «frente» chegou à janela dela.
    Segunda { avisou: bool },
}

/// Toma a trava da pasta de dados, ou avisa a cópia que já a tem. Erro: não deu para criar a pasta ou o arquivo.
pub fn tomar(pasta: &Path) -> std::io::Result<Entrada> {
    std::fs::create_dir_all(pasta)?;
    let trava_em = if mutante("M-UC-02") { std::env::temp_dir().join("prospeccao-uma-copia-fixa.trava") } else { pasta.join(NOME_DA_TRAVA) };
    let trava = OpenOptions::new().read(true).write(true).create(true).truncate(false).open(&trava_em)?;
    if mutante("M-UC-04") {
        // defeito plantado: a trava é a existência de um arquivo, que ninguém tira quando o programa termina
        let marca = pasta.join("aplicativo.marca");
        if marca.exists() {
            return Ok(Entrada::Segunda { avisou: avisar(pasta) });
        }
        std::fs::write(&marca, b"1")?;
    } else if !mutante("M-UC-01") {
        match trava.try_lock() {
            Ok(()) => {}
            Err(TryLockError::WouldBlock) => return Ok(Entrada::Segunda { avisou: avisar(pasta) }),
            Err(TryLockError::Error(e)) => return Err(e),
        }
    }
    let ouvinte = TcpListener::bind((Ipv4Addr::LOCALHOST, 0))?;
    std::fs::write(pasta.join(NOME_DA_PORTA), ouvinte.local_addr()?.port().to_string())?;
    Ok(Entrada::Primeira(PrimeiraCopia { trava, ouvinte }))
}

/// Pede à primeira cópia que traga a janela para a frente. `true`: o pedido foi entregue.
fn avisar(pasta: &Path) -> bool {
    if mutante("M-UC-03") {
        return false;
    }
    let Some(porta) = std::fs::read_to_string(pasta.join(NOME_DA_PORTA)).ok().and_then(|t| t.trim().parse::<u16>().ok()) else {
        return false;
    };
    let alvo = SocketAddr::from((Ipv4Addr::LOCALHOST, porta));
    match TcpStream::connect_timeout(&alvo, Duration::from_secs(1)) {
        Ok(mut s) => s.write_all(PEDIDO_DE_FRENTE).and_then(|_| s.flush()).is_ok(),
        Err(_) => false,
    }
}

impl PrimeiraCopia {
    /// Começa a escutar: a cada pedido de «frente» de outra cópia, chama `ao_pedir_frente`. A trava fica com a escuta, até o
    /// programa terminar.
    pub fn escutar(self, ao_pedir_frente: impl Fn() + Send + 'static) {
        let PrimeiraCopia { trava, ouvinte } = self;
        std::thread::spawn(move || {
            let _trava = trava;
            for s in ouvinte.incoming().flatten() {
                let mut s = s;
                let _ = s.set_read_timeout(Some(Duration::from_secs(1)));
                let mut buf = [0u8; 16];
                let n = s.read(&mut buf).unwrap_or(0);
                if buf[..n].starts_with(b"frente") {
                    ao_pedir_frente();
                }
            }
        });
    }
}

/// Onde fica a trava de uma pasta de dados (para o teste e para a conferência).
pub fn arquivo_da_trava(pasta: &Path) -> PathBuf {
    pasta.join(NOME_DA_TRAVA)
}
