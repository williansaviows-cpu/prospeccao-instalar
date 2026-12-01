// A medida da FUNÇÃO nas cópias das páginas de referência guardadas pelo gerente (ordem prospeccao-desenho-cortes-e-funcao@1,
// passo A). Abre cada cópia como testes/medir-paginas.mjs abre (sem programas da página, sem rede além das folhas de estilo
// e das fontes do servidor de arquivos estáticos que a cópia aponta) e conta, SEM GRAVAR TEXTO NENHUM:
//   - em cada lista (ul, ol ou tabela com dois ou mais itens à vista): quantas linhas de texto cada item tem; quantos itens
//     têm menos linhas que o item mais cheio da mesma lista (o dado que falta não ganha linha) e quantos mostram uma marca
//     de dado ausente («—», «não informado» e afins); quantos itens dizem um texto duas vezes; quantos dados são iguais em
//     todos os itens;
//   - a barra de atos de uma lista com caixa de marcar: se existe sem linha marcada e com linha marcada, quantos atos ela
//     traz em cada caso e quantos estão apagados (sem poder tocar);
//   - as palavras de texto de apoio (o parágrafo que não é nome, título, rótulo, valor, item de lista nem controle) por
//     página de ajustes e por lista;
//   - os controles de ajuda junto de campo (link ou ícone de ajuda dentro de uma linha de ajuste ou de um item).
// Grava desenho/medidas/paginas/funcao-da-referencia.json, só com números, na forma N de M lugares achados.
// Uso: node testes/medir-funcao-da-referencia.mjs <pasta da caixa do gerente com design/>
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
      // na referência o nome do item é um link: o texto de link conta como dado; o de botão, caixa e interruptor, não
      const ehControle = (el) => !!el.closest('button, select, option, label, [role=button], [role=switch], [role=checkbox]');
      const norm = (t) => String(t || '').replace(/\s+/g, ' ').trim().toLowerCase();
      const linhasDe = (item) => {
        const grupos = new Map();
        const w = document.createTreeWalker(item, NodeFilter.SHOW_TEXT);
        for (let n = w.nextNode(); n; n = w.nextNode()) {
          const t = n.textContent.replace(/\s+/g, ' ').trim(); if (!t) continue;
          const el = n.parentElement; if (!el || !vis(el) || el.closest('svg, script, style')) continue;
          let bl = el; while (bl !== item && bl.parentElement && getComputedStyle(bl).display.startsWith('inline') && !bl.matches('button, a, label')) bl = bl.parentElement;
          const g = grupos.get(bl) || { texto: '', controle: ehControle(el) }; g.texto = `${g.texto} ${t}`.trim(); grupos.set(bl, g);
        }
        return [...grupos.values()];
      };
      const AUSENTE = /^[—–-]$|\b(não informad[oa]|não disponível|sem informação|desconhecid[oa]|n\/a)\b/i;
      // as listas: ul/ol com 2+ li à vista, e tabelas com 2+ linhas de corpo à vista
      const listas = [];
      for (const l of document.querySelectorAll('ul, ol, tbody')) {
        const its = [...l.children].filter((x) => (x.tagName === 'LI' || x.tagName === 'TR') && vis(x) && x.textContent.trim());
        if (its.length < 2 || l.closest('nav, header, footer, [role=navigation]')) continue;
        const ls = its.map((it) => linhasDe(it));
        const dados = ls.map((x) => x.filter((g) => !g.controle).map((g) => norm(g.texto)).filter((k) => k.length >= 2));
        const max = Math.max(...dados.map((d) => d.length));
        const iguais = dados[0].filter((k) => dados.every((d) => d.includes(k))).length;
        listas.push({ itens: its.length, linhas_min: Math.min(...dados.map((d) => d.length)), linhas_max: max,
          itens_com_linha_a_menos: dados.filter((d) => d.length < max).length,
          itens_com_marca_de_ausente: ls.filter((x) => x.some((g) => !g.controle && AUSENTE.test(g.texto))).length,
          itens_com_texto_repetido: dados.filter((d) => new Set(d).size < d.length).length,
          dados_iguais_em_todos: iguais });
      }
      // a barra de atos de uma lista com caixa de marcar: a fila de controles logo acima da tabela que tem caixa de marcar
      let barra = null;
      const tab = [...document.querySelectorAll('table')].find((t) => vis(t) && t.querySelector('input[type=checkbox], [role=checkbox], label'));
      if (tab) {
        const r = tab.getBoundingClientRect();
        // a menor caixa logo acima da tabela que tem um ato e a caixa de selecionar todos
        const candidatos = [...document.querySelectorAll('ul, div')].filter((x) => vis(x) && !x.contains(tab) && x.querySelector('button') && x.querySelector('input[type=checkbox]') && Math.abs(x.getBoundingClientRect().bottom - r.top) < 80 && x.getBoundingClientRect().bottom <= r.top + 2);
        const bar = candidatos.sort((a, c) => a.getBoundingClientRect().height - c.getBoundingClientRect().height)[0];
        const marcadas = [...tab.querySelectorAll('input[type=checkbox]')].filter((c) => c.checked).length
          + [...tab.querySelectorAll('tr')].filter((tr) => /selected|checked/i.test(tr.className) || tr.getAttribute('aria-selected') === 'true').length;
        if (bar) {
          const atos = [...bar.querySelectorAll('button')].filter(vis);
          barra = { existe: true, altura: Math.round(bar.getBoundingClientRect().height), atos: atos.length, apagados: atos.filter((x) => x.disabled || x.getAttribute('aria-disabled') === 'true').length, com_selecionar_todos: !!bar.querySelector('input[type=checkbox], label'), linhas_marcadas_lidas: marcadas };
        } else barra = { existe: false, linhas_marcadas_lidas: marcadas };
      }
      // o texto de apoio: parágrafos à vista que não estão em item de lista, controle, título nem cabeçalho de página
      // (na página de um ajuste só, a frase mora no mesmo item de lista que o título e o controle: conta o parágrafo que não
      // é nome de controle; a coluna de navegação, feita de links, fica de fora)
      const apoio = [...document.querySelectorAll('p, span, div')].filter((x) => vis(x) && !x.closest('tr, button, a, label, h1, h2, h3, nav, header, footer, select, [role=switch]') && !(x.closest('li') && x.closest('li').querySelector('a') && !x.closest('li').querySelector('input, select, [role=switch], h2, h3')) && [...x.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim().split(/\s+/).length >= 4));
      const palavras = apoio.reduce((n, x) => n + [...x.childNodes].filter((c) => c.nodeType === 3).map((c) => c.textContent.trim()).join(' ').split(/\s+/).filter(Boolean).length, 0);
      // o controle de ajuda junto de campo: link ou ícone de ajuda dentro de um item ou de uma linha de ajuste
      const ajudaJunto = [...document.querySelectorAll('li a, li button, tr a, [role=switch] ~ a, label ~ a')].filter((x) => vis(x) && /saiba mais|saber mais|learn more/i.test(x.textContent + ' ' + (x.getAttribute('aria-label') || ''))).length;
      const ajudaNaPagina = [...document.querySelectorAll('a, button')].filter((x) => vis(x) && !x.closest('nav, header, footer') && /saiba mais|saber mais|learn more/i.test(x.textContent + ' ' + (x.getAttribute('aria-label') || ''))).length;
      return { listas, barra, palavras_de_apoio: palavras, paragrafos_de_apoio: apoio.length, ajuda_junto_de_campo: ajudaJunto, links_de_saber_mais_na_pagina: ajudaNaPagina };
    });
    saida.paginas[`${pasta.split('/').pop()}/${f}`] = m;
    await ctx.close();
  }
}
await b.close();
// o resumo na forma N de M lugares achados
const pgs = Object.entries(saida.paginas);
const listas = pgs.flatMap(([, m]) => m.listas);
const ajustes = pgs.filter(([k]) => k.startsWith('paginas-ajustes/'));
saida.resumo = {
  listas_achadas: `${listas.length} listas em ${pgs.filter(([, m]) => m.listas.length).length} de ${pgs.length} páginas`,
  dado_que_falta: `${listas.filter((l) => l.itens_com_linha_a_menos > 0).length} de ${listas.length} listas têm item com linha a menos (o dado que falta não ganha linha); itens com marca de dado ausente: ${listas.reduce((n, l) => n + l.itens_com_marca_de_ausente, 0)} de ${listas.reduce((n, l) => n + l.itens, 0)}`,
  texto_repetido_no_item: `${listas.reduce((n, l) => n + l.itens_com_texto_repetido, 0)} de ${listas.reduce((n, l) => n + l.itens, 0)} itens`,
  dados_iguais_em_todos: `${listas.filter((l) => l.dados_iguais_em_todos > 0).length} de ${listas.length} listas com um dado igual em todos os itens`,
  barra_de_atos: Object.fromEntries(pgs.filter(([, m]) => m.barra).map(([k, m]) => [k, m.barra])),
  palavras_de_apoio_por_pagina_de_ajustes: Object.fromEntries(ajustes.map(([k, m]) => [k, m.palavras_de_apoio])),
  palavras_de_apoio_por_lista: Object.fromEntries(pgs.filter(([k]) => k.startsWith('paginas-secoes-e-listas/')).map(([k, m]) => [k, m.palavras_de_apoio])),
  ajuda_junto_de_campo: `${pgs.reduce((n, [, m]) => n + m.ajuda_junto_de_campo, 0)} controles em ${pgs.length} páginas; links de saber mais fora de item: ${pgs.reduce((n, [, m]) => n + m.links_de_saber_mais_na_pagina, 0)}`,
};
const destino = path.join(app, 'desenho', 'medidas', 'paginas', 'funcao-da-referencia.json');
fs.writeFileSync(destino, JSON.stringify(saida, null, 1));
console.log(JSON.stringify(saida.resumo, null, 1));
