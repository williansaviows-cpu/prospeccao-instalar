//! Contatos: importar da busca aberta, de planilha e de endereços colados, sem duplicar o mesmo perfil
//! escrito de formas diferentes (item 19); lista opcional de quem nunca contatar (D21, D31).

use crate::acesso::{chave_do_perfil, Perfil};
use crate::erro::{erro, Erro, R};
use crate::motor::{Chamador, Motor};
use crate::tempo;
use rusqlite::{params, OptionalExtension};
use serde_json::{json, Value};

#[derive(Debug, Default)]
pub struct Importacao {
    pub novos: usize,
    pub ja_existiam: usize,
    pub ignorados: Vec<String>,
    /// Importação para uma campanha: quem entrou nela.
    pub incluidos: Vec<String>,
    /// Importação para uma campanha: quem ficou de fora por estar ativo noutra, e em qual (D57).
    pub de_fora: Vec<(String, String)>,
    /// Junção 9, passo 3: cada linha que ficou de lado, com o número da linha (na planilha; nos colados, a posição) e o
    /// motivo em frase simples.
    pub de_lado: Vec<(usize, String, String)>,
    chaves: Vec<String>,
}

/// Os pedaços de um texto colado: os itens de `itens_colados`, sem o número da linha.
pub fn pedacos_colados(texto: &str) -> Vec<String> {
    itens_colados(texto).into_iter().map(|(_, t)| t).collect()
}

/// Tem jeito de endereço (da web, de perfil ou do Sales Navigator)?
fn jeito_de_endereco(p: &str) -> bool {
    p.contains("://") || p.contains("/in/") || p.contains("/sales/") || p.to_lowercase().starts_with("www.") || p.to_lowercase().starts_with("linkedin.com/")
}

/// Os itens de um texto colado, cada um com o número da linha de onde veio (junção 10, passo 1; nota do gerente à D89
/// (p)): cada linha é um item. Numa linha com endereços, cada endereço é um item (separados por espaço, ponto e vírgula
/// ou vírgula; a vírgula de dentro do endereço do Sales Navigator fica), e o resto da linha que não é endereço fica de
/// lado como um item só; a linha sem endereço nenhum fica de lado inteira, como um item só.
pub fn itens_colados(texto: &str) -> Vec<(usize, String)> {
    let mut v = vec![];
    for (n, linha) in texto.lines().enumerate() {
        let linha = linha.trim();
        if linha.is_empty() {
            continue;
        }
        let partes: Vec<&str> = linha.split(|c: char| c.is_whitespace() || c == ';').filter(|s| !s.is_empty()).collect();
        if crate::mutante::ativo("M-J10-02") {
            // o defeito de antes: cada palavra um item
            for p in partes {
                if jeito_de_endereco(p) { v.push((n + 1, p.trim_end_matches(',').to_string())); } else { v.extend(p.split(',').filter(|s| !s.is_empty()).map(|x| (n + 1, x.to_string()))); }
            }
            continue;
        }
        if !partes.iter().any(|p| jeito_de_endereco(p)) {
            v.push((n + 1, linha.to_string()));
            continue;
        }
        let mut resto: Vec<String> = vec![];
        for p in partes {
            if jeito_de_endereco(p) {
                v.push((n + 1, p.trim_end_matches(',').to_string()));
            } else {
                for x in p.split(',').filter(|s| !s.is_empty()) {
                    resto.push(x.to_string());
                }
            }
        }
        if !resto.is_empty() {
            v.push((n + 1, resto.join(" ")));
        }
    }
    v
}

/// O endereço de perfil na forma certa (junção 9, passos 7 e 8; nota do gerente à D89 (h)): um endereço da web do
/// LinkedIn (o domínio linkedin.com, com «www.» ou o do país) com «/in/» e o pedaço do perfil; ou do LinkedIn de mentira
/// dos ensaios (domínio «.test», que não existe na internet). Devolve a chave do perfil, ou `None`.
pub fn endereco_de_perfil(endereco: &str) -> Option<String> {
    let t = endereco.trim();
    if crate::mutante::ativo("M-J9-07") {
        return chave_do_perfil(t);
    }
    let sem = t.strip_prefix("https://").or_else(|| t.strip_prefix("http://")).unwrap_or(t);
    let host = sem.split('/').next().unwrap_or("").to_lowercase();
    let do_linkedin = host == "linkedin.com" || host.ends_with(".linkedin.com") || host == "linkedin-de-mentira.test" || host.ends_with(".linkedin-de-mentira.test");
    if !do_linkedin || !sem[host.len()..].starts_with("/in/") {
        return None;
    }
    chave_do_perfil(t)
}

/// A frase de recusa do endereço fora da forma certa, para a tela.
pub const RECUSA_ENDERECO_DE_PERFIL: &str = "Isto não é um endereço de perfil do LinkedIn. Cole o endereço da página da pessoa, como https://www.linkedin.com/in/nome-da-pessoa.";

/// Por que uma linha ficou de lado numa importação, em frase simples.
pub fn motivo_de_lado(texto: &str) -> String {
    let t = texto.to_lowercase();
    if t.contains("/sales/lead/") || t.contains("/sales/people/") {
        "é um endereço do Sales Navigator: traga a pessoa pela busca, que lê o perfil dela".into()
    } else if t.trim().is_empty() {
        "está vazia".into()
    } else {
        "não é endereço de perfil do LinkedIn (o endereço tem /in/, como https://www.linkedin.com/in/nome)".into()
    }
}

