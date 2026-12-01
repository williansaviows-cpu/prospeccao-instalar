//! Relógio do motor. Em uso, a hora da máquina; no ensaio, um relógio parado que o ensaio adianta,
//! para que limite por dia, horário, pausas e período de volta se provem sem esperar (observador O5).

use crate::erro::{Erro, R};
use chrono::{DateTime, Datelike, FixedOffset, Local, SecondsFormat, Timelike};
use std::sync::Mutex;

pub type Hora = DateTime<FixedOffset>;

pub trait Relogio: Send + Sync {
    fn agora(&self) -> Hora;
}

pub struct RelogioSistema;

impl Relogio for RelogioSistema {
    fn agora(&self) -> Hora {
        Local::now().fixed_offset().with_nanosecond(0).unwrap()
    }
}

/// Relógio parado, que só anda quando alguém o adianta (ensaio).
pub struct RelogioFixo(pub Mutex<Hora>);

impl RelogioFixo {
    pub fn novo(h: Hora) -> Self {
        RelogioFixo(Mutex::new(h))
    }
    pub fn fixar(&self, h: Hora) {
        *self.0.lock().unwrap() = h;
    }
    pub fn adiantar_segundos(&self, s: i64) {
        let mut g = self.0.lock().unwrap();
        *g = *g + chrono::Duration::seconds(s);
    }
}

impl Relogio for RelogioFixo {
    fn agora(&self) -> Hora {
        *self.0.lock().unwrap()
    }
}

/// Junção 18 (décimo primeiro acréscimo à nota do gerente à D89, (bb)): o arquivo, na pasta de dados do ensaio da tela, em
/// que a ponte de ensaio deixa a hora do relógio dela; o programa de comando chamado sobre a mesma pasta usa essa hora, e
/// os dois andam no mesmo relógio. Só a ponte de ensaio (característica «ensaio» do aplicativo) o escreve.
pub const ARQUIVO_DO_RELOGIO_DE_ENSAIO: &str = "relogio-de-ensaio";

/// O relógio do programa de comando sobre a pasta de dados: o da ponte de ensaio, se a pasta tem o arquivo dele; senão,
/// a hora da máquina.
pub fn relogio_da_pasta(pasta: &std::path::Path) -> R<std::sync::Arc<dyn Relogio>> {
    match std::fs::read_to_string(pasta.join(ARQUIVO_DO_RELOGIO_DE_ENSAIO)) {
        Ok(t) => Ok(std::sync::Arc::new(RelogioFixo::novo(ler(&t)?))),
        Err(_) => Ok(std::sync::Arc::new(RelogioSistema)),
    }
}

pub fn iso(h: &Hora) -> String {
    h.to_rfc3339_opts(SecondsFormat::Secs, false)
}

pub fn ler(s: &str) -> R<Hora> {
    DateTime::parse_from_rfc3339(s.trim()).map_err(|e| Erro(format!("hora inválida «{s}»: {e}")))
}

/// Dia local (AAAA-MM-DD) da hora dada.
pub fn dia(h: &Hora) -> String {
    format!("{:04}-{:02}-{:02}", h.year(), h.month(), h.day())
}

/// Minutos desde a meia-noite, na hora local da própria hora.
pub fn minuto_do_dia(h: &Hora) -> u32 {
    h.hour() * 60 + h.minute()
}

/// Dia da semana em três letras, em português: seg, ter, qua, qui, sex, sab, dom.
pub fn dia_da_semana(h: &Hora) -> &'static str {
    match h.weekday().num_days_from_monday() {
        0 => "seg",
        1 => "ter",
        2 => "qua",
        3 => "qui",
        4 => "sex",
        5 => "sab",
        _ => "dom",
    }
}

/// «HH:MM» → minutos.
pub fn ler_hhmm(s: &str) -> R<u32> {
    let (h, m) = s.trim().split_once(':').ok_or_else(|| Erro(format!("hora «{s}»: use HH:MM")))?;
    let h: u32 = h.parse().map_err(|_| Erro(format!("hora «{s}»: use HH:MM")))?;
    let m: u32 = m.parse().map_err(|_| Erro(format!("hora «{s}»: use HH:MM")))?;
    if h > 24 || m > 59 || (h == 24 && m > 0) {
        return Err(Erro(format!("hora «{s}» fora do dia")));
    }
    Ok(h * 60 + m)
}

/// A data em formato de leitura, «dd/mm/aaaa» (junção 4: o aviso do convite barrado).
pub fn data_de_leitura(h: &Hora) -> String {
    h.format("%d/%m/%Y").to_string()
}

