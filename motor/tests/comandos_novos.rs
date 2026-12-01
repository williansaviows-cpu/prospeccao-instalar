//! Junção 11, passo 7 (segundo acréscimo (y)): o que a pessoa monta pela tela também se monta por comando, pela mesma
//! função do motor. Cada comando novo roda pelo programa de comando (outro processo) sobre uma pasta de dados temporária,
//! e o que ele gravou se lê de volta pela função que a tela usa para mostrar (a mesma biblioteca, aberta aqui). As recusas
//! são as do motor, as mesmas da tela. Os atos que são só da pessoa continuam recusados.

use motor::motor::{Chamador, Motor};
use motor::tempo::RelogioSistema;
use serde_json::{json, Value};
use std::path::{Path, PathBuf};
use std::process::{Command, Output};
use std::sync::Arc;

fn pasta(nome: &str) -> PathBuf {
    let p = std::env::temp_dir().join(format!("prospeccao-teste-{nome}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&p);
    std::fs::create_dir_all(&p).unwrap();
    p
}

fn rodar(d: &Path, args: &[&str]) -> Output {
    Command::new(env!("CARGO_BIN_EXE_prospeccao")).arg("--dados").arg(d).args(args).output().unwrap()
}

fn ok(d: &Path, args: &[&str]) -> String {
    let o = rodar(d, args);
    assert!(o.status.success(), "{args:?}: {}", String::from_utf8_lossy(&o.stderr));
    String::from_utf8_lossy(&o.stdout).to_string()
}

fn recusa(d: &Path, args: &[&str]) -> String {
    let o = rodar(d, args);
    assert!(!o.status.success(), "{args:?} foi aceito");
    String::from_utf8_lossy(&o.stderr).trim().trim_start_matches("erro: ").to_string()
}

struct Nenhum;
impl motor::acesso::Acesso for Nenhum {
    fn tipo(&self) -> &'static str {
        "nenhum"
    }
    fn ler_busca_aberta(&self) -> motor::acesso::RA<Vec<motor::acesso::ResultadoBusca>> {
        Err(motor::acesso::Falha::Recusa("sem acesso".into()))
    }
    fn ler_perfil(&self, _: &str) -> motor::acesso::RA<motor::acesso::Perfil> {
        Err(motor::acesso::Falha::Recusa("sem acesso".into()))
    }
    fn enviar_convite(&self, _: &str, _: Option<&str>) -> motor::acesso::RA<motor::acesso::Recibo> {
        Err(motor::acesso::Falha::Recusa("sem acesso".into()))
    }
    fn enviar_mensagem(&self, _: &motor::acesso::Destino, _: &str, _: Option<&motor::acesso::Anexo>) -> motor::acesso::RA<motor::acesso::Recibo> {
        Err(motor::acesso::Falha::Recusa("sem acesso".into()))
    }
    fn ler_lista_conversas(&self) -> motor::acesso::RA<Vec<motor::acesso::ItemConversa>> {
        Err(motor::acesso::Falha::Recusa("sem acesso".into()))
    }
    fn abrir_conversa(&self, _: &str) -> motor::acesso::RA<Vec<motor::acesso::MensagemLida>> {
        Err(motor::acesso::Falha::Recusa("sem acesso".into()))
    }
    fn ler_convites_pendentes(&self) -> motor::acesso::RA<Vec<String>> {
        Err(motor::acesso::Falha::Recusa("sem acesso".into()))
    }
}

/// A biblioteca aberta como a tela a abre (sem acesso e sem IA), sobre a mesma pasta.
fn tela(d: &Path) -> Motor {
    Motor::abrir(d.to_path_buf(), Arc::new(RelogioSistema), Box::new(Nenhum), None, None).unwrap()
}

#[test]
fn o_que_a_pessoa_monta_tambem_por_comando() {
    let d = pasta("comandos-novos");
    ok(&d, &["contatos", "colar", "--texto", "https://www.linkedin.com/in/contato-de-teste-1/ https://www.linkedin.com/in/contato-de-teste-2/"]);
    ok(&d, &["campanhas", "criar", "--nome", "Ensaio", "--passos", r#"[{"tipo":"convite"},{"tipo":"mensagem","texto":"Olá."}]"#]);
    // C1: como você se apresenta
    ok(&d, &["sobre", "definir", "--texto", "Sou de um escritório fictício de ensaio."]);
    assert_eq!(tela(&d).apresentacao().unwrap(), "Sou de um escritório fictício de ensaio.");
    // C19: editar e apagar uma regra de texto livre
    ok(&d, &["regras", "criar", "--texto", "Nunca cite preço."]);
    let id = tela(&d).listar_regras().unwrap()[0]["id"].as_i64().unwrap().to_string();
    ok(&d, &["regras", "editar", "--id", &id, "--texto", "Nunca cite preço nem prazo."]);
    assert!(tela(&d).listar_regras().unwrap().iter().any(|r| r["texto"] == "Nunca cite preço nem prazo."));
    ok(&d, &["regras", "apagar", "--id", &id]);
    assert!(tela(&d).listar_regras().unwrap().is_empty());
    // C29: deixar de ter contato de teste (indicado pela tela)
    {
        let m = tela(&d);
        let c = m.contato_id("contato-de-teste-2").unwrap();
        m.indicar_contato_de_teste(c, Chamador::Tela).unwrap();
    }
    ok(&d, &["teste", "tirar"]);
    assert!(tela(&d).contato_de_teste().unwrap().is_none());
    // C31: a regra aprendida (desfazer sem regra anterior: a mesma recusa do motor que a tela mostra)
    let r31 = recusa(&d, &["regras-aprendidas", "desfazer", "--campo", "perfil.nome"]);
    assert_eq!(r31, tela(&d).desfazer_regra("perfil.nome", Chamador::Tela).unwrap_err().0);
    // C44: uma agenda ligada pela tela, desligada e apagada por comando
    let ag = tela(&d).ligar_agenda("link", "", "https://agenda.exemplo.invalid/pessoa-de-teste", Chamador::Tela).unwrap();
    let ag_id = ag["id"].as_i64().unwrap().to_string();
    ok(&d, &["agenda", "chave", "--id", &ag_id, "--ligada", "nao"]);
    assert!(tela(&d).listar_agendas().unwrap().iter().any(|x| x["id"].as_i64().map(|i| i.to_string()) == Some(ag_id.clone()) && x["ligada"] == false));
    ok(&d, &["agenda", "apagar", "--id", &ag_id]);
    assert!(tela(&d).listar_agendas().unwrap().is_empty());
    // C46-C51: a regra dos horários; o fim antes do início, a mesma recusa
    ok(&d, &["agenda", "regra", "--regra", r#"{"dias":["ter","qui"],"inicio":"09:00","fim":"12:00","duracao_minutos":30,"dias_a_frente":10,"antecedencia_horas":24}"#]);
    let rg = tela(&d).regra_de_horarios().unwrap();
    assert!(rg["dias"] == json!(["ter", "qui"]) && rg["inicio"] == "09:00" && rg["fim"] == "12:00" && rg["duracao_minutos"] == 30 && rg["dias_a_frente"] == 10 && rg["antecedencia_horas"] == 24, "a regra lida: {rg}");
    let invertida = json!({"inicio": "12:00", "fim": "09:00"});
    let r46 = recusa(&d, &["agenda", "regra", "--regra", &invertida.to_string()]);
    assert_eq!(r46, tela(&d).definir_regra_de_horarios(&invertida, Chamador::Tela).unwrap_err().0);
    // C52: o prazo do horário guardado; fora da faixa, a mesma recusa
    ok(&d, &["agenda", "prazo-guardado", "--horas", "24"]);
    assert_eq!(tela(&d).prazo_do_horario_guardado().unwrap(), 24);
    assert_eq!(recusa(&d, &["agenda", "prazo-guardado", "--horas", "0"]), tela(&d).definir_prazo_do_horario_guardado(0, Chamador::Tela).unwrap_err().0);
    // C53: a campanha automática pede a IA em uso; sem ela, a mesma recusa
    assert_eq!(recusa(&d, &["campanhas", "automatica", "--descricao", "Escritórios fictícios."]), tela(&d).criar_campanha_automatica("Escritórios fictícios.", "", "", Chamador::Tela).unwrap_err().0);
    // C55-C58, C60, C61, C62: os campos da campanha (a escolha do convite sumido da campanha fica só na tela, como a da
    // instalação: abaixo, em atos_so_da_pessoa_continuam_recusados)
    for (campo, valor) in [("objetivo", "Marcar uma conversa fictícia."), ("quem", "Escritório fictício."), ("tom", "Cordial."), ("regras", "Nunca cite preço."),
                           ("acoes_por_tipo", r#"{"recusa": "agradecer e encerrar"}"#), ("reuniao", r#"{"forma": "link", "link": "https://agenda.exemplo.invalid/ensaio"}"#),
                           ("sem_aceite", r#"{"escolha": "sair", "dias": 21}"#)] {
        ok(&d, &["campanhas", "editar", "--campanha", "Ensaio", "--campo", campo, "--valor", valor]);
    }
    let m = tela(&d);
    let c = m.campanha_id("Ensaio").unwrap();
    let lida = m.campanha(c).unwrap();
    let bf = m.briefing(c).unwrap();
    assert!(bf["objetivo"] == "Marcar uma conversa fictícia." && bf["quem"] == "Escritório fictício." && bf["tom"] == "Cordial." && bf["regras"] == "Nunca cite preço.", "o briefing lido: {bf}");
    assert!(lida["acoes_por_tipo"]["recusa"].to_string().contains("agradecer e encerrar") && lida["reuniao"]["forma"] == "link" && lida["sem_aceite"]["escolha"] == "sair", "a campanha lida: {lida}");
    drop(m);
    // a espera negativa nos passos: a mesma recusa
    let passos_ruins = r#"[{"tipo":"convite","dias":-2}]"#;
    let r59 = recusa(&d, &["campanhas", "editar", "--campanha", "Ensaio", "--campo", "passos", "--valor", passos_ruins]);
    assert_eq!(r59, tela(&d).editar_campanha(c, "passos", &serde_json::from_str::<Value>(passos_ruins).unwrap(), Chamador::Tela).unwrap_err().0);
    // C65: a regra só desta campanha
    ok(&d, &["campanhas", "regra", "--campanha", "Ensaio", "--regra", r#"{"dias":["seg"],"inicio":"14:00","fim":"18:00"}"#]);
    assert!(tela(&d).regra_de_horarios_da_campanha(c).unwrap()["dias"] == json!(["seg"]));
    // C66 e o compromisso da instalação (junção 11, passo 6): o título, o texto e a duração
    ok(&d, &["agenda", "compromisso", "--titulo", "Conversa de ensaio", "--texto", "Pauta de ensaio", "--duracao", "45"]);
    ok(&d, &["campanhas", "compromisso", "--campanha", "Ensaio", "--titulo", "Mapeamento de ensaio", "--duracao", "60"]);
    let kg = tela(&d).compromisso_da_instalacao().unwrap();
    let kc = tela(&d).compromisso_da_campanha(c).unwrap();
    assert!(kg["titulo"] == "Conversa de ensaio" && kg["texto"] == "Pauta de ensaio" && tela(&d).regra_de_horarios().unwrap()["duracao_minutos"] == 45, "o da instalação: {kg}");
    assert!(kc["titulo"] == "Mapeamento de ensaio" && kc["texto"] == "Pauta de ensaio" && kc["duracao_minutos"] == 60, "o da campanha: {kc}");
    // C67: tirar da campanha e pôr de volta
    ok(&d, &["campanhas", "incluir", "--campanha", "Ensaio", "--contato", "contato-de-teste-1"]);
    ok(&d, &["campanhas", "marcar", "--campanha", "Ensaio", "--contato", "contato-de-teste-1", "--dentro", "nao"]);
    let fora = tela(&d).pessoas_da_campanha(c).unwrap();
    assert!(fora.iter().any(|x| x["chave"] == "contato-de-teste-1" && x["dentro"] == false), "depois de tirar: {fora:?}");
    ok(&d, &["campanhas", "marcar", "--campanha", "Ensaio", "--contato", "contato-de-teste-1", "--dentro", "sim", "--escolha", "retomar"]);
    assert!(tela(&d).pessoas_da_campanha(c).unwrap().iter().any(|x| x["chave"] == "contato-de-teste-1" && x["dentro"] == true));
    // C73: tirar um anexo
    let arq = d.join("catalogo-ficticio.pdf");
    std::fs::write(&arq, b"%PDF-1.4 ficticio").unwrap();
    ok(&d, &["anexos", "disponibilizar", "--arquivo", arq.to_str().unwrap()]);
    ok(&d, &["anexos", "tirar", "--nome", "catalogo-ficticio.pdf"]);
    assert!(tela(&d).listar_anexos().unwrap().is_empty());
    // C75: trocar o tipo de uma resposta que não existe: a mesma recusa
    assert_eq!(recusa(&d, &["resposta", "trocar-tipo", "--acao", "999", "--tipo", "recusa"]), tela(&d).trocar_tipo_de_resposta(999, "recusa", None, Chamador::Tela).unwrap_err().0);
    let _ = std::fs::remove_dir_all(&d);
}

/// Os atos só da pessoa continuam sem comando ou recusados: aprovar e indicar a regra aprendida não existem por comando;
/// a escolha do convite sumido da instalação e as sete escolhas do sistema seguem recusadas por comando; ligar a campanha
/// não é campo de «campanhas editar».
#[test]
fn atos_so_da_pessoa_continuam_recusados() {
    let d = pasta("atos-continuam");
    ok(&d, &["campanhas", "criar", "--nome", "Ensaio", "--passos", r#"[{"tipo":"visitar"}]"#]);
    for args in [&["regras-aprendidas", "aprovar", "--campo", "perfil.nome"][..], &["regras-aprendidas", "indicar", "--campo", "perfil.nome"][..]] {
        let r = recusa(&d, args);
        assert!(r.contains("não existe"), "{args:?}: {r}");
    }
    let r = recusa(&d, &["campanhas", "editar", "--campanha", "Ensaio", "--campo", "ligada", "--valor", "true"]);
    assert!(r.contains("não existe"), "ligar por «campanhas editar»: {r}");
    let m = tela(&d);
    assert!(m.definir_opcao_convite_sumido("esperar-o-prazo", Chamador::Comando).is_err());
    let c = m.campanha_id("Ensaio").unwrap();
    assert!(m.definir_convite_sumido_da_campanha(c, "esperar-o-prazo", Chamador::Comando).is_err());
    let _ = std::fs::remove_dir_all(&d);
}

/// Junção 12, passo 1 (D93): pelo programa de comando, campanha em envio direto não muda (os comandos que mudam a
/// própria campanha recusados com a frase, nada muda); `campanhas aprovacao` a passa para o modo com aprovação; depois
/// o mesmo comando muda. Incluir pessoa continua aceito (D93 (a)). A tela muda como antes (D93 (e)).
#[test]
fn campanha_em_envio_direto_nao_muda_por_comando() {
    let d = pasta("d93");
    ok(&d, &["contatos", "colar", "--texto", "https://www.linkedin.com/in/contato-de-teste-1/ https://www.linkedin.com/in/contato-de-teste-2/"]);
    ok(&d, &["campanhas", "criar", "--nome", "Direta", "--passos", r#"[{"tipo":"mensagem","texto":"Olá."}]"#]);
    let c = {
        let m = tela(&d);
        let c = m.campanha_id("Direta").unwrap();
        m.definir_campo("erro-maximo", "10").unwrap();
        m.gravar_taxa(0, 16, Chamador::Tela).unwrap();
        m.ligar_envio_direto(c, Chamador::Tela).unwrap();
        c
    };
    let antes = format!("{} {}", tela(&d).campanha(c).unwrap(), tela(&d).briefing(c).unwrap());
    let frase = motor::campanhas::recusa_envio_direto("Direta");
    for args in [
        vec!["campanhas", "editar", "--campanha", "Direta", "--campo", "tom", "--valor", "Outro tom."],
        vec!["campanhas", "editar", "--campanha", "Direta", "--campo", "passos", "--valor", r#"[{"tipo":"mensagem","texto":"Texto do agente."}]"#],
        vec!["campanhas", "editar", "--campanha", "Direta", "--campo", "nome", "--valor", "Outro nome"],
        vec!["campanhas", "regra", "--campanha", "Direta", "--regra", r#"{"inicio":"10:00"}"#],
        vec!["campanhas", "compromisso", "--campanha", "Direta", "--titulo", "Outro título"],
    ] {
        assert_eq!(recusa(&d, &args), frase, "{args:?}");
    }
    assert_eq!(format!("{} {}", tela(&d).campanha(c).unwrap(), tela(&d).briefing(c).unwrap()), antes, "a recusa mudou a campanha");
    // incluir pessoa fica como está (D93 (a))
    assert!(ok(&d, &["campanhas", "incluir", "--campanha", "Direta", "--contato", "contato-de-teste-1"]).contains("true"));
    // a tela muda como antes (D93 (e))
    tela(&d).editar_campanha(c, "tom", &json!("Tom da tela."), Chamador::Tela).unwrap();
    assert_eq!(tela(&d).briefing(c).unwrap()["tom"], "Tom da tela.");
    // passar para o modo com aprovação por comando (D93 (d)); depois, o comando muda (D93 (f))
    assert!(ok(&d, &["campanhas", "aprovacao", "--campanha", "Direta"]).contains("aprovacao"));
    assert_eq!(tela(&d).modo(c).unwrap(), "aprovacao");
    ok(&d, &["campanhas", "editar", "--campanha", "Direta", "--campo", "tom", "--valor", "Tom do comando."]);
    assert_eq!(tela(&d).briefing(c).unwrap()["tom"], "Tom do comando.");
    // ligar o envio direto de novo continua só da pessoa, na tela
    recusa(&d, &["itens", "ligar", "--item", "modo-envio:Direta"]);
    assert_eq!(tela(&d).modo(c).unwrap(), "aprovacao");
}

/// Junção 12, passo 7 (terceiro acréscimo (ac)): desligar as rotinas que rodam sozinhas, por comando, pela mesma função do
/// motor que a tela chama; ligar continua só da pessoa, na tela (recusado por comando, nada muda).
#[test]
fn desligar_as_rotinas_sozinhas_por_comando() {
    let d = pasta("rotinas-sozinhas");
    {
        let m = tela(&d);
        for r in ["montar-fila", "ler-respostas", "enviar"] {
            m.definir_rotina_sozinha(r, true, Chamador::Tela).unwrap();
        }
        assert!(m.rotina_roda_sozinha("enviar").unwrap());
    }
    ok(&d, &["rotina", "sozinha", "--nome", "enviar", "--ligada", "nao"]);
    let m = tela(&d);
    assert!(!m.rotina_roda_sozinha("enviar").unwrap(), "o comando não desligou «enviar»");
    assert!(m.rotina_roda_sozinha("montar-fila").unwrap() && m.rotina_roda_sozinha("ler-respostas").unwrap(), "o comando desligou outra rotina");
    drop(m);
    let r = recusa(&d, &["rotina", "sozinha", "--nome", "enviar", "--ligada", "sim"]);
    assert!(r.contains("ato só da pessoa, na tela"), "a recusa: {r}");
    assert!(!tela(&d).rotina_roda_sozinha("enviar").unwrap(), "o comando ligou «enviar»");
}

/// Junção 15, passo 2 (C72-10; segundo acréscimo (y)): o contato e a campanha, que a tela edita, apaga, arquiva e
/// duplica, também por comando, pela mesma função; e o exportar para uma pasta, que guarda a pasta como a tela guarda.
#[test]
fn j15_contato_campanha_e_pasta_por_comando() {
    let d = pasta("comandos-j15");
    ok(&d, &["contatos", "colar", "--texto", "https://www.linkedin.com/in/contato-de-teste-1/ https://www.linkedin.com/in/contato-de-teste-2/ https://www.linkedin.com/in/contato-de-teste-3/"]);
    let email = ["pessoa", "loja.exemplo.test"].join("@");
    ok(&d, &["contatos", "editar", "--contato", "contato-de-teste-1", "--nome", "Nome Novo", "--cargo", "Cargo Novo", "--empresa", "Empresa Nova", "--email", &email]);
    let c1 = tela(&d).listar_contatos().unwrap().into_iter().find(|c| c["chave"] == "contato-de-teste-1").unwrap();
    assert!(c1["nome"] == "Nome Novo" && c1["cargo"] == "Cargo Novo" && c1["empresa"] == "Empresa Nova" && c1["email"] == email.as_str(), "o contato lido: {c1}");
    // tudo ou nada, como na tela: com o e-mail recusado, o nome não muda (a mesma recusa do motor)
    let r = recusa(&d, &["contatos", "editar", "--contato", "contato-de-teste-1", "--nome", "Outro Nome", "--email", "sem-arroba"]);
    let k1 = tela(&d).contato_id("contato-de-teste-1").unwrap();
    assert_eq!(r, tela(&d).editar_contato(k1, &json!({"nome": "Outro Nome", "email": "sem-arroba"})).unwrap_err().0);
    assert_eq!(tela(&d).listar_contatos().unwrap().into_iter().find(|c| c["chave"] == "contato-de-teste-1").unwrap()["nome"], "Nome Novo");
    ok(&d, &["contatos", "arquivar", "--contato", "contato-de-teste-2", "--arquivar", "sim"]);
    assert!(tela(&d).listar_contatos().unwrap().iter().any(|c| c["chave"] == "contato-de-teste-2" && !c["arquivado_em"].is_null()));
    ok(&d, &["contatos", "apagar", "--contato", "contato-de-teste-3"]);
    assert!(!tela(&d).listar_contatos().unwrap().iter().any(|c| c["chave"] == "contato-de-teste-3"));
    // a campanha: duplicar, apagar a cópia (nunca agiu) e arquivar
    ok(&d, &["campanhas", "criar", "--nome", "Original J15", "--passos", r#"[{"tipo":"convite"},{"tipo":"mensagem","texto":"Olá."}]"#]);
    ok(&d, &["campanhas", "duplicar", "--campanha", "Original J15"]);
    let nomes = |d: &Path| tela(d).listar_campanhas().unwrap().iter().map(|c| c["nome"].as_str().unwrap().to_string()).collect::<Vec<_>>();
    assert!(nomes(&d).contains(&"Original J15 (cópia)".to_string()), "as campanhas: {:?}", nomes(&d));
    ok(&d, &["campanhas", "apagar", "--campanha", "Original J15 (cópia)"]);
    assert!(!nomes(&d).contains(&"Original J15 (cópia)".to_string()));
    ok(&d, &["campanhas", "arquivar", "--campanha", "Original J15", "--arquivar", "sim"]);
    assert!(tela(&d).listar_campanhas().unwrap().iter().any(|c| c["nome"] == "Original J15" && !c["arquivada_em"].is_null() && c["ligada"] == false));
    // o exportar para uma pasta: grava um arquivo novo nela e guarda a pasta, que a tela mostra
    let destino = std::env::temp_dir().join(format!("prospeccao-teste-exportar-j15-{}", std::process::id()));
    std::fs::create_dir_all(&destino).unwrap();
    let saida = ok(&d, &["exportar", "--pasta", destino.to_str().unwrap()]);
    let arquivo: Value = serde_json::from_str(&saida).unwrap();
    assert!(Path::new(arquivo["arquivo"].as_str().unwrap()).is_file(), "a saída: {saida}");
    assert_eq!(tela(&d).pasta_de_exportar().unwrap(), Some(destino));
}
