// Mede as cópias locais das páginas do LinkedIn guardadas pelo gerente (as referências da parte 6,
// versão 2). Abre cada cópia num navegador sem janela, SEM programas da página e sem rede, salvo as folhas
// de estilo e fontes do servidor de arquivos estáticos do LinkedIn (static.licdn.com) que a cópia aponta:
// sem elas, as dez cópias abrem sem estilo (medido em 20/11/2026). Nada de cookie, imagem, programa ou
// página do LinkedIn é pedido. Lê de cada elemento a caixa e os estilos computados, e de novo com os estados
// ao passar o mouse, ao clicar e com foco forçados pelo protocolo do navegador.
//
// A SAÍDA TRAZ OS TEXTOS DAS PÁGINAS (nomes e conversas reais): vai para uma pasta FORA do repositório.
// O que entra no repositório sai daqui por testes/recortar-medidas.mjs, sem nenhum texto.
//
// Uso: node testes/medir-paginas.mjs <pasta das cópias> <pasta de saída fora do repositório>
import { chromium } from 'playwright-core';
import { acharChromium } from './medir-referencias.mjs';
import fs from 'node:fs'; import path from 'node:path';
const D = process.argv[2], OUT = process.argv[3];
const b = await chromium.launch({ executablePath: acharChromium(), headless: true });
const PROPS = ['display','position','background-color','color','font-family','font-size','font-weight','line-height','border-top-width','border-top-style','border-top-color','border-bottom-width','border-bottom-style','border-bottom-color','border-left-width','border-left-style','border-left-color','border-right-width','border-top-left-radius','border-bottom-left-radius','box-shadow','padding-top','padding-right','padding-bottom','padding-left','margin-top','margin-right','margin-bottom','margin-left','row-gap','column-gap','transition','outline-style','outline-width','outline-color','outline-offset','text-decoration-line','cursor','letter-spacing','opacity','overflow-y','min-height','height','width','flex-direction','align-items','justify-content'];
async function ler(page, sel) {
  return page.evaluate(({ PROPS }) => {
    const out = [];
    let n = 0;
    for (const el of document.querySelectorAll('body *')) {
      const r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) continue;
      const s = getComputedStyle(el);
      if (s.display === 'none' || s.visibility === 'hidden') continue;
      const tag = el.tagName.toLowerCase();
      if (['script','style','link','meta','path','g','use','defs','title','br'].includes(tag)) continue;
      const own = [...el.childNodes].filter(c => c.nodeType === 3).map(c => c.textContent.trim()).join(' ').trim();
      const st = {}; for (const p of PROPS) st[p] = s.getPropertyValue(p);
      el.dataset.mid = String(n);
      out.push({ id: n++, tag, role: el.getAttribute('role') || '', aria: (el.getAttribute('aria-label') || '').slice(0, 80), type: el.getAttribute('type') || '', texto: own.slice(0, 80),
        x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), st,
        pai: el.parentElement && el.parentElement.dataset.mid ? Number(el.parentElement.dataset.mid) : null });
      // os pseudo-elementos desenhados (o trilho e o botão redondo do interruptor, a seta, a barra do escolhido): cada
      // um entra como filho do elemento, com a caixa medida pelo estilo computado (largura, altura e posição dele)
      const meu = n - 1;
      for (const ps of ['::before', '::after']) {
        const q = getComputedStyle(el, ps);
        if (!q || q.content === 'none' || q.content === 'normal' || q.display === 'none') continue;
        const stp = {}; for (const p of PROPS) stp[p] = q.getPropertyValue(p);
        for (const p of ['width', 'height', 'top', 'left', 'right', 'bottom', 'transform', 'content']) stp[p] = q.getPropertyValue(p);
        out.push({ id: n++, tag: ps, role: '', aria: '', type: '', texto: '', x: Math.round(r.x), y: Math.round(r.y), w: parseFloat(q.width) || 0, h: parseFloat(q.height) || 0, st: stp, pai: meu });
      }
    }
    return out;
  }, { PROPS });
}
for (const f of fs.readdirSync(D).filter(x => x.endsWith('.html')).sort()) {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, javaScriptEnabled: false });
  const page = await ctx.newPage();
  await page.route('**/*', (r) => { const u = r.request().url(); const t = r.request().resourceType();
    if (u.startsWith('file:') || (/^https:\/\/static\.licdn\.com\//.test(u) && (t === 'stylesheet' || t === 'font'))) return r.continue(); return r.abort(); });
  await page.goto('file://' + path.join(D, f), { waitUntil: 'load', timeout: 60000 });
  await page.waitForTimeout(1200);
  const base = await ler(page);
  // estados forçados nos botões, links-botão, abas, campos
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('DOM.enable'); await cdp.send('CSS.enable');
  const { root } = await cdp.send('DOM.getDocument', { depth: -1 });
  const alvo = 'button, button *, a, a *, [role=tab], [role=tab] *, [role=button], [role=button] *, input, textarea, select, label, label *, li, [role=checkbox]';
  const { nodeIds } = await cdp.send('DOM.querySelectorAll', { nodeId: root.nodeId, selector: alvo });
  const estados = {};
  for (const est of [['hover'], ['hover','active'], ['focus','focus-visible']]) {
    for (const id of nodeIds) await cdp.send('CSS.forcePseudoState', { nodeId: id, forcedPseudoClasses: est }).catch(()=>{});
    await page.waitForTimeout(500);
    const v = await ler(page);
    estados[est.join('+')] = v.filter((e, k) => base[k] && JSON.stringify(e.st) !== JSON.stringify(base[k].st)).map(e => ({ id: e.id, dif: Object.fromEntries(Object.entries(e.st).filter(([p, x]) => base[e.id] && base[e.id].st[p] !== x)) }));
    for (const id of nodeIds) await cdp.send('CSS.forcePseudoState', { nodeId: id, forcedPseudoClasses: [] }).catch(()=>{});
  }
  fs.writeFileSync(path.join(OUT, f.replace('.html', '.json')), JSON.stringify({ pagina: f, base, estados }));
  console.log(f, base.length, Object.entries(estados).map(([k, v]) => k + ':' + v.length).join(' '));
  await ctx.close();
}
await b.close();
