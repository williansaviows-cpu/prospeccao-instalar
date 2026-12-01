//! O núcleo da tela: cada pedido da tela vira uma chamada ao motor (a biblioteca), sempre no papel de
//! tela (`Chamador::Tela`). Os oito atos que são só da pessoa (D52, D55, D63) só chegam aqui por gesto na
//! tela: este módulo não é chamado por linha de comando.
//!
//! O motor vive numa linha de execução própria (o banco e os encaixes não são compartilháveis entre
//! linhas); a tela manda o pedido por um canal e espera a resposta.

use motor::acesso::{chave_do_perfil, Acesso, Anexo, Destino, Falha, ItemConversa, MensagemLida, Perfil, PessoaLida, Recibo, ResultadoBusca, RA};
use motor::campanha::{ACOES_DE_RESPOSTA, CAMPOS_DO_BRIEFING, TIPOS_DE_RESPOSTA};
use motor::{Chamador, Motor};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::mpsc::{channel, RecvTimeoutError, Sender};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

/// Sem acesso configurado: toda operação no canal recusa, dizendo o que falta (como o programa de
/// comando do motor). É o padrão do aplicativo: nada sai sem um acesso configurado.
pub struct SemAcesso;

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
    fn enviar_mensagem(&self, _: &Destino, _: &str, _: Option<&Anexo>) -> RA<Recibo> {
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

/// O começo do motivo de toda recusa com a chave «Acesso ao LinkedIn» desligada.
pub const ACESSO_DESLIGADO: &str = "o acesso ao LinkedIn está desligado na tela";

/// A chave «Acesso ao LinkedIn» desligada: toda operação no canal recusa ANTES de ir a qualquer lugar (nada
/// lê nem sai). É como o aplicativo abre, sempre: só a pessoa liga, pela tela.
pub struct AcessoDesligado;

impl Acesso for AcessoDesligado {
    fn tipo(&self) -> &'static str {
        "desligado"
    }
    fn ler_busca_aberta(&self) -> RA<Vec<ResultadoBusca>> {
        Err(Falha::Recusa(ACESSO_DESLIGADO.into()))
    }
    fn ler_perfil(&self, _: &str) -> RA<Perfil> {
        Err(Falha::Recusa(ACESSO_DESLIGADO.into()))
    }
    fn enviar_convite(&self, _: &str, _: Option<&str>) -> RA<Recibo> {
        Err(Falha::Recusa(ACESSO_DESLIGADO.into()))
    }
    fn enviar_mensagem(&self, _: &Destino, _: &str, _: Option<&Anexo>) -> RA<Recibo> {
        Err(Falha::Recusa(ACESSO_DESLIGADO.into()))
    }
    fn ler_lista_conversas(&self) -> RA<Vec<ItemConversa>> {
        Err(Falha::Recusa(ACESSO_DESLIGADO.into()))
    }
    fn abrir_conversa(&self, _: &str) -> RA<Vec<MensagemLida>> {
        Err(Falha::Recusa(ACESSO_DESLIGADO.into()))
    }
    fn ler_convites_pendentes(&self) -> RA<Vec<String>> {
        Err(Falha::Recusa(ACESSO_DESLIGADO.into()))
    }
    fn ler_pessoas_abertas(&self) -> RA<Vec<PessoaLida>> {
        Err(Falha::Recusa(ACESSO_DESLIGADO.into()))
    }
    fn convite_aceito_com(&self, _: &str, _: Option<&str>, _: Option<&str>) -> RA<Option<bool>> {
        Err(Falha::Recusa(ACESSO_DESLIGADO.into()))
    }
    fn retirar_convite(&self, _: &str) -> RA<Recibo> {
        Err(Falha::Recusa(ACESSO_DESLIGADO.into()))
    }
    fn buscar_pessoas(&self, _: &str) -> RA<Vec<PessoaLida>> {
        // o motor lê «nenhum acesso» e diz que a campanha automática ficou só com os campos (D80, item 5)
        Err(Falha::Recusa(format!("{ACESSO_DESLIGADO}: nenhum acesso ao LinkedIn ligado")))
    }
}

/// A pergunta com nome próprio «está respondendo?» ao acesso ligado (junção 4), que não lê nem mexe em página:
/// devolve o mesmo formato da função do motor `acesso_esta_respondendo` (`{respondendo, tipo, versao?}` ou
/// `{respondendo: false, tipo, falha, motivo}`).
pub type Sonda = Box<dyn Fn(&Motor) -> Value + Send>;
/// Faz o acesso ao LinkedIn quando a pessoa liga a chave, e a sonda que diz se a extensão responde.
pub type FabricaDeAcesso = Box<dyn Fn(&Motor) -> Result<(Box<dyn Acesso>, Sonda), String> + Send>;

/// O que a tela liga e desliga: o acesso ao LinkedIn (sempre nasce desligado) e a IA.
pub struct Encaixes {
    /// `None`: este modo não deixa ligar o acesso (o modo local aberto sem a opção explícita).
    pub acesso: Option<FabricaDeAcesso>,
    /// Liga ao abrir a forma de IA de partida que a pessoa ativou pela tela (conferida de novo com o programa)?
    /// `false`: abre desligada. As formas de IA vêm do motor (`formas_de_ia`, D88); a tela não lê formas por arquivo.
    pub ia_ao_abrir: bool,
}

impl Encaixes {
    /// Sem acesso e sem IA: o que um teste sem tela usa.
    pub fn nenhum() -> Encaixes {
        Encaixes { acesso: None, ia_ao_abrir: false }
    }
}

/// O estado das chaves, na linha do motor.
struct Chaves {
    acesso_ligado: bool,
    sonda: Option<Sonda>,
    /// o último teste da extensão: (respondeu, hora, o que fazer)
    teste_acesso: Option<(bool, String, String)>,
    ia_forma: Option<String>,
    teste_ia: Option<(bool, String, String)>,
    /// a última vez que cada rotina tentou rodar sozinha, nesta abertura: (hora do motor, fez algo, o que houve)
    ultimas: HashMap<&'static str, (String, bool, String)>,
    /// a última rotina que agiu no LinkedIn sozinha: na rodada seguinte, a outra vai primeiro (a pausa entre ações
    /// é uma só para as duas; sem alternar, a leitura das respostas, que sempre tem o que ler, tomaria toda vez)
    ultima_no_linkedin: Option<&'static str>,
    /// a última vez que cada rotina fez algo (não só tentou): (hora do motor, o que fez)
    feitas: HashMap<&'static str, (String, String)>,
    /// o pedido de autorização da agenda pelo navegador que espera a pessoa (D86): cancelado ao fechar a tela
    autorizacao: Option<String>,
    /// junção 7: o estado de cada forma de IA de partida, perguntado ao próprio programa numa linha de execução à parte
    /// (a pergunta pode levar até 20 s e a tela não trava; enquanto pergunta, `conferindo: true`)
    estados_ia: Arc<Mutex<HashMap<String, Value>>>,
    /// o «entrar» do programa da IA que espera a pessoa: cancelado ao fechar a tela
    entrada: Option<String>,
    /// a frase da IA guardada que não ligou ao abrir (deixou de estar pronta), para a tela dizer por quê
    ia_aviso: Option<String>,
    /// a conta entrada perguntada ao acesso quando a pessoa o liga (junção 7, passo 4 do motor)
    conta_lida: Option<Value>,
    /// junção 8, passo 7: os gestos da IA que esperam o programa («usar», «testar», «comando», o fim do «entrar») rodam
    /// numa linha à parte, com um motor próprio aberto na mesma pasta; aqui fica o andamento de cada um, que a tela lê
    trabalhos: Arc<Mutex<HashMap<String, Value>>>,
    /// a IA que «Usar esta IA» ativou na linha à parte, à espera de o motor da tela a pôr em uso
    ia_pronta: Arc<Mutex<Option<(String, IaNaLinhaAParte)>>>,
}

/// O que vai à linha da IA: um pedido e por onde volta a resposta.
type PedidoAIa = (motor::ia::Pedido, Sender<motor::R<motor::ia::Resposta>>);

/// A IA ativada pelo «Usar esta IA» numa linha de execução à parte (junção 8, passo 7): o motor de lá conferiu com o
/// programa e abriu a IA; o motor da tela passa os pedidos a ela por um canal. Quando esta peça sai de cena (a IA é
/// desligada ou trocada), o canal fecha e a linha de lá termina.
struct IaNaLinhaAParte {
    tx: Sender<PedidoAIa>,
    identidade: String,
}

impl motor::ia::Ia for IaNaLinhaAParte {
    fn pedir(&self, p: &motor::ia::Pedido) -> motor::R<motor::ia::Resposta> {
        let (volta, chega) = channel();
        self.tx.send((p.clone(), volta)).map_err(|_| motor::Erro("IA: a linha da IA fechou; escolha a forma de novo".into()))?;
        chega.recv().map_err(|_| motor::Erro("IA: a linha da IA fechou; escolha a forma de novo".into()))?
    }
    fn identidade(&self) -> String {
        self.identidade.clone()
    }
}

/// A chave da configuração onde a tela guarda quais rotinas rodam sozinhas enquanto o aplicativo está aberto.
/// Nasce vazia: nenhuma roda sozinha até a pessoa ligar a chave dela na tela.
pub const CHAVE_ROTINAS_DA_TELA: &str = motor::motor::CHAVE_ROTINAS_SOZINHAS;

/// De quanto em quanto tempo as rotinas ligadas rodam sozinhas (padrão: um minuto; o ensaio encurta por
/// `PROSPECCAO_ROTINAS_SEGUNDOS`). Em cada rodada, cada rotina dá um passo; quando a leitura da lista de conversas mostra
/// novidade, a mesma rodada continua e abre essas conversas (junção 16). O motor respeita a pausa entre ações, os limites
/// do dia e o «ok» de cada item.
pub fn intervalo_das_rotinas() -> Duration {
    let s = std::env::var("PROSPECCAO_ROTINAS_SEGUNDOS").ok().and_then(|v| v.parse::<u64>().ok()).filter(|v| *v > 0).unwrap_or(60);
    Duration::from_secs(s)
}

/// O intervalo que vale (junção 9, passo 13): o do ensaio, se dado; senão, a escolha de quem usa em Regras › Rotinas
/// (minutos, `rotinas-intervalo`); senão, um minuto.
fn intervalo_que_vale(m: Option<&Motor>) -> Duration {
    if std::env::var("PROSPECCAO_ROTINAS_SEGUNDOS").is_ok() {
        return intervalo_das_rotinas();
    }
    let min = m.and_then(|m| m.cfg("rotinas-intervalo").ok().flatten()).and_then(|t| t.parse::<u64>().ok()).filter(|n| *n >= 1 && *n <= 60).unwrap_or(1);
    // defeito plantado (C60-02): o intervalo fixo no programa, a escolha da pessoa sem efeito
    let min = if mutante("M-T42") { 1 } else { min };
    // junção 15, passo 3 (C60-02): só no ensaio, um minuto da escolha da pessoa vale PROSPECCAO_ROTINAS_MINUTO_MS
    // milissegundos, para medir o intervalo escolhido sem esperar minutos de verdade (o PROSPECCAO_ROTINAS_SEGUNDOS,
    // acima, passa por cima da escolha)
    #[cfg(feature = "ensaio")]
    if let Some(ms) = std::env::var("PROSPECCAO_ROTINAS_MINUTO_MS").ok().and_then(|v| v.parse::<u64>().ok()).filter(|v| *v > 0) {
        return Duration::from_millis(min * ms);
    }
    Duration::from_secs(min * 60)
}

/// Junção 15, passo 3 (C60-02): quantas rodadas das rotinas sozinhas já houve, para o ensaio medir o tempo entre uma e
/// outra (só na ponte de ensaio, na resposta do «estado»).
static RODADAS: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);

/// Quais rotinas a pessoa ligou para rodar sozinhas (as que não estão aqui, ou estão com falso, não rodam).
fn rotinas_da_tela(m: &Motor) -> serde_json::Map<String, Value> {
    m.rotinas_sozinhas()
}
fn roda_sozinha(m: &Motor, r: &str) -> bool {
    mutante("M-R1") || rotinas_da_tela(m).get(r).and_then(|x| x.as_bool()).unwrap_or(false)
}

/// Só para o defeito de propósito M-T1 (o segredo que volta à tela): o último valor ligado, em memória.
static ULTIMO_VALOR: std::sync::Mutex<Option<(Value, String)>> = std::sync::Mutex::new(None);

/// Defeitos de propósito nas rotinas que rodam sozinhas, para provar que o ensaio os pega. Só existem com a
/// característica «ensaio» (a ponte de ensaio); o aplicativo de uso nunca os leva.
fn mutante(_id: &str) -> bool {
    #[cfg(feature = "ensaio")]
    {
        return std::env::var("PROSPECCAO_MUTANTE_TELA").map(|v| v == _id).unwrap_or(false);
    }
    #[cfg(not(feature = "ensaio"))]
    {
        false
    }
}

/// A pasta em que a planilha exportada se grava: a que a pessoa escolheu da última vez; senão, a de Downloads da pessoa
/// (a pasta que o navegador usa para baixar); sem ela, a pasta de dados. Na ponte de ensaio, sem escolha, uma pasta
/// dentro da pasta de dados temporária do ensaio, para o ensaio nunca gravar na pasta de Downloads de quem roda.
fn pasta_de_exportar_em_uso(m: &Motor) -> Result<std::path::PathBuf, String> {
    if let Some(p) = e(m.pasta_de_exportar())? {
        return Ok(p);
    }
    #[cfg(feature = "ensaio")]
    {
        let p = m.pasta.join("exportacoes");
        std::fs::create_dir_all(&p).map_err(|x| x.to_string())?;
        return Ok(p);
    }
    #[allow(unreachable_code)]
    {
        let casa = std::env::var_os("HOME").or_else(|| std::env::var_os("USERPROFILE")).map(std::path::PathBuf::from);
        if let Some(d) = casa.map(|c| c.join("Downloads")).filter(|d| d.is_dir()) {
            return Ok(d);
        }
        Ok(m.pasta.clone())
    }
}

/// O defeito plantado que mora no código da página (M-T18 em diante), só na ponte de ensaio.
fn mutante_da_pagina() -> Value {
    #[cfg(feature = "ensaio")]
    {
        if let Ok(v) = std::env::var("PROSPECCAO_MUTANTE_TELA") {
            let n: u32 = v.strip_prefix("M-T").and_then(|x| x.parse().ok()).unwrap_or(0);
            if n >= 18 {
                return json!(v);
            }
        }
    }
    Value::Null
}

/// Por que as rotinas não rodam sozinhas agora (a chave de parar tudo, o acesso desligado, fora do horário), ou
/// `None` se podem rodar. Vale para as três: nada roda sozinho com qualquer uma dessas paradas.
fn parada_das_rotinas(m: &Motor, ch: &Chaves) -> Option<&'static str> {
    if m.tudo_parado() && !mutante("M-R2") {
        Some("o sistema está parado")
    } else if !ch.acesso_ligado && !mutante("M-R3") {
        Some("o acesso ao LinkedIn está desligado")
    } else if !m.dentro_do_horario(&m.agora()) && !mutante("M-R4") {
        Some("está fora do horário de trabalho")
    } else {
        None
    }
}

