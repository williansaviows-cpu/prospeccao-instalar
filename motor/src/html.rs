//! Leitor de HTML pequeno, para a página do LinkedIn de mentira. O acesso acha as coisas pelo papel
//! (`role`), pelo rótulo (`aria-label`), pelo endereço (`href`), pelo identificador estável de cada
//! mensagem (`data-event-urn`) e pelo texto visível; nunca por classe ou id embaralhados (item 34).

#[derive(Debug, Clone)]
pub struct No {
    pub tag: String, // "#texto" para texto
    pub attrs: Vec<(String, String)>,
    pub texto: String,
    pub filhos: Vec<usize>,
    pub pai: Option<usize>,
}

pub struct Doc {
    pub nos: Vec<No>,
}

const VAZIOS: &[&str] = &["input", "br", "meta", "img", "link", "hr", "source", "area", "base", "col", "wbr"];

fn decodificar(s: &str) -> String {
    if !s.contains('&') {
        return s.to_string();
    }
    let mut out = String::new();
    let mut resto = s;
    while let Some(i) = resto.find('&') {
        out.push_str(&resto[..i]);
        let depois = &resto[i..];
        if let Some(fim) = depois.find(';') {
            let ent = &depois[1..fim];
            let troca = match ent {
                "amp" => Some('&'),
                "lt" => Some('<'),
                "gt" => Some('>'),
                "quot" => Some('"'),
                "apos" => Some('\''),
                "nbsp" => Some('\u{a0}'),
                _ if ent.starts_with("#x") || ent.starts_with("#X") => {
                    u32::from_str_radix(&ent[2..], 16).ok().and_then(char::from_u32)
                }
                _ if ent.starts_with('#') => ent[1..].parse::<u32>().ok().and_then(char::from_u32),
                _ => None,
            };
            if let Some(c) = troca {
                out.push(c);
                resto = &depois[fim + 1..];
                continue;
            }
        }
        out.push('&');
        resto = &depois[1..];
    }
    out.push_str(resto);
    out
}

fn ler_attrs(s: &str) -> Vec<(String, String)> {
    let mut v = Vec::new();
    let b = s.as_bytes();
    let mut i = 0;
    while i < b.len() {
        while i < b.len() && (b[i] as char).is_whitespace() {
            i += 1;
        }
        let ini = i;
        while i < b.len() && !(b[i] as char).is_whitespace() && b[i] != b'=' && b[i] != b'/' {
            i += 1;
        }
        if i == ini {
            i += 1;
            continue;
        }
        let nome = s[ini..i].to_ascii_lowercase();
        while i < b.len() && (b[i] as char).is_whitespace() {
            i += 1;
        }
        if i < b.len() && b[i] == b'=' {
            i += 1;
            while i < b.len() && (b[i] as char).is_whitespace() {
                i += 1;
            }
            if i < b.len() && (b[i] == b'"' || b[i] == b'\'') {
                let q = b[i];
                i += 1;
                let vi = i;
                while i < b.len() && b[i] != q {
                    i += 1;
                }
                v.push((nome, decodificar(&s[vi..i])));
                i += 1;
            } else {
                let vi = i;
                while i < b.len() && !(b[i] as char).is_whitespace() {
                    i += 1;
                }
                v.push((nome, decodificar(&s[vi..i])));
            }
        } else {
            v.push((nome, String::new()));
        }
    }
    v
}

