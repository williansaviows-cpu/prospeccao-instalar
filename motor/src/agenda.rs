//! A agenda (junção 5; D81 a D84; medidas da agenda de 20/11/2026).
//!
//! Formas de ligar, à escolha da pessoa (D82): o link de agendamento que ela cola; o endereço de agenda publicada,
//! com a opção do Google e a do Outlook; a ligação por API do Google ou da Microsoft, com a chave ou o token colado
//! na tela (D84: com o aviso de que não é a forma ideal; a escolha é dela); e o comando configurado na instalação.
//!
//! O horário livre soma TODAS as agendas ligadas: é livre só o horário livre em todas (C24-12). O arquivo da agenda
//! publicada traz a agenda inteira (títulos, descrições, locais, convidados; medido): o motor usa só as horas,
//! descarta o resto, guarda o ocupado em memória por alguns minutos e nunca em disco. Pelo endereço publicado a
//! agenda só é lida (C24-08); criar compromisso e mandar convite é só pela ligação por API ou pelo comando (C24-10).
//!
//! O segredo (o endereço publicado, a chave ou o token) vai ao cofre que o motor já usa (`segredo`); o banco guarda
//! só o NOME dele. Ele não volta à tela, ao registro, à exportação, à mensagem de erro, à lista por comando nem aos
//! pedidos à IA (C55-03).
//!
//! Transporte: endereço da própria máquina (`http://127.0.0.1`, o banco de ensaio) pelo cliente local; endereço
//! `https://` pelo `curl` do sistema, com o endereço e o cabeçalho entregues pela entrada padrão (nunca na linha de
//! comando, que outros programas da máquina leem). O caminho `https://` NÃO roda em nenhum teste (nada de rede de
//! verdade): está declarado como não exercitado.

use crate::erro::{erro, Erro, R};
use crate::motor::{Chamador, Motor};
use crate::tempo::{self, Hora};
use chrono::{DateTime, Datelike, Duration, FixedOffset, NaiveDate, NaiveDateTime, TimeZone, Timelike, Utc, Weekday};
use rusqlite::OptionalExtension;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::sync::Mutex;

/// As formas de ligar a agenda que a tela oferece (D82).
pub const FORMAS_DE_AGENDA: [&str; 4] = ["link", "publicada", "api", "comando"];
pub const OPCOES_PUBLICADA: [&str; 2] = ["google", "outlook"];
pub const OPCOES_API: [&str; 2] = ["google", "microsoft"];

/// O aviso que a tela mostra antes de guardar a chave ou o token colado (D84 (a)).
pub const AVISO_CHAVE_COLADA: &str = "Colar a chave ou o token da agenda aqui não é a forma ideal: quem tiver acesso a este computador e à sua senha pode usá-los. O sistema guarda o valor no cofre do sistema operacional e nunca o mostra de novo. A escolha é sua.";

/// Junção 7, passo 3: onde o motor guarda se o token colado sozinho já venceu (só o sim ou não e a hora).
/// O aviso da autorização que parou de renovar (junção 8, passo 3): o código de renovação foi recusado (no Google, o
/// aplicativo em teste o faz vencer em 7 dias).
pub const TIPO_DO_AVISO_DA_AUTORIZACAO: &str = "agenda-autorizacao-vencida";

/// Onde mora a marca da autorização que venceu: só o sim e a hora, nunca valor do aplicativo.
fn chave_da_autorizacao(id: i64) -> String {
    format!("agenda-autorizacao@{id}")
}

fn chave_do_token(id: i64) -> String {
    format!("agenda-token@{id}")
}

/// O aviso que acompanha o token de acesso colado sozinho (acabamento da agenda): ele vence, e a ligação para.
pub const AVISO_TOKEN_QUE_VENCE: &str = "O token de acesso colado sozinho vence (em geral em uma hora): quando vencer, a agenda deixa de ser lida e o convite de agenda não sai, até você colar outro. Para a ligação não vencer, use os três valores do aplicativo (o identificador, o segredo e o código de renovação): com eles o sistema renova o acesso sozinho.";

/// O rótulo do caminho preferido da ligação por API (D86): autorizar pelo navegador, sem colar código.
pub const ROTULO_AUTORIZAR: &str = "Autorizar pelo navegador (o caminho preferido: mais seguro que colar código)";

/// A regra dos campos da ligação por API, para a tela dizer embaixo dos campos.
pub const REGRA_DOS_CAMPOS_DA_API: &str = "Preencha os três valores do aplicativo (identificador, segredo e código de renovação), que não vencem, ou só o token de acesso, que vence.";

/// Quanto tempo o ocupado lido de uma agenda vale em memória (medido: o arquivo vem sempre inteiro, 2 MB).
pub const MINUTOS_EM_MEMORIA: i64 = 5;

/// Quantas páginas da lista dos compromissos do período da Microsoft uma leitura segue, no máximo (limite técnico,
/// escolha do executor da ordem prospeccao-leitura-outlook@1: na página de 10 da agenda, 1000 compromissos na janela);
/// passar dele é falha de leitura, nunca «livre».
pub const PAGINAS_DA_LISTA: usize = 100;

/// A grade antiga dos horários propostos (dias úteis, das 9h às 18h, de hora em hora, nos próximos 7 dias a partir de
/// amanhã; a medida contou 45 horários cheios por semana). Fica como o padrão da regra quando o horário de trabalho
/// é o padrão, e para `livres_na_grade`.
pub const GRADE_INICIO: u32 = 9;
pub const GRADE_FIM: u32 = 18;
pub const GRADE_DIAS: i64 = 7;

/// Os dias da semana como a regra os escreve (os mesmos do horário de trabalho).
pub const DIAS_DA_SEMANA: [&str; 7] = ["seg", "ter", "qua", "qui", "sex", "sab", "dom"];
/// Os padrões da regra dos horários que não vêm do horário de trabalho.
pub const PADRAO_DURACAO_MINUTOS: i64 = 60;
pub const PADRAO_DIAS_A_FRENTE: i64 = 7;
pub const PADRAO_ANTECEDENCIA_HORAS: i64 = 12;

/// A regra que a pessoa escolhe para os horários que o sistema propõe (acabamento da agenda): os dias e as horas em
/// que aceita reunião, a duração, quantos dias à frente e com quanta antecedência. Os horários saem de `inicio` em
/// passos da duração, cabendo inteiros antes de `fim`.
#[derive(Clone, Debug, PartialEq)]
pub struct RegraDeHorarios {
    pub dias: Vec<String>,
    pub inicio: u32,
    pub fim: u32,
    pub duracao: i64,
    pub dias_a_frente: i64,
    pub antecedencia_horas: i64,
}

impl RegraDeHorarios {
    /// A grade antiga (dias úteis, 9h às 18h, uma hora, sete dias, a partir de amanhã).
    pub fn grade_antiga() -> Self {
        RegraDeHorarios { dias: DIAS_DA_SEMANA[..5].iter().map(|x| x.to_string()).collect(), inicio: GRADE_INICIO * 60, fim: GRADE_FIM * 60,
                          duracao: PADRAO_DURACAO_MINUTOS, dias_a_frente: PADRAO_DIAS_A_FRENTE, antecedencia_horas: PADRAO_ANTECEDENCIA_HORAS }
    }

    pub fn json(&self) -> Value {
        let hm = |m: u32| format!("{:02}:{:02}", m / 60, m % 60);
        json!({"dias": self.dias, "inicio": hm(self.inicio), "fim": hm(self.fim), "duracao_minutos": self.duracao,
               "dias_a_frente": self.dias_a_frente, "antecedencia_horas": self.antecedencia_horas})
    }

    /// A regra com os campos dados por cima desta (o que não vem fica como está). Recusa o que não faz sentido.
    pub fn com(&self, v: &Value) -> R<Self> {
        let mut r = self.clone();
        if let Some(d) = v.get("dias") {
            let lista: Vec<String> = d.as_array().ok_or_else(|| Erro("os dias da regra vêm numa lista (seg, ter, qua, qui, sex, sab, dom)".into()))?
                .iter().filter_map(|x| x.as_str().map(|t| t.trim().to_lowercase())).collect();
            if lista.is_empty() || lista.iter().any(|x| !DIAS_DA_SEMANA.contains(&x.as_str())) {
                return erro("os dias da regra: escolha ao menos um entre seg, ter, qua, qui, sex, sab, dom");
            }
            r.dias = DIAS_DA_SEMANA.iter().filter(|x| lista.iter().any(|y| y == *x)).map(|x| x.to_string()).collect();
        }
        for (k, alvo) in [("inicio", &mut r.inicio), ("fim", &mut r.fim)] {
            if let Some(t) = v.get(k).and_then(|x| x.as_str()) {
                *alvo = tempo::ler_hhmm(t).map_err(|_| Erro(format!("a hora «{k}» da regra vem como HH:MM")))?;
            }
        }
        let num = |k: &str| v.get(k).map(|x| x.as_i64().ok_or_else(|| Erro(format!("«{k}» da regra é um número inteiro"))));
        if let Some(n) = num("duracao_minutos") {
            r.duracao = n?;
        }
        if let Some(n) = num("dias_a_frente") {
            r.dias_a_frente = n?;
        }
        if let Some(n) = num("antecedencia_horas") {
            r.antecedencia_horas = n?;
        }
        if r.duracao < 15 || r.duracao > 8 * 60 {
            return erro("a duração da reunião fica entre 15 minutos e 8 horas");
        }
        if r.inicio >= r.fim || (r.fim - r.inicio) as i64 > 24 * 60 || r.inicio as i64 + r.duracao > r.fim as i64 {
            return erro("as horas da regra: o começo antes do fim, com lugar para uma reunião inteira");
        }
        if !(1..=60).contains(&r.dias_a_frente) {
            return erro("quantos dias à frente: de 1 a 60");
        }
        if !(0..=24 * 30).contains(&r.antecedencia_horas) {
            return erro("a antecedência: de 0 a 720 horas");
        }
        Ok(r)
    }
}

fn sigla_do_dia(d: &NaiveDate) -> &'static str {
    DIAS_DA_SEMANA[d.weekday().num_days_from_monday() as usize]
}

type Intervalo = (Hora, Hora);

/// O ocupado em memória: (pasta de dados, agenda) → (hora da leitura, intervalos). Nunca em disco.
static EM_MEMORIA: Mutex<Option<HashMap<(String, i64), (Hora, Vec<Intervalo>)>>> = Mutex::new(None);

/// O token de acesso que a renovação trouxe: (pasta de dados, agenda) → (token, vence em). Só em memória: nunca no
/// cofre, no banco ou em arquivo (vence em uma hora; ao reabrir, o motor renova de novo).
static ACESSOS: Mutex<Option<HashMap<(String, i64), (String, Hora)>>> = Mutex::new(None);

fn nome_do_segredo(id: i64) -> String {
    format!("agenda-{id}")
}

/// Os três valores que não vencem, cada um com o seu nome no cofre.
const VALORES_QUE_NAO_VENCEM: [&str; 3] = ["identificador", "segredo", "renovacao"];

fn nome_do_valor(id: i64, campo: &str) -> String {
    format!("agenda-{id}-{campo}")
}

/// O valor como vai num formulário (`application/x-www-form-urlencoded`).
fn em_formulario(pares: &[(&str, &str)]) -> String {
    let cod = |t: &str| t.bytes().map(|b| match b {
        b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => (b as char).to_string(),
        b' ' => "+".to_string(),
        _ => format!("%{b:02X}"),
    }).collect::<String>();
    pares.iter().map(|(k, v)| format!("{}={}", cod(k), cod(v))).collect::<Vec<_>>().join("&")
}

// ---------------------------------------------------------------- o arquivo iCalendar (só as horas)

fn fuso_do_tzid(tzid: &str, local: FixedOffset) -> FixedOffset {
    match tzid {
        "UTC" | "Etc/UTC" | "GMT" | "Z" => FixedOffset::east_opt(0).unwrap(),
        // o Brasil sem horário de verão desde 2019
        "America/Sao_Paulo" | "America/Bahia" | "America/Fortaleza" | "America/Recife" | "America/Belem" | "America/Maceio" => FixedOffset::west_opt(3 * 3600).unwrap(),
        "America/Manaus" | "America/Cuiaba" | "America/Campo_Grande" | "America/Porto_Velho" | "America/Boa_Vista" => FixedOffset::west_opt(4 * 3600).unwrap(),
        // outro fuso: a hora local da instalação (declarado: sem a base de fusos)
        _ => local,
    }
}

/// Uma data-hora do arquivo: «20261125T120000Z» (UTC), com TZID, sem fuso (a hora local) ou só a data (dia inteiro).
fn ler_data(valor: &str, params: &str, local: FixedOffset) -> Option<(Hora, bool)> {
    let v = valor.trim();
    if params.contains("VALUE=DATE") && !params.contains("VALUE=DATE-TIME") || (v.len() == 8 && !v.contains('T')) {
        let d = NaiveDate::parse_from_str(v, "%Y%m%d").ok()?;
        return Some((local.from_local_datetime(&d.and_hms_opt(0, 0, 0)?).single()?, true));
    }
    if let Some(sem_z) = v.strip_suffix('Z') {
        let n = NaiveDateTime::parse_from_str(sem_z, "%Y%m%dT%H%M%S").ok()?;
        return Some((Utc.from_utc_datetime(&n).with_timezone(&local), false));
    }
    let n = NaiveDateTime::parse_from_str(v, "%Y%m%dT%H%M%S").ok()?;
    let fuso = params.split(';').find_map(|p| p.strip_prefix("TZID=")).map(|t| fuso_do_tzid(t.trim_matches('"'), local)).unwrap_or(local);
    Some((fuso.from_local_datetime(&n).single()?.with_timezone(&local), false))
}

fn duracao(v: &str) -> Option<Duration> {
    // PnDTnHnMnS / PnW (o necessário)
    let v = v.trim().strip_prefix('P')?;
    let (dias, resto) = match v.split_once('T') {
        Some((d, r)) => (d, r),
        None => (v, ""),
    };
    let mut total = Duration::zero();
    let mut num = String::new();
    for c in dias.chars() {
        if c.is_ascii_digit() {
            num.push(c);
        } else {
            let n: i64 = num.parse().ok()?;
            num.clear();
            total += match c { 'W' => Duration::weeks(n), 'D' => Duration::days(n), _ => return None };
        }
    }
    for c in resto.chars() {
        if c.is_ascii_digit() {
            num.push(c);
        } else {
            let n: i64 = num.parse().ok()?;
            num.clear();
            total += match c { 'H' => Duration::hours(n), 'M' => Duration::minutes(n), 'S' => Duration::seconds(n), _ => return None };
        }
    }
    Some(total)
}

#[derive(Default, Clone)]
struct Evento {
    uid: String,
    inicio: Option<(Hora, bool)>,
    fim: Option<Hora>,
    duracao: Option<Duration>,
    rrule: Option<String>,
    exdates: Vec<Hora>,
    recurrence_id: Option<Hora>,
    transparente: bool,
    cancelado: bool,
}

fn dia_da_semana(s: &str) -> Option<Weekday> {
    Some(match s.trim_start_matches(|c: char| c == '+' || c == '-' || c.is_ascii_digit()) {
        "MO" => Weekday::Mon,
        "TU" => Weekday::Tue,
        "WE" => Weekday::Wed,
        "TH" => Weekday::Thu,
        "FR" => Weekday::Fri,
        "SA" => Weekday::Sat,
        "SU" => Weekday::Sun,
        _ => return None,
    })
}

/// As ocorrências de uma regra de repetição (DAILY e WEEKLY com INTERVAL, COUNT, UNTIL e BYDAY; MONTHLY e YEARLY
/// no mesmo dia), até `ate`. COUNT conta desde o começo, inclusive o que fica antes da janela.
fn ocorrencias(inicio: Hora, regra: &str, ate: &Hora, local: FixedOffset) -> Vec<Hora> {
    let mut freq = "";
    let mut intervalo: i64 = 1;
    let mut count: Option<usize> = None;
    let mut until: Option<Hora> = None;
    let mut byday: Vec<Weekday> = vec![];
    for parte in regra.split(';') {
        let (k, v) = parte.split_once('=').unwrap_or((parte, ""));
        match k {
            "FREQ" => freq = match v { "DAILY" => "d", "WEEKLY" => "w", "MONTHLY" => "m", "YEARLY" => "y", _ => "" },
            "INTERVAL" => intervalo = v.parse().unwrap_or(1).max(1),
            "COUNT" => count = v.parse().ok(),
            "UNTIL" => until = ler_data(v, "", local).map(|x| if x.1 { x.0 + Duration::days(1) - Duration::seconds(1) } else { x.0 }),
            "BYDAY" => byday = v.split(',').filter_map(dia_da_semana).collect(),
            _ => {}
        }
    }
    let limite = match until {
        Some(u) if u < *ate => u,
        _ => *ate,
    };
    let mut out = vec![];
    let mut n = 0usize;
    let ainda = |h: &Hora, n: usize| *h <= limite && count.map(|c| n < c).unwrap_or(true);
    match freq {
        "w" if !byday.is_empty() => {
            // semana a semana, a partir da semana do início, nos dias pedidos, à mesma hora
            let seg = inicio - Duration::days(inicio.weekday().num_days_from_monday() as i64);
            let mut semana = 0i64;
            'fora: for _ in 0..5000 {
                for d in 0..7 {
                    let h = seg + Duration::weeks(semana) + Duration::days(d);
                    if h < inicio || !byday.contains(&h.weekday()) {
                        continue;
                    }
                    if !ainda(&h, n) {
                        break 'fora;
                    }
                    out.push(h);
                    n += 1;
                }
                semana += intervalo;
            }
        }
        "d" | "w" | "m" | "y" => {
            let mut h = inicio;
            for i in 0..5000i64 {
                if !ainda(&h, n) {
                    break;
                }
                out.push(h);
                n += 1;
                h = match freq {
                    "d" => inicio + Duration::days(intervalo * (i + 1)),
                    "w" => inicio + Duration::weeks(intervalo * (i + 1)),
                    "m" => {
                        let meses = (inicio.month0() as i64) + intervalo * (i + 1);
                        let ano = inicio.year() + (meses / 12) as i32;
                        match inicio.with_day(1).and_then(|x| x.with_year(ano)).and_then(|x| x.with_month((meses % 12) as u32 + 1)).and_then(|x| x.with_day(inicio.day())) {
                            Some(x) => x,
                            None => break,
                        }
                    }
                    _ => match inicio.with_year(inicio.year() + (intervalo * (i + 1)) as i32) {
                        Some(x) => x,
                        None => break,
                    },
                };
            }
        }
        _ => out.push(inicio),
    }
    out
}

/// Os intervalos ocupados do arquivo iCalendar na janela [de, ate): só as horas. Trata repetição (RRULE), exceções
/// (EXDATE e RECURRENCE-ID), TRANSP (TRANSPARENT não ocupa), STATUS (CANCELLED não ocupa), dia inteiro e hora em
/// UTC. Título, descrição, local e convidados não são lidos.
pub fn ocupados_do_ics(texto: &str, de: &Hora, ate: &Hora) -> Vec<(Hora, Hora)> {
    let local = *de.offset();
    // linhas dobradas: a que começa por espaço continua a anterior
    let mut linhas: Vec<String> = vec![];
    for l in texto.split('\n') {
        let l = l.trim_end_matches('\r');
        if (l.starts_with(' ') || l.starts_with('\t')) && !linhas.is_empty() {
            let u = linhas.len() - 1;
            linhas[u].push_str(&l[1..]);
        } else {
            linhas.push(l.to_string());
        }
    }
    let mut eventos: Vec<Evento> = vec![];
    let mut atual: Option<Evento> = None;
    for l in &linhas {
        if l == "BEGIN:VEVENT" {
            atual = Some(Evento::default());
            continue;
        }
        if l == "END:VEVENT" {
            if let Some(e) = atual.take() {
                eventos.push(e);
            }
            continue;
        }
        let Some(e) = atual.as_mut() else { continue };
        let Some((cab, valor)) = l.split_once(':') else { continue };
        let (nome, params) = cab.split_once(';').unwrap_or((cab, ""));
        match nome {
            "UID" => e.uid = valor.to_string(),
            "DTSTART" => e.inicio = ler_data(valor, params, local),
            "DTEND" => e.fim = ler_data(valor, params, local).map(|x| x.0),
            "DURATION" => e.duracao = duracao(valor),
            "RRULE" => e.rrule = Some(valor.to_string()),
            "EXDATE" => e.exdates.extend(valor.split(',').filter_map(|x| ler_data(x, params, local).map(|y| y.0))),
            "RECURRENCE-ID" => e.recurrence_id = ler_data(valor, params, local).map(|x| x.0),
            "TRANSP" => e.transparente = valor.trim() == "TRANSPARENT",
            "STATUS" => e.cancelado = valor.trim() == "CANCELLED",
            _ => {} // SUMMARY, DESCRIPTION, LOCATION, ATTENDEE e o resto: descartados
        }
    }
    // as exceções (RECURRENCE-ID) tiram a ocorrência original da repetição
    let mut trocadas: HashMap<String, Vec<Hora>> = HashMap::new();
    for e in eventos.iter().filter(|e| e.recurrence_id.is_some()) {
        trocadas.entry(e.uid.clone()).or_default().push(e.recurrence_id.unwrap());
    }
    let mut out = vec![];
    for e in &eventos {
        let Some((ini, dia_inteiro)) = e.inicio else { continue };
        let dur = match (e.fim, e.duracao) {
            (Some(f), _) => f - ini,
            (None, Some(d)) => d,
            (None, None) if dia_inteiro => Duration::days(1),
            _ => Duration::zero(),
        };
        let inicios = match (&e.rrule, e.recurrence_id) {
            (Some(r), None) => ocorrencias(ini, r, ate, local),
            _ => vec![ini],
        };
        for i in inicios {
            if e.recurrence_id.is_none() && (e.exdates.contains(&i) || trocadas.get(&e.uid).map(|v| v.contains(&i)).unwrap_or(false)) {
                continue;
            }
            if e.transparente || e.cancelado {
                continue;
            }
            let f = i + dur;
            if i < *ate && f > *de && f > i {
                out.push((i, f));
            }
        }
    }
    out
}

/// Os horários livres pela regra da pessoa: em cada dia da regra, de hoje até `dias_a_frente` dias à frente, das
/// horas da regra, em passos da duração, com a reunião inteira dentro das horas, começando depois de `agora` mais a
/// antecedência, sem cruzar nenhum intervalo ocupado.
pub fn livres_pela_regra(ocupados: &[(Hora, Hora)], agora: &Hora, regra: &RegraDeHorarios) -> Vec<Hora> {
    let mut r = regra.clone();
    if crate::mutante::ativo("M-AA-H1") {
        r = RegraDeHorarios::grade_antiga(); // mutante: a grade fixa antiga no lugar da regra da pessoa
    }
    if crate::mutante::ativo("M-AA-H2") {
        r.dias = RegraDeHorarios::grade_antiga().dias;
    }
    if crate::mutante::ativo("M-AA-H3") {
        (r.inicio, r.fim) = (GRADE_INICIO * 60, GRADE_FIM * 60);
    }
    let passo = if crate::mutante::ativo("M-AA-H4") { 60 } else { r.duracao };
    if crate::mutante::ativo("M-AA-H5") {
        r.dias_a_frente = PADRAO_DIAS_A_FRENTE;
    }
    if crate::mutante::ativo("M-AA-H6") {
        r.antecedencia_horas = PADRAO_ANTECEDENCIA_HORAS;
    }
    let primeiro = *agora + Duration::hours(r.antecedencia_horas);
    let mut out = vec![];
    for d in 0..=r.dias_a_frente {
        let dia = agora.date_naive() + Duration::days(d);
        out.extend(horarios_do_dia(&dia, agora, &r, passo, &primeiro, ocupados));
    }
    out
}

/// Os horários de um dia pela regra (os dias da semana, as horas, a duração `passo`), começando em `primeiro` ou depois, sem
/// cruzar nenhum intervalo ocupado. Sem o número de dias à frente: quem chama escolhe o dia.
fn horarios_do_dia(dia: &NaiveDate, agora: &Hora, r: &RegraDeHorarios, passo: i64, primeiro: &Hora, ocupados: &[(Hora, Hora)]) -> Vec<Hora> {
    let mut out = vec![];
    if !r.dias.iter().any(|x| x == sigla_do_dia(dia)) {
        return out;
    }
    let mut m = r.inicio as i64;
    while m + passo <= r.fim as i64 {
        let ini = dia.and_hms_opt(0, 0, 0).and_then(|x| agora.offset().from_local_datetime(&(x + Duration::minutes(m))).single());
        m += passo;
        let Some(ini) = ini else { continue };
        let fim = ini + Duration::minutes(passo);
        if ini >= *primeiro && !ocupados.iter().any(|(a, b)| *a < fim && *b > ini) {
            out.push(ini);
        }
    }
    out
}

/// D130 a D132 (dg): os horários na forma da lista dos propostos (`{inicio, fim, por_extenso}`), sem repetir o mesmo início, na
/// ordem do tempo (o que não se lê fica no fim, na ordem em que veio).
fn sem_repetir_em_ordem(v: Vec<Value>) -> Vec<Value> {
    let mut out: Vec<(Option<Hora>, Value)> = vec![];
    for x in v {
        let h = x["inicio"].as_str().and_then(|i| tempo::ler(i).ok());
        if out.iter().any(|(a, y)| (h.is_some() && *a == h) || y["inicio"] == x["inicio"]) {
            continue;
        }
        out.push((h, x));
    }
    out.sort_by(|a, b| match (&a.0, &b.0) {
        (Some(x), Some(y)) => x.cmp(y),
        (Some(_), None) => std::cmp::Ordering::Less,
        (None, Some(_)) => std::cmp::Ordering::Greater,
        (None, None) => std::cmp::Ordering::Equal,
    });
    out.into_iter().map(|(_, x)| x).collect()
}

/// D130 a D132 (dg): o dia por extenso, sem a hora («terça 01/12»).
pub fn dia_por_extenso(d: &NaiveDate) -> String {
    let n = ["segunda", "terça", "quarta", "quinta", "sexta", "sábado", "domingo"][d.weekday().num_days_from_monday() as usize];
    format!("{n} {:02}/{:02}", d.day(), d.month())
}

/// (dg): lê um dia pedido como a IA o escreveu: AAAA-MM-DD (o dia, sem hora) ou AAAA-MM-DDTHH:MM (com segundos e fuso também),
/// na hora local de `local`. O que não é data: `None` (quem chama ignora).
pub fn ler_dia_pedido(s: &str, local: FixedOffset) -> Option<(NaiveDate, Option<u32>)> {
    let t = s.trim().trim_matches(|c: char| c == '«' || c == '»' || c == '"' || c == '.');
    if let Ok(d) = NaiveDate::parse_from_str(t, "%Y-%m-%d") {
        return Some((d, None));
    }
    for f in ["%Y-%m-%dT%H:%M", "%Y-%m-%dT%H:%M:%S", "%Y-%m-%d %H:%M"] {
        if let Ok(x) = NaiveDateTime::parse_from_str(t, f) {
            return Some((x.date(), Some(x.hour() * 60 + x.minute())));
        }
    }
    tempo::ler(t).ok().map(|h| h.with_timezone(&local)).map(|h| (h.date_naive(), Some(h.hour() * 60 + h.minute())))
}

/// Os horários livres da grade antiga (dias úteis, das 9h às 18h, de hora em hora, a partir de amanhã) que não cruzam
/// nenhum intervalo ocupado.
pub fn livres_na_grade(ocupados: &[(Hora, Hora)], agora: &Hora) -> Vec<Hora> {
    let amanha = agora.date_naive() + Duration::days(1);
    let mut out = vec![];
    for d in 0..GRADE_DIAS {
        let dia = amanha + Duration::days(d);
        if matches!(dia.weekday(), Weekday::Sat | Weekday::Sun) {
            continue;
        }
        for h in GRADE_INICIO..GRADE_FIM {
            let Some(ini) = agora.offset().from_local_datetime(&dia.and_hms_opt(h, 0, 0).unwrap()).single() else { continue };
            let fim = ini + Duration::hours(1);
            if !ocupados.iter().any(|(a, b)| *a < fim && *b > ini) {
                out.push(ini);
            }
        }
    }
    out
}

