// Mede páginas PÚBLICAS dos sites de referência (D75) num navegador sem janela, sem conta, sem clicar,
// sem digitar e sem enviar nada. Lê os estilos computados dos componentes e, para cada botão, o estado
// ao passar o mouse e ao clicar FORÇADO pelo protocolo do navegador (CSS.forcePseudoState), sem clique
// de verdade. Grava um arquivo por página em ../desenho/medidas/, com o endereço e a hora.
//
// Uso: node testes/medir-referencias.mjs   (o navegador sem janela vem de PROSPECCAO_CHROMIUM, ou do
// cache do Playwright do usuário)
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const saida = path.join(aqui, '..', 'desenho', 'medidas');

export function acharChromium() {
  if (process.env.PROSPECCAO_CHROMIUM) return process.env.PROSPECCAO_CHROMIUM;
  const base = path.join(os.homedir(), 'Library', 'Caches', 'ms-playwright');
  const pastas = fs.existsSync(base) ? fs.readdirSync(base).filter((p) => p.startsWith('chromium_headless_shell-')).sort().reverse() : [];
  for (const p of pastas) {
    const exe = path.join(base, p, 'chrome-headless-shell-mac-arm64', 'chrome-headless-shell');
    if (fs.existsSync(exe)) return exe;
  }
  throw new Error('navegador sem janela não achado: defina PROSPECCAO_CHROMIUM');
}

const PAGINAS = [
  { nome: 'linkedin-entrar', url: 'https://www.linkedin.com/login' },
  { nome: 'linkedin-inicio-publico', url: 'https://www.linkedin.com/' },
  { nome: 'youtube-inicio', url: 'https://www.youtube.com/' },
  { nome: 'facebook-entrar', url: 'https://www.facebook.com/' },
  { nome: 'instagram-entrar', url: 'https://www.instagram.com/accounts/login/' },
  { nome: 'whatsapp-web', url: 'https://web.whatsapp.com/', espera: 15000 },
];

const PROPS = ['background-color', 'color', 'font-family', 'font-size', 'font-weight', 'line-height', 'border-top', 'border-bottom',
  'border-radius', 'box-shadow', 'padding', 'margin', 'height', 'width', 'transition', 'outline', 'text-decoration-line', 'cursor', 'letter-spacing'];

async function lerElementos(page) {
  return page.evaluate((PROPS) => {
    const est = (el) => { const s = getComputedStyle(el); const o = {}; for (const p of PROPS) o[p] = s.getPropertyValue(p); return o; };
    const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'; };
    const texto = (el) => (el.innerText || el.value || el.getAttribute('aria-label') || '').trim().slice(0, 40);
    const pegar = (sel, max) => [...document.querySelectorAll(sel)].filter(vis).slice(0, max).map((el, i) => {
      el.setAttribute('data-medida', sel.replace(/[^a-z]/g, '') + i);
      return { marca: el.getAttribute('data-medida'), tag: el.tagName.toLowerCase(), texto: texto(el), estilo: est(el) };
    });
    const corpo = est(document.body);
    const html = est(document.documentElement);
    return {
      corpo, html,
      botoes: pegar('button, a[role=button], [role=button], input[type=submit]', 40),
      campos: pegar('input[type=text], input[type=email], input[type=password], input:not([type]), textarea', 10),
      links: pegar('a[href]', 25),
      titulos: pegar('h1, h2, h3', 10),
      separadores: pegar('hr', 5),
      icones: pegar('svg', 20).map((x) => ({ ...x, estilo: { width: x.estilo.width, height: x.estilo.height, color: x.estilo.color } })),
    };
  }, PROPS);
}

async function forcado(page, cdp, marca, estados) {
  const { root } = await cdp.send('DOM.getDocument', { depth: -1 });
  const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector: `[data-medida="${marca}"]` });
  if (!nodeId) return null;
  await cdp.send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: estados });
  await page.waitForTimeout(400); // deixa a transição terminar
  const v = await page.evaluate(({ marca, PROPS }) => {
    const el = document.querySelector(`[data-medida="${marca}"]`);
    const s = getComputedStyle(el); const o = {}; for (const p of PROPS) o[p] = s.getPropertyValue(p); return o;
  }, { marca, PROPS });
  await cdp.send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: [] });
  await page.waitForTimeout(400);
  return v;
}

async function medir(browser, p) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'pt-BR' });
  const page = await ctx.newPage();
  const r = { site: new URL(p.url).host, endereco: p.url, hora: new Date().toISOString(), janela: '1440x900', como: 'navegador sem janela, sem conta, sem clique, sem digitar; estados :hover/:active/:focus-visible forçados pelo protocolo do navegador (CSS.forcePseudoState)' };
  try {
    const resp = await page.goto(p.url, { waitUntil: 'domcontentloaded', timeout: 45000 });
    r.status = resp ? resp.status() : null;
    await page.waitForTimeout(p.espera || 4000);
    r.endereco_final = page.url();
    r.titulo = await page.title();
    const el = await lerElementos(page);
    Object.assign(r, el);
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('DOM.enable');
    await cdp.send('CSS.enable');
    for (const b of r.botoes.slice(0, 25)) {
      b.ao_passar_o_mouse = await forcado(page, cdp, b.marca, ['hover']);
      b.ao_clicar = await forcado(page, cdp, b.marca, ['hover', 'active']);
      b.foco_teclado = await forcado(page, cdp, b.marca, ['focus', 'focus-visible']);
    }
    for (const c of r.campos) {
      c.foco = await forcado(page, cdp, c.marca, ['focus', 'focus-visible']);
      c.ao_passar_o_mouse = await forcado(page, cdp, c.marca, ['hover']);
    }
    for (const l of r.links.slice(0, 15)) {
      l.ao_passar_o_mouse = await forcado(page, cdp, l.marca, ['hover']);
    }
    await page.screenshot({ path: path.join(saida, `${p.nome}.png`) });
  } catch (e) {
    r.erro = String(e && e.message || e).slice(0, 300);
  }
  await ctx.close();
  fs.writeFileSync(path.join(saida, `${p.nome}.json`), JSON.stringify(r, null, 1));
  return { nome: p.nome, status: r.status, erro: r.erro, botoes: (r.botoes || []).length, campos: (r.campos || []).length };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  fs.mkdirSync(saida, { recursive: true });
  const browser = await chromium.launch({ executablePath: acharChromium(), headless: true });
  const so = process.argv[2] ? process.argv[2].split(',') : null;
  for (const p of PAGINAS) {
    if (so && !so.includes(p.nome)) continue;
    console.log(JSON.stringify(await medir(browser, p)));
  }
  await browser.close();
}
