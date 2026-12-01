//! Leituras para a tela (junção 4): as dez leituras que a tela fazia direto no banco, agora pelo motor. Só
//! leem; cada uma devolve as mesmas chaves que a tela já usava, para a troca ser direta.

use crate::motor::Motor;
use crate::R;
use rusqlite::types::Value as Valor;
use rusqlite::ToSql;
use serde_json::{json, Value};

impl Motor {
    /// Cada linha da consulta vira um objeto com as chaves dadas, na ordem das colunas.
    fn linhas(&self, sql: &str, p: &[&dyn ToSql], chaves: &[&str]) -> R<Vec<Value>> {
        let mut st = self.db.prepare(sql)?;
        let v = st
            .query_map(p, |r| {
                let mut o = serde_json::Map::new();
                for (k, c) in chaves.iter().enumerate() {
                    let j = match r.get::<_, Valor>(k)? {
                        Valor::Null | Valor::Blob(_) => Value::Null,
                        Valor::Integer(x) => json!(x),
                        Valor::Real(x) => json!(x),
                        Valor::Text(t) => json!(t),
                    };
                    o.insert(c.to_string(), j);
                }
                Ok(Value::Object(o))
            })?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(v)
    }

    /// O que voltou para a pessoa na fila e não sai sem ela: o que a IA passou ao humano, a ação que voltou com
    /// motivo (sem nome guardado, operação ainda não disponível, nota longa) e o texto da IA barrado. O texto fixo
    /// barrado da pessoa fica em `textos_barrados`. Saída: `[{acao, tipo, estado, motivo, texto, nome, campanha_nome, anexo}]`.
    pub fn com_a_pessoa(&self) -> R<Vec<Value>> {
        let barrada_da_ia = if crate::mutante::ativo("M-J21") { "0" } else { "(a.estado = 'barrada' AND a.origem <> 'pessoa')" };
        self.linhas(
            &format!(
                "SELECT a.id, a.tipo, a.estado, a.erro, a.texto, c.nome, k.nome, a.anexo FROM acoes a JOIN contatos c ON c.id = a.contato
                 LEFT JOIN campanhas k ON k.id = a.campanha WHERE a.estado = 'humano' OR {barrada_da_ia} ORDER BY a.id"
            ),
            &[],
            &["acao", "tipo", "estado", "motivo", "texto", "nome", "campanha_nome", "anexo"],
        )
    }

    /// Os anexos disponíveis, em ordem de nome. Saída: `[{nome, tipo, tamanho}]` (tamanho em bytes).
    pub fn listar_anexos(&self) -> R<Vec<Value>> {
        self.linhas("SELECT nome, tipo, tamanho FROM anexos ORDER BY nome", &[], &["nome", "tipo", "tamanho"])
    }

    /// Busca de contatos pelo nome, pelo cargo do topo ou pelo endereço (até 8). Saída: `[{id, nome, titulo, chave}]`.
    pub fn buscar_contatos(&self, texto: &str) -> R<Vec<Value>> {
        let t = format!("%{}%", texto.trim());
        self.linhas(
            "SELECT id, nome, titulo, chave FROM contatos WHERE nome LIKE ?1 OR titulo LIKE ?1 OR chave LIKE ?1 ORDER BY nome LIMIT 8",
            &[&t],
            &["id", "nome", "titulo", "chave"],
        )
    }

    /// Busca de campanhas pelo nome (até 8). Saída: `[{id, nome, ligada}]` (`ligada` 0 ou 1).
    pub fn buscar_campanhas(&self, texto: &str) -> R<Vec<Value>> {
        let t = format!("%{}%", texto.trim());
        self.linhas("SELECT id, nome, ligada FROM campanhas WHERE nome LIKE ?1 ORDER BY nome LIMIT 8", &[&t], &["id", "nome", "ligada"])
    }

    /// Busca de conversas (fora as de mensagem paga) pelo nome da pessoa ou pelo texto de uma mensagem (até 8).
    /// Saída: `[{conversa, nome, trecho}]`; `trecho` é a mensagem mais recente que tem o texto, ou nulo.
    pub fn buscar_conversas(&self, texto: &str) -> R<Vec<Value>> {
        let t = format!("%{}%", texto.trim());
        let nas_mensagens = if crate::mutante::ativo("M-J22") { "" } else { " OR EXISTS (SELECT 1 FROM mensagens WHERE conversa = v.id AND texto LIKE ?1)" };
        self.linhas(
            &format!(
                "SELECT v.id, COALESCE(c.nome, v.nome), (SELECT texto FROM mensagens WHERE conversa = v.id AND texto LIKE ?1 ORDER BY {o} DESC, rowid DESC LIMIT 1)
                 FROM conversas v LEFT JOIN contatos c ON c.id = v.contato WHERE v.patrocinada = 0 AND (COALESCE(c.nome, v.nome) LIKE ?1{nas_mensagens}) LIMIT 8",
                o = crate::banco::ordem_da_conversa()
            ),
            &[&t],
            &["conversa", "nome", "trecho"],
        )
    }

