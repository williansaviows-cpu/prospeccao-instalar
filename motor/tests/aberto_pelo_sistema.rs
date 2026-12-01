//! Ordem prospeccao-aplicativo-instalado-no-mac@1, passo 4: o que funciona pelo terminal funciona também com o
//! aplicativo aberto pelo sistema (dois cliques). Aberto assim, o aplicativo recebe só o caminho curto do sistema
//! (`/usr/bin:/bin:/usr/sbin:/sbin`), e o motor tem de achar os programas nos lugares em que os instaladores os põem.
//! O teste reproduz esse ambiente neste processo (caminho curto e uma pasta do usuário de mentira) e confere a agenda
//! por comando (que antes só levava o caminho herdado) e a procura do programa da IA (que já somava os lugares).
//! Um teste só, porque muda o ambiente do processo.

use motor::motor::{Chamador, Motor};
use motor::tempo::RelogioSistema;
use serde_json::json;
use std::path::{Path, PathBuf};
use std::sync::Arc;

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

fn pasta(nome: &str) -> PathBuf {
    let p = std::env::temp_dir().join(format!("prospeccao-teste-{nome}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&p);
    std::fs::create_dir_all(&p).unwrap();
    p
}

/// Um programa de mentira, executável, na pasta dada.
#[cfg(unix)]
fn programa_de_mentira(pasta: &Path, nome: &str, corpo: &str) {
    use std::os::unix::fs::PermissionsExt;
    std::fs::create_dir_all(pasta).unwrap();
    let p = pasta.join(nome);
    std::fs::write(&p, format!("#!/bin/sh\n{corpo}\n")).unwrap();
    std::fs::set_permissions(&p, std::fs::Permissions::from_mode(0o755)).unwrap();
}

#[cfg(unix)]
#[test]
fn aberto_pelo_sistema_acha_os_programas_nos_lugares_conhecidos() {
    // o ambiente de um aplicativo aberto pelo sistema: o caminho curto e a pasta do usuário
    let casa = pasta("casa-do-usuario");
    std::env::set_var("PATH", "/usr/bin:/bin:/usr/sbin:/sbin");
    std::env::set_var("HOME", &casa);
    // a agenda por comando: o programa está em ~/.local/bin, fora do caminho curto
    programa_de_mentira(&casa.join(".local/bin"), "agenda-de-mentira", r#"/bin/cat >/dev/null; echo '{"ocupado": []}'"#);
    // o programa do Claude (de mentira) onde o instalador oficial o põe
    programa_de_mentira(&casa.join(".local/bin"), "claude", "echo 1");

    let dados = pasta("dados-do-aplicativo");
    let m = Motor::abrir(dados.clone(), Arc::new(RelogioSistema), Box::new(Nenhum), None, None).unwrap();

    // a IA: já somava os lugares conhecidos (e continua somando)
    let achou = m.localizar_programa_da_forma("claude").unwrap();
    assert_eq!(achou.as_deref(), Some(casa.join(".local/bin/claude").as_path()), "o programa do Claude em ~/.local/bin");

    // a agenda por comando
    let ligada = m.ligar_agenda_com("comando", "", &json!({"comando": ["agenda-de-mentira"]}), Chamador::Tela).unwrap();
    let id = ligada["id"].as_i64().unwrap();
    let r = m.testar_agenda(id);
    #[cfg(feature = "mutantes")]
    {
        // o defeito plantado M-OS-01 (a agenda por comando volta a levar só o caminho herdado) tem de derrubar a conferência
        motor::mutante::ligar(Some("M-OS-01"));
        let com_defeito = m.testar_agenda(id);
        motor::mutante::ligar(None);
        assert!(com_defeito.is_err(), "com o defeito plantado a agenda por comando devia falhar: {com_defeito:?}");
    }
    let r = r.unwrap_or_else(|e| panic!("a agenda por comando não achou o programa em ~/.local/bin: {e}"));
    assert_eq!(r["forma"], "comando");
    assert_eq!(r["ocupados"], 0);
}