/// O que a rotina fez, em português simples, pela resposta do motor.
fn o_que_a_rotina_fez(r: &str, v: &Value) -> (bool, String) {
    let feito = v["feito"].as_bool() == Some(true);
    if !feito && r == "montar-fila" {
        // o motivo próprio da parada, pelo motor (junção 7, passo 1)
        match v["parada"].as_str() {
            Some("parar-tudo") => return (false, "Nada feito: o sistema está parado.".into()),
            Some("rotina-desligada") => return (false, "Nada feito: a rotina está desligada.".into()),
            _ => {}
        }
    }
    if !feito {
        let m = v["motivo"].as_str().map(String::from).or_else(|| v["falha"].as_str().map(|f| format!("o LinkedIn não deixou ({f})"))).unwrap_or_else(|| "nada a fazer agora".into());
        let m = match m.as_str() {
            "nada pronto" => "nada pronto para sair (o que espera o seu «ok» continua esperando)".to_string(),
            "pausa entre ações" => "esperando a pausa entre ações".to_string(),
            "rotina desligada" | "rotina desligada ou parar tudo" => "a rotina está desligada".to_string(),
            "parado ou fora do horário" => "parado ou fora do horário".to_string(),
            _ => m,
        };
        return (false, format!("Nada feito: {m}."));
    }
    let t = match r {
        "montar-fila" => {
            let n = v["criadas"].as_i64().unwrap_or(0);
            if n == 0 { "Fila conferida: nada novo para hoje.".to_string() } else { format!("Fila montada: {n} {}.", if n == 1 { "item novo" } else { "itens novos" }) }
        }
        "enviar" => {
            let tipo = match v["tipo"].as_str().unwrap_or("") {
                "visita" => "uma visita ao perfil",
                "convite" => "um convite",
                "mensagem" => "uma mensagem",
                "retirada" => "a retirada de um convite",
                "resposta" | "classificada" => "uma resposta",
                _ => "um item da fila",
            };
            format!("Saiu {tipo}.")
        }
        _ => match v["leu"].as_str() {
            Some("lista") => format!("Leu a lista de conversas: {} {}.", v["novidades"].as_i64().unwrap_or(0), if v["novidades"].as_i64() == Some(1) { "novidade" } else { "novidades" }),
            Some("convites") => "Leu os convites enviados, para ver quem aceitou.".to_string(),
            Some("aceite") => "Conferiu se um convite foi aceito.".to_string(),
            _ if v.get("abriu").is_some() => format!("Abriu uma conversa com novidade: {} {}.", v["novas"].as_i64().unwrap_or(0), if v["novas"].as_i64() == Some(1) { "mensagem nova" } else { "mensagens novas" }),
            _ => "Leu as respostas.".to_string(),
        },
    };
    // montar a fila sem nada novo conferiu, mas não fez nada: não conta como a última vez que fez algo
    let fez = !(r == "montar-fila" && v["criadas"].as_i64().unwrap_or(0) == 0);
    (fez, t)
}

