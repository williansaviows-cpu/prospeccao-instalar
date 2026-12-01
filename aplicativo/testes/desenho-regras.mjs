// O bloco das regras de desenho do ensaio da tela (ordem prospeccao-desenho-regras-e-componentes@1). Numa instalação só
// dele (pasta de dados temporária), contra o LinkedIn de mentira, com dado fictício: (1) o LEVANTAMENTO por programa de
// cada tela e estado (elementos clicáveis por forma parada, textos por tamanho de letra, leitura abaixo de 14px, lugares de
// dois estados e lugares que levam a outro lugar, valores de aparência escritos direto); (2) o CONFERENTE das regras
// (desenho/regras.json, a casa única), com um defeito plantado para cada regra; (3) a FOLHA DE AMOSTRAS (desenho/amostras
// pela mesma folha de estilo e as mesmas funções da tela) e as imagens das telas principais nas duas larguras.
// Chamado por percorrer-telas.mjs, também sozinho (PROSPECCAO_SO_DESENHO=1). Com PROSPECCAO_DESENHO_ANTES=1 só levanta e
// guarda as imagens de antes (o código anterior às regras). Cada conferência é um caso `DR-…`; cada defeito plantado, um
// `DR-PLANTADO-…`. Só nomes fictícios.
import { spawn } from 'node:child_process';
import { medirDesenho } from './revisao-de-desenho.mjs';
import { medirFuncao } from './medir-funcao.mjs';
import { medirLugar, literaisDoPrograma, arquivosDoPrograma } from './medir-lugar.mjs';
import fs from 'node:fs';
import path from 'node:path';

