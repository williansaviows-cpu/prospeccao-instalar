//! Cada rotina do motor tem uma definição só em automacoes/<identificador>/, e a definição aponta um
//! comando que existe.

use std::path::Path;

#[test]
fn uma_definicao_por_rotina() {
    let base = Path::new(env!("CARGO_MANIFEST_DIR")).join("..").join("automacoes");
    for r in motor::motor::ROTINAS {
        let pasta = base.join(r);
        let cartao: serde_json::Value = serde_json::from_str(&std::fs::read_to_string(pasta.join("cartao.json")).unwrap()).unwrap();
        assert_eq!(cartao["identificador"], r);
        for campo in ["o_que_faz", "o_que_dispara", "tipo_de_maquina", "ao_disparar", "ao_falhar", "por_onde_liga_desliga", "padrao", "menor_alcance_do_desligar", "teste"] {
            assert!(cartao[campo].is_string(), "{r}: falta {campo}");
        }
        let fonte: serde_json::Value = serde_json::from_str(&std::fs::read_to_string(pasta.join("fonte.json")).unwrap()).unwrap();
        let args: Vec<String> = fonte["argumentos"].as_array().unwrap().iter().map(|x| x.as_str().unwrap().to_string()).collect();
        assert!(motor::comandos::achar(&args).map(|(c, _)| c.nome == format!("rotina {r}")).unwrap_or(false), "{r}: a fonte não aponta o comando da rotina");
        assert!(pasta.join("teste.md").exists());
    }
    // nenhuma definição sobrando, nem duas para a mesma rotina
    let mut achadas = 0;
    for x in std::fs::read_dir(&base).unwrap().flatten() {
        if x.path().join("cartao.json").exists() {
            achadas += 1;
        }
    }
    assert_eq!(achadas, motor::motor::ROTINAS.len());
}
