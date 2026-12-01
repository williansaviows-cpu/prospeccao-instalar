//! Os oito atos que são só da pessoa (D52, D55), pelo programa de linha de comando: cada um é recusado
//! e o banco fica igual (fora a linha de registro da recusa); o que o comando continua podendo (ler,
//! montar fila, pedir mensagem, desligar) funciona. E as classes dos cartões conferidas pelo que o
//! comando faz: todo comando «lê» deixa o banco igual; «exportar» recusa gravar dentro de repositório.

use std::path::{Path, PathBuf};
use std::process::{Command, Output};

fn pasta(nome: &str) -> PathBuf {
    let p = std::env::temp_dir().join(format!("prospeccao-teste-{nome}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&p);
    p
}

fn rodar(dados: &Path, args: &[&str]) -> Output {
    Command::new(env!("CARGO_BIN_EXE_prospeccao")).arg("--dados").arg(dados).args(args).output().unwrap()
}

fn ok(dados: &Path, args: &[&str]) -> String {
    let o = rodar(dados, args);
    assert!(o.status.success(), "{args:?}: {}", String::from_utf8_lossy(&o.stderr));
    String::from_utf8_lossy(&o.stdout).to_string()
}

/// O banco inteiro, menos o registro (que ganha a linha da recusa) e o relógio da pausa.
fn retrato(dados: &Path, com_registro: bool) -> String {
    let c = rusqlite::Connection::open(dados.join("prospeccao.sqlite3")).unwrap();
    let mut tabelas: Vec<String> = c
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
        .unwrap()
        .query_map([], |r| r.get(0))
        .unwrap()
        .filter_map(|x| x.ok())
        .collect();
    if !com_registro {
        tabelas.retain(|t| t != "registro");
    }
    let mut out = String::new();
    for t in tabelas {
        let mut st = c.prepare(&format!("SELECT * FROM {t} ORDER BY 1")).unwrap();
        let n = st.column_count();
        let linhas: Vec<String> = st
            .query_map([], |r| {
                let mut v = Vec::new();
                for i in 0..n {
                    let x: rusqlite::types::Value = r.get(i)?;
                    v.push(format!("{x:?}"));
                }
                Ok(v.join(","))
            })
            .unwrap()
            .filter_map(|x| x.ok())
            .collect();
        out.push_str(&format!("{t}: {}\n", linhas.join(" ; ")));
    }
    out
}

fn recusado(dados: &Path, args: &[&str]) {
    let antes = retrato(dados, false);
    let o = rodar(dados, args);
    let erro = String::from_utf8_lossy(&o.stderr);
    assert!(!o.status.success(), "{args:?} foi aceito por comando");
    assert!(erro.contains("ato só da pessoa, na tela") || erro.contains("só se liga pela pessoa, na tela"), "{args:?}: recusa sem dizer por quê: {erro}");
    assert_eq!(antes, retrato(dados, false), "{args:?}: a recusa mudou o banco");
}

#[test]
fn oito_atos_da_pessoa_recusados_por_comando() {
    let d = pasta("atos");
    ok(&d, &["campanhas", "criar", "--nome", "A", "--passos", "[{\"tipo\":\"convite\"}]"]);
    ok(&d, &["contatos", "colar", "--texto", "https://www.linkedin-de-mentira.test/in/ana-ficticia/ https://www.linkedin-de-mentira.test/in/bruno-exemplo/ https://www.linkedin-de-mentira.test/in/carla-modelo/"]);
    ok(&d, &["campanhas", "incluir", "--campanha", "A", "--contato", "ana-ficticia"]);
    ok(&d, &["nunca-contatar", "incluir", "--perfil", "bruno-exemplo"]);
    ok(&d, &["parar-tudo"]);
    let pedida = ok(&d, &["mensagem", "pedir", "--para", "carla-modelo", "--texto", "Avulsa."]);
    assert!(pedida.contains("\"acao\""));
    let espera: serde_json::Value = serde_json::from_str(&ok(&d, &["esperando-ok"])).unwrap();
    let ficha = espera[0]["ficha"].as_str().unwrap().to_string();
    let acao = espera[0]["acao"].as_i64().unwrap().to_string();
    let fila: serde_json::Value = serde_json::from_str(&ok(&d, &["fila", "mostrar"])).unwrap();
    let imp = fila["impressao"].as_str().unwrap().to_string();
    // a campanha criada por comando nasce desligada (D55)
    let itens: serde_json::Value = serde_json::from_str(&ok(&d, &["itens", "listar"])).unwrap();
    assert!(itens.as_array().unwrap().iter().any(|i| i["id"] == "campanha:A" && i["ligado"] == false), "a campanha criada por comando nasceu ligada");

    // os oito atos
    recusado(&d, &["itens", "ligar", "--item", "modo-envio:A"]); // 1. ligar o envio direto
    recusado(&d, &["fila", "aprovar", "--impressao", &imp]); // 2. «ok» da fila
    recusado(&d, &["acao", "aprovar", "--acao", &acao, "--ficha", &ficha]); // 3. «ok» de mensagem avulsa
    recusado(&d, &["voltar"]); // 4. voltar depois de parada
    recusado(&d, &["soltar-tudo"]); // 5. soltar o «parar tudo»
    recusado(&d, &["itens", "ligar", "--item", "campanha:A"]); // 6. ligar campanha (nova)
    recusado(&d, &["nunca-contatar", "tirar", "--perfil", "bruno-exemplo"]); // 7. tirar da lista
    recusado(&d, &["config", "definir", "--campo", "erro-maximo", "--valor", "50"]); // 8. mudar o número de erro
    recusado(&d, &["taxa", "gravar", "--erros", "0", "--total", "16"]); // 9. gravar a taxa de erro da IA (junção 9)

    // o que o comando continua podendo: ler, montar fila, pedir mensagem e desligar
    ok(&d, &["campanhas", "listar"]);
    ok(&d, &["rotina", "montar-fila"]);
    ok(&d, &["mensagem", "pedir", "--campanha", "A", "--para", "ana-ficticia", "--texto", "Pedido do agente."]);
    ok(&d, &["itens", "desligar", "--item", "campanha:A"]);
    ok(&d, &["itens", "desligar", "--item", "modo-envio:A"]);
    // junção 14, passo 3 (oitavo acréscimo (am)): a rotina se desliga por comando; ligar de novo é recusado
    ok(&d, &["rotina", "desligar", "--nome", "enviar"]);
    ok(&d, &["itens", "desligar", "--item", "rotina:ler-respostas"]);
    recusado(&d, &["rotina", "ligar", "--nome", "enviar"]); // 10. ligar uma rotina
    recusado(&d, &["itens", "ligar", "--item", "rotina:ler-respostas"]);
    recusado(&d, &["rotina", "sozinha", "--nome", "montar-fila", "--ligada", "sim"]); // 11. a chave de rodar sozinha
    let _ = std::fs::remove_dir_all(&d);
}

#[test]
fn comando_que_le_nao_muda_nada() {
    let d = pasta("le");
    ok(&d, &["campanhas", "criar", "--nome", "A", "--passos", "[{\"tipo\":\"mensagem\"}]"]);
    ok(&d, &["contatos", "colar", "--texto", "https://www.linkedin-de-mentira.test/in/ana-ficticia/"]);
    ok(&d, &["campanhas", "incluir", "--campanha", "A", "--contato", "ana-ficticia"]);
    let tabela = ok(&d, &["ajuda", "--tabela"]);
    let mut conferidos = 0;
    for l in tabela.lines().filter(|l| l.starts_with("| `") && l.trim_end().ends_with("| lê |")) {
        let nome = l.split('`').nth(1).unwrap();
        let mut args: Vec<&str> = nome.split(' ').collect();
        match nome {
            "campanhas numeros" => args.extend(["--campanha", "A"]),
            "conversas mensagens" => args.extend(["--conversa", "nenhuma"]),
            "agenda cadastro" => args.extend(["--servico", "google", "--conta", "pessoal"]),
            _ => {}
        }
        let antes = retrato(&d, true);
        ok(&d, &args);
        assert_eq!(antes, retrato(&d, true), "«{nome}» é «lê» e mudou o banco");
        conferidos += 1;
    }
    assert!(conferidos >= 12, "só {conferidos} comandos «lê» conferidos");
    let _ = std::fs::remove_dir_all(&d);
}

#[test]
fn exportar_recusa_repositorio() {
    let d = pasta("exportar");
    ok(&d, &["campanhas", "criar", "--nome", "A", "--passos", "[{\"tipo\":\"mensagem\"}]"]);
    let dentro = Path::new(env!("CARGO_MANIFEST_DIR")).join("target").join(format!("exportacao-teste-{}.csv", std::process::id()));
    let o = rodar(&d, &["exportar", "--arquivo", dentro.to_str().unwrap()]);
    assert!(!o.status.success() && !dentro.exists(), "a exportação gravou dentro do repositório");
    let fora = d.join("planilha.csv");
    ok(&d, &["exportar", "--arquivo", fora.to_str().unwrap()]);
    assert!(fora.exists());
    let _ = std::fs::remove_dir_all(&d);
}

/// Junção 10, passo 9 (D91): pôr uma IA em uso por comando é recusado (o «ia configurar» por arquivo) com a frase que diz
/// que escolher a IA é ato da pessoa na tela e que por comando só dá para desligar; o banco fica igual, fora a linha da
/// recusa no registro; a IA por arquivo não se liga ao abrir. Desligar por comando é aceito, e o registro diz quem desligou.
#[test]
fn ia_por_comando_so_desliga() {
    let d = pasta("ia");
    ok(&d, &["campanhas", "listar"]);
    let arq = d.join("ia.json");
    std::fs::write(&arq, r#"{"comando": ["/bin/echo", "Tudo certo."], "forma": "texto", "entrada": "stdin"}"#).unwrap();
    let antes = retrato(&d, false);
    let o = rodar(&d, &["ia", "configurar", "--arquivo", arq.to_str().unwrap()]);
    let erro = String::from_utf8_lossy(&o.stderr);
    assert!(!o.status.success(), "«ia configurar» foi aceito por comando");
    assert!(erro.contains("ato da pessoa, na tela") && erro.contains("Por comando só dá para desligar"), "a recusa sem dizer por quê: {erro}");
    assert_eq!(antes, retrato(&d, false), "a recusa mudou o banco");
    let c = rusqlite::Connection::open(d.join("prospeccao.sqlite3")).unwrap();
    let recusas: i64 = c.query_row("SELECT COUNT(*) FROM registro WHERE tipo = 'recusa' AND detalhe LIKE '%configurar a IA por arquivo%'", [], |r| r.get(0)).unwrap();
    assert_eq!(recusas, 1, "a recusa não ficou no registro");
    // uma IA escolhida (na tela; aqui, posta direto no banco pela montagem do teste) e o desligar por comando
    c.execute("INSERT INTO config (chave, valor) VALUES ('ia-forma-ativa', '{\"forma\":\"comando\"}')", []).unwrap();
    drop(c);
    let saida = ok(&d, &["ia", "desligar"]);
    assert!(saida.contains("\"ativa\": null"), "o desligar: {saida}");
    let c = rusqlite::Connection::open(d.join("prospeccao.sqlite3")).unwrap();
    let resta: i64 = c.query_row("SELECT COUNT(*) FROM config WHERE chave IN ('ia-forma-ativa', 'ia')", [], |r| r.get(0)).unwrap();
    let quem: String = c.query_row("SELECT detalhe FROM registro WHERE tipo = 'ia-desativada' ORDER BY rowid DESC LIMIT 1", [], |r| r.get(0)).unwrap();
    assert!(resta == 0 && quem.contains("Comando"), "depois de desligar: {resta} configuração(ões) de IA; registro «{quem}»");
    let _ = std::fs::remove_dir_all(&d);
}
