//! Ponte de ensaio (só com a característica «ensaio»): serve a MESMA tela (`ui/`) e os MESMOS pedidos do
//! aplicativo por HTTP, só em 127.0.0.1, para o teste que percorre as telas num navegador sem janela.
//! O motor abre numa pasta de dados de ensaio (`PROSPECCAO_DADOS`, fora de repositório), com o relógio de
//! ensaio e o acesso de ensaio ao LinkedIn de mentira (`PROSPECCAO_MENTIRA_TELAS` e
//! `PROSPECCAO_MENTIRA_CONTROLE`). Os pedidos «ensaio.*» (relógio e rotinas) existem só aqui: no
//! aplicativo as rotinas são da parte 7.
//!
//! Uso: ponte-de-ensaio <porta>   (imprime «pronto http://127.0.0.1:<porta>» quando aceita pedidos)

use ligacao::{AcessoExtensao, Canal};
use motor::acesso::{Acesso, AcessoEnsaio, Anexo, ConversaAberta, Destino, ItemConversa, MensagemLida, Perfil, PessoaLida, Recibo, ResultadoBusca, RA};
use motor::tempo::{self, Relogio, RelogioFixo};
use motor::{Chamador, Motor};
use prospeccao_aplicativo::servidor;
use prospeccao_aplicativo::tela::{iniciar, AcessoDesligado, Encaixes, Extra};
use serde_json::{json, Value};
use std::io::{Read, Write};
use std::net::TcpStream;
use std::path::PathBuf;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

// ------------------------------------------------------------------ a ligação de ensaio
/// O canal de ensaio até a «extensão»: responde por um roteiro que o ensaio troca (`ensaio.ligacao`) e conta
/// cada pedido. Nunca fala com a extensão de verdade nem com o Chrome de ninguém.
struct CanalDeEnsaio {
    roteiro: Arc<Mutex<Value>>,
    pedidos: Arc<AtomicUsize>,
    ops: Arc<Mutex<Vec<String>>>,
}

impl Canal for CanalDeEnsaio {
    fn nome(&self) -> &'static str {
        "ensaio"
    }
    fn pedir(&self, op: &str, args: Value, _prazo: Duration) -> Result<Value, String> {
        self.pedidos.fetch_add(1, Ordering::SeqCst);
        self.ops.lock().unwrap().push(op.to_string());
        let r = self.roteiro.lock().unwrap().clone();
        match op {
            "esta_respondendo" => match r["extensao"].as_str().unwrap_or("responde") {
                "responde" => Ok(json!({"respondendo": true, "versao": "0.13.0"})),
                "sem-chrome" => Err("a ponte da extensão não está aberta (o Chrome com a extensão está aberto?)".into()),
                // a extensão lenta: só responde depois do prazo que a pergunta deu (até 25 s), e então não respondeu
                "lenta" => {
                    std::thread::sleep(_prazo.min(Duration::from_secs(25)));
                    Err(format!("{} (prazo de {} s vencido)", ligacao::NAO_RESPONDEU, _prazo.as_secs()))
                }
                _ => Err(format!("{} (prazo de ensaio vencido)", ligacao::NAO_RESPONDEU)),
            },
            "tipo" => match r["extensao"].as_str().unwrap_or("responde") {
                "responde" => Ok(json!("extensao")),
                "sem-chrome" => Err("a ponte da extensão não está aberta (o Chrome com a extensão está aberto?)".into()),
                _ => Err(format!("{} (prazo de ensaio vencido)", ligacao::NAO_RESPONDEU)),
            },
            "ler_busca_sales" => match r["sales"].as_str().unwrap_or("sem-aba") {
                "lista" => Ok(json!({"total": r["itens"].as_array().map(|a| a.len()).unwrap_or(0), "itens": r["itens"].clone()})),
                "escondida" => Ok(json!({"falha": "busca_sales_escondida", "motivo": "o item 3 não se preencheu em 4 s (2 de 25 itens preenchidos); nada foi devolvido"})),
                _ => Ok(json!({"falha": "recusa", "motivo": "nenhuma aba com a busca de pessoas do Sales Navigator aberta"})),
            },
            "perfil_comum_do_lead" => {
                let lead = args["lead"].as_str().unwrap_or("");
                let item = r["itens"].as_array().and_then(|a| a.iter().find(|x| x["lead_url"].as_str() == Some(lead)).cloned());
                Ok(json!({"perfil_url": item.and_then(|x| x["perfil_url"].as_str().map(String::from))}))
            }
            "ler_busca_aberta" => Ok(json!({"falha": "recusa", "motivo": "nenhuma aba com a busca de pessoas aberta"})),
            _ => Ok(json!({"falha": "rede", "motivo": format!("operação desconhecida: {op}")})),
        }
    }
}