/// Uma rodada das rotinas que a pessoa ligou para rodar sozinhas: cada uma faz um passo, pela função do motor; nada roda
/// com a chave de parar tudo, com o acesso desligado ou fora do horário. As que a pessoa não ligou não rodam nem aparecem
/// como tentadas. Montar a fila vem primeiro; entre ler as respostas e enviar, vai primeiro a que não agiu por último (o
/// envio, na primeira rodada). Quando a leitura da lista mostra novidade, a mesma rodada continua depois da pausa entre
/// ações e abre essas conversas (`continuacao_da_rodada`).
fn rodar_sozinhas(m: &Motor, ch: &mut Chaves) {
    let agora = motor::tempo::iso(&m.agora());
    let ordem: [&'static str; 3] = if ch.ultima_no_linkedin == Some("enviar") || mutante("M-R5") { ["montar-fila", "ler-respostas", "enviar"] } else { ["montar-fila", "enviar", "ler-respostas"] };
    for r in ordem {
        if !roda_sozinha(m, r) {
            continue;
        }
        rodar_uma(m, ch, r, &agora);
    }
}

/// Um passo de uma rotina, pela função do motor, com o que houve guardado para a tela (a última tentativa e a última vez
/// que fez algo). Devolve se ela fez algo.
fn rodar_uma(m: &Motor, ch: &mut Chaves, r: &'static str, agora: &str) -> bool {
    let reg = match parada_das_rotinas(m, ch) {
        Some(p) => (agora.to_string(), false, format!("Não rodou: {p}.")),
        None => {
            let v = match r {
                "montar-fila" => m.montar_fila(),
                "ler-respostas" => m.ler_respostas(),
                _ => m.enviar(),
            };
            match v {
                Ok(v) => {
                    let (f, t) = o_que_a_rotina_fez(r, &v);
                    if f && r != "montar-fila" {
                        ch.ultima_no_linkedin = Some(r);
                    }
                    if f {
                        ch.feitas.insert(r, (agora.to_string(), t.clone()));
                    }
                    (agora.to_string(), f, t)
                }
                Err(e) => (agora.to_string(), false, format!("Não deu certo: {e}.")),
            }
        }
    };
    let fez = reg.1;
    ch.ultimas.insert(r, reg);
    fez
}

/// Junção 16 (nono acréscimo à nota do gerente à D89, (ao); caso C60-02): depois de uma leitura da lista de conversas que
/// mostrou novidade, a mesma rodada continua até abrir essas conversas, cada uma depois da pausa entre ações, em vez de
/// deixar a abertura para a rodada seguinte. Devolve daqui a quanto tempo (de verdade) a próxima pode abrir, ou `None`
/// quando a rodada acabou: a rotina que lê respostas não roda sozinha, não há conversa com novidade a abrir, ou uma parada
/// (a chave de parar tudo, o acesso desligado, fora do horário, a parada pedida pelo LinkedIn) segura tudo até a próxima
/// rodada. A pausa e as paradas são as do motor (`motivo_para_nao_agir`), as mesmas de qualquer ação.
fn continuacao_da_rodada(m: &Motor, ch: &Chaves) -> Option<Duration> {
    // defeito plantado (C60-02): a abertura deixada para a rodada seguinte, como era até a junção 15
    if mutante("M-T43") || !roda_sozinha(m, "ler-respostas") || parada_das_rotinas(m, ch).is_some() {
        return None;
    }
    if m.conversas_com_novidade_a_abrir().unwrap_or(0) == 0 {
        return None;
    }
    let agora = m.agora();
    match m.motivo_para_nao_agir(&agora) {
        Ok(None) => Some(Duration::ZERO),
        // defeito plantado (C60-02): a abertura na mesma rodada sem esperar a pausa entre ações
        Ok(Some(t)) if t == "pausa entre ações" && mutante("M-T44") => Some(Duration::ZERO),
        Ok(Some(t)) if t == "pausa entre ações" => {
            let fim = m.cfg("proxima-acao-em").ok().flatten().and_then(|p| motor::tempo::ler(&p).ok())?;
            Some(tempo_de_verdade((fim - agora).num_milliseconds().max(0) as u64))
        }
        _ => None,
    }
}

/// Um passo da rodada que continua (junção 16): abre a próxima conversa com novidade, se a pausa já acabou e nenhuma
/// parada a segura; senão, não faz nada (a continuação volta a olhar quando a pausa acabar). Devolve falso quando a
/// rotina tentou e não fez nada (a rodada acaba aí, para nunca tentar sem parar).
fn continuar_a_rodada(m: &Motor, ch: &mut Chaves) -> bool {
    if continuacao_da_rodada(m, ch) != Some(Duration::ZERO) {
        return true;
    }
    if mutante("M-T44") {
        let _ = m.definir("proxima-acao-em", &motor::tempo::iso(&m.agora()));
    }
    let agora = motor::tempo::iso(&m.agora());
    rodar_uma(m, ch, "ler-respostas", &agora)
}

/// O tempo de verdade que corresponde a `ms` milissegundos do relógio do motor: no aplicativo, o mesmo; só no ensaio,
/// com `PROSPECCAO_ROTINAS_MINUTO_MS`, um minuto do motor vale esses milissegundos (a mesma escala do intervalo).
fn tempo_de_verdade(ms: u64) -> Duration {
    #[cfg(feature = "ensaio")]
    if let Some(mm) = std::env::var("PROSPECCAO_ROTINAS_MINUTO_MS").ok().and_then(|v| v.parse::<u64>().ok()).filter(|v| *v > 0) {
        return Duration::from_millis(ms.saturating_mul(mm) / 60_000);
    }
    Duration::from_millis(ms)
}

/// As rotinas como a tela mostra: a chave de rodar sozinha (da tela), a da rotina no motor e a última tentativa.
fn estado_das_rotinas(m: &Motor, ch: &Chaves) -> Vec<Value> {
    motor::motor::ROTINAS
        .iter()
        .map(|r| {
            let u = ch.ultimas.get(r).map(|(h, f, t)| json!({"hora": h, "fez": f, "texto": t}));
            let feita = ch.feitas.get(r).map(|(h, t)| json!({"hora": h, "texto": t}));
            json!({"nome": r, "ligada": m.rotina_ligada(r), "sozinha": roda_sozinha(m, r), "ultima": u, "feita": feita})
        })
        .collect()
}

/// A chave da configuração onde a tela guardava a IA escolhida entre as formas por arquivo (antes da junção 7). Desde
/// a D88 a forma em uso é a do motor (`ia-forma-ativa`), e a tela não escreve mais aqui.
pub const CHAVE_IA_DA_TELA: &str = "tela-ia";
/// A chave da configuração que diz que os primeiros passos já apareceram nesta instalação (na primeira abertura).
pub const CHAVE_PRIMEIROS_PASSOS: &str = "tela-primeiros-passos";

/// O cadastro do aplicativo da agenda (D87), por serviço e tipo de conta, como o motor o diz (`motor::cadastro`): a
/// tela só mostra; nenhum texto do cadastro mora aqui nem na tela.
fn cadastros_do_motor() -> Value {
    let mut v = serde_json::Map::new();
    for s in motor::cadastro::SERVICOS {
        let mut por_tipo = serde_json::Map::new();
        for t in motor::cadastro::TIPOS_DE_CONTA {
            if let Ok(mut c) = motor::cadastro::cadastro_do_aplicativo(s, t) {
                // as páginas oficiais de onde vem cada passo ficam no motor e na entrega: a tela não as mostra
                c.as_object_mut().map(|o| o.remove("fontes"));
                if mutante("M-T15") {
                    // defeito de propósito: a tela escreve o próprio texto do cadastro, na voz da pessoa
                    c["texto_para_a_ia"] = json!(c["texto_para_a_ia"].as_str().unwrap_or("").replace("o meu e-mail", "o seu e-mail").replace("Personal accounts only", "Any Entra ID Tenant + Personal Microsoft accounts"));
                }
                por_tipo.insert(t.to_string(), c);
            }
        }
        v.insert(s.to_string(), Value::Object(por_tipo));
    }
    Value::Object(v)
}

/// Os horários guardados como a tela mostra: os do motor, com o nome da campanha.
fn guardados_para_a_tela(m: &Motor) -> Result<Vec<Value>, String> {
    let nomes = nomes_das_campanhas(m);
    Ok(e(m.horarios_guardados())?.into_iter().map(|mut v| {
        v["campanha_nome"] = json!(nome_campanha(&nomes, v["campanha"].as_i64()));
        v
    }).collect())
}

fn primeira_maiuscula(t: &str) -> String {
    let mut c = t.chars();
    c.next().map(|x| x.to_uppercase().collect::<String>() + c.as_str()).unwrap_or_default()
}

pub type Extra = Box<dyn Fn(&Motor, &str, &Value) -> Option<Result<Value, String>> + Send>;

pub struct Pedido {
    pub nome: String,
    pub args: Value,
    pub volta: Sender<Value>,
}

/// Abre o motor numa linha própria e devolve o canal de pedidos. `extra` atende pedidos que não são da
/// tela (só a ponte de ensaio usa, para o relógio e as rotinas do ensaio). O acesso ao LinkedIn começa
/// SEMPRE desligado (o que `abrir` tiver posto é trocado pelo `AcessoDesligado` antes do primeiro pedido);
/// só o gesto da pessoa na tela («acesso.ligar») o liga, pela fábrica de `encaixes`.
pub fn iniciar<F>(abrir: F, extra: Option<Extra>, encaixes: Encaixes) -> Sender<Pedido>
where
    F: FnOnce() -> motor::R<Motor> + Send + 'static,
{
    let (tx, rx) = channel::<Pedido>();
    std::thread::spawn(move || {
        let mut m = abrir();
        let mut ch = Chaves { acesso_ligado: false, sonda: None, teste_acesso: None, ia_forma: None, teste_ia: None, ultimas: HashMap::new(), ultima_no_linkedin: None, feitas: HashMap::new(), autorizacao: None,
                              estados_ia: Arc::new(Mutex::new(HashMap::new())), entrada: None, ia_aviso: None, conta_lida: None,
                              trabalhos: Arc::new(Mutex::new(HashMap::new())), ia_pronta: Arc::new(Mutex::new(None)) };
        if let Ok(m) = m.as_mut() {
            m.acesso = Box::new(AcessoDesligado);
            m.ia = None;
            if encaixes.ia_ao_abrir {
                ia_inicial(m, &encaixes, &mut ch);
            }
        }
        // as rotinas que a pessoa ligou rodam sozinhas, de intervalo em intervalo, enquanto o aplicativo está aberto
        let mut proxima = Instant::now() + intervalo_que_vale(m.as_ref().ok());
        // junção 16 (nono acréscimo (ao)): quando a rodada continua para abrir as conversas com novidade, a hora de olhar de
        // novo (o fim da pausa entre ações); a continuação nunca passa da próxima rodada
        let mut continua: Option<Instant> = None;
        let olhar_de_novo = |m: &motor::R<Motor>, ch: &Chaves| m.as_ref().ok().and_then(|m| continuacao_da_rodada(m, ch)).map(|d| Instant::now() + d.max(Duration::from_millis(20)));
        loop {
            let alvo = continua.filter(|c| *c < proxima).unwrap_or(proxima);
            let espera = alvo.saturating_duration_since(Instant::now());
            let p = match rx.recv_timeout(espera) {
                Ok(p) => Some(p),
                Err(RecvTimeoutError::Timeout) => None,
                Err(RecvTimeoutError::Disconnected) => break,
            };
            if Instant::now() >= proxima {
                if let Ok(m) = m.as_mut() {
                    rodar_sozinhas(m, &mut ch);
                }
                RODADAS.fetch_add(1, std::sync::atomic::Ordering::SeqCst);
                proxima = Instant::now() + intervalo_que_vale(m.as_ref().ok());
                continua = olhar_de_novo(&m, &ch);
            } else if continua.is_some_and(|c| Instant::now() >= c) {
                let fez = match m.as_mut() {
                    Ok(m) => continuar_a_rodada(m, &mut ch),
                    Err(_) => false,
                };
                continua = if fez { olhar_de_novo(&m, &ch) } else { None };
            }
            let Some(p) = p else { continue };
            let r = match m.as_mut() {
                Err(e) => json!({"ok": false, "erro": format!("O motor não abriu: {e}")}),
                Ok(m) => {
                    let feito = match chaves(m, &encaixes, &mut ch, &p.nome, &p.args) {
                        Some(r) => r,
                        None => extra.as_ref().and_then(|x| x(m, &p.nome, &p.args)).unwrap_or_else(|| atender(m, &p.nome, &p.args)),
                    };
                    let feito = match (p.nome.as_str(), feito) {
                        ("estado", Ok(mut v)) => {
                            v["chaves"] = estado_das_chaves(m, &encaixes, &ch);
                            v["rotinas"] = json!(estado_das_rotinas(m, &ch));
                            v["rotinas_intervalo"] = json!(intervalo_que_vale(Some(&*m)).as_secs());
                            #[cfg(feature = "ensaio")]
                            {
                                v["rotinas_rodadas"] = json!(RODADAS.load(std::sync::atomic::Ordering::SeqCst));
                            }
                            Ok(v)
                        }
                        (_, f) => f,
                    };
                    match feito {
                        Ok(v) => json!({"ok": true, "dado": v}),
                        Err(e) => json!({"ok": false, "erro": e}),
                    }
                }
            };
            let _ = p.volta.send(r);
        }
        // a tela fechou (o canal acabou) com um pedido de autorização esperando: cancela, e a porta de retorno fecha
        if let (Ok(m), Some(p)) = (m.as_ref(), ch.autorizacao.take()) {
            let _ = m.cancelar_autorizacao_da_agenda(&p);
        }
        // e com o «entrar» da IA esperando: o programa para
        if let (Ok(m), Some(p)) = (m.as_ref(), ch.entrada.take()) {
            let _ = m.cancelar_entrada(&p);
        }
    });
    tx
}

/// O pedido que começa a autorização da agenda pelo navegador. A resposta do motor traz a página de autorização
/// (`endereco`), que a casca abre no navegador da pessoa; a tela recebe a mesma página em `endereco_para_copiar`,
/// para mostrar com «Copiar o endereço» enquanto espera (junção 17, passo 2), só se ela não traz segredo.
pub const PEDIDO_AUTORIZAR: &str = "agenda.autorizar";
/// O pedido «Abrir a página de novo» do «entrar» da IA (junção 7): a resposta traz a página que o programa disse ter
/// aberto, que a casca abre no navegador como a da autorização; a tela nunca a recebe.
pub const PEDIDO_ABRIR_ENTRADA: &str = "ia.entrada.abrir";

/// Tira da resposta de «agenda.autorizar» a página de autorização, para a casca abrir no navegador. Na autorização
/// da agenda, a tela recebe a mesma página em `endereco_para_copiar` (décimo acréscimo à nota do gerente à D89, (av):
/// a pessoa pode abri-la no navegador em que está a conta da agenda), só se `endereco_sem_segredo` a aprova; na
/// página de entrada da IA, a tela não a recebe. `None` para qualquer outro pedido ou resposta de erro.
pub fn tirar_endereco_da_autorizacao(nome: &str, r: &mut Value) -> Option<String> {
    if nome != PEDIDO_AUTORIZAR && nome != PEDIDO_ABRIR_ENTRADA {
        return None;
    }
    let endereco = r.get_mut("dado").and_then(|d| d.as_object_mut()).and_then(|o| o.remove("endereco")).and_then(|x| x.as_str().map(String::from))?;
    // (o defeito plantado M-T7 põe o segredo no endereço e pula a conferência)
    if nome == PEDIDO_AUTORIZAR && (motor::autorizar::endereco_sem_segredo(&endereco) || mutante("M-T7")) {
        r["dado"]["endereco_para_copiar"] = json!(endereco);
    }
    Some(endereco)
}

/// O prazo da autorização no ensaio (`PROSPECCAO_PRAZO_AUTORIZACAO`, em segundos), para provar «o prazo acabou» sem
/// esperar os cinco minutos do motor. Só existe com a característica «ensaio»; o aplicativo de uso usa o prazo do motor.
fn prazo_de_ensaio() -> Option<u64> {
    #[cfg(feature = "ensaio")]
    {
        return std::env::var("PROSPECCAO_PRAZO_AUTORIZACAO").ok().and_then(|v| v.parse().ok());
    }
    #[cfg(not(feature = "ensaio"))]
    {
        None
    }
}

/// Os valores que a pessoa digitou para autorizar (identificador, segredo, locatário): só os preenchidos, sem espaço
/// nas pontas. Nada mais vai ao motor.
fn valores_de_autorizar(a: &Value) -> Value {
    let o = a.get("valores").and_then(|x| x.as_object()).cloned().unwrap_or_default();
    Value::Object(o.into_iter().filter_map(|(k, v)| v.as_str().map(str::trim).filter(|t| !t.is_empty()).map(|t| (k, json!(t)))).collect())
}

fn agora_curto(m: &Motor) -> String {
    let t = motor::tempo::iso(&m.agora());
    t.get(11..16).unwrap_or("").to_string()
}

/// A IA ao abrir (junção 7; D88): só a forma de partida que a pessoa ativou pela tela (o programa do Claude ou do Codex
/// pela assinatura, ou o comando conferido), conferida de novo com o programa pelo motor (`ligar_ia_guardada`). A que
/// deixou de estar pronta não liga, e a frase do motor fica para a tela dizer por quê. As formas por arquivo (a
/// configuração `ia` e a pasta `formas-de-ia/`) não aparecem nem ligam pela tela: continuam para quem configura por
/// comando.
fn ia_inicial(m: &mut Motor, _enc: &Encaixes, ch: &mut Chaves) {
    match m.ligar_ia_guardada() {
        Ok(v) if v["ativa"].is_string() => ch.ia_forma = v["ativa"].as_str().map(String::from),
        Ok(v) if v.get("forma").map(|x| x.is_string()).unwrap_or(false) => ch.ia_aviso = v["frase"].as_str().map(|f| format!("A IA escolhida não ligou ao abrir: {f}")),
        _ => {}
    }
}

/// O nome que a tela mostra para a forma de IA em uso.
fn nome_da_forma_em_uso(m: &Motor, ch: &Chaves) -> Option<String> {
    let f = ch.ia_forma.as_deref()?;
    let formas = m.formas_de_ia();
    formas.as_array().and_then(|v| v.iter().find(|x| x["id"] == f)).and_then(|x| x["nome"].as_str()).map(String::from)
}

/// O modelo e o esforço que o sistema pede à forma de IA em uso, ditos como fato (ordem prospeccao-erros-e-modelo-da-ia@1,
/// passo 7; só a forma do programa do Claude os tem).
fn modelo_da_forma_em_uso(m: &Motor, ch: &Chaves) -> Option<String> {
    let f = ch.ia_forma.as_deref()?;
    let formas = m.formas_de_ia();
    formas.as_array().and_then(|v| v.iter().find(|x| x["id"] == f)).and_then(|x| x["modelo"].as_str()).map(String::from)
}

/// A forma em uso deixou de estar ativa no motor (por exemplo, o «Sair» rodou numa linha à parte e desativou): a tela
/// solta a IA também, para nada ir a um programa que a pessoa tirou.
fn sincronizar_ia(m: &mut Motor, ch: &mut Chaves) {
    let Some(f) = ch.ia_forma.clone() else { return };
    let ativa = m.forma_de_ia_ativa().ok().and_then(|v| v["forma"].as_str().map(String::from));
    if ativa.as_deref() != Some(f.as_str()) {
        m.ia = None;
        ch.ia_forma = None;
    }
}

/// A forma em uso que o próprio programa passou a dizer entrada por chave de API (a pergunta em segundo plano, ou o
/// «entrar» que terminou assim): a tela desliga a IA na hora, para nenhum pedido sair cobrado por uso antes da próxima
/// reconferência do motor (D88), e guarda a frase do motor para dizer por quê.
fn soltar_ia_por_chave(m: &mut Motor, ch: &mut Chaves) {
    let Some(f) = ch.ia_forma.clone() else { return };
    let v = ch.estados_ia.lock().unwrap().get(&f).cloned();
    let Some(v) = v.filter(|v| (v["estado"] == "por-chave-de-api" || v["estado"] == "por-token" || v["estado"] == "por-nuvem") && v["conferindo"] != true) else { return };
    if m.desativar_ia(Chamador::Tela).is_ok() {
        m.ia = None;
        ch.ia_forma = None;
        ch.ia_aviso = v["frase"].as_str().map(|f| format!("A IA foi desligada: {f}"));
        marcar_ativa(&ch.estados_ia, None);
    }
}

/// Pergunta o estado de uma forma (ou roda o «Sair» dela) numa linha de execução à parte, com um motor próprio aberto
/// na mesma pasta de dados (o banco aceita mais de uma leitura ao mesmo tempo): a pergunta ao programa pode levar até
/// 20 s, e o motor da tela continua atendendo. Enquanto roda, o estado guardado diz `conferindo: true`.
fn conferir_forma(m: &Motor, pasta: PathBuf, forma: &str, sair: bool, estados: &Arc<Mutex<HashMap<String, Value>>>) {
    {
        let mut g = estados.lock().unwrap();
        let mut v = g.get(forma).cloned().unwrap_or_else(|| json!({"forma": forma}));
        if v["conferindo"] == true {
            return; // já está perguntando
        }
        v["conferindo"] = json!(true);
        v["saindo"] = json!(sair);
        g.insert(forma.to_string(), v);
    }
    let guardar = |estados: &Arc<Mutex<HashMap<String, Value>>>, forma: &str, r: Result<Value, String>| {
        let v = match r {
            Ok(mut v) => {
                v["conferindo"] = json!(false);
                v
            }
            Err(x) => json!({"forma": forma, "estado": "nao-sei", "conferindo": false, "pode_entrar": true, "pode_sair": false, "pode_usar": false, "ativa": false,
                             "frase": format!("Não consegui conferir agora: {x}"), "o_que_fazer": ""}),
        };
        estados.lock().unwrap().insert(forma.to_string(), v);
    };
    if mutante("M-T9") {
        // defeito de propósito: a pergunta roda no fio do motor da tela, que para de atender até o programa responder
        let r = if sair { Err("o «Sair» no fio do motor".to_string()) } else { m.estado_da_forma_de_ia(forma).map_err(|x| x.0) };
        guardar(estados, forma, r);
        return;
    }
    let (estados, forma) = (estados.clone(), forma.to_string());
    std::thread::spawn(move || {
        let r = Motor::abrir(pasta, Arc::new(motor::tempo::RelogioSistema), Box::new(AcessoDesligado), None, None).map_err(|x| x.0).and_then(|mut m2| {
            if sair {
                m2.sair_da_forma_de_ia(&forma, Chamador::Tela).map_err(|x| x.0)
            } else {
                m2.estado_da_forma_de_ia(&forma).map_err(|x| x.0)
            }
        });
        guardar(&estados, &forma, r);
    });
}

/// Abre um motor próprio na mesma pasta de dados, para a linha à parte (como a pergunta de estado).
fn motor_a_parte(pasta: PathBuf) -> Result<Motor, String> {
    Motor::abrir(pasta, Arc::new(motor::tempo::RelogioSistema), Box::new(AcessoDesligado), None, None).map_err(|x| x.0)
}

/// Marca um trabalho da IA como rodando; `false` se já está rodando (um por vez de cada tipo).
fn comecar_trabalho(trabalhos: &Arc<Mutex<HashMap<String, Value>>>, tipo: &str, andamento: Value) -> bool {
    let mut g = trabalhos.lock().unwrap();
    if g.get(tipo).map(|v| v["rodando"] == true).unwrap_or(false) {
        return false;
    }
    let mut v = andamento;
    v["rodando"] = json!(true);
    g.insert(tipo.to_string(), v);
    true
}

fn terminar_trabalho(trabalhos: &Arc<Mutex<HashMap<String, Value>>>, tipo: &str, mut v: Value) {
    v["rodando"] = json!(false);
    v["recolher"] = json!(true);
    trabalhos.lock().unwrap().insert(tipo.to_string(), v);
}

/// «Usar esta IA» numa linha à parte (junção 8, passo 7): o motor de lá confere de novo com o programa e ativa a forma
/// (até 20 s com um programa que demora); deu certo, a linha fica servindo os pedidos à IA e o motor da tela a põe em
/// uso no próximo pedido (`recolher_trabalhos`). Enquanto isso, a tela atende os outros gestos.
fn usar_a_parte(pasta: PathBuf, forma: &str, ch: &Chaves) -> bool {
    let rotulo = json!({"forma": forma, "frase": "Conferindo com o programa antes de usar…"});
    if !comecar_trabalho(&ch.trabalhos, "usar", rotulo) {
        return false;
    }
    let (trabalhos, pronta, forma) = (ch.trabalhos.clone(), ch.ia_pronta.clone(), forma.to_string());
    let (tx, rx) = channel::<PedidoAIa>();
    std::thread::spawn(move || {
        let r = motor_a_parte(pasta).and_then(|mut m2| m2.ativar_forma_de_ia(&forma, Chamador::Tela).map(|v| (m2, v)).map_err(|x| x.0));
        match r {
            Ok((m2, v)) => {
                let identidade = m2.ia_em_uso().map(|i| i.identidade()).unwrap_or_default();
                *pronta.lock().unwrap() = Some((forma.clone(), IaNaLinhaAParte { tx, identidade }));
                terminar_trabalho(&trabalhos, "usar", json!({"forma": forma, "ok": true, "frase": v["frase"]}));
                // a linha fica servindo os pedidos à IA até a peça da tela sair de cena
                for (p, volta) in rx {
                    // junção 11, passo 3: a IA desligada por outra abertura (o comando) não recebe mais nada
                    let r = match m2.ia_em_uso() {
                        Some(ia) => ia.pedir(&p),
                        None => Err(motor::Erro("IA: desligada".into())),
                    };
                    let _ = volta.send(r);
                }
            }
            Err(x) => terminar_trabalho(&trabalhos, "usar", json!({"forma": forma, "ok": false, "frase": primeira_maiuscula(x.trim_start_matches("IA: "))})),
        }
    });
    true
}

/// «Testar a IA» numa linha à parte: o motor de lá liga a forma em uso (conferindo com o programa) e faz o pedido de
/// teste, sem dado de ninguém (até 3 minutos com a IA que demora).
fn testar_a_parte(pasta: PathBuf, ch: &Chaves) -> bool {
    if !comecar_trabalho(&ch.trabalhos, "testar", json!({"frase": "Esperando a IA responder ao teste…"})) {
        return false;
    }
    let trabalhos = ch.trabalhos.clone();
    std::thread::spawn(move || {
        let r = motor_a_parte(pasta).and_then(|mut m2| {
            m2.ligar_ia_guardada().map_err(|x| x.0)?;
            let ia = m2.ia_em_uso().ok_or("A IA escolhida não está pronta agora.")?;
            let mut p = motor::ia::Pedido::simples(motor::ia::Tipo::Escrever, "teste");
            p.regras = vec!["Isto é só um teste da ligação com a IA, sem contato de verdade: responda apenas «Tudo certo.».".into()];
            p.contato = "teste".into();
            Ok(match ia.pedir(&p) {
                Ok(motor::ia::Resposta::Texto { texto, .. }) => (true, texto.chars().take(300).collect::<String>()),
                Ok(motor::ia::Resposta::PassoAoHumano { motivo }) => (true, format!("A IA passou para você: {motivo}")),
                Ok(_) => (true, "A IA respondeu, num formato diferente do pedido.".into()),
                Err(x) => (false, erro_da_ia(&x.to_string())),
            })
        });
        let (ok, msg) = r.unwrap_or_else(|x| (false, x));
        terminar_trabalho(&trabalhos, "testar", json!({"ok": ok, "mensagem": msg}));
    });
    true
}

/// «Medir a taxa de erro da IA» numa linha à parte (junção 9, passo 1): o motor de lá liga a IA em uso e pede a ela as
/// 16 linhas do conjunto de texto livre (com a IA de verdade pode levar minutos); a medição fica no banco, à espera do
/// juízo da pessoa e do «Gravar».
fn medir_a_parte(pasta: PathBuf, ch: &Chaves) -> bool {
    if !comecar_trabalho(&ch.trabalhos, "medir", json!({"frase": "Medindo: a IA está escrevendo as 16 mensagens de teste…"})) {
        return false;
    }
    let trabalhos = ch.trabalhos.clone();
    std::thread::spawn(move || {
        let r = motor_a_parte(pasta).and_then(|mut m2| {
            m2.ligar_ia_guardada().map_err(|x| x.0)?;
            m2.medir_taxa(Chamador::Tela).map_err(|x| x.0)
        });
        let v = match r {
            Ok(_) => json!({"ok": true, "frase": "Medição feita. Confira cada caso abaixo e julgue os que pedem o seu juízo."}),
            Err(x) => json!({"ok": false, "frase": primeira_maiuscula(&x)}),
        };
        terminar_trabalho(&trabalhos, "medir", v);
    });
    true
}

/// «Conferir e guardar» do comando digitado numa linha à parte: o motor de lá faz o teste inofensivo e só guarda o
/// comando se a IA responder (até 3 minutos).
fn comando_a_parte(pasta: PathBuf, texto: &str, ch: &Chaves) -> bool {
    if !comecar_trabalho(&ch.trabalhos, "comando", json!({"frase": "Testando o comando: esperando a IA responder…"})) {
        return false;
    }
    let (trabalhos, texto) = (ch.trabalhos.clone(), texto.to_string());
    std::thread::spawn(move || {
        let v = match motor_a_parte(pasta).and_then(|m2| m2.definir_comando_de_ia(&json!(texto), Chamador::Tela).map_err(|x| x.0)) {
            Ok(v) => json!({"ok": true, "frase": v["frase"], "resposta": v["resposta"]}),
            Err(x) => json!({"ok": false, "frase": primeira_maiuscula(&x)}),
        };
        terminar_trabalho(&trabalhos, "comando", v);
    });
    true
}

/// A leitura do andamento do «entrar» numa linha à parte: devolve o andamento se ele chega num instante (o caso de
/// todo segundo, enquanto a pessoa entra) ou já tinha chegado; `None` enquanto a leitura demora (o fim do «entrar»,
/// que pergunta o estado ao programa).
fn ler_entrada_a_parte(pasta: PathBuf, pedido: &str, ch: &Chaves) -> Option<Value> {
    {
        let mut g = ch.trabalhos.lock().unwrap();
        if let Some(v) = g.get("entrada").filter(|v| v["pedido"] == pedido) {
            if v["rodando"] == true {
                return None;
            }
            if v["recolher"] == true {
                let r = v["andamento"].clone();
                g.remove("entrada");
                return Some(r);
            }
        }
    }
    if !comecar_trabalho(&ch.trabalhos, "entrada", json!({"pedido": pedido})) {
        return None;
    }
    let (trabalhos, pedido_) = (ch.trabalhos.clone(), pedido.to_string());
    let (tx, rx) = channel::<()>();
    std::thread::spawn(move || {
        let r = motor_a_parte(pasta).and_then(|m2| m2.andamento_da_entrada(&pedido_).map_err(|x| x.0));
        let v = match r {
            Ok(v) => v,
            Err(x) => json!({"pedido": pedido_, "andamento": "falhou", "terminou": true, "frase": primeira_maiuscula(&x)}),
        };
        let forma = v["forma"].clone();
        terminar_trabalho(&trabalhos, "entrada", json!({"pedido": pedido_, "forma": forma, "andamento": v}));
        let _ = tx.send(());
    });
    let _ = rx.recv_timeout(Duration::from_millis(400));
    let mut g = ch.trabalhos.lock().unwrap();
    match g.get("entrada") {
        Some(v) if v["rodando"] == false && v["pedido"] == pedido => {
            let r = v["andamento"].clone();
            g.remove("entrada");
            Some(r)
        }
        _ => None,
    }
}

/// O que terminou na linha à parte entra na tela: a IA ativada passa a ser a do motor da tela; o resultado do teste
/// vira o «teste» de sempre. Roda antes de cada pedido.
fn recolher_trabalhos(m: &mut Motor, ch: &mut Chaves) {
    if let Some((forma, ia)) = ch.ia_pronta.lock().unwrap().take() {
        m.por_ia(Box::new(ia));
        ch.ia_forma = Some(forma.clone());
        ch.ia_aviso = None;
        ch.teste_ia = None;
        marcar_ativa(&ch.estados_ia, Some(&forma));
    }
    let teste = {
        let mut g = ch.trabalhos.lock().unwrap();
        match g.get_mut("testar") {
            Some(v) if v["recolher"] == true => {
                v["recolher"] = json!(false);
                Some((v["ok"] == true, v["mensagem"].as_str().unwrap_or("").to_string()))
            }
            _ => None,
        }
    };
    if let Some((ok, msg)) = teste {
        ch.teste_ia = Some((ok, agora_curto(m), msg));
    }
}

/// A taxa medida, a medição em curso e o andamento de «Medir», como a tela mostra (junção 9, passo 1).
fn taxa_para_a_tela(m: &Motor, ch: &Chaves) -> Result<Value, String> {
    let mut v = e(m.taxa_medida())?;
    v["em_curso"] = json!(e(m.medicao_em_curso())?);
    v["medir"] = ch.trabalhos.lock().unwrap().get("medir").cloned().unwrap_or(Value::Null);
    Ok(v)
}

/// Os trabalhos da IA como a tela mostra: o que roda (com a frase do andamento) e o último resultado de cada um.
fn trabalhos_para_a_tela(ch: &Chaves) -> Value {
    json!(ch.trabalhos.lock().unwrap().iter().map(|(k, v)| (k.clone(), v.clone())).collect::<serde_json::Map<String, Value>>())
}

/// Depois de usar ou desligar: a forma ativa mudou, e os estados guardados dizem qual está em uso.
fn marcar_ativa(estados: &Arc<Mutex<HashMap<String, Value>>>, ativa: Option<&str>) {
    for (f, v) in estados.lock().unwrap().iter_mut() {
        let a = ativa == Some(f.as_str());
        v["ativa"] = json!(a);
        let pronta = v["estado"] == "pela-assinatura" || v["estado"] == "conferido";
        v["pode_usar"] = json!(pronta && !a);
    }
}

/// As formas de IA como a tela mostra (D88: só as três de partida, nenhuma por chave de API, token ou arquivo), com o
/// estado de cada uma: o do Claude e o do Codex, o último perguntado em segundo plano; o do comando, lido na hora.
fn formas_de_ia_para_a_tela(m: &Motor, ch: &Chaves) -> Value {
    let mut formas = m.formas_de_ia();
    if mutante("M-T11") {
        // defeito de propósito: a tela passa adiante uma forma de IA por chave de API, com o campo da chave
        if let Some(a) = formas.as_array_mut() {
            a.push(json!({"id": "chave", "nome": "Claude, por chave de API", "tipo": "comando", "entrar": false, "sair": false, "pede": "A chave de API.", "explicacao": "Cobra por uso.",
                          "campos": [{"nome": "chave", "rotulo": "Chave de API", "segredo": true, "opcional": false}]}));
        }
    }
    let mut estados = ch.estados_ia.lock().unwrap().clone();
    if let Ok(v) = m.estado_da_forma_de_ia(motor::formas_de_ia::FORMA_COMANDO) {
        estados.insert(motor::formas_de_ia::FORMA_COMANDO.to_string(), v);
    }
    let teste = ch.teste_ia.as_ref().map(|(ok, hora, msg)| json!({"ok": ok, "hora": hora, "mensagem": msg}));
    json!({"formas": formas, "estados": estados, "ativa": m.forma_de_ia_ativa().unwrap_or(json!({})), "ligada": m.ia_em_uso().is_some(),
           "entrada": ch.entrada, "aviso": ch.ia_aviso, "teste": teste, "trabalhos": trabalhos_para_a_tela(ch),
           // passo 6 (ordem prospeccao-desenho-telas-nomes-e-textos@2): a forma usada por último, para o interruptor ligar
           "ultima": m.ultima_forma_de_ia().ok().flatten()})
}

/// O prazo do «entrar» no ensaio (`PROSPECCAO_PRAZO_ENTRAR`, em segundos), para provar «o prazo acabou» sem esperar os
/// cinco minutos do motor. Só existe com a característica «ensaio».
fn prazo_de_entrar_de_ensaio() -> Option<u64> {
    #[cfg(feature = "ensaio")]
    {
        return std::env::var("PROSPECCAO_PRAZO_ENTRAR").ok().and_then(|v| v.parse().ok());
    }
    #[cfg(not(feature = "ensaio"))]
    {
        None
    }
}

/// O que fazer quando a extensão não respondeu, em português simples (o motivo cru não vai à tela).
pub fn o_que_fazer_sem_extensao(motivo: &str) -> String {
    let m = motivo.to_lowercase();
    if m.contains("ponte") && (m.contains("não está aberta") || m.contains("nao esta aberta") || m.contains("não respondeu")) {
        "A extensão não respondeu: o Chrome com a extensão da Prospecção não está aberto, ou a extensão está desligada, ou o LinkedIn não está entrado.".into()
    } else {
        format!("A extensão não respondeu no prazo ({} segundos).", motor::motor::PRAZO_CURTO_DE_RESPONDER_S)
    }
}

fn testar_acesso(m: &Motor, ch: &mut Chaves) {
    let Some(s) = ch.sonda.as_ref() else { return };
    let v = s(m);
    ch.teste_acesso = Some(if v["respondendo"].as_bool() == Some(true) {
        (true, agora_curto(m), String::new())
    } else {
        (false, agora_curto(m), o_que_fazer_sem_extensao(v["motivo"].as_str().unwrap_or("")))
    });
}

fn estado_das_chaves(m: &Motor, enc: &Encaixes, ch: &Chaves) -> Value {
    let teste = |t: &Option<(bool, String, String)>| t.as_ref().map(|(ok, hora, msg)| json!({"ok": ok, "hora": hora, "mensagem": msg}));
    json!({
        "acesso": {"ligado": ch.acesso_ligado, "pode_ligar": enc.acesso.is_some(), "teste": teste(&ch.teste_acesso), "conta": ch.conta_lida},
        "ia": {"ligada": m.ia_em_uso().is_some(), "forma": ch.ia_forma, "nome": nome_da_forma_em_uso(m, ch), "modelo": modelo_da_forma_em_uso(m, ch), "teste": teste(&ch.teste_ia), "aviso": ch.ia_aviso},
    })
}

/// O erro da IA dito em português simples.
pub fn erro_da_ia(e: &str) -> String {
    let t = e.trim_start_matches("IA: ");
    if let Some(c) = t.strip_prefix("o comando saiu com erro (").and_then(|x| x.strip_suffix(')')) {
        let codigo = c.rsplit(' ').next().unwrap_or("");
        return format!("a IA terminou com erro (código {codigo}). Confira a forma escolhida e tente de novo.");
    }
    if t.starts_with("não consegui rodar o comando configurado") {
        return "o programa da IA não foi achado nesta máquina. Confira a forma escolhida.".into();
    }
    if t.starts_with("passou do tempo-limite") {
        return format!("a IA não respondeu a tempo ({}).", t.trim_start_matches("passou do tempo-limite de "));
    }
    t.to_string()
}

/// Os pedidos das chaves (acesso e IA), que mexem no motor: `None` se o pedido não é delas.
fn chaves(m: &mut Motor, enc: &Encaixes, ch: &mut Chaves, nome: &str, a: &Value) -> Option<Result<Value, String>> {
    recolher_trabalhos(m, ch);
    sincronizar_ia(m, ch);
    soltar_ia_por_chave(m, ch);
    let r = match nome {
        "acesso.ligar" => (|| {
            if b(a, "ligado")? {
                let f = enc.acesso.as_ref().ok_or("Este modo foi aberto sem o acesso ao LinkedIn. Para ligar, feche e abra de novo com o acesso permitido.")?;
                let (acesso, sonda) = f(m)?;
                m.acesso = acesso;
                ch.sonda = Some(sonda);
                ch.acesso_ligado = true;
                testar_acesso(m, ch);
                // a conta entrada, perguntada ao acesso na hora (o motor a guarda como o envio guardaria)
                ch.conta_lida = if mutante("M-T13") { None } else { m.perguntar_conta_entrada().ok() };
            } else {
                m.acesso = Box::new(AcessoDesligado);
                ch.sonda = None;
                ch.acesso_ligado = false;
                ch.teste_acesso = None;
                ch.conta_lida = None;
            }
            Ok(estado_das_chaves(m, enc, ch))
        })(),
        "acesso.testar" => {
            if !ch.acesso_ligado {
                Err("O acesso ao LinkedIn está desligado. Ligue-o antes de testar.".to_string())
            } else {
                testar_acesso(m, ch);
                Ok(estado_das_chaves(m, enc, ch))
            }
        }
        // ---------- a IA pela tela (junção 7; D81, D88): só as formas de partida do motor ----------
        "ia.formas" => Ok(formas_de_ia_para_a_tela(m, ch)),
        // «Conferir de novo»: pergunta o estado do Claude e do Codex em segundo plano (a tela mostra «Conferindo…»)
        "ia.conferir" => {
            let pasta = m.pasta.clone();
            let pedidas: Vec<String> = match a.get("forma").and_then(|x| x.as_str()) {
                Some(f) => vec![f.to_string()],
                None => vec![motor::formas_de_ia::FORMA_CLAUDE.into(), motor::formas_de_ia::FORMA_CODEX.into()],
            };
            for f in pedidas.iter().filter(|f| f.as_str() != motor::formas_de_ia::FORMA_COMANDO) {
                conferir_forma(m, pasta.clone(), f, false, &ch.estados_ia);
            }
            Ok(formas_de_ia_para_a_tela(m, ch))
        }
        // «Entrar»: o próprio programa abre a página de entrada no navegador da pessoa; a tela lê o andamento
        "ia.entrar" => (|| {
            let forma = s(a, "forma")?;
            if let Some(p) = ch.entrada.take() {
                let _ = m.cancelar_entrada(&p);
            }
            let mut v = match prazo_de_entrar_de_ensaio() {
                Some(p) => e(m.entrar_na_forma_de_ia_em(forma, p, Chamador::Tela))?,
                None => e(m.entrar_na_forma_de_ia(forma, Chamador::Tela))?,
            };
            ch.entrada = v["pedido"].as_str().map(String::from);
            v.as_object_mut().map(|o| o.remove("endereco"));
            Ok(v)
        })(),
        // o andamento, lido a cada segundo: a frase do motor; a página que o programa abriu nunca vem à tela (só se há)
        "ia.entrada" => (|| {
            let p = s(a, "pedido")?;
            // junção 8, passo 7: o fim do «entrar» pergunta o estado ao programa (até 20 s): a leitura roda numa linha
            // à parte, e a tela espera por ela só um instante; se demorar, diz «Conferindo a conta entrada…» e lê de
            // novo no próximo segundo (o defeito de propósito M-T14 lê no fio do motor da tela)
            let mut v = if mutante("M-T14") { e(m.andamento_da_entrada(p))? } else {
                match ler_entrada_a_parte(m.pasta.clone(), p, ch) {
                    Some(v) => v,
                    None => return Ok(json!({"pedido": p, "andamento": "esperando", "conferindo": true, "terminou": false, "tem_endereco": false,
                                             "frase": "O programa terminou a entrada: conferindo com ele a conta entrada…"})),
                }
            };
            let tem = v.as_object_mut().and_then(|o| o.remove("endereco")).is_some();
            v["tem_endereco"] = json!(tem);
            if v["terminou"] == true {
                if ch.entrada.as_deref() == Some(p) {
                    ch.entrada = None;
                }
                // terminar o «entrar» não liga a IA: a pessoa escolhe «Usar esta IA» (o defeito de propósito M-T10 liga)
                let forma = v["forma"].as_str().unwrap_or("").to_string();
                if mutante("M-T10") && v["andamento"] == "entrou" {
                    if e(m.ativar_forma_de_ia(&forma, Chamador::Tela)).is_ok() {
                        ch.ia_forma = Some(forma.clone());
                    }
                }
                if v["andamento"] == "por-chave-de-api" {
                    ch.estados_ia.lock().unwrap().insert(forma.clone(), json!({"forma": forma, "estado": "por-chave-de-api", "frase": v["frase"], "conferindo": false}));
                    soltar_ia_por_chave(m, ch);
                }
                let pasta = m.pasta.clone();
                conferir_forma(m, pasta, &forma, false, &ch.estados_ia);
            }
            Ok(v)
        })(),
        // «Abrir a página de novo»: a casca tira o endereço da resposta e o abre no navegador (a tela nunca o recebe)
        "ia.entrada.abrir" => (|| {
            let p = s(a, "pedido")?;
            let v = e(m.andamento_da_entrada(p))?;
            match v["endereco"].as_str() {
                Some(end) => Ok(json!({"pedido": p, "endereco": end})),
                None => Err("O programa não disse que página abriu.".into()),
            }
        })(),
        "ia.entrada.cancelar" => (|| {
            let p = a.get("pedido").and_then(|x| x.as_str()).map(String::from).or_else(|| ch.entrada.clone());
            let Some(p) = p else { return Ok(json!({"andamento": "nenhum", "terminou": true})) };
            if ch.entrada.as_deref() == Some(p.as_str()) {
                ch.entrada = None;
            }
            e(m.cancelar_entrada(&p))
        })(),
        // «Sair»: o «sair» do próprio programa, em segundo plano (pode levar até 30 s); desativa a forma se estava em uso
        "ia.sair" => {
            let forma = s(a, "forma").map(String::from);
            match forma {
                Ok(f) => {
                    let pasta = m.pasta.clone();
                    conferir_forma(m, pasta, &f, true, &ch.estados_ia);
                    Ok(formas_de_ia_para_a_tela(m, ch))
                }
                Err(x) => Err(x),
            }
        }
        // «Usar esta IA»: ativar é ato da pessoa; o motor confere de novo com o programa e recusa a que não está pronta
        // (junção 8, passo 7: numa linha à parte; o defeito de propósito M-T14 roda no fio do motor da tela)
        "ia.usar" => (|| {
            let forma = s(a, "forma")?;
            if mutante("M-T14") {
                let v = e(m.ativar_forma_de_ia(forma, Chamador::Tela))?;
                ch.ia_forma = Some(forma.to_string());
                marcar_ativa(&ch.estados_ia, Some(forma));
                return Ok(v);
            }
            usar_a_parte(m.pasta.clone(), forma, ch);
            Ok(formas_de_ia_para_a_tela(m, ch))
        })(),
        "ia.desligar" => (|| {
            ch.ia_pronta.lock().unwrap().take();
            let v = e(m.desativar_ia(Chamador::Tela))?;
            m.ia = None;
            ch.ia_forma = None;
            ch.teste_ia = None;
            marcar_ativa(&ch.estados_ia, None);
            Ok(v)
        })(),
        // «Conferir e guardar» do comando digitado: o motor faz o teste inofensivo e só guarda se a IA responder
        "ia.comando" => (|| {
            let texto = s(a, "comando")?;
            if mutante("M-T14") {
                return e(m.definir_comando_de_ia(&json!(texto), Chamador::Tela));
            }
            if texto.trim().is_empty() {
                return Err("Digite o comando que chama a sua IA.".into());
            }
            comando_a_parte(m.pasta.clone(), texto, ch);
            Ok(formas_de_ia_para_a_tela(m, ch))
        })(),
        "ia.testar" => (|| {
            if m.ia_em_uso().is_none() {
                return Err("A IA está desligada. Ligue-a antes de testar.".into());
            }
            if !mutante("M-T14") {
                ch.teste_ia = None;
                testar_a_parte(m.pasta.clone(), ch);
                return Ok(estado_das_chaves(m, enc, ch));
            }
            let ia = m.ia_em_uso().ok_or("A IA está desligada. Ligue-a antes de testar.")?;
            let mut p = motor::ia::Pedido::simples(motor::ia::Tipo::Escrever, "teste");
            p.regras = vec!["Isto é só um teste da ligação com a IA, sem contato de verdade: responda apenas «Tudo certo.».".into()];
            p.contato = "teste".into();
            ch.teste_ia = Some(match ia.pedir(&p) {
                Ok(motor::ia::Resposta::Texto { texto, .. }) => (true, agora_curto(m), texto.chars().take(300).collect()),
                Ok(motor::ia::Resposta::PassoAoHumano { motivo }) => (true, agora_curto(m), format!("A IA passou para você: {motivo}")),
                Ok(_) => (true, agora_curto(m), "A IA respondeu, num formato diferente do pedido.".into()),
                Err(x) => (false, agora_curto(m), erro_da_ia(&x.to_string())),
            });
            Ok(estado_das_chaves(m, enc, ch))
        })(),
        "taxa" => taxa_para_a_tela(m, ch),
        "taxa.medir" => (|| {
            if m.ia_em_uso().is_none() {
                return Err("Ligue a IA antes de medir: a taxa vale para a IA em uso.".into());
            }
            if mutante("M-T17") {
                // defeito plantado: a tela grava a taxa sem medir
                e(m.gravar_taxa(0, 16, Chamador::Tela))?;
                return taxa_para_a_tela(m, ch);
            }
            e(m.descartar_medicao())?;
            medir_a_parte(m.pasta.clone(), ch);
            taxa_para_a_tela(m, ch)
        })(),
        "taxa.julgar" => (|| {
            e(m.julgar_linha_da_medicao(s(a, "id")?, b(a, "certo")?, Chamador::Tela))?;
            taxa_para_a_tela(m, ch)
        })(),
        "taxa.gravar" => (|| {
            e(m.gravar_medicao(Chamador::Tela))?;
            taxa_para_a_tela(m, ch)
        })(),
        "taxa.descartar" => (|| {
            e(m.descartar_medicao())?;
            taxa_para_a_tela(m, ch)
        })(),
        "busca.trazer" => trazer_da_busca(m, a),
        // ---------- autorizar a agenda pelo navegador (D86 e o complemento): o caminho preferido da ligação por API ----------
        // o começo: o motor abre a porta de retorno e devolve a página de autorização, que a casca tira da resposta e
        // abre no navegador (`tirar_endereco_da_autorizacao`); um pedido por vez
        "agenda.autorizar" => (|| {
            let opcao = s(a, "opcao")?;
            if let Some(p) = ch.autorizacao.take() {
                let _ = m.cancelar_autorizacao_da_agenda(&p);
            }
            let v = match prazo_de_ensaio() {
                Some(s) => e(m.comecar_autorizacao_da_agenda_em(opcao, &valores_de_autorizar(a), s, Chamador::Tela))?,
                None => e(m.comecar_autorizacao_da_agenda(opcao, &valores_de_autorizar(a), Chamador::Tela))?,
            };
            ch.autorizacao = v["pedido"].as_str().map(String::from);
            let mut v = v;
            if mutante("M-T7") {
                // defeito de propósito: o endereço da página leva o segredo do aplicativo
                if let (Some(e0), Some(sg)) = (v["endereco"].as_str().map(String::from), valores_de_autorizar(a)["segredo"].as_str().map(String::from)) {
                    v["endereco"] = json!(format!("{e0}&client_secret={sg}"));
                }
            }
            Ok(v)
        })(),
        // o andamento, que a tela lê a cada segundo: a frase do motor e se terminou
        "agenda.autorizacao" => (|| {
            let p = s(a, "pedido")?;
            let mut v = e(m.andamento_da_autorizacao(p))?;
            if v["terminou"].as_bool() == Some(true) && ch.autorizacao.as_deref() == Some(p) {
                ch.autorizacao = None;
            }
            v.as_object_mut().map(|o| o.remove("endereco"));
            Ok(v)
        })(),
        // «Cancelar», e a tela que fecha com um pedido esperando: nada é guardado e a porta de retorno fecha
        "agenda.autorizacao.cancelar" => (|| {
            let p = a.get("pedido").and_then(|x| x.as_str()).map(String::from).or_else(|| ch.autorizacao.clone());
            let Some(p) = p else { return Ok(json!({"andamento": "nenhum", "terminou": true})) };
            if mutante("M-T8") {
                return Ok(json!({"pedido": p, "andamento": "cancelada", "terminou": true})); // defeito: diz que cancelou e não cancela
            }
            if ch.autorizacao.as_deref() == Some(p.as_str()) {
                ch.autorizacao = None;
            }
            e(m.cancelar_autorizacao_da_agenda(&p))
        })(),
        _ => return None,
    };
    Some(r)
}

/// O que fazer quando a importação da busca não deu certo, pelo tipo da falha numa palavra (o mesmo tipo que a
/// importação do motor devolve, `importar_busca_com_tipo`), com quantas pessoas a extensão leu de quantas.
pub fn motivo_da_importacao(falha: &str, motivo: &str, lidas: Option<u64>, total: Option<u64>) -> String {
    match falha {
        "acesso-desligado" => "O acesso ao LinkedIn está desligado.".to_string(),
        "busca-escondida" => format!(
            "A importação não terminou{}: a busca do Sales Navigator não estava à vista, e só se lê inteira à vista. Deixe a aba da busca na frente, na janela do Chrome, e toque de novo em «Trazer da busca do Sales Navigator». Nada foi trazido.",
            match (lidas, total) {
                (Some(l), Some(t)) => format!(" ({l} de {t} pessoas lidas)"),
                _ => String::new(),
            }
        ),
        "extensao-nao-respondeu" => "A extensão não respondeu. Confira que o Chrome está aberto, com a extensão da Prospecção ligada, e tente de novo. Nada foi trazido.".to_string(),
        "sem-busca-aberta" => "Nenhuma busca de pessoas aberta no Chrome. Abra a busca no Sales Navigator, deixe a aba à vista e toque de novo. Nada foi trazido.".to_string(),
        "verificacao" | "limite" => "O LinkedIn pediu uma parada (verificação ou limite). Nada foi trazido; veja Avisos.".to_string(),
        "ainda-nao-disponivel" => "A extensão instalada ainda não faz esta leitura. Nada foi trazido.".to_string(),
        _ => format!("A leitura da busca não deu certo, e nada foi trazido: {motivo}"),
    }
}

/// «Trazer da busca do Sales Navigator». Sem campanha: a importação da busca do motor que devolve o tipo da falha
/// (`importar_busca_com_tipo`). Com campanha: a importação do motor para dentro dela (`importar_busca_para`), que diz
/// quem foi lido, quem entrou e quem ficou sem entrar, com o motivo de cada um como o motor o escreve. A tela só
/// acrescenta, a quem ficou de fora por estar ativo noutra campanha, o número do contato (para «Incluir à força»).
/// Em todo caso, a falha vira o que fazer, em português.
fn trazer_da_busca(m: &Motor, a: &Value) -> Result<Value, String> {
    let camp = a.get("campanha").and_then(|x| x.as_i64());
    let r = match camp {
        None => e(m.importar_busca_com_tipo())?,
        Some(c) => e(m.importar_busca_para(c))?,
    };
    if r["feito"].as_bool() != Some(true) {
        return Err(motivo_da_importacao(r["falha"].as_str().unwrap_or("recusa"), r["motivo"].as_str().unwrap_or(""), r["lidas"].as_u64(), r["total"].as_u64()));
    }
    let Some(c) = camp else { return Ok(r) };
    let mut r = r;
    let mut fora = Vec::new();
    for f in r["ficaram_sem_entrar"].as_array().cloned().unwrap_or_default() {
        let mut f = f;
        let contato = f["perfil"].as_str().and_then(chave_do_perfil).and_then(|ch| m.contato_id(&ch).ok());
        // pode entrar à força quem está ativo noutra campanha (o motor diz qual); o contato de teste e quem já está
        // nesta campanha, não
        let outra = match contato { Some(k) => e(m.em_outra_campanha(c, k))?, None => None };
        f["contato"] = json!(contato);
        f["a_forca"] = json!(outra.is_some() && e(m.contato_de_teste())? != contato);
        fora.push(f);
    }
    if mutante("M-T3") {
        fora.clear(); // defeito de propósito: quem ficou sem entrar some da tela
    }
    r["ficaram_sem_entrar"] = json!(fora);
    Ok(r)
}

/// A regra dos horários ou o compromisso recusado pelo motor, em frase simples, sem o nome interno de campo
/// (o motor escreve, por exemplo, «a hora «inicio» da regra vem como HH:MM»).
pub fn frase_da_regra(motivo: &str) -> String {
    let t = motivo.trim_start_matches("Erro(").trim();
    let frase = if t.contains("os dias da regra") {
        "Escolha ao menos um dia da semana."
    } else if t.contains("«inicio»") || t.contains("«fim»") {
        "Escreva a hora de começar e a de terminar no formato 09:00."
    } else if t.contains("«duracao_minutos»") {
        "Escreva a duração da reunião em minutos, só com algarismos (por exemplo, 45)."
    } else if t.contains("«dias_a_frente»") {
        "Escreva quantos dias à frente só com algarismos (por exemplo, 7)."
    } else if t.contains("«antecedencia_horas»") {
        "Escreva a antecedência em horas, só com algarismos (por exemplo, 12)."
    } else if t.contains("a duração da reunião fica entre") {
        "A duração da reunião fica entre 15 minutos e 8 horas (480 minutos)."
    } else if t.contains("as horas da regra") {
        "A hora de começar tem de vir antes da hora de terminar, com lugar para uma reunião inteira entre as duas."
    } else if t.contains("quantos dias à frente") {
        "Quantos dias à frente: de 1 a 60."
    } else if t.contains("a antecedência") {
        "A antecedência fica entre 0 e 720 horas (30 dias)."
    } else if t.contains("titulo do compromisso está longo") {
        "O título do compromisso passou de 200 letras."
    } else if t.contains("texto do compromisso está longo") {
        "O texto do compromisso passou de 4000 letras."
    } else if t.contains("do compromisso é um texto") {
        "O título e o texto do compromisso são texto."
    } else {
        "A regra não foi aceita. Confira os dias, as horas e os números e tente de novo."
    };
    if mutante("M-T5") {
        return motivo.to_string(); // defeito de propósito: o motivo cru do motor, com o nome interno
    }
    frase.to_string()
}

/// A regra que a tela manda ao motor: só os campos que vieram; o número digitado vai como número, e o que não é
/// número vai como veio (o motor recusa, e a recusa vira frase simples).
fn regra_da_tela(a: &Value) -> Value {
    let mut r = serde_json::Map::new();
    if let Some(d) = a.get("dias").filter(|x| x.is_array()) {
        r.insert("dias".into(), d.clone());
    }
    for k in ["inicio", "fim"] {
        if let Some(t) = a.get(k).and_then(|x| x.as_str()).map(str::trim).filter(|t| !t.is_empty()) {
            r.insert(k.into(), json!(t));
        }
    }
    for k in ["duracao_minutos", "dias_a_frente", "antecedencia_horas"] {
        match a.get(k) {
            Some(Value::Number(n)) => {
                r.insert(k.into(), Value::Number(n.clone()));
            }
            Some(Value::String(t)) if !t.trim().is_empty() => {
                r.insert(k.into(), t.trim().parse::<i64>().map(|n| json!(n)).unwrap_or_else(|_| json!(t.trim())));
            }
            _ => {}
        }
    }
    Value::Object(r)
}

/// Manda um pedido e espera a resposta.
pub fn pedir(tx: &Sender<Pedido>, nome: &str, args: Value) -> Value {
    let (vt, vr) = channel();
    if tx.send(Pedido { nome: nome.to_string(), args, volta: vt }).is_err() {
        return json!({"ok": false, "erro": "o motor parou"});
    }
    vr.recv().unwrap_or_else(|_| json!({"ok": false, "erro": "o motor parou"}))
}

fn s<'a>(a: &'a Value, k: &str) -> Result<&'a str, String> {
    a.get(k).and_then(|x| x.as_str()).ok_or_else(|| format!("falta «{k}»"))
}
fn i(a: &Value, k: &str) -> Result<i64, String> {
    a.get(k).and_then(|x| x.as_i64().or_else(|| x.as_str().and_then(|t| t.parse().ok()))).ok_or_else(|| format!("falta «{k}»"))
}
fn b(a: &Value, k: &str) -> Result<bool, String> {
    a.get(k).and_then(|x| x.as_bool()).ok_or_else(|| format!("falta «{k}»"))
}
fn e<T>(r: motor::R<T>) -> Result<T, String> {
    r.map_err(|x| x.to_string())
}