    /// As campanhas de um contato, com a etapa e o estado dele em cada uma. Saída: `[{id, nome, etapa, estado}]`.
    pub fn campanhas_do_contato(&self, contato: i64) -> R<Vec<Value>> {
        self.linhas(
            "SELECT k.id, k.nome, m.etapa, m.estado FROM membros m JOIN campanhas k ON k.id = m.campanha WHERE m.contato = ?1 ORDER BY k.id",
            &[&contato],
            &["id", "nome", "etapa", "estado"],
        )
    }

    /// As conversas (fora as de mensagem paga) com a última mensagem, da mais recente para a mais antiga. Saída:
    /// `[{conversa, contato, nome, estado, patrocinada, campanha, trecho, hora_item, ultima, hora, autor}]`: `trecho` e
    /// `hora_item` são os da lista do LinkedIn; `ultima`, `hora` e `autor`, os da última mensagem guardada.
    pub fn conversas_com_ultima(&self) -> R<Vec<Value>> {
        // ordem prospeccao-desenho-telas-nomes-e-textos@2, passo 1: a mais recente primeiro pela hora da última mensagem
        // de cada conversa, lida como hora (a do LinkedIn vem às vezes como texto, «ontem», «Segunda 10:30», que em ordem
        // de letras passava à frente das horas de verdade); sem hora legível, a posição da última mensagem na sequência
        // em que o sistema as viu. Mutante M-DT-01: o código de antes, pela hora em texto.
        let ordem = if crate::mutante::ativo("M-J23") {
            "v.id"
        } else if crate::mutante::ativo("M-DT-01") {
            "COALESCE((SELECT MAX(hora) FROM mensagens WHERE conversa = v.id), v.ultima_hora) DESC"
        } else {
            "v.id"
        };
        let mut v = self.linhas(
            &format!(
                "SELECT v.id, v.contato, COALESCE(c.nome, v.nome), v.estado, v.patrocinada, v.campanha, v.ultimo_trecho, v.ultima_hora,
                 (SELECT texto FROM mensagens WHERE conversa = v.id ORDER BY {o} DESC, rowid DESC LIMIT 1),
                 (SELECT hora FROM mensagens WHERE conversa = v.id ORDER BY {o} DESC, rowid DESC LIMIT 1),
                 (SELECT autor FROM mensagens WHERE conversa = v.id ORDER BY {o} DESC, rowid DESC LIMIT 1),
                 (SELECT group_concat(hora || char(30) || COALESCE(vista_em, ''), char(31)) FROM mensagens WHERE conversa = v.id),
                 (SELECT MAX({o}) FROM mensagens WHERE conversa = v.id)
                 FROM conversas v LEFT JOIN contatos c ON c.id = v.contato WHERE v.patrocinada = 0
                 ORDER BY {ordem}",
                o = crate::banco::ordem_da_conversa()
            ),
            &[],
            &["conversa", "contato", "nome", "estado", "patrocinada", "campanha", "trecho", "hora_item", "ultima", "hora", "autor", "_horas", "_posicao"],
        )?;
        if !crate::mutante::ativo("M-J23") && !crate::mutante::ativo("M-DT-01") {
            v.sort_by(|a, b| chave_da_conversa(b).partial_cmp(&chave_da_conversa(a)).unwrap_or(std::cmp::Ordering::Equal));
        }
        for c in v.iter_mut() {
            if let Some(o) = c.as_object_mut() {
                o.remove("_horas");
                o.remove("_posicao");
            }
        }
        Ok(v)
    }

    /// As mensagens de uma conversa, em ordem, com quem editou (D54). Saída:
    /// `[{urn, autor, texto, anexo, hora, origem, editada_por}]`.
    pub fn mensagens_com_quem_editou(&self, conversa: &str) -> R<Vec<Value>> {
        let editou = if crate::mutante::ativo("M-J24") { "NULL" } else { "editada_por" };
        self.linhas(
            &format!("SELECT urn, autor, texto, anexo, hora, origem, {editou} FROM mensagens WHERE conversa = ?1 ORDER BY {}, rowid", crate::banco::ordem_da_conversa()),
            &[&conversa],
            &["urn", "autor", "texto", "anexo", "hora", "origem", "editada_por"],
        )
    }