/// O acesso do ensaio quando a pessoa liga a chave: o LinkedIn de mentira (o acesso de ensaio do motor) para
/// tudo, e a ligação de ensaio para a busca do Sales Navigator (que a mentira não serve pela extensão). Cada
/// pedido que chega aqui é contado: com a chave desligada, a tela nunca põe este acesso no motor.
struct AcessoDoEnsaio {
    mentira: AcessoEnsaio,
    ligacao: AcessoExtensao,
    pedidos: Arc<AtomicUsize>,
    /// uma ligação nova com o mesmo canal de ensaio, para a pergunta com prazo próprio
    canal_novo: Box<dyn Fn() -> CanalDeEnsaio + Send + Sync>,
    /// o controle do LinkedIn de mentira, para a conta entrada (junção 7: perguntada ao ligar o acesso)
    controle: String,
}

impl AcessoDoEnsaio {
    fn conta(&self) {
        self.pedidos.fetch_add(1, Ordering::SeqCst);
    }
}

impl Acesso for AcessoDoEnsaio {
    fn tipo(&self) -> &'static str {
        "extensao"
    }
    fn ler_busca_aberta(&self) -> RA<Vec<ResultadoBusca>> {
        self.conta();
        self.mentira.ler_busca_aberta()
    }
    fn ler_perfil(&self, c: &str) -> RA<Perfil> {
        self.conta();
        self.mentira.ler_perfil(c)
    }
    fn enviar_convite(&self, c: &str, n: Option<&str>) -> RA<Recibo> {
        self.conta();
        self.mentira.enviar_convite(c, n)
    }
    fn enviar_mensagem(&self, d: &Destino, t: &str, a: Option<&Anexo>) -> RA<Recibo> {
        self.conta();
        self.mentira.enviar_mensagem(d, t, a)
    }
    fn ler_lista_conversas(&self) -> RA<Vec<ItemConversa>> {
        self.conta();
        self.mentira.ler_lista_conversas()
    }
    fn abrir_conversa(&self, c: &str) -> RA<Vec<MensagemLida>> {
        self.conta();
        self.mentira.abrir_conversa(c)
    }
    fn ler_convites_pendentes(&self) -> RA<Vec<String>> {
        self.conta();
        self.mentira.ler_convites_pendentes()
    }
    fn abrir_conversa_conferida(&self, c: &str, p: Option<&str>) -> RA<ConversaAberta> {
        self.conta();
        self.mentira.abrir_conversa_conferida(c, p)
    }
    fn perfil_da_conversa(&self, c: &str) -> RA<Option<String>> {
        self.conta();
        self.mentira.perfil_da_conversa(c)
    }
    fn enviar_mensagem_conferida(&self, d: &Destino, p: &str, t: &str, a: Option<&Anexo>) -> RA<Recibo> {
        self.conta();
        self.mentira.enviar_mensagem_conferida(d, p, t, a)
    }
    fn id_interno_do_perfil(&self, c: &str) -> RA<Option<String>> {
        self.conta();
        self.mentira.id_interno_do_perfil(c)
    }
    fn lista_sem_identificador(&self) -> bool {
        self.mentira.lista_sem_identificador()
    }
    fn escolher_primeira_mensagem(&self, c: Option<&str>) -> RA<()> {
        self.conta();
        self.mentira.escolher_primeira_mensagem(c)
    }
    fn limite_da_nota(&self) -> RA<Option<u32>> {
        self.conta();
        self.mentira.limite_da_nota()
    }
    fn convite_aceito(&self, c: &str) -> RA<Option<bool>> {
        self.conta();
        self.mentira.convite_aceito(c)
    }
    fn convite_aceito_com(&self, c: &str, d: Option<&str>, n: Option<&str>) -> RA<Option<bool>> {
        self.conta();
        self.mentira.convite_aceito_com(c, d, n)
    }
    fn retirar_convite(&self, c: &str) -> RA<Recibo> {
        self.conta();
        self.mentira.retirar_convite(c)
    }
    fn buscar_pessoas(&self, t: &str) -> RA<Vec<PessoaLida>> {
        // a busca de pessoas pelos termos (D80, item 5: a campanha criada automaticamente), pela página da mentira
        self.conta();
        self.mentira.buscar_pessoas(t)
    }
    fn conta_ligada(&self) -> RA<Option<String>> {
        // a conta entrada no LinkedIn de mentira, pela rota de controle dele (como o acesso de ensaio do motor)
        self.conta();
        let v = ler_controle(&self.controle, "/conta").map_err(motor::acesso::Falha::Rede)?;
        Ok(v["conta"]["id"].as_str().map(String::from))
    }
    fn ler_pessoas_abertas(&self) -> RA<Vec<PessoaLida>> {
        self.conta();
        self.ligacao.ler_pessoas_abertas()
    }
    fn esta_respondendo(&self) -> RA<Value> {
        // a pergunta com nome próprio vai à ligação de ensaio (que responde pelo roteiro), nunca à extensão de verdade
        self.ligacao.esta_respondendo()
    }
    fn esta_respondendo_em(&self, prazo: Duration) -> RA<Value> {
        // a mesma pergunta com o prazo que o motor dá (o prazo curto do botão), levado ao canal de ensaio
        let mut l = AcessoExtensao::com(Box::new((self.canal_novo)()));
        l.prazo = prazo;
        l.esta_respondendo()
    }
    // o conserto pela IA (itens 86 e 87): as regras, o retrato do pedaço da página e o teste do campo, no LinkedIn de mentira
    fn usar_regras(&self, regras: &Value) -> RA<()> {
        self.mentira.usar_regras(regras)
    }
    fn retrato_para_achar(&self, campo: &str, alvo: &str) -> RA<String> {
        self.conta();
        self.mentira.retrato_para_achar(campo, alvo)
    }
    fn testar_regra(&self, campo: &str, alvo: &str, regra: &str) -> RA<Value> {
        self.conta();
        self.mentira.testar_regra(campo, alvo, regra)
    }
}