/// A data-hora como a tela e a IA a leem: «quarta 25/11 10h».
/// O estado da marcação «compromisso criado» que vai ao pedido à IA (décimo segundo acréscimo (bd)), com a informação
/// de que o convite de agenda já foi enviado ao e-mail que a pessoa deu, com o dia e a hora (décimo sexto acréscimo (bl)).
/// Vale para a resposta que confirma quando o horário e o e-mail chegam juntos (ela só sai depois de o convite sair) e
/// para a confirmação que sai depois do convite, quando o e-mail chega depois.
pub(crate) fn marcacao_compromisso_criado(inicio: &Hora, email: &str) -> Value {
    let horario = por_extenso(inicio);
    json!({
        "estado": "compromisso criado",
        "horario": horario,
        "convite_de_agenda": format!("o convite de agenda já foi enviado ao e-mail {email}, para {horario}: a resposta avisa a pessoa de que o convite foi enviado a esse e-mail, com o dia e a hora"),
        "o_que_a_resposta_faz": "o compromisso da reunião está criado na agenda, com o convite de agenda ao e-mail da pessoa: a resposta confirma a reunião nesse horário"})
}

/// O estado da marcação «compromisso mudado» que vai ao pedido à IA (vigésimo acréscimo (bu)): o compromisso foi mudado na
/// agenda, de quando para quando, e a agenda mandou o convite atualizado ao convidado.
pub(crate) fn marcacao_compromisso_mudado(de: &Hora, para: &Hora, email: &str) -> Value {
    let horario = por_extenso(para);
    json!({
        "estado": "compromisso mudado",
        "horario": horario,
        "horario_anterior": por_extenso(de),
        "convite_de_agenda": format!("o compromisso da reunião foi mudado na agenda de {} para {horario}, e a agenda mandou o convite atualizado ao e-mail {email}: a resposta avisa a pessoa de que a reunião mudou para esse dia e hora", por_extenso(de)),
        "o_que_a_resposta_faz": "o compromisso da reunião foi mudado na agenda para o horário novo: a resposta confirma a mudança, com o dia e a hora"})
}

/// O identificador do compromisso como vai no caminho do pedido à agenda: o que não é letra, algarismo, «-», «_», «.» ou
/// «~» vai codificado.
fn no_caminho(id: &str) -> String {
    id.bytes().map(|b| match b {
        b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => (b as char).to_string(),
        _ => format!("%{b:02X}"),
    }).collect()
}

pub fn por_extenso(h: &Hora) -> String {
    let d = ["segunda", "terça", "quarta", "quinta", "sexta", "sábado", "domingo"][h.weekday().num_days_from_monday() as usize];
    if h.minute() == 0 {
        format!("{d} {:02}/{:02} {}h", h.day(), h.month(), h.hour())
    } else {
        format!("{d} {:02}/{:02} {}h{:02}", h.day(), h.month(), h.hour(), h.minute())
    }
}

// ---------------------------------------------------------------- transporte (sem o segredo em mensagem de erro)

struct Url {
    base: String,
    caminho: String,
    local: bool,
}

fn partir(url: &str) -> R<Url> {
    let u = url.trim();
    if let Some(resto) = u.strip_prefix("http://") {
        let (host, caminho) = resto.split_once('/').map(|(h, c)| (h, format!("/{c}"))).unwrap_or((resto, "/".to_string()));
        return Ok(Url { base: format!("http://{host}"), caminho, local: true });
    }
    if u.starts_with("https://") {
        return Ok(Url { base: String::new(), caminho: String::new(), local: false });
    }
    erro("o endereço da agenda tem de começar por https:// (ou ser o banco de ensaio na própria máquina)")
}

/// O endereço `https://` é da própria máquina (o banco de ensaio)? Só para ele vale o certificado de ensaio.
fn https_local(url: &str) -> bool {
    let resto = url.trim().strip_prefix("https://").unwrap_or("");
    let host = resto.split(['/', '?']).next().unwrap_or("");
    let host = host.rsplit_once(':').map(|(h, _)| h).unwrap_or(host);
    host == "127.0.0.1" || host == "localhost"
}

/// O que deu errado na conversa do `curl` com a agenda, pelo código de saída dele, sem o endereço.
fn falha_do_curl(codigo: i32) -> Erro {
    Erro(match codigo {
        6 => "não achei a agenda na rede (o nome do endereço não existe ou não há internet)".into(),
        7 => "a agenda não aceitou a conexão (o servidor não respondeu na porta)".into(),
        28 => "a agenda demorou demais para responder".into(),
        60 | 77 | 83 => "a conexão cifrada com a agenda foi recusada: o certificado dela não é confiável".into(),
        35 | 51 | 53 | 54 | 58 | 59 | 80 | 90 | 91 => "a conexão cifrada com a agenda não fechou".into(),
        c => format!("o curl do sistema terminou com o erro {c} ao falar com a agenda"),
    })
}

/// Pede e devolve (status, corpo), com o tipo do corpo dado (a renovação do acesso vai em formulário) e, só para
/// endereço `https://` da própria máquina, o certificado de ensaio em que confiar. A mensagem de erro nunca leva o
/// endereço nem o cabeçalho (podem ser segredo).
fn pedir_tudo(metodo: &str, url: &str, token: Option<&str>, corpo: Option<&str>, tipo: &str, ca: Option<&str>) -> R<(u16, String)> {
    let u = partir(url)?;
    if u.local {
        if crate::http::local(&u.base).is_err() {
            return erro("endereço http só na própria máquina (o banco de ensaio)");
        }
        let mut cab: Vec<(String, String)> = vec![];
        if let Some(t) = token {
            cab.push(("Authorization".into(), format!("Bearer {t}")));
        }
        cab.push(("Content-Type".into(), tipo.to_string()));
        let r = crate::http::pedir_com(metodo, &u.base, &u.caminho, corpo, &cab).map_err(|_| Erro("a agenda não respondeu (sem conexão)".into()))?;
        return Ok((r.status, r.corpo));
    }
    // https: o curl do sistema; o endereço e o cabeçalho vão pela entrada padrão (nunca na linha de comando)
    let mut cfg = format!("url = \"{}\"\nrequest = \"{metodo}\"\nsilent\nshow-error\nmax-time = 60\nwrite-out = \"\\n%{{http_code}}\"\n", url.replace('"', "%22"));
    if let Some(c) = ca.filter(|c| !c.trim().is_empty() && https_local(url)) {
        cfg.push_str(&format!("cacert = \"{}\"\n", c.replace('"', "")));
    }
    if let Some(t) = token {
        cfg.push_str(&format!("header = \"Authorization: Bearer {}\"\n", t.replace('"', "")));
    }
    if let Some(c) = corpo {
        cfg.push_str(&format!("header = \"Content-Type: {tipo}\"\n"));
        cfg.push_str(&format!("data = \"{}\"\n", c.replace('\\', "\\\\").replace('"', "\\\"")));
    }
    use std::io::Write;
    let mut p = std::process::Command::new("curl")
        .arg("-K")
        .arg("-")
        .stdin(std::process::Stdio::piped())
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::null())
        .spawn()
        .map_err(|_| Erro("não achei o programa curl do sistema para falar com a agenda".into()))?;
    p.stdin.take().ok_or_else(|| Erro("curl sem entrada".into()))?.write_all(cfg.as_bytes())?;
    let o = p.wait_with_output()?;
    if !o.status.success() {
        return Err(falha_do_curl(o.status.code().unwrap_or(-1)));
    }
    let s = String::from_utf8_lossy(&o.stdout).to_string();
    let (corpo, status) = s.rsplit_once('\n').unwrap_or(("", &s));
    Ok((status.trim().parse().unwrap_or(0), corpo.to_string()))
}

fn falha_de_status(status: u16) -> Erro {
    match status {
        401 | 403 => Erro(format!("a agenda recusou o acesso ({status}): a chave, o token ou o endereço da ligação pode ter mudado")),
        404 => Erro("a agenda não achou o endereço (404): o endereço publicado pode ter sido redefinido".into()),
        0 => Erro("a agenda não respondeu".into()),
        s => Erro(format!("a agenda respondeu {s}")),
    }
}

/// O que ocupa na lista dos compromissos do período da Microsoft: todo compromisso não cancelado cuja situação não é
/// «free» (vigésimo primeiro acréscimo (bx), a regra de antes: `!= "free"`; «tentative», «busy», «oof»,
/// «workingElsewhere» e «unknown» ocupam). O compromisso de dia inteiro vale o dia na hora local (a lista o dá da
/// meia-noite à meia-noite, sem fuso).
fn ocupados_da_lista(itens: &[Value], local: FixedOffset) -> R<Vec<Intervalo>> {
    itens.iter()
        .filter(|x| x["isCancelled"] != true || crate::mutante::ativo("M-LO-03"))
        .filter(|x| if crate::mutante::ativo("M-LO-05") { x["showAs"] == "busy" } else { x["showAs"] != "free" || crate::mutante::ativo("M-LO-02") })
        // o compromisso que ocupa sem hora que se saiba ler é falha de leitura (vigésimo primeiro acréscimo (by)), não «livre»
        .map(|x| hora_da_lista(x, local).ok_or_else(|| Erro("a agenda da Microsoft devolveu um compromisso sem hora que eu saiba ler".into())))
        .collect()
}

/// Os motivos que o Google dá na lista `errors` da agenda pedida (`reason`, só letras), para o aviso.
fn motivos_do_google(erros: &[Value]) -> String {
    let m: Vec<&str> = erros.iter().filter_map(|e| e["reason"].as_str()).filter(|r| !r.is_empty() && r.len() <= 40 && r.chars().all(|c| c.is_ascii_alphabetic())).collect();
    if m.is_empty() { String::new() } else { format!(" ({})", m.join(", ")) }
}

/// O início e o fim de um compromisso da lista da Microsoft.
fn hora_da_lista(x: &Value, local: FixedOffset) -> Option<Intervalo> {
    let (i, f) = (x["start"]["dateTime"].as_str()?, x["end"]["dateTime"].as_str()?);
    if x["isAllDay"] == true {
        let dia = |s: &str| NaiveDate::parse_from_str(s.get(..10)?, "%Y-%m-%d").ok().and_then(|d| local.from_local_datetime(&d.and_hms_opt(0, 0, 0)?).single());
        return Some((dia(i)?, dia(f)?));
    }
    Some((ler_rfc(i, local)?, ler_rfc(f, local)?))
}

fn ler_rfc(s: &str, local: FixedOffset) -> Option<Hora> {
    if let Ok(h) = DateTime::parse_from_rfc3339(s) {
        return Some(h.with_timezone(&local));
    }
    // a Microsoft devolve «2026-11-25T13:00:00.0000000» com timeZone «UTC» à parte
    let s = s.split('.').next().unwrap_or(s);
    NaiveDateTime::parse_from_str(s, "%Y-%m-%dT%H:%M:%S").ok().map(|n| Utc.from_utc_datetime(&n).with_timezone(&local))
}

fn utc_z(h: &Hora) -> String {
    h.with_timezone(&Utc).format("%Y-%m-%dT%H:%M:%SZ").to_string()
}

fn utc_sem_fuso(h: &Hora) -> String {
    h.with_timezone(&Utc).format("%Y-%m-%dT%H:%M:%S").to_string()
}

/// O pedido em formulário ao endereço do token (a troca da autorização pelo navegador), pelo mesmo transporte da
/// renovação.
pub(crate) fn pedir_formulario(m: &Motor, url: &str, corpo: &str) -> R<(u16, String)> {
    m.pedir_m("POST", url, None, Some(corpo), "application/x-www-form-urlencoded")
}

// ---------------------------------------------------------------- o motor

impl Motor {
    fn agendas_guardadas(&self) -> R<Vec<Value>> {
        Ok(self.cfg("agendas")?.and_then(|t| serde_json::from_str::<Vec<Value>>(&t).ok()).unwrap_or_default())
    }

    fn gravar_agendas(&self, v: &[Value]) -> R<()> {
        self.definir("agendas", &Value::Array(v.to_vec()).to_string())
    }

    /// As formas de ligar a agenda que a tela oferece (D82), com as opções e o aviso da chave colada (D84 (a)).
    /// Cada forma traz `campos` (o contrato com a tela, acabamento da agenda): `[{nome, rotulo, segredo, opcional,
    /// ajuda?}]`;
    /// a tela desenha um campo por item e manda os valores juntos, por nome (`ligar_agenda_com`, ou `ligar_agenda`
    /// com o objeto em JSON); campo `segredo` se digita mascarado e nunca volta à tela.
    pub fn formas_de_agenda(&self) -> Value {
        let campo = |nome: &str, rotulo: &str, segredo: bool, opcional: bool| json!({"nome": nome, "rotulo": rotulo, "segredo": segredo, "opcional": opcional});
        let ajuda = |mut c: Value, t: &str| {
            c["ajuda"] = json!(t);
            c
        };
        json!([
            {"forma": "link", "rotulo": "Link de agendamento que você criou e cola aqui", "segredo": false, "escreve": false,
             "campos": [campo("link", "Link de agendamento", false, false)]},
            {"forma": "publicada", "rotulo": "Endereço de agenda publicada (só leitura)", "opcoes": OPCOES_PUBLICADA, "segredo": true, "escreve": false,
             "campos": [campo("endereco", "Endereço secreto da agenda (formato iCal)", true, false)]},
            {"forma": "api", "rotulo": "Ligação por API (lê os horários e pode criar o compromisso e mandar o convite)", "opcoes": OPCOES_API, "segredo": true,
             "escreve": true, "aviso_da_chave_colada": AVISO_CHAVE_COLADA, "aviso_do_token_que_vence": AVISO_TOKEN_QUE_VENCE,
             "regra_dos_campos": REGRA_DOS_CAMPOS_DA_API,
             "campos": [ajuda(campo("identificador", "Identificador do aplicativo (client ID)", true, true), "Vem do aplicativo que você criou no Google Cloud ou no portal do Azure para ler a sua agenda."),
                        ajuda(campo("segredo", "Segredo do aplicativo (client secret)", true, true), "Vem junto do identificador, na mesma tela do aplicativo."),
                        ajuda(campo("renovacao", "Código de renovação (refresh token)", true, true), "Sai uma vez, quando você autoriza o aplicativo a ler a sua agenda; não vence. Com os três, o sistema renova o acesso sozinho."),
                        campo("locatario", "Locatário da Microsoft (só na Microsoft; em branco, «common»)", false, true),
                        ajuda(campo("token", "Ou só o token de acesso (vence em cerca de uma hora)", true, true), AVISO_TOKEN_QUE_VENCE)],
             "autorizar": {"rotulo": ROTULO_AUTORIZAR, "preferido": true, "endereco_de_retorno": crate::autorizar::ENDERECO_DE_RETORNO_A_REGISTRAR,
                           "prazo_s": crate::autorizar::PRAZO_DA_AUTORIZACAO_S,
                           "campos": {"google": self.campos_para_autorizar("google").unwrap_or(json!([])), "microsoft": self.campos_para_autorizar("microsoft").unwrap_or(json!([]))}}},
            {"forma": "comando", "rotulo": "Comando configurado na instalação (lê e pode criar o compromisso)", "segredo": false, "escreve": true,
             "campos": [campo("comando", "Comando, em JSON: {\"comando\": [programa, argumentos...]}", false, false),
                        campo("segredo", "Segredo entregue ao comando (opcional)", true, true)]},
        ])
    }

    /// Liga uma agenda com os valores dos `campos` da forma, juntos, por nome (`{"identificador": …, "segredo": …,
    /// "renovacao": …}` ou `{"token": …}` na API; `{"link": …}`; `{"endereco": …}`; `{"comando": …, "segredo"?: …}`).
    /// Devolve o mesmo que `ligar_agenda`, nunca um valor de segredo.
    pub fn ligar_agenda_com(&self, forma: &str, opcao: &str, valores: &Value, quem: Chamador) -> R<Value> {
        self.ligar_agenda(forma, opcao, &valores.to_string(), quem)
    }

    /// O valor como a tela o manda (o objeto dos `campos` em JSON, em qualquer forma) volta à forma de antes: o link,
    /// o endereço, o objeto da API, ou `{"comando": [...], "segredo"?}`. Valor que não é objeto fica como veio.
    fn valor_dos_campos(forma: &str, valor: &str) -> R<String> {
        let Some(v) = valor.trim().starts_with('{').then(|| serde_json::from_str::<Value>(valor.trim()).ok()).flatten().filter(|v| v.is_object()) else {
            return Ok(valor.to_string());
        };
        if crate::mutante::ativo("M-AA-08") {
            return Ok(valor.to_string()); // mutante: o objeto da tela guardado como o próprio valor
        }
        let txt = |k: &str| v.get(k).and_then(|x| x.as_str()).map(|x| x.trim().to_string()).filter(|x| !x.is_empty());
        Ok(match forma {
            "link" => txt("link").unwrap_or_default(),
            "publicada" => txt("endereco").unwrap_or_default(),
            "comando" => {
                let cmd = match v.get("comando") {
                    Some(Value::String(t)) => serde_json::from_str::<Value>(t).ok().map(|x| if x.is_object() { x["comando"].clone() } else { x })
                        .ok_or_else(|| Erro("o comando da agenda é um JSON {\"comando\": [programa, argumentos...]}".into()))?,
                    Some(x) => x.clone(),
                    None => Value::Null,
                };
                let mut cfg = json!({"comando": cmd});
                if let Some(sg) = txt("segredo") {
                    cfg["segredo"] = json!(sg);
                }
                cfg.to_string()
            }
            _ => valor.trim().to_string(),
        })
    }

    /// Liga uma agenda (a pessoa, na tela; ou por comando). `valor`: o link (forma «link»), o endereço publicado
    /// («publicada»), a chave ou o token («api») ou a configuração do comando em JSON («comando»:
    /// `{"comando": [...], "segredo": "valor opcional"}`). O segredo vai ao cofre e o banco guarda só o nome dele.
    /// Devolve `{id, forma, opcao, ligada, tem_segredo}`, sem o valor.
    pub fn ligar_agenda(&self, forma: &str, opcao: &str, valor: &str, quem: Chamador) -> R<Value> {
        let valor = Self::valor_dos_campos(forma, valor)?;
        let valor = valor.trim();
        if !FORMAS_DE_AGENDA.contains(&forma) {
            return erro(format!("forma de ligar a agenda: use {}", FORMAS_DE_AGENDA.join(", ")));
        }
        match forma {
            "publicada" if !OPCOES_PUBLICADA.contains(&opcao) => return erro("endereço publicado: escolha a opção do Google ou a do Outlook"),
            "api" if !OPCOES_API.contains(&opcao) => return erro("ligação por API: escolha Google ou Microsoft"),
            _ => {}
        }
        if valor.is_empty() {
            return erro("falta o valor da ligação");
        }
        // junção 9, passo 8 (achado E13): o link de agendamento é um endereço da web completo, com https://
        if forma == "link" && !link_valido(valor) && !crate::mutante::ativo("M-J9-08") {
            return erro(RECUSA_LINK);
        }
        let mut lista = self.agendas_guardadas()?;
        let id = lista.iter().filter_map(|a| a["id"].as_i64()).max().unwrap_or(0) + 1;
        let mut a = json!({"id": id, "forma": forma, "opcao": opcao, "ligada": true, "ligada_em": tempo::iso(&self.agora())});
        match forma {
            "link" => a["link"] = json!(valor),
            "comando" => {
                let mut cfg: Value = serde_json::from_str(valor).map_err(|_| Erro("o comando da agenda é um JSON {\"comando\": [programa, argumentos...]}".into()))?;
                if cfg["comando"].as_array().map(|v| v.is_empty()).unwrap_or(true) {
                    return erro("o comando da agenda precisa do programa em «comando»");
                }
                if let Some(s) = cfg.get("segredo").and_then(|x| x.as_str()).map(String::from) {
                    self.guardar_segredo_da_agenda(id, &s)?;
                    a["segredo"] = json!(nome_do_segredo(id));
                    cfg.as_object_mut().unwrap().remove("segredo");
                }
                a["comando"] = cfg["comando"].clone();
            }
            "api" if valor.starts_with('{') => {
                // os campos juntos: os três valores que não vencem, ou só o token de acesso (que vence)
                let v: Value = serde_json::from_str(valor).map_err(|_| Erro("os campos da ligação por API vieram ilegíveis".into()))?;
                let txt = |k: &str| v.get(k).and_then(|x| x.as_str()).map(|x| x.trim().to_string()).filter(|x| !x.is_empty());
                let tres: Vec<Option<String>> = VALORES_QUE_NAO_VENCEM.iter().map(|k| txt(k)).collect();
                let quantos = tres.iter().filter(|x| x.is_some()).count();
                let publico = opcao == "microsoft" && quantos == 2 && tres[1].is_none();
                if publico {
                    // o aplicativo público da Microsoft: o identificador e o código de renovação, sem segredo
                    for (k, x) in [("identificador", &tres[0]), ("renovacao", &tres[2])] {
                        self.segredo.as_ref().ok_or_else(|| Erro("não há cofre ligado para guardar a ligação da agenda".into()))?.gravar(&nome_do_valor(id, k), x.as_deref().unwrap_or(""))?;
                    }
                    a["renova"] = json!(true);
                    a["publico"] = json!(true);
                    if let Some(l) = txt("locatario") {
                        a["locatario"] = json!(l);
                    }
                } else if quantos == 3 {
                    for (k, x) in VALORES_QUE_NAO_VENCEM.iter().zip(tres.iter()) {
                        let x = x.as_deref().unwrap_or("");
                        if crate::mutante::ativo("M-AA-06") {
                            a[format!("valor-{k}")] = json!(x); // mutante: os três valores no banco, fora do cofre
                        } else {
                            self.segredo.as_ref().ok_or_else(|| Erro("não há cofre ligado para guardar a ligação da agenda".into()))?.gravar(&nome_do_valor(id, k), x)?;
                        }
                    }
                    a["renova"] = json!(true);
                    if let Some(l) = txt("locatario") {
                        a["locatario"] = json!(l); // não é segredo (o nome do locatário da Microsoft)
                    }
                } else if quantos == 0 {
                    let Some(t) = txt("token") else { return erro("falta o valor da ligação: os três valores do aplicativo, ou o token de acesso") };
                    self.guardar_token_colado(&mut a, id, &t)?;
                } else {
                    let faltam: Vec<&str> = VALORES_QUE_NAO_VENCEM.iter().zip(tres.iter()).filter(|(_, x)| x.is_none()).map(|(k, _)| *k).collect();
                    let publico = if opcao == "microsoft" { "; na Microsoft com aplicativo público, sem segredo, bastam o identificador e o código de renovação" } else { "" };
                    return erro(format!("para a ligação que não vence faltam: {} (os três vão juntos; ou cole só o token de acesso{publico})", faltam.join(", ")));
                }
            }
            _ => self.guardar_token_colado(&mut a, id, valor)?,
        }
        lista.push(a.clone());
        self.gravar_agendas(&lista)?;
        self.registrar("agenda-ligada", None, None, json!({"agenda": id, "forma": forma, "opcao": opcao, "por": format!("{quem:?}")}))?;
        Ok(self.agenda_para_mostrar(&a))
    }

    /// Liga a agenda que a autorização pelo navegador trouxe (`autorizar`): o identificador, o segredo (se há) e o
    /// código de renovação só no cofre, como a ligação pelos três valores; o token de acesso que veio na troca, só em
    /// memória até vencer. Sem segredo é o aplicativo público (`publico`).
    pub(crate) fn ligar_agenda_autorizada(&self, opcao: &str, identificador: &str, segredo: Option<&str>, renovacao: &str, locatario: Option<&str>,
                                          token: &str, validade_s: i64, retorno_com_codigo: Option<String>, quem: Chamador) -> R<Value> {
        let mut lista = self.agendas_guardadas()?;
        let id = lista.iter().filter_map(|a| a["id"].as_i64()).max().unwrap_or(0) + 1;
        let mut a = json!({"id": id, "forma": "api", "opcao": opcao, "ligada": true, "ligada_em": tempo::iso(&self.agora()), "renova": true, "autorizada": true});
        let cofre = self.segredo.as_ref().ok_or_else(|| Erro("não há cofre ligado para guardar a ligação da agenda".into()))?;
        cofre.gravar(&nome_do_valor(id, "identificador"), identificador)?;
        match segredo {
            Some(s) => cofre.gravar(&nome_do_valor(id, "segredo"), s)?,
            None => a["publico"] = json!(true),
        }
        if !crate::mutante::ativo("M-AU-12") {
            cofre.gravar(&nome_do_valor(id, "renovacao"), renovacao)?; // (mutante M-AU-12: o código de renovação não é guardado)
        }
        if let Some(l) = locatario.filter(|x| !x.is_empty()) {
            a["locatario"] = json!(l);
        }
        if let Some(r) = retorno_com_codigo {
            a["retorno"] = json!(r); // só com o mutante M-AU-09
        }
        lista.push(a.clone());
        self.gravar_agendas(&lista)?;
        let vence = self.agora() + Duration::seconds(validade_s);
        ACESSOS.lock().unwrap().get_or_insert_with(HashMap::new).insert((self.pasta.to_string_lossy().to_string(), id), (token.to_string(), vence));
        self.registrar("agenda-ligada", None, None, json!({"agenda": id, "forma": "api", "opcao": opcao, "como": "autorizada", "por": format!("{quem:?}")}))?;
        Ok(self.agenda_para_mostrar(&a))
    }

    /// O endereço publicado, a chave ou o token colado: um valor só, no cofre. O token de acesso colado na API vence
    /// (marcado `vence`, com o aviso).
    fn guardar_token_colado(&self, a: &mut Value, id: i64, valor: &str) -> R<()> {
        if crate::mutante::ativo("M-C55-03e") {
            a["valor"] = json!(valor); // mutante: o segredo num arquivo de configuração (o banco)
        } else {
            self.guardar_segredo_da_agenda(id, valor)?;
        }
        a["segredo"] = json!(nome_do_segredo(id));
        if a["forma"] == "api" {
            a["vence"] = json!(true);
        }
        Ok(())
    }

    fn guardar_segredo_da_agenda(&self, id: i64, valor: &str) -> R<()> {
        let s = self.segredo.as_ref().ok_or_else(|| Erro("não há cofre ligado para guardar o segredo da agenda".into()))?;
        s.gravar(&nome_do_segredo(id), valor)
    }

    fn segredo_da_agenda(&self, a: &Value) -> R<Option<String>> {
        if let Some(v) = a.get("valor").and_then(|x| x.as_str()) {
            return Ok(Some(v.to_string()));
        }
        let Some(nome) = a["segredo"].as_str() else { return Ok(None) };
        let s = self.segredo.as_ref().ok_or_else(|| Erro("não há cofre ligado para ler o segredo da agenda".into()))?;
        s.ler(nome).map(Some).map_err(|_| Erro(format!("não consegui ler do cofre o segredo da agenda {}", a["id"])))
    }

    /// O que a tela e a lista por comando mostram de uma agenda: nunca o segredo (só que há um guardado).
    fn agenda_para_mostrar(&self, a: &Value) -> Value {
        let renova = a["renova"] == true;
        let mut v = json!({"id": a["id"], "forma": a["forma"], "opcao": a["opcao"], "ligada": a["ligada"], "ligada_em": a["ligada_em"],
                           "tem_segredo": a.get("segredo").is_some() || a.get("valor").is_some() || renova, "escreve": matches!(a["forma"].as_str(), Some("api") | Some("comando")),
                           "renova": renova, "vence": a["vence"] == true});
        if a["forma"] == "link" {
            v["link"] = a["link"].clone();
        }
        if a["vence"] == true && !crate::mutante::ativo("M-AA-07") {
            v["aviso"] = json!(AVISO_TOKEN_QUE_VENCE);
        }
        if a["vence"] == true && a["renova"] != true {
            // junção 7, passo 3 (por acréscimo): o token colado já venceu? `true` (a agenda o recusou, desde
            // `vencido_em`), `false` (a última leitura com ele deu certo, em `conferido_em`) ou `null` (ainda não lido
            // desde que foi colado: o sistema não sabe)
            let id = a["id"].as_i64().unwrap_or(0);
            let st = self.cfg(&chave_do_token(id)).ok().flatten().and_then(|t| serde_json::from_str::<Value>(&t).ok());
            match st {
                Some(s) if s["vencido"] == true => {
                    v["vencido"] = json!(true);
                    v["vencido_em"] = s["em"].clone();
                }
                Some(s) => {
                    v["vencido"] = json!(false);
                    v["conferido_em"] = s["em"].clone();
                }
                None => v["vencido"] = Value::Null,
            }
        }
        if renova {
            // junção 8, passo 3 (por acréscimo): a autorização parou de renovar? `true` (o serviço recusou o código de
            // renovação, desde `vencida_em`) ou `false` (a última renovação deu certo, ou ainda não houve recusa)
            let id = a["id"].as_i64().unwrap_or(0);
            match self.cfg(&chave_da_autorizacao(id)).ok().flatten().and_then(|t| serde_json::from_str::<Value>(&t).ok()) {
                Some(s) if s["vencida"] == true => {
                    v["autorizacao_vencida"] = json!(true);
                    v["vencida_em"] = s["em"].clone();
                }
                _ => v["autorizacao_vencida"] = json!(false),
            }
        }
        if let Some(l) = a.get("locatario") {
            v["locatario"] = l.clone();
        }
        for k in ["publico", "autorizada"] {
            if a[k] == true {
                v[k] = json!(true);
            }
        }
        if let Some(r) = a.get("retorno") {
            v["retorno"] = r.clone(); // só com o mutante M-AU-09 (o endereço de retorno com o código)
        }
        if crate::mutante::ativo("M-AA-05") && renova {
            v["identificador"] = json!(self.valor_da_agenda(a, "identificador").ok()); // mutante: a tela reaberta mostra o identificador
        }
        if crate::mutante::ativo("M-C55-03b") {
            v["valor"] = json!(self.segredo_da_agenda(a).ok().flatten()); // mutante: a tela reaberta mostra o valor
        }
        v
    }

