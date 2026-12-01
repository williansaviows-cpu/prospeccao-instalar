//! Junção 11, passo 3 (segundo acréscimo (w)): desligar a IA por comando vale também para o aplicativo que está aberto,
//! sem fechar e abrir. A biblioteca aberta em dois lugares sobre a mesma pasta de dados temporária: a do «aplicativo»
//! (aqui, no próprio teste, com uma IA de mentira que conta os pedidos) e o programa de comando, noutro processo, que
//! desliga a IA (`prospeccao ia desligar`). Depois do desligar, nenhum pedido de escrever sai da abertura do aplicativo,
//! e ela diz que a IA está desligada. Controle: antes do desligar, o mesmo pedido chega à IA.

use motor::acesso::{Acesso, Anexo, Destino, Falha, ItemConversa, MensagemLida, Perfil, Recibo, ResultadoBusca, RA};
use motor::ia::{Ia, Pedido, Resposta, Tipo};
use motor::motor::Motor;
use motor::tempo::RelogioSistema;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Arc;

struct Nenhum;
impl Acesso for Nenhum {
    fn tipo(&self) -> &'static str {
        "nenhum"
    }
    fn ler_busca_aberta(&self) -> RA<Vec<ResultadoBusca>> {
        Err(Falha::Recusa("sem acesso no teste".into()))
    }
    fn ler_perfil(&self, _: &str) -> RA<Perfil> {
        Err(Falha::Recusa("sem acesso no teste".into()))
    }
    fn enviar_convite(&self, _: &str, _: Option<&str>) -> RA<Recibo> {
        Err(Falha::Recusa("sem acesso no teste".into()))
    }
    fn enviar_mensagem(&self, _: &Destino, _: &str, _: Option<&Anexo>) -> RA<Recibo> {
        Err(Falha::Recusa("sem acesso no teste".into()))
    }
    fn ler_lista_conversas(&self) -> RA<Vec<ItemConversa>> {
        Err(Falha::Recusa("sem acesso no teste".into()))
    }
    fn abrir_conversa(&self, _: &str) -> RA<Vec<MensagemLida>> {
        Err(Falha::Recusa("sem acesso no teste".into()))
    }
    fn ler_convites_pendentes(&self) -> RA<Vec<String>> {
        Err(Falha::Recusa("sem acesso no teste".into()))
    }
}

/// A IA de mentira do aplicativo: conta os pedidos e responde um texto fixo.
struct Contadora(Arc<AtomicUsize>);
impl Ia for Contadora {
    fn pedir(&self, _: &Pedido) -> motor::erro::R<Resposta> {
        self.0.fetch_add(1, Ordering::SeqCst);
        Ok(Resposta::Texto { texto: "Olá, texto de ensaio.".into(), anexo: None })
    }
    fn identidade(&self) -> String {
        "ia-de-mentira-contadora".into()
    }
}

fn pasta(nome: &str) -> PathBuf {
    let p = std::env::temp_dir().join(format!("prospeccao-teste-{nome}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&p);
    std::fs::create_dir_all(&p).unwrap();
    p
}

fn comando(dados: &Path, args: &[&str]) -> std::process::Output {
    Command::new(env!("CARGO_BIN_EXE_prospeccao")).arg("--dados").arg(dados).args(args).output().unwrap()
}

#[test]
fn desligar_por_comando_vale_para_o_aplicativo_aberto() {
    let d = pasta("ia-desligada");
    let pedidos = Arc::new(AtomicUsize::new(0));
    let app = Motor::abrir(d.clone(), Arc::new(RelogioSistema), Box::new(Nenhum), Some(Box::new(Contadora(pedidos.clone()))), None).unwrap();
    // a forma escolhida na tela fica no banco (o programa de comando só desliga a que está guardada)
    app.definir("ia-forma-ativa", r#"{"forma":"comando"}"#).unwrap();
    app.importar_colados("https://www.linkedin.com/in/contato-de-teste-1/").unwrap();
    let contato: i64 = app.db.query_row("SELECT id FROM contatos LIMIT 1", [], |r| r.get(0)).unwrap();
    // controle: antes do desligar, o pedido de escrever chega à IA do aplicativo
    let _ = app.escrever(None, contato, Tipo::Escrever, "mensagem", vec![]);
    let antes = pedidos.load(Ordering::SeqCst);
    assert!(antes >= 1, "o controle: antes do desligar, o pedido não chegou à IA ({antes})");
    // o programa de comando, noutro processo, sobre a mesma pasta
    let o = comando(&d, &["ia", "desligar"]);
    assert!(o.status.success(), "«ia desligar»: {}", String::from_utf8_lossy(&o.stderr));
    // o aplicativo, sem fechar e abrir: nenhum pedido sai, e ele diz que a IA está desligada
    let r = app.escrever(None, contato, Tipo::Escrever, "mensagem", vec![]);
    let depois = pedidos.load(Ordering::SeqCst);
    assert_eq!(depois, antes, "depois do «ia desligar» por comando, {} pedido(s) de escrever saíram do aplicativo aberto (o resultado: {:?})", depois - antes, r.as_ref().map(|_| "escreveu").map_err(|x| x.0.clone()));
    assert!(app.ia_em_uso().is_none(), "o aplicativo aberto ainda diz que a IA está em uso");
    assert!(r.is_err(), "o pedido de escrever não foi recusado");
    let _ = std::fs::remove_dir_all(&d);
}
