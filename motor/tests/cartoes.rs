//! Os cartões dos comandos (`cartoes-dos-comandos.md`) conferidos contra a ajuda do programa.

use std::process::Command;

fn tabela_do_arquivo() -> Vec<String> {
    let t = std::fs::read_to_string(concat!(env!("CARGO_MANIFEST_DIR"), "/cartoes-dos-comandos.md")).unwrap();
    t.lines().filter(|l| l.starts_with("| `")).map(String::from).collect()
}

#[test]
fn cartoes_iguais_a_ajuda() {
    let saida = Command::new(env!("CARGO_BIN_EXE_prospeccao")).args(["ajuda", "--tabela"]).output().unwrap();
    assert!(saida.status.success());
    let ajuda: Vec<String> = String::from_utf8(saida.stdout).unwrap().lines().filter(|l| l.starts_with("| `")).map(String::from).collect();
    let cartoes = tabela_do_arquivo();
    assert!(!ajuda.is_empty());
    for l in &ajuda {
        assert!(cartoes.contains(l), "comando na ajuda sem cartão igual: {l}");
    }
    for l in &cartoes {
        assert!(ajuda.contains(l), "cartão sem o comando igual na ajuda: {l}");
    }
}

#[test]
fn toda_classe_e_conhecida() {
    for l in tabela_do_arquivo() {
        let classe = l.trim_end_matches('|').trim().rsplit('|').next().unwrap().trim().to_string();
        assert!(["lê", "interno", "sai para terceiro", "apaga", "registra"].contains(&classe.as_str()), "classe «{classe}» em {l}");
    }
}

#[test]
fn comando_nao_liga_envio_direto() {
    let pasta = std::env::temp_dir().join(format!("prospeccao-teste-cartoes-{}", std::process::id()));
    let p = env!("CARGO_BIN_EXE_prospeccao");
    let rodar = |args: &[&str]| Command::new(p).arg("--dados").arg(&pasta).args(args).output().unwrap();
    assert!(rodar(&["campanhas", "criar", "--nome", "A", "--passos", "[{\"tipo\":\"mensagem\"}]"]).status.success());
    let r = rodar(&["itens", "ligar", "--item", "modo-envio:A"]);
    assert!(!r.status.success());
    assert!(String::from_utf8_lossy(&r.stderr).contains("só se liga pela pessoa, na tela"));
    assert!(rodar(&["itens", "desligar", "--item", "modo-envio:A"]).status.success());
    let _ = std::fs::remove_dir_all(&pasta);
}

/// Junção 8, passo 1: o comando imprime o mesmo cadastro que o motor diz (a casa única do texto), nos quatro.
#[test]
fn cadastro_pelo_comando_igual_ao_do_motor() {
    let p = env!("CARGO_BIN_EXE_prospeccao");
    for s in motor::cadastro::SERVICOS {
        for t in motor::cadastro::TIPOS_DE_CONTA {
            let r = Command::new(p).args(["agenda", "cadastro", "--servico", s, "--conta", t]).output().unwrap();
            assert!(r.status.success(), "{s} {t}");
            let saida = String::from_utf8(r.stdout).unwrap();
            assert_eq!(saida.trim_end(), motor::cadastro::cadastro_em_texto(s, t).unwrap(), "{s} {t}");
            let ia = motor::cadastro::cadastro_do_aplicativo(s, t).unwrap()["texto_para_a_ia"].as_str().unwrap().to_string();
            assert!(saida.contains(&ia), "{s} {t}: o texto para a IA do motor não está na saída");
        }
    }
    let r = Command::new(p).args(["agenda", "cadastro", "--servico", "outro", "--conta", "pessoal"]).output().unwrap();
    assert!(!r.status.success());
}