    /// As agendas ligadas ou desligadas, como a tela reaberta e a lista por comando as mostram (sem segredo).
    pub fn listar_agendas(&self) -> R<Vec<Value>> {
        // junção 9, passo 8: com mais de um link, só um é mandado (o ligado mais novo); a lista diz qual
        let guardadas = self.agendas_guardadas()?;
        let mandado = guardadas.iter().rev().find(|a| a["forma"] == "link" && a["ligada"] == true).map(|a| a["id"].clone());
        Ok(guardadas
            .iter()
            .map(|a| {
                let mut v = self.agenda_para_mostrar(a);
                if a["forma"] == "link" {
                    v["mandado"] = json!(Some(&a["id"]) == mandado.as_ref() && !crate::mutante::ativo("M-J9-08b"));
                }
                v
            })
            .collect())
    }

    /// A chave da ligação na tela: desliga (por comando também: D52 deixa desligar qualquer coisa) ou volta a ligar.
    pub fn ligar_desligar_agenda(&self, id: i64, ligada: bool, quem: Chamador) -> R<()> {
        let mut lista = self.agendas_guardadas()?;
        let a = lista.iter_mut().find(|a| a["id"] == id).ok_or_else(|| Erro(format!("não há agenda {id}")))?;
        a["ligada"] = json!(ligada);
        self.gravar_agendas(&lista)?;
        self.esquecer_em_memoria(id);
        self.registrar(if ligada { "agenda-religada" } else { "agenda-desligada" }, None, None, json!({"agenda": id, "por": format!("{quem:?}")}))
    }

    /// Tira a agenda e apaga o segredo dela do cofre.
    pub fn apagar_agenda(&self, id: i64, quem: Chamador) -> R<()> {
        let mut lista = self.agendas_guardadas()?;
        let antes = lista.len();
        if let Some(a) = lista.iter().find(|a| a["id"] == id) {
            if let (Some(n), Some(s)) = (a["segredo"].as_str(), self.segredo.as_ref()) {
                let _ = s.apagar(n);
            }
            if let (true, Some(s)) = (a["renova"] == true, self.segredo.as_ref()) {
                for k in VALORES_QUE_NAO_VENCEM {
                    let _ = s.apagar(&nome_do_valor(id, k));
                }
            }
        }
        self.esquecer_acesso(id);
        let _ = crate::banco::apagar_config(&self.db, &chave_do_token(id));
        let _ = crate::banco::apagar_config(&self.db, &chave_da_autorizacao(id));
        lista.retain(|a| a["id"] != id);
        if lista.len() == antes {
            return erro(format!("não há agenda {id}"));
        }
        self.gravar_agendas(&lista)?;
        self.esquecer_em_memoria(id);
        self.registrar("agenda-apagada", None, None, json!({"agenda": id, "por": format!("{quem:?}")}))
    }

    /// A autorização da agenda parou de renovar (o serviço recusou o código de renovação): marca a agenda, com a hora,
    /// e abre o aviso com o que fazer (um aviso aberto por assunto). Nunca guarda valor do aplicativo.
    fn marcar_autorizacao_vencida(&self, a: &Value) -> R<()> {
        let id = a["id"].as_i64().unwrap_or(0);
        self.definir(&chave_da_autorizacao(id), &json!({"vencida": true, "em": tempo::iso(&self.agora())}).to_string())?;
        let quem = if a["opcao"] == "google" { "do Google" } else { "da Microsoft" };
        let porque = if a["opcao"] == "google" { " (no Google, o aplicativo em teste, Testing, faz a autorização vencer em 7 dias)" } else { "" };
        self.avisar(TIPO_DO_AVISO_DA_AUTORIZACAO, &format!("A autorização da agenda {quem} venceu{porque}: ela não está sendo lida e o convite de agenda não sai até ela ser autorizada de novo pelo navegador."), None, None)
    }

    /// Fecha o aviso da autorização vencida quando nenhuma agenda está mais vencida (a pessoa autorizou de novo).
    pub(crate) fn fechar_aviso_da_autorizacao_se_nada_vencido(&self) -> R<()> {
        let vencidas = self.listar_agendas()?.iter().filter(|x| x["autorizacao_vencida"] == true).count();
        if vencidas == 0 {
            self.db.execute("UPDATE avisos SET resolvido = 1 WHERE tipo = ?1 AND resolvido = 0", [TIPO_DO_AVISO_DA_AUTORIZACAO])?;
        }
        Ok(())
    }

    /// O pedido do motor: com o certificado de ensaio (`agenda-certificado-de-ensaio`), que só vale para endereço
    /// `https://` da própria máquina.
    fn pedir_m(&self, metodo: &str, url: &str, token: Option<&str>, corpo: Option<&str>, tipo: &str) -> R<(u16, String)> {
        let ca = self.cfg("agenda-certificado-de-ensaio")?;
        pedir_tudo(metodo, url, token, corpo, tipo, ca.as_deref())
    }

    fn esquecer_acesso(&self, id: i64) {
        if let Some(m) = ACESSOS.lock().unwrap().as_mut() {
            m.remove(&(self.pasta.to_string_lossy().to_string(), id));
        }
    }

    /// Um dos três valores que não vencem, do cofre.
    fn valor_da_agenda(&self, a: &Value, campo: &str) -> R<String> {
        if let Some(v) = a.get(format!("valor-{campo}")).and_then(|x| x.as_str()) {
            return Ok(v.to_string());
        }
        let s = self.segredo.as_ref().ok_or_else(|| Erro("não há cofre ligado para ler a ligação da agenda".into()))?;
        s.ler(&nome_do_valor(a["id"].as_i64().unwrap_or(0), campo)).map_err(|_| Erro(format!("não consegui ler do cofre a ligação da agenda {}", a["id"])))
    }

    /// O endereço da renovação: o do fornecedor; no ensaio, o do banco de ensaio na própria máquina
    /// (`agenda-renovacao-<opcao>`, aceito só se for endereço local).
    fn endereco_da_renovacao(&self, a: &Value) -> R<String> {
        self.endereco_do_token(a["opcao"].as_str().unwrap_or(""), a["locatario"].as_str())
    }

    /// O endereço do token do fornecedor (a renovação e a troca da autorização pelo navegador); no ensaio, o banco de
    /// ensaio (`agenda-renovacao-<opcao>`, só endereço local).
    pub(crate) fn endereco_do_token(&self, opcao: &str, locatario: Option<&str>) -> R<String> {
        let loc = locatario.filter(|x| !x.is_empty()).unwrap_or("common").to_string();
        let base = match self.cfg(&format!("agenda-renovacao-{opcao}"))? {
            Some(b) => {
                crate::http::local(&b).map_err(|_| Erro("o endereço da renovação só pode ser trocado para o banco de ensaio na própria máquina".into()))?;
                Some(b.trim_end_matches('/').to_string())
            }
            None => None,
        };
        Ok(match (opcao, base) {
            ("google", Some(b)) => format!("{b}/token"),
            ("google", None) => "https://oauth2.googleapis.com/token".into(),
            (_, Some(b)) => format!("{b}/{loc}/oauth2/v2.0/token"),
            (_, None) => format!("https://login.microsoftonline.com/{loc}/oauth2/v2.0/token"),
        })
    }

    /// Renova o acesso pelos três valores que não vencem: pede um token novo ao fornecedor, guarda-o só em memória
    /// até vencer e, se o fornecedor trocou o código de renovação (a Microsoft troca), guarda o novo no cofre. Nenhum
    /// valor vai ao registro, ao aviso ou à mensagem de erro.
    fn renovar_acesso(&self, a: &Value) -> R<String> {
        let id = a["id"].as_i64().unwrap_or(0);
        // o aplicativo público da Microsoft não tem segredo: a renovação vai sem ele (mandar um segredo é recusado)
        let publico = a["publico"] == true;
        let seg = if publico { String::new() } else { self.valor_da_agenda(a, "segredo")? };
        let (ident, ren) = (self.valor_da_agenda(a, "identificador")?, self.valor_da_agenda(a, "renovacao")?);
        let mut pares = vec![("grant_type", "refresh_token"), ("client_id", ident.as_str())];
        if !publico || crate::mutante::ativo("M-AU-10") {
            pares.push(("client_secret", seg.as_str())); // mutante M-AU-10: o aplicativo público manda um segredo vazio
        }
        pares.push(("refresh_token", ren.as_str()));
        if a["opcao"] != "google" {
            pares.push(("scope", "https://graph.microsoft.com/Calendars.ReadWrite offline_access"));
        }
        let (st, corpo) = self.pedir_m("POST", &self.endereco_da_renovacao(a)?, None, Some(&em_formulario(&pares)), "application/x-www-form-urlencoded")?;
        if st != 200 {
            let mut motivo = match st {
                400 => "a agenda recusou a renovação do acesso: o código de renovação não vale mais (foi revogado ou trocado), e a agenda só volta a ser lida ligada de novo".to_string(),
                401 | 403 => "a agenda recusou a renovação do acesso: o identificador ou o segredo do aplicativo não confere".to_string(),
                0 => "a renovação do acesso não respondeu".to_string(),
                s => format!("a renovação do acesso respondeu {s}"),
            };
            if crate::mutante::ativo("M-AA-04") {
                motivo = format!("{motivo} (segredo {seg})"); // mutante: o segredo do aplicativo na mensagem de erro
            }
            self.registrar("agenda-renovacao-falhou", None, None, json!({"agenda": id, "status": st}))?;
            if st == 400 && !crate::mutante::ativo("M-J8-03b") {
                self.marcar_autorizacao_vencida(a)?; // (mutante M-J8-03b: a autorização que venceu não é dita)
            }
            return Err(Erro(motivo));
        }
        let v: Value = serde_json::from_str(&corpo).map_err(|_| Erro("a renovação do acesso devolveu algo que não sei ler".into()))?;
        let token = v["access_token"].as_str().map(String::from).ok_or_else(|| Erro("a renovação do acesso veio sem o token".into()))?;
        let _ = crate::banco::apagar_config(&self.db, &chave_da_autorizacao(id)); // renovou: a autorização vale
        let validade = v["expires_in"].as_i64().unwrap_or(3600);
        let vence = self.agora() + Duration::seconds(validade);
        let mut rotacionou = false;
        if let Some(novo) = v["refresh_token"].as_str().filter(|x| *x != ren) {
            rotacionou = true;
            if !crate::mutante::ativo("M-AA-03") {
                if a.get("valor-renovacao").is_some() {
                    let mut lista = self.agendas_guardadas()?;
                    if let Some(x) = lista.iter_mut().find(|x| x["id"] == id) {
                        x["valor-renovacao"] = json!(novo);
                    }
                    self.gravar_agendas(&lista)?;
                } else {
                    self.segredo.as_ref().ok_or_else(|| Erro("não há cofre ligado para guardar a ligação da agenda".into()))?.gravar(&nome_do_valor(id, "renovacao"), novo)?;
                }
            }
        }
        let mut det = json!({"agenda": id, "opcao": a["opcao"], "validade_s": validade, "trocou_o_codigo": rotacionou});
        if crate::mutante::ativo("M-AA-02") {
            det["codigo"] = json!(ren); // mutante: o código de renovação no registro
        }
        self.registrar("agenda-renovada", None, None, det)?;
        ACESSOS.lock().unwrap().get_or_insert_with(HashMap::new).insert((self.pasta.to_string_lossy().to_string(), id), (token.clone(), vence));
        Ok(token)
    }

    /// O token para pedir à API: o colado (que vence), ou o da renovação em memória enquanto vale (um minuto de folga
    /// antes de vencer); vencido ou ausente, renova.
    fn token_da_api(&self, a: &Value) -> R<Option<String>> {
        if a["renova"] != true {
            return self.segredo_da_agenda(a);
        }
        let chave = (self.pasta.to_string_lossy().to_string(), a["id"].as_i64().unwrap_or(0));
        if let Some((t, vence)) = ACESSOS.lock().unwrap().as_ref().and_then(|m| m.get(&chave)).cloned() {
            if self.agora() + Duration::minutes(1) < vence || crate::mutante::ativo("M-AA-01") {
                return Ok(Some(t));
            }
        }
        self.renovar_acesso(a).map(Some)
    }

    /// Pede à API com o token; com os três valores, a recusa (401) do acesso que venceu antes da hora faz renovar uma
    /// vez e pedir de novo. Com o token colado sozinho, a recusa diz que ele pode ter vencido.
    fn pedir_api(&self, a: &Value, metodo: &str, url: &str, corpo: Option<&str>) -> R<(u16, String)> {
        let token = self.token_da_api(a)?;
        let (st, c) = self.pedir_m(metodo, url, token.as_deref(), corpo, "application/json")?;
        if st == 401 && a["renova"] == true && !crate::mutante::ativo("M-AA-01") {
            self.esquecer_acesso(a["id"].as_i64().unwrap_or(0));
            let novo = self.renovar_acesso(a)?;
            return self.pedir_m(metodo, url, Some(&novo), corpo, "application/json");
        }
        if a["vence"] == true && a["renova"] != true {
            // junção 7, passo 3: o token colado sozinho guarda se a agenda o recusou (venceu) ou o aceitou, com a hora;
            // `listar_agendas` diz `vencido` (só a hora e o sim ou não; nunca o token)
            let id = a["id"].as_i64().unwrap_or(0);
            if st == 401 && !crate::mutante::ativo("M-J7-03") {
                self.definir(&chave_do_token(id), &json!({"vencido": true, "em": tempo::iso(&self.agora())}).to_string())?;
            } else if (200..300).contains(&st) {
                self.definir(&chave_do_token(id), &json!({"vencido": false, "em": tempo::iso(&self.agora())}).to_string())?;
            }
        }
        if st == 401 && a["vence"] == true {
            return Err(Erro("a agenda recusou o acesso (401): o token de acesso colado pode ter vencido; cole outro, ou ligue pelos três valores que não vencem".into()));
        }
        Ok((st, c))
    }

    fn esquecer_em_memoria(&self, id: i64) {
        let pasta = format!("{}#", self.pasta.to_string_lossy());
        if let Some(m) = EM_MEMORIA.lock().unwrap().as_mut() {
            m.retain(|(p, i), _| !(*i == id && p.starts_with(&pasta)));
        }
    }

    /// O link de agendamento ligado na instalação (forma «link»), se há um ligado.
    pub fn link_de_agenda_ligado(&self) -> R<Option<String>> {
        Ok(self.agendas_guardadas()?.into_iter().rev().find(|a| a["forma"] == "link" && a["ligada"] == true).and_then(|a| a["link"].as_str().map(String::from)))
    }

    /// Há agenda ligada de onde ler horários (publicada, API ou comando)?
    pub fn agenda_de_horarios_ligada(&self) -> R<bool> {
        Ok(self.agendas_guardadas()?.iter().any(|a| a["ligada"] == true && a["forma"] != "link"))
    }

    /// O ocupado de UMA agenda na janela. Em memória por `MINUTOS_EM_MEMORIA` minutos; nunca em disco.
    fn ocupado_da_agenda(&self, a: &Value, de: &Hora, ate: &Hora) -> R<Vec<Intervalo>> {
        let id = a["id"].as_i64().unwrap_or(0);
        // a janela entra na chave: a regra de uma campanha pode olhar mais dias à frente que a de outra
        let chave = (format!("{}#{}", self.pasta.to_string_lossy(), tempo::iso(ate)), id);
        let agora = self.agora();
        if let Some((quando, v)) = EM_MEMORIA.lock().unwrap().as_ref().and_then(|m| m.get(&chave)).cloned() {
            if agora - quando < Duration::minutes(MINUTOS_EM_MEMORIA) && agora >= quando {
                return Ok(v);
            }
        }
        let local = *de.offset();
        let segredo = self.segredo_da_agenda(a)?;
        // vigésimo primeiro acréscimo (bz): quantos compromissos a agenda devolveu, quando ela dá esse número (a lista da
        // Microsoft dá; o pedido de ocupados do Google só dá os ocupados)
        let compromissos: std::cell::Cell<Option<usize>> = std::cell::Cell::new(None);
        let ultimo_pedido: std::cell::RefCell<String> = std::cell::RefCell::new(String::new());
        let r: R<Vec<Intervalo>> = (|| match (a["forma"].as_str().unwrap_or(""), a["opcao"].as_str().unwrap_or("")) {
            ("publicada", _) => {
                let url = segredo.clone().ok_or_else(|| Erro("a agenda publicada está sem o endereço".into()))?;
                let lido = self.pedir_m("GET", &url, None, None, "application/json");
                let (st, corpo) = match lido {
                    Err(e) if crate::mutante::ativo("M-AA-E1") => return Err(Erro(format!("{} ({url})", e.0))), // mutante: o erro repete o endereço
                    r => r?,
                };
                if st != 200 {
                    if crate::mutante::ativo("M-AA-E1") {
                        return Err(Erro(format!("{} ({url})", falha_de_status(st).0)));
                    }
                    return Err(falha_de_status(st));
                }
                Ok(ocupados_do_ics(&corpo, de, ate))
            }
            ("api", "google") => {
                let base = self.base_da_api("google")?;
                let pedido = json!({"timeMin": utc_z(de), "timeMax": utc_z(ate), "items": [{"id": "primary"}]}).to_string();
                let (st, corpo) = self.pedir_api(a, "POST", &format!("{base}/calendar/v3/freeBusy"), Some(&pedido))?;
                if st != 200 {
                    return Err(falha_de_status(st));
                }
                let v: Value = serde_json::from_str(&corpo).map_err(|_| Erro("a agenda devolveu algo que não sei ler".into()))?;
                // vigésimo primeiro acréscimo (by): a resposta com a lista `errors` da agenda pedida, ou sem ela, é falha
                // de leitura, nunca «livre»
                let primaria = &v["calendars"]["primary"];
                if !primaria.is_object() && !crate::mutante::ativo("M-LO-10") {
                    return erro("a agenda do Google respondeu sem a agenda pedida");
                }
                if let Some(erros) = primaria["errors"].as_array().filter(|e| !e.is_empty()) {
                    if !crate::mutante::ativo("M-LO-09") {
                        return Err(Erro(format!("a agenda do Google respondeu com erro para a agenda pedida{}", motivos_do_google(erros))));
                    }
                }
                let ocupado = match primaria["busy"].as_array() {
                    Some(b) => b.clone(),
                    None if crate::mutante::ativo("M-LO-09") || crate::mutante::ativo("M-LO-10") => vec![],
                    None => return erro("a agenda do Google respondeu sem a lista dos ocupados"),
                };
                ocupado.iter().map(|b| (|| Some((ler_rfc(b["start"].as_str()?, local)?, ler_rfc(b["end"].as_str()?, local)?)))()
                    .ok_or_else(|| Erro("a agenda do Google devolveu um ocupado sem hora que eu saiba ler".into()))).collect()
            }
            ("api", "microsoft") => {
                let base = self.base_da_api("microsoft")?;
                if crate::mutante::ativo("M-LO-04") {
                    // mutante: o código de antes, o pedido de ocupados com «me» no lugar do endereço da conta (medido em
                    // 24/11/2026: volta 200, sem itens e com o erro 5035 dentro, e isso saía como «livre»)
                    let pedido = json!({"schedules": ["me"], "startTime": {"dateTime": utc_sem_fuso(de), "timeZone": "UTC"},
                                        "endTime": {"dateTime": utc_sem_fuso(ate), "timeZone": "UTC"}, "availabilityViewInterval": 60}).to_string();
                    let (st, corpo) = self.pedir_api(a, "POST", &format!("{base}/v1.0/me/calendar/getSchedule"), Some(&pedido))?;
                    if st != 200 {
                        return Err(falha_de_status(st));
                    }
                    let v: Value = serde_json::from_str(&corpo).map_err(|_| Erro("a agenda devolveu algo que não sei ler".into()))?;
                    return Ok(v["value"][0]["scheduleItems"].as_array().cloned().unwrap_or_default().iter()
                        .filter(|x| x["status"] != "free")
                        .filter_map(|x| Some((ler_rfc(x["start"]["dateTime"].as_str()?, local)?, ler_rfc(x["end"]["dateTime"].as_str()?, local)?))).collect());
                }
                // vigésimo primeiro acréscimo (bx): a lista dos compromissos do período (calendarView), seguindo as páginas
                // até acabar; sem fuso pedido, as horas vêm em UTC; só os campos das horas e da situação
                let mut url = format!("{base}/v1.0/me/calendarView?startDateTime={}&endDateTime={}&$select=start,end,showAs,isCancelled,isAllDay", utc_z(de), utc_z(ate));
                let mut itens: Vec<Value> = vec![];
                for pagina in 1..=PAGINAS_DA_LISTA {
                    let (st, corpo) = self.pedir_api(a, "GET", &url, None)?;
                    if crate::mutante::ativo("M-LO-14") {
                        *ultimo_pedido.borrow_mut() = url.clone();
                    }
                    if st != 200 {
                        if pagina > 1 && crate::mutante::ativo("M-LO-08") {
                            break; // mutante: a página seguinte que falha ignorada (fica o que veio)
                        }
                        if pagina > 1 && crate::mutante::ativo("M-LO-11") {
                            return Err(Erro(format!("{} ({url})", falha_de_status(st).0))); // mutante: o aviso diz o endereço do pedido
                        }
                        let f = falha_de_status(st);
                        return Err(if pagina > 1 { Erro(format!("a página {pagina} da lista dos compromissos falhou: {}", f.0)) } else { f });
                    }
                    let v: Value = serde_json::from_str(&corpo).map_err(|_| Erro("a agenda devolveu algo que não sei ler".into()))?;
                    // vigésimo primeiro acréscimo (by): a resposta com erro dentro, ou sem a lista, é falha de leitura
                    if v.get("error").is_some() && !crate::mutante::ativo("M-LO-07") {
                        return erro("a agenda da Microsoft respondeu com um erro dentro da resposta");
                    }
                    match v["value"].as_array() {
                        Some(l) => itens.extend(l.iter().cloned()),
                        None if crate::mutante::ativo("M-LO-06") => {}
                        None => return erro("a agenda da Microsoft respondeu sem a lista dos compromissos"),
                    }
                    match v["@odata.nextLink"].as_str() {
                        Some(_) if crate::mutante::ativo("M-LO-01") => break, // mutante: só a primeira página
                        Some(prox) => {
                            // o token só vai à própria agenda: a página seguinte em outro endereço não é seguida
                            if !prox.starts_with(&format!("{base}/")) {
                                return erro("a agenda mandou a página seguinte da lista para outro endereço, e o sistema não a seguiu");
                            }
                            url = prox.to_string();
                        }
                        None => {
                            compromissos.set(Some(itens.len()));
                            return ocupados_da_lista(&itens, local);
                        }
                    }
                    if pagina == PAGINAS_DA_LISTA {
                        return Err(Erro(format!("a lista dos compromissos passou de {PAGINAS_DA_LISTA} páginas, e o resto não foi lido")));
                    }
                }
                compromissos.set(Some(itens.len()));
                ocupados_da_lista(&itens, local)
            }
            ("comando", _) => {
                let v = self.rodar_comando_da_agenda(a, segredo.as_deref(), json!({"pedido": "ocupado", "de": tempo::iso(de), "ate": tempo::iso(ate)}))?;
                Ok(v["ocupado"].as_array().cloned().unwrap_or_default().iter()
                    .filter_map(|x| Some((ler_rfc(x["inicio"].as_str()?, local)?, ler_rfc(x["fim"].as_str()?, local)?))).collect())
            }
            _ => Ok(vec![]),
        })();
        match r {
            Ok(v) => {
                let mut det = json!({"agenda": id, "forma": a["forma"], "opcao": a["opcao"], "ocupados": v.len()});
                if let Some(n) = compromissos.get().filter(|_| !crate::mutante::ativo("M-LO-12")) {
                    det["compromissos"] = json!(if crate::mutante::ativo("M-LO-13") { v.len() } else { n });
                }
                if crate::mutante::ativo("M-LO-14") {
                    det["pedido"] = json!(ultimo_pedido.borrow().clone()); // mutante: o registro leva o endereço do pedido
                }
                if crate::mutante::ativo("M-C55-03c") {
                    det["pedido"] = json!(segredo.clone()); // mutante: o registro grava o pedido com o segredo
                }
                self.registrar("agenda-leitura", None, None, det)?;
                EM_MEMORIA.lock().unwrap().get_or_insert_with(HashMap::new).insert(chave, (agora, v.clone()));
                Ok(v)
            }
            Err(e) => {
                let motivo = if crate::mutante::ativo("M-C55-03a") { format!("{} ({})", e.0, segredo.clone().unwrap_or_default()) } else { e.0.clone() };
                self.registrar("agenda-falha", None, None, json!({"agenda": id, "forma": a["forma"], "motivo": motivo}))?;
                self.avisar("agenda", &format!("A agenda {id} não foi lida: {motivo}"), None, None)?;
                Err(Erro(motivo))
            }
        }
    }

    /// A base da API: a do fornecedor; no ensaio, a do banco de ensaio na própria máquina (`agenda-base-<opcao>`,
    /// aceita só se for endereço local).
    fn base_da_api(&self, opcao: &str) -> R<String> {
        if let Some(b) = self.cfg(&format!("agenda-base-{opcao}"))? {
            crate::http::local(&b).map_err(|_| Erro("a base da API da agenda só pode ser trocada para o banco de ensaio na própria máquina".into()))?;
            return Ok(b.trim_end_matches('/').to_string());
        }
        Ok(match opcao {
            "google" => "https://www.googleapis.com".into(),
            _ => "https://graph.microsoft.com".into(),
        })
    }

    fn rodar_comando_da_agenda(&self, a: &Value, segredo: Option<&str>, pedido: Value) -> R<Value> {
        use std::io::Write;
        let partes: Vec<String> = a["comando"].as_array().cloned().unwrap_or_default().iter().filter_map(|x| x.as_str().map(String::from)).collect();
        let (prog, args) = partes.split_first().ok_or_else(|| Erro("a agenda por comando está sem o programa".into()))?;
        let mut c = std::process::Command::new(prog);
        c.args(args).env_clear().stdin(std::process::Stdio::piped()).stdout(std::process::Stdio::piped()).stderr(std::process::Stdio::null());
        // o caminho de busca da máquina e os lugares conhecidos: aberto pelo sistema (dois cliques) o aplicativo só recebe
        // o caminho curto do sistema, e o programa da agenda por comando em outro lugar não seria achado
        c.env("PATH", crate::formas_de_ia::caminho_de_busca_de_uso());
        if let Some(s) = segredo {
            c.env("PROSPECCAO_AGENDA_SEGREDO", s); // pelo ambiente do programa, nunca na linha de comando
        }
        let mut p = c.spawn().map_err(|_| Erro("o comando da agenda não abriu".into()))?;
        p.stdin.take().ok_or_else(|| Erro("comando sem entrada".into()))?.write_all(pedido.to_string().as_bytes())?;
        let o = p.wait_with_output()?;
        if !o.status.success() {
            return erro("o comando da agenda terminou com erro");
        }
        serde_json::from_slice(&o.stdout).map_err(|_| Erro("o comando da agenda devolveu algo que não sei ler".into()))
    }

    /// O botão «testar a ligação» da tela: lê a agenda agora (sem a memória dos minutos) e diz se deu certo. A falha
    /// volta com o motivo, sem o segredo.
    pub fn testar_agenda(&self, id: i64) -> R<Value> {
        let a = self.agendas_guardadas()?.into_iter().find(|a| a["id"] == id).ok_or_else(|| Erro(format!("não há agenda {id}")))?;
        if a["forma"] == "link" {
            return Ok(json!({"ok": true, "forma": "link", "ocupados": null}));
        }
        self.esquecer_em_memoria(id);
        let agora = self.agora();
        let de = agora;
        let ate = agora + Duration::days(GRADE_DIAS);
        let v = self.ocupado_da_agenda(&a, &de, &ate)?;
        Ok(json!({"ok": true, "forma": a["forma"], "opcao": a["opcao"], "ocupados": v.len()}))
    }