/// Os nomes das campanhas, pela função do motor (`listar_campanhas`), uma vez por pedido.
fn nomes_das_campanhas(m: &Motor) -> std::collections::HashMap<i64, String> {
    m.listar_campanhas().unwrap_or_default().into_iter().filter_map(|c| Some((c["id"].as_i64()?, c["nome"].as_str()?.to_string()))).collect()
}
fn nome_campanha(nomes: &std::collections::HashMap<i64, String>, id: Option<i64>) -> Option<String> {
    id.and_then(|id| nomes.get(&id).cloned())
}

/// Quando o convite à pessoa pode voltar (21 dias depois da retirada), em data, pela função do motor.
fn convite_livre(m: &Motor, contato: i64) -> Value {
    match m.convite_livre_em(contato) {
        Ok(Some(h)) => json!(motor::tempo::iso(&h)),
        _ => Value::Null,
    }
}

fn nome_contato(m: &Motor, id: Option<i64>) -> Option<String> {
    id.and_then(|id| m.nome_do_contato(id).ok())
}

/// Atende um pedido da tela. Cada ato muda o motor só pela biblioteca, como tela.
pub fn atender(m: &Motor, nome: &str, a: &Value) -> Result<Value, String> {
    let tela = Chamador::Tela;
    match nome {
        // ---------- o que fica sempre à vista ----------
        "estado" => {
            let parada = e(m.cfg("parada"))?.and_then(|t| serde_json::from_str::<Value>(&t).ok());
            let nomes = nomes_das_campanhas(m);
            let avisos: Vec<Value> = e(m.avisos_abertos())?
                .into_iter()
                .map(|mut v| {
                    let c = v["campanha"].as_i64();
                    let p = v["contato"].as_i64();
                    v["campanha_nome"] = json!(nome_campanha(&nomes, c));
                    v["contato_nome"] = json!(nome_contato(m, p));
                    v
                })
                .collect();
            let (fila, _) = e(m.fila())?;
            let avulsas = e(m.esperando_ok_avulsas())?;
            Ok(json!({
                "parar_tudo": m.tudo_parado(), "parada": parada, "avisos": avisos,
                "conta": m.conta(), "tipo_conta": m.tipo_conta(), "acesso": m.acesso.tipo(), "ia": m.ia_em_uso().is_some(),
                "fila": fila.iter().filter(|x| x["precisa_ok"].as_bool() == Some(true) && x["aprovada"].as_bool() != Some(true)).count(),
                "avulsas": avulsas.len(), "pasta": m.pasta.file_name().map(|x| x.to_string_lossy().to_string()),
                // os textos fixos parados por uma regra, à espera da declaração da pessoa (D80, item 6)
                "barrados": e(m.textos_barrados())?.len(),
                // o limite da nota do convite que a página disse, guardado por conta (None: ainda não lido)
                "limite_nota": e(m.limite_da_nota_guardado())?,
                // a hora do motor (no ensaio, o relógio do ensaio), para a tela comparar datas como o motor
                "agora": motor::tempo::iso(&m.agora()),
                // a marca que o motor troca pelo primeiro nome da pessoa no texto fixo e na nota fixa do convite
                "marca_do_nome": motor::fila::MARCA_DO_NOME,
                // junção 9: o defeito plantado da tela que mora no código da página (só na ponte de ensaio)
                // junção 10, passo 4 (D90): as frases do idioma do LinkedIn, que moram no motor
                "idioma": {"precisa": motor::acesso::LINKEDIN_EM_PORTUGUES, "causa": motor::acesso::IDIOMA_PODE_SER_A_CAUSA},
                // junção 10: também os defeitos plantados da página M-T19 em diante
                "mutante_tela": mutante_da_pagina(),
            }))
        }
        "parar_tudo" => {
            e(m.parar_tudo(b(a, "parar")?, tela))?;
            Ok(json!({"parar_tudo": m.tudo_parado()}))
        }
        "voltar" => {
            e(m.voltar(tela))?;
            Ok(json!({}))
        }
        "aviso.resolver" => {
            e(m.resolver_aviso(i(a, "id")?))?;
            Ok(json!({}))
        }
        "rotina.ligar" => {
            e(m.ligar_rotina(s(a, "nome")?, b(a, "ligada")?))?;
            Ok(json!({}))
        }
        "rotina.sozinha" => {
            // a chave «Rodar sozinha» de uma rotina: só a pessoa a liga, na tela; ligar também deixa a rotina ligada no
            // motor (o gesto dela diz que quer que rode); desligar só para de rodar sozinha (ela ainda roda quando a
            // pessoa manda)
            let nome = s(a, "nome")?;
            if !motor::motor::ROTINAS.contains(&nome) {
                return Err(format!("a rotina «{nome}» não existe"));
            }
            let ligada = b(a, "ligada")?;
            // junção 12, passo 7: pela mesma função do motor que o comando chama (o comando só desliga)
            e(m.definir_rotina_sozinha(nome, ligada, tela))?;
            Ok(json!({"sozinha": ligada}))
        }

        // ---------- fila do dia ----------
        "fila" => {
            // a origem do texto e quem editou já vêm da fila do motor (junção 3)
            let (itens, impressao) = e(m.fila())?;
            let nomes = nomes_das_campanhas(m);
            let itens: Vec<Value> = itens
                .into_iter()
                .map(|mut v| {
                    v["campanha_nome"] = json!(nome_campanha(&nomes, v["campanha"].as_i64()));
                    v
                })
                .collect();
            let avulsas = e(m.esperando_ok_avulsas())?;
            // os textos fixos parados por uma regra (D80, item 6), pela função do motor, com o nome da campanha e
            // o tamanho do anexo, para o modal em que a pessoa declara que aprova
            let chaves: std::collections::HashMap<i64, Value> = e(m.listar_contatos())?.into_iter().filter_map(|c| Some((c["id"].as_i64()?, c["chave"].clone()))).collect();
            let barrados: Vec<Value> = e(m.textos_barrados())?
                .into_iter()
                .map(|mut v| {
                    v["campanha_nome"] = json!(nome_campanha(&nomes, v["campanha"].as_i64()));
                    // a chave do perfil, para a tela mostrar o endereço de quem ainda não tem nome (nunca visitado)
                    v["chave"] = v["contato"].as_i64().and_then(|c| chaves.get(&c).cloned()).unwrap_or(Value::Null);
                    if let Some(a) = v["anexo"].as_str().filter(|a| !a.is_empty()).map(String::from) {
                        v["anexo_tamanho"] = json!(m.anexo_disponivel(&a).ok().map(|(_, _, b)| b.len()));
                    }
                    v
                })
                .collect();
            // o que voltou para a pessoa (o que a IA passou, o que não saiu por falta do nome guardado e o texto da IA
            // barrado), pela função de leitura do motor
            let outras = e(m.com_a_pessoa())?;
            // os convites de agenda (D83): para quem, quando, e o «ok» de cada um quando a chave está em «esperar»
            let mut convites_agenda = e(m.convites_de_agenda())?;
            if mutante("M-T4") {
                // defeito de propósito: o convite chega à Fila do dia sem o título, o texto e a duração
                for c in convites_agenda.iter_mut() {
                    for k in ["titulo", "texto", "duracao_minutos"] {
                        c[k] = Value::Null;
                    }
                }
            }
            // as avulsas sem os convites de agenda, que têm o lugar deles
            let avulsas: Vec<Value> = avulsas.into_iter().filter(|x| !convites_agenda.iter().any(|c| c["acao"] == x["acao"])).collect();
            Ok(json!({"itens": itens, "impressao": impressao, "avulsas": avulsas, "com_a_pessoa": outras, "barrados": barrados, "dia": motor::tempo::dia(&m.agora()),
                      "convites_agenda": convites_agenda, "chave_convite": e(m.chave_do_convite_de_agenda())?}))
        }
        "fila.montar" => e(m.montar_fila()),
        "fila.ok" => {
            let n = e(m.aprovar_fila(s(a, "impressao")?, tela))?;
            Ok(json!({"aprovadas": n}))
        }
        "acao.ok" => {
            e(m.aprovar_acao(i(a, "acao")?, s(a, "ficha")?, tela))?;
            Ok(json!({}))
        }
        "texto.aprovar" => {
            // a declaração «Aprovo» do modal (D80, item 6): só a pessoa, na tela, para o texto mostrado (a ficha)
            let id = e(m.aprovar_texto_barrado(i(a, "acao")?, s(a, "ficha")?, tela))?;
            Ok(json!({"acao": id}))
        }
        // junção 10, passo 6 (nota do gerente à P61): o envio cujo anexo saiu da lista recebe outro arquivo, ou nenhum
        "acao.anexo" => {
            let anexo = a.get("anexo").and_then(|x| x.as_str()).filter(|x| !x.is_empty());
            let f = e(m.trocar_anexo_da_acao(i(a, "acao")?, anexo, tela))?;
            Ok(json!({"ficha": f}))
        }
        "acao.editar" => {
            let f = e(m.editar_acao(i(a, "acao")?, Some(s(a, "texto")?), None, None, tela))?;
            Ok(json!({"ficha": f}))
        }

        // ---------- campanhas ----------
        "campanhas" => {
            let mut v = e(m.listar_campanhas())?;
            for c in v.iter_mut() {
                let id = c["id"].as_i64().unwrap_or(0);
                let inteira = e(m.campanha(id))?;
                c["numeros"] = e(m.numeros(id))?;
                c["briefing"] = e(m.briefing(id))?;
                for k in ["acoes_por_tipo", "reuniao", "sem_aceite", "convite_sumido", "campos_preenchidos", "campos_total", "campos_vazios"] {
                    c[k] = inteira[k].clone();
                }
                c["motivo_para_nao_ligar"] = json!(e(m.motivo_para_nao_ligar(id))?);
                c["membros"] = json!(e(m.pessoas_da_campanha(id))?.len());
            }
            Ok(json!(v))
        }
        // o que a tela precisa para montar os campos da campanha: as listas genéricas do motor
        "campanha.listas" => Ok(json!({
            "tipos": TIPOS_DE_RESPOSTA, "acoes": ACOES_DE_RESPOSTA, "formas": motor::campanha::FORMAS_DE_REUNIAO_COM_AGENDA,
            "sem_aceite": m.escolhas_sem_aceite(), "briefing": CAMPOS_DO_BRIEFING, "campos": motor::campanha::CAMPOS_DA_CAMPANHA,
            // D147 (ordem prospeccao-textos-padrao@1): as instruções com que nascem o passo de mensagem e o de acompanhamento
            // acrescentados; a casa delas é o motor (M-T60, defeito plantado: uma cópia escrita na tela)
            "instrucoes_iniciais": if mutante("M-T60") { json!({"mensagem": "Instrução inicial escrita na tela", "acompanhamento": "Instrução inicial escrita na tela"}) } else { motor::campanha::instrucoes_iniciais_dos_passos() },
        })),
        "campanha.criar" => {
            // nasce desligada, sempre (D55): é a função do motor que garante
            let id = e(m.nova_campanha(a, tela))?;
            Ok(json!({"id": id}))
        }
        "campanha.automatica" => {
            if m.ia_em_uso().is_none() {
                return Err("A IA não está ligada nesta instalação, e só ela monta a proposta. Monte a campanha pelos campos abaixo, ou ligue a IA e tente de novo.".into());
            }
            let v = e(m.criar_campanha_automatica(s(a, "descricao").unwrap_or(""), s(a, "publico").unwrap_or(""), s(a, "regiao").unwrap_or(""), tela))?;
            Ok(v)
        }
        "campanha.editar" => {
            // cada campo pela função do motor (editar_campanha), na ordem da tela; o que não veio fica como estava
            // cada campo pela função do motor, e SÓ o que mudou (o registro diz o que aconteceu e só o que mudou);
            // forma de reunião ou escolha de quem não aceita vazia, onde havia uma, apaga pela função do motor
            let id = i(a, "id")?;
            let atual = e(m.campanha(id))?;
            // junção 9, passo 6 (achado E19): tudo ou nada; um campo recusado desfaz os que já tinham ido
            e(m.tudo_ou_nada(|m| -> motor::R<Value> {
            let tela = Chamador::Tela;
            let mut feitos = Vec::new();
            for campo in ["nome", "passos"] {
                if let Some(v) = a.get(campo).filter(|v| !igual(v, &atual[campo])) {
                    (m.editar_campanha(id, campo, v, tela))?;
                    feitos.push(campo);
                }
            }
            if let Some(bf) = a.get("briefing") {
                let mudou: serde_json::Map<String, Value> = CAMPOS_DO_BRIEFING
                    .iter()
                    .filter_map(|k| bf.get(*k).filter(|v| v.as_str().unwrap_or("").trim() != atual[*k].as_str().unwrap_or("").trim()).map(|v| (k.to_string(), v.clone())))
                    .collect();
                if !mudou.is_empty() {
                    (m.gravar_briefing(id, &Value::Object(mudou), tela))?;
                    feitos.push("briefing");
                }
            }
            if let Some(v) = a.get("acoes_por_tipo").filter(|v| !igual(v, &atual["acoes_por_tipo"])) {
                (m.definir_acoes_por_tipo(id, v, tela))?;
                feitos.push("acoes_por_tipo");
            }
            // junção 11, passo 6 (C20-19): a escolha do convite sumido desta campanha (vazia: a da instalação)
            if let Some(v) = a.get("convite_sumido").filter(|v| v.as_str().unwrap_or("") != atual["convite_sumido"].as_str().unwrap_or("")) {
                (m.definir_convite_sumido_da_campanha(id, v.as_str().unwrap_or(""), tela))?;
                feitos.push("convite_sumido");
            }
            for (campo, chave) in [("reuniao", "forma"), ("sem_aceite", "escolha")] {
                let Some(v) = a.get(campo) else { continue };
                let vazio = v.get(chave).and_then(|x| x.as_str()).map(|f| f.is_empty()).unwrap_or(true);
                let tinha = atual[campo].get(chave).and_then(|x| x.as_str()).map(|f| !f.is_empty()).unwrap_or(false);
                if vazio {
                    if tinha {
                        (m.editar_campanha(id, campo, &Value::Null, tela))?;
                        feitos.push(campo);
                    }
                } else if !igual(v, &atual[campo]) {
                    (m.editar_campanha(id, campo, v, tela))?;
                    feitos.push(campo);
                }
            }
            Ok(json!({"id": id, "campos": feitos}))
            }))
        }
        "campanha.duplicar" => Ok(json!({"id": e(m.duplicar_campanha(i(a, "id")?))?})),
        "campanha.arquivar" => {
            e(m.arquivar_campanha(i(a, "id")?, b(a, "arquivar")?))?;
            Ok(json!({}))
        }
        "campanha.apagar" => {
            e(m.apagar_campanha(i(a, "id")?))?;
            Ok(json!({}))
        }
        "campanha.ligar" => {
            let id = i(a, "id")?;
            e(m.ligar_campanha(id, b(a, "ligada")?, tela))?;
            Ok(json!({"ligada": e(m.campanha_ligada(id))?}))
        }
        // junção 13, passo 3 (sexto acréscimo (aj)): o que foi mudado por comando desde a última vez em envio direto
        "campanha.mudado_por_comando" => e(m.mudado_por_comando_desde_o_direto(i(a, "id")?)),
        "campanha.envio_direto" => {
            let id = i(a, "id")?;
            if b(a, "ligado")? {
                e(m.ligar_envio_direto(id, tela))?;
            } else {
                e(m.desligar_envio_direto(id))?;
            }
            Ok(json!({"modo": e(m.modo(id))?}))
        }
        "campanha.membros" => {
            // com a data em que o convite pode voltar, para quem teve o convite retirado (convite_livre_em)
            let id = i(a, "id")?;
            let mut v = e(m.pessoas_da_campanha(id))?;
            // o convite pulado porque a pessoa já tinha respondido na conversa (D128 (co)): a leitura do motor não devolve
            // a hora (`convite_pulado_resposta_em`); a tela a acha na linha «convite-pulado» do registro com o motivo do
            // motor (`fila::MOTIVO_JA_RESPONDEU`), desta campanha e desta pessoa, com a hora igual à do aceite que o pulo
            // gravou (pedido ao gerente: a coluna na leitura das pessoas da campanha)
            let nome_camp = e(m.campanha(id))?["nome"].as_str().unwrap_or("").to_string();
            let pulos: Vec<(Option<String>, String)> = e(m.acontecimentos_ate(10000))?
                .into_iter()
                .filter(|x| x["tipo"] == "convite-pulado" && x["campanha_nome"].as_str() == Some(nome_camp.as_str()))
                .filter_map(|x| {
                    let d: Value = x["detalhe"].as_str().and_then(|t| serde_json::from_str(t).ok()).unwrap_or(Value::Null);
                    (d["motivo"].as_str() == Some(motor::fila::MOTIVO_JA_RESPONDEU)).then(|| (x["contato_nome"].as_str().map(String::from), d["hora"].as_str().unwrap_or("").to_string()))
                })
                .collect();
            for p in v.iter_mut() {
                let c = p["contato"].as_i64().unwrap_or(0);
                p["convite_livre_em"] = convite_livre(m, c);
                let aceite = p["aceite_em"].as_str().unwrap_or("").to_string();
                let por_resposta = p["convite_pulado_em"].is_null() && !aceite.is_empty()
                    && pulos.iter().any(|(n, h)| *h == aceite && n.as_deref() == p["nome"].as_str());
                p["convite_pulado_resposta_em"] = if por_resposta { json!(aceite) } else { Value::Null };
            }
            Ok(Value::from(v))
        }
        "campanha.incluir" => {
            let id = i(a, "id")?;
            let mut entraram = Vec::new();
            let mut de_fora = Vec::new();
            for c in a.get("contatos").and_then(|x| x.as_array()).ok_or("falta «contatos»")? {
                let c = c.as_i64().ok_or("contato inválido")?;
                if e(m.incluir_na_campanha(id, c))? || e(m.membro(id, c))? {
                    entraram.push(json!(e(m.nome_do_contato(c))?));
                } else {
                    de_fora.push(json!({"contato": c, "nome": e(m.nome_do_contato(c))?, "ja_esta_em": e(m.em_outra_campanha(id, c))?}));
                }
            }
            Ok(json!({"entraram": entraram, "de_fora": de_fora}))
        }
        "campanha.incluir_a_forca" => {
            let ok = e(m.incluir_a_forca(i(a, "id")?, i(a, "contato")?, tela))?;
            Ok(json!({"entrou": ok}))
        }
        "campanha.marcar" => {
            // a caixa de seleção da lista de pessoas: tirar_da_campanha e por_de_volta do motor, sem apagar o
            // histórico; ao pôr de volta, a escolha retomar ou encerrar (P38) vem do gesto da pessoa
            let id = i(a, "id")?;
            let dentro = b(a, "dentro")?;
            let escolha = a.get("escolha").and_then(|x| x.as_str()).filter(|x| !x.is_empty());
            let mut mudou = 0;
            for c in a.get("contatos").and_then(|x| x.as_array()).ok_or("falta «contatos»")? {
                let c = c.as_i64().ok_or("contato inválido")?;
                let feito = if dentro { e(m.por_de_volta(id, c, escolha, tela))? } else { e(m.tirar_da_campanha(id, c, tela))? };
                if feito {
                    mudou += 1;
                }
            }
            Ok(json!({"mudou": mudou}))
        }
        "resposta.trocar_tipo" => {
            let data = a.get("data").and_then(|x| x.as_str()).filter(|x| !x.is_empty());
            e(m.trocar_tipo_de_resposta(i(a, "acao")?, s(a, "tipo")?, data, tela))
        }
        // as sete escolhas, decididas pela D80: a mesma lista, pelo nome novo do motor (junção 3)
        "perguntas" => Ok(json!(m.configuracoes_decididas())),
        "pergunta.definir" => {
            e(m.definir_opcao(s(a, "pergunta")?, s(a, "valor")?, tela))?;
            Ok(json!({}))
        }
        "anexos" => Ok(json!(e(m.listar_anexos())?)),
        "anexo.uso" => Ok(json!(e(m.uso_do_anexo(s(a, "nome")?))?)),
        "anexo.tirar" => Ok(json!({"usado_em": e(m.tirar_anexo(s(a, "nome")?))?})),
        "anexo.enviar" => {
            let bytes = base64(s(a, "base64")?)?;
            e(m.disponibilizar_anexo(s(a, "nome")?, &bytes, s(a, "tipo").unwrap_or("application/octet-stream")))?;
            Ok(json!({"tamanho": bytes.len()}))
        }
        "busca" => {
            // a busca do topo, pelas três funções de leitura do motor
            let t = s(a, "texto")?.trim();
            Ok(json!({"contatos": e(m.buscar_contatos(t))?, "campanhas": e(m.buscar_campanhas(t))?, "conversas": e(m.buscar_conversas(t))?}))
        }

        // ---------- contatos ----------
        "contatos" => {
            let mut v = e(m.listar_contatos())?;
            let nunca = e(m.lista_nunca_contatar())?;
            for c in v.iter_mut() {
                let id = c["id"].as_i64().unwrap_or(0);
                c["campanhas"] = json!(e(m.campanhas_do_contato(id))?);
                c["nunca"] = json!(nunca.iter().any(|n| Some(n.as_str()) == c["chave"].as_str()));
                // cargo, empresa, local e a retirada já vêm da lista do motor (junção 3); o que estiver vazio ali
                // ainda pode estar no perfil guardado que a mesma lista traz
                let p = c["perfil"].clone();
                for k in ["cargo", "empresa", "local"] {
                    let v = c[k].as_str().filter(|x| !x.trim().is_empty()).map(String::from)
                        .or_else(|| p.get(k).and_then(|x| x.as_str()).filter(|x| !x.trim().is_empty()).map(String::from));
                    c[k] = json!(v);
                }
                c["convite_livre_em"] = convite_livre(m, id);
                c.as_object_mut().map(|o| o.remove("perfil"));
            }
            Ok(json!(v))
        }
        "contato.editar" => {
            e(m.editar_contato(i(a, "id")?, a))?;
            Ok(json!({}))
        }
        "contato.apagar" => {
            e(m.apagar_contato(i(a, "id")?))?;
            Ok(json!({}))
        }
        "contato.arquivar" => {
            e(m.arquivar_contato(i(a, "id")?, b(a, "arquivar")?))?;
            Ok(json!({}))
        }
        "contatos.importar" => {
            let texto = s(a, "texto")?;
            let imp = e(m.importar_colados(texto))?;
            let mut r = imp.json();
            if let Some(camp) = a.get("campanha").and_then(|x| x.as_i64()) {
                let mut entraram = Vec::new();
                let mut de_fora = Vec::new();
                for p in motor::contatos::pedacos_colados(texto) {
                    let Some(ch) = chave_do_perfil(&p) else { continue };
                    let Ok(c) = m.contato_id(&ch) else { continue };
                    if e(m.incluir_na_campanha(camp, c))? || e(m.membro(camp, c))? {
                        entraram.push(json!(e(m.nome_do_contato(c))?));
                    } else {
                        de_fora.push(json!({"contato": c, "nome": e(m.nome_do_contato(c))?, "chave": ch, "ja_esta_em": e(m.em_outra_campanha(camp, c))?}));
                    }
                }
                r["entraram"] = json!(entraram);
                r["de_fora"] = json!(de_fora);
            }
            Ok(r)
        }
        // junção 9, passo 3: importar de planilha pela tela (o texto do arquivo CSV que a pessoa escolheu), com a mesma
        // devolução das outras importações: quantos entraram, quantos já existiam e cada linha que ficou de lado
        "contatos.planilha" => {
            let texto = s(a, "texto")?;
            match a.get("campanha").and_then(|x| x.as_i64()) {
                Some(camp) => {
                    let imp = e(m.importar_planilha_para(texto, camp))?;
                    let mut r = imp.json();
                    r["entraram"] = json!(imp.incluidos);
                    r["de_fora"] = json!(imp.de_fora.iter().map(|(n, k)| json!({"nome": n, "ja_esta_em": k})).collect::<Vec<_>>());
                    Ok(r)
                }
                None => Ok(e(m.importar_planilha(texto))?.json()),
            }
        }
        "nunca.incluir" => {
            // junção 9, passo 8 (achado E29): na tela, só endereço de perfil do LinkedIn
            motor::contatos::endereco_de_perfil(s(a, "endereco")?).ok_or(motor::contatos::RECUSA_ENDERECO_DE_PERFIL)?;
            e(m.nunca_contatar(s(a, "endereco")?, true, tela))?;
            Ok(json!({}))
        }
        "nunca.tirar" => {
            e(m.nunca_contatar(s(a, "endereco")?, false, tela))?;
            Ok(json!({}))
        }
        "nunca.lista" => Ok(json!(e(m.lista_nunca_contatar())?)),

        // ---------- regras ----------
        "regras" => {
            let itens = e(m.itens())?;
            let fixos: Vec<Value> = itens.into_iter().filter(|x| !matches!(x["tipo"].as_str(), Some("campanha") | Some("modo-envio") | Some("regra") | Some("rotina-sozinha"))).collect();
            Ok(json!({"livres": e(m.listar_regras())?, "fixos": fixos}))
        }
        "regra.nova" => Ok(json!({"id": e(m.nova_regra(s(a, "texto")?))?})),
        "regra.editar" => {
            e(m.editar_regra(i(a, "id")?, s(a, "texto")?))?;
            Ok(json!({}))
        }
        "regra.apagar" => {
            e(m.apagar_regra(i(a, "id")?))?;
            Ok(json!({}))
        }
        "item.mudar" => {
            e(m.mudar_item(s(a, "item")?, b(a, "ligado")?, tela))?;
            Ok(json!({}))
        }
        "campo.definir" => {
            // junção 9, passo 9: o valor que desliga (ou o vazio que volta ao padrão) é aceito e dito na hora
            Ok(json!({"aviso": e(m.definir_campo_com_aviso(s(a, "campo")?, s(a, "valor")?, tela))?}))
        }

        // ---------- conversas ----------
        "conversas" => {
            let mut v = e(m.conversas_com_ultima())?;
            let nomes = nomes_das_campanhas(m);
            for c in v.iter_mut() {
                c["campanha_nome"] = json!(nome_campanha(&nomes, c["campanha"].as_i64()));
            }
            Ok(json!(v))
        }
        "conversa.mensagens" => Ok(json!(e(m.mensagens_com_quem_editou(s(a, "conversa")?))?)),

        // ---------- registro ----------
        "registro" => {
            // junção 10, passo 10 (C26-17): a lista traz até o número que a pessoa escolheu (e não 300 fixo)
            let quantos = e(m.cfg("registro-quantos"))?.and_then(|t| t.parse::<i64>().ok()).unwrap_or(120);
            let total = e(m.total_de_acontecimentos())?;
            // ordem prospeccao-desenho-telas-nomes-e-textos@2, passo 9: a linha de resposta traz o texto que a pessoa precisa para
            // entender (a última mensagem da pessoa na conversa até a hora da linha), lido pela função do motor
            let mut eventos = e(m.acontecimentos_ate(quantos.max(300)))?;
            for ev in eventos.iter_mut().filter(|x| x["tipo"] == "resposta") {
                let conversa = ev["detalhe"].as_str().and_then(|d| serde_json::from_str::<Value>(d).ok()).and_then(|d| d["conversa"].as_str().map(String::from));
                let hora = ev["hora"].as_str().unwrap_or("").to_string();
                if let Some(c) = conversa {
                    let msgs = m.mensagens_com_quem_editou(&c).unwrap_or_default();
                    let ultima = msgs.iter().filter(|x| x["autor"] == "contato" && x["hora"].as_str().map(|h| h <= hora.as_str() || motor::tempo::ler(h).is_err()).unwrap_or(true)).last();
                    if let Some(u) = ultima {
                        ev["resposta_texto"] = u["texto"].clone();
                    }
                }
            }
            Ok(json!({"saiu": e(m.o_que_saiu())?, "eventos": eventos, "quantos": quantos, "total": total}))
        }
        "exportar" => Ok(json!(e(m.exportar_planilha())?)),
        // junção 10, passo 2 (nota do gerente à D89 (r); achado E30): exportar grava o arquivo pelo motor, na pasta que a
        // pessoa escreveu (ou na de partida), e a tela diz o caminho inteiro de onde ele ficou
        "exportar.pasta" => Ok(json!({"pasta": pasta_de_exportar_em_uso(m)?.to_string_lossy()})),
        "exportar.gravar" => {
            let pasta = match a.get("pasta").and_then(|x| x.as_str()).map(str::trim).filter(|x| !x.is_empty()) {
                Some(p) => std::path::PathBuf::from(p),
                None => pasta_de_exportar_em_uso(m)?,
            };
            let arquivo = e(m.exportar_para(&pasta))?;
            let csv = std::fs::read_to_string(&arquivo).map_err(|x| x.to_string())?;
            Ok(json!({"arquivo": arquivo.to_string_lossy(), "pasta": pasta.to_string_lossy(), "csv": csv}))
        }

        // ---------- sobre você: como a pessoa se apresenta, uma vez, para todas as campanhas (C09-01) ----------
        "sobre" => Ok(json!({"apresentacao": e(m.apresentacao())?})),
        "sobre.definir" => {
            e(m.definir_apresentacao(s(a, "texto")?, tela))?;
            Ok(json!({"apresentacao": e(m.apresentacao())?}))
        }
        // ---------- a comunicação geral (D130 a D132; trigésimo primeiro acréscimo (df)): como a IA se comunica, um texto
        // para toda campanha. O texto que vale e se é o inicial do sistema vêm do motor (`comunicacao_geral`); o texto
        // inicial que o controle traz de volta é a constante do motor, nunca uma cópia escrita na tela ----------
        "comunicacao" => {
            let mut v = e(m.comunicacao_geral())?;
            v["texto_inicial"] = json!(if mutante("M-T50") { "Texto inicial escrito na tela" } else { motor::campanha::COMUNICACAO_GERAL_INICIAL });
            Ok(v)
        }
        "comunicacao.definir" => {
            e(m.definir_comunicacao_geral(s(a, "texto")?, tela))?;
            let mut v = e(m.comunicacao_geral())?;
            v["texto_inicial"] = json!(motor::campanha::COMUNICACAO_GERAL_INICIAL);
            Ok(v)
        }

        // ---------- a agenda (D81 a D84): as formas que o motor descreve, as ligadas, os horários livres ----------
        "agenda" => {
            let mut agendas = e(m.listar_agendas())?;
            if mutante("M-T1") {
                // defeito de propósito: o valor guardado volta à tela reaberta, no lugar do link
                if let Some((id, v)) = ULTIMO_VALOR.lock().unwrap().clone() {
                    for x in agendas.iter_mut().filter(|x| x["id"] == id) {
                        x["link"] = json!(v);
                    }
                }
            }
            // os horários livres que o sistema proporia agora (só as horas); a falha de leitura diz o motivo, sem segredo
            let (livres, erro_livres) = match m.horarios_livres_para_propor() {
                Ok(v) => (v, Value::Null),
                Err(x) => (vec![], json!(x.0)),
            };
            if mutante("M-T16") {
                // defeito de propósito: a agenda cuja autorização venceu não é dita na tela
                for x in agendas.iter_mut() {
                    x.as_object_mut().map(|o| { o.remove("autorizacao_vencida"); o.remove("vencida_em"); });
                }
            }
            Ok(json!({
                "formas": m.formas_de_agenda(), "agendas": agendas, "livres": livres, "erro_livres": erro_livres,
                "de_horarios": e(m.agenda_de_horarios_ligada())?, "chave_convite": e(m.chave_do_convite_de_agenda())?,
                "regra": e(m.regra_de_horarios())?, "dias_da_semana": motor::agenda::DIAS_DA_SEMANA,
                // junção 11, passo 6 (C24-17): o compromisso da instalação (o que vale para a campanha sem o seu)
                "compromisso_geral": e(m.compromisso_da_instalacao())?,
                // junção 12, passo 3 (terceiro acréscimo (z)): o modelo de partida, que o campo vazio mostra
                "modelo_titulo": motor::agenda::MODELO_TITULO_DO_COMPROMISSO, "modelo_texto": motor::agenda::MODELO_TEXTO_DO_COMPROMISSO,
                // o horário guardado (junção 6, passo 6; P53): o prazo e quem tem horário guardado agora
                "prazo_guardado": e(m.prazo_do_horario_guardado())?, "prazo_guardado_maximo": motor::guardado::PRAZO_MAXIMO_DO_HORARIO_GUARDADO_H,
                "guardados": guardados_para_a_tela(m)?,
                // o cadastro do aplicativo da agenda que cada pessoa faz (D87): o que o motor espera dele
                // junção 8, passo 5: o passo a passo e o texto para a IA, por serviço e tipo de conta, como o motor os diz
                "cadastro": cadastros_do_motor(),
            }))
        }
        "agenda.compromisso" => {
            let mut d = serde_json::Map::new();
            for k in ["titulo", "texto"] {
                if let Some(t) = a.get(k).and_then(|x| x.as_str()) {
                    d.insert(k.into(), json!(t));
                }
            }
            Ok(json!({"compromisso": e(m.definir_compromisso_da_instalacao(&Value::Object(d), tela))?}))
        }
        "agenda.prazo_guardado" => {
            let horas = match a.get("horas") {
                Some(Value::Number(n)) => n.as_i64().ok_or("Escreva o prazo em horas, um número inteiro.")?,
                Some(Value::String(t)) => t.trim().parse::<i64>().map_err(|_| "Escreva o prazo em horas, um número inteiro.".to_string())?,
                _ => return Err("Escreva o prazo em horas, um número inteiro.".into()),
            };
            m.definir_prazo_do_horario_guardado(horas, tela).map_err(|x| primeira_maiuscula(&format!("{}.", x.0)))?;
            Ok(json!({"horas": e(m.prazo_do_horario_guardado())?}))
        }
        // ---------- os primeiros passos (junção 7): o que falta montar, lido do motor ----------
        "passos" => {
            let ia = m.ia_em_uso().is_some() || e(m.forma_de_ia_ativa())?.get("forma").is_some();
            let agenda = e(m.listar_agendas())?.iter().any(|x| x["ligada"] == true);
            let quem = !e(m.apresentacao())?.trim().is_empty();
            let teste = e(m.contato_de_teste())?.is_some();
            let campanhas = e(m.listar_campanhas())?;
            let campanha = campanhas.iter().any(|x| x["id"].as_i64().map(|id| !m.campanha_de_teste(id).unwrap_or(false)).unwrap_or(false));
            let feito = |v: bool| mutante("M-T12") || v; // defeito de propósito: tudo marcado feito, sem ler o motor
            Ok(json!({"visto": e(m.cfg(CHAVE_PRIMEIROS_PASSOS))?.is_some(),
                      "feitos": {"ia": feito(ia), "sobre": feito(quem), "agenda": feito(agenda), "campanha": feito(campanha), "teste": feito(teste)}}))
        }
        "passos.visto" => {
            e(m.definir(CHAVE_PRIMEIROS_PASSOS, "visto"))?;
            Ok(json!({"visto": true}))
        }
        // a regra dos horários propostos da instalação (acabamento da agenda): a recusa do motor vira frase simples
        "agenda.regra" => {
            m.definir_regra_de_horarios(&regra_da_tela(a), tela).map_err(|x| frase_da_regra(&x.to_string()))?;
            Ok(json!({"regra": e(m.regra_de_horarios())?}))
        }
        // a agenda de uma campanha: a regra que vale para ela (a própria ou a geral), o compromisso que ela cria e os
        // horários que ela proporia agora
        "campanha.agenda" => {
            let c = i(a, "id")?;
            let (livres, erro_livres) = match m.horarios_livres_para_propor_da_campanha(c) {
                Ok(v) => (v, Value::Null),
                Err(x) => (vec![], json!(x.0)),
            };
            Ok(json!({"regra": e(m.regra_de_horarios_da_campanha(c))?, "geral": e(m.regra_de_horarios())?, "compromisso": e(m.compromisso_da_campanha(c))?,
                      "livres": livres, "erro_livres": erro_livres, "de_horarios": e(m.agenda_de_horarios_ligada())?,
                      "modelo_titulo": motor::agenda::MODELO_TITULO_DO_COMPROMISSO, "modelo_texto": motor::agenda::MODELO_TEXTO_DO_COMPROMISSO,
                      "dias_da_semana": motor::agenda::DIAS_DA_SEMANA}))
        }
        // a regra só desta campanha; «geral» tira a regra própria e a campanha volta à regra geral
        "campanha.regra" => {
            let c = i(a, "id")?;
            let regra = if a.get("geral").and_then(|x| x.as_bool()) == Some(true) { Value::Null } else { regra_da_tela(a) };
            m.definir_regra_de_horarios_da_campanha(c, &regra, tela).map_err(|x| frase_da_regra(&x.to_string()))?;
            Ok(json!({"regra": e(m.regra_de_horarios_da_campanha(c))?}))
        }
        // o compromisso que a campanha cria: título, texto e duração; a duração só vai quando mudou (ela mora na
        // regra dos horários da campanha, e mandá-la dá à campanha uma regra própria)
        "campanha.compromisso" => {
            let c = i(a, "id")?;
            let mut d = serde_json::Map::new();
            for k in ["titulo", "texto"] {
                if let Some(t) = a.get(k).and_then(|x| x.as_str()) {
                    d.insert(k.into(), json!(t));
                }
            }
            let atual = e(m.compromisso_da_campanha(c))?;
            if let Some(n) = regra_da_tela(a).get("duracao_minutos").cloned() {
                if n != atual["duracao_minutos"] {
                    d.insert("duracao_minutos".into(), n);
                }
            }
            m.definir_compromisso_da_campanha(c, &Value::Object(d), tela).map_err(|x| frase_da_regra(&x.to_string()))?;
            Ok(json!({"compromisso": e(m.compromisso_da_campanha(c))?}))
        }
        "agenda.ligar" => {
            // a forma que traz `campos` (o contrato com o motor): a tela manda os valores juntos, por nome
            // (`ligar_agenda_com`), só os preenchidos; sem `campos`, um valor só (`ligar_agenda`)
            let forma = s(a, "forma")?;
            let opcao = a.get("opcao").and_then(|x| x.as_str()).unwrap_or("");
            let (r, valor) = match a.get("valores").and_then(|x| x.as_object()) {
                Some(o) => {
                    let cheios: serde_json::Map<String, Value> = o.iter().filter(|(_, v)| v.as_str().map(|t| !t.trim().is_empty()).unwrap_or(false)).map(|(k, v)| (k.clone(), json!(v.as_str().unwrap_or("").trim()))).collect();
                    if cheios.is_empty() {
                        return Err("falta preencher o valor da ligação".into());
                    }
                    let v = Value::Object(cheios);
                    (e(m.ligar_agenda_com(forma, opcao, &v, tela))?, v.to_string())
                }
                None => {
                    let v = s(a, "valor")?.to_string();
                    (e(m.ligar_agenda(forma, opcao, &v, tela))?, v)
                }
            };
            if mutante("M-T1") {
                *ULTIMO_VALOR.lock().unwrap() = Some((r["id"].clone(), valor));
            }
            Ok(r)
        }
        "agenda.chave" => {
            e(m.ligar_desligar_agenda(i(a, "id")?, b(a, "ligada")?, tela))?;
            Ok(json!({}))
        }
        "agenda.apagar" => {
            e(m.apagar_agenda(i(a, "id")?, tela))?;
            Ok(json!({}))
        }
        "agenda.testar" => e(m.testar_agenda(i(a, "id")?)),
        // a chave do convite de agenda: nasce em «esperar»; a tela só a muda pelo modal (o gesto da pessoa)
        "convite_agenda.chave" => {
            let p = s(a, "posicao")?;
            if mutante("M-T2") {
                return Ok(json!({"posicao": e(m.chave_do_convite_de_agenda())?})); // defeito: a confirmação não muda nada
            }
            e(m.definir_chave_do_convite_de_agenda(p, tela))?;
            Ok(json!({"posicao": e(m.chave_do_convite_de_agenda())?}))
        }

        // ---------- o convite que sumiu sem a pessoa virar conexão (D84 (g), D85) ----------
        "sumido" => Ok(json!({"opcao": m.opcao_convite_sumido(), "opcoes": motor::campanha::OPCOES_CONVITE_SUMIDO})),
        "sumido.definir" => {
            e(m.definir_opcao_convite_sumido(s(a, "valor")?, tela))?;
            Ok(json!({"opcao": m.opcao_convite_sumido()}))
        }

        // ---------- o contato de teste (item 87; D81 (b)) ----------
        "teste" => {
            let c = e(m.contato_de_teste())?;
            let nome = match c { Some(id) => m.nome_do_contato(id).ok(), None => None };
            let campanhas: Vec<Value> = e(m.listar_campanhas())?.into_iter().filter(|x| x["id"].as_i64().map(|id| m.campanha_de_teste(id).unwrap_or(false)).unwrap_or(false))
                .map(|x| json!({"id": x["id"], "nome": x["nome"], "ligada": x["ligada"]})).collect();
            Ok(json!({"contato": c, "nome": nome, "texto": motor::regras::TEXTO_DE_TESTE, "campanhas": campanhas}))
        }
        // pela lista (o número do contato) ou pelo endereço do perfil colado, de quem ainda não é contato: a pessoa entra
        // nos contatos pela importação do motor e é indicada; quem está numa campanha comum não serve (o contato de
        // teste nunca entra numa, e a lista da tela já não o oferece)
        "teste.indicar" => {
            let contato = match a.get("endereco").and_then(|x| x.as_str()).map(str::trim).filter(|x| !x.is_empty()) {
                Some(end) => {
                    let ch = motor::contatos::endereco_de_perfil(end).ok_or(motor::contatos::RECUSA_ENDERECO_DE_PERFIL)?;
                    e(m.importar_colados(end))?;
                    let c = e(m.contato_id(&ch))?;
                    let comum = e(m.campanhas_do_contato(c))?.into_iter().any(|k| {
                        k["estado"].as_str() != Some("fora") && !k["id"].as_i64().map(|id| m.campanha_de_teste(id).unwrap_or(false)).unwrap_or(false)
                    });
                    if comum {
                        return Err("Esta pessoa está numa campanha comum, e o contato de teste nunca entra numa. Escolha outra pessoa.".into());
                    }
                    c
                }
                None => i(a, "contato")?,
            };
            e(m.indicar_contato_de_teste(contato, tela))
        }
        "teste.tirar" => {
            e(m.tirar_contato_de_teste(tela))?;
            Ok(json!({}))
        }
        "teste.campanha" => {
            // a campanha de teste: os passos e o briefing de uma campanha que a pessoa escolhe (ou só visitar e
            // convidar), com o nome dado, só com o contato de teste, desligada
            let mut dados = match a.get("copiar").and_then(|x| x.as_i64()) {
                Some(id) => {
                    let c = e(m.campanha(id))?;
                    let mut d = json!({"passos": c["passos"]});
                    for k in CAMPOS_DO_BRIEFING.iter() {
                        d[k.to_string()] = c[k.to_string()].clone();
                    }
                    d
                }
                None => json!({"passos": [{"tipo": "visitar", "dias": 0}, {"tipo": "convite", "dias": 0}]}),
            };
            dados["nome"] = json!(s(a, "nome")?);
            let id = e(m.nova_campanha_de_teste(&dados, tela))?;
            Ok(json!({"id": id}))
        }

        // ---------- as regras aprendidas (itens 86 e 87; D82) ----------
        // ordem prospeccao-erros-e-modelo-da-ia@1, passos 2 e 3: as partes não achadas que têm ação esperando (a que não tem
        // mais se fecha antes), com quantas ações esperam, de quem, e a frase do motivo da última tentativa
        "aprendidas" => Ok(json!({"lista": e(m.regras_aprendidas())?, "pendentes": e(m.partes_nao_achadas())?, "contato_de_teste": e(m.contato_de_teste())?})),
        "regra.aprovar" => {
            e(m.aprovar_regra(s(a, "campo")?, tela))?;
            Ok(json!({}))
        }
        "regra.recusar" => {
            e(m.recusar_regra(s(a, "campo")?, tela))?;
            Ok(json!({}))
        }
        "regra.desfazer" => {
            e(m.desfazer_regra(s(a, "campo")?, tela))?;
            Ok(json!({}))
        }
        // «Tentar de novo» (ordem prospeccao-erros-e-modelo-da-ia@1, passo 3): o que não deu certo diz o motivo de verdade, a
        // frase do motor para o motivo da última tentativa (a IA desligada, a página que não veio, a resposta fora da forma, o
        // lugar que não existe, o que é de outra pessoa), sem o nome interno da parte nem o tipo da falha; o motivo inteiro
        // fica no registro do motor
        "regra.tentar" => {
            let campo = s(a, "campo")?;
            match m.tentar_de_novo(campo) {
                Ok(true) => Ok(json!({"achou": true})),
                Ok(false) | Err(_) => Ok(json!({"achou": false, "por_que": e(m.frase_da_ultima_tentativa(campo))?})),
            }
        }
        "regra.indicar" => Ok(json!({"passou": e(m.indicar_campo(s(a, "campo")?, s(a, "regra")?, tela))?})),
        "regra.testar" => e(m.testar_regra_no_contato_de_teste(s(a, "campo")?, tela)),
        _ => Err(format!("pedido «{nome}» não existe")),
    }
}

