//! `prospeccao`: o motor por comando, para os agentes da pessoa (item 28). Sempre se apresenta como
//! `Comando`: os atos que são só da pessoa (D52, D55) são recusados aqui, sem mudar nada.

use motor::acesso::{Acesso, AcessoEnsaio, Falha, ItemConversa, MensagemLida, Perfil, Recibo, ResultadoBusca, RA};
use motor::banco;
use motor::comandos::{self, COMANDOS};
use motor::erro::{erro, Erro, R};
use motor::segredo::CofreDoSistema;
use motor::{Chamador, Motor};
use serde_json::{json, Value};
use std::io::Read;
use std::path::PathBuf;

/// Sem acesso configurado: toda operação no canal recusa, dizendo o que falta.
struct SemAcesso;

impl Acesso for SemAcesso {
    fn tipo(&self) -> &'static str {
        "nenhum"
    }
    fn ler_busca_aberta(&self) -> RA<Vec<ResultadoBusca>> {
        Err(Falha::Recusa("nenhum acesso configurado".into()))
    }
    fn ler_perfil(&self, _: &str) -> RA<Perfil> {
        Err(Falha::Recusa("nenhum acesso configurado".into()))
    }
    fn enviar_convite(&self, _: &str, _: Option<&str>) -> RA<Recibo> {
        Err(Falha::Recusa("nenhum acesso configurado".into()))
    }
    fn enviar_mensagem(&self, _: &motor::acesso::Destino, _: &str, _: Option<&motor::acesso::Anexo>) -> RA<Recibo> {
        Err(Falha::Recusa("nenhum acesso configurado".into()))
    }
    fn ler_lista_conversas(&self) -> RA<Vec<ItemConversa>> {
        Err(Falha::Recusa("nenhum acesso configurado".into()))
    }
    fn abrir_conversa(&self, _: &str) -> RA<Vec<MensagemLida>> {
        Err(Falha::Recusa("nenhum acesso configurado".into()))
    }
    fn ler_convites_pendentes(&self) -> RA<Vec<String>> {
        Err(Falha::Recusa("nenhum acesso configurado".into()))
    }
}

struct Args {
    palavras: Vec<String>,
    opcoes: Vec<(String, String)>,
}

impl Args {
    fn ler(v: Vec<String>) -> Args {
        let mut palavras = Vec::new();
        let mut opcoes = Vec::new();
        let mut i = 0;
        while i < v.len() {
            if let Some(k) = v[i].strip_prefix("--") {
                let val = if i + 1 < v.len() && !v[i + 1].starts_with("--") {
                    i += 1;
                    v[i].clone()
                } else {
                    String::new()
                };
                opcoes.push((k.to_string(), val));
            } else {
                palavras.push(v[i].clone());
            }
            i += 1;
        }
        Args { palavras, opcoes }
    }
    fn op(&self, k: &str) -> Option<&str> {
        self.opcoes.iter().find(|(a, _)| a == k).map(|(_, v)| v.as_str())
    }
    fn exigir(&self, k: &str) -> R<&str> {
        self.op(k).filter(|v| !v.is_empty()).ok_or_else(|| Erro(format!("falta --{k}")))
    }
}

fn abrir(dados: PathBuf) -> R<Motor> {
    // o defeito plantado do C28-01 (só no programa de ensaio, quando o ensaio o pede): o comando grava noutro lugar
    #[cfg(feature = "mutantes")]
    let dados = {
        if let Ok(m) = std::env::var("PROSPECCAO_MUTANTE_DO_ENSAIO") {
            motor::mutante::ligar(Some(&m));
        }
        if motor::mutante::ativo("M-J10-16") { dados.join("outro-lugar") } else { dados }
    };
    // abre uma vez só para ler a configuração dos encaixes
    let c = banco::abrir(&dados)?;
    let acesso: Box<dyn Acesso> = match banco::ler_config(&c, "acesso")? {
        Some(v) => {
            let v: Value = serde_json::from_str(&v)?;
            match v.get("tipo").and_then(|x| x.as_str()) {
                Some("ensaio") => Box::new(AcessoEnsaio::novo(v["endereco"].as_str().unwrap_or(""))?),
                _ => Box::new(SemAcesso),
            }
        }
        None => Box::new(SemAcesso),
    };
    let cofre = CofreDoSistema::da_pasta(&dados);
    // junção 10, passo 9 (D91): por comando, a IA em uso é a que a pessoa escolheu na tela (a forma guardada, ligada de
    // novo ao abrir, `ligar_ia_guardada`); a IA por arquivo do antigo «ia configurar» não se liga mais
    drop(c);
    // junção 18 ((bb)): na pasta de dados do ensaio da tela, o relógio da ponte de ensaio; nas outras, a hora da máquina
    let relogio = motor::tempo::relogio_da_pasta(&dados)?;
    let mut m = Motor::abrir(dados, relogio, acesso, None, Some(Box::new(cofre)))?;
    if m.cfg("ia-forma-ativa")?.is_some() {
        let _ = m.ligar_ia_guardada()?;
    }
    Ok(m)
}

