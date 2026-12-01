//! O horário guardado (junção 6; P53, escolha do gerente registrada na nota às perguntas P53 a P55, opção C).
//!
//! Quem escolheu um horário entre os propostos e ainda não deu o e-mail: enquanto o sistema espera o e-mail, NADA é
//! criado na agenda, mas aquele horário deixa de ser proposto a outras pessoas por um prazo que a pessoa escolhe na
//! tela (48 horas de partida). Acabado o prazo sem o e-mail, o horário volta a ser proposto e a conversa volta para a
//! pessoa, com aviso. O e-mail que chega dentro do prazo prepara o convite de agenda como antes (P52, B) e solta o
//! horário guardado (ele vira o compromisso).
//!
//! Onde mora: na configuração, `horario-guardado@<campanha>:<contato>` = `{inicio, fim, desde, ate}` (só horas, sem
//! dado do contato); o prazo da instalação em `prazo-do-horario-guardado` (horas).

use crate::erro::{erro, R};
use crate::motor::{Chamador, Motor};
use crate::tempo::{self, Hora};
use chrono::Duration;
use rusqlite::params;
use serde_json::{json, Value};

/// O prazo de partida do horário guardado, em horas (nota do gerente à P53).
pub const PRAZO_DO_HORARIO_GUARDADO_H: i64 = 48;
/// O maior prazo aceito, em horas (30 dias).
pub const PRAZO_MAXIMO_DO_HORARIO_GUARDADO_H: i64 = 720;
const CHAVE_PRAZO: &str = "prazo-do-horario-guardado";
const PREFIXO: &str = "horario-guardado@";
/// O tipo do aviso de quando o prazo acaba (pede uma ação: responder à pessoa).
pub const TIPO_DO_AVISO: &str = "horario-guardado";

/// Um horário guardado, lido da configuração.
pub(crate) struct Guardado {
    pub chave: String,
    pub campanha: i64,
    pub contato: i64,
    pub inicio: Hora,
    pub fim: Hora,
    pub desde: Hora,
    pub ate: Hora,
}

impl Motor {
    /// O prazo do horário guardado, em horas (48 de partida).
    pub fn prazo_do_horario_guardado(&self) -> R<i64> {
        Ok(self.cfg(CHAVE_PRAZO)?.and_then(|t| t.trim().parse::<i64>().ok()).filter(|h| (1..=PRAZO_MAXIMO_DO_HORARIO_GUARDADO_H).contains(h)).unwrap_or(PRAZO_DO_HORARIO_GUARDADO_H))
    }

    /// Define o prazo do horário guardado (1 a 720 horas). Vale para o próximo horário guardado; o que já está guardado
    /// fica com o prazo de quando foi guardado. Devolve `{horas}`.
    pub fn definir_prazo_do_horario_guardado(&self, horas: i64, quem: Chamador) -> R<Value> {
        if !(1..=PRAZO_MAXIMO_DO_HORARIO_GUARDADO_H).contains(&horas) {
            return erro(format!("o prazo do horário guardado fica entre 1 e {PRAZO_MAXIMO_DO_HORARIO_GUARDADO_H} horas (30 dias)"));
        }
        self.definir(CHAVE_PRAZO, &horas.to_string())?;
        self.registrar("prazo-do-horario-guardado", None, None, json!({"horas": horas, "por": format!("{quem:?}")}))?;
        Ok(json!({"horas": horas}))
    }

    /// Guarda o horário escolhido por quem ainda não deu o e-mail (só na primeira vez: esperar de novo não estende o
    /// prazo). Nada vai à agenda.
    pub(crate) fn guardar_horario(&self, camp: i64, contato: i64, inicio: &Hora, duracao_minutos: i64) -> R<()> {
        let chave = format!("{PREFIXO}{camp}:{contato}");
        if self.cfg(&chave)?.is_some() {
            return Ok(());
        }
        let agora = self.agora();
        let ate = agora + Duration::hours(self.prazo_do_horario_guardado()?);
        let fim = *inicio + Duration::minutes(duracao_minutos.max(1));
        self.definir(&chave, &json!({"inicio": tempo::iso(inicio), "fim": tempo::iso(&fim), "desde": tempo::iso(&agora), "ate": tempo::iso(&ate)}).to_string())?;
        self.registrar("horario-guardado", Some(camp), Some(contato), json!({"inicio": tempo::iso(inicio), "ate": tempo::iso(&ate)}))
    }

    /// Solta o horário guardado (o e-mail chegou e o convite foi preparado).
    pub(crate) fn soltar_horario(&self, camp: i64, contato: i64) -> R<()> {
        self.db.execute("DELETE FROM config WHERE chave = ?1", params![format!("{PREFIXO}{camp}:{contato}")])?;
        Ok(())
    }