/// Ordem prospeccao-desenho-cortes-e-funcao@1, passo 6: o momento real de uma mensagem cuja hora veio em texto do
/// LinkedIn, pela data em que o sistema a leu (`referencia`). Lê as formas de escrever data e hora do LinkedIn em
/// português: só a hora («17:56», de hoje; se passaria da leitura, de ontem), «hoje» e «ontem» (com hora ou sem), o dia
/// da semana («quinta-feira 17:56», «qui.», «Segunda 10:30»: o mais recente até a leitura) e a data («12 de jan. de 2026
/// 10:30», «12 de janeiro», «12/01/2026 10:30»; sem o ano, o da leitura, ou o anterior se passaria dela). Sem hora no
/// texto, o começo do dia. A forma que não for nenhuma dessas devolve nada (quem chama usa o momento em que o sistema viu
/// a mensagem). A hora do sistema (RFC 3339) também vale. Mutante M-DT-07: a hora em texto não é lida.
pub fn ler_do_linkedin(texto: &str, referencia: &Hora) -> Option<Hora> {
    if let Ok(h) = ler(texto) {
        return Some(h);
    }
    if crate::mutante::ativo("M-DT-07") {
        return None;
    }
    let t = texto.trim().to_lowercase().replace(['\u{a0}', ','], " ");
    let palavras: Vec<&str> = t.split_whitespace().filter(|p| *p != "às" && *p != "as" && *p != "de" && *p != "em").collect();
    if palavras.is_empty() {
        return None;
    }
    // a hora, se houver, é a última palavra no formato HH:MM (ou HHhMM)
    let ler_hora = |p: &str| -> Option<(u32, u32)> {
        let p = p.replace('h', ":");
        let (a, b) = p.split_once(':')?;
        let (hh, mm) = (a.parse::<u32>().ok()?, b.parse::<u32>().ok()?);
        (hh < 24 && mm < 60 && !a.is_empty() && b.len() == 2).then_some((hh, mm))
    };
    let (resto, hm) = match palavras.last().and_then(|p| ler_hora(p)) {
        Some(x) => (&palavras[..palavras.len() - 1], Some(x)),
        None => (&palavras[..], None),
    };
    let dia_ref = referencia.date_naive();
    let montar = |d: chrono::NaiveDate| -> Option<Hora> {
        let (hh, mm) = hm.unwrap_or((0, 0));
        d.and_hms_opt(hh, mm, 0)?.and_local_timezone(*referencia.offset()).single()
    };
    let depois_da_leitura = |h: &Hora| h > referencia;
    match resto {
        [] => {
            let h = montar(dia_ref)?;
            if depois_da_leitura(&h) { montar(dia_ref.pred_opt()?) } else { Some(h) }
        }
        ["hoje"] => montar(dia_ref),
        ["ontem"] => montar(dia_ref.pred_opt()?),
        [p] if dia_da_semana_escrito(p).is_some() => {
            let alvo = dia_da_semana_escrito(p)?;
            let mut d = dia_ref;
            for _ in 0..7 {
                if d.weekday().num_days_from_monday() == alvo {
                    break;
                }
                d = d.pred_opt()?;
            }
            let h = montar(d)?;
            if depois_da_leitura(&h) { montar(d - chrono::Duration::days(7)) } else { Some(h) }
        }
        [p] if p.contains('/') => {
            let v: Vec<&str> = p.split('/').collect();
            let (dd, mm) = (v.first()?.parse::<u32>().ok()?, v.get(1)?.parse::<u32>().ok()?);
            let ano = match v.get(2) { Some(a) => a.parse::<i32>().ok()?, None => dia_ref.year() };
            montar(chrono::NaiveDate::from_ymd_opt(if ano < 100 { 2000 + ano } else { ano }, mm, dd)?)
        }
        [dd, mes] | [dd, mes, _] => {
            let dd = dd.parse::<u32>().ok()?;
            let mm = mes_do_ano(mes)?;
            let ano_dito = if let [_, _, a] = resto { Some(a.parse::<i32>().ok()?) } else { None };
            let ano = ano_dito.unwrap_or(dia_ref.year());
            let h = montar(chrono::NaiveDate::from_ymd_opt(ano, mm, dd)?)?;
            if ano_dito.is_none() && depois_da_leitura(&h) { montar(chrono::NaiveDate::from_ymd_opt(ano - 1, mm, dd)?) } else { Some(h) }
        }
        _ => None,
    }
}

/// O dia da semana escrito em português (inteiro, abreviado ou sem «-feira»), de 0 (segunda) a 6 (domingo).
fn dia_da_semana_escrito(p: &str) -> Option<u32> {
    let p = p.trim_end_matches('.').trim_end_matches("-feira");
    let dias = [["segunda", "seg"], ["terça", "ter"], ["quarta", "qua"], ["quinta", "qui"], ["sexta", "sex"], ["sábado", "sáb"], ["domingo", "dom"]];
    dias.iter().position(|[a, b]| p == *a || p == *b || (p == "sabado" && *a == "sábado")).map(|i| i as u32)
}

/// O mês escrito em português (inteiro ou abreviado, com ou sem ponto), de 1 a 12.
fn mes_do_ano(p: &str) -> Option<u32> {
    let p = p.trim_end_matches('.');
    let meses = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
    meses.iter().position(|m| p == *m || (p.len() >= 3 && m.starts_with(p)) || (p == "marco" && *m == "março")).map(|i| i as u32 + 1)
}
