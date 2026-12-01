//! `ensaio-extensao`: prova do item 65 (texto novo, aprovado em 19/11/2026): «A mesma campanha de ensaio
//! passa pelo acesso por extensão e pelo acesso de ensaio, o que fala direto com o LinkedIn de mentira,
//! sem mudar o motor.»
//!
//! Roda a MESMA campanha duas vezes contra o mesmo LinkedIn de mentira, com o mesmo motor (a biblioteca
//! `motor`, sem nenhuma mudança), a mesma IA de mentira e o mesmo relógio do ensaio: primeiro com o
//! acesso de ensaio (`motor::acesso::AcessoEnsaio`), depois com o acesso por extensão
//! (`ligacao::AcessoExtensao`, pela ponte nativa ou pelo HTTP local). Compara o que a página recebeu
//! (registro do LinkedIn de mentira: visitas, convites e mensagens, com destinatário, texto, nota, anexo e
//! hora) e o que o motor guardou (perfis lidos, conversas). Sai com 0 quando convites e mensagens, perfis
//! e conversas distintas são iguais (as linhas de conversa a mais no motor, por a lista não ter
//! identificador, saem medidas), as visitas do passo «visitar» estão todas lá e nenhuma conversa foi aberta sem o
//! motor pedir ou mandar escrever; as visitas e aberturas que a extensão faz a mais (por agir na página) saem
//! medidas em `extras_da_extensao`.
//!
//! Uso: ensaio-extensao --telas URL --controle URL [--dados PASTA] [--canal ponte ou http] [--dias N]
//! (o Chrome com a extensão tem de estar aberto; quem o abre é extensao/testes/testes.mjs)
//!
//! `ensaio-extensao conta …` (extensão 0.16.0, trigésima primeira medida): a pergunta de conta do motor
//! (`perguntar_conta_entrada`, ao ligar o acesso, e `perceber_conta`, antes de cada ação) pela ligação e pela extensão
//! de verdade, contra o LinkedIn de mentira: a conta lida, a conta trocada no Chrome DENTRO do prazo de guarda (o motor
//! segue com a guardada, sem abrir o perfil) e depois dele (percebida), e o «não sei» sem conta entrada. Conta quantas
//! vezes a ligação abriu o próprio perfil (a pergunta `conta_entrada` que passou pelo canal). Sai com 0 quando tudo
//! bate com o esperado.
//!
//! `ensaio-extensao caixa …` (extensão 0.17.7; ordem prospeccao-caixa-do-sales-navigator@2): UMA leitura da caixa do
//! Sales Navigator pela ligação e pela extensão de verdade, do jeito que o motor pede (`Acesso::ler_caixa_sales`, a lista
//! sem abrir conversa), contra o LinkedIn de mentira que o teste montou. Grava cada pedido da ligação com a resposta crua
//! da extensão e o que a ligação entregou ao motor (a lista ou a falha). Só lê; sai com 0 quando a leitura rodou (quem
//! julga o resultado é `extensao/testes/testes.mjs`).
//!
//! `ensaio-extensao caixa-motor …`: o que o motor (a biblioteca, sem mudança) faz com a lista que chega pela ligação, na
//! rotina que lê as respostas: três leituras da caixa que não carregam (o aviso da caixa abre na terceira), depois a
//! caixa que volta a carregar, com as conversas que o teste montou (Eva, contato em campanha, e quem não é contato): o que
//! a leitura grava, o que acontece com o aviso aberto, os pedidos ao canal e quantas conversas a ligação abriu, e a
//! chamada seguinte da rotina. Só no LinkedIn de mentira e numa pasta temporária; sai com 0 quando rodou.

use ligacao::AcessoExtensao;
use motor::acesso::{Acesso, AcessoEnsaio, Anexo, ConversaAberta, Destino, ItemConversa, MensagemLida, Perfil, Recibo, ResultadoBusca, RA};
use motor::campanhas::Passo;
use motor::erro::R;
use motor::ia::{self, Ia, Pedido, Resposta};
use motor::tempo::{self, Hora, Relogio, RelogioFixo};
use motor::{Chamador, Motor};
use serde_json::{json, Value};
use std::path::PathBuf;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

fn ctl(controle: &str, metodo: &str, caminho: &str, corpo: Option<Value>) -> Result<Value, String> {
    let c = corpo.map(|v| v.to_string());
    let r = motor::http::pedir(metodo, controle, caminho, c.as_deref()).map_err(|x| x.0)?;
    if r.status != 200 {
        return Err(format!("controle {caminho}: {} {}", r.status, r.corpo));
    }
    serde_json::from_str(&r.corpo).map_err(|e| e.to_string())
}