impl Doc {
    pub fn ler(html: &str) -> Doc {
        let mut nos = vec![No { tag: "#doc".into(), attrs: vec![], texto: String::new(), filhos: vec![], pai: None }];
        let mut pilha: Vec<usize> = vec![0];
        let mut i = 0;
        let b = html.as_bytes();
        let n = b.len();
        let novo = |nos: &mut Vec<No>, pilha: &Vec<usize>, no: No| -> usize {
            let id = nos.len();
            let pai = *pilha.last().unwrap();
            let mut no = no;
            no.pai = Some(pai);
            nos.push(no);
            nos[pai].filhos.push(id);
            id
        };
        while i < n {
            if b[i] == b'<' {
                if html[i..].starts_with("<!--") {
                    i = html[i..].find("-->").map(|p| i + p + 3).unwrap_or(n);
                    continue;
                }
                if html[i..].starts_with("<!") || html[i..].starts_with("<?") {
                    i = html[i..].find('>').map(|p| i + p + 1).unwrap_or(n);
                    continue;
                }
                let fim = match html[i..].find('>') {
                    Some(p) => i + p,
                    None => break,
                };
                let dentro = &html[i + 1..fim];
                i = fim + 1;
                if let Some(nome) = dentro.strip_prefix('/') {
                    let nome = nome.trim().to_ascii_lowercase();
                    if let Some(pos) = pilha.iter().rposition(|&x| nos[x].tag == nome) {
                        if pos > 0 {
                            pilha.truncate(pos);
                        }
                    }
                    continue;
                }
                let auto = dentro.ends_with('/');
                let dentro = dentro.trim_end_matches('/');
                let (nome, resto) = match dentro.find(|c: char| c.is_whitespace()) {
                    Some(p) => (&dentro[..p], &dentro[p..]),
                    None => (dentro, ""),
                };
                let nome = nome.to_ascii_lowercase();
                let attrs = ler_attrs(resto);
                let id = novo(&mut nos, &pilha, No { tag: nome.clone(), attrs, texto: String::new(), filhos: vec![], pai: None });
                if nome == "script" || nome == "style" {
                    let fecho = format!("</{nome}");
                    i = html[i..].to_ascii_lowercase().find(&fecho).map(|p| i + p).unwrap_or(n);
                    continue;
                }
                if !auto && !VAZIOS.contains(&nome.as_str()) {
                    pilha.push(id);
                }
            } else {
                let fim = html[i..].find('<').map(|p| i + p).unwrap_or(n);
                let t = decodificar(&html[i..fim]);
                if !t.trim().is_empty() {
                    novo(&mut nos, &pilha, No { tag: "#texto".into(), attrs: vec![], texto: t, filhos: vec![], pai: None });
                }
                i = fim;
            }
        }
        Doc { nos }
    }

    pub fn attr(&self, i: usize, nome: &str) -> Option<&str> {
        self.nos[i].attrs.iter().find(|(k, _)| k == nome).map(|(_, v)| v.as_str())
    }

    /// Texto visível do nó e dos descendentes, com os pedaços separados por espaço.
    pub fn texto(&self, i: usize) -> String {
        let mut partes = Vec::new();
        self.juntar(i, &mut partes);
        partes.join(" ").split_whitespace().collect::<Vec<_>>().join(" ")
    }

    fn juntar(&self, i: usize, partes: &mut Vec<String>) {
        let no = &self.nos[i];
        if no.tag == "#texto" {
            partes.push(no.texto.clone());
        }
        for &f in &no.filhos {
            self.juntar(f, partes);
        }
    }

    /// Descendentes (em ordem do documento) que cumprem `p`.
    pub fn achar(&self, raiz: usize, p: &dyn Fn(&No) -> bool) -> Vec<usize> {
        let mut out = Vec::new();
        self.descer(raiz, p, &mut out);
        out
    }

    fn descer(&self, i: usize, p: &dyn Fn(&No) -> bool, out: &mut Vec<usize>) {
        for &f in &self.nos[i].filhos {
            if p(&self.nos[f]) {
                out.push(f);
            }
            self.descer(f, p, out);
        }
    }

    pub fn ancestral(&self, i: usize, p: &dyn Fn(&No) -> bool) -> Option<usize> {
        let mut a = self.nos[i].pai;
        while let Some(x) = a {
            if p(&self.nos[x]) {
                return Some(x);
            }
            a = self.nos[x].pai;
        }
        None
    }
}

impl No {
    pub fn attr(&self, nome: &str) -> Option<&str> {
        self.attrs.iter().find(|(k, _)| k == nome).map(|(_, v)| v.as_str())
    }
    pub fn tem_classe(&self, c: &str) -> bool {
        self.attr("class").map(|v| v.split_whitespace().any(|x| x == c)).unwrap_or(false)
    }
}

#[cfg(test)]
mod testes {
    use super::Doc;
    #[test]
    fn le_atributos_e_texto() {
        let d = Doc::ler(r#"<ul role="list" aria-label="Lista de conversas"><li><a href="/x/">Ana &amp; Bia</a><input type="file" aria-label="Anexar"></li></ul>"#);
        let ul = d.achar(0, &|n| n.attr("role") == Some("list"))[0];
        assert_eq!(d.attr(ul, "aria-label"), Some("Lista de conversas"));
        let a = d.achar(ul, &|n| n.tag == "a")[0];
        assert_eq!(d.texto(a), "Ana & Bia");
        assert_eq!(d.achar(0, &|n| n.tag == "input").len(), 1);
    }
}