    /// A regra dos horários da instalação: a que a pessoa escolheu ou, enquanto ela não escolher, a que parte do
    /// horário de trabalho (os dias e as horas dele; duração de uma hora, sete dias à frente, doze horas de
    /// antecedência). `{dias, inicio, fim, duracao_minutos, dias_a_frente, antecedencia_horas, origem}`, com `origem`
    /// «escolhida» ou «horario-de-trabalho».
    pub fn regra_de_horarios(&self) -> R<Value> {
        let (r, escolhida) = self.regra_da_instalacao()?;
        let mut v = r.json();
        v["origem"] = json!(if escolhida { "escolhida" } else { "horario-de-trabalho" });
        Ok(v)
    }

    fn regra_da_instalacao(&self) -> R<(RegraDeHorarios, bool)> {
        let partida = if crate::mutante::ativo("M-AA-H8") {
            RegraDeHorarios::grade_antiga() // mutante: a regra nasce fixa, não do horário de trabalho
        } else {
            let (ini, fim, dias) = self.horario();
            let mut r = RegraDeHorarios::grade_antiga();
            r.inicio = ini;
            r.fim = fim;
            let dias: Vec<String> = DIAS_DA_SEMANA.iter().filter(|x| dias.iter().any(|y| y == *x)).map(|x| x.to_string()).collect();
            if !dias.is_empty() {
                r.dias = dias;
            }
            r
        };
        match self.cfg("regra-de-horarios")?.and_then(|t| serde_json::from_str::<Value>(&t).ok()) {
            Some(v) => Ok((partida.com(&v)?, true)),
            None => Ok((partida, false)),
        }
    }

    /// Muda a regra dos horários da instalação; os campos que não vêm ficam como estão. Devolve a regra inteira.
    pub fn definir_regra_de_horarios(&self, regra: &Value, quem: Chamador) -> R<Value> {
        let v = self.definir_regra_de_horarios_dentro(regra, quem)?;
        // junção 13, passo 2 (D97 (a)): os horários que a IA propõe saem desta regra
        self.campo_geral_mudado(crate::campanhas::CAMPO_REGRA_DE_HORARIOS, quem)?;
        Ok(v)
    }

    fn definir_regra_de_horarios_dentro(&self, regra: &Value, quem: Chamador) -> R<Value> {
        let (atual, _) = self.regra_da_instalacao()?;
        let nova = atual.com(regra)?;
        self.definir("regra-de-horarios", &nova.json().to_string())?;
        self.registrar("regra-de-horarios", None, None, json!({"regra": nova.json(), "por": format!("{quem:?}")}))?;
        self.regra_de_horarios()
    }

    /// A regra que vale para a campanha: a dela, quando a campanha diz, ou a da instalação. Com `da_campanha`.
    pub fn regra_de_horarios_da_campanha(&self, campanha: i64) -> R<Value> {
        let (r, propria) = self.regra_que_vale(campanha)?;
        let mut v = r.json();
        v["da_campanha"] = json!(propria);
        Ok(v)
    }

    fn regra_que_vale(&self, campanha: i64) -> R<(RegraDeHorarios, bool)> {
        let (inst, _) = self.regra_da_instalacao()?;
        let c = self.config_da_campanha(campanha)?;
        match c.get("regra_de_horarios").filter(|x| x.is_object()) {
            Some(v) if !crate::mutante::ativo("M-AA-H7") => Ok((inst.com(v)?, true)),
            _ => Ok((inst, false)),
        }
    }

    /// A regra própria da campanha (os campos que não vêm seguem a da instalação); `null` tira a regra própria.
    pub fn definir_regra_de_horarios_da_campanha(&self, campanha: i64, regra: &Value, quem: Chamador) -> R<Value> {
        if !crate::mutante::ativo("M-J12-03") {
            self.exigir_campanha_mudavel_por(campanha, quem, "mudar a regra dos horários da campanha")?; // D93 (mutante M-J12-03: a regra e o compromisso ficam de fora)
        }
        let mut c = self.config_da_campanha(campanha)?;
        if regra.is_null() {
            if let Some(o) = c.as_object_mut() {
                o.remove("regra_de_horarios");
            }
        } else {
            let (inst, _) = self.regra_da_instalacao()?;
            let base = c.get("regra_de_horarios").filter(|x| x.is_object()).map(|v| inst.com(v)).transpose()?.unwrap_or(inst);
            c["regra_de_horarios"] = base.com(regra)?.json();
        }
        self.gravar_config_da_campanha(campanha, &c)?;
        self.registrar("regra-de-horarios", Some(campanha), None, json!({"regra": c.get("regra_de_horarios"), "por": format!("{quem:?}")}))?;
        self.regra_de_horarios_da_campanha(campanha)
    }

    /// Os horários livres para propor pela regra da instalação (ver `horarios_livres_pela`).
    pub fn horarios_livres(&self) -> R<Vec<Hora>> {
        let (r, _) = self.regra_da_instalacao()?;
        self.horarios_livres_pela(&r)
    }

    /// Os horários livres para propor na campanha, pela regra que vale para ela.
    pub fn horarios_livres_da_campanha(&self, campanha: i64) -> R<Vec<Hora>> {
        let (r, _) = self.regra_que_vale(campanha)?;
        self.horarios_livres_pela(&r)
    }

    /// Os horários livres para propor: os da regra menos o ocupado de TODAS as agendas ligadas (é livre só o horário
    /// livre em todas). Agenda desligada não é lida. Sem agenda de horários ligada, a lista vem vazia; agenda que
    /// falhou na leitura derruba o cálculo (nunca se propõe horário sem ler).
    fn horarios_livres_pela(&self, regra: &RegraDeHorarios) -> R<Vec<Hora>> {
        let agora = self.agora();
        let de = agora;
        let ate = agora.offset().from_local_datetime(&(agora.date_naive() + Duration::days(regra.dias_a_frente.max(PADRAO_DIAS_A_FRENTE) + 1)).and_hms_opt(0, 0, 0).unwrap()).single().unwrap_or(agora);
        let mut ocupado = vec![];
        let mut alguma = false;
        for a in self.agendas_guardadas()? {
            if (a["ligada"] != true && !crate::mutante::ativo("M-C24-08b")) || a["forma"] == "link" {
                continue;
            }
            if crate::mutante::ativo("M-C24-12") && alguma {
                continue; // mutante: só a primeira agenda ligada entra no cálculo
            }
            alguma = true;
            ocupado.extend(self.ocupado_da_agenda(&a, &de, &ate)?);
        }
        if !alguma {
            return Ok(vec![]);
        }
        // junção 6 (P53, C): o horário guardado para quem escolheu e ainda não deu o e-mail não é proposto a ninguém
        let guardados = self.intervalos_guardados()?;
        Ok(livres_pela_regra(&ocupado, &agora, regra).into_iter().filter(|h| !crate::guardado::cruza(h, regra.duracao, &guardados)).collect())
    }

    /// Os horários livres da campanha como a tela e o pedido à IA os levam: `[{inicio, fim, por_extenso}]`.
    pub fn horarios_livres_para_propor_da_campanha(&self, campanha: i64) -> R<Vec<Value>> {
        let (r, _) = self.regra_que_vale(campanha)?;
        self.para_propor(self.horarios_livres_pela(&r)?, r.duracao)
    }

    /// Os horários livres como a tela e o pedido à IA os levam: `[{inicio, fim, por_extenso}]` (só as horas), pela
    /// regra da instalação.
    pub fn horarios_livres_para_propor(&self) -> R<Vec<Value>> {
        let (r, _) = self.regra_da_instalacao()?;
        self.para_propor(self.horarios_livres_pela(&r)?, r.duracao)
    }

    fn para_propor(&self, livres: Vec<Hora>, duracao: i64) -> R<Vec<Value>> {
        let mut v: Vec<Value> = livres.iter().map(|h| json!({"inicio": tempo::iso(h), "fim": tempo::iso(&(*h + Duration::minutes(duracao))), "por_extenso": por_extenso(h)})).collect();
        if crate::mutante::ativo("M-C55-03d") {
            // mutante: o segredo da agenda vai à IA junto do pedido de escrever
            if let Some(a) = self.agendas_guardadas()?.into_iter().find(|a| a["ligada"] == true && a["forma"] != "link") {
                if let (Some(x), Some(s)) = (v.first_mut(), self.segredo_da_agenda(&a)?) {
                    x["fonte"] = json!(s);
                }
            }
        }
        Ok(v)
    }
}

// ---------------------------------------------------------------- o convite de agenda (D82, D83; C24-10)

/// A ação da fila que cria o compromisso e manda o convite de agenda pela API (ou pelo comando).
pub const CONVITE_AGENDA: &str = "convite-agenda";
/// As duas posições da chave do convite de agenda (D83 (a)); nasce em «esperar» e só a pessoa, na tela, a passa
/// para «sozinho» (item 32: o convite que sai sozinho é envio direto).
pub const CHAVE_ESPERAR: &str = "esperar";
pub const CHAVE_SOZINHO: &str = "sozinho";

/// Os estados da marcação com que a resposta a quem aceitou é escrita (décimo segundo acréscimo (bd)).
pub const MARCACAO_COMPROMISSO: &str = "compromisso";
pub const MARCACAO_FALTA_EMAIL: &str = "falta-email";
pub const MARCACAO_SEM_HORARIO: &str = "sem-horario";
/// Décimo terceiro acréscimo (bg): o horário reconhecido, mas a agenda não foi lida agora (a reunião não está marcada).
pub const MARCACAO_AGENDA_NAO_LIDA: &str = "agenda-nao-lida";
/// O estado «horário reconhecido e falta o e-mail», como vai ao pedido à IA.
pub const ESTADO_FALTA_EMAIL: &str = "horário reconhecido e falta o e-mail";
/// D137: o que a resposta faz no estado «horário reconhecido e falta o e-mail», à letra da ordem
/// `prospeccao-escolha-do-horario-oferecido@1` (a frase passou na prova do gerente de 26/11/2026 com a IA de verdade).
pub const O_QUE_A_RESPOSTA_FAZ_FALTA_EMAIL: &str = "a pessoa escolheu este horário, e para o convite de agenda falta o e-mail dela: a resposta diz que o convite da reunião vai para esse dia e hora e pede o e-mail para enviá-lo; não diz que a reunião está marcada, e não diz que o horário está livre nem que a agenda foi conferida";
/// A frase de antes da D137, só para o defeito plantado M-EH-02.
pub const O_QUE_A_RESPOSTA_FAZ_FALTA_EMAIL_DE_ANTES: &str = "a reunião ainda não está marcada, porque falta o e-mail da pessoa para o convite de agenda: a resposta pede o e-mail e não diz que a reunião está marcada";
/// D137: os estados da marcação em que o horário está reconhecido (falta o e-mail, compromisso criado, compromisso mudado e,
/// na sugestão, o compromisso ainda não criado): com eles, o pedido de escrita e o de revisão não levam a lista dos horários
/// livres lida agora nem o fato do pedido do contato.
pub const ESTADOS_COM_HORARIO_RECONHECIDO: [&str; 4] = [ESTADO_FALTA_EMAIL, "compromisso criado", "compromisso mudado", "horário reconhecido e compromisso ainda não criado"];

/// D137: o pedido de escrita (o que ele leva além da conversa) é de um horário da marcação reconhecido? O estado da marcação
/// com o horário reconhecido, ou o pedido do e-mail com o horário escolhido (o de `preparar_convite_de_agenda`).
pub(crate) fn horario_reconhecido_no_pedido(extra: &Value) -> bool {
    extra["marcacao"]["estado"].as_str().map(|e| ESTADOS_COM_HORARIO_RECONHECIDO.contains(&e)).unwrap_or(false) || extra.get("horario_escolhido").is_some()
}

/// O modelo de partida do compromisso criado (acabamento da agenda): a campanha troca o título e o texto; as marcas
/// `{nome}` (de quem aceitou) e `{campanha}` se trocam na hora. A duração é a da regra dos horários da campanha.
pub const MODELO_TITULO_DO_COMPROMISSO: &str = "Reunião: {campanha}";
pub const MODELO_TEXTO_DO_COMPROMISSO: &str = "Conversa com {nome}, marcada pela campanha «{campanha}».";

/// D129, trigésimo acréscimo (dd): a linha do registro de cada leitura do horário escolhido pela IA (a forma, o horário
/// aceito ou nenhum, e o motivo).
pub const TIPO_HORARIO_LIDO_PELA_IA: &str = "horario-lido-pela-ia";
/// (dd): a resposta sem nenhuma das duas formas ganha uma tentativa nova; persistindo, vale «NENHUM».
pub const TENTATIVAS_DO_HORARIO_SEM_FORMA: usize = 1;
/// (dd): a forma, na linha do registro, quando a IA não respondeu numa das duas formas ou falhou (as duas valem «NENHUM»).
pub const FORMA_SEM_FORMA: &str = "SEM FORMA";
pub const FORMA_FALHA_DA_IA: &str = "FALHA DA IA";
/// (dd): os motivos das leituras que valem «NENHUM» sem a IA dizer «NENHUM».
pub const MOTIVO_FORA_DA_LISTA: &str = "o horário que a IA disse não está na lista dos propostos";
pub const MOTIVO_HORARIO_SEM_FORMA: &str = "a IA não respondeu numa das duas formas";
pub const MOTIVO_IA_FALHOU_NO_HORARIO: &str = "a IA falhou ao ler o horário";

/// D130 a D132, trigésimo primeiro acréscimo (dg): a linha do registro de cada leitura do pedido do contato.
pub const TIPO_PEDIDO_DO_CONTATO: &str = "pedido-do-contato";
/// (dg): quantas tentativas novas a resposta sem nenhuma das duas formas ganha antes de valer «NÃO PEDIU».
pub const TENTATIVAS_DO_PEDIDO_SEM_FORMA: usize = 1;
/// (dg): quantos dias pedidos o programa confere, no máximo (os que são data, na ordem em que a IA os disse).
pub const DIAS_PEDIDOS_NO_MAXIMO: usize = 5;
/// (dg): a situação de cada pedido, como o fato `pedido_do_contato` a diz.
pub const SITUACAO_LIVRE: &str = "livre";
pub const SITUACAO_OCUPADO: &str = "ocupado";
pub const SITUACAO_NAO_CABE: &str = "não cabe nos horários em que a pessoa atende";
pub const SITUACAO_JA_PASSOU: &str = "já passou";
pub const SITUACAO_AGENDA_NAO_LIDA: &str = "agenda não lida";
/// (dg): a frase do programa que abre o fato `pedido_do_contato`.
pub const FRASE_DO_PEDIDO_DO_CONTATO: &str = "O que o contato pediu na última mensagem dele, cada pedido conferido agora na agenda pela regra de horários de quem usa: só o que diz «livre» foi lido agora na agenda e está livre.";
/// (dg): as formas da linha do registro quando a IA não respondeu numa das duas formas ou falhou (valem «NÃO PEDIU»).
/// D138: a forma da linha `TIPO_PEDIDO_DO_CONTATO` quando o fato não vem da leitura da IA, mas da conferência que o programa
/// faz na agenda do horário que o contato escolheu entre os oferecidos (`horario_escolhido_segue`).
pub const FORMA_CONFERENCIA_DO_PROGRAMA: &str = "CONFERÊNCIA DO PROGRAMA";
/// D138: o motivo dessa linha.
pub const MOTIVO_CONFERENCIA_DO_ESCOLHIDO: &str = "o horário que o contato escolheu entre os oferecidos, conferido agora na agenda pelo programa, sem leitura da IA";

pub const MOTIVO_PEDIDO_SEM_FORMA: &str = "a IA não respondeu numa das duas formas";
pub const MOTIVO_IA_FALHOU_NO_PEDIDO: &str = "a IA falhou ao ler o pedido";

/// (dd): o início do horário na forma da lista do pedido, AAAA-MM-DDTHH:MM (a hora local do próprio horário).
pub fn inicio_curto(h: &Hora) -> String {
    h.format("%Y-%m-%dT%H:%M").to_string()
}

/// Valor da chave `confirmar-convite@<ação>` quando nenhuma mensagem nova vai à conversa depois do convite ou da mudança
/// (vigésimo acréscimo (bw): a última mensagem nossa já anunciou aquele horário).
pub const SEM_MENSAGEM: &str = "sem-mensagem";

/// O compromisso que o sistema criou para a pessoa numa campanha (vigésimo acréscimo (bu)), pela ação do convite de agenda
/// feita: o identificador da agenda no recibo, o horário e o texto da ação (o convidado, o título, a agenda).
pub(crate) struct CompromissoCriado {
    pub id: String,
    pub inicio: Hora,
    pub fim: Hora,
    pub texto: Value,
}

fn preencher(modelo: &str, nome: &str, campanha: &str) -> String {
    modelo.replace("{nome}", nome).replace("{campanha}", campanha)
}

/// O primeiro endereço de e-mail do texto (a pessoa o dá na conversa).
pub fn email_no_texto(t: &str) -> Option<String> {
    for (i, c) in t.char_indices() {
        if c != '@' {
            continue;
        }
        let antes: String = t[..i].chars().rev().take_while(|x| x.is_alphanumeric() || "._%+-".contains(*x)).collect::<Vec<_>>().into_iter().rev().collect();
        let depois: String = t[i + 1..].chars().take_while(|x| x.is_alphanumeric() || ".-".contains(*x)).collect();
        let depois = depois.trim_end_matches('.').to_string();
        if !antes.is_empty() && depois.contains('.') {
            return Some(format!("{antes}@{depois}"));
        }
    }
    None
}

fn sem_acento(t: &str) -> String {
    t.to_lowercase().replace('ç', "c").replace('à', "a").replace('á', "a").replace('ã', "a").replace('â', "a").replace('é', "e").replace('ê', "e").replace('í', "i").replace('ó', "o").replace('ô', "o").replace('ú', "u")
}

/// O que o texto da pessoa diz do dia e da hora (décimo segundo acréscimo (bc)).
#[derive(Default, Debug)]
struct DiaEHora {
    /// os nomes dos dias da semana citados («quarta», «quarta-feira»)
    semana: Vec<Weekday>,
    /// as datas em números: (dia, mês, ano com 2 ou 4 algarismos, se dado)
    datas: Vec<(u32, u32, Option<i32>)>,
    /// «dia N»
    dias: Vec<u32>,
    /// as horas citadas: (hora, minuto)
    horas: Vec<(u32, u32)>,
}

fn ler_dia_e_hora(texto: &str, so_o_de_antes: bool) -> DiaEHora {
    let t = sem_acento(texto);
    let c: Vec<char> = t.chars().collect();
    let mut r = DiaEHora::default();
    for p in t.split(|x: char| !x.is_alphanumeric()) {
        let d = match p {
            "segunda" => Some(Weekday::Mon),
            "terca" => Some(Weekday::Tue),
            "quarta" => Some(Weekday::Wed),
            "quinta" => Some(Weekday::Thu),
            "sexta" => Some(Weekday::Fri),
            "sabado" => Some(Weekday::Sat),
            "domingo" => Some(Weekday::Sun),
            _ => None,
        };
        if let Some(d) = d {
            if !r.semana.contains(&d) {
                r.semana.push(d);
            }
        }
    }
    // os números do texto, com onde começam e onde acabam
    let mut nums: Vec<(usize, usize, u32)> = Vec::new();
    let mut i = 0;
    while i < c.len() {
        if c[i].is_ascii_digit() && (i == 0 || !c[i - 1].is_alphanumeric()) {
            let mut j = i;
            while j < c.len() && c[j].is_ascii_digit() {
                j += 1;
            }
            if j - i <= 4 {
                let n: u32 = c[i..j].iter().collect::<String>().parse().unwrap_or(9999);
                nums.push((i, j, n));
            }
            i = j;
        } else {
            i += 1;
        }
    }
    let fim_de_palavra = |k: usize| k >= c.len() || !c[k].is_alphanumeric();
    let antes = |k: usize, w: &str| -> bool {
        // a palavra `w` logo antes da posição k, separada por espaço
        let mut e = k;
        while e > 0 && c[e - 1] == ' ' {
            e -= 1;
        }
        let w: Vec<char> = w.chars().collect();
        e >= w.len() && c[e - w.len()..e] == w[..] && (e == w.len() || !c[e - w.len() - 1].is_alphanumeric()) && e < k
    };
    let mut usados = vec![false; nums.len()];
    // as datas: «27/11», «27/11/2026», «27/11/26»
    for a in 0..nums.len() {
        let (_, j, d) = nums[a];
        if usados[a] || j >= c.len() || c[j] != '/' || a + 1 >= nums.len() || nums[a + 1].0 != j + 1 {
            continue;
        }
        let (_, j2, m) = nums[a + 1];
        let mut ano = None;
        let mut fim = a + 1;
        if j2 < c.len() && c[j2] == '/' && a + 2 < nums.len() && nums[a + 2].0 == j2 + 1 {
            let (i3, j3, y) = nums[a + 2];
            if j3 - i3 == 2 || j3 - i3 == 4 {
                ano = Some(y as i32);
                fim = a + 2;
            }
        }
        if (1..=31).contains(&d) && (1..=12).contains(&m) {
            if !so_o_de_antes {
                r.datas.push((d, m, ano));
            }
            for u in usados.iter_mut().take(fim + 1).skip(a) {
                *u = true;
            }
        }
    }
    for (a, &(i0, j, n)) in nums.iter().enumerate() {
        if usados[a] {
            continue;
        }
        // «dia 27»
        if antes(i0, "dia") && (1..=31).contains(&n) && fim_de_palavra(j) {
            if !so_o_de_antes {
                r.dias.push(n);
            }
            continue;
        }
        if n > 23 || j - i0 > 2 {
            continue;
        }
        // «9h», «09h», «9hs», «9h00», «10h30»
        if j < c.len() && c[j] == 'h' {
            let mut k = j + 1;
            let mut minuto = 0;
            if k + 1 < c.len() && c[k].is_ascii_digit() && c[k + 1].is_ascii_digit() && fim_de_palavra(k + 2) {
                minuto = c[k..k + 2].iter().collect::<String>().parse().unwrap_or(99);
                k += 2;
            } else if !so_o_de_antes && k < c.len() && c[k] == 's' {
                k += 1;
            }
            // as formas de antes: «10h» e «10h30» (sem «10hs» e sem «10h00»)
            let de_antes = (minuto == 0 && k == j + 1) || minuto != 0;
            if fim_de_palavra(k) && minuto < 60 && (!so_o_de_antes || de_antes) {
                r.horas.push((n, minuto));
                continue;
            }
        }
        // «9:00», «10:30»
        if j + 2 < c.len() && c[j] == ':' && c[j + 1].is_ascii_digit() && c[j + 2].is_ascii_digit() && fim_de_palavra(j + 3) {
            let minuto: u32 = c[j + 1..j + 3].iter().collect::<String>().parse().unwrap_or(99);
            if minuto < 60 {
                r.horas.push((n, minuto));
                continue;
            }
        }
        if so_o_de_antes {
            continue;
        }
        // «9 horas»
        let mut k = j;
        while k < c.len() && c[k] == ' ' {
            k += 1;
        }
        let resto: String = c[k..].iter().take(5).collect();
        if (resto.starts_with("horas") || resto.starts_with("hora")) && fim_de_palavra(k + if resto.starts_with("horas") { 5 } else { 4 }) {
            r.horas.push((n, 0));
            continue;
        }
        // «às 9» (sem acento: «as 9»)
        if antes(i0, "as") && fim_de_palavra(j) && !(j < c.len() && c[j] == '/') {
            r.horas.push((n, 0));
        }
    }
    r
}

/// O horário escolhido: entre os horários propostos, o único cujo dia (o nome do dia da semana, a data em números com
/// ou sem o ano, ou «dia N») e cuja hora («10h», «09h», «10hs», «10h00», «10:00», «10 horas», «às 10»; «10h30» e
/// «10:30» para a meia hora) estão no texto da pessoa (décimo segundo acréscimo (bc)). Data e nome do dia que se
/// contradizem não casam com nenhum. Nenhum ou mais de um: `None`.
pub fn horario_escolhido(texto: &str, propostos: &[Hora]) -> Option<Hora> {
    if crate::mutante::ativo("M-AE-01") {
        return horario_escolhido_de_antes(texto, propostos);
    }
    let mut x = ler_dia_e_hora(texto, false);
    if crate::mutante::ativo("M-AE-03") {
        // mutante: a hora só nas formas de antes
        x.horas = ler_dia_e_hora(texto, true).horas;
    }
    let tem_dia = !x.semana.is_empty() || !x.datas.is_empty() || !x.dias.is_empty();
    let achados: Vec<Hora> = propostos.iter().filter(|h| {
        let data_ok = x.datas.is_empty() || x.datas.iter().any(|(d, m, a)| *d == h.day() && *m == h.month() && a.map(|a| if a < 100 { a == h.year() % 100 } else { a == h.year() }).unwrap_or(true));
        let dia_ok = x.dias.is_empty() || x.dias.contains(&h.day());
        let semana_ok = x.semana.is_empty() || x.semana.contains(&h.weekday())
            || (crate::mutante::ativo("M-AE-02") && !(x.datas.is_empty() && x.dias.is_empty()));
        tem_dia && data_ok && dia_ok && semana_ok && x.horas.contains(&(h.hour(), h.minute()))
    }).cloned().collect();
    if achados.len() == 1 { Some(achados[0]) } else { None }
}

/// D137: o texto fala de um dia só (no máximo um dia da semana, uma data e um dia do mês, que podem ser o mesmo dia) e de
/// uma hora só? A escolha por extenso de um dos horários oferecidos só conta, antes da leitura do pedido, quando sim.
fn uma_so_data_e_hora(texto: &str) -> bool {
    let x = ler_dia_e_hora(texto, false);
    let distintos = |n: usize| n <= 1;
    let semana: std::collections::BTreeSet<u32> = x.semana.iter().map(|d| d.num_days_from_monday()).collect();
    let datas: std::collections::BTreeSet<(u32, u32)> = x.datas.iter().map(|(d, m, _)| (*d, *m)).collect();
    let dias: std::collections::BTreeSet<u32> = x.dias.iter().cloned().collect();
    let horas: std::collections::BTreeSet<(u32, u32)> = x.horas.iter().cloned().collect();
    distintos(semana.len()) && distintos(datas.len()) && distintos(dias.len()) && horas.len() == 1
}

/// O código de antes (só o nome do dia da semana e a hora em «10h», «10h30» ou «10:30»), para o defeito plantado M-AE-01.
fn horario_escolhido_de_antes(texto: &str, propostos: &[Hora]) -> Option<Hora> {
    let t = sem_acento(texto);
    let palavras: Vec<String> = t.split(|c: char| !c.is_alphanumeric()).map(String::from).collect();
    let achados: Vec<Hora> = propostos.iter().filter(|h| {
        let dia = sem_acento(por_extenso(h).split(' ').next().unwrap_or(""));
        let (hora, relogio) = if h.minute() == 0 { (format!("{}h", h.hour()), format!("{}:00", h.hour())) } else { (format!("{}h{:02}", h.hour(), h.minute()), format!("{}:{:02}", h.hour(), h.minute())) };
        t.contains(&dia) && (palavras.contains(&hora) || t.contains(&relogio))
    }).cloned().collect();
    if achados.len() == 1 { Some(achados[0]) } else { None }
}

impl Motor {
    /// A posição da chave do convite de agenda (D83 (a)): «esperar» (a aprovação de cada um) ou «sozinho».
    pub fn chave_do_convite_de_agenda(&self) -> R<String> {
        let padrao = if crate::mutante::ativo("M-C24-10b") { CHAVE_SOZINHO } else { CHAVE_ESPERAR };
        Ok(self.cfg("convite-agenda")?.unwrap_or_else(|| padrao.to_string()))
    }

    /// Muda a chave. Para «sozinho», só a pessoa, na tela (por comando é recusado, como ligar o envio direto, D52);
    /// voltar para «esperar» o comando também pode (desligar qualquer coisa).
    pub fn definir_chave_do_convite_de_agenda(&self, posicao: &str, quem: Chamador) -> R<()> {
        if posicao != CHAVE_ESPERAR && posicao != CHAVE_SOZINHO {
            return erro("a chave do convite de agenda: «esperar» ou «sozinho»");
        }
        if posicao == CHAVE_SOZINHO && quem == Chamador::Comando && !crate::mutante::ativo("M-C24-10c") {
            self.registrar("recusa", None, None, json!({"motivo": "convite de agenda sozinho por comando"}))?;
            return erro("mandar o convite de agenda sozinho é ato só da pessoa, na tela; por comando é recusado");
        }
        self.definir("convite-agenda", posicao)?;
        self.registrar("convite-agenda-chave", None, None, json!({"posicao": posicao, "por": format!("{quem:?}")}))
    }