/// Antes de cada operação, o relógio da página de mentira vai à hora do motor (peça do ensaio, não do motor).
struct Sincronizado {
    dentro: Box<dyn Acesso>,
    controle: String,
    relogio: Arc<RelogioFixo>,
}
impl Sincronizado {
    fn sinc(&self) {
        let _ = ctl(&self.controle, "POST", "/relogio", Some(json!({"fixar": tempo::iso(&self.relogio.agora())})));
        if std::env::var("ENSAIO_VERBOSO").is_ok() {
            eprintln!("[{}] {} {}", self.dentro.tipo(), tempo::iso(&self.relogio.agora()), chrono::Local::now().format("%H:%M:%S%.3f"));
        }
    }
}
impl Acesso for Sincronizado {
    fn tipo(&self) -> &'static str {
        self.dentro.tipo()
    }
    fn ler_busca_aberta(&self) -> RA<Vec<ResultadoBusca>> {
        self.sinc();
        self.dentro.ler_busca_aberta()
    }
    fn ler_perfil(&self, c: &str) -> RA<Perfil> {
        self.sinc();
        self.dentro.ler_perfil(c)
    }
    fn enviar_convite(&self, c: &str, n: Option<&str>) -> RA<Recibo> {
        self.sinc();
        self.dentro.enviar_convite(c, n)
    }
    fn enviar_mensagem(&self, d: &Destino, t: &str, a: Option<&Anexo>) -> RA<Recibo> {
        self.sinc();
        self.dentro.enviar_mensagem(d, t, a)
    }
    fn ler_lista_conversas(&self) -> RA<Vec<ItemConversa>> {
        self.sinc();
        self.dentro.ler_lista_conversas()
    }
    fn abrir_conversa(&self, c: &str) -> RA<Vec<MensagemLida>> {
        self.sinc();
        self.dentro.abrir_conversa(c)
    }
    fn ler_convites_pendentes(&self) -> RA<Vec<String>> {
        self.sinc();
        self.dentro.ler_convites_pendentes()
    }
    // os acréscimos da interface passam adiante (sem isto valeria a implementação padrão, não a do acesso)
    fn abrir_conversa_conferida(&self, c: &str, p: Option<&str>) -> RA<ConversaAberta> {
        self.sinc();
        self.dentro.abrir_conversa_conferida(c, p)
    }
    fn perfil_da_conversa(&self, c: &str) -> RA<Option<String>> {
        self.dentro.perfil_da_conversa(c)
    }
    fn enviar_mensagem_conferida(&self, d: &Destino, p: &str, t: &str, a: Option<&Anexo>) -> RA<Recibo> {
        self.sinc();
        self.dentro.enviar_mensagem_conferida(d, p, t, a)
    }
    fn id_interno_do_perfil(&self, c: &str) -> RA<Option<String>> {
        self.dentro.id_interno_do_perfil(c)
    }
    fn lista_sem_identificador(&self) -> bool {
        self.dentro.lista_sem_identificador()
    }
    fn escolher_primeira_mensagem(&self, c: Option<&str>) -> RA<()> {
        self.dentro.escolher_primeira_mensagem(c)
    }
    fn limite_da_nota(&self) -> RA<Option<u32>> {
        self.dentro.limite_da_nota()
    }
    fn convite_aceito(&self, c: &str) -> RA<Option<bool>> {
        self.dentro.convite_aceito(c)
    }
    fn convite_aceito_com(&self, c: &str, desde: Option<&str>, nome: Option<&str>) -> RA<Option<bool>> {
        self.dentro.convite_aceito_com(c, desde, nome)
    }
}

/// IA de mentira: o texto depende só do passo e do marcador do contato (o mesmo nos dois acessos).
struct IaDeMentira(Mutex<Vec<(String, usize)>>);
impl Ia for IaDeMentira {
    fn pedir(&self, p: &Pedido) -> R<Resposta> {
        let req = ia::pedido_json(p);
        let tipo = req["tipo"].as_str().unwrap_or("");
        if tipo == "conferir" {
            // a revisão se lê pelas quatro formas (motor/src/ia.rs, `ler_resposta`); a forma antiga, `{"violacoes": []}`,
            // deixou de ser lida em 25/11/2026 e o convite do ensaio não saía (achado 121)
            return ia::ler_resposta(p.tipo, &json!({"revisao": "PODE SAIR"}).to_string());
        }
        let conteudo = req["conteudo"].to_string();
        let marcador = conteudo.find("MARCADOR-").map(|i| conteudo[i..].chars().take_while(|c| c.is_ascii_alphanumeric() || *c == '-').collect::<String>()).unwrap_or("SEM".into());
        let passo = req["passo"].as_str().unwrap_or(tipo).split_whitespace().next().unwrap_or("").to_string();
        let chave = format!("{passo}|{marcador}");
        let mut contas = self.0.lock().unwrap();
        let n = match contas.iter_mut().find(|(k, _)| *k == chave) {
            Some((_, n)) => {
                *n += 1;
                *n
            }
            None => {
                contas.push((chave, 1));
                1
            }
        };
        ia::ler_resposta(p.tipo, &json!({"texto": format!("{passo} {marcador} {n}")}).to_string())
    }
    fn identidade(&self) -> String {
        "ia-de-mentira".into()
    }
}

const BASE: &str = "2026-11-23T00:00:00-03:00"; // segunda-feira
fn hora(dia: i64, hhmm: &str) -> Hora {
    let b = tempo::ler(BASE).unwrap();
    b + chrono::Duration::days(dia - 1) + chrono::Duration::minutes(tempo::ler_hhmm(hhmm).unwrap() as i64)
}

const PESSOAS: [(&str, &str, &str); 3] = [("Ana Fictícia", "ana-ficticia", "MARCADOR-ANA"), ("Bruno Exemplo", "bruno-exemplo", "MARCADOR-BRUNO"), ("Carla Modelo", "carla-modelo", "MARCADOR-CARLA")];