fn numero(a: &Args, k: &str) -> R<i64> {
    a.exigir(k)?.trim().parse().map_err(|_| Erro(format!("--{k}: escreva um número inteiro")))
}

fn sim_ou_nao(a: &Args, k: &str) -> R<bool> {
    match a.exigir(k)?.trim() {
        "sim" => Ok(true),
        "nao" | "não" => Ok(false),
        _ => erro(format!("--{k}: escreva sim ou nao")),
    }
}

fn json_de(a: &Args, k: &str) -> R<Value> {
    serde_json::from_str(a.exigir(k)?).map_err(|_| Erro(format!("--{k}: escreva em JSON, como {{\"dias\": [\"ter\", \"qui\"], \"inicio\": \"09:00\", \"fim\": \"12:00\"}}")))
}

/// O título, o texto e a duração do compromisso, como a tela os manda (o que não vem fica como está).
fn dados_do_compromisso(a: &Args) -> R<Value> {
    let mut d = serde_json::Map::new();
    for k in ["titulo", "texto"] {
        if let Some(t) = a.op(k) {
            d.insert(k.into(), json!(t));
        }
    }
    if a.op("duracao").is_some() {
        d.insert("duracao_minutos".into(), json!(numero(a, "duracao")?));
    }
    Ok(Value::Object(d))
}

fn imprimir(v: &Value) {
    println!("{}", serde_json::to_string_pretty(v).unwrap());
}