/// Dois valores iguais para a campanha: o mesmo JSON, sem contar campo vazio ou nulo (a tela manda «""» onde
/// o motor guarda nada) nem a diferença entre número inteiro e texto de número.
fn igual(a: &Value, b: &Value) -> bool {
    fn limpo(v: &Value) -> Value {
        match v {
            Value::Object(o) => Value::Object(o.iter().filter(|(_, x)| !matches!(x, Value::Null) && x.as_str() != Some("") && x.as_bool() != Some(false)).map(|(k, x)| (k.clone(), limpo(x))).collect()),
            Value::Array(a) => Value::Array(a.iter().map(limpo).collect()),
            Value::String(s) => Value::String(s.trim().to_string()),
            Value::Number(n) => json!(n.as_f64()),
            x => x.clone(),
        }
    }
    let (a, b) = (limpo(a), limpo(b));
    let vazio = |x: &Value| matches!(x, Value::Null) || x.as_object().map(|o| o.is_empty()).unwrap_or(false) || x.as_array().map(|o| o.is_empty()).unwrap_or(false);
    a == b || (vazio(&a) && vazio(&b))
}

/// Base64 padrão (o anexo escolhido na tela chega assim pelo pedido).
fn base64(t: &str) -> Result<Vec<u8>, String> {
    let t = t.split_once(',').map(|x| x.1).unwrap_or(t);
    let val = |c: u8| -> Option<u32> {
        match c {
            b'A'..=b'Z' => Some((c - b'A') as u32),
            b'a'..=b'z' => Some((c - b'a' + 26) as u32),
            b'0'..=b'9' => Some((c - b'0' + 52) as u32),
            b'+' => Some(62),
            b'/' => Some(63),
            _ => None,
        }
    };
    let mut out = Vec::new();
    let (mut acc, mut n) = (0u32, 0);
    for c in t.bytes().filter(|c| !c.is_ascii_whitespace() && *c != b'=') {
        acc = (acc << 6) | val(c).ok_or("anexo com caractere inválido")?;
        n += 6;
        if n >= 8 {
            n -= 8;
            out.push((acc >> n) as u8);
            acc &= (1 << n) - 1;
        }
    }
    Ok(out)
}