fn rodar(telas: &str, controle: &str, acesso: Box<dyn Acesso>, dias: i64) -> Result<Value, String> {
    let pessoas: Vec<Value> = PESSOAS
        .iter()
        .map(|(n, _, m)| json!({"nome": n, "grau": 2, "titulo": "Cargo fictício grupo ensaio", "sobre": m, "publicacoes": ["Publicação fictícia."]}))
        .collect();
    ctl(controle, "POST", "/elenco", Some(json!({"conta": {"nome": "Conta Fictícia", "id": "conta-ficticia"}, "pessoas": pessoas, "limpar": true})))?;
    let relogio = Arc::new(RelogioFixo::novo(hora(1, "08:00")));
    ctl(controle, "POST", "/relogio", Some(json!({"fixar": tempo::iso(&relogio.agora())})))?;
    let pasta = std::env::temp_dir().join(format!("prospeccao-ensaio-extensao-{}-{}", std::process::id(), acesso.tipo()));
    let _ = std::fs::remove_dir_all(&pasta);
    let tipo = acesso.tipo();
    let m = Motor::abrir(pasta.clone(), relogio.clone(), Box::new(Sincronizado { dentro: acesso, controle: controle.into(), relogio: relogio.clone() }), Some(Box::new(IaDeMentira(Mutex::new(vec![])))), None).map_err(|x| x.0)?;
    let e = |r: R<()>| r.map_err(|x| x.0);
    e(m.definir_campo("conta", "conta-ficticia"))?;
    for (n, k, mk) in PESSOAS {
        m.acrescentar_contato(&format!("{telas}/in/{k}/"), n, "", "ensaio").map_err(|x| x.0)?;
        let id = m.contato_id(k).map_err(|x| x.0)?;
        e(m.guardar_perfil(id, &Perfil { nome: n.into(), sobre: mk.into(), ..Default::default() }))?;
    }
    let passos: Vec<Passo> = motor::campanhas::ler_passos(&json!([{"tipo": "visitar"}, {"tipo": "convite", "nota_ia": true}, {"tipo": "mensagem"}, {"tipo": "acompanhamento", "dias": 2}]).to_string()).map_err(|x| x.0)?;
    let camp = m.criar_campanha("Ensaio", &passos).map_err(|x| x.0)?;
    for (_, k, _) in PESSOAS {
        let id = m.contato_id(k).map_err(|x| x.0)?;
        m.incluir_na_campanha(camp, id).map_err(|x| x.0)?;
    }
    e(m.definir_campo("erro-maximo", "10"))?;
    m.gravar_taxa(0, 16, Chamador::Tela).map_err(|x| x.0)?;   // a junção 9 do motor: a taxa é ato da pessoa na tela
    e(m.ligar_envio_direto(camp, Chamador::Tela))?;
    let rodar_ate = |ate: Hora| -> Result<(), String> {
        while relogio.agora() < ate {
            if tempo::minuto_do_dia(&relogio.agora()) % 30 == 0 {
                m.ler_respostas().map_err(|x| x.0)?;
            }
            m.enviar().map_err(|x| x.0)?;
            relogio.adiantar_segundos(60);
        }
        Ok(())
    };
    let inicio = std::time::Instant::now();
    for d in 1..=dias {
        relogio.fixar(hora(d, "09:00"));
        m.montar_fila().map_err(|x| x.0)?;
        if d == 2 {
            rodar_ate(hora(2, "15:00"))?;
            for p in ["ana-ficticia", "bruno-exemplo"] {
                ctl(controle, "POST", "/aceitar", Some(json!({"pessoa": p, "hora": tempo::iso(&relogio.agora())})))?;
            }
        }
        if d == 4 {
            rodar_ate(hora(4, "14:00"))?;
            ctl(controle, "POST", "/responder", Some(json!({"pessoa": "ana-ficticia", "texto": "Pode me contar mais? MARCADOR-ANA", "hora": tempo::iso(&relogio.agora())})))?;
        }
        rodar_ate(hora(d, "18:00"))?;
    }
    let registro = ctl(controle, "GET", "/registro", None)?["registro"].as_array().cloned().unwrap_or_default();
    let saidas: Vec<Value> = registro
        .iter()
        .filter(|x| ["visita", "convite", "mensagem"].contains(&x["tipo"].as_str().unwrap_or("")))
        .map(|x| json!({"tipo": x["tipo"], "para": x["para"], "hora": x["hora"], "texto": x["texto"], "nota": x["nota"], "anexo": x["anexo"]}))
        .collect();
    let abertas: Vec<Value> = registro.iter().filter(|x| x["tipo"] == "conversa-aberta").map(|x| json!({"para": x["para"], "conversa": x["conversa"]})).collect();
    // C65-01 (medida, sem mudar a comparação): cada ação na página, na ordem do registro, com a hora (visita, convite,
    // mensagem e conversa aberta), para dizer ação por ação o que um acesso faz a mais que o outro
    let acoes_na_pagina: Vec<Value> = registro
        .iter()
        .filter(|x| ["visita", "convite", "mensagem", "conversa-aberta"].contains(&x["tipo"].as_str().unwrap_or("")))
        .map(|x| json!({"tipo": x["tipo"], "para": x["para"], "hora": x["hora"], "conversa": x["conversa"]}))
        .collect();
    let mut perfis = vec![];
    for (_, k, _) in PESSOAS {
        let id = m.contato_id(k).map_err(|x| x.0)?;
        let p: Option<String> = m.db.query_row("SELECT perfil_json FROM contatos WHERE id = ?1", [id], |r| r.get(0)).unwrap_or(None);
        perfis.push(json!({"contato": k, "perfil": p.and_then(|t| serde_json::from_str::<Value>(&t).ok())}));
    }
    let conversas = m.conversas().map_err(|x| x.0)?;
    let conv: Vec<Value> = conversas.iter().map(|c| json!({"nome": c["nome"], "estado": c["estado"]})).collect();
    let conv_ids: Vec<Value> = conversas.iter().map(|c| json!({"conversa": c["conversa"], "nome": c["nome"], "estado": c["estado"], "contato": c["contato"]})).collect();
    // o dono pelo identificador interno: a coluna perfil_id de cada contato
    let mut ids_internos = vec![];
    for (_, k, _) in PESSOAS {
        let id = m.contato_id(k).map_err(|x| x.0)?;
        let p: Option<String> = m.db.query_row("SELECT perfil_id FROM contatos WHERE id = ?1", [id], |r| r.get(0)).unwrap_or(None);
        ids_internos.push(json!({"contato": k, "perfil_id": p}));
    }
    let falhas_leitura: i64 = m.db.query_row("SELECT COUNT(*) FROM registro WHERE tipo = 'falha-leitura'", [], |r| r.get(0)).unwrap_or(0);
    let segundos = inicio.elapsed().as_secs_f64();
    drop(m);
    let _ = std::fs::remove_dir_all(&pasta);
    Ok(json!({"acesso": tipo, "saidas": saidas, "abertas": abertas, "acoes_na_pagina": acoes_na_pagina, "perfis": perfis, "conversas": conv, "conversas_com_id": conv_ids,
              "ids_internos": ids_internos, "falhas_de_leitura": falhas_leitura, "segundos": segundos}))
}