fn rodar(argv: Vec<String>) -> R<()> {
    let a = Args::ler(argv);
    if a.palavras.is_empty() || a.palavras[0] == "ajuda" {
        if a.op("tabela").is_some() {
            print!("{}", comandos::tabela());
        } else {
            println!("prospeccao [--dados PASTA] COMANDO [opções]\n");
            for c in COMANDOS {
                println!("  {:<70} [{}]\n      {}", c.uso, c.classe, c.faz);
            }
        }
        return Ok(());
    }
    let Some((cmd, _)) = comandos::achar(&a.palavras) else {
        return erro(format!("comando «{}» não existe; veja «prospeccao ajuda»", a.palavras.join(" ")));
    };
    // o cadastro do aplicativo da agenda só imprime o texto do motor: não abre o banco (junção 8, passo 1)
    if cmd.nome == "agenda cadastro" {
        println!("{}", motor::cadastro::cadastro_em_texto(a.exigir("servico")?, a.exigir("conta")?)?);
        return Ok(());
    }
    let dados = match a.op("dados") {
        Some(d) if !d.is_empty() => PathBuf::from(d),
        _ => banco::pasta_padrao()?,
    };
    let mut m = abrir(dados.clone())?;
    let quem = Chamador::Comando;
    match cmd.nome {
        "onde" => imprimir(&json!({"dados": dados.display().to_string()})),
        "contatos listar" => imprimir(&json!(m.listar_contatos()?)),
        "contatos importar-busca" => imprimir(&m.importar_busca()?.json()),
        "contatos importar-planilha" => {
            let t = std::fs::read_to_string(a.exigir("arquivo")?)?;
            match a.op("campanha").filter(|c| !c.is_empty()) {
                Some(c) => imprimir(&m.importar_planilha_para(&t, m.campanha_id(c)?)?.json()),
                None => imprimir(&m.importar_planilha(&t)?.json()),
            }
        }
        "contatos colar" => imprimir(&m.importar_colados(a.exigir("texto")?)?.json()),
        "nunca-contatar incluir" => m.nunca_contatar(a.exigir("perfil")?, true, quem)?,
        "nunca-contatar tirar" => m.nunca_contatar(a.exigir("perfil")?, false, quem)?,
        "nunca-contatar listar" => imprimir(&json!(m.lista_nunca_contatar()?)),
        "campanhas criar" => {
            let passos = motor::campanhas::ler_passos(a.exigir("passos")?)?;
            imprimir(&json!({"campanha": m.criar_campanha_por(a.exigir("nome")?, &passos, quem)?, "ligada": false, "nota": "criada por comando, nasce desligada: ligar campanha é só na tela (D55)"}))
        }
        "campanhas listar" => imprimir(&json!(m.listar_campanhas()?)),
        "campanhas incluir" => {
            let c = m.campanha_id(a.exigir("campanha")?)?;
            let k = m.contato_id(a.exigir("contato")?)?;
            imprimir(&json!({"incluido": m.incluir_na_campanha(c, k)?}))
        }
        "campanhas numeros" => imprimir(&m.numeros(m.campanha_id(a.exigir("campanha")?)?)?),
        "regras criar" => {
            let id = m.nova_regra_por(a.exigir("texto")?, quem)?;
            imprimir(&com_volta(&m, json!({"regra": id})))
        }
        "regras listar" => imprimir(&json!(m.listar_regras()?)),
        "config definir" => m.definir_campo_por(a.exigir("campo")?, a.exigir("valor")?, quem)?,
        "itens listar" => imprimir(&json!(m.itens()?)),
        "itens ligar" => m.mudar_item(a.exigir("item")?, true, quem)?,
        "itens desligar" => m.mudar_item(a.exigir("item")?, false, quem)?,
        "fila mostrar" => {
            let (itens, impressao) = m.fila()?;
            imprimir(&json!({"itens": itens, "impressao": impressao}))
        }
        "fila aprovar" => imprimir(&json!({"aprovadas": m.aprovar_fila(a.exigir("impressao")?, quem)?})),
        "acao aprovar" => {
            let id: i64 = a.exigir("acao")?.parse().map_err(|_| Erro("--acao: número".into()))?;
            m.aprovar_acao(id, a.exigir("ficha")?, quem)?
        }
        "acao editar" => {
            let id: i64 = a.exigir("acao")?.parse().map_err(|_| Erro("--acao: número".into()))?;
            let para = a.op("para").map(|p| m.contato_id(p)).transpose()?;
            let anexo = a.op("anexo").map(|x| if x.is_empty() { None } else { Some(x) });
            imprimir(&json!({"ficha": m.editar_acao(id, a.op("texto"), para, anexo, quem)?}))
        }
        "esperando-ok" => imprimir(&json!(m.esperando_ok_avulsas()?)),
        "mensagem pedir" => {
            let camp = a.op("campanha").map(|c| m.campanha_id(c)).transpose()?;
            let k = m.contato_id(a.exigir("para")?)?;
            imprimir(&json!({"acao": m.pedir_mensagem(camp, k, a.op("texto").unwrap_or(""), a.op("anexo"), "comando")?}))
        }
        "enviar-agora" => {
            let k = m.contato_id(a.exigir("para")?)?;
            m.enviar_sem_ficha(k, a.exigir("texto")?)?
        }
        "rotina montar-fila" => imprimir(&m.montar_fila()?),
        "rotina ler-respostas" => imprimir(&m.ler_respostas()?),
        "rotina enviar" => imprimir(&m.enviar()?),
        // junção 14, passo 3 (oitavo acréscimo (am)): por comando, ligar é recusado e desligar vale
        "rotina ligar" => m.ligar_rotina_por(a.exigir("nome")?, true, quem)?,
        "rotina desligar" => m.ligar_rotina_por(a.exigir("nome")?, false, quem)?,
        // junção 12, passo 7 (terceiro acréscimo (ac)): a chave «Rodar sozinha», pela mesma função do motor que a tela chama
        "rotina sozinha" => m.definir_rotina_sozinha(a.exigir("nome")?, sim_ou_nao(&a, "ligada")?, quem)?,
        "parar-tudo" => m.parar_tudo(true, quem)?,
        "soltar-tudo" => m.parar_tudo(false, quem)?,
        "voltar" => m.voltar(quem)?,
        "avisos listar" => imprimir(&json!(m.avisos_abertos()?)),
        "agenda listar" => imprimir(&json!(m.listar_agendas()?)),
        "avisos resolver" => m.resolver_aviso(a.exigir("id")?.parse().map_err(|_| Erro("--id: número".into()))?)?,
        "conversas listar" => imprimir(&json!(m.conversas()?)),
        "conversas mensagens" => imprimir(&json!(m.mensagens_da_conversa(a.exigir("conversa")?)?)),
        "ia-sozinha" => imprimir(&json!(m.feito_pela_ia_sozinha()?)),
        "registro" => {
            let desde: i64 = a.op("desde").and_then(|x| x.parse().ok()).unwrap_or(0);
            let mut st = m.db.prepare("SELECT seq, hora, tipo, campanha, contato, detalhe FROM registro WHERE seq > ?1 ORDER BY seq")?;
            let v = st
                .query_map([desde], |r| {
                    Ok(json!({"seq": r.get::<_, i64>(0)?, "hora": r.get::<_, String>(1)?, "tipo": r.get::<_, String>(2)?,
                              "campanha": r.get::<_, Option<i64>>(3)?, "contato": r.get::<_, Option<i64>>(4)?,
                              "detalhe": serde_json::from_str::<Value>(&r.get::<_, String>(5)?).unwrap_or(Value::Null)}))
                })?
                .collect::<Result<Vec<_>, _>>()?;
            imprimir(&json!(v))
        }
        // junção 15, passo 2 (C72-10; segundo acréscimo (y)): com --pasta, o mesmo gravar da tela, que guarda a pasta escolhida
        "exportar" if a.op("pasta").is_some() => imprimir(&json!({"arquivo": m.exportar_para(std::path::Path::new(a.exigir("pasta")?))?.to_string_lossy()})),
        "exportar" => {
            let destino = a.exigir("arquivo")?;
            // a planilha tem dado de contato: nunca dentro de repositório (item 53; regra 2 da casa)
            let pasta = std::path::Path::new(destino).parent().filter(|p| !p.as_os_str().is_empty()).unwrap_or(std::path::Path::new("."));
            banco::conferir_fora_de_repositorio(pasta)?;
            std::fs::write(destino, m.exportar_planilha()?)?;
            imprimir(&json!({"arquivo": destino}))
        }
        "anexos disponibilizar" => {
            let caminho = PathBuf::from(a.exigir("arquivo")?);
            let bytes = std::fs::read(&caminho)?;
            let nome = caminho.file_name().and_then(|n| n.to_str()).ok_or_else(|| Erro("nome de arquivo inválido".into()))?;
            let tipo = if nome.to_lowercase().ends_with(".pdf") { "application/pdf" } else { "application/octet-stream" };
            m.disponibilizar_anexo(nome, &bytes, tipo)?
        }
        "anexos listar" => {
            let mut st = m.db.prepare("SELECT nome, tipo, sha256, tamanho FROM anexos ORDER BY nome")?;
            let v = st
                .query_map([], |r| Ok(json!({"nome": r.get::<_, String>(0)?, "tipo": r.get::<_, String>(1)?, "sha256": r.get::<_, String>(2)?, "tamanho": r.get::<_, i64>(3)?})))?
                .collect::<Result<Vec<_>, _>>()?;
            imprimir(&json!(v))
        }
        "taxa gravar" => {
            let e: i64 = a.exigir("erros")?.parse().map_err(|_| Erro("--erros: número".into()))?;
            let t: i64 = a.exigir("total")?.parse().map_err(|_| Erro("--total: número".into()))?;
            imprimir(&json!({"porcento": m.gravar_taxa(e, t, quem)?}))
        }
        // junção 10, passo 9 (D91): pôr uma IA em uso por comando é recusado (o arquivo nem é lido); desligar é aceito
        "ia configurar" => {
            let _ = a.exigir("arquivo");
            m.recusar_ia_por_comando("configurar a IA por arquivo", json!({}))?;
        }
        "ia desligar" => imprimir(&m.desativar_ia(quem)?),
        // junção 11, passo 7 (segundo acréscimo (y)): cada um pela mesma função do motor que a tela chama
        "sobre definir" => {
            m.definir_apresentacao(a.op("texto").unwrap_or(""), quem)?;
            imprimir(&com_volta(&m, json!({"apresentacao": m.apresentacao()?})))
        }
        // D130 a D132 (df): a comunicação geral, pela mesma função do motor que a tela vai chamar
        "comunicacao mostrar" => imprimir(&json!({"comunicacao_geral": m.comunicacao_geral()?})),
        "comunicacao definir" => {
            m.definir_comunicacao_geral(a.op("texto").unwrap_or(""), quem)?;
            imprimir(&com_volta(&m, json!({"comunicacao_geral": m.comunicacao_geral()?})))
        }
        "regras editar" => m.editar_regra_por(numero(&a, "id")?, a.exigir("texto")?, quem)?,
        "regras apagar" => m.apagar_regra_por(numero(&a, "id")?, quem)?,
        "teste tirar" => m.tirar_contato_de_teste(quem)?,
        "regras-aprendidas recusar" => m.recusar_regra(a.exigir("campo")?, quem)?,
        "regras-aprendidas desfazer" => m.desfazer_regra(a.exigir("campo")?, quem)?,
        "regras-aprendidas tentar" => imprimir(&json!({"achou": m.tentar_de_novo(a.exigir("campo")?)?})),
        "regras-aprendidas testar" => imprimir(&m.testar_regra_no_contato_de_teste(a.exigir("campo")?, quem)?),
        "agenda chave" => m.ligar_desligar_agenda(numero(&a, "id")?, sim_ou_nao(&a, "ligada")?, quem)?,
        "agenda apagar" => m.apagar_agenda(numero(&a, "id")?, quem)?,
        "agenda regra" => {
            let v = m.definir_regra_de_horarios(&json_de(&a, "regra")?, quem)?;
            imprimir(&com_volta(&m, v))
        }
        "agenda prazo-guardado" => imprimir(&m.definir_prazo_do_horario_guardado(numero(&a, "horas")?, quem)?),
        "agenda compromisso" => {
            let v = m.definir_compromisso_da_instalacao(&dados_do_compromisso(&a)?, quem)?;
            imprimir(&com_volta(&m, v))
        }
        "campanhas compromisso" => {
            let id = m.campanha_id(a.exigir("campanha")?)?;
            imprimir(&m.definir_compromisso_da_campanha(id, &dados_do_compromisso(&a)?, quem)?)
        }
        "campanhas automatica" => imprimir(&m.criar_campanha_automatica(a.exigir("descricao")?, a.op("publico").unwrap_or(""), a.op("regiao").unwrap_or(""), quem)?),
        "campanhas editar" => {
            let id = m.campanha_id(a.exigir("campanha")?)?;
            let campo = a.exigir("campo")?;
            let bruto = a.op("valor").unwrap_or("");
            // os campos de texto vão como texto; os outros, em JSON (como a tela os manda)
            let valor = if ["objetivo", "quem", "tom", "regras", "nome", "convite_sumido"].contains(&campo) { json!(bruto) } else { serde_json::from_str::<Value>(bruto).map_err(|_| Erro(format!("--valor: o campo «{campo}» vai em JSON, como {{\"escolha\": \"sair\", \"dias\": 21}}")))? };
            m.editar_campanha(id, campo, &valor, quem)?;
            imprimir(&m.campanha(id)?)
        }
        "campanhas aprovacao" => {
            let id = m.campanha_id(a.exigir("campanha")?)?;
            m.desligar_envio_direto(id)?;
            imprimir(&json!({"campanha": id, "modo": m.modo(id)?}))
        }
        "campanhas regra" => {
            let id = m.campanha_id(a.exigir("campanha")?)?;
            imprimir(&m.definir_regra_de_horarios_da_campanha(id, &json_de(&a, "regra")?, quem)?)
        }
        // junção 15, passo 2 (C72-10; segundo acréscimo (y)): o que a tela faz ao contato e à campanha, por comando, pela
        // mesma função do motor; o contato editado é tudo ou nada, como na tela (nota à D89 (n))
        "contatos editar" => {
            let k = m.contato_id(a.exigir("contato")?)?;
            let mut campos = serde_json::Map::new();
            for c in ["nome", "cargo", "empresa", "email"] {
                if let Some(v) = a.op(c) {
                    campos.insert(c.into(), json!(v));
                }
            }
            if campos.is_empty() {
                return erro("diga ao menos um campo: --nome, --cargo, --empresa ou --email");
            }
            m.editar_contato(k, &Value::Object(campos))?;
            imprimir(&json!({"contato": k}))
        }
        "contatos apagar" => {
            let k = m.contato_id(a.exigir("contato")?)?;
            m.apagar_contato(k)?
        }
        "contatos arquivar" => {
            let k = m.contato_id(a.exigir("contato")?)?;
            m.arquivar_contato(k, sim_ou_nao(&a, "arquivar")?)?
        }
        "campanhas duplicar" => {
            let id = m.campanha_id(a.exigir("campanha")?)?;
            let nova = m.duplicar_campanha(id)?;
            imprimir(&m.campanha(nova)?)
        }
        "campanhas arquivar" => {
            let id = m.campanha_id(a.exigir("campanha")?)?;
            m.arquivar_campanha(id, sim_ou_nao(&a, "arquivar")?)?
        }
        "campanhas apagar" => {
            let id = m.campanha_id(a.exigir("campanha")?)?;
            m.apagar_campanha(id)?
        }
        "campanhas marcar" => {
            let id = m.campanha_id(a.exigir("campanha")?)?;
            let k = m.contato_id(a.exigir("contato")?)?;
            let feito = if sim_ou_nao(&a, "dentro")? { m.por_de_volta(id, k, a.op("escolha").filter(|x| !x.is_empty()), quem)? } else { m.tirar_da_campanha(id, k, quem)? };
            imprimir(&json!({"feito": feito}))
        }
        "anexos tirar" => imprimir(&json!({"usado_em": m.tirar_anexo(a.exigir("nome")?)?})),
        "resposta trocar-tipo" => imprimir(&m.trocar_tipo_de_resposta(numero(&a, "acao")?, a.exigir("tipo")?, a.op("data").filter(|x| !x.is_empty()), quem)?),
        "acesso configurar" => {
            let e = a.exigir("ensaio")?;
            AcessoEnsaio::novo(e)?;
            m.definir("acesso", &json!({"tipo": "ensaio", "endereco": e}).to_string())?
        }
        "segredo gravar" => {
            let mut valor = String::new();
            std::io::stdin().read_to_string(&mut valor)?;
            m.gravar_segredo(a.exigir("nome")?, valor.trim_end_matches(['\r', '\n']))?
        }
        "segredo apagar" => {
            m.segredo.as_ref().ok_or_else(|| Erro("sem guarda de segredo".into()))?.apagar(a.exigir("nome")?)?;
        }
        outro => return erro(format!("comando «{outro}» sem tratamento")),
    }
    // junção 13, passo 2 (D97 (d)): o comando que mudou um campo geral e não imprimiu nada diz ao agente o que aconteceu
    if let Some(v) = m.tirar_volta_por_comando() {
        imprimir(&json!({"envio_direto": v}));
    }
    Ok(())
}

/// A resposta do comando com o que a mudança de um campo geral fez às campanhas em envio direto (D97 (d)).
fn com_volta(m: &Motor, mut v: Value) -> Value {
    if let Some(x) = m.tirar_volta_por_comando() {
        if !v.is_object() {
            v = json!({"resultado": v});
        }
        v["envio_direto"] = x;
    }
    v
}

fn main() {
    // junção 11, passo 4 (achado E35; segundo acréscimo (x)): o ensaio pergunta se este programa foi compilado com os
    // defeitos plantados; só a compilação de ensaio responde, e não abre banco nenhum. A de uso ignora a pergunta.
    #[cfg(feature = "mutantes")]
    if std::env::var("PROSPECCAO_PERGUNTA_DO_ENSAIO").as_deref() == Ok("defeitos-plantados") {
        println!("com-defeitos-plantados");
        return;
    }
    let argv: Vec<String> = std::env::args().skip(1).collect();
    if let Err(e) = rodar(argv) {
        eprintln!("erro: {e}");
        std::process::exit(1);
    }
}