#[cfg(test)]
mod testes_juncao10 {
    use super::*;

    /// C60-02 (em parte; junção 10, passo 10): o intervalo das rotinas que o laço do aplicativo usa segue a escolha da
    /// pessoa (10 minutos, depois 30), e não um número fixo do programa. O laço roda no relógio de verdade do aplicativo
    /// aberto; quanto tempo a resposta leva para aparecer não se mede aqui.
    #[test]
    fn c60_02_o_intervalo_segue_a_escolha() {
        if std::env::var("PROSPECCAO_ROTINAS_SEGUNDOS").is_ok() {
            return; // o ensaio encurta o intervalo por esta variável; aqui vale a escolha da pessoa
        }
        let pasta = std::env::temp_dir().join(format!("prospeccao-c60-02-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&pasta);
        let m = motor_a_parte(pasta.clone()).unwrap();
        assert_eq!(intervalo_que_vale(Some(&m)), Duration::from_secs(60), "sem escolha, um minuto");
        m.definir_campo_por("rotinas-intervalo", "10", Chamador::Tela).unwrap();
        assert_eq!(intervalo_que_vale(Some(&m)), Duration::from_secs(600), "com 10, de 10 em 10 minutos");
        m.definir_campo_por("rotinas-intervalo", "30", Chamador::Tela).unwrap();
        assert_eq!(intervalo_que_vale(Some(&m)), Duration::from_secs(1800), "com 30, de 30 em 30 minutos");
        let _ = std::fs::remove_dir_all(&pasta);
    }
}

#[cfg(test)]
mod testes_juncao17 {
    use super::*;

    /// Junção 17, passo 2 (décimo acréscimo à nota do gerente à D89, (av)): a função que as duas cascas usam (o
    /// aplicativo de janela, `main.rs`, e o modo local, `servidor.rs`) devolve a página para abrir no navegador e deixa
    /// na resposta à tela a mesma página em `endereco_para_copiar`, só se ela não traz segredo; a página de entrada da
    /// IA não vai à tela.
    #[test]
    fn j17_o_endereco_para_copiar() {
        let pagina = "https://accounts.google.com/o/oauth2/v2/auth?client_id=id-ficticio&response_type=code&redirect_uri=http%3A%2F%2F127.0.0.1%3A5%2F&scope=x&state=s&code_challenge=c&code_challenge_method=S256";
        let mut r = json!({"ok": true, "dado": {"pedido": "p1", "endereco": pagina}});
        assert_eq!(tirar_endereco_da_autorizacao(PEDIDO_AUTORIZAR, &mut r).as_deref(), Some(pagina));
        assert_eq!(r["dado"]["endereco_para_copiar"], pagina);
        assert!(r["dado"].get("endereco").is_none());
        let com_segredo = format!("{pagina}&client_secret=segredo-ficticio");
        let mut r = json!({"ok": true, "dado": {"pedido": "p2", "endereco": com_segredo}});
        assert_eq!(tirar_endereco_da_autorizacao(PEDIDO_AUTORIZAR, &mut r).as_deref(), Some(com_segredo.as_str()));
        assert!(r["dado"].get("endereco_para_copiar").is_none(), "a página com segredo não vai à tela");
        let mut r = json!({"ok": true, "dado": {"pedido": "p3", "endereco": "http://127.0.0.1:9/entrar"}});
        assert!(tirar_endereco_da_autorizacao(PEDIDO_ABRIR_ENTRADA, &mut r).is_some());
        assert!(r["dado"].get("endereco_para_copiar").is_none() && r["dado"].get("endereco").is_none());
    }
}