/// O cofre de ensaio: guarda o segredo da agenda em memória, no lugar do cofre do sistema operacional (o ensaio
/// nunca toca o cofre de ninguém). Nada vai a disco.
#[derive(Clone, Default)]
struct CofreDeEnsaio(Arc<Mutex<std::collections::HashMap<String, String>>>);

impl motor::segredo::GuardaSegredo for CofreDeEnsaio {
    fn gravar(&self, nome: &str, valor: &str) -> motor::R<()> {
        self.0.lock().unwrap().insert(nome.to_string(), valor.to_string());
        Ok(())
    }
    fn ler(&self, nome: &str) -> motor::R<String> {
        self.0.lock().unwrap().get(nome).cloned().ok_or_else(|| motor::erro::Erro(format!("não há {nome} no cofre de ensaio")))
    }
    fn apagar(&self, nome: &str) -> motor::R<()> {
        self.0.lock().unwrap().remove(nome);
        Ok(())
    }
    fn tipo(&self) -> &'static str {
        "cofre-de-ensaio"
    }
}

/// Lê uma rota de controle do LinkedIn de mentira (GET), como JSON.
fn ler_controle(base: &str, caminho: &str) -> Result<Value, String> {
    let sem = base.trim_start_matches("http://");
    let host = sem.split('/').next().unwrap_or(sem);
    let mut s = TcpStream::connect(host).map_err(|e| e.to_string())?;
    write!(s, "GET {caminho} HTTP/1.1\r\nHost: {host}\r\nConnection: close\r\n\r\n").map_err(|e| e.to_string())?;
    let mut r = String::new();
    let _ = s.read_to_string(&mut r);
    let corpo = r.split_once("\r\n\r\n").map(|x| x.1).unwrap_or("");
    serde_json::from_str(corpo).map_err(|e| e.to_string())
}

fn controle(base: &str, caminho: &str, corpo: &Value) -> Result<(), String> {
    let url = format!("{base}{caminho}");
    let sem = url.trim_start_matches("http://");
    let (host, resto) = sem.split_once('/').unwrap_or((sem, ""));
    let mut s = TcpStream::connect(host).map_err(|e| e.to_string())?;
    let b = corpo.to_string();
    write!(s, "POST /{resto} HTTP/1.1\r\nHost: {host}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{b}", b.len()).map_err(|e| e.to_string())?;
    let mut r = String::new();
    let _ = s.read_to_string(&mut r);
    if r.starts_with("HTTP/1.1 2") || r.starts_with("HTTP/1.0 2") {
        Ok(())
    } else {
        Err(r.lines().next().unwrap_or("").to_string())
    }
}

