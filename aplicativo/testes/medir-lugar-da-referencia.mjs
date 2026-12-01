// A medida do LUGAR de cada coisa nas cópias das páginas de referência guardadas pelo gerente (ordem
// prospeccao-desenho-lugar-de-cada-coisa@1, passo A). Abre cada cópia como testes/medir-paginas.mjs abre (sem programas da
// página, sem rede além das folhas de estilo e das fontes do servidor de arquivos estáticos que a cópia aponta) e grava,
// SEM TEXTO NENHUM, só números e formas:
//   - onde a página põe a contagem de uma lista (no título do cartão, numa aba, noutro lugar) e se a mesma contagem
//     aparece duas vezes;
//   - o que a linha do título de um cartão traz (outro texto na mesma linha, controles na mesma linha, linhas do título);
//   - como a página ocupa a largura (as colunas, a largura de cada uma e se cada uma tem conteúdo);
//   - se a página de mensagens está com uma conversa escolhida (o estado sem conversa escolhida só se mede se a cópia o
//     tiver);
//   - a forma do controle de ordenar uma lista (achado pelo texto, que não é gravado: o tipo do elemento, se é botão e se
//     tem a seta de abrir);
//   - a linha que separa os itens de uma lista: a largura dela diante da largura do item;
//   - a barra de atos da lista com caixa de marcar nos dois estados (lida de funcao-da-referencia.json, a medida da
//     terceira rodada, com o mesmo programa).
// Grava desenho/medidas/paginas/lugar-da-referencia.json, na forma N de M lugares achados.
// Uso: node testes/medir-lugar-da-referencia.mjs <pasta da caixa do gerente com design/>
import { chromium } from 'playwright-core';
import { acharChromium } from './medir-referencias.mjs';
import fs from 'node:fs'; import path from 'node:path';
import { fileURLToPath } from 'node:url';