/// O endereço do perfil numa forma só (junção 9, passo 3; achado E28): com «https://» na frente e, no LinkedIn, com
/// «www.»; o resto fica como veio. Assim «linkedin.com/in/x» e «https://www.linkedin.com/in/x» se guardam iguais.
pub fn forma_unica_do_endereco(endereco: &str) -> String {
    let t = endereco.trim();
    if crate::mutante::ativo("M-J9-03b") {
        return t.to_string();
    }
    let mut u = if let Some(r) = t.strip_prefix("http://") { format!("https://{r}") } else if t.contains("://") { t.to_string() } else { format!("https://{t}") };
    for de in ["https://linkedin.com/", "https://LinkedIn.com/"] {
        if let Some(r) = u.strip_prefix(de) {
            u = format!("https://www.linkedin.com/{r}");
        }
    }
    u
}

/// A conferência de um campo do contato editado à mão: o e-mail na forma certa e o tamanho de cada texto.
fn conferir_campo_do_contato(k: &str, v: &str) -> R<()> {
    if k == "email" && !v.is_empty() {
        let ok = !v.contains(char::is_whitespace) && v.split_once('@').map(|(a, d)| !a.is_empty() && d.contains('.') && !d.starts_with('.') && !d.ends_with('.')).unwrap_or(false);
        if !ok {
            return erro("Escreva o e-mail completo, como nome@empresa.com.");
        }
    }
    if k == "nome" && v.chars().count() > 200 || v.chars().count() > 300 {
        return erro("Texto comprido demais para este campo.");
    }
    Ok(())
}

impl Importacao {
    pub fn json(&self) -> Value {
        let fora: Vec<Value> = self.de_fora.iter().map(|(c, k)| json!({"contato": c, "ja_esta_em": k})).collect();
        let lado: Vec<Value> = self.de_lado.iter().map(|(n, t, m)| json!({"linha": n, "texto": t, "motivo": m})).collect();
        json!({"novos": self.novos, "ja_existiam": self.ja_existiam, "ignorados": self.ignorados,
               "incluidos": self.incluidos, "ficaram_de_fora": fora, "de_lado": lado})
    }
}

impl Motor {
    /// Acrescenta um contato pelo endereço do perfil. Devolve verdadeiro se é novo.
    pub fn acrescentar_contato(&self, endereco: &str, nome: &str, titulo: &str, origem: &str) -> R<Option<bool>> {
        let Some(chave) = chave_do_perfil(endereco) else { return Ok(None) };
        let existe: Option<i64> = self.db.query_row("SELECT id FROM contatos WHERE chave = ?1", params![chave], |r| r.get(0)).optional()?;
        if existe.is_some() && !crate::mutante::ativo("M-C19-04a") {
            if !nome.is_empty() {
                self.db.execute("UPDATE contatos SET nome = ?1 WHERE chave = ?2 AND nome = ''", params![nome, chave])?;
            }
            return Ok(Some(false));
        }
        let chave_gravada = if crate::mutante::ativo("M-C19-04a") && existe.is_some() { format!("{chave}#{}", self.agora().timestamp_nanos_opt().unwrap_or(0)) } else { chave.clone() };
        self.db.execute(
            "INSERT INTO contatos (chave, nome, perfil_url, titulo, origem, criado_em) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![chave_gravada, nome, forma_unica_do_endereco(endereco), titulo, origem, tempo::iso(&self.agora())],
        )?;
        Ok(Some(true))
    }

    fn somar(&self, imp: &mut Importacao, endereco: &str, nome: &str, titulo: &str, origem: &str) -> R<()> {
        match self.acrescentar_contato(endereco, nome, titulo, origem)? {
            Some(true) => imp.novos += 1,
            Some(false) => imp.ja_existiam += 1,
            None => {
                imp.ignorados.push(endereco.to_string());
                let n = imp.novos + imp.ja_existiam + imp.de_lado.len() + 1;
                if !crate::mutante::ativo("M-J9-03") {
                    imp.de_lado.push((n, endereco.to_string(), motivo_de_lado(endereco)));
                }
            }
        }
        if let Some(k) = chave_do_perfil(endereco) {
            imp.chaves.push(k);
        }
        Ok(())
    }

    /// Importa a planilha para uma campanha: cada contato entra nela, salvo quem está ativo noutra
    /// campanha, que fica de fora e é dito na importação, com a campanha em que já está (D57).
    pub fn importar_planilha_para(&self, texto: &str, campanha: i64) -> R<Importacao> {
        let mut imp = self.importar_planilha(texto)?;
        for chave in imp.chaves.clone() {
            let id: i64 = self.db.query_row("SELECT id FROM contatos WHERE chave = ?1", params![chave], |r| r.get(0))?;
            let nome = self.nome_do_contato(id)?;
            let rotulo = if nome.is_empty() { chave.clone() } else { nome };
            if self.incluir_na_campanha(campanha, id)? {
                imp.incluidos.push(rotulo);
            } else if let Some(outra) = self.em_outra_campanha(campanha, id)? {
                if !crate::mutante::ativo("M-C19-09b") {
                    imp.de_fora.push((rotulo, if crate::mutante::ativo("M-C19-09c") { String::new() } else { outra }));
                }
            }
        }
        self.registrar("importacao", Some(campanha), None, json!({"para_campanha": campanha, "resultado": imp.json()}))?;
        Ok(imp)
    }