fn arg(args: &[String], nome: &str) -> Option<String> {
    args.iter().position(|a| a == nome).and_then(|i| args.get(i + 1)).cloned()
}

const COMANDOS: &[(&str, &str, &str)] = &[
    ("--telas URL --controle URL [--dados PASTA] [--canal ponte ou http] [--dias N]", "roda a mesma campanha pelo acesso de ensaio e pelo acesso por extensão contra o LinkedIn de mentira e compara; sai 0 se igual", "só teste: escreve só no LinkedIn de mentira local e numa pasta temporária"),
    ("conta --telas URL --controle URL [--dados PASTA] [--canal ponte ou http] [--prazo-conta-ms N]", "a pergunta de conta do motor pela ligação e pela extensão: a conta lida, a trocada dentro do prazo de guarda e depois dele, e o «não sei» sem conta entrada; sai 0 se tudo bate", "só teste: troca a conta só no LinkedIn de mentira local e escreve numa pasta temporária"),
    ("caixa --telas URL [--dados PASTA] [--canal ponte ou http]", "uma leitura da caixa do Sales Navigator pela ligação e pela extensão, como o motor pede: o pedido, a resposta crua da extensão e o que a ligação entregou ao motor", "só teste: só lê o LinkedIn de mentira local"),
    ("caixa-motor --telas URL --controle URL [--dados PASTA] [--canal ponte ou http]", "o que o motor faz com a lista da caixa do Sales Navigator que chega pela ligação: o que grava, o aviso da caixa aberto e fechado, as conversas abertas", "só teste: muda só o LinkedIn de mentira local e escreve numa pasta temporária"),
    ("ajuda", "mostra os comandos (com --tabela, em tabela)", "só lê"),
];

/// O canal que conta as perguntas `conta_entrada` (cada uma abre o próprio perfil na aba de trabalho).
struct CanalContado {
    dentro: Box<dyn ligacao::Canal>,
    contas: Arc<AtomicUsize>,
}
impl ligacao::Canal for CanalContado {
    fn pedir(&self, op: &str, args: Value, prazo: Duration) -> Result<Value, String> {
        if op == "conta_entrada" {
            self.contas.fetch_add(1, Ordering::SeqCst);
        }
        self.dentro.pedir(op, args, prazo)
    }
    fn nome(&self) -> &'static str {
        self.dentro.nome()
    }
}

/// O canal que guarda cada pedido com a resposta crua da extensão (para dizer, à letra, o que ela devolveu).
struct CanalGravado {
    dentro: Box<dyn ligacao::Canal>,
    pedidos: Arc<Mutex<Vec<Value>>>,
}
impl ligacao::Canal for CanalGravado {
    fn pedir(&self, op: &str, args: Value, prazo: Duration) -> Result<Value, String> {
        let r = self.dentro.pedir(op, args.clone(), prazo);
        let resposta = match &r {
            Ok(v) => v.clone(),
            Err(e) => json!({"erro_do_canal": e}),
        };
        self.pedidos.lock().unwrap().push(json!({"op": op, "args": args, "resposta": resposta}));
        r
    }
    fn nome(&self) -> &'static str {
        self.dentro.nome()
    }
}

fn canal_de(canal: &str, dados: &std::path::Path) -> Result<Box<dyn ligacao::Canal>, String> {
    Ok(match canal {
        "http" => Box::new(ligacao::CanalHttp::abrir(ligacao::PORTA_HTTP_RESERVA)?),
        _ => Box::new(ligacao::CanalPonte::novo(dados)),
    })
}

/// O que a ligação entregou ao motor: a lista (o identificador, o nome, o trecho e a hora de cada conversa) ou a falha.
fn entregue(r: &RA<Vec<ItemConversa>>) -> Value {
    match r {
        Ok(itens) => json!({"conversas": itens.iter().map(|i| json!({"conversa": i.conversa, "nome": i.nome, "trecho": i.trecho, "hora": i.hora})).collect::<Vec<_>>()}),
        Err(f) => json!({"falha": format!("{f:?}")}),
    }
}

/// `caixa`: ver o cabeçalho deste arquivo.
fn caixa(telas: &str, canal: &str, dados: &std::path::Path) -> Result<Value, String> {
    let pedidos = Arc::new(Mutex::new(vec![]));
    let ext = AcessoExtensao::com(Box::new(CanalGravado { dentro: canal_de(canal, dados)?, pedidos: pedidos.clone() }));
    ext.pedir("configurar", json!({"base": telas})).map_err(|f| format!("a extensão não respondeu pelo canal {canal}: {f:?}"))?;
    pedidos.lock().unwrap().clear();
    let r = ext.ler_caixa_sales();
    let feitos = pedidos.lock().unwrap().clone();
    Ok(json!({"canal": canal, "pedidos": feitos, "ligacao": entregue(&r)}))
}