const app = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const base = process.argv[2];
const PASTAS = ['design/paginas-secoes-e-listas', 'design/paginas-ajustes', 'design/paginas'];
const b = await chromium.launch({ executablePath: acharChromium(), headless: true });
const saida = { hora: new Date().toISOString(), pastas: PASTAS, paginas: {} };
for (const pasta of PASTAS) {
  const D = path.join(base, pasta);
  for (const f of fs.readdirSync(D).filter((x) => x.endsWith('.html')).sort()) {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, javaScriptEnabled: false });
    const page = await ctx.newPage();
    await page.route('**/*', (r) => { const u = r.request().url(); const t = r.request().resourceType();
      if (u.startsWith('file:') || (/^https:\/\/static\.licdn\.com\//.test(u) && (t === 'stylesheet' || t === 'font'))) return r.continue(); return r.abort(); });
    await page.goto('file://' + path.join(D, f), { waitUntil: 'load', timeout: 60000 });
    await page.waitForTimeout(1000);
    const m = await page.evaluate(() => {
      const vis = (el) => { const r = el.getBoundingClientRect(); if (r.width < 1 || r.height < 1) return false; for (let x = el; x && x.nodeType === 1; x = x.parentElement) { const s = getComputedStyle(x); if (s.display === 'none' || s.visibility === 'hidden') return false; } return !el.closest('.visually-hidden, .a11y-text, [class*="visually-hidden"]'); };
      const norm = (t) => String(t || '').replace(/\s+/g, ' ').trim().toLowerCase();
      const ehControle = (el) => !!el.closest('button, a, select, input, [role=button], [role=tab], [role=switch], [role=checkbox]');
      const temConteudo = (el) => { const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); for (let n = w.nextNode(); n; n = w.nextNode()) if (n.textContent.trim() && vis(n.parentElement)) return true; return [...el.querySelectorAll('img, svg, button, input')].some(vis); };
      const principal = document.querySelector('main') || document.body;
      const cartaoDe = (el) => el.closest('section, .artdeco-card, [class*="card"]');
      // ---- a contagem de uma lista ----
      const contagens = [];
      for (const el of principal.querySelectorAll('h1, h2, h3, span, p, button, a, [role=tab]')) {
        if (!vis(el) || el.closest('header, nav[aria-label*="lobal"], footer') || [...el.children].some((x) => vis(x) && !x.matches('span, strong'))) continue;
        const t = norm(el.textContent); if (t.length > 40) continue;
        let mm; let n; let w;
        if ((mm = /^([\d.]+)\s+([a-zà-úç]+)$/.exec(t))) { n = mm[1]; w = mm[2]; } else if ((mm = /^([a-zà-úç ]+?)\s*\(([\d.]+)\)$/.exec(t))) { n = mm[2]; w = mm[1]; } else continue;
        // a cabeça do cartão: o título (h1 a h3) ou o primeiro texto do cartão, no alto dele, com letra de título (18 ou mais)
        const cc = cartaoDe(el); const noAlto = cc && el.getBoundingClientRect().top - cc.getBoundingClientRect().top < 40 && parseFloat(getComputedStyle(el).fontSize) >= 18;
        const lugar = el.closest('[role=tab], [role=tablist], nav') ? 'aba' : (el.matches('h1, h2, h3') || el.closest('h1, h2, h3') || noAlto) ? 'titulo' : 'outro';
        contagens.push({ coisa: w.replace(/s$/, ''), n, lugar });
      }
      const pares = new Map(); for (const c of contagens) { const k = `${c.coisa}|${c.n}`; pares.set(k, (pares.get(k) || 0) + 1); }
      // ---- a linha do título de cada cartão ----
      const titulos = [];
      for (const t of principal.querySelectorAll('h1, h2')) {
        if (!vis(t) || t.closest('li, dialog, header, footer, nav')) continue;
        const c = cartaoDe(t) || t.parentElement; const rt = t.getBoundingClientRect();
        const naLinha = [...c.querySelectorAll('*')].filter((x) => vis(x) && !x.contains(t) && !t.contains(x) && [...x.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && (() => { const r = x.getBoundingClientRect(); return r.top < rt.bottom - 2 && r.bottom > rt.top + 2; })());
        const rg = document.createRange(); rg.selectNodeContents(t);
        titulos.push({ textos_na_linha: naLinha.filter((x) => !ehControle(x)).length, controles_na_linha: [...c.querySelectorAll('button, a')].filter((x) => vis(x) && !t.contains(x) && (() => { const r = x.getBoundingClientRect(); return r.top < rt.bottom && r.bottom > rt.top; })()).length,
          linhas_do_titulo: new Set([...rg.getClientRects()].filter((q) => q.width > 0).map((q) => Math.round(q.top))).size });
      }
      // ---- as colunas da página ----
      const asides = [...document.querySelectorAll('aside')].filter(vis);
      let colunas = [];
      const cont = asides[0] ? asides[0].parentElement : (principal.firstElementChild || principal);
      if (cont) colunas = [...cont.children].filter((x) => vis(x) && x.getBoundingClientRect().width >= 150).map((x) => { const r = x.getBoundingClientRect(); return { x: Math.round(r.left), largura: Math.round(r.width), com_conteudo: temConteudo(x) }; });
      // ---- a conversa escolhida (só na página de mensagens): o painel da conversa com mensagens ----
      const conversaAberta = !!document.querySelector('.msg-s-message-list, [class*="msg-thread"], .msg-convo-wrapper, [class*="message-list"]');
      // ---- o controle de ordenar: achado pelo texto (não gravado) ----
      const ordenar = [...principal.querySelectorAll('button, a, span, p, div, label, select')].filter((x) => vis(x) && /^(classificar|ordenar|sort)\b/i.test(norm(x.textContent)) && norm(x.textContent).length < 60 && ![...x.children].some((y) => /^(classificar|ordenar|sort)\b/i.test(norm(y.textContent)) && y.matches('button, a, select')));
      const formaOrdenar = ordenar.slice(0, 3).map((x) => { const ctl = x.closest('button, a, select, [role=button]') || x.querySelector('button, select, [role=button]'); return { e_controle: !!ctl, tipo: ctl ? ctl.tagName.toLowerCase() : x.tagName.toLowerCase(), com_seta: !!(ctl || x).querySelector('svg'), aria_expanded: ctl ? ctl.hasAttribute('aria-expanded') : false }; });
      // ---- a linha que separa os itens: a largura dela diante do item ----
      const separadores = [];
      for (const l of principal.querySelectorAll('ul, ol')) {
        const its = [...l.children].filter((x) => x.tagName === 'LI' && vis(x)); if (its.length < 2 || l.closest('nav, header, footer')) continue;
        for (const it of its.slice(0, 3)) {
          const ri = it.getBoundingClientRect();
          const comBorda = [it, ...it.querySelectorAll('*')].filter((x) => { if (!vis(x)) return false; const s = getComputedStyle(x); return (parseFloat(s.borderBottomWidth) > 0 || parseFloat(s.borderTopWidth) > 0) && !(parseFloat(s.borderLeftWidth) > 0) && !x.matches('button, a, input'); });
          if (comBorda.length) { const r = comBorda[0].getBoundingClientRect(); separadores.push(Math.round((r.width / ri.width) * 100)); }
        }
      }
      // a linha que separa os itens desenhada como hr (a lista de conexões): começa depois da foto e chega à borda direita
      // do cartão?
      const hrs = [...principal.querySelectorAll('hr')].filter(vis).map((h) => { const c = h.closest('section, [class*="card"]') || h.parentElement; const rc = c.getBoundingClientRect(); const r = h.getBoundingClientRect(); return { recuo_esquerdo: Math.round(r.left - rc.left), chega_a_direita: Math.abs(rc.right - r.right) <= 2 }; });
      return { hrs, contagens: contagens.map(({ lugar }) => lugar), contagem_duas_vezes: [...pares.values()].filter((v) => v > 1).length, titulos, colunas, conversa_aberta: conversaAberta, ordenar: formaOrdenar, separadores_pct_do_item: separadores };
    });
    saida.paginas[`${pasta.split('/').pop()}/${f}`] = m;
    await ctx.close();
  }
}
await b.close();
const pgs = Object.entries(saida.paginas);
const conta = (xs, v) => xs.filter((x) => x === v).length;
const todasContagens = pgs.flatMap(([, m]) => m.contagens);
const tits = pgs.flatMap(([, m]) => m.titulos);
const notif = saida.paginas['paginas/notificacoes.html'];
const msgs = saida.paginas['paginas/mensagens.html'];
const ords = pgs.filter(([, m]) => m.ordenar.length);
const seps = pgs.flatMap(([, m]) => m.separadores_pct_do_item);
let barra = null; try { barra = JSON.parse(fs.readFileSync(path.join(app, 'desenho', 'medidas', 'paginas', 'funcao-da-referencia.json'), 'utf8')).resumo.barra_de_atos; } catch { /* sem a medida da terceira rodada */ }
saida.resumo = {
  contagem_de_lista: `${todasContagens.length} contagens em ${pgs.filter(([, m]) => m.contagens.length).length} de ${pgs.length} páginas: no título ${conta(todasContagens, 'titulo')}, numa aba ${conta(todasContagens, 'aba')}, noutro lugar ${conta(todasContagens, 'outro')}; a mesma contagem duas vezes na página: ${pgs.reduce((n, [, m]) => n + m.contagem_duas_vezes, 0)}`,
  linha_do_titulo: `${tits.length} títulos de cartão em ${pgs.filter(([, m]) => m.titulos.length).length} de ${pgs.length} páginas: com outro texto na mesma linha ${tits.filter((t) => t.textos_na_linha > 0).length} de ${tits.length}; com controle na mesma linha ${tits.filter((t) => t.controles_na_linha > 0).length} de ${tits.length}; título em mais de uma linha ${tits.filter((t) => t.linhas_do_titulo > 1).length} de ${tits.length}`,
  largura_das_notificacoes: notif ? `${notif.colunas.length} colunas (${notif.colunas.map((c) => c.largura).join(', ')} px), com conteúdo ${notif.colunas.filter((c) => c.com_conteudo).length} de ${notif.colunas.length}` : 'não medido (sem a cópia)',
  mensagens_sem_conversa: msgs ? (msgs.conversa_aberta ? `não medido: a cópia está com uma conversa aberta (0 de 1 cópias no estado sem conversa); colunas ${msgs.colunas.map((c) => c.largura).join(', ')} px, com conteúdo ${msgs.colunas.filter((c) => c.com_conteudo).length} de ${msgs.colunas.length}` : `a cópia está sem conversa aberta: colunas ${msgs.colunas.map((c) => c.largura).join(', ')} px`) : 'não medido (sem a cópia)',
  controle_de_ordenar: `achado em ${ords.length} de ${pgs.length} páginas${ords.length ? `: ${ords.map(([k, m]) => `${k.split('/').pop().replace('.html', '')} → ${m.ordenar.map((o) => `${o.tipo}${o.e_controle ? ' (controle' : ' (texto'}${o.com_seta ? ', com seta' : ''}${o.aria_expanded ? ', abre lista' : ''})`).join('; ')}`).join('; ')}` : ''}`,
  linha_que_separa_itens: seps.length ? `${seps.length} itens com linha em ${pgs.filter(([, m]) => m.separadores_pct_do_item.length).length} de ${pgs.length} páginas; a linha atravessa o item inteiro (≥ 95% da largura) em ${seps.filter((p) => p >= 95).length} de ${seps.length}` : 'nenhuma linha de item achada',
  lista_de_conexoes: (() => { const c = saida.paginas['paginas/conexoes.html']; if (!c) return 'não medido (sem a cópia)'; const hs = c.hrs.filter((h) => h.recuo_esquerdo > 0); return `contagem no alto do cartão (${c.contagens.filter((x) => x === 'titulo').length} de ${c.contagens.length}); linhas entre itens ${hs.length}, chegam à borda direita do cartão ${hs.filter((h) => h.chega_a_direita).length} de ${hs.length}, com recuo à esquerda de ${[...new Set(hs.map((h) => h.recuo_esquerdo))].join(', ')} px (depois da foto); o ordenar: ${c.ordenar.map((o) => (o.e_controle ? `controle ${o.tipo}${o.com_seta ? ' com seta' : ''}${o.aria_expanded ? ' que abre lista' : ''}` : 'o nome em texto')).join(' + ')}`; })(),
  linha_hr_entre_itens: (() => { const hs = pgs.flatMap(([, m]) => m.hrs.filter((h) => h.recuo_esquerdo > 0)); return hs.length ? `${hs.length} linhas entre itens (hr com recuo) em ${pgs.filter(([, m]) => m.hrs.some((h) => h.recuo_esquerdo > 0)).length} de ${pgs.length} páginas: chegam à borda direita do cartão ${hs.filter((h) => h.chega_a_direita).length} de ${hs.length}; recuo à esquerda ${[...new Set(hs.map((h) => h.recuo_esquerdo))].join(', ')} px` : 'nenhuma'; })(),
  barra_de_atos: barra || 'não medido (sem funcao-da-referencia.json)',
};
fs.writeFileSync(path.join(app, 'desenho', 'medidas', 'paginas', 'lugar-da-referencia.json'), JSON.stringify(saida, null, 1));
console.log(JSON.stringify(saida.resumo, null, 1));