fn main() {
    let porta: u16 = std::env::args().nth(1).and_then(|p| p.parse().ok()).unwrap_or(0);
    let dados = PathBuf::from(std::env::var("PROSPECCAO_DADOS").expect("PROSPECCAO_DADOS"));
    let telas = std::env::var("PROSPECCAO_MENTIRA_TELAS").expect("PROSPECCAO_MENTIRA_TELAS");
    let ctl = std::env::var("PROSPECCAO_MENTIRA_CONTROLE").expect("PROSPECCAO_MENTIRA_CONTROLE");
    let ia_cfg = std::env::var("PROSPECCAO_IA_ENSAIO").ok();
    let ui = std::env::var("PROSPECCAO_UI").map(PathBuf::from).unwrap_or_else(|_| PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("ui"));
    // segunda-feira, 10h, horário de Brasília: dentro do horário padrão do motor
    let relogio = Arc::new(RelogioFixo::novo(tempo::ler("2026-11-23T10:00:00-03:00").unwrap()));
    // junção 18 (décimo primeiro acréscimo à nota do gerente à D89, (bb)): a hora do relógio da ponte fica também num
    // arquivo da pasta de dados de ensaio, gravada a cada mudança, e o programa de comando chamado sobre a mesma pasta usa
    // essa hora (`motor::tempo::relogio_da_pasta`): os dois andam no mesmo relógio, e o resultado não depende da hora do dia
    let arquivo_do_relogio = dados.join(tempo::ARQUIVO_DO_RELOGIO_DE_ENSAIO);
    let gravar_relogio = move |h: &motor::tempo::Hora| {
        // defeito plantado da tela M-T49: a ponte não deixa a hora para o programa de comando (o ensaio de antes)
        if std::env::var("PROSPECCAO_MUTANTE_TELA").map(|v| v == "M-T49").unwrap_or(false) {
            return;
        }
        if let Some(p) = arquivo_do_relogio.parent() {
            let _ = std::fs::create_dir_all(p);
        }
        let _ = std::fs::write(&arquivo_do_relogio, tempo::iso(h));
    };
    gravar_relogio(&relogio.agora());
    let r2 = relogio.clone();
    let telas2 = telas.clone();
    // o motor abre sem acesso e sem IA, como o aplicativo: a tela liga um e outro
    let cofre = CofreDeEnsaio::default();
    // as formas de IA de partida (junção 7): o motor só procura os programas na pasta dos programas de mentira do
    // ensaio (`PROSPECCAO_IA_PROGRAMAS`) ou, sem ela, numa pasta vazia dentro dos dados de ensaio: o programa de verdade
    // do Claude ou do Codex nunca é achado nem rodado aqui. Com `PROSPECCAO_IA_ENSAIO`, a IA de mentira entra como o
    // comando digitado (a forma «Outra IA, por um comando»), conferida pelo teste inofensivo e ativada, como a pessoa
    // faria pela tela; é ela que abre ligada.
    let programas = std::env::var("PROSPECCAO_IA_PROGRAMAS").map(PathBuf::from).unwrap_or_else(|_| dados.join("programas-de-ia-vazio"));
    let prazo_estado = std::env::var("PROSPECCAO_IA_PRAZO_ESTADO").unwrap_or_else(|_| "3".into());
    let ia_cfg_abrir = ia_cfg.clone();
    let abrir = move || -> motor::R<Motor> {
        let _ = std::fs::create_dir_all(&programas);
        let mut m = Motor::abrir(dados, r2, Box::new(AcessoDesligado), None, Some(Box::new(cofre.clone())))?;
        m.definir("ia-pastas-de-busca", &json!([programas.to_string_lossy()]).to_string())?;
        m.definir("ia-prazo-do-estado-s", &prazo_estado)?;
        // os primeiros passos aparecem sozinhos só na primeira abertura: o ensaio os vê com `PROSPECCAO_PRIMEIRA_ABERTURA=1`;
        // sem ela, a instalação de ensaio abre como uma já aberta antes (na Fila do dia)
        if std::env::var("PROSPECCAO_PRIMEIRA_ABERTURA").map(|v| v != "1").unwrap_or(true) && m.cfg(prospeccao_aplicativo::tela::CHAVE_PRIMEIROS_PASSOS)?.is_none() {
            m.definir(prospeccao_aplicativo::tela::CHAVE_PRIMEIROS_PASSOS, "visto")?;
        }
        if let Some(c) = ia_cfg_abrir.as_ref().and_then(|c| serde_json::from_str::<Value>(c).ok()) {
            if m.comando_de_ia_guardado()?.is_none() {
                m.definir_comando_de_ia(&json!({"comando": c["comando"], "forma": c["forma"]}), Chamador::Tela)?;
                m.ativar_forma_de_ia(motor::formas_de_ia::FORMA_COMANDO, Chamador::Tela)?;
            }
        }
        Ok(m)
    };
    // a ligação de ensaio: o roteiro, o contador de pedidos à ligação e o de pedidos ao acesso
    let roteiro = Arc::new(Mutex::new(json!({"extensao": "responde", "sales": "sem-aba", "itens": []})));
    let pedidos_ligacao = Arc::new(AtomicUsize::new(0));
    let pedidos_acesso = Arc::new(AtomicUsize::new(0));
    let ops = Arc::new(Mutex::new(Vec::<String>::new()));
    let canal = {
        let (r, p, o) = (roteiro.clone(), pedidos_ligacao.clone(), ops.clone());
        move || CanalDeEnsaio { roteiro: r.clone(), pedidos: p.clone(), ops: o.clone() }
    };
    let pa = pedidos_acesso.clone();
    let ctl_conta = ctl.clone();
    let fabrica: prospeccao_aplicativo::tela::FabricaDeAcesso = Box::new(move |_m: &Motor| {
        let mentira = AcessoEnsaio::novo(&telas2).map_err(|e| e.to_string())?;
        let ligacao = AcessoExtensao::com(Box::new(canal())); 
        let canal_novo: Box<dyn Fn() -> CanalDeEnsaio + Send + Sync> = Box::new(canal.clone());
        let acesso: Box<dyn Acesso> = Box::new(AcessoDoEnsaio { mentira, ligacao, pedidos: pa.clone(), canal_novo, controle: ctl_conta.clone() });
        // «está respondendo?» pela função do motor com o prazo curto, que pergunta ao acesso ligado (a ligação de
        // ensaio); o defeito de propósito M-T6 volta à pergunta longa
        if std::env::var("PROSPECCAO_MUTANTE_TELA").map(|v| v == "M-T6").unwrap_or(false) {
            return Ok((acesso, Box::new(|m: &Motor| m.acesso_esta_respondendo())));
        }
        Ok((acesso, Box::new(|m: &Motor| m.acesso_esta_respondendo_curto())))
    });
    let tem_ia = std::env::var("PROSPECCAO_IA_ENSAIO").is_ok();
    let encaixes = Encaixes {
        acesso: Some(fabrica),
        ia_ao_abrir: tem_ia,
    };
    let r3 = relogio.clone();
    let ctl2 = ctl.clone();
    // a cena do contrato dos campos: ligada, a resposta «agenda» vem SEM os `campos` de cada forma (como o motor de
    // antes), para provar que a tela também funciona com um campo só
    let com_campos = Arc::new(std::sync::atomic::AtomicBool::new(false));
    let extra: Extra = Box::new(move |m: &Motor, nome: &str, a: &Value| -> Option<Result<Value, String>> {
        let sincronizar = |m: &Motor| controle(&ctl2, "/relogio", &json!({"fixar": tempo::iso(&m.agora())}));
        match nome {
            "ensaio.relogio" => {
                if let Some(f) = a.get("fixar").and_then(|x| x.as_str()) {
                    match tempo::ler(f) {
                        Ok(h) => r3.fixar(h),
                        Err(e) => return Some(Err(e.to_string())),
                    }
                }
                if let Some(s) = a.get("adiantar_minutos").and_then(|x| x.as_i64()) {
                    r3.adiantar_segundos(s * 60);
                }
                gravar_relogio(&r3.agora());
                Some(sincronizar(m).map(|_| json!({"agora": tempo::iso(&m.agora())})))
            }
            "ensaio.rotina" => {
                let rotina = a.get("nome").and_then(|x| x.as_str()).unwrap_or("");
                let vezes = a.get("vezes").and_then(|x| x.as_i64()).unwrap_or(1);
                let passo = a.get("passo_minutos").and_then(|x| x.as_i64()).unwrap_or(10);
                let mut saidas = Vec::new();
                for _ in 0..vezes {
                    if let Err(e) = sincronizar(m) {
                        return Some(Err(e));
                    }
                    let r = match rotina {
                        "montar-fila" => m.montar_fila(),
                        "enviar" => m.enviar(),
                        "ler-respostas" => m.ler_respostas(),
                        _ => return Some(Err(format!("rotina «{rotina}» não existe"))),
                    };
                    saidas.push(r.unwrap_or_else(|e| json!({"erro": e.to_string()})));
                    r3.adiantar_segundos(passo * 60);
                }
                gravar_relogio(&r3.agora());
                Some(Ok(json!(saidas)))
            }
            "ensaio.ligacao" => {
                if let Some(r) = a.get("roteiro").filter(|r| r.is_object()) {
                    let mut atual = roteiro.lock().unwrap();
                    for (k, v) in r.as_object().unwrap() {
                        atual[k] = v.clone();
                    }
                }
                if a.get("zerar").and_then(|x| x.as_bool()) == Some(true) {
                    pedidos_ligacao.store(0, Ordering::SeqCst);
                    pedidos_acesso.store(0, Ordering::SeqCst);
                    ops.lock().unwrap().clear();
                }
                Some(Ok(json!({"pedidos_a_ligacao": pedidos_ligacao.load(Ordering::SeqCst), "pedidos_ao_acesso": pedidos_acesso.load(Ordering::SeqCst),
                               "ops": ops.lock().unwrap().clone(), "acesso_no_motor": m.acesso.tipo()})))
            }
            // a cena da agenda: a base da API no banco de ensaio da própria máquina (no aplicativo é a do fornecedor)
            "ensaio.agenda_base" => Some(
                m.definir(&format!("agenda-base-{}", a["opcao"].as_str().unwrap_or("google")), a["base"].as_str().unwrap_or("")).map(|_| json!({})).map_err(|e| e.to_string()),
            ),
            // a cena da autorização pelo navegador: a página de autorização do Google ou da Microsoft na agenda de mentira
            // da própria máquina (no aplicativo é a do fornecedor; o motor só aceita endereço local aqui)
            // (a página, a troca do código e a leitura vão à agenda de mentira; o motor só aceita endereço local nelas)
            "ensaio.autorizacao_base" => {
                let op = a["opcao"].as_str().unwrap_or("google");
                let base = a["base"].as_str().unwrap_or("");
                let r = ["agenda-autorizacao", "agenda-base", "agenda-renovacao"].iter().try_for_each(|k| m.definir(&format!("{k}-{op}"), base));
                Some(r.map(|_| json!({})).map_err(|e| e.to_string()))
            }
            // a cena do convite de agenda esperando o «ok»: a ação criada pela mesma função do motor que o convite usa
            "ensaio.convite_agenda" => {
                // o compromisso como o motor o monta ao preparar o convite: o da campanha (compromisso_da_campanha), com
                // as marcas trocadas pelo nome de quem aceitou e o da campanha
                let k = a["campanha"].as_i64().and_then(|c| m.compromisso_da_campanha(c).ok()).unwrap_or(json!({}));
                let nome_c = a["contato"].as_i64().and_then(|c| m.nome_do_contato(c).ok()).unwrap_or_default();
                let nome_camp = a["campanha"].as_i64().and_then(|c| m.campanha(c).ok()).and_then(|c| c["nome"].as_str().map(String::from)).unwrap_or_default();
                let troca = |t: &str| t.replace("{nome}", &nome_c).replace("{campanha}", &nome_camp);
                let texto = json!({"titulo": troca(k["titulo"].as_str().unwrap_or("")), "texto": troca(k["texto"].as_str().unwrap_or("")), "duracao_minutos": k["duracao_minutos"],
                                   "inicio": a["inicio"], "fim": a["fim"], "convidado": a["convidado"], "agenda": 1}).to_string();
                Some(
                    m.criar_acao(motor::fila::NovaAcao { campanha: a["campanha"].as_i64(), contato: a["contato"].as_i64().unwrap_or(0), tipo: motor::agenda::CONVITE_AGENDA, passo: None, texto, anexo: None, origem: "sistema", estado: "pendente", nao_antes: None })
                        .map(|id| json!({"acao": id}))
                        .map_err(|e| e.to_string()),
                )
            }
            // ordem prospeccao-desenho-telas-nomes-e-textos@2, passo 9: um convite de agenda já feito, com o texto guardado como
            // o motor o guarda (o compromisso em formato de programa), para o ensaio medir o que saiu no Registro (só na ponte)
            "ensaio.convite_agenda_feito" => Some((|| -> Result<Value, String> {
                let texto = json!({"titulo": a["titulo"], "texto": a["texto"], "duracao_minutos": a["duracao_minutos"], "inicio": a["inicio"], "fim": a["fim"],
                                   "convidado": a["convidado"], "agenda": 1}).to_string();
                let id = m.criar_acao(motor::fila::NovaAcao { campanha: a["campanha"].as_i64(), contato: a["contato"].as_i64().unwrap_or(0), tipo: motor::agenda::CONVITE_AGENDA,
                    passo: None, texto, anexo: None, origem: "pessoa", estado: "feita", nao_antes: None }).map_err(|e| e.to_string())?;
                m.db.execute(&format!("UPDATE acoes SET feita_em = ?1 WHERE id = {id}"), [motor::tempo::iso(&m.agora())]).map_err(|e| e.to_string())?;
                Ok(json!({"acao": id}))
            })()),
            // a cena das regras: as regras que uma atualização do programa traria (leitura vale na hora; envio espera)
            "ensaio.regras" => Some(m.receber_regras_da_atualizacao(&a["regras"]).map(|_| json!({})).map_err(|e| e.to_string())),
            // a cena do campo não achado: o conserto pendente e o aviso, como o motor os deixa quando o achado da IA reprova
            // ordem prospeccao-erros-e-modelo-da-ia@1, passo 2: a pendência só fica enquanto uma ação espera pela parte; a cena
            // põe também a ação parada de quem o `alvo` diz (o contato com aquela chave, ou o do endereço), como a fila a deixa
            // (com a pessoa, o motivo «campo «<campo>»: …»), quando esse contato existe
            "ensaio.campo_nao_achado" => {
                let campo = a["campo"].as_str().unwrap_or("perfil.cargo");
                let alvo = a["alvo"].as_str().unwrap_or("");
                let chave = motor::acesso::chave_do_perfil(alvo).unwrap_or_else(|| alvo.to_string());
                let r = (|| -> motor::erro::R<Value> {
                    let mut acao = Value::Null;
                    if let Ok(contato) = m.contato_id(&chave) {
                        let id = m.criar_acao(motor::fila::NovaAcao { campanha: a["campanha"].as_i64(), contato, tipo: "visita", passo: None, texto: String::new(), anexo: None, origem: "sistema", estado: "humano", nao_antes: None })?;
                        m.db.execute("UPDATE acoes SET erro = ?1 WHERE id = ?2", (format!("campo «{campo}»: a regra do programa não achou a parte"), id))?;
                        acao = json!(id);
                    }
                    m.definir(&format!("conserto-pendente@{campo}"), &json!({"alvo": chave}).to_string())?;
                    m.avisar("campo-nao-achado", &format!("Não achei o cargo do dono do perfil ({campo}) e o achado da IA não passou no teste: essa ação parou. Você pode indicar o campo ou tentar de novo."), None, None)?;
                    Ok(json!({"acao": acao}))
                })();
                Some(r.map_err(|e| e.to_string()))
            }
            // ordem prospeccao-erros-e-modelo-da-ia@1, passo 6: uma ação com o motivo gravado como o motor o grava (a falha com o
            // envelope do programa, `format!("{f:?}")`), no estado dado, e a pessoa no estado dado na campanha, para medir onde
            // a tela mostra o motivo (só na ponte de ensaio)
            "ensaio.acao_com_erro" => Some((|| -> motor::erro::R<Value> {
                let contato = a["contato"].as_i64().unwrap_or(0);
                let id = m.criar_acao(motor::fila::NovaAcao { campanha: a["campanha"].as_i64(), contato, tipo: a["tipo"].as_str().unwrap_or("convite"), passo: a["passo"].as_i64(),
                    texto: a["texto"].as_str().unwrap_or("").to_string(), anexo: None, origem: "sistema", estado: a["estado"].as_str().unwrap_or("falhou"), nao_antes: None })?;
                m.db.execute("UPDATE acoes SET erro = ?1 WHERE id = ?2", (a["erro"].as_str().unwrap_or("").to_string(), id))?;
                if let (Some(c), Some(e)) = (a["campanha"].as_i64(), a["membro"].as_str()) {
                    m.db.execute("UPDATE membros SET estado = ?1 WHERE campanha = ?2 AND contato = ?3", (e.to_string(), c, contato))?;
                }
                Ok(json!({"acao": id}))
            })().map_err(|e| e.to_string())),
            // um aviso de um tipo novo, com o texto que o motor escreve (para a tela mostrar e levar a pessoa ao lugar certo)
            // junção 7: um horário guardado (só horas; o contato e a campanha são do ensaio), para a tela mostrar a lista
            "ensaio.horario_guardado" => Some((|| -> Result<Value, String> {
                let chave = format!("horario-guardado@{}:{}", a["campanha"].as_i64().unwrap_or(0), a["contato"].as_i64().unwrap_or(0));
                let valor = json!({"inicio": a["inicio"], "fim": a["fim"], "desde": a["desde"], "ate": a["ate"]});
                m.definir(&chave, &valor.to_string()).map_err(|e| e.to_string())?;
                Ok(json!({"chave": chave}))
            })()),
            "ensaio.aviso" => Some(m.avisar(a["tipo"].as_str().unwrap_or(""), a["texto"].as_str().unwrap_or(""), a["campanha"].as_i64(), a["contato"].as_i64()).map(|_| json!({})).map_err(|e| e.to_string())),
            // ordem prospeccao-desenho-telas-nomes-e-textos@2, passo 1: o aviso se fecha sozinho quando o sistema vê que a causa
            // passou; para medir a tela com um aviso aberto de cada tipo, o ensaio põe a causa dele (e a tira depois, com
            // «tirar»): a parada, as falhas seguidas da caixa do Sales Navigator, o conserto pendente de um campo, uma regra
            // esperando a aprovação, a falha de leitura da agenda e uma agenda fictícia desligada com a autorização vencida
            "ensaio.causa_do_aviso" => Some((|| -> Result<serde_json::Value, String> {
                let tipo = a["tipo"].as_str().unwrap_or("");
                let tirar = a["tirar"].as_bool().unwrap_or(false);
                let agora = motor::tempo::iso(&m.agora());
                let er = |e: motor::erro::Erro| e.0;
                let apagar = |k: &str| m.db.execute("DELETE FROM config WHERE chave = ?1", [k]).map(|_| ()).map_err(|e| e.to_string());
                match (tipo, tirar) {
                    ("verificacao" | "limite", false) => m.definir("parada", &json!({"motivo": tipo, "desde": agora, "volta_em": null}).to_string()).map_err(er)?,
                    ("verificacao" | "limite", true) => apagar("parada")?,
                    ("erro", false) => m.definir("erro-maximo", "0").map_err(er)?,
                    ("erro", true) => apagar("erro-maximo")?,
                    ("caixa-sales", false) => m.definir("caixa-sales-falhas-seguidas", "3").map_err(er)?,
                    ("caixa-sales", true) => apagar("caixa-sales-falhas-seguidas")?,
                    ("campo-nao-achado", false) => m.definir("conserto-pendente@ensaio", "{}").map_err(er)?,
                    ("campo-nao-achado", true) => apagar("conserto-pendente@ensaio")?,
                    ("regra-nova", false) => m.definir(concat!("regra", "@", "perfil.nome"), &json!({"esperando": {"regra": "h1", "data": agora, "origem": "ensaio"}}).to_string()).map_err(er)?,
                    ("regra-nova", true) => apagar(concat!("regra", "@", "perfil.nome"))?,
                    ("agenda", false) => m.registrar("agenda-falha", None, None, json!({"agenda": 9999, "motivo": "ensaio"})).map_err(er)?,
                    ("agenda", true) => {}
                    ("agenda-autorizacao-vencida", false) => {
                        let mut lista: Vec<serde_json::Value> = m.cfg("agendas").map_err(er)?.and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default();
                        lista.push(json!({"id": 9999, "forma": "api", "opcao": "google", "ligada": false, "renova": true}));
                        m.definir("agendas", &serde_json::Value::Array(lista).to_string()).map_err(er)?;
                        m.definir("agenda-autorizacao@9999", &json!({"vencida": true, "em": agora}).to_string()).map_err(er)?;
                    }
                    ("agenda-autorizacao-vencida", true) => {
                        let lista: Vec<serde_json::Value> = m.cfg("agendas").map_err(er)?.and_then(|t| serde_json::from_str::<Vec<serde_json::Value>>(&t).ok()).unwrap_or_default();
                        let lista: Vec<serde_json::Value> = lista.into_iter().filter(|x| x["id"] != 9999).collect();
                        m.definir("agendas", &serde_json::Value::Array(lista).to_string()).map_err(er)?;
                        apagar("agenda-autorizacao@9999")?;
                    }
                    _ => {}
                }
                Ok(json!({}))
            })()),
            "ensaio.campos" => {
                com_campos.store(a["ligado"].as_bool().unwrap_or(false), Ordering::SeqCst);
                Some(Ok(json!({})))
            }
            "agenda" if com_campos.load(Ordering::SeqCst) => Some(prospeccao_aplicativo::tela::atender(m, "agenda", a).map(|mut v| {
                for f in v["formas"].as_array_mut().into_iter().flatten() {
                    if let Some(o) = f.as_object_mut() {
                        o.remove("campos");
                    }
                }
                v
            })),
            // correção da junção 12, passo 2 (quarto acréscimo (ag)): a cena do grau guardado desatualizado: o grau do contato
            // posto à mão, como a sonda «grau velho» faz no ensaio do motor (no aplicativo, o grau vem só da busca ou da página)
            "ensaio.grau" => Some(
                m.db.execute(&format!("UPDATE contatos SET grau = {} WHERE id = ?1", a["grau"].as_i64().map(|g| g.to_string()).unwrap_or_else(|| "NULL".into())), [a["contato"].as_i64().unwrap_or(0)]).map(|n| json!({"linhas": n})).map_err(|e| e.to_string()),
            ),
            // ordem prospeccao-tela-comunicacao-e-nomes@1: uma linha do registro posta pela mesma função do motor que grava
            // as linhas (`registrar`), com o detalhe que o ensaio dá na forma do motor, para a tela mostrar o nome e o
            // detalhe de cada tipo de linha (só na ponte de ensaio)
            "ensaio.registrar" => Some(
                m.registrar(a["tipo"].as_str().unwrap_or(""), a["campanha"].as_i64(), a["contato"].as_i64(), a.get("detalhe").cloned().unwrap_or(json!({}))).map(|_| json!({})).map_err(|e| e.to_string()),
            ),
            // a mensagem do contato lida na conversa, como a leitura das respostas a grava (autor e origem «contato»), para a
            // cena do convite pulado porque a pessoa já respondeu: a montagem da fila do motor faz o resto (só na ponte)
            "ensaio.mensagem_do_contato" => Some((|| -> Result<Value, String> {
                let contato = a["contato"].as_i64().unwrap_or(0);
                let hora = tempo::iso(&m.agora());
                let urn = format!("ensaio-mensagem-{contato}-{hora}");
                let n = m.db.execute(
                    "INSERT INTO mensagens (urn, conversa, contato, autor, texto, anexo, hora, origem) VALUES (?1, ?2, ?3, 'contato', ?4, NULL, ?5, 'contato')",
                    (urn, format!("conversa-ensaio-{contato}"), contato, a["texto"].as_str().unwrap_or("").to_string(), hora.clone()),
                ).map_err(|e| e.to_string())?;
                // ordem prospeccao-desenho-telas-nomes-e-textos@2, passo 8: com «com_conversa», a conversa também entra na lista de
                // conversas (o ensaio mede a ordem da lista); sem, como antes
                if a["com_conversa"].as_bool().unwrap_or(false) {
                    m.db.execute("INSERT OR IGNORE INTO conversas (id, contato, nome) VALUES (?1, ?2, ?3)",
                        (format!("conversa-ensaio-{contato}"), contato, m.nome_do_contato(contato).unwrap_or_default())).map_err(|e| e.to_string())?;
                }
                Ok(json!({"linhas": n, "hora": hora}))
            })()),
            "ensaio.taxa" => Some(
                m.gravar_taxa(a["erros"].as_i64().unwrap_or(0), a["total"].as_i64().unwrap_or(1), motor::Chamador::Tela).map(|x| json!(x)).map_err(|e| e.to_string()),
            ),
            _ => None,
        }
    });
    let tx = iniciar(abrir, Some(extra), encaixes);
    let (l, p) = servidor::escutar(porta).expect("porta");
    println!("pronto http://127.0.0.1:{p}");
    let _ = std::io::stdout().flush();
    servidor::servir(l, p, tx, ui);
}