// ---------- o levantamento, dentro da página ----------
// Devolve, da tela aberta: cada elemento clicável com a forma que ele tem PARADO (sem o mouse em cima), o componente
// do catálogo que o montou (data-componente) e o que ele faz quando se sabe pela marcação; e cada texto visível com o
// tamanho de letra.
export async function levantar(page) {
  return page.evaluate(() => {
    const vis = (el) => {
      const r = el.getBoundingClientRect(); if (r.width < 1 || r.height < 1) return false;
      for (let x = el; x && x.nodeType === 1; x = x.parentElement) { const s = getComputedStyle(x); if (s.display === 'none' || s.visibility === 'hidden') return false; }
      return !el.closest('.so-leitor');
    };
    const transparente = (c) => !c || c === 'transparent' || /rgba\([^)]*,\s*0\)$/.test(c);
    const fundoDe = (el) => { for (let x = el.parentElement; x; x = x.parentElement) { const c = getComputedStyle(x).backgroundColor; if (!transparente(c)) return c; } return 'rgb(255, 255, 255)'; };
    // o que o controle chama, lido do texto das funções ligadas a ele (ui/app.js guarda em levantamentoFaz): os pedidos
    // ao motor, as áreas que ele abre, as vistas que ele troca e as funções da tela que ele chama
    const oQueFaz = (el, caixa) => {
      const fontes = [...(el.levantamentoFaz || []), ...((caixa && caixa.levantamentoFaz) || [])];
      for (let x = el.parentElement; x && fontes.length === 0 && x !== document.body; x = x.parentElement) if (x.tagName === 'LABEL' && x.levantamentoFaz) fontes.push(...x.levantamentoFaz);
      const t = fontes.join('\n');
      const out = new Set();
      for (const m of t.matchAll(/pedir\('([^']+)'/g)) out.add(`pedido ${m[1]}`);
      for (const m of t.matchAll(/\bir\('([^']+)'(?:,\s*\{\s*([a-zA-Z]+):\s*'([^']+)')?/g)) out.add(`abre ${m[1]}${m[3] ? ` › ${m[3]}` : ''}`);
      for (const m of t.matchAll(/\bmudar\(\{\s*([a-zA-Z]+):\s*'?([^,'}]+)/g)) out.add(`vista ${m[1]}`);
      for (const m of t.matchAll(/\b(confirmarEFazer|confirmar|perguntarRascunho)\(/g)) out.add(`modal ${m[1]}`);
      // o item da barra abre a área dele (ordem prospeccao-desenho-cortes-e-funcao@1: o da Ajuda leva junto o contexto da tela,
      // e o nome da área vem da marca data-area, não do texto da função)
      if (el.dataset && el.dataset.area && el.matches('.menu-item')) out.add(`abre ${el.dataset.area}`);
      if (!out.size) for (const m of t.matchAll(/\b([a-z][A-Za-z]{3,})\(/g)) if (!['ato', 'then', 'catch', 'preventDefault', 'stopPropagation', 'filter', 'map', 'some', 'every', 'includes', 'forEach', 'delete', 'clear', 'value', 'checked', 'click', 'focus', 'join', 'slice', 'trim', 'String', 'Number', 'desenhar', 'antesDeSairDaCampanha', 'mutanteDaTela', 'mostrar', 'reDesenhar', 'ajustarTodas', 'requestAnimationFrame', 'setTimeout', 'guardarDigitadoNoRascunho'].includes(m[1])) out.add(`função ${m[1]}`);
      return [...out].sort().join('; ');
    };
    // o lugar do controle: a linha de lista, a linha de ajuste ou o cartão mais perto (para saber se dois controles agem
    // na mesma coisa)
    const lugarDe = (el) => {
      const x = el.closest('[data-membro], [data-aviso], [data-acao], [data-contato], li, .linha-cfg, [data-componente="linha-de-ajuste"], [data-componente="cartao-de-ajustes"], .cartao');
      if (!x) return '';
      const marca = ['data-membro', 'data-aviso', 'data-acao', 'data-contato'].find((k) => x.hasAttribute(k));
      return marca ? `${marca}=${x.getAttribute(marca)}` : (x.dataset.componente || x.tagName.toLowerCase());
    };
    const CLICAVEL = 'button, a[href], input:not([type=hidden]), select, textarea, [role=switch], [role=tab], [role=link], [role=button], summary, [tabindex]:not([tabindex="-1"]), [data-componente="interruptor"]';
    const clicaveis = [];
    for (const el of document.querySelectorAll(CLICAVEL)) {
      if (!vis(el)) continue;
      // a caixa de marcar invisível por cima do trilho do interruptor conta como o interruptor (o pai), não como outro
      if (el.matches('input[type=checkbox][role=switch]') && el.closest('[data-componente="interruptor"]')) continue;
      const s = getComputedStyle(el);
      const tag = el.tagName.toLowerCase();
      const texto = (el.innerText || el.value || '').trim().replace(/\s+/g, ' ');
      const temIcone = !!el.querySelector('svg');
      // o componente é o do próprio elemento (a caixa de marcar do interruptor conta pelo interruptor); estar dentro de um
      // cartão do catálogo não faz de um botão solto um componente
      const comp = el.dataset.componente || (el.closest('[data-componente="interruptor"]') ? 'interruptor' : '');
      let forma;
      const contorno = (s.boxShadow && s.boxShadow !== 'none' && /inset/.test(s.boxShadow)) || ['Top', 'Right', 'Bottom', 'Left'].every((l) => s[`border${l}Style`] !== 'none' && parseFloat(s[`border${l}Width`]) > 0);
      const comFundo = !transparente(s.backgroundColor) && s.backgroundColor !== fundoDe(el);
      if (['input', 'select', 'textarea'].includes(tag) && !['checkbox', 'radio'].includes(el.type)) forma = 'campo';
      else if (tag === 'input') forma = el.type === 'radio' ? 'marca-de-opcao' : 'caixa-de-marcar';
      else if (el.getAttribute('role') === 'switch' || comp === 'interruptor') forma = 'interruptor';
      else if (el.querySelector('[data-seta]') || comp === 'linha-que-abre') forma = 'linha-que-abre';
      else if (comFundo) forma = 'fundo';
      else if (contorno) forma = 'contorno';
      else if (!texto && temIcone) forma = 'so-icone';
      else if (el.getAttribute('role') === 'tab' || el.matches('[aria-selected]')) forma = 'aba';
      else if (el.matches('.menu-item, .item-esq, .msg-item, .notificacao-que-abre')) forma = 'item-de-navegacao';
      else if (s.color === 'rgb(10, 102, 194)' || s.textDecorationLine === 'underline') forma = 'so-texto-cor-de-acao';
      else forma = s.fontWeight >= 600 ? 'so-texto-negrito' : 'so-texto';
      const r = el.getBoundingClientRect();
      const caixa = el.querySelector('[role=switch]');
      clicaveis.push({ forma, comp, tag, id: el.id || (caixa && caixa.id) || '', texto: texto.slice(0, 60), dois: el.dataset.doisEstados || (caixa && caixa.dataset.doisEstados) || '', abre: el.dataset.abre || '', w: Math.round(r.width), h: Math.round(r.height),
        faz: oQueFaz(el, caixa), nome: (el.getAttribute('aria-label') || (caixa && caixa.getAttribute('aria-label')) || '').slice(0, 60), lugar: lugarDe(el), x: Math.round(r.left), y: Math.round(r.top) });
    }
    const textos = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const t = n.textContent.trim(); if (!t) continue;
      const el = n.parentElement; if (!el || !vis(el)) continue;
      if (el.closest('svg, script, style, option')) continue;
      const s = getComputedStyle(el);
      const selo = !!el.closest('.selo');
      textos.push({ tamanho: s.fontSize, selo, texto: t.slice(0, 40), el: el.tagName.toLowerCase() + (typeof el.className === 'string' && el.className ? '.' + el.className.trim().split(/\s+/).join('.') : '') });
    }
    // os textos por papel: explicação (o que explica como usar ou para que serve: a frase do alto da área, a explicação
    // de campo, a frase de um grupo de controles, o texto de um modal), título, rótulo, valor, dado e o resto; as palavras
    // de explicação contam por tela
    const papelDe = (el) => {
      if (el.closest('.nota, .balao, .trecho, .nome-link, textarea, input, [data-de-quem-usa]')) return 'texto-de-quem-usa';
      if (el.closest('[data-ajuda-de], [data-sobre-area], .sobre, .ajuda, .frase')) return 'explicacao';
      if (el.closest('.interruptor-palavra')) return 'palavra-do-interruptor';
      if (el.closest('.rotulo-esq, .menu-item, .item-esq')) return 'navegacao';
      if (el.closest('.linha-rotulo')) return 'rotulo';
      if (el.closest('.valor-cfg, .linha-valor')) return 'valor';
      if (el.closest('button, a, [role=tab], [data-componente="interruptor"]')) return 'controle';
      if (el.closest('h1, h2, h3, .cartao-titulo, .cartao-titulo-18')) return 'titulo';
      if (el.closest('label, .rotulo, .rotulo-cfg')) return 'rotulo';
      return 'dado';
    };
    const blocos = [];
    const vistos = new Set();
    for (const t of textos) t.papel = 'dado';
    {
      const w2 = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      let i = 0;
      for (let n = w2.nextNode(); n; n = w2.nextNode()) {
        const t = n.textContent.trim(); if (!t) continue;
        const el = n.parentElement; if (!el || !vis(el)) continue;
        if (el.closest('svg, script, style, option')) continue;
        const papel = papelDe(el);
        if (textos[i]) textos[i].papel = papel;
        i++;
        const bloco = el.closest('p, li, h1, h2, h3, label, button, span, div') || el;
        if (vistos.has(bloco)) continue;
        vistos.add(bloco);
        const tx = (bloco.innerText || '').trim().replace(/\s+/g, ' ');
        if (!tx) continue;
        blocos.push({ papel, texto: tx.slice(0, 200), palavras: tx.split(' ').length, aspas: (tx.match(/[«»]/g) || []).length, el: (typeof bloco.className === 'string' ? bloco.className : '') });
      }
    }
    // os separadores: o caractere entre dois pedaços de texto (ponto no meio, bolinha, barra, travessão, ponto e vírgula)
    // com os dois pedaços que ele une, e a linha (borda de cima ou de baixo, ou hr) com os dois elementos que ela separa
    const separadores = [];
    const SEP = /\s(·|•|\||—|–)\s|;\s/g;
    for (const b of blocos) {
      if (b.papel === 'texto-de-quem-usa') continue;
      for (const m of b.texto.matchAll(SEP)) {
        const antes = b.texto.slice(0, m.index).split(/\s(?:·|•|\||—|–)\s|;\s/).pop();
        const depois = b.texto.slice(m.index + m[0].length).split(/\s(?:·|•|\||—|–)\s|;\s/)[0];
        separadores.push({ sinal: (m[1] || ';'), antes: antes.slice(-40), depois: depois.slice(0, 40), papel: b.papel });
      }
    }
    for (const el of document.querySelectorAll('hr, .linha-de-cima, .linha-de-baixo')) {
      if (!vis(el)) continue;
      const nome = (x) => (x ? (x.dataset.componente || x.className || x.tagName).toString().split(' ')[0] : 'nada');
      separadores.push({ sinal: 'linha', antes: nome(el.previousElementSibling), depois: nome(el.tagName === 'HR' ? el.nextElementSibling : el.firstElementChild), papel: 'linha' });
    }
    // os lugares em que a mesma coisa se faz por mais de um controle: o mesmo pedido ao motor chamado por controles de
    // componentes diferentes na mesma tela (um ato por linha e o mesmo ato numa barra contam como dois jeitos)
    const porPedido = {};
    for (const c of clicaveis) for (const f of (c.faz || '').split('; ').filter((x) => /^(pedido|função) /.test(x))) (porPedido[f] ||= []).push(c);
    const duplicados = Object.entries(porPedido).map(([f, cs]) => ({ faz: f, componentes: [...new Set(cs.map((c) => c.comp || c.forma))], controles: cs.length }))
      .filter((x) => x.componentes.length > 1);
    const palavras_do_interruptor = [...document.querySelectorAll('.interruptor-palavra')].filter((x) => vis(x)).map((x) => x.textContent.trim());
    // a altura da página, na janela de 1280 (passo 10: a página da campanha antes e depois)
    const altura = document.documentElement.scrollHeight;
    return { clicaveis, textos, blocos, separadores, duplicados, palavras_do_interruptor, altura };
  });
}