    /// Todos os horários guardados, vencidos ou não.
    pub(crate) fn guardados(&self) -> R<Vec<Guardado>> {
        let mut st = self.db.prepare("SELECT chave, valor FROM config WHERE chave LIKE 'horario-guardado@%' ORDER BY chave")?;
        let linhas = st.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?.collect::<Result<Vec<_>, _>>()?;
        let mut out = vec![];
        for (chave, valor) in linhas {
            let Some((c, p)) = chave.strip_prefix(PREFIXO).and_then(|x| x.split_once(':')) else { continue };
            let (Ok(campanha), Ok(contato)) = (c.parse::<i64>(), p.parse::<i64>()) else { continue };
            let Ok(v) = serde_json::from_str::<Value>(&valor) else { continue };
            let h = |k: &str| v[k].as_str().and_then(|t| tempo::ler(t).ok());
            let (Some(inicio), Some(fim), Some(desde), Some(ate)) = (h("inicio"), h("fim"), h("desde"), h("ate")) else { continue };
            out.push(Guardado { chave, campanha, contato, inicio, fim, desde, ate });
        }
        Ok(out)
    }

    /// Os intervalos guardados que ainda valem agora (não vencidos): nenhum horário que os cruze é proposto.
    pub(crate) fn intervalos_guardados(&self) -> R<Vec<(Hora, Hora)>> {
        if crate::mutante::ativo("M-HG-01") {
            return Ok(vec![]); // mutante: o horário guardado continua sendo proposto a outras pessoas
        }
        let agora = self.agora();
        Ok(self.guardados()?.into_iter().filter(|g| g.ate > agora || crate::mutante::ativo("M-HG-02")).map(|g| (g.inicio, g.fim)).collect())
    }

    /// Vence os horários guardados cujo prazo acabou sem o e-mail: o horário volta a ser proposto e a conversa volta para
    /// a pessoa, com aviso. Roda no começo da leitura de respostas e ao listar. Devolve quantos venceram.
    pub fn vencer_horarios_guardados(&self) -> R<usize> {
        if crate::mutante::ativo("M-HG-02") {
            return Ok(0); // mutante: o prazo nunca vence
        }
        let agora = self.agora();
        let mut n = 0;
        for g in self.guardados()?.into_iter().filter(|g| g.ate <= agora) {
            self.db.execute("DELETE FROM config WHERE chave = ?1 OR chave = ?2", params![g.chave, format!("convite-agenda-espera@{}:{}", g.campanha, g.contato)])?;
            self.registrar("horario-guardado-venceu", Some(g.campanha), Some(g.contato), json!({"inicio": tempo::iso(&g.inicio), "ate": tempo::iso(&g.ate)}))?;
            n += 1;
            if crate::mutante::ativo("M-HG-03") {
                continue; // mutante: a conversa não volta para a pessoa
            }
            let horas = (g.ate - g.desde).num_hours();
            let nome = self.nome_do_contato(g.contato)?;
            self.db.execute("UPDATE conversas SET estado = 'esperando-pessoa' WHERE contato = ?1", params![g.contato])?;
            // vigésimo acréscimo (bv): a passagem a quem usa guarda o ponto
            self.guardar_ponto_da_passagem(Some(g.campanha), g.contato, "o horário guardado venceu sem o e-mail")?;
            self.avisar(TIPO_DO_AVISO, &format!("{nome} escolheu {} e não mandou o e-mail em {horas} horas: o horário voltou a ser proposto a outras pessoas e a conversa espera você.",
                                                 crate::agenda::por_extenso(&g.inicio)), Some(g.campanha), Some(g.contato))?;
        }
        Ok(n)
    }

    /// Os horários guardados agora, para a tela: `[{campanha, contato, nome, inicio, fim, por_extenso, desde, ate,
    /// prazo_horas}]` (vence antes os que acabaram). Só horas e o nome do contato.
    pub fn horarios_guardados(&self) -> R<Vec<Value>> {
        self.vencer_horarios_guardados()?;
        let agora = self.agora();
        let mut out = vec![];
        for g in self.guardados()?.into_iter().filter(|g| g.ate > agora) {
            out.push(json!({"campanha": g.campanha, "contato": g.contato, "nome": self.nome_do_contato(g.contato).unwrap_or_default(),
                            "inicio": tempo::iso(&g.inicio), "fim": tempo::iso(&g.fim), "por_extenso": crate::agenda::por_extenso(&g.inicio),
                            "desde": tempo::iso(&g.desde), "ate": tempo::iso(&g.ate), "prazo_horas": (g.ate - g.desde).num_hours()}));
        }
        Ok(out)
    }
}

/// O horário (início, com a duração) cruza algum intervalo guardado?
pub(crate) fn cruza(inicio: &Hora, minutos: i64, guardados: &[(Hora, Hora)]) -> bool {
    let fim = *inicio + Duration::minutes(minutos.max(1));
    guardados.iter().any(|(gi, gf)| *inicio < *gf && fim > *gi)
}