    /// O compromisso que a campanha cria (acabamento da agenda): `{titulo, texto, duracao_minutos, modelo}`, com as
    /// marcas `{nome}` e `{campanha}` ainda por trocar; `modelo` diz se é o de partida (a campanha não escolheu).
    pub fn compromisso_da_campanha(&self, campanha: i64) -> R<Value> {
        let c = self.config_da_campanha(campanha)?;
        let k = c.get("compromisso").cloned().unwrap_or(json!({}));
        // junção 11, passo 6 (C24-17; nota às P53 a P55, P54): sem o seu, a campanha usa o da instalação
        let g = if crate::mutante::ativo("M-J11-12") { json!({}) } else { self.compromisso_da_instalacao()? };
        let txt = |n: &str| k.get(n).and_then(|x| x.as_str()).map(String::from).filter(|x| !x.trim().is_empty())
            .or_else(|| g.get(n).and_then(|x| x.as_str()).map(String::from).filter(|x| !x.trim().is_empty()));
        let (titulo, texto) = (txt("titulo"), txt("texto"));
        let modelo = titulo.is_none() && texto.is_none();
        let (r, _) = self.regra_que_vale(campanha)?;
        // junção 12, passo 3 (terceiro acréscimo (z)): o que é só desta campanha (vazio quando ela não tem o seu) e de onde
        // vem o que vale em cada campo: «campanha», «instalacao» ou «modelo», para o campo vazio mostrar o texto que vai valer
        let proprio = |n: &str| k.get(n).and_then(|x| x.as_str()).map(|x| x.trim().to_string()).unwrap_or_default();
        let de = |n: &str| if !proprio(n).is_empty() { "campanha" } else if g.get(n).and_then(|x| x.as_str()).map(|x| !x.trim().is_empty()).unwrap_or(false) { "instalacao" } else { "modelo" };
        Ok(json!({"titulo": titulo.unwrap_or_else(|| MODELO_TITULO_DO_COMPROMISSO.into()), "texto": texto.unwrap_or_else(|| MODELO_TEXTO_DO_COMPROMISSO.into()),
                  "duracao_minutos": r.duracao, "modelo": modelo,
                  "proprio": {"titulo": proprio("titulo"), "texto": proprio("texto")}, "de": {"titulo": de("titulo"), "texto": de("texto")}}))
    }

    /// Escolhe o título, o texto e a duração do compromisso da campanha (`{titulo?, texto?, duracao_minutos?}`; o que
    /// não vem fica como está; texto vazio volta ao modelo). A duração mora na regra dos horários da campanha: os
    /// horários propostos têm a duração do compromisso.
    pub fn definir_compromisso_da_campanha(&self, campanha: i64, dados: &Value, quem: Chamador) -> R<Value> {
        if !crate::mutante::ativo("M-J12-03") {
            self.exigir_campanha_mudavel_por(campanha, quem, "mudar o compromisso da campanha")?; // D93 (mutante M-J12-03: a regra e o compromisso ficam de fora)
        }
        if let Some(d) = dados.get("duracao_minutos") {
            self.definir_regra_de_horarios_da_campanha(campanha, &json!({"duracao_minutos": d}), quem)?;
        }
        let mut c = self.config_da_campanha(campanha)?;
        let mut k = c.get("compromisso").cloned().filter(|x| x.is_object()).unwrap_or(json!({}));
        for n in ["titulo", "texto"] {
            if let Some(v) = dados.get(n) {
                let t = v.as_str().ok_or_else(|| Erro(format!("o {n} do compromisso é um texto")))?.trim().to_string();
                if t.chars().count() > if n == "titulo" { 200 } else { 4000 } {
                    return erro(format!("o {n} do compromisso está longo demais"));
                }
                k[n] = json!(t);
            }
        }
        c["compromisso"] = k;
        self.gravar_config_da_campanha(campanha, &c)?;
        self.registrar("compromisso-da-campanha", Some(campanha), None, json!({"por": format!("{quem:?}")}))?;
        self.compromisso_da_campanha(campanha)
    }

    /// O compromisso da instalação (junção 11, passo 6; C24-17): `{titulo?, texto?}`, o que vale para a campanha que não
    /// escolheu o seu; a duração é a da regra dos horários da instalação.
    pub fn compromisso_da_instalacao(&self) -> R<Value> {
        Ok(self.cfg("compromisso-geral")?.and_then(|t| serde_json::from_str::<Value>(&t).ok()).filter(|v| v.is_object()).unwrap_or(json!({})))
    }

    /// Escolhe o título e o texto do compromisso da instalação (`{titulo?, texto?, duracao_minutos?}`; a duração vai à regra
    /// dos horários da instalação); vazio volta ao modelo de partida.
    pub fn definir_compromisso_da_instalacao(&self, dados: &Value, quem: Chamador) -> R<Value> {
        if let Some(d) = dados.get("duracao_minutos") {
            self.definir_regra_de_horarios_dentro(&json!({"duracao_minutos": d}), quem)?;
        }
        let mut k = self.compromisso_da_instalacao()?;
        for n in ["titulo", "texto"] {
            if let Some(v) = dados.get(n) {
                let t = v.as_str().ok_or_else(|| Erro(format!("o {n} do compromisso é um texto")))?.trim().to_string();
                if t.chars().count() > if n == "titulo" { 200 } else { 4000 } {
                    return erro(format!("o {n} do compromisso está longo demais"));
                }
                k[n] = json!(t);
            }
        }
        self.definir("compromisso-geral", &k.to_string())?;
        self.registrar("compromisso-da-instalacao", None, None, json!({"por": format!("{quem:?}")}))?;
        // junção 13, passo 2 (D97 (a)): o título e o texto do compromisso vão no convite de agenda que sai
        if !crate::mutante::ativo("M-J13-11") {
            self.campo_geral_mudado(crate::campanhas::CAMPO_COMPROMISSO, quem)?;
        }
        Ok(json!({"titulo": k["titulo"], "texto": k["texto"], "duracao_minutos": self.regra_de_horarios()?["duracao_minutos"]}))
    }

    /// A agenda ligada que escreve (API ou comando), se há.
    fn agenda_que_escreve(&self) -> R<Option<Value>> {
        Ok(self.agendas_guardadas()?.into_iter().find(|a| a["ligada"] == true && matches!(a["forma"].as_str(), Some("api") | Some("comando"))))
    }

    /// Guarda os horários que foram ao pedido de propor, para achar depois o que a pessoa escolheu. D130 a D132 (dg): os
    /// horários livres do pedido do contato lido na última mensagem dele ficam na lista também (sem repetir), na ordem do
    /// tempo.
    pub(crate) fn guardar_horarios_propostos(&self, camp: i64, contato: i64, horarios: &[Value]) -> R<()> {
        let mut v = horarios.to_vec();
        if !crate::mutante::ativo("M-PC-05") {
            v.extend(self.livres_do_pedido_guardado(camp, contato)?); // M-PC-05, mutante: os livres pedidos fora da lista
        }
        self.definir(&format!("horarios-propostos@{camp}:{contato}"), &Value::Array(sem_repetir_em_ordem(v)).to_string())
    }