// ---------- os valores de aparência escritos direto, contados no código ----------
// Valor de aparência = tamanho com unidade, cor, tempo de transição ou curva. Fora da casa das regras (ui/regras.css,
// gerada de desenho/regras.json) só vale «0», porcentagem, «auto» e var(--…).
export function valoresSoltos(css, js) {
  const semComent = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const achados = [];
  for (const m of semComent.matchAll(/([a-z-]+)\s*:\s*([^;{}]+);/g)) {
    const [, prop, valor] = m;
    if (prop.startsWith('--')) continue;
    const limpo = valor.replace(/var\(--[a-z0-9-]+\)/g, '').replace(/url\("[^"]*"\)/g, (u) => u);
    for (const v of limpo.matchAll(/(?<![\w-])(\d*\.?\d+)(px|em|rem|s|ms|vh|vw)\b|rgba?\([^)]*\)|#[0-9a-f]{3,8}\b|cubic-bezier\([^)]*\)|\b(white|black|red|blue|green|gray|grey)\b/gi)) {
      if (/^(0|0px)$/.test(v[0])) continue;
      if (/^calc/.test(valor.trim()) && /^100v[hw]$/.test(v[0])) continue;
      achados.push(`estilo.css: ${prop}: ${v[0]}`);
    }
  }
  // no programa da tela: tamanho em px, cor, curva de transição, ou atributo de estilo com valor escrito (o estilo que só
  // aponta para um papel, var(--…), e a altura calculada da caixa de texto, que acompanha o texto, não são valor solto)
  const semComentJs = js.replace(/^\s*\/\/.*$/gm, '');
  for (const v of semComentJs.matchAll(/(?<![\w-])\d+(?:\.\d+)?px\b|rgba?\(\s*\d|#[0-9a-f]{6}\b|cubic-bezier\(|\bstyle\s*:\s*['"`][^'"`]*\d/gi)) achados.push(`app.js: ${v[0]}`);
  return achados;
}

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

// as telas e os estados que o bloco percorre (as telas principais da ordem e cada seção de Regras)
export function estadosDoBloco(ids) {
  const ir = (area) => async (c) => { await c(`.menu-item[data-area="${area}"]`); };
  const regras = (sec) => async (c, pg) => { if ((await pg.locator('.config').count()) === 0) await c('.menu-item[data-area="regras"]'); await c(`[data-secao="${sec}"]`); };
  return [
    ['fila-do-dia', ir('fila'), true],
    ['fila-para-sair', async (c) => { await c('.menu-item[data-area="fila"]'); await c('[data-aba-fila="sair"]'); }],
    ['campanhas', async (c) => { await c('.menu-item[data-area="campanhas"]'); await c(`[data-campanha="${ids.campanha}"]`); }, true],
    ['campanha-pessoas', async (c) => { await c(`[data-campanha="${ids.campanha}"]`); await c('[data-aba="pessoas"]'); }],
    ['campanha-editar', async (c) => { await c('[data-aba="campanha"]'); }, true],
    // passo 10: as outras partes do formulário da campanha (na tela de antes, uma coluna só: estes estados não existem lá)
    ...['passos', 'respostas', 'sem-aceite'].map((id) => [`campanha-${id}`, async (c) => { await c(`[data-parte-aba="${id}"]`); }]),
    ['contatos', ir('contatos'), true],
    ['conversas', ir('conversas'), true],
    ['avisos', ir('avisos'), true],
    ['registro', ir('registro'), true],
    ...['acesso', 'sobre', 'agenda', 'limites', 'seguranca', 'conversas', 'conta', 'ia', 'abertas', 'teste', 'aprendidas', 'rotinas'].map((s) => [`regras-${s}`, regras(s), s === 'acesso' || s === 'rotinas']),
    ['ajuda', ir('ajuda'), true],
  ];
}

export async function subirInstalacao({ tmp, pTelas, pCtl, procs, portaLivre, esperarPorta, app, aqui, nome }) {
  const iaSh = path.join(tmp, `ia-de-mentira-${nome}.sh`); fs.copyFileSync(path.join(aqui, 'ia-de-mentira.sh'), iaSh);
  const ia = JSON.stringify({ comando: ['/bin/sh', iaSh], forma: 'texto', entrada: 'stdin', tempo_limite: 30 });
  const p = await portaLivre();
  const pr = spawn(path.join(process.env.PROSPECCAO_ALVO || path.join(app, 'target'), 'debug', 'ponte-de-ensaio'), [String(p)], {
    env: { ...process.env, PROSPECCAO_DADOS: path.join(tmp, `dados-${nome}`), PROSPECCAO_MENTIRA_TELAS: `http://127.0.0.1:${pTelas}`, PROSPECCAO_MENTIRA_CONTROLE: `http://127.0.0.1:${pCtl}`, PROSPECCAO_IA_ENSAIO: ia },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  procs.push(pr);
  await esperarPorta(p);
  const base = `http://127.0.0.1:${p}`;
  const m = async (n, args = {}) => { const r = await (await fetch(`${base}/pedido`, { method: 'POST', body: JSON.stringify({ nome: n, args }) })).json(); if (!r.ok) throw new Error(`${n}: ${r.erro}`); return r.dado; };
  return { pr, base, m };
}

// o elenco e os dados fictícios: quatro pessoas, uma campanha ligada com elas, a fila montada, uma conversa, avisos e
// linhas do registro
export async function semear({ m, ctl }) {
  await m('ensaio.relogio', { fixar: '2026-11-24T10:00:00-03:00' });
  const NOMES = ['Ana Fictícia', 'Bruno Exemplo', 'Carla Modelo', 'Davi Teste'];
  const urls = [];
  for (const n of NOMES) { const r = await ctl('/pessoas', { nome: n, grau: 2, titulo: 'Cargo Fictício' }); urls.push(`https://www.linkedin-de-mentira.test/in/${r.pessoa.id}`); }
  await m('acesso.ligar', { ligado: true });
  const campanha = (await m('campanha.criar', { nome: 'Campanha Fictícia de Exemplo', passos: [{ tipo: 'visitar', dias: 0 }, { tipo: 'convite', dias: 0, nota: 'Olá, {nome}. Texto fictício do convite.' }, { tipo: 'mensagem', dias: 2, texto: 'Mensagem fictícia de exemplo.' }], objetivo: 'Mostrar a tela com dado fictício.', sem_aceite: { escolha: 'sair', dias: 21 } })).id;
  await m('contatos.importar', { texto: urls.join('\n'), campanha });
  await m('campanha.ligar', { id: campanha, ligada: true }).catch(() => null);
  await m('fila.montar', {}).catch(() => null);
  const contatos = await m('contatos');
  if (contatos[0]) await m('ensaio.mensagem_do_contato', { contato: contatos[0].id, texto: 'Olá! Obrigada pelo contato, mensagem fictícia.' }).catch(() => null);
  await m('ensaio.aviso', { tipo: 'parada', texto: 'Aviso fictício: o LinkedIn pediu uma pausa. O sistema volta sozinho depois.' }).catch(() => null);
  await m('ensaio.registrar', { tipo: 'convite-pulado', detalhe: { motivo: 'a pessoa já respondeu na conversa', pelo: 'a conversa', passo: 2, hora: '2026-11-24T10:00:00-03:00' } }).catch(() => null);
  return { campanha };
}

// as telas com as listas vazias (passo A e fecho da ordem prospeccao-desenho-lugar-de-cada-coisa@1): cada estado entra no
// levantamento como `vazia/<tela>`, e as telas principais ganham a imagem `<tela>-vazia-<largura>.png`
export const ESTADOS_VAZIOS = ['fila-do-dia', 'fila-para-sair', 'campanhas', 'contatos', 'conversas', 'avisos', 'registro', 'regras-aprendidas', 'campanha-pessoas'];
async function levantarVazias({ levantamento, inst2, browser, pastaImg, LITS }) {
  const m = inst2.m;
  await m('ensaio.relogio', { fixar: '2026-11-24T10:00:00-03:00' });
  await m('acesso.ligar', { ligado: true }).catch(() => null);
  const pg = await browser.newPage({ viewport: { width: 1280, height: 800 }, locale: 'pt-BR' });
  pg.setDefaultTimeout(8000);
  pg.on('dialog', (d) => d.dismiss().catch(() => null));
  const pronto = async () => { await pg.waitForTimeout(60); await pg.waitForFunction(() => document.body.dataset.pronto === 'sim', null, { timeout: 30000 }); };
  const clicar = async (sel) => { await pg.click(sel); await pronto(); };
  const ir = (area) => async () => { await clicar(`.menu-item[data-area="${area}"]`); };
  const abrir = {
    'fila-do-dia': ir('fila'), 'fila-para-sair': async () => { await clicar('.menu-item[data-area="fila"]'); await clicar('[data-aba-fila="sair"]'); },
    campanhas: ir('campanhas'), contatos: ir('contatos'), conversas: ir('conversas'), avisos: ir('avisos'), registro: ir('registro'),
    'regras-aprendidas': async () => { await clicar('.menu-item[data-area="regras"]'); await clicar('[data-secao="aprendidas"]'); },
    'campanha-pessoas': async () => {
      const id = (await m('campanha.criar', { nome: 'Campanha Fictícia Sem Pessoas', passos: [{ tipo: 'visitar', dias: 0 }], objetivo: 'Mostrar a lista vazia.' })).id;
      await pg.reload(); await pronto(); await clicar('.menu-item[data-area="campanhas"]'); await clicar(`[data-campanha="${id}"]`); await clicar('[data-aba="pessoas"]');
    },
  };
  const COM_IMAGEM = new Set(['fila-do-dia', 'campanhas', 'contatos', 'conversas', 'avisos', 'registro', 'campanha-pessoas']);
  try {
    await pg.goto(inst2.base); await pronto();
    for (const nome of ESTADOS_VAZIOS) {
      try {
        await pg.keyboard.press('Escape').catch(() => null);
        await abrir[nome]();
        await pg.evaluate(() => window.scrollTo(0, 0)); await pg.mouse.move(0, 0); await pg.waitForTimeout(250);
        levantamento.estados.push({ estado: `vazia/${nome}`, vazia: true, ...(await levantar(pg)), funcao: await medirFuncao(pg), lugar: await medirLugar(pg, LITS) });
        if (COM_IMAGEM.has(nome)) {
          for (const [w, a] of [[1024, 640], [1280, 800]]) {
            await pg.setViewportSize({ width: w, height: a }); await pg.waitForTimeout(150);
            await pg.screenshot({ path: path.join(pastaImg, `${nome}-vazia-${w}.png`), fullPage: true });
          }
          await pg.setViewportSize({ width: 1280, height: 800 });
        }
      } catch (e) { levantamento.estados.push({ estado: `vazia/${nome}`, vazia: true, erro: String(e.message || e).split('\n')[0].slice(0, 200) }); }
    }
  } finally { await pg.close().catch(() => null); inst2.pr.kill('SIGTERM'); }
}

export async function blocoDesenhoRegras({ browser, tmp, pTelas, pCtl, procs, caso, portaLivre, esperarPorta, app, aqui, telasDir: telasDoEnsaio }) {
  const ANTES = process.env.PROSPECCAO_DESENHO_ANTES === '1';
  // PROSPECCAO_DESENHO_SAIDA: outra pasta para o levantamento e as imagens (uma medida de trabalho, fora do repositório)
  const telasDir = process.env.PROSPECCAO_DESENHO_SAIDA || telasDoEnsaio;
  const ui = process.env.PROSPECCAO_UI || path.join(app, 'ui');
  const ctl = async (rota, corpo) => (await fetch(`http://127.0.0.1:${pCtl}${rota}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) })).json();
  const inst = await subirInstalacao({ tmp, pTelas, pCtl, procs, portaLivre, esperarPorta, app, aqui, nome: ANTES ? 'dr-antes' : 'dr' });
  const ids = await semear({ m: inst.m, ctl });
  const pg = await browser.newPage({ viewport: { width: 1280, height: 800 }, locale: 'pt-BR' });
  pg.setDefaultTimeout(8000);
  pg.on('dialog', (d) => d.dismiss().catch(() => null));
  const pronto = async () => { await pg.waitForTimeout(60); await pg.waitForFunction(() => document.body.dataset.pronto === 'sim', null, { timeout: 30000 }); };
  const clicar = async (sel) => { await pg.click(sel); await pronto(); };
  const pastaImg = path.join(telasDir, ANTES ? 'antes' : 'depois');
  fs.mkdirSync(pastaImg, { recursive: true });
  const levantamento = { hora: new Date().toISOString(), ui: ANTES ? 'antes' : 'depois', estados: [] };
  // ordem prospeccao-desenho-lugar-de-cada-coisa@1, passo A: a medida do lugar de cada coisa (medir-lugar.mjs), com os
  // textos escritos inteiros no programa da tela e do motor (a frase de estado de texto fixo)
  const LITS = literaisDoPrograma(arquivosDoPrograma(ui, path.join(app, '..')));
  try {
    await pg.goto(inst.base); await pronto();
    for (const [nome, abrir, imagem] of estadosDoBloco(ids)) {
      try {
        await pg.keyboard.press('Escape').catch(() => null);
        await abrir(clicar, pg);
        await pg.evaluate(() => window.scrollTo(0, 0));
        await pg.mouse.move(0, 0); await pg.waitForTimeout(250);
        levantamento.estados.push({ estado: nome, ...(await levantar(pg)), funcao: await medirFuncao(pg), lugar: await medirLugar(pg, LITS) });
        // ordem prospeccao-desenho-cortes-e-funcao@1, passo A: a página de cada ajuste da seção também (é nela que moram os
        // campos e os controles de cada ajuste)
        if (nome.startsWith('regras-')) {
          const ajustes = await pg.$$eval('[data-abre-ajuste]', (els) => els.filter((e) => e.getBoundingClientRect().width > 0).map((e) => e.dataset.abreAjuste));
          for (const aj of ajustes) {
            try {
              await clicar(`[data-abre-ajuste="${aj}"]`); await pg.evaluate(() => window.scrollTo(0, 0)); await pg.mouse.move(0, 0); await pg.waitForTimeout(120);
              levantamento.estados.push({ estado: `${nome}/${aj}`, ajuste: true, ...(await levantar(pg)), funcao: await medirFuncao(pg), lugar: await medirLugar(pg, LITS) });
              await clicar('[data-voltar-ajuste]');
            } catch (e) { levantamento.estados.push({ estado: `${nome}/${aj}`, ajuste: true, erro: String(e.message || e).split('\n')[0].slice(0, 200) }); }
          }
        }
        if (imagem) {
          for (const [w, a] of [[1024, 640], [1280, 800]]) {
            await pg.setViewportSize({ width: w, height: a }); await pg.waitForTimeout(150);
            await pg.screenshot({ path: path.join(pastaImg, `${nome}-${w}.png`), fullPage: true });
          }
          await pg.setViewportSize({ width: 1280, height: 800 });
        }
      } catch (e) {
        levantamento.estados.push({ estado: nome, erro: String(e.message || e).split('\n')[0].slice(0, 200) });
      }
    }
    // ordem prospeccao-desenho-lugar-de-cada-coisa@1, passo A: as mesmas telas com as listas vazias, numa instalação sem
    // nada semeado (só o relógio e o acesso ligado); depois uma campanha sem pessoas, para a lista de pessoas vazia
    await levantarVazias({ levantamento, inst2: await subirInstalacao({ tmp, pTelas, pCtl, procs, portaLivre, esperarPorta, app, aqui, nome: ANTES ? 'dr-vazia-antes' : 'dr-vazia' }), browser, pastaImg, LITS });
  } finally {
    const css = fs.readFileSync(path.join(ui, 'estilo.css'), 'utf8');
    const js = fs.readFileSync(path.join(ui, 'app.js'), 'utf8');
    levantamento.valores_soltos = valoresSoltos(css, js);
    // o caminho da pasta temporária do ensaio (que passa pela pasta da máquina) não vai para o arquivo
    const semPastaDaMaquina = (t) => t.replace(/\/(?:private\/)?var\/folders\/[^\s"]*/g, '<pasta temporária>').replace(/\/(?:private\/)?tmp\/[^\s"]*/g, '<pasta temporária>').replace(/\/Users\/[^\s"/]+/g, '<pasta da pessoa>');
    fs.writeFileSync(path.join(telasDir, ANTES ? 'levantamento-antes.json' : 'levantamento-depois.json'), semPastaDaMaquina(JSON.stringify(levantamento, null, 1)));
    const falhas = levantamento.estados.filter((e) => e.erro);
    caso('DR-LEVANTAMENTO', !falhas.length, `${levantamento.estados.length - falhas.length} de ${levantamento.estados.length} telas e estados levantados${falhas.length ? `; sem levantar: ${falhas.map((e) => `${e.estado} (${e.erro})`).join('; ')}` : ''}`);
    if (ANTES) { await pg.close().catch(() => null); inst.pr.kill('SIGTERM'); await new Promise((ok) => inst.pr.once('exit', ok)); }
  }
  if (ANTES) return levantamento;
  try {
    const { conferirRegras } = await import('./conferir-regras.mjs');
    await conferirRegras({ pg, caso, app, ui, telasDir, levantamento });
    // ordem prospeccao-desenho-telas-nomes-e-textos@2, passo 2: a aspa angular sai do texto do sistema, e o texto de quem
    // usa passa intocado: uma regra e o nome de uma campanha escritos com aspas angulares aparecem como foram escritos
    {
      const regraTexto = 'Nunca use \u00abgírias\u00bb no texto (regra fictícia)';
      const nomeCamp = 'Campanha \u00abAspas\u00bb Fictícia';
      await inst.m('regra.nova', { texto: regraTexto });
      const cr = await inst.m('campanha.criar', { nome: nomeCamp, passos: [{ tipo: 'visitar', dias: 0 }], objetivo: 'Conferir o nome com aspas.' });
      await pg.goto(inst.base); await pronto();
      await clicar('.menu-item[data-area="regras"]'); await clicar('[data-secao="ia"]');
      const naRegra = await pg.locator('[data-regra-texto]').allInnerTexts();
      await clicar('.menu-item[data-area="campanhas"]');
      const naColuna = await pg.locator(`[data-campanha="${cr.id}"]`).innerText().catch(() => '');
      const intocada = naRegra.includes(regraTexto) && naColuna.includes(nomeCamp);
      caso('DT-ASPA-DE-QUEM-USA', intocada, `a regra escrita com aspas angulares aparece ${naRegra.includes(regraTexto) ? 'intocada' : 'MUDADA'} em Regras; o nome da campanha com aspas aparece ${naColuna.includes(nomeCamp) ? 'intocado' : 'MUDADO'} na coluna de Campanhas`);
      await inst.m('campanha.apagar', { id: cr.id }).catch(() => null);
      const rg = (await inst.m('regras')).livres.find((x) => x.texto === regraTexto);
      if (rg) await inst.m('regra.apagar', { id: rg.id }).catch(() => null);
    }
    // ordem prospeccao-desenho-telas-nomes-e-textos@2, passo 5: a explicação de campo saiu da tela e continua alcançável: toda
    // explicação da casa única (AJUDA, em ui/app.js) está na Ajuda com o mesmo texto, e o saber mais de um campo abre a
    // Ajuda com a explicação dele marcada e à vista
    {
      const fonte = fs.readFileSync(path.join(ui, 'app.js'), 'utf8');
      const i = fonte.indexOf('const AJUDA = '); const j = fonte.indexOf('\n};\n', i);
      const AJ = new Function(`return ${fonte.slice(i + 14, j + 2)}`)();
      await pg.goto(inst.base); await pronto(); await clicar('.menu-item[data-area="ajuda"]');
      const naAjuda = await pg.locator('[data-ajuda-item]').evaluateAll((els) => els.map((e) => [e.dataset.ajudaItem, e.innerText]));
      const mostrar = (t) => String(t).replace(/[\u00ab\u00bb]/g, '');
      const alcancaveis = Object.keys(AJ).filter((k) => naAjuda.some(([x, t]) => x === k && t.includes(mostrar(AJ[k][1]))));
      // ordem prospeccao-desenho-cortes-e-funcao@1, passo 1: nenhum saber mais junto do campo; o item Ajuda da barra abre a
      // Ajuda na parte da área em que a pessoa está, com a explicação de cada campo que a tela dela desenhou, à vista
      const amostra = [];
      for (const [area, sec] of [['regras', 'rotinas'], ['regras', 'sobre'], ['regras', 'acesso'], ['regras', 'abertas'], ['registro', null], ['contatos', null], ['fila', null]]) {
        await clicar(`.menu-item[data-area="${area}"]`); if (sec) await clicar(`[data-secao="${sec}"]`);
        const ctx = await pg.evaluate(() => window.ajudaDaTela());
        await clicar('.menu-item[data-area="ajuda"]');
        const r = await pg.evaluate(({ ctx, AJ }) => {
          const parte = document.querySelector(`#ajuda-da-area[data-ajuda-parte="${ctx.area}"]`);
          if (!parte) return { parte: false, vista: false, achadas: 0 };
          const q = parte.getBoundingClientRect();
          const mostrar = (t) => String(t).replace(/[\u00ab\u00bb]/g, '');
          // (passo 3: as explicações que vêm do motor, como o que cada forma de IA pede e o padrão de cada escolha, também)
          const doMotor = (ctx.doMotor || []).filter(([t, x]) => { const el = [...parte.querySelectorAll('[data-ajuda-do-motor]')].find((e) => e.dataset.ajudaDoMotor === t); return el && el.innerText.includes(mostrar(x)); }).length;
          const achadas = ctx.chaves.filter((k) => { const el = parte.querySelector(`[data-ajuda-item="${k}"]`); return el && el.innerText.includes(mostrar(AJ[k][1])); }).length + doMotor;
          return { parte: true, vista: q.top < innerHeight && q.bottom > 0 && q.top < 200, achadas };
        }, { ctx, AJ });
        amostra.push({ area, sec, chaves: ctx.chaves.length + (ctx.doMotor || []).length, ...r });
      }
      const total = amostra.reduce((n, x) => n + x.chaves, 0); const achadas = amostra.reduce((n, x) => n + x.achadas, 0);
      caso('DT-AJUDA-NA-PARTE', alcancaveis.length === Object.keys(AJ).length && amostra.every((x) => x.parte && x.vista && x.chaves > 0 && x.achadas === x.chaves),
        `${alcancaveis.length} de ${Object.keys(AJ).length} explicações alcançáveis na Ajuda com o mesmo texto; o item Ajuda da barra aberto em ${amostra.map((x) => `${x.area}${x.sec ? ` › ${x.sec}` : ''} (${x.parte ? (x.vista ? 'a parte da área no alto' : 'a parte FORA DA VISTA') : 'SEM a parte da área'}, ${x.achadas} de ${x.chaves} explicações dos campos)`).join(', ')}: ${achadas} de ${total}`);
    }
    // ordem prospeccao-desenho-telas-nomes-e-textos@2, passo 11: a revisão de desenho por programa com dado do tamanho que a
    // vida real tem (nome, cargo e campanha longos, mensagem e aviso longos, a opção mais longa de cada caixa de escolha), em
    // toda tela e estado do bloco, na janela de 1024 (a menor do aplicativo); e os rótulos do cartão do dia, que a imagem do
    // operador mostrou quebrando palavra por palavra. Só dado fictício
    {
      const NOME = 'Maria Eduarda Fictícia de Albuquerque Cavalcanti Nogueira Exemplo';
      const CARGO = 'Diretora de Operações Comerciais e de Relacionamento com Clientes Corporativos e Governamentais';
      const CAMP = 'Campanha Fictícia de Prospecção para Escritórios de Contabilidade do Interior Paulista em 2026';
      const MSG = `Olá, {nome}. Esta é uma mensagem fictícia longa de propósito, como as de verdade, para ver a quebra de linha e o espaço do texto em cada caixa onde ele aparece; ela traz um endereço comprido https://exemplo-ficticio.example.test/uma/pagina/com/um/caminho/bem/longo/para/medir e um e-mail nome.sobrenome.ficticio@empresa-com-nome-longo.example.test, e continua por mais algumas palavras até passar de quatrocentas letras, que é o tamanho de uma mensagem de verdade.`;
      const AVISO = `${NOME} aceitou a reunião da ${CAMP}, mas não achei o horário escolhido entre os propostos: a pessoa escreveu um horário que não estava na lista, e o texto que ela mandou é longo. Marque à mão.`;
      const pr = await ctl('/pessoas', { nome: NOME, grau: 2, titulo: CARGO });
      const camp2 = (await inst.m('campanha.criar', { nome: CAMP, passos: [{ tipo: 'visitar', dias: 0 }, { tipo: 'mensagem', dias: 1, texto: MSG }], objetivo: 'Medir a tela com dado do tamanho de verdade.' })).id;
      await inst.m('contatos.importar', { texto: `https://www.linkedin-de-mentira.test/in/${pr.pessoa.id}`, campanha: camp2 }).catch(() => null);
      await inst.m('ensaio.aviso', { tipo: 'convite-agenda', texto: AVISO });
      await pg.setViewportSize({ width: 1024, height: 640 });
      await pg.goto(inst.base); await pronto();
      const porTela = {};
      for (const [nome, abrir] of estadosDoBloco({ campanha: camp2 })) {
        try {
          await pg.keyboard.press('Escape').catch(() => null);
          await abrir(clicar, pg); await pg.evaluate(() => window.scrollTo(0, 0)); await pg.waitForTimeout(150);
          const probs = (await medirDesenho(pg)).problemas.map((x) => `${x.tipo} ${x.el}`);
          // a opção mais longa de cada caixa de escolha, posta sem disparar a mudança (só para medir), e de volta
          const caixas = await pg.evaluate(() => [...document.querySelectorAll('#tela select')].filter((x) => x.getBoundingClientRect().width > 0).map((x, i) => { x.dataset.medirLonga = String(i); return i; }));
          for (const i of caixas) {
            const antes = await pg.evaluate((i) => { const x = document.querySelector(`[data-medir-longa="${i}"]`); const v = x.value; const o = [...x.options].sort((a, b) => b.text.length - a.text.length)[0]; if (o) x.value = o.value; return v; }, i);
            for (const x of (await medirDesenho(pg)).problemas) if (x.tipo === 'cortado-sem-reticencias' || x.tipo === 'texto-fora-da-caixa') probs.push(`opção longa: ${x.tipo} ${x.el}`);
            await pg.evaluate(({ i, v }) => { const x = document.querySelector(`[data-medir-longa="${i}"]`); x.value = v; delete x.dataset.medirLonga; }, { i, v: antes });
          }
          // os rótulos do cartão do dia: no máximo duas linhas, nunca uma palavra por linha
          if (nome === 'fila-do-dia') {
            const esp = await pg.evaluate(() => [...document.querySelectorAll('.col-312 .linha-rotulo, .col-312 [data-componente="linha-de-informacao"] .rotulo-linha')].map((e) => {
              const lh = parseFloat(getComputedStyle(e).lineHeight) || 20; const linhas = Math.round(e.getBoundingClientRect().height / lh); const palavras = e.textContent.trim().split(/\s+/).length;
              return linhas > 2 || (palavras > 1 && linhas >= palavras) ? `rótulo espremido: ${e.textContent.trim()} (${linhas} linhas)` : null; }).filter(Boolean));
            probs.push(...esp);
          }
          porTela[nome] = [...new Set(probs)];
        } catch (e) { porTela[nome] = [`não medida: ${String(e.message || e).split('\n')[0].slice(0, 100)}`]; }
      }
      // defeito plantado: a opção longa da caixa de campanha da importação posta de volta inteira (sem as reticências) tem de ser pega
      let plantadoPego = false;
      try {
        const abrirContatos = estadosDoBloco({ campanha: camp2 }).find(([n]) => n === 'contatos')[1];
        await pg.keyboard.press('Escape').catch(() => null);
        await abrirContatos(clicar, pg); await pg.waitForTimeout(150);
        await pg.evaluate(() => { const x = document.querySelector('#importar-campanha'); const o = [...x.options].find((op) => op.title); if (o) { o.textContent = o.dataset.nomeInteiro; x.value = o.value; } });
        plantadoPego = (await medirDesenho(pg)).problemas.some((x) => x.tipo === 'cortado-sem-reticencias' && /importar-campanha/.test(x.el));
      } catch { plantadoPego = false; }
      caso('DT-LONGOS-plantado', plantadoPego, `a opção de campanha de ${CAMP.length} letras posta inteira na caixa da importação, sem reticências: ${plantadoPego ? 'pega' : 'NÃO pega'}`);
      await pg.setViewportSize({ width: 1280, height: 800 });
      const total = Object.values(porTela).reduce((n, x) => n + x.length, 0);
      fs.writeFileSync(path.join(telasDir, 'longos-medido.json'), JSON.stringify({ hora: new Date().toISOString(), ui: process.env.PROSPECCAO_UI ? 'outra' : 'esta', largura: 1024, dados: { NOME, CARGO, CAMP, MSG: MSG.length, AVISO: AVISO.length }, por_tela: porTela }, null, 1));
      caso('DT-LONGOS', total === 0, `${Object.keys(porTela).length} telas e estados na janela de 1024 com nome de ${NOME.length}, cargo de ${CARGO.length}, campanha de ${CAMP.length}, mensagem de ${MSG.length} e aviso de ${AVISO.length} letras e a opção mais longa de cada caixa de escolha: ${total} problema(s)${total ? `: ${Object.entries(porTela).filter(([, x]) => x.length).map(([k, x]) => `${k} (${x.length}): ${x.slice(0, 2).join(' | ')}`).slice(0, 5).join(' / ')}` : ''}`);
    }
    // ordem prospeccao-desenho-telas-nomes-e-textos@2, passo 9: o que saiu no Registro dito em palavras (o convite de agenda
    // guarda o compromisso em formato de programa, como a imagem do operador mostrou), e nada passa do cartão na janela de 1024
    {
      const cts = await inst.m('contatos');
      const email = 'nome.sobrenome.muito.comprido.ficticio@empresa-ficticia-com-um-nome-bem-longo.example.test';
      await inst.m('ensaio.convite_agenda_feito', { contato: cts[0].id, campanha: ids.campanha, duracao_minutos: 60, inicio: '2026-11-27T09:00:00-03:00', fim: '2026-11-27T10:00:00-03:00', convidado: email,
        titulo: 'Reunião: Campanha Fictícia de Exemplo com um nome comprido de propósito para o teste', texto: 'Conversa com Ana Fictícia, marcada pela Campanha Fictícia de Exemplo com um nome comprido de propósito para o teste.' });
      await pg.setViewportSize({ width: 1024, height: 640 });
      await pg.goto(inst.base); await pronto(); await clicar('.menu-item[data-area="registro"]');
      await clicar('.pilula:has-text("O que saiu")');
      const r = await pg.evaluate(() => {
        const li = [...document.querySelectorAll('#registro-saiu > li')].find((x) => /Convite de agenda/.test(x.innerText));
        if (!li) return null;
        const card = li.closest('[data-componente="cartao"]') || li.parentElement;
        const borda = card.getBoundingClientRect();
        const fora = [...li.querySelectorAll('*')].filter((e) => { const q = e.getBoundingClientRect(); return q.width > 0 && (q.right > borda.right + 1 || q.left < borda.left - 1); }).length;
        return { texto: li.innerText, fora };
      });
      const revisao = (await medirDesenho(pg)).problemas;
      await pg.setViewportSize({ width: 1280, height: 800 });
      const ok = r && !/[{}]|"[a-z_]+"\s*:/.test(r.texto) && r.texto.includes('27/11/2026') && r.texto.includes(email) && r.fora === 0 && revisao.length === 0;
      caso('DT-REGISTRO', !!ok, r ? `o convite de agenda feito, em palavras (${/[{}]/.test(r.texto) ? 'COM formato de programa' : 'sem formato de programa'}); ${r.fora} elemento(s) fora do cartão na janela de 1024; a revisão de desenho acusou ${revisao.length} problema(s)${revisao.length ? `: ${revisao.slice(0, 3).map((x) => `${x.tipo} ${x.el}`).join(' | ')}` : ''}` : 'o convite de agenda feito não apareceu em O que saiu');
    }
    // ordem prospeccao-desenho-telas-nomes-e-textos@2, passo 8: a lista de conversas com a mais recente primeiro (a ordem do
    // motor, pela hora da última mensagem) e a data e a hora inteiras, sem corte
    {
      const cts = await inst.m('contatos');
      await inst.m('ensaio.relogio', { adiantar_minutos: 10 }).catch(() => null);
      if (cts[0]) await inst.m('ensaio.mensagem_do_contato', { contato: cts[0].id, texto: 'Mensagem fictícia mais antiga.', com_conversa: true }).catch(() => null);
      await inst.m('ensaio.relogio', { adiantar_minutos: 10 }).catch(() => null);
      if (cts[1]) await inst.m('ensaio.mensagem_do_contato', { contato: cts[1].id, texto: 'Mensagem fictícia mais nova.', com_conversa: true }).catch(() => null);
      await pg.goto(inst.base); await pronto(); await clicar('.menu-item[data-area="conversas"]');
      const naTela = await pg.locator('#lista-conversas [data-conversa]').evaluateAll((els) => els.map((e) => ({ c: e.dataset.conversa, quando: (e.querySelector('[data-quando-inteiro]') || {}).textContent || '' })));
      const doMotor = (await inst.m('conversas')).map((c) => c.conversa);
      const inteiras = naTela.every((x) => /^\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}$/.test(x.quando));
      const mesmaOrdem = naTela.map((x) => x.c).join('|') === doMotor.join('|');
      const corte = await pg.evaluate(() => [...document.querySelectorAll('[data-quando-inteiro]')].some((e) => e.scrollWidth > e.clientWidth + 1));
      caso('DT-CONVERSAS', naTela.length >= 2 && inteiras && mesmaOrdem && !corte, `${naTela.length} conversas na ordem do motor, a mais recente primeiro (${mesmaOrdem ? 'sim' : 'NÃO'}); data e hora inteiras: ${naTela.map((x) => x.quando).join(', ')}${corte ? '; CORTADA' : ''}`);
    }
    // ordem prospeccao-desenho-telas-nomes-e-textos@2, passo 7: cada aviso como a notificação da referência, o mais recente
    // primeiro, em parágrafos (o que aconteceu e o que a pessoa faz), a linha inteira abrindo o lugar onde se resolve, e o
    // dispensar só nos tipos em que o sistema não vê a causa passar
    {
      await inst.m('ensaio.aviso', { tipo: 'convite-agenda', texto: 'Ana Fictícia aceitou a reunião, mas não achei o horário escolhido entre os propostos: marque à mão.' });
      await inst.m('ensaio.relogio', { adiantar_minutos: 5 }).catch(() => null);
      await inst.m('ensaio.causa_do_aviso', { tipo: 'caixa-sales' });
      await inst.m('ensaio.aviso', { tipo: 'caixa-sales', texto: 'A caixa do Sales Navigator não está sendo lida: 3 tentativas seguidas falharam. Confira se a extensão está ligada.' });
      await pg.goto(inst.base); await pronto(); await clicar('.menu-item[data-area="avisos"]');
      const lidos = await pg.locator('#lista-avisos > li[data-aviso]').evaluateAll((els) => els.map((e) => ({ titulo: (e.querySelector('.titulo-do-aviso') || {}).textContent || '',
        paragrafos: e.querySelectorAll('[data-aviso-aconteceu]').length, fazer: e.querySelectorAll('[data-aviso-o-que-fazer]').length, abre: (e.querySelector('[data-componente="notificacao-que-abre"]') || {}).dataset?.abreAviso || '',
        dispensar: !!e.querySelector('[data-dispensar]'), hora: (e.querySelector('.hora') || {}).textContent || '' })));
      const estado = await inst.m('estado');
      const ordem = estado.avisos.map((a) => a.hora);
      const emOrdem = ordem.every((h, i) => i === 0 || ordem[i - 1] >= h);
      const caixa = lidos.find((x) => /Sales Navigator/.test(x.titulo)); const conv = lidos.find((x) => /Convite de agenda/.test(x.titulo));
      let foi = '';
      if (caixa) { await clicar('#lista-avisos [data-abre-aviso="regras-acesso"]'); foi = await pg.evaluate(() => `${document.body.dataset.area}/${(document.querySelector('.config-lado [data-secao][aria-current="true"]') || {}).dataset?.secao || '?'}`); }
      await inst.m('ensaio.causa_do_aviso', { tipo: 'caixa-sales', tirar: true });
      const ok = emOrdem && lidos.length >= 2 && lidos[0] === caixa && caixa && caixa.paragrafos >= 1 && caixa.fazer >= 1 && !caixa.dispensar && conv && conv.dispensar && conv.fazer >= 1 && foi === 'regras/acesso';
      caso('DT-AVISOS', ok, `${lidos.length} avisos em Avisos, o mais recente primeiro (${emOrdem ? 'sim' : 'NÃO'}); a caixa do Sales Navigator em ${caixa ? caixa.paragrafos : 0} parágrafo(s) do que aconteceu e ${caixa ? caixa.fazer : 0} do que fazer, sem dispensar (fecha sozinho); o convite de agenda com dispensar (o sistema não vê a causa passar); a linha inteira leva a ${foi || 'nada'}`);
    }
    // a barra de atos da lista com caixa de marcar (as pessoas da campanha), na forma medida na referência (ordem
    // prospeccao-desenho-lugar-de-cada-coisa@1, passo 8; a ordem prospeccao-desenho-cortes-e-funcao@1 a escondia sem
    // linha marcada). Antes de medir, uma das quatro pessoas sai da campanha (pelo motor)
    {
      const mem = await inst.m('campanha.membros', { id: ids.campanha });
      const [a, b] = mem;
      await inst.m('campanha.marcar', { id: ids.campanha, contatos: [b.contato], dentro: false }).catch(() => null);
      const abrir = async () => { await pg.goto(inst.base); await pronto(); await clicar('.menu-item[data-area="campanhas"]'); await clicar(`[data-campanha="${ids.campanha}"]`); await clicar('[data-aba="pessoas"]'); };
      const ler = () => pg.evaluate(() => { const bar = document.querySelector('.barra-de-selecao'); const atos = bar ? [...bar.querySelectorAll('[data-atos-da-selecao] button')].filter((x) => x.getBoundingClientRect().width > 0) : [];
        const caixa = bar && bar.querySelector('[data-atos-da-selecao]'); return { atos: atos.map((x) => x.textContent.trim()), acesos: atos.filter((x) => !x.disabled).map((x) => x.textContent.trim()), apagados: atos.filter((x) => x.disabled).length, lugar: bar ? Math.round(bar.getBoundingClientRect().height) : 0 }; });
      await abrir();
      const sem = await ler();
      await clicar(`[data-selecionar="${a.contato}"]`);
      const uma = await ler();
      await clicar(`[data-selecionar="${b.contato}"]`);
      const mista = await ler();
      await clicar(`[data-selecionar="${a.contato}"]`); await clicar(`[data-selecionar="${b.contato}"]`);
      await inst.m('campanha.marcar', { id: ids.campanha, contatos: [b.contato], dentro: true, escolha: 'retomar' }).catch(() => null);
      // (ordem prospeccao-desenho-lugar-de-cada-coisa@1, passo 8: a forma medida na referência, nos três estados: a barra à
      // vista com os dois atos; sem marcação, os dois apagados; com uma pessoa da campanha marcada, só Pôr de volta apagado;
      // na marcação mista, nenhum apagado)
      const dois = (x) => x.atos.join('|') === 'Tirar da campanha|Pôr de volta';
      const ok = dois(sem) && sem.apagados === 2 && dois(uma) && uma.apagados === 1 && uma.acesos.join('|') === 'Tirar da campanha' && dois(mista) && mista.apagados === 0;
      caso('DT-BARRA-DE-ATOS', ok, `sem linha marcada: ${sem.atos.length} ato(s), ${sem.apagados} apagado(s), barra de ${sem.lugar} px; com uma pessoa da campanha marcada: acesos ${uma.acesos.join(', ') || 'nenhum'}, ${uma.apagados} apagado(s); com a marcação mista (uma dentro e uma que saiu): acesos ${mista.acesos.join(', ') || 'nenhum'}, ${mista.apagados} apagado(s)`);
    }
    // ordem prospeccao-desenho-telas-nomes-e-textos@2, passo 3: toda frase que diz como o sistema age agora vem do estado.
    // Com o estado nos dois valores: a rotina de enviar (a frase do pé da fila) e o envio direto da campanha (nenhuma frase
    // da Fila do dia diz que convite e mensagem só saem com o ok, e a campanha diz o envio direto como ele está)
    {
      const FIXA = /convites e mensagens (só saem|esperam)/i;
      const lerFila = async () => { await clicar('.menu-item[data-area="fila"]'); await clicar('[data-aba-fila="sair"]'); return { pe: await pg.locator('#nada-espera-ok').innerText().catch(() => ''), tela: await pg.locator('#tela').innerText() }; };
      const lerCampanha = async () => { await clicar('.menu-item[data-area="campanhas"]'); await clicar(`[data-campanha="${ids.campanha}"]`); return pg.locator('#tela').innerText(); };
      const antesEnviar = ((await inst.m('estado')).rotinas || []).find((r) => r.nome === 'enviar');
      await inst.m('rotina.sozinha', { nome: 'enviar', ligada: false }); await pg.goto(inst.base); await pronto();
      const deslig = await lerFila();
      await inst.m('rotina.sozinha', { nome: 'enviar', ligada: true }); await pg.goto(inst.base); await pronto();
      const lig = await lerFila();
      await inst.m('rotina.sozinha', { nome: 'enviar', ligada: !!(antesEnviar && antesEnviar.sozinha) });
      const okEnviar = /quando você mandar/.test(deslig.pe) && !/roda sozinho/.test(deslig.pe) && /roda sozinho/.test(lig.pe) && !/quando você mandar/.test(lig.pe);
      await inst.m('campo.definir', { campo: 'erro-maximo', valor: '10' }); await inst.m('ensaio.taxa', { erros: 0, total: 16 });
      await pg.goto(inst.base); await pronto();
      const semDireto = { fila: (await lerFila()).tela, camp: await lerCampanha() };
      const ligou = await inst.m('campanha.envio_direto', { id: ids.campanha, ligado: true }).then(() => true).catch(() => false);
      await pg.goto(inst.base); await pronto();
      const comDireto = { fila: (await lerFila()).tela, camp: await lerCampanha() };
      if (ligou) await inst.m('campanha.envio_direto', { id: ids.campanha, ligado: false }).catch(() => null);
      const okDireto = ligou && !FIXA.test(semDireto.fila) && !FIXA.test(comDireto.fila) && !/Visitas ao perfil saem sem ok; convites e mensagens esperam o seu ok/.test(comDireto.camp);
      caso('DT-FRASES-ESTADO', okEnviar && okDireto,
        `rotina de enviar desligada: «${deslig.pe}»; ligada: «${lig.pe}»; envio direto ${ligou ? 'ligado e desligado pela tela' : 'NÃO ligou'}: frase fixa de ok na Fila do dia ${FIXA.test(semDireto.fila) || FIXA.test(comDireto.fila) ? 'ACHADA' : 'nenhuma'} nos dois valores`);
    }
    // a folha de amostras: parada, e com os estados forçados em todo controle (no motor do Chrome, pelo protocolo do
    // navegador; no do Safari só a parada, que é o que a biblioteca deixa)
    const pastaAm = path.join(telasDir, 'amostras'); fs.mkdirSync(pastaAm, { recursive: true });
    await pg.goto('about:blank'); await pg.goto(`${inst.base}/#amostras`); await pronto();
    await pg.setViewportSize({ width: 1280, height: 800 }); await pg.mouse.move(0, 0); await pg.waitForTimeout(300);
    const nAm = await pg.evaluate(() => document.querySelectorAll('[data-componente]').length);
    await pg.screenshot({ path: path.join(pastaAm, 'amostras-parado.png'), fullPage: true });
    const imagens = ['amostras-parado.png'];
    let cdp = null; try { cdp = await pg.context().newCDPSession(pg); } catch { cdp = null; }
    if (cdp) {
      await cdp.send('DOM.enable'); await cdp.send('CSS.enable');
      for (const [nome, estados] of [['ao-passar-o-mouse', ['hover']], ['ao-clicar', ['hover', 'active']], ['com-foco', ['focus', 'focus-visible']]]) {
        const { root } = await cdp.send('DOM.getDocument', { depth: -1 });
        const { nodeIds } = await cdp.send('DOM.querySelectorAll', { nodeId: root.nodeId, selector: '#tela button, #tela input, #tela select, #tela textarea' });
        for (const id of nodeIds) await cdp.send('CSS.forcePseudoState', { nodeId: id, forcedPseudoClasses: estados }).catch(() => null);
        await pg.waitForTimeout(400);
        await pg.screenshot({ path: path.join(pastaAm, `amostras-${nome}.png`), fullPage: true }); imagens.push(`amostras-${nome}.png`);
        for (const id of nodeIds) await cdp.send('CSS.forcePseudoState', { nodeId: id, forcedPseudoClasses: [] }).catch(() => null);
      }
    }
    caso('DR-AMOSTRAS', nAm >= 30 && imagens.length >= 1, `a folha de amostras com ${nAm} componentes do catálogo montados pelas funções da tela; imagens: ${imagens.join(', ')}${cdp ? '' : ' (neste motor, só a parada)'}`);
  } finally {
    await pg.close().catch(() => null);
    inst.pr.kill('SIGTERM'); await new Promise((ok) => inst.pr.once('exit', ok));
  }
  return levantamento;
}