    /// O que saiu (ações feitas), da mais recente para a mais antiga (até 300). Saída:
    /// `[{acao, tipo, hora, nome, chave, origem, editada_por, campanha_nome, texto, conta, anexo}]`.
    pub fn o_que_saiu(&self) -> R<Vec<Value>> {
        let so_feitas = if crate::mutante::ativo("M-J25") { "a.estado <> 'descartada'" } else { "a.estado = 'feita'" };
        self.linhas(
            &format!(
                "SELECT a.id, a.tipo, a.feita_em, c.nome, c.chave, a.origem, a.editada_por, k.nome, a.texto, a.conta, a.anexo
                 FROM acoes a JOIN contatos c ON c.id = a.contato LEFT JOIN campanhas k ON k.id = a.campanha
                 WHERE {so_feitas} ORDER BY a.feita_em DESC, a.id DESC LIMIT 300"
            ),
            &[],
            &["acao", "tipo", "hora", "nome", "chave", "origem", "editada_por", "campanha_nome", "texto", "conta", "anexo"],
        )
    }

    /// Os acontecimentos do registro, do mais recente para o mais antigo (até 300). Saída:
    /// `[{seq, hora, tipo, campanha_nome, contato_nome, detalhe}]` (`detalhe` é o texto em JSON gravado).
    pub fn acontecimentos(&self) -> R<Vec<Value>> {
        self.acontecimentos_ate(300)
    }

    /// Quantos acontecimentos o registro tem, ao todo.
    pub fn total_de_acontecimentos(&self) -> R<i64> {
        Ok(self.db.query_row("SELECT COUNT(*) FROM registro", [], |r| r.get(0))?)
    }

    /// Os acontecimentos mais novos, até `n` (junção 10, passo 10; C26-17): o Registro mostra quantos a pessoa escolheu
    /// (de 10 a 10000), e não um número fixo do programa. O registro inteiro continua no banco.
    pub fn acontecimentos_ate(&self, n: i64) -> R<Vec<Value>> {
        let n = if crate::mutante::ativo("M-J10-12") { 300 } else { n.clamp(1, 10000) };
        self.linhas(
            "SELECT r.seq, r.hora, r.tipo, k.nome, c.nome, r.detalhe FROM registro r LEFT JOIN campanhas k ON k.id = r.campanha
             LEFT JOIN contatos c ON c.id = r.contato ORDER BY r.seq DESC LIMIT ?1",
            &[&n],
            &["seq", "hora", "tipo", "campanha_nome", "contato_nome", "detalhe"],
        )
    }
}

/// A chave da ordem da lista de conversas (ordem prospeccao-desenho-telas-nomes-e-textos@2, passo 1): primeiro a hora de
/// verdade da mensagem mais nova que tem hora legível (`tempo::ler`), em segundos; depois a posição da última mensagem
/// na sequência em que o sistema as viu. Conversa sem nenhuma hora legível fica depois das que têm, pela posição.
// ordem prospeccao-desenho-cortes-e-funcao@1, passo 6: cada mensagem conta pelo momento real (a hora do sistema, ou a hora
// em texto do LinkedIn lida pela data em que o sistema a viu) e, quando o texto não deixa saber, pelo momento em que o
// sistema a viu; assim toda resposta lida sobe a conversa. Sem nenhum dos dois, a posição na sequência.
fn momento_da_mensagem(par: &str) -> Option<i64> {
    let (hora, vista) = par.split_once('\u{1e}').unwrap_or((par, ""));
    let vista = crate::tempo::ler(vista).ok();
    match vista {
        Some(v) => Some(crate::tempo::ler_do_linkedin(hora, &v).unwrap_or(v).timestamp()),
        None => crate::tempo::ler(hora).ok().map(|h| h.timestamp()),
    }
}

fn chave_da_conversa(c: &Value) -> (i64, i64, f64) {
    let horas = c["_horas"].as_str().unwrap_or("");
    let mais_nova = horas.split('\u{1f}').filter_map(momento_da_mensagem).max();
    let ultima_do_item = c["hora_item"].as_str().and_then(|h| crate::tempo::ler(h).ok()).map(|h| h.timestamp());
    let hora = mais_nova.into_iter().chain(ultima_do_item).max();
    let posicao = c["_posicao"].as_f64().unwrap_or(0.0);
    (hora.is_some() as i64, hora.unwrap_or(0), posicao)
}