    /// Importa da busca de pessoas aberta na aba do Chrome (pelo acesso ligado), com cargo, empresa e local
    /// quando o acesso os lê (`ler_pessoas_abertas`).
    pub fn importar_busca(&self) -> R<Importacao> {
        if crate::mutante::ativo("M-J10-15") {
            return erro("(mutante) a importação só pela busca do Sales Navigator");
        }
        let lidos = self.acesso.ler_pessoas_abertas().map_err(|f| Erro(format!("busca aberta: {f:?}")))?;
        let mut imp = Importacao::default();
        for r in lidos {
            self.somar(&mut imp, &r.perfil_url, &r.nome, &r.cargo, "busca")?;
            self.guardar_campos(&r)?;
        }
        self.registrar("importacao", None, None, json!({"de": "busca", "resultado": imp.json()}))?;
        Ok(imp)
    }

    /// A importação da busca aberta com o tipo da falha (junção 4), para a tela dizer o que fazer sem ler o texto.
    /// Deu certo: `{feito: true, lidas, novos, ja_existiam, ...}` (o resultado da importação). Não deu: nada foi
    /// trazido e `{feito: false, falha: <tipo_da_falha>, motivo, lidas?, total?}`; na busca escondida, `lidas` e
    /// `total` são os números que a extensão disse («2 de 25 itens preenchidos»), quando ela os disse.
    pub fn importar_busca_com_tipo(&self) -> R<serde_json::Value> {
        let lidos = match self.acesso.ler_pessoas_abertas() {
            Ok(l) => l,
            Err(f) => return self.falha_da_busca(&f, None),
        };
        let n = lidos.len();
        let imp = self.importar_pessoas(&lidos, "busca")?;
        let mut r = imp.json();
        r["feito"] = json!(true);
        r["lidas"] = json!(n);
        Ok(r)
    }

    /// A falha da leitura da busca como a tela a lê: `{feito: false, falha: <tipo_da_falha>, motivo, lidas?, total?}`
    /// (nada foi trazido), registrada.
    fn falha_da_busca(&self, f: &crate::acesso::Falha, campanha: Option<i64>) -> R<serde_json::Value> {
        let motivo = match f {
            crate::acesso::Falha::Recusa(t) | crate::acesso::Falha::Rede(t) | crate::acesso::Falha::NaoCarregou(t) | crate::acesso::Falha::NaoAchei(t)
            | crate::acesso::Falha::RetiradoHaPouco(t) => t.clone(),
            outra => format!("{outra:?}"),
        };
        let mut r = json!({"feito": false, "falha": crate::acesso::tipo_da_falha(f), "motivo": motivo});
        if let Some((lidas, total)) = quantos_de(&motivo) {
            r["lidas"] = json!(lidas);
            r["total"] = json!(total);
        }
        if let Some(c) = campanha {
            r["campanha"] = json!(c);
        }
        self.registrar("importacao", campanha, None, json!({"de": "busca", "falha": r["falha"]}))?;
        Ok(r)
    }

    /// A importação da busca aberta para dentro de uma campanha, dizendo quem foi lido, quem entrou e quem ficou sem
    /// entrar e por quê (acabamento da agenda; pedido da tela, que hoje lê pelo acesso e importa por
    /// `importar_pessoas`). Deu certo: `{feito: true, lidas, lidos: [{nome, perfil}], entraram: [{nome, perfil}],
    /// ficaram_sem_entrar: [{nome, perfil, motivo}], novos, ja_existiam}`. Não deu: o mesmo de
    /// `importar_busca_com_tipo` (`{feito: false, falha, motivo, lidas?, total?}`), e ninguém entra.
    pub fn importar_busca_para(&self, campanha: i64) -> R<serde_json::Value> {
        let existe: Option<i64> = self.db.query_row("SELECT id FROM campanhas WHERE id = ?1", params![campanha], |r| r.get(0)).optional()?;
        if existe.is_none() {
            return erro(format!("não há campanha {campanha}"));
        }
        let lidos = match self.acesso.ler_pessoas_abertas() {
            Ok(l) => l,
            Err(f) => return self.falha_da_busca(&f, Some(campanha)), // nada foi trazido, ninguém entrou
        };
        let imp = self.importar_pessoas(&lidos, "busca")?;
        let (mut lidos_v, mut entraram, mut fora) = (vec![], vec![], vec![]);
        for p in &lidos {
            let item = json!({"nome": p.nome, "perfil": p.perfil_url});
            lidos_v.push(item.clone());
            let motivo = match chave_do_perfil(&p.perfil_url) {
                None => Some("o endereço do perfil não foi reconhecido".to_string()),
                Some(chave) => {
                    let id: i64 = self.db.query_row("SELECT id FROM contatos WHERE chave = ?1", params![chave], |r| r.get(0))?;
                    if crate::mutante::ativo("M-AA-I2") || self.incluir_na_campanha(campanha, id)? {
                        None
                    } else if let Some(m) = self.motivo_do_contato_de_teste(campanha, id)? {
                        Some(m)
                    } else if let Some(outra) = self.em_outra_campanha(campanha, id)? {
                        Some(format!("já está ativo na campanha «{outra}»"))
                    } else {
                        Some("já estava nesta campanha".to_string())
                    }
                }
            };
            match motivo {
                None => entraram.push(item),
                Some(m) if !crate::mutante::ativo("M-AA-I1") => fora.push(json!({"nome": p.nome, "perfil": p.perfil_url, "motivo": m})),
                Some(_) => {} // mutante: quem ficou sem entrar some da devolução
            }
        }
        let r = json!({"feito": true, "campanha": campanha, "lidas": lidos.len(), "lidos": lidos_v, "entraram": entraram, "ficaram_sem_entrar": fora,
                       "novos": imp.novos, "ja_existiam": imp.ja_existiam});
        self.registrar("importacao", Some(campanha), None, json!({"de": "busca", "para_campanha": campanha, "lidas": lidos.len(),
                                                                   "entraram": r["entraram"].as_array().map(|v| v.len()), "ficaram_sem_entrar": r["ficaram_sem_entrar"].as_array().map(|v| v.len())}))?;
        Ok(r)
    }

