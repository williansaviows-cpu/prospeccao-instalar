//! Banco local (SQLite). Fica na pasta de dados do usuário do sistema operacional, nunca na pasta do
//! código nem em repositório (item 53). O caminho vem do chamador (opção ou variável) ou do sistema;
//! nenhum endereço fixo de máquina ou de usuário (item 57).

use crate::erro::{Erro, R};
use rusqlite::{params, Connection, OptionalExtension};
use std::path::{Path, PathBuf};

pub const ESQUEMA: &str = r#"
CREATE TABLE IF NOT EXISTS config (chave TEXT PRIMARY KEY, valor TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS contatos (
  id INTEGER PRIMARY KEY, chave TEXT UNIQUE NOT NULL, nome TEXT NOT NULL DEFAULT '', perfil_url TEXT NOT NULL,
  titulo TEXT NOT NULL DEFAULT '', perfil_json TEXT, perfil_lido_em TEXT, conversa_id TEXT, origem TEXT, criado_em TEXT,
  perfil_id TEXT);
CREATE TABLE IF NOT EXISTS nunca_contatar (chave TEXT PRIMARY KEY, desde TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS campanhas (
  id INTEGER PRIMARY KEY, nome TEXT UNIQUE NOT NULL, ligada INTEGER NOT NULL DEFAULT 1, modo TEXT NOT NULL DEFAULT 'aprovacao',
  passos_json TEXT NOT NULL, anexo TEXT, criada_em TEXT);
CREATE TABLE IF NOT EXISTS membros (
  campanha INTEGER NOT NULL, contato INTEGER NOT NULL, etapa INTEGER NOT NULL DEFAULT 0, pronto_em TEXT,
  estado TEXT NOT NULL DEFAULT 'ativo', convite_em TEXT, aceite_em TEXT, respondeu_em TEXT, ultima_em TEXT,
  PRIMARY KEY (campanha, contato));
CREATE TABLE IF NOT EXISTS regras (id INTEGER PRIMARY KEY, texto TEXT NOT NULL, ligada INTEGER NOT NULL DEFAULT 1, criada_em TEXT);
CREATE TABLE IF NOT EXISTS anexos (nome TEXT PRIMARY KEY, arquivo TEXT NOT NULL, tipo TEXT NOT NULL, sha256 TEXT NOT NULL, tamanho INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS acoes (
  id INTEGER PRIMARY KEY, campanha INTEGER, contato INTEGER NOT NULL, tipo TEXT NOT NULL, passo INTEGER,
  texto TEXT NOT NULL DEFAULT '', anexo TEXT, conta TEXT NOT NULL DEFAULT '', estado TEXT NOT NULL,
  ficha TEXT NOT NULL, aprovada TEXT, origem TEXT NOT NULL, dia TEXT NOT NULL, nao_antes TEXT,
  criada_em TEXT NOT NULL, feita_em TEXT, erro TEXT, conversa TEXT, editada_por TEXT, limite_em TEXT);
CREATE TABLE IF NOT EXISTS recibos (id INTEGER PRIMARY KEY, acao INTEGER UNIQUE NOT NULL, ficha TEXT NOT NULL, urn TEXT, hora TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS aprovacoes (id INTEGER PRIMARY KEY, hora TEXT NOT NULL, impressao TEXT NOT NULL, quantas INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS conversas (
  id TEXT PRIMARY KEY, contato INTEGER, nome TEXT, estado TEXT NOT NULL DEFAULT 'normal', ultimo_trecho TEXT,
  patrocinada INTEGER NOT NULL DEFAULT 0, campanha INTEGER, ultima_hora TEXT, pendente_leitura INTEGER NOT NULL DEFAULT 0,
  pendente_item TEXT);
CREATE TABLE IF NOT EXISTS mensagens (
  urn TEXT PRIMARY KEY, conversa TEXT NOT NULL, contato INTEGER, autor TEXT NOT NULL, texto TEXT NOT NULL,
  anexo TEXT, hora TEXT NOT NULL, origem TEXT NOT NULL, acao INTEGER, editada_por TEXT);
CREATE TABLE IF NOT EXISTS avisos (
  id INTEGER PRIMARY KEY, tipo TEXT NOT NULL, acao_pedida TEXT NOT NULL, campanha INTEGER, contato INTEGER,
  hora TEXT NOT NULL, resolvido INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS registro (seq INTEGER PRIMARY KEY, hora TEXT NOT NULL, tipo TEXT NOT NULL, campanha INTEGER, contato INTEGER, detalhe TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS rotinas (nome TEXT PRIMARY KEY, ligada INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS itens_lidos (chave TEXT PRIMARY KEY, conversa TEXT, hora TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS itens_pendentes (chave TEXT PRIMARY KEY, contato INTEGER, item TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS taxas (id INTEGER PRIMARY KEY, ia TEXT NOT NULL, erros INTEGER NOT NULL, total INTEGER NOT NULL, hora TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS ia_escritas (id INTEGER PRIMARY KEY, campanha INTEGER, acao INTEGER, erro INTEGER NOT NULL, hora TEXT NOT NULL);
"#;

/// Pasta de dados padrão do usuário, por sistema operacional, tirada das variáveis do sistema.
pub fn pasta_padrao() -> R<PathBuf> {
    if let (Ok(p), false) = (std::env::var("PROSPECCAO_DADOS"), crate::mutante::ativo("M-C57-01")) {
        if !p.trim().is_empty() {
            return Ok(PathBuf::from(p));
        }
    }
    pasta_do_usuario()
}

/// A pasta de dados padrão do sistema operacional, sem olhar `PROSPECCAO_DADOS`: a que o aplicativo usa quando a
/// pessoa não escolhe outra. O cofre do sistema reconhece por ela a pasta padrão (`segredo::servico_da_pasta`).
pub fn pasta_do_usuario() -> R<PathBuf> {
    let base = if cfg!(target_os = "windows") {
        std::env::var_os("APPDATA").map(PathBuf::from)
    } else if cfg!(target_os = "macos") {
        std::env::var_os("HOME").map(|h| PathBuf::from(h).join("Library").join("Application Support"))
    } else {
        std::env::var_os("XDG_DATA_HOME")
            .map(PathBuf::from)
            .or_else(|| std::env::var_os("HOME").map(|h| PathBuf::from(h).join(".local").join("share")))
    };
    base.map(|b| b.join("prospeccao")).ok_or_else(|| Erro("não achei a pasta de dados do usuário; use --dados".into()))
}

/// Recusa pasta de dados dentro de um repositório git (a casa do código ou outro) ou dentro da pasta do código, mesmo
/// sem `.git` (a cópia para outra pessoa vem sem histórico; junção 9, passo 14): o banco tem dado de contato e
/// conversa, que nunca entra em repositório nem na pasta do código (item 53; regra 2 da casa). Pasta do código: a que
/// tem `motor/Cargo.toml` e `aplicativo/Cargo.toml` (a casa deste sistema), ou um pacote do Rust (`Cargo.toml` e `src/`).
pub fn conferir_fora_de_repositorio(p: &Path) -> R<()> {
    let abs = if p.is_absolute() { p.to_path_buf() } else { std::env::current_dir()?.join(p) };
    let mut a: Option<&Path> = Some(abs.as_path());
    while let Some(x) = a {
        let codigo = !crate::mutante::ativo("M-J9-14")
            && ((x.join("motor").join("Cargo.toml").is_file() && x.join("aplicativo").join("Cargo.toml").is_file()) || (x.join("Cargo.toml").is_file() && x.join("src").is_dir()));
        if x.join(".git").exists() || codigo {
            return Err(Erro(format!(
                "a pasta de dados está dentro de um repositório ({}); o banco fica fora de repositório",
                x.display()
            )));
        }
        a = x.parent();
    }
    Ok(())
}

pub fn abrir(pasta: &Path) -> R<Connection> {
    if !crate::mutante::ativo("M-C53-01") {
        conferir_fora_de_repositorio(pasta)?;
    }
    std::fs::create_dir_all(pasta)?;
    let c = Connection::open(pasta.join("prospeccao.sqlite3"))?;
    c.execute_batch("PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;")?;
    c.execute_batch(ESQUEMA)?;
    // colunas que entraram depois da primeira versão: num banco antigo, acrescenta (a que já existe dá erro, ignorado)
    for (t, col) in [("contatos", "perfil_id TEXT"), ("acoes", "editada_por TEXT"), ("acoes", "limite_em TEXT"),
                     ("conversas", "ultima_hora TEXT"), ("conversas", "pendente_leitura INTEGER NOT NULL DEFAULT 0"), ("conversas", "pendente_item TEXT"),
                     ("mensagens", "editada_por TEXT"),
                     // campanha completa (ordem prospeccao-motor-campanha-completa@1): só acréscimo
                     ("contatos", "cargo TEXT"), ("contatos", "empresa TEXT"), ("contatos", "local TEXT"),
                     ("campanhas", "config_json TEXT"),
                     ("membros", "adiado_ate TEXT"), ("membros", "saiu_em TEXT"), ("membros", "cumpriu_em TEXT"),
                     ("acoes", "tipo_resposta TEXT"), ("acoes", "tipo_ia TEXT"), ("acoes", "acao_resposta TEXT"), ("acoes", "retomar_em TEXT"),
                     // junção 3 (vigésima quarta medida): a hora da retirada do convite, que barra outro por 21 dias
                     ("contatos", "retirado_em TEXT"),
                     // junção 5 (vigésima sétima medida): a conversa da caixa do Sales Navigator («sales»; vazio = mensagens comuns)
                     ("conversas", "canal TEXT"),
                     // junção 9, passo 5: o contato editado à mão (e-mail, os campos que a pessoa digitou) e arquivado
                     ("contatos", "email TEXT"), ("contatos", "editado_json TEXT"), ("contatos", "arquivado_em TEXT"),
                     // junção 9, passo 6: a campanha arquivada
                     ("campanhas", "arquivada_em TEXT"),
                     // junção 12, passo 2 (D94): o grau guardado do contato e a hora do convite pulado
                     ("contatos", "grau INTEGER"), ("membros", "convite_pulado_em TEXT"),
                     // correção da junção 12, passo 2 (quarto acréscimo (ag)): a hora em que o convite pulado foi desfeito
                     ("membros", "pulo_desfeito_em TEXT"),
                     // D128, vigésimo sexto acréscimo (co): a hora do convite pulado porque a pessoa já respondeu na conversa
                     ("membros", "convite_pulado_resposta_em TEXT"),
                     ("acoes", "por_comando TEXT"),
                     // D129, vigésimo nono acréscimo (cz): as tentativas seguidas que não saíram por falha de ligação ou que a IA
                     // mandou tentar de novo depois (zera quando a ação sai)
                     ("acoes", "tentativas_seguidas INTEGER"),
                     // décimo terceiro acréscimo (be): a posição da mensagem na conversa (a ordem da página, nunca o texto da hora)
                     ("mensagens", "ordem REAL"),
                     // ordem prospeccao-desenho-cortes-e-funcao@1, passo 6: o momento em que o sistema viu a mensagem
                     ("mensagens", "vista_em TEXT")] {
        let _ = c.execute_batch(&format!("ALTER TABLE {t} ADD COLUMN {col};"));
    }
    // banco antigo: a mensagem sem posição fica na ordem em que foi guardada; a próxima leitura da conversa a põe na
    // ordem da página
    c.execute_batch("UPDATE mensagens SET ordem = rowid WHERE ordem IS NULL;")?;
    // banco antigo (passo 6 da ordem prospeccao-desenho-cortes-e-funcao@1): a mensagem guardada antes, com a hora em texto do
    // LinkedIn, ganha como momento em que foi vista a última vez que o sistema abriu a conversa dela (o registro guarda
    // cada abertura) ou, sem isso, a leitura do item da conversa; assim ela entra na ordem das conversas. Mutante M-DT-08:
    // o banco antigo não é posto em dia
    if !crate::mutante::ativo("M-DT-08") {
        c.execute_batch(
            "UPDATE mensagens SET vista_em = COALESCE(
                (SELECT MAX(r.hora) FROM registro r WHERE r.tipo = 'rotina' AND json_valid(r.detalhe) AND json_extract(r.detalhe, '$.abriu') = mensagens.conversa),
                (SELECT MAX(i.hora) FROM itens_lidos i WHERE i.conversa = mensagens.conversa))
             WHERE vista_em IS NULL AND NOT (hora GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*');",
        )?;
    }
    migrar_chaves_legiveis(&c)?;
    for r in ["montar-fila", "ler-respostas", "enviar"] {
        c.execute("INSERT OR IGNORE INTO rotinas (nome, ligada) VALUES (?1, 1)", params![r])?;
    }
    Ok(c)
}

/// A chave do perfil com acento fica legível («josé-amostra», não «jos%c3%a9-amostra»), como a extensão já a
/// lê da página. O banco de uma instalação antiga é posto em dia ao abrir: cada chave com «%» que decodifica
/// para uma chave que ainda não existe é trocada (contatos e lista de quem nunca contatar); a que colidiria
/// com outra fica como estava e o caso fica no registro. Nada se apaga.
pub fn migrar_chaves_legiveis(c: &Connection) -> R<()> {
    for tabela in ["contatos", "nunca_contatar"] {
        let velhas: Vec<String> = {
            let mut st = c.prepare(&format!("SELECT chave FROM {tabela} WHERE instr(chave, '%') > 0"))?;
            let v = st.query_map([], |r| r.get::<_, String>(0))?.collect::<Result<Vec<_>, _>>()?;
            v
        };
        for velha in velhas {
            let nova = crate::acesso::decodificar_chave(&velha);
            if nova == velha {
                continue;
            }
            let existe: Option<i64> = c.query_row(&format!("SELECT 1 FROM {tabela} WHERE chave = ?1"), params![nova], |r| r.get(0)).optional()?;
            if existe.is_some() {
                c.execute(
                    "INSERT INTO registro (hora, tipo, detalhe) VALUES (datetime('now'), 'migracao', ?1)",
                    params![serde_json::json!({"chave": velha, "colide_com": nova, "tabela": tabela}).to_string()],
                )?;
                continue;
            }
            c.execute(&format!("UPDATE {tabela} SET chave = ?1 WHERE chave = ?2"), params![nova, velha])?;
        }
    }
    Ok(())
}

/// A coluna pela qual as mensagens de uma conversa se ordenam (décimo terceiro acréscimo (be)): a posição na conversa
/// (`ordem`), nunca o texto da hora, que o LinkedIn dá sem data nas mensagens antigas («Segunda 10:30», «ontem», só a
/// hora) e que em ordem alfabética passa à frente das mais novas. Mutante M-AC-01: o código de antes, pela hora.
pub fn ordem_da_conversa() -> &'static str {
    if crate::mutante::ativo("M-AC-01") {
        "hora"
    } else {
        "ordem"
    }
}

pub fn ler_config(c: &Connection, chave: &str) -> R<Option<String>> {
    Ok(c.query_row("SELECT valor FROM config WHERE chave = ?1", params![chave], |r| r.get(0)).optional()?)
}

pub fn gravar_config(c: &Connection, chave: &str, valor: &str) -> R<()> {
    c.execute(
        "INSERT INTO config (chave, valor) VALUES (?1, ?2) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor",
        params![chave, valor],
    )?;
    Ok(())
}

pub fn apagar_config(c: &Connection, chave: &str) -> R<()> {
    c.execute("DELETE FROM config WHERE chave = ?1", params![chave])?;
    Ok(())
}
