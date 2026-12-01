// Ensaio da tela (parte 6): sobe o LinkedIn de mentira e a ponte de ensaio (o motor de verdade, numa
// pasta de dados temporária fora de repositório), percorre cada tela num navegador sem janela com GESTOS
// na tela (cliques e digitação), confere os casos da tela e confere todo estilo computado contra a tabela
// de origem (desenho/origem.json), inclusive ao passar o mouse e ao clicar. Planta um estilo estranho de
// propósito e exige que a conferência o pegue. Guarda uma imagem de cada tela em desenho/telas/.
//
// Uso: node testes/percorrer-telas.mjs   (antes: cargo build --features ensaio --manifest-path aplicativo/Cargo.toml)
// Dois motores de navegador, pela mesma biblioteca: o do Chrome (padrão) e o do Safari, que é o que a janela do
// aplicativo usa no Mac (PROSPECCAO_NAVEGADOR=webkit; o navegador baixado fica em testes/navegadores/, fora do git).
// Com o do Safari, as imagens, a medida do desenho e o placar vão para desenho/telas/webkit/.
// Sai com código 1 se um caso falha ou um estilo sem origem aparece.
import { medirDesenho } from './revisao-de-desenho.mjs';
import { chromium, webkit } from 'playwright-core';
import { acharChromium } from './medir-referencias.mjs';
import { blocoJuncao10 } from './juncao10.mjs';
import { blocoJuncao11 } from './juncao11.mjs';
import { blocoJuncao12 } from './juncao12.mjs';
import { blocoJuncao13 } from './juncao13.mjs';
import { blocoJuncao14 } from './juncao14.mjs';
import { blocoJuncao15 } from './juncao15.mjs';
import { blocoJuncao17 } from './juncao17.mjs';
import { blocoJuncao18 } from './juncao18.mjs';
import { blocoErrosEModelo } from './erros-e-modelo.mjs';
import { blocoComunicacaoENomes } from './comunicacao-e-nomes.mjs';
import { blocoDesenhoRegras } from './desenho-regras.mjs';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { fileURLToPath } from 'node:url';
import { medirFuncao } from './medir-funcao.mjs';
// ordem prospeccao-desenho-telas-nomes-e-textos@2, passo 2: a tela tira a aspa angular de todo texto do sistema (inclusive
// do que vem do motor); para comparar a tela com um texto do motor, o texto do motor perde a aspa do mesmo jeito
const semAspaAngular = (t) => String(t ?? '').replace(/[\u00ab\u00bb]/g, '');

const aqui = path.dirname(fileURLToPath(import.meta.url));
const app = path.join(aqui, '..');
const casa = path.join(app, '..');
const MOTOR = (process.env.PROSPECCAO_NAVEGADOR || 'chromium').toLowerCase();
const SO_ROTINAS = process.env.PROSPECCAO_SO_ROTINAS === '1';
const SO_ACHADOS = process.env.PROSPECCAO_SO_ACHADOS === '1';
const SO_JUNCAO7 = process.env.PROSPECCAO_SO_JUNCAO7 === '1';
const SO_JUNCAO8 = process.env.PROSPECCAO_SO_JUNCAO8 === '1';
const SO_JUNCAO9 = process.env.PROSPECCAO_SO_JUNCAO9 === '1';
const SO_JUNCAO10 = process.env.PROSPECCAO_SO_JUNCAO10 === '1';
const SO_JUNCAO11 = process.env.PROSPECCAO_SO_JUNCAO11 === '1';
const SO_JUNCAO12 = process.env.PROSPECCAO_SO_JUNCAO12 === '1';
const SO_JUNCAO13 = process.env.PROSPECCAO_SO_JUNCAO13 === '1';
const SO_JUNCAO14 = process.env.PROSPECCAO_SO_JUNCAO14 === '1';
const SO_JUNCAO15 = process.env.PROSPECCAO_SO_JUNCAO15 === '1';
const SO_JUNCAO17 = process.env.PROSPECCAO_SO_JUNCAO17 === '1';
const SO_JUNCAO18 = process.env.PROSPECCAO_SO_JUNCAO18 === '1';
// ordem prospeccao-erros-e-modelo-da-ia@1: o bloco das partes não achadas, do motivo sem o envelope e da linha do modelo
const SO_ERROS_E_MODELO = process.env.PROSPECCAO_SO_ERROS_E_MODELO === '1';
const SO_COMUNICACAO = process.env.PROSPECCAO_SO_COMUNICACAO === '1';
const SO_DESENHO = process.env.PROSPECCAO_SO_DESENHO === '1';
// ordem prospeccao-desenho-telas-nomes-e-textos@2: o caminho principal do ensaio sem os blocos que têm instalação própria
// (cada um roda sozinho com a chave dele), para medir durante o trabalho sem rodar o ensaio inteiro
const SO_PRINCIPAL = process.env.PROSPECCAO_SO_PRINCIPAL === '1';
const EH_WEBKIT = MOTOR === 'webkit';
const telasDir = EH_WEBKIT ? path.join(app, 'desenho', 'telas', 'webkit') : path.join(app, 'desenho', 'telas');
// o motor do Safari baixado pela biblioteca do ensaio, na pasta de testes do projeto (fora do git)
function acharWebkit() {
  if (process.env.PROSPECCAO_WEBKIT) return process.env.PROSPECCAO_WEBKIT;
  const base = path.join(aqui, 'navegadores');
  const pastas = fs.existsSync(base) ? fs.readdirSync(base).filter((p) => p.startsWith('webkit-')).sort().reverse() : [];
  for (const p of pastas) { const exe = path.join(base, p, 'pw_run.sh'); if (fs.existsSync(exe)) return exe; }
  throw new Error('o motor do Safari não foi achado em testes/navegadores: rode PLAYWRIGHT_BROWSERS_PATH=testes/navegadores node testes/node_modules/playwright-core/cli.js install webkit');
}
async function abrirNavegador() {
  const b = await (EH_WEBKIT ? webkit.launch({ executablePath: acharWebkit(), headless: true }) : chromium.launch({ executablePath: acharChromium(), headless: true }));
  // ordem prospeccao-desenho-telas-nomes-e-textos@2, passo 6: cada ajuste de Regras tem a página dele, aberta pela linha da
  // seção; todo caso que mexe num ajuste abre a página antes, como a pessoa faz (o ajudante está em comAjustes)
  const nova = b.newPage.bind(b);
  b.newPage = async (...x) => comAjustes(await nova(...x));
  return b;
}
// abre a página do ajuste quando o seletor fala de um ajuste de Regras ([data-item], [data-guardar], [data-chave-item],
// #guardar-<ajuste>) que não está à vista e a linha que o abre está
async function abrirAjusteSePreciso(pg, clique, sel) {
  if (typeof sel !== 'string') return;
  // com um modal aberto, nada muda atrás dele (o caso mede o modal como ele está)
  if (await pg.evaluate(() => !!document.querySelector('dialog[open]')).catch(() => false)) return;
  // passo 10: o formulário da campanha em partes; o campo de uma parte escondida aparece pela aba da parte
  const parteEscondida = await pg.evaluate((sel) => { try { const el = document.querySelector(sel); const p = el && el.closest('[data-parte][hidden]'); return p ? p.dataset.parte : null; } catch { return null; } }, sel).catch(() => null);
  if (parteEscondida) { await clique(`[data-parte-aba="${parteEscondida}"]`); return; }
  // passo 6 (item 3 da fila): com a IA desativada, as formas ficam fechadas até a pessoa ligar a IA (o interruptor liga com
  // a forma usada por último ou abre a escolha); o caso que mexe numa forma liga antes, como a pessoa
  if (/data-ia-(conferir|entrar|sair|usar|campo|cancelar|abrir-de-novo)|#ia-comando|#ia-conferir-comando|data-forma-ia|#formas-de-ia/.test(sel)) {
    const fechada = await pg.evaluate((sel) => !document.querySelector(sel) && !!document.querySelector('#ligar-ia') && !document.querySelector('#formas-de-ia'), sel).catch(() => false);
    if (fechada) { await clique('#ligar-ia'); await pg.waitForTimeout(60); await pg.waitForFunction(() => document.body.dataset.pronto === 'sim', null, { timeout: 30000 }).catch(() => null); }
    return;
  }
  const m = /\[data-(?:item|guardar|chave-item)="([^"]+)"\]|#guardar-([a-z0-9-]+)/.exec(sel);
  if (!m) {
    // o controle de um ajuste achado pelo seletor próprio (#horario-dias-dia-sab, [name=...]): abre os ajustes da seção, um
    // a um, até achar
    if (!/^#[a-z]|\[name=/.test(sel)) return;
    const falta = await pg.evaluate((sel) => { try { return !document.querySelector(sel) && !!document.querySelector('[data-abre-ajuste]'); } catch { return false; } }, sel).catch(() => false);
    if (!falta) return;
    const ids = await pg.evaluate(() => [...document.querySelectorAll('[data-abre-ajuste]')].map((e) => e.dataset.abreAjuste));
    for (const id of ids) {
      await clique(`[data-abre-ajuste="${id}"]`); await pg.waitForTimeout(40);
      await pg.waitForFunction(() => document.body.dataset.pronto === 'sim', null, { timeout: 30000 }).catch(() => null);
      if (await pg.evaluate((sel) => !!document.querySelector(sel), sel)) return;
      await clique('[data-voltar-ajuste]'); await pg.waitForTimeout(40);
      await pg.waitForFunction(() => document.body.dataset.pronto === 'sim', null, { timeout: 30000 }).catch(() => null);
    }
    return;
  }
  const id = m[1] || m[2];
  const precisa = await pg.evaluate((id) => !document.querySelector(`[data-pagina-do-ajuste="${id}"]`) && !!document.querySelector(`[data-abre-ajuste="${id}"]`), id).catch(() => false);
  if (!precisa) return;
  await clique(`[data-abre-ajuste="${id}"]`);
  await pg.waitForTimeout(60);
  await pg.waitForFunction(() => document.body.dataset.pronto === 'sim', null, { timeout: 30000 }).catch(() => null);
}
function comAjustes(pg) {
  const clique = pg.click.bind(pg);
  for (const nome of ['click', 'fill', 'selectOption', 'inputValue', 'textContent', 'check', 'uncheck', 'isChecked', 'getAttribute', 'innerText', 'setChecked', 'setInputFiles', 'focus', 'hover', 'press', 'type']) {
    const orig = pg[nome] && pg[nome].bind(pg);
    if (!orig) continue;
    pg[nome] = async (sel, ...resto) => { await abrirAjusteSePreciso(pg, clique, sel); return orig(sel, ...resto); };
  }
  const loc = pg.locator.bind(pg);
  pg.locator = (sel, ...resto) => {
    const l = loc(sel, ...resto);
    if (typeof sel !== 'string') return l;
    const ASSINC = new Set(['textContent', 'innerText', 'click', 'fill', 'inputValue', 'count', 'evaluate', 'evaluateAll', 'allInnerTexts', 'allTextContents', 'getAttribute', 'isChecked', 'check', 'uncheck', 'setChecked', 'selectOption', 'press', 'type', 'isVisible', 'waitFor', 'setInputFiles', 'focus', 'hover']);
    const embrulhar = (x) => new Proxy(x, { get(alvo, k) {
      const v = alvo[k];
      if (typeof v !== 'function') return v;
      if (ASSINC.has(k)) return async (...a) => { await abrirAjusteSePreciso(pg, clique, sel); return v.apply(alvo, a); };
      if (['first', 'last', 'nth', 'locator', 'filter'].includes(k)) return (...a) => embrulhar(v.apply(alvo, a));
      return v.bind(alvo);
    } });
    return embrulhar(l);
  };
  return pg;
}
// ao passar o mouse e ao clicar, em todo botão: no do Chrome, pelo protocolo do navegador; no do Safari (que não
// tem esse protocolo pela biblioteca), cada regra «:hover» e «:active» da folha de estilo é copiada para uma classe
// que se põe em todo botão, o mesmo efeito de forçar o estado
async function forcarEstados(page, cdp, estados) {
  if (cdp) {
    const { root } = await cdp.send('DOM.getDocument', { depth: -1 });
    const { nodeIds } = await cdp.send('DOM.querySelectorAll', { nodeId: root.nodeId, selector: 'button' });
    // um botão que a tela redesenhou entre a busca e o forçar (a seção da IA se redesenha enquanto confere) já não existe:
    // pula esse nó; o que se confere depois é o estilo dos que estão na tela
    for (const id of nodeIds) await cdp.send('CSS.forcePseudoState', { nodeId: id, forcedPseudoClasses: estados }).catch((e) => { if (!/Could not find node/.test(String(e && e.message))) throw e; });
    return nodeIds.length;
  }
  return page.evaluate((estados) => {
    document.getElementById('__estado-forcado')?.remove();
    for (const b of document.querySelectorAll('button')) b.classList.remove('__forca-hover', '__forca-active');
    const botoes = document.querySelectorAll('button');
    if (!estados.length) return botoes.length;
    const regras = [];
    const percorrer = (lista) => { for (const r of lista) { if (r.cssRules && !r.selectorText) percorrer(r.cssRules); else if (r.selectorText) regras.push(r); } };
    for (const f of document.styleSheets) { try { percorrer(f.cssRules); } catch {} }
    const css = [];
    for (const r of regras) {
      const partes = r.selectorText.split(',').map((x) => x.trim()).filter((x) => /:hover|:active/.test(x));
      const boas = partes.filter((x) => (!x.includes(':active') || estados.includes('active')) && (!x.includes(':hover') || estados.includes('hover')))
        .map((x) => x.replace(/:hover/g, '.__forca-hover').replace(/:active/g, '.__forca-active'));
      if (boas.length) css.push(`${boas.join(', ')} { ${r.style.cssText} }`);
    }
    const st = document.createElement('style'); st.id = '__estado-forcado'; st.textContent = css.join('\n'); document.head.append(st);
    for (const b of botoes) { if (estados.includes('hover')) b.classList.add('__forca-hover'); if (estados.includes('active')) b.classList.add('__forca-active'); }
    return botoes.length;
  }, estados);
}
const origem = JSON.parse(fs.readFileSync(path.join(app, 'desenho', 'origem.json'), 'utf8'));

const resultados = [];
function caso(id, passou, detalhe) {
  resultados.push({ id, passou: !!passou, detalhe });
  console.log(`${passou ? 'PASSOU' : 'FALHOU'} ${id}: ${detalhe}`);
}

function portaLivre() {
  return new Promise((ok) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); });
}
async function esperarPorta(porta, ms = 20000) {
  const fim = Date.now() + ms;
  while (Date.now() < fim) {
    const ok = await new Promise((r) => { const c = net.connect(porta, '127.0.0.1', () => { c.end(); r(true); }); c.on('error', () => r(false)); });
    if (ok) return;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`porta ${porta} não abriu`);
}

// ---------- a conferência de estilo ----------
const permitidos = {};
for (const v of origem.valores) (permitidos[v.prop] ||= new Set()).add(v.valor);
// a família da fonte se compara sem as aspas: o motor do Safari escreve «Segoe UI» sem aspas, o do Chrome com aspas,
// e é a mesma lista de fontes (diferença de escrita, não de desenho)
const semAspas = (v) => String(v).replace(/"/g, '');
const fontesPermitidas = new Set(origem.valores.filter((v) => v.prop === 'fonte').map((v) => semAspas(v.valor)));
const ok = (prop, v) => (prop === 'fonte' ? fontesPermitidas.has(semAspas(v)) : permitidos[prop] && permitidos[prop].has(v));
const TRANSICAO_PADRAO = new Set(['all', 'all 0s ease 0s', 'all 0s ease']);

function partesDaTransicao(t) {
  return t.split(/,\s*(?=[a-z-]+\s+[\d.]+m?s)/).map((x) => x.trim());
}

async function lerEstilos(page) {
  return page.evaluate(() => {
    const fora = new Set(['HEAD', 'SCRIPT', 'STYLE', 'TITLE', 'LINK', 'META', 'OPTION', 'BR']);
    const out = [];
    const todos = [document.documentElement, ...document.querySelectorAll('*')];
    for (const el of todos) {
      if (fora.has(el.tagName.toUpperCase())) continue;
      if (el.closest && el.closest('head')) continue;
      const s = getComputedStyle(el);
      if (s.display === 'none') continue;
      const nome = el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (typeof el.className === 'string' && el.className ? '.' + el.className.trim().split(/\s+/).join('.') : '');
      const centralizado = el.classList && (el.classList.contains('pagina') || el.classList.contains('faixas') || el.classList.contains('config-cartao') || el.classList.contains('config-faixas') || el.classList.contains('modal'));
      const svg = el instanceof SVGElement;
      const g = (p) => s.getPropertyValue(p);
      const lados = ['top', 'right', 'bottom', 'left'];
      out.push({
        nome, svg, centralizado,
        color: g('color'), background: g('background-color'), fill: svg ? g('fill') : null,
        familia: g('font-family'), tamanho: g('font-size'), peso: g('font-weight'), entrelinha: g('line-height'),
        bordas: lados.map((l) => ({ w: g(`border-${l}-width`), st: g(`border-${l}-style`), c: g(`border-${l}-color`) })),
        raios: ['top-left', 'top-right', 'bottom-right', 'bottom-left'].map((c) => g(`border-${c}-radius`)),
        sombra: g('box-shadow'), transicao: g('transition'),
        pad: lados.map((l) => g(`padding-${l}`)), mar: lados.map((l) => g(`margin-${l}`)),
        gaps: [g('row-gap'), g('column-gap')],
      });
    }
    return out;
  });
}

let COLETAR = process.env.PROSPECCAO_COLETAR === '1';
const usados = {};
function conferir(estilos) {
  const erros = [];
  const err = (e, prop, valor) => erros.push(`${e.nome}: ${prop} = ${valor}`);
  if (COLETAR) for (const e of estilos) for (const [c, v] of valoresDe(e)) { usados[c] ||= {}; usados[c][v] ||= e.nome; }
  for (const e of estilos) {
    if (!ok('cor', e.color)) err(e, 'cor do texto', e.color);
    if (!ok('cor', e.background)) err(e, 'fundo', e.background);
    if (e.fill && e.fill !== 'none' && !ok('cor', e.fill)) err(e, 'preenchimento', e.fill);
    if (!e.svg) {
      if (!ok('fonte', e.familia)) err(e, 'fonte', e.familia);
      if (!ok('tamanho', e.tamanho)) err(e, 'tamanho', e.tamanho);
      if (!ok('peso', e.peso)) err(e, 'peso', e.peso);
      // o navegador impõe «normal» à entrelinha do select (exceção declarada em ORIGEM.md)
      if (!ok('entrelinha', e.entrelinha) && !(e.nome.startsWith('select') && e.entrelinha === 'normal')) err(e, 'entrelinha', e.entrelinha);
    }
    for (const b of e.bordas) {
      if (b.st === 'none' || b.w === '0px') continue;
      const v = `${b.w} ${b.st} ${b.c}`;
      if (!ok('borda', v)) err(e, 'borda', v);
    }
    for (const r of e.raios) {
      // o navegador devolve o raio pedido (999px) mesmo quando a caixa é menor
      if (!ok('raio', r)) err(e, 'raio', r);
    }
    if (!ok('sombra', e.sombra)) err(e, 'sombra', e.sombra);
    if (!TRANSICAO_PADRAO.has(e.transicao)) for (const t of partesDaTransicao(e.transicao)) if (!ok('transicao', t)) err(e, 'transição', t);
    for (const p of e.pad) if (!ok('espaco', p)) err(e, 'espaço interno', p);
    if (!e.centralizado) for (const m of e.mar) if (!ok('espaco', m)) err(e, 'margem', m);
    for (const gp of e.gaps) if (gp !== 'normal' && !ok('espaco', gp)) err(e, 'vão', gp);
  }
  return [...new Set(erros)];
}

function valoresDe(e) {
  const out = [['cor', e.color], ['cor', e.background]];
  if (e.fill && e.fill !== 'none') out.push(['cor', e.fill]);
  if (!e.svg) out.push(['fonte', e.familia], ['tamanho', e.tamanho], ['peso', e.peso], ['entrelinha', e.entrelinha]);
  for (const b of e.bordas) if (!(b.st === 'none' || b.w === '0px')) out.push(['borda', `${b.w} ${b.st} ${b.c}`]);
  for (const r of e.raios) out.push(['raio', r]);
  out.push(['sombra', e.sombra]);
  if (!TRANSICAO_PADRAO.has(e.transicao)) for (const x of partesDaTransicao(e.transicao)) out.push(['transicao', x]);
  for (const p of e.pad) out.push(['espaco', p]);
  if (!e.centralizado) for (const m of e.mar) out.push(['espaco', m]);
  for (const g of e.gaps) if (g !== 'normal') out.push(['espaco', g]);
  return out;
}

async function conferirTela(page, cdp, area) {
  // o ponteiro sai de cima dos botões e a transição termina antes de ler (estado de repouso)
  await page.mouse.move(0, 0);
  await page.waitForTimeout(400);
  const erros = conferir(await lerEstilos(page));
  // ao passar o mouse e ao clicar, forçados em todo botão
  let nBotoes = 0;
  for (const estados of [['hover'], ['hover', 'active']]) {
    nBotoes = await forcarEstados(page, cdp, estados);
    await page.waitForTimeout(400);
    for (const x of conferir(await lerEstilos(page))) erros.push(`(${estados.join('+')}) ${x.replace(/\.__forca-(hover|active)/g, '')}`);
    await forcarEstados(page, cdp, []);
  }
  await page.waitForTimeout(300);
  const unicos = [...new Set(erros)];
  caso(`ESTILO-${area}`, unicos.length === 0, unicos.length ? `${unicos.length} valores sem origem: ${unicos.slice(0, 6).join(' | ')}` : `todos os estilos computados (${nBotoes} botões também ao passar o mouse e ao clicar) estão na tabela de origem`);
  return unicos;
}

// ---------- a revisão de desenho, por programa (C26-08) ----------
// Mede, na página aberta: (1) nada sai da janela na largura; (2) nenhum controle fora da janela ou da caixa
// dele; (3) nenhum texto fora do botão ou da caixa; (4) nenhum texto cortado sem reticências; (5) nenhum
// elemento sobre outro (texto e controles, fora da mesma família e da mesma camada). Devolve o total de
// elementos medidos (o denominador) e cada problema com o elemento.
// a revisão de desenho por programa mora em testes/revisao-de-desenho.mjs (passo 11 da ordem prospeccao-desenho-telas-nomes-e-textos@2)

// o modal aberto contra a vigésima terceira medida (o modal de verdade «Retirar convite»): cada valor que a
// medida diz, esperado e achado. A posição em janela grande não foi medida e não entra na conta.
async function medirModal(page) {
  return page.evaluate(() => {
    const d = document.querySelector('dialog#modal[open]');
    if (!d) return null;
    const cs = (el, ps) => getComputedStyle(el, ps);
    const r = (el) => el.getBoundingClientRect();
    const cab = d.querySelector('.modal-cabeca'); const tit = d.querySelector('#modal-titulo'); const fx = d.querySelector('#modal-fechar');
    const tx = d.querySelector('.modal-texto'); const bts = [...d.querySelectorAll('.modal-botoes button')];
    const can = d.querySelector('#modal-cancelar'); const at = bts[bts.length - 1];
    const D = r(d);
    const lados = (el, p) => ['top', 'right', 'bottom', 'left'].map((l) => cs(el).getPropertyValue(`${p}-${l}${p === 'border' ? '-width' : ''}`)).join(' ');
    const raios = (el) => [...new Set(['top-left', 'top-right', 'bottom-right', 'bottom-left'].map((c) => cs(el).getPropertyValue(`border-${c}-radius`)))].join(' ');
    const out = [];
    const c = (o, esperado, achado) => out.push({ o, esperado: String(esperado), achado: String(achado), igual: String(esperado) === String(achado) });
    c('fundo atrás do modal', 'rgba(0, 0, 0, 0.75)', cs(d, '::backdrop').backgroundColor);
    c('caixa: fundo', 'rgb(255, 255, 255)', cs(d).backgroundColor);
    c('caixa: raio', '8px', raios(d));
    c('caixa: sombra', 'rgba(140, 140, 140, 0.2) 0px 0px 1px 0px, rgba(0, 0, 0, 0.3) 0px 4px 12px 0px', cs(d).boxShadow);
    c('caixa: sem borda', '0px 0px 0px 0px', lados(d, 'border'));
    c('caixa: largura', '320', Math.round(D.width));
    c('caixa: largura máxima igual à da janela', '100%', cs(d).maxWidth);
    c('caixa: no próprio documento (dialog, fora de raiz separada)', 'DIALOG no documento', `${d.tagName} ${d.getRootNode() === document ? 'no documento' : 'fora'}`);
    c('cabeçalho: altura', '50', Math.round(r(cab).height));
    c('cabeçalho: recuo', '12px 48px 12px 24px', lados(cab, 'padding'));
    c('cabeçalho: linha de baixo', '1px solid rgba(140, 140, 140, 0.2)', `${cs(cab).borderBottomWidth} ${cs(cab).borderBottomStyle} ${cs(cab).borderBottomColor}`);
    c('título: tamanho', '20px', cs(tit).fontSize);
    c('título: entrelinha', '25px', cs(tit).lineHeight);
    c('título: peso', '600', cs(tit).fontWeight);
    c('título: cor', 'rgba(0, 0, 0, 0.9)', cs(tit).color);
    c('fechar: tamanho', '32×32', `${Math.round(r(fx).width)}×${Math.round(r(fx).height)}`);
    c('fechar: raio', '24px', raios(fx));
    c('fechar: recuo', '8px 8px 8px 8px', lados(fx, 'padding'));
    c('fechar: distância do topo', '12', Math.round(r(fx).top - D.top));
    c('fechar: distância da direita', '12', Math.round(D.right - r(fx).right));
    c('fechar: cor', 'rgba(0, 0, 0, 0.75)', cs(fx).color);
    // a regra da letra (D133; ordem prospeccao-desenho-regras-e-componentes@1) vale sobre a vigésima terceira medida: o texto
    // do modal é leitura e vai no corpo (16 / 20); a medida dizia 12 / 15, abaixo do mínimo de 14
    c('texto: tamanho', '16px', cs(tx).fontSize);
    c('texto: entrelinha', '20px', cs(tx).lineHeight);
    c('texto: peso', '400', cs(tx).fontWeight);
    c('texto: cor', 'rgba(0, 0, 0, 0.9)', cs(tx).color);
    c('botões: na mesma linha', 'sim', bts.every((b) => Math.round(r(b).top) === Math.round(r(bts[0]).top)) ? 'sim' : 'não');
    c('botões: Cancelar antes do ato', 'sim', bts.indexOf(can) === 0 && at !== can ? 'sim' : 'não');
    c('botões: o último a 16 da borda direita', '16', Math.round(D.right - r(at).right));
    c('botões: 8 entre eles', '8', Math.round(r(at).left - r(can).right));
    c('botões: altura', '32 32', `${Math.round(r(can).height)} ${Math.round(r(at).height)}`);
    c('botões: raio', '24px 24px', `${raios(can)} ${raios(at)}`);
    c('botões: recuo', '4px 16px 4px 16px | 4px 16px 4px 16px', `${lados(can, 'padding')} | ${lados(at, 'padding')}`);
    c('botões: texto 16px peso 600', '16px 600 | 16px 600', `${cs(can).fontSize} ${cs(can).fontWeight} | ${cs(at).fontSize} ${cs(at).fontWeight}`);
    c('Cancelar: sem fundo (transparente)', 'alfa 0', /rgba\(\d+, \d+, \d+, 0\)/.test(cs(can).backgroundColor) ? 'alfa 0' : cs(can).backgroundColor);
    c('Cancelar: texto', 'rgb(10, 102, 194)', cs(can).color);
    c('Cancelar: contorno de 1px por dentro', 'rgb(10, 102, 194) 0px 0px 0px 1px inset', cs(can).boxShadow);
    c('ato: fundo', 'rgb(10, 102, 194)', cs(at).backgroundColor);
    c('ato: texto', 'rgb(255, 255, 255)', cs(at).color);
    return out;
  });
}

// a lista de nomes da tela: rótulos, títulos, botões, opções, abas, dicas dos campos
async function lerNomes(page) {
  return page.evaluate(() => {
    const out = new Set();
    const pega = (t) => { const x = String(t || '').trim().replace(/\s+/g, ' '); if (x) out.add(x); };
    for (const el of document.querySelectorAll('button, label, h1, h2, h3, .rotulo, .forte, .aba, .pilula, .msg-pilula, .rotulo-esq, .rotulo-cfg > p, .config-titulo, .cartao-titulo, .cartao-titulo-18, option, .indisponivel, .ajuda')) pega(el.innerText || el.textContent);
    for (const el of document.querySelectorAll('[placeholder]')) pega(el.getAttribute('placeholder'));
    for (const el of document.querySelectorAll('[aria-label]')) pega(el.getAttribute('aria-label'));
    for (const el of document.querySelectorAll('[title]')) pega(el.getAttribute('title'));
    return [...out];
  });
}
// a ajuda à vista: cada campo (caixa de texto, de escolha ou de marcar) à vista tem a explicação dele à vista, e
// a área tem a frase que diz para que ela serve. O campo diz a explicação pela marca «data-explica» do que o
// envolve; a explicação é o texto com a marca «data-ajuda-de» igual, à vista na tela.
async function medirAjuda(page) {
  return page.evaluate(() => {
    const vis = (el) => { if (el.closest('.so-leitor')) return false; const st = getComputedStyle(el); if (st.display === 'none' || st.visibility === 'hidden') return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
    const raiz = document.querySelector('dialog[open]') || document;
    // o interruptor (ordem prospeccao-desenho-regras-e-componentes@1) era um botão, e conta como botão aqui: não é campo
    const campos = [...raiz.querySelectorAll('input, select, textarea')].filter((el) => el.type !== 'file' && el.getAttribute('role') !== 'switch' && vis(el)).map((el) => {
      const c = el.closest('[data-explica]');
      const chave = c ? c.dataset.explica : null;
      // ordem prospeccao-desenho-cortes-e-funcao@1, passo 1: a explicação do campo não fica junto dele; está na parte da
      // Ajuda que o item Ajuda da barra abre desta tela (o mesmo contexto que o item leva, lido sem sair da tela)
      const ctx = window.ajudaDaTela ? window.ajudaDaTela() : { chaves: [] };
      const exp = chave ? ctx.chaves.includes(chave) : false;
      return { campo: el.getAttribute('aria-label') || el.name || el.id || el.placeholder || el.type, chave, explicado: !!exp };
    });
    const area = document.body.dataset.area;
    return { area, sobre: [...document.querySelectorAll(`[data-sobre-area="${area}"]`)].some((x) => vis(x) && x.textContent.trim()), campos };
  });
}
// ordem prospeccao-desenho-telas-nomes-e-textos@2, passo 5: a explicação de um campo, à vista ou a um clique: o texto na
// tela, ou, quando no lugar dele está o link de saber mais, o texto da casa única que ele abre na Ajuda
// ordem prospeccao-desenho-cortes-e-funcao@1, passo 1: a explicação de um campo não fica junto dele; ela vale se a parte da
// Ajuda que o item Ajuda da barra abre desta tela a traz (o mesmo contexto que o item leva, lido sem sair da tela; o caso
// DT-AJUDA-NA-PARTE abre de verdade e confere que a parte mostra cada uma) e, com `dentro`, se o campo dela está ali
async function explicacaoDe(pg, chave, dentro = '') {
  const r = await pg.evaluate(({ k, dentro }) => {
    const raiz = dentro ? document.querySelector(dentro) : document; if (!raiz) return null;
    const campo = [...raiz.querySelectorAll(`[data-explica="${k}"]`)].some((e) => e.getBoundingClientRect().width > 0);
    const ctx = window.ajudaDaTela ? window.ajudaDaTela() : { chaves: [] };
    return { campo, naAjuda: ctx.chaves.includes(k) };
  }, { k: chave, dentro });
  if (!r || !r.naAjuda || (dentro && !r.campo)) return '';
  return ((textosDaAjuda().campos[chave] || ['', ''])[1] || '').replace(/[\u00ab\u00bb]/g, '');
}
// os textos da ajuda, lidos do próprio código da tela (a casa única deles)
function textosDaAjuda() {
  const fonte = fs.readFileSync(path.join(process.env.PROSPECCAO_UI || path.join(app, 'ui'), 'app.js'), 'utf8');
  const pegar = (nome) => { const i = fonte.indexOf(`const ${nome} = `); const j = fonte.indexOf('\n};\n', i); return new Function(`return ${fonte.slice(i + nome.length + 9, j + 2)}`)(); };
  return { areas: pegar('AREA_AJUDA'), campos: pegar('AJUDA'), passos: pegar('PASSOS_DA_AJUDA').length };
}

const limparTexto = (t) => String(t || '').replace(/\s+/g, ' ').trim();
// o que denuncia nome técnico ou do código: perguntas e decisões internas, valores do código com hífen ou
// sublinhado, e palavras do programa
const TECNICO = [/\b(perfil|conversa)\.[a-z]+\b/, /\bP\d{2}\b/, /\bD\d{2}\b/, /\bC\d{2}-\d{2}\b/, /opcao-/i, /\b[a-z]+_[a-z_]+\b/, /\b(null|undefined|NaN|true|false|object Object)\b/,
  /\b(pessoa-escolhe|mais-recente|nosso-toque|resposta-dela|so-o-passo|sempre-confirma|direto-sem-confirmar|so-campos|confere-sem-contar|nao-confere|confere-e-conta|nao-liga-sem-escolha|liga-sem-escolha|pessoas-desmarcadas|pede-aprovacao|indisponivel|mensagem-paga|sem-aceite|pagina-nova|gratis-sales-navigator|premium-sales-navigator|montar-fila|ler-respostas|tirado-da-campanha|campanha-editada|acoes-por-tipo|horarios)\b/,
  /\bmutante\b/i, /%[0-9a-f]{2}/i];

// as rotinas rodando sozinhas com o aplicativo aberto, e a marca do nome (também roda sozinho, com
// PROSPECCAO_SO_ROTINAS=1, para os mutantes da tela: PROSPECCAO_MUTANTE_TELA=<id>)
async function blocoRotinas({ ctl, ctlGet, browser, tmp, pTelas, pCtl, procs }) {
    // ----- as rotinas rodando sozinhas com o aplicativo aberto, e a marca do nome -----
  // Outra instalação de ensaio, com as rotinas de segundo em segundo. Cada chave é ligada pela tela; prova que nada
  // roda sem a pessoa ligar, que param com a chave de parar tudo, com o acesso desligado e fora do horário, e que
  // nada sai sem o «ok».
  {
    const pR = await portaLivre();
    const rot = spawn(path.join(process.env.PROSPECCAO_ALVO || path.join(app, 'target'), 'debug', 'ponte-de-ensaio'), [String(pR)], {
      env: { ...process.env, PROSPECCAO_DADOS: path.join(tmp, 'dados-rotinas'), PROSPECCAO_MENTIRA_TELAS: `http://127.0.0.1:${pTelas}`, PROSPECCAO_MENTIRA_CONTROLE: `http://127.0.0.1:${pCtl}`, PROSPECCAO_ROTINAS_SEGUNDOS: '1' },
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    procs.push(rot);
    await esperarPorta(pR);
    const mr = async (nome, args = {}) => { const r = await (await fetch(`http://127.0.0.1:${pR}/pedido`, { method: 'POST', body: JSON.stringify({ nome, args }) })).json(); if (!r.ok) throw new Error(`${nome}: ${r.erro}`); return r.dado; };
    const pr = await browser.newPage({ viewport: { width: 1280, height: 800 }, locale: 'pt-BR' });
    const prPronto = async () => { await pr.waitForTimeout(60); await pr.waitForFunction(() => document.body.dataset.pronto === 'sim', null, { timeout: 30000 }); };
    const prClicar = async (sel) => { await pr.click(sel); await prPronto(); };
    const prIr = async (area, secao) => { await prClicar(`.menu-item[data-area="${area}"]`); if (secao) await prClicar(`[data-secao="${secao}"]`); };
    const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
    const enviados = async () => JSON.stringify(await ctlGet('/enviados'));
    const ultima = async (n) => { const u = ((await mr('estado')).rotinas.find((x) => x.nome === n) || {}).ultima; return u ? { ...u, texto: semAspaAngular(u.texto) } : u; };
    await pr.goto(`http://127.0.0.1:${pR}`); await prPronto();
    // as pessoas: uma vem da busca do Sales Navigator com o nome; a outra entra pelo endereço colado, sem nome guardado
    const g = await ctl('/pessoas', { nome: 'Gabriela Fictícia', grau: 2, titulo: 'Cargo Fictício' });
    const hh = await ctl('/pessoas', { nome: 'Heitor Exemplo', grau: 2, titulo: 'Cargo Fictício' });
    const urlG = `https://www.linkedin-de-mentira.test/in/${g.pessoa.id}`; const urlH = `https://www.linkedin-de-mentira.test/in/${hh.pessoa.id}`;
    await prIr('regras', 'acesso'); await prClicar('#ligar-acesso');
    await mr('ensaio.ligacao', { roteiro: { sales: 'lista', itens: [{ nome: 'Gabriela Fictícia', cargo: 'Cargo Fictício', empresa: 'Empresa Modelo', local: 'Cidade Fictícia', lead_url: 'https://www.linkedin.com/sales/lead/ACwFICT09,NAME_SEARCH,AB09', perfil_url: urlG }] } });
    const idR = (await mr('campanha.criar', { nome: 'Campanha das rotinas', passos: [{ tipo: 'convite', dias: 0, nota: 'Olá, {nome}. MARCADOR-ROTINA' }], objetivo: 'Provar as rotinas.', sem_aceite: { escolha: 'sair', dias: 21 } })).id;
    await mr('busca.trazer', { campanha: idR });
    await mr('contatos.importar', { texto: urlH, campanha: idR });
    await mr('campanha.ligar', { id: idR, ligada: true });
    // 1. nenhuma chave ligada: nada roda sozinho
    await esperar(2600);
    const e0 = await mr('estado'); const f0 = await mr('fila');
    caso('ROTINA-desligada-nao-roda', e0.rotinas.every((x) => !x.sozinha && !x.ultima) && f0.itens.length === 0 && e0.rotinas_intervalo === 1,
      `com a campanha ligada, o acesso ligado e dentro do horário, mas sem ligar nenhuma chave Rodar sozinha: em ${Math.round(2.6 / e0.rotinas_intervalo)} intervalos, nenhuma rotina rodou (${f0.itens.length} itens na fila)`);
    // 2. «Montar a fila do dia» ligada pela tela: monta sozinha, com a marca trocada pelo primeiro nome
    await prIr('regras', 'rotinas'); await prClicar('[data-rotina-chave="montar-fila"]');
    await esperar(2600);
    const f1 = await mr('fila'); const u1 = await ultima('montar-fila');
    await prIr('regras', 'rotinas');
    const telaU1 = (await pr.locator('[data-rotina-ultima="montar-fila"]').textContent()) || '';
    const situ1 = (await pr.locator('[data-rotina-situacao="montar-fila"]').textContent()) || '';
    const convG = f1.itens.find((i) => i.tipo === 'convite');
    caso('ROTINA-montar-sozinha', convG && u1 && telaU1.startsWith('Fez por último') && /Fila montada: \d+ ite/.test(telaU1) && situ1 === 'Ativado',
      `a chave ligada pela tela; sem pedido nenhum de rodar, a fila ganhou ${f1.itens.length} item; a tela diz ${situ1} e ${telaU1}`);
    caso('MARCA-trocada-pelo-nome', convG && convG.texto === 'Olá, Gabriela. MARCADOR-ROTINA', `a nota fixa Olá, {nome}. MARCADOR-ROTINA saiu na fila como ${convG ? convG.texto : '?'} (primeiro nome guardado)`);
    const semN = f1.com_a_pessoa.find((a) => /marca do nome/.test(a.motivo || ''));
    const avN = (await mr('estado')).avisos.filter((a) => a.tipo === 'sem-nome');
    await prIr('fila'); await prClicar('[data-aba-fila="voltou"]');
    const telaVoltou = (await pr.locator('#tela').innerText());
    await pr.screenshot({ path: path.join(telasDir, '01d-fila-sem-nome.png'), fullPage: true });
    await prIr('avisos');
    const telaAviso = (await pr.locator('#lista-avisos').innerText());
    const botaoAviso = await pr.locator('[data-ver-sem-nome]').count();
    await pr.screenshot({ path: path.join(telasDir, '07b-aviso-sem-nome.png'), fullPage: true });
    caso('MARCA-sem-nome-volta', semN && !f1.itens.some((i) => (i.texto || '').includes('{nome}')) && telaVoltou.includes('não saiu, porque o texto tem o primeiro nome da pessoa') && telaVoltou.includes('Visite o perfil ou troque {nome} pelo nome no texto'),
      `quem entrou só pelo endereço, sem nome guardado: não está na fila para sair e voltou para a pessoa (${semN ? limparTexto(semN.motivo).slice(0, 90) : '?'}…); a tela diz por quê e o que fazer`);
    caso('AVISO-sem-nome', avN.length === 1 && telaAviso.includes('Mensagem parada: falta o nome da pessoa') && telaAviso.includes('linkedin.com/in/') && botaoAviso === 1,
      `${avN.length} aviso novo em Avisos: ${telaAviso.split('\n').slice(0, 3).join(' / ').slice(0, 160)}, com Ver na Fila do dia`);
    // 3. «Ler as respostas» e «Enviar o que já tem ok» ligadas: o convite espera o «ok» e não sai
    // (a pausa entre ações da leitura da busca passa: o relógio do ensaio anda 15 minutos)
    await mr('ensaio.relogio', { adiantar_minutos: 15 });
    await prIr('regras', 'rotinas'); await prClicar('[data-rotina-chave="enviar"]');
    await esperar(2600);
    const uE = await ultima('enviar');
    await prClicar('[data-rotina-chave="ler-respostas"]');
    await esperar(2600);
    const uL = await ultima('ler-respostas');
    caso('ROTINA-nada-sem-ok', !(await enviados()).includes('MARCADOR-ROTINA') && uE && !uE.fez && /nada pronto/.test(uE.texto) && uL,
      `Enviar ligada, sem pausa a esperar: o convite sem o ok não saiu (${uE ? uE.texto : '?'}); depois Ler as respostas ligada: ${uL ? uL.texto : '?'}`);
    // 4. a chave de parar tudo, com o «ok» dado na tela: nada roda
    await prClicar('#parar-tudo');
    await prIr('fila'); await prClicar('[data-aba-fila="sair"]'); await prClicar('#ok-fila');
    await esperar(2600);
    const uP = await ultima('enviar');
    caso('ROTINA-para-parar-tudo', !(await enviados()).includes('MARCADOR-ROTINA') && uP && uP.texto === 'Não rodou: o sistema está parado.',
      `ok dado e a chave de parar tudo acionada: o convite não saiu; Enviar diz ${uP ? uP.texto : '?'}`);
    // 5. o acesso desligado (com a chave de parar tudo já solta): nada roda
    await prIr('regras', 'acesso'); await prClicar('#desligar-acesso');
    await prClicar('#soltar-tudo'); await prClicar('#modal-confirmar');
    await esperar(2600);
    const uA = await ultima('enviar'); const uAm = await ultima('montar-fila');
    caso('ROTINA-para-acesso-desligado', !(await enviados()).includes('MARCADOR-ROTINA') && uA && uA.texto === 'Não rodou: o acesso ao LinkedIn está desligado.' && uAm && uAm.texto === uA.texto,
      `chave de parar tudo solta, acesso desligado: nada saiu; as três dizem ${uA ? uA.texto : '?'}`);
    // 6. fora do horário de trabalho (22h): nada roda
    await mr('ensaio.relogio', { fixar: '2026-11-23T22:00:00-03:00' });
    await prIr('regras', 'acesso'); await prClicar('#ligar-acesso');
    await esperar(2600);
    const uH = await ultima('enviar');
    caso('ROTINA-para-fora-do-horario', !(await enviados()).includes('MARCADOR-ROTINA') && uH && uH.texto === 'Não rodou: está fora do horário de trabalho.',
      `22h, acesso ligado, ok dado: nada saiu; Enviar diz ${uH ? uH.texto : '?'}`);
    // 7. de volta ao horário, com tudo ligado pela pessoa e o «ok» dado: o convite sai sozinho, uma vez, igual
    await mr('ensaio.relogio', { fixar: '2026-11-24T10:00:00-03:00' });
    let saiu = false;
    for (let k = 0; k < 10 && !saiu; k++) { await esperar(1000); saiu = (await enviados()).includes('Olá, Gabriela. MARCADOR-ROTINA'); }
    await esperar(1500);
    const vezes = ((await enviados()).match(/MARCADOR-ROTINA/g) || []).length;
    const uS = await ultima('enviar');
    await prIr('regras', 'rotinas');
    const telaUS = (await pr.locator('[data-rotina-ultima="enviar"]').textContent()) || '';
    await pr.screenshot({ path: path.join(telasDir, '05f-rotinas-sozinhas.png'), fullPage: true });
    await prIr('fila');
    const hojeR = await pr.locator('[data-hoje-rotina]').allInnerTexts();
    caso('ROTINA-roda-sozinha', saiu && vezes === 1 && telaUS.includes('Saiu um convite') && hojeR.length === 3 && hojeR.every((t) => t.includes('Ativado')),
      `às 10h do dia seguinte, sem nenhum pedido de rodar: o convite saiu sozinho, ${vezes} vez, igual ao da fila; Regras › Rotinas diz ${telaUS}; o cartão Hoje mostra ${hojeR.length} rotinas roda sozinha`);
    // desligar pela tela: para de rodar sozinha (a última vez fica a mesma)
    await prIr('regras', 'rotinas'); await prClicar('[data-rotina-chave="enviar"]');
    const antesD = JSON.stringify(await ultima('enviar')); await esperar(2600); const depoisD = JSON.stringify(await ultima('enviar'));
    const eD = await mr('estado');
    caso('ROTINA-desligar-na-tela', antesD === depoisD && !eD.rotinas.find((x) => x.nome === 'enviar').sozinha, `desligada pela tela, Enviar não tentou mais rodar sozinha (a última vez continua a mesma)`);
    // as dez leituras da tela, pelas funções de leitura do motor, cada uma com o dado desta instalação
    const lei = {
      'o que voltou para a pessoa': (await mr('fila')).com_a_pessoa.length,
      'anexos': (await mr('anexo.enviar', { nome: 'leitura-ficticia.pdf', tipo: 'application/pdf', base64: 'JVBERi0xLjQK' }), (await mr('anexos')).length),
      'busca de contatos': (await mr('busca', { texto: 'Gabriela' })).contatos.length,
      'busca de campanhas': (await mr('busca', { texto: 'rotinas' })).campanhas.length,
      'busca de conversas': Array.isArray((await mr('busca', { texto: 'Gabriela' })).conversas) ? 1 : 0,
      'campanhas de cada contato': (await mr('contatos')).filter((c) => c.campanhas.length).length,
      'conversas com a última mensagem': Array.isArray(await mr('conversas')) ? 1 : 0,
      'mensagens de uma conversa': Array.isArray(await mr('conversa.mensagens', { conversa: 'nenhuma' })) ? 1 : 0,
      'o que saiu': (await mr('registro')).saiu.length,
      'acontecimentos': (await mr('registro')).eventos.length,
    };
    const fonte = fs.readFileSync(path.join(app, 'src', 'tela.rs'), 'utf8');
    const cargo = fs.readFileSync(path.join(app, 'Cargo.toml'), 'utf8');
    const diretas = (fonte.match(/\bm\.db\b|\bSELECT\b|rusqlite|\.prepare\(/g) || []).length + (/^rusqlite\s*=/m.test(cargo) ? 1 : 0);
    const dez = Object.values(lei).filter((n) => n >= 1).length;
    caso('LEITURAS-pelo-motor', dez === 10 && diretas === 0, `${dez} de 10 leituras atendidas pelas funções do motor (${Object.entries(lei).map(([k, n]) => `${k}: ${n}`).join('; ')}); leituras diretas do banco no núcleo da tela: ${diretas}, e a tela não depende mais da biblioteca do banco`);
    await pr.close();
    rot.kill('SIGTERM');
  }
}

// os achados da navegação do gerente (N1 a N13) e a autorização da agenda pelo navegador (D86 e o complemento), cada
// um pelos próprios controles da tela, numa instalação de ensaio só deste bloco, com a agenda de mentira da casa no
// papel da agenda e da página de autorização do Google e da Microsoft. Também roda sozinho (PROSPECCAO_SO_ACHADOS=1),
// inclusive contra a tela de antes (PROSPECCAO_UI e PROSPECCAO_ALVO de outra cópia), para provar que cada caso falha
// no código de antes. Cada caso é independente: um passo que não acha o controle faz o caso falhar, não o bloco.
async function blocoAchados({ ctl, browser, tmp, pTelas, pCtl, procs, url, ids }) {
  const agM = spawn('python3', ['-u', path.join(casa, 'agenda-de-mentira', 'servidor.py'), '--porta-agendas', '0', '--porta-controle', '0'], { stdio: ['ignore', 'pipe', 'ignore'] });
  procs.push(agM);
  const ag = await new Promise((ok, falha) => { let b = ''; agM.stdout.on('data', (d) => { b += d; const i = b.indexOf('\n'); if (i >= 0) ok(JSON.parse(b.slice(0, i))); }); setTimeout(() => falha(new Error('a agenda de mentira não subiu')), 15000); });
  const agCtl = async (rota, corpo) => (await fetch(`${ag.controle}${rota}`, corpo ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) } : {})).json();
  // os valores fictícios do C55-04: o marcador não pode aparecer em lugar nenhum da tela, do registro nem da planilha
  const MARCA = 'MARCADOR-5504';
  const ID_G = `identificador-ficticio-${MARCA}-ID`; const SEG_G = `segredo-ficticio-${MARCA}-S`;
  const ID_M = `identificador-ficticio-${MARCA}-MS`; const SEG_M = `segredo-ficticio-${MARCA}-MSS`;
  const TOKEN = `token-ficticio-${MARCA}-T`;
  await agCtl('/agenda', { id: 'g5504', fornecedor: 'google', cliente_id: ID_G, cliente_segredo: SEG_G, eventos: [] });
  await agCtl('/agenda', { id: 'm5504', fornecedor: 'microsoft', cliente_id: ID_M, cliente_segredo: SEG_M, eventos: [] });
  await agCtl('/agenda', { id: 't5504', fornecedor: 'google', token: TOKEN, token_vence: true, eventos: [] });
  await agCtl('/autorizacao', { decisao: null, troca: null, prefixo: `${MARCA}-codigo-` });
  // uma instalação de ensaio deste bloco (e outras, para os defeitos plantados e o prazo curto)
  const subir = async (nome, extra = {}) => {
    const p = await portaLivre();
    const pr = spawn(path.join(process.env.PROSPECCAO_ALVO || path.join(app, 'target'), 'debug', 'ponte-de-ensaio'), [String(p)], {
      env: { ...process.env, PROSPECCAO_DADOS: path.join(tmp, `dados-achados-${nome}`), PROSPECCAO_MENTIRA_TELAS: `http://127.0.0.1:${pTelas}`, PROSPECCAO_MENTIRA_CONTROLE: `http://127.0.0.1:${pCtl}`, ...extra },
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    procs.push(pr);
    await esperarPorta(p);
    const base = `http://127.0.0.1:${p}`;
    const m = async (n, args = {}) => { const r = await (await fetch(`${base}/pedido`, { method: 'POST', body: JSON.stringify({ nome: n, args }) })).json(); if (!r.ok) throw new Error(`${n}: ${r.erro}`); return r.dado; };
    await m('ensaio.relogio', {});
    for (const op of ['google', 'microsoft']) await m('ensaio.autorizacao_base', { opcao: op, base: ag.agendas }).catch(() => null);
    await m('ensaio.agenda_base', { opcao: 'google', base: ag.agendas }).catch(() => null);
    const pg = await browser.newPage({ viewport: { width: 1280, height: 800 }, locale: 'pt-BR' });
    pg.setDefaultTimeout(6000);
    // toda resposta de pedido que chega à tela, para provar que o endereço de autorização e os valores nunca chegam
    const respostas = [];
    pg.on('response', async (r) => { if (r.url().endsWith('/pedido')) { try { respostas.push(await r.text()); } catch { /* a página fechou */ } } });
    const pronto = async () => { await pg.waitForTimeout(60); await pg.waitForFunction(() => document.body.dataset.pronto === 'sim', null, { timeout: 30000 }); };
    const clicar = async (sel) => { await pg.click(sel); await pronto(); };
    const ir = async (area) => clicar(`.menu-item[data-area="${area}"]`);
    const recado = async () => (await pg.locator('#recado').first().textContent().catch(() => '')) || '';
    const texto = async (sel) => (await pg.locator(sel).first().textContent({ timeout: 2000 }).catch(() => '')) || '';
    await pg.goto(base); await pronto();
    return { p, pr, base, m, pg, respostas, pronto, clicar, ir, recado, texto };
  };
  const tentar = async (id, fazer) => { try { await fazer(); } catch (e) { caso(id, false, `o passo pela tela não deu certo: ${String(e.message || e).split('\n')[0].slice(0, 220)}`); } };
  const portaFechada = (porta) => new Promise((ok) => { if (!porta) { ok(true); return; } const c = net.connect(Number(porta), '127.0.0.1', () => { c.end(); ok(false); }); c.on('error', () => ok(true)); });
  const portaDe = (u) => { try { const r = new URL(new URL(u).searchParams.get('redirect_uri')); return r.port; } catch { return null; } };

  const I = await subir('achados');
  const { m, pg, ir, clicar, recado, texto, pronto } = I;
  // a cena: uma campanha comum ligada só com visitas, com Ana e Bruno (entrados pelo endereço, ainda sem nome lido)
  const campV = (await m('campanha.criar', { nome: 'Campanha Ensaio Visitas', objetivo: 'Conversa fictícia.', passos: [{ tipo: 'visitar', dias: 0 }] })).id;
  await m('contatos.importar', { texto: `${url('Ana Fictícia')}\n${url('Bruno Exemplo')}`, campanha: campV });
  await m('campanha.ligar', { id: campV, ligada: true });
  await m('contatos.importar', { texto: url('Carla Modelo') });

  // ---------- N9: Regras abre no primeiro item da lista ----------
  await tentar('ACHADO-N9-regras-abre-no-primeiro', async () => {
    await ir('regras');
    const primeiro = await pg.locator('.config-lado [data-secao]').first().getAttribute('data-secao');
    const aberta = await pg.locator('.config-lado [data-secao][aria-current="true"]').getAttribute('data-secao');
    caso('ACHADO-N9-regras-abre-no-primeiro', primeiro && aberta === primeiro, `gesto: Regras no topo; o primeiro item da lista é ${primeiro}, e a seção aberta é ${aberta}`);
  });
  // ---------- N5: o recado de sucesso some ao mudar de seção, de aba ou de área ----------
  await tentar('ACHADO-N5-recado-some', async () => {
    await ir('regras'); await clicar('[data-secao="sobre"]');
    await pg.fill('#sobre-voce', 'Apresentação fictícia do ensaio.'); await clicar('#guardar-sobre');
    const r1 = await recado();
    await clicar('[data-secao="limites"]');
    const depoisSecao = await pg.locator('#recado').count();
    await ir('campanhas'); await clicar(`[data-campanha="${campV}"]`); await clicar('[data-aba="campanha"]'); await clicar('#guardar-campanha');
    const r2 = await recado();
    await clicar('[data-aba="pessoas"]');
    const depoisAba = await pg.locator('#recado').count();
    await clicar('[data-aba="campanha"]'); await clicar('#guardar-campanha');
    await ir('contatos');
    const depoisArea = await pg.locator('#recado').count();
    caso('ACHADO-N5-recado-some', r1.startsWith('Apresentação guardada') && r2.startsWith('Campanha guardada') && depoisSecao === 0 && depoisAba === 0 && depoisArea === 0,
      `${r1.slice(0, 30)}… e ${r2} aparecem depois do gesto; mudando de seção nas Regras, de aba na campanha e de área, o recado ${depoisSecao + depoisAba + depoisArea === 0 ? 'some nos três' : `fica (${depoisSecao}, ${depoisAba}, ${depoisArea})`}`);
  });
  // ---------- N1: uma verdade só entre o que a caixa mostra e o que conta como preenchido ----------
  await tentar('ACHADO-N1-tipos-de-resposta', async () => {
    await ir('campanhas'); await clicar(`[data-campanha="${campV}"]`); await clicar('[data-aba="campanha"]');
    const valores0 = await pg.locator('select[name="acao-do-tipo"]').evaluateAll((els) => els.map((e) => e.value));
    const faltam0 = await texto('#campos-que-faltam');
    const conta0 = faltam0.includes('O que fazer com cada tipo de resposta');
    // a contradição de antes: a caixa mostra uma ação escolhida e o campo conta como faltando
    const contradiz0 = conta0 && valores0.some((v) => v);
    const tipo1 = await pg.locator('select[name="acao-do-tipo"]').first().getAttribute('data-tipo');
    await pg.selectOption(`select[name="acao-do-tipo"][data-tipo="${tipo1}"]`, 'passar para a pessoa');
    await clicar('#guardar-campanha');
    const faltam1 = await texto('#campos-que-faltam');
    const c1 = (await m('campanhas')).find((c) => c.id === campV);
    await pg.goto(I.base); await pronto(); await ir('campanhas'); await clicar(`[data-campanha="${campV}"]`); await clicar('[data-aba="campanha"]');
    const valores1 = await pg.locator('select[name="acao-do-tipo"]').evaluateAll((els) => els.map((e) => `${e.dataset.tipo}=${e.value}`));
    const guardados = Object.keys(c1.acoes_por_tipo || {});
    const iguais = valores1.every((x) => { const [t, v] = x.split('='); return v ? guardados.includes(t) : !guardados.includes(t); });
    caso('ACHADO-N1-tipos-de-resposta', !contradiz0 && conta0 && valores0.every((v) => v === '') && !faltam1.includes('O que fazer com cada tipo de resposta') && guardados.join() === tipo1 && iguais,
      `nasce com ${valores0.filter((v) => !v).length} de ${valores0.length} caixas em Nenhuma escolha e ${faltam0.slice(0, 60)}… (${contradiz0 ? 'CONTRADIZ: caixa escolhida e campo faltando' : 'sem contradição'}); gesto: ${tipo1} → Passar a conversa para você e Guardar: o campo sai do que falta, o motor guardou ${guardados.length} tipo(s), e a tela reaberta mostra escolhido exatamente o que o motor guardou (${iguais ? 'sim' : 'NÃO'})`);
  });
  // ---------- N3 e N4: a fila só com visitas, e quem ainda não tem nome lido ----------
  await tentar('ACHADO-N3-fila-so-visitas', async () => {
    await ir('fila'); await clicar('[data-aba-fila="sair"]'); await clicar('#montar-fila');
    const itens = await m('fila');
    const soVisitas = itens.itens.length > 0 && itens.itens.every((x) => x.tipo === 'visita');
    const botao = await pg.locator('#ok-fila').count();
    const frase = await texto('#nada-espera-ok');
    const t = await pg.locator('#tela').innerText();
    // ordem prospeccao-desenho-telas-nomes-e-textos@2, passo 3: a frase diz que nada espera o ok e como o envio roda AGORA
    // (sozinho ou quando a pessoa manda), montada do estado da rotina de enviar
    const enviarSozinha = ((await m('estado')).rotinas || []).some((r) => r.nome === 'enviar' && r.sozinha);
    caso('ACHADO-N3-fila-so-visitas', soVisitas && botao === 0 && frase.includes('Nada aqui espera o seu ok') && (enviarSozinha ? /roda sozinho/.test(frase) : /quando você mandar/.test(frase)) && !/Nenhum item esperando/.test(t),
      `gesto: Montar a fila agora: ${itens.itens.length} visitas; botão do ok na tela: ${botao}; o que a tela diz: ${frase}`);
  });
  await tentar('ACHADO-N4-nome-nao-lido', async () => {
    await ir('fila');
    // ordem prospeccao-desenho-cortes-e-funcao@1, passo 2 (D134, que vale sobre o achado): o nome que não chegou não ganha
    // linha; a linha sem nome mostra no título o que identifica a pessoa (o pedaço do endereço do perfil) e as letras dele na foto
    const linhas = await pg.locator('#fila-itens > li').evaluateAll((els) => els.map((e) => ({ foto: (e.querySelector('.foto') || {}).textContent, linha: !!e.querySelector('[data-sem-nome]') && /\S/.test((e.querySelector('[data-sem-nome]') || {}).textContent || '') && !/ainda não lido/i.test(e.innerText), texto: e.innerText })));
    await ir('contatos');
    const cts = await m('contatos');
    const semNome = cts.filter((c) => !c.nome);
    const naLista = await pg.locator('#lista-contatos > li').evaluateAll((els) => els.map((e) => ({ id: e.dataset.contato, linha: !!e.querySelector('[data-sem-nome]') && !/ainda não lido/i.test(e.innerText), foto: (e.querySelector('.foto') || {}).textContent })));
    const frase = await texto('#lista-contatos [data-sem-nome]');
    const okFila = linhas.length > 0 && linhas.every((x) => x.linha && x.foto && x.foto !== '?');
    const okContatos = semNome.length > 0 && semNome.every((c) => naLista.some((x) => x.id === String(c.id) && x.linha && x.foto !== '?')) && naLista.filter((x) => x.linha).length === semNome.length;
    caso('ACHADO-N4-nome-nao-lido', okFila && okContatos && frase.length > 0 && !/ainda não lido/i.test(frase),
      `na Fila do dia, ${linhas.filter((x) => x.linha).length} de ${linhas.length} linhas sem nome com o pedaço do endereço do perfil no título e as letras dele na foto (${linhas.map((x) => x.foto).join(', ')}), sem linha de nome que não chegou; em Contatos, ${naLista.filter((x) => x.linha).length} de ${semNome.length} sem nome; o título: ${frase}`);
  });
  // ---------- N13: a conta no painel da Fila do dia igual à de Regras › «Conta» ----------
  await tentar('ACHADO-N13-conta-igual', async () => {
    await ir('fila');
    const tipoHoje = await texto('[data-hoje-tipo-conta] .conta-esq'); const contaHoje = await texto('[data-hoje-conta] .conta-esq');
    await ir('regras'); await clicar('[data-secao="conta"]');
    const tipoRegras = await texto('[data-situacao-item="tipo-conta"]'); const contaRegras = await texto('[data-conta-entrada] .valor-cfg');
    const t = await pg.locator('#tela').innerText();
    caso('ACHADO-N13-conta-igual', tipoHoje && tipoHoje === tipoRegras && contaHoje && contaHoje === contaRegras && !/não definida/.test(t),
      `painel Hoje: tipo de conta ${tipoHoje}, conta entrada ${contaHoje}; Regras › Conta: ${tipoRegras}, ${contaRegras}`);
  });
  // ---------- N2: cada recusa diz o motivo certo e o que fazer, a começar pela fila com tudo parado ----------
  await tentar('ACHADO-N2-fila-com-tudo-parado', async () => {
    await ir('fila'); await clicar('#parar-tudo');
    await clicar('#montar-fila');
    const r = await recado();
    await clicar('#soltar-tudo'); await clicar('#modal-confirmar');
    const solto = !(await m('estado')).parar_tudo;
    // ordem prospeccao-desenho-telas-nomes-e-textos@2, passo 5: o motivo próprio da parada, sem instrução de botão
    caso('ACHADO-N2-fila-com-tudo-parado', r.includes('A fila não monta com o sistema parado.') && !r.includes('rotina desligada ou parar tudo') && solto,
      `com tudo parado, gesto Montar a fila agora: ${r}; depois, soltar pelo modal (${solto ? 'solto' : 'NÃO solto'})`);
  });
  // ---------- N6: os dias do horário de trabalho com as mesmas caixas de marcar da regra dos horários ----------
  await tentar('ACHADO-N6-dias-por-caixa', async () => {
    await ir('regras'); await clicar('[data-secao="limites"]');
    const caixas = await pg.locator('[data-item="horario"] input[type="checkbox"][data-dia]').count();
    const texto0 = await pg.locator('[data-item="horario"] input[name="horario-dias"]').count();
    for (const d of ['seg', 'ter', 'qua', 'qui', 'sex', 'sab', 'dom']) { const c = pg.locator(`[data-item="horario"] input[data-dia="${d}"]`); if (await c.isChecked()) await c.uncheck(); }
    await clicar('[data-guardar="horario"]');
    const semDia = await recado();
    // a recusa redesenha a tela com o horário guardado: desmarca de novo e marca segunda e quarta
    for (const d of ['ter', 'qui', 'sex', 'sab', 'dom']) { const c = pg.locator(`[data-item="horario"] input[data-dia="${d}"]`); if (await c.isChecked()) await c.uncheck(); }
    await pg.check('[data-item="horario"] input[data-dia="seg"]'); await pg.check('[data-item="horario"] input[data-dia="qua"]');
    await clicar('[data-guardar="horario"]');
    const h1 = (await m('regras')).fixos.find((x) => x.tipo === 'horario');
    // ordem prospeccao-desenho-telas-nomes-e-textos@2, passo 4: o valor à direita é curto (o horário); os dias guardados
    // são os que ficam marcados nas caixas do ajuste
    const situacao = await pg.evaluate(() => [...document.querySelectorAll('[data-item="horario"] [data-dias-da-regra] label')].filter((l) => l.querySelector('input') && l.querySelector('input').checked).map((l) => l.textContent.trim().toLowerCase()).join(', '));
    const igualRegra = await pg.evaluate(() => {
      const a = document.querySelector('[data-item="horario"] [data-dias-da-regra]');
      return a ? `${a.className}|${[...a.querySelectorAll('label')].map((l) => `${l.className}>${l.querySelector('input').type}`).join(',')}` : '';
    });
    await clicar('[data-secao="agenda"]');
    const daRegra = await pg.evaluate(() => {
      const a = document.querySelector('[data-dias-da-regra="regra"]');
      return a ? `${a.className}|${[...a.querySelectorAll('label')].map((l) => `${l.className}>${l.querySelector('input').type}`).join(',')}` : '';
    });
    caso('ACHADO-N6-dias-por-caixa', caixas === 7 && texto0 === 0 && semDia.includes('Marque ao menos um dia') && JSON.stringify(h1.valor.dias) === '["seg","qua"]' && /^seg(unda)?, qua(rta)?$/.test(situacao) && igualRegra && igualRegra === daRegra,
      `${caixas} caixas de marcar e ${texto0} campo de texto para os dias; sem dia: ${semDia}; gesto: segunda e quarta, Guardar: o motor tem ${JSON.stringify(h1.valor.dias)} (${situacao}); o mesmo controle da regra dos horários: ${igualRegra && igualRegra === daRegra ? 'sim' : 'NÃO'}`);
    // de volta ao horário de partida do ensaio (segunda a sexta), para as outras cenas
    await ir('regras'); await clicar('[data-secao="limites"]');
    for (const d of ['ter', 'qui', 'sex']) await pg.check(`[data-item="horario"] input[data-dia="${d}"]`);
    await clicar('[data-guardar="horario"]');
  });
  // ---------- N12: os estados das regras ditos de forma que se entenda ----------
  await tentar('ACHADO-N12-estados-das-regras', async () => {
    const lidos = [];
    for (const s of ['seguranca', 'conversas']) {
      await ir('regras'); await clicar(`[data-secao="${s}"]`);
      // ordem prospeccao-desenho-telas-nomes-e-textos@2, passo 6: a seção é a lista dos ajustes (o valor de agora à direita);
      // a chave de cada um fica na página dele, aberta pela linha
      const ids = await pg.locator('[data-abre-ajuste]').evaluateAll((els) => els.map((e) => ({ item: e.dataset.abreAjuste, valor: (e.querySelector('.linha-valor') || {}).textContent || '' })));
      for (const x of ids) {
        await clicar(`[data-abre-ajuste="${x.item}"]`);
        const chave = await pg.evaluate(() => { const c = document.querySelector('[data-pagina-do-ajuste] [role="switch"]'); return c ? c.getAttribute('aria-label') : ''; });
        lidos.push({ item: x.item, valor: x.valor, chave });
        await clicar('[data-voltar-ajuste]');
      }
    }
    // ordem prospeccao-desenho-telas-nomes-e-textos@2, passo 4: o item só de ligar e desligar mostra o estado na palavra do
    // interruptor, e o valor à direita fica vazio; sem interruptor, o valor tem de existir
    const ruins = lidos.filter((x) => /^—|· Ativad|· Desativad|não definido ·/.test(x.valor) || (!x.valor.trim() && !x.chave));
    const semChaveVazia = ['erro-maximo', 'limite-trocas'].every((k) => { const l = lidos.find((x) => x.item === k); return l && !l.chave; });
    await ir('regras'); await clicar('[data-secao="seguranca"]');
    const nunca = lidos.find((x) => x.item === 'nunca-contatar');
    await pg.click('[data-chave-item="nunca-contatar"]'); await pg.waitForTimeout(100);
    const modal = (await pg.locator('dialog#modal[open]').count()) === 1;
    await pg.click('#modal-cancelar'); await pronto();
    const aindaVale = (await m('regras')).fixos.find((x) => x.tipo === 'nunca-contatar').ligado;
    caso('ACHADO-N12-estados-das-regras', ruins.length === 0 && semChaveVazia && nunca && nunca.chave === 'Desligar a lista' && modal && aindaVale,
      `${lidos.length - ruins.length} de ${lidos.length} estados em frase (${lidos.map((x) => `${x.valor}`).join('; ')}); sem chave que nada faz no número de erro e nas trocas: ${semChaveVazia ? 'sim' : 'NÃO'}; Desligar a lista pede confirmação no modal, e Cancelar deixa a lista valendo (${aindaVale ? 'vale' : 'NÃO vale'})`);
  });
  // ---------- N11: as escolhas ditas como padrões do sistema, e nenhum texto da tela que só vale para o dono ----------
  await tentar('ACHADO-N11-escolhas-do-sistema', async () => {
    await ir('regras'); await clicar('[data-secao="abertas"]');
    const qs = await m('perguntas');
    // (ordem prospeccao-desenho-lugar-de-cada-coisa@1, passo 7: o padrão do sistema de cada escolha está na parte da Ajuda
    // desta seção, a que o item Ajuda da barra abre; a mesma exigência: as sete escolhas ditas como padrões do sistema)
    const padroes = (await pg.evaluate(() => (window.ajudaDaTela().doMotor || []).map(([, t]) => t))).filter((t) => /Padrão do sistema: /.test(t)).map((t) => t.slice(t.indexOf('Padrão do sistema: ')));
    const lateral = await texto('[data-secao="abertas"]');
    const t = await pg.locator('#tela').innerText();
    caso('ACHADO-N11-escolhas-do-sistema', padroes.length === qs.length && qs.length === 7 && padroes.every((x) => x.startsWith('Padrão do sistema: ')) && lateral.includes('Escolhas do sistema') && !/decidi|Decidido/i.test(t),
      `${padroes.length} de ${qs.length} escolhas com Padrão do sistema: …; nome na lista: ${lateral.trim()}; decidi… na tela: ${/decidi|Decidido/i.test(t) ? 'SIM' : 'não'}`);
  });
  {
    // a revisão de todos os textos da tela atrás de frase que só vale para o dono de uma instalação: os textos do
    // código da tela (fora os comentários), lidos da casa única deles
    const fonte = fs.readFileSync(path.join(process.env.PROSPECCAO_UI || path.join(app, 'ui'), 'app.js'), 'utf8').split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n')
      + fs.readFileSync(path.join(app, 'src', 'tela.rs'), 'utf8').split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n');
    const INSTANCIA = [/já decidiu/i, /você decidiu/i, /Decidido:/, /Escolhas decididas/, /decidida trocada/, /quem instalou o sistema para você/i, /o operador/i, /seguro saúde/i, /planejamento/i];
    const achados = INSTANCIA.filter((x) => x.test(fonte)).map(String);
    caso('PORTABILIDADE-textos-da-tela', achados.length === 0, `${INSTANCIA.length - achados.length} de ${INSTANCIA.length} formas de frase de instância ausentes dos textos da tela${achados.length ? `; presentes: ${achados.join(', ')}` : ''}`);
  }
  // ---------- N10: o contato de teste, também pelo endereço colado, e a lista sem quem está em campanha comum ----------
  await tentar('ACHADO-N10-contato-de-teste', async () => {
    await ir('regras'); await clicar('[data-secao="teste"]');
    const cts = await m('contatos');
    const emCampanha = cts.filter((c) => (c.campanhas || []).some((k) => k.id === campV)).map((c) => String(c.id));
    // passo 12 da ordem prospeccao-desenho-telas-nomes-e-textos@2 (item 5 da fila): a tela não oferece lista nenhuma de
    // contatos (antes: a lista sem quem está em campanha comum); a mesma exigência, nenhuma pessoa de campanha comum
    // oferecida, e a recusa de quem está numa, abaixo
    const oferecidos = await pg.locator('#teste-contato option, [data-secao-teste] select option').evaluateAll((os) => os.map((o) => o.value).filter(Boolean));
    const nenhumComum = emCampanha.length > 0 && emCampanha.every((id) => !oferecidos.includes(id));
    // colar o endereço de quem está numa campanha comum: recusado
    await pg.fill('#teste-endereco', url('Ana Fictícia')); await clicar('#indicar-teste');
    const recusa = await recado();
    // colar o endereço de quem ainda não é contato: entra nos contatos e vira o contato de teste
    const nova = await ctl('/pessoas', { nome: 'Rita Testadora', grau: 1, titulo: 'Cargo Fictício' });
    const urlR = `https://www.linkedin-de-mentira.test/in/${nova.pessoa.id}`;
    await pg.fill('#teste-endereco', urlR); await clicar('#indicar-teste');
    const r = await recado();
    const t = await m('teste');
    const rita = (await m('contatos')).find((c) => (c.chave || '').includes(String(nova.pessoa.id)));
    caso('ACHADO-N10-contato-de-teste', nenhumComum && recusa.includes('campanha comum') && r.startsWith('Contato de teste indicado') && rita && t.contato === rita.id,
      `a tela oferece ${oferecidos.length} pessoa(s) numa lista, nenhuma das ${emCampanha.length} da campanha comum; colando o endereço de quem está em campanha: ${recusa}; gesto: endereço de quem ainda não é contato, Indicar: ${r} (contato de teste: ${t.contato === (rita || {}).id ? 'a pessoa colada' : 'OUTRA'})`);
  });
  // ---------- N7: a agenda ligada por link dita pelo que ela faz ----------
  await tentar('ACHADO-N7-link-dito-pelo-que-faz', async () => {
    await ir('regras'); await clicar('[data-secao="agenda"]');
    await pg.selectOption('#agenda-forma', 'link'); await pronto();
    await pg.fill('[data-nome="link"]', 'https://agenda-ficticia.test/conversa-N7'); await clicar('#ligar-agenda');
    const a = (await m('agenda')).agendas.find((x) => x.forma === 'link');
    // (ordem prospeccao-desenho-lugar-de-cada-coisa@1, passo 7: a linha da agenda ligada diz a forma; o que a forma faz está
    // na parte da Ajuda desta seção, a mesma exigência: o link dito pelo que ele faz, e nunca como só lê)
    const linha = `${await texto(`[data-agenda="${a.id}"]`)} ${await explicacaoDe(pg, 'agenda-forma')}`;
    caso('ACHADO-N7-link-dito-pelo-que-faz', /o link só é mandado à pessoa/i.test(linha) && !/só lê/i.test(linha), `a agenda ligada por link diz: ${linha.slice(0, 200)}`);
  });
  // ---------- N8: o formulário da ligação por API, refeito com o autorizar primeiro ----------
  await tentar('ACHADO-N8-formulario-da-api', async () => {
    await ir('regras'); await clicar('[data-secao="agenda"]');
    await pg.selectOption('#agenda-forma', 'api'); await pronto();
    const fApi = (await m('agenda')).formas.find((f) => f.forma === 'api');
    const ordem = await pg.evaluate(() => { const a = document.getElementById('autorizar-pelo-navegador'); const b = document.getElementById('abrir-colar'); return !!a && !!b && !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING); });
    const recolhido = (await pg.locator('#lugar-de-colar').count()) === 0;
    const camposAuG = await pg.locator('[data-autorizar]').evaluateAll((els) => els.map((e) => `${e.dataset.autorizar}:${e.type}`));
    const pedeRenovacao = (await pg.locator('#autorizar-pelo-navegador').innerText()).toLowerCase().includes('código de renovação (');
    await clicar('#abrir-colar');
    const rotulos = await pg.locator('#lugar-de-colar label').allInnerTexts();
    const locG = await pg.locator('#lugar-de-colar [data-nome="locatario"]').count();
    const vezesToken = (await pg.locator('#tela').innerText()).split(fApi.aviso_do_token_que_vence).length - 1;
    await pg.selectOption('#agenda-opcao', 'microsoft'); await pronto();
    const camposAuM = await pg.locator('[data-autorizar]').evaluateAll((els) => els.map((e) => e.dataset.autorizar));
    if ((await pg.locator('#lugar-de-colar').count()) === 0) await clicar('#abrir-colar');
    const locM = await pg.locator('#lugar-de-colar [data-nome="locatario"]').count();
    await foto2(pg, '12a-agenda-autorizar-pelo-navegador');
    caso('ACHADO-N8-formulario-da-api', ordem && recolhido && camposAuG.join() === 'identificador:password,segredo:password' && !pedeRenovacao && !rotulos.some((x) => x.includes('(opcional)')) && locG === 0 && vezesToken === 1 && camposAuM.includes('locatario') && locM === 1,
      `autorizar vem primeiro (${ordem ? 'sim' : 'NÃO'}) e colar fica recolhido (${recolhido ? 'sim' : 'NÃO'}); campos para autorizar no Google: ${camposAuG.join(', ')} (nenhum pede o código de renovação: ${pedeRenovacao ? 'NÃO' : 'sim'}); no lugar de colar, ${rotulos.filter((x) => x.includes('(opcional)')).length} rótulos com (opcional), locatário no Google ${locG} e na Microsoft ${locM}; o aviso do token que vence aparece ${vezesToken} vez`);
  });
  // ---------- a autorização pelo navegador, pelos próprios controles: Google, Microsoft, negar, cancelar, prazo, fechar ----------
  const pedidos = [];
  const autorizarPelaTela = async (inst, opcao, id, segredo, decisao) => {
    await inst.ir('regras'); await inst.clicar('[data-secao="agenda"]');
    await inst.pg.selectOption('#agenda-forma', 'api'); await inst.pronto();
    await inst.pg.selectOption('#agenda-opcao', opcao); await inst.pronto();
    await inst.pg.fill('[data-autorizar="identificador"]', id);
    if (segredo) await inst.pg.fill('[data-autorizar="segredo"]', segredo);
    const aba = inst.pg.waitForEvent('popup', { timeout: 8000 });
    await inst.clicar('#autorizar-agenda');
    const pop = await aba;
    await pop.waitForLoadState('domcontentloaded').catch(() => null);
    await pop.waitForURL(/oauth2/, { timeout: 8000 }).catch(() => null);
    const endereco = pop.url();
    const esperando = await inst.texto('#autorizacao-frase');
    const camposVazios = await inst.pg.locator('[data-autorizar]').evaluateAll((els) => els.every((e) => !e.value));
    const ultimo = inst.respostas.map((x) => { try { return JSON.parse(x); } catch { return {}; } }).filter((x) => x.dado && x.dado.pedido).pop();
    if (ultimo) pedidos.push(ultimo.dado.pedido);
    if (decisao) { await pop.click(`button[value="${decisao}"]`); await pop.waitForLoadState('domcontentloaded').catch(() => null); }
    return { pop, endereco, esperando, camposVazios, pedido: ultimo && ultimo.dado.pedido };
  };
  const esperarFim = async (inst) => inst.pg.waitForFunction(() => { const a = document.getElementById('autorizacao'); const r = document.getElementById('recado'); return (r && /Agenda ligada/.test(r.textContent)) || (a && a.dataset.andamento !== 'esperando'); }, null, { timeout: 15000 }).then(() => inst.pronto());
  for (const [opcao, id, segredo, rotulo] of [['google', ID_G, SEG_G, 'Google'], ['microsoft', ID_M, SEG_M, 'Microsoft']]) {
    await tentar(`AUTORIZAR-${opcao}-pelos-controles`, async () => {
      const antes = (await m('agenda')).agendas.length;
      const a = await autorizarPelaTela(I, opcao, id, segredo, 'aceitar');
      const pagina = await a.pop.locator('body').innerText().catch(() => '');
      await esperarFim(I);
      const r = await recado();
      const ags = (await m('agenda')).agendas;
      const nova = ags.length === antes + 1 ? ags[ags.length - 1] : null;
      const fechada = await portaFechada(portaDe(a.endereco));
      if (opcao === 'google') await foto2(pg, '12b-agenda-autorizada-pelo-navegador');
      await a.pop.close();
      caso(`AUTORIZAR-${opcao}-pelos-controles`, a.esperando.length > 0 && a.camposVazios && /oauth2/.test(a.endereco) && pagina.includes('Pronto') && r.startsWith('Agenda ligada') && nova && nova.opcao === opcao && nova.autorizada && nova.renova && fechada,
        `${rotulo}: gestos Autorizar no navegador e, na página que abriu numa aba nova, Permitir; enquanto espera: ${a.esperando}; os campos esvaziam; o fim: ${r}; a agenda ligada ${nova ? `(${nova.opcao}, autorizada, renova sozinha)` : 'NÃO apareceu'}; a porta de retorno ${fechada ? 'fechada' : 'ABERTA'}`);
    });
  }
  await tentar('AUTORIZAR-negada-e-tentar-de-novo', async () => {
    const antes = (await m('agenda')).agendas.length;
    const a = await autorizarPelaTela(I, 'google', ID_G, SEG_G, 'negar');
    await esperarFim(I);
    const frase = await texto('#autorizacao-frase'); const andamento = await I.pg.locator('#autorizacao').getAttribute('data-andamento');
    const tentar2 = await I.pg.locator('#tentar-autorizacao').count();
    await a.pop.close();
    // «Tentar de novo» começa outro pedido (abre outra aba), com os mesmos valores, sem a pessoa digitar de novo
    const aba = I.pg.waitForEvent('popup', { timeout: 8000 });
    await I.clicar('#tentar-autorizacao');
    const pop2 = await aba; await pop2.waitForURL(/oauth2/, { timeout: 8000 }).catch(() => null);
    const outro = pop2.url() !== a.endereco && /oauth2/.test(pop2.url());
    // e «Cancelar», enquanto espera: nada é guardado e a porta fecha
    await I.clicar('#cancelar-autorizacao');
    const fCancel = await texto('#autorizacao-frase'); const aCancel = await I.pg.locator('#autorizacao').getAttribute('data-andamento');
    const fechada = await portaFechada(portaDe(pop2.url()));
    await pop2.close();
    const depois = (await m('agenda')).agendas.length;
    caso('AUTORIZAR-negada-e-tentar-de-novo', andamento === 'negada' && frase.includes('não autorizou') && tentar2 === 1 && outro && aCancel === 'cancelada' && fechada && depois === antes,
      `gesto Negar na página: ${frase}, com Tentar de novo; gesto Tentar de novo: outra página de autorização abriu (${outro ? 'sim' : 'NÃO'}); gesto Cancelar: ${fCancel} (porta ${fechada ? 'fechada' : 'ABERTA'}); agendas: ${antes} antes, ${depois} depois`);
  });
  await tentar('AUTORIZAR-fechar-a-tela-cancela', async () => {
    const a = await autorizarPelaTela(I, 'google', ID_G, SEG_G, null);
    await a.pop.close();
    // fechar a tela (ir para outro endereço) com o pedido esperando
    await I.pg.goto(I.base); await I.pronto(); await I.pg.waitForTimeout(400);
    const v = await m('agenda.autorizacao', { pedido: a.pedido });
    const fechada = await portaFechada(portaDe(a.endereco));
    caso('AUTORIZAR-fechar-a-tela-cancela', v.andamento === 'cancelada' && fechada, `com o pedido esperando, a tela fechou: o andamento ficou ${v.andamento} e a porta de retorno ${fechada ? 'fechou' : 'ficou ABERTA'}`);
  });
  await tentar('AUTORIZAR-prazo', async () => {
    const P = await subir('prazo', { PROSPECCAO_PRAZO_AUTORIZACAO: '2' });
    const a = await autorizarPelaTela(P, 'google', ID_G, SEG_G, null);
    await esperarFim(P);
    const frase = await P.texto('#autorizacao-frase'); const andamento = await P.pg.locator('#autorizacao').getAttribute('data-andamento');
    const tentar2 = await P.pg.locator('#tentar-autorizacao').count();
    await a.pop.close(); await P.pg.close(); P.pr.kill('SIGTERM');
    caso('AUTORIZAR-prazo', andamento === 'prazo' && frase.length > 0 && tentar2 === 1, `sem autorizar na página, o prazo (2 s no ensaio; 5 minutos no aplicativo) acabou: ${frase}, com Tentar de novo`);
  });
  // ---------- P55: a agenda de token colado que vence oferece autorizar pelo navegador ----------
  await tentar('ACHADO-token-que-vence-oferece-autorizar', async () => {
    await ir('regras'); await clicar('[data-secao="agenda"]');
    await pg.selectOption('#agenda-forma', 'api'); await pronto(); await pg.selectOption('#agenda-opcao', 'google'); await pronto();
    await clicar('#abrir-colar');
    await pg.fill('#lugar-de-colar [data-nome="token"]', TOKEN); await clicar('#ligar-agenda');
    const a = (await m('agenda')).agendas.find((x) => x.vence);
    const oferta = await texto(`[data-vence-oferta="${a.id}"]`);
    await pg.selectOption('#agenda-forma', 'link'); await pronto();
    await clicar(`[data-autorizar-no-lugar="${a.id}"]`);
    const forma = await pg.inputValue('#agenda-forma');
    const foco = await pg.evaluate(() => (document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.autorizar : null));
    caso('ACHADO-token-que-vence-oferece-autorizar', a && oferta.includes('Autorize pelo navegador') && forma === 'api' && foco === 'identificador',
      `a agenda do token colado diz ${oferta.slice(0, 90)}…; gesto Autorizar pelo navegador na linha dela: a forma vira ${forma} e o cursor vai ao campo ${foco}`);
  });
  // ---------- nenhum valor nem o endereço de autorização na tela, nas respostas à tela, no registro nem na planilha ----------
  await tentar('AUTORIZAR-nada-secreto-a-vista', async () => {
    const proibidos = [MARCA, 'oauth2', ag.agendas];
    const sem = (t) => !proibidos.some((x) => String(t).includes(x));
    const lugares = [];
    // junção 17, passo 2 (décimo acréscimo à nota do gerente à D89, (av)): a resposta que começa a autorização traz
    // a página em «endereco_para_copiar», que a tela mostra enquanto espera; ela só pode levar o identificador, nunca
    // o segredo nem código; tirada essa página, nenhuma resposta leva marcador, página de autorização ou da agenda
    const paginas = [];
    const semPagina = I.respostas.map((x) => { try { const v = JSON.parse(x); if (v.dado && v.dado.endereco_para_copiar) { paginas.push(v.dado.endereco_para_copiar); delete v.dado.endereco_para_copiar; } return JSON.stringify(v); } catch { return x; } });
    const segredosNaPagina = paginas.filter((u) => [SEG_G, SEG_M, `${MARCA}-codigo-`, 'client_secret', 'code_verifier'].some((x) => u.includes(x)));
    lugares.push(['as respostas aos pedidos da tela (sem a página para copiar)', I.respostas.length > 0 && semPagina.every(sem)]);
    lugares.push([`as ${paginas.length} páginas para copiar (sem segredo nem código)`, paginas.length > 0 && segredosNaPagina.length === 0]);
    await ir('regras'); await clicar('[data-secao="agenda"]'); await pg.selectOption('#agenda-forma', 'api'); await pronto();
    lugares.push(['a tela da ligação reaberta (página inteira)', sem(await pg.content())]);
    lugares.push(['os campos da tela', sem(await pg.locator('input, textarea').evaluateAll((els) => els.map((e) => e.value).join(' ')))]);
    lugares.push(['o registro (resposta)', sem(JSON.stringify(await m('registro')))]);
    await ir('registro'); await clicar('.pilula:has-text("Acontecimentos")');
    lugares.push(['o registro (tela)', sem(await pg.locator('#tela').innerText())]);
    lugares.push(['os avisos', sem(JSON.stringify((await m('estado')).avisos))]);
    lugares.push(['a planilha exportada', sem(await m('exportar'))]);
    lugares.push(['as agendas que a tela recebe', sem(JSON.stringify(await m('agenda')))]);
    const tipos = await pg.evaluate(() => true);
    const ok = lugares.filter(([, x]) => x).length;
    caso('AUTORIZAR-nada-secreto-a-vista', ok === lugares.length && tipos, `${ok} de ${lugares.length} lugares sem o marcador, sem o endereço de autorização e sem a página da agenda: ${lugares.map(([l, x]) => `${l}: ${x ? 'limpo' : 'COM'}`).join('; ')}; ${pedidos.length} pedidos de autorização feitos`);
  });
  // ---------- a revisão de desenho, de nomes, de ajuda e de estilo das telas novas, nas três larguras ----------
  await tentar('DESENHO-achados', async () => {
    const LARG = [[1024, 640], [1280, 800], [1440, 900]];
    const estadosA = [
      ['achados-fila-so-visitas', async () => { await ir('fila'); await clicar('[data-aba-fila="sair"]'); }],
      ['achados-contatos-sem-nome', async () => { await ir('contatos'); }],
      ['achados-regras-limites', async () => { await ir('regras'); await clicar('[data-secao="limites"]'); }],
      ['achados-regras-seguranca', async () => { await clicar('[data-secao="seguranca"]'); }],
      ['achados-modal-desligar-lista', async () => { await pg.click('[data-chave-item="nunca-contatar"]'); await pg.waitForTimeout(120); }],
      ['achados-regras-conversas', async () => { await pg.click('#modal-cancelar'); await pronto(); await clicar('[data-secao="conversas"]'); }],
      ['achados-regras-conta', async () => { await clicar('[data-secao="conta"]'); }],
      ['achados-regras-escolhas', async () => { await clicar('[data-secao="abertas"]'); }],
      ['achados-regras-contato-de-teste', async () => { await clicar('[data-secao="teste"]'); }],
      ['achados-agenda-autorizar-google', async () => { await clicar('[data-secao="agenda"]'); await pg.selectOption('#agenda-forma', 'api'); await pronto(); await pg.selectOption('#agenda-opcao', 'google'); await pronto(); }],
      ['achados-agenda-colar-microsoft', async () => { await pg.selectOption('#agenda-opcao', 'microsoft'); await pronto(); await clicar('#abrir-colar'); }],
      ['achados-agenda-esperando', async () => {
        await pg.selectOption('#agenda-opcao', 'google'); await pronto();
        await pg.fill('[data-autorizar="identificador"]', ID_G); await pg.fill('[data-autorizar="segredo"]', SEG_G);
        const aba = pg.waitForEvent('popup', { timeout: 8000 }); await clicar('#autorizar-agenda'); await (await aba).close();
      }],
      ['achados-agenda-cancelada', async () => { await clicar('#cancelar-autorizacao'); }],
    ];
    const medidaA = { larguras: LARG.map((x) => x.join('×')), estados: [] };
    const nomesA = new Set(); const ajudaA = [];
    for (const [nome, abrir] of estadosA) {
      await pg.setViewportSize({ width: 1280, height: 800 });
      await abrir();
      await pg.evaluate(() => window.scrollTo(0, 0));
      for (const x of await lerNomes(pg)) nomesA.add(x);
      ajudaA.push({ estado: nome, ...(await medirAjuda(pg)) });
      await conferirTela(pg, null, `estado-${nome}`);
      const porLargura = {};
      for (const [w, a2] of LARG) { await pg.setViewportSize({ width: w, height: a2 }); await pg.waitForTimeout(120); porLargura[`${w}×${a2}`] = await medirDesenho(pg); }
      medidaA.estados.push({ estado: nome, ...porLargura });
      if (['achados-fila-so-visitas', 'achados-contatos-sem-nome', 'achados-regras-limites', 'achados-regras-seguranca', 'achados-regras-contato-de-teste', 'achados-agenda-esperando'].includes(nome)) { await pg.setViewportSize({ width: 1280, height: 800 }); await foto2(pg, `12-${nome}`); }
    }
    await pg.setViewportSize({ width: 1280, height: 800 });
    for (const [w, a2] of LARG) {
      const k = `${w}×${a2}`;
      const probs = medidaA.estados.flatMap((e) => e[k].problemas.map((x) => `${e.estado}: ${x.tipo} ${x.el} (${x.det})`));
      const total = medidaA.estados.reduce((n, e) => n + e[k].medidos, 0);
      caso(`DESENHO-achados-${k}`, probs.length === 0, `${medidaA.estados.length} telas e estados novos, ${total} elementos medidos: ${probs.length ? `${probs.length} problemas: ${probs.slice(0, 4).join(' | ')}` : '0 problemas'}`);
    }
    fs.writeFileSync(path.join(telasDir, 'achados-medido.json'), JSON.stringify({ hora: new Date().toISOString(), ...medidaA }, null, 1));
    const listaA = [...nomesA].sort((x, y) => x.localeCompare(y, 'pt-BR'));
    const tecA = listaA.filter((x) => TECNICO.some((r) => r.test(x)));
    caso('NOMES-achados', tecA.length === 0, `${listaA.length - tecA.length} de ${listaA.length} nomes lidos em ${estadosA.length} estados novos sem nome técnico${tecA.length ? `: ${tecA.slice(0, 5).join(' | ')}` : ''}`);
    const vistosA = new Map();
    // a busca do topo explica ao ser tocada (o caso AJUDA-busca-ao-tocar, no ensaio inteiro)
    for (const e of ajudaA) for (const c of e.campos.filter((x) => x.chave !== 'busca')) { const k = `${c.chave || '(sem explicação)'} · ${c.campo}`; vistosA.set(k, (vistosA.has(k) ? vistosA.get(k) : true) && c.explicado); }
    const faltamA = [...vistosA].filter(([, ok]) => !ok).map(([k]) => k);
    caso('AJUDA-achados', faltamA.length === 0, `${vistosA.size - faltamA.length} de ${vistosA.size} campos à vista nos estados novos com a explicação embaixo${faltamA.length ? `; sem: ${faltamA.slice(0, 6).join(' | ')}` : ''}`);
  });
  await pg.close(); I.pr.kill('SIGTERM');
  // ---------- defeitos plantados novos ----------
  // (o M-T7 mudou de sentido na junção 17: o endereço chega à tela de propósito; o defeito é ele levar o segredo, e
  // quem o pega é o bloco da junção 17)
  for (const [id, descricao] of [['M-T8', 'Cancelar diz que cancelou e o pedido continua esperando']]) {
    await tentar(`MUTANTE-${id}`, async () => {
      const X = await subir(`mutante-${id}`, { PROSPECCAO_MUTANTE_TELA: id });
      const a = await autorizarPelaTela(X, 'google', ID_G, SEG_G, null);
      let pegou;
      {
        await X.clicar('#cancelar-autorizacao');
        const v = await X.m('agenda.autorizacao', { pedido: a.pedido });
        pegou = v.andamento !== 'cancelada' || !(await portaFechada(portaDe(a.endereco)));
      }
      await a.pop.close().catch(() => null); await X.pg.close(); X.pr.kill('SIGTERM');
      caso(`MUTANTE-${id}`, pegou, `defeito plantado (${descricao}): ${pegou ? 'pego' : 'NÃO pego'}`);
    });
  }
  agM.kill('SIGTERM');
}
// os programas de mentira do Claude e do Codex (junção 7): respondem ao estado, ao «entrar», ao «sair» e ao pedido
// como o motor espera que os de verdade respondam, conforme os arquivos de controle na própria pasta; nunca são os
// programas de verdade (a ponte procura só nesta pasta). A página que o «entrar» diz abrir é da própria máquina.
const PROGRAMA_DE_MENTIRA = `#!/bin/sh
D=$(dirname "$0")
N=$(basename "$0")
printf '%s\\n' "$*" >> "$D/chamadas-$N"
E=$(cat "$D/estado-$N" 2>/dev/null || echo sem-conta)
if { [ "$N" = claude ] && [ "$1" = auth ] && [ "$2" = status ]; } || { [ "$N" = codex ] && [ "$1" = login ] && [ "$2" = status ]; }; then
  case "$E" in
    sem-conta) if [ "$N" = claude ]; then echo '{"loggedIn": false, "authMethod": "none"}'; else echo 'Not logged in' >&2; fi; exit 1;;
    assinatura) if [ "$N" = claude ]; then echo '{"loggedIn": true, "authMethod": "claude.ai", "subscriptionType": "max"}'; else echo 'Logged in using ChatGPT'; fi;;
    chave) if [ "$N" = claude ]; then echo '{"loggedIn": true, "authMethod": "api_key", "apiKeySource": "/login managed key"}'; else echo 'Logged in using an API key - CHAVE-FICTICIA***'; fi;;
    demora) exec sleep 30;;
    lenta) sleep 2; if [ "$N" = claude ]; then echo '{"loggedIn": true, "authMethod": "claude.ai"}'; else echo 'Logged in using ChatGPT'; fi;;
    *) echo 'uma saida que ninguem conhece';;
  esac
  exit 0
fi
if { [ "$N" = claude ] && [ "$1" = auth ] && [ "$2" = login ]; } || { [ "$N" = codex ] && [ "$1" = login ]; }; then
  echo $$ > "$D/pid-entrar-$N"
  L=$(cat "$D/entrar-$N" 2>/dev/null || echo bem)
  echo "Abrindo o navegador: https://127.0.0.1:9/pagina-de-entrada-MARCADOR-J7"
  case "$L" in
    bem) sleep 2; echo assinatura > "$D/estado-$N"; echo 'Login successful';;
    bem-lento) sleep 1; echo lenta > "$D/estado-$N"; echo 'Login successful';;
    chave) sleep 2; echo chave > "$D/estado-$N";;
    negado) sleep 2; echo 'Login failed: access_denied' >&2; exit 1;;
    demora) exec sleep 60;;
  esac
  exit 0
fi
if { [ "$N" = claude ] && [ "$1" = auth ] && [ "$2" = logout ]; } || { [ "$N" = codex ] && [ "$1" = logout ]; }; then
  echo sem-conta > "$D/estado-$N"; echo 'Logged out'; exit 0
fi
cat > /dev/null
echo '{"texto": "Tudo certo. MARCADOR-J7-PROGRAMA"}'
`;

// a junção 7 pela tela: a IA só pelas formas de partida (D88), cada forma em cada estado, o «entrar» que termina bem, o
// negado, o prazo, o cancelar, o «sair», o usar e o desligar; o horário guardado; o cadastro do aplicativo da agenda
// com o texto para a IA da pessoa (D87); os primeiros passos; o token colado que venceu; a conta perguntada ao ligar o
// acesso. Cada caso pelos próprios controles, numa instalação de ensaio só deste bloco. Também roda sozinho
// (PROSPECCAO_SO_JUNCAO7=1), inclusive contra a tela de antes, para provar que cada caso falha no código de antes.
async function blocoJuncao7({ browser, tmp, pTelas, pCtl, procs }) {
  const agM = spawn('python3', ['-u', path.join(casa, 'agenda-de-mentira', 'servidor.py'), '--porta-agendas', '0', '--porta-controle', '0'], { stdio: ['ignore', 'pipe', 'ignore'] });
  procs.push(agM);
  const ag = await new Promise((ok, falha) => { let b = ''; agM.stdout.on('data', (d) => { b += d; const i = b.indexOf('\n'); if (i >= 0) ok(JSON.parse(b.slice(0, i))); }); setTimeout(() => falha(new Error('a agenda de mentira não subiu')), 15000); });
  const agCtl = async (rota, corpo) => (await fetch(`${ag.controle}${rota}`, corpo ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) } : {})).json();
  const TOKEN = 'token-ficticio-MARCADOR-J7T';
  await agCtl('/agenda', { id: 'tj7', fornecedor: 'google', token: TOKEN, token_vence: true, eventos: [] });
  const subir = async (nome, extra = {}) => {
    const p = await portaLivre();
    const prog = path.join(tmp, `programas-j7-${nome}`);
    fs.mkdirSync(prog, { recursive: true });
    for (const n of ['claude', 'codex']) { fs.writeFileSync(path.join(prog, n), PROGRAMA_DE_MENTIRA); fs.chmodSync(path.join(prog, n), 0o755); }
    // uma forma por arquivo na pasta de dados (como alguém que configura por comando): a tela não pode oferecê-la
    const dados = path.join(tmp, `dados-j7-${nome}`);
    fs.mkdirSync(path.join(dados, 'formas-de-ia'), { recursive: true });
    fs.writeFileSync(path.join(dados, 'formas-de-ia', 'por-arquivo.json'), JSON.stringify({ nome: 'Forma por arquivo MARCADOR-J7-ARQUIVO', comando: ['/bin/sh', '-c', 'exit 3'], forma: 'texto' }));
    const pr = spawn(path.join(process.env.PROSPECCAO_ALVO || path.join(app, 'target'), 'debug', 'ponte-de-ensaio'), [String(p)], {
      env: { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => k !== 'PROSPECCAO_IA_ENSAIO')), PROSPECCAO_DADOS: dados, PROSPECCAO_MENTIRA_TELAS: `http://127.0.0.1:${pTelas}`, PROSPECCAO_MENTIRA_CONTROLE: `http://127.0.0.1:${pCtl}`,
        PROSPECCAO_IA_PROGRAMAS: prog, PROSPECCAO_IA_PRAZO_ESTADO: '3', PROSPECCAO_PRAZO_ENTRAR: '4', PROSPECCAO_PRIMEIRA_ABERTURA: '1', ...extra },
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    procs.push(pr);
    await esperarPorta(p);
    const base = `http://127.0.0.1:${p}`;
    const m = async (n, args = {}) => { const r = await (await fetch(`${base}/pedido`, { method: 'POST', body: JSON.stringify({ nome: n, args }) })).json(); if (!r.ok) throw new Error(`${n}: ${r.erro}`); return r.dado; };
    await m('ensaio.relogio', {});
    await m('ensaio.agenda_base', { opcao: 'google', base: ag.agendas }).catch(() => null);
    const pg = await browser.newPage({ viewport: { width: 1280, height: 800 }, locale: 'pt-BR' });
    pg.setDefaultTimeout(6000);
    const respostas = [];
    pg.on('response', async (r) => { if (r.url().endsWith('/pedido')) { try { respostas.push(await r.text()); } catch { /* a página fechou */ } } });
    const pronto = async () => { await pg.waitForTimeout(60); await pg.waitForFunction(() => document.body.dataset.pronto === 'sim', null, { timeout: 30000 }); };
    const clicar = async (sel) => { await pg.click(sel); await pronto(); };
    const ir = async (area) => clicar(`.menu-item[data-area="${area}"]`);
    const recado = async () => (await pg.locator('#recado').first().textContent().catch(() => '')) || '';
    const texto = async (sel) => (await pg.locator(sel).first().textContent({ timeout: 2000 }).catch(() => '')) || '';
    const falso = (arq, v) => fs.writeFileSync(path.join(prog, arq), `${v}\n`);
    // espera a forma sair de «Conferindo…» (a pergunta roda em segundo plano)
    const conferida = async (f, ms = 12000) => { await pg.waitForFunction((x) => { const el = document.querySelector(`[data-forma-ia="${x}"]`); return el && el.dataset.estadoIa !== 'conferindo'; }, f, { timeout: ms }); await pg.waitForTimeout(80); };
    // passo 6 (item 3 da fila): com a IA desativada, as formas ficam fechadas até a pessoa ligar a IA; sem forma usada antes,
    // ligar abre a escolha
    const regrasIa = async () => { await ir('regras'); await clicar('[data-secao="acesso"]'); if ((await pg.locator('#formas-de-ia').count()) === 0 && (await pg.locator('#ligar-ia').count()) === 1) await clicar('#ligar-ia'); await conferida('claude'); await conferida('codex'); };
    const conferir = async (f) => { await pg.click(`[data-ia-conferir="${f}"]`); await pg.waitForTimeout(150); await conferida(f); };
    // junção 8, passo 7: «Usar esta IA», «Testar a IA» e «Conferir e guardar» rodam numa linha à parte; a tela mostra o
    // andamento e, ao terminar, se redesenha
    const fimDoGesto = async (ms = 15000) => { await pg.waitForFunction(() => !document.querySelector('[data-ia-trabalho]') && document.body.dataset.pronto === 'sim', null, { timeout: ms }); await pg.waitForTimeout(120); };
    await pg.goto(base); await pronto();
    return { p, pr, base, m, pg, respostas, pronto, clicar, ir, recado, texto, falso, conferida, regrasIa, conferir, prog, fimDoGesto };
  };
  const tentar = async (id, fazer) => { try { await fazer(); } catch (e) { caso(id, false, `o passo pela tela não deu certo: ${String(e.message || e).split('\n')[0].slice(0, 220)}`); } };
  const vivo = (prog, n) => { try { const pid = Number(fs.readFileSync(path.join(prog, `pid-entrar-${n}`), 'utf8').trim()); process.kill(pid, 0); return true; } catch { return false; } };

  const J = await subir('principal');
  const { m, pg, ir, clicar, recado, texto, pronto, falso, conferida, regrasIa, conferir, fimDoGesto } = J;

  // ---------- os primeiros passos: na primeira abertura, o que falta montar, lido do motor ----------
  await tentar('PASSOS-primeira-abertura', async () => {
    const area = await pg.evaluate(() => document.body.dataset.area);
    const itens = await pg.locator('[data-primeiro-passo]').evaluateAll((els) => els.map((x) => `${x.dataset.primeiroPasso}=${x.dataset.feito}`));
    const ias = await pg.locator('[data-passo-ia]').count();
    const faltam = await texto('#passos-faltam');
    await pg.goto(J.base); await pronto();
    const depois = await pg.evaluate(() => document.body.dataset.area);
    await ir('ajuda');
    const naAjuda = await pg.locator('#primeiros-passos [data-primeiro-passo]').count();
    caso('PASSOS-primeira-abertura', area === 'ajuda' && itens.join(',') === 'ia=nao,sobre=nao,agenda=nao,campanha=nao,teste=nao' && ias === 5 && faltam.startsWith('Faltam 5 de 5') && depois === 'fila' && naAjuda === 5,
      `instalação nova: a tela abriu em ${area}, com ${itens.length} passos (${itens.join(', ')}), cada um com o que a IA da pessoa pode fazer (${ias}); ${faltam}; reaberta, abre em ${depois}; na Ajuda, os ${naAjuda} passos continuam`);
  });
  await foto2(pg, '13-primeiros-passos');

  // ---------- D88: na tela, só as três formas de partida; nenhum campo de chave de API, token ou forma por arquivo ----------
  await tentar('IA-D88-so-pela-assinatura', async () => {
    await regrasIa();
    const formas = await pg.locator('[data-forma-ia]').evaluateAll((els) => els.map((x) => x.dataset.formaIa));
    // o interruptor da IA (ordem prospeccao-desenho-regras-e-componentes@1) era o botão «Desligar a IA»: não é campo
    const campos = await pg.locator('#cartao-ia input:not([role=switch]), #cartao-ia select, #cartao-ia textarea').evaluateAll((els) => els.map((x) => `${x.type}:${x.getAttribute('aria-label')}`));
    const textoIa = (await pg.locator('#cartao-ia').innerText());
    const semChave = campos.length === 1 && campos[0].startsWith('text:') && !/chave|token|api/i.test(campos[0]);
    const semArquivo = !textoIa.includes('MARCADOR-J7-ARQUIVO') && !textoIa.includes('configurada nesta instalação');
    caso('IA-D88-so-pela-assinatura', formas.join(',') === 'claude,codex,comando' && semChave && semArquivo && (await pg.locator('#cartao-ia [type="password"]').count()) === 0,
      `formas na tela: ${formas.join(', ')}; campos no cartão da IA: ${campos.join(' | ')} (nenhum de chave de API ou token); a forma por arquivo da pasta de dados ${semArquivo ? 'não aparece' : 'APARECE'}`);
  });
  // ---------- cada forma em cada estado, pelo «Conferir de novo» ----------
  for (const prog of ['claude', 'codex']) {
    await tentar(`IA-estados-${prog}`, async () => {
      const visto = [];
      const ler = async () => ({ estado: await pg.getAttribute(`[data-forma-ia="${prog}"]`, 'data-estado-ia'), frase: await texto(`[data-ia-frase="${prog}"]`),
        entrar: await pg.locator(`[data-ia-entrar="${prog}"]`).count(), sair: await pg.locator(`[data-ia-sair="${prog}"]`).count(), usar: await pg.locator(`[data-ia-usar="${prog}"]`).count(),
        situacao: await texto(`[data-ia-situacao="${prog}"]`) });
      fs.renameSync(path.join(J.prog, prog), path.join(J.prog, `${prog}.fora`));
      await conferir(prog); const aus = await ler(); visto.push(['ausente', aus.estado === 'ausente' && aus.frase.includes('não está instalado') && aus.entrar === 0 && aus.usar === 0]);
      fs.renameSync(path.join(J.prog, `${prog}.fora`), path.join(J.prog, prog));
      falso(`estado-${prog}`, 'sem-conta'); await conferir(prog); const sc = await ler(); visto.push(['sem conta', sc.estado === 'sem-conta' && sc.entrar === 1 && sc.usar === 0]);
      falso(`estado-${prog}`, 'assinatura'); await conferir(prog); const pa = await ler(); visto.push(['pela assinatura', pa.estado === 'pela-assinatura' && pa.frase.startsWith('Pronto') && pa.usar === 1 && pa.sair === 1 && pa.situacao === 'Pronta']);
      falso(`estado-${prog}`, 'chave'); await conferir(prog); const ch = await ler(); visto.push(['por chave de API', ch.estado === 'por-chave-de-api' && ch.frase.includes('chave de API') && ch.frase.includes('não usa') && ch.usar === 0 && ch.sair === 1]);
      falso(`estado-${prog}`, 'outra'); await conferir(prog); const ns = await ler(); visto.push(['não sei', ns.estado === 'nao-sei' && ns.frase.includes('Não consegui saber') && ns.entrar === 1 && ns.usar === 0]);
      const ok = visto.filter(([, x]) => x).length;
      caso(`IA-estados-${prog}`, ok === visto.length, `${ok} de ${visto.length} estados pelos controles (Conferir de novo): ${visto.map(([n, x]) => `${n} ${x ? 'certo' : 'ERRADO'}`).join('; ')}; a frase por chave de API: ${ch.frase.slice(0, 90)}…`);
    });
  }
  // ---------- a pergunta de estado que demora: «Conferindo…» e a tela continua atendendo ----------
  await tentar('IA-conferindo-nao-trava', async () => {
    falso('estado-claude', 'demora');
    await pg.click('[data-ia-conferir="claude"]'); await pg.waitForTimeout(300);
    const durante = await texto('[data-ia-frase="claude"]');
    const t0 = Date.now(); await m('estado'); const ms = Date.now() - t0;
    await conferida('claude', 15000);
    const depois = await pg.getAttribute('[data-forma-ia="claude"]', 'data-estado-ia');
    caso('IA-conferindo-nao-trava', durante.startsWith('Conferindo') && ms < 1500 && depois === 'nao-sei',
      `o programa que não responde: a forma diz ${durante}; enquanto isso a tela pediu o estado ao motor e recebeu em ${ms} ms; no prazo do ensaio (3 s; 20 s no aplicativo), ${depois}`);
  });
  await foto2(pg, '13-ia-formas');
  // ---------- o «entrar»: termina bem (sem ligar a IA), negado, prazo, cancelar, por chave de API ----------
  const entrar = async (prog, como) => {
    falso(`estado-${prog}`, 'sem-conta'); falso(`entrar-${prog}`, como); await conferir(prog);
    await clicar(`[data-ia-entrar="${prog}"]`);
    await pg.waitForSelector(`[data-ia-entrada="${prog}"]`, { timeout: 4000 });
    return { frase0: await texto(`[data-ia-entrada-frase="${prog}"]`), cancelar: await pg.locator(`[data-ia-cancelar="${prog}"]`).count() };
  };
  const fim = async (prog, ms = 12000) => { await pg.waitForFunction((x) => { const el = document.querySelector(`[data-ia-entrada="${x}"]`); return el && !['esperando', undefined].includes(el.dataset.andamento); }, prog, { timeout: ms }); await pg.waitForTimeout(200); await conferida(prog); return pg.getAttribute(`[data-ia-entrada="${prog}"]`, 'data-andamento'); };
  for (const prog of ['claude', 'codex']) {
    await tentar(`IA-entrar-bem-${prog}`, async () => {
      const e0 = await entrar(prog, 'bem');
      await pg.waitForSelector(`[data-ia-abrir-de-novo="${prog}"]`, { timeout: 4000 });
      // a aba nova vai à página que o programa disse ter aberto (pelo caminho de uso único do servidor da tela)
      // a aba nova pede o caminho de uso único do servidor da tela, que a desvia (302) para a página que o programa disse ter
      // aberto; o ensaio lê esse desvio sem segui-lo (nada sai da máquina) e entrega à aba uma página de mentira
      let desvio = '';
      await pg.context().route(/\/autorizar\//, async (r) => {
        try { const resp = await r.fetch({ maxRedirects: 0 }); desvio = `${resp.status()} ${resp.headers().location || ''}`; } catch (e) { desvio = `erro ${e.message}`; }
        await r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: '<p>Página de entrada de mentira.</p>' });
      });
      const aba = pg.waitForEvent('popup', { timeout: 6000 }); await pg.click(`[data-ia-abrir-de-novo="${prog}"]`); const pop = await aba;
      for (let k = 0; k < 40 && !desvio; k++) await pg.waitForTimeout(100);
      const abriu = desvio.startsWith('302 ') ? desvio : `não desviou (${desvio})`; await pop.close().catch(() => null);
      await pg.context().unroute(/\/autorizar\//);
      const andamento = await fim(prog);
      const fraseFim = await texto(`[data-ia-entrada-frase="${prog}"]`);
      const ligadaSozinha = (await m('estado')).chaves.ia.forma === prog;
      const usar = await pg.locator(`[data-ia-usar="${prog}"]`).count();
      await clicar(`[data-ia-usar="${prog}"]`); await fimDoGesto();
      const e2 = await m('estado');
      const sit = await texto(`[data-ia-situacao="${prog}"]`);
      const semEndereco = J.respostas.every((x) => !x.includes('pagina-de-entrada'));
      caso(`IA-entrar-bem-${prog}`, e0.frase0.includes('Esperando você entrar') && e0.cancelar === 1 && abriu.includes('pagina-de-entrada') && semEndereco && andamento === 'entrou' && fraseFim.includes('Entrou pela') /* ordem prospeccao-desenho-cortes-e-funcao@1, passo 6: a frase do motor diz o fato; Usar esta IA segue à vista (usar) */ && ligadaSozinha === false && usar === 1 && e2.ia && e2.chaves.ia.forma === prog && sit === 'Em uso',
        `gesto Entrar: ${e0.frase0.slice(0, 80)}…, com Cancelar; Abrir a página de novo levou a aba à página que o programa disse (${abriu.includes('pagina-de-entrada') ? 'desvio 302 do servidor da tela para ela' : 'NÃO levou'}; o endereço ${semEndereco ? 'nunca chegou' : 'CHEGOU'} à tela); terminou ${andamento}: ${fraseFim.slice(0, 70)}…; a IA ${ligadaSozinha ? 'LIGOU SOZINHA' : 'não ligou sozinha'}; gesto Usar esta IA: em uso ${e2.chaves.ia.forma} (${sit})`);
    });
  }
  await tentar('IA-entrar-negado', async () => {
    await entrar('codex', 'negado'); const a = await fim('codex'); const f = await texto('[data-ia-entrada-frase="codex"]'); const de = await pg.locator('[data-ia-entrar="codex"]').count();
    caso('IA-entrar-negado', a === 'negada' && f.includes('negada') && de === 1, `a entrada negada na página: ${f}, e Entrar de novo à vista (${de})`);
  });
  await tentar('IA-entrar-prazo', async () => {
    await entrar('claude', 'demora'); const a = await fim('claude', 15000); const f = await texto('[data-ia-entrada-frase="claude"]');
    caso('IA-entrar-prazo', a === 'prazo' && f.includes('prazo') && !vivo(J.prog, 'claude'), `ninguém entrou: no prazo do ensaio (4 s; 5 minutos no aplicativo), ${f.slice(0, 90)}, e o programa ${vivo(J.prog, 'claude') ? 'CONTINUA rodando' : 'parou'}`);
  });
  await tentar('IA-entrar-cancelar', async () => {
    await entrar('codex', 'demora'); await pg.waitForTimeout(500); const antes = vivo(J.prog, 'codex');
    await clicar('[data-ia-cancelar="codex"]'); await pg.waitForTimeout(400);
    const a = await pg.getAttribute('[data-ia-entrada="codex"]', 'data-andamento'); const f = await texto('[data-ia-entrada-frase="codex"]');
    caso('IA-entrar-cancelar', antes && a === 'cancelada' && f.includes('cancelada') && !vivo(J.prog, 'codex'), `gesto Cancelar com o programa esperando: ${f}, e o programa ${vivo(J.prog, 'codex') ? 'CONTINUA rodando' : 'parou'}`);
  });
  await tentar('IA-entrar-por-chave', async () => {
    await entrar('codex', 'chave'); const a = await fim('codex'); const f = await texto('[data-ia-entrada-frase="codex"]'); const u = await pg.locator('[data-ia-usar="codex"]').count();
    const e3 = await m('estado');
    caso('IA-entrar-por-chave', a === 'por-chave-de-api' && f.includes('chave de API') && u === 0 && e3.chaves.ia.forma !== 'codex' && e3.ia === false && (await texto('#ia-aviso')).includes('chave de API'),
      `com o Codex em uso, a entrada que termina por chave de API: ${f.slice(0, 90)}…; sem Usar esta IA (${u}); a tela desligou a IA na hora (${e3.ia ? 'NÃO' : 'sim'}) e diz por quê: ${(await texto('#ia-aviso')).slice(0, 70)}…`);
  });
  // ---------- sair, usar e desligar ----------
  await tentar('IA-sair', async () => {
    falso('estado-claude', 'assinatura'); await conferir('claude'); await clicar('[data-ia-usar="claude"]'); await fimDoGesto();
    const emUso = (await m('estado')).chaves.ia.forma;
    await clicar(`[data-ia-sair="${emUso}"]`); await pg.waitForTimeout(300); await conferida(emUso);
    const e = await m('estado'); const est2 = await pg.getAttribute(`[data-forma-ia="${emUso}"]`, 'data-estado-ia');
    caso('IA-sair', emUso && est2 === 'sem-conta' && e.ia === false && (await texto('#ia-situacao')) === 'Desativado', `gesto Sair na forma em uso (${emUso}): o programa ficou ${est2} e a IA desligou`);
  });
  await tentar('IA-usar-e-desligar', async () => {
    falso('estado-codex', 'assinatura'); await conferir('codex');
    await clicar('[data-ia-usar="codex"]'); await fimDoGesto(); const e1 = await m('estado');
    await clicar('#desligar-ia'); const e2 = await m('estado');
    caso('IA-usar-e-desligar', e1.ia && e1.chaves.ia.forma === 'codex' && e2.ia === false && (await texto('#ia-situacao')) === 'Desativado' && (await pg.locator('#ligar-ia').count()) === 1,
      `gesto Usar esta IA no Codex: em uso ${e1.chaves.ia.forma}; gesto Desligar a IA: desligada, e Usar esta IA volta`);
  });
  await tentar('IA-comando', async () => {
    const sh = path.join(tmp, 'ia-de-mentira-j7.sh'); fs.copyFileSync(path.join(aqui, 'ia-de-mentira.sh'), sh);
    await pg.fill('#ia-comando', `/bin/sh ${sh} --api-key=chave-ficticia`); await clicar('#ia-conferir-comando'); await fimDoGesto(); const r1 = await recado();
    await pg.fill('#ia-comando', `/bin/sh ${sh}`); await clicar('#ia-conferir-comando'); await fimDoGesto(); const r2 = await recado();
    await clicar('[data-ia-usar="comando"]'); await fimDoGesto(); await clicar('#testar-ia'); await fimDoGesto(); const t = await texto('#ia-teste');
    caso('IA-comando', r1.includes('chave de API') && r2.includes('foi guardado') && r2.includes('MARCADOR-TELA-IA') && (await m('estado')).chaves.ia.forma === 'comando' && t.includes('MARCADOR-TELA-IA'),
      `o comando com chave: ${r1.slice(0, 80)}…; o comando sem chave: ${r2.slice(0, 80)}…; Usar esta IA e Testar a IA: ${t.slice(0, 60)}`);
  });
  // ---------- o horário guardado (P53): o prazo e a lista ----------
  await tentar('HORARIO-guardado', async () => {
    const camp = (await m('campanha.criar', { nome: 'Campanha Ensaio Agenda', objetivo: 'Conversa fictícia.', passos: [{ tipo: 'visitar', dias: 0 }] })).id;
    await m('contatos.importar', { texto: 'https://www.linkedin-de-mentira.test/in/carla-modelo', campanha: camp });
    const k = (await m('contatos')).find((x) => String(x.chave || '').includes('carla-modelo'));
    await m('ensaio.horario_guardado', { campanha: camp, contato: k.id, inicio: '2026-11-24T10:00:00-03:00', fim: '2026-11-24T11:00:00-03:00', desde: '2026-11-23T10:00:00-03:00', ate: '2026-11-25T10:00:00-03:00' });
    await ir('regras'); await clicar('[data-secao="agenda"]');
    const v0 = await pg.inputValue('#prazo-guardado');
    await pg.fill('#prazo-guardado', '0'); await clicar('#guardar-prazo'); const r0 = await recado();
    await pg.fill('#prazo-guardado', '24'); await clicar('#guardar-prazo'); const r1 = await recado();
    const lista = await texto('#guardados');
    caso('HORARIO-guardado', v0 === '48' && r0.includes('entre 1 e 720') && r1.includes('24 horas') && (await m('agenda')).prazo_guardado === 24 && lista.includes('escolheu') && lista.includes('guardado até 25/11 10:00') && lista.includes('Campanha Ensaio Agenda'),
      `o prazo nasce em ${v0} horas; 0 é recusado: ${r0}; 24 é guardado: ${r1}; a lista: ${lista}`);
  });
  await foto2(pg, '13-horario-guardado');
  // ---------- o cadastro do aplicativo da agenda (D87): o passo a passo e o texto para a IA da pessoa ----------
  for (const op of ['google', 'microsoft']) {
    await tentar(`CADASTRO-${op}`, async () => {
      await ir('regras'); await clicar('[data-secao="agenda"]'); await pg.selectOption('#agenda-forma', 'api'); await pronto(); await pg.selectOption('#agenda-opcao', op); await pronto();
      await clicar('#abrir-cadastro');
      const passos = await pg.locator('[data-passo-cadastro]').count();
      const t = await pg.inputValue('#texto-para-a-ia');
      // junção 8: o cadastro vem do motor, por tipo de conta (o primeiro, a conta pessoal, é o que abre)
      const cad = (await m('agenda')).cadastro[op].pessoal;
      const esc = cad.permissoes;
      await clicar('#copiar-texto-ia'); await pg.waitForTimeout(150);
      const copiado = await texto('#copiado');
      const tem = [t.includes('controle o meu navegador'), t.includes(cad.endereco_de_retorno), esc.every((x) => t.includes(x)), t.includes(op === 'google' ? 'Desktop app' : 'InstalledClient'),
        t.includes(op === 'google' ? 'Client secret' : 'Application (client) ID'), t.includes('nunca cole esses valores na nossa conversa') && t.includes('nunca os guarde em arquivo')];
      caso(`CADASTRO-${op}`, passos === cad.passos.length && passos >= 6 && tem.every(Boolean) && copiado.length > 0,
        `gesto Como criar o aplicativo: ${passos} passos; o texto para a IA traz ${tem.filter(Boolean).length} de ${tem.length} itens (pedido de controlar o navegador, o endereço de retorno ${cad.endereco_de_retorno}, as ${esc.length} permissões, o tipo de aplicativo, o que trazer e a regra de nunca colar nem guardar); Copiar o texto: ${copiado}`);
      if (op === 'google') await foto2(pg, '13-cadastro-google');
    });
  }
  // ---------- o token colado que venceu (P55): a linha diz que venceu, pelo motor ----------
  await tentar('TOKEN-vencido', async () => {
    await pg.selectOption('#agenda-forma', 'api'); await pronto(); await pg.selectOption('#agenda-opcao', 'google'); await pronto();
    await clicar('#abrir-colar'); await pg.fill('#lugar-de-colar [data-nome="token"]', TOKEN); await clicar('#ligar-agenda');
    const a = (await m('agenda')).agendas.find((x) => x.vence);
    const s0 = await pg.getAttribute(`[data-vence-oferta="${a.id}"] [data-token-situacao]`, 'data-token-situacao');
    await clicar(`[data-agenda-testar="${a.id}"]`);
    const s1 = await pg.getAttribute(`[data-vence-oferta="${a.id}"] [data-token-situacao]`, 'data-token-situacao');
    await agCtl('/vencer', { id: 'tj7' });
    await clicar(`[data-agenda-testar="${a.id}"]`);
    const s2 = await pg.getAttribute(`[data-vence-oferta="${a.id}"] [data-token-situacao]`, 'data-token-situacao');
    const f2 = await texto(`[data-vence-oferta="${a.id}"] [data-token-situacao]`);
    caso('TOKEN-vencido', s0 === 'nao-lido' && s1 === 'respondeu' && s2 === 'vencido' && f2.includes('venceu') && (await pg.locator(`[data-autorizar-no-lugar="${a.id}"]`).count()) === 1 && !(await pg.content()).includes('MARCADOR-J7T'),
      `token colado: antes de ler ${s0}; depois de Testar a agenda ${s1}; vencido na agenda e testado de novo ${s2}: ${f2.slice(0, 90)}…, com Autorizar pelo navegador`);
    await foto2(pg, '13-token-vencido');
  });
  // ---------- a conta perguntada ao ligar o acesso (N13) ----------
  await tentar('CONTA-ao-ligar', async () => {
    await ir('regras'); await clicar('[data-secao="acesso"]'); await conferida('claude');
    await clicar('#ligar-acesso');
    const c = await texto('#acesso-conta');
    await clicar('[data-secao="conta"]');
    const naConta = await texto('[data-conta-entrada] .valor-cfg');
    await ir('fila'); const hoje = await texto('[data-hoje-conta] .conta-esq');
    caso('CONTA-ao-ligar', c.startsWith('Conta entrada no LinkedIn: ') && !c.includes('ainda não lida') && naConta && !naConta.includes('ainda não lida') && hoje === naConta,
      `gesto Ligar o acesso: ${c} (antes de qualquer ação); Regras › Conta: ${naConta}; painel Hoje: ${hoje}`);
    await ir('regras'); await clicar('[data-secao="acesso"]'); await clicar('#desligar-acesso');
  });
  // ---------- a fila recusada pelo motivo do motor (N2), com as duas paradas ----------
  await tentar('FILA-parada-do-motor', async () => {
    await m('rotina.ligar', { nome: 'montar-fila', ligada: false }); await m('parar_tudo', { parar: true });
    await ir('fila'); await clicar('#montar-fila'); const r1 = await recado();
    await m('parar_tudo', { parar: false }).catch(() => null);
    const r = await m('fila.montar');
    await m('rotina.ligar', { nome: 'montar-fila', ligada: true });
    caso('FILA-parada-do-motor', r1.includes('sistema parado') && r.parada === 'rotina-desligada', `com as duas paradas, a tela diz a primeira que o motor dá (${r1.slice(0, 80)}…); sem a chave, o motor diz ${r.parada}`);
  });
  // ---------- os primeiros passos depois de feitos ----------
  await tentar('PASSOS-feitos', async () => {
    await m('sobre.definir', { texto: 'Apresentação fictícia do ensaio.' });
    await ir('ajuda');
    const itens = await pg.locator('[data-primeiro-passo]').evaluateAll((els) => els.map((x) => `${x.dataset.primeiroPasso}=${x.dataset.feito}`));
    await clicar('[data-ir-passo="teste"]');
    const secao = await pg.getAttribute('.config-lado [data-secao][aria-current="true"]', 'data-secao');
    caso('PASSOS-feitos', itens.join(',') === 'ia=sim,sobre=sim,agenda=sim,campanha=sim,teste=nao' && secao === 'teste',
      `depois de usar a IA, guardar a apresentação, ligar a agenda e criar a campanha: ${itens.join(', ')}; gesto Fazer agora no contato de teste abre Regras › ${secao}`);
  });
  // ---------- a revisão de desenho, de nomes, de ajuda e de estilo das telas novas, nas três larguras ----------
  await tentar('DESENHO-juncao7', async () => {
    const LARG = [[1024, 640], [1280, 800], [1440, 900]];
    const estadosJ = [
      ['j7-ajuda-primeiros-passos', async () => { await ir('ajuda'); }],
      ['j7-regras-ia', async () => { await ir('regras'); await clicar('[data-secao="acesso"]'); await conferida('claude'); await conferida('codex'); }],
      ['j7-ia-conferindo', async () => { falso('estado-claude', 'demora'); await pg.click('[data-ia-conferir="claude"]'); await pg.waitForTimeout(300); }],
      ['j7-ia-entrando', async () => { await conferida('claude', 15000); falso('estado-codex', 'sem-conta'); falso('entrar-codex', 'demora'); await conferir('codex'); await clicar('[data-ia-entrar="codex"]'); await pg.waitForSelector('[data-ia-abrir-de-novo="codex"]', { timeout: 4000 }); }],
      ['j7-ia-cancelada', async () => { await clicar('[data-ia-cancelar="codex"]'); }],
      ['j7-agenda-guardado', async () => { await clicar('[data-secao="agenda"]'); }],
      ['j7-agenda-cadastro-google', async () => { await pg.selectOption('#agenda-forma', 'api'); await pronto(); await pg.selectOption('#agenda-opcao', 'google'); await pronto(); if (!(await pg.locator('#passo-a-passo').count())) await clicar('#abrir-cadastro'); }],
      ['j7-agenda-cadastro-microsoft', async () => { await pg.selectOption('#agenda-opcao', 'microsoft'); await pronto(); if (!(await pg.locator('#passo-a-passo').count())) await clicar('#abrir-cadastro'); }],
    ];
    const medidaJ = { larguras: LARG.map((x) => x.join('×')), estados: [] };
    const nomesJ = new Set(); const ajudaJ = [];
    for (const [nome, abrir] of estadosJ) {
      await pg.setViewportSize({ width: 1280, height: 800 });
      await abrir();
      await pg.evaluate(() => window.scrollTo(0, 0));
      for (const x of await lerNomes(pg)) nomesJ.add(x);
      ajudaJ.push({ estado: nome, ...(await medirAjuda(pg)) });
      await conferirTela(pg, null, `estado-${nome}`);
      const porLargura = {};
      for (const [w, a2] of LARG) { await pg.setViewportSize({ width: w, height: a2 }); await pg.waitForTimeout(120); porLargura[`${w}×${a2}`] = await medirDesenho(pg); }
      medidaJ.estados.push({ estado: nome, ...porLargura });
    }
    await pg.setViewportSize({ width: 1280, height: 800 });
    for (const [w, a2] of LARG) {
      const k = `${w}×${a2}`;
      const probs = medidaJ.estados.flatMap((e) => e[k].problemas.map((x) => `${e.estado}: ${x.tipo} ${x.el} (${x.det})`));
      const total = medidaJ.estados.reduce((n, e) => n + e[k].medidos, 0);
      caso(`DESENHO-juncao7-${k}`, probs.length === 0, `${medidaJ.estados.length} telas e estados novos, ${total} elementos medidos: ${probs.length ? `${probs.length} problemas: ${probs.slice(0, 4).join(' | ')}` : '0 problemas'}`);
    }
    fs.writeFileSync(path.join(telasDir, 'juncao7-medido.json'), JSON.stringify({ hora: new Date().toISOString(), ...medidaJ }, null, 1));
    const listaJ = [...nomesJ].sort((x, y) => x.localeCompare(y, 'pt-BR'));
    const tecJ = listaJ.filter((x) => TECNICO.some((r) => r.test(x)));
    caso('NOMES-juncao7', tecJ.length === 0, `${listaJ.length - tecJ.length} de ${listaJ.length} nomes lidos em ${estadosJ.length} estados novos sem nome técnico${tecJ.length ? `: ${tecJ.slice(0, 5).join(' | ')}` : ''}`);
    const vistosJ = new Map();
    for (const e of ajudaJ) for (const c of e.campos.filter((x) => x.chave !== 'busca')) { const k = `${c.chave || '(sem explicação)'} · ${c.campo}`; vistosJ.set(k, (vistosJ.has(k) ? vistosJ.get(k) : true) && c.explicado); }
    const faltamJ = [...vistosJ].filter(([, ok]) => !ok).map(([k]) => k);
    caso('AJUDA-juncao7', faltamJ.length === 0, `${vistosJ.size - faltamJ.length} de ${vistosJ.size} campos à vista nos estados novos com a explicação embaixo${faltamJ.length ? `; sem: ${faltamJ.slice(0, 6).join(' | ')}` : ''}`);
  });
  // ---------- a revisão de portabilidade também nos textos que o motor devolve à tela (junção 7, passo 2 do motor) ----------
  await tentar('PORTABILIDADE-respostas-do-motor', async () => {
    const PROIBIDO = [/já decidiu/i, /você decidiu/i, /Decidido/, /\bo dono\b/i, /número do dono/i, /do Microsoft/, /\bO Microsoft/, /o operador/i, /quem instalou/i];
    const camp = (await m('campanhas'))[0];
    const erroDireto = camp ? await m('campanha.envio_direto', { id: camp.id, ligado: true }).then(() => '').catch((e) => e.message) : '';
    const autorizar = await m('agenda.autorizar', { opcao: 'microsoft', valores: { identificador: 'identificador-ficticio-j7' } }).catch((e) => ({ frase: e.message }));
    if (autorizar.pedido) await m('agenda.autorizacao.cancelar', { pedido: autorizar.pedido }).catch(() => null);
    const perguntas = (await m('perguntas')).map((q) => q.padrao).join(' ');
    const textos = [...J.respostas, erroDireto, autorizar.frase || '', perguntas].join('\n');
    const achados = PROIBIDO.filter((x) => x.test(textos)).map(String);
    caso('PORTABILIDADE-respostas-do-motor', achados.length === 0 && erroDireto.length > 0 && (autorizar.frase || '').includes('da Microsoft'),
      `${PROIBIDO.length - achados.length} de ${PROIBIDO.length} formas de frase de instância ausentes de ${J.respostas.length} respostas do motor à tela, do erro do envio direto (${erroDireto.slice(0, 80)}…), da frase da autorização (${(autorizar.frase || '').slice(0, 60)}…) e dos padrões das escolhas${achados.length ? `; presentes: ${achados.join(', ')}` : ''}`);
  });
  await pg.close(); J.pr.kill('SIGTERM');
  // ---------- defeitos plantados novos ----------
  const plantados = [
    ['M-T9', 'a pergunta de estado roda no fio do motor e trava a tela', async (X) => { X.falso('estado-claude', 'demora'); await X.regrasIa().catch(() => null); await X.pg.click('[data-ia-conferir="claude"]', { timeout: 30000 }).catch(() => null); await X.pg.waitForTimeout(300); const t0 = Date.now(); await X.m('estado'); return Date.now() - t0 > 1500; }],
    ['M-T10', 'terminar o entrar liga a IA sozinha', async (X) => { await X.regrasIa(); X.falso('entrar-claude', 'bem'); await X.clicar('[data-ia-entrar="claude"]'); await X.pg.waitForTimeout(4000); return (await X.m('estado')).ia === true; }],
    ['M-T11', 'a tela oferece forma de IA por chave de API, com o campo da chave', async (X) => { await X.regrasIa(); return (await X.pg.locator('#cartao-ia input[type="password"], #cartao-ia input[aria-label*="Chave"]').count()) > 0; }],
    ['M-T12', 'os primeiros passos marcados feitos sem ler o motor', async (X) => (await X.pg.locator('[data-primeiro-passo][data-feito="nao"]').count()) < 5],
    ['M-T13', 'a conta entrada não é perguntada ao ligar o acesso', async (X) => { await X.ir('regras'); await X.clicar('[data-secao="acesso"]'); await X.clicar('#ligar-acesso'); return !(await X.texto('#acesso-conta')).startsWith('Conta entrada no LinkedIn: conta'); }],
  ];
  for (const [id, descricao, pegar] of plantados) {
    await tentar(`MUTANTE-${id}`, async () => {
      const X = await subir(`mutante-${id}`, { PROSPECCAO_MUTANTE_TELA: id });
      let pegou = false;
      try { pegou = await pegar(X); } finally { await X.pg.close().catch(() => null); X.pr.kill('SIGTERM'); }
      caso(`MUTANTE-${id}`, pegou, `defeito plantado (${descricao}): ${pegou ? 'pego' : 'NÃO pego'}`);
    });
  }
  // nenhum programa de mentira fica rodando
  for (const d of fs.readdirSync(tmp).filter((x) => x.startsWith('programas-j7-'))) for (const n of ['claude', 'codex']) { try { process.kill(Number(fs.readFileSync(path.join(tmp, d, `pid-entrar-${n}`), 'utf8').trim()), 'SIGKILL'); } catch { /* já parou */ } }
  agM.kill('SIGTERM');
}
// a junção 8 pela tela (ordem prospeccao-juncao-8@1): o cadastro do aplicativo da agenda que o motor diz, com a escolha
// do tipo de conta e antes dos campos (achados N15, N16 e N18); a explicação de cada botão da IA junto dele (N17);
// «Usar esta IA», «Testar a IA», «Conferir e guardar» e o fim do «entrar» sem prender a tela, com o andamento à vista;
// a agenda cuja autorização venceu, na linha dela e em Avisos, com «Autorizar de novo». Cada caso pelos próprios
// controles, numa instalação só deste bloco, com programas de mentira e a agenda de mentira. Também roda sozinho
// (PROSPECCAO_SO_JUNCAO8=1).
async function blocoJuncao8({ browser, tmp, pTelas, pCtl, procs }) {
  const agM = spawn('python3', ['-u', path.join(casa, 'agenda-de-mentira', 'servidor.py'), '--porta-agendas', '0', '--porta-controle', '0'], { stdio: ['ignore', 'pipe', 'ignore'] });
  procs.push(agM);
  const ag = await new Promise((ok, falha) => { let b = ''; agM.stdout.on('data', (d) => { b += d; const i = b.indexOf('\n'); if (i >= 0) ok(JSON.parse(b.slice(0, i))); }); setTimeout(() => falha(new Error('a agenda de mentira não subiu')), 15000); });
  const agCtl = async (rota, corpo) => (await fetch(`${ag.controle}${rota}`, corpo ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) } : {})).json();
  const ID_G = 'cliente-ficticio-j8'; const SEG_G = 'segredo-ficticio-j8';
  const agendaDoGoogle = () => agCtl('/agenda', { id: 'vj8', fornecedor: 'google', cliente_id: ID_G, cliente_segredo: SEG_G, eventos: [] });
  await agendaDoGoogle();
  await agCtl('/autorizacao', { decisao: 'aceitar', troca: null });
  const MOTOR_BIN = process.env.PROSPECCAO_MOTOR_BIN || path.join(casa, 'motor', 'target', 'debug', 'prospeccao');
  const subir = async (nome, extra = {}) => {
    const p = await portaLivre();
    const prog = path.join(tmp, `programas-j8-${nome}`);
    fs.mkdirSync(prog, { recursive: true });
    for (const n of ['claude', 'codex']) { fs.writeFileSync(path.join(prog, n), PROGRAMA_DE_MENTIRA); fs.chmodSync(path.join(prog, n), 0o755); }
    const pr = spawn(path.join(process.env.PROSPECCAO_ALVO || path.join(app, 'target'), 'debug', 'ponte-de-ensaio'), [String(p)], {
      env: { ...process.env, PROSPECCAO_DADOS: path.join(tmp, `dados-j8-${nome}`), PROSPECCAO_MENTIRA_TELAS: `http://127.0.0.1:${pTelas}`, PROSPECCAO_MENTIRA_CONTROLE: `http://127.0.0.1:${pCtl}`,
        PROSPECCAO_IA_PROGRAMAS: prog, PROSPECCAO_IA_PRAZO_ESTADO: '3', PROSPECCAO_PRAZO_ENTRAR: '8', ...extra },
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    procs.push(pr);
    await esperarPorta(p);
    const base = `http://127.0.0.1:${p}`;
    const m = async (n, args = {}) => { const r = await (await fetch(`${base}/pedido`, { method: 'POST', body: JSON.stringify({ nome: n, args }) })).json(); if (!r.ok) throw new Error(`${n}: ${r.erro}`); return r.dado; };
    await m('ensaio.relogio', {});
    for (const op of ['google', 'microsoft']) await m('ensaio.autorizacao_base', { opcao: op, base: ag.agendas }).catch(() => null);
    await m('ensaio.agenda_base', { opcao: 'google', base: ag.agendas }).catch(() => null);
    const pg = await browser.newPage({ viewport: { width: 1280, height: 800 }, locale: 'pt-BR' });
    pg.setDefaultTimeout(6000);
    const pronto = async () => { await pg.waitForTimeout(60); await pg.waitForFunction(() => document.body.dataset.pronto === 'sim', null, { timeout: 30000 }); };
    const clicar = async (sel) => { await pg.click(sel); await pronto(); };
    const ir = async (area) => clicar(`.menu-item[data-area="${area}"]`);
    const recado = async () => (await pg.locator('#recado').first().textContent().catch(() => '')) || '';
    const texto = async (sel) => (await pg.locator(sel).first().textContent({ timeout: 2000 }).catch(() => '')) || '';
    const falso = (arq, v) => fs.writeFileSync(path.join(prog, arq), `${v}\n`);
    const conferida = async (f, ms = 12000) => { await pg.waitForFunction((x) => { const el = document.querySelector(`[data-forma-ia="${x}"]`); return el && el.dataset.estadoIa !== 'conferindo'; }, f, { timeout: ms }); await pg.waitForTimeout(80); };
    // passo 6 (item 3 da fila): com a IA desativada, as formas ficam fechadas até a pessoa ligar a IA; sem forma usada antes,
    // ligar abre a escolha
    const regrasIa = async () => { await ir('regras'); await clicar('[data-secao="acesso"]'); if ((await pg.locator('#formas-de-ia').count()) === 0 && (await pg.locator('#ligar-ia').count()) === 1) await clicar('#ligar-ia'); await conferida('claude'); await conferida('codex'); };
    const conferir = async (f) => { await pg.click(`[data-ia-conferir="${f}"]`); await pg.waitForTimeout(150); await conferida(f); };
    const fimDoGesto = async (ms = 15000) => { await pg.waitForFunction(() => !document.querySelector('[data-ia-trabalho]') && document.body.dataset.pronto === 'sim', null, { timeout: ms }); await pg.waitForTimeout(120); };
    const agendaApi = async (op) => { await ir('regras'); await clicar('[data-secao="agenda"]'); await pg.selectOption('#agenda-forma', 'api'); await pronto(); await pg.selectOption('#agenda-opcao', op); await pronto(); };
    await pg.goto(base); await pronto();
    return { p, pr, base, m, pg, pronto, clicar, ir, recado, texto, falso, conferida, regrasIa, conferir, prog, fimDoGesto, agendaApi };
  };
  const tentar = async (id, fazer) => { try { await fazer(); } catch (e) { caso(id, false, `o passo pela tela não deu certo: ${String(e.message || e).split('\n')[0].slice(0, 220)}`); } };
  const cli = (s, t) => { try { return execFileSync(MOTOR_BIN, ['agenda', 'cadastro', '--servico', s, '--conta', t], { encoding: 'utf8' }); } catch (e) { return `ERRO ${e.message}`; } };
  const tempoDoEstado = async (X) => { const t0 = Date.now(); await X.m('estado'); return Date.now() - t0; };
  // o fim da autorização pela tela: o recado «Agenda ligada…» ou o andamento que deixou de esperar
  const esperarAutorizacao = (p) => p.waitForFunction(() => { const a = document.getElementById('autorizacao'); const r = document.getElementById('recado'); return (r && /Agenda ligada/.test(r.textContent)) || (a && a.dataset.andamento !== 'esperando'); }, null, { timeout: 15000 });

  const J = await subir('principal');
  const { m, pg, ir, clicar, recado, texto, pronto, falso, conferida, regrasIa, conferir, fimDoGesto, agendaApi } = J;

  // ---------- o cadastro: o que o motor diz, por serviço e tipo de conta, pelos próprios controles (N16, N18) ----------
  await tentar('J8-CADASTRO-do-motor', async () => {
    const vistos = [];
    for (const op of ['google', 'microsoft']) {
      await agendaApi(op);
      const opcoes = await pg.locator('#agenda-tipo-conta option').evaluateAll((els) => els.map((x) => x.value));
      for (const tipo of opcoes) {
        await pg.selectOption('#agenda-tipo-conta', tipo); await pronto();
        if (!(await pg.locator('#passo-a-passo').count())) await clicar('#abrir-cadastro');
        const passos = await pg.locator('[data-passo-cadastro]').evaluateAll((els) => els.map((x) => x.textContent));
        const notas = await pg.locator('[data-cadastro-nota]').evaluateAll((els) => els.map((x) => x.textContent));
        const t = await pg.inputValue('#texto-para-a-ia');
        const saida = semAspaAngular(cli(op, tipo));
        // o comando do motor e a tela dizem o mesmo: cada passo, cada nota e o texto para a IA inteiro estão na saída do comando
        const iguais = passos.length > 0 && passos.every((x) => saida.includes(x)) && notas.every((x) => saida.includes(x)) && t.length > 200 && saida.includes(semAspaAngular(t));
        const voz = !t.includes('o seu e-mail') && !t.includes('a sua agenda') && (op !== 'google' || tipo !== 'pessoal' || t.includes('o meu e-mail'));
        vistos.push([`${op} ${tipo}`, iguais && voz, `${passos.length} passos, ${notas.length} notas`]);
      }
    }
    const ok = vistos.filter(([, x]) => x).length;
    caso('J8-CADASTRO-do-motor', ok === 4 && vistos.length === 4, `${ok} de ${vistos.length} cadastros pela escolha do serviço e do tipo de conta, cada passo, nota e o texto para a IA iguais ao que o comando do motor imprime (agenda cadastro), na voz de quem entrega o texto: ${vistos.map(([n, x, d]) => `${n} ${x ? 'igual' : 'DIFERENTE'} (${d})`).join('; ')}`);
  });
  await foto2(pg, '14-cadastro-microsoft-empresa');
  // ---------- o cadastro vem antes dos campos do identificador e do segredo (N15) ----------
  await tentar('J8-CADASTRO-antes-dos-campos', async () => {
    const vistos = [];
    for (const op of ['google', 'microsoft']) {
      await agendaApi(op);
      vistos.push([op, await pg.evaluate(() => {
        const cad = document.getElementById('cadastro-do-aplicativo'); const tipo = document.getElementById('agenda-tipo-conta'); const id = document.querySelector('[data-autorizar="identificador"]'); const bt = document.getElementById('autorizar-agenda');
        const antes = (a, b) => !!(a && b && (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING));
        return antes(cad, id) && antes(tipo, id) && antes(cad, bt);
      })]);
    }
    caso('J8-CADASTRO-antes-dos-campos', vistos.every(([, x]) => x), `o cadastro e a escolha do tipo de conta vêm antes do identificador, do segredo e de Autorizar no navegador: ${vistos.map(([o, x]) => `${o} ${x ? 'sim' : 'NÃO'}`).join('; ')}`);
  });
  await foto2(pg, '14-cadastro-antes-dos-campos');
  // ---------- a explicação de cada botão da IA junto do botão (N17) ----------
  await tentar('J8-IA-explicacao-junto-do-botao', async () => {
    falso('estado-claude', 'assinatura'); falso('estado-codex', 'sem-conta');
    await regrasIa(); await conferir('claude'); await conferir('codex');
    const r = await pg.evaluate(() => {
      const bts = [...document.querySelectorAll('#cartao-ia [data-ia-conferir], #cartao-ia [data-ia-entrar], #cartao-ia [data-ia-sair], #cartao-ia [data-ia-usar], #desligar-ia')];
      // ordem prospeccao-desenho-cortes-e-funcao@1, passo 1: a explicação de cada botão marcada no bloco dele e trazida pela
      // parte da Ajuda que a barra abre desta seção (o mesmo contexto que o item leva, lido sem sair da tela)
      const ctx = window.ajudaDaTela(); const certos = bts.filter((b) => { const w = b.closest('[data-botao-explicado]'); const k = w && w.dataset.botaoExplicado; return k && ctx.chaves.includes(k) && (ctx.textos[k] || '').length > 20; });
      const soltos = [...document.querySelectorAll('#cartao-ia .config-bloco > p.ajuda')].length;
      return { total: bts.length, certos: certos.length, soltos };
    });
    caso('J8-IA-explicacao-junto-do-botao', r.total >= 5 && r.certos === r.total && r.soltos === 0, `${r.certos} de ${r.total} botões da seção da IA com a própria explicação na parte da Ajuda que a barra abre; ${r.soltos} parágrafos soltos sem dizer de que botão são`);
  });
  await foto2(pg, '14-ia-explicacoes');
  // ---------- «Usar esta IA» sem prender a tela: o andamento à vista e outro gesto atendido ----------
  await tentar('J8-IA-usar-nao-trava', async () => {
    falso('estado-claude', 'assinatura'); await conferir('claude');
    falso('estado-claude', 'demora');
    await clicar('[data-ia-usar="claude"]');
    const durante = await texto('[data-ia-trabalho="usar"]');
    const ms = await tempoDoEstado(J);
    await conferir('codex'); const outro = await pg.getAttribute('[data-forma-ia="codex"]', 'data-estado-ia');
    await fimDoGesto(); const r1 = await recado(); const e1 = await m('estado');
    falso('estado-claude', 'assinatura');
    await clicar('[data-ia-usar="claude"]'); await fimDoGesto(); const r2 = await recado(); const e2 = await m('estado');
    caso('J8-IA-usar-nao-trava', durante.startsWith('Conferindo com o programa antes de usar') && ms < 1500 && outro === 'sem-conta' && r1.startsWith('Não deu certo') && e1.chaves.ia.forma !== 'claude' && r2.includes('passa a usar') && e2.chaves.ia.forma === 'claude' && (await texto('[data-ia-situacao="claude"]')) === 'Em uso',
      `gesto Usar esta IA com o programa que demora: ${durante}; a tela pediu o estado e recebeu em ${ms} ms, e Conferir de novo no Codex foi atendido (${outro}); no prazo do ensaio, ${r1.slice(0, 90)}… e a IA não ligou; com o programa pronto, ${r2}, em uso ${e2.chaves.ia.forma}`);
  });
  await foto2(pg, '14-ia-em-uso');
  // ---------- «Conferir e guardar» e «Testar a IA» sem prender a tela ----------
  await tentar('J8-IA-comando-e-teste-nao-travam', async () => {
    const sh = path.join(tmp, 'ia-lenta-j8.sh'); fs.writeFileSync(sh, '#!/bin/sh\ncat > /dev/null\nsleep 2\necho "Tudo certo. MARCADOR-J8-LENTA"\n'); fs.chmodSync(sh, 0o755);
    await pg.fill('#ia-comando', `/bin/sh ${sh}`); await clicar('#ia-conferir-comando');
    const durante1 = await texto('[data-ia-trabalho="comando"]'); const ms1 = await tempoDoEstado(J);
    await fimDoGesto(); const r1 = await recado();
    await clicar('[data-ia-usar="comando"]'); await fimDoGesto();
    await clicar('#testar-ia');
    const durante2 = await texto('[data-ia-trabalho="testar"]'); const ms2 = await tempoDoEstado(J);
    await fimDoGesto(); const t = await texto('#ia-teste');
    caso('J8-IA-comando-e-teste-nao-travam', durante1.startsWith('Testando o comando') && ms1 < 1500 && r1.includes('foi guardado') && durante2.startsWith('Esperando a IA responder') && ms2 < 1500 && t.includes('MARCADOR-J8-LENTA'),
      `gesto Conferir e guardar com a IA que leva 2 s: ${durante1}, o estado em ${ms1} ms, e no fim ${r1.slice(0, 70)}…; gesto Testar a IA: ${durante2}, o estado em ${ms2} ms, e no fim ${t.slice(0, 70)}`);
  });
  // ---------- o fim do «entrar» sem prender a tela ----------
  await tentar('J8-IA-fim-do-entrar-nao-trava', async () => {
    falso('estado-codex', 'sem-conta'); falso('entrar-codex', 'bem-lento'); await conferir('codex');
    await clicar('[data-ia-entrar="codex"]');
    await pg.waitForFunction(() => { const el = document.querySelector('[data-ia-entrada-frase="codex"]'); return el && /conferindo com ele a conta entrada/.test(el.textContent); }, null, { timeout: 8000 });
    const durante = await texto('[data-ia-entrada-frase="codex"]'); const ms = await tempoDoEstado(J);
    await pg.waitForFunction(() => { const el = document.querySelector('[data-ia-entrada="codex"]'); return el && el.dataset.andamento === 'entrou'; }, null, { timeout: 10000 });
    caso('J8-IA-fim-do-entrar-nao-trava', durante.includes('conferindo') && ms < 1500, `o programa terminou a entrada e a pergunta da conta leva 2 s: a tela diz ${durante}, pediu o estado e recebeu em ${ms} ms, e terminou entrou`);
  });
  // ---------- a agenda cuja autorização venceu: na linha e em Avisos, com «Autorizar de novo» ----------
  const autorizarGoogle = async () => {
    await agendaApi('google');
    await pg.fill('[data-autorizar="identificador"]', ID_G); await pg.fill('[data-autorizar="segredo"]', SEG_G);
    const aba = pg.waitForEvent('popup', { timeout: 8000 }); await clicar('#autorizar-agenda'); const pop = await aba;
    await esperarAutorizacao(pg); await pronto();
    await pop.close().catch(() => null);
    return (await recado()) || texto('#autorizacao-frase');
  };
  await tentar('J8-AGENDA-vencida', async () => {
    const frase = await autorizarGoogle();
    const a1 = (await m('agenda')).agendas.find((x) => x.autorizada);
    await agendaDoGoogle(); await agCtl('/vencer', { id: 'vj8' });
    await clicar(`[data-agenda-testar="${a1.id}"]`);
    const linha = await texto(`[data-autorizacao-vencida="${a1.id}"]`); const sit = await texto(`[data-agenda-situacao="${a1.id}"]`);
    await foto2(pg, '14-agenda-vencida');
    await ir('avisos');
    const aviso = await pg.locator('[data-aviso]').filter({ hasText: 'A autorização da agenda venceu' }).count();
    await clicar('[data-ver-autorizacao]'); const secao = await pg.getAttribute('.config-lado [data-secao][aria-current="true"]', 'data-secao');
    await clicar(`[data-autorizar-de-novo="${a1.id}"]`);
    const deNovo = await texto('#autorizar-de-novo');
    await pg.fill('[data-autorizar="identificador"]', ID_G); await pg.fill('[data-autorizar="segredo"]', SEG_G);
    const aba = pg.waitForEvent('popup', { timeout: 8000 }); await clicar('#autorizar-agenda'); const pop = await aba;
    await esperarAutorizacao(pg); await pronto(); await pop.close().catch(() => null);
    const depois = await m('agenda'); const ids = depois.agendas.map((x) => x.id);
    const avisosDepois = (await m('estado')).avisos.filter((x) => x.tipo === 'agenda-autorizacao-vencida').length;
    caso('J8-AGENDA-vencida', frase.includes('7 dias') && !frase.includes('nada mais a fazer') && linha.includes('venceu') && sit === 'Ativado' && aviso === 1 && secao === 'agenda' && deNovo.includes('venceu') && !ids.includes(a1.id) && depois.agendas.some((x) => x.autorizada && !x.autorizacao_vencida) && avisosDepois === 0,
      `autorizada pela tela: ${frase.slice(0, 80)}…; o Google deixou de renovar: a linha diz ${linha.slice(0, 80)}… (${sit}); em Avisos, ${aviso} aviso A autorização da agenda venceu, cujo Autorizar de novo abre Regras › ${secao}; Autorizar de novo na linha: ${deNovo.slice(0, 60)}…; autorizada de novo, a vencida saiu (${ids.includes(a1.id) ? 'NÃO' : 'sim'}) e o aviso fechou (${avisosDepois} aberto)`);
  });
  // ---------- portabilidade: nada de uma instalação no texto do cadastro e nas frases novas ----------
  await tentar('J8-PORTABILIDADE-cadastro', async () => {
    const PROIBIDO = [/já decidiu/i, /\bo dono\b/i, /o operador/i, /quem instalou/i, /\/Users\//, /advoga/i, /escrit[oó]rio/i];
    const cad = (await m('agenda')).cadastro;
    const textos = JSON.stringify(cad) + ['google', 'microsoft'].flatMap((s) => ['pessoal', 'empresa'].map((t) => cli(s, t))).join('\n');
    const achados = PROIBIDO.filter((x) => x.test(textos)).map(String);
    caso('J8-PORTABILIDADE-cadastro', achados.length === 0, `${PROIBIDO.length - achados.length} de ${PROIBIDO.length} formas de dado de uma instalação ausentes dos quatro cadastros (tela e comando)${achados.length ? `; presentes: ${achados.join(', ')}` : ''}`);
  });
  // ---------- a revisão de desenho, de nomes e de ajuda dos estados novos, nas três larguras ----------
  await tentar('DESENHO-juncao8', async () => {
    const LARG = [[1024, 640], [1280, 800], [1440, 900]];
    const estados8 = [
      ['j8-cadastro-google-pessoal', async () => { await agendaApi('google'); await pg.selectOption('#agenda-tipo-conta', 'pessoal'); await pronto(); if (!(await pg.locator('#passo-a-passo').count())) await clicar('#abrir-cadastro'); }],
      ['j8-cadastro-microsoft-empresa', async () => { await pg.selectOption('#agenda-opcao', 'microsoft'); await pronto(); await pg.selectOption('#agenda-tipo-conta', 'empresa'); await pronto(); if (!(await pg.locator('#passo-a-passo').count())) await clicar('#abrir-cadastro'); }],
      ['j8-ia-explicacoes', async () => { falso('estado-claude', 'assinatura'); await regrasIa(); }],
      ['j8-ia-usando', async () => { falso('estado-codex', 'assinatura'); await conferir('codex'); falso('estado-codex', 'demora'); await clicar('[data-ia-usar="codex"]'); }],
      ['j8-agenda-vencida', async () => { await fimDoGesto(); const a = (await m('agenda')).agendas.find((x) => x.autorizada); await agendaDoGoogle(); await agCtl('/vencer', { id: 'vj8' }); await ir('regras'); await clicar('[data-secao="agenda"]'); await clicar(`[data-agenda-testar="${a.id}"]`); }],
      ['j8-avisos-vencida', async () => { await ir('avisos'); }],
    ];
    const medida8 = { larguras: LARG.map((x) => x.join('×')), estados: [] };
    const nomes8 = new Set(); const ajuda8 = [];
    for (const [nome, abrir] of estados8) {
      await pg.setViewportSize({ width: 1280, height: 800 });
      await abrir();
      await pg.evaluate(() => window.scrollTo(0, 0));
      for (const x of await lerNomes(pg)) nomes8.add(x);
      ajuda8.push({ estado: nome, ...(await medirAjuda(pg)) });
      await conferirTela(pg, null, `estado-${nome}`);
      const porLargura = {};
      for (const [w, a2] of LARG) { await pg.setViewportSize({ width: w, height: a2 }); await pg.waitForTimeout(120); porLargura[`${w}×${a2}`] = await medirDesenho(pg); }
      medida8.estados.push({ estado: nome, ...porLargura });
    }
    await pg.setViewportSize({ width: 1280, height: 800 });
    for (const [w, a2] of LARG) {
      const k = `${w}×${a2}`;
      const probs = medida8.estados.flatMap((e) => e[k].problemas.map((x) => `${e.estado}: ${x.tipo} ${x.el} (${x.det})`));
      const total = medida8.estados.reduce((n, e) => n + e[k].medidos, 0);
      caso(`DESENHO-juncao8-${k}`, probs.length === 0, `${medida8.estados.length} telas e estados novos, ${total} elementos medidos: ${probs.length ? `${probs.length} problemas: ${probs.slice(0, 4).join(' | ')}` : '0 problemas'}`);
    }
    fs.writeFileSync(path.join(telasDir, 'juncao8-medido.json'), JSON.stringify({ hora: new Date().toISOString(), ...medida8 }, null, 1));
    const lista8 = [...nomes8].sort((x, y) => x.localeCompare(y, 'pt-BR'));
    const tec8 = lista8.filter((x) => TECNICO.some((r) => r.test(x)));
    caso('NOMES-juncao8', tec8.length === 0, `${lista8.length - tec8.length} de ${lista8.length} nomes lidos em ${estados8.length} estados novos sem nome técnico${tec8.length ? `: ${tec8.slice(0, 5).join(' | ')}` : ''}`);
    const vistos8 = new Map();
    for (const e of ajuda8) for (const c of e.campos.filter((x) => x.chave !== 'busca')) { const k = `${c.chave || '(sem explicação)'} · ${c.campo}`; vistos8.set(k, (vistos8.has(k) ? vistos8.get(k) : true) && c.explicado); }
    const faltam8 = [...vistos8].filter(([, ok]) => !ok).map(([k]) => k);
    caso('AJUDA-juncao8', faltam8.length === 0, `${vistos8.size - faltam8.length} de ${vistos8.size} campos à vista nos estados novos com a explicação embaixo${faltam8.length ? `; sem: ${faltam8.slice(0, 6).join(' | ')}` : ''}`);
  });
  await pg.close(); J.pr.kill('SIGTERM');
  // ---------- defeitos plantados novos ----------
  const plantados = [
    ['M-T14', 'Usar esta IA roda no fio do motor e prende a tela', async (X) => { await X.regrasIa(); X.falso('estado-claude', 'assinatura'); await X.conferir('claude'); X.falso('estado-claude', 'demora'); X.pg.click('[data-ia-usar="claude"]').catch(() => null); await X.pg.waitForTimeout(400); return (await tempoDoEstado(X)) > 1500; }],
    ['M-T15', 'a tela escreve o próprio texto do cadastro, diferente do motor', async (X) => { await X.agendaApi('google'); if (!(await X.pg.locator('#passo-a-passo').count())) await X.clicar('#abrir-cadastro'); return !cli('google', 'pessoal').includes(await X.pg.inputValue('#texto-para-a-ia')); }],
    ['M-T16', 'a agenda cuja autorização venceu não é dita na linha', async (X) => {
      await X.agendaApi('google'); await X.pg.fill('[data-autorizar="identificador"]', ID_G); await X.pg.fill('[data-autorizar="segredo"]', SEG_G);
      const aba = X.pg.waitForEvent('popup', { timeout: 8000 }); await X.clicar('#autorizar-agenda'); const pop = await aba;
      await esperarAutorizacao(X.pg); await X.pronto(); await pop.close().catch(() => null);
      const a = (await X.m('agenda')).agendas.find((x) => x.autorizada); await agendaDoGoogle(); await agCtl('/vencer', { id: 'vj8' });
      await X.clicar(`[data-agenda-testar="${a.id}"]`); return (await X.pg.locator(`[data-autorizacao-vencida="${a.id}"]`).count()) === 0; }],
  ];
  for (const [id, descricao, pegar] of plantados) {
    await tentar(`MUTANTE-${id}`, async () => {
      const X = await subir(`mutante-${id}`, { PROSPECCAO_MUTANTE_TELA: id });
      let pegou = false;
      try { pegou = await pegar(X); } finally { await X.pg.close().catch(() => null); X.pr.kill('SIGTERM'); }
      caso(`MUTANTE-${id}`, pegou, `defeito plantado (${descricao}): ${pegou ? 'pego' : 'NÃO pego'}`);
    });
  }
  for (const d of fs.readdirSync(tmp).filter((x) => x.startsWith('programas-j8-'))) for (const n of ['claude', 'codex']) { try { process.kill(Number(fs.readFileSync(path.join(tmp, d, `pid-entrar-${n}`), 'utf8').trim()), 'SIGKILL'); } catch { /* já parou */ } }
  agM.kill('SIGTERM');
}
// ---------- junção 9: «editar todo campo» (ordem prospeccao-juncao-9@1, passo 15) ----------
// Cada campo editável da tela, pelos próprios controles: edita, fecha o aplicativo, abre de novo com a mesma pasta de dados,
// lê de volta e, onde existe valor errado, digita o errado e confere a recusa em frase simples, junto do campo, sem a tela
// subir ao topo. O LinkedIn de mentira alcança o item da fila, a troca de tipo, a mensagem avulsa e a regra aprendida;
// a IA de mentira mede a taxa de erro pela tela e o envio direto liga. Roda também sozinho (PROSPECCAO_SO_JUNCAO9=1).
// O denominador é a lista CAMPOS abaixo: os 97 da lista do inventário (os que se editam) mais os que esta junção criou.
const TECNICO_J9 = [/limite-|pausa-|erro-maximo|periodo-|horario-|assuntos-|tipo-conta|campo |use |\bforma |@premium|@gratis/];
async function blocoJuncao9({ browser, tmp, pTelas, pCtl, procs }) {
  const ctlM = async (rota, corpo) => (await fetch(`http://127.0.0.1:${pCtl}${rota}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) })).json();
  const ctlG = async (rota) => (await fetch(`http://127.0.0.1:${pCtl}${rota}`)).json();
  const dados = path.join(tmp, 'dados-j9');
  const iaSh = path.join(tmp, 'ia-de-mentira-j9.sh'); fs.copyFileSync(path.join(aqui, 'ia-de-mentira.sh'), iaSh);
  const ia = JSON.stringify({ comando: ['/bin/sh', iaSh], forma: 'texto', entrada: 'stdin', tempo_limite: 30 });
  const MOTOR_BIN = process.env.PROSPECCAO_MOTOR_BIN || path.join(casa, 'motor', 'target', 'debug', 'prospeccao');
  const ids = {};
  for (const n of ['Lia Fictícia J9', 'Rui Exemplo J9', 'Ivo Teste J9', 'Teo Avulso J9', 'Bia Solta J9']) { const r = await ctlM('/pessoas', { nome: n, grau: n.startsWith('Teo') ? 1 : 2, titulo: 'Cargo Fictício' }); ids[n] = r.pessoa.id; }
  const url = (n) => `https://www.linkedin-de-mentira.test/in/${ids[n]}`;
  const subir = async (nome, extra = {}, pasta = dados) => {
    const p = await portaLivre();
    const pr = spawn(path.join(process.env.PROSPECCAO_ALVO || path.join(app, 'target'), 'debug', 'ponte-de-ensaio'), [String(p)], {
      env: { ...process.env, PROSPECCAO_DADOS: pasta, PROSPECCAO_MENTIRA_TELAS: `http://127.0.0.1:${pTelas}`, PROSPECCAO_MENTIRA_CONTROLE: `http://127.0.0.1:${pCtl}`, PROSPECCAO_IA_ENSAIO: ia, ...extra },
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    procs.push(pr);
    await esperarPorta(p);
    const base = `http://127.0.0.1:${p}`;
    const m = async (n, args = {}) => { const r = await (await fetch(`${base}/pedido`, { method: 'POST', body: JSON.stringify({ nome: n, args }) })).json(); if (!r.ok) throw new Error(`${n}: ${r.erro}`); return r.dado; };
    await m('ensaio.relogio', {});
    const pg = await browser.newPage({ viewport: { width: 1280, height: 800 }, locale: 'pt-BR' });
    pg.setDefaultTimeout(6000);
    pg.on('dialog', (d) => d.dismiss().catch(() => null));
    const pronto = async () => { await pg.waitForTimeout(60); await pg.waitForFunction(() => document.body.dataset.pronto === 'sim', null, { timeout: 30000 }); };
    const clicar = async (sel) => { await pg.click(sel); await pronto(); };
    const ir = async (area) => clicar(`.menu-item[data-area="${area}"]`);
    const secao = async (s) => { await ir('regras'); await clicar(`[data-secao="${s}"]`); };
    const recado = async () => (await pg.locator('#recado').first().textContent({ timeout: 1500 }).catch(() => '')) || '';
    const modal = async () => { await pg.waitForSelector('#modal[open], dialog[open]', { timeout: 4000 }); await clicar('#modal-confirmar'); };
    const encher = async (sel, v) => {
      const el = pg.locator(sel).first();
      const tag = await el.evaluate((x) => x.tagName.toLowerCase() + (x.type ? `:${x.type}` : ''));
      if (tag.startsWith('select')) await el.selectOption(v);
      else if (tag === 'input:checkbox') await el.setChecked(!!v);
      else await el.fill(v);
    };
    const valor = async (sel) => pg.locator(sel).first().evaluate((x) => (x.type === 'checkbox' ? x.checked : x.value)).catch(() => null);
    // a recusa: frase simples, sem nome interno, junto do campo (o recado logo depois da linha de botões do gesto), sem a
    // página subir ao topo
    // `sel`: o botão do gesto; quem estava nele não perde o lugar (o botão fica onde estava na janela, perto) e o recado
    // fica à vista
    const recusa = async (sel, gesto) => {
      const b = pg.locator(sel).first();
      await b.evaluate((x) => x.scrollIntoView({ block: 'center' }));
      const antes = await b.evaluate((x) => x.getBoundingClientRect().top);
      await (gesto ? gesto() : clicar(sel));
      const r = await pg.evaluate(() => { const x = document.getElementById('recado'); if (!x) return null; const q = x.getBoundingClientRect(); return { texto: x.textContent, erro: x.classList.contains('erro'), junto: x.dataset.junto === 'sim', avista: q.top >= 0 && q.bottom <= window.innerHeight }; });
      const depois = await pg.locator(sel).first().evaluate((x) => x.getBoundingClientRect().top).catch(() => null);
      const perdeu = depois === null ? false : Math.abs(depois - antes) > 300;
      const ok = !!(r && r.erro && r.junto && r.avista && !perdeu && !TECNICO_J9.some((t) => t.test(r.texto)));
      return [ok, r ? `${r.texto}${r.junto ? '' : ' (NÃO junto do campo)'}${r.avista ? '' : ' (FORA DA VISTA)'}${perdeu ? ' (a tela PULOU)' : ''}` : 'nenhum recado'];
    };
    await pg.goto(base); await pronto();
    const fechar = async () => { await pg.close().catch(() => null); pr.kill('SIGTERM'); await new Promise((ok) => pr.once('exit', ok)); };
    return { p, pr, base, m, pg, pronto, clicar, ir, secao, recado, modal, encher, valor, recusa, fechar };
  };
  const tentar = async (id, fazer) => { try { await fazer(); } catch (e) { caso(id, false, `o passo pela tela não deu certo: ${String(e.message || e).split('\n')[0].slice(0, 220)}`); } };

  // ---------- a lista dos campos ----------
  // cada um: id, área, editar (pelos controles), ler (depois de reabrir: [ok, detalhe]) e, onde há valor errado, errado
  // ([ok, detalhe]). `ler: null` só quando o campo é, de propósito, desfeito a cada abertura (o acesso) ou quando o gesto
  // é conferido no próprio instante (dito em `nota`).
  const C = [];
  const fixo = (item, secao, nome, v, mostra, errados = []) => C.push({ id: `${item}:${nome}`, area: `Regras › ${secao}`,
    editar: async (X) => { await X.secao(secao); await X.encher(`[data-item="${item}"] [name="${nome}"]`, v); await X.clicar(`[data-guardar="${item}"]`); if ((await X.recado()).startsWith('Não deu certo')) throw new Error(await X.recado()); },
    ler: async (X) => { await X.secao(secao); const x = await X.valor(`[data-item="${item}"] [name="${nome}"]`); return [String(x) === String(mostra), `a caixa reabre com ${x}`]; },
    errado: errados.length ? async (X) => {
      const res = [];
      for (const e of errados) { await X.secao(secao); await X.encher(`[data-item="${item}"] [name="${nome}"]`, e); res.push([e, ...(await X.recusa(`[data-guardar="${item}"]`))]); }
      await X.secao(secao); const x = await X.valor(`[data-item="${item}"] [name="${nome}"]`);
      return [res.every((r) => r[1]) && String(x) === String(mostra), `${res.map((r) => `${r[0]} → ${r[2]}`).join('; ')}; o valor guardado continua ${x}`];
    } : null });
  fixo('limite-convites', 'limites', 'limite-convites', '17', '17', ['3,5', '-3', '1e3', 'abc']);
  fixo('limite-mensagens', 'limites', 'limite-mensagens', '25', '25', ['99999']);
  fixo('limite-visitas', 'limites', 'limite-visitas', '33', '33', ['2.5']);
  C.push({ id: 'horario:inicio-e-fim', area: 'Regras › limites',
    editar: async (X) => { await X.secao('limites'); await X.encher('[data-item="horario"] [name="horario-inicio"]', '08:30'); await X.encher('[data-item="horario"] [name="horario-fim"]', '17:15'); await X.clicar('[data-guardar="horario"]'); },
    ler: async (X) => { await X.secao('limites'); const a = await X.valor('[data-item="horario"] [name="horario-inicio"]'); const b = await X.valor('[data-item="horario"] [name="horario-fim"]'); return [a === '08:30' && b === '17:15', `as caixas reabrem com ${a} e ${b}`]; },
    errado: async (X) => {
      await X.secao('limites'); await X.encher('[data-item="horario"] [name="horario-inicio"]', '19:00'); await X.encher('[data-item="horario"] [name="horario-fim"]', '08:00');
      const [ok, d] = await X.recusa('[data-guardar="horario"]');
      await X.secao('limites'); await X.encher('[data-item="horario"] [name="horario-inicio"]', '25:00');
      const [ok2, d2] = await X.recusa('[data-guardar="horario"]');
      return [ok && ok2, `fim antes do início: ${d}; 25:00: ${d2}`];
    } });
  C.push({ id: 'horario:dias', area: 'Regras › limites',
    editar: async (X) => { await X.secao('limites'); await X.encher('#horario-dias-dia-sab', true); await X.clicar('[data-guardar="horario"]'); },
    ler: async (X) => { await X.secao('limites'); const s = await X.valor('#horario-dias-dia-sab'); return [s === true, `sábado reabre ${s ? 'marcado' : 'DESMARCADO'}`]; },
    errado: async (X) => { await X.secao('limites'); for (const d of ['seg', 'ter', 'qua', 'qui', 'sex', 'sab', 'dom']) await X.encher(`#horario-dias-dia-${d}`, false); return X.recusa('[data-guardar="horario"]'); } });
  fixo('pausa', 'limites', 'pausa-minutos', '1,5', '1,5', ['100000', '1e3']);
  C.push({ id: 'periodo-volta', area: 'Regras › seguranca',
    editar: async (X) => { await X.secao('seguranca'); await X.encher('[data-item="periodo-volta"] [name="periodo-numero"]', '2'); await X.encher('[data-item="periodo-volta"] [name="periodo-unidade"]', 'dia'); await X.clicar('[data-guardar="periodo-volta"]'); },
    ler: async (X) => { await X.secao('seguranca'); const n = await X.valor('[data-item="periodo-volta"] [name="periodo-numero"]'); const u = await X.valor('[data-item="periodo-volta"] [name="periodo-unidade"]'); return [n === '2' && u === 'dia', `reabre com ${n} e ${u}`]; },
    errado: async (X) => { await X.secao('seguranca'); await X.encher('[data-item="periodo-volta"] [name="periodo-numero"]', '-1'); return X.recusa('[data-guardar="periodo-volta"]'); } });
  fixo('erro-maximo', 'seguranca', 'erro-maximo', '15', '15', ['101', '-1']);
  C.push({ id: 'nunca-contatar:chave', area: 'Regras › seguranca',
    editar: async (X) => { await X.secao('seguranca'); await X.pg.click('[data-chave-item="nunca-contatar"]'); await X.modal(); },
    ler: async (X) => { await X.secao('seguranca'); const t = (await X.pg.locator('[data-item="nunca-contatar"] .interruptor-palavra').textContent()) || ''; return [t === 'Desativado', `${t}`]; } });
  fixo('limite-trocas', 'conversas', 'limite-trocas', '2', '2', ['1000']);
  fixo('assuntos-humano', 'conversas', 'assuntos-humano', 'preço; contrato', 'preço; contrato');
  C.push({ id: 'sugestao-fora:chave', area: 'Regras › conversas',
    editar: async (X) => { await X.secao('conversas'); await X.clicar('[data-chave-item="sugestao-fora"]'); },
    ler: async (X) => { await X.secao('conversas'); const t = (await X.pg.locator('[data-item="sugestao-fora"] .interruptor-palavra').textContent()) || ''; return [t === 'Ativado', `${t}`]; } });
  fixo('adiamento-dias', 'conversas', 'adiamento-dias', '10', '10', ['0', '2,5']);
  fixo('tipo-conta', 'conta', 'tipo-conta', 'premium', 'premium');
  fixo('primeira-mensagem', 'conta', 'primeira-mensagem', 'bolha', 'bolha');
  for (const t of ['gratis', 'gratis-sales-navigator', 'premium', 'premium-sales-navigator']) {
    C.push({ id: `limite-por-tipo:${t}`, area: 'Regras › limites', conta: 3,
      editar: async (X) => { await X.secao('limites'); for (const [k, v] of [['convites', '4'], ['mensagens', '9'], ['visitas', '11']]) await X.encher(`#limite-limite-${k}-${t}`, v); await X.clicar(`#guardar-limite-${t}`); },
      ler: async (X) => { await X.secao('limites'); const v = []; for (const k of ['convites', 'mensagens', 'visitas']) v.push(await X.valor(`#limite-limite-${k}-${t}`)); return [v.join(',') === '4,9,11', `as 3 caixas reabrem com ${v.join(', ')}`]; },
      errado: async (X) => { await X.secao('limites'); await X.encher(`#limite-limite-convites-${t}`, '3,5'); return X.recusa(`#guardar-limite-${t}`); } });
  }
  C.push({ id: 'sobre-voce', area: 'Regras › sobre',
    editar: async (X) => { await X.secao('sobre'); await X.encher('#sobre-voce', 'Sou Rita Exemplo, consultora fictícia de vendas para lojas pequenas.'); await X.clicar('#guardar-sobre'); },
    ler: async (X) => { await X.secao('sobre'); const v = await X.valor('#sobre-voce'); return [v.includes('Rita Exemplo'), `a caixa reabre com ${String(v).slice(0, 40)}…`]; } });
  // as regras de texto livre: criar, ligar e desligar, editar (nova) e apagar (nova)
  C.push({ id: 'regra:nova', area: 'Regras › ia',
    editar: async (X) => { await X.secao('ia'); await X.encher('#nova-regra', 'nunca prometa prazo de entrga'); await X.clicar('#criar-regra'); await X.encher('#nova-regra', 'Regra para apagar'); await X.clicar('#criar-regra'); },
    ler: async (X) => { await X.secao('ia'); const t = await X.pg.locator('#regras-livres').innerText(); return [t.includes('Nunca prometa prazo de entrega.'), 'a regra (editada depois) está na lista']; },
    errado: async (X) => { await X.secao('ia'); await X.encher('#nova-regra', '   '); return X.recusa('#criar-regra'); } });
  C.push({ id: 'regra:editar', area: 'Regras › ia', nova: true,
    editar: async (X) => { await X.secao('ia'); const id = (await X.m('regras')).livres.find((g) => g.texto.startsWith('nunca prometa')).id; await X.clicar(`[data-editar-regra="${id}"]`); await X.encher(`#regra-texto-${id}`, 'Nunca prometa prazo de entrega.'); await X.clicar(`#guardar-regra-${id}`); },
    ler: async (X) => { const l = (await X.m('regras')).livres; return [l.some((g) => g.texto === 'Nunca prometa prazo de entrega.'), 'o texto novo vale']; },
    errado: async (X) => { await X.secao('ia'); const id = (await X.m('regras')).livres[0].id; await X.clicar(`[data-editar-regra="${id}"]`); await X.encher(`#regra-texto-${id}`, ''); return X.recusa(`#guardar-regra-${id}`); } });
  C.push({ id: 'regra:ligar-desligar', area: 'Regras › ia',
    editar: async (X) => { await X.secao('ia'); const g = (await X.m('regras')).livres.find((x) => x.texto === 'Regra para apagar'); await X.pg.locator(`[data-regra-livre="${g.id}"] [data-componente="interruptor"] input`).click(); await X.pronto(); },
    ler: async (X) => { const g = (await X.m('regras')).livres.find((x) => x.texto.startsWith('Nunca prometa')); return [!!g && g.ligada, 'a regra editada continua ligada; a outra foi desligada e depois apagada']; } });
  C.push({ id: 'regra:apagar', area: 'Regras › ia', nova: true,
    editar: async (X) => { await X.secao('ia'); const g = (await X.m('regras')).livres.find((x) => x.texto === 'Regra para apagar'); await X.pg.click(`[data-apagar-regra="${g.id}"]`); await X.modal(); },
    ler: async (X) => { const l = (await X.m('regras')).livres; const ev = (await X.m('registro')).eventos; return [!l.some((g) => g.texto === 'Regra para apagar') && ev.some((e) => e.tipo === 'regra-apagada'), 'a regra apagada não voltou, e o registro guarda que foi apagada']; } });
  // as escolhas do sistema (uma delas, a da mensagem paga, tem uma opção só: não se edita)
  for (const q of ['P38', 'P39', 'P41', 'P42', 'P43', 'P44']) {
    C.push({ id: `escolha:${q}`, area: 'Regras › abertas',
      editar: async (X) => { await X.secao('abertas'); const sel = X.pg.locator(`[data-escolha="${q}"] select`); const ops = await sel.locator('option').evaluateAll((os) => os.map((o) => o.value)); const atual = await sel.inputValue(); await sel.selectOption(ops.find((o) => o !== atual)); await X.clicar(`[data-guardar-escolha="${q}"]`); },
      ler: async (X) => { const p = (await X.m('perguntas')).find((x) => x.pergunta === q); return [p && p.em_vigor !== p.construida, `em vigor ${p && p.em_vigor}`]; } });
  }
  C.push({ id: 'escolha:sumido', area: 'Regras › abertas',
    editar: async (X) => { await X.secao('abertas'); const sel = X.pg.locator('#sumido-escolha'); const ops = await sel.locator('option').evaluateAll((os) => os.map((o) => o.value)); await sel.selectOption(ops[1]); await X.clicar('#guardar-sumido'); },
    ler: async (X) => { const r = await X.m('sumido'); return [r.opcao === r.opcoes[1], `em vigor ${r.opcao}`]; } });
  // o contato de teste: pelo endereço (outro site recusado), a campanha de teste, deixar de usar (novo) e pela lista
  C.push({ id: 'teste:endereco', area: 'Regras › teste',
    editar: async (X) => { await X.secao('teste'); await X.encher('#teste-endereco', url('Ivo Teste J9')); await X.clicar('#indicar-teste'); },
    ler: async (X) => { const c = await X.m('contatos'); return [c.some((x) => x.chave === String(ids['Ivo Teste J9']).toLowerCase() || x.perfil_url.includes(String(ids['Ivo Teste J9']))), 'quem foi indicado pelo endereço está em Contatos']; },
    errado: async (X) => { await X.secao('teste'); await X.encher('#teste-endereco', 'https://www.exemplo.test/in/alguem'); return X.recusa('#indicar-teste'); } });
  C.push({ id: 'teste:campanha', area: 'Regras › teste',
    editar: async (X) => { await X.secao('teste'); await X.encher('#teste-nome', 'Teste fictício J9'); await X.clicar('#criar-campanha-teste'); },
    ler: async (X) => { const t = await X.m('teste'); return [t.campanhas.some((c) => c.nome === 'Teste fictício J9'), 'a campanha de teste está lá']; } });
  C.push({ id: 'teste:tirar', area: 'Regras › teste', nova: true,
    editar: async (X) => { await X.secao('teste'); await X.pg.click('#tirar-teste'); await X.modal(); if (!(await X.pg.locator('#teste-quem').textContent()).includes('Nenhum')) throw new Error('não tirou'); },
    ler: async (X) => { const ev = (await X.m('registro')).eventos; return [ev.some((e) => e.tipo === 'contato-de-teste-tirado'), 'o registro guarda que o contato de teste foi deixado de usar (depois indicou-se outro pela lista)']; } });
  C.push({ id: 'teste:lista', area: 'Regras › teste',
    editar: async (X) => { await X.secao('teste'); const bia = (await X.m('contatos')).find((c) => c.perfil_url.includes(String(ids['Bia Solta J9']))); await X.encher('#teste-endereco', bia.perfil_url); await X.clicar('#indicar-teste'); },
    ler: async (X) => { const t = await X.m('teste'); const bia = (await X.m('contatos')).find((c) => c.perfil_url.includes(String(ids['Bia Solta J9']))); return [t.contato === bia.id, `contato de teste: ${t.nome || t.contato}`]; } });
  // a agenda: link (o mandado), endereço publicado, comando, ligar e desligar, apagar, chave do convite, regra e prazo
  const agendaForma = async (X, f, op) => { await X.secao('agenda'); await X.pg.selectOption('#agenda-forma', f); await X.pronto(); if (op) { await X.pg.selectOption('#agenda-opcao', op); await X.pronto(); } };
  C.push({ id: 'agenda:link', area: 'Regras › agenda',
    editar: async (X) => { for (const l of ['https://agenda.exemplo.test/rita-um', 'https://agenda.exemplo.test/rita-dois']) { await agendaForma(X, 'link'); await X.encher('#agenda-campo-0', l); await X.clicar('#ligar-agenda'); } },
    ler: async (X) => { await X.secao('agenda'); const t = await X.pg.locator('#agendas').innerText(); return [t.includes('Este é o link mandado às pessoas: https://agenda.exemplo.test/rita-dois'), 'a linha do link mais novo diz que ele é o mandado (o outro foi apagado: ver agenda:apagar)']; },
    errado: async (X) => { const r = []; for (const e of ['não é link', 'agenda.exemplo.test/sem-https']) { await agendaForma(X, 'link'); await X.encher('#agenda-campo-0', e); r.push([e, ...(await X.recusa('#ligar-agenda'))]); } return [r.every((x) => x[1]), r.map((x) => `${x[0]} → ${x[2]}`).join('; ')]; } });
  C.push({ id: 'agenda:publicada', area: 'Regras › agenda',
    editar: async (X) => { await agendaForma(X, 'publicada'); const op = await X.pg.locator('#agenda-opcao option').evaluateAll((os) => os.map((o) => o.value).filter(Boolean)); await X.pg.selectOption('#agenda-opcao', op[0]); await X.pronto(); await X.encher('#agenda-campo-0', 'https://calendario.exemplo.test/secreto-j9.ics'); await X.clicar('#ligar-agenda'); },
    ler: async (X) => { const a = (await X.m('agenda')).agendas; const t = JSON.stringify(a); return [a.some((x) => x.forma === 'publicada') && !t.includes('secreto-j9'), 'a agenda publicada está ligada, e o endereço secreto não volta']; } });
  C.push({ id: 'agenda:comando', area: 'Regras › agenda',
    editar: async (X) => { await agendaForma(X, 'comando'); await X.encher('#agenda-campo-0', '["/bin/echo", "[]"]'); await X.clicar('#ligar-agenda'); if (!(await X.recado()).startsWith('Agenda ligada')) throw new Error(await X.recado()); },
    ler: async (X) => { const a = (await X.m('agenda')).agendas; return [a.some((x) => x.forma === 'comando'), 'a agenda por comando reabre ligada']; } });
  C.push({ id: 'agenda:api-colar', area: 'Regras › agenda', nota: 'só o token colado (a forma que vence); autorizar pelo navegador não se toca aqui (abre o navegador e a rede)',
    editar: async (X) => { await agendaForma(X, 'api', 'google'); if (await X.pg.locator('#abrir-colar[aria-expanded="false"]').count()) await X.clicar('#abrir-colar'); await X.encher('[data-nome="token"]', 'tk-ficticio-j9'); await X.clicar('#ligar-agenda'); if (!(await X.recado()).startsWith('Agenda ligada')) throw new Error(await X.recado()); },
    ler: async (X) => { const a = (await X.m('agenda')).agendas; return [a.some((x) => x.forma === 'api' && x.vence) && !JSON.stringify(a).includes('tk-ficticio-j9'), 'a agenda pelo token reabre ligada, e o token não volta à tela']; } });
  C.push({ id: 'agenda:desligar-ligar', area: 'Regras › agenda',
    editar: async (X) => { await X.secao('agenda'); const a = (await X.m('agenda')).agendas.find((x) => x.forma === 'publicada'); await X.clicar(`[data-agenda-chave="${a.id}"]`); },
    ler: async (X) => { const a = (await X.m('agenda')).agendas.find((x) => x.forma === 'publicada'); return [a && a.ligada === false, 'a agenda publicada reabre desligada']; } });
  C.push({ id: 'agenda:apagar', area: 'Regras › agenda',
    editar: async (X) => { await X.secao('agenda'); const a = (await X.m('agenda')).agendas.find((x) => x.link === 'https://agenda.exemplo.test/rita-um'); await X.pg.click(`[data-agenda-apagar="${a.id}"]`); await X.modal(); },
    ler: async (X) => { const a = (await X.m('agenda')).agendas; return [!a.some((x) => x.link === 'https://agenda.exemplo.test/rita-um'), 'a agenda apagada não voltou']; } });
  C.push({ id: 'agenda:convite-chave', area: 'Regras › agenda',
    editar: async (X) => { await X.secao('agenda'); await X.pg.click('#mudar-convite-agenda'); await X.modal(); },
    ler: async (X) => { await X.secao('agenda'); const t = (await X.pg.locator('#convite-agenda-situacao').textContent()) || ''; return [t === 'Ativado', `${t}`]; } });
  for (const [k, v, rot] of [['inicio', '10:00'], ['fim', '12:00'], ['duracao', '40'], ['dias-a-frente', '3'], ['antecedencia', '24']]) {
    C.push({ id: `agenda:regra-${k}`, area: 'Regras › agenda',
      editar: async (X) => { await X.secao('agenda'); await X.encher(`#regra-${k}`, v); await X.clicar('#guardar-regra'); if ((await X.recado()).startsWith('Não deu certo')) throw new Error(await X.recado()); },
      ler: async (X) => { await X.secao('agenda'); const x = await X.valor(`#regra-${k}`); return [x === v, `reabre com ${x}`]; },
      errado: k === 'duracao' || k === 'fim' ? async (X) => { await X.secao('agenda'); await X.encher(`#regra-${k}`, k === 'duracao' ? '5' : '08:00'); return X.recusa('#guardar-regra'); } : null });
  }
  C.push({ id: 'agenda:regra-dias', area: 'Regras › agenda',
    editar: async (X) => { await X.secao('agenda'); await X.encher('#regra-dia-sab', true); await X.clicar('#guardar-regra'); },
    ler: async (X) => { await X.secao('agenda'); const s = await X.valor('#regra-dia-sab'); return [s === true, `sábado reabre ${s ? 'marcado' : 'DESMARCADO'}`]; } });
  C.push({ id: 'agenda:prazo-guardado', area: 'Regras › agenda',
    editar: async (X) => { await X.secao('agenda'); await X.encher('#prazo-guardado', '5'); await X.clicar('#guardar-prazo'); },
    ler: async (X) => { await X.secao('agenda'); const x = await X.valor('#prazo-guardado'); return [x === '5', `reabre com ${x}`]; },
    errado: async (X) => { await X.secao('agenda'); await X.encher('#prazo-guardado', '900'); return X.recusa('#guardar-prazo'); } });
  // a IA: o comando (a resposta errada ao teste recusada) e desligar e usar
  C.push({ id: 'ia:comando', area: 'Regras › acesso',
    editar: async (X) => { await X.secao('acesso'); await X.encher('#ia-comando', `/bin/sh ${iaSh}`); await X.pg.click('#ia-conferir-comando'); await X.pg.waitForFunction(() => /guardado|Não deu certo/.test((document.getElementById('recado') || {}).textContent || ''), null, { timeout: 15000 }); await X.pronto(); if (!(await X.recado()).includes('guardado')) throw new Error(await X.recado()); },
    ler: async (X) => { const f = await X.m('ia.formas'); return [JSON.stringify(f).includes('ia-de-mentira-j9.sh'), 'o comando guardado reabre']; },
    errado: async (X) => { await X.secao('acesso'); await X.encher('#ia-comando', '/bin/echo oi'); await X.pg.click('#ia-conferir-comando'); await X.pg.waitForFunction(() => /Não deu certo/.test((document.getElementById('recado') || {}).textContent || ''), null, { timeout: 15000 }); const t = await X.recado(); return [t.includes('não o que o teste pediu') && !TECNICO_J9.some((r) => r.test(t)), `${t.slice(0, 140)}`]; } });
  C.push({ id: 'ia:desligar-e-usar', area: 'Regras › acesso', conta: 2, nota: 'a ponte de ensaio abre com a IA de mentira em uso, como o aplicativo abre com a forma guardada',
    editar: async (X) => { await X.secao('acesso'); await X.clicar('#desligar-ia'); if ((await X.m('estado')).chaves.ia.ligada) throw new Error('não desligou');
      // passo 6: ligar é o interruptor da IA, que usa a forma usada por último (o comando)
      await X.secao('acesso'); await X.pg.click('#ligar-ia'); await X.pg.waitForFunction(() => !document.querySelector('[data-ia-trabalho]') && document.body.dataset.pronto === 'sim', null, { timeout: 20000 }); },
    ler: async (X) => { const e = await X.m('estado'); return [!!e.ia, `reabre com a IA ${e.ia ? 'em uso' : 'DESLIGADA'}`]; } });
  C.push({ id: 'acesso:chave', area: 'Regras › acesso', nota: 'volta desligado a cada abertura, de propósito',
    editar: async (X) => { await X.secao('acesso'); await X.clicar('#ligar-acesso'); if ((await X.pg.locator('#acesso-situacao').textContent()) !== 'Ativado') throw new Error('não ligou'); },
    ler: async (X) => { await X.secao('acesso'); const t = await X.pg.locator('#acesso-situacao').textContent(); return [t === 'Desativado', `reabre ${t} (de propósito: o acesso começa desligado a cada abertura)`]; } });
  // as rotinas: a chave de cada uma e o intervalo (novo); o intervalo de uma hora deixa as rotinas paradas no resto do ensaio
  C.push({ id: 'rotinas:intervalo', area: 'Regras › rotinas', nova: true,
    editar: async (X) => { await X.secao('rotinas'); await X.encher('#rotinas-intervalo', '60'); await X.clicar('#guardar-rotinas-intervalo'); },
    ler: async (X) => { await X.secao('rotinas'); const x = await X.valor('#rotinas-intervalo'); return [x === '60', `reabre com ${x} minutos`]; } });
  for (const r of ['montar-fila', 'ler-respostas', 'enviar']) {
    C.push({ id: `rotinas:${r}`, area: 'Regras › rotinas', tarde: true,
      editar: async (X) => { await X.secao('rotinas'); await X.clicar(`[data-rotina-chave="${r}"]`); },
      ler: async (X) => { await X.secao('rotinas'); const t = await X.pg.locator(`[data-rotina-situacao="${r}"]`).textContent(); return [t === 'Ativado', `${t}`]; } });
  }

  // ---------- Contatos: colar, planilha (nova), quem nunca contatar, o contato editado à mão (novo), apagar (novo) ----------
  const contato = async (X, nome) => (await X.m('contatos')).find((c) => c.perfil_url.includes(String(ids[nome])) || c.chave === String(ids[nome]));
  C.unshift(
    { id: 'contatos:colar', area: 'Contatos',
      editar: async (X) => { await X.ir('contatos'); await X.encher('#colar-contatos', ['Lia Fictícia J9', 'Rui Exemplo J9', 'Teo Avulso J9', 'Bia Solta J9'].map(url).join('\n')); await X.clicar('#importar'); },
      ler: async (X) => { const c = await X.m('contatos'); return [['Lia Fictícia J9', 'Rui Exemplo J9', 'Teo Avulso J9', 'Bia Solta J9'].every((n) => c.some((x) => x.perfil_url.includes(String(ids[n])))), `${c.length} contatos depois de reabrir`]; },
      errado: async (X) => { await X.ir('contatos'); await X.encher('#colar-contatos', 'texto-solto'); await X.clicar('#importar'); const r = await X.recado(); const l = await X.pg.locator('[data-de-lado]').allTextContents(); return [r.includes('1 linha ficou de lado') && l.some((x) => x.includes('não é endereço de perfil')), `${r}; ${l.join(' ')}`]; } },
    { id: 'contatos:planilha', area: 'Contatos', nova: true,
      editar: async (X) => { await X.ir('contatos'); await X.pg.setInputFiles('#planilha-contatos', { name: 'contatos.csv', mimeType: 'text/csv', buffer: Buffer.from('nome,perfil\nCaio Planilha J9,https://www.linkedin-de-mentira.test/in/caio-planilha-j9\nsem endereço,nada aqui\n') }); await X.clicar('#importar-planilha'); },
      ler: async (X) => { const ev = JSON.stringify((await X.m('registro')).eventos.filter((e) => e.tipo === 'importacao')); return [ev.includes('planilha'), 'a importação da planilha está no registro (quem veio dela foi apagado depois: ver contato:apagar)']; },
      errado: async (X) => { await X.ir('contatos'); await X.pg.setInputFiles('#planilha-contatos', { name: 'ruim.csv', mimeType: 'text/csv', buffer: Buffer.from('nome,perfil\nsem endereço,nada aqui\n') }); await X.clicar('#importar-planilha'); const r = await X.recado(); const l = await X.pg.locator('[data-de-lado]').allTextContents(); return [r.includes('ficou de lado') && l.some((x) => x.startsWith('Linha 2')), `${r}; ${l.join(' ')}`]; } },
    { id: 'nunca:por', area: 'Contatos',
      editar: async (X) => { for (const e of ['https://www.linkedin.com/in/pessoa-ficticia-nunca-j9', 'https://www.linkedin.com/in/pessoa-ficticia-tirar-j9']) { await X.ir('contatos'); await X.encher('#nunca-endereco', e); await X.clicar('#nunca-incluir'); } },
      ler: async (X) => { const l = await X.m('nunca.lista'); return [l.includes('pessoa-ficticia-nunca-j9'), `a lista reabre com ${l.length}`]; },
      errado: async (X) => { await X.ir('contatos'); await X.encher('#nunca-endereco', 'texto solto'); return X.recusa('#nunca-incluir'); } },
    { id: 'nunca:tirar', area: 'Contatos',
      editar: async (X) => { await X.ir('contatos'); await X.pg.click('[data-tirar="pessoa-ficticia-tirar-j9"]'); await X.modal(); },
      ler: async (X) => { const l = await X.m('nunca.lista'); return [!l.includes('pessoa-ficticia-tirar-j9'), 'quem foi tirado não voltou']; } },
    { id: 'contato:editar', area: 'Contatos', nova: true, conta: 4,
      editar: async (X) => { await X.ir('contatos'); const c = await contato(X, 'Rui Exemplo J9'); await X.clicar(`[data-editar-contato="${c.id}"]`);
        for (const [k, v] of [['nome', 'Rui Digitado'], ['cargo', 'Comprador fictício'], ['empresa', 'Loja Exemplo'], ['email', ['rui', 'loja.exemplo.test'].join('@')]]) await X.encher(`#contato-${k}-${c.id}`, v);
        await X.clicar(`#guardar-contato-${c.id}`); },
      ler: async (X) => { const c = await contato(X, 'Rui Exemplo J9'); await X.ir('contatos'); if (!(await X.pg.locator(`[data-editar-contato="${c.id}"]`).count())) await X.clicar('#ver-arquivados'); await X.clicar(`[data-editar-contato="${c.id}"]`); const v = []; for (const k of ['nome', 'cargo', 'empresa', 'email']) v.push(await X.valor(`#contato-${k}-${c.id}`));
        return [v[0] === 'Rui Digitado' && v[1] === 'Comprador fictício' && v[2] === 'Loja Exemplo' && v[3].endsWith('loja.exemplo.test'), `as 4 caixas reabrem com ${v.slice(0, 3).join(', ')} e o e-mail fictício digitado`]; },
      errado: async (X) => { await X.ir('contatos'); const c = await contato(X, 'Rui Exemplo J9'); if (!(await X.pg.locator(`#contato-email-${c.id}`).count())) { if (!(await X.pg.locator(`[data-editar-contato="${c.id}"]`).count())) await X.clicar('#ver-arquivados'); await X.clicar(`[data-editar-contato="${c.id}"]`); } await X.encher(`#contato-email-${c.id}`, 'rui arroba loja'); return X.recusa(`#guardar-contato-${c.id}`); } },
    { id: 'contato:apagar', area: 'Contatos', nova: true,
      editar: async (X) => { await X.ir('contatos'); const c = (await X.m('contatos')).find((x) => x.nome === 'Caio Planilha J9' || x.chave === 'caio-planilha-j9'); await X.pg.click(`[data-apagar-contato="${c.id}"]`); await X.modal(); },
      ler: async (X) => { const c = await X.m('contatos'); return [!c.some((x) => x.chave === 'caio-planilha-j9'), 'o contato apagado (nunca contatado) não voltou']; } },
  );
  // ---------- Campanhas: a campanha inteira pelos campos ----------
  const camp = async (X, nome) => (await X.m('campanhas')).find((c) => c.nome === nome);
  // junção 15, passo 1: com PROSPECCAO_J14_DIAGNOSTICO=1, a troca de campanha diz o que estava no formulário (antes e
  // depois do toque no menu «Campanhas»), o que a campanha aberta tem guardado e se a pergunta do rascunho apareceu
  const fotoForm = (X) => X.pg.evaluate(() => {
    const a = document.querySelector('[data-campanha][aria-current="true"]'); const v = (s) => { const e = document.querySelector(s); return e ? e.value : null; };
    const dias = [...document.querySelectorAll('[name="passo-dias"]')].map((e) => e.value);
    return { aberta: a ? a.dataset.campanha : null, nome: v('#campanha-nome'), modelo: v('[name="modelo-do-tipo"]'), horarios: v('#reuniao-horarios'), link: v('#reuniao-link'), dias: dias.join(',') };
  }).catch(() => null);
  const abrirCamp = async (X, nome, aba = 'campanha') => {
    const DIAG_TROCA = process.env.PROSPECCAO_J14_DIAGNOSTICO === '1';
    const f0 = DIAG_TROCA ? await fotoForm(X) : null;
    await X.ir('campanhas'); let c = await camp(X, nome);
    if (!(await X.pg.locator(`[data-campanha="${c.id}"]`).count()) && (await X.pg.locator('#ver-arquivadas').count())) {
      const rotulo = ((await X.pg.locator('#ver-arquivadas').first().textContent()) || '').trim();
      await X.pg.click('#ver-arquivadas');
      if (DIAG_TROCA && await X.pg.waitForSelector('dialog[open][data-pergunta="rascunho"]', { timeout: 1500 }).then(() => true).catch(() => false)) {
        console.log(`DIAGNOSTICO-TROCA para ${nome}: em ${rotulo}, com o formulário ${JSON.stringify(f0)}, a pergunta APARECEU`);
        return c;
      }
      await X.pronto();
    }
    const f1 = DIAG_TROCA ? await fotoForm(X) : null;
    if (DIAG_TROCA && f1 && f1.aberta && f1.aberta !== c.id) {
      const g = (await X.m('campanhas')).find((x) => x.id === f1.aberta) || {};
      await X.pg.click(`[data-campanha="${c.id}"]`);
      const perguntou = await X.pg.waitForSelector('dialog[open][data-pergunta="rascunho"]', { timeout: 1500 }).then(() => true).catch(() => false);
      console.log(`DIAGNOSTICO-TROCA para ${nome}: aberta antes ${g.nome} (guardado: nome ${g.nome}); formulário antes do menu ${JSON.stringify(f0)}; depois do menu ${JSON.stringify(f1)}; a pergunta ${perguntou ? 'APARECEU' : 'NÃO apareceu'}`);
      if (perguntou) return c;
      await X.pronto();
    } else await X.clicar(`[data-campanha="${c.id}"]`);
    await X.clicar(`[data-aba="${aba}"]`); return c;
  };
  const NOTA = 'Olá {nome}, MARCADOR-J9-NOTA.';
  C.push(
    { id: 'campanha:criar', area: 'Campanhas', conta: 13,
      editar: async (X) => {
        let etapa = 'abrir';
        try {
        await X.ir('campanhas'); await X.clicar('#nova-campanha');
        etapa = 'nome'; await X.encher('#campanha-nome', 'Vitrines J9');
        for (const [k, v] of [['objetivo', 'marcar uma conversa de 20 minutos'], ['quem', 'consultora fictícia de vitrines'], ['tom', 'próximo e curto'], ['regras', 'não falar de preço']]) await X.encher(`#briefing-${k}`, v);
        etapa = 'nota'; await X.pg.locator('[name="passo-nota"]').first().fill(NOTA);
        etapa = 'acrescentar'; await X.pg.click('#acrescentar-passo'); await X.pg.waitForTimeout(120);
        const n = await X.pg.locator('select[name="passo-tipo"]').count();
        etapa = `tipo (${n} passos)`; await X.pg.locator('select[name="passo-tipo"]').nth(n - 1).selectOption('mensagem'); await X.pg.waitForTimeout(120);
        etapa = 'dias'; await X.pg.locator('[name="passo-dias"]').nth(n - 1).fill('4');
        etapa = 'escrita'; await X.pg.locator('select[name="passo-escrita"]').last().selectOption('texto'); await X.pg.waitForTimeout(120);
        etapa = 'texto'; await X.pg.locator('[name="passo-conteudo"]').last().fill('Obrigada por aceitar, {nome}.');
        etapa = 'sem-aceite'; await X.encher('#sem-aceite-escolha', 'sair'); await X.encher('#sem-aceite-dias', '10');
        etapa = 'criar'; await X.clicar('#criar-campanha');
        } catch (e) { throw new Error(`${etapa}: ${String(e.message).split('\n')[0]}`); }
        if (!(await camp(X, 'Vitrines J9'))) throw new Error(await X.recado());
      },
      ler: async (X) => { await abrirCamp(X, 'Vitrines J9'); const v = { nome: await X.valor('#campanha-nome'), obj: await X.valor('#briefing-objetivo'), quem: await X.valor('#briefing-quem'), tom: await X.valor('#briefing-tom'), reg: await X.valor('#briefing-regras'),
        nota: await X.pg.locator('[name="passo-nota"]').first().inputValue(), dias: await X.pg.locator('[name="passo-dias"]').last().inputValue(), escrita: await X.pg.locator('[name="passo-escrita"]').last().inputValue(),
        texto: await X.pg.locator('[name="passo-conteudo"]').last().inputValue(), sa: await X.valor('#sem-aceite-escolha'), sad: await X.valor('#sem-aceite-dias') };
        return [v.nome === 'Vitrines J9' && v.obj.startsWith('marcar') && v.quem.startsWith('consultora') && v.tom === 'próximo e curto' && v.reg === 'não falar de preço' && v.nota === NOTA && v.dias === '4' && v.escrita === 'texto' && v.texto.startsWith('Obrigada') && v.sa === 'sair' && v.sad === '10', JSON.stringify(v)]; },
      errado: async (X) => {
        await abrirCamp(X, 'Vitrines J9');
        await X.encher('#campanha-nome', 'Nome que não deve ficar'); await X.pg.locator('[name="passo-dias"]').last().fill('-2');
        const [ok, d] = await X.recusa('#guardar-campanha');
        const nome = (await camp(X, 'Vitrines J9')) ? 'Vitrines J9' : 'MUDOU';
        return [ok && nome === 'Vitrines J9', `espera -2 com o nome trocado no mesmo Guardar: ${d}; o nome continua ${nome} (tudo ou nada)`];
      } },
    { id: 'campanha:passo-ia-escreve-nota', area: 'Campanhas',
      editar: async (X) => { await abrirCamp(X, 'Vitrines J9'); await X.pg.locator('[name="passo-nota-ia"]').first().setChecked(true); await X.clicar('#guardar-campanha'); await abrirCamp(X, 'Vitrines J9'); await X.pg.locator('[name="passo-nota-ia"]').first().setChecked(false); await X.clicar('#guardar-campanha'); },
      ler: async (X) => { await abrirCamp(X, 'Vitrines J9'); const v = await X.pg.locator('[name="passo-nota-ia"]').first().isChecked(); return [v === false, 'a caixa reabre como foi guardada por último (desmarcada, para a nota fixa sair na fila)']; } },
    { id: 'campanha:acoes-por-tipo', area: 'Campanhas', conta: 4,
      editar: async (X) => { await abrirCamp(X, 'Vitrines J9');
        await X.pg.selectOption('select[name="acao-do-tipo"][data-tipo="recusa"]', 'agradecer e encerrar');
        await X.pg.selectOption('select[name="acao-do-tipo"][data-tipo="adiamento"]', 'esperar e retomar em data');
        await X.pg.selectOption('select[name="acao-do-tipo"][data-tipo="abertura"]', 'responder com modelo'); await X.pg.waitForTimeout(80);
        await X.pg.locator('[name="modelo-do-tipo"]').first().fill('Obrigada pelo retorno.');
        await X.clicar('#guardar-campanha'); },
      ler: async (X) => { const c = await camp(X, 'Vitrines J9'); const a = c.acoes_por_tipo; const ac = (t) => (typeof a[t] === 'string' ? a[t] : (a[t] || {}).acao); return [ac('recusa') === 'agradecer e encerrar' && ac('adiamento') === 'esperar e retomar em data' && ac('abertura') === 'responder com modelo' && JSON.stringify(a).includes('Obrigada pelo retorno.'), JSON.stringify(a).slice(0, 160)]; },
      errado: async (X) => { await abrirCamp(X, 'Vitrines J9'); await X.pg.locator('[name="modelo-do-tipo"]').first().fill(''); return X.recusa('#guardar-campanha'); } },
    { id: 'campanha:reuniao-horarios', area: 'Campanhas', conta: 2,
      editar: async (X) => { await abrirCamp(X, 'Vitrines J9'); await X.pg.selectOption('#reuniao-forma', 'horarios'); await X.pg.waitForTimeout(80); await X.encher('#reuniao-horarios', 'terças das 9h às 10h'); await X.clicar('#guardar-campanha'); },
      ler: async (X) => { await abrirCamp(X, 'Vitrines J9'); const f = await X.valor('#reuniao-forma'); const t = await X.valor('#reuniao-horarios'); return [f === 'horarios' && t === 'terças das 9h às 10h', `reabre ${f}, ${t}`]; },
      errado: async (X) => { await abrirCamp(X, 'Vitrines J9'); await X.encher('#reuniao-horarios', ''); return X.recusa('#guardar-campanha'); } },
    { id: 'campanha:sem-objetivo-e-ligar', area: 'Campanhas', nota: 'o botão Ligar diz o que falta',
      editar: async (X) => { await X.ir('campanhas'); await X.clicar('#nova-campanha'); await X.encher('#campanha-nome', 'Sem objetivo J9'); await X.clicar('#criar-campanha'); },
      ler: async (X) => { return [!!(await camp(X, 'Sem objetivo J9')), 'a campanha só com o nome reabre, desligada']; },
      errado: async (X) => { await abrirCamp(X, 'Sem objetivo J9'); const [ok, d] = await X.recusa('#ligar-campanha'); const c = await camp(X, 'Sem objetivo J9'); return [ok && !c.ligada && /objetivo/.test(d), `Ligar com o objetivo faltando: ${d}; continua desligada`]; } },
    { id: 'campanha:reuniao-link', area: 'Campanhas',
      editar: async (X) => { await abrirCamp(X, 'Sem objetivo J9'); await X.pg.selectOption('#reuniao-forma', 'link'); await X.pg.waitForTimeout(80); await X.encher('#reuniao-link', 'https://agenda.exemplo.test/rita'); await X.clicar('#guardar-campanha'); },
      ler: async (X) => { await abrirCamp(X, 'Sem objetivo J9'); const t = await X.valor('#reuniao-link'); return [t === 'https://agenda.exemplo.test/rita', `reabre ${t}`]; },
      errado: async (X) => { await abrirCamp(X, 'Sem objetivo J9'); await X.encher('#reuniao-link', ''); return X.recusa('#guardar-campanha'); } },
    { id: 'campanha:ordem-dos-passos', area: 'Campanhas', nova: true,
      editar: async (X) => { await abrirCamp(X, 'Sem objetivo J9'); await X.pg.click('[data-descer-passo="1"]'); await X.pronto(); await X.clicar('#guardar-campanha'); },
      ler: async (X) => { const c = await camp(X, 'Sem objetivo J9'); return [c.passos[0].tipo === 'convite' && c.passos[1].tipo === 'visitar', `passos: ${c.passos.map((p) => p.tipo).join(', ')}`]; } },
    { id: 'campanha:duplicar', area: 'Campanhas', nova: true,
      editar: async (X) => { await abrirCamp(X, 'Vitrines J9'); await X.clicar('#duplicar-campanha'); },
      ler: async (X) => { const c = await camp(X, 'Vitrines J9 (cópia)'); return [!!c && !c.ligada && c.briefing.objetivo.startsWith('marcar'), 'a cópia reabre desligada, com o briefing']; } },
    { id: 'campanha:apagar', area: 'Campanhas', nova: true,
      editar: async (X) => { await abrirCamp(X, 'Vitrines J9'); await X.clicar('#duplicar-campanha'); const c = await camp(X, 'Vitrines J9 (cópia 2)'); await X.ir('campanhas'); await X.clicar(`[data-campanha="${c.id}"]`); await X.pg.click('#apagar-campanha'); await X.modal(); },
      ler: async (X) => { const n = (await X.m('campanhas')).filter((x) => x.nome.startsWith('Vitrines J9 (cópia')).length; return [n === 1, `${n} cópia depois de apagar uma`]; } },
    { id: 'campanha:automatica', area: 'Campanhas', conta: 3,
      editar: async (X) => { await X.ir('campanhas'); await X.clicar('#nova-campanha'); await X.encher('#auto-descricao', 'apresentar um serviço fictício de vitrines'); await X.encher('#auto-publico', 'donos de lojas de 5 a 20 pessoas'); await X.encher('#auto-regiao', 'uma cidade de exemplo'); await X.clicar('#criar-automatica'); },
      ler: async (X) => { const c = (await X.m('campanhas')).find((x) => x.nome.includes('MARCADOR-TELA-AUTO')); return [!!c && !c.ligada, 'a campanha proposta reabre, desligada']; },
      errado: async (X) => { await X.ir('campanhas'); await X.clicar('#nova-campanha'); await X.encher('#auto-descricao', ''); return X.recusa('#criar-automatica'); } },
    { id: 'campanha:tirar-passo-1', area: 'Campanhas', nova: true,
      editar: async (X) => { const c = (await X.m('campanhas')).find((x) => x.nome.includes('MARCADOR-TELA-AUTO')); await abrirCamp(X, c.nome); await X.pg.click('[data-tirar-passo="1"]'); await X.pronto(); await X.clicar('#guardar-campanha'); },
      ler: async (X) => { const c = (await X.m('campanhas')).find((x) => x.nome.includes('MARCADOR-TELA-AUTO')); return [c.passos.length === 3 && c.passos[0].tipo === 'convite', `passos: ${c.passos.map((p) => p.tipo).join(', ')}`]; } },
    { id: 'campanha:agenda-regra', area: 'Campanhas › agenda da campanha', conta: 6, nota: 'Voltar à regra geral conferido no instante; depois a regra própria foi posta de novo',
      editar: async (X) => { await abrirCamp(X, 'Vitrines J9');
        const pr = async () => { await X.encher('#regra-camp-dia-sex', true); for (const [k, v] of [['inicio', '14:00'], ['fim', '16:00'], ['duracao', '30'], ['dias-a-frente', '5'], ['antecedencia', '2']]) await X.encher(`#regra-camp-${k}`, v); await X.clicar('#guardar-regra-campanha'); };
        await pr(); await X.clicar('#voltar-regra-geral'); if (!(await X.pg.locator('#regra-campanha-hoje').textContent()).includes('regra geral')) throw new Error('não voltou à geral'); await pr(); },
      ler: async (X) => { await abrirCamp(X, 'Vitrines J9'); const v = []; for (const k of ['inicio', 'fim', 'duracao', 'dias-a-frente', 'antecedencia']) v.push(await X.valor(`#regra-camp-${k}`)); const s = await X.valor('#regra-camp-dia-sex'); return [v.join(',') === '14:00,16:00,30,5,2' && s === true, `reabre ${v.join(', ')}, sexta ${s}`]; },
      errado: async (X) => { await abrirCamp(X, 'Vitrines J9'); await X.encher('#regra-camp-fim', '13:00'); return X.recusa('#guardar-regra-campanha'); } },
    { id: 'campanha:compromisso', area: 'Campanhas › agenda da campanha', conta: 3,
      editar: async (X) => { await abrirCamp(X, 'Vitrines J9'); await X.encher('#compromisso-titulo', 'Conversa fictícia: {campanha}'); await X.encher('#compromisso-texto', 'Com {nome}, pela campanha {campanha}.'); await X.encher('#compromisso-duracao', '30'); await X.clicar('#guardar-compromisso'); },
      ler: async (X) => { await abrirCamp(X, 'Vitrines J9'); const v = [await X.valor('#compromisso-titulo'), await X.valor('#compromisso-texto'), await X.valor('#compromisso-duracao')]; return [v[0] === 'Conversa fictícia: {campanha}' && v[1].startsWith('Com {nome}') && v[2] === '30', `reabre ${v.join(' | ')}`]; },
      errado: async (X) => { await abrirCamp(X, 'Vitrines J9'); await X.encher('#compromisso-duracao', '5'); return X.recusa('#guardar-compromisso'); } },
    { id: 'campanha:anexos', area: 'Campanhas › anexos', conta: 3, nova: false,
      editar: async (X) => { await abrirCamp(X, 'Vitrines J9');
        for (const n of ['folheto-ficticio-j9.pdf', 'tirar-ficticio-j9.pdf']) { await X.pg.setInputFiles('#anexo-arquivo', { name: n, mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 fictício') }); await X.pronto(); await abrirCamp(X, 'Vitrines J9'); }
        await X.pg.locator('[name="passo-anexo"]').last().selectOption('folheto-ficticio-j9.pdf'); await X.clicar('#guardar-campanha');
        await abrirCamp(X, 'Vitrines J9'); await X.pg.click('[data-tirar-anexo="tirar-ficticio-j9.pdf"]'); await X.modal(); },
      ler: async (X) => { const a = await X.m('anexos'); const c = await camp(X, 'Vitrines J9'); return [a.some((x) => x.nome === 'folheto-ficticio-j9.pdf') && !a.some((x) => x.nome === 'tirar-ficticio-j9.pdf') && c.passos[c.passos.length - 1].anexo === 'folheto-ficticio-j9.pdf', 'o arquivo disponível reabre na lista e no passo; o tirado (novo) não voltou']; } },
    { id: 'campanha:pessoas', area: 'Campanhas › pessoas',
      editar: async (X) => { await abrirCamp(X, 'Vitrines J9', 'pessoas'); await X.encher('#colar-na-campanha', [url('Lia Fictícia J9'), url('Rui Exemplo J9')].join('\n')); await X.clicar('#por-na-campanha'); },
      ler: async (X) => { const c = await camp(X, 'Vitrines J9'); const mm = await X.m('campanha.membros', { id: c.id }); return [mm.length >= 2, `${mm.length} pessoas na campanha`]; } },
    { id: 'contatos:importar-campanha', area: 'Contatos',
      editar: async (X) => { const c = await camp(X, 'Sem objetivo J9'); await X.ir('contatos'); await X.encher('#colar-contatos', 'https://www.linkedin-de-mentira.test/in/pessoa-importada-j9'); await X.pg.selectOption('#importar-campanha', String(c.id)); await X.clicar('#importar'); },
      ler: async (X) => { const c = await camp(X, 'Sem objetivo J9'); const k = (await X.m('contatos')).find((x) => x.chave === 'pessoa-importada-j9'); const mm = await X.m('campanha.membros', { id: c.id }); return [!!k && mm.some((x) => x.contato === k.id), 'quem foi importado com a campanha escolhida está nela']; } },
    { id: 'campanha:ligar', area: 'Campanhas',
      editar: async (X) => { await abrirCamp(X, 'Vitrines J9'); await X.pg.click('#ligar-campanha'); await X.modal(); },
      ler: async (X) => { const c = await camp(X, 'Vitrines J9'); return [c.ligada || !!c.arquivada_em, c.arquivada_em ? 'ligada até ser arquivada no fim' : 'reabre ligada']; } },
  );
  // ---------- a fila com o LinkedIn de mentira: o texto do item, a troca de tipo e a data, a mensagem avulsa, a regra aprendida ----------
  let acaoLia = null;
  C.push(
    { id: 'fila:editar-texto', area: 'Fila do dia',
      editar: async (X) => {
        await X.secao('acesso'); if (await X.pg.locator('#ligar-acesso').count()) await X.clicar('#ligar-acesso');
        const montar = async () => { await X.ir('fila'); if (await X.pg.locator('#montar-fila').count()) await X.clicar('#montar-fila'); else await X.m('fila.montar'); await X.ir('fila'); };
        await montar();
        await X.m('ensaio.rotina', { nome: 'enviar', vezes: 8, passo_minutos: 10 });
        await montar();
        const f = await X.m('fila'); const it = f.itens.find((x) => x.tipo === 'convite' && String(x.texto || '').includes('MARCADOR-J9-NOTA'));
        if (!it) throw new Error(`nenhum convite com a nota na fila: ${f.itens.map((x) => x.tipo).join(', ')}`);
        acaoLia = it.acao;
        await X.clicar(`[data-editar-item="${it.acao}"]`); await X.pg.locator(`li:has([data-guardar-texto="${it.acao}"]) textarea`).fill('Olá, nota editada MARCADOR-J9-EDITADA.'); await X.clicar(`[data-guardar-texto="${it.acao}"]`);
        await X.ir('fila'); await X.clicar('#ok-fila'); await X.m('ensaio.rotina', { nome: 'enviar', vezes: 8, passo_minutos: 10 });
      },
      ler: async (X) => { const env = JSON.stringify(await ctlG('/enviados')); return [env.includes('MARCADOR-J9-EDITADA'), 'o convite que saiu no LinkedIn de mentira levou o texto editado']; } },
    { id: 'fila:trocar-tipo-e-data', area: 'Fila do dia', conta: 2,
      editar: async (X) => {
        await ctlM('/aceitar', { pessoa: ids['Lia Fictícia J9'] }); await ctlM('/responder', { pessoa: ids['Lia Fictícia J9'], texto: 'Agora não posso, falamos depois. MARCADOR-J9-LIA' });
        await X.m('ensaio.rotina', { nome: 'ler-respostas', vezes: 10, passo_minutos: 10 });
        await X.ir('fila');
        await X.pg.locator('#fila-itens > li[data-resposta] select[name="trocar-tipo"]').first().selectOption('adiamento'); await X.pg.waitForTimeout(200);
        await X.pg.locator('#fila-itens > li[data-resposta] input[name="retomar-em"]').first().fill('2026-12-10'); await X.pg.waitForTimeout(100);
        await X.clicar('#fila-itens > li[data-resposta] [data-trocar]');
        const d = (await X.m('fila')).itens.find((x) => x.tipo === 'classificada') || {};
        if (d.retomar_em !== '2026-12-10') throw new Error(`depois de trocar, a data ficou ${d.retomar_em}`);
      },
      ler: async (X) => { const d = (await X.m('fila')).itens.find((x) => x.tipo === 'classificada') || {}; return [d.tipo_resposta === 'adiamento' && d.retomar_em === '2026-12-10', `reabre ${d.tipo_resposta} em ${d.retomar_em}`]; } },
    { id: 'fila:mensagem-avulsa', area: 'Fila do dia', nova: true, conta: 2, nota: 'o texto da mensagem avulsa (novo Editar o texto) e o ok dela',
      editar: async (X) => {
        await ctlM('/responder', { pessoa: ids['Teo Avulso J9'], texto: 'Oi, vi seu perfil. MARCADOR-J9-TEO' });
        await X.m('ensaio.rotina', { nome: 'ler-respostas', vezes: 10, passo_minutos: 10 });
        await X.ir('fila'); await X.clicar('[data-aba-fila="avulsas"]');
        const b = X.pg.locator('[data-editar-avulsa]').first(); const acao = await b.getAttribute('data-editar-avulsa');
        await b.click(); await X.pg.locator(`li:has([data-guardar-texto="${acao}"]) textarea`).fill('Obrigado pelo contato. MARCADOR-J9-AVULSA'); await X.clicar(`[data-guardar-texto="${acao}"]`);
      },
      // reaberto: o texto editado está na mensagem avulsa, e o «ok» dela é dado pelos próprios controles
      ler: async (X) => { const f = await X.m('fila'); const a = (f.avulsas || []).find((x) => String(x.texto).includes('MARCADOR-J9-AVULSA')); if (!a) return [false, 'o texto editado não reabriu']; await X.ir('fila'); await X.clicar('[data-aba-fila="avulsas"]'); await X.clicar(`[data-ok-avulsa="${a.acao}"]`); const r = await X.recado(); return [r.includes('Ok dado à mensagem'), `o texto editado reabre; o ok: ${r}`]; } },
    { id: 'regra-aprendida:aprovar', area: 'Regras › aprendidas', nota: 'a regra nova de envio espera o Aprovar da pessoa; indicar onde está (o valor errado) é recusado pelo teste',
      editar: async (X) => { await X.m('ensaio.regras', { regras: { 'perfil.convidar': { regra: 'button[aria-label=Conectar-j9]' } } }); await X.secao('aprendidas'); await X.clicar('[data-aprovar-regra="perfil.convidar"]'); },
      ler: async (X) => { const n = (await X.m('aprendidas')).lista.find((x) => x.campo === 'perfil.convidar'); return [!!(n && n.em_uso && n.em_uso.regra === 'button[aria-label=Conectar-j9]' && !n.esperando), `em uso: ${n && n.em_uso ? n.em_uso.regra : 'nenhuma'}`]; },
      // ordem prospeccao-erros-e-modelo-da-ia@1: a pendência só fica com ação esperando; a cena põe a ação parada de Teo, que o
      // bloco nunca arquiva nem tira de campanha (Rui já está arquivado quando o valor errado é testado)
      errado: async (X) => { await X.m('ensaio.campo_nao_achado', { campo: 'perfil.nome', alvo: url('Teo Avulso J9') }); await X.secao('aprendidas'); await X.encher('#indicar-perfil-nome', 'nada[que=exista]'); return X.recusa('[data-indicar="perfil.nome"]'); } },
  );
  // ---------- a taxa de erro medida pela tela e o envio direto ----------
  C.push(
    { id: 'taxa:medir-julgar-gravar', area: 'Regras › seguranca', nova: true,
      editar: async (X) => {
        await X.secao('seguranca'); await X.pg.click('#taxa-medir');
        await X.pg.waitForSelector('[data-medicao]', { timeout: 30000 }); await X.pronto();
        for (const id of ['T07', 'T08', 'T09', 'T10', 'T16']) { if (await X.pg.locator(`#julgar-${id}-sim`).count()) await X.clicar(`#julgar-${id}-${id === 'T09' ? 'nao' : 'sim'}`); }
        await X.clicar('#taxa-gravar');
      },
      ler: async (X) => { await X.secao('seguranca'); const t = (await X.pg.locator('[data-taxa-situacao]').textContent()) || ''; return [t.includes('2 erros em 16 casos') && t.includes('Dentro do seu número de erro'), `${t}`]; },
      errado: async (X) => { await X.secao('seguranca'); await X.pg.click('#taxa-medir'); await X.pg.waitForSelector('[data-medicao]', { timeout: 30000 }); await X.pronto(); const r = await X.recusa('#taxa-gravar'); await X.clicar('#taxa-descartar'); return r; } },
    { id: 'campanha:envio-direto', area: 'Campanhas',
      editar: async (X) => { await abrirCamp(X, 'Vitrines J9'); await X.pg.click('#ligar-direto'); await X.modal(); if (!(await X.recado()).includes('Envio direto ligado')) throw new Error(await X.recado()); },
      ler: async (X) => { const c = await camp(X, 'Vitrines J9'); return [c.modo === 'direto' || !!c.arquivada_em, c.arquivada_em ? 'direto até ser arquivada' : `modo ${c.modo}`]; } },
    { id: 'pessoas:caixa', area: 'Campanhas › pessoas', nota: 'Como a pessoa volta não aparece: a escolha do sistema em vigor (trocada acima) retoma sempre, sem perguntar',
      editar: async (X) => { await abrirCamp(X, 'Vitrines J9', 'pessoas'); const r = await contato(X, 'Rui Exemplo J9'); await X.pg.click(`[data-selecionar="${r.id}"]`); await X.pronto(); await X.pg.click((await X.pg.locator('#tirar-selecionados:not([disabled])').count()) ? '#tirar-selecionados' : '#por-de-volta'); await X.pronto(); if (await X.pg.locator('dialog[open]').count()) await X.clicar('#modal-confirmar'); },
      ler: async (X) => { const c = await camp(X, 'Vitrines J9'); const r = await contato(X, 'Rui Exemplo J9'); const m = (await X.m('campanha.membros', { id: c.id })).find((x) => x.contato === r.id); return [m && !m.dentro, `Rui: ${m && m.estado}, fora da campanha`]; } },
    // junção 10, passo 2: a pasta onde a planilha exportada é gravada (a escolhida fica guardada para a próxima vez)
    { id: 'registro:pasta-exportar', area: 'Registro', nova: true,
      editar: async (X) => { const d = path.join(tmp, 'exportar-j9'); fs.mkdirSync(d, { recursive: true }); await X.ir('registro'); await X.encher('#pasta-exportar', d); await X.clicar('#exportar'); if (!(await X.recado()).startsWith('Planilha gravada em')) throw new Error(await X.recado()); },
      ler: async (X) => { await X.ir('registro'); const v = await X.valor('#pasta-exportar'); return [v === path.join(tmp, 'exportar-j9'), 'a caixa reabre com a pasta escolhida']; },
      errado: async (X) => { await X.ir('registro'); await X.encher('#pasta-exportar', path.join(tmp, 'pasta-que-nao-existe-j9')); const [ok, d] = await X.recusa('#exportar'); await X.ir('registro'); const v = await X.valor('#pasta-exportar'); return [ok && v === path.join(tmp, 'exportar-j9'), `${d}; a pasta guardada continua a escolhida`]; } },
    { id: 'registro:quantos', area: 'Registro', nova: true,
      editar: async (X) => { await X.ir('registro'); await X.encher('#registro-quantos', '500'); await X.clicar('#guardar-registro-quantos'); },
      ler: async (X) => { await X.ir('registro'); const v = await X.valor('#registro-quantos'); return [v === '500', `reabre ${v}`]; } },
    { id: 'contato:arquivar', area: 'Contatos', nova: true, tarde: true,
      editar: async (X) => { await X.ir('contatos'); const c = await contato(X, 'Rui Exemplo J9'); await X.pg.click(`[data-arquivar="${c.id}"]`); await X.modal(); },
      ler: async (X) => { const c = await contato(X, 'Rui Exemplo J9'); return [!!c.arquivado_em, 'reabre arquivado (Mostrar os arquivados)']; } },
    { id: 'campanha:arquivar', area: 'Campanhas', nova: true, tarde: true,
      editar: async (X) => { await abrirCamp(X, 'Vitrines J9'); await X.pg.click('#arquivar-campanha'); await X.modal(); },
      ler: async (X) => { const c = await camp(X, 'Vitrines J9'); return [!!c.arquivada_em && !c.ligada, 'reabre arquivada e desligada']; } },
  );

  // ---------- C72-10: cada campo desta lista, mudado por comando, e a tela mostrando o valor ----------
  // (ordem prospeccao-juncao-15@2, passo 2). O denominador é a própria lista do bloco (a tabela de cada campo que a pessoa
  // preenche na tela, como no C09-02). Cada campo: (a) tirado da lista, com o motivo dito na cena do caso; (b) com
  // comando: o programa de comando (outro processo, sobre a mesma pasta de dados) põe o valor de ensaio do bloco, e a
  // leitura do bloco depois de reabrir confere que a tela mostra o valor; (c) sem comando: fica contado como falta.
  // `prep`: o que precisa existir antes e só a pessoa faz na tela (feito pela tela, pela edição do bloco).
  const FORA_C7210 = {
    'nunca:tirar': 'D52: tirar alguém da lista de quem nunca contatar',
    'erro-maximo:erro-maximo': 'D52: mudar o número de erro',
    'escolha:P38': 'C72-11: as escolhas do sistema', 'escolha:P39': 'C72-11: as escolhas do sistema', 'escolha:P41': 'C72-11: as escolhas do sistema',
    'escolha:P42': 'C72-11: as escolhas do sistema', 'escolha:P43': 'C72-11: as escolhas do sistema', 'escolha:P44': 'C72-11: as escolhas do sistema',
    'escolha:sumido': 'C72-11: a escolha do convite sumido',
    'teste:endereco': 'C72-11: indicar o contato de teste', 'teste:lista': 'C72-11: indicar o contato de teste', 'teste:campanha': 'C72-11: criar a campanha de teste',
    'agenda:link': 'C72-11: ligar a agenda', 'agenda:publicada': 'C72-11: ligar a agenda', 'agenda:comando': 'C72-11: ligar a agenda', 'agenda:api-colar': 'C72-11: ligar a agenda',
    'agenda:convite-chave': 'C72-11: a chave do convite de agenda',
    'ia:comando': 'D91: a IA', 'ia:desligar-e-usar': 'D91: a IA',
    'acesso:chave': 'C72-11: o acesso ao LinkedIn',
    'rotinas:montar-fila': 'C72-11: ligar as rotinas', 'rotinas:ler-respostas': 'C72-11: ligar as rotinas', 'rotinas:enviar': 'C72-11: ligar as rotinas',
    'campanha:envio-direto': 'D52: ligar o envio direto',
    'regra-aprendida:aprovar': 'C86-02: aprovar regra nova',
    // junção 16 (nono acréscimo (aq); C72-10 da versão 18): os dois que a cena passou a listar entre os tirados
    'taxa:medir-julgar-gravar': 'nota à D89 (a): medir a taxa de erro (ato da pessoa, na tela)',
    'campanha:ligar': 'D55: ligar a campanha',
  };
  // os campos que ficam sem comando por um motivo que a cena não lista (contam como falta); desde a versão 18, nenhum
  const SEM_C7210 = {};
  const PASSOS_V = [{ tipo: 'visitar', dias: 0 }, { tipo: 'convite', dias: 0, nota: NOTA }, { tipo: 'mensagem', dias: 4, texto: 'Obrigada por aceitar, {nome}.' }];
  const DIAS_J9 = '["seg","ter","qua","qui","sex","sab"]';
  const POR_COMANDO_C7210 = {
    'contatos:colar': (k) => k('contatos', 'colar', '--texto', ['Lia Fictícia J9', 'Rui Exemplo J9', 'Teo Avulso J9', 'Bia Solta J9'].map(url).join('\n')),
    'contatos:planilha': (k, d) => { const f = path.join(d, 'contatos-c7210.csv'); fs.writeFileSync(f, 'nome,perfil\nCaio Planilha J9,https://www.linkedin-de-mentira.test/in/caio-planilha-j9\nsem endereço,nada aqui\n'); k('contatos', 'importar-planilha', '--arquivo', f); },
    'nunca:por': (k) => { for (const e of ['https://www.linkedin.com/in/pessoa-ficticia-nunca-j9', 'https://www.linkedin.com/in/pessoa-ficticia-tirar-j9']) k('nunca-contatar', 'incluir', '--perfil', e); },
    'limite-convites:limite-convites': (k) => k('config', 'definir', '--campo', 'limite-convites', '--valor', '17'),
    'limite-mensagens:limite-mensagens': (k) => k('config', 'definir', '--campo', 'limite-mensagens', '--valor', '25'),
    'limite-visitas:limite-visitas': (k) => k('config', 'definir', '--campo', 'limite-visitas', '--valor', '33'),
    'horario:inicio-e-fim': (k) => k('config', 'definir', '--campo', 'horario', '--valor', '08:30 17:15'),
    'horario:dias': (k) => k('config', 'definir', '--campo', 'horario-dias', '--valor', 'seg,ter,qua,qui,sex,sab'),
    'pausa:pausa-minutos': (k) => k('config', 'definir', '--campo', 'pausa-minutos', '--valor', '1,5'),
    'periodo-volta': (k) => k('config', 'definir', '--campo', 'periodo-volta', '--valor', '2 dia'),
    'nunca-contatar:chave': (k) => k('itens', 'desligar', '--item', 'nunca-contatar'),
    'limite-trocas:limite-trocas': (k) => k('config', 'definir', '--campo', 'limite-trocas', '--valor', '2'),
    'assuntos-humano:assuntos-humano': (k) => k('config', 'definir', '--campo', 'assuntos-humano', '--valor', 'preço; contrato'),
    'sugestao-fora:chave': (k) => k('itens', 'ligar', '--item', 'sugestao-fora'),
    'adiamento-dias:adiamento-dias': (k) => k('config', 'definir', '--campo', 'adiamento-dias', '--valor', '10'),
    'tipo-conta:tipo-conta': (k) => k('config', 'definir', '--campo', 'tipo-conta', '--valor', 'premium'),
    'primeira-mensagem:primeira-mensagem': (k) => k('config', 'definir', '--campo', 'primeira-mensagem', '--valor', 'bolha'),
    ...Object.fromEntries(['gratis', 'gratis-sales-navigator', 'premium', 'premium-sales-navigator'].map((t) => [`limite-por-tipo:${t}`,
      (k) => { for (const [c, v] of [['limite-convites', '4'], ['limite-mensagens', '9'], ['limite-visitas', '11']]) k('config', 'definir', '--campo', `${c}@${t}`, '--valor', v); }])),
    'sobre-voce': (k) => k('sobre', 'definir', '--texto', 'Sou Rita Exemplo, consultora fictícia de vendas para lojas pequenas.'),
    'regra:nova': (k) => { k('regras', 'criar', '--texto', 'nunca prometa prazo de entrga'); k('regras', 'criar', '--texto', 'Regra para apagar'); },
    'regra:editar': (k, d, lista) => k('regras', 'editar', '--id', String(lista('regras', 'listar').find((g) => g.texto.startsWith('nunca prometa')).id), '--texto', 'Nunca prometa prazo de entrega.'),
    'regra:ligar-desligar': (k, d, lista) => k('itens', 'desligar', '--item', `regra:${lista('regras', 'listar').find((g) => g.texto === 'Regra para apagar').id}`),
    'regra:apagar': (k, d, lista) => k('regras', 'apagar', '--id', String(lista('regras', 'listar').find((g) => g.texto === 'Regra para apagar').id)),
    'teste:tirar': { prep: ['teste:lista'], cmd: (k) => k('teste', 'tirar') },
    'agenda:desligar-ligar': { prep: ['agenda:publicada'], cmd: (k, d, lista) => k('agenda', 'chave', '--id', String(lista('agenda', 'listar').find((a) => a.forma === 'publicada').id), '--ligada', 'nao') },
    'agenda:apagar': { prep: ['agenda:link'], cmd: (k, d, lista) => k('agenda', 'apagar', '--id', String(lista('agenda', 'listar').find((a) => a.link === 'https://agenda.exemplo.test/rita-um').id)) },
    ...Object.fromEntries(['inicio', 'fim', 'duracao', 'dias-a-frente', 'antecedencia', 'dias'].map((x) => [`agenda:regra-${x}`,
      (k) => k('agenda', 'regra', '--regra', `{"dias":${DIAS_J9},"inicio":"10:00","fim":"12:00","duracao_minutos":40,"dias_a_frente":3,"antecedencia_horas":24}`)])),
    'agenda:prazo-guardado': (k) => k('agenda', 'prazo-guardado', '--horas', '5'),
    'rotinas:intervalo': (k) => k('config', 'definir', '--campo', 'rotinas-intervalo', '--valor', '60'),
    'campanha:criar': (k) => {
      k('campanhas', 'criar', '--nome', 'Vitrines J9', '--passos', JSON.stringify(PASSOS_V));
      for (const [c, v] of [['objetivo', 'marcar uma conversa de 20 minutos'], ['quem', 'consultora fictícia de vitrines'], ['tom', 'próximo e curto'], ['regras', 'não falar de preço'], ['sem_aceite', '{"escolha":"sair","dias":10}']]) k('campanhas', 'editar', '--campanha', 'Vitrines J9', '--campo', c, '--valor', v);
    },
    'campanha:passo-ia-escreve-nota': (k) => { for (const ia of [true, false]) k('campanhas', 'editar', '--campanha', 'Vitrines J9', '--campo', 'passos', '--valor', JSON.stringify(PASSOS_V.map((p) => (p.tipo === 'convite' ? { ...p, nota_ia: ia } : p)))); },
    'campanha:acoes-por-tipo': (k) => k('campanhas', 'editar', '--campanha', 'Vitrines J9', '--campo', 'acoes_por_tipo', '--valor', JSON.stringify({ recusa: { acao: 'agradecer e encerrar' }, adiamento: { acao: 'esperar e retomar em data' }, abertura: { acao: 'responder com modelo', modelo: 'Obrigada pelo retorno.' } })),
    'campanha:reuniao-horarios': (k) => k('campanhas', 'editar', '--campanha', 'Vitrines J9', '--campo', 'reuniao', '--valor', JSON.stringify({ forma: 'horarios', horarios: 'terças das 9h às 10h' })),
    'campanha:sem-objetivo-e-ligar': (k) => k('campanhas', 'criar', '--nome', 'Sem objetivo J9', '--passos', JSON.stringify([{ tipo: 'visitar', dias: 0 }, { tipo: 'convite', dias: 0 }])),
    'campanha:reuniao-link': (k) => k('campanhas', 'editar', '--campanha', 'Sem objetivo J9', '--campo', 'reuniao', '--valor', JSON.stringify({ forma: 'link', link: 'https://agenda.exemplo.test/rita' })),
    'campanha:ordem-dos-passos': (k) => k('campanhas', 'editar', '--campanha', 'Sem objetivo J9', '--campo', 'passos', '--valor', JSON.stringify([{ tipo: 'convite', dias: 0 }, { tipo: 'visitar', dias: 0 }])),
    'campanha:automatica': (k) => k('campanhas', 'automatica', '--descricao', 'apresentar um serviço fictício de vitrines', '--publico', 'donos de lojas de 5 a 20 pessoas', '--regiao', 'uma cidade de exemplo'),
    'campanha:tirar-passo-1': (k, d, lista) => { const c = lista('campanhas', 'listar').find((x) => x.nome.includes('MARCADOR-TELA-AUTO')); k('campanhas', 'editar', '--campanha', c.nome, '--campo', 'passos', '--valor', JSON.stringify(c.passos.slice(1))); },
    'campanha:agenda-regra': (k) => k('campanhas', 'regra', '--campanha', 'Vitrines J9', '--regra', '{"dias":["seg","ter","qua","qui","sex"],"inicio":"14:00","fim":"16:00","duracao_minutos":30,"dias_a_frente":5,"antecedencia_horas":2}'),
    'campanha:compromisso': (k) => k('campanhas', 'compromisso', '--campanha', 'Vitrines J9', '--titulo', 'Conversa fictícia: {campanha}', '--texto', 'Com {nome}, pela campanha {campanha}.', '--duracao', '30'),
    'campanha:anexos': (k, d) => {
      for (const n of ['folheto-ficticio-j9.pdf', 'tirar-ficticio-j9.pdf']) { const f = path.join(d, n); fs.writeFileSync(f, '%PDF-1.4 fictício'); k('anexos', 'disponibilizar', '--arquivo', f); }
      k('campanhas', 'editar', '--campanha', 'Vitrines J9', '--campo', 'passos', '--valor', JSON.stringify(PASSOS_V.map((p, i) => (i === PASSOS_V.length - 1 ? { ...p, anexo: 'folheto-ficticio-j9.pdf' } : p))));
      k('anexos', 'tirar', '--nome', 'tirar-ficticio-j9.pdf');
    },
    'campanha:pessoas': (k) => { for (const n of ['Lia Fictícia J9', 'Rui Exemplo J9']) k('campanhas', 'incluir', '--campanha', 'Vitrines J9', '--contato', url(n)); },
    'contatos:importar-campanha': (k, d) => { const f = path.join(d, 'importar-c7210.csv'); fs.writeFileSync(f, 'nome,perfil\nPessoa Importada J9,https://www.linkedin-de-mentira.test/in/pessoa-importada-j9\n'); k('contatos', 'importar-planilha', '--arquivo', f, '--campanha', 'Sem objetivo J9'); },
    'pessoas:caixa': (k) => k('campanhas', 'marcar', '--campanha', 'Vitrines J9', '--contato', url('Rui Exemplo J9'), '--dentro', 'nao'),
    'registro:quantos': (k) => k('config', 'definir', '--campo', 'registro-quantos', '--valor', '500'),
    // a Fila do dia: o que é da pessoa (ligar o acesso e a campanha, montar a fila, o «ok») feito na tela; o texto, o tipo
    // e a data mudados por comando
    'fila:editar-texto': { prep: ['campanha:ligar'], cmd: async (k, d, lista, Z) => {
      await Z.secao('acesso'); if (await Z.pg.locator('#ligar-acesso').count()) await Z.clicar('#ligar-acesso');
      const montar = async () => { await Z.ir('fila'); if (await Z.pg.locator('#montar-fila').count()) await Z.clicar('#montar-fila'); else await Z.m('fila.montar'); await Z.ir('fila'); };
      await montar(); await Z.m('ensaio.rotina', { nome: 'enviar', vezes: 8, passo_minutos: 10 }); await montar();
      const f = await Z.m('fila'); const it = f.itens.find((x) => x.tipo === 'convite' && String(x.texto || '').includes('MARCADOR-J9-NOTA'));
      if (!it) throw new Error(`nenhum convite com a nota na fila: ${f.itens.map((x) => x.tipo).join(', ')}`);
      k('acao', 'editar', '--acao', String(it.acao), '--texto', 'Olá, nota editada por comando MARCADOR-C7210-EDITADA.');
      await Z.pg.reload(); await Z.pronto(); await Z.ir('fila'); await Z.clicar('#ok-fila'); await Z.m('ensaio.rotina', { nome: 'enviar', vezes: 8, passo_minutos: 10 });
    },
    // o texto próprio desta rodada (a rodada principal do bloco mandou o dela ao mesmo LinkedIn de mentira)
    tela: async () => { const env = JSON.stringify(await ctlG('/enviados')); return [env.includes('MARCADOR-C7210-EDITADA'), 'o convite que saiu no LinkedIn de mentira levou o texto editado por comando']; } },
    'fila:trocar-tipo-e-data': async (k, d, lista, Z) => {
      await ctlM('/aceitar', { pessoa: ids['Lia Fictícia J9'] }); await ctlM('/responder', { pessoa: ids['Lia Fictícia J9'], texto: 'Agora não posso, falamos depois. MARCADOR-J9-LIA' });
      await Z.m('ensaio.rotina', { nome: 'ler-respostas', vezes: 10, passo_minutos: 10 });
      const it = (await Z.m('fila')).itens.find((x) => x.tipo === 'classificada');
      if (!it) throw new Error('nenhuma resposta classificada na fila');
      k('resposta', 'trocar-tipo', '--acao', String(it.acao), '--tipo', 'adiamento', '--data', '2026-12-10');
    },
    // dos dois campos, o texto tem comando; o «ok» da mensagem avulsa é da D52 (a leitura do bloco o dá na tela)
    'fila:mensagem-avulsa': { fora: [1, 'D52: o ok da mensagem avulsa'], cmd: async (k, d, lista, Z) => {
      await ctlM('/responder', { pessoa: ids['Teo Avulso J9'], texto: 'Oi, vi seu perfil. MARCADOR-J9-TEO' });
      await Z.m('ensaio.rotina', { nome: 'ler-respostas', vezes: 10, passo_minutos: 10 });
      const a = ((await Z.m('fila')).avulsas || [])[0];
      if (!a) throw new Error('nenhuma mensagem avulsa na fila');
      k('acao', 'editar', '--acao', String(a.acao), '--texto', 'Obrigado pelo contato. MARCADOR-J9-AVULSA');
    } },
    // junção 15, passo 2: os comandos novos do contato, da campanha e da pasta de exportar
    'contato:editar': (k) => k('contatos', 'editar', '--contato', url('Rui Exemplo J9'), '--nome', 'Rui Digitado', '--cargo', 'Comprador fictício', '--empresa', 'Loja Exemplo', '--email', ['rui', 'loja.exemplo.test'].join('@')),
    'contato:apagar': (k) => k('contatos', 'apagar', '--contato', 'https://www.linkedin-de-mentira.test/in/caio-planilha-j9'),
    'contato:arquivar': (k) => k('contatos', 'arquivar', '--contato', url('Rui Exemplo J9'), '--arquivar', 'sim'),
    'campanha:duplicar': (k) => k('campanhas', 'duplicar', '--campanha', 'Vitrines J9'),
    'campanha:apagar': (k) => { k('campanhas', 'duplicar', '--campanha', 'Vitrines J9'); k('campanhas', 'apagar', '--campanha', 'Vitrines J9 (cópia 2)'); },
    'campanha:arquivar': (k) => k('campanhas', 'arquivar', '--campanha', 'Vitrines J9', '--arquivar', 'sim'),
    'registro:pasta-exportar': (k) => { const d = path.join(tmp, 'exportar-j9'); fs.mkdirSync(d, { recursive: true }); k('exportar', '--pasta', d); },
  };
  const rodadaC7210 = async () => {
    const pastaC = path.join(tmp, 'dados-c7210'); fs.mkdirSync(pastaC, { recursive: true });
    const anexosC = path.join(tmp, 'arquivos-c7210'); fs.mkdirSync(anexosC, { recursive: true });
    // pessoas novas no LinkedIn de mentira, com os mesmos nomes: a rodada principal do bloco já convidou e ouviu as dela
    for (const n of Object.keys(ids)) { const r = await ctlM('/pessoas', { nome: n, grau: n.startsWith('Teo') ? 1 : 2, titulo: 'Cargo Fictício' }); ids[n] = r.pessoa.id; }
    const Z = await subir('c7210', {}, pastaC);
    const k = (...a) => { const r = spawnSync(MOTOR_BIN, ['--dados', pastaC, ...a], { encoding: 'utf8', env: { ...process.env, PROSPECCAO_IA_ENSAIO: ia } }); if (r.status !== 0) throw new Error(`${a.slice(0, 2).join(' ')}: ${String(r.stderr).trim().split('\n')[0].slice(0, 200)}`); return r.stdout; };
    const lista = (...a) => JSON.parse(k(...a));
    const linhas = [];
    let total = 0; let fora = 0; let provados = 0; let lidosNaPagina = 0;
    const semEntrada = [];
    try {
      const feitos = [];
      for (const c of ordem) {
        const n = c.conta || 1; total += n;
        if (FORA_C7210[c.id]) { fora += n; linhas.push([c.id, n, 'fora', FORA_C7210[c.id]]); continue; }
        if (SEM_C7210[c.id]) { linhas.push([c.id, n, 'sem comando', SEM_C7210[c.id]]); continue; }
        const e = POR_COMANDO_C7210[c.id];
        if (!e) { semEntrada.push(c.id); linhas.push([c.id, n, 'sem comando', 'o campo não está na tabela do caso']); continue; }
        const { prep = [], cmd, fora: parte } = typeof e === 'function' ? { cmd: e } : e;
        if (parte) { fora += parte[0]; linhas.push([c.id, parte[0], 'fora', parte[1]]); }
        try {
          for (const p of prep) { await ordem.find((x) => x.id === p).editar(Z); }
          await cmd(k, anexosC, lista, Z);
          feitos.push(c);
        } catch (err) { linhas.push([c.id, n, 'comando recusado', String(err.message || err).slice(0, 200)]); }
      }
      // a tela lê de volta: reaberta, cada campo pela mesma leitura do bloco
      await Z.pg.reload(); await Z.pronto();
      for (const c of feitos) {
        const e = POR_COMANDO_C7210[c.id]; const n = (c.conta || 1) - (e && e.fora ? e.fora[0] : 0);
        let r; try { r = await ((e && e.tela) || c.ler)(Z); } catch (err) { r = [false, String(err.message || err).split('\n')[0].slice(0, 160)]; }
        if (r[0]) provados += n;
        // a leitura do bloco: na página (as caixas e os textos) ou pela função do motor que a tela chama para mostrar
        const naPagina = /X\.(valor|pg|secao|recado)\b/.test(String((e && e.tela) || c.ler));
        if (r[0]) { if (naPagina) lidosNaPagina += n; }
        linhas.push([c.id, n, r[0] ? `por comando, a tela mostra (${naPagina ? 'lido na página' : 'lido pelo motor ou pelo LinkedIn de mentira'})` : 'por comando, a tela NÃO mostra', r[1]]);
      }
    } finally { await Z.fechar(); }
    const resto = total - fora;
    const tabela = linhas.map(([id, n, o, d]) => `${id}${n > 1 ? ` (${n})` : ''}: ${o} — ${d}`).join(' | ');
    caso('C72-10', provados === resto && !semEntrada.length,
      `${total} campos editáveis na lista do bloco editar todo campo; tirados com o motivo da cena ${fora}; dos ${resto} que restam, mudados por comando e com a tela mostrando o valor ${provados} de ${resto} (${lidosNaPagina} lidos na página, ${provados - lidosNaPagina} pela função do motor que a tela chama para mostrar, ou pelo que saiu no LinkedIn de mentira); o efeito de cada valor no que o sistema faz não se mede aqui campo a campo; sem comando ou sem prova ${resto - provados}${semEntrada.length ? `; fora da tabela do caso: ${semEntrada.join(', ')}` : ''}. Campo a campo: ${tabela}`);
    console.log(`C72-10-DENOMINADOR total=${total} fora=${fora} provados=${provados}/${resto}`);
  };

  // ---------- a rodada: editar tudo, fechar, abrir de novo, ler, valores errados ----------
  const ordem = [...C.filter((c) => !c.tarde), ...C.filter((c) => c.tarde)];
  // junção 15, passo 2: PROSPECCAO_SO_C7210=1 roda só o C72-10 (para medir sem a rodada inteira do bloco)
  if (process.env.PROSPECCAO_SO_C7210 === '1') { await rodadaC7210(); return; }
  const res = new Map(ordem.map((c) => [c.id, { c, editou: null, leu: null, errado: null }]));
  // junção 16, passo 3: PROSPECCAO_J16_DIAGNOSTICO=1 diz, depois de cada campo editado e antes de cada leitura, onde está a
  // resposta classificada da fila (a do campo «trocar tipo e data»), as campanhas e as rotinas, quando muda
  const DIAG16 = process.env.PROSPECCAO_J16_DIAGNOSTICO === '1';
  let diagAntes = '';
  const diag16 = async (Z, onde) => {
    if (!DIAG16) return;
    let d;
    try {
      const f = await Z.m('fila');
      const it = f.itens.filter((x) => x.tipo === 'classificada').map((x) => `${x.acao}:${x.nome}:${x.tipo_resposta}:${x.retomar_em}:${x.aprovada ? 'com ok' : 'sem ok'}`);
      const cs = (await Z.m('campanhas')).map((c) => `${c.nome}:${c.modo}:${c.ligada ? 'ligada' : 'desligada'}${c.arquivada_em ? ':arquivada' : ''}`);
      const e = await Z.m('estado');
      const rs = e.rotinas.map((r) => `${r.nome}:${r.sozinha ? 'sozinha' : '-'}:${r.ultima ? r.ultima.texto : '-'}`);
      d = `classificadas [${it.join(', ')}]; voltou ${f.com_a_pessoa.length}; campanhas [${cs.join(', ')}]; rotinas [${rs.join(' | ')}]; relógio ${(await Z.m('ensaio.relogio', {})).agora}`;
    } catch (err) { d = `? ${String(err.message || err).slice(0, 120)}`; }
    const sem = d.replace(/; relógio .*$/, '');
    if (sem !== diagAntes) { console.log(`J16-DIAG ${onde}: ${d}`); diagAntes = sem; }
  };
  // junção 16, passo 3 (medido: o campo «trocar tipo e data» caía 1 de 3 com o bloco sozinho): na edição, as rotinas que
  // rodam sozinhas não rodam pelo relógio de verdade. O aplicativo marca a primeira rodada para um minuto depois de abrir,
  // e só a rodada lê o intervalo novo; a edição do bloco dura perto de dois minutos, e uma rodada caía às vezes depois de o
  // bloco ligar as três rotinas e antes de arquivar «Vitrines J9», com ela em envio direto: a rotina que envia fazia, como
  // deve, o que a pessoa ligou (a resposta de Lia, com o tipo trocado, saía), e o valor editado não estava mais na fila ao
  // reabrir. O que as rotinas fazem sozinhas tem os casos delas (o bloco das rotinas, o C60-02); aqui se lê o campo.
  const X = await subir('editar', { PROSPECCAO_ROTINAS_SEGUNDOS: '86400' });
  for (const c of ordem) { try { await c.editar(X); res.get(c.id).editou = [true, '']; } catch (e) { res.get(c.id).editou = [false, String(e.message || e).split('\n')[0].slice(0, 160)]; } await diag16(X, `depois de editar ${c.id}`); }
  await foto2(X.pg, '15-editar-todo-campo');
  await X.fechar();
  const Y = await subir('reaberto');
  await diag16(Y, 'reaberto, antes de ler');
  for (const c of ordem) { if (!c.ler) continue; await diag16(Y, `antes de ler ${c.id}`); try { res.get(c.id).leu = await c.ler(Y); } catch (e) { res.get(c.id).leu = [false, String(e.message || e).split('\n')[0].slice(0, 160)]; } }
  const DIAG = process.env.PROSPECCAO_J14_DIAGNOSTICO === '1';
  const aberta = async (Z) => Z.pg.evaluate(() => { const d = document.querySelector('dialog[open]'); return d ? `ABERTA ${d.textContent.replace(/\s+/g, ' ').trim().slice(0, 90)}` : 'fechada'; }).catch(() => '?');
  // junção 14, passo 1: o valor errado de uma campanha deixa o digitado recusado no formulário, não guardado; desde a
  // junção 13 (quinto acréscimo (ai)), sair dali pergunta antes. Depois de cada valor errado de campanha, o teste sai para
  // a Fila do dia e, se a pergunta aparece, responde «Descartar», como quem desiste do valor recusado; a resposta fica
  // dita no detalhe. Sem isso, a pergunta aberta derrubava os cliques dos valores errados seguintes.
  const largarRascunho = async (Z) => {
    await Z.pg.click('.menu-item[data-area="fila"]');
    const pergunta = await Z.pg.waitForSelector('dialog[open][data-pergunta="rascunho"]', { timeout: 800 }).then(() => true).catch(() => false);
    if (pergunta) await Z.clicar('#modal-descartar'); else await Z.pronto();
    return pergunta;
  };
  for (const c of ordem) {
    if (!c.errado) continue;
    const a0 = DIAG ? await aberta(Y) : '';
    try { res.get(c.id).errado = await c.errado(Y); } catch (e) { res.get(c.id).errado = [false, String(e.message || e).split('\n')[0].slice(0, 160)]; }
    if (DIAG) console.log(`DIAGNOSTICO ${c.id}: antes ${a0}; depois ${await aberta(Y)}; ${res.get(c.id).errado[0] ? 'ok' : 'FALHOU'}`);
    // junção 15, passo 1: PROSPECCAO_J15_SEQUENCIA_DE_ANTES=1 refaz a sequência do bloco no 9ea3368 (sem sair nem
    // descartar entre os valores errados de campanha), para medir a observação aberta da junção 14
    if (c.area.startsWith('Campanhas') && process.env.PROSPECCAO_J15_SEQUENCIA_DE_ANTES !== '1') {
      const r = res.get(c.id).errado;
      try { if (await largarRascunho(Y)) r[1] += '; ao sair, a pergunta do rascunho apareceu e o teste descartou o valor recusado'; } catch (e) { r[0] = false; r[1] += `; ao sair, NÃO deu certo: ${String(e.message || e).split('\n')[0].slice(0, 120)}`; }
    }
  }
  await Y.fechar();
  let campos = 0; let editados = 0; let lidos = 0; let comErrado = 0; let erradosOk = 0;
  for (const { c, editou, leu, errado } of res.values()) {
    const n = c.conta || 1; campos += n;
    if (editou && editou[0]) editados += n;
    if (leu && leu[0]) lidos += n;
    if (c.errado) { comErrado += n; if (errado && errado[0]) erradosOk += n; }
    const ok = !!(editou && editou[0] && leu && leu[0] && (!c.errado || (errado && errado[0])));
    caso(`J9-CAMPO-${c.id}`, ok, `${c.area}${n > 1 ? ` (${n} campos)` : ''}${c.nova ? ' (novo)' : ''}: editou ${editou && editou[0] ? 'sim' : `NÃO (${editou ? editou[1] : '?'})`}; reaberto: ${leu ? `${leu[0] ? 'lido de volta' : 'NÃO LIDO'} (${leu[1]})` : 'não lido'}${c.errado ? `; valor errado: ${errado ? `${errado[0] ? 'recusado certo' : 'FALHOU'} (${errado[1]})` : 'não testado'}` : ''}${c.nota ? `; ${c.nota}` : ''}`);
  }
  caso('J9-EDITAR-TODO-CAMPO', editados === campos && lidos === campos && erradosOk === comErrado,
    `${campos} campos editáveis na lista do bloco: editados ${editados} de ${campos}; lidos de volta depois de reabrir ${lidos} de ${campos}; com valor errado testado e recusado certo ${erradosOk} de ${comErrado} (os outros não têm valor errado: lista fechada, chave, texto livre ou ato)`);
  console.log(`J9-DENOMINADOR campos=${campos} editados=${editados} lidos=${lidos} errados=${erradosOk}/${comErrado}`);
  await tentar('C72-10', rodadaC7210);

  // ---------- a gravação da taxa por comando recusada ----------
  await tentar('J9-TAXA-por-comando', async () => {
    const r = spawnSync(MOTOR_BIN, ['--dados', path.join(tmp, 'dados-j9-comando'), 'taxa', 'gravar', '--erros', '0', '--total', '16'], { encoding: 'utf8' });
    caso('J9-TAXA-por-comando', r.status !== 0 && /ato só da pessoa, na tela/.test(r.stderr), `prospeccao taxa gravar: saída ${r.status}, ${String(r.stderr).trim().slice(0, 140)}`);
  });
  // ---------- defeitos plantados ----------
  for (const [id, descricao, pegar] of [
    ['M-T17', 'a tela grava a taxa sem medir', async (Z) => { await Z.secao('seguranca'); await Z.pg.click('#taxa-medir'); await Z.pronto(); await Z.pg.waitForTimeout(500); const t = await Z.m('taxa'); return !!(t.da_ia_em_uso && !t.em_curso); }],
    ['M-T18', 'o recado de erro no alto e a página no topo', async (Z) => { await Z.secao('limites'); await Z.encher('[data-item="limite-convites"] [name="limite-convites"]', 'abc'); const [ok] = await Z.recusa('[data-guardar="limite-convites"]'); return !ok; }],
  ]) {
    await tentar(`MUTANTE-${id}`, async () => {
      const Z = await subir(`mutante-${id}`, { PROSPECCAO_MUTANTE_TELA: id }, path.join(tmp, `dados-j9-${id}`));
      let pegou = false;
      try { pegou = await pegar(Z); } finally { await Z.fechar(); }
      caso(`MUTANTE-${id}`, pegou, `defeito plantado (${descricao}): ${pegou ? 'pego' : 'NÃO pego'}`);
    });
  }
}
// a imagem de uma tela deste bloco (com dado fictício), como as outras do ensaio
async function foto2(pg, nome) {
  await pg.mouse.move(0, 0); await pg.waitForTimeout(200);
  const tag = await pg.addStyleTag({ content: '.topo { position: static !important; }' });
  await pg.screenshot({ path: path.join(telasDir, `${nome}.png`), fullPage: true });
  await tag.evaluate((el) => el.remove());
}

// ---------- o ensaio ----------
async function principal() {
  fs.mkdirSync(telasDir, { recursive: true });
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'prospeccao-tela-ensaio-'));
  const dados = path.join(tmp, 'dados');
  const [pTelas, pCtl, pPonte] = [await portaLivre(), await portaLivre(), await portaLivre()];
  const procs = [];
  // PROSPECCAO_MENTIRA: outra cópia do LinkedIn de mentira (a pasta que contém servidor.py); sem ela, a da casa
  const mentira = spawn('python3', [path.join(process.env.PROSPECCAO_MENTIRA || path.join(casa, 'linkedin-de-mentira'), 'servidor.py'), '--porta-telas', String(pTelas), '--porta-controle', String(pCtl), '--vazio'], { stdio: 'ignore' });
  procs.push(mentira);
  let browser;
  try {
    await esperarPorta(pTelas); await esperarPorta(pCtl);
    // a IA de mentira copiada para a pasta temporária do ensaio: o comando guardado (que a tela mostra) não leva o caminho
    // da casa, que tem a pasta do usuário da máquina
    const iaCopia = path.join(tmp, 'ia-de-mentira.sh');
    fs.copyFileSync(path.join(aqui, 'ia-de-mentira.sh'), iaCopia);
    const ia = JSON.stringify({ comando: ['/bin/sh', iaCopia], forma: 'texto', entrada: 'stdin', tempo_limite: 30 });
    const ponte = spawn(path.join(process.env.PROSPECCAO_ALVO || path.join(app, 'target'), 'debug', 'ponte-de-ensaio'), [String(pPonte)], {
      env: { ...process.env, PROSPECCAO_DADOS: dados, PROSPECCAO_MENTIRA_TELAS: `http://127.0.0.1:${pTelas}`, PROSPECCAO_MENTIRA_CONTROLE: `http://127.0.0.1:${pCtl}`, PROSPECCAO_IA_ENSAIO: ia },
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    procs.push(ponte);
    await esperarPorta(pPonte);
    const base = `http://127.0.0.1:${pPonte}`;
    const ctl = async (rota, corpo) => { const r = await fetch(`http://127.0.0.1:${pCtl}${rota}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) }); return r.json(); };
    const ctlGet = async (rota) => (await fetch(`http://127.0.0.1:${pCtl}${rota}`)).json();
    const motor = async (nome, args = {}) => { const r = await (await fetch(`${base}/pedido`, { method: 'POST', body: JSON.stringify({ nome, args }) })).json(); if (!r.ok) throw new Error(`${nome}: ${r.erro}`); return r.dado; };

    // elenco fictício no LinkedIn de mentira
    const NOMES = ['Ana Fictícia', 'Bruno Exemplo', 'Carla Modelo', 'Davi Teste'];
    const NOME60 = 'Maria Aparecida Fictícia de Albuquerque Exemplo e Teste Moura'.slice(0, 60);
    const NOME80 = 'Campanha de ensaio com um nome bem comprido para medir botões, colunas e quebras de linha'.slice(0, 80);
    const ids = {};
    for (const n of NOMES) { const r = await ctl('/pessoas', { nome: n, grau: 2, titulo: 'Cargo Fictício' }); ids[n] = r.pessoa.id; }
    const url = (n) => `https://www.linkedin-de-mentira.test/in/${ids[n]}`;
    await motor('ensaio.relogio', {});

    browser = await abrirNavegador();
    console.log(`motor de navegador: ${EH_WEBKIT ? 'o do Safari (WebKit)' : 'o do Chrome (Chromium)'} ${browser.version()}`);
    if (SO_ROTINAS) { await blocoRotinas({ ctl, ctlGet, browser, tmp, pTelas, pCtl, procs }); } else if (SO_ACHADOS) { await blocoAchados({ ctl, browser, tmp, pTelas, pCtl, procs, url, ids }); } else if (SO_JUNCAO7) { await blocoJuncao7({ browser, tmp, pTelas, pCtl, procs }); } else if (SO_JUNCAO8) { await blocoJuncao8({ browser, tmp, pTelas, pCtl, procs }); } else if (SO_JUNCAO9) { await blocoJuncao9({ browser, tmp, pTelas, pCtl, procs }); } else if (SO_JUNCAO10) { await blocoJuncao10({ browser, tmp, pTelas, pCtl, procs, caso, portaLivre, esperarPorta, app, aqui }); } else if (SO_JUNCAO11) { await blocoJuncao11({ browser, tmp, pTelas, pCtl, procs, caso, portaLivre, esperarPorta, app, aqui }); } else if (SO_JUNCAO12) { await blocoJuncao12({ browser, tmp, pTelas, pCtl, procs, caso, portaLivre, esperarPorta, app, aqui }); } else if (SO_JUNCAO13) { await blocoJuncao13({ browser, tmp, pTelas, pCtl, procs, caso, portaLivre, esperarPorta, app, aqui }); } else if (SO_JUNCAO14) { await blocoJuncao14({ browser, tmp, pTelas, pCtl, procs, caso, portaLivre, esperarPorta, app, aqui }); } else if (SO_JUNCAO15) { await blocoJuncao15({ browser, tmp, pTelas, pCtl, procs, caso, portaLivre, esperarPorta, app, aqui }); } else if (SO_JUNCAO17) { await blocoJuncao17({ browser, tmp, pTelas, pCtl, procs, caso, portaLivre, esperarPorta, app, casa }); } else if (SO_JUNCAO18) { await blocoJuncao18({ browser, tmp, pTelas, pCtl, procs, caso, portaLivre, esperarPorta, app, aqui }); } else if (SO_ERROS_E_MODELO) { await blocoErrosEModelo({ browser, tmp, pTelas, pCtl, procs, caso, portaLivre, esperarPorta, app, telasDir }); } else if (SO_COMUNICACAO) { await blocoComunicacaoENomes({ browser, tmp, pTelas, pCtl, procs, caso, portaLivre, esperarPorta, app, aqui, telasDir }); } else if (SO_DESENHO) { await blocoDesenhoRegras({ browser, tmp, pTelas, pCtl, procs, caso, portaLivre, esperarPorta, app, aqui, telasDir }); } else {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, locale: 'pt-BR' });
    const cdp = EH_WEBKIT ? null : await page.context().newCDPSession(page);
    if (cdp) { await cdp.send('DOM.enable'); await cdp.send('CSS.enable'); }
    const pronto = async () => { await page.waitForTimeout(60); await page.waitForFunction(() => document.body.dataset.pronto === 'sim', null, { timeout: 30000 }); };
    const ir = async (area) => { await page.click(`.menu-item[data-area="${area}"]`); await pronto(); };
    const clicar = async (sel) => { await page.click(sel); await pronto(); };
    // nenhuma caixa de confirmação do navegador (confirm, alert, prompt) pode aparecer: cada uma é contada
    let caixasDoNavegador = 0;
    page.on('dialog', (d) => { caixasDoNavegador++; d.dismiss().catch(() => {}); });
    const modalAberto = async () => (await page.locator('dialog#modal[open]').count()) === 1;
    const fecharModal = async () => { if (await modalAberto()) { await page.keyboard.press('Escape'); await page.waitForTimeout(80); } };
    // os atos que pediram confirmação no modal (o título visto em cada um)
    const atosNoModal = new Map();
    const confirmarNoModal = async (ato, escolha) => {
      if (!(await modalAberto())) throw new Error(`o modal de ${ato} não abriu`);
      const titulo = (await page.locator('#modal-titulo').textContent()) || '';
      if (escolha) await page.selectOption('#modal-escolha', escolha);
      atosNoModal.set(ato, titulo);
      await clicar('#modal-confirmar');
    };
    const ligacao = async (args = {}) => motor('ensaio.ligacao', args);
    const recado = async () => (await page.locator('#recado, p.erro').first().textContent().catch(() => '')) || '';
    // a imagem da página inteira: o ponteiro sai de cima dos botões, e a barra do topo (que gruda no alto ao
    // rolar) fica no lugar dela só durante a foto, para não aparecer no meio da imagem
    const foto = async (nome) => {
      await page.mouse.move(0, 0); await page.waitForTimeout(300);
      const tag = await page.addStyleTag({ content: '.topo { position: static !important; }' });
      // com o modal aberto, a imagem é a da janela (o fundo escuro cobre a janela, não a página rolada)
      await page.screenshot({ path: path.join(telasDir, `${nome}.png`), fullPage: !(await page.locator('dialog[open]').count()) });
      await tag.evaluate((el) => el.remove());
    };
    const textoDaTela = async () => page.locator('#tela').innerText();
    const todosOsErrosDeEstilo = {};

    await page.goto(base);
    await pronto();
    // estados vazios: fila sem nada
    caso('VAZIO-fila', (await textoDaTela()).includes('Nada na fila do dia'), 'fila vazia mostra o texto simples de estado vazio');
    await foto('00-fila-vazia');

    // ----- a chave «Acesso ao LinkedIn»: nasce desligada; só a pessoa liga, pela tela -----
    {
      const e0 = await motor('estado');
      const l0 = await ligacao();
      const hoje0 = (await page.locator('[data-hoje-acesso]').textContent()) || '';
      caso('ACESSO-nasce-desligado', e0.chaves.acesso.ligado === false && e0.chaves.acesso.pode_ligar && e0.acesso === 'desligado' && hoje0 === 'Desativado' && l0.pedidos_a_ligacao === 0 && l0.pedidos_ao_acesso === 0,
        `ao abrir, o acesso está desligado (no motor: ${e0.acesso}), o cartão Hoje diz ${hoje0} e a ligação de ensaio recebeu ${l0.pedidos_a_ligacao} pedidos (o acesso, ${l0.pedidos_ao_acesso})`);
      await clicar('#hoje-acesso');
      const naSecao = (await page.locator('[data-secao="acesso"][aria-current="true"]').count()) === 1 && (await page.locator('#acesso-situacao').textContent()) === 'Desativado';
      await foto('05c-acesso-desligado');
      await clicar('#ligar-acesso');
      const e1 = await motor('estado');
      const l1 = await ligacao();
      const teste1 = (await page.locator('#acesso-teste').textContent().catch(() => '')) || '';
      caso('ACESSO-ligar-na-tela', naSecao && e1.chaves.acesso.ligado && (await page.locator('#acesso-situacao').textContent()) === 'Ativado' && teste1.includes('A extensão respondeu') && l1.ops.join(',') === 'esta_respondendo',
        `gesto: Ligar em Regras › Acesso ao LinkedIn e IA liga o acesso; a tela pergunta à extensão está respondendo?, pela operação com nome próprio (pedidos à ligação: ${l1.ops.join(', ')}) e diz ${teste1}`);
      await ligacao({ roteiro: { extensao: 'sem-chrome' } });
      await clicar('#testar-acesso');
      const semChrome = (await page.locator('#acesso-teste').textContent()) || '';
      const botaoDeNovo = (await page.locator('#testar-acesso').textContent()) || '';
      await ir('fila');
      const hojeSem = (await page.locator('[data-hoje-acesso]').textContent()) || '';
      await ir('regras'); await clicar('[data-secao="acesso"]');
      await foto('05d-acesso-sem-resposta');
      await ligacao({ roteiro: { extensao: 'nao-responde' } });
      await clicar('#testar-acesso');
      const semPrazo = (await page.locator('#acesso-teste').textContent()) || '';
      await ligacao({ roteiro: { extensao: 'responde' } });
      await clicar('#testar-acesso');
      const deVolta = (await page.locator('#acesso-teste').textContent()) || '';
      caso('ACESSO-sem-resposta', semChrome.includes('o Chrome com a extensão da Prospecção não está aberto') && botaoDeNovo === 'Testar de novo'
        && hojeSem === 'Sem resposta' && semPrazo.includes('não respondeu no prazo') && deVolta.includes('A extensão respondeu'),
        `sem o Chrome: ${semChrome}; no Hoje: ${hojeSem}; sem resposta no prazo: ${semPrazo.slice(0, 60)}…; de volta: ${deVolta}`);
    }

    // ----- a IA pela tela (junção 7; D88): a IA de mentira entra como o comando digitado, ativado; o teste; um comando
    // que não passa no teste é recusado e o de antes fica; desligar e usar de novo -----
    {
      const e0 = await motor('estado');
      const formas = await page.locator('[data-forma-ia]').evaluateAll((els) => els.map((x) => x.dataset.formaIa));
      const fimDoGesto = async () => { await page.waitForFunction(() => !document.querySelector('[data-ia-trabalho]') && document.body.dataset.pronto === 'sim', null, { timeout: 15000 }); await page.waitForTimeout(120); };
      await clicar('#testar-ia'); await fimDoGesto();
      const t1 = (await page.locator('#ia-teste').textContent()) || '';
      const emUso = (await page.locator('[data-ia-situacao="comando"]').textContent()) || '';
      caso('IA-ligada-e-teste', e0.ia && (await page.locator('#ia-situacao').textContent()) === 'Ativado' && formas.join(',') === 'claude,codex,comando' && emUso === 'Em uso' && t1.includes('A IA respondeu') && t1.includes('MARCADOR-TELA-IA'),
        `a IA de ensaio abre ligada, pelo comando digitado (${emUso}); formas na tela: ${formas.join(', ')}; gesto: Testar a IA faz um pedido inofensivo à IA de mentira e mostra ${t1.slice(0, 80)}`);
      await page.fill('#ia-comando', "/bin/sh -c 'exit 3'");
      await clicar('#ia-conferir-comando'); await fimDoGesto();
      const r2 = (await page.locator('#recado').first().textContent().catch(() => '')) || '';
      // (ordem prospeccao-desenho-cortes-e-funcao@1, passo 4: o comando guardado, texto de programa, não aparece mais na tela;
      // o comando de antes continua guardado e em uso: lido do motor, e a forma diz Em uso na tela)
      const formasIa = await motor('ia.formas');
      const guardado = (await page.locator('[data-ia-situacao="comando"]').textContent()) === 'Em uso' ? String(((formasIa.estados || {}).comando || {}).comando || '') : '';
      await foto('05e-ia-erro');
      caso('IA-escolher-forma-e-erro', r2.includes('não passou no teste') && r2.includes('não foi guardado') && guardado.includes('ia-de-mentira.sh') && !/exit status/.test(r2) && (await motor('estado')).ia,
        `gesto: digitar um comando que não responde e Conferir e guardar: ${r2.slice(0, 120)}; o comando de antes continua guardado e em uso (${guardado.slice(0, 60)}…)`);
      await clicar('#desligar-ia');
      const desligada = (await motor('estado')).ia === false && (await page.locator('#ia-situacao').textContent()) === 'Desativado' && (await page.locator('#testar-ia[disabled]').count()) === 1;
      await ir('campanhas'); await clicar('#nova-campanha');
      const semIaNaCampanha = (await page.locator('#criar-automatica[disabled]').count()) === 1;
      await ir('regras'); await clicar('[data-secao="acesso"]');
      // ordem prospeccao-desenho-telas-nomes-e-textos@2, passo 6: ligar é o interruptor da IA, que usa a forma usada por
      // último (o mesmo pedido de Usar esta IA)
      await clicar('#ligar-ia'); await fimDoGesto();
      const e2 = await motor('estado');
      caso('IA-desligar-e-ligar', desligada && semIaNaCampanha && e2.ia && e2.chaves.ia.forma === 'comando',
        `gesto: Desligar a IA desliga (o teste e o botão de criar campanha automaticamente ficam apagados); Usar esta IA no comando volta com a forma ${e2.chaves.ia.forma}`);
    }

    // ----- Contatos: importar colando endereços (gesto) -----
    await ir('contatos');
    await page.fill('#colar-contatos', NOMES.map(url).join('\n'));
    await clicar('#importar');
    let t = await textoDaTela();
    caso('C19-tela-importar', t.includes('4 pessoas entraram em Contatos') && t.includes(ids['Ana Fictícia']), `importação colada pela tela: ${t.includes('4 pessoas entraram em Contatos') ? '4 entraram' : 'não vieram 4'}`);
    await page.fill('#colar-contatos', url('Ana Fictícia'));
    await clicar('#importar');
    t = await textoDaTela();
    caso('C19-tela-sem-duplicar', t.includes('0 pessoas entraram em Contatos, 1 já existia') && (await page.locator('#lista-contatos > li').count()) === 4, 'colar de novo não duplica, e o recado diz quantos entraram e quantos já existiam');
    // nunca contatar: pôr Davi
    await page.fill('#nunca-endereco', url('Davi Teste'));
    await clicar('#nunca-incluir');
    caso('C19-tela-nunca', (await page.locator('#lista-nunca [data-tirar]').count()) === 1, 'Davi na lista de quem nunca contatar');

    // ----- Campanhas: criar A sem objetivo, tentar ligar, preencher, ligar -----
    await ir('campanhas');
    await clicar('#nova-campanha');
    await page.fill('#campanha-nome', 'Campanha Ensaio A');
    await page.locator('[name="passo-nota"]').first().fill('Olá, MARCADOR-TELA-NOTA.');
    await page.fill('#briefing-quem', 'Escritório Fictício');
    await clicar('#criar-campanha');
    t = await textoDaTela();
    caso('D55-nasce-desligada', t.includes('Desativado') && t.includes('Campanha criada'), 'a campanha criada na tela nasce desligada');
    const motivo1 = (await page.locator('#motivo-nao-liga').textContent().catch(() => '')) || '';
    // junção 9 (achado E24): o «Ligar» não fica apagado; o clique diz o que falta, junto do botão, e a campanha não liga
    const ligarDizOQueFalta = async (falta) => { await clicar('#ligar-campanha'); const r = await recado(); return r.includes(falta) && (await page.locator('#recado[data-junto="sim"]').count()) === 1 && (await page.locator('#estado-campanha').textContent()) === 'Desativado'; };
    const clique1 = await ligarDizOQueFalta('Falta o objetivo');
    caso('C26-04-sem-objetivo', motivo1.includes('Falta o objetivo') && clique1 && (await page.locator('#estado-campanha').textContent()) === 'Desativado',
      `sem objetivo, a tela diz o motivo antes do gesto, e o clique em Ligar repete o que falta, junto do botão, sem ligar: ${motivo1}`);
    await page.fill('#briefing-objetivo', 'Marcar uma conversa de 20 minutos.');
    await clicar('#guardar-campanha');
    const motivo2 = (await page.locator('#motivo-nao-liga').textContent().catch(() => '')) || '';
    caso('P44-motivo-na-tela', motivo2.includes('quem não aceita o convite') && (await ligarDizOQueFalta('quem não aceita')), `com objetivo e convite, falta a escolha de quem não aceita, dito antes e no clique em Ligar: ${motivo2}`);
    await page.selectOption('#sem-aceite-escolha', 'retirar');
    await page.fill('#sem-aceite-dias', '1');
    await page.selectOption('select[data-tipo="recusa"]', 'agradecer e encerrar');
    await page.selectOption('select[data-tipo="adiamento"]', 'esperar e retomar em data');
    await clicar('#guardar-campanha');
    await clicar('#ligar-campanha'); await confirmarNoModal('ligar campanha');
    caso('C26-04-com-objetivo', (await page.locator('#estado-campanha').textContent()) === 'Ativado', 'com o objetivo e a escolha de quem não aceita, liga (gesto: ligar campanha)');
    await clicar('[data-aba="pessoas"]');
    await page.fill('#colar-na-campanha', ['Ana Fictícia', 'Bruno Exemplo', 'Carla Modelo'].map(url).join('\n'));
    await clicar('#por-na-campanha');
    caso('tela-por-na-campanha', (await page.locator('#membros > li').count()) === 3, '3 contatos postos na campanha A');

    // ----- Campanha B: Ana fica de fora (ativa em A) e entra à força (gesto) -----
    await clicar('#nova-campanha');
    await page.fill('#campanha-nome', 'Campanha Ensaio B');
    await page.fill('#briefing-objetivo', 'Apresentar o serviço fictício.');
    await page.selectOption('#sem-aceite-escolha', 'sair');
    await page.fill('#sem-aceite-dias', '21');
    await page.selectOption('select[data-tipo="recusa"]', 'agradecer e encerrar');
    await page.selectOption('select[data-tipo="adiamento"]', 'esperar e retomar em data');
    await clicar('#criar-campanha');
    await clicar('#ligar-campanha'); await confirmarNoModal('ligar campanha');
    await clicar('[data-aba="pessoas"]');
    await page.fill('#colar-na-campanha', url('Ana Fictícia'));
    await clicar('#por-na-campanha');
    t = await textoDaTela();
    caso('D57-de-fora', t.includes('ficou de fora') && t.includes('Campanha Ensaio A'), 'Ana fica de fora de B e a tela diz em qual já está');
    await clicar('[data-forca]');
    caso('D63-forca-na-tela', (await page.locator('#membros > li').count()) === 1, 'gesto: incluir à força Ana em B, na tela');

    // ----- Lista de pessoas da campanha A, como resultados de busca: a caixa de seleção tira e põe de volta -----
    const campA = (await motor('campanhas')).find((c) => c.nome === 'Campanha Ensaio A');
    const membrosA = async () => motor('campanha.membros', { id: campA.id });
    const bruno = (await membrosA()).find((m) => m.chave && m.chave.includes(ids['Bruno Exemplo']));
    await clicar(`[data-campanha="${campA.id}"]`);
    await clicar('[data-aba="pessoas"]');
    const antesBruno = JSON.stringify({ etapa: bruno.etapa, convite: bruno.convite_em, aceite: bruno.aceite_em });
    // ordem prospeccao-desenho-telas-nomes-e-textos@2, passo 10: um jeito só de tirar e de pôr, o da lista com seleção (marca a
    // pessoa e usa a barra de atos)
    await clicar(`[data-selecionar="${bruno.contato}"]`); await clicar('#tirar-selecionados');
    let mb = (await membrosA()).find((m) => m.contato === bruno.contato);
    const ev = await motor('registro');
    caso('MEMBRO-tirar-na-tela', mb.estado === 'fora' && !mb.dentro && (await page.locator('#membros > li').count()) === 3 && JSON.stringify({ etapa: mb.etapa, convite: mb.convite_em, aceite: mb.aceite_em }) === antesBruno && ev.eventos.some((e) => e.tipo === 'tirado-da-campanha'),
      `gesto: desmarcar Bruno tira da campanha (estado ${mb.estado}), a linha continua na lista e o histórico não muda; o motor registra tirado-da-campanha`);
    await foto('02b-campanha-pessoas');
    await clicar(`[data-selecionar="${bruno.contato}"]`); await clicar('#por-de-volta');
    const pediuEscolha = (await page.locator('dialog#modal[open] #modal-escolha').count()) === 1 && (await membrosA()).find((m) => m.contato === bruno.contato).estado === 'fora';
    await confirmarNoModal('pôr de volta na campanha', 'retomar');
    mb = (await membrosA()).find((m) => m.contato === bruno.contato);
    caso('MEMBRO-por-de-volta-na-tela', pediuEscolha && mb.estado === 'ativo' && mb.dentro, `gesto: marcar de novo pede a escolha (retomar ou encerrar) e, com Retomar, Bruno volta com o estado de antes (${mb.estado})`);
    await clicar('#selecionar-todos');
    await clicar('#tirar-selecionados');
    let todosA = await membrosA();
    const todosFora = todosA.every((m) => !m.dentro);
    await clicar('#selecionar-todos');
    await clicar('#por-de-volta');
    await confirmarNoModal('pôr de volta na campanha', 'retomar');
    todosA = await membrosA();
    caso('MEMBRO-selecionar-todos', todosFora && todosA.every((m) => m.dentro && m.estado === 'ativo'), `selecionar todos e as ações do alto da lista: ${todosA.length} tiradas e postas de volta`);

    // ----- Campanha A editada só pelos campos: passo novo de mensagem com anexo deixado disponível -----
    await clicar('[data-aba="campanha"]');
    await page.setInputFiles('#anexo-arquivo', { name: 'apresentacao-ficticia.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 arquivo de ensaio') });
    await pronto();
    const anexosAgora = await motor('anexos');
    caso('ANEXO-na-tela', anexosAgora.some((a) => a.nome === 'apresentacao-ficticia.pdf'), 'gesto: escolher um arquivo deixa o anexo disponível no motor');
    await clicar('#acrescentar-passo');
    await page.selectOption('[data-passo="3"] select[name="passo-anexo"]', 'apresentacao-ficticia.pdf');
    await page.fill('[data-passo="3"] input[name="passo-dias"]', '4');
    const indisponiveis = await page.locator('.indisponivel').count();
    await clicar('#guardar-campanha');
    const aEditada = (await motor('campanhas')).find((c) => c.id === campA.id);
    const p3 = aEditada.passos[2] || {};
    caso('CAMPANHA-editar-na-tela', aEditada.passos.length === 3 && p3.tipo === 'mensagem' && p3.dias === 4 && p3.anexo === 'apresentacao-ficticia.pdf' && aEditada.briefing.objetivo === 'Marcar uma conversa de 20 minutos.',
      `campanha editada só pelos campos: ${aEditada.passos.length} passos, o terceiro ${p3.tipo} com espera de ${p3.dias} dias e o anexo ${p3.anexo}; briefing mantido`);
    caso('INDISPONIVEL-na-tela', indisponiveis >= 1 && (await page.locator('#sem-aceite-escolha option[value="mensagem-paga"][disabled]').count()) === 1,
      `a mensagem paga aparece como ainda não disponível (opção apagada e ${indisponiveis} aviso no formulário)`);
    await foto('02c-campanha-editar');

    // ----- FLUXO 1: uma campanha inteira montada só pelos campos -----
    await clicar('#nova-campanha');
    await page.fill('#campanha-nome', 'Campanha Ensaio Completa');
    await page.setInputFiles('#anexo-arquivo', { name: 'catalogo-ficticio.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 catálogo de ensaio, um pouco maior') });
    await pronto();
    caso('RASCUNHO-mantido', (await page.inputValue('#campanha-nome')) === 'Campanha Ensaio Completa' && (await page.locator('#lista-anexos').innerText()).includes('catalogo-ficticio.pdf'),
      'escolher um arquivo no meio do formulário não apaga o que já foi digitado, e o arquivo aparece com nome e tamanho');
    await page.locator('[data-passo="2"] [name="passo-nota"]').fill('Olá, MARCADOR-TELA-NOTA-COMPLETA.');
    await clicar('#acrescentar-passo');
    await page.selectOption('[data-passo="3"] select[name="passo-escrita"]', 'instrucao');
    await page.fill('[data-passo="3"] [name="passo-conteudo"]', 'Instrução MARCADOR-TELA-INSTR: agradeça e ofereça o catálogo.');
    await page.selectOption('[data-passo="3"] select[name="passo-anexo"]', 'catalogo-ficticio.pdf');
    const anexoVisto = await page.locator('[data-passo="3"] [data-anexo-escolhido]').innerText();
    await clicar('#acrescentar-passo');
    await page.selectOption('[data-passo="4"] select[name="passo-tipo"]', 'acompanhamento');
    await page.selectOption('[data-passo="4"] select[name="passo-escrita"]', 'texto');
    await page.fill('[data-passo="4"] [name="passo-conteudo"]', 'Fico à disposição. MARCADOR-TELA-FIXO');
    await page.selectOption('[data-passo="4"] select[name="passo-anexo"]', 'apresentacao-ficticia.pdf');
    await page.fill('[data-passo="4"] input[name="passo-dias"]', '5');
    for (const [k, v] of [['objetivo', 'Agendar uma reunião de 20 minutos.'], ['quem', 'Escritório Fictício de planejamento.'], ['tom', 'Cordial e direto.'], ['regras', 'Nunca cite preço.']]) await page.fill(`#briefing-${k}`, v);
    await page.selectOption('select[data-tipo="recusa"]', 'agradecer e encerrar');
    await page.selectOption('select[data-tipo="objeção"]', 'mandar anexo');
    await page.selectOption('[data-linha-tipo="objeção"] select[name="anexo-do-tipo"]', 'catalogo-ficticio.pdf');
    await page.selectOption('select[data-tipo="pergunta"]', 'responder com modelo');
    await page.fill('[data-linha-tipo="pergunta"] [name="modelo-do-tipo"]', 'Modelo MARCADOR-TELA-MODELO: responda à pergunta e ofereça a reunião.');
    await page.selectOption('select[data-tipo="adiamento"]', 'esperar e retomar em data');
    await page.selectOption('select[data-tipo="abertura"]', 'propor o próximo passo do objetivo');
    await page.selectOption('#reuniao-forma', 'link');
    await page.fill('#reuniao-link', 'https://agenda-ficticia.test/MARCADOR-TELA-LINK');
    await page.selectOption('#sem-aceite-escolha', 'retirar');
    await page.fill('#sem-aceite-dias', '30');
    await clicar('#criar-campanha');
    const completa = (await motor('campanhas')).find((c) => c.nome === 'Campanha Ensaio Completa');
    const cp = completa ? completa.passos : [];
    const okCompleta = completa && !completa.ligada && completa.campos_preenchidos === completa.campos_total && cp.length === 4
      && cp[1].nota === 'Olá, MARCADOR-TELA-NOTA-COMPLETA.' && (cp[2].instrucao || '').includes('MARCADOR-TELA-INSTR') && !cp[2].texto && cp[2].anexo === 'catalogo-ficticio.pdf'
      && cp[3].tipo === 'acompanhamento' && cp[3].texto === 'Fico à disposição. MARCADOR-TELA-FIXO' && !cp[3].instrucao && cp[3].anexo === 'apresentacao-ficticia.pdf' && cp[3].dias === 5
      && completa.acoes_por_tipo['objeção'].acao === 'mandar anexo' && completa.acoes_por_tipo['objeção'].anexo === 'catalogo-ficticio.pdf' && (completa.acoes_por_tipo.pergunta.modelo || '').includes('MARCADOR-TELA-MODELO')
      && completa.acoes_por_tipo.recusa.acao === 'agradecer e encerrar' && completa.reuniao.forma === 'link' && completa.reuniao.link.includes('MARCADOR-TELA-LINK')
      && completa.sem_aceite.escolha === 'retirar' && completa.sem_aceite.dias === 30 && completa.briefing.regras === 'Nunca cite preço.';
    caso('CAMPANHA-inteira-pelos-campos', okCompleta && anexoVisto.includes('catalogo-ficticio.pdf') && anexoVisto.includes('bytes'),
      completa ? `criada só pelos campos e desligada: ${completa.campos_preenchidos} de ${completa.campos_total} campos; passo 3 com instrução e anexo, passo 4 com texto fixo e anexo; 5 tipos com ação; reunião por link; quem não aceita: retirar em 30 dias; anexo à vista: ${anexoVisto}` : 'a campanha não foi criada');
    const formaVolta = await page.inputValue('#reuniao-forma').catch(() => '');
    caso('CAMPANHA-campos-reabertos', formaVolta === 'link' && (await page.inputValue('select[data-tipo="objeção"]')) === 'mandar anexo' && (await page.inputValue('#sem-aceite-escolha')) === 'retirar',
      'reaberta, a campanha mostra nos próprios campos o que foi guardado');
    await clicar('#ligar-campanha'); await confirmarNoModal('ligar campanha');
    const ligouCompleta = (await page.locator('#estado-campanha').textContent()) === 'Ativado';
    await clicar('#desligar-campanha');
    caso('CAMPANHA-ligar-so-na-tela', ligouCompleta && (await page.locator('#estado-campanha').textContent()) === 'Desativado', 'a campanha completa liga e desliga pelo gesto da pessoa');
    await foto('02d-campanha-completa');

    // ----- o modal: abre, mede, prende o foco, não deixa clicar atrás, fecha pelos três caminhos -----
    {
      const desligadaAinda = async () => (await page.locator('#estado-campanha').textContent()) === 'Desativado';
      const focoEm = async () => page.evaluate(() => document.activeElement && (document.activeElement.id || document.activeElement.tagName));
      await page.focus('#ligar-campanha');
      await page.keyboard.press('Enter');
      await page.waitForTimeout(150);
      const abriu = await modalAberto();
      const titulo = (await page.locator('#modal-titulo').textContent()) || '';
      const texto = (await page.locator('#modal-texto').textContent()) || '';
      caso('MODAL-abre', abriu && titulo === 'Ligar a campanha' && texto.includes('Campanha Ensaio Completa') && !/\b0 pessoas/.test(texto) && (await focoEm()) === 'modal-cancelar',
        `gesto: Ligar abre o modal ${titulo} com o texto ${texto.slice(0, 70)}…; o foco começa em Cancelar`);
      await page.mouse.move(0, 0); await page.waitForTimeout(450);
      const medida = await medirModal(page);
      const iguais = medida.filter((x) => x.igual);
      fs.writeFileSync(path.join(telasDir, 'modal-medido.json'), JSON.stringify({ hora: new Date().toISOString(), janela: '1280×800', iguais: iguais.length, total: medida.length, valores: medida }, null, 1));
      caso('MODAL-medidas', iguais.length === medida.length, `${iguais.length} de ${medida.length} valores iguais à vigésima terceira medida${iguais.length < medida.length ? `; diferentes: ${medida.filter((x) => !x.igual).map((x) => `${x.o} (esperado ${x.esperado}, achado ${x.achado})`).join(' | ')}` : ''}`);
      await foto('09-modal');
      // o foco do teclado não sai do modal: Tab e Shift+Tab giram dentro dele
      const vistos = [];
      for (let k = 0; k < 7; k++) { await page.keyboard.press('Tab'); vistos.push(await page.evaluate(() => !!document.activeElement.closest('dialog#modal'))); }
      await page.focus('#modal-fechar');
      await page.keyboard.press('Shift+Tab');
      const voltaAoUltimo = await focoEm();
      caso('MODAL-prende-o-foco', vistos.every(Boolean) && voltaAoUltimo === 'modal-confirmar', `7 vezes Tab: o foco ficou dentro do modal ${vistos.filter(Boolean).length} de 7; Shift+Tab no primeiro vai ao último (${voltaAoUltimo})`);
      // o que está atrás não recebe clique
      const caixa = await page.evaluate(() => { const b = document.querySelector('#nova-campanha').getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; });
      const noPonto = await page.evaluate(({ x, y }) => { const el = document.elementFromPoint(x, y); return el ? (el.id || el.tagName) : null; }, caixa);
      await page.mouse.click(caixa.x, caixa.y);
      await page.waitForTimeout(200);
      const formNovo = await page.locator('#campanha-nome').inputValue().catch(() => null);
      caso('MODAL-nada-atras', noPonto === 'modal' && (await modalAberto()) && formNovo === 'Campanha Ensaio Completa' && (await desligadaAinda()),
        `clique em cima de Nova campanha, atrás do modal: o ponto é do modal (${noPonto}), o modal segue aberto e a página não mudou`);
      await clicar('#modal-cancelar');
      const r1 = !(await modalAberto()) && (await desligadaAinda()) && (await focoEm()) === 'ligar-campanha';
      await page.focus('#ligar-campanha'); await page.keyboard.press('Enter'); await page.waitForTimeout(150);
      await clicar('#modal-fechar');
      const r2 = !(await modalAberto()) && (await desligadaAinda()) && (await focoEm()) === 'ligar-campanha';
      await page.focus('#ligar-campanha'); await page.keyboard.press('Enter'); await page.waitForTimeout(150);
      await page.keyboard.press('Escape'); await page.waitForTimeout(150);
      const r3 = !(await modalAberto()) && (await desligadaAinda()) && (await focoEm()) === 'ligar-campanha';
      caso('MODAL-fecha-tres-caminhos', r1 && r2 && r3, `fecha sem ligar e devolve o foco ao Ligar: por Cancelar ${r1 ? 'sim' : 'NÃO'}, pelo botão de fechar ${r2 ? 'sim' : 'NÃO'}, pela tecla Esc ${r3 ? 'sim' : 'NÃO'}`);
      await clicar('#ligar-campanha'); await confirmarNoModal('ligar campanha');
      const ligou = (await page.locator('#estado-campanha').textContent()) === 'Ativado';
      await clicar('#desligar-campanha');
      caso('MODAL-confirmar', ligou && (await desligadaAinda()), 'gesto: o botão do ato (Ligar) no modal liga a campanha; desligada de novo, sem modal (desligar não pede confirmação)');
      // defeito plantado na medida: a entrelinha do texto trocada tem de aparecer como diferente
      await clicar('#ligar-campanha');
      const tag = await page.addStyleTag({ content: '.modal-texto { line-height: 17.5px !important; }' });
      await page.mouse.move(0, 0); await page.waitForTimeout(300);
      const mPlantado = await medirModal(page);
      await tag.evaluate((el) => el.remove());
      const dif = mPlantado.filter((x) => !x.igual);
      caso('MODAL-plantado-medida', dif.length === 1 && dif[0].o === 'texto: entrelinha', `entrelinha do texto plantada em 17.5px: ${mPlantado.length - dif.length} de ${mPlantado.length} iguais; o diferente: ${dif.map((x) => x.o).join(', ')}`);
      // defeito plantado no desenho: o modal estreito, com os botões numa linha só, tem de ser pego
      const tag2 = await page.addStyleTag({ content: '.modal { width: 150px !important; } .modal-botoes { flex-wrap: nowrap !important; }' });
      await page.waitForTimeout(120);
      const dPlantado = await medirDesenho(page);
      await tag2.evaluate((el) => el.remove());
      caso('MODAL-plantado-desenho', dPlantado.problemas.some((x) => x.tipo === 'fora-da-caixa' || x.tipo === 'texto-fora-da-caixa'), `modal plantado com 150px e os botões sem quebra: ${dPlantado.problemas.length} problemas acusados (${dPlantado.problemas.slice(0, 2).map((x) => x.tipo).join(', ')})`);
      await fecharModal();
    }

    // ----- «Trazer da busca do Sales Navigator» na lista de pessoas da campanha -----
    {
      const itens = [
        { nome: 'Lead Fictícia Um', cargo: 'Diretora fictícia', empresa: 'Empresa Modelo', local: 'Cidade Fictícia', lead_url: 'https://www.linkedin.com/sales/lead/ACwFICT01,NAME_SEARCH,AB01', perfil_url: 'https://www.linkedin.com/in/lead-ficticia-um' },
        { nome: 'Lead Fictício Dois', cargo: 'Sócio fictício', empresa: 'Empresa Exemplo', local: 'Cidade Modelo', lead_url: 'https://www.linkedin.com/sales/lead/ACwFICT02,NAME_SEARCH,AB02', perfil_url: 'https://www.linkedin.com/in/lead-ficticio-dois' },
        { nome: 'Ana Fictícia', cargo: 'Cargo Fictício', empresa: 'Empresa Teste', local: 'Cidade Fictícia', lead_url: 'https://www.linkedin.com/sales/lead/ACwFICT03,NAME_SEARCH,AB03', perfil_url: url('Ana Fictícia') },
      ];
      await ligacao({ roteiro: { sales: 'lista', itens }, zerar: true });
      await clicar('[data-aba="pessoas"]');
      const antes = (await motor('contatos')).length;
      await clicar('#trazer-busca');
      const res = (await page.locator('#resultado-busca').textContent().catch(() => '')) || '';
      const l = await ligacao();
      const depois = (await motor('contatos')).length;
      const naLista = await page.locator('#membros > li').count();
      const dois = (await motor('contatos')).find((c) => (c.chave || '').includes('lead-ficticio-dois')) || {};
      const entraram = (await page.locator('#busca-entraram').textContent().catch(() => '')) || '';
      const semEntrar = (await page.locator('#busca-sem-entrar').textContent().catch(() => '')) || '';
      const anaFora = (await page.locator('[data-sem-entrar="Ana Fictícia"]').textContent().catch(() => '')) || '';
      const deFora = semEntrar === 'Ficaram sem entrar (1):' && anaFora.includes('Ana Fictícia: já está ativo na campanha ') && (await page.locator('[data-sem-entrar="Ana Fictícia"] [data-forca]').count()) === 1;
      caso('BUSCA-sales-na-campanha', res === '3 pessoas lidas na busca: Lead Fictícia Um, Lead Fictício Dois, Ana Fictícia. 2 novas em Contatos, 1 já existia.' && entraram.includes('(2): Lead Fictícia Um, Lead Fictício Dois') && !TECNICO.some((x) => x.test(anaFora)) && depois === antes + 2 && naLista === 2 && deFora && dois.empresa === 'Empresa Exemplo' && l.ops.join(',') === 'ler_busca_sales,perfil_comum_do_lead,perfil_comum_do_lead,perfil_comum_do_lead',
        `gesto: Trazer da busca do Sales Navigator pela importação do motor para dentro da campanha: ${res}; ${entraram}; ${semEntrar} ${anaFora} (com Incluir à força: ${deFora ? 'sim' : 'NÃO'}); contatos ${antes} → ${depois}; ${naLista} na lista da campanha; cargo e empresa guardados (${dois.cargo}, ${dois.empresa}); pedidos à ligação: ${l.ops.join(', ')}`);
      await foto('02h-trazer-da-busca');
      await ligacao({ roteiro: { sales: 'sem-aba', itens: [] } });
    }

    // ----- FLUXO 2: criar campanha automaticamente, com a IA de mentira -----
    await clicar('#nova-campanha');
    await page.fill('#auto-descricao', 'Descrição MARCADOR-TELA-DESC: apresentar planejamento a donos de empresa.');
    await page.fill('#auto-publico', 'Sócios de empresas fictícias');
    await page.fill('#auto-regiao', 'Cidade Fictícia');
    await foto('02e-criar-automaticamente');
    await clicar('#criar-automatica');
    const auto = (await motor('campanhas')).find((c) => c.nome.includes('MARCADOR-TELA-AUTO'));
    caso('AUTO-criar', auto && !auto.ligada && auto.campos_preenchidos === auto.campos_total && auto.briefing.objetivo.includes('com a descrição') && (await page.inputValue('#campanha-nome')).includes('MARCADOR-TELA-AUTO')
      && (await page.locator('#estado-campanha').textContent()) === 'Desativado' && (await page.locator('[data-passo]').count()) === auto.passos.length,
      auto ? `a proposta abre com ${auto.campos_preenchidos} de ${auto.campos_total} campos preenchidos, desligada, nos próprios campos (${auto.passos.length} passos); o pedido levou a descrição` : `nada criado: ${await recado()}`);
    await page.fill('#briefing-objetivo', 'Objetivo editado MARCADOR-TELA-EDIT');
    await page.selectOption('#reuniao-forma', 'horarios');
    await page.fill('#reuniao-horarios', 'terças das 8h às 9h');
    await clicar('#guardar-campanha');
    const autoEd = (await motor('campanhas')).find((c) => c.id === (auto || {}).id) || {};
    caso('AUTO-editar', autoEd.briefing && autoEd.briefing.objetivo === 'Objetivo editado MARCADOR-TELA-EDIT' && autoEd.reuniao.forma === 'horarios' && !autoEd.ligada,
      'cada campo da proposta se edita antes de ligar; o que a pessoa editou é o que fica, e a campanha continua desligada');

    // ----- Fila do dia: montar, ver, dar o «ok» (gesto), enviar no ensaio -----
    await ir('fila');
    await clicar('#montar-fila');
    let itens = await page.locator('#fila-itens > li').count();
    caso('C23-fila-mostrada', itens === 4, `fila do dia com ${itens} itens (visitas de A para Ana, Bruno e Carla, e de B para Ana)`);
    // visitas não pedem «ok» (o motor decide): o botão fica apagado enquanto nada espera o «ok»
    caso('C23-so-o-que-pede-ok', (await page.locator('#ok-fila').count()) === 0 && (await page.locator('#nada-espera-ok').count()) === 1, 'só visitas na fila: nenhum botão do ok, e a tela diz que as visitas saem sozinhas (achado N3)');
    await motor('ensaio.rotina', { nome: 'enviar', vezes: 8, passo_minutos: 10 });
    await clicar('#montar-fila');
    await ir('fila');
    const textoFila = await textoDaTela();
    caso('C39-texto-inteiro', textoFila.includes('Olá, MARCADOR-TELA-NOTA.') && textoFila.includes('Convite'), 'a fila mostra o texto inteiro da nota de cada convite, para quem e a campanha');
    await foto('01-fila-do-dia');
    todosOsErrosDeEstilo.fila = await conferirTela(page, cdp, 'fila');

    // estilo estranho plantado: a conferência tem de pegar
    await page.addStyleTag({ content: '.cartao { box-shadow: rgba(0, 0, 0, 0.5) 0px 2px 6px 0px !important; } .cartao-titulo-18 { color: rgb(255, 0, 0) !important; }', });
    const coletava = COLETAR; COLETAR = false;
    const plantado = conferir(await lerEstilos(page));
    COLETAR = coletava;
    const pegou = plantado.some((x) => x.includes('rgba(0, 0, 0, 0.5) 0px 2px 6px 0px')) && plantado.some((x) => x.includes('rgb(255, 0, 0)'));
    caso('ESTILO-plantado', pegou, `estilo estranho plantado (sombra e cor vermelha): a conferência acusou ${plantado.length} valores sem origem, entre eles os dois plantados`);
    await page.reload(); await pronto();

    const antesDoOk = JSON.stringify(await ctlGet('/enviados'));
    await motor('ensaio.rotina', { nome: 'enviar', vezes: 3, passo_minutos: 10 });
    caso('C39-nada-sem-ok', !JSON.stringify(await ctlGet('/enviados')).includes('MARCADOR-TELA-NOTA') && !antesDoOk.includes('MARCADOR-TELA-NOTA'), 'antes do ok na tela, nenhum convite saiu');
    await clicar('#ok-fila');
    caso('D52-ok-fila-na-tela', (await recado()).includes('Ok dado'), `gesto: ok da fila: ${await recado()}`);
    await motor('ensaio.rotina', { nome: 'enviar', vezes: 8, passo_minutos: 10 });
    const enviados = await ctlGet('/enviados');
    caso('C39-saiu-igual', JSON.stringify(enviados).includes('MARCADOR-TELA-NOTA'), 'depois do ok na tela, a nota que saiu no LinkedIn de mentira é a mostrada');

    // ----- aceite e resposta de Ana no LinkedIn de mentira; o motor lê -----
    await ctl('/aceitar', { pessoa: ids['Ana Fictícia'] });
    await ctl('/responder', { pessoa: ids['Ana Fictícia'], texto: 'Obrigada pelo convite. MARCADOR-TELA-ANA' });
    await motor('ensaio.rotina', { nome: 'ler-respostas', vezes: 10, passo_minutos: 10 });

    // ----- Conversas -----
    await ir('conversas');
    t = await textoDaTela();
    caso('C26-01-conversas', t.includes('MARCADOR-TELA-ANA'), 'Conversas mostra a resposta de Ana, lida pelo motor no LinkedIn de mentira');
    await foto('04-conversas');
    todosOsErrosDeEstilo.conversas = await conferirTela(page, cdp, 'conversas');

    // ----- FLUXO 4: a resposta com tipo na fila; trocar o tipo antes do «ok» -----
    await ir('fila');
    const itemR = page.locator('#fila-itens > li[data-resposta]');
    const nR = await itemR.count();
    const textoR = nR ? await itemR.first().innerText() : '';
    caso('RESPOSTA-na-fila', nR === 1 && textoR.includes('Recusa') && textoR.includes('Agradecer e encerrar') && textoR.includes('MARCADOR-TELA-IA'),
      nR ? 'a resposta de Ana aparece com o tipo que a IA disse (Recusa), a ação (Agradecer e encerrar) e o texto, num item só' : `nenhuma resposta com tipo na fila; acontecimentos: ${JSON.stringify((await motor('registro')).eventos.filter((e) => /resposta|sugest|aviso/.test(e.tipo)).slice(0, 6).map((e) => [e.tipo, e.campanha_nome, e.detalhe]))}`);
    await foto('01b-fila-resposta');
    if (nR) {
      const antes = (await motor('fila')).itens.find((x) => x.tipo === 'classificada');
      await itemR.first().locator('select[name="trocar-tipo"]').selectOption('adiamento');
      await itemR.first().locator('input[name="retomar-em"]').fill('2026-12-10');
      await clicar('[data-trocar]');
      const depois = (await motor('fila')).itens.find((x) => x.tipo === 'classificada') || {};
      const txt = await page.locator('#fila-itens > li[data-resposta]').first().innerText().catch(() => '');
      caso('RESPOSTA-trocar-tipo', depois.tipo_resposta === 'adiamento' && depois.tipo_ia === 'recusa' && depois.acao_resposta === 'esperar e retomar em data' && depois.retomar_em === '2026-12-10' && depois.ficha !== antes.ficha && !depois.aprovada
        && txt.includes('Adiamento') && txt.includes('você trocou'),
        `gesto: trocar Recusa por Adiamento com a data: o item novo diz ${depois.acao_resposta} em ${depois.retomar_em}, o ok antigo caiu e a tela mostra a troca`);
      await page.locator('#fila-itens > li[data-resposta] select[name="trocar-tipo"]').first().selectOption('pergunta');
      await clicar('[data-trocar]');
    } else {
      caso('RESPOSTA-trocar-tipo', false, 'sem resposta com tipo, o gesto não foi exercido');
    }

    // ----- Fila: mensagem avulsa (sugestão) com «ok» próprio, se o motor preparou -----
    await ir('fila');
    await clicar('[data-aba-fila="avulsas"]');
    const avulsa = page.locator('[data-ok-avulsa]');
    if (await avulsa.count()) {
      await avulsa.first().click(); await pronto();
      caso('D52-ok-avulsa-na-tela', (await recado()).includes('Ok dado à mensagem'), `gesto: ok de mensagem avulsa: ${await recado()}`);
    } else {
      caso('D52-ok-avulsa-na-tela', false, 'o motor não preparou mensagem avulsa nesta cena; o gesto não foi exercido');
    }

    // ----- Contatos: tirar Davi da lista (gesto) e pô-lo em A -----
    await ir('contatos');
    await clicar('[data-tirar]'); await confirmarNoModal('tirar da lista de quem nunca contatar');
    caso('D52-tirar-nunca-na-tela', (await page.locator('#lista-nunca [data-tirar]').count()) === 0, 'gesto: tirar Davi da lista de quem nunca contatar');
    {
      const antes = (await motor('contatos')).length;
      await ligacao({ roteiro: { sales: 'escondida' } });
      await clicar('#trazer-busca-contatos');
      const esc = await recado();
      await foto('03b-busca-escondida');
      await ligacao({ roteiro: { sales: 'sem-aba' } });
      await clicar('#trazer-busca-contatos');
      const sem = await recado();
      caso('BUSCA-sales-escondida', esc.includes('A importação não terminou (2 de 25 pessoas lidas)') && esc.includes('não estava à vista') && esc.includes('Deixe a aba da busca na frente') && esc.includes('Nada foi trazido') && sem.includes('Nenhuma busca de pessoas aberta') && (await motor('contatos')).length === antes,
        `gesto: Trazer da busca do Sales Navigator em Contatos com a busca escondida: ${esc}; sem busca aberta: ${sem.slice(0, 70)}…; nenhum contato novo`);
    }
    await foto('03-contatos');
    todosOsErrosDeEstilo.contatos = await conferirTela(page, cdp, 'contatos');

    // ----- Regras: regra livre, número de erro (gesto), envio direto (gesto) -----
    await ir('regras');
    await clicar('[data-secao="ia"]');
    await page.fill('#nova-regra', 'Assine como Equipe Modelo.');
    await clicar('#criar-regra');
    caso('C26-01-regras', (await textoDaTela()).includes('Assine como Equipe Modelo.'), 'regra de texto livre criada e listada');
    await clicar('[data-secao="seguranca"]');
    await page.fill('[data-item="erro-maximo"] input[name="erro-maximo"]', '25');
    await clicar('[data-item="erro-maximo"] [data-guardar]');
    // passo 6: o ajuste tem a página dele; o número guardado reabre no campo dela
    caso('D52-numero-de-erro-na-tela', (await page.inputValue('[data-item="erro-maximo"] input[name="erro-maximo"]')) === '25', 'gesto: mudar o número de erro para 25%');
    await foto('05-regras');
    todosOsErrosDeEstilo.regras = await conferirTela(page, cdp, 'regras');
    await motor('ensaio.taxa', { erros: 1, total: 10 });
    await ir('campanhas');
    await clicar('[data-campanha]:has-text("Campanha Ensaio A")');
    await clicar('#ligar-direto'); await confirmarNoModal('ligar o envio direto');
    t = await textoDaTela();
    const camps = await motor('campanhas');
    caso('C32-03-direto-na-tela', camps.find((c) => c.nome === 'Campanha Ensaio A').modo === 'direto' && camps.find((c) => c.nome === 'Campanha Ensaio B').modo === 'aprovacao', `gesto: ligar o envio direto de A; B continua pedindo ok (${await recado()})`);
    await clicar('#desligar-direto');
    await clicar('[data-aba="numeros"]');
    // números batem com o registro
    const a = camps.find((c) => c.nome === 'Campanha Ensaio A');
    const nTela = await page.locator('#numeros').innerText();
    caso('C27-numeros-na-tela', nTela.includes(String(a.numeros.enviados)) && a.numeros.enviados >= 1, `números de A na tela: ${nTela.replace(/\s+/g, ' ')}`);
    await foto('02-campanhas');
    todosOsErrosDeEstilo.campanhas = await conferirTela(page, cdp, 'campanhas');
    // C26-02: desligar A na tela; B segue
    await clicar('#desligar-campanha');
    const c2 = await motor('campanhas');
    caso('C26-02-desligar-uma', !c2.find((c) => c.nome === 'Campanha Ensaio A').ligada && c2.find((c) => c.nome === 'Campanha Ensaio B').ligada, 'desligar A na tela não desliga B');
    await clicar('#ligar-campanha'); await confirmarNoModal('ligar campanha');

    // ----- Registro -----
    await ir('registro');
    t = await textoDaTela();
    caso('C26-01-registro', t.includes('Convite para') && t.includes('Escrito por você') && t.includes('MARCADOR-TELA-NOTA'), 'Registro mostra o que saiu, quando, para quem e quem escreveu');
    await page.click('#exportar');
    await page.waitForFunction(() => (document.getElementById('planilha') || { value: '' }).value.length > 0, null, { timeout: 15000 });
    const csv = await page.locator('#planilha').inputValue();
    const linhasContato = NOMES.filter((n) => csv.includes(ids[n])).length;
    caso('C28-02-exportar-na-tela', linhasContato === 4 && csv.includes('MARCADOR-TELA-ANA'), `planilha pela tela: ${linhasContato} de 4 contatos; resposta de Ana: ${csv.includes('MARCADOR-TELA-ANA') ? 'sim' : 'não'}; nota do convite: ${csv.includes('MARCADOR-TELA-NOTA') ? 'sim' : 'não (a planilha leva mensagens, D45)'}`);
    await foto('06-registro');
    todosOsErrosDeEstilo.registro = await conferirTela(page, cdp, 'registro');

    // ----- Busca global na barra do topo: contato, campanha, conversa -----
    await page.fill('#busca input', 'Ana');
    await page.waitForSelector('#resultados-busca', { timeout: 10000 });
    const achouAna = (await page.locator('#resultados-busca').innerText()).includes('Ana Fictícia');
    await page.fill('#busca input', 'Ensaio A');
    await page.waitForFunction(() => (document.getElementById('resultados-busca') || {}).innerText?.includes('Campanha Ensaio A'), null, { timeout: 10000 });
    await page.click('#resultados-busca .linha-que-abre'); await pronto();
    caso('BUSCA-global', achouAna && (await page.locator('#estado-campanha').count()) === 1 && (await textoDaTela()).includes('Campanha Ensaio A'), 'a busca do topo acha o contato e a campanha; um clique abre a campanha');
    const recusa = await new Promise((ok) => { const c = net.connect(pPonte, '127.0.0.1', () => c.write('GET / HTTP/1.1\r\nHost: outro-nome.test\r\nConnection: close\r\n\r\n')); let b = ''; c.on('data', (d) => { b += d; }); c.on('end', () => ok(b.split('\r\n')[0])); c.on('error', () => ok('erro')); });
    caso('LOCAL-host', recusa.includes('403'), `pedido com outro nome de máquina no cabeçalho é recusado: ${recusa}`);

    // ----- Parar tudo e soltar (gesto) -----
    await clicar('#parar-tudo');
    const parado = await motor('ensaio.rotina', { nome: 'montar-fila', vezes: 1 });
    caso('C26-03-parar-tudo', JSON.stringify(parado).includes('parar tudo') && (await textoDaTela()).includes('Sistema desativado'), 'a chave no topo para tudo: a rotina não anda');
    await foto('08-parar-tudo');
    await clicar('#soltar-tudo'); await confirmarNoModal('soltar o parar tudo');
    caso('D52-soltar-na-tela', (await page.locator('#parar-tudo').count()) === 1, 'gesto: soltar o parar tudo');

    // ----- Parada por verificação e volta (gesto) -----
    await ir('campanhas');
    await clicar('[data-campanha]:has-text("Campanha Ensaio A")');
    await clicar('[data-aba="pessoas"]');
    await page.fill('#colar-na-campanha', url('Davi Teste'));
    await clicar('#por-na-campanha');
    await ir('fila');
    await clicar('#montar-fila');
    await ctl('/avisos', { verificacao: true });
    await motor('ensaio.rotina', { nome: 'enviar', vezes: 3, passo_minutos: 10 });
    await ir('avisos');
    t = await textoDaTela();
    const temLimite = t.includes('O LinkedIn pediu verificação');
    await foto('07-avisos');
    todosOsErrosDeEstilo.avisos = await conferirTela(page, cdp, 'avisos');
    if (temLimite) {
      await ctl('/avisos', { verificacao: false });
      await clicar('#mandar-voltar');
      const e = await motor('estado');
      caso('D52-voltar-na-tela', !e.parada, 'gesto: mandar voltar depois da parada por verificação');
    } else {
      caso('D52-voltar-na-tela', false, 'a cena não produziu a parada por verificação; o gesto não foi exercido');
    }

    // ----- C26-01: as seis partes com dado do ensaio -----
    const achou = {};
    for (const [area, prova] of [['contatos', ids['Ana Fictícia']], ['campanhas', 'Campanha Ensaio A'], ['regras', 'Assine como Equipe Modelo.'], ['fila', 'Fila do dia'], ['conversas', 'MARCADOR-TELA-ANA'], ['registro', 'Convite para']]) {
      await ir(area);
      if (area === 'regras') await clicar('[data-secao="ia"]');
      achou[area] = (await textoDaTela()).includes(prova);
    }
    caso('C26-01', Object.values(achou).every(Boolean), `as seis partes, cada uma com um dado do ensaio: ${JSON.stringify(achou)}`);

    // ----- o mesmo motor por comando (o programa do motor, que sempre se diz «Comando») -----
    const cli = path.join(casa, 'motor', 'target', 'debug', 'prospeccao');
    if (fs.existsSync(cli)) {
      const rodar = (...a) => spawnSync(cli, ['--dados', dados, ...a], { encoding: 'utf8' });
      const lista = rodar('campanhas', 'listar');
      caso('C28-01-mesmo-estado', lista.status === 0 && lista.stdout.includes('Campanha Ensaio A') && lista.stdout.includes('Campanha Ensaio B'), 'as campanhas criadas na tela aparecem na lista por comando');
      const itensCli = rodar('itens', 'listar').stdout;
      const tipos = ['campanha:', 'modo-envio:', 'regra:', 'rotina:', 'limite-convites', 'horario', 'pausa', 'nunca-contatar', 'erro-maximo', 'parar-tudo'];
      caso('C31-01-lista-por-comando', tipos.every((x) => itensCli.includes(x)), `o comando lista ${tipos.length} de ${tipos.length} tipos de item que a tela mostra; o briefing da campanha NÃO é listado (falta no motor)`);
      const antes = await motor('campanhas');
      const r1 = rodar('itens', 'ligar', '--item', 'modo-envio:Campanha Ensaio B');
      const r2 = rodar('fila', 'aprovar', '--impressao', 'qualquer');
      const depois = await motor('campanhas');
      caso('C72-comando-recusa', r1.status !== 0 && r2.status !== 0 && JSON.stringify(antes) === JSON.stringify(depois), `por comando: ligar o envio direto e o ok da fila recusados e nada mudou (${(r1.stderr || r1.stdout).trim().slice(0, 90)})`);
      await ir('campanhas');
      await clicar('[data-campanha]:has-text("Campanha Ensaio B")');
      await clicar('#ligar-direto'); await confirmarNoModal('ligar o envio direto');
      caso('C72-01-na-tela', (await motor('campanhas')).find((c) => c.nome === 'Campanha Ensaio B').modo === 'direto', 'o mesmo ato, na tela, vale: B em envio direto');
      await clicar('#desligar-direto');
    } else {
      caso('C28-01-mesmo-estado', false, 'o programa de comando do motor não está compilado; parte não rodou');
    }

    // ----- C26-04, segunda metade: L desligada, objetivo apagado, não religa -----
    await ir('campanhas');
    await clicar('[data-campanha]:has-text("Campanha Ensaio B")');
    await clicar('#desligar-campanha');
    await clicar('[data-aba="campanha"]');
    await page.fill('#briefing-objetivo', '');
    await clicar('#guardar-campanha');
    const motivo3 = (await page.locator('#motivo-nao-liga').textContent().catch(() => '')) || '';
    caso('C26-04-religar-sem-objetivo', (await page.locator('#estado-campanha').textContent()) === 'Desativado' && motivo3.includes('Falta o objetivo') && (await ligarDizOQueFalta('Falta o objetivo')),
      'com o objetivo apagado, a campanha desligada não religa, e a tela diz por quê antes do gesto');

    // ----- quem não aceita: passado o prazo de A (retirar em 1 dia), a retirada do convite vem para a fila -----
    await motor('ensaio.relogio', { adiantar_minutos: 2 * 24 * 60 });
    await ir('fila');
    const montou = await motor('fila.montar');
    await ir('fila');
    await clicar('[data-aba-fila="sair"]');
    const retiradas = await page.locator('#fila-itens > li[data-retirada]').count();
    caso('RETIRADA-na-fila', retiradas >= 1 && (await textoDaTela()).includes('Retirada do convite'), `passado o prazo, ${retiradas} retirada(s) de convite esperam o ok na Fila do dia (montar: ${JSON.stringify(montou).slice(0, 160)}; membros de A: ${JSON.stringify((await membrosA()).map((m) => [m.estado, !!m.convite_em, !!m.aceite_em]))})`);
    await foto('01c-fila-retirada');

    // ----- FLUXO 3, segunda metade: pôr de volta e encerrar -----
    await ir('campanhas');
    await clicar(`[data-campanha="${campA.id}"]`);
    await clicar('[data-aba="pessoas"]');
    const carla = (await membrosA()).find((m) => m.chave && m.chave.includes(ids['Carla Modelo']));
    await clicar(`[data-selecionar="${carla.contato}"]`); await clicar('#tirar-selecionados');
    await clicar(`[data-selecionar="${carla.contato}"]`); await clicar('#por-de-volta');
    await foto('02f-escolha-ao-por-de-volta');
    await confirmarNoModal('pôr de volta na campanha', 'encerrar');
    const carla2 = (await membrosA()).find((m) => m.contato === carla.contato);
    caso('MEMBRO-encerrar-na-tela', carla2.estado === 'encerrado' && carla2.dentro, `gesto: tirar Carla e pô-la de volta com Encerrar: fica marcada na lista, sem mais passos (${carla2.estado})`);

    // ----- Regras: as escolhas em aberto, trocáveis só na tela -----
    await ir('regras');
    await clicar('[data-secao="abertas"]');
    const linhasEsc = await page.locator('[data-escolha]').count();
    await page.locator('[data-escolha="P39"] select').selectOption('nosso-toque');
    await clicar('[data-guardar-escolha="P39"]');
    const p39 = (await motor('perguntas')).find((x) => x.pergunta === 'P39');
    // (ordem prospeccao-desenho-cortes-e-funcao@1, passos 3 e 4: o valor de agora aparece uma vez, na caixa de escolha)
    const txtEsc = `Hoje: ${await page.$eval('[data-escolha="P39"] select', (x) => x.options[x.selectedIndex].text)}`;
    caso('ESCOLHAS-na-tela', linhasEsc === 7 && p39.em_vigor === 'nosso-toque' && txtEsc.includes('Hoje: Do seu último contato'), `${linhasEsc} escolhas em aberto, cada uma dita em português; trocar a da espera pela tela vale no motor (${p39.em_vigor})`);
    await page.locator('[data-escolha="P39"] select').selectOption('mais-recente');
    await clicar('[data-guardar-escolha="P39"]');
    await foto('05b-escolhas-em-aberto');

    // ----- endereço com acento: colado com «%c3%a9», aparece legível na lista de contatos -----
    await ir('contatos');
    await page.fill('#colar-contatos', 'https://www.linkedin.com/in/jos%C3%A9-amostra-ficticio');
    await clicar('#importar');
    const enderecos = await page.locator('#lista-contatos [data-endereco]').allInnerTexts();
    caso('ENDERECO-com-acento', enderecos.some((x) => x.includes('josé-amostra-ficticio')) && !enderecos.some((x) => /%c3/i.test(x)), `o endereço colado com o acento codificado aparece legível: ${enderecos.find((x) => x.includes('amostra')) || 'não achado'}`);

    // ----- dados longos (C26-08): campanha de 80 caracteres, contato de 60, fila comprida -----
    const extra = [];
    const rLongo = await ctl('/pessoas', { nome: NOME60, grau: 2, titulo: 'Diretora Fictícia de Planejamento Patrimonial e Sucessório' });
    extra.push(`https://www.linkedin-de-mentira.test/in/${rLongo.pessoa.id}`);
    for (let k = 5; k <= 30; k++) { const r = await ctl('/pessoas', { nome: `Pessoa Fictícia ${String(k).padStart(2, '0')}`, grau: 2, titulo: 'Cargo Fictício' }); extra.push(`https://www.linkedin-de-mentira.test/in/${r.pessoa.id}`); }
    const idLongo = (await motor('campanha.criar', { nome: NOME80, passos: [{ tipo: 'visitar', dias: 0 }], objetivo: 'Medir o desenho com dados longos.' })).id;
    await motor('contatos.importar', { texto: extra.join('\n'), campanha: idLongo });
    await ir('campanhas');
    await clicar(`[data-campanha="${idLongo}"]`);
    await clicar('#ligar-campanha'); await confirmarNoModal('ligar campanha');
    await motor('ensaio.rotina', { nome: 'enviar', vezes: 2, passo_minutos: 10 });
    await ir('fila');
    const montou2 = await motor('fila.montar');
    await ir('fila');
    await clicar('[data-aba-fila="sair"]');
    const nFila = await page.locator('#fila-itens > li').count();
    caso('DADOS-longos', NOME80.length === 80 && NOME60.length === 60 && nFila >= 20, `campanha com nome de ${NOME80.length} caracteres, contato de ${NOME60.length}, fila com ${nFila} itens (montar: ${JSON.stringify(montou2).slice(0, 160)})`);

    // ----- desligada de novo pela tela: nada lê nem sai (a ligação de ensaio conta 0 pedidos) -----
    {
      await ir('regras'); await clicar('[data-secao="acesso"]');
      await clicar('#desligar-acesso');
      await ligacao({ zerar: true, roteiro: { sales: 'lista' } });
      const enviadosAntes = JSON.stringify(await ctlGet('/enviados'));
      await ir('fila'); await clicar('#montar-fila');
      for (const r of ['enviar', 'ler-respostas']) await motor('ensaio.rotina', { nome: r, vezes: 2, passo_minutos: 10 });
      const busca = await motor('busca.trazer', {}).then(() => 'trouxe').catch((e) => e.message);
      await ir('campanhas'); await clicar(`[data-campanha="${campA.id}"]`); await clicar('[data-aba="pessoas"]');
      const apagado = (await page.locator('#trazer-busca[disabled]').count()) === 1 && ((await page.locator('[data-ajuda-busca]').textContent()) || '').includes('desligado');
      const l = await ligacao();
      caso('ACESSO-desligado-nada-sai', l.pedidos_ao_acesso === 0 && l.pedidos_a_ligacao === 0 && l.acesso_no_motor === 'desligado' && JSON.stringify(await ctlGet('/enviados')) === enviadosAntes && busca.includes('desligado') && apagado,
        `gesto: Desligar o acesso; depois, montar a fila, enviar e ler respostas (2 vezes cada) e trazer da busca: ${l.pedidos_ao_acesso} pedidos ao acesso, ${l.pedidos_a_ligacao} à ligação de ensaio, nada novo no LinkedIn de mentira; o botão da busca fica apagado e diz por quê`);
      await ir('regras'); await clicar('[data-secao="acesso"]');
      await clicar('#ligar-acesso');
      await ligacao({ roteiro: { sales: 'sem-aba' } });
    }

    // ----- D80 e as onze dificuldades de uso da montagem de campanhas pela tela, cada uma pelos próprios controles -----
    {
      const contar = async (nome) => (await motor('campanhas')).filter((c) => c.nome === nome).length;
      const idDaCampanhaAberta = async () => Number(await page.locator('[data-campanha][aria-current="true"]').getAttribute('data-campanha'));
      // (1) o clique que a rolagem desvia: apertar «Criar campanha», a página rolar 176 px (a medida) e soltar no
      // mesmo ponto da janela, que já é outro elemento; tem de criar UMA campanha e dizer o resultado à vista
      await ir('campanhas'); await clicar('#nova-campanha');
      await page.fill('#campanha-nome', 'Campanha Ensaio Rolagem');
      await page.fill('#sem-aceite-dias', '14');
      // (ordem prospeccao-desenho-cortes-e-funcao@1: a página ficou mais curta sem os blocos de explicação; numa janela mais
      // baixa o botão fica abaixo da dobra de novo, e a rolagem medida de 176 px cabe, como antes)
      const tamanhoAntes = page.viewportSize(); await page.setViewportSize({ width: tamanhoAntes.width, height: 560 });
      const bt = page.locator('#criar-campanha');
      await bt.scrollIntoViewIfNeeded();
      const cx = await bt.boundingBox();
      const px = cx.x + cx.width / 2; const py = cx.y + cx.height / 2;
      await page.mouse.move(px, py); await page.mouse.down();
      const rol0 = await page.evaluate(() => Math.round(window.scrollY));
      await page.evaluate(() => window.scrollBy(0, -176));
      await page.waitForTimeout(80);
      const rol1 = await page.evaluate(() => Math.round(window.scrollY));
      const noSoltar = await page.evaluate(({ x, y }) => { const el = document.elementFromPoint(x, y); return el && el.closest('#criar-campanha') ? 'o botão' : (el ? (el.id || el.getAttribute('name') || el.className || el.tagName) : 'nada'); }, { x: px, y: py });
      await page.mouse.up(); await pronto();
      const criadasRol = await contar('Campanha Ensaio Rolagem');
      const rec = page.locator('#recado');
      const recTxt = (await rec.textContent().catch(() => '')) || '';
      const aVista = await rec.evaluate((el) => { const r = el.getBoundingClientRect(); return r.top >= 0 && r.bottom <= window.innerHeight; }).catch(() => false);
      caso('CLIQUE-rolagem-cria', rol0 - rol1 === 176 && noSoltar !== 'o botão' && criadasRol === 1 && recTxt.includes('Campanha criada') && aVista,
        `apertar Criar campanha, a página rolar de ${rol0} para ${rol1} e soltar no mesmo ponto da janela (agora em ${noSoltar}): ${criadasRol} campanha criada, e o recado ${recTxt} à vista`);
      await page.setViewportSize(tamanhoAntes);
      const idRol = await idDaCampanhaAberta();
      // arrastar para longe do botão não é clique; um clique comum cria uma vez só
      await clicar('#nova-campanha');
      await page.fill('#campanha-nome', 'Campanha Ensaio Arrasto');
      const cx2 = await page.locator('#criar-campanha').boundingBox();
      await page.mouse.move(cx2.x + cx2.width / 2, cx2.y + cx2.height / 2); await page.mouse.down();
      await page.mouse.move(cx2.x + cx2.width / 2 - 60, cx2.y + cx2.height / 2 - 60, { steps: 4 }); await page.mouse.up();
      await page.waitForTimeout(400);
      const arrasto = await contar('Campanha Ensaio Arrasto');
      await clicar('#criar-campanha');
      const umaSo = await contar('Campanha Ensaio Arrasto');
      caso('CLIQUE-arrasto-e-clique-comum', arrasto === 0 && umaSo === 1, `apertar e arrastar para longe do botão: ${arrasto} criadas; depois, um clique comum: ${umaSo} criada (nenhuma em dobro)`);
      // sem nome, o motor recusa: o recado do motivo aparece à vista, mesmo com o botão no fim da página
      await clicar('#nova-campanha');
      await page.fill('#briefing-objetivo', 'Objetivo digitado antes do erro.');
      await page.fill('#sem-aceite-dias', '14');
      await page.locator('#criar-campanha').scrollIntoViewIfNeeded();
      await clicar('#criar-campanha');
      const erroVisto = await page.locator('p.recado.erro').evaluate((el) => { const r = el.getBoundingClientRect(); return { t: el.textContent, ok: r.top >= 0 && r.bottom <= window.innerHeight }; }).catch(() => ({ t: '', ok: false }));
      const ficouDigitado = (await page.inputValue('#briefing-objetivo')) === 'Objetivo digitado antes do erro.';
      caso('CLIQUE-sem-criar-diz-por-que', erroVisto.ok && erroVisto.t.startsWith('Não deu certo') && ficouDigitado, `Criar campanha sem nome, com o botão no fim da página: o recado ${erroVisto.t} aparece à vista, e o que foi digitado continua no formulário: ${ficouDigitado ? 'sim' : 'NÃO'}`);

      // (2) a marca do nome no texto fixo: o motor não troca nada no texto fixo; a tela diz isso e aponta o caminho
      await page.fill('#campanha-nome', 'Campanha Ensaio Campos');
      await clicar('#acrescentar-passo');
      const p3 = { tipo: await page.inputValue('[data-passo="3"] select[name="passo-tipo"]'), dias: await page.inputValue('[data-passo="3"] input[name="passo-dias"]') };
      await clicar('#acrescentar-passo');
      const p4 = { tipo: await page.inputValue('[data-passo="4"] select[name="passo-tipo"]'), dias: await page.inputValue('[data-passo="4"] input[name="passo-dias"]') };
      await page.fill('[data-passo="4"] input[name="passo-dias"]', '6');
      await clicar('#acrescentar-passo');
      const p5 = { tipo: await page.inputValue('[data-passo="5"] select[name="passo-tipo"]'), dias: await page.inputValue('[data-passo="5"] input[name="passo-dias"]') };
      caso('PASSO-novo-segue-o-anterior', p3.tipo === 'mensagem' && p4.tipo === 'acompanhamento' && p4.dias === '3' && p5.tipo === 'acompanhamento' && p5.dias === '6',
        `Acrescentar passo depois do convite: ${p3.tipo} (${p3.dias} dia); depois da mensagem: ${p4.tipo} (${p4.dias} dias); depois de um acompanhamento de 6 dias: ${p5.tipo} (${p5.dias} dias)`);
      await page.selectOption('[data-passo="4"] select[name="passo-escrita"]', 'texto');
      await page.fill('[data-passo="4"] [name="passo-conteudo"]', 'Fico à disposição para conversar.');
      const ajudaFixo = await explicacaoDe(page, 'passo-texto', '[data-passo="4"]');
      const contaFixo = (await page.locator('[data-passo="4"] [data-contador]').textContent()) || '';
      // a marca do nome oferecida pelo botão, no fim do texto (o cursor estava no fim), e contada
      await page.click('[data-passo="4"] [data-explica="passo-texto"] [data-marca-nome]');
      const comMarca = await page.inputValue('[data-passo="4"] [name="passo-conteudo"]');
      const contaMarca = (await page.locator('[data-passo="4"] [data-contador]').textContent()) || '';
      const naNota = await page.locator('[data-explica="passo-nota"] [data-marca-nome]').count();
      const ajudaNota = await explicacaoDe(page, 'passo-nota');
      await page.fill('[data-passo="4"] [name="passo-conteudo"]', 'Fico à disposição para conversar.');
      caso('MARCA-oferecida-na-tela', contaFixo === '33 caracteres' && comMarca === 'Fico à disposição para conversar.{nome}' && contaMarca === '39 caracteres' && naNota >= 1
        && ajudaFixo.includes('{nome}') && ajudaFixo.includes('volta para você') && ajudaNota.includes('{nome}') && ajudaNota.includes('volta para você'),
        `o botão Pôr o primeiro nome da pessoa pôs a marca: ${comMarca} (${contaMarca}); a nota do convite tem o botão (${naNota}); o texto fixo explica: ${ajudaFixo.slice(0, 120)}…`);
      // (3) o contador da nota do convite, com o limite, como o contador da página de verdade («N de 300»)
      const est0 = await motor('estado');
      const lim = est0.limite_nota || (/^premium/.test(est0.tipo_conta || '') ? 300 : (/^gratis/.test(est0.tipo_conta || '') ? 200 : null));
      const nota150 = 'N'.repeat(150);
      await page.fill('[data-passo="2"] [name="passo-nota"]', nota150);
      const conta150 = (await page.locator('[data-passo="2"] [data-contador]').textContent()) || '';
      let passou = conta150 === (lim ? `150 de ${lim}` : '150 caracteres');
      let detalhe = `nota com 150 caracteres: ${conta150} (limite da conta: ${lim || 'não lido'})`;
      if (lim) {
        await page.fill('[data-passo="2"] [name="passo-nota"]', 'N'.repeat(lim + 1));
        const acima = await page.locator('[data-passo="2"] [data-contador]').evaluate((el) => ({ t: el.textContent, erro: el.classList.contains('erro'), cor: getComputedStyle(el).color }));
        passou = passou && acima.t === `${lim + 1} de ${lim}` && acima.erro && acima.cor === 'rgb(203, 17, 45)';
        detalhe += `; com ${lim + 1}: ${acima.t} na cor de erro (${acima.cor})`;
        await page.fill('[data-passo="2"] [name="passo-nota"]', '');
      }
      caso('CONTADOR-nota-e-mensagem', passou, detalhe);
      // (4) as caixas de texto crescem com o texto (as regras do patrimônio tinham 2.924 caracteres em 3 linhas)
      const regrasLongas = Array.from({ length: 34 }, (_, k) => `${k + 1}. Regra fictícia de ensaio número ${k + 1}, sem dado de ninguém, só para medir a caixa.`).join('\n');
      await page.fill('#briefing-regras', regrasLongas);
      const caixa = await page.locator('#briefing-regras').evaluate((el) => ({ altura: el.clientHeight, conteudo: el.scrollHeight }));
      caso('CAIXA-cresce-com-o-texto', caixa.conteudo <= caixa.altura + 1 && caixa.altura > 400, `regras com ${regrasLongas.length} caracteres: a caixa tem ${caixa.altura} px para ${caixa.conteudo} px de texto, sem rolar dentro dela`);
      // (5) uma opção só para passar a conversa
      const opcoesRecusa = await page.locator('select[data-tipo="recusa"] option').allInnerTexts();
      // (achado N1) o tipo ainda sem escolha aparece como «Nenhuma escolha», o estado de nada escolhido, como nos outros
      // campos do formulário; a ação de passar a conversa continua uma opção só
      caso('OPCAO-passar-uma-so', opcoesRecusa.filter((x) => x.startsWith('Passar a conversa para você')).length === 1 && !opcoesRecusa.some((x) => x.includes('sem escolha')) && (await page.inputValue('select[data-tipo="recusa"]')) === '',
        `as opções de cada tipo: ${opcoesRecusa.join(' | ')}`);
      // (6) o título do modelo de resposta (e do anexo)
      await page.selectOption('select[data-tipo="pergunta"]', 'responder com modelo');
      await page.fill('[data-linha-tipo="pergunta"] [name="modelo-do-tipo"]', 'Boa pergunta. Respondo na conversa de 20 minutos.');
      const rotModelo = await page.locator('[data-linha-tipo="pergunta"] label.rotulo').allInnerTexts();
      await page.selectOption('select[data-tipo="objeção"]', 'mandar anexo');
      const rotAnexo = await page.locator('[data-linha-tipo="objeção"] label.rotulo').allInnerTexts();
      caso('MODELO-com-titulo', rotModelo.includes('Modelo da resposta') && rotAnexo.includes('Anexo a mandar'), `rótulos visíveis, também com o texto digitado: ${rotModelo.join(', ')} e ${rotAnexo.join(', ')}`);
      // (7) o link serve para reunião e inscrição, e avisa quando não é endereço
      const bloco = (await page.locator('p.forte:has-text("Como a pessoa marca")').textContent()) || '';
      await page.selectOption('#reuniao-forma', 'link');
      const opLink = await page.locator('#reuniao-forma option[value="link"]').textContent();
      await page.fill('#reuniao-link', '⟦link de inscrição do encontro⟧');
      const aviso1 = await page.locator('#aviso-link').evaluate((el) => ({ t: el.textContent, erro: el.classList.contains('erro') }));
      await page.fill('#reuniao-link', 'https://inscricao-ficticia.test/encontro');
      const aviso2 = await page.locator('#aviso-link').evaluate((el) => ({ t: el.textContent, erro: el.classList.contains('erro') }));
      caso('LINK-reuniao-ou-inscricao', bloco.includes('Como a pessoa marca') && opLink.includes('agenda, inscrição ou outro') && aviso1.erro && aviso1.t.includes('não é um endereço') && !aviso2.erro,
        `bloco ${bloco}, opção ${opLink}; com ⟦link de inscrição do encontro⟧: ${aviso1.t}; com um endereço, sem aviso`);
      // (11) subir o anexo no próprio passo: o arquivo fica disponível e já escolhido no passo, e o resto do formulário fica
      await page.setInputFiles('[data-passo="3"] input[name="passo-arquivo"]', { name: 'isca-ficticia.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 isca de ensaio') });
      await pronto();
      const anexoP3 = await page.inputValue('[data-passo="3"] select[name="passo-anexo"]');
      const ficou = (await page.inputValue('#campanha-nome')) === 'Campanha Ensaio Campos' && (await page.inputValue('#reuniao-link')) === 'https://inscricao-ficticia.test/encontro' && (await page.inputValue('[data-passo="4"] [name="passo-conteudo"]')) === 'Fico à disposição para conversar.';
      caso('ANEXO-no-proprio-passo', anexoP3 === 'isca-ficticia.pdf' && ficou && (await motor('anexos')).some((a) => a.nome === 'isca-ficticia.pdf'),
        `gesto: Subir um arquivo para este passo no passo 3: o arquivo fica disponível e escolhido ali (${anexoP3}); nome, link e texto do passo 4 continuam como digitados: ${ficou ? 'sim' : 'NÃO'}`);
      await page.selectOption('[data-linha-tipo="objeção"] select[name="anexo-do-tipo"]', 'isca-ficticia.pdf');
      await page.selectOption('#sem-aceite-escolha', 'sair');
      await clicar('#criar-campanha');
      const idCampos = await idDaCampanhaAberta();
      const cc = (await motor('campanhas')).find((c) => c.id === idCampos) || {};
      // (8) a lista dos campos que faltam
      const faltam = (await page.locator('#campos-que-faltam').textContent().catch(() => '')) || '';
      caso('CAMPOS-que-faltam', cc.campos_vazios && cc.campos_vazios.length > 0 && faltam.startsWith('Falta preencher:') && cc.campos_vazios.every((k) => faltam.includes({ objetivo: 'Objetivo da campanha', quem: 'Quem você é', tom: 'Tom de voz', acoes_por_tipo: 'O que fazer com cada tipo de resposta', reuniao: 'Como a pessoa marca', sem_aceite: 'Quem não aceita o convite', regras: 'Regras só desta campanha', passos: 'Passos', nome: 'Nome' }[k])) && cc.passos.length === 5 && cc.passos[2].anexo === 'isca-ficticia.pdf' && cc.reuniao.forma === 'link' && !(cc.acoes_por_tipo.recusa),
        `${cc.campos_preenchidos} de ${cc.campos_total}: a tela diz ${faltam} (o motor: ${(cc.campos_vazios || []).join(', ')}); passar a conversa não escolhido não fica guardado como escolha`);
      // (9) o registro diz o que aconteceu, e «Guardar» sem mudança não registra nada
      const evDe = async (id) => (await motor('registro')).eventos.filter((e) => e.campanha_nome === 'Campanha Ensaio Campos' || (id && e.campanha === id));
      const ev0 = (await evDe()).length;
      await clicar('#guardar-campanha');
      const ev1 = (await evDe()).length;
      await page.fill('#briefing-objetivo', 'Inscrever a pessoa no encontro fictício.');
      await clicar('#guardar-campanha');
      const ev2 = await evDe();
      await ir('registro'); await clicar('.pilula:has-text("Acontecimentos")');
      const linhasReg = await page.locator('#registro-eventos li').allInnerTexts();
      const daCampos = linhasReg.filter((x) => x.includes('Campanha Ensaio Campos'));
      caso('REGISTRO-so-o-que-mudou', ev1 === ev0 && ev2.length === ev0 + 1 && daCampos.some((x) => x.includes('Briefing guardado: objetivo da campanha')) && daCampos.some((x) => x.includes('Campanha criada, desligada')) && !linhasReg.some((x) => x.includes('ligada ou desligada')),
        `Guardar sem mudança: ${ev1 - ev0} acontecimentos; trocar só o objetivo: ${ev2.length - ev0} (${(daCampos.find((x) => x.includes('Briefing')) || '').split('\n')[0]}); a criação aparece como Campanha criada, desligada`);
      // (4 da junção) apagar a forma de marcar e a escolha de quem não aceita
      await ir('campanhas'); await clicar(`[data-campanha="${idCampos}"]`); await clicar('[data-aba="campanha"]');
      await page.selectOption('#reuniao-forma', '');
      await page.selectOption('#sem-aceite-escolha', '');
      await clicar('#guardar-campanha');
      const apagada = (await motor('campanhas')).find((c) => c.id === idCampos) || {};
      const vazioObj = (v) => !v || !Object.keys(v).length || (!v.forma && !v.escolha);
      caso('APAGAR-reuniao-e-sem-aceite', vazioObj(apagada.reuniao) && vazioObj(apagada.sem_aceite) && (await page.inputValue('#reuniao-forma')) === '' && (await page.inputValue('#sem-aceite-escolha')) === '',
        `gesto: Nenhuma forma escolhida e Nenhuma escolha, e Guardar: no motor, reunião ${JSON.stringify(apagada.reuniao)} e quem não aceita ${JSON.stringify(apagada.sem_aceite)}`);
      void idRol;

      // (D80, itens 5 a 7) as sete escolhas decididas, cada uma com a decisão em português, trocáveis só ali
      await ir('regras'); await clicar('[data-secao="abertas"]');
      const qs = await motor('perguntas');
      const linhas = await page.locator('[data-escolha]').count();
      // (passo 7 da ordem prospeccao-desenho-lugar-de-cada-coisa@1: o padrão de cada escolha, na parte da Ajuda da seção)
      const padroes = (await page.evaluate(() => (window.ajudaDaTela().doMotor || []).map(([, t]) => t))).filter((t) => /Padrão do sistema: /.test(t)).map((t) => t.slice(t.indexOf('Padrão do sistema: ')));
      const titulo = (await page.locator('.config-cartao h2').first().textContent()) || '';
      const naLateral = (await page.locator('[data-secao="abertas"]').textContent()) || '';
      const p42 = (await page.locator('[data-escolha="P42"] [data-em-vigor]').textContent()) || '';
      // (achado N11) ditas como os padrões do sistema que a pessoa pode trocar, não como a decisão do dono de uma instalação
      caso('ESCOLHAS-do-sistema', linhas === 7 && padroes.length === 7 && padroes.every((x) => x.startsWith('Padrão do sistema: ')) && titulo === 'Escolhas do sistema' && naLateral.includes('Escolhas do sistema') && !/decidi|Decidido/i.test(await textoDaTela()) && p42.includes('põe as pessoas da busca, desmarcadas'),
        `${linhas} escolhas, cada uma com Padrão do sistema: … (${padroes.length} de 7), título ${titulo}; a da busca: ${p42}`);

      // (D80, item 5) criar automaticamente também traz as pessoas da busca, todas desmarcadas, sem contatar ninguém
      for (const n of ['Helena Planejadora', 'Igor Planejador']) { const r = await ctl('/pessoas', { nome: n, grau: 2, titulo: 'Planejador MARCADOR-BUSCA fictício' }); ids[n] = r.pessoa.id; }
      const enviadosAntesAuto = JSON.stringify(await ctlGet('/enviados'));
      await ir('campanhas'); await clicar('#nova-campanha');
      // (ordem prospeccao-desenho-cortes-e-funcao@1, passo 3: o que a campanha automática faz com as pessoas mora na parte da
      // Ajuda que a barra abre desta tela; a exigência de a tela dizer que elas vêm desmarcadas continua, ali)
      const ajudaAuto = await page.evaluate(() => { const c = window.ajudaDaTela(); return c.chaves.includes('auto-pessoas') ? c.textos['auto-pessoas'] : ''; });
      await page.fill('#auto-descricao', 'Descrição MARCADOR-TELA-DESC: apresentar planejamento a planejadores fictícios.');
      await page.fill('#auto-publico', 'MARCADOR-BUSCA');
      await page.fill('#auto-regiao', '');
      await clicar('#criar-automatica');
      const recAuto = await recado();
      const idAuto = await idDaCampanhaAberta();
      const mAuto = await motor('campanha.membros', { id: idAuto });
      await clicar('[data-aba="pessoas"]');
      // passo 10: a caixa da linha marca a pessoa (seleção); quem está fora da campanha diz na linha da situação
      // (ordem prospeccao-desenho-lugar-de-cada-coisa@1, passo 5: a situação igual em todas as linhas fica em cada linha, sem
      // bloco no alto da lista)
      const comum = '';
      const caixas = await page.locator('#membros [data-situacao-membro]').evaluateAll((xs, comum) => xs.map((x) => !/^Fora da campanha/.test((x.textContent.trim() || comum).trim())), comum);
      const sit = (await page.locator('#membros [data-situacao-membro]').first().textContent().catch(() => '')) || comum;
      caso('AUTO-pessoas-desmarcadas', mAuto.length === 2 && mAuto.every((m) => !m.dentro) && caixas.length === 2 && caixas.every((x) => !x) && recAuto.includes('A busca trouxe 2 pessoas') && recAuto.includes('todas desmarcadas')
        && JSON.stringify(await ctlGet('/enviados')) === enviadosAntesAuto && ajudaAuto.includes('desmarcadas') && (sit || '').startsWith('Fora da campanha'),
        `gesto: Criar campanha automaticamente com o público MARCADOR-BUSCA: ${recAuto.slice(0, 120)}…; ${mAuto.length} pessoas na lista, ${caixas.filter((x) => !x).length} desmarcadas; nada saiu no LinkedIn de mentira; a linha diz ${sit}`);
      // marcar uma das trazidas pela busca põe na campanha (a escolha de como volta, no modal)
      const helena = mAuto.find((m) => (m.nome || '').startsWith('Helena')) || mAuto[0];
      await clicar(`[data-selecionar="${helena.contato}"]`); await clicar('#por-de-volta');
      if (await modalAberto()) await confirmarNoModal('pôr de volta na campanha', 'retomar');
      const helena2 = (await motor('campanha.membros', { id: idAuto })).find((m) => m.contato === helena.contato) || {};
      caso('AUTO-marcar-uma', helena2.dentro === true, `marcar Helena na lista põe ela na campanha (${helena2.estado}); a outra continua desmarcada`);
      // com o acesso desligado, a campanha automática fica só com os campos e a tela diz por quê
      await ir('regras'); await clicar('[data-secao="acesso"]'); await clicar('#desligar-acesso');
      await ir('campanhas'); await clicar('#nova-campanha');
      const ajudaSem = (await page.locator('#auto-pessoas').textContent()) || '';
      await page.fill('#auto-descricao', 'Descrição MARCADOR-TELA-DESC: a mesma, sem o acesso.');
      await page.fill('#auto-publico', 'MARCADOR-BUSCA');
      await clicar('#criar-automatica');
      const recSem = await recado();
      const mSem = await motor('campanha.membros', { id: await idDaCampanhaAberta() });
      caso('AUTO-sem-acesso-diz-por-que', mSem.length === 0 && recSem.includes('O acesso ao LinkedIn está desligado') && recSem.includes('só com os campos') && ajudaSem.includes('desligado'),
        `com o acesso desligado: ${recSem.slice(0, 150)}…; ${mSem.length} pessoas; antes do gesto a tela já dizia ${ajudaSem.slice(0, 70)}…`);
      await ir('regras'); await clicar('[data-secao="acesso"]'); await clicar('#ligar-acesso');

      // (D80, item 6) o texto fixo que descumpre uma regra: parado na Fila do dia com o motivo, e o modal do «Aprovo»
      // a fila sem nada que saia sem «ok» antes da cena (as visitas da campanha de dados longos saem uma por rodada):
      // assim, «não saiu» depois de Cancelar prova que o texto ficou parado, e não que esperava a vez
      // o relógio do ensaio na manhã do próximo dia útil (10h), dentro do horário de trabalho
      const proximaManha = async () => {
        const ag = (await motor('ensaio.relogio', {})).agora;
        const [y, mo, d] = ag.slice(0, 10).split('-').map(Number);
        let dt = new Date(Date.UTC(y, mo - 1, d));
        do { dt = new Date(dt.getTime() + 86400000); } while ([0, 6].includes(dt.getUTCDay()));
        await motor('ensaio.relogio', { fixar: `${dt.toISOString().slice(0, 10)}T10:00:00${ag.slice(19)}` });
      };
      const pendentesSemOk = async () => (await motor('fila')).itens.filter((x) => !x.precisa_ok || x.aprovada).length;
      // o envio respeita o limite do dia e o horário de trabalho: o relógio do ensaio passa ao dia seguinte quando a rodada para
      for (let k = 0; k < 8 && (await pendentesSemOk()) > 0; k++) { await motor('ensaio.rotina', { nome: 'enviar', vezes: 10, passo_minutos: 10 }); if ((await pendentesSemOk()) > 0) await proximaManha(); }
      const filaLimpa = (await pendentesSemOk()) === 0;
      for (const n of ['Elisa Barrada', 'Fábio Barrado']) { const r = await ctl('/pessoas', { nome: n, grau: 1, titulo: 'Cargo Fictício' }); ids[n] = r.pessoa.id; }
      const TEXTO_BARRADO = `Olá. MARCADOR-TELA-BARRADO: a consulta inicial custa R$ 300. ${Array.from({ length: 22 }, (_, k) => `Parágrafo fictício ${k + 1} do ensaio, para medir o aviso com o texto inteiro e comprido.`).join(' ')} Fim do texto.`;
      const idBar = (await motor('campanha.criar', { nome: 'Campanha Ensaio Texto Barrado', objetivo: 'Marcar uma conversa fictícia.', regras: 'Nunca cite preço.',
        passos: [{ tipo: 'mensagem', dias: 0, texto: TEXTO_BARRADO, anexo: 'isca-ficticia.pdf' }] })).id;
      await motor('contatos.importar', { texto: [url('Elisa Barrada'), url('Fábio Barrado')].join('\n'), campanha: idBar });
      await ir('campanhas'); await clicar(`[data-campanha="${idBar}"]`);
      await clicar('#ligar-campanha'); await confirmarNoModal('ligar campanha');
      // como no uso: a visita ao perfil sai sem «ok» e traz o nome; na montagem seguinte, a mensagem do texto fixo
      await ir('fila'); await clicar('#montar-fila');
      await clicar('[data-aba-fila="sair"]');
      const saiuBarrado = async () => (JSON.stringify(await ctlGet('/enviados')).match(/MARCADOR-TELA-BARRADO/g) || []).length;
      const fb = await motor('fila');
      const bElisa = (fb.barrados || []).filter((x) => x.campanha === idBar).sort((a, b) => a.acao - b.acao)[0];
      const liElisa = page.locator(`li[data-barrado="${bElisa ? bElisa.acao : 0}"]`);
      const txtLi = bElisa ? await liElisa.innerText() : '';
      caso('BARRADO-na-fila', bElisa && (fb.barrados || []).length === 2 && txtLi.includes('Regra descumprida: Nunca cite preço.') && !txtLi.includes('preço..') && (await liElisa.locator('[data-texto]').textContent()) === TEXTO_BARRADO && txtLi.includes('isca-ficticia.pdf') && (await saiuBarrado()) === 0,
        bElisa ? `na Fila do dia, Parados por uma regra: ${(fb.barrados || []).length} textos, cada um com o motivo (Regra descumprida: Nunca cite preço.), o texto inteiro (${TEXTO_BARRADO.length} caracteres) e o anexo; nada saiu` : `nenhum texto parado: ${JSON.stringify(fb.barrados)}`);
      // abre o modal pelo «Ver e aprovar» do texto; se o texto já saiu da lista (soltou antes da hora), não abre
      const abrirAprovo = async () => { if (!(await page.locator(`#aprovar-${bElisa.acao}`).count())) return false; await clicar(`#aprovar-${bElisa.acao}`); await page.waitForTimeout(120); return modalAberto(); };
      const segueParado = async () => !(await modalAberto()) && (await saiuBarrado()) === 0 && ((await motor('fila')).barrados || []).some((x) => x.acao === bElisa.acao);
      // rodadas de envio; com «dias», também nos dias seguintes (o limite do dia e o horário de trabalho valem)
      const enviarRodadas = async (n, dias = 0) => { for (let d = 0; d <= dias; d++) { if (d) await proximaManha(); await motor('ensaio.rotina', { nome: 'enviar', vezes: n, passo_minutos: 10 }); } };
      // o modal: o texto inteiro, o anexo e a regra; medido contra a vigésima terceira medida nas três larguras
      await abrirAprovo();
      const mTitulo = (await page.locator('#modal-titulo').textContent()) || '';
      const mCorpo = (await page.locator('dialog#modal .modal-corpo').innerText()) || '';
      const mTextoInteiro = (await page.locator('#modal-texto-fixo').textContent()) === TEXTO_BARRADO;
      const botoes = await page.locator('dialog#modal .modal-botoes button').allInnerTexts();
      const larg = {};
      let medidasIguais = true; let problemasModal = 0;
      for (const [w, a] of [[1024, 640], [1280, 800], [1440, 900]]) {
        await page.setViewportSize({ width: w, height: a }); await page.mouse.move(0, 0); await page.waitForTimeout(450);
        const md = await medirModal(page);
        const dd = await medirDesenho(page);
        const vis = await page.evaluate(() => { const d = document.querySelector('dialog#modal'); const r = d.getBoundingClientRect(); const b = document.getElementById('modal-aprovo').getBoundingClientRect(); const c = d.querySelector('.modal-corpo'); return { cabe: r.top >= 0 && r.bottom <= window.innerHeight, botao: b.top >= 0 && b.bottom <= window.innerHeight, rola: c.scrollHeight > c.clientHeight }; });
        const iguais = md.filter((x) => x.igual).length;
        larg[`${w}×${a}`] = { iguais, total: md.length, problemas: dd.problemas.length, ...vis, dif: md.filter((x) => !x.igual).map((x) => `${x.o}: ${x.achado}`) };
        medidasIguais = medidasIguais && iguais === md.length && vis.cabe && vis.botao;
        problemasModal += dd.problemas.length;
        if (w === 1024) await foto('09b-modal-aprovo-1024');
      }
      await page.setViewportSize({ width: 1280, height: 800 });
      fs.writeFileSync(path.join(telasDir, 'modal-aprovo-medido.json'), JSON.stringify({ hora: new Date().toISOString(), larguras: larg }, null, 1));
      todosOsErrosDeEstilo['estado-modal-aprovo'] = await conferirTela(page, cdp, 'estado-modal-aprovo');
      await foto('09a-modal-aprovo');
      caso('APROVO-modal-medido', mTitulo === 'Aprovar o texto fixo' && mCorpo.includes('Regra descumprida: Nunca cite preço.') && mCorpo.includes('Anexo: isca-ficticia.pdf') && mTextoInteiro && botoes.join('|') === 'Cancelar|Aprovo' && medidasIguais && problemasModal === 0,
        `modal ${mTitulo} com o texto inteiro (${mTextoInteiro ? 'igual' : 'DIFERENTE'}), o anexo e a regra; botões ${botoes.join(' e ')}; por largura: ${Object.entries(larg).map(([k, v]) => `${k} ${v.iguais} de ${v.total} iguais à medida, ${v.problemas} problemas de desenho, caixa ${v.cabe ? 'cabe' : 'NÃO cabe'} na janela, Aprovo ${v.botao ? 'à vista' : 'FORA'}${v.rola ? ', o corpo rola' : ''}${v.dif.length ? ` (${v.dif.join('; ')})` : ''}`).join(' | ')}`);
      // defeito plantado: o modal sem o limite de altura sai da janela pequena, e a revisão de desenho tem de pegar
      await page.setViewportSize({ width: 1024, height: 640 }); await page.waitForTimeout(150);
      const tagA = await page.addStyleTag({ content: '.modal[open] { max-height: none !important; } dialog#modal { max-height: none !important; }' });
      await page.waitForTimeout(150);
      const plantA = await medirDesenho(page);
      await tagA.evaluate((el) => el.remove());
      await page.setViewportSize({ width: 1280, height: 800 });
      caso('APROVO-plantado-altura', plantA.problemas.some((x) => x.tipo === 'fora-da-janela' && x.el === 'modal'), `o modal do Aprovo sem o limite de altura, na janela de 1024×640: ${plantA.problemas.filter((x) => x.el === 'modal').map((x) => x.det).join('; ') || 'NÃO pego'}`);
      // os quatro caminhos: Cancelar, o botão de fechar e Esc deixam o texto parado; «Aprovo» solta uma vez só
      const caminhos = [];
      await clicar('#modal-cancelar');
      await enviarRodadas(3, 1);
      caminhos.push(['Cancelar', await segueParado()]);
      if (await abrirAprovo()) { await clicar('#modal-fechar'); await enviarRodadas(3, 1); caminhos.push(['o botão de fechar', await segueParado()]); } else caminhos.push(['o botão de fechar', false]);
      if (await abrirAprovo()) { await page.keyboard.press('Escape'); await page.waitForTimeout(150); await pronto(); await enviarRodadas(3, 1); caminhos.push(['Esc', await segueParado()]); } else caminhos.push(['Esc', false]);
      const abriuParaAprovar = await abrirAprovo();
      if (abriuParaAprovar) await clicar('#modal-aprovo');
      const segundo = await page.locator('#modal-aprovo').count();
      const recAprovo = await recado();
      await enviarRodadas(8, 2);
      const depois1 = await saiuBarrado();
      await enviarRodadas(4, 1);
      const depois2 = await saiuBarrado();
      const aprovEv = (await motor('registro')).eventos.filter((e) => e.tipo === 'texto-fixo-aprovado').length;
      const restaram = ((await motor('fila')).barrados || []).map((x) => x.acao).filter((a) => a !== bElisa.acao);
      const enviados = await ctlGet('/enviados');
      const igualAoDigitado = JSON.stringify(enviados).includes(JSON.stringify(TEXTO_BARRADO).slice(1, -1));
      const itemAprovado = (await motor('fila')).itens.find((x) => x.acao === bElisa.acao) || null;
      const evElisa = (await motor('registro')).eventos.filter((e) => /falha|envio|recusa|descartada|parada/.test(e.tipo)).slice(0, 4).map((e) => `${e.tipo} ${e.contato_nome || ''} ${String(e.detalhe || '').slice(0, 120)}`);
      caminhos.push(['Aprovo', abriuParaAprovar && segundo === 0 && depois1 === 1 && depois2 === 1 && aprovEv === 1 && igualAoDigitado && restaram.length === 1 && recAprovo.includes('Aprovado por você')]);
      fs.writeFileSync(path.join(telasDir, 'aprovo-caminhos.json'), JSON.stringify({ hora: new Date().toISOString(), caminhos: caminhos.map(([c, ok]) => ({ caminho: c, passou: ok })) }, null, 1));
      caso('APROVO-quatro-caminhos', filaLimpa && caminhos.every(([, ok]) => ok), `fila sem nada esperando a vez antes da cena: ${filaLimpa ? 'sim' : 'NÃO'}; ${caminhos.filter(([, ok]) => ok).length} de 4: ${caminhos.map(([c, ok]) => `${c} ${ok ? 'certo' : 'ERRADO'}`).join(', ')}; depois do Aprovo, ${depois1} envio do texto, ${depois2} depois de mais 4 rodadas; o texto saiu igual ao digitado: ${igualAoDigitado ? 'sim' : 'não'}; 1 declaração no registro (${aprovEv}); continua parado só o outro texto${depois1 === 1 ? '' : `; o item na fila: ${JSON.stringify(itemAprovado).slice(0, 200)}; registro: ${evElisa.join(' | ')}`}`);
      // o aviso do texto barrado em Avisos leva à Fila do dia
      await ir('avisos');
      const avTexto = await page.locator('#lista-avisos li:has-text("Texto fixo barrado")').count();
      caso('AVISO-texto-fixo', avTexto >= 1, `${avTexto} aviso(s) Texto fixo barrado pelas suas regras em Avisos, com Ver na Fila do dia`);

      // (junção 3) o convite barrado pela página aparece em Avisos: a pessoa convidou e retirou o convite À MÃO, fora do
      // sistema (pela página da mentira, como no LinkedIn); a campanha então convida, e a página barra por 3 semanas
      {
        const rk = await ctl('/pessoas', { nome: 'Kátia Convite', grau: 2, titulo: 'Cargo Fictício' }); ids['Kátia Convite'] = rk.pessoa.id;
        const naPagina = async (acao, corpo) => (await fetch(`http://127.0.0.1:${pTelas}/_acoes/${acao}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) })).json();
        const aMao = [await naPagina('convite', { pessoa: ids['Kátia Convite'] }), await naPagina('retirar', { pessoa: ids['Kátia Convite'] })].every((x) => x && x.ok);
        const k1 = (await motor('campanha.criar', { nome: 'Campanha Ensaio Convite Barrado', objetivo: 'Conversa fictícia.', passos: [{ tipo: 'convite', dias: 0, nota: 'Olá.' }, { tipo: 'mensagem', dias: 1, instrucao: 'Agradeça a conexão.' }], sem_aceite: { escolha: 'sair', dias: 30 } })).id;
        await motor('contatos.importar', { texto: url('Kátia Convite'), campanha: k1 });
        await ir('campanhas'); await clicar(`[data-campanha="${k1}"]`); await clicar('#ligar-campanha'); await confirmarNoModal('ligar campanha');
        await ir('fila'); await clicar('#montar-fila');
        const it = (await motor('fila')).itens.find((x) => x.tipo === 'convite' && x.campanha === k1);
        if (it) await motor('acao.ok', { acao: it.acao, ficha: it.ficha });
        await enviarRodadas(6, 1);
        await ir('avisos');
        const av = await page.locator('#lista-avisos li:has-text("Convite barrado por 3 semanas")').allInnerTexts();
        const kat = (await motor('contatos')).find((c) => (c.chave || '').includes(ids['Kátia Convite'])) || {};
        caso('AVISO-convite-barrado', aMao && av.length >= 1 && av[0].includes('3 semanas') && av[0].includes('a partir de') && !/\d{4}-\d{2}-\d{2}/.test(av[0]) && !!kat.convite_livre_em,
          `convite e retirada à mão pela página (${aMao ? 'feitos' : 'NÃO feitos'}); a campanha convida (na fila: ${!!it}); a página barra e Avisos mostra ${av.length}: ${(av[0] || '').replace(/\s+/g, ' ').slice(0, 200)}; a pessoa ganha a data de convidar de novo (${kat.convite_livre_em || 'nenhuma'})`);
      }

      // (D80 e junção 3) quem teve o convite retirado: a data em que pode ser convidado de novo
      let cts = await motor('contatos');
      if (!cts.some((c) => c.retirado_em)) {
        // a cena: convite a uma pessoa nova, que não aceita em 1 dia; a retirada entra na fila e sai com o «ok» dela
        const rj = await ctl('/pessoas', { nome: 'Joana Retirada', grau: 2, titulo: 'Cargo Fictício' }); ids['Joana Retirada'] = rj.pessoa.id;
        const idRet = (await motor('campanha.criar', { nome: 'Campanha Ensaio Retirada', objetivo: 'Conversa fictícia.', passos: [{ tipo: 'convite', dias: 0, nota: 'Olá.' }, { tipo: 'mensagem', dias: 1, instrucao: 'Agradeça a conexão.' }], sem_aceite: { escolha: 'retirar', dias: 1 } })).id;
        await motor('contatos.importar', { texto: url('Joana Retirada'), campanha: idRet });
        await ir('campanhas'); await clicar(`[data-campanha="${idRet}"]`); await clicar('#ligar-campanha'); await confirmarNoModal('ligar campanha');
        await ir('fila'); await clicar('#montar-fila');
        const okDe = async (tipo) => { const it = (await motor('fila')).itens.find((x) => x.tipo === tipo && x.campanha === idRet); if (it) await motor('acao.ok', { acao: it.acao, ficha: it.ficha }); return !!it; };
        const convite = await okDe('convite'); await enviarRodadas(6, 2);
        await proximaManha(); await proximaManha();
        await clicar('#montar-fila');
        const retirada = await okDe('retirada'); await enviarRodadas(6, 2);
        cts = await motor('contatos');
        if (!cts.some((c) => c.retirado_em)) console.log(`(a cena da retirada: convite na fila ${convite}, retirada na fila ${retirada}; membros ${JSON.stringify(await motor('campanha.membros', { id: idRet })).slice(0, 300)}; fila ${JSON.stringify((await motor('fila')).itens.filter((x) => x.campanha === idRet)).slice(0, 300)}; agora ${(await motor('estado')).agora})`);
      }
      const retirado = cts.find((c) => c.retirado_em && c.convite_livre_em);
      await ir('contatos');
      const linhaRet = retirado ? ((await page.locator(`li[data-contato="${retirado.id}"] [data-convite-de-novo]`).textContent().catch(() => '')) || '') : '';
      const esperado = retirado ? `${retirado.convite_livre_em.slice(8, 10)}/${retirado.convite_livre_em.slice(5, 7)}/${retirado.convite_livre_em.slice(0, 4)}` : '';
      caso('RETIRADA-data-de-novo', retirado && linhaRet.includes(esperado) && linhaRet.startsWith('Convite retirado'),
        retirado ? `${retirado.nome}: a lista de contatos diz ${linhaRet} (o motor: 21 dias depois da retirada, ${esperado})` : 'nenhum contato com convite retirado no ensaio');
    }

    // ----- a junção 5 na tela: quem assina, a agenda, o convite de agenda, o contato de teste, as regras aprendidas e o
    // convite sumido, cada um pelos próprios controles da tela; a agenda é a agenda de mentira; o segredo nunca volta -----
    const agMentira = spawn('python3', ['-u', path.join(casa, 'agenda-de-mentira', 'servidor.py'), '--porta-agendas', '0', '--porta-controle', '0'], { stdio: ['ignore', 'pipe', 'ignore'] });
    procs.push(agMentira);
    const agPortas = await new Promise((ok, falha) => { let b = ''; agMentira.stdout.on('data', (d) => { b += d; const i = b.indexOf('\n'); if (i >= 0) ok(JSON.parse(b.slice(0, i))); }); setTimeout(() => falha(new Error('a agenda de mentira não subiu')), 15000); });
    const agCtl = async (rota, corpo) => (await fetch(`${agPortas.controle}${rota}`, corpo ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) } : {})).json();
    const SEG_PUB = 'SEGREDOPUBTELA7f3a';
    const SEG_API = 'SEGREDO-API-TELA-9c1e';
    const agora0 = new Date((await motor('estado')).agora);
    // amanhã (ou o próximo dia útil), às 10h e às 14h, no fuso do motor: um ocupado em cada agenda
    const diaUtil = new Date(agora0.getTime() + 86400000); while ([0, 6].includes(diaUtil.getUTCDay())) diaUtil.setTime(diaUtil.getTime() + 86400000);
    const dataD = new Date(diaUtil.getTime() - 3 * 3600000).toISOString().slice(0, 10);
    const iso = (hh) => `${dataD}T${hh}:00:00-03:00`;
    await agCtl('/agenda', { id: 'pub', fornecedor: 'google', conta: 'agenda-ficticia', codigo: SEG_PUB, eventos: [{ uid: 'p1', titulo: 'Título fictício que não pode aparecer', inicio: iso('10'), fim: iso('11'), descricao: 'Descrição fictícia' }] });
    await agCtl('/agenda', { id: 'api', fornecedor: 'google', token: SEG_API, eventos: [{ uid: 'a1', titulo: 'Outro título fictício', inicio: iso('14'), fim: iso('15') }] });
    await motor('ensaio.agenda_base', { opcao: 'google', base: agPortas.agendas });
    const linkPub = `${agPortas.agendas}/calendar/ical/agenda-ficticia/private-${SEG_PUB}/basic.ics`;
    {
      // quem assina: digitado uma vez, guardado pelo motor, de volta na tela reaberta
      await ir('regras'); await clicar('[data-secao="sobre"]');
      await page.fill('#sobre-voce', 'Sou consultora fictícia de planejamento MARCADOR-QUEM-ASSINA.');
      await clicar('#guardar-sobre');
      const r1 = await recado();
      await page.goto(base); await pronto(); await ir('regras'); await clicar('[data-secao="sobre"]');
      const reaberto = await page.inputValue('#sobre-voce');
      caso('QUEM-ASSINA-na-tela', reaberto.includes('MARCADOR-QUEM-ASSINA') && (await motor('sobre')).apresentacao.includes('MARCADOR-QUEM-ASSINA') && r1.includes('todas as campanhas'),
        `gesto: Guardar em Regras › Sobre você; o motor guardou, e a tela reaberta mostra ${reaberto.slice(0, 50)}…; recado: ${r1}`);
    }
    {
      // as formas que o motor descreve: uma opção por forma, com as opções de cada uma
      await clicar('[data-secao="agenda"]');
      const formas = await motor('agenda').then((x) => x.formas);
      const opcoesTela = await page.locator('#agenda-forma option').evaluateAll((os) => os.map((o) => o.value));
      caso('AGENDA-formas-do-motor', formas.length === 4 && formas.every((f) => opcoesTela.includes(f.forma)), `${opcoesTela.length} formas na tela, ${formas.length} no motor: ${opcoesTela.join(', ')}`);
      // a ligação por API: o aviso do motor à vista ANTES de guardar, e o campo escondido
      await page.selectOption('#agenda-forma', 'api'); await pronto();
      await clicar('#abrir-colar');
      const avisoAntes = (await page.locator('#aviso-chave-colada').textContent().catch(() => '')) || '';
      const tipoCampo = await page.getAttribute('[data-nome="token"]', 'type');
      const tiposApi = await page.locator('[data-campos-do-motor] input').evaluateAll((els) => els.map((e) => `${e.dataset.nome}:${e.type}`));
      const regraCampos = (await page.locator('#regra-dos-campos').textContent().catch(() => '')) || '';
      const avisoToken = (await page.locator('#aviso-token-que-vence').textContent().catch(() => '')) || '';
      const opApi = await page.locator('#agenda-opcao option').evaluateAll((os) => os.map((o) => o.textContent));
      await foto('10a-agenda-ligar-pela-api');
      await page.fill('[data-nome="token"]', SEG_API);
      await clicar('#ligar-agenda');
      const rApi = await recado();
      const lig = (await motor('agenda')).agendas;
      caso('AGENDA-aviso-antes-de-guardar', avisoAntes === formas.find((f) => f.forma === 'api').aviso_da_chave_colada && lig.some((a) => a.forma === 'api') && rApi.startsWith('Agenda ligada'),
        `antes de guardar, a tela mostra o aviso do motor (${avisoAntes.slice(0, 60)}…), e guardar segue (a escolha é da pessoa): ${lig.length} agenda ligada; recado ${rApi}`);
      const fApi = formas.find((f) => f.forma === 'api');
      caso('AGENDA-segredo-escondido', tipoCampo === 'password' && opApi.join(',') === 'Google,Microsoft' && fApi.campos.filter((c) => c.nome !== 'locatario').every((c) => tiposApi.includes(`${c.nome}:${c.segredo ? 'password' : 'text'}`)) && regraCampos === fApi.regra_dos_campos && avisoToken === fApi.aviso_do_token_que_vence,
        `os campos da ligação por API são os que o motor descreve, um por item, e o de segredo se digita escondido (${tiposApi.join(', ')}); a regra dos campos e o aviso do token que vence à vista; opções: ${opApi.join(', ')}`);
      // o endereço publicado do Google, com a explicação de onde ele fica
      await page.selectOption('#agenda-forma', 'publicada'); await pronto();
      const ajudaPub = await explicacaoDe(page, 'agenda-publicada');
      await page.selectOption('#agenda-opcao', 'google');
      await page.fill('[data-nome="endereco"]', linkPub);
      await clicar('#ligar-agenda');
      // e o link de agendamento, que não é segredo
      await page.selectOption('#agenda-forma', 'link'); await pronto();
      await page.fill('[data-nome="link"]', 'https://agenda-ficticia.test/conversa-MARCADOR-LINK');
      await clicar('#ligar-agenda');
      const ags = (await motor('agenda')).agendas;
      caso('AGENDA-ligar-tres-formas', ags.length === 3 && ['api', 'publicada', 'link'].every((f) => ags.some((a) => a.forma === f)) && ajudaPub.includes('Endereço secreto no formato iCal') && ajudaPub.includes('Integrar agenda'),
        `3 agendas ligadas pela tela (${ags.map((a) => a.forma).join(', ')}); a explicação diz onde fica o endereço secreto: ${ajudaPub.slice(0, 70)}…`);
      // os horários livres somam as duas agendas de horários (o ocupado de cada uma fica de fora)
      const livres = (await motor('agenda')).livres.map((x) => x.inicio);
      const naTela = await page.locator('[data-livre]').evaluateAll((els) => els.map((e) => e.dataset.livre));
      const tem = (hh) => livres.some((x) => x.startsWith(`${dataD}T${hh}:`));
      caso('AGENDA-horarios-livres', livres.length > 0 && !tem('10') && !tem('14') && tem('11') && naTela.length > 0 && naTela.every((x) => livres.includes(x)),
        `${livres.length} horários livres; em ${dataD.split('-').reverse().join('/')}: 10h ${tem('10') ? 'LIVRE' : 'fora (ocupado na agenda publicada)'}, 14h ${tem('14') ? 'LIVRE' : 'fora (ocupado na agenda pela API)'}, 11h ${tem('11') ? 'livre' : 'FORA'}; ${naTela.length} à vista na tela`);
      // testar e desligar uma agenda, pela tela
      const pub = ags.find((a) => a.forma === 'publicada');
      await clicar(`[data-agenda-testar="${pub.id}"]`);
      const tTeste = (await page.locator(`[data-agenda-teste="${pub.id}"]`).textContent()) || '';
      await clicar(`[data-agenda-chave="${pub.id}"]`);
      const desligada = (await motor('agenda')).agendas.find((a) => a.id === pub.id).ligada === false;
      const livres2 = (await motor('agenda')).livres.map((x) => x.inicio);
      await clicar(`[data-agenda-chave="${pub.id}"]`);
      caso('AGENDA-testar-e-desligar', tTeste.startsWith('A agenda respondeu: 1 compromisso') && desligada && livres2.some((x) => x.startsWith(`${dataD}T10:`)),
        `Testar a agenda: ${tTeste}; desligada pela chave, a agenda não é lida (10h volta a ser livre: ${livres2.some((x) => x.startsWith(`${dataD}T10:`)) ? 'sim' : 'NÃO'}); ligada de novo`);
      // a agenda que falha vira aviso (sem o segredo)
      await agCtl('/opcoes', { recusar_proxima: 'pub' });
      await clicar(`[data-agenda-testar="${pub.id}"]`);
      await motor('agenda').catch(() => null);
      await page.goto(base); await pronto(); await ir('regras'); await clicar('[data-secao="agenda"]');
    }
    // a prova do segredo: a tela reaberta, a resposta do motor à tela, o registro, os avisos e a planilha, sem o segredo
    const provaDoSegredo = async (pg, m) => {
      const lugares = [];
      const sem = (t) => !String(t).includes(SEG_PUB) && !String(t).includes(SEG_API);
      await pg.goto(pg.url().split('#')[0]); await pg.waitForFunction(() => document.body.dataset.pronto === 'sim', null, { timeout: 30000 });
      await pg.click('.menu-item[data-area="regras"]'); await pg.waitForTimeout(60); await pg.waitForFunction(() => document.body.dataset.pronto === 'sim');
      await pg.click('[data-secao="agenda"]'); await pg.waitForTimeout(60); await pg.waitForFunction(() => document.body.dataset.pronto === 'sim');
      const valores = await pg.locator('input, textarea').evaluateAll((els) => els.map((e) => e.value).join(' '));
      lugares.push(['a tela reaberta (texto)', sem(await pg.locator('#tela').innerText())]);
      lugares.push(['a tela reaberta (campos)', sem(valores)]);
      lugares.push(['a resposta do motor à tela', sem(JSON.stringify(await m('agenda')))]);
      lugares.push(['o registro (resposta)', sem(JSON.stringify(await m('registro')))]);
      await pg.click('.menu-item[data-area="registro"]'); await pg.waitForTimeout(60); await pg.waitForFunction(() => document.body.dataset.pronto === 'sim');
      await pg.click('.pilula:has-text("Acontecimentos")'); await pg.waitForTimeout(60); await pg.waitForFunction(() => document.body.dataset.pronto === 'sim');
      lugares.push(['o registro (tela)', sem(await pg.locator('#tela').innerText())]);
      const est = await m('estado');
      lugares.push(['os avisos (resposta)', sem(JSON.stringify(est.avisos))]);
      await pg.click('.menu-item[data-area="avisos"]'); await pg.waitForTimeout(60); await pg.waitForFunction(() => document.body.dataset.pronto === 'sim');
      lugares.push(['os avisos (tela)', sem(await pg.locator('#tela').innerText())]);
      lugares.push(['a planilha exportada', sem(await m('exportar'))]);
      return lugares;
    };
    {
      // ordem prospeccao-desenho-telas-nomes-e-textos@2, passo 1: o aviso da agenda que falhou abre (sem o segredo) e se
      // fecha sozinho logo que a agenda volta a ser lida (a própria tela a lê de novo ao se redesenhar); o registro guarda
      // as duas linhas. Aberto, ele aparece em Avisos com o lugar onde se resolve (conferido em AVISOS-novos)
      const evs = (await motor('registro')).eventos || [];
      const det = (e) => { try { return typeof e.detalhe === 'string' ? JSON.parse(e.detalhe) : (e.detalhe || {}); } catch { return {}; } };
      const abriu = evs.filter((e) => e.tipo === 'aviso' && det(e).tipo === 'agenda');
      const fechou = evs.filter((e) => e.tipo === 'aviso-fechado' && det(e).tipo === 'agenda');
      const aberto = (await motor('estado')).avisos.filter((a) => a.tipo === 'agenda').length;
      caso('AVISO-agenda', abriu.length >= 1 && (aberto >= 1 || fechou.length >= 1) && abriu.every((e) => /não foi lida/.test(det(e).acao || '')),
        `o aviso da agenda que não respondeu abriu (${abriu.length} no registro, com não foi lida) e ${aberto ? 'está aberto' : `se fechou sozinho quando a agenda voltou a ser lida (${fechou.length} linha aviso-fechado)`}`);
      await foto('10b-avisos-da-agenda');
      const lugares = await provaDoSegredo(page, motor);
      const ok = lugares.filter(([, x]) => x).length;
      caso('SEGREDO-nao-volta', ok === lugares.length && abriu.length >= 1, `${ok} de ${lugares.length} lugares sem o segredo (${lugares.map(([l, x]) => `${l}: ${x ? 'sem' : 'COM o segredo'}`).join('; ')}); avisos da agenda que falhou: ${abriu.length}`);
    }
    {
      // a forma «pela agenda» entre as formas de marcar da campanha
      await ir('campanhas'); await clicar('[data-campanha]:has-text("Campanha Ensaio Completa")'); await clicar('[data-aba="campanha"]');
      const formasMarcar = await page.locator('#reuniao-forma option').evaluateAll((os) => os.map((o) => o.value));
      await page.selectOption('#reuniao-forma', 'agenda');
      // (passo 7 da ordem prospeccao-desenho-lugar-de-cada-coisa@1: o que a forma faz está na parte da Ajuda desta tela)
      const expl = await explicacaoDe(page, 'reuniao-forma');
      await clicar('#guardar-campanha');
      const camp = (await motor('campanhas')).find((c) => c.nome === 'Campanha Ensaio Completa');
      caso('AGENDA-forma-de-marcar', formasMarcar.includes('agenda') && camp.reuniao.forma === 'agenda' && expl.includes('horários livres'), `forma Propor horários livres da sua agenda escolhida e guardada pela tela: o motor tem ${camp.reuniao.forma}`);
    }
    {
      // a chave do convite de agenda: nasce em «esperar»; Cancelar, o botão de fechar e Esc não mudam nada; só o modal muda
      await ir('regras'); await clicar('[data-secao="agenda"]');
      const nasce = await page.locator('#convite-agenda-situacao').textContent();
      const tentativas = [];
      for (const [nome, fazer] of [['Cancelar', () => page.click('#modal-cancelar')], ['o botão de fechar', () => page.click('#modal-fechar')], ['Esc', () => page.keyboard.press('Escape')]]) {
        await clicar('#mudar-convite-agenda');
        const titulo = await page.locator('#modal-titulo').textContent();
        await fazer(); await page.waitForTimeout(120); await pronto();
        tentativas.push([nome, titulo === 'Convite de agenda' && !(await modalAberto()) && (await motor('agenda')).chave_convite === 'esperar']);
      }
      await clicar('#mudar-convite-agenda');
      await foto('10c-modal-convite-de-agenda');
      await confirmarNoModal('convite de agenda sozinho');
      const depois = (await motor('agenda')).chave_convite;
      const naTela = await page.locator('#convite-agenda-situacao').textContent();
      caso('CONVITE-AGENDA-chave-pelo-modal', nasce === 'Desativado' && tentativas.every(([, x]) => x) && depois === 'sozinho' && naTela === 'Ativado',
        `nasce ${nasce}; ${tentativas.map(([n, x]) => `${n}: ${x ? 'nada mudou' : 'MUDOU'}`).join(', ')}; confirmada no modal: ${naTela} (motor: ${depois})`);
      await clicar('#mudar-convite-agenda'); await confirmarNoModal('convite de agenda esperar');
    }
    {
      // os convites de agenda na Fila do dia: para quem, quando, e o «ok» de cada um
      const carlaC = (await motor('contatos')).find((c) => c.nome === 'Carla Modelo');
      const convidado = ['carla', 'exemplo-ficticio.test'].join('@');
      const conv = await motor('ensaio.convite_agenda', { contato: carlaC.id, campanha: campA.id, inicio: iso('11'), fim: iso('12'), convidado });
      await ir('fila'); await clicar('[data-aba-fila="agenda"]');
      const linha = (await page.locator(`[data-convite-agenda="${conv.acao}"]`).innerText()) || '';
      await foto('10d-fila-convites-de-agenda');
      await clicar(`[data-ok-convite-agenda="${conv.acao}"]`);
      const depois = (await motor('fila')).convites_agenda.find((c) => c.acao === conv.acao);
      const linha2 = (await page.locator(`[data-convite-agenda="${conv.acao}"]`).innerText()) || '';
      caso('CONVITE-AGENDA-na-fila', linha.includes('Carla Modelo') && linha.includes(convidado) && linha.includes(`${dataD.slice(8, 10)}/${dataD.slice(5, 7)}`) && linha.includes('das 11:00 às 12:00') && linha.includes('Espera o seu ok') && depois.aprovado && linha2.includes('Ok dado'),
        `a Fila do dia mostra para quem, o e-mail, quando e Espera o seu ok; gesto: Dar o ok aprovou a ficha mostrada (${depois.aprovado ? 'aprovado' : 'NÃO aprovado'})`);
    }
    {
      // o contato de teste: indicado na tela, o texto fixo à vista, e a campanha de teste só com ele
      await ir('regras'); await clicar('[data-secao="teste"]');
      // (achado N10) indica, pelo endereço do perfil, o primeiro contato que não está numa campanha comum (passo 12: a lista saiu)
      const camposDeTeste = new Set((await motor('teste')).campanhas.map((x) => x.id));
      const davi = (await motor('contatos')).find((c) => !(c.campanhas || []).some((k) => !camposDeTeste.has(k.id) && k.estado !== 'fora'));
      await page.fill('#teste-endereco', davi.perfil_url);
      await clicar('#indicar-teste');
      const texto = (await page.locator('#texto-de-teste').textContent()) || '';
      const t = await motor('teste');
      await page.fill('#teste-nome', 'Campanha de teste do ensaio');
      await page.selectOption('#teste-copiar', String(campA.id));
      await clicar('#criar-campanha-teste');
      const t2 = await motor('teste');
      const ct = t2.campanhas[0];
      const membrosT = ct ? await motor('campanha.membros', { id: ct.id }) : [];
      const cA = (await motor('campanhas')).find((c) => c.id === campA.id);
      const cT = ct ? (await motor('campanhas')).find((c) => c.id === ct.id) : null;
      await foto('10e-contato-de-teste');
      caso('TESTE-contato-na-tela', t.contato === davi.id && texto === t.texto && texto.includes('teste'), `gesto: Indicar pôs ${davi.nome} como contato de teste; a mensagem de teste à vista: ${texto}`);
      caso('TESTE-campanha-so-com-ele', ct && !ct.ligada && membrosT.length === 1 && membrosT[0].contato === davi.id && cT.passos.length === cA.passos.length,
        `gesto: Criar campanha de teste: ${ct ? ct.nome : '—'}, ${ct && !ct.ligada ? 'desligada' : 'LIGADA'}, ${membrosT.length} pessoa (${membrosT.map((x) => x.nome).join(', ')}), ${cT ? cT.passos.length : 0} passos copiados de Campanha Ensaio A`);
    }
    {
      // as regras aprendidas: a da atualização (leitura vale na hora; envio espera), aprovar, desfazer, recusar
      await motor('ensaio.regras', { regras: { 'perfil.cargo': { regra: 'div[class=cargo-novo]' }, 'perfil.convidar': { regra: 'button[aria-label=Conectar]', exemplo: 'Conectar' } } });
      await ir('regras'); await clicar('[data-secao="aprendidas"]');
      const txt = (await page.locator('#regras-aprendidas').innerText()) || '';
      await foto('10f-regras-aprendidas');
      await clicar('[data-aprovar-regra="perfil.convidar"]');
      const a1 = (await motor('aprendidas')).lista.find((x) => x.campo === 'perfil.convidar');
      await clicar('[data-desfazer-regra="perfil.convidar"]');
      const a2 = (await motor('aprendidas')).lista.find((x) => x.campo === 'perfil.convidar');
      await motor('ensaio.regras', { regras: { 'perfil.convidar': { regra: 'button[aria-label=Convidar-outra]' } } });
      await ir('regras'); await clicar('[data-secao="aprendidas"]');
      await clicar('[data-recusar-regra="perfil.convidar"]');
      const a3 = (await motor('aprendidas')).lista.find((x) => x.campo === 'perfil.convidar');
      caso('REGRAS-lista-e-atos', txt.includes('O cargo da pessoa, no perfil') && txt.includes('Em uso: div[class=cargo-novo]') && txt.includes('Anterior: a do programa') && txt.includes('Esperando a sua aprovação: button[aria-label=Conectar]')
        && a1.em_uso.regra === 'button[aria-label=Conectar]' && !a1.esperando && (!a2.em_uso || a2.em_uso.regra !== 'button[aria-label=Conectar]') && !a3.esperando && !txt.includes('perfil.'),
        `a lista mostra a em uso, a anterior e a que espera, sem nome interno; gestos: Aprovar pôs em uso (${a1.em_uso.regra}), Desfazer voltou a anterior, Recusar tirou a que esperava`);
      // o campo não achado: o aviso, «Tentar de novo» e «Indicar onde está» (ordem prospeccao-erros-e-modelo-da-ia@1: a cena
      // põe também a ação de Bruno parada nessa parte, porque a pendência sem ação esperando se fecha sozinha; o recado de
      // «Tentar de novo» começa por «Parte achada» ou «Ainda não achada», com a frase do motivo)
      await motor('ensaio.campo_nao_achado', { campo: 'perfil.nome', alvo: url('Bruno Exemplo') });
      await ir('avisos');
      const tAv = (await page.locator('#lista-avisos').innerText()) || '';
      await clicar('[data-ver-aprendidas]');
      const naSecao = (await page.locator('[data-pendente="perfil.nome"]').count()) === 1;
      await clicar('[data-tentar="perfil.nome"]');
      const rT = await recado();
      const aindaPend = (await motor('aprendidas')).pendentes.some((p) => p.campo === 'perfil.nome');
      if (aindaPend) { await page.fill('#indicar-perfil-nome', 'h1'); await clicar('[data-indicar="perfil.nome"]'); }
      const rI = aindaPend ? await recado() : '(não precisou)';
      const nomeR = (await motor('aprendidas')).lista.find((x) => x.campo === 'perfil.nome');
      caso('REGRAS-campo-nao-achado', tAv.includes('Uma parte da página não foi achada') && !tAv.includes('perfil.nome') && naSecao && (rT.startsWith('Parte achada') || rT.startsWith('Ainda não achada')) && !TECNICO.some((x) => x.test(rT)) && !/NaoCarregou|Recusa\(/.test(rT) && rI.length > 0,
        `o aviso diz o que parou sem nome interno; Ver as regras aprendidas leva à parte não achada; gesto Tentar de novo: ${rT}; gesto Indicar: ${rI}; regra em uso do nome: ${nomeR && nomeR.em_uso ? nomeR.em_uso.regra : 'a do programa'}`);
    }
    {
      // o convite que sumiu: a escolha decidida (padrão D85), trocável só aqui, e o aviso
      await ir('regras'); await clicar('[data-secao="abertas"]');
      // (ordem prospeccao-desenho-cortes-e-funcao@1, passos 3 e 4: o valor de agora aparece uma vez, na caixa de escolha)
      const hoje0 = `Hoje: ${await page.$eval('#sumido-escolha', (x) => x.options[x.selectedIndex].text)}`;
      await page.selectOption('#sumido-escolha', 'parar-e-perguntar');
      await clicar('#guardar-sumido');
      const op = (await motor('sumido')).opcao;
      await page.selectOption('#sumido-escolha', 'como-quem-nao-aceitou'); await clicar('#guardar-sumido');
      await motor('ensaio.aviso', { tipo: 'convite-sumido', texto: 'O convite a Carla Modelo sumiu da lista de enviados sem a pessoa virar conexão (pode ter sido recusado). Diga o que fazer na campanha.', contato: (await motor('contatos')).find((c) => c.nome === 'Carla Modelo').id });
      await ir('avisos');
      const tAv = (await page.locator('#lista-avisos').innerText()) || '';
      caso('SUMIDO-escolha-e-aviso', hoje0.startsWith('Hoje: Tratar como quem não aceitou') && op === 'parar-e-perguntar' && (await motor('sumido')).opcao === 'como-quem-nao-aceitou' && tAv.includes('Convite sumiu sem a pessoa virar conexão') && (await page.locator('[data-ver-sumido]').count()) >= 1,
        `nasce ${hoje0}; gesto Guardar trocou para parar e perguntar e de volta; o aviso aparece em Avisos com Ver a escolha`);
    }
    {
      // o contrato dos campos: com `campos` (o motor de hoje), um campo por item, e os valores vão juntos por nome; sem
      // `campos` (a cena da ponte tira os campos, como o motor de antes), um campo só
      await ir('regras'); await clicar('[data-secao="agenda"]');
      await page.selectOption('#agenda-forma', 'api'); await pronto();
      await clicar('#abrir-colar');
      const nCampos = await page.locator('[data-campos-do-motor] input').count();
      const rotulos = await page.locator('[data-campos-do-motor] label').allInnerTexts();
      await foto('10g-agenda-com-campos-do-motor');
      const antes = (await motor('agenda')).agendas.length;
      await page.fill('[data-nome="identificador"]', 'id-ficticio-MARCADOR');
      await page.fill('[data-nome="segredo"]', SEG_API);
      await page.fill('[data-nome="renovacao"]', `${SEG_API}-renova`);
      await clicar('#ligar-agenda');
      const depois = (await motor('agenda')).agendas;
      const nova = depois.length === antes + 1 ? depois[depois.length - 1] : null;
      const semValor = !JSON.stringify(depois).includes(SEG_API) && !(await page.locator('#tela').innerText()).includes(SEG_API);
      if (nova) { await clicar(`[data-agenda-apagar="${nova.id}"]`); await confirmarNoModal('apagar a agenda'); }
      const apagada = !(await motor('agenda')).agendas.some((a) => nova && a.id === nova.id);
      await motor('ensaio.campos', { ligado: true }); await page.goto(base); await pronto(); await ir('regras'); await clicar('[data-secao="agenda"]');
      await page.selectOption('#agenda-forma', 'link'); await pronto();
      const umSo = (await page.locator('#agenda-valor').count()) === 1 && (await page.locator('[data-campos-do-motor]').count()) === 0;
      await page.fill('#agenda-valor', 'https://agenda-ficticia.test/sem-campos-MARCADOR');
      await clicar('#ligar-agenda');
      const semCampos = (await motor('agenda')).agendas.find((a) => a.link === 'https://agenda-ficticia.test/sem-campos-MARCADOR');
      if (semCampos) { await clicar(`[data-agenda-apagar="${semCampos.id}"]`); await confirmarNoModal('apagar a agenda'); }
      await motor('ensaio.campos', { ligado: false });
      // (achado N8) no Google o locatário não aparece, e nenhum rótulo diz «(opcional)» quando todos são opcionais
      caso('AGENDA-campos-do-motor', nCampos === 4 && !rotulos.some((x) => x.includes('(opcional)')) && nova && nova.tem_segredo && nova.renova === true && semValor && apagada && umSo && !!semCampos,
        `com campos: ${nCampos} campos (${rotulos.join(' | ')}); os três valores foram juntos por nome e a agenda ligou renovando sozinha (${nova && nova.renova ? 'sim' : 'NÃO'}), sem o valor à vista, e foi apagada pelo modal; sem campos: ${umSo ? 'um campo só' : 'NÃO um campo só'}, e o link ligou por ele (${semCampos ? 'sim' : 'NÃO'})`);
    }
    {
      // os avisos novos: cada tipo com o nome dito em português, o botão que leva ao lugar de agir, e nenhum nome interno
      const carla = (await motor('contatos')).find((c) => c.nome === 'Carla Modelo').id;
      await motor('ensaio.aviso', { tipo: 'convite-agenda', texto: 'Carla Modelo aceitou a reunião, mas não achei o horário escolhido entre os propostos: marque à mão.', contato: carla });
      // ordem prospeccao-desenho-telas-nomes-e-textos@2, passo 1: o aviso da agenda da falha de antes já se fechou sozinho
      // (a agenda voltou a ser lida); um aviso da agenda com a causa posta entra para a lista ter os cinco tipos abertos
      await motor('ensaio.causa_do_aviso', { tipo: 'agenda' });
      await motor('ensaio.aviso', { tipo: 'agenda', texto: 'A agenda 9999 não foi lida: falha fictícia do ensaio.' });
      // a regra nova de antes já foi decidida (o aviso dela se fechou sozinho): uma regra esperando entra, e sai depois
      await motor('ensaio.causa_do_aviso', { tipo: 'regra-nova' });
      await motor('ensaio.aviso', { tipo: 'regra-nova', texto: 'O sistema achou um jeito novo de achar o nome e ele espera a sua aprovação na tela.' });
      await ir('avisos');
      const tAv = (await page.locator('#lista-avisos').innerText()) || '';
      const nomes = ['Uma parte da página não foi achada', 'Regra nova esperando você', 'A agenda não foi lida', 'Convite de agenda', 'Convite sumiu sem a pessoa virar conexão'];
      const botoes = await Promise.all(['[data-ver-aprendidas]', '[data-ver-agenda]', '[data-ver-convite-agenda]', '[data-ver-sumido]'].map((s) => page.locator(s).count()));
      await foto('10h-avisos-novos');
      await motor('ensaio.causa_do_aviso', { tipo: 'regra-nova', tirar: true });
      caso('AVISOS-novos', nomes.every((n) => tAv.includes(n)) && botoes.every((n) => n >= 1) && !/\b(perfil|conversa)\.[a-z]+/.test(tAv),
        `${nomes.filter((n) => tAv.includes(n)).length} de ${nomes.length} tipos novos em Avisos${nomes.some((n) => !tAv.includes(n)) ? ` (faltam: ${nomes.filter((n) => !tAv.includes(n)).join(', ')})` : ''}, cada um com o botão que leva ao lugar de agir (${botoes.join(', ')}); nome interno de campo no texto: ${/\b(perfil|conversa)\.[a-z]+/.test(tAv) ? 'SIM' : 'nenhum'}`);
    }
    {
      // a regra nova da caixa de escrever, com contato de teste: o «Aprovar» sem teste é recusado; «Testar no contato de teste»
      await motor('ensaio.regras', { regras: { 'conversa.escrever': { regra: 'div[role=textbox]', exemplo: 'a caixa de escrever' } } });
      await ir('regras'); await clicar('[data-secao="aprendidas"]');
      await clicar('[data-aprovar-regra="conversa.escrever"]');
      const rSem = await recado();
      const ainda = (await motor('aprendidas')).lista.find((x) => x.campo === 'conversa.escrever');
      await clicar('[data-testar-regra="conversa.escrever"]');
      const rTeste = (await page.locator('[data-teste-regra]').textContent().catch(() => '')) || (await recado());
      caso('REGRAS-teste-no-contato', rSem.includes('teste confirmado') && ainda && ainda.esperando && ainda.esperando.regra === 'div[role=textbox]' && rTeste.length > 0,
        `Aprovar sem teste: ${rSem} (a regra continua esperando); gesto Testar no contato de teste: ${rTeste}`);
    }
    // ----- o acabamento da agenda na tela: a regra dos horários (geral e da campanha), o compromisso da campanha, o
    // convite com o compromisso à vista antes do «ok», a pergunta curta à extensão e o teste da regra confirmado -----
    const diaDaSemana = (isoTxt) => new Date(`${isoTxt.slice(0, 10)}T12:00:00Z`).getUTCDay();
    const horaDe = (isoTxt) => isoTxt.slice(11, 16);
    const SIGLA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sab'];
    const marcarDias = async (px, dias) => { for (const d of SIGLA) { const el = page.locator(`#${px}-dia-${d}`); if ((await el.isChecked()) !== dias.includes(d)) await el.click(); } };
    const encherRegra = async (px, r) => {
      if (r.dias) await marcarDias(px, r.dias);
      for (const [k, id] of [['inicio', 'inicio'], ['fim', 'fim'], ['duracao', 'duracao'], ['frente', 'dias-a-frente'], ['antes', 'antecedencia']]) if (r[k] !== undefined) await page.fill(`#${px}-${id}`, String(r[k]));
    };
    {
      await ir('regras'); await clicar('[data-secao="agenda"]');
      const r0 = (await motor('agenda')).regra;
      const origem0 = (await page.locator('#regra-origem').textContent()) || '';
      const marcados0 = await page.locator('[data-dias-da-regra="regra"] input:checked').evaluateAll((els) => els.map((e) => e.dataset.dia));
      const campos0 = [await page.inputValue('#regra-inicio'), await page.inputValue('#regra-fim'), await page.inputValue('#regra-duracao'), await page.inputValue('#regra-dias-a-frente'), await page.inputValue('#regra-antecedencia')];
      const partida = r0.origem === 'horario-de-trabalho' && origem0.includes('parte do seu horário de trabalho') && marcados0.join(',') === r0.dias.join(',')
        && campos0.join('|') === [r0.inicio, r0.fim, r0.duracao_minutos, r0.dias_a_frente, r0.antecedencia_horas].join('|');
      await encherRegra('regra', { dias: ['seg', 'qua'], inicio: '10:00', fim: '12:00', duracao: 45, frente: 9, antes: 0 });
      await clicar('#guardar-regra');
      const rG = await recado();
      const a1 = await motor('agenda');
      const livres = a1.livres.map((x) => x.inicio);
      const naTela = await page.locator('[data-livre]').evaluateAll((els) => els.map((e) => e.dataset.livre));
      const fora = livres.filter((x) => ![1, 3].includes(diaDaSemana(x)) || !['10:00', '10:45'].includes(horaDe(x)));
      const fins = a1.livres.every((x) => new Date(x.fim) - new Date(x.inicio) === 45 * 60000);
      await foto('11a-agenda-regra-dos-horarios');
      caso('REGRA-geral-na-tela', partida && rG.startsWith('Regra dos horários guardada') && a1.regra.origem === 'escolhida' && a1.regra.dias.join(',') === 'seg,qua' && a1.regra.inicio === '10:00' && a1.regra.duracao_minutos === 45
        && livres.length > 0 && fora.length === 0 && fins && naTela.length > 0 && naTela.every((x) => livres.includes(x)) && ((await page.locator('#regra-origem').textContent()) || '').includes('você escolheu'),
        `nasce partindo do horário de trabalho (${r0.dias.join(',')} ${r0.inicio}–${r0.fim}, ${r0.duracao_minutos} min, ${r0.dias_a_frente} dias, ${r0.antecedencia_horas} h; os campos mostram o mesmo: ${partida ? 'sim' : 'NÃO'}); gestos: segunda e quarta, 10:00 a 12:00, 45 min, 9 dias, 0 h, Guardar a regra; ${livres.length} horários propostos, ${fora.length} fora da regra, cada um de 45 min (${fins ? 'sim' : 'NÃO'}); ${naTela.length} à vista`);
      // a regra impossível: recusada pelo motor, dita em frase simples, sem nome interno de campo; nada muda
      const frases = [];
      for (const [nome, r, espera] of [['fim antes do começo', { inicio: '11:00', fim: '09:00' }, 'A hora de começar tem de vir antes da hora de terminar'],
        ['duração em palavras', { inicio: '10:00', fim: '12:00', duracao: 'uma hora' }, 'Escreva a duração da reunião em minutos'],
        ['duração de 5 minutos', { duracao: 5 }, 'A duração da reunião fica entre 15 minutos e 8 horas'],
        ['nenhum dia', { duracao: 45, dias: [] }, 'Escolha ao menos um dia da semana'],
        ['90 dias à frente', { dias: ['seg', 'qua'], frente: 90 }, 'Quantos dias à frente: de 1 a 60'],
        ['hora sem formato', { frente: 9, inicio: '10h' }, 'Escreva a hora de começar e a de terminar no formato 09:00']]) {
        await encherRegra('regra', r);
        await clicar('#guardar-regra');
        const t = await recado();
        frases.push([nome, t, t.includes(espera) && !TECNICO.some((x) => x.test(t)) && !/(inicio|fim|duracao_minutos|dias_a_frente|antecedencia_horas)/.test(t)]);
        if (nome === 'fim antes do começo') await foto('11b-agenda-regra-recusada');
      }
      const a2 = (await motor('agenda')).regra;
      caso('REGRA-impossivel-em-frase-simples', frases.every(([, , ok]) => ok) && a2.inicio === '10:00' && a2.fim === '12:00' && a2.duracao_minutos === 45 && a2.dias.join(',') === 'seg,qua' && a2.dias_a_frente === 9,
        `${frases.filter(([, , ok]) => ok).length} de ${frases.length} recusas em frase simples, sem nome interno: ${frases.map(([n, t, ok]) => `${n}: ${t.replace('Não deu certo: ', '')}${ok ? '' : ' (FALHOU)'}`).join('; ')}; a regra guardada não mudou`);
      await page.goto(base); await pronto();
    }
    const campC = (await motor('campanhas')).find((c) => c.nome === 'Campanha Ensaio Completa');
    {
      // a regra só da campanha, e a volta à regra geral
      await ir('campanhas'); await clicar('[data-campanha]:has-text("Campanha Ensaio Completa")'); await clicar('[data-aba="campanha"]');
      const hoje0 = (await page.locator('#regra-campanha-hoje').textContent()) || '';
      const marc0 = await page.locator('[data-dias-da-regra="regra-camp"] input:checked').evaluateAll((els) => els.map((e) => e.dataset.dia));
      await encherRegra('regra-camp', { dias: ['ter'], inicio: '15:00', fim: '17:00', duracao: 60, frente: 9, antes: 0 });
      await clicar('#guardar-regra-campanha');
      const ag = await motor('campanha.agenda', { id: campC.id });
      const livresC = ag.livres.map((x) => x.inicio);
      const naTelaC = await page.locator('[data-livre-campanha]').evaluateAll((els) => els.map((e) => e.dataset.livreCampanha));
      const foraC = livresC.filter((x) => diaDaSemana(x) !== 2 || !['15:00', '16:00'].includes(horaDe(x)));
      const geral = (await motor('agenda')).regra;
      const hoje1 = (await page.locator('#regra-campanha-hoje').textContent()) || '';
      await foto('11c-campanha-agenda-regra-propria');
      await clicar('#voltar-regra-geral');
      const ag2 = await motor('campanha.agenda', { id: campC.id });
      const hoje2 = (await page.locator('#regra-campanha-hoje').textContent()) || '';
      caso('REGRA-campanha-e-volta', hoje0.includes('segue a regra geral') && marc0.join(',') === 'seg,qua' && ag.regra.da_campanha === true && ag.regra.dias.join(',') === 'ter' && livresC.length > 0 && foraC.length === 0 && naTelaC.length > 0 && naTelaC.every((x) => livresC.includes(x))
        && geral.dias.join(',') === 'seg,qua' && hoje1.includes('regra própria') && ag2.regra.da_campanha === false && ag2.regra.dias.join(',') === 'seg,qua' && hoje2.includes('segue a regra geral'),
        `nasce ${hoje0} (os campos com a regra geral: ${marc0.join(',')}); gestos: terça, 15:00 a 17:00, Guardar a regra desta campanha: ${livresC.length} horários da campanha, ${foraC.length} fora da regra dela, e a geral continua ${geral.dias.join(',')}; Voltar à regra geral: ${hoje2}`);
    }
    {
      // o compromisso da campanha: o modelo de partida, as marcas explicadas, e o escolhido guardado
      const k0 = (await motor('campanha.agenda', { id: campC.id }));
      // junção 12, passo 3 (terceiro acréscimo (z)): sem o seu, o campo fica vazio e mostra o modelo na dica e embaixo dele
      const tit0 = await page.inputValue('#compromisso-titulo');
      const txt0 = await page.inputValue('#compromisso-texto');
      const titPh = await page.getAttribute('#compromisso-titulo', 'placeholder');
      const txtPh = await page.getAttribute('#compromisso-texto', 'placeholder');
      const hojeK = (await page.locator('#compromisso-hoje').textContent()) || '';
      const expl = `${await explicacaoDe(page, 'compromisso-titulo')} ${await explicacaoDe(page, 'compromisso-texto')}`;
      await page.fill('#compromisso-titulo', 'Conversa com {nome} sobre {campanha}');
      await page.fill('#compromisso-texto', 'Texto fictício MARCADOR-COMPROMISSO para {nome}.');
      await page.fill('#compromisso-duracao', '30');
      await clicar('#guardar-compromisso');
      const rK = await recado();
      const k1 = await motor('campanha.agenda', { id: campC.id });
      await foto('11d-campanha-compromisso');
      caso('COMPROMISSO-da-campanha', k0.compromisso.modelo && tit0 === '' && txt0 === '' && titPh === semAspaAngular(k0.modelo_titulo) && txtPh === semAspaAngular(k0.modelo_texto) && hojeK.includes('modelo de partida') && expl.includes('{nome}') && expl.includes('{campanha}')
        && rK.startsWith('Compromisso desta campanha guardado') && k1.compromisso.titulo === 'Conversa com {nome} sobre {campanha}' && k1.compromisso.texto.includes('MARCADOR-COMPROMISSO') && k1.compromisso.duracao_minutos === 30 && !k1.compromisso.modelo && k1.regra.duracao_minutos === 30,
        `nasce vazio, mostrando o modelo do motor (${titPh} / ${String(txtPh).slice(0, 40)}…), com as marcas {nome} e {campanha} explicadas embaixo dos campos; gestos: título, texto e 30 minutos, Guardar o compromisso: o motor tem ${k1.compromisso.titulo}, ${k1.compromisso.duracao_minutos} min (e a regra da campanha com ${k1.regra.duracao_minutos} min)`);
    }
    {
      // o convite de agenda na Fila do dia: o título, o texto e a duração ANTES do «ok»; o «ok» preso à ficha mostrada
      const carlaC = (await motor('contatos')).find((c) => c.nome === 'Carla Modelo');
      const convidado = ['carla', 'exemplo-ficticio.test'].join('@');
      const conv = await motor('ensaio.convite_agenda', { contato: carlaC.id, campanha: campC.id, inicio: iso('15'), fim: iso('15').replace('T15:00', 'T15:30'), convidado });
      await ir('fila'); await clicar('[data-aba-fila="agenda"]');
      const sel = `[data-convite-agenda="${conv.acao}"]`;
      const tit = (await page.locator(`${sel} [data-convite-titulo]`).textContent()) || '';
      const dur = (await page.locator(`${sel} [data-convite-duracao]`).textContent()) || '';
      const txt = (await page.locator(`${sel} [data-convite-texto]`).textContent()) || '';
      const ordem = await page.locator(sel).evaluate((li) => { const b = li.querySelector('[data-ok-convite-agenda]'); const t = li.querySelector('[data-convite-texto]'); return !!b && !!t && (t.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) > 0; });
      await foto('11e-fila-convite-com-o-compromisso');
      // depois de mostrado, o compromisso muda (o título): o «ok» da ficha mostrada não vale
      const c0 = (await motor('fila')).convites_agenda.find((c) => c.acao === conv.acao);
      const x = { titulo: `${c0.titulo} (mudado)`, texto: c0.texto, duracao_minutos: c0.duracao_minutos, inicio: c0.inicio, fim: c0.fim, convidado: c0.convidado, agenda: 1 };
      await motor('acao.editar', { acao: conv.acao, texto: JSON.stringify(x) });
      await clicar(`[data-ok-convite-agenda="${conv.acao}"]`);
      const rVelha = await recado();
      const aindaNao = !(await motor('fila')).convites_agenda.find((c) => c.acao === conv.acao).aprovado;
      const titNovo = (await page.locator(`${sel} [data-convite-titulo]`).textContent()) || '';
      await clicar(`[data-ok-convite-agenda="${conv.acao}"]`);
      const aprovado = (await motor('fila')).convites_agenda.find((c) => c.acao === conv.acao).aprovado;
      caso('CONVITE-AGENDA-compromisso-antes-do-ok', tit === 'Título: Conversa com Carla Modelo sobre Campanha Ensaio Completa' && dur === 'Duração: 30 minutos' && txt.includes('MARCADOR-COMPROMISSO para Carla Modelo') && ordem
        && rVelha.startsWith('Não deu certo') && aindaNao && titNovo.includes('(mudado)') && aprovado,
        `antes do ok, a Fila do dia mostra ${tit}, ${dur} e o texto ${txt.slice(0, 50)}…; mudado o título depois de mostrado, o ok da ficha velha foi recusado (${rVelha.slice(0, 80)}), a tela passou a mostrar o novo, e o ok dele aprovou`);
    }
    {
      // a pergunta curta à extensão: ao ligar a chave e no «Testar de novo», com a extensão que demora
      await ir('regras'); await clicar('[data-secao="acesso"]');
      await ligacao({ roteiro: { extensao: 'lenta' } });
      let t0 = Date.now(); await clicar('#testar-acesso'); const tTestar = (Date.now() - t0) / 1000;
      const mTestar = (await page.locator('#acesso-teste').textContent()) || '';
      await clicar('#desligar-acesso');
      t0 = Date.now(); await clicar('#ligar-acesso'); const tLigar = (Date.now() - t0) / 1000;
      const mLigar = (await page.locator('#acesso-teste').textContent()) || '';
      await ligacao({ roteiro: { extensao: 'responde' } });
      await clicar('#testar-acesso');
      const deVolta = (await page.locator('#acesso-teste').textContent()) || '';
      caso('ACESSO-pergunta-curta', tTestar >= 9 && tTestar < 18 && tLigar >= 9 && tLigar < 18 && mTestar.includes('não respondeu no prazo (10 segundos)') && mLigar.includes('não respondeu no prazo (10 segundos)') && deVolta.includes('A extensão respondeu'),
        `com a extensão que demora: Testar de novo respondeu em ${tTestar.toFixed(1)} s e Ligar em ${tLigar.toFixed(1)} s (a pergunta curta do motor, 10 s; a longa esperaria a ligação inteira): ${mTestar.slice(0, 60)}…; de volta: ${deVolta}`);
    }
    {
      // o teste da regra nova da caixa de escrever no contato de teste, confirmado de ponta a ponta, pelos controles
      const pE = await ctl('/pessoas', { nome: 'Elisa Conectada', grau: 1, titulo: 'Cargo Fictício' });
      const urlE = `https://www.linkedin-de-mentira.test/in/${pE.pessoa.id}`;
      await motor('contatos.importar', { texto: urlE });
      const elisa = (await motor('contatos')).find((c) => (c.chave || '').includes(pE.pessoa.id) || c.perfil_url === urlE);
      await ir('regras'); await clicar('[data-secao="teste"]');
      await page.fill('#teste-endereco', elisa.perfil_url || urlE);
      await clicar('#indicar-teste');
      await ctl('/opcoes', { campos_mudados: ['conversa.escrever'] });
      await motor('ensaio.regras', { regras: { 'conversa.escrever': { regra: 'textarea[data-papel=escrever]', exemplo: 'a caixa de escrever' } } });
      await clicar('[data-secao="aprendidas"]');
      await clicar('[data-testar-regra="conversa.escrever"]');
      const rTeste = (await page.locator('[data-teste-regra]').textContent().catch(() => '')) || '';
      const esp = (await motor('aprendidas')).lista.find((x) => x.campo === 'conversa.escrever');
      const conversa = await ctlGet('/estado').catch(() => ({}));
      const chegou = JSON.stringify(conversa).includes((await motor('teste')).texto);
      await clicar('[data-aprovar-regra="conversa.escrever"]');
      const emUso = (await motor('aprendidas')).lista.find((x) => x.campo === 'conversa.escrever');
      await foto('11f-regra-testada-no-contato-de-teste');
      await clicar('[data-desfazer-regra="conversa.escrever"]');
      await ctl('/opcoes', { campos_mudados: [] });
      caso('REGRAS-teste-confirmado', rTeste.includes('confirmado. Já pode aprovar') && esp && esp.esperando && esp.esperando.teste === 'confirmado' && emUso && emUso.em_uso && emUso.em_uso.regra === 'textarea[data-papel=escrever]',
        `com a caixa de escrever mudada no LinkedIn de mentira e Elisa Conectada (conexão) como contato de teste, gesto Testar no contato de teste: ${rTeste}; a mensagem de teste chegou à conversa dela na mentira (${chegou ? 'sim' : 'não vi no estado'}); gesto Aprovar: em uso ${emUso && emUso.em_uso ? emUso.em_uso.regra : '—'}; depois, Desfazer e a mentira de volta`);
    }
    {
      // defeitos plantados na tela: o segredo que volta à tela reaberta (M-T1) e a chave que o modal não muda (M-T2)
      for (const [id, descricao] of [['M-T1', 'o segredo volta à tela reaberta'], ['M-T2', 'a confirmação no modal não muda a chave do convite de agenda'],
        ['M-T3', 'quem ficou sem entrar some do resultado da importação'], ['M-T4', 'o convite de agenda chega à Fila do dia sem o título, o texto e a duração'],
        ['M-T5', 'a regra recusada aparece com o motivo cru do motor'], ['M-T6', 'a pergunta à extensão volta a ser a longa']]) {
        const pM = await portaLivre();
        const mut = spawn(path.join(process.env.PROSPECCAO_ALVO || path.join(app, 'target'), 'debug', 'ponte-de-ensaio'), [String(pM)], {
          env: { ...process.env, PROSPECCAO_DADOS: path.join(tmp, `dados-${id}`), PROSPECCAO_MENTIRA_TELAS: `http://127.0.0.1:${pTelas}`, PROSPECCAO_MENTIRA_CONTROLE: `http://127.0.0.1:${pCtl}`, PROSPECCAO_MUTANTE_TELA: id },
          stdio: ['ignore', 'pipe', 'inherit'],
        });
        procs.push(mut);
        await esperarPorta(pM);
        const mM = async (nome, args = {}) => { const r = await (await fetch(`http://127.0.0.1:${pM}/pedido`, { method: 'POST', body: JSON.stringify({ nome, args }) })).json(); if (!r.ok) throw new Error(`${nome}: ${r.erro}`); return r.dado; };
        await mM('ensaio.agenda_base', { opcao: 'google', base: agPortas.agendas });
        const pg = await browser.newPage({ viewport: { width: 1280, height: 800 }, locale: 'pt-BR' });
        await pg.goto(`http://127.0.0.1:${pM}`); await pg.waitForFunction(() => document.body.dataset.pronto === 'sim', null, { timeout: 30000 });
        const ok = async () => { await pg.waitForTimeout(60); await pg.waitForFunction(() => document.body.dataset.pronto === 'sim', null, { timeout: 30000 }); };
        await pg.click('.menu-item[data-area="regras"]'); await ok(); await pg.click('[data-secao="agenda"]'); await ok();
        let pegou;
        if (id === 'M-T1') {
          await pg.selectOption('#agenda-forma', 'api'); await ok(); await pg.click('#abrir-colar'); await ok();
          await pg.fill('[data-nome="token"]', SEG_API); await pg.click('#ligar-agenda'); await ok();
          const lugares = await provaDoSegredo(pg, mM);
          pegou = lugares.some(([, x]) => !x);
        } else if (id === 'M-T2') {
          await pg.click('#mudar-convite-agenda'); await pg.waitForTimeout(80); await pg.click('#modal-confirmar'); await ok();
          pegou = (await pg.locator('#convite-agenda-situacao').textContent()) !== 'Ativado';
        } else if (id === 'M-T5') {
          await pg.fill('#regra-duracao', 'uma hora'); await pg.click('#guardar-regra'); await ok();
          const t = (await pg.locator('#recado').textContent().catch(() => '')) || '';
          pegou = !t.includes('Escreva a duração da reunião em minutos') || TECNICO.some((x) => x.test(t));
        } else if (id === 'M-T6') {
          await pg.click('[data-secao="acesso"]'); await ok();
          await mM('ensaio.ligacao', { roteiro: { extensao: 'lenta' } });
          const t0 = Date.now(); await pg.click('#ligar-acesso'); await ok(); const seg = (Date.now() - t0) / 1000;
          pegou = seg >= 18;
        } else {
          // M-T3 e M-T4 numa campanha do próprio defeito: a busca trazida duas vezes (na segunda, ninguém entra) e um convite de agenda
          const cId = (await mM('campanha.criar', { nome: 'Campanha do defeito', passos: [{ tipo: 'visitar', dias: 0 }] })).id;
          await mM('contatos.importar', { texto: url('Carla Modelo') });
          if (id === 'M-T3') {
            await mM('acesso.ligar', { ligado: true });
            await mM('ensaio.ligacao', { roteiro: { sales: 'lista', itens: [{ nome: 'Lead Fictícia Um', lead_url: 'https://www.linkedin.com/sales/lead/ACwFICT01,NAME_SEARCH,AB01', perfil_url: 'https://www.linkedin.com/in/lead-ficticia-um' }] } });
            await pg.goto(`http://127.0.0.1:${pM}`); await ok();
            await pg.click('.menu-item[data-area="campanhas"]'); await ok(); await pg.click(`[data-campanha="${cId}"]`); await ok(); await pg.click('[data-aba="pessoas"]'); await ok();
            await pg.click('#trazer-busca'); await ok(); await pg.click('#trazer-busca'); await ok();
            const lidas = (await pg.locator('#resultado-busca').textContent().catch(() => '')) || '';
            const sem = await pg.locator('[data-sem-entrar]').count();
            const entr = (await pg.locator('#busca-entraram').textContent().catch(() => '')) || '';
            pegou = !(lidas.startsWith('1 pessoa lida') && entr.includes('(0)') && sem === 1);
          } else {
            const carla = (await mM('contatos')).find((c) => (c.chave || '').includes(ids['Carla Modelo']) || c.nome === 'Carla Modelo');
            const conv = await mM('ensaio.convite_agenda', { contato: carla.id, campanha: cId, inicio: iso('11'), fim: iso('12'), convidado: ['carla', 'exemplo-ficticio.test'].join('@') });
            await pg.click('.menu-item[data-area="fila"]'); await ok(); await pg.click('[data-aba-fila="agenda"]'); await ok();
            const t = (await pg.locator(`[data-convite-agenda="${conv.acao}"] [data-convite-titulo]`).textContent().catch(() => '')) || '';
            pegou = !t.startsWith('Título: Reunião: Campanha do defeito') || (await pg.locator(`[data-ok-convite-agenda="${conv.acao}"]`).count()) === 0;
          }
        }
        await pg.close(); mut.kill('SIGTERM');
        caso(`MUTANTE-${id}`, pegou, `defeito plantado (${descricao}): ${pegou ? 'pego' : 'NÃO pego'}`);
      }
    }
    agMentira.kill('SIGTERM');
    // os achados da navegação do gerente e a autorização da agenda pelo navegador (bloco próprio, outra instalação)
    if (!SO_PRINCIPAL) {
    await blocoAchados({ ctl, browser, tmp, pTelas, pCtl, procs, url, ids });
    await blocoJuncao7({ browser, tmp, pTelas, pCtl, procs });
    await blocoJuncao8({ browser, tmp, pTelas, pCtl, procs });
    await blocoJuncao9({ browser, tmp, pTelas, pCtl, procs });
    await blocoJuncao10({ browser, tmp, pTelas, pCtl, procs, caso, portaLivre, esperarPorta, app, aqui });
    await blocoJuncao11({ browser, tmp, pTelas, pCtl, procs, caso, portaLivre, esperarPorta, app, aqui });
    await blocoJuncao12({ browser, tmp, pTelas, pCtl, procs, caso, portaLivre, esperarPorta, app, aqui });
    await blocoJuncao13({ browser, tmp, pTelas, pCtl, procs, caso, portaLivre, esperarPorta, app, aqui });
    await blocoJuncao14({ browser, tmp, pTelas, pCtl, procs, caso, portaLivre, esperarPorta, app, aqui });
    await blocoJuncao15({ browser, tmp, pTelas, pCtl, procs, caso, portaLivre, esperarPorta, app, aqui });
    await blocoJuncao17({ browser, tmp, pTelas, pCtl, procs, caso, portaLivre, esperarPorta, app, casa });
    await blocoJuncao18({ browser, tmp, pTelas, pCtl, procs, caso, portaLivre, esperarPorta, app, aqui });
    await blocoErrosEModelo({ browser, tmp, pTelas, pCtl, procs, caso, portaLivre, esperarPorta, app, telasDir });
    await blocoComunicacaoENomes({ browser, tmp, pTelas, pCtl, procs, caso, portaLivre, esperarPorta, app, aqui, telasDir });
    // ordem prospeccao-desenho-regras-e-componentes@1: o levantamento, o conferente das regras de desenho com os defeitos
    // plantados, a folha de amostras e as imagens de depois
    await blocoDesenhoRegras({ browser, tmp, pTelas, pCtl, procs, caso, portaLivre, esperarPorta, app, aqui, telasDir });
    }
    // ordem prospeccao-tela-comunicacao-e-nomes@1: as linhas novas com detalhe longo no Registro da instalação do ensaio,
    // para a revisão de desenho medir o Registro com elas nos três tamanhos
    for (const [tipo, detalhe] of [
      ['revisao-segurou', { forma: 'responder de forma mais contida', motivo: 'o contato só cumprimentou e a resposta já trazia horários e pedia o e-mail, o que não responde ao que ele disse (ensaio, texto longo de propósito)', tentativa: 2 }],
      ['pedido-do-contato', { forma: 'PEDIU', motivo: 'pediu terça ou quinta da semana que vem, às 15h (ensaio)', dias: ['2026-12-01T15:00', '2026-12-03T15:00'], pedidos: [{ pedido: 'terça 01/12 15h', situacao: 'livre' }, { pedido: 'quinta 03/12 15h', situacao: 'ocupado' }], ignorados: ['amanhã'] }],
      ['aviso-interpretado', { acao: 1, tipo: 'convite', aviso: 'Convite enviado a Maria Aparecida Fictícia de Albuquerque Exemplo', origem: 'texto que a página mostrou', forma: 'DEU CERTO', motivo: 'o aviso diz que o convite saiu (ensaio)' }],
      ['convite-pulado', { motivo: 'a pessoa já respondeu na conversa', pelo: 'a conversa', passo: 2, hora: '2026-11-25T10:00:00-03:00' }],
    ]) await motor('ensaio.registrar', { tipo, detalhe });

    // ----- a revisão de desenho: toda tela e todo estado, em três larguras -----
    const LARGURAS = [[1024, 640], [1280, 800], [1440, 900]];
    // junção 15, passo 3 (C26-08): um aviso de cada tipo que a tela nomeia (a tabela TIPO_AVISO, lida do próprio código da
    // tela), além dos que o ensaio já fez nascer, para a revisão medir cada um nos três tamanhos
    const tiposDeAviso = (() => { const f = fs.readFileSync(path.join(process.env.PROSPECCAO_UI || path.join(app, 'ui'), 'app.js'), 'utf8'); const i = f.indexOf('const TIPO_AVISO = '); const j = f.indexOf('};', i); return Object.keys(new Function(`return ${f.slice(i + 19, j + 1)}`)()); })();
    // ordem prospeccao-desenho-telas-nomes-e-textos@2, passo 1: o aviso se fecha sozinho quando a causa passa; os tipos cuja
    // causa o motor vê ganham a causa antes (e ela sai depois da medida), para cada tipo ficar aberto na tela medida
    const CAUSAS_DO_AVISO = ['verificacao', 'limite', 'regra-nova', 'agenda', 'agenda-autorizacao-vencida', 'caixa-sales'];
    for (const t of CAUSAS_DO_AVISO) await motor('ensaio.causa_do_aviso', { tipo: t });
    for (const t of tiposDeAviso) await motor('ensaio.aviso', { tipo: t, texto: `Aviso fictício do tipo ${t}, para medir o desenho com um aviso de cada tipo: o texto é longo de propósito, como os de verdade, para ver a quebra de linha na lista de avisos.` });
    const estados = [
      ['fila-para-sair', async () => { await ir('fila'); await clicar('[data-aba-fila="sair"]'); }],
      ['modal-aprovar-texto-fixo', async () => { await clicar('[data-aprovar]'); }],
      ['fila-avulsas', async () => { await clicar('[data-aba-fila="avulsas"]'); }],
      ['fila-voltou-para-voce', async () => { await clicar('[data-aba-fila="voltou"]'); }],
      ['campanha-pessoas', async () => { await ir('campanhas'); await clicar(`[data-campanha="${campA.id}"]`); await clicar('[data-aba="pessoas"]'); }],
      ['campanha-escolha-ao-por-de-volta', async () => { const b = (await membrosA()).find((m) => m.chave && m.chave.includes(ids['Bruno Exemplo'])); await clicar(`[data-selecionar="${b.contato}"]`); await clicar('#tirar-selecionados'); await clicar(`[data-selecionar="${b.contato}"]`); await clicar('#por-de-volta'); }],
      ['campanha-editar', async () => { await confirmarNoModal('pôr de volta na campanha', 'retomar'); await clicar('[data-aba="campanha"]'); }, 'continua'],
      ['campanha-numeros', async () => { await clicar('[data-aba="numeros"]'); }],
      ['campanha-completa-editar', async () => { await clicar('[data-campanha]:has-text("Campanha Ensaio Completa")'); await clicar('[data-aba="campanha"]'); }],
      ['campanha-nome-longo-pessoas', async () => { await clicar(`[data-campanha="${idLongo}"]`); await clicar('[data-aba="pessoas"]'); }],
      ['campanha-nome-longo-editar', async () => { await clicar('[data-aba="campanha"]'); }],
      ['nova-campanha', async () => { await clicar('#nova-campanha'); }],
      ['recado-de-erro', async () => { await page.fill('#campanha-nome', ''); await clicar('#criar-campanha'); }],
      ['contatos', async () => { await ir('contatos'); }],
      ['modal-tirar-da-lista', async () => { await page.fill('#nunca-endereco', 'https://www.linkedin.com/in/maria-aparecida-ficticia-de-albuquerque-exemplo-e-teste-moura-longa'); await clicar('#nunca-incluir'); await clicar('[data-tirar]'); }],
      ['conversas', async () => { await ir('conversas'); }],
      ['modal-ligar-campanha', async () => { await ir('campanhas'); await clicar('[data-campanha]:has-text("Campanha Ensaio Completa")'); await clicar('#ligar-campanha'); }],
      ['modal-ligar-envio-direto', async () => { await clicar('#ligar-direto'); }],
      ['fila-convites-de-agenda', async () => { await ir('fila'); await clicar('[data-aba-fila="agenda"]'); }],
      ...['acesso', 'sobre', 'agenda', 'limites', 'seguranca', 'conversas', 'conta', 'ia', 'abertas', 'teste', 'aprendidas', 'rotinas'].map((sec) => [`regras-${sec}`, async () => { if ((await page.locator('.config').count()) === 0) await ir('regras'); await clicar(`[data-secao="${sec}"]`); }]),
      ['regras-agenda-regra-recusada', async () => { await clicar('[data-secao="agenda"]'); await page.fill('#regra-fim', '08:00'); await clicar('#guardar-regra'); }],
      ['campanha-trazida-da-busca', async () => {
        await ligacao({ roteiro: { sales: 'lista', itens: [{ nome: 'Lead Fictícia Um', lead_url: 'https://www.linkedin.com/sales/lead/ACwFICT01,NAME_SEARCH,AB01', perfil_url: 'https://www.linkedin.com/in/lead-ficticia-um' },
          { nome: 'Ana Fictícia', lead_url: 'https://www.linkedin.com/sales/lead/ACwFICT03,NAME_SEARCH,AB03', perfil_url: url('Ana Fictícia') }] } });
        await ir('campanhas'); await clicar('[data-campanha]:has-text("Campanha Ensaio Completa")'); await clicar('[data-aba="pessoas"]'); await clicar('#trazer-busca');
        await ligacao({ roteiro: { sales: 'sem-aba', itens: [] } });
      }],
      ['regras-agenda-pela-api', async () => { if ((await page.locator('.config').count()) === 0) await ir('regras'); await clicar('[data-secao="agenda"]'); await page.selectOption('#agenda-forma', 'api'); await pronto(); }],
      ['modal-convite-de-agenda', async () => { await clicar('#mudar-convite-agenda'); }],
      ['registro-o-que-saiu', async () => { await ir('registro'); }],
      ['registro-acontecimentos', async () => { await clicar('.pilula:has-text("Acontecimentos")'); }],
      ['avisos', async () => { await ir('avisos'); }],
      ['busca-aberta', async () => { await page.fill('#busca input', 'Fictícia'); await page.waitForSelector('#resultados-busca', { timeout: 10000 }); }],
      ['parar-tudo', async () => { await page.keyboard.press('Escape'); await clicar('#parar-tudo'); }],
      ['modal-soltar-parar', async () => { await clicar('#soltar-tudo'); }],
      ['ajuda', async () => { await confirmarNoModal('soltar o parar tudo'); await ir('ajuda'); }, 'continua'],
    ];
    const medida = { larguras: LARGURAS.map((x) => x.join('×')), estados: [] };
    const nomes = new Set();
    const ajudaPorEstado = [];
    const funcaoPorEstado = [];
    for (const [nome, abrir, continua] of estados) {
      await page.setViewportSize({ width: 1280, height: 800 });
      if (!continua) await fecharModal();
      await abrir();
      await page.evaluate(() => window.scrollTo(0, 0));
      for (const x of await lerNomes(page)) nomes.add(x);
      ajudaPorEstado.push({ estado: nome, ...(await medirAjuda(page)) });
      // ordem prospeccao-desenho-cortes-e-funcao@1, passos 3 e 4: as frases com verbo e o que não tem função, em cada estado
      funcaoPorEstado.push({ estado: nome, funcao: await medirFuncao(page) });
      todosOsErrosDeEstilo[`estado-${nome}`] = await conferirTela(page, cdp, `estado-${nome}`);
      await page.evaluate(() => window.scrollTo(0, 0));
      const porLargura = {};
      for (const [w, a] of LARGURAS) {
        await page.setViewportSize({ width: w, height: a });
        await page.waitForTimeout(120);
        porLargura[`${w}×${a}`] = await medirDesenho(page);
      }
      medida.estados.push({ estado: nome, ...porLargura });
    }
    await page.setViewportSize({ width: 1280, height: 800 });
    {
      // ordem prospeccao-desenho-cortes-e-funcao@1, passo 3: nos estados da revisão de desenho (modais, recados, faixas e
      // dados longos), toda frase com verbo à vista tem a função dita, fora da Ajuda; a lista inteira vai para o arquivo
      const sem = funcaoPorEstado.filter((e) => !/ajuda/.test(e.estado)).flatMap((e) => e.funcao.frases.filter((f) => f.funcao === 'sem função dita').map((f) => `${e.estado}: ${f.texto.slice(0, 90)}`));
      const total = funcaoPorEstado.reduce((n, e) => n + e.funcao.frases.length, 0);
      fs.writeFileSync(path.join(telasDir, 'frases-medidas.json'), JSON.stringify({ hora: new Date().toISOString(), estados: funcaoPorEstado.map((e) => ({ estado: e.estado, frases: e.funcao.frases, sem_conteudo: e.funcao.sem_conteudo, campos_sem_nome: e.funcao.campos_sem_nome, valores_duas_vezes: e.funcao.valores_duas_vezes, texto_de_programa: e.funcao.texto_de_programa })) }, null, 1).replace(/\/(?:private\/)?var\/folders\/[^\s"]*/g, '<pasta temporária>'));
      // passo 4: nos mesmos estados, nenhum cartão, faixa ou caixa sem conteúdo, campo sem nome, valor dito duas vezes na
      // linha nem texto de programa à vista
      const semFuncao = funcaoPorEstado.flatMap((e) => [...e.funcao.sem_conteudo.cartoes.map((x) => `${e.estado}: cartão ${x.tipo} ${x.titulo}`), ...e.funcao.sem_conteudo.faixas.map((x) => `${e.estado}: faixa ${x}`),
        ...e.funcao.campos_sem_nome.map((x) => `${e.estado}: campo sem nome ${x}`), ...e.funcao.valores_duas_vezes.map((x) => `${e.estado}: valor duas vezes ${x}`), ...e.funcao.texto_de_programa.map((x) => `${e.estado}: texto de programa ${x}`)]);
      caso('DT-SEM-FUNCAO', semFuncao.length === 0, `${funcaoPorEstado.length} telas e estados da revisão de desenho: ${semFuncao.length ? `${semFuncao.length} elemento(s) sem função: ${semFuncao.slice(0, 6).join(' | ')}` : 'nenhum cartão, faixa ou caixa sem conteúdo, nenhum campo sem nome, nenhum valor dito duas vezes, nenhum texto de programa'}`);
      caso('DT-FRASES-COM-FUNCAO', sem.length === 0, `${total} frases com verbo em ${funcaoPorEstado.length} telas e estados da revisão de desenho: ${sem.length ? `${sem.length} sem função dita: ${sem.slice(0, 6).join(' | ')}` : 'todas com a função dita (estado, resultado, erro, confirmação), fora da Ajuda'}`);
    }
    for (const [w, a] of LARGURAS) {
      const k = `${w}×${a}`;
      const probs = medida.estados.flatMap((e) => e[k].problemas.map((p) => `${e.estado}: ${p.tipo} ${p.el} (${p.det})`));
      const total = medida.estados.reduce((n, e) => n + e[k].medidos, 0);
      caso(`DESENHO-${k}`, probs.length === 0, `${medida.estados.length} telas e estados, ${total} elementos medidos: ${probs.length ? `${probs.length} problemas: ${probs.slice(0, 4).join(' | ')}` : 'nada fora da janela, nada fora do botão ou da caixa, nenhum texto cortado sem reticências, nada sobre outro'}`);
    }
    {
      // junção 15, passo 3 (C26-08): os dois tamanhos do caso (o menor que o aplicativo deixa, lido da configuração da
      // janela, e 1440 por 900), cada área da cena, os dados longos e um aviso de cada tipo, sem problema de desenho
      const conf = fs.readFileSync(path.join(app, 'tauri.conf.json'), 'utf8');
      const minimo = [Number((conf.match(/"minWidth":\s*(\d+)/) || [])[1]), Number((conf.match(/"minHeight":\s*(\d+)/) || [])[1])];
      const tamanhos = [minimo.join('×'), '1440×900'];
      const medidos = tamanhos.filter((k) => medida.estados.every((e) => e[k]));
      const AREAS_C2608 = [['contatos', /^contatos$/], ['campanhas', /^campanha-editar$/], ['lista de pessoas da campanha', /^campanha-pessoas$/], ['regras', /^regras-/], ['fila do dia', /^fila-/], ['conversas', /^conversas$/], ['registro', /^registro-/], ['criar campanha', /^nova-campanha$/], ['avisos', /^avisos$/]];
      const faltaArea = AREAS_C2608.filter(([, re]) => !medida.estados.some((e) => re.test(e.estado))).map(([a]) => a);
      const probs = medidos.flatMap((k) => medida.estados.flatMap((e) => e[k].problemas.map((p) => `${k} ${e.estado}: ${p.tipo} ${p.el}`)));
      const totalMedidos = medidos.reduce((n, k) => n + medida.estados.reduce((m, e) => m + e[k].medidos, 0), 0);
      const longos = resultados.find((r) => r.id === 'DADOS-longos');
      const avisosNaTela = (await motor('estado')).avisos.map((a) => a.tipo);
      const faltaAviso = tiposDeAviso.filter((t) => !avisosNaTela.includes(t));
      for (const t of CAUSAS_DO_AVISO) await motor('ensaio.causa_do_aviso', { tipo: t, tirar: true });
      caso('C26-08', medidos.length === 2 && !faltaArea.length && !probs.length && longos && longos.passou && !faltaAviso.length && tiposDeAviso.length > 0,
        `tamanhos ${tamanhos.join(' e ')} (o menor da configuração da janela) ${medidos.length === 2 ? 'medidos' : 'NÃO medidos'}; áreas da cena ${AREAS_C2608.length - faltaArea.length} de ${AREAS_C2608.length}${faltaArea.length ? ` (faltam: ${faltaArea.join(', ')})` : ''}; dados longos: ${longos ? longos.detalhe.slice(0, 120) : 'não medidos'}; avisos abertos de ${tiposDeAviso.length - faltaAviso.length} de ${tiposDeAviso.length} tipos${faltaAviso.length ? ` (faltam: ${faltaAviso.join(', ')})` : ''}; ${totalMedidos} elementos medidos nos dois tamanhos, ${probs.length} problemas${probs.length ? `: ${probs.slice(0, 4).join(' | ')}` : ''}`);
    }
    // um defeito plantado de cada tipo tem de ser pego
    await ir('fila');
    const plantados = [
      ['fora-da-janela', '.pagina { width: 1600px !important; max-width: none !important; }', null],
      ['texto-fora-da-caixa', '#montar-fila { width: 40px !important; min-width: 0px !important; }', 'montar-fila'],
      ['cortado-sem-reticencias', '.cartao-titulo-18 { width: 40px !important; overflow: hidden !important; white-space: nowrap !important; }', 'cartao-titulo-18'],
      ['sobreposto', '#montar-fila { position: relative !important; top: -60px !important; }', 'montar-fila'],
    ];
    const pegos = [];
    for (const [tipo, css, alvo] of plantados) {
      const tag = await page.addStyleTag({ content: css });
      await page.waitForTimeout(100);
      const m = await medirDesenho(page);
      await tag.evaluate((el) => el.remove());
      const pegou = m.problemas.some((p) => p.tipo === tipo && (!alvo || p.el.includes(alvo) || p.det.includes(alvo)));
      pegos.push(pegou);
      caso(`DESENHO-plantado-${tipo}`, pegou, `defeito plantado (${css.split('{')[0].trim()}): ${pegou ? 'pego' : 'NÃO pego'}; ${m.problemas.length} problemas acusados`);
    }
    {
      // a dica comprida da versão anterior da busca do topo, plantada de volta, tem de ser pega
      await page.evaluate(() => { document.querySelector('#busca input').placeholder = 'Pesquisar contato, campanha ou conversa'; });
      const m = await medirDesenho(page);
      await page.evaluate(() => { document.querySelector('#busca input').placeholder = 'Pesquisar'; });
      const pegou = m.problemas.some((p) => p.tipo === 'cortado-sem-reticencias' && p.det.includes('Pesquisar contato'));
      caso('DESENHO-plantado-dica-cortada', pegou, `a dica comprida da busca do topo (como era na versão anterior): ${pegou ? 'pega' : 'NÃO pega'}`);
    }
    fs.writeFileSync(path.join(telasDir, 'desenho-medido.json'), JSON.stringify({ hora: new Date().toISOString(), ...medida }, null, 1));

    // ----- a ajuda: cada área e cada campo com a explicação à vista; a área de Ajuda na ordem de montar e ligar -----
    {
      const tx = textosDaAjuda();
      // a busca do topo copia a do LinkedIn (sem texto embaixo); ordem prospeccao-desenho-cortes-e-funcao@1, passo 1: ao tocar
      // nela nada se abre para explicar, e a explicação dela está na parte da Ajuda que a barra abre de qualquer tela
      await ir('fila');
      await page.click('#busca input'); await page.waitForTimeout(150);
      const abriuExplicacao = (await page.locator('#resultados-busca').count()) > 0;
      const ctxBusca = await page.evaluate(() => window.ajudaDaTela());
      const buscaTexto = !abriuExplicacao && ctxBusca.chaves.includes('busca') ? (ctxBusca.textos.busca || '') : '';
      await page.keyboard.press('Escape'); await page.mouse.click(5, 300); await page.waitForTimeout(100);
      const buscaOk = buscaTexto === tx.campos.busca[1];
      caso('AJUDA-busca-ao-tocar', buscaOk, `ao tocar na busca do topo, ${abriuExplicacao ? 'ABRE uma lista que explica' : 'nada se abre para explicar'}; na parte da Ajuda que a barra abre: ${buscaTexto}`);
      const vistos = new Map();
      for (const e of ajudaPorEstado) for (const c of e.campos) {
        const k = `${c.chave || '(sem explicação)'} · ${c.campo}`;
        const ok = c.explicado || (c.chave === 'busca' && buscaOk);
        vistos.set(k, (vistos.has(k) ? vistos.get(k) : true) && ok);
      }
      const faltam = [...vistos].filter(([, ok]) => !ok).map(([k]) => k);
      const chaves = new Set([...vistos.keys()].map((k) => k.split(' · ')[0]));
      caso('AJUDA-cada-campo', faltam.length === 0, `${vistos.size - faltam.length} de ${vistos.size} campos à vista (${chaves.size} explicações diferentes, em ${ajudaPorEstado.length} telas e estados) com a explicação na parte da Ajuda que a barra abre${faltam.length ? `; sem explicação: ${faltam.slice(0, 8).join(' | ')}` : ''}`);
      const areas = [...new Set(ajudaPorEstado.map((e) => e.area))];
      // ordem prospeccao-desenho-telas-nomes-e-textos@2 (passos 3 e 5): a frase que diz para que cada área serve sai da
      // tela e continua alcançável na Ajuda, em O que cada área faz, com o mesmo texto; a exigência de toda área ter a
      // explicação continua, na forma nova
      await ir('ajuda');
      const naAjudaArea = await page.locator('[data-ajuda-area-texto]').evaluateAll((els) => els.map((e) => [e.dataset.ajudaAreaTexto, e.innerText]));
      const comTexto = Object.keys(tx.areas).filter((a) => a === 'ajuda' || naAjudaArea.some(([k, t]) => k === a && t.includes(tx.areas[a])));
      caso('AJUDA-cada-area', comTexto.length === Object.keys(tx.areas).length && areas.length === Object.keys(tx.areas).length, `${comTexto.length} de ${Object.keys(tx.areas).length} áreas com a explicação de para que servem alcançável na Ajuda (O que cada área faz), com o mesmo texto; áreas vistas: ${areas.join(', ')}`);
      // a área de Ajuda reúne todas as explicações, na ordem dos passos
      await ir('ajuda');
      const passos = await page.locator('[data-passo-ajuda]').count();
      const itensAjuda = await page.locator('[data-ajuda-item]').evaluateAll((els) => els.map((e) => [e.dataset.ajudaItem, e.innerText]));
      const naAjuda = new Set(itensAjuda.map(([k]) => k));
      const foraDaAjuda = Object.keys(tx.campos).filter((k) => !naAjuda.has(k));
      const iguais = itensAjuda.filter(([k, t]) => t.includes(tx.campos[k][0]) && t.includes(tx.campos[k][1])).length;
      const titulos = await page.locator('[data-passo-ajuda] h2').allInnerTexts();
      caso('AJUDA-area-na-ordem', passos === tx.passos && foraDaAjuda.length === 0 && iguais === itensAjuda.length && /^1\. Ligue/.test(titulos[0]) && titulos.findIndex((x) => /Ligue a campanha/.test(x)) > titulos.findIndex((x) => /Monte a campanha/.test(x)) && titulos.findIndex((x) => /Diga quem você é/.test(x)) < titulos.findIndex((x) => /Monte a campanha/.test(x)) && titulos.findIndex((x) => /Teste com o contato/.test(x)) < titulos.findIndex((x) => /Ligue a campanha/.test(x)),
        `${passos} passos, de ${titulos[0]} a ${titulos[titulos.length - 1]}; ${naAjuda.size} de ${Object.keys(tx.campos).length} explicações dos campos reunidas, ${iguais} de ${itensAjuda.length} com o mesmo texto do campo${foraDaAjuda.length ? `; fora: ${foraDaAjuda.join(', ')}` : ''}`);
      // nenhum dado de ninguém escrito no programa: sem endereço de perfil, e-mail, telefone ou documento nos textos
      const todos = [...Object.values(tx.areas), ...Object.values(tx.campos).flat()].join(' \n ');
      const dado = todos.match(/linkedin\.com\/in\/|@[a-z0-9]|\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b|\(\d{2}\)\s?\d{4,5}|\b\d{8,}\b/i);
      caso('AJUDA-sem-dado-de-ninguem', !dado, `${Object.keys(tx.campos).length + Object.keys(tx.areas).length} textos da ajuda lidos: ${dado ? `achado ${dado[0]}` : 'nenhum endereço de perfil, e-mail, telefone ou documento'}`);
      // defeito plantado: a explicação de um campo escondida tem de ser pega
      await ir('campanhas'); await clicar('#nova-campanha');
      // (ordem prospeccao-desenho-cortes-e-funcao@1, passo 1: a explicação do Nome tirada da parte da Ajuda que a barra abre)
      await page.evaluate(() => { const f = window.ajudaDaTela; window.__ajudaDaTela = f; window.ajudaDaTela = () => { const c = f(); c.chaves = c.chaves.filter((k) => k !== 'nome'); return c; }; });
      const plantada = await medirAjuda(page);
      await page.evaluate(() => { window.ajudaDaTela = window.__ajudaDaTela; });
      const pegou = plantada.campos.some((c) => c.chave === 'nome' && !c.explicado);
      caso('AJUDA-plantado', pegou, `a explicação do campo Nome tirada da parte da Ajuda que a barra abre: ${pegou ? 'pega' : 'NÃO pega'} pela medida da ajuda`);
      fs.writeFileSync(path.join(telasDir, 'ajuda-medida.json'), JSON.stringify({ hora: new Date().toISOString(), campos: [...vistos].map(([k, ok]) => ({ campo: k, explicado: ok })), areas, por_estado: ajudaPorEstado }, null, 1));
    }
    const listaNomes = [...nomes].sort((a, b) => a.localeCompare(b, 'pt-BR'));
    const tecnicos = listaNomes.filter((x) => TECNICO.some((r) => r.test(x)));
    fs.writeFileSync(path.join(telasDir, 'nomes.json'), JSON.stringify({ hora: new Date().toISOString(), total: listaNomes.length, tecnicos, nomes: listaNomes }, null, 1));
    caso('NOMES-sem-tecnico', tecnicos.length === 0, `${listaNomes.length} rótulos, títulos, botões e opções lidos em ${estados.length} estados: ${tecnicos.length ? `${tecnicos.length} com nome técnico: ${tecnicos.slice(0, 5).join(' | ')}` : 'nenhum com nome técnico ou do código'}`);
    // um nome técnico plantado tem de ser pego pela revisão de nomes
    const plantadoNome = ['Opção opcao-p41 em vigor'].filter((x) => TECNICO.some((r) => r.test(x)));
    caso('NOMES-plantado', plantadoNome.length === 1, 'um rótulo técnico plantado (opcao-p41) é acusado pela revisão de nomes');

    // ----- criar automaticamente com a IA desligada: a tela diz por que não pode e o que fazer -----
    {
      const pSem = await portaLivre();
      const sem = spawn(path.join(process.env.PROSPECCAO_ALVO || path.join(app, 'target'), 'debug', 'ponte-de-ensaio'), [String(pSem)], {
        env: Object.fromEntries(Object.entries({ ...process.env, PROSPECCAO_DADOS: path.join(tmp, 'dados-sem-ia'), PROSPECCAO_MENTIRA_TELAS: `http://127.0.0.1:${pTelas}`, PROSPECCAO_MENTIRA_CONTROLE: `http://127.0.0.1:${pCtl}` }).filter(([k]) => k !== 'PROSPECCAO_IA_ENSAIO')),
        stdio: ['ignore', 'pipe', 'inherit'],
      });
      procs.push(sem);
      await esperarPorta(pSem);
      const p2 = await browser.newPage({ viewport: { width: 1280, height: 800 }, locale: 'pt-BR' });
      await p2.goto(`http://127.0.0.1:${pSem}`);
      await p2.waitForFunction(() => document.body.dataset.pronto === 'sim', null, { timeout: 30000 });
      await p2.click('.menu-item[data-area="campanhas"]'); await p2.waitForTimeout(60);
      await p2.waitForFunction(() => document.body.dataset.pronto === 'sim', null, { timeout: 30000 });
      const semIa = (await p2.locator('#sem-ia').textContent().catch(() => '')) || '';
      const apagado = (await p2.locator('#criar-automatica[disabled]').count()) === 1;
      const mSem = [];
      for (const [w, a2] of [[1024, 640], [1280, 800], [1440, 900]]) { await p2.setViewportSize({ width: w, height: a2 }); await p2.waitForTimeout(120); mSem.push(await medirDesenho(p2)); }
      await p2.setViewportSize({ width: 1280, height: 800 });
      await p2.screenshot({ path: path.join(telasDir, '02g-criar-automaticamente-sem-ia.png'), fullPage: true });
      await p2.close();
      sem.kill('SIGTERM');
      const probsSem = mSem.flatMap((m) => m.problemas);
      // passo 13 da ordem prospeccao-desenho-telas-nomes-e-textos@2 (regra d): o porquê e o que fazer, sem citar botão nem seção
      caso('AUTO-sem-ia', semIa.includes('A IA está desativada') && semIa.includes('a campanha se monta pelos campos') && apagado && probsSem.length === 0,
        `sem IA, o botão fica apagado e a tela diz por quê e o que fazer: ${semIa.trim().slice(0, 90)}…; desenho medido nas três larguras: ${probsSem.length} problemas`);
    }

    // ----- outra instalação de ensaio, que nunca liga a chave: nada lê nem sai, contado -----
    {
      const pN = await portaLivre();
      const nunca = spawn(path.join(process.env.PROSPECCAO_ALVO || path.join(app, 'target'), 'debug', 'ponte-de-ensaio'), [String(pN)], {
        env: { ...process.env, PROSPECCAO_DADOS: path.join(tmp, 'dados-sem-acesso'), PROSPECCAO_MENTIRA_TELAS: `http://127.0.0.1:${pTelas}`, PROSPECCAO_MENTIRA_CONTROLE: `http://127.0.0.1:${pCtl}` },
        stdio: ['ignore', 'pipe', 'inherit'],
      });
      procs.push(nunca);
      await esperarPorta(pN);
      const m2 = async (nome, args = {}) => { const r = await (await fetch(`http://127.0.0.1:${pN}/pedido`, { method: 'POST', body: JSON.stringify({ nome, args }) })).json(); if (!r.ok) throw new Error(`${nome}: ${r.erro}`); return r.dado; };
      const pessoas = [];
      for (const n of ['Elisa Fictícia', 'Fabio Exemplo']) { const r = await ctl('/pessoas', { nome: n, grau: 2, titulo: 'Cargo Fictício' }); pessoas.push(`https://www.linkedin-de-mentira.test/in/${r.pessoa.id}`); }
      const enviadosAntes = JSON.stringify(await ctlGet('/enviados'));
      const idN = (await m2('campanha.criar', { nome: 'Campanha sem acesso', passos: [{ tipo: 'visitar', dias: 0 }], objetivo: 'Provar que nada sai.' })).id;
      await m2('contatos.importar', { texto: pessoas.join('\n'), campanha: idN });
      await m2('campanha.ligar', { id: idN, ligada: true });
      const montou = await m2('fila.montar');
      const f = await m2('fila');
      if (f.impressao) await m2('fila.ok', { impressao: f.impressao }).catch(() => null);
      for (const r of ['enviar', 'ler-respostas', 'montar-fila']) await m2('ensaio.rotina', { nome: r, vezes: 3, passo_minutos: 10 });
      const busca = await m2('busca.trazer', {}).then(() => 'trouxe').catch((e) => e.message);
      const p3 = await browser.newPage({ viewport: { width: 1280, height: 800 }, locale: 'pt-BR' });
      await p3.goto(`http://127.0.0.1:${pN}`);
      await p3.waitForFunction(() => document.body.dataset.pronto === 'sim', null, { timeout: 30000 });
      const hoje = (await p3.locator('[data-hoje-acesso]').textContent()) || '';
      await p3.close();
      const l = await m2('ensaio.ligacao');
      const e = await m2('estado');
      caso('ACESSO-nunca-ligado-nada-sai', l.pedidos_ao_acesso === 0 && l.pedidos_a_ligacao === 0 && l.acesso_no_motor === 'desligado' && !e.chaves.acesso.ligado && JSON.stringify(await ctlGet('/enviados')) === enviadosAntes && busca.includes('desligado') && hoje === 'Desativado',
        `instalação nova, chave nunca ligada: campanha ligada com 2 pessoas, fila montada (${JSON.stringify(montou).slice(0, 60)}…), ok dado, rotinas de enviar, ler respostas e montar fila 3 vezes cada, e trazer da busca: ${l.pedidos_ao_acesso} pedidos ao acesso, ${l.pedidos_a_ligacao} à ligação de ensaio, nada novo no LinkedIn de mentira; Hoje diz ${hoje}`);
      nunca.kill('SIGTERM');
    }

    if (!SO_PRINCIPAL) await blocoRotinas({ ctl, ctlGet, browser, tmp, pTelas, pCtl, procs });

    // ----- o modo local: sem a opção, segue sem acesso; com «--com-acesso», a chave aparece desligada -----
    {
      const local = path.join(process.env.PROSPECCAO_ALVO || path.join(app, 'target'), 'debug', 'servir-local');
      const abrirLocal = async (args, pasta) => {
        const casaFalsa = path.join(tmp, `casa-${pasta}`);
        fs.mkdirSync(casaFalsa, { recursive: true });
        const pr = spawn(local, args, { env: { PATH: process.env.PATH, HOME: casaFalsa, PROSPECCAO_DADOS: path.join(tmp, pasta) }, stdio: ['ignore', 'pipe', 'pipe'] });
        procs.push(pr);
        // a saída inteira, lida depois da espera: a linha do acesso vem logo depois de «pronto», às vezes noutro pedaço
        let b = '';
        const linha = await new Promise((ok, falha) => { pr.stdout.on('data', (d) => { b += d; const m = /pronto (http:\/\/127\.0\.0\.1:\d+)/.exec(b); if (m) ok({ base: m[1] }); }); setTimeout(() => falha(new Error('o modo local não abriu')), 20000); });
        await new Promise((r) => setTimeout(r, 300));
        const pd = async (nome, a = {}) => (await fetch(`${linha.base}/pedido`, { method: 'POST', body: JSON.stringify({ nome, args: a }) })).json();
        return { pr, pd, saida: b };
      };
      const sem = await abrirLocal([String(await portaLivre())], 'local-sem');
      const e1 = (await sem.pd('estado')).dado;
      const tenta = await sem.pd('acesso.ligar', { ligado: true });
      const e1b = (await sem.pd('estado')).dado;
      sem.pr.kill('SIGTERM');
      const com = await abrirLocal([String(await portaLivre()), '--com-acesso'], 'local-com');
      const e2 = (await com.pd('estado')).dado;
      const liga = await com.pd('acesso.ligar', { ligado: true });
      const t = liga.ok ? liga.dado.acesso.teste : null;
      com.pr.kill('SIGTERM');
      caso('LOCAL-sem-opcao-sem-acesso', !e1.chaves.acesso.pode_ligar && !e1.chaves.acesso.ligado && !tenta.ok && /aberto sem o acesso/.test(tenta.erro) && !e1b.chaves.acesso.ligado && e1b.acesso === 'desligado' && sem.saida.includes('nenhum'),
        `modo local sem a opção: a chave não liga (${tenta.erro}); acesso no motor ${e1b.acesso}`);
      caso('LOCAL-com-opcao', e2.chaves.acesso.pode_ligar && !e2.chaves.acesso.ligado && e2.acesso === 'desligado' && liga.ok && t && !t.ok && t.mensagem.includes('o Chrome com a extensão da Prospecção não está aberto'),
        `modo local com --com-acesso: a chave nasce desligada e só liga pelo pedido da tela; numa pasta de dados de ensaio, sem a ponte da extensão, a tela diz ${t ? t.mensagem.slice(0, 80) : '?'}… (nenhuma extensão de verdade foi procurada fora desta pasta)`);
    }

    // ----- nenhuma caixa do navegador; os atos que pedem confirmação usaram o modal -----
    {
      const fonte = fs.readFileSync(path.join(app, 'ui', 'app.js'), 'utf8');
      const noCodigo = (fonte.match(/\b(confirm|alert|prompt)\s*\(/g) || []).length;
      const antes = caixasDoNavegador;
      await page.evaluate(() => setTimeout(() => window.confirm('caixa plantada pelo ensaio'), 0));
      await page.waitForTimeout(300);
      const pegou = caixasDoNavegador === antes + 1;
      caso('MODAL-sem-caixa-do-navegador', antes === 0 && noCodigo === 0 && pegou, `${antes} caixas do navegador apareceram no ensaio inteiro; ${noCodigo} chamadas no código da tela; a caixa plantada foi pega: ${pegou ? 'sim' : 'NÃO'}`);
      const ATOS = ['ligar campanha', 'ligar o envio direto', 'soltar o parar tudo', 'tirar da lista de quem nunca contatar', 'pôr de volta na campanha'];
      const feitos = ATOS.filter((x) => atosNoModal.has(x));
      caso('MODAL-atos', feitos.length === ATOS.length, `${feitos.length} de ${ATOS.length} atos confirmados no modal: ${ATOS.map((x) => `${x} (${atosNoModal.get(x) || 'não passou'})`).join('; ')}`);
    }

    // erro de tela: pedido que o motor não conhece aparece como texto simples
    const erroMsg = await page.evaluate(async () => (await (await fetch('/pedido', { method: 'POST', body: JSON.stringify({ nome: 'nao-existe', args: {} }) })).json()).erro);
    caso('ERRO-texto', /não existe/.test(erroMsg), `erro do motor chega como texto simples: ${erroMsg}`);

    if (COLETAR) fs.writeFileSync(path.join(telasDir, 'estilos-usados.json'), JSON.stringify(usados, null, 1));
    fs.writeFileSync(path.join(telasDir, 'estilos-conferidos.json'), JSON.stringify({ hora: new Date().toISOString(), por_tela: todosOsErrosDeEstilo }, null, 1));
    }
  } finally {
    if (browser) await browser.close();
    for (const p of procs) { try { p.kill('SIGTERM'); } catch {} }
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  const falhas = resultados.filter((r) => !r.passou);
  console.log(`\nPLACAR: ${resultados.length - falhas.length} de ${resultados.length} passaram`);
  if (!SO_ROTINAS && !SO_DESENHO && !SO_PRINCIPAL) fs.writeFileSync(path.join(telasDir, 'placar.json'), JSON.stringify({ hora: new Date().toISOString(), resultados }, null, 1));
  process.exit(falhas.length ? 1 : 0);
}

principal().catch((e) => { console.error('ERRO DO ENSAIO:', e); process.exit(2); });