    /// Importa de uma planilha (CSV, separada por vírgula ou ponto e vírgula). A coluna do endereço é a
    /// que tem endereços de perfil; a do nome, se houver, a que se chama «nome». A primeira linha só é
    /// cabeçalho quando não tem endereço de perfil.
    pub fn importar_planilha(&self, texto: &str) -> R<Importacao> {
        let linhas: Vec<Vec<String>> = texto
            .lines()
            .filter(|l| !l.trim().is_empty())
            .map(|l| {
                let sep = if l.contains(';') && !l.contains(',') { ';' } else { ',' };
                l.split(sep).map(|c| c.trim().trim_matches('"').to_string()).collect()
            })
            .collect();
        if linhas.is_empty() {
            return erro("planilha vazia");
        }
        let tem_endereco = |l: &Vec<String>| l.iter().any(|c| chave_do_perfil(c).is_some());
        let cabecalho = if tem_endereco(&linhas[0]) && !crate::mutante::ativo("M-C19-02") { None } else { Some(linhas[0].clone()) };
        let col_nome = cabecalho.as_ref().and_then(|c| c.iter().position(|x| x.to_lowercase() == "nome"));
        let mut imp = Importacao::default();
        let pula = if cabecalho.is_some() { 1 } else { 0 };
        for (i, l) in linhas.iter().enumerate().skip(pula) {
            let Some(end) = l.iter().find(|c| chave_do_perfil(c).is_some()) else {
                imp.ignorados.push(l.join(","));
                if !crate::mutante::ativo("M-J9-03") {
                    imp.de_lado.push((i + 1, l.join(","), motivo_de_lado(&l.join(","))));
                }
                continue;
            };
            let nome = col_nome.and_then(|i| l.get(i)).cloned().unwrap_or_default();
            self.somar(&mut imp, end, &nome, "", "planilha")?;
        }
        self.registrar("importacao", None, None, json!({"de": "planilha", "resultado": imp.json()}))?;
        Ok(imp)
    }

    /// Importa pessoas com os campos que vierem (nome, endereço do perfil, cargo, empresa e local; item 19,
    /// C26-06), sem duplicar o mesmo perfil. Campo que não veio fica como estava; campo que veio fica guardado.
    pub fn importar_pessoas(&self, pessoas: &[crate::acesso::PessoaLida], origem: &str) -> R<Importacao> {
        let mut imp = Importacao::default();
        for p in pessoas {
            self.somar(&mut imp, &p.perfil_url, &p.nome, &p.cargo, origem)?;
            self.guardar_campos(p)?;
        }
        self.registrar("importacao", None, None, json!({"de": origem, "resultado": imp.json()}))?;
        Ok(imp)
    }

