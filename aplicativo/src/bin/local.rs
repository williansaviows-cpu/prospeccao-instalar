//! Modo local: serve a MESMA tela (`ui/`) e os MESMOS pedidos do aplicativo num navegador, só em
//! 127.0.0.1, com o banco DE VERDADE (a pasta de dados do usuário, a mesma do aplicativo e do programa do
//! motor; ou `PROSPECCAO_DADOS`) e o relógio da máquina. Não há relógio de ensaio nem LinkedIn de mentira.
//!
//! Acesso ao LinkedIn: sem a opção `--com-acesso`, NENHUM, e a tela não deixa ligar (toda operação no
//! LinkedIn recusa, então nada sai, mesmo que alguém dê o «ok» da fila). Com `--com-acesso`, a chave
//! «Acesso ao LinkedIn» aparece na tela como no aplicativo: nasce desligada e só a pessoa a liga, pela tela;
//! ligada, o acesso é a extensão do Chrome. A IA abre desligada, salvo `PROSPECCAO_LOCAL_IA=1` (ler o
//! segredo dela pode pedir o desbloqueio do cofre do sistema na tela da pessoa); a pessoa pode ligá-la pela tela.
//!
//! Uso: servir-local [porta] [--com-acesso]   (imprime «pronto http://127.0.0.1:<porta>»; Ctrl+C encerra)

use motor::banco;
use motor::segredo::CofreDoSistema;
use motor::tempo::RelogioSistema;
use motor::Motor;
use prospeccao_aplicativo::encaixes_de_uso;
use prospeccao_aplicativo::servidor;
use prospeccao_aplicativo::tela::{iniciar, AcessoDesligado};
use std::io::Write;
use std::path::PathBuf;
use std::sync::Arc;

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let com_acesso = args.iter().any(|a| a == "--com-acesso");
    if let Some(x) = args.iter().find(|a| a.starts_with("--") && a.as_str() != "--com-acesso") {
        eprintln!("opção desconhecida: {x} (a única opção é --com-acesso)");
        std::process::exit(2);
    }
    let porta: u16 = args.iter().find(|a| !a.starts_with("--")).and_then(|p| p.parse().ok()).unwrap_or(0);
    let ui = std::env::var("PROSPECCAO_UI").map(PathBuf::from).unwrap_or_else(|_| PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("ui"));
    let com_ia = std::env::var("PROSPECCAO_LOCAL_IA").map(|v| v == "1").unwrap_or(false);
    let abrir = move || -> motor::R<Motor> {
        let dados = banco::pasta_padrao()?;
        eprintln!("banco: {}", dados.join("prospeccao.sqlite3").display());
        let cofre = CofreDoSistema::da_pasta(&dados);
        Motor::abrir(dados, Arc::new(RelogioSistema), Box::new(AcessoDesligado), None, Some(Box::new(cofre)))
    };
    let tx = iniciar(abrir, None, encaixes_de_uso(com_acesso, com_ia));
    let (l, p) = servidor::escutar(porta).expect("a porta local não abriu");
    println!("pronto http://127.0.0.1:{p}");
    println!(
        "acesso ao LinkedIn: {}; IA: {}",
        if com_acesso { "desligado; a pessoa pode ligar pela tela (a extensão do Chrome)" } else { "nenhum, e a tela não deixa ligar (nada sai)" },
        if com_ia { "a guardada pela tela (ou a da instalação)" } else { "desligada; a pessoa pode ligar pela tela" }
    );
    let _ = std::io::stdout().flush();
    servidor::servir(l, p, tx, ui);
}
