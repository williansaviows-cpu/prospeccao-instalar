// A medida do LUGAR de cada coisa da tela aberta (ordem prospeccao-desenho-lugar-de-cada-coisa@1, passo A). Conta, na tela
// e no estado abertos, o que um programa vê das regras desta rodada:
//   - caixas de texto ou de escolha só de leitura e vazias à vista; caixas cujo nome existe só para o leitor de tela;
//   - cabeças de cartão em que o título divide a linha com outro texto, e textos da cabeça que quebram em mais de uma
//     linha na largura mínima (1024);
//   - colunas da página sem conteúdo, conteúdo deslocado para um lado da página, e painéis sem conteúdo (o bloco com
//     fundo ou borda, ou o espaço de uma linha alta que fica vazio ao lado do conteúdo);
//   - textos iguais em elementos vizinhos (nomes: títulos, abas, rótulos, nomes de item), contagens ditas duas vezes e
//     números da mesma coisa com valores diferentes;
//   - blocos de dado comum no alto de lista, e dados do bloco comum ou iguais em todos os itens que outro lugar da tela
//     também diz;
//   - textos na forma de nome e valor que não respondem ao toque, linhas divisórias que não atravessam o item, e a frase
//     de lista vazia no mesmo cartão do campo que cria o primeiro item;
//   - frases com a marca de estado cujo texto é fixo (o mesmo em todos os estados em que o elemento aparece: o texto
//     inteiro está escrito assim no programa da tela ou do motor, sem dado montado).
// Usada pelo levantamento (testes/desenho-regras.mjs) e pelo conferente (testes/conferir-regras.mjs). Medida aproximada,
// dita assim na entrega: o programa vê forma e texto, não intenção. Só dado fictício.
import fs from 'node:fs';
import path from 'node:path';

// os textos escritos inteiros no programa da tela e do motor (as aspas sem pedaço montado), com os números trocados por N
export function literaisDoPrograma(arquivos) {
  const lits = new Set();
  const norm = (t) => t.replace(/\\n/g, ' ').replace(/\s+/g, ' ').replace(/\d+/g, 'N').trim().toLowerCase().replace(/[.:]$/, '');
  for (const f of arquivos) {
    let src = ''; try { src = fs.readFileSync(f, 'utf8'); } catch { continue; }
    // (só as aspas simples e duplas de uma linha: o texto entre crases monta dado e não é fixo)
    for (const m of src.matchAll(/'((?:[^'\\\n]|\\.){8,})'|"((?:[^"\\\n]|\\.){8,})"/g)) {
      const t = m[1] || m[2]; if (t && /\s/.test(t) && !/[{}]/.test(t)) lits.add(norm(t));
    }
  }
  return [...lits];
}
export function arquivosDoPrograma(ui, casa) {
  const mot = path.join(casa, 'motor', 'src');
  let rs = []; try { rs = fs.readdirSync(mot).filter((x) => x.endsWith('.rs')).map((x) => path.join(mot, x)); } catch { /* sem motor */ }
  return [path.join(ui, 'app.js'), ...rs];
}