    /// Guarda cargo, empresa e local no contato (colunas e perfil guardado, onde a tela de hoje os lê).
    fn guardar_campos(&self, p: &crate::acesso::PessoaLida) -> R<()> {
        let Some(chave) = chave_do_perfil(&p.perfil_url) else { return Ok(()) };
        let Some((id, pj)) = self
            .db
            .query_row("SELECT id, perfil_json FROM contatos WHERE chave = ?1", params![chave], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, Option<String>>(1)?)))
            .optional()?
        else {
            return Ok(());
        };
        // junção 12, passo 2 (D94 (a)): o grau que a busca mostrou fica guardado (quem é de 1º grau tem o convite pulado)
        if let Some(g) = self.acesso.grau_lido(&p.perfil_url).filter(|_| !crate::mutante::ativo("M-J12-05")) {
            self.db.execute("UPDATE contatos SET grau = ?1 WHERE id = ?2", params![g as i64, id])?;
        }
        let mut v = pj.and_then(|t| serde_json::from_str::<Value>(&t).ok()).unwrap_or_else(|| json!({"nome": p.nome}));
        let dig = self.campos_digitados(id)?;
        for (col, x) in [("cargo", &p.cargo), ("empresa", &p.empresa), ("local", &p.local)] {
            if !x.trim().is_empty() && !dig.contains_key(col) {
                self.db.execute(&format!("UPDATE contatos SET {col} = ?1 WHERE id = ?2"), params![x.trim(), id])?;
                v[col] = json!(x.trim());
            }
        }
        if !p.cargo.trim().is_empty() && !dig.contains_key("cargo") {
            self.db.execute("UPDATE contatos SET titulo = ?1 WHERE id = ?2 AND titulo = ''", params![p.cargo.trim(), id])?;
        }
        self.db.execute("UPDATE contatos SET perfil_json = ?1 WHERE id = ?2", params![v.to_string(), id])?;
        Ok(())
    }

    /// Importa endereços colados (um ou vários, separados por linha, espaço, vírgula ou ponto e vírgula).
    pub fn importar_colados(&self, texto: &str) -> R<Importacao> {
        let mut imp = Importacao::default();
        let itens = itens_colados(texto);
        let itens: Vec<(usize, String)> = if crate::mutante::ativo("M-C19-03") { itens.into_iter().take(1).collect() } else { itens };
        for (linha, p) in itens {
            let antes = imp.de_lado.len();
            self.somar(&mut imp, &p, "", "", "colados")?;
            // o item de lado leva o número da linha de onde veio (o recado e a lista falam em linhas)
            if imp.de_lado.len() > antes && !crate::mutante::ativo("M-J10-02") {
                if let Some(x) = imp.de_lado.last_mut() {
                    x.0 = linha;
                }
            }
        }
        self.registrar("importacao", None, None, json!({"de": "colados", "resultado": imp.json()}))?;
        Ok(imp)
    }

    pub fn listar_contatos(&self) -> R<Vec<Value>> {
        let mut st = self.db.prepare("SELECT id, chave, nome, perfil_url, titulo, origem, perfil_json, cargo, empresa, local, retirado_em, email, editado_json, arquivado_em FROM contatos ORDER BY id")?;
        let mut v = st
            .query_map([], |r| {
                let perfil = r.get::<_, Option<String>>(6)?.and_then(|p| serde_json::from_str::<Value>(&p).ok());
                // junção 3 (o que a tela pediu): cargo, empresa e local (a coluna, ou o perfil guardado), e a data da
                // última retirada de convite
                let campo = |col: Option<String>, k: &str| -> String {
                    col.filter(|x| !x.is_empty()).unwrap_or_else(|| perfil.as_ref().and_then(|p| p.get(k)).and_then(|x| x.as_str()).unwrap_or("").to_string())
                };
                let titulo = r.get::<_, String>(4)?;
                let mut cargo = campo(r.get(7)?, "cargo");
                if cargo.is_empty() {
                    cargo = titulo.clone();
                }
                Ok(json!({"id": r.get::<_, i64>(0)?, "chave": r.get::<_, String>(1)?, "nome": r.get::<_, String>(2)?,
                          "perfil_url": r.get::<_, String>(3)?, "titulo": titulo, "origem": r.get::<_, Option<String>>(5)?,
                          "cargo": cargo, "empresa": campo(r.get(8)?, "empresa"), "local": campo(r.get(9)?, "local"),
                          "retirado_em": r.get::<_, Option<String>>(10)?,
                          "email": r.get::<_, Option<String>>(11)?.unwrap_or_default(),
                          "digitado": r.get::<_, Option<String>>(12)?.and_then(|t| serde_json::from_str::<Value>(&t).ok()).unwrap_or(json!({})),
                          "lido_diferente": perfil.as_ref().and_then(|p| p.get("lido_diferente")).cloned().unwrap_or(json!({})),
                          "arquivado_em": r.get::<_, Option<String>>(13)?, "perfil": perfil}))
            })?
            .collect::<Result<Vec<_>, _>>()?;
        for x in v.iter_mut() {
            let id = x["id"].as_i64().unwrap_or(0);
            x["contatado"] = json!(self.ja_contatado(id)?);
        }
        if crate::mutante::ativo("M-J17") {
            for x in v.iter_mut() {
                for k in ["cargo", "empresa", "local"] {
                    x.as_object_mut().unwrap().remove(k);
                }
            }
        }
        Ok(v)
    }

    /// Os campos que a pessoa digitou à mão neste contato (nome, cargo, empresa, email), com o valor.
    pub fn campos_digitados(&self, contato: i64) -> R<serde_json::Map<String, Value>> {
        let t: Option<String> = self.db.query_row("SELECT editado_json FROM contatos WHERE id = ?1", params![contato], |r| r.get(0)).optional()?.flatten();
        Ok(t.and_then(|x| serde_json::from_str::<Value>(&x).ok()).and_then(|v| v.as_object().cloned()).unwrap_or_default())
    }

    /// O contato editado à mão (junção 9, passo 5; nota do gerente à D89 (e)): nome, cargo, empresa e e-mail. O que a
    /// pessoa digitou fica marcado: a leitura do perfil e a importação não o trocam caladas (a tela mostra o que o
    /// perfil diz, quando difere). Campo vazio volta a ser o que o perfil disser.
    pub fn editar_contato(&self, contato: i64, campos: &Value) -> R<()> {
        let existe: Option<i64> = self.db.query_row("SELECT id FROM contatos WHERE id = ?1", params![contato], |r| r.get(0)).optional()?;
        if existe.is_none() {
            return erro("Esse contato não existe mais.");
        }
        // junção 10, passo 1 (nota do gerente à D89 (n); achado E33): tudo ou nada, como a campanha. Todos os campos se
        // conferem antes de qualquer um se gravar; com um recusado, nenhum muda.
        if crate::mutante::ativo("M-J10-01") {
            return self.gravar_contato_editado(contato, campos);
        }
        for k in ["nome", "cargo", "empresa", "email"] {
            if let Some(v) = campos.get(k).and_then(|x| x.as_str()) {
                conferir_campo_do_contato(k, v.trim())?;
            }
        }
        self.tudo_ou_nada(|m| m.gravar_contato_editado(contato, campos))
    }

    fn gravar_contato_editado(&self, contato: i64, campos: &Value) -> R<()> {
        let mut dig = self.campos_digitados(contato)?;
        for k in ["nome", "cargo", "empresa", "email"] {
            let Some(v) = campos.get(k).and_then(|x| x.as_str()) else { continue };
            let v = v.trim();
            conferir_campo_do_contato(k, v)?;
            let col = k;
            self.db.execute(&format!("UPDATE contatos SET {col} = ?1 WHERE id = ?2"), params![v, contato])?;
            if k == "cargo" {
                self.db.execute("UPDATE contatos SET titulo = ?1 WHERE id = ?2", params![v, contato])?;
            }
            if v.is_empty() {
                dig.remove(k);
            } else {
                dig.insert(k.to_string(), json!(v));
            }
        }
        self.db.execute("UPDATE contatos SET editado_json = ?1 WHERE id = ?2", params![Value::Object(dig.clone()).to_string(), contato])?;
        // o perfil guardado (o que vai à IA) passa a dizer o que a pessoa digitou
        let mut pj = self.perfil_guardado(contato)?;
        for (k, v) in &dig {
            if k != "email" {
                pj[k.as_str()] = v.clone();
            }
        }
        self.db.execute("UPDATE contatos SET perfil_json = ?1 WHERE id = ?2", params![pj.to_string(), contato])?;
        self.registrar("contato-editado", None, Some(contato), json!({"campos": dig.keys().collect::<Vec<_>>()}))
    }

    /// Já houve contato com esta pessoa? (uma ação feita, um convite, uma resposta ou uma conversa guardada)
    pub fn ja_contatado(&self, contato: i64) -> R<bool> {
        let n: i64 = self.db.query_row(
            "SELECT (SELECT COUNT(*) FROM acoes WHERE contato = ?1 AND (estado = 'feita' OR feita_em IS NOT NULL))
                  + (SELECT COUNT(*) FROM membros WHERE contato = ?1 AND (convite_em IS NOT NULL OR respondeu_em IS NOT NULL OR aceite_em IS NOT NULL))
                  + (SELECT COUNT(*) FROM contatos WHERE id = ?1 AND conversa_id IS NOT NULL AND conversa_id != '')",
            params![contato],
            |r| r.get(0),
        )?;
        Ok(n > 0)
    }

    /// Apaga um contato que nunca foi contatado (junção 9, passo 5): ele sai de Contatos e das campanhas, e o que
    /// esperava na fila para ele sai junto. O já contatado não se apaga: arquiva-se. O registro fica como estava.
    pub fn apagar_contato(&self, contato: i64) -> R<()> {
        if self.ja_contatado(contato)? && !crate::mutante::ativo("M-J9-05") {
            return erro("Essa pessoa já foi contatada: ela não se apaga, para o histórico não perder quem recebeu o quê. Use «Arquivar».");
        }
        let chave: Option<String> = self.db.query_row("SELECT chave FROM contatos WHERE id = ?1", params![contato], |r| r.get(0)).optional()?;
        let Some(chave) = chave else { return erro("Esse contato não existe mais.") };
        // D116, décimo sétimo acréscimo (bm): o que voltou para quem usa sai junto, e os avisos dele se dão por resolvidos
        let (voltou, avisos) = if crate::mutante::ativo("M-SV-03") { (vec![], 0) } else { self.descartar_o_que_voltou(None, contato)? };
        self.db.execute("DELETE FROM acoes WHERE contato = ?1 AND estado != 'feita' AND feita_em IS NULL", params![contato])?;
        self.db.execute("DELETE FROM membros WHERE contato = ?1", params![contato])?;
        self.db.execute("DELETE FROM contatos WHERE id = ?1", params![contato])?;
        let detalhe = if crate::mutante::ativo("M-SV-03") { json!({"chave": chave}) } else { json!({"chave": chave, "o_que_voltou_descartado": voltou, "avisos_resolvidos": avisos}) };
        self.registrar("contato-apagado", None, Some(contato), detalhe)
    }

    /// Arquiva um contato (junção 9, passo 5): sai das campanhas em andamento (encerrado), o que esperava na fila para
    /// ele é descartado, com o que voltou para quem usa e os avisos dele (D116), e ele sai da lista de Contatos (a tela mostra
    /// os arquivados à parte). Tudo o que houve fica.
    pub fn arquivar_contato(&self, contato: i64, arquivar: bool) -> R<()> {
        let existe: Option<i64> = self.db.query_row("SELECT id FROM contatos WHERE id = ?1", params![contato], |r| r.get(0)).optional()?;
        if existe.is_none() {
            return erro("Esse contato não existe mais.");
        }
        if arquivar {
            self.db.execute("UPDATE contatos SET arquivado_em = ?1 WHERE id = ?2", params![tempo::iso(&self.agora()), contato])?;
            self.db.execute("UPDATE membros SET estado = 'encerrado' WHERE contato = ?1 AND estado IN ('ativo', 'pausado', 'adiado')", params![contato])?;
            self.db.execute("UPDATE acoes SET estado = 'descartada' WHERE contato = ?1 AND estado = 'pendente'", params![contato])?;
            // D116, décimo sétimo acréscimo (bm): também o que voltou para quem usa, em todas as campanhas, e os avisos dele
            if !crate::mutante::ativo("M-SV-01") {
                let (voltou, avisos) = self.descartar_o_que_voltou(None, contato)?;
                return self.registrar("contato-arquivado", None, Some(contato), json!({"o_que_voltou_descartado": voltou, "avisos_resolvidos": avisos}));
            }
        } else {
            self.db.execute("UPDATE contatos SET arquivado_em = NULL WHERE id = ?1", params![contato])?;
        }
        self.registrar(if arquivar { "contato-arquivado" } else { "contato-desarquivado" }, None, Some(contato), json!({}))
    }

    pub fn guardar_perfil(&self, contato: i64, p: &Perfil) -> R<()> {
        // cargo, empresa e local: os que o perfil leu; senão, os que vieram na importação (não se perdem na visita)
        let (cargo, empresa, local): (Option<String>, Option<String>, Option<String>) =
            self.db.query_row("SELECT cargo, empresa, local FROM contatos WHERE id = ?1", params![contato], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?;
        let mut p = p.clone();
        for (campo, guardado) in [(&mut p.cargo, cargo), (&mut p.empresa, empresa), (&mut p.local, local)] {
            if campo.is_empty() {
                *campo = guardado.unwrap_or_default();
            }
        }
        // junção 9, passo 5: o que a pessoa digitou vale sobre o que o perfil leu; a diferença fica dita, não calada
        let dig = self.campos_digitados(contato)?;
        let mut diferente = serde_json::Map::new();
        if !crate::mutante::ativo("M-J9-05b") {
            for (k, campo) in [("nome", &mut p.nome), ("cargo", &mut p.cargo), ("empresa", &mut p.empresa)] {
                if let Some(v) = dig.get(k).and_then(|x| x.as_str()) {
                    if !campo.trim().is_empty() && campo.trim() != v {
                        diferente.insert(k.to_string(), json!(campo.trim()));
                    }
                    *campo = v.to_string();
                }
            }
        }
        let p = &p;
        let mut pj = p.json();
        if !diferente.is_empty() {
            pj["lido_diferente"] = Value::Object(diferente.clone());
            self.registrar("perfil-diferente-do-digitado", None, Some(contato), json!({"campos": diferente.keys().collect::<Vec<_>>()}))?;
        }
        if crate::mutante::ativo("M-J9-05b") {
            if !p.nome.is_empty() {
                self.db.execute("UPDATE contatos SET nome = ?1 WHERE id = ?2", params![p.nome, contato])?;
            }
        }
        self.db.execute(
            "UPDATE contatos SET perfil_json = ?1, perfil_lido_em = ?2, nome = CASE WHEN nome = '' THEN ?3 ELSE nome END WHERE id = ?4",
            params![pj.to_string(), tempo::iso(&self.agora()), p.nome, contato],
        )?;
        Ok(())
    }

    pub fn perfil_guardado(&self, contato: i64) -> R<Value> {
        let (nome, titulo, pj): (String, String, Option<String>) =
            self.db.query_row("SELECT nome, titulo, perfil_json FROM contatos WHERE id = ?1", params![contato], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?;
        Ok(match pj.and_then(|p| serde_json::from_str::<Value>(&p).ok()) {
            Some(v) => v,
            None => json!({"nome": nome, "titulo": titulo}),
        })
    }

    // ---------- quem nunca contatar (opcional) ----------
    /// Põe na lista (a tela e o comando podem) ou tira dela (só a pessoa, na tela: D52).
    pub fn nunca_contatar(&self, endereco: &str, incluir: bool, quem: Chamador) -> R<()> {
        if !incluir {
            self.exigir_tela(quem, "tirar alguém da lista de quem nunca contatar", "M-C72-06", None)?;
        }
        let chave = chave_do_perfil(endereco).unwrap_or_else(|| endereco.trim().to_lowercase());
        if incluir {
            self.db.execute("INSERT OR IGNORE INTO nunca_contatar (chave, desde) VALUES (?1, ?2)", params![chave, tempo::iso(&self.agora())])?;
            if !crate::mutante::ativo("M-C19-07") {
                // vale a cada ação: o que estava esperando para esta pessoa não sai mais (D31)
                self.db.execute(
                    "UPDATE acoes SET estado = 'descartada', erro = 'nunca contatar' WHERE estado = 'pendente' AND contato IN (SELECT id FROM contatos WHERE chave = ?1 OR perfil_id = ?1)",
                    params![chave],
                )?;
            }
        } else {
            self.db.execute("DELETE FROM nunca_contatar WHERE chave = ?1", params![chave])?;
        }
        self.registrar("nunca-contatar", None, None, json!({"incluir": incluir}))
    }

    pub fn lista_nunca_contatar(&self) -> R<Vec<String>> {
        let mut st = self.db.prepare("SELECT chave FROM nunca_contatar ORDER BY chave")?;
        let v = st.query_map([], |r| r.get::<_, String>(0))?.collect::<Result<Vec<_>, _>>()?;
        Ok(v)
    }

    /// O contato está na lista de quem nunca contatar (e a lista está ligada)? Pela chave do perfil e, se
    /// o acesso a deu, pelo identificador interno da pessoa: vale também para quem entrou por conversa.
    pub fn bloqueado(&self, contato: i64) -> R<bool> {
        if !self.item_ligado("nunca-contatar") {
            return Ok(false);
        }
        let (chave, perfil_id, origem): (String, Option<String>, Option<String>) =
            self.db.query_row("SELECT chave, perfil_id, origem FROM contatos WHERE id = ?1", params![contato], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?;
        if crate::mutante::ativo("M-C19-08") && origem.as_deref() == Some("conversa") {
            return Ok(false); // mutante: lista conferida só para contato importado
        }
        let mut achou = self.db.query_row("SELECT 1 FROM nunca_contatar WHERE chave = ?1", params![chave], |_| Ok(())).optional()?.is_some();
        if let (false, Some(p)) = (achou, perfil_id) {
            achou = self.db.query_row("SELECT 1 FROM nunca_contatar WHERE chave = ?1", params![p.to_lowercase()], |_| Ok(())).optional()?.is_some();
        }
        Ok(achou)
    }
}

/// «(N de M …)» no texto da falha: quantos a extensão leu e quantos a busca mostra.
fn quantos_de(t: &str) -> Option<(u64, u64)> {
    let i = t.rfind('(')?;
    let dentro = &t[i + 1..i + 1 + t[i + 1..].find(')')?];
    let mut p = dentro.split_whitespace();
    let a = p.next()?.parse().ok()?;
    if p.next()? != "de" {
        return None;
    }
    let b = p.next()?.parse().ok()?;
    Some((a, b))
}

/// O que voltou para quem usa (a aba «Voltou para você» da Fila do dia e os textos barrados ao lado dela): a ação que
/// espera a decisão da pessoa («humano») e o texto barrado na conferência («barrada»). D116, décimo sétimo acréscimo.
pub const ESTADOS_DO_QUE_VOLTOU: &str = "('humano', 'barrada')";

impl Motor {
    /// D116, décimo sétimo acréscimo (bm): descarta o que voltou para quem usa de `contato` (só na `campanha`, quando
    /// dada; senão, em todas) e dá por resolvidos os avisos abertos dele ali. Devolve os números das ações descartadas e
    /// quantos avisos foram resolvidos, para o registro do ato.
    pub fn descartar_o_que_voltou(&self, campanha: Option<i64>, contato: i64) -> R<(Vec<i64>, usize)> {
        let campanha = if crate::mutante::ativo("M-SV-05") { None } else { campanha };
        let do_contato = if crate::mutante::ativo("M-SV-06") { "?1 = ?1" } else { "contato = ?1" };
        let ids: Vec<i64> = {
            let mut st = self.db.prepare(&format!(
                "SELECT id FROM acoes WHERE {do_contato} AND (?2 IS NULL OR campanha = ?2) AND estado IN {ESTADOS_DO_QUE_VOLTOU} ORDER BY id"
            ))?;
            let v = st.query_map(params![contato, campanha], |r| r.get(0))?.collect::<Result<Vec<i64>, _>>()?;
            v
        };
        for id in &ids {
            self.db.execute("UPDATE acoes SET estado = 'descartada' WHERE id = ?1", params![id])?;
        }
        let avisos = if crate::mutante::ativo("M-SV-02") {
            0
        } else {
            self.db.execute("UPDATE avisos SET resolvido = 1 WHERE resolvido = 0 AND contato = ?1 AND (?2 IS NULL OR campanha = ?2)", params![contato, campanha])?
        };
        Ok((ids, avisos))
    }

    /// D116, décimo sétimo acréscimo (bn): ao abrir o banco, a sobra de antes do conserto (o que voltou para quem usa, de
    /// pessoa arquivada ou que já não é membro daquela campanha) é descartada, com os avisos abertos dessa pessoa ali
    /// (em todas as campanhas, se arquivada), e o registro ganha uma linha que diz quantas. Sem sobra, nada muda e nada se
    /// registra: a limpeza da sobra que existe acontece uma vez.
    pub fn descartar_sobra_do_que_voltou(&self) -> R<()> {
        if crate::mutante::ativo("M-SV-07") {
            return Ok(());
        }
        let saiu = if crate::mutante::ativo("M-SV-08") {
            "1"
        } else {
            "(c.arquivado_em IS NOT NULL OR (a.campanha IS NOT NULL AND NOT EXISTS
               (SELECT 1 FROM membros m WHERE m.campanha = a.campanha AND m.contato = a.contato AND m.estado <> 'fora')))"
        };
        let sobra: Vec<(i64, Option<i64>, i64, bool)> = {
            let mut st = self.db.prepare(&format!(
                "SELECT a.id, a.campanha, a.contato, c.arquivado_em IS NOT NULL FROM acoes a JOIN contatos c ON c.id = a.contato
                 WHERE a.estado IN {ESTADOS_DO_QUE_VOLTOU} AND {saiu} ORDER BY a.id"
            ))?;
            let v = st.query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)))?.collect::<Result<Vec<_>, _>>()?;
            v
        };
        if sobra.is_empty() && !crate::mutante::ativo("M-SV-09") {
            return Ok(());
        }
        let mut avisos = 0;
        let mut feitos: std::collections::BTreeSet<(Option<i64>, i64)> = Default::default();
        for (id, campanha, contato, arquivado) in &sobra {
            self.db.execute("UPDATE acoes SET estado = 'descartada' WHERE id = ?1", params![id])?;
            let onde = if *arquivado { None } else { *campanha };
            if feitos.insert((onde, *contato)) {
                avisos += self.db.execute(
                    "UPDATE avisos SET resolvido = 1 WHERE resolvido = 0 AND contato = ?1 AND (?2 IS NULL OR campanha = ?2)",
                    params![contato, onde],
                )?;
            }
        }
        let ids: Vec<i64> = sobra.iter().map(|x| x.0).collect();
        self.registrar(
            "sobra-do-que-voltou-descartada",
            None,
            None,
            json!({"quantas": ids.len(), "acoes": ids, "avisos_resolvidos": avisos, "por": "abertura do banco"}),
        )
    }
}