    /// A pessoa confirmou «cumpriu o objetivo» numa campanha que marca pela agenda: com a agenda que escreve ligada,
    /// prepara o compromisso e o convite de agenda no horário escolhido, ao e-mail que a pessoa deu, como ação da
    /// fila com ficha (o mesmo contrato de envio: ficha, recibo, registro). Com a chave em «esperar», a ação espera o
    /// «ok» daquela ficha; em «sozinho», sai sem ele. Sem e-mail, a IA pede o e-mail na conversa, pelo modo da
    /// campanha (P52, B), e o convite sai quando ele chegar. Sem horário reconhecido: a conversa passa à pessoa.
    ///
    /// `respondido`: o estado da marcação com que a resposta a quem aceitou já saiu (décimo segundo acréscimo (bd)):
    /// «falta-email» (a resposta já pediu o e-mail: não se pede de novo) ou «sem-horario» (a resposta já pediu o dia e a
    /// hora: sem aviso; a resposta seguinte da pessoa decide). `None`: sem resposta escrita (a conversa está com a pessoa).
    pub(crate) fn preparar_convite_de_agenda(&self, camp: i64, contato: i64, respondido: Option<&str>) -> R<Option<i64>> {
        let Some(ag) = self.agenda_que_escreve()? else { return Ok(None) };
        let propostos = self.horarios_propostos(camp, contato)?;
        // (dd): a leitura por extenso, o horário em espera e, sem os dois, o horário lido pela IA
        let horario = if crate::mutante::ativo("M-C24-10d") {
            propostos.first().cloned().or(self.cfg(&format!("convite-agenda-espera@{camp}:{contato}"))?.and_then(|t| tempo::ler(&t).ok()))
        } else {
            self.horario_da_marcacao(camp, contato)?
        };
        let Some(inicio) = horario else {
            if respondido == Some(MARCACAO_SEM_HORARIO) && !crate::mutante::ativo("M-AE-07") {
                // a resposta já pediu o dia e a hora entre os propostos: sem aviso; se a resposta seguinte da pessoa de novo
                // não trouxer um horário reconhecido, a conversa passa à pessoa (tratar_resposta_de_campanha)
                self.definir(&format!("convite-agenda-pede-horario@{camp}:{contato}"), "1")?;
                self.registrar("convite-agenda-pede-horario", Some(camp), Some(contato), json!({"propostos": propostos.len()}))?;
                return Ok(None);
            }
            self.registrar("convite-agenda-sem-horario", Some(camp), Some(contato), json!({"propostos": propostos.len()}))?;
            self.avisar("convite-agenda", &format!("{} aceitou a reunião, mas não achei o horário escolhido entre os propostos: marque à mão.", self.nome_do_contato(contato)?), Some(camp), Some(contato))?;
            return Ok(None);
        };
        // vigésimo acréscimo (bt): o e-mail guardado, o de qualquer mensagem da pessoa, o convidado do último convite
        let Some(email) = self.email_para_convite(contato)?.map(|(e, _)| e) else {
            // P52 (B): a IA pede o e-mail na conversa, pelo modo da campanha; o convite sai quando ele chegar
            self.definir(&format!("convite-agenda-espera@{camp}:{contato}"), &tempo::iso(&inicio))?;
            // junção 6 (P53, C): nada é criado na agenda, mas o horário escolhido fica guardado pelo prazo da pessoa
            let minutos = self.compromisso_da_campanha(camp)?["duracao_minutos"].as_i64().unwrap_or(60);
            self.guardar_horario(camp, contato, &inicio, minutos)?;
            let historico: Vec<(String, String)> = {
                let mut st = self.db.prepare(&format!("SELECT autor, texto FROM mensagens WHERE contato = ?1 ORDER BY {}, rowid", crate::banco::ordem_da_conversa()))?;
                let v = st.query_map(rusqlite::params![contato], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?.collect::<Result<Vec<_>, _>>()?;
                v
            };
            let extra = json!({"pedir": "o e-mail da pessoa para o convite de agenda", "horario_escolhido": por_extenso(&inicio)});
            // décimo segundo acréscimo (bd): a resposta a quem aceitou já pediu o e-mail; não se pede de novo
            let ja_pediu = respondido == Some(MARCACAO_FALTA_EMAIL) && !crate::mutante::ativo("M-AE-08");
            if !ja_pediu {
                // D129, vigésimo oitavo acréscimo (cx): quando a escrita não devolve texto (barrada, passada ao humano por quem
                // escreve, segurada ou passada pela revisão), a conversa passa à pessoa com o motivo, pelo caminho das outras duas
                // chamadas deste arquivo (M-RC-11, mutante: fica sem resposta e sem aviso, o código de antes)
                let passar = |motivo: String| -> R<()> {
                    if crate::mutante::ativo("M-RC-11") {
                        return Ok(());
                    }
                    self.registrar("convite-agenda-pede-email-passado", Some(camp), Some(contato), json!({"inicio": tempo::iso(&inicio), "motivo": motivo}))?;
                    let conversa: Option<String> = self.db.query_row("SELECT conversa_id FROM contatos WHERE id = ?1", rusqlite::params![contato], |r| r.get(0))?;
                    match &conversa {
                        Some(cv) => self.esperar_pessoa(Some(camp), contato, cv, &motivo),
                        None => self.avisar("convite-agenda", &format!("{} escolheu o horário, mas o pedido do e-mail para o convite de agenda não saiu ({motivo}).", self.nome_do_contato(contato)?), Some(camp), Some(contato)),
                    }
                };
                let falta = format!("escolheu o horário {} e falta o e-mail para o convite de agenda", por_extenso(&inicio));
                match self.escrever_com(Some(camp), contato, crate::ia::Tipo::Responder, "resposta", historico, extra)? {
                    crate::fila::Escrita::Texto(t) => {
                        // pelo modo da campanha: no direto sai sozinha (resposta); com aprovação, espera o «ok» da ficha (sugestão)
                        let tipo = if self.modo(camp)? == "direto" { "resposta" } else { "sugestao" };
                        self.criar_acao(crate::fila::NovaAcao { campanha: Some(camp), contato, tipo, passo: None, texto: t, anexo: None, origem: "ia", estado: "pendente", nao_antes: None })?;
                    }
                    crate::fila::Escrita::Barrada(_, v) => passar(format!("{falta}, e o pedido do e-mail escrito pela IA descumpria uma regra: {}", v.join("; ")))?,
                    crate::fila::Escrita::Humano(m) => passar(format!("{falta}; a IA passou o pedido do e-mail para você: {m}"))?,
                }
            }
            self.registrar("convite-agenda-pede-email", Some(camp), Some(contato), json!({"inicio": tempo::iso(&inicio)}))?;
            return Ok(None);
        };
        self.convite_ou_mudanca(camp, contato, inicio, email, &ag)
    }

    /// O convite de agenda (o compromisso novo) no horário `inicio`, ao e-mail dado, ou, para quem já tem compromisso criado
    /// pelo sistema nesta campanha, a mudança do MESMO compromisso para esse horário (vigésimo acréscimo (bu) e (bw)).
    /// Apaga a espera de e-mail e o ponto da passagem, e solta o horário guardado. `None`: o compromisso já está nesse
    /// horário.
    fn convite_ou_mudanca(&self, camp: i64, contato: i64, inicio: Hora, email: String, ag: &Value) -> R<Option<i64>> {
        if let Some(c) = self.compromisso_criado(camp, contato)?.filter(|_| !crate::mutante::ativo("M-TH-07")) {
            self.db.execute("DELETE FROM config WHERE chave = ?1", rusqlite::params![format!("convite-agenda-espera@{camp}:{contato}")])?;
            self.db.execute("DELETE FROM config WHERE chave = ?1", rusqlite::params![format!("marcacao-passada@{camp}:{contato}")])?;
            self.soltar_horario(camp, contato)?;
            if c.inicio == inicio {
                self.registrar("convite-agenda-ja-criado", Some(camp), Some(contato), json!({"compromisso": c.id, "inicio": tempo::iso(&inicio)}))?;
                return Ok(None);
            }
            return self.preparar_mudanca(camp, contato, &c, &inicio).map(Some);
        }
        // ordem prospeccao-depois-do-horario-ocupado@2, passo 3: o compromisso novo só se cria se a agenda, lida na hora de
        // criar, ainda dá o horário como livre (em todo caminho: a resposta que sai sozinha, a aprovada depois, o e-mail que
        // quem usa digita no contato). Não livre: nada se cria (`None`), e quem chama vê `escolhido_nao_livre`
        if !self.livre_na_hora_de_criar(camp, contato, &inicio)? {
            return Ok(None);
        }
        let nome: String = self.db.query_row("SELECT nome FROM campanhas WHERE id = ?1", rusqlite::params![camp], |r| r.get(0))?;
        let quem_aceitou = self.nome_do_contato(contato)?;
        let k = self.compromisso_da_campanha(camp)?;
        let mut titulo = preencher(k["titulo"].as_str().unwrap_or(MODELO_TITULO_DO_COMPROMISSO), &quem_aceitou, &nome);
        if crate::mutante::ativo("M-AA-C1") {
            titulo = format!("Reunião: {nome}"); // mutante: o título fixo, não o da campanha
        }
        let corpo = if crate::mutante::ativo("M-AA-C3") { String::new() } else { preencher(k["texto"].as_str().unwrap_or(""), &quem_aceitou, &nome) };
        let minutos = if crate::mutante::ativo("M-AA-C2") { 60 } else { k["duracao_minutos"].as_i64().unwrap_or(60) };
        let texto = json!({"titulo": titulo, "texto": corpo, "duracao_minutos": minutos, "inicio": tempo::iso(&inicio), "fim": tempo::iso(&(inicio + Duration::minutes(minutos))),
                           "convidado": email, "agenda": ag["id"]}).to_string();
        let id = self.criar_acao(crate::fila::NovaAcao { campanha: Some(camp), contato, tipo: CONVITE_AGENDA, passo: None, texto, anexo: None, origem: "sistema", estado: "pendente", nao_antes: None })?;
        self.db.execute("DELETE FROM config WHERE chave = ?1", rusqlite::params![format!("convite-agenda-espera@{camp}:{contato}")])?;
        self.db.execute("DELETE FROM config WHERE chave = ?1", rusqlite::params![format!("marcacao-passada@{camp}:{contato}")])?;
        self.soltar_horario(camp, contato)?;
        if self.chave_do_convite_de_agenda()? == CHAVE_SOZINHO || crate::mutante::ativo("M-C24-10") {
            // a chave em «sozinho»: a ação sai sem o «ok» daquela ficha (como o envio direto)
            self.db.execute("UPDATE acoes SET aprovada = ficha WHERE id = ?1", rusqlite::params![id])?;
        }
        self.registrar("convite-agenda-preparado", Some(camp), Some(contato), json!({"acao": id, "inicio": tempo::iso(&inicio)}))?;
        Ok(Some(id))
    }

    /// Os horários que foram ao pedido de propor para esta pessoa nesta campanha.
    fn horarios_propostos(&self, camp: i64, contato: i64) -> R<Vec<Hora>> {
        Ok(self.cfg(&format!("horarios-propostos@{camp}:{contato}"))?
            .and_then(|t| serde_json::from_str::<Vec<Value>>(&t).ok()).unwrap_or_default()
            .iter().filter_map(|x| x["inicio"].as_str().and_then(|i| tempo::ler(i).ok())).collect())
    }

    /// As três últimas mensagens da pessoa, da mais nova para a mais velha.
    fn ultimas_do_contato(&self, contato: i64) -> R<Vec<String>> {
        let mut st = self.db.prepare(&format!("SELECT texto FROM mensagens WHERE contato = ?1 AND autor = 'contato' ORDER BY {} DESC, rowid DESC LIMIT 3", crate::banco::ordem_da_conversa()))?;
        let v = st.query_map(rusqlite::params![contato], |r| r.get::<_, String>(0))?.collect::<Result<Vec<_>, _>>()?;
        Ok(v)
    }

    /// D129, trigésimo acréscimo (dd): o horário da marcação. Primeiro a leitura por extenso das últimas mensagens da pessoa
    /// (a de sempre, que não muda); sem ela, o horário em espera (o escolhido antes, esperando o e-mail); sem os dois, o
    /// horário lido pela IA (`horario_lido_pela_ia`, uma leitura por mensagem nova da pessoa).
    pub(crate) fn horario_da_marcacao(&self, camp: i64, contato: i64) -> R<Option<Hora>> {
        // D130 a D132 (dg): antes de tudo, a leitura do pedido do contato (a guardada para a mensagem de agora; uma vez por
        // mensagem), para os livres pedidos estarem na lista dos propostos quando a leitura por extenso e a da IA olham
        self.ler_pedido_do_contato(camp, contato)?;
        // D138: o horário escolhido que a agenda, lida na hora desta mensagem do contato, já deu como não livre não vira o
        // horário da marcação, e nada mais se lê para ela (nem a agenda, nem a IA)
        if self.escolhido_nao_livre(camp, contato)? {
            return Ok(None);
        }
        Ok(match self.horario_da_marcacao_sem_conferir(camp, contato)? {
            Some(h) if !self.horario_escolhido_segue(camp, contato, &h)? => None,
            x => x,
        })
    }

    /// O horário da marcação antes da conferência na agenda (D138): a leitura por extenso, o horário em espera e o lido pela IA.
    fn horario_da_marcacao_sem_conferir(&self, camp: i64, contato: i64) -> R<Option<Hora>> {
        if crate::mutante::ativo("M-HL-06") {
            // mutante: a IA lê antes da leitura por extenso (e pede mesmo quando o programa acha o horário)
            if let Some(h) = self.horario_lido_pela_ia(camp, contato)? {
                return Ok(Some(h));
            }
        }
        if let Some(h) = self.horario_nas_ultimas(camp, contato)? {
            return Ok(Some(h));
        }
        let espera = self.cfg(&format!("convite-agenda-espera@{camp}:{contato}"))?.and_then(|t| tempo::ler(&t).ok());
        if espera.is_some() && !crate::mutante::ativo("M-HL-12") {
            return Ok(espera); // M-HL-12, mutante: a IA lê por cima do horário em espera
        }
        if crate::mutante::ativo("M-HL-01") {
            return Ok(espera); // mutante: sem a leitura da IA (o código de antes)
        }
        Ok(self.horario_lido_pela_ia(camp, contato)?.or(espera))
    }

    /// (dd): o pedido da leitura do horário escolhido: a conversa em `conteudo.conversa` (a mesma leitura da resposta), a
    /// lista dos horários propostos guardados para a pessoa em `campanha.horarios_propostos` (o início na forma
    /// AAAA-MM-DDTHH:MM e por extenso) e os fatos do sistema em `campanha.fatos_do_sistema` (a data de hoje com o dia da
    /// semana). Sem regras, sem perfil: só o que a instrução cita.
    pub(crate) fn pedido_do_horario(&self, contato: i64, propostos: &[Hora]) -> R<crate::ia::Pedido> {
        let conversa: Option<String> = self.db.query_row("SELECT conversa_id FROM contatos WHERE id = ?1", rusqlite::params![contato], |r| r.get(0)).optional()?.flatten();
        let historico = match &conversa {
            Some(c) => self.conversa_para_ia(c)?,
            None => {
                let mut st = self.db.prepare(&format!("SELECT autor, texto FROM mensagens WHERE contato = ?1 ORDER BY {}, rowid", crate::banco::ordem_da_conversa()))?;
                let v = st.query_map(rusqlite::params![contato], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?.collect::<Result<Vec<_>, _>>()?;
                v
            }
        };
        let lista: Vec<Value> = propostos.iter().map(|h| json!({"inicio": inicio_curto(h), "por_extenso": por_extenso(h)})).collect();
        let agora = self.agora();
        let mut fatos = json!({"hoje": format!("{}, {}", crate::fila::DIAS_DA_SEMANA[agora.weekday().num_days_from_monday() as usize], tempo::data_de_leitura(&agora))});
        if crate::mutante::ativo("M-HL-10") {
            fatos = json!({}); // mutante: o pedido sem a data de hoje
        }
        let mut campanha = json!({"horarios_propostos": lista, "fatos_do_sistema": fatos});
        if crate::mutante::ativo("M-HL-11") {
            campanha["horarios_propostos"] = json!(propostos.iter().map(por_extenso).collect::<Vec<_>>()); // mutante: a lista sem o início
        }
        let mut p = crate::ia::Pedido::simples(crate::ia::Tipo::LerHorario, "horario-escolhido");
        p.contato = self.nome_do_contato(contato)?;
        p.conversa = historico;
        p.campanha = campanha;
        Ok(p)
    }

    /// (dd): o horário que a IA leu na conversa, quando o programa não achou o dia e a hora por extenso. Uma leitura por
    /// mensagem nova da pessoa: o resultado (o horário ou nenhum, com o motivo) fica guardado em `horario-lido@<campanha>:
    /// <contato>`, ligado à última mensagem da pessoa (o `urn`); enquanto ela for a mesma, vale o guardado e nada é pedido.
    /// O programa só aceita o horário que está na lista dos propostos (o início igual ao de um deles); o que não está na
    /// lista, a resposta sem nenhuma das duas formas (depois de `TENTATIVAS_DO_HORARIO_SEM_FORMA` tentativa nova) e a IA que
    /// falha valem «NENHUM» e ficam guardados. Sem IA em uso, nada é pedido nem guardado (`None`): a leitura se faz quando
    /// houver IA. Sem horários propostos ou sem mensagem da pessoa, nada. Cada leitura deixa uma linha
    /// `TIPO_HORARIO_LIDO_PELA_IA` no registro; não conta na medida de erro da IA.
    pub(crate) fn horario_lido_pela_ia(&self, camp: i64, contato: i64) -> R<Option<Hora>> {
        let propostos = self.horarios_propostos(camp, contato)?;
        if propostos.is_empty() {
            return Ok(None);
        }
        let ultima: Option<String> = self.db.query_row(
            &format!("SELECT urn FROM mensagens WHERE contato = ?1 AND autor = 'contato' ORDER BY {} DESC, rowid DESC LIMIT 1", crate::banco::ordem_da_conversa()),
            rusqlite::params![contato], |r| r.get(0)).optional()?;
        let Some(ultima) = ultima else { return Ok(None) };
        let chave = format!("horario-lido@{camp}:{contato}");
        if let Some(g) = self.cfg(&chave)?.and_then(|t| serde_json::from_str::<Value>(&t).ok()) {
            // M-HL-03, mutante: pede de novo a cada vez; M-HL-04, mutante: o guardado vale para a mensagem nova também
            if (g["mensagem"] == ultima.as_str() || crate::mutante::ativo("M-HL-04")) && !crate::mutante::ativo("M-HL-03") {
                return Ok(g["inicio"].as_str().and_then(|i| tempo::ler(i).ok()));
            }
        }
        let Some(ia) = self.ia_em_uso() else { return Ok(None) };
        let p = self.pedido_do_horario(contato, &propostos)?;
        let novas = if crate::mutante::ativo("M-HL-05") { 0 } else { TENTATIVAS_DO_HORARIO_SEM_FORMA }; // M-HL-05, mutante: sem a tentativa nova
        let mut cruas: Vec<String> = vec![];
        let mut linha = json!({});
        let mut aceito: Option<Hora> = None;
        loop {
            let r = match ia.pedir(&p) {
                Ok(r) => r,
                Err(e) if crate::mutante::ativo("M-HL-08") => return Err(e), // mutante: a IA que falha para tudo (o erro sobe)
                Err(e) => {
                    linha = json!({"forma": FORMA_FALHA_DA_IA, "horario": Value::Null, "motivo": format!("{MOTIVO_IA_FALHOU_NO_HORARIO}: {}", e.0)});
                    break;
                }
            };
            let lida = match r {
                crate::ia::Resposta::Texto { texto, .. } => crate::ia::ler_horario_escolhido(&texto)?,
                outra => outra,
            };
            match lida {
                crate::ia::Resposta::HorarioEscolhido { inicio: Some(i), motivo } => {
                    let achado = propostos.iter().find(|h| inicio_curto(h) == i.trim() || tempo::ler(&i).map(|x| x == **h).unwrap_or(false)).cloned();
                    // M-HL-02, mutante: o horário fora da lista vale (o primeiro proposto)
                    let achado = achado.or_else(|| if crate::mutante::ativo("M-HL-02") { propostos.first().cloned() } else { None });
                    match achado {
                        Some(h) => {
                            aceito = Some(h);
                            linha = json!({"forma": crate::ia::HORARIO, "horario": tempo::iso(&h), "motivo": motivo});
                        }
                        None => linha = json!({"forma": crate::ia::HORARIO, "horario": Value::Null, "lido": i, "motivo": format!("{MOTIVO_FORA_DA_LISTA}; a IA disse: {motivo}")}),
                    }
                    break;
                }
                crate::ia::Resposta::HorarioEscolhido { inicio: None, motivo } => {
                    linha = json!({"forma": crate::ia::NENHUM, "horario": Value::Null, "motivo": motivo});
                    break;
                }
                crate::ia::Resposta::SemForma { cru } => cruas.push(cru),
                outra => cruas.push(format!("{outra:?}")),
            }
            if cruas.len() > novas {
                linha = json!({"forma": FORMA_SEM_FORMA, "horario": Value::Null, "motivo": MOTIVO_HORARIO_SEM_FORMA});
                break;
            }
        }
        if !cruas.is_empty() {
            linha["respostas_sem_forma"] = json!(cruas);
        }
        self.definir(&chave, &json!({"mensagem": ultima, "inicio": aceito.map(|h| tempo::iso(&h)), "forma": linha["forma"], "motivo": linha["motivo"]}).to_string())?;
        if !crate::mutante::ativo("M-HL-07") {
            self.registrar(TIPO_HORARIO_LIDO_PELA_IA, Some(camp), Some(contato), linha)?; // M-HL-07, mutante: sem a linha
        }
        Ok(aceito)
    }

    /// D130 a D132, trigésimo primeiro acréscimo (dg): o dia e a hora que o contato pede. Numa campanha que marca pela agenda,
    /// para quem ainda não tem compromisso criado pelo sistema nesta campanha (a troca de horário fica como está), a IA lê,
    /// uma vez por mensagem nova do contato, se ele pediu dia ou hora na última mensagem dele (`Tipo::LerPedido`, a conversa
    /// e a data de hoje). O resultado fica guardado em `pedido-do-contato@<campanha>:<contato>`, ligado à última mensagem do
    /// contato (o `urn`); enquanto ela for a mesma, vale o guardado e nada é pedido. Com «PEDIU», o programa lê as datas (no
    /// máximo `DIAS_PEDIDOS_NO_MAXIMO`; o que não é data se ignora), confere a agenda em cada dia pedido pela regra de horários
    /// que vale para a campanha, mesmo além dos dias à frente dela (`conferir_pedidos`), guarda o fato e põe os livres na lista
    /// dos propostos. «NÃO PEDIU», a resposta sem nenhuma das duas formas (depois de `TENTATIVAS_DO_PEDIDO_SEM_FORMA` tentativa
    /// nova) e a IA que falha: sem fato, o caminho de hoje (ficam guardados). Sem IA em uso, nada é pedido nem guardado. Cada
    /// leitura deixa uma linha `TIPO_PEDIDO_DO_CONTATO`; não conta na medida de erro da IA. Devolve o fato, quando há.
    pub(crate) fn ler_pedido_do_contato(&self, camp: i64, contato: i64) -> R<Option<Value>> {
        if crate::mutante::ativo("M-PC-01") {
            return Ok(None); // mutante: sem a leitura do pedido (o código de antes)
        }
        if self.config_da_campanha(camp)?["reuniao"]["forma"] != crate::campanha::FORMA_AGENDA || self.compromisso_criado(camp, contato)?.is_some() {
            return Ok(None);
        }
        let Some(ultima) = self.ultima_do_contato(contato)? else { return Ok(None) };
        let chave = format!("pedido-do-contato@{camp}:{contato}");
        if let Some(g) = self.cfg(&chave)?.and_then(|t| serde_json::from_str::<Value>(&t).ok()) {
            // M-PC-02, mutante: pede de novo a cada vez
            if g["mensagem"] == ultima.as_str() && !crate::mutante::ativo("M-PC-02") {
                return Ok(Some(g["fato"].clone()).filter(|f| !f.is_null()));
            }
        }
        // D137: a escolha entre os horários oferecidos não é pedido de horário novo. Quando a última mensagem do contato é
        // reconhecida como a escolha de um dos oferecidos (por extenso, ou pela leitura da IA do horário escolhido), a leitura
        // do pedido não é pedida para ela, nada se guarda e o registro não ganha a linha; só sem escolha a leitura do pedido
        // é pedida (M-EH-01, mutante: pedida mesmo com a escolha reconhecida, o código de antes)
        if !crate::mutante::ativo("M-EH-01") && self.escolha_da_ultima(camp, contato)?.is_some() {
            return Ok(None);
        }
        let Some(ia) = self.ia_em_uso() else { return Ok(None) };
        let p = self.pedido_do_pedido(contato)?;
        let novas = if crate::mutante::ativo("M-PC-12") { 0 } else { TENTATIVAS_DO_PEDIDO_SEM_FORMA }; // M-PC-12, mutante: sem a tentativa nova
        let mut cruas: Vec<String> = vec![];
        let (forma, motivo, dias_ditos): (&str, String, Vec<String>) = loop {
            let r = match ia.pedir(&p) {
                Ok(r) => r,
                Err(e) if crate::mutante::ativo("M-PC-13") => return Err(e), // mutante: a IA que falha para tudo (o erro sobe)
                Err(e) => break (FORMA_FALHA_DA_IA, format!("{MOTIVO_IA_FALHOU_NO_PEDIDO}: {}", e.0), vec![]),
            };
            let lida = match r {
                crate::ia::Resposta::Texto { texto, .. } => crate::ia::ler_pedido_do_contato(&texto)?,
                outra => outra,
            };
            match lida {
                crate::ia::Resposta::PedidoDoContato { dias: Some(d), motivo } => break (crate::ia::PEDIU, motivo, d),
                crate::ia::Resposta::PedidoDoContato { dias: None, motivo } => break (crate::ia::NAO_PEDIU, motivo, vec![]),
                crate::ia::Resposta::SemForma { cru } => cruas.push(cru),
                outra => cruas.push(format!("{outra:?}")),
            }
            if cruas.len() > novas {
                break (FORMA_SEM_FORMA, MOTIVO_PEDIDO_SEM_FORMA.to_string(), vec![]);
            }
        };
        let local = *self.agora().offset();
        let mut pedidos: Vec<(NaiveDate, Option<u32>)> = vec![];
        let mut ignorados: Vec<String> = vec![];
        for d in &dias_ditos {
            match ler_dia_pedido(d, local) {
                Some(x) if !pedidos.contains(&x) => pedidos.push(x),
                Some(_) => {}
                None => ignorados.push(d.clone()),
            }
        }
        if !crate::mutante::ativo("M-PC-16") {
            pedidos.truncate(DIAS_PEDIDOS_NO_MAXIMO); // M-PC-16, mutante: sem o limite de dias
        }
        let (fato, livres) = if pedidos.is_empty() { (Value::Null, vec![]) } else { self.conferir_pedidos(camp, contato, &pedidos, None, false)? };
        let mut linha = json!({"forma": forma, "motivo": motivo, "dias": dias_ditos,
                               "pedidos": fato["pedidos"].as_array().map(|v| v.iter().map(|x| json!({"pedido": x["pedido"], "situacao": x["situacao"]})).collect::<Vec<_>>()).unwrap_or_default()});
        if !ignorados.is_empty() {
            linha["ignorados"] = json!(ignorados);
        }
        if !cruas.is_empty() {
            linha["respostas_sem_forma"] = json!(cruas);
        }
        self.definir(&chave, &json!({"mensagem": ultima, "forma": forma, "motivo": motivo, "fato": fato, "livres": livres}).to_string())?;
        if !livres.is_empty() {
            // os livres pedidos entram na lista dos propostos guardada para a pessoa (sem repetir, na ordem do tempo)
            let atuais: Vec<Value> = self.cfg(&format!("horarios-propostos@{camp}:{contato}"))?.and_then(|t| serde_json::from_str::<Vec<Value>>(&t).ok()).unwrap_or_default();
            self.guardar_horarios_propostos(camp, contato, &atuais)?;
        }
        if !crate::mutante::ativo("M-PC-18") {
            self.registrar(TIPO_PEDIDO_DO_CONTATO, Some(camp), Some(contato), linha)?; // M-PC-18, mutante: sem a linha
        }
        Ok(Some(fato).filter(|f| !f.is_null()))
    }

    /// D137: a escolha de um dos horários oferecidos na última mensagem do contato, antes da leitura do pedido: primeiro a
    /// leitura por extenso dessa mensagem (`horario_escolhido`, na lista dos propostos guardada para ele); sem ela, e sem
    /// horário em espera do e-mail (com ele, a IA não lê, como em `horario_da_marcacao`), a leitura da IA do horário escolhido
    /// (`horario_lido_pela_ia`, uma vez por mensagem, com o resultado guardado). Sem horários propostos, nada (nenhum pedido à
    /// IA).
    fn escolha_da_ultima(&self, camp: i64, contato: i64) -> R<Option<Hora>> {
        let propostos = self.horarios_propostos(camp, contato)?;
        if propostos.is_empty() {
            return Ok(None);
        }
        // M-EH-05, mutante: a escolha por extenso não conta aqui (só a leitura da IA)
        if let Some(t) = self.ultimas_do_contato(contato)?.first().filter(|_| !crate::mutante::ativo("M-EH-05")) {
            // a mensagem que fala de mais de um dia ou de mais de uma hora («terça ou quinta às 15h») não é a escolha de um
            // só, mesmo que só um deles tenha sido oferecido: segue para a leitura da IA (M-EH-06, mutante: vale a escolha)
            if let Some(h) = horario_escolhido(t, &propostos).filter(|_| uma_so_data_e_hora(t) || crate::mutante::ativo("M-EH-06")) {
                return Ok(Some(h));
            }
        }
        if self.cfg(&format!("convite-agenda-espera@{camp}:{contato}"))?.is_some() {
            return Ok(None);
        }
        self.horario_lido_pela_ia(camp, contato)
    }

    /// D138 (decisão do operador): o horário que o contato escolheu (por extenso, pela leitura da IA do horário escolhido ou o
    /// horário em espera do e-mail) só vira o horário da marcação se a agenda, lida agora, ainda o dá como livre pela regra de
    /// horários que vale para a campanha. Para quem ainda não tem compromisso criado pelo sistema nesta campanha (o horário do
    /// compromisso próprio nunca conta como ocupado; a troca de horário fica como está), o programa confere o horário com a
    /// mesma conferência do pedido do contato (`conferir_pedidos`: livre, ocupado, não cabe, já passou ou agenda não lida),
    /// sem leitura da IA, uma vez por mensagem do contato: o resultado fica em `horario-conferido@<campanha>:<contato>`,
    /// ligado à última mensagem dele e ao horário. A leitura da agenda é a mesma janela dos horários livres da campanha (a
    /// que a resposta lê depois), para a agenda não ser lida duas vezes na mesma resposta. Livre ou agenda não lida: segue
    /// como antes (`true`). Ocupado, não cabe ou já passou (`false`): a espera do e-mail para ele se desfaz (o horário
    /// guardado se solta), e o fato do pedido do contato com esse horário, a situação e, no ocupado, os livres daquele dia, é
    /// montado e guardado para a mensagem de agora (junto do que a leitura do pedido tiver dado para ela), com a linha
    /// `TIPO_PEDIDO_DO_CONTATO` na forma `FORMA_CONFERENCIA_DO_PROGRAMA`. Quem chama segue pelo estado «horário não
    /// reconhecido»: a resposta avisa o contato e oferece outros horários, sem passar a conversa à pessoa.
    fn horario_escolhido_segue(&self, camp: i64, contato: i64, h: &Hora) -> R<bool> {
        if crate::mutante::ativo("M-HO-01") {
            return Ok(true); // mutante: a conferência pulada (o código de antes)
        }
        // M-HO-02, mutante: o horário do compromisso que o próprio sistema criou para este contato conferido como os outros
        if self.compromisso_criado(camp, contato)?.is_some() && !crate::mutante::ativo("M-HO-02") {
            return Ok(true);
        }
        let Some(ultima) = self.ultima_do_contato(contato)? else { return Ok(true) };
        let chave = format!("horario-conferido@{camp}:{contato}");
        if let Some(g) = self.cfg(&chave)?.and_then(|t| serde_json::from_str::<Value>(&t).ok()) {
            // a agenda que não se leu vale só pelo tempo da leitura em memória (a conferência da rodada lê de novo depois)
            let vale = g["situacao"] != SITUACAO_AGENDA_NAO_LIDA || self.conferencia_recente(&g);
            if g["mensagem"] == ultima.as_str() && g["inicio"] == tempo::iso(h).as_str() && vale {
                return Ok(g["segue"] != false);
            }
        }
        self.conferir_o_escolhido(camp, contato, h, &ultima, false)
    }

    /// Ordem prospeccao-depois-do-horario-ocupado@2, passo 3 (a regra geral da hora de criar, que completa a D138): o
    /// compromisso novo só é criado se a agenda, lida na hora de criar, ainda dá o horário `h` como livre pela regra de
    /// horários que vale para a campanha, com a mesma conferência do horário escolhido (`conferir_o_escolhido`; o horário
    /// guardado para este contato não conta como ocupado). A conferência desta mensagem do contato, deste horário, feita há
    /// menos de `MINUTOS_EM_MEMORIA` minutos vale (a leitura em memória que já existe; a resposta e a criação no mesmo
    /// momento leem a agenda uma vez). Livre ou agenda não lida na hora de criar: `true` (cria como antes). Ocupado, não cabe
    /// ou já passou: `false`, com o que a conferência do horário escolhido faz (a espera desfeita, o horário guardado solto,
    /// o fato do pedido montado, a linha do registro); quem chama não cria nada.
    fn livre_na_hora_de_criar(&self, camp: i64, contato: i64, h: &Hora) -> R<bool> {
        if crate::mutante::ativo("M-DH-02") {
            return Ok(true); // mutante: a conferência da hora de criar pulada (o código de antes)
        }
        let Some(ultima) = self.ultima_do_contato(contato)? else { return Ok(true) };
        if let Some(g) = self.cfg(&format!("horario-conferido@{camp}:{contato}"))?.and_then(|t| serde_json::from_str::<Value>(&t).ok()) {
            if g["mensagem"] == ultima.as_str() && g["inicio"] == tempo::iso(h).as_str() && self.conferencia_recente(&g) {
                return Ok(g["segue"] != false);
            }
        }
        self.conferir_o_escolhido(camp, contato, h, &ultima, true)
    }

    /// A conferência do horário escolhido `h` na agenda, lida agora (D138; e, com `na_hora_de_criar`, a da hora de criar, da
    /// ordem prospeccao-depois-do-horario-ocupado@2): `true` com o horário livre ou a agenda não lida; `false` com ocupado,
    /// não cabe ou já passou, depois de desfazer a espera do e-mail, soltar o horário guardado, montar o fato do pedido do
    /// contato para a mensagem `ultima` e gravar a linha `TIPO_PEDIDO_DO_CONTATO` na forma `FORMA_CONFERENCIA_DO_PROGRAMA`.
    /// O resultado fica em `horario-conferido@<campanha>:<contato>` (na hora de criar, só o que não segue: o livre e a agenda
    /// não lida não mudam o que a conferência da resposta guardou).
    fn conferir_o_escolhido(&self, camp: i64, contato: i64, h: &Hora, ultima: &str, na_hora_de_criar: bool) -> R<bool> {
        let chave = format!("horario-conferido@{camp}:{contato}");
        let (regra, _) = self.regra_que_vale(camp)?;
        let local = *self.agora().offset();
        let dia = h.with_timezone(&local).date_naive();
        let minuto = h.with_timezone(&local).hour() * 60 + h.with_timezone(&local).minute();
        let janela = self.agora().date_naive() + Duration::days(regra.dias_a_frente.max(PADRAO_DIAS_A_FRENTE));
        // M-DH-05, mutante: na hora de criar, o horário guardado para o próprio contato conta como ocupado
        let o_proprio_conta = na_hora_de_criar && crate::mutante::ativo("M-DH-05");
        let (fato, livres) = self.conferir_pedidos(camp, contato, &[(dia, Some(minuto))], Some(janela), o_proprio_conta)?;
        let item = fato["pedidos"].as_array().and_then(|v| v.first()).cloned().unwrap_or(Value::Null);
        let situacao = item["situacao"].as_str().unwrap_or("").to_string();
        let segue = item.is_null() || situacao == SITUACAO_LIVRE || situacao == SITUACAO_AGENDA_NAO_LIDA;
        if !(na_hora_de_criar && segue) {
            self.definir(&chave, &json!({"mensagem": ultima, "inicio": tempo::iso(h), "situacao": situacao, "segue": segue, "hora": tempo::iso(&self.agora())}).to_string())?;
        }
        if segue {
            return Ok(true);
        }
        if !crate::mutante::ativo("M-HO-03") {
            // M-HO-03, mutante: a espera do e-mail para o horário que não está mais livre não se desfaz
            // ordem prospeccao-depois-do-horario-ocupado@2, passo 4: o erro do banco sobe (M-DH-06, mutante: engolido, o código de antes)
            let apagou = self.db.execute("DELETE FROM config WHERE chave = ?1", rusqlite::params![format!("convite-agenda-espera@{camp}:{contato}")]);
            if !crate::mutante::ativo("M-DH-06") {
                apagou?;
            }
            self.soltar_horario(camp, contato)?;
        }
        if crate::mutante::ativo("M-HO-04") {
            return Ok(false); // mutante: o fato não montado (a resposta vai sem ele)
        }
        // o fato desta mensagem: o que a leitura do pedido tiver dado para ela, mais o horário escolhido
        let chave_do_pedido = format!("pedido-do-contato@{camp}:{contato}");
        let antes = self.pedido_guardado_de_agora(camp, contato)?;
        let mut itens: Vec<Value> = antes.as_ref().and_then(|g| g["fato"]["pedidos"].as_array().cloned()).unwrap_or_default();
        itens.retain(|x| x["pedido"] != item["pedido"]);
        itens.push(item.clone());
        let mut todos_livres: Vec<Value> = antes.as_ref().and_then(|g| g["livres"].as_array().cloned()).unwrap_or_default();
        todos_livres.extend(livres);
        let fato = json!({"o_que_e": FRASE_DO_PEDIDO_DO_CONTATO, "pedidos": itens});
        self.definir(&chave_do_pedido, &json!({"mensagem": ultima, "forma": FORMA_CONFERENCIA_DO_PROGRAMA, "motivo": MOTIVO_CONFERENCIA_DO_ESCOLHIDO,
                                               "fato": fato, "livres": sem_repetir_em_ordem(todos_livres)}).to_string())?;
        self.registrar(TIPO_PEDIDO_DO_CONTATO, Some(camp), Some(contato), json!({"forma": FORMA_CONFERENCIA_DO_PROGRAMA, "motivo": MOTIVO_CONFERENCIA_DO_ESCOLHIDO,
                                                                                  "dias": [], "pedidos": [{"pedido": item["pedido"], "situacao": item["situacao"]}]}))?;
        Ok(false)
    }

    /// A conferência guardada foi feita há menos de `MINUTOS_EM_MEMORIA` minutos?
    fn conferencia_recente(&self, g: &Value) -> bool {
        let agora = self.agora();
        g["hora"].as_str().and_then(|t| tempo::ler(t).ok()).map(|q| agora >= q && agora - q < Duration::minutes(MINUTOS_EM_MEMORIA)).unwrap_or(false)
    }

    /// D138: a conferência do horário `h` escolhido, feita agora (no tempo da leitura em memória) para a mensagem de agora do
    /// contato, não leu a agenda? O estado da marcação usa isso para não tentar ler a agenda de novo na mesma resposta.
    fn escolhido_sem_agenda_agora(&self, camp: i64, contato: i64, h: &Hora) -> R<bool> {
        let Some(ultima) = self.ultima_do_contato(contato)? else { return Ok(false) };
        Ok(self.cfg(&format!("horario-conferido@{camp}:{contato}"))?.and_then(|t| serde_json::from_str::<Value>(&t).ok())
            .map(|g| g["mensagem"] == ultima.as_str() && g["inicio"] == tempo::iso(h).as_str() && g["situacao"] == SITUACAO_AGENDA_NAO_LIDA && self.conferencia_recente(&g))
            .unwrap_or(false))
    }

    /// D138: a agenda, lida na hora da mensagem de agora do contato, já deu o horário que ele escolheu como não livre
    /// (ocupado, não cabe ou já passou)?
    pub(crate) fn escolhido_nao_livre(&self, camp: i64, contato: i64) -> R<bool> {
        let Some(ultima) = self.ultima_do_contato(contato)? else { return Ok(false) };
        Ok(self.cfg(&format!("horario-conferido@{camp}:{contato}"))?.and_then(|t| serde_json::from_str::<Value>(&t).ok())
            .map(|g| g["mensagem"] == ultima.as_str() && g["segue"] == false).unwrap_or(false))
    }

    /// (dg): o fato do pedido do contato guardado para a última mensagem dele, sem pedir nada à IA (o pedido de escrita e o de
    /// revisão o levam). `None` sem leitura para a mensagem de agora, ou sem pedido.
    pub(crate) fn pedido_do_contato_guardado(&self, camp: i64, contato: i64) -> R<Option<Value>> {
        Ok(self.pedido_guardado_de_agora(camp, contato)?.map(|g| g["fato"].clone()).filter(|f| !f.is_null()))
    }

    /// (dg): os horários livres do pedido do contato guardado para a última mensagem dele, na forma da lista dos propostos.
    fn livres_do_pedido_guardado(&self, camp: i64, contato: i64) -> R<Vec<Value>> {
        Ok(self.pedido_guardado_de_agora(camp, contato)?.and_then(|g| g["livres"].as_array().cloned()).unwrap_or_default())
    }

    fn pedido_guardado_de_agora(&self, camp: i64, contato: i64) -> R<Option<Value>> {
        let Some(ultima) = self.ultima_do_contato(contato)? else { return Ok(None) };
        Ok(self.cfg(&format!("pedido-do-contato@{camp}:{contato}"))?.and_then(|t| serde_json::from_str::<Value>(&t).ok()).filter(|g| g["mensagem"] == ultima.as_str()))
    }

    /// A última mensagem do contato (o `urn`), pela ordem da conversa.
    fn ultima_do_contato(&self, contato: i64) -> R<Option<String>> {
        Ok(self.db.query_row(
            &format!("SELECT urn FROM mensagens WHERE contato = ?1 AND autor = 'contato' ORDER BY {} DESC, rowid DESC LIMIT 1", crate::banco::ordem_da_conversa()),
            rusqlite::params![contato], |r| r.get(0)).optional()?)
    }

    /// (dg): o pedido da leitura do pedido do contato: a conversa em `conteudo.conversa` (a mesma leitura da resposta) e os
    /// fatos do sistema em `campanha.fatos_do_sistema` (a data de hoje com o dia da semana). Sem regras, sem perfil: só o que
    /// a instrução cita.
    pub(crate) fn pedido_do_pedido(&self, contato: i64) -> R<crate::ia::Pedido> {
        let conversa: Option<String> = self.db.query_row("SELECT conversa_id FROM contatos WHERE id = ?1", rusqlite::params![contato], |r| r.get(0)).optional()?.flatten();
        let historico = match &conversa {
            Some(c) => self.conversa_para_ia(c)?,
            None => {
                let mut st = self.db.prepare(&format!("SELECT autor, texto FROM mensagens WHERE contato = ?1 ORDER BY {}, rowid", crate::banco::ordem_da_conversa()))?;
                let v = st.query_map(rusqlite::params![contato], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?.collect::<Result<Vec<_>, _>>()?;
                v
            }
        };
        let agora = self.agora();
        let mut fatos = json!({"hoje": format!("{}, {}", crate::fila::DIAS_DA_SEMANA[agora.weekday().num_days_from_monday() as usize], tempo::data_de_leitura(&agora))});
        if crate::mutante::ativo("M-PC-15") {
            fatos = json!({}); // mutante: o pedido sem a data de hoje
        }
        let mut p = crate::ia::Pedido::simples(crate::ia::Tipo::LerPedido, "pedido-do-contato");
        p.contato = self.nome_do_contato(contato)?;
        p.conversa = historico;
        p.campanha = json!({"fatos_do_sistema": fatos});
        Ok(p)
    }

    /// (dg): confere cada dia pedido (o dia, e a hora em minutos quando o contato disse) pela regra de horários que vale para a
    /// campanha (os dias em que a pessoa atende, as horas, a duração, a antecedência), lendo a agenda agora, de agora até o fim
    /// do último dia pedido, seja ele qual for: o número de dias à frente da regra não limita esta leitura (ele só limita os
    /// horários que o sistema propõe sem pedido). A agenda soma TODAS as agendas ligadas (como os horários livres), e o horário
    /// guardado para outra pessoa conta como ocupado. Devolve o fato `pedido_do_contato` e os horários livres para a lista dos
    /// propostos: o horário pedido livre e, no dia pedido sem hora e no horário pedido ocupado, os livres daquele dia.
    ///
    /// D138: `ate_ao_menos` alarga a leitura até o fim desse dia (a conferência do horário escolhido lê a mesma janela dos
    /// horários livres da campanha, que a resposta lê depois, e a agenda é lida uma vez só).
    ///
    /// `o_proprio_conta`: só o defeito plantado M-DH-05 o liga (o horário guardado para o próprio contato contado como ocupado).
    fn conferir_pedidos(&self, camp: i64, contato: i64, pedidos: &[(NaiveDate, Option<u32>)], ate_ao_menos: Option<NaiveDate>, o_proprio_conta: bool) -> R<(Value, Vec<Value>)> {
        let (regra, _) = self.regra_que_vale(camp)?;
        let agora = self.agora();
        let hoje = agora.date_naive();
        let local = *agora.offset();
        let ultimo = pedidos.iter().map(|(d, _)| *d).max().unwrap_or(hoje);
        let ultimo = match ate_ao_menos { Some(d) if d > ultimo => d, _ => ultimo };
        // a leitura vai até o fim do último dia pedido (M-PC-03 e M-PC-04, mutantes: até os dias à frente da regra, ou 7)
        let limite = if crate::mutante::ativo("M-PC-03") { Some(regra.dias_a_frente) } else if crate::mutante::ativo("M-PC-04") { Some(PADRAO_DIAS_A_FRENTE) } else { None };
        let ate_dia = match limite { Some(n) => ultimo.min(hoje + Duration::days(n)), None => ultimo };
        let ate = local.from_local_datetime(&(ate_dia + Duration::days(1)).and_hms_opt(0, 0, 0).unwrap()).single().unwrap_or(agora);
        let mut ocupado: Vec<(Hora, Hora)> = vec![];
        let mut lida = ultimo >= hoje;
        let mut alguma = false;
        if lida {
            for a in self.agendas_guardadas()? {
                if a["ligada"] != true || a["forma"] == "link" {
                    continue;
                }
                alguma = true;
                match self.ocupado_da_agenda(&a, &agora, &ate) {
                    Ok(v) => ocupado.extend(v),
                    Err(_) => {
                        lida = false;
                        break;
                    }
                }
            }
        }
        let lida = (lida && alguma) || crate::mutante::ativo("M-PC-06"); // M-PC-06, mutante: o pedido dado como lido sem ler a agenda
        // o horário guardado para outra pessoa não é livre para este contato (o dele mesmo é)
        let mut tomados: Vec<(Hora, Hora)> = ocupado.clone();
        tomados.extend(self.guardados()?.into_iter().filter(|g| g.ate > agora && (o_proprio_conta || !(g.campanha == camp && g.contato == contato))).map(|g| (g.inicio, g.fim)));
        if crate::mutante::ativo("M-PC-07") {
            tomados.clear(); // mutante: o ocupado não se confere
        }
        let primeiro = agora + Duration::hours(regra.antecedencia_horas);
        let regra_dos_dias = if crate::mutante::ativo("M-PC-08") { RegraDeHorarios { dias: DIAS_DA_SEMANA.iter().map(|x| x.to_string()).collect(), ..regra.clone() } } else { regra.clone() };
        let fora_do_limite = |d: &NaiveDate| d > &ate_dia;
        let livres_do_dia = |d: &NaiveDate| -> Vec<Hora> {
            if fora_do_limite(d) { vec![] } else { horarios_do_dia(d, &agora, &regra_dos_dias, regra.duracao, &primeiro, &tomados) }
        };
        let ja_passou = |h: &Hora| *h <= agora && !crate::mutante::ativo("M-PC-09"); // M-PC-09, mutante: o que já passou não se confere
        let mut itens: Vec<Value> = vec![];
        let mut livres: Vec<Hora> = vec![];
        for (dia, minuto) in pedidos {
            let atende = regra_dos_dias.dias.iter().any(|x| x == sigla_do_dia(dia));
            let nome_do_dia = ["segunda", "terça", "quarta", "quinta", "sexta", "sábado", "domingo"][dia.weekday().num_days_from_monday() as usize];
            let mut item = json!({});
            match minuto {
                Some(m) => {
                    let Some(ini) = dia.and_hms_opt(0, 0, 0).and_then(|x| local.from_local_datetime(&(x + Duration::minutes(*m as i64))).single()) else { continue };
                    let fim = ini + Duration::minutes(regra.duracao);
                    item["pedido"] = json!(por_extenso(&ini));
                    if ja_passou(&ini) {
                        item["situacao"] = json!(SITUACAO_JA_PASSOU);
                        item["porque"] = json!("o horário pedido já passou");
                    } else if !atende {
                        item["situacao"] = json!(SITUACAO_NAO_CABE);
                        item["porque"] = json!(format!("o dia da semana: quem usa não atende na {nome_do_dia}"));
                    } else if (*m as i64) < regra.inicio as i64 || *m as i64 + regra.duracao > regra.fim as i64 {
                        item["situacao"] = json!(SITUACAO_NAO_CABE);
                        item["porque"] = json!(format!("a hora: quem usa atende das {} às {}, em reuniões de {} minutos", crate::campanhas::hhmm(regra.inicio), crate::campanhas::hhmm(regra.fim), regra.duracao));
                    } else if ini < primeiro {
                        item["situacao"] = json!(SITUACAO_NAO_CABE);
                        item["porque"] = json!(format!("a antecedência: quem usa marca com pelo menos {} horas de antecedência", regra.antecedencia_horas));
                    } else if !lida {
                        item["situacao"] = json!(SITUACAO_AGENDA_NAO_LIDA);
                        item["porque"] = json!("a agenda não foi lida agora: nada sobre este horário está confirmado");
                    } else if fora_do_limite(dia) || tomados.iter().any(|(a, b)| *a < fim && *b > ini) {
                        item["situacao"] = json!(SITUACAO_OCUPADO);
                        let l = livres_do_dia(dia);
                        if !crate::mutante::ativo("M-PC-17") {
                            item["horarios_livres_do_dia"] = json!(l.iter().map(por_extenso).collect::<Vec<_>>()); // M-PC-17, mutante: sem os livres do dia
                        }
                        livres.extend(l);
                    } else {
                        item["situacao"] = json!(SITUACAO_LIVRE);
                        livres.push(ini);
                    }
                }
                None => {
                    item["pedido"] = json!(format!("{} (o dia, sem hora)", dia_por_extenso(dia)));
                    let fim_do_dia = local.from_local_datetime(&(*dia + Duration::days(1)).and_hms_opt(0, 0, 0).unwrap()).single().unwrap_or(agora);
                    let sem_ocupado = horarios_do_dia(dia, &agora, &regra_dos_dias, regra.duracao, &agora, &[]);
                    let com_antecedencia = horarios_do_dia(dia, &agora, &regra_dos_dias, regra.duracao, &primeiro, &[]);
                    if fim_do_dia <= agora && !crate::mutante::ativo("M-PC-09") || (atende && sem_ocupado.is_empty() && *dia == hoje && !crate::mutante::ativo("M-PC-09")) {
                        item["situacao"] = json!(SITUACAO_JA_PASSOU);
                        item["porque"] = json!("o dia pedido já passou");
                    } else if !atende {
                        item["situacao"] = json!(SITUACAO_NAO_CABE);
                        item["porque"] = json!(format!("o dia da semana: quem usa não atende na {nome_do_dia}"));
                    } else if com_antecedencia.is_empty() {
                        item["situacao"] = json!(SITUACAO_NAO_CABE);
                        item["porque"] = json!(format!("a antecedência: quem usa marca com pelo menos {} horas de antecedência", regra.antecedencia_horas));
                    } else if !lida {
                        item["situacao"] = json!(SITUACAO_AGENDA_NAO_LIDA);
                        item["porque"] = json!("a agenda não foi lida agora: nada sobre este dia está confirmado");
                    } else {
                        let l = livres_do_dia(dia);
                        item["situacao"] = json!(if l.is_empty() { SITUACAO_OCUPADO } else { SITUACAO_LIVRE });
                        if !crate::mutante::ativo("M-PC-17") {
                            item["horarios_livres_do_dia"] = json!(l.iter().map(por_extenso).collect::<Vec<_>>());
                        }
                        livres.extend(l);
                    }
                }
            }
            itens.push(item);
        }
        let fato = json!({"o_que_e": FRASE_DO_PEDIDO_DO_CONTATO, "pedidos": itens});
        let lista: Vec<Value> = livres.iter().map(|h| json!({"inicio": tempo::iso(h), "fim": tempo::iso(&(*h + Duration::minutes(regra.duracao))), "por_extenso": por_extenso(h)})).collect();
        Ok((fato, sem_repetir_em_ordem(lista)))
    }

    /// Quantos horários foram propostos a esta pessoa nesta campanha.
    pub(crate) fn horarios_propostos_n(&self, camp: i64, contato: i64) -> R<usize> {
        Ok(self.horarios_propostos(camp, contato)?.len())
    }

    /// O horário escolhido nas últimas mensagens da pessoa, entre os propostos a ela.
    pub(crate) fn horario_nas_ultimas(&self, camp: i64, contato: i64) -> R<Option<Hora>> {
        let propostos = self.horarios_propostos(camp, contato)?;
        Ok(self.ultimas_do_contato(contato)?.iter().find_map(|t| horario_escolhido(t, &propostos)))
    }

    /// O estado da marcação de quem aceitou a reunião (décimo segundo acréscimo (bd)), calculado ANTES de preparar a
    /// resposta: o horário reconhecido e o e-mail dado (o compromisso é criado antes de a resposta sair), o horário
    /// reconhecido sem o e-mail, ou o horário não reconhecido. `None` sem agenda ligada que escreve (nada se cria).
    /// Devolve a chave (`MARCACAO_*`) e o que vai ao pedido à IA.
    pub(crate) fn estado_da_marcacao(&self, camp: i64, contato: i64) -> R<Option<(&'static str, Value)>> {
        if self.agenda_que_escreve()?.is_none() {
            return Ok(None);
        }
        // (dd): a leitura por extenso, o horário em espera e, sem os dois, o horário lido pela IA
        let horario = self.horario_da_marcacao(camp, contato)?;
        // vigésimo acréscimo (bt): o e-mail guardado, o de qualquer mensagem da pessoa, o convidado do último convite
        let email = self.email_para_convite(contato)?.map(|(e, _)| e);
        // décimo terceiro acréscimo (bg): com o horário reconhecido, a agenda tem de ser lida agora; sem leitura, a reunião
        // não está marcada e nada diz que está
        if let Some(h) = horario {
            // D138: a conferência do horário escolhido que acabou de tentar ler a agenda e não leu vale como a leitura daqui
            if !crate::mutante::ativo("M-AC-07") && (self.escolhido_sem_agenda_agora(camp, contato, &h)? || self.horarios_livres_da_campanha(camp).is_err()) {
                return Ok(Some((MARCACAO_AGENDA_NAO_LIDA, json!({
                    "estado": "agenda não lida",
                    "horario": por_extenso(&h),
                    "o_que_a_resposta_faz": "a agenda não foi lida agora e a reunião não está marcada: a resposta não diz que a reunião está marcada ou confirmada"}))));
            }
        }
        Ok(Some(match (horario, email) {
            (Some(h), Some(em)) => (MARCACAO_COMPROMISSO, {
                let mut v = marcacao_compromisso_criado(&h, &em);
                if crate::mutante::ativo("M-CC-05") {
                    v.as_object_mut().map(|o| o.remove("convite_de_agenda")); // mutante: o pedido sem o convite enviado (o código de antes)
                }
                v
            }),
            (Some(h), None) => (MARCACAO_FALTA_EMAIL, json!({
                "estado": ESTADO_FALTA_EMAIL,
                "horario": por_extenso(&h),
                // D137: a frase da ordem, à letra (M-EH-02, mutante: a frase de antes)
                "o_que_a_resposta_faz": if crate::mutante::ativo("M-EH-02") { O_QUE_A_RESPOSTA_FAZ_FALTA_EMAIL_DE_ANTES } else { O_QUE_A_RESPOSTA_FAZ_FALTA_EMAIL }})),
            (None, _) => (MARCACAO_SEM_HORARIO, json!({
                "estado": "horário não reconhecido",
                "horarios_propostos": self.horarios_propostos(camp, contato)?.iter().map(por_extenso).collect::<Vec<_>>(),
                "o_que_a_resposta_faz": "o horário escolhido não foi reconhecido entre os propostos e a reunião não está marcada: a resposta pede que a pessoa diga o dia e a hora entre os propostos e não diz que a reunião está marcada"})),
        }))
    }

    /// A resposta que confirma a reunião (estado «compromisso») só sai quando o compromisso existe: prepara o convite de
    /// agenda, se ainda não há, e diz se ele já foi feito (o recibo só vem com a confirmação da agenda). Sem convite
    /// possível (a agenda desligada no meio), a resposta não sai e a conversa passa à pessoa.
    pub(crate) fn compromisso_pronto(&self, resposta: i64, camp: i64, contato: i64) -> R<bool> {
        let c: Option<String> = self.db.query_row(
            "SELECT estado FROM acoes WHERE campanha = ?1 AND contato = ?2 AND tipo = ?3 AND id > ?4 ORDER BY id DESC LIMIT 1",
            rusqlite::params![camp, contato, CONVITE_AGENDA, resposta], |r| r.get(0)).optional()?;
        match c {
            Some(e) => Ok(e == "feita"),
            None => {
                // ordem prospeccao-depois-do-horario-ocupado@2, passo 2: o compromisso deste contato, criado pelo sistema nesta
                // campanha, já está no horário da marcação: está pronto, e a resposta que confirma sai (M-DH-01, mutante: o
                // compromisso que já existe tratado como não criado, o código de antes)
                if !crate::mutante::ativo("M-DH-01") {
                    if let Some(c) = self.compromisso_no_horario_da_marcacao(camp, contato)? {
                        self.registrar("convite-agenda-ja-criado", Some(camp), Some(contato), json!({"compromisso": c.id, "inicio": tempo::iso(&c.inicio), "resposta": resposta}))?;
                        return Ok(true);
                    }
                }
                if self.preparar_convite_de_agenda(camp, contato, Some(MARCACAO_COMPROMISSO))?.is_none() {
                    // passo 3: a agenda, lida na hora de criar, não dá mais o horário como livre: nada foi criado, a resposta
                    // que confirmava não sai, a conversa não passa à pessoa, e o contato recebe o aviso com outros horários
                    // pelo caminho da resposta (o estado «horário não reconhecido», com o fato montado pelo programa)
                    if self.escolhido_nao_livre(camp, contato)? {
                        if crate::mutante::ativo("M-DH-03") {
                            return Ok(true); // mutante: a resposta que confirma sai sem o compromisso
                        }
                        self.db.execute("UPDATE acoes SET estado = 'descartada', erro = 'o horário escolhido não está mais livre na agenda: a resposta que confirmava a reunião não saiu' WHERE id = ?1",
                                        rusqlite::params![resposta])?;
                        let conversa: Option<String> = self.db.query_row("SELECT conversa_id FROM contatos WHERE id = ?1", rusqlite::params![contato], |r| r.get(0))?;
                        if let Some(cv) = conversa {
                            if crate::mutante::ativo("M-DH-04") {
                                self.esperar_pessoa(Some(camp), contato, &cv, "o horário escolhido não está mais livre")?; // mutante: a conversa passa à pessoa
                            } else {
                                self.resposta_da_marcacao(camp, contato, &cv, &self.agora())?;
                            }
                        }
                        return Ok(false);
                    }
                    self.db.execute("UPDATE acoes SET estado = 'descartada', erro = 'o compromisso não foi criado: a resposta que confirmava a reunião não saiu' WHERE id = ?1",
                                    rusqlite::params![resposta])?;
                    let conversa: Option<String> = self.db.query_row("SELECT conversa_id FROM contatos WHERE id = ?1", rusqlite::params![contato], |r| r.get(0))?;
                    if let Some(cv) = conversa {
                        self.esperar_pessoa(Some(camp), contato, &cv, "o compromisso da reunião não foi criado")?;
                    }
                }
                Ok(false)
            }
        }
    }

    /// Ordem prospeccao-depois-do-horario-ocupado@2, passo 2: o compromisso que o sistema criou para este contato nesta
    /// campanha, quando ele já está no horário da marcação (o horário reconhecido para a mensagem de agora do contato).
    pub(crate) fn compromisso_no_horario_da_marcacao(&self, camp: i64, contato: i64) -> R<Option<CompromissoCriado>> {
        let Some(c) = self.compromisso_criado(camp, contato)? else { return Ok(None) };
        Ok(if self.horario_da_marcacao(camp, contato)? == Some(c.inicio) { Some(c) } else { None })
    }

    /// Décimo terceiro acréscimo (bf): a conversa de quem aceitou a reunião passou à pessoa por motivo de marcação
    /// (`motivo`: o horário não reconhecido ou a agenda não lida). Guarda o ponto em que passou: a última posição da
    /// conversa e a última ação, para saber depois se a pessoa agiu nela.
    pub(crate) fn marcar_passada(&self, camp: i64, contato: i64, conversa: &str, motivo: &str) -> R<()> {
        let ordem: f64 = self.db.query_row("SELECT COALESCE(MAX(ordem), 0) FROM mensagens WHERE conversa = ?1", rusqlite::params![conversa], |r| r.get(0))?;
        let acao: i64 = self.db.query_row("SELECT COALESCE(MAX(id), 0) FROM acoes", [], |r| r.get(0))?;
        self.definir(&format!("marcacao-passada@{camp}:{contato}"), &json!({"motivo": motivo, "ordem": ordem, "acao": acao}).to_string())?;
        self.registrar("marcacao-passada", Some(camp), Some(contato), json!({"motivo": motivo}))
    }

    /// A pessoa agiu na conversa depois de ela passar a ela (`marca`, de `marcar_passada`): mandou mensagem à mão (ou
    /// aprovou uma que saiu), ou aprovou ou editou uma sugestão ou resposta preparada depois disso. Confirmar na fila o
    /// tipo da resposta que só passou a conversa não é agir nela.
    pub(crate) fn pessoa_agiu(&self, contato: i64, conversa: &str, marca: &Value) -> R<bool> {
        if crate::mutante::ativo("M-AC-05") {
            return Ok(false); // mutante: a conversa retomada mesmo quando a pessoa já agiu
        }
        let ordem = marca["ordem"].as_f64().unwrap_or(0.0);
        let acao = marca["acao"].as_i64().unwrap_or(0);
        let msgs: i64 = self.db.query_row("SELECT COUNT(*) FROM mensagens WHERE conversa = ?1 AND autor = 'eu' AND ordem > ?2", rusqlite::params![conversa, ordem], |r| r.get(0))?;
        let acoes: i64 = self.db.query_row(
            "SELECT COUNT(*) FROM acoes WHERE contato = ?1 AND id > ?2 AND tipo IN ('sugestao', 'resposta') AND (aprovada IS NOT NULL OR estado = 'feita' OR editada_por IS NOT NULL)",
            rusqlite::params![contato, acao], |r| r.get(0))?;
        Ok(msgs + acoes > 0)
    }

    /// O estado da marcação que a sugestão leva (décimo terceiro acréscimo (bg)), numa campanha que marca pela agenda e
    /// para quem já recebeu horários propostos. A sugestão não prepara o compromisso: «compromisso criado» só quando o
    /// convite de agenda já foi feito; com o horário e o e-mail e sem ele, o estado diz que o compromisso ainda não existe.
    pub(crate) fn marcacao_para_sugestao(&self, camp: i64, contato: i64) -> R<Option<Value>> {
        if self.config_da_campanha(camp)?["reuniao"]["forma"] != crate::campanha::FORMA_AGENDA || self.horarios_propostos(camp, contato)?.is_empty() {
            return Ok(None);
        }
        let Some((k, mut v)) = self.estado_da_marcacao(camp, contato)? else { return Ok(None) };
        if k == MARCACAO_COMPROMISSO {
            let feito: i64 = self.db.query_row("SELECT COUNT(*) FROM acoes WHERE campanha = ?1 AND contato = ?2 AND tipo = ?3 AND estado = 'feita'",
                                               rusqlite::params![camp, contato, CONVITE_AGENDA], |r| r.get(0))?;
            if feito == 0 {
                // o convite ainda não saiu: a sugestão não diz que ele foi enviado
                v.as_object_mut().map(|o| o.remove("convite_de_agenda"));
                v["estado"] = json!("horário reconhecido e compromisso ainda não criado");
                v["o_que_a_resposta_faz"] = json!("o horário e o e-mail da pessoa foram reconhecidos, mas o compromisso ainda não foi criado na agenda: a resposta não diz que a reunião está marcada ou confirmada");
            }
        }
        Ok(Some(v))
    }

    /// Décimo sexto acréscimo (bl): o convite de agenda `id` saiu, com o recibo da agenda. Se ele foi preparado quando a
    /// pessoa mandou o e-mail que faltava (a chave `confirmar-convite@<id>`), a IA escreve a confirmação na conversa, com o
    /// estado «compromisso criado» e a informação de que o convite já foi enviado ao e-mail que a pessoa deu, com o dia e a
    /// hora, e ela sai pelo modo da campanha (no direto, sozinha; com aprovação, como sugestão que espera o «ok»). Uma vez
    /// só: a chave se apaga. Sem IA em uso, ou com a IA passando à pessoa, barrando o texto ou falhando, a conversa passa à
    /// pessoa, com o aviso, e nada sai sozinho.
    pub(crate) fn confirmar_convite_enviado(&self, id: i64, camp: i64, contato: i64, texto_do_convite: &str) -> R<()> {
        let v: Value = serde_json::from_str(texto_do_convite).unwrap_or(json!({}));
        // vigésimo acréscimo (bu): a mudança do compromisso feita, com o recibo da agenda: o registro de quando para quando
        let de = v["muda"].as_str().and_then(|_| v["de"].as_str()).and_then(|d| tempo::ler(d).ok());
        if de.is_some() {
            self.registrar("compromisso-mudado", Some(camp), Some(contato), json!({"acao": id, "compromisso": v["muda"], "de": v["de"], "para": v["inicio"]}))?;
        }
        let chave = format!("confirmar-convite@{id}");
        let Some(valor) = self.cfg(&chave)? else { return Ok(()) };
        let _ = self.db.execute("DELETE FROM config WHERE chave = ?1", rusqlite::params![chave]);
        if valor == SEM_MENSAGEM {
            return Ok(()); // vigésimo acréscimo (bw): a última mensagem nossa já anunciou o horário
        }
        let inicio = tempo::ler(v["inicio"].as_str().unwrap_or(""))?;
        let email = v["convidado"].as_str().unwrap_or("").to_string();
        let mut marcacao = match &de {
            Some(d) => marcacao_compromisso_mudado(d, &inicio, &email),
            None => marcacao_compromisso_criado(&inicio, &email),
        };
        if crate::mutante::ativo("M-CC-04") {
            marcacao.as_object_mut().map(|o| o.remove("convite_de_agenda")); // mutante: o pedido sem o convite enviado
        }
        let conversa: Option<String> = self.db.query_row("SELECT conversa_id FROM contatos WHERE id = ?1", rusqlite::params![contato], |r| r.get(0))?;
        let passar = |motivo: &str| -> R<()> {
            self.registrar("convite-agenda-confirmacao-passada", Some(camp), Some(contato), json!({"convite": id, "motivo": motivo}))?;
            match &conversa {
                Some(cv) => self.esperar_pessoa(Some(camp), contato, cv, motivo),
                None => self.avisar("convite-agenda", &format!("O convite de agenda a {} saiu, mas a confirmação na conversa não saiu ({motivo}).", self.nome_do_contato(contato)?), Some(camp), Some(contato)),
            }
        };
        let feito = if de.is_some() { "o horário da reunião mudou na agenda" } else { "o convite de agenda saiu" };
        if self.ia_em_uso().is_none() {
            return passar(&format!("{feito}, mas não há IA em uso para escrever a confirmação"));
        }
        let historico: Vec<(String, String)> = {
            let mut st = self.db.prepare(&format!("SELECT autor, texto FROM mensagens WHERE contato = ?1 ORDER BY {}, rowid", crate::banco::ordem_da_conversa()))?;
            let v = st.query_map(rusqlite::params![contato], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?.collect::<Result<Vec<_>, _>>()?;
            v
        };
        let extra = json!({"tipo_resposta": "cumpriu o objetivo", "marcacao": marcacao});
        match self.escrever_com(Some(camp), contato, crate::ia::Tipo::Responder, "resposta", historico, extra) {
            Ok(crate::fila::Escrita::Texto(t)) => {
                // pelo modo da campanha: no direto sai sozinha (resposta); com aprovação, espera o «ok» da ficha (sugestão)
                let tipo = if self.modo(camp)? == "direto" { "resposta" } else { "sugestao" };
                let a = self.criar_acao(crate::fila::NovaAcao { campanha: Some(camp), contato, tipo, passo: None, texto: t, anexo: None, origem: "ia", estado: "pendente", nao_antes: None })?;
                self.registrar("convite-agenda-confirmacao", Some(camp), Some(contato), json!({"convite": id, "acao": a, "inicio": tempo::iso(&inicio)}))
            }
            Ok(crate::fila::Escrita::Barrada(_, _)) => passar(&format!("{feito}, mas a confirmação escrita pela IA descumpria uma regra")),
            Ok(crate::fila::Escrita::Humano(m)) => passar(&format!("{feito}; a IA passou a confirmação para você: {m}")),
            Err(e) => passar(&format!("{feito}, mas a IA não escreveu a confirmação: {}", e.0)),
        }
    }

    /// Décimo sexto acréscimo (bl): o convite de agenda `id`, preparado quando a pessoa mandou o e-mail que faltava,
    /// falhou: nenhuma confirmação sai e a conversa passa à pessoa, com o aviso.
    pub(crate) fn convite_com_confirmacao_falhou(&self, id: i64, camp: i64, contato: i64) -> R<()> {
        let chave = format!("confirmar-convite@{id}");
        // vigésimo acréscimo (bu): a agenda recusou a mudança do compromisso: nada é dito como feito, e a conversa passa a
        // quem usa com o aviso que diz por quê (o compromisso continua no horário de antes)
        let (texto, falha): (String, Option<String>) = self.db.query_row("SELECT texto, erro FROM acoes WHERE id = ?1", rusqlite::params![id], |r| Ok((r.get(0)?, r.get(1)?)))?;
        let v: Value = serde_json::from_str(&texto).unwrap_or(json!({}));
        if let (Some(m), Some(de), Some(para)) = (v["muda"].as_str(), v["de"].as_str().and_then(|d| tempo::ler(d).ok()), v["inicio"].as_str().and_then(|d| tempo::ler(d).ok())) {
            if crate::mutante::ativo("M-TH-12") {
                return Ok(()); // mutante: a mudança recusada não passa a conversa a quem usa
            }
            let valor = self.cfg(&chave)?;
            let _ = self.db.execute("DELETE FROM config WHERE chave = ?1", rusqlite::params![chave]);
            let porque = falha.unwrap_or_default();
            let porque = porque.trim_start_matches("Recusa(\"").trim_end_matches("\")").to_string();
            self.registrar("compromisso-mudanca-recusada", Some(camp), Some(contato), json!({"acao": id, "compromisso": m, "de": v["de"], "para": v["inicio"], "motivo": porque}))?;
            let motivo = format!("pediu a reunião para {}, e a agenda recusou a mudança ({porque}): a reunião continua em {}; responda e mude à mão", por_extenso(&para), por_extenso(&de));
            let conversa: Option<String> = self.db.query_row("SELECT conversa_id FROM contatos WHERE id = ?1", rusqlite::params![contato], |r| r.get(0))?;
            return match conversa {
                Some(cv) if valor.as_deref() != Some(SEM_MENSAGEM) => self.esperar_pessoa(Some(camp), contato, &cv, &motivo),
                _ => self.avisar("convite-agenda", &format!("{}: {motivo}.", self.nome_do_contato(contato)?), Some(camp), Some(contato)),
            };
        }
        if self.cfg(&chave)?.is_none() || crate::mutante::ativo("M-CC-06") {
            return Ok(());
        }
        let _ = self.db.execute("DELETE FROM config WHERE chave = ?1", rusqlite::params![chave]);
        self.registrar("convite-agenda-confirmacao-passada", Some(camp), Some(contato), json!({"convite": id, "motivo": "o convite falhou"}))?;
        let conversa: Option<String> = self.db.query_row("SELECT conversa_id FROM contatos WHERE id = ?1", rusqlite::params![contato], |r| r.get(0))?;
        let motivo = "o convite de agenda não saiu, e a confirmação também não: marque à mão";
        match conversa {
            Some(cv) => self.esperar_pessoa(Some(camp), contato, &cv, motivo),
            None => self.avisar("convite-agenda", &format!("O convite de agenda a {} não saiu, e a confirmação também não: marque à mão.", self.nome_do_contato(contato)?), Some(camp), Some(contato)),
        }
    }

    /// Já há convite de agenda preparado para esta pessoa depois da resposta `resposta`?
    pub(crate) fn convite_depois_da_resposta(&self, resposta: i64, camp: i64, contato: i64) -> R<bool> {
        let n: i64 = self.db.query_row("SELECT COUNT(*) FROM acoes WHERE campanha = ?1 AND contato = ?2 AND tipo = ?3 AND id > ?4 AND estado IN ('pendente', 'feita')",
                                       rusqlite::params![camp, contato, CONVITE_AGENDA, resposta], |r| r.get(0))?;
        Ok(n > 0)
    }

    /// Cria o compromisso com o convidado na agenda ligada que escreve (a API manda o convite na hora, medido).
    /// Recibo só com a confirmação da agenda (o identificador do compromisso criado).
    pub(crate) fn criar_compromisso_e_convite(&self, texto: &str) -> R<crate::acesso::Recibo> {
        let v: Value = serde_json::from_str(texto).map_err(|_| Erro("o convite de agenda está ilegível".into()))?;
        let ag = self.agendas_guardadas()?.into_iter().find(|a| a["id"] == v["agenda"])
            .ok_or_else(|| Erro("a agenda do convite não está mais ligada".into()))?;
        if ag["ligada"] != true || !matches!(ag["forma"].as_str(), Some("api") | Some("comando")) {
            return erro("a agenda do convite está desligada ou só lê: o convite não saiu");
        }
        let segredo = self.segredo_da_agenda(&ag)?;
        let local = *self.agora().offset();
        let ini = tempo::ler(v["inicio"].as_str().unwrap_or(""))?;
        let fim = tempo::ler(v["fim"].as_str().unwrap_or(""))?;
        let email = v["convidado"].as_str().unwrap_or("");
        let titulo = v["titulo"].as_str().unwrap_or("Reunião");
        let corpo = v["texto"].as_str().unwrap_or("");
        let _ = local;
        // vigésimo acréscimo (bu): a mudança do compromisso já criado, pelo identificador guardado no recibo do convite (a
        // agenda avisa o convidado); forma da documentação pública dos dois fornecedores, não rodada contra eles
        let muda = if crate::mutante::ativo("M-TH-06") { None } else { v["muda"].as_str().map(String::from) }; // mutante M-TH-06: cria um compromisso novo
        let (st, corpo) = match (ag["forma"].as_str().unwrap_or(""), ag["opcao"].as_str().unwrap_or(""), &muda) {
            ("api", "google", Some(m)) => {
                let base = self.base_da_api("google")?;
                let pedido = json!({"start": {"dateTime": tempo::iso(&ini)}, "end": {"dateTime": tempo::iso(&fim)}}).to_string();
                self.pedir_api(&ag, "PATCH", &format!("{base}/calendar/v3/calendars/primary/events/{}?sendUpdates=all", no_caminho(m)), Some(&pedido))?
            }
            ("api", _, Some(m)) => {
                let base = self.base_da_api("microsoft")?;
                let pedido = json!({"start": {"dateTime": utc_sem_fuso(&ini), "timeZone": "UTC"}, "end": {"dateTime": utc_sem_fuso(&fim), "timeZone": "UTC"}}).to_string();
                self.pedir_api(&ag, "PATCH", &format!("{base}/v1.0/me/events/{}", no_caminho(m)), Some(&pedido))?
            }
            ("api", "google", None) => {
                let base = self.base_da_api("google")?;
                let pedido = json!({"summary": titulo, "description": corpo, "start": {"dateTime": tempo::iso(&ini)}, "end": {"dateTime": tempo::iso(&fim)}, "attendees": [{"email": email}]}).to_string();
                self.pedir_api(&ag, "POST", &format!("{base}/calendar/v3/calendars/primary/events?sendUpdates=all"), Some(&pedido))?
            }
            ("api", _, None) => {
                let base = self.base_da_api("microsoft")?;
                let pedido = json!({"subject": titulo, "body": {"contentType": "text", "content": corpo}, "start": {"dateTime": utc_sem_fuso(&ini), "timeZone": "UTC"}, "end": {"dateTime": utc_sem_fuso(&fim), "timeZone": "UTC"},
                                    "attendees": [{"emailAddress": {"address": email}, "type": "required"}]}).to_string();
                self.pedir_api(&ag, "POST", &format!("{base}/v1.0/me/events"), Some(&pedido))?
            }
            (_, _, Some(m)) => {
                let r = self.rodar_comando_da_agenda(&ag, segredo.as_deref(), json!({"pedido": "mudar", "id": m, "inicio": tempo::iso(&ini), "fim": tempo::iso(&fim), "convidado": email}))?;
                (if r["id"].is_string() { 200 } else { 500 }, r.to_string())
            }
            _ => {
                let r = self.rodar_comando_da_agenda(&ag, segredo.as_deref(), json!({"pedido": "criar", "titulo": titulo, "texto": corpo, "inicio": tempo::iso(&ini), "fim": tempo::iso(&fim), "convidado": email}))?;
                (if r["id"].is_string() { 200 } else { 500 }, r.to_string())
            }
        };
        if !(200..300).contains(&st) {
            let e = if muda.is_some() && matches!(st, 404 | 410) {
                Erro("a agenda não achou o compromisso para mudar; ele pode ter sido apagado ou mudado na própria agenda".into())
            } else {
                falha_de_status(st)
            };
            self.registrar("agenda-falha", None, None, json!({"agenda": ag["id"], "motivo": e.0}))?;
            return Err(e);
        }
        let r: Value = serde_json::from_str(&corpo).unwrap_or(json!({}));
        let id = r["id"].as_str().map(String::from).or_else(|| muda.clone()).ok_or_else(|| Erro("a agenda não confirmou o compromisso".into()))?;
        Ok(crate::acesso::Recibo { urn: Some(id), conversa: None })
    }

    /// Vigésimo acréscimo (bt): o e-mail para o convite de agenda, nesta ordem: o guardado no contato (o digitado por quem
    /// usa, ou o que a pessoa escreveu na conversa), o achado em qualquer mensagem da pessoa (a mais nova primeiro) e o
    /// convidado do último convite de agenda criado para ela. Devolve o e-mail e a origem («guardado», «conversa» ou
    /// «convite»).
    pub(crate) fn email_para_convite(&self, contato: i64) -> R<Option<(String, &'static str)>> {
        if crate::mutante::ativo("M-TH-01") {
            // mutante: só as três últimas mensagens da pessoa (o código de antes)
            return Ok(self.ultimas_do_contato(contato)?.iter().find_map(|t| email_no_texto(t)).map(|e| (e, "conversa")));
        }
        let guardado: Option<String> = self.db.query_row("SELECT email FROM contatos WHERE id = ?1", rusqlite::params![contato], |r| r.get(0)).optional()?.flatten();
        let guardado = guardado.map(|x| x.trim().to_string()).filter(|x| !x.is_empty());
        if crate::mutante::ativo("M-TH-02") {
            // mutante: o e-mail da conversa passa à frente do guardado (o digitado por quem usa perde)
            if let Some(e) = self.email_da_conversa(contato)? {
                return Ok(Some((e, "conversa")));
            }
        }
        if let Some(e) = guardado {
            return Ok(Some((e, "guardado")));
        }
        if let Some(e) = self.email_da_conversa(contato)? {
            return Ok(Some((e, "conversa")));
        }
        if crate::mutante::ativo("M-TH-03") {
            return Ok(None); // mutante: o convidado do último convite de agenda não conta
        }
        let t: Option<String> = self.db.query_row("SELECT texto FROM acoes WHERE contato = ?1 AND tipo = ?2 AND estado = 'feita' ORDER BY id DESC LIMIT 1",
                                                   rusqlite::params![contato, CONVITE_AGENDA], |r| r.get(0)).optional()?;
        Ok(t.and_then(|t| serde_json::from_str::<Value>(&t).ok())
            .and_then(|v| v["convidado"].as_str().map(|x| x.trim().to_string()))
            .filter(|x| !x.is_empty())
            .map(|e| (e, "convite")))
    }

    /// O e-mail achado nas mensagens da pessoa, a mais nova primeiro.
    fn email_da_conversa(&self, contato: i64) -> R<Option<String>> {
        let mut st = self.db.prepare(&format!("SELECT texto FROM mensagens WHERE contato = ?1 AND autor = 'contato' ORDER BY {} DESC, rowid DESC", crate::banco::ordem_da_conversa()))?;
        let v = st.query_map(rusqlite::params![contato], |r| r.get::<_, String>(0))?.collect::<Result<Vec<_>, _>>()?;
        Ok(v.iter().find_map(|t| email_no_texto(t)))
    }

    /// Vigésimo acréscimo (bt): o e-mail que a pessoa escreve na conversa (o mais novo) fica guardado no contato; o
    /// digitado por quem usa vale sobre ele e não é trocado. O registro diz que guardou, sem o endereço.
    pub(crate) fn guardar_email_da_conversa(&self, contato: i64) -> R<()> {
        if crate::mutante::ativo("M-TH-04") {
            return Ok(()); // mutante: o e-mail da conversa não fica guardado (o código de antes)
        }
        if self.campos_digitados(contato)?.contains_key("email") && !crate::mutante::ativo("M-TH-05") {
            return Ok(());
        }
        let Some(e) = self.email_da_conversa(contato)? else { return Ok(()) };
        let atual: Option<String> = self.db.query_row("SELECT email FROM contatos WHERE id = ?1", rusqlite::params![contato], |r| r.get(0)).optional()?.flatten();
        if atual.as_deref().map(str::trim) == Some(e.as_str()) {
            return Ok(());
        }
        self.db.execute("UPDATE contatos SET email = ?1 WHERE id = ?2", rusqlite::params![e, contato])?;
        self.registrar("email-da-conversa-guardado", None, Some(contato), json!({"tinha_outro": atual.map(|x| !x.trim().is_empty()).unwrap_or(false)}))
    }

    /// O compromisso que o sistema criou para a pessoa na campanha: o último convite de agenda feito com o identificador da
    /// agenda no recibo (depois de uma mudança, a ação que mudou, com o mesmo identificador e o horário novo).
    pub(crate) fn compromisso_criado(&self, camp: i64, contato: i64) -> R<Option<CompromissoCriado>> {
        let r: Option<(String, String)> = self.db.query_row(
            "SELECT a.texto, r.urn FROM acoes a JOIN recibos r ON r.acao = a.id WHERE a.campanha = ?1 AND a.contato = ?2 AND a.tipo = ?3 AND a.estado = 'feita' AND r.urn IS NOT NULL AND r.urn <> '' ORDER BY a.id DESC LIMIT 1",
            rusqlite::params![camp, contato, CONVITE_AGENDA], |r| Ok((r.get(0)?, r.get(1)?))).optional()?;
        let Some((texto, id)) = r else { return Ok(None) };
        let v: Value = serde_json::from_str(&texto).unwrap_or(json!({}));
        let (Ok(inicio), Ok(fim)) = (tempo::ler(v["inicio"].as_str().unwrap_or("")), tempo::ler(v["fim"].as_str().unwrap_or(""))) else { return Ok(None) };
        Ok(Some(CompromissoCriado { id, inicio, fim, texto: v }))
    }

    /// Põe na fila a mudança do compromisso já criado para `inicio` (vigésimo acréscimo (bu) e (bw)): a mesma ação do
    /// convite de agenda, com o identificador do compromisso (`muda`) e de quando (`de`), pela mesma chave do convite: em
    /// «sozinho», sai sem o «ok»; em «esperar», espera o «ok» da ficha. A duração, o convidado, o título e o texto são os do
    /// compromisso.
    pub(crate) fn preparar_mudanca(&self, camp: i64, contato: i64, c: &CompromissoCriado, inicio: &Hora) -> R<i64> {
        let mut v = c.texto.clone();
        let minutos = (c.fim - c.inicio).num_minutes().max(1);
        v["inicio"] = json!(tempo::iso(inicio));
        v["fim"] = json!(tempo::iso(&(*inicio + Duration::minutes(minutos))));
        v["muda"] = json!(c.id);
        v["de"] = json!(tempo::iso(&c.inicio));
        let id = self.criar_acao(crate::fila::NovaAcao { campanha: Some(camp), contato, tipo: CONVITE_AGENDA, passo: None, texto: v.to_string(), anexo: None, origem: "sistema", estado: "pendente", nao_antes: None })?;
        if self.chave_do_convite_de_agenda()? == CHAVE_SOZINHO {
            self.db.execute("UPDATE acoes SET aprovada = ficha WHERE id = ?1", rusqlite::params![id])?;
        }
        self.registrar("compromisso-mudanca-preparada", Some(camp), Some(contato), json!({"acao": id, "compromisso": c.id, "de": tempo::iso(&c.inicio), "para": tempo::iso(inicio)}))?;
        Ok(id)
    }

    /// Vigésimo acréscimo (bu): quem já tem compromisso criado pelo sistema nesta campanha escolhe, na mensagem nova, outro
    /// horário entre os propostos a ela (a mesma regra da primeira marcação). A agenda é lida agora: livre, o MESMO
    /// compromisso é mudado (a ação da fila que muda) e a resposta que diz que mudou só se escreve depois da mudança, com o
    /// recibo da agenda (`confirmar_convite_enviado`, o caminho da confirmação do convite); ocupado, a resposta oferece os
    /// horários livres e o compromisso fica como está; a agenda que não se lê passa a conversa a quem usa, com o aviso.
    /// Sem IA em uso, ou com os tipos desligados, a mensagem segue o caminho de antes. `true`: tratada aqui.
    pub(crate) fn troca_de_horario(&self, camp: i64, contato: i64, conversa: &str, agora: &Hora) -> R<bool> {
        if self.config_da_campanha(camp)?["reuniao"]["forma"] != crate::campanha::FORMA_AGENDA || self.agenda_que_escreve()?.is_none() {
            return Ok(false);
        }
        let Some(c) = self.compromisso_criado(camp, contato)? else { return Ok(false) };
        let em_curso: i64 = self.db.query_row("SELECT COUNT(*) FROM acoes WHERE campanha = ?1 AND contato = ?2 AND tipo = ?3 AND estado = 'pendente'",
                                              rusqlite::params![camp, contato, CONVITE_AGENDA], |r| r.get(0))?;
        if em_curso > 0 {
            return Ok(false);
        }
        let propostos = self.horarios_propostos(camp, contato)?;
        let Some(novo) = self.ultimas_do_contato(contato)?.iter().find_map(|t| horario_escolhido(t, &propostos)) else { return Ok(false) };
        if novo == c.inicio || !(self.tipos_ligados(camp)? && self.ia_em_uso().is_some()) {
            return Ok(false);
        }
        self.db.execute("UPDATE membros SET respondeu_em = COALESCE(respondeu_em, ?1) WHERE campanha = ?2 AND contato = ?3", rusqlite::params![tempo::iso(agora), camp, contato])?;
        self.db.execute(
            "UPDATE acoes SET estado = 'descartada', erro = 'nova resposta do contato' WHERE campanha = ?1 AND contato = ?2 AND estado = 'pendente' AND tipo IN ('classificada', 'resposta', 'sugestao')",
            rusqlite::params![camp, contato],
        )?;
        self.registrar("troca-de-horario", Some(camp), Some(contato), json!({"compromisso": c.id, "de": tempo::iso(&c.inicio), "pedido": tempo::iso(&novo)}))?;
        let livres = match self.horarios_livres_da_campanha(camp) {
            Ok(v) => v,
            Err(e) => {
                self.esperar_pessoa(Some(camp), contato, conversa, &format!("pediu outro horário, {}, mas a agenda não foi lida agora ({}): a reunião continua em {}; responda e mude à mão",
                                                                            por_extenso(&novo), e.0, por_extenso(&c.inicio)))?;
                return Ok(true);
            }
        };
        if livres.contains(&novo) || crate::mutante::ativo("M-TH-09") {
            let id = self.preparar_mudanca(camp, contato, &c, &novo)?;
            self.definir(&format!("confirmar-convite@{id}"), "1")?;
            if crate::mutante::ativo("M-TH-13") {
                // mutante: a resposta que diz que mudou escrita e posta na fila no pedido, antes de a mudança sair
                let t: String = self.db.query_row("SELECT texto FROM acoes WHERE id = ?1", rusqlite::params![id], |r| r.get(0))?;
                self.confirmar_convite_enviado(id, camp, contato, &t)?;
            }
            return Ok(true);
        }
        // ocupado: a resposta oferece os horários livres (que passam a ser os propostos a ela); o compromisso fica como está
        let (r, _) = self.regra_que_vale(camp)?;
        let v = self.para_propor(livres, r.duracao)?;
        self.guardar_horarios_propostos(camp, contato, &v)?;
        let marcacao = json!({
            "estado": "horário pedido ocupado",
            "horario": por_extenso(&c.inicio),
            "horario_pedido": por_extenso(&novo),
            "o_que_a_resposta_faz": "o horário que a pessoa pediu está ocupado na agenda e a reunião continua marcada no horário de antes: a resposta diz isso, oferece os horários livres e não diz que a reunião mudou"});
        let extra = json!({"tipo_resposta": "cumpriu o objetivo", "marcacao": marcacao, "horarios_livres": v});
        let historico: Vec<(String, String)> = {
            let mut st = self.db.prepare(&format!("SELECT autor, texto FROM mensagens WHERE contato = ?1 ORDER BY {}, rowid", crate::banco::ordem_da_conversa()))?;
            let v = st.query_map(rusqlite::params![contato], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?.collect::<Result<Vec<_>, _>>()?;
            v
        };
        let passar = |motivo: String| -> R<bool> {
            self.esperar_pessoa(Some(camp), contato, conversa, &motivo)?;
            Ok(true)
        };
        match self.escrever_com(Some(camp), contato, crate::ia::Tipo::Responder, "resposta", historico, extra) {
            Ok(crate::fila::Escrita::Texto(t)) => {
                // pelo modo da campanha: no direto sai sozinha (resposta); com aprovação, espera o «ok» da ficha (sugestão)
                let tipo = if self.modo(camp)? == "direto" { "resposta" } else { "sugestao" };
                let a = self.criar_acao(crate::fila::NovaAcao { campanha: Some(camp), contato, tipo, passo: None, texto: t, anexo: None, origem: "ia", estado: "pendente", nao_antes: None })?;
                self.registrar("troca-de-horario-ocupado", Some(camp), Some(contato), json!({"acao": a, "pedido": tempo::iso(&novo), "livres": v.len()}))?;
                Ok(true)
            }
            Ok(crate::fila::Escrita::Barrada(_, _)) => passar(format!("pediu outro horário, {}, ocupado na agenda; a resposta escrita pela IA descumpria uma regra", por_extenso(&novo))),
            Ok(crate::fila::Escrita::Humano(m)) => passar(format!("pediu outro horário, {}, ocupado na agenda; a IA passou a resposta para você: {m}", por_extenso(&novo))),
            Err(e) => passar(format!("pediu outro horário, {}, ocupado na agenda, e a IA não escreveu a resposta: {}", por_extenso(&novo), e.0)),
        }
    }

    /// A última mensagem nossa na conversa da pessoa já anunciou este horário (o dia e a hora reconhecidos nela, pela
    /// mesma leitura do horário escolhido)?
    fn ultima_nossa_anunciou(&self, contato: i64, inicio: &Hora) -> R<bool> {
        let t: Option<String> = self.db.query_row(
            &format!("SELECT texto FROM mensagens WHERE contato = ?1 AND autor = 'eu' ORDER BY {} DESC, rowid DESC LIMIT 1", crate::banco::ordem_da_conversa()),
            rusqlite::params![contato], |r| r.get(0)).optional()?;
        Ok(t.map(|t| horario_escolhido(&t, std::slice::from_ref(inicio)) == Some(*inicio)).unwrap_or(false))
    }

    /// Vigésimo acréscimo (bw): ao abrir o banco, a espera de e-mail de um convite de agenda cujo e-mail já se acha pela
    /// ordem de (bt) deixa de esperar: o compromisso é criado, ou mudado se já existe um da mesma pessoa e campanha, pela
    /// fila (sai na primeira rodada, pela chave do convite). Sem mensagem nova quando a última mensagem nossa na conversa já
    /// anunciou aquele horário; senão, a confirmação sai depois, pelo caminho do convite. O aviso e o estado da conversa não
    /// são tocados. Uma linha no registro, só quando houve alguma: quantas, de quem e de onde veio o e-mail.
    pub(crate) fn resolver_esperas_de_email(&self) -> R<()> {
        if crate::mutante::ativo("M-TH-10") {
            return Ok(()); // mutante: a espera continua até a pessoa escrever de novo (o código de antes)
        }
        let esperas: Vec<(String, String)> = {
            let mut st = self.db.prepare("SELECT chave, valor FROM config WHERE chave LIKE 'convite-agenda-espera@%' ORDER BY chave")?;
            let v = st.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?.collect::<Result<Vec<_>, _>>()?;
            v
        };
        let Some(ag) = self.agenda_que_escreve()? else { return Ok(()) };
        let mut feitas = vec![];
        for (k, valor) in esperas {
            let Some((c, p)) = k.trim_start_matches("convite-agenda-espera@").split_once(':') else { continue };
            let (Ok(camp), Ok(contato)) = (c.parse::<i64>(), p.parse::<i64>()) else { continue };
            let Ok(inicio) = tempo::ler(&valor) else { continue };
            let Some((email, origem)) = self.email_para_convite(contato)? else { continue };
            let anunciado = self.ultima_nossa_anunciou(contato, &inicio)?;
            let id = self.convite_ou_mudanca(camp, contato, inicio, email, &ag)?;
            if let Some(id) = id {
                self.definir(&format!("confirmar-convite@{id}"), if anunciado && !crate::mutante::ativo("M-TH-11") { SEM_MENSAGEM } else { "1" })?;
            }
            if crate::mutante::ativo("M-TH-15") {
                // mutante: ao abrir, o aviso é dado por resolvido e a conversa volta a «normal»
                self.db.execute("UPDATE avisos SET resolvido = 1 WHERE contato = ?1", rusqlite::params![contato])?;
                self.db.execute("UPDATE conversas SET estado = 'normal' WHERE contato = ?1", rusqlite::params![contato])?;
            }
            feitas.push(json!({"campanha": camp, "contato": contato, "origem": origem, "acao": id, "inicio": tempo::iso(&inicio), "anunciado": anunciado}));
        }
        if !feitas.is_empty() {
            self.registrar("esperas-de-email-resolvidas", None, None, json!({"quantas": feitas.len(), "contatos": feitas}))?;
        }
        Ok(())
    }
    /// Os convites de agenda esperando o «ok» (ou já saídos), para a tela: `[{acao, contato, nome, inicio, fim,
    /// convidado, estado, ficha, aprovado, titulo, texto, duracao_minutos}]`; a ficha cobre o título, o texto e a
    /// duração (o «ok» é sobre o compromisso inteiro).
    pub fn convites_de_agenda(&self) -> R<Vec<Value>> {
        let mut st = self.db.prepare(
            "SELECT a.id, a.contato, c.nome, a.texto, a.estado, a.ficha, a.aprovada FROM acoes a JOIN contatos c ON c.id = a.contato WHERE a.tipo = ?1 ORDER BY a.id")?;
        let v = st.query_map(rusqlite::params![CONVITE_AGENDA], |r| {
            let t: String = r.get(3)?;
            let x: Value = serde_json::from_str(&t).unwrap_or(json!({}));
            Ok(json!({"acao": r.get::<_, i64>(0)?, "contato": r.get::<_, i64>(1)?, "nome": r.get::<_, String>(2)?, "inicio": x["inicio"], "fim": x["fim"],
                      "convidado": x["convidado"], "estado": r.get::<_, String>(4)?, "ficha": r.get::<_, String>(5)?,
                      "aprovado": r.get::<_, Option<String>>(6)?.is_some(),
                      "titulo": if crate::mutante::ativo("M-AA-C4") { Value::Null } else { x["titulo"].clone() },
                      "texto": if crate::mutante::ativo("M-AA-C4") { Value::Null } else { x["texto"].clone() },
                      "duracao_minutos": if crate::mutante::ativo("M-AA-C4") { Value::Null } else { x["duracao_minutos"].clone() }}))
        })?.collect::<Result<Vec<_>, _>>()?;
        Ok(v)
    }
}

#[cfg(test)]
mod testes {
    use super::*;

    fn h(s: &str) -> Hora {
        DateTime::parse_from_rfc3339(s).unwrap()
    }

    fn ics(eventos: &[&str]) -> String {
        let mut s = String::from("BEGIN:VCALENDAR\r\nVERSION:2.0\r\n");
        for e in eventos {
            s.push_str("BEGIN:VEVENT\r\n");
            s.push_str(e);
            // o endereço do convidado montado na hora (o fiscal de dado pessoal do C75-01 lê a fonte; é fictício)
            s.push_str(&format!("SUMMARY:Título fictício\r\nDESCRIPTION:Descrição longa fictícia que\r\n  continua na linha dobrada\r\nATTENDEE;CN=Fulano Fictício:mailto:x{}exemplo-ficticio.test\r\nEND:VEVENT\r\n", '@'));
        }
        s.push_str("END:VCALENDAR\r\n");
        s
    }

    #[test]
    fn hora_em_utc_vira_a_local() {
        // medido: 12:00Z a 13:30Z é 09:00 a 10:30 de Brasília
        let o = ocupados_do_ics(&ics(&["UID:a\r\nDTSTART:20261123T120000Z\r\nDTEND:20261123T133000Z\r\n"]), &h("2026-11-23T00:00:00-03:00"), &h("2026-11-30T00:00:00-03:00"));
        assert_eq!(o, vec![(h("2026-11-23T09:00:00-03:00"), h("2026-11-23T10:30:00-03:00"))]);
    }

    #[test]
    fn repeticao_excecoes_transparente_cancelado_e_dia_inteiro() {
        let t = ics(&[
            // toda segunda, quarta e sexta às 10h, 4 vezes, menos a quarta 25/11 (EXDATE)
            "UID:r\r\nDTSTART;TZID=America/Sao_Paulo:20261123T100000\r\nDTEND;TZID=America/Sao_Paulo:20261123T110000\r\nRRULE:FREQ=WEEKLY;BYDAY=MO,WE,FR;COUNT=4\r\nEXDATE;TZID=America/Sao_Paulo:20261125T100000\r\n",
            // diário às 8h, a de 24/11 trocada para as 14h (RECURRENCE-ID)
            "UID:d\r\nDTSTART:20261123T110000Z\r\nDURATION:PT1H\r\nRRULE:FREQ=DAILY;UNTIL=20261125T235959Z\r\n",
            "UID:d\r\nRECURRENCE-ID:20261124T110000Z\r\nDTSTART:20261124T170000Z\r\nDTEND:20261124T180000Z\r\n",
            "UID:t\r\nDTSTART:20261126T130000Z\r\nDTEND:20261126T140000Z\r\nTRANSP:TRANSPARENT\r\n",
            "UID:c\r\nDTSTART:20261126T150000Z\r\nDTEND:20261126T160000Z\r\nSTATUS:CANCELLED\r\n",
            "UID:i\r\nDTSTART;VALUE=DATE:20261127\r\nDTEND;VALUE=DATE:20261128\r\n",
        ]);
        let mut o = ocupados_do_ics(&t, &h("2026-11-23T00:00:00-03:00"), &h("2026-11-30T00:00:00-03:00"));
        o.sort();
        let inicios: Vec<String> = o.iter().map(|x| tempo::iso(&x.0)).collect();
        // segunda: o diário (8h) e o repetido (10h); terça: só a troca (14h; a das 8h saiu); quarta: o diário (o das
        // 10h tem EXDATE); quinta: nada (transparente e cancelado); sexta: o dia inteiro e o repetido; a segunda 30/11
        // fica fora da janela
        assert_eq!(inicios, ["2026-11-23T08:00:00-03:00", "2026-11-23T10:00:00-03:00", "2026-11-24T14:00:00-03:00",
                             "2026-11-25T08:00:00-03:00", "2026-11-27T00:00:00-03:00", "2026-11-27T10:00:00-03:00"]);
        // o dia inteiro ocupa o dia todo
        assert!(o.iter().any(|(a, b)| tempo::iso(a) == "2026-11-27T00:00:00-03:00" && tempo::iso(b) == "2026-11-28T00:00:00-03:00"));
    }

    #[test]
    fn so_as_horas_saem() {
        let o = ocupados_do_ics(&ics(&["UID:a\r\nDTSTART:20261123T120000Z\r\nDTEND:20261123T130000Z\r\n"]), &h("2026-11-23T00:00:00-03:00"), &h("2026-11-30T00:00:00-03:00"));
        assert!(!format!("{o:?}").contains("Título") && !format!("{o:?}").contains("exemplo-ficticio"));
    }

    #[test]
    fn grade_soma_as_agendas() {
        // agora: segunda 23/11 10h; grade a partir de terça 24/11
        let agora = h("2026-11-23T10:00:00-03:00");
        let g = vec![(h("2026-11-24T09:00:00-03:00"), h("2026-11-24T10:00:00-03:00"))];
        let o = vec![(h("2026-11-24T10:00:00-03:00"), h("2026-11-24T11:00:00-03:00"))];
        let so_g = livres_na_grade(&g, &agora);
        let soma: Vec<(Hora, Hora)> = g.iter().chain(o.iter()).cloned().collect();
        let as_duas = livres_na_grade(&soma, &agora);
        assert!(so_g.contains(&h("2026-11-24T10:00:00-03:00")));
        assert!(!as_duas.contains(&h("2026-11-24T10:00:00-03:00")) && !as_duas.contains(&h("2026-11-24T09:00:00-03:00")));
        assert_eq!(livres_na_grade(&[], &agora).len(), 45, "45 horários cheios por semana útil (medido)");
        assert_eq!(por_extenso(&h("2026-11-25T10:00:00-03:00")), "quarta 25/11 10h");
    }

    #[test]
    fn regra_dos_horarios_parte_por_parte() {
        let agora = h("2026-11-23T10:00:00-03:00"); // segunda
        let base = RegraDeHorarios::grade_antiga();
        // a grade antiga pela regra: os mesmos 45 horários por semana útil (a partir de amanhã, pela antecedência)
        assert_eq!(livres_pela_regra(&[], &agora, &base).len(), 45);
        let r = base.com(&json!({"dias": ["qua"], "inicio": "10:00", "fim": "12:00", "duracao_minutos": 30, "dias_a_frente": 3, "antecedencia_horas": 0})).unwrap();
        let v: Vec<String> = livres_pela_regra(&[(h("2026-11-25T10:30:00-03:00"), h("2026-11-25T11:00:00-03:00"))], &agora, &r).iter().map(tempo::iso).collect();
        assert_eq!(v, ["2026-11-25T10:00:00-03:00", "2026-11-25T11:00:00-03:00", "2026-11-25T11:30:00-03:00"]);
        // a antecedência corta o que começa cedo demais
        let r2 = base.com(&json!({"antecedencia_horas": 47})).unwrap();
        assert!(livres_pela_regra(&[], &agora, &r2).iter().all(|x| *x >= agora + Duration::hours(47)));
        // o que não faz sentido é recusado
        assert!(base.com(&json!({"inicio": "18:00", "fim": "09:00"})).is_err());
        assert!(base.com(&json!({"dias": ["domingo"]})).is_err());
        assert!(base.com(&json!({"duracao_minutos": 5})).is_err());
        assert!(base.com(&json!({"dias_a_frente": 0})).is_err());
        assert_eq!(base.com(&json!({"dias": ["sex", "seg"]})).unwrap().dias, ["seg", "sex"]);
    }

    #[test]
    fn horario_e_email_da_resposta() {
        let p = [h("2026-11-25T10:00:00-03:00"), h("2026-11-26T15:00:00-03:00")];
        assert_eq!(horario_escolhido("Quarta às 10h está ótimo.", &p), Some(p[0]));
        assert_eq!(horario_escolhido("Quinta às 15h.", &p), Some(p[1]));
        assert_eq!(horario_escolhido("Pode ser qualquer um.", &p), None);
        // de meia em meia hora: «10h» é o das 10h em ponto, «10h30» o das 10h30
        let m = [h("2026-11-25T10:00:00-03:00"), h("2026-11-25T10:30:00-03:00")];
        assert_eq!(horario_escolhido("Quarta às 10h.", &m), Some(m[0]));
        assert_eq!(horario_escolhido("Quarta às 10h30.", &m), Some(m[1]));
        assert_eq!(horario_escolhido("Quarta, 10:30", &m), Some(m[1]));
        // décimo segundo acréscimo (bc): a data em números, «dia N» e as formas de hora; contradição não casa
        let f = [h("2026-11-25T10:00:00-03:00"), h("2026-11-27T09:00:00-03:00")];
        assert_eq!(horario_escolhido("27/11 às 9h", &f), Some(f[1]));
        assert_eq!(horario_escolhido("dia 25, 10 horas", &f), Some(f[0]));
        assert_eq!(horario_escolhido("25/11/2026 às 10", &f), Some(f[0]));
        assert_eq!(horario_escolhido("quarta 27/11 9h", &f), None);
        let t = format!("Meu e-mail é carla{}exemplo-ficticio.test.", '@');
        assert_eq!(email_no_texto(&t), Some(format!("carla{}exemplo-ficticio.test", '@')));
        assert_eq!(email_no_texto("sem e-mail"), None);
    }
}

/// A recusa do link de agendamento fora da forma, em frase simples (junção 9, passo 8).
pub const RECUSA_LINK: &str = "O link de agendamento é um endereço da web completo, que começa com https://, como https://agenda.exemplo.com/seu-nome.";

/// O link é um endereço da web completo: começa com https://, tem um domínio com ponto e nenhum espaço.
pub fn link_valido(t: &str) -> bool {
    let t = t.trim();
    let Some(r) = t.strip_prefix("https://") else { return false };
    let host = r.split(['/', '?', '#']).next().unwrap_or("");
    !t.contains(char::is_whitespace) && host.contains('.') && !host.starts_with('.') && !host.ends_with('.')
}