export async function medirLugar(page, literais = []) {
  const parte1 = await page.evaluate((lits) => {
    const LITS = new Set(lits);
    const vis = (el) => {
      if (!el || el.nodeType !== 1) return false;
      const r = el.getBoundingClientRect(); if (r.width < 1 || r.height < 1) return false;
      for (let x = el; x && x.nodeType === 1; x = x.parentElement) { const s = getComputedStyle(x); if (s.display === 'none' || s.visibility === 'hidden' || s.opacity === '0') return false; }
      return !el.closest('.so-leitor');
    };
    const raiz = document.querySelector('dialog[open]') || document.querySelector('#tela') || document.body;
    const norm = (t) => String(t || '').replace(/\s+/g, ' ').trim().toLowerCase();
    const CONTROLE = 'button, a, select, option, input, textarea, [role=tab], [role=switch], [data-componente="interruptor"], label.caixa-de-marcar, label.caixa-sel';
    const ehControle = (el) => !!el.closest(CONTROLE);
    const temConteudo = (el) => {
      const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let n = w.nextNode(); n; n = w.nextNode()) if (n.textContent.trim() && vis(n.parentElement)) return true;
      return [...el.querySelectorAll('svg, img, input, select, textarea, canvas, button, [data-componente="interruptor"]')].some(vis);
    };
    // ---- (1) caixas vazias só de leitura, e caixas com nome só para o leitor de tela ----
    const nomeAVista = (f) => {
      if (f.id) { const l = document.querySelector(`label[for="${CSS.escape(f.id)}"]`); if (l && vis(l) && l.textContent.trim()) return true; }
      const lab = f.closest('label'); if (lab && vis(lab)) { const cl = lab.cloneNode(true); cl.querySelectorAll('input, select, textarea').forEach((x) => x.remove()); if (cl.textContent.trim()) return true; }
      for (let b = f.parentElement, k = 0; b && k < 3 && b !== raiz; b = b.parentElement, k++) {
        const ant = [...b.querySelectorAll('.rotulo, .linha-rotulo, .rotulo-cfg > p, legend, label')].filter((x) => vis(x) && !x.contains(f) && x.textContent.trim() && (x.compareDocumentPosition(f) & Node.DOCUMENT_POSITION_FOLLOWING));
        if (ant.length) return true;
      }
      const pag = f.closest('[data-pagina-do-ajuste]');
      if (pag && [...pag.querySelectorAll('input, select, textarea')].filter((x) => vis(x) && !['checkbox', 'radio', 'hidden', 'file'].includes(x.type)).length === 1) return true;
      return false;
    };
    const caixas = [...raiz.querySelectorAll('input, select, textarea')].filter((f) => vis(f) && !['hidden', 'file', 'checkbox', 'radio', 'search'].includes(f.type) && f.getAttribute('role') !== 'switch');
    const caixasVazias = caixas.filter((f) => (f.readOnly || f.disabled) && !(f.tagName === 'SELECT' ? (f.options[f.selectedIndex] || {}).textContent : f.value || '').trim())
      .map((f) => f.id || f.getAttribute('aria-label') || f.tagName.toLowerCase());
    const nomeSoLeitor = caixas.filter((f) => !nomeAVista(f) && (f.getAttribute('aria-label') || f.getAttribute('aria-labelledby')))
      .map((f) => f.id || f.getAttribute('aria-label'));
    // ---- (2) a cabeça do cartão: o título que divide a linha com outro texto ----
    const cartoes = [...raiz.querySelectorAll('[data-componente="cartao"], [data-componente="cartao-de-ajustes"], .msg-cartao')].filter(vis);
    const tituloDe = (c) => [...c.querySelectorAll('h1, h2, h3, .cartao-titulo, .cartao-titulo-18')].filter((t) => vis(t) && !t.closest('li, dialog') && t.closest('[data-componente="cartao"], [data-componente="cartao-de-ajustes"], .msg-cartao') === c)[0];
    const blocosDeTexto = (el) => {
      const out = new Set(); const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let n = w.nextNode(); n; n = w.nextNode()) {
        const p = n.parentElement; if (!n.textContent.trim() || !vis(p) || p.closest('svg, option')) continue;
        let b = p; while (b !== el && b.parentElement && getComputedStyle(b).display.startsWith('inline') && !b.matches('button, a, label')) b = b.parentElement;
        out.add(b);
      }
      return [...out];
    };
    const cabecas = [];
    for (const c of cartoes) {
      const t = tituloDe(c); if (!t) continue;
      const rt = t.getBoundingClientRect();
      const outros = blocosDeTexto(c).filter((b) => !t.contains(b) && !b.contains(t) && !ehControle(b) && (() => { const r = b.getBoundingClientRect(); return r.top < rt.bottom - 2 && r.bottom > rt.top + 2; })());
      if (outros.length) cabecas.push({ titulo: t.textContent.trim().slice(0, 50), com: outros.map((b) => b.textContent.trim().slice(0, 40)) });
    }
    // ---- (3) colunas da página e painéis sem conteúdo ----
    const colunasVazias = []; let deslocado = 0;
    for (const pg of raiz.querySelectorAll('.pagina')) {
      const cols = [...pg.children];
      for (const c of cols) if (!temConteudo(c)) colunasVazias.push(`${(typeof c.className === 'string' ? c.className : '').split(' ')[0]} ${Math.round(c.getBoundingClientRect().width)}`);
      const cheias = cols.filter((c) => temConteudo(c)).map((c) => c.getBoundingClientRect());
      if (cheias.length) {
        const rp = pg.getBoundingClientRect();
        const esq = Math.min(...cheias.map((r) => r.left)) - rp.left; const dir = rp.right - Math.max(...cheias.map((r) => r.right));
        if (Math.abs(esq - dir) > 100) deslocado += 1;
      }
    }
    const paineis = [];
    const transp = (c) => !c || c === 'transparent' || /rgba\([^)]*,\s*0\)$/.test(c);
    for (const el of raiz.querySelectorAll('div, section, ul, aside')) {
      if (!vis(el) || el.matches('.pagina') || el.closest('dialog')) continue;
      const r = el.getBoundingClientRect(); if (r.width < 150 || r.height < 150) continue;
      const s = getComputedStyle(el);
      const comFundo = !transp(s.backgroundColor) || parseFloat(s.borderTopWidth) > 0 || parseFloat(s.borderLeftWidth) > 0 || s.boxShadow !== 'none';
      if (comFundo && !temConteudo(el)) { paineis.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]} ${Math.round(r.width)}×${Math.round(r.height)} vazio`); continue; }
      // a linha alta (flex em linha ou grade) cujos filhos à vista deixam um lado vazio de 150 ou mais
      if ((s.display === 'flex' && !s.flexDirection.startsWith('column')) || s.display === 'grid') {
        const fs = [...el.children].filter((x) => vis(x) && temConteudo(x)).map((x) => x.getBoundingClientRect());
        if (!fs.length) continue;
        const usado = Math.max(...fs.map((q) => q.right)) - r.left;
        if (r.width - usado >= 150 && fs.every((q) => q.height >= 150)) paineis.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]} ${Math.round(r.width - usado)} px vazios ao lado`);
      }
    }
    // ---- (4) dito uma vez: nomes iguais em vizinhos, contagens repetidas e números diferentes da mesma coisa ----
    const NOMES = 'h1, h2, h3, legend, .cartao-titulo, .cartao-titulo-18, [role=tab], [data-componente="pilula"], [data-componente="pilula-de-conversas"], [data-nome-de-grupo], .rotulo, .linha-rotulo, .rotulo-cfg > p, .rotulo-esq, .titulo-item, li strong, .grupo-nome';
    // os nomes de lugar (aba, pílula, título, nome de grupo): entre eles, um nome que contém o outro também é repetição (a
    // palavra da aba de cima na aba de baixo); o rótulo de um campo que qualifica o título do grupo («Título do
    // compromisso» sob «Compromisso») não é
    // (o título h1 a h3 conta só quando é igual: o nome de uma campanha, escrito por quem usa, pode conter a palavra de uma aba)
    const LUGAR = '[role=tab], [data-componente="pilula"], [data-componente="pilula-de-conversas"], [data-nome-de-grupo]';
    // (a contagem fica de fora: ela se mede abaixo; o nome escrito por quem usa só conta quando é igual, não por conter
    // uma palavra do sistema)
    const nomes = [...raiz.querySelectorAll(NOMES)].filter((x) => vis(x) && !x.closest('header.topo, .topo') && x.textContent.trim().length >= 3 && !/\d/.test(x.textContent))
      .map((x) => ({ el: x, t: norm(x.textContent), r: x.getBoundingClientRect(), deQuemUsa: !!x.closest('[data-de-quem-usa]') || !!x.querySelector('[data-de-quem-usa]'), cartao: x.closest('[data-componente="cartao"], [data-componente="cartao-de-ajustes"], .msg-cartao, li'), coluna: x.closest('.pagina > *') }));
    // vizinhos: no mesmo cartão, ou na mesma coluna da página a menos de 160 px um do outro
    const perto = (a, b) => (a.cartao && a.cartao === b.cartao) || (a.coluna && a.coluna === b.coluna && Math.min(Math.abs(a.r.top - b.r.bottom), Math.abs(b.r.top - a.r.bottom), Math.abs(a.r.top - b.r.top)) < 160);
    const palavras = (t) => t.split(/[^a-zà-úç0-9]+/).filter(Boolean);
    const iguaisVizinhos = [];
    for (let i = 0; i < nomes.length; i++) for (let j = i + 1; j < nomes.length; j++) {
      const a = nomes[i]; const b = nomes[j];
      if (a.el.contains(b.el) || b.el.contains(a.el) || !perto(a, b)) continue;
      // a página de um ajuste: o título e o nome do controle dela repetem o nome, como na referência medida (a página de um
      // ajuste só, medida em 25/11/2026, ponto 4: «o controle repete o nome em poucas palavras»)
      const pag = a.el.closest('[data-pagina-do-ajuste]');
      if (pag && pag === b.el.closest('[data-pagina-do-ajuste]') && (a.el.matches('h1') || b.el.matches('h1'))) continue;
      const pa = palavras(a.t); const pb = palavras(b.t);
      const [cur, lon] = pa.length <= pb.length ? [pa, pb] : [pb, pa];
      const contem = !a.deQuemUsa && !b.deQuemUsa && a.el.matches(LUGAR) && b.el.matches(LUGAR) && cur.length && cur.length <= 3 && lon.length <= 5 && cur.join(' ').length >= 5 && ` ${lon.join(' ')} `.includes(` ${cur.join(' ')} `);
      // o rótulo do mesmo campo em linhas repetidas de um formulário (o Tipo de cada passo, o limite de cada tipo de conta)
      // nomeia o campo da linha dele, e não conta como repetição
      const rotulo = (x) => x.el.matches('label, .rotulo');
      if (rotulo(a) && rotulo(b)) continue;
      if (a.t === b.t || contem) iguaisVizinhos.push(`${a.t.slice(0, 40)} | ${b.t.slice(0, 40)}`);
    }
    const contagens = [];
    const singular = (w) => w.replace(/(ões|ães)$/, 'ão').replace(/is$/, 'l').replace(/s$/, '');
    for (const el of raiz.querySelectorAll('h1, h2, h3, p, span, strong, button, [role=tab]')) {
      if (!vis(el) || el.closest('.topo, header.topo, [data-de-quem-usa], .nota, .balao, .trecho') || [...el.children].some((x) => vis(x) && !x.matches('strong, span.contagem, span'))) continue;
      const t = norm(el.textContent); if (t.length > 40) continue;
      let m = /^(\d+)\s+([a-zà-úç]+)$/.exec(t) || null; let n; let w;
      // (o nome no singular com um número depois é ordem, não contagem: Passo 1, Passo 2)
      if (m) { n = m[1]; w = m[2]; } else if ((m = /^([a-zà-úç]+s)\s*\((\d+)\)$/.exec(t)) || (m = /^([a-zà-úç]+s)\s+(\d+)$/.exec(t))) { n = m[2]; w = m[1]; } else continue;
      contagens.push({ coisa: singular(w), n, el });
    }
    const contagemDuasVezes = []; const numerosDiferentes = [];
    for (let i = 0; i < contagens.length; i++) for (let j = i + 1; j < contagens.length; j++) {
      const a = contagens[i]; const b = contagens[j]; if (a.coisa !== b.coisa || a.el.contains(b.el) || b.el.contains(a.el)) continue;
      (a.n === b.n ? contagemDuasVezes : numerosDiferentes).push(`${a.coisa}: ${a.n} e ${b.n}`);
    }
    // ---- (5) o dado comum no alto da lista, e o dado igual em todos os itens que outro lugar da tela diz ----
    const listas = [...raiz.querySelectorAll('ul, ol')].filter((u) => vis(u) && !u.closest('.topo, nav'));
    const blocosComuns = [];
    for (const u of listas) {
      const ant = u.previousElementSibling;
      if (!ant || !vis(ant) || ant.matches('h1, h2, h3, .cabeca-lista, .abas, .pilulas') || ant.querySelector('h1, h2, h3, button, input, select, label, a')) continue;
      const ps = [...ant.children].filter((x) => vis(x) && x.textContent.trim());
      if (ant.matches('[data-dado-comum-de]') || (ps.length >= 2 && ps.every((x) => x.matches('p') && x.textContent.trim().length <= 80))) blocosComuns.push({ el: ant, linhas: ps.map((x) => norm(x.textContent)) });
    }
    const outrosTextos = (fora) => [...raiz.querySelectorAll('h1, h2, h3, [role=tab], [data-componente="pilula"], [data-componente="pilula-de-conversas"], .cartao-titulo, .rotulo-esq, button, .linha-rotulo, .linha-valor, .valor-cfg, [aria-current="true"], [aria-selected="true"], [aria-pressed="true"]')]
      .filter((x) => vis(x) && !fora.some((f) => f.contains(x)) && !x.closest('.topo')).map((x) => norm(x.textContent).replace(/\s*\(?\d+\)?$/, ''));
    const ditoNoutroLugar = (linha, fora) => { const os = outrosTextos(fora); return os.some((o) => o.length >= 3 && (o === linha || (o.length >= 5 && linha.includes(o) && o.split(' ').length >= 1 && linha.split(' ').length <= 6))); };
    const comumDitoFora = [];
    for (const b of blocosComuns) for (const l of b.linhas) if (ditoNoutroLugar(l, [b.el])) comumDitoFora.push(l.slice(0, 60));
    // o dado igual em todos os itens de uma lista (dois ou mais) que outro lugar da tela diz
    const igualDitoFora = []; const iguaisNosItens = [];
    for (const u of listas) {
      const its = [...u.children].filter((x) => x.tagName === 'LI' && vis(x) && !x.matches('.item-vazio, [data-componente="item-vazio"]'));
      if (its.length < 2) continue;
      const ls = its.map((it) => new Set([...it.querySelectorAll('p, span, strong')].filter((x) => vis(x) && !ehControle(x) && !x.closest('[data-de-quem-usa], .nota, .balao, .trecho') && ![...x.children].some((y) => vis(y) && y.matches('p, div'))).map((x) => norm(x.textContent)).filter((k) => k.length >= 3)));
      for (const k of ls[0]) if (ls.every((s) => s.has(k))) { iguaisNosItens.push(k.slice(0, 60)); if (ditoNoutroLugar(k, its)) igualDitoFora.push(k.slice(0, 60)); }
    }
    // ---- (6) forma de controle ----
    const nomeValor = [];
    for (const el of raiz.querySelectorAll('p, span, div')) {
      if (!vis(el) || ehControle(el) || el.closest('li, dialog, [data-de-quem-usa], .nota, .balao') || [...el.children].some((x) => vis(x) && !x.matches('strong, span, b'))) continue;
      const t = (el.textContent || '').replace(/\s+/g, ' ').trim();
      if (!/^[^:]{3,40}:\s*[^:]{1,40}$/.test(t)) continue;
      // na linha de uma cabeça de lista ou de uma fila de controles (o lugar de um controle)
      const fila = el.closest('.cabeca-lista, .acoes, .pilulas, .msg-cabeca, .msg-filtros');
      if (fila && fila.querySelector('button, input, select, a')) nomeValor.push(t.slice(0, 60));
    }
    const linhasCurtas = [];
    for (const it of raiz.querySelectorAll('li')) {
      if (!vis(it) || it.closest('.topo, nav, dialog') || it.querySelector('li')) continue;
      const ri = it.getBoundingClientRect();
      // a linha desenhada no próprio item (::after ou ::before, posta de lado a lado): para antes do fim se o lado direito dela
      // fica a mais de 24 px da borda do item
      let achou = false;
      for (const ps of ['::after', '::before']) {
        const q = getComputedStyle(it, ps);
        if (q.content && q.content !== 'none' && (parseFloat(q.borderBottomWidth) > 0 || parseFloat(q.borderTopWidth) > 0) && q.position === 'absolute') {
          const dir = parseFloat(q.right); if (!Number.isNaN(dir) && dir > 24) { linhasCurtas.push(`linha do item para ${Math.round(dir)} px antes do fim`); achou = true; }
        }
      }
      if (achou) continue;
      for (const x of [...it.querySelectorAll('*')]) {
        if (!vis(x) || x.matches('input, textarea, select, button, a, hr') || x.closest('button, a')) continue;
        const s = getComputedStyle(x);
        const lado = parseFloat(s.borderLeftWidth) > 0 || parseFloat(s.borderRightWidth) > 0;
        if (lado || !(parseFloat(s.borderBottomWidth) > 0 || parseFloat(s.borderTopWidth) > 0)) continue;
        // a linha que para antes do fim do item (antes dos botões): na referência medida, ela vai até a borda direita
        const r = x.getBoundingClientRect();
        if (r.right < ri.right - 24) { linhasCurtas.push(`${Math.round(r.width)} de ${Math.round(ri.width)}, para ${Math.round(ri.right - r.right)} px antes do fim`); break; }
      }
    }
    const vazioJuntoDeCriar = [];
    for (const v of raiz.querySelectorAll('.vazio, [data-componente="estado-vazio"]')) {
      if (!vis(v)) continue;
      const c = v.closest('[data-componente="cartao"], [data-componente="cartao-de-ajustes"], [data-pagina-do-ajuste]'); if (!c) continue;
      // o campo e o controle que cria o primeiro item (pôr, acrescentar, adicionar, criar, importar, incluir) no mesmo cartão
      const campo = [...c.querySelectorAll('input:not([type=search]):not([type=checkbox]):not([type=file]), textarea')].some(vis);
      const cria = [...c.querySelectorAll('button, a')].some((b) => vis(b) && /^\+?\s*(pôr|por|acrescentar|adicionar|criar|nov[ao]|importar|incluir)\b/i.test(norm(b.textContent)));
      if (campo && cria) vazioJuntoDeCriar.push(norm(v.textContent).slice(0, 60));
    }
    // ---- (7) frases com a marca de estado de texto fixo ----
    const VERBO = /\b(é|são|está|estão|fica|ficam|sai|saem|roda|rodam|vale|valem|vai|vão|pode|podem|tem|têm|há|faz|fazem|abre|mostra|guarda|manda|espera|esperam|liga|ligam|usa|usam|lê|leem|volta|voltam|para|conta|entra|precisa|falta|aceita|responde|cria|aparece|continua|passa|muda|grava|tira|põe|traz|confere|marca|vem|chega|deixa|envia|recebe|age|agem|segue|seguem|serve|permite|tenta|começa|termina|dá|nasce|sobe|propõe|lida|lido|feito|feitos|escolhe|decide|pergunta|preenche|busca)\b|[a-zà-ú]{3,}(ar|er|ir)\b/i;
    const frasesFixas = [];
    const normLit = (t) => t.replace(/\s+/g, ' ').replace(/\d+/g, 'N').trim().toLowerCase().replace(/[.:]$/, '');
    for (const el of raiz.querySelectorAll('[data-frase-funcao="estado"]')) {
      if (!vis(el) || el.closest('li') && el.closest('li').matches('[data-componente="item-vazio"]')) continue;
      if ([...el.querySelectorAll('[data-frase-funcao="estado"]')].some(vis)) continue; // a frase é a de dentro
      const t = (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
      if (t.split(' ').length < 3 || !VERBO.test(t)) continue;
      const fixa = t.split(/(?<=[.:])\s+/).every((p) => LITS.has(normLit(p))) || LITS.has(normLit(t));
      if (fixa) frasesFixas.push({ texto: t.slice(0, 160), vazio: !!el.closest('.vazio, [data-componente="estado-vazio"]') || /^(nenhum|nenhuma|nada|sem)\b/i.test(t) });
    }
    return {
      caixas_vazias: caixasVazias, caixas_nome_so_leitor: nomeSoLeitor, cabecas_titulo_com_texto: cabecas,
      colunas_vazias: colunasVazias, conteudo_deslocado: deslocado, paineis_vazios: paineis,
      nomes_iguais_vizinhos: iguaisVizinhos, contagens_duas_vezes: contagemDuasVezes, numeros_diferentes: numerosDiferentes,
      blocos_dado_comum: blocosComuns.map((b) => b.linhas.join(' / ').slice(0, 120)), comum_dito_noutro_lugar: comumDitoFora,
      iguais_nos_itens: iguaisNosItens, iguais_ditos_noutro_lugar: igualDitoFora,
      nome_valor_sem_toque: nomeValor, linhas_que_nao_atravessam: linhasCurtas, vazio_junto_de_criar: vazioJuntoDeCriar,
      frases_estado_fixas: frasesFixas,
    };
  }, literais);
  // a cabeça do cartão na largura mínima (1024): texto da cabeça que quebra em mais de uma linha
  const antes = page.viewportSize();
  let quebras = [];
  try {
    await page.setViewportSize({ width: 1024, height: antes ? antes.height : 800 }); await page.waitForTimeout(80);
    quebras = await page.evaluate(() => {
      const vis = (el) => { const r = el.getBoundingClientRect(); if (r.width < 1 || r.height < 1) return false; for (let x = el; x && x.nodeType === 1; x = x.parentElement) { const s = getComputedStyle(x); if (s.display === 'none' || s.visibility === 'hidden') return false; } return !el.closest('.so-leitor'); };
      const raiz = document.querySelector('dialog[open]') || document.querySelector('#tela') || document.body;
      const out = [];
      for (const c of raiz.querySelectorAll('[data-componente="cartao"], [data-componente="cartao-de-ajustes"], .msg-cartao')) {
        if (!vis(c)) continue;
        const t = [...c.querySelectorAll('h1, h2, h3, .cartao-titulo, .cartao-titulo-18')].filter((x) => vis(x) && !x.closest('li, dialog'))[0]; if (!t) continue;
        // a cabeça: a linha do título (o bloco pai do título dentro do cartão, quando não é o próprio cartão)
        const cab = t.parentElement && t.parentElement !== c ? t.parentElement : t;
        const rt = t.getBoundingClientRect();
        for (const el of [t, ...cab.querySelectorAll('p, span, strong')]) {
          if (!vis(el) || el.closest('button, a, [role=switch]') || (el !== t && t.contains(el))) continue;
          const r = el.getBoundingClientRect(); if (r.top > rt.bottom + 4 && el !== t) continue;
          const rg = document.createRange(); rg.selectNodeContents(el);
          const tops = new Set([...rg.getClientRects()].filter((q) => q.width > 0).map((q) => Math.round(q.top)));
          if (tops.size > 1) out.push(`${el.textContent.trim().slice(0, 40)} (${tops.size} linhas)`);
        }
      }
      return [...new Set(out)];
    });
  } finally { if (antes) await page.setViewportSize(antes); await page.waitForTimeout(60); }
  return { ...parte1, cabecas_texto_quebrado: quebras };
}

// os números de uma medida, para a tabela de antes e depois
export const COLUNAS_DO_LUGAR = ['caixas_vazias', 'caixas_nome_so_leitor', 'cabecas_titulo_com_texto', 'cabecas_texto_quebrado', 'colunas_vazias', 'conteudo_deslocado', 'paineis_vazios', 'nomes_iguais_vizinhos', 'contagens_duas_vezes', 'numeros_diferentes', 'blocos_dado_comum', 'comum_dito_noutro_lugar', 'iguais_ditos_noutro_lugar', 'nome_valor_sem_toque', 'linhas_que_nao_atravessam', 'vazio_junto_de_criar', 'frases_estado_fixas'];
export function numerosDoLugar(l) {
  if (!l) return null;
  return Object.fromEntries(COLUNAS_DO_LUGAR.map((k) => [k, typeof l[k] === 'number' ? l[k] : (l[k] || []).length]));
}