/// As linhas do registro do motor depois de `seq`, com o tipo e o detalhe.
fn registro_desde(m: &Motor, seq: i64) -> Result<Vec<Value>, String> {
    let mut st = m.db.prepare("SELECT seq, tipo, detalhe FROM registro WHERE seq > ?1 ORDER BY seq").map_err(|x| x.to_string())?;
    let v = st
        .query_map([seq], |r| Ok(json!({"seq": r.get::<_, i64>(0)?, "tipo": r.get::<_, String>(1)?, "detalhe": serde_json::from_str::<Value>(&r.get::<_, String>(2)?).unwrap_or(Value::Null)})))
        .map_err(|x| x.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|x| x.to_string())?;
    Ok(v)
}
fn ultimo_seq(m: &Motor) -> i64 {
    m.db.query_row("SELECT COALESCE(MAX(seq), 0) FROM registro", [], |r| r.get(0)).unwrap_or(0)
}
fn leu_a_caixa(v: &Value) -> bool {
    v["leu"] == "caixa-sales" || v["leu"] == "caixa do Sales Navigator"
}

/// `caixa-motor`: ver o cabeçalho deste arquivo.
fn caixa_motor(telas: &str, controle: &str, canal: &str, dados: &std::path::Path) -> Result<Value, String> {
    let pedidos = Arc::new(Mutex::new(vec![]));
    let ext = AcessoExtensao::com(Box::new(CanalGravado { dentro: canal_de(canal, dados)?, pedidos: pedidos.clone() }));
    ext.pedir("configurar", json!({"base": telas})).map_err(|f| format!("a extensão não respondeu pelo canal {canal}: {f:?}"))?;
    ctl(controle, "POST", "/conta", Some(json!({"nome": "Conta Fictícia", "id": "conta-ficticia"})))?;
    let relogio = Arc::new(RelogioFixo::novo(hora(1, "09:00")));
    let pasta = std::env::temp_dir().join(format!("prospeccao-ensaio-caixa-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&pasta);
    let m = Motor::abrir(pasta.clone(), relogio.clone(), Box::new(ext), None, None).map_err(|x| x.0)?;
    let e = |r: R<()>| r.map_err(|x| x.0);
    e(m.definir_campo("conta", "conta-ficticia"))?;
    e(m.definir_campo("tipo-conta", "premium-sales-navigator"))?;
    // Eva em campanha (a conversa dela é de contato em campanha); Gabriel, na caixa, não é contato
    m.acrescentar_contato(&format!("{telas}/in/eva-ficticia/"), "Eva Ficticia", "", "ensaio").map_err(|x| x.0)?;
    let eva = m.contato_id("eva-ficticia").map_err(|x| x.0)?;
    let passos: Vec<Passo> = motor::campanhas::ler_passos(&json!([{"tipo": "visitar"}]).to_string()).map_err(|x| x.0)?;
    let camp = m.criar_campanha("Ensaio da caixa", &passos).map_err(|x| x.0)?;
    m.incluir_na_campanha(camp, eva).map_err(|x| x.0)?;
    let ops_desde = |n: usize| -> Vec<String> { pedidos.lock().unwrap()[n..].iter().map(|p| p["op"].as_str().unwrap_or("").to_string()).collect() };
    let aviso_aberto = || -> Result<Option<String>, String> {
        Ok(m.avisos_abertos().map_err(|x| x.0)?.iter().find(|a| a["tipo"] == "caixa-sales").map(|a| a["acao"].as_str().unwrap_or("").to_string()))
    };
    // 1. a caixa que não carrega, até a terceira falha seguida (o aviso da caixa abre)
    ctl(controle, "POST", "/opcoes", Some(json!({"falha": "sales-lista-nunca"})))?;
    let mut falhas = 0;
    for _ in 0..240 {
        let v = m.ler_respostas().map_err(|x| x.0)?;
        if leu_a_caixa(&v) {
            falhas += 1;
            if falhas == 3 {
                break;
            }
        }
        relogio.adiantar_segundos(60);
    }
    let aviso_antes = aviso_aberto()?;
    let seguidas_antes = m.cfg("caixa-sales-falhas-seguidas").map_err(|x| x.0)?;
    // 2. a caixa volta a carregar, com conversas: a chamada da rotina que lê a caixa
    ctl(controle, "POST", "/opcoes", Some(json!({"falha": null})))?;
    let mut achada = None;
    for _ in 0..240 {
        relogio.adiantar_segundos(60);
        let (seq, ops) = (ultimo_seq(&m), pedidos.lock().unwrap().len());
        let v = m.ler_respostas().map_err(|x| x.0)?;
        if leu_a_caixa(&v) {
            achada = Some((v, seq, ops));
            break;
        }
    }
    let Some((leitura, seq0, ops0)) = achada else { return Err("a caixa não foi lida de novo em 4 horas de rotina".into()) };
    let ops_da_leitura = ops_desde(ops0);
    let caixa_crua = pedidos.lock().unwrap()[ops0..].iter().find(|p| p["op"] == "ler_caixa_sales").map(|p| p["resposta"].clone()).unwrap_or(Value::Null);
    let registro_da_leitura = registro_desde(&m, seq0)?;
    let seguidas_depois = m.cfg("caixa-sales-falhas-seguidas").map_err(|x| x.0)?;
    let seq_aviso = ultimo_seq(&m);
    let aviso_depois = aviso_aberto()?;
    let fechados = registro_desde(&m, seq_aviso)?;
    let mut st = m.db.prepare("SELECT id, nome, contato, campanha, canal, pendente_leitura FROM conversas WHERE canal = 'sales' ORDER BY id").map_err(|x| x.to_string())?;
    let conversas: Vec<Value> = st
        .query_map([], |r| Ok(json!({"conversa": r.get::<_, String>(0)?, "nome": r.get::<_, Option<String>>(1)?, "contato": r.get::<_, Option<i64>>(2)?, "campanha": r.get::<_, Option<i64>>(3)?, "canal": r.get::<_, Option<String>>(4)?, "pendente_leitura": r.get::<_, Option<i64>>(5)?})))
        .map_err(|x| x.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|x| x.to_string())?;
    drop(st);
    // 3. a chamada seguinte da rotina que pede algo à página (as regras em uso, `usar_regras`, vão em toda chamada e não
    // contam): a conversa com novidade na caixa é aberta?
    let mut seguinte = Value::Null;
    let mut ops_seguinte = vec![];
    for _ in 0..240 {
        relogio.adiantar_segundos(60);
        let n = pedidos.lock().unwrap().len();
        let v = m.ler_respostas().map_err(|x| x.0)?;
        let ops = ops_desde(n);
        if ops.iter().any(|o| o != "usar_regras") {
            seguinte = v;
            ops_seguinte = ops;
            break;
        }
    }
    let pendente_depois: Option<i64> = m.db.query_row("SELECT pendente_leitura FROM conversas WHERE contato = ?1 AND canal = 'sales'", [eva], |r| r.get(0)).ok();
    let conversas_pedidas: Vec<Value> = pedidos.lock().unwrap().iter().filter(|p| p["op"] == "ler_conversa_sales").map(|p| p["args"]["conversa"].clone()).collect();
    drop(m);
    let _ = std::fs::remove_dir_all(&pasta);
    Ok(json!({"canal": canal, "falhas_antes": falhas, "aviso_antes": aviso_antes, "falhas_seguidas_antes": seguidas_antes,
              "leitura": leitura, "pedidos_da_leitura": ops_da_leitura, "caixa_devolvida_pela_extensao": caixa_crua,
              "registro_da_leitura": registro_da_leitura, "falhas_seguidas_depois": seguidas_depois,
              "aviso_depois": aviso_depois, "registro_ao_olhar_os_avisos": fechados, "conversas_da_caixa": conversas,
              "chamada_seguinte": seguinte, "pedidos_da_chamada_seguinte": ops_seguinte, "pendente_de_eva_depois_da_seguinte": pendente_depois,
              "conversas_pedidas_pela_ligacao": conversas_pedidas}))
}

/// `conta`: ver o cabeçalho deste arquivo.
fn conta(telas: &str, controle: &str, canal: &str, dados: &std::path::Path, prazo: Duration) -> Result<(bool, Value), String> {
    let dentro: Box<dyn ligacao::Canal> = match canal {
        "http" => Box::new(ligacao::CanalHttp::abrir(ligacao::PORTA_HTTP_RESERVA)?),
        _ => Box::new(ligacao::CanalPonte::novo(dados)),
    };
    let contas = Arc::new(AtomicUsize::new(0));
    let mut ext = AcessoExtensao::com(Box::new(CanalContado { dentro, contas: contas.clone() }));
    ext.prazo_conta = prazo;
    ext.pedir("configurar", json!({"base": telas})).map_err(|f| format!("a extensão não respondeu pelo canal {canal}: {f:?}"))?;
    ctl(controle, "POST", "/conta", Some(json!({"nome": "Conta Fictícia", "id": "conta-ficticia"})))?;
    let pasta = std::env::temp_dir().join(format!("prospeccao-ensaio-conta-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&pasta);
    let m = Motor::abrir(pasta.clone(), Arc::new(RelogioFixo::novo(hora(1, "09:00"))), Box::new(ext), None, None).map_err(|x| x.0)?;
    let medir = |f: &dyn Fn() -> Value| -> Value {
        let (antes, t0) = (contas.load(Ordering::SeqCst), Instant::now());
        let mut v = f();
        v["perfil_aberto"] = json!(contas.load(Ordering::SeqCst) - antes);
        v["ms"] = json!(t0.elapsed().as_millis() as u64);
        v
    };
    let perguntar = || m.perguntar_conta_entrada().unwrap_or_else(|e| json!({"erro": e.0}));
    let perceber = || match m.perceber_conta() {
        Ok(mudou) => json!({"mudou": mudou, "conta": m.conta()}),
        Err(e) => json!({"erro": e.0}),
    };
    // 1. ao ligar o acesso: a conta lida
    let ao_ligar = medir(&perguntar);
    // 2. a conta troca no Chrome; dentro do prazo, a pergunta ao ligar e a de antes da ação respondem a guardada
    ctl(controle, "POST", "/conta", Some(json!({"nome": "Outra Conta Ficticia", "id": "outra-conta-ficticia"})))?;
    let trocada_no_prazo = medir(&perguntar);
    let antes_da_acao_no_prazo = medir(&perceber);
    // 3. vencido o prazo, a pergunta de antes da ação lê de novo e percebe a troca; a seguinte, no prazo novo, é a guardada
    std::thread::sleep(prazo + Duration::from_millis(100));
    let antes_da_acao_depois = medir(&perceber);
    let ao_ligar_depois = medir(&perguntar);
    // 4. sem conta entrada (controle suposto), vencido o prazo: «não sei», e a conta guardada fica
    ctl(controle, "POST", "/conta", Some(json!({"sair": true})))?;
    std::thread::sleep(prazo + Duration::from_millis(100));
    let sem_conta = medir(&perguntar);
    ctl(controle, "POST", "/conta", Some(json!({"entrar": true})))?;
    let conta_final = m.conta();
    drop(m);
    let _ = std::fs::remove_dir_all(&pasta);
    let ok = ao_ligar["lida"] == true && ao_ligar["conta"] == "conta-ficticia" && ao_ligar["perfil_aberto"] == 1
        && trocada_no_prazo["lida"] == true && trocada_no_prazo["conta"] == "conta-ficticia" && trocada_no_prazo["mudou"] == false && trocada_no_prazo["perfil_aberto"] == 0
        && antes_da_acao_no_prazo["mudou"] == false && antes_da_acao_no_prazo["conta"] == "conta-ficticia" && antes_da_acao_no_prazo["perfil_aberto"] == 0
        && antes_da_acao_depois["mudou"] == true && antes_da_acao_depois["conta"] == "outra-conta-ficticia" && antes_da_acao_depois["perfil_aberto"] == 1
        && ao_ligar_depois["lida"] == true && ao_ligar_depois["conta"] == "outra-conta-ficticia" && ao_ligar_depois["mudou"] == false && ao_ligar_depois["perfil_aberto"] == 0
        && sem_conta["lida"] == false && sem_conta["conta"] == "outra-conta-ficticia" && sem_conta["perfil_aberto"] == 1
        && conta_final == "outra-conta-ficticia";
    Ok((ok, json!({"ok": ok, "canal": canal, "prazo_ms": prazo.as_millis() as u64, "ao_ligar": ao_ligar, "trocada_no_prazo": trocada_no_prazo,
                   "antes_da_acao_no_prazo": antes_da_acao_no_prazo, "antes_da_acao_depois": antes_da_acao_depois, "ao_ligar_depois": ao_ligar_depois,
                   "sem_conta": sem_conta, "conta_guardada_no_fim": conta_final, "perfil_aberto": contas.load(Ordering::SeqCst)})))
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    if args.first().map(String::as_str) == Some("ajuda") || args.is_empty() {
        if args.iter().any(|a| a == "--tabela") {
            println!("| comando | o que faz | classe do ato |\n|---|---|---|");
            for (c, o, k) in COMANDOS {
                println!("| {c} | {o} | {k} |");
            }
        } else {
            for (c, o, _) in COMANDOS {
                println!("  {c}\n      {o}");
            }
        }
        return;
    }
    if matches!(args.first().map(String::as_str), Some("caixa") | Some("caixa-motor")) {
        let telas = arg(&args, "--telas").expect("--telas URL").trim_end_matches('/').to_string();
        let canal = arg(&args, "--canal").unwrap_or("ponte".into());
        let dados = arg(&args, "--dados").map(PathBuf::from).unwrap_or_else(|| motor::banco::pasta_padrao().unwrap());
        let r = if args[0] == "caixa" {
            caixa(&telas, &canal, &dados)
        } else {
            let controle = arg(&args, "--controle").expect("--controle URL").trim_end_matches('/').to_string();
            caixa_motor(&telas, &controle, &canal, &dados)
        };
        match r {
            Ok(v) => println!("{v}"),
            Err(e) => {
                println!("{}", json!({"erro": e}));
                std::process::exit(2);
            }
        }
        return;
    }
    if args.first().map(String::as_str) == Some("conta") {
        let telas = arg(&args, "--telas").expect("--telas URL").trim_end_matches('/').to_string();
        let controle = arg(&args, "--controle").expect("--controle URL").trim_end_matches('/').to_string();
        let canal = arg(&args, "--canal").unwrap_or("ponte".into());
        let dados = arg(&args, "--dados").map(PathBuf::from).unwrap_or_else(|| motor::banco::pasta_padrao().unwrap());
        let prazo = Duration::from_millis(arg(&args, "--prazo-conta-ms").and_then(|x| x.parse().ok()).unwrap_or(ligacao::PRAZO_DA_CONTA.as_millis() as u64));
        match conta(&telas, &controle, &canal, &dados, prazo) {
            Ok((ok, v)) => {
                println!("{v}");
                std::process::exit(if ok { 0 } else { 1 });
            }
            Err(e) => {
                println!("{}", json!({"ok": false, "erro": e}));
                std::process::exit(2);
            }
        }
    }
    let telas = arg(&args, "--telas").expect("--telas URL").trim_end_matches('/').to_string();
    let controle = arg(&args, "--controle").expect("--controle URL").trim_end_matches('/').to_string();
    let dias: i64 = arg(&args, "--dias").and_then(|x| x.parse().ok()).unwrap_or(5);
    let canal = arg(&args, "--canal").unwrap_or("ponte".into());
    let dados = arg(&args, "--dados").map(PathBuf::from).unwrap_or_else(|| motor::banco::pasta_padrao().unwrap());

    let ensaio = AcessoEnsaio::novo(&telas).expect("acesso de ensaio");
    let a = rodar(&telas, &controle, Box::new(ensaio), dias);
    let ext = match canal.as_str() {
        "http" => AcessoExtensao::pelo_http(ligacao::PORTA_HTTP_RESERVA).expect("HTTP local"),
        _ => AcessoExtensao::pela_ponte(&dados),
    };
    if let Err(f) = ext.pedir("configurar", json!({"base": telas})) {
        println!("{}", json!({"igual": false, "erro": format!("a extensão não respondeu pelo canal {canal}: {f:?}")}));
        std::process::exit(2);
    }
    let b = rodar(&telas, &controle, Box::new(ext), dias);
    let (a, b) = match (a, b) {
        (Ok(a), Ok(b)) => (a, b),
        (a, b) => {
            println!("{}", json!({"igual": false, "erro_ensaio": a.err(), "erro_extensao": b.err()}));
            std::process::exit(1);
        }
    };
    // O que tem de ser IGUAL: convites e mensagens (ordem, hora, destinatário, texto, nota, anexo), os
    // perfis guardados e as conversas do motor. As visitas do passo «visitar» têm de estar todas lá. O que
    // a extensão faz A MAIS por agir na página (abrir o perfil para convidar ou escrever = outra visita;
    // abrir a conversa para escrever nela = conversa aberta) é medido e devolvido, e cada conversa aberta a
    // mais tem de ser de quem o motor mandou escrever ou abrir.
    let so = |v: &Value, tipos: &[&str]| -> Vec<Value> { v.as_array().cloned().unwrap_or_default().into_iter().filter(|x| tipos.contains(&x["tipo"].as_str().unwrap_or(""))).collect() };
    let mut diferencas = vec![];
    let (acoes_a, acoes_b) = (so(&a["saidas"], &["convite", "mensagem"]), so(&b["saidas"], &["convite", "mensagem"]));
    if acoes_a != acoes_b {
        diferencas.push(json!({"campo": "convites e mensagens", "ensaio": acoes_a, "extensao": acoes_b}));
    }
    let (vis_a, vis_b) = (so(&a["saidas"], &["visita"]), so(&b["saidas"], &["visita"]));
    let faltam: Vec<&Value> = vis_a.iter().filter(|v| !vis_b.contains(v)).collect();
    if !faltam.is_empty() {
        diferencas.push(json!({"campo": "visitas do passo visitar que faltaram", "faltam": faltam}));
    }
    if a["perfis"] != b["perfis"] {
        diferencas.push(json!({"campo": "perfis", "ensaio": a["perfis"], "extensao": b["perfis"]}));
    }
    // Conversas (junção motor e extensão): o item da lista não traz identificador (medido em 19/11/2026); o
    // motor guarda cada conversa uma vez só, pelo identificador do endereço. Iguais têm de ser as linhas de
    // conversa (nome e estado), linha a linha; repetida é a linha de uma conversa (mesmo nome) que aparece
    // mais de uma vez no motor. O alvo é zero.
    let ordenadas = |v: &Value| -> Vec<Value> {
        let mut x: Vec<Value> = v.as_array().cloned().unwrap_or_default();
        x.sort_by_key(|c| c.to_string());
        x
    };
    let (conv_a, conv_b) = (ordenadas(&a["conversas"]), ordenadas(&b["conversas"]));
    if conv_a != conv_b {
        diferencas.push(json!({"campo": "conversas", "ensaio": a["conversas"], "extensao": b["conversas"]}));
    }
    let repetidas = |v: &Value| -> i64 {
        let x: Vec<String> = v.as_array().cloned().unwrap_or_default().iter().map(|c| c["nome"].to_string()).collect();
        let mut d = x.clone();
        d.sort();
        d.dedup();
        (x.len() - d.len()) as i64
    };
    let linhas_a_mais = repetidas(&b["conversas"]);
    if linhas_a_mais != 0 || repetidas(&a["conversas"]) != 0 {
        diferencas.push(json!({"campo": "linhas de conversa repetidas", "ensaio": repetidas(&a["conversas"]), "extensao": linhas_a_mais}));
    }
    // o identificador interno da pessoa chega ao motor pela extensão (coluna perfil_id) a todo contato a
    // quem se escreveu
    let sem_id: Vec<Value> = b["ids_internos"].as_array().cloned().unwrap_or_default().into_iter()
        .filter(|x| x["perfil_id"].is_null() && b["saidas"].as_array().map(|s| s.iter().any(|y| y["tipo"] == "mensagem" && y["para"] == x["contato"])).unwrap_or(false))
        .collect();
    if !sem_id.is_empty() {
        diferencas.push(json!({"campo": "identificador interno que não chegou ao motor", "contatos": sem_id}));
    }
    let com_mensagem: Vec<String> = acoes_a.iter().filter(|x| x["tipo"] == "mensagem").filter_map(|x| x["para"].as_str().map(String::from)).collect();
    let abertas_a = a["abertas"].as_array().cloned().unwrap_or_default();
    let abertas_b = b["abertas"].as_array().cloned().unwrap_or_default();
    let alheias: Vec<&Value> = abertas_b.iter().filter(|x| !abertas_a.contains(x) && !com_mensagem.iter().any(|p| x["para"] == p.as_str())).collect();
    if !alheias.is_empty() {
        diferencas.push(json!({"campo": "conversa aberta sem o motor pedir nem mandar escrever", "abertas": alheias}));
    }
    let igual = diferencas.is_empty();
    let extras = json!({"visitas_a_mais": vis_b.len() as i64 - vis_a.len() as i64, "conversas_abertas_a_mais": abertas_b.len() as i64 - abertas_a.len() as i64,
                        "linhas_de_conversa_a_mais_no_motor": linhas_a_mais, "linhas_de_conversa_repetidas": linhas_a_mais,
                        "falhas_de_leitura": b["falhas_de_leitura"], "ids_internos": b["ids_internos"], "conversas_extensao": b["conversas_com_id"],
                        "conversas_ensaio": a["conversas_com_id"],
                        "visitas_ensaio": vis_a.len(), "visitas_extensao": vis_b.len(), "abertas_ensaio": abertas_a.len(), "abertas_extensao": abertas_b.len(),
                        "acoes_na_pagina_ensaio": a["acoes_na_pagina"], "acoes_na_pagina_extensao": b["acoes_na_pagina"]});
    println!(
        "{}",
        json!({"igual": igual, "canal": canal, "acoes": acoes_a.len(), "extras_da_extensao": extras, "saidas": a["saidas"].as_array().map(|x| x.len()), "abertas": a["abertas"].as_array().map(|x| x.len()),
               "segundos_ensaio": a["segundos"], "segundos_extensao": b["segundos"], "diferencas": diferencas, "resumo_saidas": a["saidas"]})
    );
    std::process::exit(if igual { 0 } else { 1 });
}
