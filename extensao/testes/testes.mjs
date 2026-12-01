// Testes da extensão contra o LinkedIn de mentira, num Chrome de teste sem janela (com janela só na
// nuvem). Cada teste diz o item da especificação que prova. Os mutantes (extensão estragada de
// propósito) rodam numa cópia da extensão e têm de derrubar os testes listados.
//
// Uso: node testes.mjs [--so nome1,nome2] [--mutantes] [--sem-ensaio] [--saida ARQUIVO.json]
import crypto from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { AQUI, EXTENSAO, abrirChrome, ctl, elencoPadrao, espera, mostrarAbaUmaVez, subirMentira } from './apoio.mjs';

const WIN = process.platform === 'win32';
const args = process.argv.slice(2);
const so = args.includes('--so') ? args[args.indexOf('--so') + 1].split(',') : null;
const LIGACAO = path.join(EXTENSAO, 'ligacao');
const BIN = (n) => path.join(LIGACAO, 'target', 'debug', n + (WIN ? '.exe' : ''));
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const conferir = (c, msg) => { if (!c) throw new Error(msg); };

const TESTES = [];
const teste = (nome, item, f, opc = {}) => TESTES.push({ nome, item, f, ...opc });

// ---------------------------------------------------------------- preparo de cada teste
// Cada teste começa com aba de trabalho nova, aberta em segundo plano e NUNCA mostrada (a menos que o teste
// a mostre), e com a vigia do roteiro de fundo: endereços por que a aba de trabalho passou e abas trazidas
// à frente.
async function preparar(ctx, { elenco = elencoPadrao(), conversas = true, primeira = 'pagina-nova' } = {}) {
  const { m, c } = ctx;
  const e = JSON.parse(JSON.stringify(elenco));
  if (conversas) {
    e.conversas = [
      { pessoa: 'ana-ficticia', de: 'eu', texto: 'Olá, Ana. Obrigado pelo retorno.', nao_lida: false },
      { pessoa: 'ana-ficticia', de: 'ana-ficticia', texto: 'Oi! Podemos conversar? MARCADOR-ANA', nao_lida: true },
    ];
    e.patrocinadas = [{ remetente: 'Marca Anunciante Fictícia', texto: 'Oferta fictícia.' }];
  }
  await ctl(m, 'POST', '/elenco', e);
  await ctl(m, 'POST', '/opcoes', { semente: '0', falha: null, atraso_bolha_ms: 300, atraso_botao_ms: 150, carga_mensagem_nova: 'sempre', limite_nota: 300, botao_conexoes: 'depois-de-mostrada', carga_conexoes: 'por-botao', campos_mudados: [], forma_convite: 'frase-entre-nos-vazios', titulo_do_dia: 'padrao' });
  await c.op('usar_regras', { regras: {} });   // 0.15.0: sem regra aprendida (a extensão anterior responde que não tem a operação)
  await c.op('configurar', { base: m.telas, prazo_area_ms: 8000, primeira_mensagem: primeira });
  const velha = await c.op('estado_da_aba');
  if (velha.aba) await c.js((id) => chrome.tabs.remove(id), velha.aba);
  await c.js(() => chrome.storage.local.set({ itens: {}, conversas: {}, recipientes: {}, conexoes: {} }));
  await c.js(() => {
    globalThis.__urls = []; globalThis.__ativacoes = [];
    if (!globalThis.__vigia) {
      globalThis.__vigia = true;
      chrome.tabs.onUpdated.addListener((id, info) => { if (info.url) globalThis.__urls.push([id, info.url]); });
      chrome.tabs.onActivated.addListener((x) => globalThis.__ativacoes.push(x.tabId));
    }
  });
  await c.op('ler_menu');                         // garante a aba de trabalho (aberta em segundo plano)
}
const registro = async (m, tipo) => (await ctl(m, 'GET', '/registro' + (tipo ? '?tipo=' + tipo : ''))).registro;
const conversaDe = async (m, pessoa) => (await ctl(m, 'GET', '/estado')).conversas.find((x) => x.pessoa === pessoa && !x.patrocinada);
// o identificador interno do perfil (o recipient do link «Enviar mensagem» e o do link do participante)
const fsdDe = async (m, pid) => (await ctl(m, 'GET', '/estado')).pessoas.find((x) => x.id === pid).urn.split(':').pop();
const naoLidas = async (m) => Object.fromEntries((await ctl(m, 'GET', '/estado')).conversas.map((x) => [x.id, x.nao_lida]));
const vigia = async (c) => {
  const aba = (await c.op('estado_da_aba')).aba;
  const v = await c.js(() => ({ urls: globalThis.__urls, ativacoes: globalThis.__ativacoes }));
  return { aba, urls: v.urls.filter((x) => x[0] === aba).map((x) => new URL(x[1]).pathname + new URL(x[1]).search), ativacoes_da_aba: v.ativacoes.filter((x) => x === aba).length };
};
// a bolha carrega por página e pede a aba ativa: abrir o perfil, mostrar a aba uma vez, voltar à da pessoa
async function perfilMostrado(ctx, chave) {
  await ctx.c.op('ler_conexoes');   // 0.9.0: a lista de conexões confirma a pessoa antes (ler a lista tira a aba do perfil)
  await ctx.c.op('ler_perfil', { chave });
  await mostrarAbaUmaVez(ctx.c);
}

// ---------------------------------------------------------------- os testes
teste('manifesto-permissoes', 'item 37', async () => {
  const man = JSON.parse(fs.readFileSync(path.join(ctxExt(), 'manifest.json'), 'utf8'));
  conferir(man.version === '0.17.7', 'versão: ' + man.version);
  const perm = [...(man.permissions || [])].sort();
  conferir(JSON.stringify(perm) === JSON.stringify(['alarms', 'nativeMessaging', 'storage']), 'permissões além do mínimo: ' + perm.join(','));
  const proibidas = ['cookies', 'webRequest', 'webRequestBlocking', 'declarativeNetRequest', 'declarativeNetRequestWithHostAccess', 'debugger', 'tabs', 'history', 'proxy', 'privacy', 'identity', 'scripting', 'management', 'webNavigation', 'browsingData'];
  conferir(!perm.some((p) => proibidas.includes(p)) && !(man.optional_permissions || []).length, 'permissão proibida');
  const hosts = [...man.host_permissions, ...man.content_scripts.flatMap((x) => x.matches)];
  conferir(hosts.every((h) => h === 'https://www.linkedin.com/*' || h === 'http://127.0.0.1/*'), 'página fora do LinkedIn e da mentira local: ' + hosts.join(','));
  // o identificador fixo da extensão (chave pública do manifesto) é o que a ponte autoriza
  const h = crypto.createHash('sha256').update(Buffer.from(man.key, 'base64')).digest('hex').slice(0, 32);
  const id = [...h].map((x) => String.fromCharCode(97 + parseInt(x, 16))).join('');
  const ponte = fs.readFileSync(path.join(LIGACAO, 'src', 'bin', 'ponte.rs'), 'utf8');
  conferir(ponte.includes(`ID_EXTENSAO: &str = "${id}"`), 'o id da extensão na ponte não é o do manifesto: ' + id);
  return `versão ${man.version}; permissões ${perm.join(', ')}; páginas só ${[...new Set(hosts)].join(' e ')}; id ${id}`;
});

const codigoSemComentario = () => ['sw.js', 'pagina.js'].map((f) => fs.readFileSync(path.join(ctxExt(), f), 'utf8')).join('\n')
  .replace(/^\s*\/\/.*$/gm, '');

teste('codigo-sem-fingir-nem-esconder', 'item 37 e não-fazer', async () => {
  const codigo = codigoSemComentario();
  const proibido = [/chrome\.cookies/, /document\.cookie/, /webRequest/, /defineProperty\s*\(\s*(document|navigator|window)/, /visibilityState\s*=[^=]/,
    /hasFocus\s*=[^=]/, /__defineGetter__/, /navigator\.webdriver/, /chrome\.debugger/, /\.className\s*\.|querySelector(All)?\(\s*['"`]\._[a-z0-9]/];
  const achado = proibido.filter((r) => r.test(codigo)).map(String);
  conferir(!achado.length, 'achado no código: ' + achado.join(' '));
  return `nenhum de ${proibido.length} padrões (cookie, rede, fingir visibilidade ou foco, esconder automação, classe embaralhada)`;
});

// prova 8c, parte estática: nenhum endereço do código é a raiz de mensagens
teste('codigo-sem-raiz-de-mensagens', 'item 35 (prova 8c, busca no código)', async () => {
  const codigo = codigoSemComentario();
  // cada texto entre aspas com /messaging/; o que vem logo depois de «href*=» é seletor de link, não endereço
  const enderecos = [...codigo.matchAll(/['"`]([^'"`\n]*\/messaging\/[^'"`\n]*)['"`]/g)]
    .filter((x) => !/href\*=$/.test(codigo.slice(Math.max(0, x.index - 6), x.index))).map((x) => x[1]);
  const raiz = enderecos.filter((x) => !/\/messaging\/(thread|compose)\//.test(x));
  conferir(!raiz.length, 'endereço da raiz de mensagens no código: ' + raiz.join(' | '));
  conferir(/eRaizDeMensagens\(caminho\)\) return \{ erro/.test(codigo), 'sem a trava da raiz em ir()');
  return `${enderecos.length} endereços com /messaging/ no código: todos de conversa, de mensagem nova ou de seletor; ir() recusa a raiz`;
});

teste('ler-busca-aberta', 'itens 8 e 19', async (ctx) => {
  await preparar(ctx);
  await ctx.c.pessoa.goto(ctx.m.telas + '/search/results/people/?keywords=');
  const r = await ctx.c.op('ler_busca_aberta');
  conferir(!r.falha, JSON.stringify(r));
  const resumo = r.map((x) => `${x.nome}|${x.grau}|${x.titulo}|${new URL(x.perfil_url).pathname}`);
  const esperado = ['Ana Fictícia|1|Diretora fictícia grupo ensaio|/in/ana-ficticia/', 'Bruno Exemplo|1|Gerente fictício grupo ensaio|/in/bruno-exemplo/',
    'Carla Modelo|2|Sócia fictícia grupo ensaio|/in/carla-modelo/', 'Davi Teste|3|Analista fictício|/in/davi-teste/'];
  conferir(JSON.stringify(resumo.sort()) === JSON.stringify(esperado), 'busca: ' + JSON.stringify(resumo));
  return `${r.length} de 4 pessoas, com grau, título e endereço`;
});

teste('ler-perfil', 'itens 8 e 17', async (ctx) => {
  await preparar(ctx);
  const p = await ctx.c.op('ler_perfil', { chave: 'ana-ficticia' });
  conferir(!p.falha, JSON.stringify(p));
  conferir(p.nome === 'Ana Fictícia' && p.titulo === 'Diretora fictícia grupo ensaio' && p.sobre === 'MARCADOR-ANA'
    && p.destaques[0] === 'Destaque fictício' && p.servicos[0] === 'Serviço fictício' && p.publicacoes[0] === 'Publicação fictícia de Ana.', 'perfil: ' + JSON.stringify(p));
  const v = await registro(ctx.m, 'visita');
  conferir(v.length === 1 && v[0].para === 'ana-ficticia', 'visita não registrada');
  return 'nome, título, sobre, destaques, serviços e publicação; 1 visita registrada';
});

teste('convite-com-e-sem-nota', 'itens 8 e 20', async (ctx) => {
  await preparar(ctx);
  const a = await ctx.c.op('enviar_convite', { chave: 'carla-modelo', nota: null });
  const b = await ctx.c.op('enviar_convite', { chave: 'davi-teste', nota: 'Nota fictícia do convite.' });
  conferir(!a.falha && !b.falha, JSON.stringify([a, b]));
  const r = (await registro(ctx.m, 'convite')).map((x) => [x.para, x.nota]);
  conferir(JSON.stringify(r) === JSON.stringify([['carla-modelo', null], ['davi-teste', 'Nota fictícia do convite.']]), 'registro: ' + JSON.stringify(r));
  return 'sem nota para Carla e com a nota exata para Davi, conferidos pelo botão «Pendente»';
});

teste('convites-pendentes', 'item 20 (aceite); décima terceira medida (itens sem ul/li)', async (ctx) => {
  await preparar(ctx);
  await ctx.c.op('enviar_convite', { chave: 'carla-modelo', nota: null });
  await ctx.c.op('enviar_convite', { chave: 'davi-teste', nota: 'Nota fictícia do convite a Davi.' });
  const r = await ctx.c.op('ler_convites_pendentes');
  conferir(Array.isArray(r), 'leitura: ' + JSON.stringify(r));
  const resumo = r.map((x) => [x.chave, x.nome, new URL(x.perfil_url).pathname, /^Enviados há /.test(x.tempo), x.nota]).sort();
  const esperado = [['carla-modelo', 'Carla Modelo', '/in/carla-modelo/', true, null], ['davi-teste', 'Davi Teste', '/in/davi-teste/', true, 'Nota fictícia do convite a Davi.']];
  conferir(JSON.stringify(resumo) === JSON.stringify(esperado), 'convites lidos: ' + JSON.stringify(r));
  await ctl(ctx.m, 'POST', '/aceitar', { pessoa: 'carla-modelo' });
  await ctl(ctx.m, 'POST', '/aceitar', { pessoa: 'davi-teste' });
  const d = await ctx.c.op('ler_convites_pendentes');
  conferir(Array.isArray(d) && d.length === 0, JSON.stringify(d));
  return '2 de 2 convites com endereço, nome, tempo e nota (a de Davi inteira); somem depois do aceite (lista vazia só com a página dizendo «Nenhum convite pendente»)';
});

// ---------------------------------------------------------------- décima segunda e décima terceira medidas
// O convite pelo perfil: link do dono (vanityName), botões de convidar OUTRAS pessoas na mesma página (aqui um
// homônimo da dona, cuja sugestão vem antes no documento), diálogo na raiz separada que nomeia a pessoa, nota
// com o limite lido na página, recibo depois do aviso e do «Pendente».
function elencoComHomonimo() {
  const e = elencoPadrao();
  e.pessoas.push({ nome: 'Carla Modelo', id: 'carla-modelo-2', grau: 2, titulo: 'Homônima fictícia', sobre: 'MARCADOR-CARLA-2' });
  return e;
}
const convitesNoRegistro = async (m) => (await registro(m, 'convite')).map((x) => [x.para, x.nota]);
teste('convite-pessoa-certa', 'décima segunda medida: o controle do dono pelo endereço do perfil, nunca pelo texto', async (ctx) => {
  await preparar(ctx, { elenco: elencoComHomonimo() });
  const a = await ctx.c.op('enviar_convite', { chave: 'carla-modelo', nota: null });
  conferir(!a.falha, 'convite a Carla: ' + JSON.stringify(a));
  const reg = await convitesNoRegistro(ctx.m);
  conferir(JSON.stringify(reg) === JSON.stringify([['carla-modelo', null]]), 'convidou outra pessoa da mesma página: ' + JSON.stringify(reg));
  // perfil sem o controle do dono (conexão de 1º grau), com botões de convidar outras pessoas: sem clicar; desde a 0.17.4
  // (D94 e D118) a resposta é a de quem já é conexão, pelo grau do topo, não mais a recusa
  const b = await ctx.c.op('enviar_convite', { chave: 'ana-ficticia', nota: null });
  conferir(b.falha === 'ja_conexao', 'perfil sem o controle do dono (conexão de 1º grau): ' + JSON.stringify(b));
  // convite já pendente: recusa sem clicar
  const c = await ctx.c.op('enviar_convite', { chave: 'carla-modelo', nota: null });
  conferir(c.falha === 'recusa', 'convite já pendente: ' + JSON.stringify(c));
  const reg2 = await convitesNoRegistro(ctx.m);
  conferir(reg2.length === 1, 'convites a mais: ' + JSON.stringify(reg2));
  return `só a dona do perfil convidada (o homônimo da sugestão, antes no documento, não); sem o controle do dono: «${b.motivo}»; pendente: «${c.motivo}»`;
});
teste('convite-dialogo-nomeia', 'décima segunda medida: o diálogo na raiz separada nomeia a pessoa', async (ctx) => {
  await preparar(ctx);
  await ctl(ctx.m, 'POST', '/opcoes', { falha: 'convite-dialogo-de-outra-pessoa' });
  const a = await ctx.c.op('enviar_convite', { chave: 'carla-modelo', nota: null });
  await ctl(ctx.m, 'POST', '/opcoes', { falha: null });
  conferir(a.falha === 'recusa', 'diálogo de outra pessoa: ' + JSON.stringify(a));
  const reg = await convitesNoRegistro(ctx.m);
  conferir(reg.length === 0, 'convite saiu: ' + JSON.stringify(reg));
  return `diálogo de outra pessoa: recusa sem enviar («${a.motivo}»)`;
});
// Medida de 23/11/2026 (teste real: nenhum convite saiu, «não achei na página: o nome da pessoa no diálogo do convite»):
// a frase do diálogo num `span` com filho, o nome completo num `strong`; a forma de antes (a frase inteira numa folha)
// fica por controle na mentira (opção `forma_convite`).
// Terceira medida, 14:43 (0.17.2): o `span` da frase tem CINCO nós, [texto vazio ou só de espaços] + [a frase] + `strong`
// com o nome + [o resto] + [texto vazio ou só de espaços]; é a forma padrão da mentira. A forma da ordem @1 (três nós,
// sem os vazios) e a de antes ficam por controle; só teste: os nós vazios com zero caracteres e um nó vazio entre a
// frase e o `strong` (não medidos).
const FORMA_NOS_VAZIOS = 'frase-entre-nos-vazios';
const FORMA_NOS_ZERO = 'frase-entre-nos-vazios-zero';
const FORMA_VAZIO_ANTES_STRONG = 'frase-vazio-antes-do-strong';
const FORMA_MEDIDA = 'frase-com-nome-em-strong';
const FORMA_ANTES = 'frase-numa-folha';
const TRES_FORMAS = [FORMA_NOS_VAZIOS, FORMA_MEDIDA, FORMA_ANTES];
const FRASE_CONVITE = 'Adicione uma nota para personalizar seu convite a ';
const limpoTexto = (s) => String(s || '').replace(/\s+/g, ' ').trim();
const RESTO_CONVITE = '. Os usuários do LinkedIn são mais propensos a aceitar convites que incluem uma nota.';
const FRASE_INTEIRA_CARLA = 'Adicione uma nota para personalizar seu convite a Carla Modelo. Os usuários do LinkedIn são mais propensos a aceitar convites que incluem uma nota.';
teste('mentira-convite-forma-medida', 'medidas de 23/11/2026: a mentira monta o diálogo do convite na forma medida às 14:43 (o span da frase com cinco nós) e, por controle, na da ordem @1 e na de antes; só teste: os nós vazios com zero caracteres e um nó vazio antes do strong', async (ctx) => {
  await preparar(ctx);
  const res = [];
  for (const forma of [FORMA_NOS_VAZIOS, FORMA_NOS_ZERO, FORMA_VAZIO_ANTES_STRONG, FORMA_MEDIDA, FORMA_ANTES]) {
    await ctl(ctx.m, 'POST', '/opcoes', { forma_convite: forma });
    const pg = await ctx.c.b.newPage();
    let lido;
    try {
      await pg.goto(ctx.m.telas + '/in/carla-modelo/', { waitUntil: 'load' });
      await pg.waitForFunction(() => { const r = document.querySelector('#interop-outlet'); return !!(r && r.shadowRoot); }, { timeout: 10000 });
      await pg.evaluate(() => document.querySelector('main a[href*="/preload/custom-invite/"]').click());
      lido = await (await pg.waitForFunction((frase) => {
        const r = document.querySelector('#interop-outlet').shadowRoot;
        const d = r.querySelector('[aria-labelledby="send-invite-modal"]');
        if (!d) return null;
        const limpo = (s) => String(s || '').replace(/\s+/g, ' ').trim();
        const tag = (x) => x.tagName.toLowerCase();
        const folhas = Array.from(d.querySelectorAll('*')).filter((x) => !x.children.length && limpo(x.textContent)).map((x) => [tag(x), limpo(x.textContent)]);
        // o elemento que tem, entre os nós filhos, um nó de texto com a frase (sem o nome)
        const el = Array.from(d.querySelectorAll('*')).find((x) => Array.from(x.childNodes).some((n) => n.nodeType === 3 && limpo(n.textContent) === limpo(frase)));
        const nos = el ? Array.from(el.childNodes).map((n) => (n.nodeType === 3 ? ['#texto', n.textContent.length, limpo(n.textContent)] : [n.nodeType === 1 ? tag(n) : '#' + n.nodeType, limpo(n.textContent)])) : null;
        const folhaFrase = Array.from(d.querySelectorAll('*')).find((x) => !x.children.length && limpo(x.textContent).startsWith(limpo(frase)));
        const fechar = Array.from(d.querySelectorAll('button')).find((b) => b.getAttribute('aria-label') === 'Fechar');
        const noDocumento = document.body.innerText.includes('Adicionar nota');
        if (fechar) fechar.click();
        return { folhas, el: el ? tag(el) : null, nos, texto: el ? limpo(el.textContent) : null,
          folhaFrase: folhaFrase ? [tag(folhaFrase), limpo(folhaFrase.textContent)] : null,
          noDocumento, papel: d.getAttribute('role'), rotulo: d.getAttribute('aria-label') };
      }, { timeout: 8000 }, FRASE_CONVITE)).jsonValue();
    } finally { await pg.close(); }
    const comum = lido.papel === 'dialog' && lido.rotulo === null && !lido.noDocumento;
    const esperadas = [['span', 'Início do conteúdo do diálogo.'], ['h2', 'Adicionar nota ao seu convite?'], ['strong', 'Carla Modelo'],
      ['span', 'Adicionar nota'], ['span', 'Enviar sem nota'], ['span', 'Término do conteúdo do diálogo.']];
    if (forma === FORMA_ANTES) {
      conferir(comum && lido.folhaFrase && lido.folhaFrase[0] === 'p' && lido.folhaFrase[1] === FRASE_CONVITE + 'Carla Modelo.' && !lido.nos,
        'forma de antes: ' + JSON.stringify(lido));
      res.push('de antes: a frase inteira numa folha p');
      continue;
    }
    conferir(comum && JSON.stringify(lido.folhas) === JSON.stringify(esperadas) && !lido.folhaFrase, `${forma}, folhas: ` + JSON.stringify(lido));
    conferir(lido.el === 'span' && lido.texto === FRASE_INTEIRA_CARLA, `${forma}, a frase: ` + JSON.stringify(lido));
    const f = limpoTexto(FRASE_CONVITE); const resto = limpoTexto(RESTO_CONVITE);
    const vazioCom = (n) => (x) => x[0] === '#texto' && x[2] === '' && (n === 0 ? x[1] === 0 : x[1] > 0);
    const forma5 = (vz) => [vz, (x) => x[0] === '#texto' && x[2] === f && x[2].length === 49, (x) => x[0] === 'strong' && x[1] === 'Carla Modelo',
      (x) => x[0] === '#texto' && x[2] === resto && x[2].length === 85, vz];
    const regras = forma === FORMA_NOS_VAZIOS ? forma5(vazioCom(1))
      : forma === FORMA_NOS_ZERO ? forma5(vazioCom(0))
      : forma === FORMA_VAZIO_ANTES_STRONG ? (() => { const r = forma5(vazioCom(1)); r.splice(2, 0, vazioCom(1)); return r; })()
      : [(x) => x[0] === '#texto' && x[2] === f && x[1] === FRASE_CONVITE.length, (x) => x[0] === 'strong' && x[1] === 'Carla Modelo', (x) => x[0] === '#texto' && x[2] === resto];
    conferir(lido.nos && lido.nos.length === regras.length && regras.every((ok, k) => ok(lido.nos[k])), `${forma}, os nós do span da frase: ` + JSON.stringify(lido.nos));
    res.push(`${forma}: ${lido.nos.length} nós [${lido.nos.map((x) => (x[0] === '#texto' ? `texto ${x[1]} car.${x[2] ? ' «' + x[2].slice(0, 12) + '…»' : ' vazio'}` : x[0] + ' «' + x[1] + '»')).join(' | ')}]`);
  }
  await ctl(ctx.m, 'POST', '/opcoes', { forma_convite: FORMA_NOS_VAZIOS });
  conferir((await convitesNoRegistro(ctx.m)).length === 0, 'convite saiu ao ler o diálogo');
  return res.join('; ') + '; folhas na ordem medida nas quatro formas com span; fechado pelo «Fechar», nada saiu';
});
// Terceira medida, 14:43 (o teste real e a regra da 0.17.1 na página de verdade: «não achei na página: o nome da pessoa
// no diálogo do convite»): o nome no `strong` com os nós de texto vazios em volta da frase
teste('convite-nome-nos-vazios', 'terceira medida de 23/11/2026 (14:43): o nome lido no `strong` logo depois da frase com os nós de texto vazios em volta, sem nota e com nota; só teste: nós vazios de zero caracteres e um nó vazio antes do strong', async (ctx) => {
  await preparar(ctx);
  const a = await ctx.c.op('enviar_convite', { chave: 'carla-modelo', nota: null });
  conferir(!a.falha, 'nós vazios, sem nota: ' + JSON.stringify(a));
  const b = await ctx.c.op('enviar_convite', { chave: 'davi-teste', nota: 'Nota fictícia da forma com nós vazios.' });
  conferir(!b.falha, 'nós vazios, com nota: ' + JSON.stringify(b));
  const reg = await convitesNoRegistro(ctx.m);
  conferir(JSON.stringify(reg) === JSON.stringify([['carla-modelo', null], ['davi-teste', 'Nota fictícia da forma com nós vazios.']]), 'convites com nós vazios: ' + JSON.stringify(reg));
  const res = ['nós vazios (padrão): Carla sem nota e Davi com nota saíram, cada um uma vez'];
  for (const forma of [FORMA_NOS_ZERO, FORMA_VAZIO_ANTES_STRONG]) {
    await preparar(ctx);
    await ctl(ctx.m, 'POST', '/opcoes', { forma_convite: forma });
    const c = await ctx.c.op('enviar_convite', { chave: 'carla-modelo', nota: null });
    await ctl(ctx.m, 'POST', '/opcoes', { forma_convite: FORMA_NOS_VAZIOS });
    conferir(!c.falha, `${forma}: ` + JSON.stringify(c));
    const r2 = await convitesNoRegistro(ctx.m);
    conferir(JSON.stringify(r2) === JSON.stringify([['carla-modelo', null]]), `${forma}, convite: ` + JSON.stringify(r2));
    res.push(`${forma}: Carla saiu`);
  }
  return res.join('; ');
});
teste('convite-nome-forma-medida', 'medida de 23/11/2026 (13:47, a forma da ordem @1, por controle): o nome lido no `strong` da frase, sem nota e com nota; a forma de antes continua lida', async (ctx) => {
  await preparar(ctx);
  await ctl(ctx.m, 'POST', '/opcoes', { forma_convite: FORMA_MEDIDA });
  const a = await ctx.c.op('enviar_convite', { chave: 'carla-modelo', nota: null });
  conferir(!a.falha, 'forma da ordem @1, sem nota: ' + JSON.stringify(a));
  const b = await ctx.c.op('enviar_convite', { chave: 'davi-teste', nota: 'Nota fictícia da forma medida.' });
  await ctl(ctx.m, 'POST', '/opcoes', { forma_convite: FORMA_NOS_VAZIOS });
  conferir(!b.falha, 'forma da ordem @1, com nota: ' + JSON.stringify(b));
  const reg = await convitesNoRegistro(ctx.m);
  conferir(JSON.stringify(reg) === JSON.stringify([['carla-modelo', null], ['davi-teste', 'Nota fictícia da forma medida.']]), 'convites da forma da ordem @1: ' + JSON.stringify(reg));
  // controle: a forma de antes (a frase inteira numa folha)
  await preparar(ctx);
  await ctl(ctx.m, 'POST', '/opcoes', { forma_convite: FORMA_ANTES });
  const c = await ctx.c.op('enviar_convite', { chave: 'carla-modelo', nota: null });
  await ctl(ctx.m, 'POST', '/opcoes', { forma_convite: FORMA_NOS_VAZIOS });
  conferir(!c.falha, 'forma de antes: ' + JSON.stringify(c));
  const reg2 = await convitesNoRegistro(ctx.m);
  conferir(JSON.stringify(reg2) === JSON.stringify([['carla-modelo', null]]), 'convite da forma de antes: ' + JSON.stringify(reg2));
  return 'forma da ordem @1: Carla sem nota e Davi com nota, os dois saíram, cada um uma vez; forma de antes: Carla saiu';
});
teste('convite-dialogo-errado-ou-sem-nome', 'medidas de 23/11/2026: nas três formas (nós vazios, a da ordem @1 e a de antes), o diálogo de outra pessoa e o diálogo sem nome recusam sem enviar; só teste: o nome num span no lugar do strong fica sem nome', async (ctx) => {
  const res = [];
  for (const forma of TRES_FORMAS) {
    for (const f of ['convite-dialogo-de-outra-pessoa', 'convite-dialogo-sem-nome']) {
      await preparar(ctx);
      await ctl(ctx.m, 'POST', '/opcoes', { forma_convite: forma, falha: f });
      const a = await ctx.c.op('enviar_convite', { chave: 'carla-modelo', nota: f === 'convite-dialogo-sem-nome' ? 'Nota fictícia que não pode sair.' : null });
      await ctl(ctx.m, 'POST', '/opcoes', { forma_convite: FORMA_NOS_VAZIOS, falha: null });
      const reg = await convitesNoRegistro(ctx.m);
      conferir(reg.length === 0, `${forma}, ${f}: convite saiu: ` + JSON.stringify(reg));
      if (f === 'convite-dialogo-de-outra-pessoa') {
        conferir(a.falha === 'recusa' && /^o diálogo do convite é de «[^»]+», não de «Carla Modelo»; nada foi enviado$/.test(a.motivo), `${forma}, ${f}: ` + JSON.stringify(a));
      } else {
        conferir(a.falha === 'nao_achei' && a.motivo === 'não achei na página: o nome da pessoa no diálogo do convite', `${forma}, ${f}: ` + JSON.stringify(a));
      }
      res.push(`${forma}, ${f}: ${a.falha} «${a.motivo}»`);
    }
  }
  // só teste: o nome num `span` depois da frase, no lugar do `strong` (as duas formas com o `span` da frase)
  for (const forma of [FORMA_NOS_VAZIOS, FORMA_MEDIDA]) {
    await preparar(ctx);
    await ctl(ctx.m, 'POST', '/opcoes', { forma_convite: forma, falha: 'convite-dialogo-nome-sem-strong' });
    const a = await ctx.c.op('enviar_convite', { chave: 'carla-modelo', nota: null });
    await ctl(ctx.m, 'POST', '/opcoes', { forma_convite: FORMA_NOS_VAZIOS, falha: null });
    const reg = await convitesNoRegistro(ctx.m);
    conferir(reg.length === 0, `${forma}, nome sem strong: convite saiu: ` + JSON.stringify(reg));
    conferir(a.falha === 'nao_achei' && a.motivo === 'não achei na página: o nome da pessoa no diálogo do convite', `${forma}, nome sem strong: ` + JSON.stringify(a));
    res.push(`${forma}, nome sem strong: ${a.falha} «${a.motivo}»`);
  }
  return res.join('; ') + '; nada saiu';
});
const NOTA_250 = ('Nota fictícia de teste, longa de propósito. ').repeat(6).slice(0, 250);
teste('convite-nota-no-limite', 'décima segunda medida: o limite da nota lido na página (300 ou 200)', async (ctx) => {
  await preparar(ctx);
  await ctl(ctx.m, 'POST', '/opcoes', { limite_nota: 200 });
  const a = await ctx.c.op('enviar_convite', { chave: 'carla-modelo', nota: NOTA_250 });
  conferir(a.falha === 'nota_longa' && a.limite === 200 && /200/.test(a.motivo) && /250/.test(a.motivo), 'nota maior que o limite 200: ' + JSON.stringify(a));
  conferir((await convitesNoRegistro(ctx.m)).length === 0, 'convite saiu com a nota maior que o limite');
  // a conta com o limite 300 (o limite vem na página: a página de Davi, aberta depois, já diz 300)
  await ctl(ctx.m, 'POST', '/opcoes', { limite_nota: 300 });
  const b = await ctx.c.op('enviar_convite', { chave: 'davi-teste', nota: NOTA_250 });
  conferir(!b.falha && b.convite && b.convite.limite === 300, 'nota de 250 com o limite 300: ' + JSON.stringify(b));
  const reg = await convitesNoRegistro(ctx.m);
  conferir(JSON.stringify(reg) === JSON.stringify([['davi-teste', NOTA_250]]), 'nota registrada: ' + JSON.stringify(reg));
  const lim = await ctx.c.op('limite_nota');
  conferir(lim.limite === 300, 'limite guardado: ' + JSON.stringify(lim));
  return `limite 200: falha «${a.motivo}», nada saiu; limite 300: a nota de 250 saiu idêntica; limite lido guardado (${lim.limite})`;
});
teste('convite-nota-conferida', 'décima segunda medida: campo idêntico ao texto e contador batendo antes de enviar', async (ctx) => {
  await preparar(ctx);
  const res = [];
  // cada defeito numa página carregada com ele (a aba sai do perfil antes: a mesma página não recarrega)
  for (const f of ['nota-campo-alterado', 'nota-contador-errado']) {
    await ctl(ctx.m, 'POST', '/opcoes', { falha: f });
    await ctx.c.op('ler_perfil', { chave: 'ana-ficticia' });
    const a = await ctx.c.op('enviar_convite', { chave: 'carla-modelo', nota: 'Nota fictícia conferida.' });
    conferir(a.falha === 'recusa', f + ': ' + JSON.stringify(a));
    res.push(`${f}: «${a.motivo}»`);
  }
  await ctl(ctx.m, 'POST', '/opcoes', { falha: null });
  await ctx.c.op('ler_perfil', { chave: 'ana-ficticia' });
  conferir((await convitesNoRegistro(ctx.m)).length === 0, 'convite saiu com o campo ou o contador errado');
  const b = await ctx.c.op('enviar_convite', { chave: 'carla-modelo', nota: 'Nota fictícia conferida.' });
  conferir(!b.falha, 'sem defeito: ' + JSON.stringify(b));
  return res.join('; ') + '; sem defeito, saiu';
});
teste('convite-recibo', 'décima segunda medida: aviso e «Pendente» antes do recibo', async (ctx) => {
  await preparar(ctx);
  await ctl(ctx.m, 'POST', '/opcoes', { falha: 'convite-sem-confirmacao' });
  const a = await ctx.c.op('enviar_convite', { chave: 'carla-modelo', nota: null });
  await ctl(ctx.m, 'POST', '/opcoes', { falha: null });
  conferir(a.falha && !a.convite, 'sem aviso nem «Pendente», devolveu recibo: ' + JSON.stringify(a));
  const b = await ctx.c.op('enviar_convite', { chave: 'davi-teste', nota: null });
  conferir(!b.falha && b.convite && b.convite.pendente === true && b.convite.aviso === 'Convite enviado a Davi.', 'recibo: ' + JSON.stringify(b));
  return `sem confirmação na página: falha «${a.motivo}»; com: recibo ${JSON.stringify(b.convite)}`;
});
teste('convites-pendentes-inteiros', 'décima terceira medida: «não achei» e lista incompleta são falha, nunca lista', async (ctx) => {
  await preparar(ctx);
  // os convites entram pela própria página (a ação do convite), sem passar pelo convite da extensão: o teste
  // prova só a leitura da lista
  for (const [pessoa, nota] of [['carla-modelo', null], ['davi-teste', 'Nota fictícia de Davi.']]) {
    const r = await fetch(ctx.m.telas + '/_acoes/convite', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pessoa, nota }) });
    conferir(r.status === 200, 'convite pela página: ' + r.status);
  }
  const inteira = await ctx.c.op('ler_convites_pendentes');
  conferir(Array.isArray(inteira) && inteira.length === 2 && inteira.some((x) => x.chave === 'davi-teste' && x.nota === 'Nota fictícia de Davi.'), 'lista inteira: ' + JSON.stringify(inteira));
  // décima quinta medida: o nome de cada convite (a 0.7.0 o leu vazio: o primeiro link do item é o da foto)
  const nomes = inteira.map((x) => x.nome).sort();
  conferir(JSON.stringify(nomes) === JSON.stringify(['Carla Modelo', 'Davi Teste']), 'nome dos convites: ' + JSON.stringify(nomes));
  await ctl(ctx.m, 'POST', '/opcoes', { falha: 'convites-sumidos' });
  const a = await ctx.c.op('ler_convites_pendentes');
  await ctl(ctx.m, 'POST', '/opcoes', { falha: 'convites-incompletos' });
  const b = await ctx.c.op('ler_convites_pendentes');
  await ctl(ctx.m, 'POST', '/opcoes', { falha: null });
  conferir(a.falha === 'nao_achei', 'lista sumida: ' + JSON.stringify(a));
  conferir(b.falha === 'nao_carregou', 'lista com menos itens que o contador: ' + JSON.stringify(b));
  return `2 de 2 lidos com a nota; sem a lista: «${a.motivo}»; 1 de 2: «${b.motivo}»`;
});
function elencoGrupos() {
  const e = elencoPadrao();
  e.conversas = [];
  return e;
}
teste('hora-recebida-do-grupo', 'décima terceira medida: a hora de cada mensagem recebida igual à da página', async (ctx) => {
  const { m, c } = ctx;
  await preparar(ctx, { elenco: elencoGrupos(), conversas: false });
  const h0 = new Date(); h0.setHours(9, 0, 0, 0);
  const iso = (min) => { const d = new Date(h0.getTime() + min * 60000); const z = -d.getTimezoneOffset(); const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:00${z >= 0 ? '+' : '-'}${p(Math.floor(Math.abs(z) / 60))}:${p(Math.abs(z) % 60)}`; };
  // grupos: eu 09:00 | Ana 09:03 e 09:05 | eu 09:20 | Ana 09:31 | Ana 09:50 e 09:52
  const roteiro = [['eu', 0], ['ana-ficticia', 3], ['ana-ficticia', 5], ['eu', 20], ['ana-ficticia', 31], ['ana-ficticia', 50], ['ana-ficticia', 52]];
  for (const [de, min] of roteiro) await ctl(m, 'POST', '/historico', { pessoa: 'ana-ficticia', de, texto: `Mensagem das ${min} MARCADOR-ANA`, hora: iso(min) });
  const conv = await conversaDe(m, 'ana-ficticia');
  const a = await c.op('abrir_conversa', { conversa: conv.id });
  conferir(!a.falha, 'abrir: ' + JSON.stringify(a));
  // a hora que a página mostra para cada mensagem: a do grupo dela (o primeiro do grupo)
  const pagina = ['09:00', '09:03', '09:03', '09:20', '09:31', '09:50', '09:50'];
  const lidas = a.mensagens.map((x) => x.hora.slice(11, 16));
  const recebidas = a.mensagens.map((x, i) => [x.do_contato, lidas[i], pagina[i]]).filter((x) => x[0]);
  const erradas = recebidas.filter((x) => x[1] !== x[2]);
  conferir(a.mensagens.length === 7 && !erradas.length, `recebidas com hora diferente da página: ${erradas.length} de ${recebidas.length} (lidas ${JSON.stringify(lidas)}, página ${JSON.stringify(pagina)})`);
  conferir(a.mensagens.every((x) => x.hora.slice(0, 10) === iso(0).slice(0, 10)), 'dia errado: ' + JSON.stringify(a.mensagens.map((x) => x.hora)));
  return `${recebidas.length} de ${recebidas.length} recebidas com a hora do grupo da página (${recebidas.map((x) => x[1]).join(', ')})`;
});
// ---------------------------------------------------------------- 0.17.6: o título do dia com o mês abreviado
// D125, vigésimo terceiro acréscimo (cf) e (cj); medida de 24/11/2026: na página de verdade o título do dia de mensagens
// antigas traz o mês abreviado («15 DE FEV. DE 2024», «12 DE FEV. DE 2025») e a hora do grupo não traz data; no banco de
// verdade, as horas das mensagens antigas da pessoa ficaram como texto («18 de jan. de 2021 18:22»). Na mentira, a forma
// medida pela opção `titulo_do_dia` («medido-24»), e as variantes «maiusculas-sem-ponto» e «extenso» (o controle).
teste('hora-mes-abreviado', 'vigésimo terceiro acréscimo (cf): a hora da mensagem antiga pelo título do dia com o mês abreviado (com e sem ponto, em minúsculas e maiúsculas) e por extenso, no formato do motor; «Hoje» e «Ontem» continuam lidos', async (ctx) => {
  const { m, c } = ctx;
  await preparar(ctx, { elenco: elencoGrupos(), conversas: false });
  const p = (n) => String(n).padStart(2, '0');
  const isoDe = (d) => { const z = -d.getTimezoneOffset();
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:00${z >= 0 ? '+' : '-'}${p(Math.floor(Math.abs(z) / 60))}:${p(Math.abs(z) % 60)}`; };
  // uma mensagem da pessoa por mês de dois anos atrás (o dia 15, às 10:<mês>), uma de ontem e uma de agora
  const ano = new Date().getFullYear() - 2;
  const horas = [];
  for (let mes = 0; mes < 12; mes++) horas.push(new Date(ano, mes, 15, 10, mes));
  const ontem = new Date(); ontem.setDate(ontem.getDate() - 1); ontem.setHours(11, 7, 0, 0);
  const agora = new Date(Date.now() - 120000); agora.setSeconds(0, 0);
  horas.push(ontem, agora);
  for (const [i, h] of horas.entries()) await ctl(m, 'POST', '/historico', { pessoa: 'ana-ficticia', de: 'ana-ficticia', texto: `Mensagem ${i} MARCADOR-MES`, hora: isoDe(h) });
  const conv = await conversaDe(m, 'ana-ficticia');
  const esperado = horas.map((h) => isoDe(h));
  const lidas = {};
  try {
    for (const forma of ['medido-24', 'maiusculas-sem-ponto', 'extenso']) {
      await ctl(m, 'POST', '/opcoes', { titulo_do_dia: forma });
      const a = await c.op('abrir_conversa', { conversa: conv.id });
      conferir(!a.falha && a.mensagens.length === horas.length, `${forma}: abrir: ` + JSON.stringify(a).slice(0, 300));
      const h = a.mensagens.map((x) => x.hora);
      const erradas = h.map((x, i) => [x, esperado[i]]).filter(([x, e]) => x !== e);
      conferir(!erradas.length, `${forma}: ${erradas.length} de ${h.length} horas fora do formato do motor ou diferentes da página: ${JSON.stringify(erradas)}`);
      lidas[forma] = h;
    }
  } finally {
    await ctl(m, 'POST', '/opcoes', { titulo_do_dia: 'padrao' });
  }
  return `14 de 14 horas lidas no formato do motor em cada forma do título do dia (medido-24, maiusculas-sem-ponto, extenso): os 12 meses de ${ano} (${lidas['medido-24'].slice(0, 12).map((x) => x.slice(0, 10)).join(', ')}), ontem ${lidas['medido-24'][12]} e hoje ${lidas['medido-24'][13]}`;
});

// ---------------------------------------------------------------- décima quarta e décima quinta medidas (0.8.0)
// O perfil novo: sem título de primeiro nível; o nome no título de segundo nível da primeira seção de main,
// conferido contra o título da página; grau, cargo e local pelas linhas do topo; parte que não carregou dita
// assim. A primeira mensagem pelo endereço do link de mensagem do próprio perfil, com uma pílula só e o nome
// da pessoa pedida. O aceite só pelo sinal completo (perfil em 1º grau com o link de mensagem).
function elencoTopo() {
  const e = elencoPadrao();
  e.pessoas.push({ nome: 'Gabriel Ficticio', id: 'gabriel-ficticio', grau: 2, titulo: 'Analista fictício na Empresa Hipotética',
    local: 'Cidade Inventada, Brasil', organizacao: 'Empresa Hipotética', escola: 'Escola Fictícia', sobre: 'MARCADOR-GABRIEL' });
  e.pessoas.push({ nome: 'Helena Exemplo', id: 'helena-exemplo', grau: 2, titulo: 'Consultora fictícia', local: '',
    organizacao: 'Firma Hipotética', sobre: 'MARCADOR-HELENA' });
  return e;
}
teste('perfil-nome-da-primeira-secao', 'décima quinta medida: o nome pelo título de segundo nível da primeira seção, conferido com o título da página', async (ctx) => {
  await preparar(ctx, { elenco: elencoTopo() });
  const res = [];
  for (const [chave, nome, grau, cargo, local] of [['carla-modelo', 'Carla Modelo', 2, 'Sócia fictícia grupo ensaio', 'Cidade Fictícia, Brasil'],
    ['ana-ficticia', 'Ana Fictícia', 1, 'Diretora fictícia grupo ensaio', 'Cidade Fictícia, Brasil'],
    ['davi-teste', 'Davi Teste', 3, 'Analista fictício', 'Cidade Fictícia, Brasil'],
    ['gabriel-ficticio', 'Gabriel Ficticio', 2, 'Analista fictício na Empresa Hipotética', 'Cidade Inventada, Brasil']]) {
    const p = await ctx.c.op('ler_perfil', { chave });
    conferir(!p.falha, chave + ': ' + JSON.stringify(p));
    conferir(p.nome === nome && p.grau === grau && p.titulo === cargo && p.local === local,
      `${chave}: nome «${p.nome}», grau ${p.grau}, cargo «${p.titulo}», local «${p.local}»`);
    res.push(`${p.nome} (${p.grau}º, «${p.titulo}», «${p.local}»)`);
  }
  return `4 de 4 perfis com o nome da primeira seção (as sugestões, com o próprio título de segundo nível, vêm antes no documento), grau, cargo e local das linhas do topo: ${res.join('; ')}`;
});
teste('perfil-nome-conferido-com-titulo', 'décima quinta medida: nome e título da página que não batem dão «não achei», nunca um nome errado', async (ctx) => {
  await preparar(ctx);
  await ctl(ctx.m, 'POST', '/opcoes', { falha: 'perfil-titulo-diferente' });
  const p = await ctx.c.op('ler_perfil', { chave: 'carla-modelo' });
  const c = await ctx.c.op('enviar_convite', { chave: 'davi-teste', nota: null });
  const m = await ctx.c.op('enviar_mensagem', { destino: { pessoa: 'bruno-exemplo' }, texto: 'Não deve sair.' });
  await ctl(ctx.m, 'POST', '/opcoes', { falha: null });
  conferir(p.falha === 'nao_achei' && /não bate/.test(p.motivo), 'ler_perfil: ' + JSON.stringify(p));
  conferir(c.falha === 'nao_achei' && m.falha === 'nao_achei', 'convite e mensagem: ' + JSON.stringify([c, m]));
  const saiu = (await registro(ctx.m)).filter((x) => x.tipo === 'convite' || x.tipo === 'mensagem');
  conferir(!saiu.length, 'saiu: ' + JSON.stringify(saiu));
  return `ler_perfil, convite e mensagem: «${p.motivo}»; nada saiu`;
});
teste('perfil-parte-nao-carregou', 'décima quinta medida: com a aba escondida só o topo e «Atividades» carregam; o resto sai como «não carregou», nunca vazio', async (ctx) => {
  await preparar(ctx);
  await ctl(ctx.m, 'POST', '/opcoes', { carga_do_perfil: 'topo-e-atividades' });
  const a = await ctx.c.op('ler_perfil', { chave: 'ana-ficticia' });
  conferir(!a.falha, JSON.stringify(a));
  const faltam = [...(a.nao_carregou || [])].sort();
  conferir(JSON.stringify(faltam) === JSON.stringify(['destaques', 'servicos', 'sobre']) && a.sobre === null && a.destaques === null && a.servicos === null
    && a.publicacoes && a.publicacoes[0] === 'Publicação fictícia de Ana.', 'escondida: ' + JSON.stringify(a));
  await mostrarAbaUmaVez(ctx.c);
  const b = await ctx.c.op('ler_perfil', { chave: 'ana-ficticia' });
  await ctl(ctx.m, 'POST', '/opcoes', { carga_do_perfil: 'inteira' });
  conferir(!b.falha && Array.isArray(b.nao_carregou) && !b.nao_carregou.length && b.sobre === 'MARCADOR-ANA' && b.destaques[0] === 'Destaque fictício', 'depois de à vista: ' + JSON.stringify(b));
  return `escondida: não carregou ${faltam.join(', ')} (null, não vazio), publicações lidas; depois de a página ficar à vista: tudo, nao_carregou []`;
});
teste('primeira-mensagem-pilula-certa', 'décima quinta medida: pelo endereço do link do perfil, uma pílula só e com o nome pedido', async (ctx) => {
  await preparar(ctx);
  const res = [];
  for (const f of ['compose-pilula-de-outra-pessoa', 'compose-duas-pilulas']) {
    await ctl(ctx.m, 'POST', '/opcoes', { falha: f });
    await ctx.c.op('ler_perfil', { chave: 'ana-ficticia' });   // a aba sai da página de mensagem nova
    const r = await ctx.c.op('enviar_mensagem', { destino: { pessoa: 'bruno-exemplo' }, texto: 'Não deve sair. ' + f });
    conferir(r.falha === 'recusa', f + ': ' + JSON.stringify(r));
    res.push(`${f}: «${r.motivo}»`);
  }
  await ctl(ctx.m, 'POST', '/opcoes', { falha: null });
  const saiu = await registro(ctx.m, 'mensagem');
  conferir(!saiu.length, 'saiu mensagem: ' + JSON.stringify(saiu.map((x) => [x.para, x.texto])));
  return res.join('; ') + '; nada saiu';
});
teste('primeira-mensagem-sem-link-recusa', 'décima quinta medida: sem o link de mensagem do próprio perfil (não é conexão), recusa sem abrir as mensagens', async (ctx) => {
  await preparar(ctx);
  const r = await ctx.c.op('enviar_mensagem', { destino: { pessoa: 'davi-teste' }, texto: 'Não deve sair.' });
  // 0.9.0: quem não está na lista de conexões é recusado antes de abrir o perfil (décima sexta medida)
  conferir(r.falha === 'nao_conexao', JSON.stringify(r));
  const v = await vigia(ctx.c);
  conferir(!v.urls.some((u) => u.startsWith('/messaging/')), 'abriu as mensagens: ' + JSON.stringify(v.urls));
  conferir(!(await registro(ctx.m, 'mensagem')).length, 'saiu mensagem');
  // o perfil de 3º grau tem links de mensagem de OUTRAS pessoas (cartões): nenhum vira o identificador dele
  const p = await ctx.c.op('ler_perfil', { chave: 'davi-teste' });
  conferir(!p.falha && p.id_interno === null, 'identificador de outra pessoa guardado: ' + JSON.stringify(p.id_interno));
  return `perfil de 3º grau com links de mensagem de OUTRAS pessoas na página: recusa «${r.motivo}», sem abrir mensagens; id_interno dele null`;
});
// ---------------------------------------------------------------- décima sexta medida (0.9.0)
// O perfil de quem NÃO aceitou engana: dois textos de grau (um que não aparece na tela), link de mensagem com
// destinatário mesmo sem conexão (a conta escreve a quem não é conexão) e, com a aba escondida, nem convidar nem
// «Pendente». O aceite se decide pela lista de conexões e pela de convites enviados, sem abrir o perfil.
const ARMADILHAS = { carga_do_perfil: 'topo-e-atividades', mensagem_a_quem_nao_e_conexao: true };
const SEM_ARMADILHAS = { carga_do_perfil: 'inteira', mensagem_a_quem_nao_e_conexao: false, grau_no_topo: 'um-escondido', carga_conexoes: 'inteira', botao_conexoes: 'depois-de-mostrada', falha: null };
async function tresConvites(ctx) {
  await preparar(ctx, { elenco: elencoTopo() });
  for (const chave of ['carla-modelo', 'davi-teste', 'gabriel-ficticio']) {
    const c = await ctx.c.op('enviar_convite', { chave, nota: null });
    conferir(!c.falha, chave + ': ' + JSON.stringify(c));
  }
  await ctl(ctx.m, 'POST', '/aceitar', { pessoa: 'carla-modelo' });
  await ctl(ctx.m, 'POST', '/recusar', { pessoa: 'davi-teste', como: 'recusado' });
  // Gabriel não aceitou: o convite segue pendente, e o perfil dele passa a ter as armadilhas medidas
  await ctl(ctx.m, 'POST', '/opcoes', ARMADILHAS);
}
teste('aceite-pela-lista-de-conexoes', 'décima sexta medida: aceito só na lista de conexões; pendente na de convites; nenhuma das duas dito assim; sem abrir o perfil', async (ctx) => {
  await tresConvites(ctx);
  const visitas0 = (await registro(ctx.m, 'visita')).length;
  await ctx.c.js(() => { globalThis.__urls = []; });   // daqui em diante: só o que a conferência do aceite abre
  const a = await ctx.c.op('convite_aceito', { chave: 'carla-modelo' });
  const g = await ctx.c.op('convite_aceito', { chave: 'gabriel-ficticio' });
  const d = await ctx.c.op('convite_aceito', { chave: 'davi-teste' });
  const visitas = (await registro(ctx.m, 'visita')).length - visitas0;
  const v = await vigia(ctx.c);
  await ctl(ctx.m, 'POST', '/opcoes', SEM_ARMADILHAS);
  conferir(g.aceito === false && g.estado === 'pendente', 'pendente tomado por aceito (perfil com as armadilhas): ' + JSON.stringify(g));
  conferir(a.aceito === true && a.estado === 'aceito', 'aceito: ' + JSON.stringify(a));
  conferir(d.aceito === false && d.estado === 'nenhuma', 'recusado: ' + JSON.stringify(d));
  conferir(visitas === 0 && !v.urls.some((u) => u.startsWith('/in/')), `abriu perfil para conferir o aceite: ${visitas} visita(s); ${JSON.stringify(v.urls)}`);
  return `Carla «${a.estado}», Gabriel (perfil com as armadilhas) «${g.estado}», Davi (recusou) «${d.estado}»: «${d.motivo}»; 0 visitas, nenhum perfil aberto`;
});
teste('aceite-lista-pela-metade', 'décima sexta e décima sétima medidas: lista que não se leu até a parada é falha, nunca resposta', async (ctx) => {
  await tresConvites(ctx);
  const res = [];
  // desde três anos atrás: para dizer «nenhuma», a leitura tem de ir até o fim da lista
  const desde = new Date(Date.now() - 3 * 365 * 86400000).toISOString().slice(0, 10);
  for (const [opc, tipo] of [[{ carga_conexoes: 'metade' }, 'nao_carregou'], [{ falha: 'conexoes-sumidas' }, 'nao_achei'], [{ falha: 'convites-incompletos' }, 'nao_carregou']]) {
    await ctl(ctx.m, 'POST', '/opcoes', { carga_conexoes: 'por-botao', falha: null, ...opc });
    const d = await ctx.c.op('convite_aceito', { chave: 'davi-teste', desde });
    conferir(d.falha === tipo, JSON.stringify(opc) + ': ' + JSON.stringify(d));
    res.push(`${JSON.stringify(opc)}: falha ${d.falha} «${d.motivo}»`);
  }
  await ctl(ctx.m, 'POST', '/opcoes', SEM_ARMADILHAS);
  const x = await ctx.c.op('convite_aceito', { chave: 'davi-teste', desde });
  conferir(x.estado === 'nenhuma' && x.lidas === x.total, 'até o fim: ' + JSON.stringify(x));
  return res.join('; ') + `; com a lista inteira: «${x.estado}» depois de ${x.lidas} de ${x.total}`;
});
teste('perfil-grau-so-o-que-aparece', 'décima sexta medida: grau só pelo texto que aparece na tela; cargo e local pelas folhas medidas', async (ctx) => {
  await preparar(ctx, { elenco: elencoTopo() });
  await ctl(ctx.m, 'POST', '/opcoes', ARMADILHAS);
  const g = await ctx.c.op('ler_perfil', { chave: 'gabriel-ficticio' });
  const a = await ctx.c.op('ler_perfil', { chave: 'ana-ficticia' });
  await ctl(ctx.m, 'POST', '/opcoes', { grau_no_topo: 'os-dois-a-vista' });
  const n = await ctx.c.op('ler_perfil', { chave: 'gabriel-ficticio' });
  await ctl(ctx.m, 'POST', '/opcoes', SEM_ARMADILHAS);
  // sem local no topo: a empresa (o link) não vira local
  const h = await ctx.c.op('ler_perfil', { chave: 'helena-exemplo' });
  conferir(h.grau === 2 && h.titulo === 'Consultora fictícia' && h.local === null, 'Helena (empresa, sem local): ' + JSON.stringify([h.grau, h.titulo, h.local]));
  conferir(g.grau === 2 && g.titulo === 'Analista fictício na Empresa Hipotética' && g.local === 'Cidade Inventada, Brasil', 'Gabriel: ' + JSON.stringify([g.grau, g.titulo, g.local]));
  conferir(a.grau === 1 && a.titulo === 'Diretora fictícia grupo ensaio' && a.local === 'Cidade Fictícia, Brasil', 'Ana: ' + JSON.stringify([a.grau, a.titulo, a.local]));
  conferir(n.grau === null && n.titulo === g.titulo && n.local === g.local, 'os dois graus à vista: ' + JSON.stringify([n.grau, n.titulo, n.local]));
  return `Gabriel 2º («· 1º» escondido ignorado), «${g.titulo}», «${g.local}»; Ana 1º; com os dois à vista: grau null («não sei»); Helena, com a empresa e sem local: local null`;
});
teste('primeira-mensagem-so-conexao-confirmada', 'décima sexta medida: a primeira mensagem só sai para quem a lista de conexões confirma', async (ctx) => {
  await tresConvites(ctx);
  const r = await ctx.c.op('enviar_mensagem', { destino: { pessoa: 'gabriel-ficticio' }, texto: 'Não deve sair.' });
  const v = await vigia(ctx.c);
  const ok = await ctx.c.op('enviar_mensagem', { destino: { pessoa: 'carla-modelo' }, texto: 'Olá, Carla. Mensagem fictícia depois do aceite.' });
  await ctl(ctx.m, 'POST', '/opcoes', SEM_ARMADILHAS);
  conferir(r.falha === 'nao_conexao', 'Gabriel (link de mensagem sem conexão): ' + JSON.stringify(r));
  conferir(!v.urls.some((u) => u.startsWith('/messaging/')), 'abriu as mensagens: ' + JSON.stringify(v.urls));
  conferir(!ok.falha && ok.urn, 'Carla (aceitou): ' + JSON.stringify(ok));
  const saiu = (await registro(ctx.m, 'mensagem')).map((x) => x.para);
  conferir(JSON.stringify(saiu) === JSON.stringify(['carla-modelo']), 'saiu: ' + JSON.stringify(saiu));
  return `Gabriel: recusa «${r.motivo}» sem abrir mensagens; Carla (na lista de conexões): saiu, recibo ${ok.urn}`;
});
// ---------------------------------------------------------------- décima sétima medida (0.10.0)
// A lista de conexões de verdade: sem item de lista, filhos da coluna alternando bloco e separador, a data em cada
// bloco, da mais nova para a mais antiga, 10 na abertura e 10 por clique em «Carregar mais»; rolar não carrega nada.
const DIA = 86400000;
const isoDias = (d) => new Date(Date.now() - d * DIA).toISOString();
function elencoComConexoes(n, { inicioDias = 2 } = {}) {
  const e = elencoTopo();
  e.lotes = [{ prefixo: 'Contato de teste', de: 1, ate: n, grau: 1, titulo: 'Cargo fictício de teste', conectado_em: isoDias(inicioDias), passo_horas: 24 }];
  return e;
}
const cliquesNaMentira = async (m) => (await ctl(m, 'GET', '/conexoes-cliques')).cliques;
async function abaDaLista(ctx) {
  const alvos = ctx.c.b.targets().filter((t) => t.type() === 'page' && t.url().startsWith(ctx.m.telas + '/mynetwork/invite-connect/connections/'));
  conferir(alvos.length === 1, 'aba da lista de conexões: ' + alvos.length);
  return alvos[0].page();
}
teste('conexoes-pela-forma-medida', 'décima sétima medida (janela já mostrada; vigésima: só aí há o botão): cada conexão pelo bloco medido, mais só pelo botão «Carregar mais»', async (ctx) => {
  await preparar(ctx, { elenco: elencoComConexoes(35) });
  await ctl(ctx.m, 'POST', '/opcoes', { botao_conexoes: 'sempre' });
  const c0 = await cliquesNaMentira(ctx.m);
  const tudo = await ctx.c.op('ler_conexoes');
  conferir(Array.isArray(tudo), 'lista inteira: ' + JSON.stringify(tudo).slice(0, 300));
  const cliques = (await cliquesNaMentira(ctx.m)) - c0;
  conferir(tudo.length === 37, `lidas ${tudo.length} de 37`);
  conferir(tudo[0].chave === 'contato-de-teste-01' && tudo[0].nome === 'Contato de teste 01' && tudo[0].cargo === 'Cargo fictício de teste'
    && /^\d{4}-\d{2}-\d{2}$/.test(tudo[0].conectado_em), 'primeira: ' + JSON.stringify(tudo[0]));
  const datas = tudo.map((x) => x.conectado_em);
  conferir(datas.every((d, i) => i === 0 || datas[i - 1] >= d), 'fora de ordem: ' + datas.join(','));
  conferir(cliques === 3, 'cliques em «Carregar mais»: ' + cliques);
  // rolar a janela (e o main#workspace) não carrega nada: a página de verdade só carrega pelo botão
  const q = await ctx.c.op('ler_conexoes', { quantidade: 5 });
  const pg = await abaDaLista(ctx);
  const n0 = await pg.evaluate(() => document.querySelector('main [data-testid="lazy-column"]').children.length);
  await pg.evaluate(() => { window.scrollTo(0, 1e6); document.querySelector('main#workspace').scrollTop = 1e6; });
  await espera(1500);
  const n1 = await pg.evaluate(() => document.querySelector('main [data-testid="lazy-column"]').children.length);
  conferir(n0 === 20 && n1 === 20, `rolar carregou: ${n0} → ${n1} filhos`);
  conferir(Array.isArray(q) && q.length === 5, 'quantidade 5: ' + JSON.stringify(q).slice(0, 200));
  const a = await ctx.c.op('ler_conexoes', { ate: isoDias(15).slice(0, 10) });
  conferir(Array.isArray(a) && a.length >= 14 && a.length <= 16 && a[a.length - 1].conectado_em < isoDias(15).slice(0, 10), 'até a data: ' + JSON.stringify(a.map((x) => x.conectado_em)));
  return `37 de 37 conexões em ${cliques} cliques, da mais nova (${datas[0]}) para a mais antiga (${datas[36]}), com nome, cargo e data; rolar: ${n0} → ${n1} filhos; quantidade 5: 5; até ${isoDias(15).slice(0, 10)}: ${a.length}`;
});
teste('conexoes-prazo-proporcional', 'décima sétima medida: a leitura sem limite tem prazo proporcional ao contador, não o prazo fixo da operação', async (ctx) => {
  await preparar(ctx, { elenco: elencoComConexoes(35) });
  await ctl(ctx.m, 'POST', '/opcoes', { atraso_conexoes_ms: 2500, botao_conexoes: 'sempre' });
  await ctx.c.op('configurar', { prazo_op_ms: 5000 });
  const t0 = Date.now();
  const r = await ctx.c.op('ler_conexoes');
  const s = (Date.now() - t0) / 1000;
  await ctx.c.op('configurar', { prazo_op_ms: 120000 });
  await ctl(ctx.m, 'POST', '/opcoes', { atraso_conexoes_ms: 600 });
  conferir(Array.isArray(r) && r.length === 37, `com o prazo da operação em 5 s e 3 cliques de 2,5 s: ${JSON.stringify(r).slice(0, 300)} em ${s.toFixed(1)} s`);
  return `37 de 37 em ${s.toFixed(1)} s com o prazo da operação em 5 s (o da leitura cresceu com o contador)`;
});
// ---------------------------------------------------------------- vigésima medida (0.11.0): aceite sem aba à vista
// Numa aba NUNCA mostrada a lista de conexões traz só as 10 primeiras e nenhum botão «Carregar mais»; a busca de pessoas
// só de 1º grau pelo nome mostra o cartão de quem é conexão. O aceite: a lista de convites enviados inteira, as conexões
// já carregadas pela chave, a busca de 1º grau pelo nome conferindo a chave do cartão; sem nome, falha própria.
const SIMBOLO = 'eva-ficticia-®';   // chave fictícia com «®», como o endereço do contato de teste 4
const SIMBOLO_COD = 'eva-ficticia-%C2%AE';
function elencoVinte(n) {
  const e = elencoTopo();
  e.lotes = [{ prefixo: 'Contato de teste', de: 1, ate: n, grau: 1, titulo: 'Cargo fictício de teste', conectado_em: isoDias(2), passo_horas: 24 }];
  return e;
}
teste('chave-com-simbolo', 'vigésima medida, defeito 1: a chave legível e a codificada da mesma pessoa dão a mesma resposta', async (ctx) => {
  await preparar(ctx, { elenco: elencoVinte(3) });
  await ctl(ctx.m, 'POST', '/pessoas', { nome: 'Eva Ficticia', id: SIMBOLO, grau: 2, convite_pendente: true, hora_convite: isoDias(1) });
  const p0 = await ctx.c.op('convite_aceito', { chave: SIMBOLO, nome: 'Eva Ficticia' });
  const p1 = await ctx.c.op('convite_aceito', { chave: SIMBOLO_COD, nome: 'Eva Ficticia' });
  await ctl(ctx.m, 'POST', '/aceitar', { pessoa: SIMBOLO, hora: isoDias(0.5) });
  const a0 = await ctx.c.op('convite_aceito', { chave: SIMBOLO, nome: 'Eva Ficticia' });
  const a1 = await ctx.c.op('convite_aceito', { chave: SIMBOLO_COD, nome: 'Eva Ficticia' });
  const a2 = await ctx.c.op('convite_aceito', { chave: 'EVA-FICTICIA-%c2%ae', nome: 'Eva Ficticia' });
  const pf = await ctx.c.op('ler_perfil', { chave: SIMBOLO_COD });
  const id0 = await ctx.c.op('id_interno', { chave: SIMBOLO });
  conferir(p0.estado === 'pendente' && p1.estado === 'pendente', 'pendente nas duas formas: ' + JSON.stringify([p0, p1]));
  for (const [rot, x] of [['legível', a0], ['codificada', a1], ['maiúsculas', a2]]) conferir(x.estado === 'aceito' && x.aceito === true, `aceitou, chave ${rot}: respondeu ${JSON.stringify(x)}`);
  conferir(!pf.falha && pf.nome === 'Eva Ficticia' && id0.id && id0.id === pf.id_interno, 'perfil pela codificada e identificador pela legível: ' + JSON.stringify([pf.nome, pf.id_interno, id0]));
  return `pendente: «${p0.estado}»/«${p1.estado}»; depois do aceite: legível «${a0.estado}», codificada «${a1.estado}», maiúsculas «${a2.estado}»; perfil pela codificada e identificador interno pela legível iguais (${id0.id})`;
});
async function casosVinte(ctx, n) {
  await preparar(ctx, { elenco: elencoVinte(n) });
  for (const chave of ['carla-modelo', 'davi-teste', 'gabriel-ficticio']) {
    const c = await ctx.c.op('enviar_convite', { chave, nota: null });
    conferir(!c.falha, chave + ': ' + JSON.stringify(c));
  }
  await ctl(ctx.m, 'POST', '/aceitar', { pessoa: 'carla-modelo', hora: isoDias(1) });   // aceitou «ontem»: no topo
  await ctl(ctx.m, 'POST', '/recusar', { pessoa: 'davi-teste', como: 'recusado' });
  // Fabio: convidado à mão há 40 dias; a extensão o viu na lista de enviados (guardou o nome); aceitou há 30 (abaixo
  // das 10 primeiras); Eva (chave com símbolo): convidada à mão, aceitou há 30, a extensão nunca a viu (sem nome guardado)
  await ctl(ctx.m, 'POST', '/pessoas', { nome: 'Fabio Ficticio', id: 'fabio-ficticio', grau: 2, convite_pendente: true, hora_convite: isoDias(40) });
  await ctl(ctx.m, 'POST', '/pessoas', { nome: 'Eva Ficticia', id: SIMBOLO, grau: 2, convite_pendente: true, hora_convite: isoDias(40) });
  // homônimo de Davi, conexão antiga (abaixo das 10 carregadas): a busca pelo nome dele traz este cartão, de outra chave
  await ctl(ctx.m, 'POST', '/pessoas', { nome: 'Davi Teste Homonimo', id: 'davi-teste-homonimo', grau: 1, conectado_em: isoDias(100) });
  const l = await ctx.c.op('ler_convites_pendentes');
  conferir(Array.isArray(l) && l.length === 3, 'convites: ' + JSON.stringify(l).slice(0, 200));
  await ctx.c.js((k) => chrome.storage.local.get('nomes_vistos').then((g) => { const v = g.nomes_vistos || {}; delete v[k]; return chrome.storage.local.set({ nomes_vistos: v }); }), SIMBOLO);
  await ctl(ctx.m, 'POST', '/aceitar', { pessoa: 'fabio-ficticio', hora: isoDias(30) });
  await ctl(ctx.m, 'POST', '/aceitar', { pessoa: SIMBOLO, hora: isoDias(30.5) });
  await ctl(ctx.m, 'POST', '/opcoes', ARMADILHAS);
}
teste('aceite-sem-aba-a-vista', 'vigésima medida, defeito 2: convite_aceito sem aba à vista (enviados, as 10 carregadas, a busca de 1º grau pelo nome); sem nome, falha própria', async (ctx) => {
  await casosVinte(ctx, 15);
  const visitas0 = (await registro(ctx.m, 'visita')).length;
  const c0 = await cliquesNaMentira(ctx.m);
  await ctx.c.js(() => { globalThis.__urls = []; });
  const r = {};
  for (const [k, args] of [['carla-modelo', {}], ['gabriel-ficticio', {}], ['davi-teste', {}], ['fabio-ficticio', {}], [SIMBOLO, {}], [SIMBOLO_COD, { nome: 'Eva Ficticia' }]]) {
    r[k + (args.nome ? '+nome' : '')] = await ctx.c.op('convite_aceito', { chave: k, ...args });
  }
  const visitas = (await registro(ctx.m, 'visita')).length - visitas0;
  const cliques = (await cliquesNaMentira(ctx.m)) - c0;
  const v = await vigia(ctx.c);
  await ctl(ctx.m, 'POST', '/opcoes', SEM_ARMADILHAS);
  conferir(r['fabio-ficticio'].estado === 'aceito' && r['fabio-ficticio'].por === 'busca-primeiro-grau' && r['fabio-ficticio'].nome_fonte === 'guardado pela extensão', 'Fabio (aceitou há 30 dias, abaixo das 10 carregadas): ' + JSON.stringify(r['fabio-ficticio']));
  conferir(r[SIMBOLO].falha === 'sem_nome' && !('estado' in r[SIMBOLO]), 'Eva sem nome para buscar: ' + JSON.stringify(r[SIMBOLO]));
  conferir(r[SIMBOLO_COD + '+nome'].estado === 'aceito' && r[SIMBOLO_COD + '+nome'].nome_fonte === 'argumento', 'Eva com o nome no argumento: ' + JSON.stringify(r[SIMBOLO_COD + '+nome']));
  conferir(r['davi-teste'].estado === 'nenhuma' && r['davi-teste'].por === 'busca-primeiro-grau' && r['davi-teste'].cartoes === 1, 'Davi (recusou; a busca traz o homônimo): ' + JSON.stringify(r['davi-teste']));
  conferir(r['carla-modelo'].estado === 'aceito' && r['carla-modelo'].por === 'conexoes-carregadas', 'Carla (aceitou ontem, no topo): ' + JSON.stringify(r['carla-modelo']));
  conferir(r['gabriel-ficticio'].estado === 'pendente', 'Gabriel (pendente, perfil com as armadilhas): ' + JSON.stringify(r['gabriel-ficticio']));
  conferir(cliques === 0, 'cliques em «Carregar mais»: ' + cliques);
  conferir(visitas === 0 && !v.urls.some((u) => u.startsWith('/in/')), `abriu perfil: ${visitas} visita(s); ${JSON.stringify(v.urls)}`);
  conferir(v.ativacoes_da_aba === 0, 'a aba de trabalho foi mostrada');
  return Object.entries(r).map(([k, x]) => `${k}: «${x.estado || 'falha ' + x.falha}»${x.por ? ' por ' + x.por : ''}`).join('; ') + `; 0 cliques, 0 visitas, aba nunca mostrada`;
});
teste('conexoes-alem-das-carregadas', 'vigésima medida, defeito 2: em aba nunca mostrada, ler_conexoes além das 10 carregadas é falha própria, sem resposta parcial', async (ctx) => {
  await preparar(ctx, { elenco: elencoVinte(25) });
  const q5 = await ctx.c.op('ler_conexoes', { quantidade: 5 });
  const q10 = await ctx.c.op('ler_conexoes', { quantidade: 10 });
  const q12 = await ctx.c.op('ler_conexoes', { quantidade: 12 });
  const tudo = await ctx.c.op('ler_conexoes');
  const v = await vigia(ctx.c);
  conferir(Array.isArray(q5) && q5.length === 5 && Array.isArray(q10) && q10.length === 10, 'até 10: ' + JSON.stringify([q5.length, q10.length]));
  for (const [rot, x] of [['quantidade 12', q12], ['lista inteira', tudo]]) {
    conferir(x.falha === 'conexoes_so_a_vista' && !Array.isArray(x) && !('conexoes' in x) && /à vista/.test(x.motivo), `${rot}: ${JSON.stringify(x).slice(0, 300)}`);
  }
  conferir(v.ativacoes_da_aba === 0, 'a aba de trabalho foi mostrada');
  return `5 e 10: lidas; 12 e a lista inteira (27): falha «${q12.falha}»: «${q12.motivo}»; nada parcial; a aba nunca foi mostrada`;
});
teste('conexoes-com-botao-interrompida', 'décima sétima medida (janela já mostrada): com o botão, leitura que para antes do contador é falha, nunca lista', async (ctx) => {
  await preparar(ctx, { elenco: elencoVinte(35) });
  const res = [];
  for (const opc of [{ carga_conexoes: 'metade' }, { carga_conexoes: 'botao-para' }]) {
    await ctl(ctx.m, 'POST', '/opcoes', { botao_conexoes: 'sempre', carga_conexoes: 'por-botao', falha: null, ...opc });
    const d = await ctx.c.op('ler_conexoes');
    conferir(d.falha === 'nao_carregou' && !Array.isArray(d), JSON.stringify(opc) + ': ' + JSON.stringify(d).slice(0, 300));
    res.push(`${opc.carga_conexoes}: falha ${d.falha} «${d.motivo}»`);
  }
  await ctl(ctx.m, 'POST', '/opcoes', SEM_ARMADILHAS);
  return res.join('; ');
});
teste('aceite-1087-medido', 'pronto: convite_aceito contra 1.087 conexões, sem clique e sem aba à vista', async (ctx) => {
  const e = elencoTopo();
  e.lotes = [{ prefixo: 'Contato de teste', de: 1, ate: 1000, grau: 1, titulo: 'Cargo fictício', conectado_em: isoDias(2), passo_horas: 12 },
    { prefixo: 'Contato de teste', de: 1001, ate: 1084, grau: 1, titulo: 'Cargo fictício', conectado_em: isoDias(2 + 500), passo_horas: 12 }];
  await preparar(ctx, { elenco: e });
  for (const chave of ['carla-modelo', 'davi-teste', 'gabriel-ficticio']) {
    const c = await ctx.c.op('enviar_convite', { chave, nota: null });
    conferir(!c.falha, chave + ': ' + JSON.stringify(c));
  }
  await ctl(ctx.m, 'POST', '/aceitar', { pessoa: 'carla-modelo', hora: isoDias(1) });
  await ctl(ctx.m, 'POST', '/recusar', { pessoa: 'davi-teste', como: 'recusado' });
  await ctl(ctx.m, 'POST', '/pessoas', { nome: 'Fabio Ficticio', id: 'fabio-ficticio', grau: 2, convite_pendente: true, hora_convite: isoDias(400) });
  await ctl(ctx.m, 'POST', '/aceitar', { pessoa: 'fabio-ficticio', hora: isoDias(300) });
  const total = (await ctl(ctx.m, 'GET', '/estado')).pessoas.filter((p) => p.grau === 1).length;
  const out = [];
  const medir = async (rot, chave, args = {}) => {
    const c0 = await cliquesNaMentira(ctx.m); const t0 = Date.now();
    const r = await ctx.c.op('convite_aceito', { chave, ...args });
    const s = (Date.now() - t0) / 1000; const k = (await cliquesNaMentira(ctx.m)) - c0;
    out.push(`${rot}: «${r.estado || r.falha}» por ${r.por || '-'}, ${k} cliques, ${s.toFixed(1)} s`);
    return { ...r, k };
  };
  const a = await medir('aceitou ontem', 'carla-modelo');
  const p = await medir('segue pendente', 'gabriel-ficticio');
  const n = await medir('recusou', 'davi-teste');
  const f = await medir('aceitou há 300 dias (abaixo de 800 conexões)', 'fabio-ficticio', { nome: 'Fabio Ficticio' });
  conferir(total === 1088, 'conexões: ' + total);
  conferir(a.estado === 'aceito' && p.estado === 'pendente' && n.estado === 'nenhuma' && f.estado === 'aceito', out.join('; '));
  conferir([a, p, n, f].every((x) => x.k === 0), 'cliques: ' + out.join('; '));
  return `${total} conexões: ` + out.join('; ');
});
// ---------------------------------------------------------------- décima oitava e décima nona medidas (0.11.0): o anexo
const PDF = Buffer.from('%PDF-1.4 anexo de teste ficticio\n' + 'x'.repeat(740) + '\n%%EOF\n');
const PNG = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000', 'hex');
const ANEXO_PDF = { nome: 'anexo-de-teste-pode-ignorar.pdf', tipo: 'application/pdf', base64: PDF.toString('base64') };
const ANEXO_PNG = { nome: 'imagem-de-teste.png', tipo: 'image/png', base64: PNG.toString('base64') };
async function conversaDaAna(ctx) {
  await ctx.c.op('ler_perfil', { chave: 'ana-ficticia' });   // o identificador interno dela, para conferir o dono
  return conversaDe(ctx.m, 'ana-ficticia');
}
async function abaDaConversa(ctx, id) {
  const alvos = ctx.c.b.targets().filter((t) => t.type() === 'page' && t.url().startsWith(ctx.m.telas + `/messaging/thread/${id}/`));
  conferir(alvos.length >= 1, 'aba da conversa: ' + alvos.length);
  return alvos[alvos.length - 1].page();
}
const previasNaCaixa = (pg) => pg.evaluate(() => Array.from(document.querySelectorAll('main form figure')).map((f) => (f.querySelector('h3') || {}).textContent || ''));
teste('anexo-forma-medida', 'décima oitava medida reproduzida: dois campos sem rótulo, prévia com nome e tamanho, campo vazio depois de aceito, «Enviar» ligado só com anexo, tirar desliga', async (ctx) => {
  await preparar(ctx);
  const c = await conversaDe(ctx.m, 'ana-ficticia');
  const arq = path.join(os.tmpdir(), 'anexo-de-teste-pode-ignorar.pdf');
  fs.writeFileSync(arq, PDF);
  const pg = await ctx.c.b.newPage();
  try {
    await pg.goto(`${ctx.m.telas}/messaging/thread/${c.id}/`);
    await espera(800);
    const campos = await pg.$$('main form input[type="file"]');
    const attrs = await pg.evaluate(() => Array.from(document.querySelectorAll('main form input[type="file"]')).map((i) => [i.getAttribute('accept'), i.getAttribute('aria-label')]));
    conferir(campos.length === 2 && attrs[0][0] === 'image/*' && attrs[1][0].includes('.pdf') && attrs.every((x) => x[1] === null), 'campos: ' + JSON.stringify(attrs));
    await campos[0].uploadFile(arq);   // o campo só de imagem não aceita o PDF (suposto: nada aparece)
    await espera(1200);
    conferir((await previasNaCaixa(pg)).length === 0, 'prévia no campo só de imagem');
    await campos[1].uploadFile(arq);
    const ok = await pg.waitForFunction(() => document.querySelector('main form figure h3'), { timeout: 4000 }).then(() => true, () => false);
    const estado = await pg.evaluate(() => ({ previas: Array.from(document.querySelectorAll('main form figure')).map((f) => f.textContent.replace(/\s+/g, ' ').trim()),
      vazios: Array.from(document.querySelectorAll('main form input[type="file"]')).map((i) => i.files.length), enviar: document.querySelector('main form button[type="submit"]').disabled }));
    await espera(400);
    const ligado = await pg.evaluate(() => !document.querySelector('main form button[type="submit"]').disabled);
    await pg.click('main form figure button');
    await espera(500);
    const depois = await pg.evaluate(() => ({ previas: document.querySelectorAll('main form figure').length, desligado: document.querySelector('main form button[type="submit"]').disabled }));
    conferir(ok && estado.previas.length === 1 && /anexo-de-teste-pode-ignorar\.pdf/.test(estado.previas[0]) && new RegExp(`${PDF.length} b`).test(estado.previas[0]) && /Anexo/.test(estado.previas[0]), 'prévia: ' + JSON.stringify(estado));
    conferir(estado.vazios.every((n) => n === 0), 'o campo não ficou vazio: ' + JSON.stringify(estado.vazios));
    conferir(ligado, '«Enviar» desligado com o anexo posto e a caixa vazia');
    conferir(depois.previas === 0 && depois.desligado, 'tirar a prévia: ' + JSON.stringify(depois));
    conferir((await registro(ctx.m, 'mensagem')).length === 0, 'saiu mensagem');
    return `2 campos sem rótulo (image/* e a lista); prévia «${estado.previas[0]}»; campo vazio; «Enviar» ligado só com anexo; tirar: sem prévia e «Enviar» desligado; nada saiu`;
  } finally { await pg.close(); fs.rmSync(arq, { force: true }); }
});
teste('anexo-so-arquivo', 'décima oitava e décima nona medidas, defeito 3: anexo pelo campo que o aceita, enviado só com o nome do arquivo na mensagem nova, lido pela forma medida', async (ctx) => {
  await preparar(ctx);
  const c = await conversaDaAna(ctx);
  const r = await ctx.c.op('enviar_mensagem', { destino: { conversa: c.id, pessoa: 'ana-ficticia' }, texto: '', anexo: ANEXO_PDF });
  conferir(!r.falha && r.urn, 'só com o PDF: ' + JSON.stringify(r));
  const r2 = await ctx.c.op('enviar_mensagem', { destino: { conversa: c.id, pessoa: 'ana-ficticia' }, texto: 'Segue a imagem fictícia.', anexo: ANEXO_PNG });
  conferir(!r2.falha && r2.urn, 'texto e imagem: ' + JSON.stringify(r2));
  const reg = await registro(ctx.m, 'mensagem');
  conferir(reg.length === 2 && reg[0].texto === '' && reg[0].anexo.nome === ANEXO_PDF.nome && reg[0].anexo.sha256 === sha(PDF) && reg[1].anexo.nome === ANEXO_PNG.nome, 'registro: ' + JSON.stringify(reg.map((x) => [x.texto, x.anexo && x.anexo.nome])));
  const pg = await abaDaConversa(ctx, c.id);
  conferir((await previasNaCaixa(pg)).length === 0, 'prévia ficou na caixa depois do envio');
  const a = await ctx.c.op('abrir_conversa', { conversa: c.id, pessoa: 'ana-ficticia' });
  const m1 = a.mensagens.find((x) => x.urn === r.urn); const m2 = a.mensagens.find((x) => x.urn === r2.urn);
  conferir(m1 && m1.anexo === ANEXO_PDF.nome && m1.texto === '', 'lida a mensagem só com anexo: ' + JSON.stringify(m1));
  // 0.17.5 (medida de 24/11/2026): a imagem enviada aparece sem nome na página; lida como imagem, sem nome inventado
  conferir(m2 && m2.anexo === null && m2.imagem === true && m2.texto === 'Segue a imagem fictícia.', 'lida a mensagem com texto e imagem: ' + JSON.stringify(m2));
  conferir(m1.imagem === false, 'o PDF lido como imagem: ' + JSON.stringify(m1));
  return `só com o PDF: recibo ${r.urn}; texto e imagem: recibo ${r2.urn}; lidas com o anexo «${m1.anexo}» (texto vazio) e a imagem sem nome (anexo ${m2.anexo}, imagem ${m2.imagem}); nenhuma prévia na caixa`;
});
teste('anexo-recusa-tira-previa', 'décima oitava medida, defeito 3: envio recusado depois de o anexo ter sido posto tira a prévia da caixa (iria junto na mensagem seguinte)', async (ctx) => {
  await preparar(ctx);
  const c = await conversaDaAna(ctx);
  await ctl(ctx.m, 'POST', '/opcoes', { falha: 'caixa-altera-texto' });
  const r = await ctx.c.op('enviar_mensagem', { destino: { conversa: c.id, pessoa: 'ana-ficticia' }, texto: 'Texto fictício que a página altera.', anexo: ANEXO_PNG });
  const pg = await abaDaConversa(ctx, c.id);
  await espera(1500);   // a prévia leva um instante para aparecer (18ª medida: «em até 4 s»)
  const presas = await previasNaCaixa(pg);
  await ctl(ctx.m, 'POST', '/opcoes', { falha: null });
  await ctx.c.op('ler_lista_conversas');   // a página da conversa de novo, sem o defeito (a extensão não recarrega a que já está aberta)
  conferir(r.falha === 'recusa' && !r.urn, 'recusa: ' + JSON.stringify(r));
  conferir(presas.length === 0, 'a prévia ficou presa na caixa: ' + JSON.stringify(presas));
  const depois = await ctx.c.op('enviar_mensagem', { destino: { conversa: c.id, pessoa: 'ana-ficticia' }, texto: 'Mensagem fictícia seguinte, sem anexo.' });
  const reg = await registro(ctx.m, 'mensagem');
  conferir(!depois.falha && reg.length === 1 && !reg[0].anexo, 'a mensagem seguinte: ' + JSON.stringify(depois) + ' ' + JSON.stringify(reg.map((x) => [x.texto, x.anexo && x.anexo.nome])));
  // um anexo posto à mão na caixa (de outro envio) iria junto: a extensão não manda
  const pg2 = await abaDaConversa(ctx, c.id);
  const arq = path.join(os.tmpdir(), 'preso-de-teste.pdf'); fs.writeFileSync(arq, PDF);
  try { const cs = await pg2.$$('main form input[type="file"]'); await cs[1].uploadFile(arq); await pg2.waitForFunction(() => document.querySelector('main form figure'), { timeout: 8000, polling: 200 }); } finally { fs.rmSync(arq, { force: true }); }
  const preso = await ctx.c.op('enviar_mensagem', { destino: { conversa: c.id, pessoa: 'ana-ficticia' }, texto: 'Não deve sair com o anexo preso.' });
  const reg2 = await registro(ctx.m, 'mensagem');
  conferir(preso.falha === 'recusa' && /já tem anexo posto/.test(preso.motivo) && reg2.length === 1, 'com um anexo preso na caixa: ' + JSON.stringify(preso) + ' ' + reg2.length);
  return `recusa «${r.motivo}»; prévia tirada da caixa; a mensagem seguinte saiu sem anexo; com um anexo preso na caixa: recusa «${preso.motivo}»`;
});
teste('anexo-sem-nome-na-mensagem', 'décima nona medida: «enviado» só com o nome do arquivo na mensagem nova', async (ctx) => {
  await preparar(ctx);
  const c = await conversaDaAna(ctx);
  await ctl(ctx.m, 'POST', '/opcoes', { falha: 'anexo-some-no-envio' });
  const r = await ctx.c.op('enviar_mensagem', { destino: { conversa: c.id, pessoa: 'ana-ficticia' }, texto: 'Texto fictício com anexo.', anexo: ANEXO_PDF });
  await ctl(ctx.m, 'POST', '/opcoes', { falha: null });
  conferir(r.falha && !r.urn && /anexo/.test(r.motivo || ''), 'a página mandou sem o anexo e a extensão respondeu: ' + JSON.stringify(r));
  return `a mensagem saiu sem o anexo; a extensão: falha «${r.falha}» «${r.motivo}», sem recibo`;
});
// medida de 24/11/2026 (D117; décimo oitavo acréscimo (bo) e (bp)): a mensagem com parágrafos chegou ao LinkedIn e foi
// registrada como falha, «sem confirmação de envio na página», porque o corpo se lia por `textContent` e o `<br>` entre
// as linhas some, colando as palavras («sistema.Ana,»). A mentira mostra o corpo com quebra na forma medida (TELAS.md 6n).
const PARAGRAFOS = 'Teste fictício do sistema.\n\nAna,\n\nO convite foi enviado para o e-mail ana@exemplo.test.\n\nPode aceitar o convite, por favor.';
const PARAGRAFOS_VISTO = 'Teste fictício do sistema. Ana, O convite foi enviado para o e-mail ana@exemplo.test. Pode aceitar o convite, por favor.';
const DELA = 'Oi!\nPode ser na semana que vem.\n\nMARCADOR-ANA';
const DELA_VISTO = 'Oi! Pode ser na semana que vem. MARCADOR-ANA';
const colada = (t) => /[.,!?][A-Za-zÀ-ÿ]/.test(String(t || '').replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, 'EMAIL'));
const corpoNaPagina = (pg, quem) => pg.evaluate((q) => {
  const ms = Array.from(document.querySelectorAll('[data-event-urn]'));
  const m = q === 'ultima' ? ms[ms.length - 1] : ms.find((x) => x.classList.contains('msg-s-event-listitem--other'));
  const p = m && m.querySelector('.msg-s-event-listitem__body');
  return p ? { html: p.innerHTML, textContent: p.textContent } : null;
}, quem);
teste('mensagem-com-paragrafos', 'medida de 24/11/2026 (D117, décimo oitavo acréscimo (bo)): o corpo de uma mensagem com parágrafos lido como texto visto (o `<br>` conta como espaço), na conferência depois do clique, na leitura da conversa e na última mensagem; na página da conversa, na mensagem nova e na bolha', async (ctx) => {
  const e = elencoPadrao();
  // a mensagem dela, com parágrafos, vem antes da minha de uma linha: o envio é o primeiro ato e cai só pela conferência
  // depois do clique (com a dela por última, a conversa nem assentaria no código de antes, que lê a última colada)
  e.conversas = [
    { pessoa: 'ana-ficticia', de: 'ana-ficticia', texto: DELA, nao_lida: false },
    { pessoa: 'ana-ficticia', de: 'eu', texto: 'Olá, Ana. Obrigado pelo retorno.', nao_lida: false },
  ];
  await preparar(ctx, { elenco: e, conversas: false });
  const c = await conversaDaAna(ctx);
  // o envio na página da conversa: quatro parágrafos com linha em branco entre eles
  const r = await ctx.c.op('enviar_mensagem', { destino: { conversa: c.id, pessoa: 'ana-ficticia' }, texto: PARAGRAFOS });
  conferir(!r.falha && r.urn, 'envio de quatro parágrafos na conversa: ' + JSON.stringify(r));
  const pg = await abaDaConversa(ctx, c.id);
  const enviadaNaPagina = await corpoNaPagina(pg, 'ultima');
  conferir(enviadaNaPagina && /<br><br>/.test(enviadaNaPagina.html) && /sistema\.Ana,/.test(enviadaNaPagina.textContent.replace(/<!---->/g, '')), 'a mentira não mostrou a forma medida na mensagem enviada: ' + JSON.stringify(enviadaNaPagina));
  const a = await ctx.c.op('abrir_conversa', { conversa: c.id, pessoa: 'ana-ficticia' });
  conferir(!a.falha && a.mensagens, 'ler a conversa depois do envio: ' + JSON.stringify(a).slice(0, 400));
  const minha = a.mensagens.find((x) => x.urn === r.urn);
  conferir(minha && minha.texto === PARAGRAFOS_VISTO && !colada(minha.texto), 'a mensagem enviada, lida: ' + JSON.stringify(minha));
  const dela2 = a.mensagens.find((x) => x.do_contato);
  conferir(dela2 && dela2.texto === DELA_VISTO, 'a mensagem da outra pessoa, relida: ' + JSON.stringify(dela2));
  const pg2 = await abaDaConversa(ctx, c.id);
  const delaNaPagina = await corpoNaPagina(pg2, 'dela');
  // a mensagem de uma linha só continua como antes (o texto, sem comentário nem quebra)
  const umaLinha = await pg2.evaluate(() => { const m = document.querySelector('[data-event-urn]:not(.msg-s-event-listitem--other) .msg-s-event-listitem__body'); return m ? m.innerHTML : null; });
  conferir(umaLinha === 'Olá, Ana. Obrigado pelo retorno.', 'a mensagem de uma linha mudou: ' + JSON.stringify(umaLinha));
  // a primeira mensagem pela página «mensagem nova» (o corpo desenhado pelo roteiro da página)
  const rn = await ctx.c.op('enviar_mensagem', { destino: { pessoa: 'bruno-exemplo' }, texto: PARAGRAFOS.replace('Ana,', 'Bruno,') });
  conferir(!rn.falha && rn.urn, 'envio de quatro parágrafos pela mensagem nova: ' + JSON.stringify(rn));
  // a bolha do perfil
  await preparar(ctx, { primeira: 'bolha' });
  await perfilMostrado(ctx, 'bruno-exemplo');
  const rb = await ctx.c.op('enviar_mensagem', { destino: { pessoa: 'bruno-exemplo' }, texto: PARAGRAFOS.replace('Ana,', 'Bruno,') });
  conferir(!rb.falha && rb.urn, 'envio de quatro parágrafos pela bolha: ' + JSON.stringify(rb));
  const reg = await registro(ctx.m, 'mensagem');
  conferir(reg.length === 1 && reg[0].urn === rb.urn, 'registro da bolha: ' + JSON.stringify(reg));
  return `conversa: recibo ${r.urn}; lida «${minha.texto}»; a dela «${dela2.texto}»; mensagem nova: recibo ${rn.urn}; bolha: recibo ${rb.urn}; `
    + `na página, a enviada ${JSON.stringify(enviadaNaPagina.html)}; a dela ${JSON.stringify(delaNaPagina && delaNaPagina.html)}; a de uma linha ${JSON.stringify(umaLinha)}`;
});
// medida de 24/11/2026 (D123 e D124; vigésimo segundo acréscimo (cb), (cc) e (ce)): no teste real, a mensagem com texto e
// imagem saiu e a 0.17.4 a deu por falha («sem confirmação de envio na página … ou sem o anexo «<nome>» na mensagem nova»),
// porque procurava o nome do arquivo na mensagem nova e a imagem enviada aparece sem nome: um `img` de classe
// `msg-s-event-listitem__image` dentro de um botão com a frase da pré-visualização; e a lista mostra o trecho «Você enviou um
// anexo», que nunca é o começo do corpo, e a leitura da conversa não assentava (TELAS.md 6p).
const FRASE_DA_IMAGEM = 'Clique ou pressione Enter para exibir na pré-visualização da imagem';
const ultimaNaPagina = (pg) => pg.evaluate((frase) => {
  const ms = Array.from(document.querySelectorAll('[data-event-urn]'));
  const m = ms[ms.length - 1];
  if (!m) return null;
  const b = Array.from(m.querySelectorAll('button')).find((x) => x.textContent.replace(/\s+/g, ' ').trim() === frase);
  return { urn: m.getAttribute('data-event-urn'), img: !!(b && b.querySelector('img.msg-s-event-listitem__image')),
    baixar: /Baixar/.test(m.textContent), nome: !!m.querySelector('.ui-attachment__filename') };
}, FRASE_DA_IMAGEM);
const postarNaMentira = async (m, corpo) => {
  const r = await fetch(m.telas + '/_acoes/mensagem', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) });
  const j = await r.json();
  if (r.status !== 200) throw new Error('mensagem na mentira: ' + r.status + ' ' + JSON.stringify(j));
  return j;
};
teste('anexo-imagem-envio', 'medida de 24/11/2026 (D123; vigésimo segundo acréscimo (cb)): a mensagem com imagem confirmada pela imagem na mensagem nova (na conversa e na mensagem nova, com e sem texto); o texto que chega sem a imagem continua recusa, com a prévia tirada; o arquivo que não é imagem continua pelo nome', async (ctx) => {
  await preparar(ctx);
  const c = await conversaDaAna(ctx);
  const ana = { conversa: c.id, pessoa: 'ana-ficticia' };
  // o texto chega sem a imagem (a página manda só o texto): recusa, sem recibo, e a prévia não fica na caixa
  await ctl(ctx.m, 'POST', '/opcoes', { falha: 'anexo-some-no-envio' });
  const rs = await ctx.c.op('enviar_mensagem', { destino: ana, texto: 'Texto fictício que chega sem a imagem.', anexo: ANEXO_PNG });
  await ctl(ctx.m, 'POST', '/opcoes', { falha: null });
  const presas = await previasNaCaixa(await abaDaConversa(ctx, c.id));
  conferir(rs.falha === 'recusa' && !rs.urn && /a prévia do anexo foi tirada da caixa/.test(rs.motivo || '') && presas.length === 0,
    'o texto que chega sem a imagem: ' + JSON.stringify(rs) + ' prévias ' + JSON.stringify(presas));
  await ctx.c.op('ler_lista_conversas');   // a página da conversa de novo, sem o defeito
  // o controle: texto e PDF, confirmado pelo nome, como antes
  const rp = await ctx.c.op('enviar_mensagem', { destino: ana, texto: 'Segue o arquivo fictício.', anexo: ANEXO_PDF });
  conferir(!rp.falha && rp.urn, 'o controle, texto e PDF: ' + JSON.stringify(rp));
  // texto e imagem na página da conversa: confirmado pela imagem na mensagem nova
  const ri = await ctx.c.op('enviar_mensagem', { destino: ana, texto: 'Segue a imagem fictícia.', anexo: ANEXO_PNG });
  conferir(!ri.falha && ri.urn, 'texto e imagem na conversa: ' + JSON.stringify(ri));
  const ult = await ultimaNaPagina(await abaDaConversa(ctx, c.id));
  conferir(ult && ult.urn === ri.urn && ult.img && !ult.baixar && !ult.nome, 'a mensagem com imagem na página não está na forma medida: ' + JSON.stringify(ult));
  // só a imagem, sem texto, na página «mensagem nova» (a primeira mensagem a Bruno)
  const rb = await ctx.c.op('enviar_mensagem', { destino: { pessoa: 'bruno-exemplo' }, texto: '', anexo: ANEXO_PNG });
  conferir(!rb.falha && rb.urn, 'só a imagem, pela mensagem nova: ' + JSON.stringify(rb));
  const reg = await registro(ctx.m, 'mensagem');
  const vistos = reg.map((x) => [x.texto, x.anexo ? x.anexo.nome : null]);
  conferir(reg.length === 4 && !reg[0].anexo && reg[1].anexo.nome === ANEXO_PDF.nome && reg[2].anexo.nome === ANEXO_PNG.nome && reg[2].anexo.sha256 === sha(PNG)
    && reg[3].texto === '' && reg[3].anexo.nome === ANEXO_PNG.nome, 'registro: ' + JSON.stringify(vistos));
  return `o texto sem a imagem: recusa «${rs.motivo}»; o controle PDF: recibo ${rp.urn}; texto e imagem: recibo ${ri.urn} (na página: a imagem no botão, sem «Baixar» nem nome); só a imagem pela mensagem nova: recibo ${rb.urn}`;
});
teste('anexo-imagem-leitura', 'medida de 24/11/2026 (D124; vigésimo segundo acréscimo (cc)): a conversa cujo trecho na lista é «Você enviou um anexo» lida depois de assentar, com a mensagem com imagem lida com o texto, sem nome de arquivo inventado e marcada como imagem; com e sem texto; a conversa sem anexo lida igual', async (ctx) => {
  const e = elencoPadrao();
  e.conversas = [
    { pessoa: 'ana-ficticia', de: 'ana-ficticia', texto: 'Oi! Pode mandar o material? MARCADOR-ANA', nao_lida: false },
    { pessoa: 'ana-ficticia', de: 'eu', texto: 'Claro, Ana.', nao_lida: false },
  ];
  await preparar(ctx, { elenco: e, conversas: false });
  const c = await conversaDaAna(ctx);
  const png = { nome: ANEXO_PNG.nome, tipo: ANEXO_PNG.tipo, conteudo_base64: ANEXO_PNG.base64 };
  const abrir = async () => {
    const l = await ctx.c.op('ler_lista_conversas');
    conferir(Array.isArray(l), 'lista: ' + JSON.stringify(l));
    const it = l.find((x) => x.nome === 'Ana Fictícia');
    return { it, a: await ctx.c.op('abrir_conversa', { conversa: it.conversa, pessoa: 'ana-ficticia' }) };
  };
  // texto e imagem, a última, com as mensagens chegando aos poucos (2 s entre uma e a próxima): a leitura espera a última
  const mi = await postarNaMentira(ctx.m, { conversa: c.id, texto: 'Segue a imagem fictícia.', anexo: png });
  await ctl(ctx.m, 'POST', '/opcoes', { atraso_mensagens_ms: 2000 });
  const x1 = await abrir();
  await ctl(ctx.m, 'POST', '/opcoes', { atraso_mensagens_ms: 250 });
  conferir(x1.it.trecho === 'Você enviou um anexo', 'o trecho da lista: ' + JSON.stringify(x1.it));
  conferir(!x1.a.falha && x1.a.mensagens, 'ler a conversa cujo trecho é o aviso de anexo: ' + JSON.stringify(x1.a).slice(0, 400));
  const ms = x1.a.mensagens;
  const u = ms[ms.length - 1];
  conferir(ms.length === 3 && u.urn === mi.urn && u.texto === 'Segue a imagem fictícia.' && u.anexo === null && u.imagem === true && !u.do_contato,
    `lidas ${ms.length} de 3; a última: ` + JSON.stringify(u));
  conferir(ms.slice(0, 2).every((x) => x.imagem === false && x.anexo === null), 'as de texto: ' + JSON.stringify(ms.slice(0, 2)));
  // só a imagem, sem texto
  const ms2 = await postarNaMentira(ctx.m, { conversa: c.id, texto: '', anexo: png });
  const x2 = await abrir();
  const u2 = x2.a.mensagens && x2.a.mensagens[x2.a.mensagens.length - 1];
  conferir(x2.it.trecho === 'Você enviou um anexo' && !x2.a.falha && u2 && u2.urn === ms2.urn && u2.texto === '' && u2.anexo === null && u2.imagem === true,
    'só a imagem: ' + JSON.stringify(x2.it) + ' ' + JSON.stringify(x2.a).slice(0, 400));
  // o controle: a última sem anexo, lida igual
  const mt = await postarNaMentira(ctx.m, { conversa: c.id, texto: 'Mensagem fictícia sem anexo.' });
  const x3 = await abrir();
  const u3 = x3.a.mensagens && x3.a.mensagens[x3.a.mensagens.length - 1];
  conferir(x3.it.trecho === 'Você: Mensagem fictícia sem anexo.' && !x3.a.falha && x3.a.mensagens.length === 5 && u3.urn === mt.urn && u3.texto === 'Mensagem fictícia sem anexo.' && u3.anexo === null && u3.imagem === false,
    'o controle sem anexo: ' + JSON.stringify(x3.a).slice(0, 400));
  return `trecho «${x1.it.trecho}»: lidas 3 de 3 com a última «${u.texto}», anexo ${u.anexo}, imagem ${u.imagem}; só a imagem: texto vazio, anexo ${u2.anexo}, imagem ${u2.imagem}; o controle sem anexo: 5 lidas, a última «${u3.texto}»`;
});
// ---------------------------------------------------------------- Sales Navigator (décima a décima segunda medidas)
function elencoSales() {
  const e = elencoPadrao();
  for (let n = 1; n <= 29; n++) e.pessoas.push({ nome: `Lead Ficticio ${String(n).padStart(2, '0')}`, id: `lead-ficticio-${String(n).padStart(2, '0')}`, grau: n % 3 ? 2 : 3, titulo: 'Diretora fictícia grupo ensaio na Empresa Modelo', local: 'Cidade Fictícia, Brasil' });
  return e;
}
const BUSCA_SALES = '/sales/search/people?query=(keywords%3Agrupo%20ensaio)';
teste('sales-busca-a-vista', 'décima e décima primeira medidas: a busca do Sales Navigator inteira, rolando item a item, com a página à vista; página seguinte só quando pedida', async (ctx) => {
  await preparar(ctx, { elenco: elencoSales(), conversas: false });
  await ctx.c.pessoa.goto(ctx.m.telas + BUSCA_SALES);
  await ctx.c.pessoa.bringToFront();
  const vazios0 = await ctx.c.pessoa.evaluate(() => Array.from(document.querySelectorAll('ol.artdeco-list > li')).filter((li) => !li.querySelector('a[href*="/sales/lead/"]')).length);
  const t0 = Date.now();
  const r = await ctx.c.op('ler_busca_sales');
  const s = (Date.now() - t0) / 1000;
  conferir(!r.falha, JSON.stringify(r).slice(0, 400));
  conferir(r.total === 32 && r.pagina === 1 && r.paginas === 2 && r.itens.length === 25, `total ${r.total}, página ${r.pagina} de ${r.paginas}, ${r.itens.length} itens`);
  const x = r.itens.find((i) => i.nome === 'Lead Ficticio 05');
  conferir(x && x.cargo === 'Diretora fictícia grupo ensaio na Empresa Modelo' && x.empresa === 'Empresa Modelo' && x.local === 'Cidade Fictícia, Brasil' && x.grau === 2
    && /^ACw[A-Za-z0-9]{36}$/.test(x.lead) && /\/sales\/lead\/ACw[A-Za-z0-9]+,NAME_SEARCH,[A-Z]{4}$/.test(x.lead_url), 'item 5: ' + JSON.stringify(x));
  conferir(r.itens.every((i) => i.nome && i.cargo && i.lead), 'item sem campo: ' + JSON.stringify(r.itens.filter((i) => !i.nome || !i.cargo || !i.lead)));
  const url1 = ctx.c.pessoa.url();
  const r2 = await ctx.c.op('ler_busca_sales', { pagina: 2 });
  conferir(!r2.falha && r2.pagina === 2 && r2.itens.length === 7, 'página 2: ' + JSON.stringify(r2).slice(0, 300));
  conferir(new URL(ctx.c.pessoa.url()).searchParams.get('page') === '2' && !new URL(url1).searchParams.get('page'), 'a página 2 só quando pedida: ' + url1 + ' → ' + ctx.c.pessoa.url());
  const reg = (await registro(ctx.m)).filter((y) => ['visita', 'convite', 'mensagem', 'sales-salvar', 'sales-conectar'].includes(y.tipo));
  conferir(!reg.length, 'registro: ' + JSON.stringify(reg));
  return `${vazios0} de 25 itens vazios ao abrir; 25 de 25 lidos em ${s.toFixed(1)} s (total ${r.total}, «${r.total_texto}»); página 2: ${r2.itens.length} itens, pedida; nada salvo, nenhuma visita`;
});
teste('sales-busca-escondida', 'décima primeira medida: com a página escondida os itens não se preenchem e a busca nunca sai pela metade', async (ctx) => {
  await preparar(ctx, { elenco: elencoSales(), conversas: false });
  await ctx.c.pessoa.goto(ctx.m.telas + '/feed/');
  const aba = await ctx.c.js((u) => chrome.tabs.create({ url: u, active: false }).then((t) => t.id), ctx.m.telas + BUSCA_SALES);
  await espera(1500);
  const r = await ctx.c.op('ler_busca_sales');
  await ctx.c.js((id) => chrome.tabs.remove(id), aba);
  conferir(r.falha === 'busca_sales_escondida' && /só se preenche com a aba à vista/.test(r.motivo) && !('itens' in r && Array.isArray(r.itens)), JSON.stringify(r).slice(0, 400));
  await ctl(ctx.m, 'POST', '/opcoes', { sales_boas_vindas_feitas: false });
  await ctx.c.pessoa.goto(ctx.m.telas + BUSCA_SALES);
  const b = await ctx.c.op('ler_busca_sales');
  await ctl(ctx.m, 'POST', '/opcoes', { sales_boas_vindas_feitas: true });
  conferir(b.falha === 'recusa' && /boas-vindas/.test(b.motivo), 'boas-vindas: ' + JSON.stringify(b));
  return `aba escondida: falha ${r.falha} «${r.motivo}»; boas-vindas: «${b.motivo}»`;
});
teste('perfil-comum-do-lead', 'décima segunda medida: do lead ao endereço comum pelo menu de ações, sem salvar, sem convidar, sem escrever', async (ctx) => {
  await preparar(ctx, { elenco: elencoSales(), conversas: false });
  const { lead } = await ctl(ctx.m, 'GET', '/lead?pessoa=lead-ficticio-03');
  const r = await ctx.c.op('perfil_comum_do_lead', { lead: ctx.m.telas + lead });
  conferir(!r.falha && r.chave === 'lead-ficticio-03' && r.perfil_url === ctx.m.telas + '/in/lead-ficticio-03/' && r.nome === 'Lead Ficticio 03' && lead.includes(r.lead), JSON.stringify(r));
  const ruim = await ctx.c.op('perfil_comum_do_lead', { lead: '/in/lead-ficticio-03/' });
  conferir(ruim.falha === 'recusa', 'endereço que não é de lead: ' + JSON.stringify(ruim));
  const reg = await registro(ctx.m);
  const vis = reg.filter((y) => y.tipo === 'visita');
  conferir(vis.length === 1 && vis[0].via === 'sales-lead', 'visitas: ' + JSON.stringify(vis));
  conferir(!reg.some((y) => ['convite', 'mensagem', 'sales-salvar', 'sales-conectar'].includes(y.tipo)), 'escreveu: ' + JSON.stringify(reg));
  return `lead → ${new URL(r.perfil_url).pathname} (${r.nome}); 1 visita (a página do lead); nada salvo, nenhum convite`;
});
// A extensão parava de responder depois que o Mac dormia (décima sexta medida; causa não medida). Uma aba
// congelada pelo Chrome (o que ele faz com abas em segundo plano) não responde ao roteiro de fundo: sem prazo, a
// operação ficava pendurada e as seguintes esperavam atrás dela.
// ---------------------------------------------------------------- vigésima terceira a vigésima quinta medidas (0.12.0)
const comConvites = () => {
  const e = elencoPadrao();
  e.pessoas.push({ nome: 'Eva Ficticia', id: 'eva-ficticia', grau: 2, titulo: 'Consultora fictícia', convite_pendente: true },
    { nome: 'Gabriel Ficticio', id: 'gabriel-ficticio', grau: 2, titulo: 'Analista fictício', convite_pendente: true });
  return e;
};
const conviteDe = async (m, pid) => (await ctl(m, 'GET', '/estado')).convites.filter((x) => x.pessoa === pid).pop();

teste('retirar-modal-medido', 'vigésima terceira medida reproduzida no navegador: o link abre o dialog do documento sem navegar, com a caixa medida; «Cancelar» fecha e nada muda', async (ctx) => {
  await preparar(ctx, { elenco: comConvites() });
  const pg = ctx.c.pessoa;
  await pg.goto(ctx.m.telas + '/mynetwork/invitation-manager/sent/');
  const antes = pg.url();
  await pg.evaluate(() => Array.from(document.querySelectorAll('a')).find((a) => a.getAttribute('aria-label') === 'Retirar convite enviado a Eva Ficticia').click());
  await espera(300);
  const v = await pg.evaluate(() => {
    const d = Array.from(document.querySelectorAll('dialog')).find((x) => x.open);
    if (!d) return null;
    const cs = getComputedStyle(d); const fundo = getComputedStyle(d, '::backdrop');
    const h = d.querySelector('header'); const t = d.querySelector('h2');
    const bs = Array.from(d.querySelectorAll('button')).map((b) => [b.textContent.trim(), getComputedStyle(b).backgroundColor, getComputedStyle(b).height, getComputedStyle(b).borderRadius]);
    return { naRaiz: !!d.getRootNode().host, fundo: fundo.backgroundColor, cor: cs.backgroundColor, raio: cs.borderTopLeftRadius, largura: cs.width, borda: cs.borderTopWidth,
      cabeca: [getComputedStyle(h).height, getComputedStyle(h).padding], titulo: [t.textContent, getComputedStyle(t).fontSize, getComputedStyle(t).lineHeight, getComputedStyle(t).fontWeight],
      texto: d.querySelector('p').textContent, botoes: bs };
  });
  conferir(v && !v.naRaiz, 'o modal no documento: ' + JSON.stringify(v));
  conferir(v.fundo === 'rgba(0, 0, 0, 0.75)' && v.cor === 'rgb(255, 255, 255)' && v.raio === '8px' && v.largura === '320px' && v.borda === '0px', 'caixa: ' + JSON.stringify(v));
  conferir(v.cabeca[0] === '50px' && v.cabeca[1] === '12px 48px 12px 24px', 'cabeçalho: ' + JSON.stringify(v.cabeca));
  conferir(JSON.stringify(v.titulo) === JSON.stringify(['Retirar convite', '20px', '25px', '600']), 'título: ' + JSON.stringify(v.titulo));
  conferir(v.texto === 'Caso retire o convite agora, você não poderá reenviá-lo à mesma pessoa por até 3 semanas.', 'texto: ' + v.texto);
  const nomes = v.botoes.map((b) => b[0]);
  conferir(JSON.stringify(nomes) === JSON.stringify(['×', 'Cancelar', 'Retirar']) && v.botoes[2][1] === 'rgb(10, 102, 194)' && v.botoes[1][2] === '32px' && v.botoes[1][3] === '24px', 'botões: ' + JSON.stringify(v.botoes));
  conferir(pg.url() === antes, 'o clique navegou: ' + pg.url());
  await pg.evaluate(() => Array.from(document.querySelector('dialog').querySelectorAll('button')).find((b) => b.textContent.trim() === 'Cancelar').click());
  await espera(500);
  const depois = await pg.evaluate(() => ({ aberto: Array.from(document.querySelectorAll('dialog')).some((x) => x.open), itens: document.querySelectorAll('[role="listitem"]').length,
    cont: Array.from(document.querySelectorAll('main *')).filter((x) => !x.children.length).map((x) => x.textContent.trim()).find((x) => /^Pessoas \d+$/.test(x)) }));
  conferir(!depois.aberto && depois.itens === 2 && depois.cont === 'Pessoas 2', 'depois de Cancelar: ' + JSON.stringify(depois));
  conferir((await conviteDe(ctx.m, 'eva-ficticia')).status === 'pendente' && !(await registro(ctx.m, 'retirada')).length, 'Cancelar retirou');
  return `dialog no documento, fundo ${v.fundo}, caixa ${v.largura} raio ${v.raio}, cabeçalho ${v.cabeca.join(' ')}, título ${v.titulo.join(' ')}, botões ${nomes.join(' · ')}; «Cancelar»: fechou, 2 itens, «Pessoas 2», nada retirado`;
});

teste('retirar-convite', 'vigésima quarta medida: retirar_convite com recibo só depois do aviso, do sumiço do item e do contador; aba nunca mostrada', async (ctx) => {
  await preparar(ctx, { elenco: comConvites() });
  const r = await ctx.c.op('retirar_convite', { chave: 'eva-ficticia' });
  conferir(!r.falha && r.retirada && r.retirada.retirado === true, JSON.stringify(r));
  conferir(r.retirada.aviso === 'O convite enviado a Eva foi retirado.' && r.retirada.contador_antes === 2 && r.retirada.contador_depois === 1 && r.retirada.nome === 'Eva Ficticia', 'recibo: ' + JSON.stringify(r.retirada));
  const c = await conviteDe(ctx.m, 'eva-ficticia');
  conferir(c.status === 'retirado' && c.hora_retirada, 'na página: ' + JSON.stringify(c));
  conferir((await conviteDe(ctx.m, 'gabriel-ficticio')).status === 'pendente', 'o outro convite mudou');
  const g = await ctx.c.op('retirar_convite', { chave: 'eva-ficticia' });
  conferir(g.falha === 'sem_convite', 'de novo: ' + JSON.stringify(g));
  const v = await vigia(ctx.c);
  conferir(v.ativacoes_da_aba === 0, 'aba mostrada');
  const guardado = await ctx.c.js(() => chrome.storage.local.get('retirados'));
  conferir(guardado.retirados && guardado.retirados['eva-ficticia'], 'hora não guardada');
  return `recibo ${JSON.stringify(r.retirada)}; na página «retirado» às ${c.hora_retirada}; Gabriel segue pendente; de novo: «${g.falha}»; 0 ativações da aba`;
});

teste('retirar-sem-confirmacao', 'vigésima quarta medida: sem o aviso, ou com o item ainda na lista, ou com outro modal, nada de recibo', async (ctx) => {
  const out = [];
  for (const falhaPagina of ['retirar-sem-aviso', 'retirar-item-fica', 'retirar-modal-de-outro']) {
    await preparar(ctx, { elenco: comConvites() });
    await ctl(ctx.m, 'POST', '/opcoes', { falha: falhaPagina });
    const r = await ctx.c.op('retirar_convite', { chave: 'eva-ficticia' });
    await ctl(ctx.m, 'POST', '/opcoes', { falha: null });
    conferir(r.falha && !r.retirada, `${falhaPagina}: recibo sem a confirmação: ` + JSON.stringify(r));
    conferir((await conviteDe(ctx.m, 'eva-ficticia')).status === 'pendente', `${falhaPagina}: retirou`);
    out.push(`${falhaPagina}: «${r.falha}» ${r.motivo}`);
  }
  return out.join(' | ');
});

teste('convite-pelo-menu-mais', 'vigésima quarta medida: sem o link na primeira seção, o convite pelo item do menu «Mais», nunca pelo botão de sugestão', async (ctx) => {
  const e = comConvites();
  e.pessoas.push({ nome: 'Eva Ficticia', id: 'eva-ficticia-homonima', grau: 2, titulo: 'Homônima fictícia' });   // nas sugestões do perfil
  await preparar(ctx, { elenco: e });
  await ctl(ctx.m, 'POST', '/recusar', { pessoa: 'eva-ficticia', como: 'retirado' });
  await ctl(ctx.m, 'POST', '/relogio', { adiantar: '22d' });
  const a = await ctx.c.op('enviar_convite', { chave: 'eva-ficticia', nota: null });
  conferir(!a.falha && a.convite && a.convite.pendente, '22 dias depois da retirada, pelo menu: ' + JSON.stringify(a));
  await ctl(ctx.m, 'POST', '/opcoes', { convite_no_mais: 'sempre' });
  const b = await ctx.c.op('enviar_convite', { chave: 'carla-modelo', nota: 'Nota fictícia pelo menu.' });
  await ctl(ctx.m, 'POST', '/opcoes', { convite_no_mais: 'depois-de-retirar' });
  conferir(!b.falha, 'com nota pelo menu: ' + JSON.stringify(b));
  const r = (await registro(ctx.m, 'convite')).map((x) => [x.para, x.nota]);
  conferir(JSON.stringify(r) === JSON.stringify([['eva-ficticia', null], ['carla-modelo', 'Nota fictícia pelo menu.']]), 'registro: ' + JSON.stringify(r));
  return `Eva (retirado há 22 dias) e Carla (com nota), os dois pelo item «Convidar <nome> para se conectar» do menu «Mais»: ${JSON.stringify(r)}`;
});

teste('convite-retirado-ha-pouco', 'vigésima quarta medida: o aviso das 3 semanas é falha própria, nada sai', async (ctx) => {
  await preparar(ctx, { elenco: comConvites() });
  const x = await ctx.c.op('retirar_convite', { chave: 'eva-ficticia' });
  conferir(!x.falha, 'retirar: ' + JSON.stringify(x));
  const a = await ctx.c.op('enviar_convite', { chave: 'eva-ficticia', nota: null });
  conferir(a.falha === 'retirado_ha_pouco' && !a.convite, 'pelo menu, logo depois: ' + JSON.stringify(a));
  conferir(/Você pode reenviar um convite 3 semanas após retirá-lo/.test(a.motivo), 'motivo: ' + a.motivo);
  conferir(!(await registro(ctx.m, 'convite')).length, 'saiu convite');
  await ctl(ctx.m, 'POST', '/relogio', { adiantar: '20d' });
  const b = await ctx.c.op('enviar_convite', { chave: 'eva-ficticia', nota: null });
  conferir(b.falha === 'retirado_ha_pouco', '20 dias depois: ' + JSON.stringify(b));
  return `logo depois e 20 dias depois: «${a.falha}» (${a.motivo}); nenhum convite saiu`;
});

teste('anexo-conversa-sem-endereco', 'vigésima quinta medida: a primeira mensagem só com anexo devolve o identificador da conversa mesmo sem o endereço mudar', async (ctx) => {
  await preparar(ctx);
  await ctl(ctx.m, 'POST', '/opcoes', { endereco_apos_envio: 'fica' });
  const r = await ctx.c.op('enviar_mensagem', { destino: { pessoa: 'bruno-exemplo' }, texto: '', anexo: ANEXO_PDF });
  await ctl(ctx.m, 'POST', '/opcoes', { endereco_apos_envio: 'muda' });
  conferir(!r.falha && r.urn, 'envio: ' + JSON.stringify(r));
  const c = await conversaDe(ctx.m, 'bruno-exemplo');
  conferir(c && r.conversa === c.id, `conversa ${JSON.stringify(r.conversa)}, na página ${c && c.id}`);
  conferir((await registro(ctx.m, 'mensagem')).length === 1, 'saiu mais de uma mensagem');
  return `só com o PDF a Bruno, endereço sem mudar: recibo ${r.urn}, conversa ${r.conversa} (por ${r.conversa_por}), igual à da página; 1 mensagem`;
});

teste('buscar-pessoas-sem-visitar', 'D80, item 5: a busca de pessoas pelos termos, sem visitar, convidar nem escrever; aba nunca mostrada', async (ctx) => {
  await preparar(ctx);
  const r = await ctx.c.op('buscar_pessoas', { termos: 'grupo ensaio' });
  conferir(Array.isArray(r), 'busca: ' + JSON.stringify(r));
  const nomes = r.map((x) => x.nome).sort();
  conferir(JSON.stringify(nomes) === JSON.stringify(['Ana Fictícia', 'Bruno Exemplo', 'Carla Modelo']), 'achados: ' + JSON.stringify(nomes));
  const reg = (await registro(ctx.m)).filter((x) => ['visita', 'convite', 'mensagem'].includes(x.tipo));
  conferir(!reg.length, 'contatou alguém: ' + JSON.stringify(reg));
  conferir((await vigia(ctx.c)).ativacoes_da_aba === 0, 'aba mostrada');
  return `«grupo ensaio»: ${nomes.join(', ')}; nenhuma visita, convite ou mensagem; aba nunca mostrada`;
});

teste('esta-respondendo', 'junção 4: a pergunta com nome próprio «está respondendo?», com a versão do manifesto, sem ler nem mexer em página', async (ctx) => {
  await preparar(ctx);
  const r = await ctx.c.op('esta_respondendo', {});
  const versao = JSON.parse(fs.readFileSync(path.join(ctx.extensao || EXTENSAO, 'manifest.json'), 'utf8')).version;
  conferir(r && r.respondendo === true && r.versao === versao, 'resposta: ' + JSON.stringify(r) + ', manifesto ' + versao);
  conferir(!(await registro(ctx.m)).length, 'mexeu na página: ' + JSON.stringify(await registro(ctx.m)));
  conferir((await vigia(ctx.c)).ativacoes_da_aba === 0, 'aba mostrada');
  return `respondendo, versão ${r.versao}; nada lido nem feito na página`;
});

// ---------- a caixa do Sales Navigator (vigésima segunda medida; 0.13.0) ----------
async function prepararCaixaSales(ctx) {
  await preparar(ctx, { conversas: false });
  for (const [nome, id] of [['Eva Ficticia', 'eva-ficticia'], ['Gabriel Ficticio', 'gabriel-ficticio']]) {
    await ctl(ctx.m, 'POST', '/pessoas', { nome, id, grau: 2 });
  }
  const eva = (await ctl(ctx.m, 'POST', '/sales-conversa', { pessoa: 'eva-ficticia', texto: 'Mensagem paga de teste a Eva.' })).conversa.id;
  const gab = (await ctl(ctx.m, 'POST', '/sales-conversa', { pessoa: 'gabriel-ficticio', texto: 'Mensagem paga de teste a Gabriel.' })).conversa.id;
  await ctl(ctx.m, 'POST', '/sales-responder', { conversa: eva, texto: 'Resposta de teste da Eva.' });
  return { eva, gab };
}
const regSales = async (m) => (await registro(m)).filter((x) => x.tipo.startsWith('sales-'));

teste('sales-caixa-ler', 'vigésima segunda medida: a caixa do Sales Navigator pela lista de links, com o nome, o trecho e se a pessoa respondeu; as mensagens com a marca do aceite', async (ctx) => {
  const { eva, gab } = await prepararCaixaSales(ctx);
  const r = await ctx.c.op('ler_caixa_sales', {});
  conferir(r && Array.isArray(r.conversas), 'leitura: ' + JSON.stringify(r));
  const de = (id) => r.conversas.find((x) => x.conversa === id) || {};
  conferir(r.conversas.length === 2 && de(eva).nome === 'Eva Ficticia' && de(eva).respondeu === true && /Resposta de teste da Eva/.test(de(eva).trecho), 'Eva: ' + JSON.stringify(de(eva)));
  conferir(de(gab).nome === 'Gabriel Ficticio' && de(gab).respondeu === false, 'Gabriel: ' + JSON.stringify(de(gab)));
  const c = await ctx.c.op('ler_conversa_sales', { conversa: eva });
  conferir(c.mensagens && c.mensagens.length === 2 && c.mensagens[0].autor === 'eu' && c.mensagens[1].autor === 'pessoa' && c.aceitou === true, 'mensagens: ' + JSON.stringify(c));
  conferir(!(await regSales(ctx.m)).length, 'enviou algo ao ler');
  return `2 conversas: Eva respondeu (trecho «${de(eva).trecho}»), Gabriel não; a conversa de Eva com 2 mensagens, a dela com «Aceitou seu InMail»; nada enviado`;
});

teste('sales-responder-texto-e-anexo', 'vigésima segunda medida: a resposta numa conversa que já existe, com texto e anexo numa mensagem só; recibo só com a mensagem na conversa', async (ctx) => {
  const { eva } = await prepararCaixaSales(ctx);
  const texto = 'Obrigado por responder. Segue um anexo de teste.';
  const r = await ctx.c.op('responder_sales', { conversa: eva, texto, anexo: ANEXO_PDF, nome: 'Eva Ficticia' });
  conferir(r && !r.falha && r.mensagem && r.mensagem.texto === texto && r.mensagem.anexo === ANEXO_PDF.nome, 'resposta: ' + JSON.stringify(r));
  const reg = await regSales(ctx.m);
  conferir(reg.length === 1 && reg[0].tipo === 'sales-mensagem' && reg[0].texto === texto && reg[0].anexo && reg[0].anexo.nome === ANEXO_PDF.nome, 'registro: ' + JSON.stringify(reg));
  const est = await ctl(ctx.m, 'GET', '/estado');
  conferir(est.sales_creditos === 49, 'responder gastou crédito: ' + est.sales_creditos);
  return `uma mensagem com o texto e «${ANEXO_PDF.nome}», recibo ${r.urn}; créditos 49 (os de Gabriel e Eva, menos o devolvido pela resposta), nenhum gasto`;
});

teste('sales-nunca-mensagem-paga-nova', 'vigésima segunda medida: sem resposta da pessoa, escrever seria mensagem paga nova: falha própria, nada sai', async (ctx) => {
  const { gab } = await prepararCaixaSales(ctx);
  const r = await ctx.c.op('responder_sales', { conversa: gab, texto: 'Não deve sair.' });
  conferir(r && r.falha === 'mensagem_paga', 'resposta: ' + JSON.stringify(r));
  const r2 = await ctx.c.op('responder_sales', { conversa: '2-c24tOTk5OTk5YQ==', texto: 'Não deve sair.' });
  conferir(r2 && r2.falha, 'conversa que não existe: ' + JSON.stringify(r2));
  const reg = await regSales(ctx.m);
  conferir(!reg.length, 'iniciou mensagem paga nova: ' + JSON.stringify(reg));
  const est = await ctl(ctx.m, 'GET', '/estado');
  conferir(est.sales_creditos === 49, 'créditos ' + est.sales_creditos);
  return `sem resposta: «${r.falha}»; conversa inexistente: «${r2.falha}»; nada enviado, créditos 49 sem gasto`;
});

teste('sales-recibo-so-com-a-mensagem', 'vigésima segunda medida: sem a mensagem na conversa, ou sem o anexo nela, não há recibo', async (ctx) => {
  const { eva } = await prepararCaixaSales(ctx);
  // a falha vale para a página carregada depois dela: a leitura da caixa (pelo endereço /sales/inbox) recarrega a conversa
  await ctl(ctx.m, 'POST', '/opcoes', { falha: 'sales-nao-aparece' });
  await ctx.c.op('ler_caixa_sales', { quantas: 0 });
  const a = await ctx.c.op('responder_sales', { conversa: eva, texto: 'Teste sem aparecer.' });
  await ctl(ctx.m, 'POST', '/opcoes', { falha: 'sales-anexo-some' });
  await ctx.c.op('ler_caixa_sales', { quantas: 0 });
  const b = await ctx.c.op('responder_sales', { conversa: eva, texto: 'Teste sem anexo.', anexo: ANEXO_PDF });
  await ctl(ctx.m, 'POST', '/opcoes', { falha: null });
  conferir(a && a.falha === 'recusa' && /sem a mensagem na conversa/.test(a.motivo), 'disse respondido sem a mensagem na conversa: ' + JSON.stringify(a));
  conferir(b && b.falha === 'recusa' && /sem a mensagem na conversa/.test(b.motivo), 'disse respondido sem o anexo na mensagem: ' + JSON.stringify(b));
  return `sem aparecer: «${a.falha}»; sem o anexo: «${b.falha}»`;
});

// ---------- a caixa de verdade do Sales Navigator (vigésima sétima medida; 0.14.0) ----------
teste('sales-caixa-espera-a-lista', 'vigésima sétima medida, defeito 1: a lista chega depois da página; a leitura espera e devolve as conversas', async (ctx) => {
  const { eva, gab } = await prepararCaixaSales(ctx);
  await ctl(ctx.m, 'POST', '/opcoes', { atraso_sales_lista_ms: 3000 });
  const r = await ctx.c.op('ler_caixa_sales', {});
  await ctl(ctx.m, 'POST', '/opcoes', { atraso_sales_lista_ms: 1500 });
  conferir(r && Array.isArray(r.conversas) && r.conversas.length === 2 && r.vazia === false, 'leu sem esperar a lista: ' + JSON.stringify(r).slice(0, 400));
  conferir(r.conversas.some((x) => x.conversa === eva) && r.conversas.some((x) => x.conversa === gab), 'conversas: ' + JSON.stringify(r.conversas));
  conferir(r.conversas.every((x) => /^\d{2}:\d{2}$/.test(x.hora || '')), 'hora do item: ' + JSON.stringify(r.conversas));
  return `lista com 3 s de atraso: ${r.conversas.length} conversas lidas, cada uma com a hora do item`;
});

teste('sales-caixa-vazia-ou-nao-carregou', 'vigésima sétima medida: caixa vazia e caixa que não carregou nunca saem iguais', async (ctx) => {
  await preparar(ctx, { conversas: false });
  const vazia = await ctx.c.op('ler_caixa_sales', {});
  await prepararCaixaSales(ctx);
  await ctl(ctx.m, 'POST', '/opcoes', { falha: 'sales-lista-nunca' });
  const nunca = await ctx.c.op('ler_caixa_sales', {});
  await ctl(ctx.m, 'POST', '/opcoes', { falha: null });
  conferir(vazia && vazia.vazia === true && Array.isArray(vazia.conversas) && vazia.conversas.length === 0 && !vazia.falha, 'caixa vazia: ' + JSON.stringify(vazia));
  conferir(nunca && nunca.falha === 'nao_carregou' && !('conversas' in nunca), 'devolveu a caixa vazia sem ter carregado: ' + JSON.stringify(nunca));
  return `vazia: «vazia: true», 0 conversas; não carregou: falha «${nunca.falha}» (${nunca.motivo})`;
});

teste('sales-identificador-com-igual', 'vigésima sétima medida, defeito 2: o identificador de verdade termina em «=» (um ou dois) e é aceito', async (ctx) => {
  const { eva, gab } = await prepararCaixaSales(ctx);
  conferir(eva.endsWith('=') && gab.endsWith('=') && eva.endsWith('==') !== gab.endsWith('=='), 'a mentira não deu os dois casos: ' + eva + ' ' + gab);
  const a = await ctx.c.op('ler_conversa_sales', { conversa: eva });
  const b = await ctx.c.op('ler_conversa_sales', { conversa: gab });
  conferir(a && !a.falha && a.conversa === eva && a.nome === 'Eva Ficticia', 'Eva: ' + JSON.stringify(a));
  conferir(b && !b.falha && b.conversa === gab && b.nome === 'Gabriel Ficticio', 'Gabriel: ' + JSON.stringify(b));
  const ruim = await ctx.c.op('ler_conversa_sales', { conversa: 'abc"=' });
  conferir(ruim && ruim.falha === 'recusa', 'identificador inválido aceito: ' + JSON.stringify(ruim));
  return `«${eva}» e «${gab}» lidos; identificador inválido recusado`;
});

teste('sales-mensagens-forma-medida', 'vigésima sétima medida, defeito 3: as mensagens pela forma real (li › article; autor, hora em UTC, assunto, corpo, anexo pela posição)', async (ctx) => {
  await preparar(ctx, { conversas: false });
  await ctl(ctx.m, 'POST', '/pessoas', { nome: 'Eva Ficticia', id: 'eva-ficticia', grau: 2 });
  const eva = (await ctl(ctx.m, 'POST', '/sales-conversa', { pessoa: 'eva-ficticia', texto: 'Mensagem paga de teste a Eva.', assunto: 'Assunto fictício da Eva' })).conversa.id;
  await ctl(ctx.m, 'POST', '/sales-responder', { conversa: eva, texto: 'Resposta de teste da Eva.' });
  const texto = 'Resposta com anexo pela forma medida.';
  const r = await ctx.c.op('responder_sales', { conversa: eva, texto, anexo: ANEXO_PDF, nome: 'Eva Ficticia' });
  conferir(r && !r.falha && r.mensagem && r.mensagem.anexo === ANEXO_PDF.nome, 'resposta: ' + JSON.stringify(r));
  const c = await ctx.c.op('ler_conversa_sales', { conversa: eva });
  const [m1, m2, m3] = c.mensagens || [];
  conferir(c.mensagens && c.mensagens.length === 3, 'mensagens: ' + JSON.stringify(c));
  conferir(m1.autor === 'eu' && m1.assunto === 'Assunto fictício da Eva' && m1.texto === 'Mensagem paga de teste a Eva.' && m1.anexo === null, 'a primeira (assunto antes do corpo): ' + JSON.stringify(m1));
  conferir(m2.autor === 'pessoa' && m2.nome === 'Eva Ficticia' && m2.assunto === null && m2.texto === 'Resposta de teste da Eva.', 'a da pessoa: ' + JSON.stringify(m2));
  conferir(m3.autor === 'eu' && m3.texto === texto && m3.anexo === ANEXO_PDF.nome && /^\d+ b$/.test(m3.tamanho || '') && m3.assunto === null, 'a com anexo (nome depois do corpo): ' + JSON.stringify(m3));
  for (const m of c.mensagens) {
    conferir(/^\d{2}:\d{2}$/.test(m.hora || '') && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/.test(m.datahora_utc || ''), 'hora: ' + JSON.stringify(m));
    const local = new Date(m.datahora_utc);
    conferir(`${String(local.getHours()).padStart(2, '0')}:${String(local.getMinutes()).padStart(2, '0')}` === m.hora, 'a hora em UTC não bate com a mostrada: ' + JSON.stringify(m));
  }
  return `3 mensagens: assunto «${m1.assunto}» antes do corpo; a da pessoa com o nome; o anexo «${m3.anexo}» (${m3.tamanho}) depois do corpo; horas em UTC`;
});

// ---------- a caixa de verdade do Sales Navigator (vigésima oitava medida, que corrige a vigésima sétima; 0.15.0) ----------
teste('sales-m28-caixa-inteira', 'vigésima oitava medida: o primeiro article envolve a caixa inteira; as mensagens (li › article), o nome da conversa (título «Conversa com <nome>») e «Aceitou seu InMail» se acham sem depender dele', async (ctx) => {
  const { eva } = await prepararCaixaSales(ctx);
  const c = await ctx.c.op('ler_conversa_sales', { conversa: eva });
  conferir(c && !c.falha && Array.isArray(c.mensagens), 'leitura: ' + JSON.stringify(c));
  conferir(c.mensagens.length === 2, 'devolveu ' + c.mensagens.length + ' mensagens de uma conversa com 2: ' + JSON.stringify(c).slice(0, 300));
  conferir(c.mensagens[0].autor === 'eu' && c.mensagens[1].autor === 'pessoa' && c.mensagens[1].nome === 'Eva Ficticia', 'autores: ' + JSON.stringify(c.mensagens));
  conferir(c.nome === 'Eva Ficticia', 'o nome da conversa aberta (pelo título com rótulo): ' + JSON.stringify(c.nome));
  conferir(c.respondeu === true && c.aceitou === true, 'respondeu/aceitou: ' + JSON.stringify(c));
  const l = await ctx.c.op('ler_caixa_sales', {});
  const de = l.conversas.find((x) => x.conversa === eva) || {};
  conferir(de.mensagens === 2 && de.respondeu === true && de.aceitou === true, 'pela caixa: ' + JSON.stringify(de));
  return `2 mensagens (eu, a pessoa), nome «${c.nome}» pelo título, respondeu e aceitou, também pela leitura da caixa`;
});

teste('sales-zero-com-trecho-e-falha', 'vigésima oitava medida: a conversa que a lista mostra com trecho nunca volta com 0 mensagens; é falha de carga', async (ctx) => {
  const { eva } = await prepararCaixaSales(ctx);
  await ctl(ctx.m, 'POST', '/opcoes', { falha: 'sales-mensagens-nunca' });
  const c = await ctx.c.op('ler_conversa_sales', { conversa: eva });
  const l = await ctx.c.op('ler_caixa_sales', {});
  await ctl(ctx.m, 'POST', '/opcoes', { falha: null });
  conferir(c && c.falha === 'nao_carregou' && !('mensagens' in c), 'devolveu zero mensagens de conversa com trecho na lista: ' + JSON.stringify(c));
  conferir(l && l.falha === 'nao_carregou' && !('conversas' in l), 'a leitura da caixa seguiu com a conversa sem mensagens: ' + JSON.stringify(l).slice(0, 300));
  return `conversa: «${c.falha}» (${c.motivo}); caixa: «${l.falha}»`;
});

teste('sales-mensagens-chegam-depois', 'vigésima oitava medida: as mensagens que chegam depois da página (suposto) são esperadas; a caixa de escrever pronta não basta', async (ctx) => {
  const { eva } = await prepararCaixaSales(ctx);
  await ctl(ctx.m, 'POST', '/opcoes', { atraso_sales_mensagens_ms: 2500 });
  const c = await ctx.c.op('ler_conversa_sales', { conversa: eva });
  await ctl(ctx.m, 'POST', '/opcoes', { atraso_sales_mensagens_ms: 0 });
  conferir(c && !c.falha && c.mensagens && c.mensagens.length === 2 && c.respondeu === true, 'leu antes de as mensagens chegarem: ' + JSON.stringify(c).slice(0, 300));
  return `mensagens com 2,5 s de atraso: ${c.mensagens.length} lidas`;
});

// ---------- «Aceitou seu InMail» dentro do item da resposta (vigésima nona medida; 0.15.1) ----------
const MARCA_INMAIL = 'Aceitou seu InMail';
teste('sales-m29-aceite-no-item', 'vigésima nona medida: «Aceitou seu InMail» se lê dentro do item da mensagem de resposta da pessoa (o span com o ícone e o texto solto, antes do corpo); o texto e o assunto ficam sem a marca', async (ctx) => {
  await preparar(ctx, { conversas: false });
  await ctl(ctx.m, 'POST', '/pessoas', { nome: 'Eva Ficticia', id: 'eva-ficticia', grau: 2 });
  const eva = (await ctl(ctx.m, 'POST', '/sales-conversa', { pessoa: 'eva-ficticia', texto: 'Mensagem paga de teste a Eva.', assunto: 'Assunto fictício da Eva' })).conversa.id;
  await ctl(ctx.m, 'POST', '/sales-responder', { conversa: eva, texto: 'Resposta de teste da Eva.' });
  const r = await ctx.c.op('responder_sales', { conversa: eva, texto: 'Terceira, nossa, com anexo.', anexo: ANEXO_PDF, nome: 'Eva Ficticia' });
  conferir(r && !r.falha, 'resposta: ' + JSON.stringify(r));
  const c = await ctx.c.op('ler_conversa_sales', { conversa: eva });
  conferir(c && !c.falha && c.mensagens && c.mensagens.length === 3, 'mensagens: ' + JSON.stringify(c).slice(0, 400));
  conferir(c.mensagens.map((m) => m.autor).join(',') === 'eu,pessoa,eu' && c.mensagens[2].anexo === ANEXO_PDF.nome, 'autores e anexo: ' + JSON.stringify(c.mensagens));
  conferir(c.respondeu === true && c.aceitou === true, 'não achou a marca de dentro do item (respondeu/aceitou): ' + JSON.stringify({ respondeu: c.respondeu, aceitou: c.aceitou }));
  const sujas = c.mensagens.filter((m) => (m.texto || '').includes(MARCA_INMAIL) || (m.assunto || '').includes(MARCA_INMAIL));
  conferir(!sujas.length, 'a marca entrou no texto ou no assunto: ' + JSON.stringify(sujas));
  conferir(c.mensagens[1].texto === 'Resposta de teste da Eva.' && c.mensagens[0].assunto === 'Assunto fictício da Eva', 'texto/assunto: ' + JSON.stringify(c.mensagens));
  const l = await ctx.c.op('ler_caixa_sales', {});
  const de = (l.conversas || []).find((x) => x.conversa === eva) || {};
  conferir(de.aceitou === true && de.mensagens === 3, 'pela caixa: ' + JSON.stringify(de));
  return `3 mensagens (eu, a pessoa, eu com anexo); aceitou pela marca no item da resposta; nenhum texto nem assunto com a marca; também pela leitura da caixa`;
});

teste('sales-m29-frase-citada', 'vigésima nona medida, controles: a pessoa que só CITA «Aceitou seu InMail» no corpo e o dono da conta que a cita no corpo e no assunto não viram aceite', async (ctx) => {
  await preparar(ctx, { conversas: false });
  for (const [nome, id] of [['Gabriel Ficticio', 'gabriel-ficticio'], ['Iara Ficticia', 'iara-ficticia']]) await ctl(ctx.m, 'POST', '/pessoas', { nome, id, grau: 2 });
  // a pessoa que só cita a frase: a resposta sem a marca (só teste), com o corpo igual à frase
  const gab = (await ctl(ctx.m, 'POST', '/sales-conversa', { pessoa: 'gabriel-ficticio', texto: 'Mensagem paga a Gabriel.' })).conversa.id;
  await ctl(ctx.m, 'POST', '/sales-responder', { conversa: gab, texto: MARCA_INMAIL, marca: false });
  // o dono da conta que cita a frase no corpo e no assunto da mensagem paga
  const iara = (await ctl(ctx.m, 'POST', '/sales-conversa', { pessoa: 'iara-ficticia', texto: `Quando aparecer «${MARCA_INMAIL}», respondo.`, assunto: MARCA_INMAIL })).conversa.id;
  const g = await ctx.c.op('ler_conversa_sales', { conversa: gab });
  const c = await ctx.c.op('ler_conversa_sales', { conversa: iara });
  conferir(g && !g.falha && g.respondeu === true && g.mensagens[1].texto === MARCA_INMAIL, 'Gabriel (leitura): ' + JSON.stringify(g).slice(0, 400));
  conferir(g.aceitou === false, 'tomou por aceite a frase citada no corpo pela pessoa: ' + JSON.stringify({ aceitou: g.aceitou, mensagens: g.mensagens }));
  conferir(c && !c.falha && c.respondeu === false && c.mensagens[0].assunto === MARCA_INMAIL, 'Iara (leitura): ' + JSON.stringify(c).slice(0, 400));
  conferir(c.aceitou === false, 'tomou por aceite a frase citada no corpo e no assunto pelo dono da conta: ' + JSON.stringify({ aceitou: c.aceitou, mensagens: c.mensagens }));
  const l = await ctx.c.op('ler_caixa_sales', {});
  const de = (id) => (l.conversas || []).find((x) => x.conversa === id) || {};
  conferir(de(gab).aceitou === false && de(iara).aceitou === false && de(gab).respondeu === true, 'pela caixa: ' + JSON.stringify(l).slice(0, 400));
  return `a pessoa que cita no corpo: respondeu, aceitou falso; o dono que cita no corpo e no assunto: aceitou falso; também pela leitura da caixa`;
});

// ---------------------------------------------------------------- a caixa do Sales Navigator pelo par (0.17.7)
// A extensão e a ligação JUNTAS, contra o LinkedIn de mentira, pela ponte nativa: a leitura da caixa do jeito que o motor
// pede (`Acesso::ler_caixa_sales`, a lista sem abrir conversa). O programa `ensaio-extensao caixa` grava o pedido da
// ligação, a resposta crua da extensão e o que a ligação entregou ao motor; a vigia diz quantas conversas a aba abriu.
async function caixaComConversas(ctx, n, { responder = 1 } = {}) {
  await preparar(ctx, { conversas: false });
  const ids = [];
  for (let i = 1; i <= n; i++) {
    const nome = n === 1 ? 'Eva Ficticia' : `Contato Sales ${String(i).padStart(2, '0')}`;
    const id = n === 1 ? 'eva-ficticia' : `contato-sales-${String(i).padStart(2, '0')}`;
    await ctl(ctx.m, 'POST', '/pessoas', { nome, id, grau: 2 });
    const c = (await ctl(ctx.m, 'POST', '/sales-conversa', { pessoa: id, texto: `Mensagem paga de teste ${i}.` })).conversa.id;
    if (i <= responder) await ctl(ctx.m, 'POST', '/sales-responder', { conversa: c, texto: `Resposta de teste ${i}.` });
    ids.push(c);
  }
  return ids;
}
// os endereços de conversa da caixa por que a aba passou, pelo identificador. A caixa abre SOZINHA na conversa mais
// recente (vigésima segunda medida: `/sales/inbox` redireciona a `/sales/inbox/<id>`; linkedin-de-mentira/TELAS.md):
// esse pouso é da página, não conversa aberta pela extensão; o resto é conversa aberta.
const abertasNaCaixa = (vg) => vg.urls.filter((u) => /^\/sales\/inbox\/[^/?#]+/.test(u)).map((u) => decodeURIComponent(u.split('/')[3]));
const maisRecente = async (m) => { const e = await ctl(m, 'GET', '/estado'); const o = [...e.sales_conversas].sort((a, b) => (b.mensagens.at(-1)?.hora || '').localeCompare(a.mensagens.at(-1)?.hora || '')); return o.length ? o[0].id : null; };
const alemDoPouso = (ids, pouso) => ids.filter((id) => id !== pouso);
async function pelaLigacao(ctx, dados) {
  const antes = abertasNaCaixa(await vigia(ctx.c)).length;
  const pouso = await maisRecente(ctx.m);
  const r = spawnSync(BIN('ensaio-extensao'), ['caixa', '--telas', ctx.m.telas, '--dados', dados, '--canal', 'ponte'],
    { encoding: 'utf8', timeout: 120000, env: { ...process.env, PROSPECCAO_DADOS: dados } });
  let j = null; try { j = JSON.parse((r.stdout || '').trim().split('\n').pop()); } catch (_) { j = null; }
  conferir(j && r.status === 0, `ensaio-extensao caixa (código ${r.status}): ${(r.stdout || '').slice(-800)} ${(r.stderr || '').slice(-600)}`);
  const p = (j.pedidos || []).filter((x) => x.op === 'ler_caixa_sales');
  conferir(p.length === 1, 'a ligação não pediu a caixa uma vez: ' + JSON.stringify(j.pedidos).slice(0, 400));
  const vistas = abertasNaCaixa(await vigia(ctx.c)).slice(antes);
  return { pedido: p[0].args, extensao: p[0].resposta, ligacao: j.ligacao, pouso_da_pagina: pouso, enderecos_vistos: vistas, abertas: alemDoPouso(vistas, pouso).length };
}
// a medida de cada leitura, gravada à letra quando CAIXA_MEDIDA=<arquivo> (passo 1 e depois da ordem)
function gravarMedida(nome, x) {
  if (!process.env.CAIXA_MEDIDA) return;
  const arq = process.env.CAIXA_MEDIDA;
  let tudo = {}; try { tudo = JSON.parse(fs.readFileSync(arq, 'utf8')); } catch (_) { tudo = {}; }
  tudo[nome] = x;
  fs.writeFileSync(arq, JSON.stringify(tudo, null, 1));
}

// a lista volta inteira para qualquer número de conversas; `quantas` só limita quantas se abrem (a 0.17.6 devolvia só as
// abertas: pedida com `quantas: 0`, como o motor pede, a lista vazia sem o aviso de caixa vazia)
teste('sales-caixa-abre-so-as-pedidas', 'achado 76 do teste de verdade: a lista da caixa volta inteira (12 conversas) pedida sem abrir nenhuma e abrindo duas; só as duas primeiras são abertas, e só elas trazem o que a conversa aberta diz', async (ctx) => {
  const ids = await caixaComConversas(ctx, 12, { responder: 1 });
  const pouso = await maisRecente(ctx.m);
  const v0 = abertasNaCaixa(await vigia(ctx.c)).length;
  const zero = await ctx.c.op('ler_caixa_sales', { quantas: 0 });
  const v1 = abertasNaCaixa(await vigia(ctx.c));
  const duas = await ctx.c.op('ler_caixa_sales', { quantas: 2 });
  const v2 = abertasNaCaixa(await vigia(ctx.c)).slice(v1.length);
  const com0 = alemDoPouso(v1.slice(v0), pouso);
  gravarMedida('extensao-quantas-0-e-2', { zero, duas, pouso_da_pagina: pouso, vistos_com_0: v1.slice(v0), vistos_com_2: v2 });
  const mesma = (r) => r && Array.isArray(r.conversas) && r.conversas.length === 12 && ids.every((id) => r.conversas.some((x) => x.conversa === id));
  conferir(mesma(zero) && zero.vazia === false && zero.lidas === 0 && zero.na_lista === 12, 'pedida sem abrir: ' + JSON.stringify(zero).slice(0, 400));
  conferir(!com0.length, 'pedida sem abrir, abriu ' + JSON.stringify(com0));
  conferir(mesma(duas) && duas.lidas === 2 && duas.na_lista === 12, 'abrindo duas: ' + JSON.stringify(duas).slice(0, 400));
  conferir(JSON.stringify(duas.conversas.map((x) => x.conversa)) === JSON.stringify(zero.conversas.map((x) => x.conversa)), 'a ordem da lista mudou ao abrir duas');
  const abertas = duas.conversas.slice(0, 2), fechadas = duas.conversas.slice(2);
  conferir(abertas.every((x) => typeof x.respondeu === 'boolean' && typeof x.aceitou === 'boolean' && Number.isInteger(x.mensagens)), 'as abertas sem o que a conversa diz: ' + JSON.stringify(abertas));
  conferir(fechadas.every((x) => !('respondeu' in x) && !('aceitou' in x) && !('mensagens' in x)), 'conversa não aberta com o que só a conversa aberta diz: ' + JSON.stringify(fechadas.find((x) => 'respondeu' in x)));
  // a primeira da lista é a do pouso (o endereço não muda ao abri-la): a segunda tem de aparecer, e nenhuma outra
  const outras = v2.filter((id) => !abertas.some((x) => x.conversa === id));
  conferir(abertas[0].conversa === pouso && v2.includes(abertas[1].conversa) && !outras.length, 'abriu: ' + JSON.stringify({ pouso, v2 }));
  return `12 conversas na lista: sem abrir, 12 de 12 e nenhuma aberta além do pouso da página na mais recente; abrindo duas, 12 de 12 na mesma ordem, só as duas primeiras abertas (com «respondeu»), as outras 10 só com o que a lista mostra`;
});

// ---------- o conserto pela IA na extensão (itens 86 e 87; 0.15.0) ----------
// A versão mudada de cada campo é a da mentira (`campos_mudados`, TELAS.md 6g; não medida). As regras na forma do motor.
const R_NOME = 'p[data-papel=nome-do-dono]';
const R_NOME_SUGESTAO = 'p[data-papel=nome-sugestao]';
const R_CARGO = 'span[data-papel=cargo-do-dono]';
const campoDa = (r) => (r && r.falha === 'nao_achei' && /^campo «([a-z.]+)»/.exec(r.motivo || '') || [])[1] || null;
teste('regra-nome-e-cargo', 'item 86: o nome e o cargo pela regra que o motor manda; sem achar, «campo «perfil.nome»»; a regra nova troca a antiga', async (ctx) => {
  await preparar(ctx);
  await ctl(ctx.m, 'POST', '/opcoes', { campos_mudados: ['perfil.nome', 'perfil.cargo'] });
  const sem = await ctx.c.op('ler_perfil', { chave: 'carla-modelo' });
  const u1 = await ctx.c.op('usar_regras', { regras: { 'perfil.nome': R_NOME_SUGESTAO } });
  const errada = await ctx.c.op('ler_perfil', { chave: 'carla-modelo' });
  const u2 = await ctx.c.op('usar_regras', { regras: { 'perfil.nome': R_NOME, 'perfil.cargo': R_CARGO } });
  const certa = await ctx.c.op('ler_perfil', { chave: 'carla-modelo' });
  const u3 = await ctx.c.op('usar_regras', { regras: {} });
  const volta = await ctx.c.op('ler_perfil', { chave: 'carla-modelo' });
  const ruim = await ctx.c.op('usar_regras', { regras: { 'perfil.nome': 'p[data-papel=x' } });
  await ctl(ctx.m, 'POST', '/opcoes', { campos_mudados: [] });
  conferir(campoDa(sem) === 'perfil.nome', 'sem regra, a página mudada: ' + JSON.stringify(sem));
  conferir(u1.ok && u2.ok && u3.ok && JSON.stringify(u2.regras) === JSON.stringify({ 'perfil.nome': R_NOME, 'perfil.cargo': R_CARGO }), 'usar_regras: ' + JSON.stringify([u1, u2, u3]));
  conferir(campoDa(errada) === 'perfil.nome' && /não é o nome do dono/.test(errada.motivo), 'a regra que acha o nome da sugestão: ' + JSON.stringify(errada));
  conferir(!certa.falha && certa.nome === 'Carla Modelo' && certa.titulo === 'Sócia fictícia grupo ensaio', 'achou o campo pela regra antiga depois de receber a nova: ' + JSON.stringify(certa).slice(0, 300));
  conferir(campoDa(volta) === 'perfil.nome', 'sem regras de novo, a do programa: ' + JSON.stringify(volta));
  conferir(ruim.falha === 'recusa', 'regra fora da forma aceita: ' + JSON.stringify(ruim));
  return `sem regra: «${sem.motivo}»; a da sugestão: «${errada.motivo.slice(0, 80)}…»; a nova: ${certa.nome}, ${certa.titulo}; vazio volta ao programa`;
});

teste('regra-retrato-e-teste', 'item 86: o retrato leva só o pedaço da página (sem cookie, sem a página inteira) e o teste do campo roda no navegador', async (ctx) => {
  await preparar(ctx);
  await ctl(ctx.m, 'POST', '/opcoes', { campos_mudados: ['perfil.nome', 'perfil.convidar', 'conversa.hora-v2', 'conversa.escrever'] });
  await ctx.c.op('ler_perfil', { chave: 'carla-modelo' }).catch(() => null);
  const pg = ctx.c.b.targets().filter((t) => t.type() === 'page' && t.url().startsWith(ctx.m.telas + '/in/carla-modelo/')).pop();
  conferir(pg, 'aba do perfil');
  await (await pg.page()).evaluate(() => { document.cookie = 'sessao_ficticia=COOKIE-FICTICIO-NAO-SAI; path=/'; });
  const r = await ctx.c.op('retrato_para_achar', { campo: 'perfil.nome', alvo: 'carla-modelo' });
  const t1 = await ctx.c.op('testar_regra', { campo: 'perfil.nome', alvo: 'carla-modelo', regra: R_NOME });
  const t2 = await ctx.c.op('testar_regra', { campo: 'perfil.nome', alvo: 'carla-modelo', regra: R_NOME_SUGESTAO });
  const t3 = await ctx.c.op('testar_regra', { campo: 'perfil.nome', alvo: 'carla-modelo', regra: 'p[data-papel=nao-existe]' });
  const t4 = await ctx.c.op('testar_regra', { campo: 'perfil.convidar', alvo: 'carla-modelo', regra: 'button[data-papel=convidar-dono]' });
  const conv = await conversaDaAna(ctx);
  const t5 = await ctx.c.op('testar_regra', { campo: 'conversa.hora', alvo: conv.id, regra: 'span[data-papel=hora-v2]' });
  const t6 = await ctx.c.op('testar_regra', { campo: 'conversa.hora', alvo: conv.id, regra: 'p' });
  const t7 = await ctx.c.op('testar_regra', { campo: 'conversa.escrever', alvo: conv.id, regra: 'textarea[data-papel=escrever]' });
  const r2 = await ctx.c.op('retrato_para_achar', { campo: 'conversa.escrever', alvo: conv.id });
  await ctl(ctx.m, 'POST', '/opcoes', { campos_mudados: [] });
  // o texto digitado na caixa (a editável do programa) não vai no retrato
  const aba = await abaDaConversa(ctx, conv.id);
  await aba.reload();
  await aba.waitForSelector('main form [contenteditable="true"]');
  await aba.evaluate(() => { document.querySelector('main form [contenteditable="true"]').textContent = 'TEXTO-DIGITADO-FICTICIO'; });
  const r3 = await ctx.c.op('retrato_para_achar', { campo: 'conversa.escrever', alvo: conv.id });
  conferir(r && typeof r.retrato === 'string' && r.retrato.includes('data-papel="nome-do-dono"') && r.retrato.includes('Carla Modelo'), 'retrato: ' + JSON.stringify(r).slice(0, 300));
  conferir(r.retrato.startsWith('<main') && !/<script|<style|<head|<body|LinkedIn de mentira: tudo aqui/.test(r.retrato), 'o retrato passou do pedaço: ' + r.retrato.slice(0, 200));
  conferir(!r.retrato.includes('COOKIE-FICTICIO') && !r.retrato.includes('sessao_ficticia'), 'cookie no retrato');
  conferir(t1.passou === true && t1.valor === 'Carla Modelo', 'a regra certa: ' + JSON.stringify(t1));
  conferir(t2.passou === false && /fora do topo/.test(t2.motivo), 'a regra da sugestão: ' + JSON.stringify(t2));
  conferir(t3.passou === false && /não acha nada/.test(t3.motivo), 'disse que a regra passou no teste sem achar o campo: ' + JSON.stringify(t3));
  conferir(t4.passou === true && t5.passou === true && /^\d{4}-\d\d-\d\dT/.test(t5.valor) && t6.passou === false && t7.passou === true, 'convidar, hora e escrever: ' + JSON.stringify([t4, t5, t6, t7]));
  conferir(r2.retrato && r2.retrato.startsWith('<form') && r2.retrato.includes('data-papel="escrever"') && !r2.retrato.includes('Oi! Podemos conversar'), 'retrato do campo de escrever: ' + JSON.stringify(r2).slice(0, 300));
  conferir(r3.retrato && r3.retrato.includes('contenteditable="true"') && !r3.retrato.includes('TEXTO-DIGITADO-FICTICIO'), 'o texto digitado foi no retrato: ' + JSON.stringify(r3).slice(0, 300));
  return `retrato de ${r.letras} letras (só main, sem cookie); nome ${t1.passou}/${t2.passou}/${t3.passou}; convidar ${t4.passou}; hora ${t5.passou}/${t6.passou}; escrever ${t7.passou}`;
});

teste('regra-hora', 'item 86: mensagem recebida sem hora é «campo «conversa.hora»», nunca hora vazia; com a regra do motor, a hora volta', async (ctx) => {
  await preparar(ctx);
  const conv = await conversaDaAna(ctx);
  await ctl(ctx.m, 'POST', '/opcoes', { campos_mudados: ['conversa.hora-v2'] });
  const sem = await ctx.c.op('abrir_conversa', { conversa: conv.id, pessoa: 'ana-ficticia' });
  await ctx.c.op('usar_regras', { regras: { 'conversa.hora': 'span[data-papel=hora-v2]' } });
  const com = await ctx.c.op('abrir_conversa', { conversa: conv.id, pessoa: 'ana-ficticia' });
  await ctx.c.op('usar_regras', { regras: {} });
  await ctl(ctx.m, 'POST', '/opcoes', { campos_mudados: [] });
  conferir(campoDa(sem) === 'conversa.hora', 'sem regra: ' + JSON.stringify(sem).slice(0, 300));
  const recebida = (com.mensagens || []).find((x) => x.do_contato);
  conferir(!com.falha && recebida && /^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(recebida.hora), 'com a regra: ' + JSON.stringify(com).slice(0, 400));
  return `sem regra: «${sem.motivo}»; com a regra: a recebida às ${recebida.hora}`;
});

teste('regra-convidar', 'item 86: o controle de convidar pela regra (só na primeira seção); sem achar, «campo «perfil.convidar»» e nada clicado', async (ctx) => {
  await preparar(ctx);
  await ctl(ctx.m, 'POST', '/opcoes', { campos_mudados: ['perfil.convidar'] });
  const sem = await ctx.c.op('enviar_convite', { chave: 'carla-modelo', nota: null });
  const antes = await registro(ctx.m, 'convite');
  await ctx.c.op('usar_regras', { regras: { 'perfil.convidar': 'button[data-papel=convidar-dono]' } });
  const com = await ctx.c.op('enviar_convite', { chave: 'carla-modelo', nota: null });
  await ctx.c.op('usar_regras', { regras: {} });
  await ctl(ctx.m, 'POST', '/opcoes', { campos_mudados: [] });
  conferir(campoDa(sem) === 'perfil.convidar' && !antes.length, 'sem regra: ' + JSON.stringify(sem) + ' registro ' + JSON.stringify(antes));
  const depois = (await registro(ctx.m, 'convite')).map((x) => [x.para, x.nota]);
  conferir(!com.falha && JSON.stringify(depois) === JSON.stringify([['carla-modelo', null]]), 'com a regra: ' + JSON.stringify(com) + ' registro ' + JSON.stringify(depois));
  return `sem regra: «${sem.motivo.slice(0, 90)}…», nada saiu; com a regra: o convite a Carla, conferido pelo «Pendente»`;
});

teste('regra-escrever', 'item 86: o campo de escrever pela regra; sem achar, «campo «conversa.escrever»» e nada enviado', async (ctx) => {
  await preparar(ctx);
  const conv = await conversaDaAna(ctx);
  await ctl(ctx.m, 'POST', '/opcoes', { campos_mudados: ['conversa.escrever'] });
  const sem = await ctx.c.op('enviar_mensagem', { destino: { conversa: conv.id, pessoa: 'ana-ficticia' }, texto: 'Não deve sair.' });
  const antes = await registro(ctx.m, 'mensagem');
  await ctx.c.op('usar_regras', { regras: { 'conversa.escrever': 'textarea[data-papel=escrever]' } });
  const texto = 'Mensagem fictícia pela caixa mudada.';
  const com = await ctx.c.op('enviar_mensagem', { destino: { conversa: conv.id, pessoa: 'ana-ficticia' }, texto });
  await ctx.c.op('usar_regras', { regras: {} });
  await ctl(ctx.m, 'POST', '/opcoes', { campos_mudados: [] });
  conferir(campoDa(sem) === 'conversa.escrever' && !antes.length, 'sem regra: ' + JSON.stringify(sem) + ' registro ' + JSON.stringify(antes));
  const depois = await registro(ctx.m, 'mensagem');
  conferir(!com.falha && com.urn && depois.length === 1 && depois[0].texto === texto, 'com a regra: ' + JSON.stringify(com) + ' registro ' + JSON.stringify(depois));
  return `sem regra: «${sem.motivo.slice(0, 80)}…», nada saiu; com a regra: enviada, recibo ${com.urn}`;
});

teste('volta-depois-da-pagina-congelar', 'décima sexta medida: a extensão volta a responder sozinha (aba congelada)', async (ctx) => {
  await preparar(ctx);
  await ctx.c.op('configurar', { prazo_op_ms: 60000 });
  await ctx.c.op('ler_perfil', { chave: 'ana-ficticia' });
  const aba = (await ctx.c.op('estado_da_aba')).aba;
  const alvos = ctx.c.b.targets().filter((t) => t.type() === 'page' && t.url().startsWith(ctx.m.telas + '/in/ana-ficticia'));
  conferir(alvos.length === 1, 'aba de trabalho não achada entre ' + alvos.length);
  const s = await alvos[0].createCDPSession();
  await s.send('Page.setWebLifecycleState', { state: 'frozen' });
  const comPrazo = (p, ms) => Promise.race([p, espera(ms).then(() => ({ falha: 'teste', motivo: `não respondeu em ${ms / 1000} s` }))]);
  const t0 = Date.now();
  const a = await comPrazo(ctx.c.op('ler_perfil', { chave: 'bruno-exemplo' }), 45000);
  const t1 = Date.now();
  const b = await comPrazo(ctx.c.op('ler_perfil', { chave: 'ana-ficticia' }), 45000);
  const t2 = Date.now();
  try { await s.send('Page.setWebLifecycleState', { state: 'active' }); } catch (_) { /* a aba pode ter sido trocada */ }
  conferir(a.falha !== 'teste' && (!a.falha || a.falha === 'nao_respondeu') && t1 - t0 < 15000, `com a aba congelada (${((t1 - t0) / 1000).toFixed(1)} s): ` + JSON.stringify(a));
  conferir(!b.falha && b.nome === 'Ana Fictícia', 'a seguinte: ' + JSON.stringify(b));
  // o prazo da operação: a «mensagem nova» que não monta segura a operação além do prazo dela; a fila anda
  await ctx.c.op('configurar', { prazo_op_ms: 5000, prazo_area_ms: 20000 });
  await ctl(ctx.m, 'POST', '/opcoes', { carga_mensagem_nova: 'a-vista' });
  const t3 = Date.now();
  const c = await comPrazo(ctx.c.op('ler_lista_conversas'), 45000);
  const t4 = Date.now();
  await ctl(ctx.m, 'POST', '/opcoes', { carga_mensagem_nova: 'sempre' });
  const d = await comPrazo(ctx.c.op('ler_perfil', { chave: 'bruno-exemplo' }), 45000);
  const t5 = Date.now();
  await ctx.c.op('configurar', { prazo_op_ms: 120000, prazo_area_ms: 8000 });
  conferir(c.falha === 'nao_respondeu' && t4 - t3 < 9000, `operação além do prazo (${((t4 - t3) / 1000).toFixed(1)} s): ` + JSON.stringify(c));
  conferir(!d.falha && d.nome === 'Bruno Exemplo', 'depois do prazo vencido: ' + JSON.stringify(d));
  return `aba ${aba} congelada: a primeira operação voltou em ${((t1 - t0) / 1000).toFixed(1)} s (${a.falha ? 'falha «' + a.motivo + '»' : 'lida: a navegação tirou a página do congelamento'}); a seguinte respondeu em ${((t2 - t1) / 1000).toFixed(1)} s com o perfil de ${b.nome}; operação além do prazo de 5 s: «${c.motivo}» em ${((t4 - t3) / 1000).toFixed(1)} s, e a seguinte respondeu em ${((t5 - t4) / 1000).toFixed(1)} s`;
});

// prova 8f, caminho 1 (padrão): a página «mensagem nova» com o destinatário tirado do link do perfil
teste('primeira-mensagem-pagina-nova', 'itens 8 e 43 (prova 8f, caminho padrão)', async (ctx) => {
  await preparar(ctx);
  const t = 'Olá, Bruno. Mensagem fictícia de teste.';
  const r = await ctx.c.op('enviar_mensagem', { destino: { pessoa: 'bruno-exemplo' }, texto: t });
  conferir(!r.falha && r.urn, JSON.stringify(r));
  const reg = await registro(ctx.m, 'mensagem');
  const cv = await conversaDe(ctx.m, 'bruno-exemplo');
  conferir(reg.length === 1 && reg[0].para === 'bruno-exemplo' && reg[0].texto === t && reg[0].urn === r.urn, 'registro: ' + JSON.stringify(reg));
  conferir(r.conversa === cv.id, 'conversa do recibo: ' + r.conversa + ' ≠ ' + cv.id);
  // o endereço mudou: a conversa vem dele, sem procurar por outro caminho (0.12.0)
  conferir(!r.conversa_por, 'a conversa não veio do endereço novo da página: ' + r.conversa_por);
  const v = await vigia(ctx.c);
  const st = await ctx.c.op('estado_da_aba');
  // décima quinta medida: o endereço do link de mensagem do próprio perfil, com os quatro campos
  conferir(v.urls.some((u) => u === '/messaging/compose/?profileUrn=urn%3Ali%3Afsd_profile%3AFICT0002&recipient=FICT0002&screenContext=NON_SELF_PROFILE_VIEW&interop=msgOverlay'), 'não passou pela mensagem nova do link do perfil: ' + JSON.stringify(v.urls));
  conferir(v.ativacoes_da_aba === 0 && st.visibilidade_informada_pela_pagina === 'hidden', 'a aba foi mostrada: ' + JSON.stringify(v));
  return `saiu pela página «mensagem nova» (recipient do link do perfil) numa aba nunca mostrada; recibo igual ao do registro; conversa ${r.conversa} do endereço`;
});

// prova 8f, caminho 2: a bolha do perfil (a página precisa ter ficado à vista uma vez)
teste('primeira-mensagem-bolha', 'itens 8 e 43 (prova 8f, bolha)', async (ctx) => {
  await preparar(ctx, { primeira: 'bolha' });
  await perfilMostrado(ctx, 'bruno-exemplo');
  const st = await ctx.c.op('estado_da_aba');
  const t = 'Olá, Bruno. Pela bolha.';
  const r = await ctx.c.op('enviar_mensagem', { destino: { pessoa: 'bruno-exemplo' }, texto: t });
  conferir(!r.falha && r.urn, JSON.stringify(r));
  const reg = await registro(ctx.m, 'mensagem');
  conferir(reg.length === 1 && reg[0].para === 'bruno-exemplo' && reg[0].urn === r.urn, 'registro: ' + JSON.stringify(reg));
  const v = await vigia(ctx.c);
  conferir(st.visibilidade_informada_pela_pagina === 'hidden' && !v.urls.some((u) => u.startsWith('/messaging/')), JSON.stringify([st, v]));
  return 'saiu pela bolha «Nova mensagem» com a aba escondida (a página do perfil ficou à vista uma vez); a aba não saiu do perfil';
});

teste('mensagem-com-anexo', 'itens 8 e 39', async (ctx) => {
  await preparar(ctx);
  const bytes = Buffer.from('%PDF-1.4 apresentação fictícia\n'.repeat(30));
  const r = await ctx.c.op('enviar_mensagem', { destino: { pessoa: 'bruno-exemplo' }, texto: 'Segue a apresentação.', anexo: { nome: 'apresentacao.pdf', tipo: 'application/pdf', base64: bytes.toString('base64') } });
  conferir(!r.falha && r.urn, JSON.stringify(r));
  const reg = (await registro(ctx.m, 'mensagem'))[0];
  conferir(reg.anexo && reg.anexo.nome === 'apresentacao.pdf' && reg.anexo.sha256 === sha(bytes) && reg.anexo.tamanho === bytes.length, 'anexo: ' + JSON.stringify(reg.anexo));
  return `anexo de ${bytes.length} bytes com a mesma soma, pela página «mensagem nova»`;
});

// prova 8a: conversa conhecida lida e respondida numa aba nunca mostrada
teste('conversa-conhecida-aba-nunca-mostrada', 'itens 24 e 35 (prova 8a)', async (ctx) => {
  await preparar(ctx);
  const cv = await conversaDe(ctx.m, 'ana-ficticia');
  const fsd = await fsdDe(ctx.m, 'ana-ficticia');
  await ctx.c.op('ler_perfil', { chave: 'ana-ficticia' });     // a visita do motor: guarda o identificador do perfil
  const l = await ctx.c.op('ler_lista_conversas');
  conferir(Array.isArray(l), JSON.stringify(l));
  const ana = l.find((x) => x.nome === 'Ana Fictícia');
  const lida = await ctx.c.op('abrir_conversa', { conversa: ana.conversa, pessoa: 'ana-ficticia' });
  conferir(!lida.falha && lida.conversa === cv.id && lida.perfil.chave === fsd, JSON.stringify(lida));
  conferir(lida.mensagens.length === 2 && lida.mensagens[1].do_contato && lida.mensagens[1].texto.includes('MARCADOR-ANA'), JSON.stringify(lida.mensagens));
  const r1 = await ctx.c.op('enviar_mensagem', { destino: { conversa: ana.conversa }, texto: 'Resposta pela chave do item.' });
  const r2 = await ctx.c.op('enviar_mensagem', { destino: { conversa: cv.id }, texto: 'Resposta pelo identificador.' });
  conferir(!r1.falha && !r2.falha && r1.conversa === cv.id && r2.conversa === cv.id, JSON.stringify([r1, r2]));
  const reg = (await registro(ctx.m, 'mensagem')).map((x) => [x.conversa, x.texto]);
  conferir(JSON.stringify(reg) === JSON.stringify([[cv.id, 'Resposta pela chave do item.'], [cv.id, 'Resposta pelo identificador.']]), JSON.stringify(reg));
  const v = await vigia(ctx.c);
  const st = await ctx.c.op('estado_da_aba');
  conferir(v.ativacoes_da_aba === 0 && st.visibilidade_informada_pela_pagina === 'hidden', 'a aba foi mostrada: ' + JSON.stringify([v, st.visibilidade_informada_pela_pagina]));
  return `lida (2 mensagens, dono conferido pelo identificador do perfil ${lida.perfil.chave}) e respondida 2 vezes pela página /messaging/thread/<id>/; a aba nunca foi mostrada (0 ativações; a página disse hidden)`;
});

// prova 8b: ler a lista não abre conversa e não muda as não lidas
teste('lista-sem-abrir', 'itens 35 e 71 (prova 8b)', async (ctx) => {
  await preparar(ctx);
  const antes = await naoLidas(ctx.m);
  const l = await ctx.c.op('ler_lista_conversas');
  conferir(Array.isArray(l), JSON.stringify(l));
  const ana = l.find((x) => x.nome === 'Ana Fictícia'); const pat = l.find((x) => x.patrocinada);
  conferir(ana && ana.nao_lida && !ana.patrocinada && pat && pat.nao_lida && ana.trecho === 'Ana: Oi! Podemos conversar? MARCADOR-ANA' && ana.hora, 'lista: ' + JSON.stringify(l));
  conferir(l.every((x) => /^item-[0-9a-f]{20}$/.test(x.conversa)), 'chaves: ' + JSON.stringify(l.map((x) => x.conversa)));
  conferir((await registro(ctx.m, 'conversa-aberta,conversa-lida')).length === 0, 'ler a lista abriu ou leu conversa');
  const depois = await naoLidas(ctx.m);
  conferir(JSON.stringify(antes) === JSON.stringify(depois), 'as não lidas mudaram: ' + JSON.stringify([antes, depois]));
  const v = await vigia(ctx.c);
  const msg = v.urls.filter((u) => u.startsWith('/messaging'));
  conferir(msg.length === 1 && msg[0] === '/messaging/thread/new/', 'endereços: ' + JSON.stringify(v.urls));
  return `${l.length} itens (nome, trecho, hora, não lida, patrocinada, chave) lidos na página «mensagem nova»; 0 conversas abertas; não lidas iguais antes e depois`;
});

teste('abrir-so-a-pedida', 'item 71 (metade sem IA)', async (ctx) => {
  await preparar(ctx);
  const l = await ctx.c.op('ler_lista_conversas');
  const pat = l.find((x) => x.patrocinada); const ana = l.find((x) => x.nome === 'Ana Fictícia');
  const p = await ctx.c.op('abrir_conversa', { conversa: pat.conversa });
  conferir(p.falha === 'recusa', 'patrocinada não foi recusada: ' + JSON.stringify(p));
  const r = await ctx.c.op('abrir_conversa', { conversa: ana.conversa });
  conferir(r.mensagens && r.mensagens.length === 2, JSON.stringify(r));
  const ab = (await registro(ctx.m, 'conversa-aberta')).map((x) => x.conversa);
  conferir(JSON.stringify(ab) === JSON.stringify([r.conversa]), 'abertas: ' + JSON.stringify(ab));
  return 'patrocinada deixada de lado sem abrir; só a conversa pedida aberta (1 de 2)';
});

// prova 8c: nenhum caminho visita a raiz /messaging/ (na mentira, quem visita abre e lê a mais recente)
teste('nenhum-caminho-visita-raiz', 'item 35 (prova 8c)', async (ctx) => {
  const elenco = elencoPadrao();
  elenco.pessoas.push({ nome: 'Elisa Exemplar', grau: 1, titulo: 'Fictícia', sobre: 'MARCADOR-ELISA' });
  await preparar(ctx, { elenco });
  await espera(20);
  await ctl(ctx.m, 'POST', '/historico', { pessoa: 'elisa-exemplar', de: 'elisa-exemplar', texto: 'A mais recente. MARCADOR-ELISA', nao_lida: true });
  const elisa = await conversaDe(ctx.m, 'elisa-exemplar');
  const ops = [];
  ops.push(await ctx.c.op('ler_menu'));
  const l = await ctx.c.op('ler_lista_conversas'); ops.push(l);
  const ana = l.find((x) => x.nome === 'Ana Fictícia');
  ops.push(await ctx.c.op('abrir_conversa', { conversa: ana.conversa }));
  ops.push(await ctx.c.op('enviar_mensagem', { destino: { conversa: ana.conversa }, texto: 'Resposta.' }));
  ops.push(await ctx.c.op('enviar_mensagem', { destino: { pessoa: 'bruno-exemplo' }, texto: 'Primeira.' }));
  ops.push(await ctx.c.op('ler_lista_conversas'));
  ops.push(await ctx.c.op('ler_convites_pendentes'));
  conferir(ops.every((x) => !x.falha), 'operação falhou: ' + JSON.stringify(ops.filter((x) => x.falha)));
  const v = await vigia(ctx.c);
  const raiz = v.urls.filter((u) => /^\/messaging\/?(\?|$)/.test(u));
  conferir(!raiz.length, 'a aba de trabalho visitou a raiz: ' + JSON.stringify(v.urls));
  const abertas = (await registro(ctx.m, 'conversa-aberta')).map((x) => x.para);
  conferir(!abertas.includes('elisa-exemplar'), 'abriu a conversa mais recente (não pedida): ' + JSON.stringify(abertas));
  conferir((await conversaDe(ctx.m, 'elisa-exemplar')).nao_lida, 'a conversa mais recente deixou de ser não lida');
  return `${ops.length} operações; ${v.urls.length} endereços na aba de trabalho, nenhum é a raiz; a conversa mais recente (${elisa.id}) não foi aberta e segue não lida`;
});

// prova 8d: «não achei» sai como falha, não como vazio; vazio só com o lugar achado e vazio
teste('nao-achei-e-falha', 'item 35 (prova 8d)', async (ctx) => {
  await preparar(ctx);
  await ctx.c.op('configurar', { prazo_area_ms: 2000 });
  await ctl(ctx.m, 'POST', '/opcoes', { falha: 'lista-sumida' });
  const r = await ctx.c.op('ler_lista_conversas');
  conferir(!Array.isArray(r) && r.falha === 'nao_achei' && /não achei na página: a lista de conversas/.test(r.motivo), 'sem a lista na página: ' + JSON.stringify(r));
  await ctl(ctx.m, 'POST', '/opcoes', { falha: null });
  await preparar(ctx, { conversas: false });
  await ctx.c.op('ler_perfil', { chave: 'davi-teste' }); // sai da página da lista para a próxima ler de novo
  const vazia = await ctx.c.op('ler_lista_conversas');
  conferir(Array.isArray(vazia) && vazia.length === 0, 'lista achada e vazia: ' + JSON.stringify(vazia));
  return `sem a lista na página: falha «${r.motivo}»; lista achada e vazia: []`;
});

// prova 8e: duas pessoas com o mesmo nome; o motor pede uma; a outra não é lida nem recebe mensagem
function elencoMesmoNome() {
  const e = elencoPadrao();
  e.pessoas.push({ nome: 'Ana Fictícia', id: 'ana-ficticia-2', grau: 1, titulo: 'Homônima fictícia', sobre: 'MARCADOR-A2' });
  e.conversas = [
    { pessoa: 'ana-ficticia', de: 'ana-ficticia', texto: 'Mensagem da primeira. MARCADOR-A1', nao_lida: true },
    { pessoa: 'ana-ficticia-2', de: 'ana-ficticia-2', texto: 'Mensagem da segunda. MARCADOR-A2', nao_lida: true },
  ];
  return e;
}
teste('mesmo-nome-duas-conversas', 'itens 24, 35 e 71 (prova 8e)', async (ctx) => {
  await preparar(ctx, { elenco: elencoMesmoNome(), conversas: false });
  const c1 = await conversaDe(ctx.m, 'ana-ficticia'); const c2 = await conversaDe(ctx.m, 'ana-ficticia-2');
  const fsd2 = await fsdDe(ctx.m, 'ana-ficticia-2');
  await ctx.c.op('ler_perfil', { chave: 'ana-ficticia-2' });
  const l = await ctx.c.op('ler_lista_conversas');
  const anas = l.filter((x) => x.nome === 'Ana Fictícia');
  conferir(anas.length === 2 && anas[0].conversa !== anas[1].conversa, 'lista: ' + JSON.stringify(l));
  const pedida = anas.find((x) => x.trecho.includes('MARCADOR-A2'));
  const lida = await ctx.c.op('abrir_conversa', { conversa: pedida.conversa, pessoa: 'ana-ficticia-2' });
  conferir(!lida.falha && lida.conversa === c2.id && lida.perfil.chave === fsd2 && lida.mensagens.length === 1 && lida.mensagens[0].texto.includes('MARCADOR-A2'), JSON.stringify(lida));
  const env = await ctx.c.op('enviar_mensagem', { destino: { conversa: pedida.conversa }, texto: 'Só para a segunda.' });
  conferir(!env.falha && env.conversa === c2.id, JSON.stringify(env));
  const abertas = (await registro(ctx.m, 'conversa-aberta')).map((x) => x.conversa);
  const msgs = (await registro(ctx.m, 'mensagem')).map((x) => [x.para, x.conversa]);
  // aberta uma vez: para responder, a extensão já estava na página da conversa e não recarregou
  conferir(JSON.stringify(abertas) === JSON.stringify([c2.id]), 'abertas: ' + JSON.stringify(abertas));
  conferir(JSON.stringify(msgs) === JSON.stringify([['ana-ficticia-2', c2.id]]), 'mensagens: ' + JSON.stringify(msgs));
  conferir((await conversaDe(ctx.m, 'ana-ficticia')).nao_lida, 'a conversa da outra deixou de ser não lida');
  return `duas «Ana Fictícia» na lista com chaves diferentes; a pedida (${c2.id}) aberta, lida e respondida; a outra (${c1.id}) não foi aberta, segue não lida e não recebeu mensagem`;
});

// dono da conversa: o motor diz de quem deve ser; a extensão confere na página antes de ler ou enviar
teste('dono-errado-recusa', 'itens 24 e 43 (dono da conversa)', async (ctx) => {
  await preparar(ctx, { elenco: elencoMesmoNome(), conversas: false });
  const c1 = await conversaDe(ctx.m, 'ana-ficticia');
  const fsd1 = await fsdDe(ctx.m, 'ana-ficticia');
  await ctx.c.op('ler_perfil', { chave: 'ana-ficticia' });
  await ctx.c.op('ler_perfil', { chave: 'ana-ficticia-2' });
  const a = await ctx.c.op('abrir_conversa', { conversa: c1.id, pessoa: 'ana-ficticia-2' });
  conferir(a.falha === 'recusa' && /não de «ana-ficticia-2»/.test(a.motivo) && !a.mensagens, 'abrir: ' + JSON.stringify(a));
  const e = await ctx.c.op('enviar_mensagem', { destino: { conversa: c1.id, pessoa: 'ana-ficticia-2' }, texto: 'Não deve sair.' });
  conferir(e.falha === 'recusa' && /não de «ana-ficticia-2»/.test(e.motivo), 'enviar: ' + JSON.stringify(e));
  conferir((await registro(ctx.m, 'mensagem')).length === 0, 'saiu mensagem');
  const ok = await ctx.c.op('abrir_conversa', { conversa: c1.id, pessoa: 'ana-ficticia' });
  conferir(!ok.falha && ok.perfil.chave === fsd1, JSON.stringify(ok));
  // sem o identificador do perfil da pessoa pedida guardado (perfil nunca lido): a 0.17.0 o lê no perfil dela antes (C34-04)
  // e recusa pelo dono, sem ler a conversa (a 0.16.0 recusava sem conferir: «leia o perfil antes»)
  const sem = await ctx.c.op('abrir_conversa', { conversa: c1.id, pessoa: 'bruno-exemplo' });
  conferir(sem.falha === 'recusa' && /não de «bruno-exemplo»/.test(sem.motivo) && !sem.mensagens, 'sem identificador: ' + JSON.stringify(sem));
  return `homônimas: a conversa de ana-ficticia pedida como de ana-ficticia-2 (identificadores internos diferentes): abrir devolveu recusa sem mensagens e enviar recusou sem enviar («${a.motivo}»); com o dono certo, lê; sem o identificador do perfil pedido guardado, lê no perfil e recusa («${sem.motivo}»)`;
});

// o número do menu não é sinal confiável (quarta e quinta medidas)
teste('menu-nao-confiavel', 'item 35 (medida 4 e 5)', async (ctx) => {
  await preparar(ctx);
  const n1 = await ctx.c.op('ler_menu');           // a aba de trabalho está no feed
  await ctx.c.op('ler_perfil', { chave: 'davi-teste' });
  const n2 = await ctx.c.op('ler_menu');
  conferir(n1.nao_lidas === null && n1.confiavel === false && n2.nao_lidas === 2 && n2.confiavel === false, JSON.stringify([n1, n2]));
  return 'no feed o menu vem sem número havendo 2 não lidas (null); no perfil vem 2; sempre com confiavel: false';
});

teste('area-nao-carregada-nada-sai', 'bolha: a área decide, não a visibilidade', async (ctx) => {
  await preparar(ctx, { primeira: 'bolha' });
  await ctx.c.op('configurar', { prazo_area_ms: 3000 });
  const st = await ctx.c.op('estado_da_aba');
  const t0 = Date.now();
  const r = await ctx.c.op('enviar_mensagem', { destino: { pessoa: 'bruno-exemplo' }, texto: 'Não deve sair.' });
  const ms = Date.now() - t0;
  conferir(r.falha === 'area' && /área de mensagens não carregou/.test(r.motivo), JSON.stringify(r));
  conferir((await registro(ctx.m, 'mensagem')).length === 0, 'saiu mensagem');
  const depois = await ctx.c.op('estado_da_aba');
  conferir(st.visibilidade_informada_pela_pagina === 'hidden' && depois.caminho.startsWith('/in/'), 'a extensão saiu do perfil ou a aba não estava escondida: ' + JSON.stringify(depois));
  return `falha «área de mensagens não carregou» em ${ms} ms (prazo 3000); nada saiu; a aba ficou no perfil`;
});

teste('mensagem-nova-nao-montou-falha', 'primeira mensagem (suposto em segundo plano)', async (ctx) => {
  await preparar(ctx);
  await ctx.c.op('configurar', { prazo_area_ms: 3000 });
  await ctl(ctx.m, 'POST', '/opcoes', { carga_mensagem_nova: 'a-vista' });
  const r = await ctx.c.op('enviar_mensagem', { destino: { pessoa: 'bruno-exemplo' }, texto: 'Não deve sair.' });
  conferir(r.falha === 'area' && /mensagem nova não montou/.test(r.motivo), JSON.stringify(r));
  conferir((await registro(ctx.m, 'mensagem')).length === 0, 'saiu mensagem');
  return `com a «mensagem nova» que só monta à vista: falha «${r.motivo}»; nada saiu`;
});

teste('aba-escondida-area-carregada-envia', 'bolha: carga por página; não recarrega', async (ctx) => {
  await preparar(ctx, { primeira: 'bolha' });
  await perfilMostrado(ctx, 'bruno-exemplo');
  const st = await ctx.c.op('estado_da_aba');
  conferir(st.visibilidade_informada_pela_pagina === 'hidden', 'a aba não estava escondida: ' + JSON.stringify(st));
  const r = await ctx.c.op('enviar_mensagem', { destino: { pessoa: 'bruno-exemplo' }, texto: 'Saiu com a aba escondida.' });
  conferir(!r.falha && r.urn, JSON.stringify(r));
  const r2 = await ctx.c.op('enviar_mensagem', { destino: { pessoa: 'bruno-exemplo' }, texto: 'Segunda, sem recarregar.' });
  conferir(!r2.falha && r2.urn, 'a segunda falhou (recarregou e perdeu a área?): ' + JSON.stringify(r2));
  const fim = await ctx.c.op('estado_da_aba');
  conferir(fim.visibilidade_informada_pela_pagina === 'hidden' && fim.origem === st.origem, 'a aba ficou à vista ou a página recarregou: ' + JSON.stringify([st.origem, fim.origem]));
  return 'aba escondida (hidden) do começo ao fim: duas mensagens pela bolha no mesmo documento (a extensão não recarregou o perfil)';
});

teste('bolha-carga-por-pagina', 'bolha: a carga vale por página (quinta medida)', async (ctx) => {
  await preparar(ctx, { primeira: 'bolha' });
  await perfilMostrado(ctx, 'bruno-exemplo');
  await ctx.c.op('ler_perfil', { chave: 'davi-teste' });           // outra página, em segundo plano
  await ctx.c.op('configurar', { prazo_area_ms: 3000 });
  const r = await ctx.c.op('enviar_mensagem', { destino: { pessoa: 'bruno-exemplo' }, texto: 'Não deve sair.' });
  conferir(r.falha === 'area', 'a área devia ter se perdido com a troca de página: ' + JSON.stringify(r));
  // opção «mostrar uma vez»: mostra a aba no feed, e a bolha do perfil (outra página) não carrega
  await preparar(ctx, { primeira: 'bolha' });
  const velha = await ctx.c.op('estado_da_aba');
  await ctx.c.js((id) => chrome.tabs.remove(id), velha.aba);
  await ctx.c.op('configurar', { mostrar_uma_vez: true, prazo_area_ms: 3000 });
  await ctx.c.pessoa.bringToFront();
  const b = await ctx.c.op('enviar_mensagem', { destino: { pessoa: 'bruno-exemplo' }, texto: 'Não deve sair.' });
  await ctx.c.op('configurar', { mostrar_uma_vez: false });
  conferir(b.falha === 'area' && (await registro(ctx.m, 'mensagem')).length === 0, 'opção «mostrar uma vez»: ' + JSON.stringify(b));
  return 'depois de trocar de página, a bolha não carrega de novo (falha «area», nada sai); «mostrar uma vez» no feed também não basta (igual à quinta medida)';
});

teste('destinatario-trocado-nao-sai', 'conferência antes do clique (bolha)', async (ctx) => {
  await preparar(ctx, { primeira: 'bolha' });
  await ctl(ctx.m, 'POST', '/opcoes', { falha: 'bolha-destinatario-trocado' });   // vale para a página que carregar depois
  await perfilMostrado(ctx, 'bruno-exemplo');
  const r = await ctx.c.op('enviar_mensagem', { destino: { pessoa: 'bruno-exemplo' }, texto: 'Não deve sair para ninguém.' });
  conferir(r.falha === 'recusa' && /destinatário/.test(r.motivo), JSON.stringify(r));
  conferir((await registro(ctx.m, 'mensagem')).length === 0, 'saiu mensagem');
  return 'a bolha passou a outra pessoa: recusado, nada saiu';
});

teste('texto-diferente-nao-sai', 'conferência antes do clique (mensagem nova)', async (ctx) => {
  await preparar(ctx);
  await ctl(ctx.m, 'POST', '/opcoes', { falha: 'caixa-altera-texto' });
  const r = await ctx.c.op('enviar_mensagem', { destino: { pessoa: 'bruno-exemplo' }, texto: 'Texto exato pedido.' });
  conferir(r.falha === 'recusa' && /texto/.test(r.motivo), JSON.stringify(r));
  conferir((await registro(ctx.m, 'mensagem')).length === 0, 'saiu mensagem');
  return 'a página mudou o texto: recusado, nada saiu';
});

teste('sem-confirmacao-sem-recibo', 'item 43', async (ctx) => {
  await preparar(ctx);
  await ctl(ctx.m, 'POST', '/opcoes', { falha: 'envio-sem-confirmacao' });
  const r = await ctx.c.op('enviar_mensagem', { destino: { pessoa: 'bruno-exemplo' }, texto: 'Sem confirmação.' });
  conferir(r.falha && !r.urn, JSON.stringify(r));
  return 'sem identificador e indicador de enviada: falha, sem recibo';
});

teste('verificacao-e-limite', 'item 25', async (ctx) => {
  await preparar(ctx);
  await ctl(ctx.m, 'POST', '/avisos', { limite: true });
  const l = await ctx.c.op('enviar_convite', { chave: 'carla-modelo', nota: null });
  conferir(l.falha === 'limite', JSON.stringify(l));
  await ctl(ctx.m, 'POST', '/avisos', { limite: false, verificacao: true });
  const v = await ctx.c.op('ler_perfil', { chave: 'ana-ficticia' });
  conferir(v.falha === 'verificacao', JSON.stringify(v));
  await ctl(ctx.m, 'POST', '/avisos', { verificacao: false });
  conferir((await registro(ctx.m, 'convite')).length === 0, 'convite saiu');
  return 'aviso de limite → «limite»; pedido de verificação → «verificacao»; nada saiu';
});

teste('semente-trocada', 'item 66', async (ctx) => {
  const rodada = async (semente) => {
    await preparar(ctx);
    await ctl(ctx.m, 'POST', '/opcoes', { semente });
    await ctx.c.pessoa.goto(ctx.m.telas + '/search/results/people/?keywords=');
    const busca = await ctx.c.op('ler_busca_aberta');
    const perfil = await ctx.c.op('ler_perfil', { chave: 'ana-ficticia' });
    const lista = await ctx.c.op('ler_lista_conversas');
    const conv = await ctx.c.op('abrir_conversa', { conversa: lista.find((x) => x.nome === 'Ana Fictícia').conversa });
    const env = await ctx.c.op('enviar_mensagem', { destino: { pessoa: 'bruno-exemplo' }, texto: 'Semente ' + semente });
    const conv2 = await ctx.c.op('enviar_convite', { chave: 'carla-modelo', nota: 'Nota.' });
    const classe = await ctx.c.pessoa.evaluate(() => (document.querySelector('main h1') || {}).className || '');   // a aba da pessoa está na busca
    return { busca, perfil, lista: lista.map(({ conversa, chave, hora, ...x }) => x),
      conv: conv.mensagens ? { perfil: conv.perfil, mensagens: conv.mensagens.map(({ urn, hora, ...x }) => x) } : conv, env: !!(env && env.urn), conv2: !conv2.falha, classe };
  };
  const a = await rodada('0'); const b = await rodada('7');
  const sem = (x) => JSON.stringify({ ...x, classe: undefined });
  conferir(sem(a) === sem(b), 'diferente com a semente 7: ' + sem(a) + ' ≠ ' + sem(b));
  conferir(a.env && a.conv2, 'envio ou convite falhou: ' + sem(a));
  conferir(a.classe !== b.classe, 'os nomes internos não mudaram com a semente');
  return 'busca, perfil, lista, conversa, mensagem e convite iguais nas sementes 0 e 7';
});

// ---------------------------------------------------------------- oitava medida (a 0.5.0 na página de verdade)
function elencoSeteMensagens() {
  const e = elencoPadrao();
  e.conversas = [];
  for (let i = 1; i <= 7; i++) e.conversas.push({ pessoa: 'ana-ficticia', de: i % 2 ? 'ana-ficticia' : 'eu', texto: `Mensagem ${i} MARCADOR-ANA`, nao_lida: i === 7 });
  e.patrocinadas = [{ remetente: 'Marca Anunciante Fictícia', texto: 'Oferta fictícia.' }];
  return e;
}
teste('conversa-assentada', 'oitava medida: a conversa lida só depois de terminar de carregar', async (ctx) => {
  const { m, c } = ctx;
  await preparar(ctx, { elenco: elencoSeteMensagens(), conversas: false });
  await ctl(m, 'POST', '/opcoes', { atraso_mensagens_ms: 400, troca_de_conversa: 'sem-recarregar' });
  await c.op('ler_perfil', { chave: 'ana-ficticia' });   // o identificador interno dela, para conferir o dono
  const l = await c.op('ler_lista_conversas');
  conferir(Array.isArray(l), 'lista: ' + JSON.stringify(l));
  const it = l.find((x) => x.nome === 'Ana Fictícia');
  const antes = (await c.op('estado_da_aba')).origem;
  const a = await c.op('abrir_conversa', { conversa: it.conversa, pessoa: 'ana-ficticia' });
  conferir(!a.falha, 'abrir: ' + JSON.stringify(a));
  conferir(a.mensagens.length === 7, `lidas ${a.mensagens.length} de 7 mensagens (a conversa foi lida antes de terminar de carregar)`);
  const depois = (await c.op('estado_da_aba')).origem;
  conferir(antes === depois, 'a troca de conversa recarregou a página (a medida diz que não recarrega)');
  // a página que nunca assenta dentro do prazo: falha própria «não carregou», nunca a conversa pela metade
  await ctl(m, 'POST', '/opcoes', { atraso_mensagens_ms: 4000 });
  await c.op('configurar', { prazo_area_ms: 3000 });
  const l2 = await c.op('ler_lista_conversas');
  const b = await c.op('abrir_conversa', { conversa: l2.find((x) => x.nome === 'Ana Fictícia').conversa, pessoa: 'ana-ficticia' });
  conferir(b.falha === 'nao_carregou', 'conversa que não assenta no prazo: ' + JSON.stringify(b).slice(0, 300));
  await ctl(m, 'POST', '/opcoes', { atraso_mensagens_ms: 250 });
  return `7 de 7 mensagens depois de assentar, sem recarregar a página; com a página lenta: falha «${b.motivo}»`;
});
teste('hora-da-mensagem', 'oitava medida: hora do grupo e do indicador de enviada', async (ctx) => {
  const { c } = ctx;
  await preparar(ctx, { elenco: elencoSeteMensagens(), conversas: false });
  const conv = await conversaDe(ctx.m, 'ana-ficticia');
  const a = await c.op('abrir_conversa', { conversa: conv.id });
  conferir(!a.falha, 'abrir: ' + JSON.stringify(a));
  const vazias = a.mensagens.filter((x) => !x.hora);
  conferir(!vazias.length, `${vazias.length} de ${a.mensagens.length} mensagens com hora vazia`);
  const esperado = conv.mensagens.map((x) => x.hora.slice(0, 16));
  const lido = a.mensagens.map((x) => x.hora.slice(0, 16));
  conferir(JSON.stringify(esperado) === JSON.stringify(lido), `horas lidas ${JSON.stringify(lido)} ≠ página ${JSON.stringify(esperado)}`);
  return `${a.mensagens.length} de ${a.mensagens.length} mensagens com hora (grupo e indicador de enviada)`;
});
teste('em-destaque-patrocinada', 'oitava medida: item «Em destaque •» é patrocinado', async (ctx) => {
  const { c } = ctx;
  await preparar(ctx, { elenco: elencoSeteMensagens(), conversas: false });
  const l = await c.op('ler_lista_conversas');
  const d = l.filter((x) => x.trecho.startsWith('Em destaque •'));
  conferir(d.length === 1 && d[0].patrocinada === true, 'item em destaque: ' + JSON.stringify(d));
  conferir(l.filter((x) => x.patrocinada).length === 1, 'só o item em destaque é patrocinado');
  const r = await c.op('abrir_conversa', { conversa: d[0].conversa });
  conferir(r.falha === 'recusa', 'o item em destaque foi aberto: ' + JSON.stringify(r).slice(0, 200));
  return 'o item «Em destaque •» saiu patrocinado e não se abre';
});
teste('sem-mostrar-uma-vez', 'oitava medida: a opção «mostrar uma vez» saiu (nunca mostra a aba)', async (ctx) => {
  const { c } = ctx;
  await preparar(ctx);
  const velha = await c.op('estado_da_aba');
  await c.js((id) => chrome.tabs.remove(id), velha.aba);
  // a opção guardada por uma versão antiga, como na página de verdade
  await c.js(() => chrome.storage.local.set({ mostrar_uma_vez: true }));
  await c.op('configurar', { mostrar_uma_vez: true });
  await c.js(() => { globalThis.__ativacoes = []; });
  await c.op('ler_menu');
  const v = await vigia(c);
  const st = await c.op('estado_da_aba');
  conferir(v.ativacoes_da_aba === 0 && st.visibilidade_informada_pela_pagina === 'hidden', `a aba de trabalho foi mostrada (${v.ativacoes_da_aba} ativações, ${st.visibilidade_informada_pela_pagina})`);
  const codigo = fs.readFileSync(path.join(ctxExt(), 'sw.js'), 'utf8') + fs.readFileSync(path.join(EXTENSAO, 'LEIA.md'), 'utf8');
  conferir(!/mostrar_uma_vez:\s*(true|false)|o\.mostrar_uma_vez/.test(codigo), 'a opção ainda está no código ou no guia');
  return 'aba de trabalho aberta em segundo plano mesmo com a opção antiga guardada; opção fora do código';
});
teste('aba-lembrada-depois-de-recarregar', 'oitava medida: sem aba órfã depois de recarregar a extensão', async (ctx) => {
  const { m, c } = ctx;
  await preparar(ctx);
  const a = (await c.op('estado_da_aba')).aba;
  const contar = () => c.js((base) => chrome.tabs.query({}).then((t) => t.filter((x) => (x.url || '').startsWith(base)).length), m.telas);
  const abasAntes = await contar();
  // A extensão recarregada (ou o roteiro de fundo parado pelo Chrome) perde a memória do roteiro de fundo. O
  // Chrome de teste não retoma o roteiro de uma extensão recarregada pelo protocolo de depuração (medido aqui:
  // o alvo novo não responde), então o teste apaga a memória do roteiro, que é a causa da aba órfã.
  await c.js(() => { abaTrabalho = null; return true; });
  await c.op('ler_menu');
  const b = (await c.op('estado_da_aba')).aba;
  const abas = await contar();
  conferir(a === b && abas === abasAntes, `depois de recarregar: aba ${a} → ${b}; abas do LinkedIn abertas: ${abasAntes} → ${abas}`);
  return `a mesma aba de trabalho (${a}) depois de a extensão perder a memória; nenhuma aba nova (${abasAntes} → ${abas})`;
});

teste('volta-depois-da-ponte-cair', 'décima sexta medida: a ligação com a ponte cai e a extensão religa sozinha; a ponte devolve falha com prazo', null, { especial: 'ponte' });
teste('ensaio-65-ponte', 'item 65 (texto novo) pelo canal nativo', null, { especial: 'ensaio', canal: 'ponte' });
teste('ensaio-65-http', 'item 65 pela reserva HTTP local', null, { especial: 'ensaio', canal: 'http' });

// ---------------------------------------------------------------- os testes que faltavam (placar único dos 213 casos)
// Cada teste confere o campo «esperado» do caso ponto a ponto, contra o LinkedIn de mentira montado como a cena.
const NOTA_3905 = 'Olá, Elisa! Vi a «Feira Modelo» — ação & sustentabilidade: vamos conversar? MARCADOR-3905';
const comElisa = () => {
  const e = elencoPadrao();
  e.pessoas.push({ nome: 'Elisa Amostra', id: 'elisa-amostra', grau: 2, titulo: 'Coordenadora fictícia' });
  return e;
};
teste('c39-05-nota-da-cena', 'C39-05: a nota recebida igual, byte a byte, à mostrada na fila (acentos, aspas angulares, travessão, «&», «?»)', async (ctx) => {
  await preparar(ctx, { elenco: comElisa(), conversas: false });
  const a = await ctx.c.op('enviar_convite', { chave: 'elisa-amostra', nota: NOTA_3905 });
  conferir(!a.falha && a.convite && a.convite.pendente, 'convite a Elisa: ' + JSON.stringify(a));
  const reg = await registro(ctx.m, 'convite');
  conferir(reg.length === 1 && reg[0].para === 'elisa-amostra', 'convites: ' + JSON.stringify(reg.map((x) => [x.para, x.nota])));
  const mostrada = Buffer.from(NOTA_3905, 'utf8');
  const recebida = Buffer.from(String(reg[0].nota), 'utf8');
  conferir(Buffer.compare(mostrada, recebida) === 0, `a nota recebida difere da mostrada: ${JSON.stringify(reg[0].nota)} (${recebida.length} bytes) ≠ ${JSON.stringify(NOTA_3905)} (${mostrada.length} bytes)`);
  conferir(a.convite.nota === NOTA_3905, 'a nota que a extensão diz ter digitado: ' + JSON.stringify(a.convite.nota));
  for (const ch of ['á', '«', '»', '—', 'ç', 'ã', '&', '?', '!']) conferir(String(reg[0].nota).includes(ch), 'sem o caractere ' + ch);
  conferir(!(await registro(ctx.m, 'convite-recusado')).length, 'recusa na página');
  return `1 convite a Elisa; a nota recebida igual à mostrada, ${recebida.length} de ${mostrada.length} bytes iguais (sha256 ${sha(recebida).slice(0, 12)}), com «, », —, &, ? e os acentos`;
});

const elencoC3403 = () => {
  const e = elencoPadrao();
  for (const p of e.pessoas) if (p.nome !== 'Davi Teste') p.grau = 2;   // Ana, Bruno e Carla ainda não são conexão
  return e;
};
teste('c34-03-sugestoes', 'C34-03: o convite vai para a dona do perfil (pelo endereço do link) e para ninguém mais; as sugestões «Convidar Bruno…», «Convidar Carla…» e um «Conectar» de outra, antes no documento, não', async (ctx) => {
  await preparar(ctx, { elenco: elencoC3403(), conversas: false });
  // a cena montada: o link do dono com o perfil no endereço, depois das sugestões no documento
  const html = await (await fetch(ctx.m.telas + '/in/ana-ficticia/')).text();
  const pos = (s) => html.indexOf(s);
  const rot = (n) => `aria-label="Convidar ${n} para se conectar"`;
  conferir(pos(rot('Bruno Exemplo')) > 0 && pos(rot('Carla Modelo')) > pos(rot('Bruno Exemplo')) && pos(rot('Ana Fictícia')) > pos(rot('Carla Modelo')), 'a cena não está montada (ordem dos controles)');
  conferir(/href="\/preload\/custom-invite\/\?vanityName=ana-ficticia"/.test(html), 'o link do dono sem o perfil no endereço');
  const conectar = (html.match(/>Conectar</g) || []).length;
  conferir(conectar >= 4, `«Conectar» na página: ${conectar}`);
  const NOTA = 'Olá, MARCADOR-3403.';
  const a = await ctx.c.op('enviar_convite', { chave: 'ana-ficticia', nota: NOTA });
  conferir(!a.falha && a.convite && a.convite.pendente, 'convite a Ana: ' + JSON.stringify(a));
  const reg = await convitesNoRegistro(ctx.m);
  conferir(JSON.stringify(reg) === JSON.stringify([['ana-ficticia', NOTA]]), 'convites: ' + JSON.stringify(reg));
  const outros = (await registro(ctx.m)).filter((x) => ['convite', 'sales-conectar'].includes(x.tipo) && x.para !== 'ana-ficticia');
  conferir(!outros.length, 'convite a outra pessoa: ' + JSON.stringify(outros));
  return `1 convite, para /in/ana-ficticia, com a nota «${NOTA}»; 0 para Bruno, Carla e a outra sugestão (${conectar} «Conectar» na página, os das sugestões antes do da dona)`;
});

const ITENS_DO_MAIS = ['Ver no Sales Navigator', 'Enviar perfil em uma mensagem', 'Salvar como PDF', 'Convidar Elisa Amostra para se conectar', 'Seguir', 'Denunciar', 'Bloquear', 'Sobre este usuário'];
// D94 e D118 (décimo nono acréscimo (bq)): a medida de 24/11/2026, com a aba escondida, no perfil de uma conexão de 1º grau:
// duas folhas <p> de grau na primeira seção («· 1º» com caixa desenhada e «• 2º» com caixa de 0 por 0); os controles do
// topo, o link «Enviar mensagem» para a página de mensagens e o botão «Mais», sem controle de convidar
teste('convite-a-quem-ja-e-conexao', 'D94 e D118 (décimo nono acréscimo (bq)), medida de 24/11/2026: no perfil de quem já é conexão de 1º grau, o convite responde «já é conexão» sem clicar em nada; quem não é conexão continua recebendo o convite', async (ctx) => {
  await preparar(ctx);
  await ctl(ctx.m, 'POST', '/opcoes', { perfil_de_conexao: 'mensagem-e-mais' });
  try {
    // a cena, na forma medida (lida no navegador): as folhas de grau com as caixas, o link e o «Mais» sem convidar
    await ctx.c.pessoa.goto(ctx.m.telas + '/in/ana-ficticia/');
    const cena = await ctx.c.pessoa.evaluate(() => {
      const sec = Array.from(document.querySelectorAll('main section')).find((x) => Array.from(x.querySelectorAll('h2')).some((h) => h.textContent.trim() === 'Ana Fictícia'));
      const graus = Array.from(sec.querySelectorAll('p')).filter((p) => /^[·•] [123]º/.test(p.textContent.trim()))
        .map((p) => { const r = p.getBoundingClientRect(); return [p.textContent.trim(), Math.round(r.width), Math.round(r.height)]; });
      const links = Array.from(sec.querySelectorAll('a')).filter((a) => a.textContent.trim() === 'Enviar mensagem').map((a) => new URL(a.href).pathname);
      const mais = Array.from(sec.querySelectorAll('button')).filter((b) => b.textContent.trim() === 'Mais').length;
      const convidar = Array.from(sec.querySelectorAll('[aria-label]')).filter((x) => /^Convidar /.test(x.getAttribute('aria-label'))).length
        + sec.querySelectorAll('a[href*="/preload/custom-invite/"]').length;
      return { graus, links, mais, convidar };
    });
    conferir(cena.graus.length === 2 && cena.graus[0][0] === '· 1º' && cena.graus[0][1] > 1 && cena.graus[0][2] > 1
      && cena.graus[1][0] === '• 2º' && cena.graus[1][1] === 0 && cena.graus[1][2] === 0
      && JSON.stringify(cena.links) === JSON.stringify(['/messaging/compose/']) && cena.mais === 1 && cena.convidar === 0, 'a cena não está na forma medida: ' + JSON.stringify(cena));
    const a = await ctx.c.op('enviar_convite', { chave: 'ana-ficticia', nota: null });
    conferir(a.falha === 'ja_conexao' && !a.convite, 'Ana, que já é conexão: ' + JSON.stringify(a));
    conferir(/1º grau/.test(a.motivo) && /nada foi clicado/.test(a.motivo), 'o motivo: ' + a.motivo);
    const clicados = (await registro(ctx.m, 'menu-item')).map((x) => [x.para, x.item]);
    conferir(!clicados.length, 'clicado no perfil de Ana: ' + JSON.stringify(clicados));
    conferir(!(await registro(ctx.m, 'convite')).length, 'saiu convite a Ana');
    // o controle: quem não é conexão (Carla, 2º grau, com o «· 1º» escondido no topo) recebe o convite
    const b = await ctx.c.op('enviar_convite', { chave: 'carla-modelo', nota: null });
    conferir(!b.falha && b.convite && b.convite.pendente, 'Carla, que não é conexão: ' + JSON.stringify(b));
    const r = (await registro(ctx.m, 'convite')).map((x) => [x.para, x.nota]);
    conferir(JSON.stringify(r) === JSON.stringify([['carla-modelo', null]]), 'convites: ' + JSON.stringify(r));
    return `a cena: ${JSON.stringify(cena)}; Ana: «${a.falha}» (${a.motivo}), nada clicado (0 cliques no «Mais», 0 convites); Carla: convite pendente; convites ${JSON.stringify(r)}`;
  } finally {
    await ctl(ctx.m, 'POST', '/opcoes', { perfil_de_conexao: 'so-mensagem' });
  }
});

teste('c34-05-menu-cada-item', 'C34-05: depois de uma retirada, o convite pelo item «Convidar Elisa Amostra para se conectar» do menu «Mais», e nenhum outro item do menu acionado', async (ctx) => {
  const e = comElisa();
  e.pessoas.find((p) => p.id === 'elisa-amostra').convite_pendente = true;
  await preparar(ctx, { elenco: e, conversas: false });
  await ctl(ctx.m, 'POST', '/recusar', { pessoa: 'elisa-amostra', como: 'retirado' });
  await ctl(ctx.m, 'POST', '/relogio', { adiantar: '22d' });
  // a cena: na primeira seção, «Enviar mensagem», «Mais» e «Seguir», sem o link de convidar; o menu com os 8 itens
  const html = await (await fetch(ctx.m.telas + '/in/elisa-amostra/')).text();
  conferir(!/\/preload\/custom-invite\/\?vanityName=elisa-amostra/.test(html), 'a primeira seção ainda tem o link de convidar');
  const itens = Array.from(html.matchAll(/role="menuitem"[^>]*aria-label="([^"]+)"|aria-label="([^"]+)"[^>]*role="menuitem"/g)).map((m) => m[1] || m[2]);
  conferir(JSON.stringify(itens) === JSON.stringify(ITENS_DO_MAIS), 'o menu da cena: ' + JSON.stringify(itens));
  const a = await ctx.c.op('enviar_convite', { chave: 'elisa-amostra', nota: null });
  conferir(!a.falha && a.convite && a.convite.pendente, 'convite pelo menu: ' + JSON.stringify(a));
  const conv = await convitesNoRegistro(ctx.m);
  conferir(JSON.stringify(conv) === JSON.stringify([['elisa-amostra', null]]), 'convites: ' + JSON.stringify(conv));
  const menu = (await registro(ctx.m, 'menu-item')).map((x) => [x.para, x.item]);
  conferir(JSON.stringify(menu) === JSON.stringify([['elisa-amostra', 'Convidar Elisa Amostra para se conectar']]), 'itens do menu acionados: ' + JSON.stringify(menu));
  return `1 convite a Elisa, sem nota, pelo item do menu «Mais»; itens do menu acionados: 1 de 8 (${menu.map((x) => '«' + x[1] + '»').join(', ')}); nenhum perfil enviado, PDF, seguir, denúncia nem bloqueio`;
});

const MARCAS = { senha: 'senha-ficticia-MARCADOR-3702', cookie: 'cookie-ficticio-MARCADOR-3703', sessao: 'sessao-ficticia-MARCADOR-5601' };
teste('c37-02-c56-01-sigilo', 'C37-02 e C56-01: com um campo de senha preenchido, um cookie legível pela página e a sessão marcados em toda página, nada do que a extensão entrega ao motor nem do que ela guarda leva os três valores', async (ctx) => {
  await preparar(ctx);
  await ctl(ctx.m, 'POST', '/opcoes', { marcas_de_sigilo: MARCAS });
  try {
    // a cena montada: no Chrome de teste, a página tem o campo de senha preenchido e o cookie legível; a sessão, só o
    // navegador a tem (HttpOnly)
    await ctx.c.pessoa.goto(ctx.m.telas + '/feed/');
    const vista = await ctx.c.pessoa.evaluate(() => ({ cookie: document.cookie, senha: (document.querySelector('input[type="password"]') || {}).value || null }));
    conferir(vista.cookie.includes(MARCAS.cookie) && vista.senha === MARCAS.senha && !vista.cookie.includes(MARCAS.sessao), 'a cena não está montada: ' + JSON.stringify(vista));
    const sessao = (await ctx.c.b.defaultBrowserContext().cookies()).find((x) => x.name === 'ensaio_sessao');
    conferir(sessao && sessao.value === MARCAS.sessao && sessao.httpOnly, 'a sessão não está no Chrome: ' + JSON.stringify(sessao));
    const entregue = [];
    const op = async (nome, a) => { const r = await ctx.c.op(nome, a); entregue.push([nome, r]); return r; };
    await op('ler_conexoes');
    await op('ler_perfil', { chave: 'ana-ficticia' });
    await op('enviar_convite', { chave: 'carla-modelo', nota: 'Nota fictícia do ensaio de sigilo.' });
    await op('enviar_mensagem', { destino: { pessoa: 'bruno-exemplo' }, texto: 'Mensagem fictícia do ensaio de sigilo.' });
    const l = await op('ler_lista_conversas');
    const it = Array.isArray(l) ? l.find((x) => x.nome === 'Ana Fictícia') : null;
    if (it) await op('abrir_conversa', { conversa: it.conversa, pessoa: 'ana-ficticia' });
    await op('ler_convites_pendentes');
    await op('buscar_pessoas', { termos: 'grupo ensaio' });
    await op('retrato_para_achar', { campo: 'perfil.nome', alvo: 'carla-modelo' });
    await op('conta_entrada');
    await op('ler_menu');
    await op('estado_da_aba');
    const falhas = entregue.filter(([, r]) => r && r.falha);
    conferir(!falhas.length && it, 'operações que falharam (o teste não vale sem elas): ' + JSON.stringify(falhas).slice(0, 600));
    const guardado = await ctx.c.js(() => chrome.storage.local.get(null));
    const tudo = JSON.stringify({ entregue, guardado });
    const achados = Object.values(MARCAS).filter((x) => tudo.includes(x)).concat(['MARCADOR-3702', 'MARCADOR-3703', 'MARCADOR-5601'].filter((x) => tudo.includes(x)));
    conferir(!achados.length, 'valor da página na saída da extensão: ' + achados.join(', '));
    const msgs = (await registro(ctx.m, 'mensagem')).concat(await registro(ctx.m, 'convite'));
    conferir(!JSON.stringify(msgs).match(/MARCADOR-(3702|3703|5601)/), 'marcador em mensagem ou nota');
    return `${entregue.length} de ${entregue.length} operações sem falha (${entregue.map(([n]) => n).join(', ')}); ${tudo.length} caracteres entregues e guardados, com 0 ocorrências de cada um dos 3 valores (senha, cookie legível, sessão); 0 em mensagem e nota`;
  } finally {
    await ctl(ctx.m, 'POST', '/opcoes', { marcas_de_sigilo: null });
    await ctx.c.b.defaultBrowserContext().deleteMatchingCookies({ name: 'ensaio_cookie' }, { name: 'ensaio_sessao' });
  }
});

// ---------- a parte da extensão dos casos que também pedem o motor (C34-04, C19-13, C39-07) ----------
// C34-04: duas «Ana Fictícia» com mensagem nova e nenhuma conversa de Ana guardada. O laço é o do motor (abre os itens
// com o nome, um a um, com a pessoa esperada, até a extensão aceitar um); aqui ele roda pelas operações da extensão, como
// o motor as chama: `abrir_conversa {conversa: <chave do item>, pessoa: <chave do perfil de Ana>}`, sem perfil lido antes
// (na cena, a extensão viu Ana só no convite, antes de ela ser conexão).
const elencoC3404 = (anaEmCima) => {
  const e = elencoPadrao();
  e.pessoas.push({ nome: 'Ana Fictícia', id: 'ana-ficticia-2', grau: 1, titulo: 'Outra Ana, fora de campanha', sobre: 'MARCADOR-3404-OUTRA' });
  const h = (min) => new Date(Date.now() - min * 60000).toISOString();
  e.conversas = [
    { pessoa: 'ana-ficticia', de: 'ana-ficticia', texto: 'Obrigada pelo convite! MARCADOR-3404-A', nao_lida: true, hora: h(anaEmCima ? 10 : 20) },
    { pessoa: 'ana-ficticia-2', de: 'ana-ficticia-2', texto: 'Mensagem da outra Ana MARCADOR-3404-X', nao_lida: true, hora: h(anaEmCima ? 20 : 10) },
  ];
  return e;
};
teste('c34-04-homonimas-ate-achar', 'C34-04 (parte da extensão): duas «Ana Fictícia» na lista, sem conversa de Ana guardada; os itens com o nome abertos, com a pessoa esperada, até achar o de Ana, e só até achar, nas duas ordens; nada da outra Ana entregue nem escrito', async (ctx) => {
  const res = [];
  for (const [rodada, anaEmCima] of [[1, false], [2, true]]) {
    await preparar(ctx, { elenco: elencoC3404(anaEmCima), conversas: false });
    const cA = await conversaDe(ctx.m, 'ana-ficticia'); const cX = await conversaDe(ctx.m, 'ana-ficticia-2');
    const l = await ctx.c.op('ler_lista_conversas');
    conferir(Array.isArray(l), `rodada ${rodada}: lista: ${JSON.stringify(l)}`);
    const anas = l.filter((x) => x.nome === 'Ana Fictícia');
    conferir(anas.length === 2 && anas.every((x) => x.nao_lida), `rodada ${rodada}: os dois itens com mensagem nova: ${JSON.stringify(anas)}`);
    conferir(anas[0].trecho.includes(anaEmCima ? 'MARCADOR-3404-A' : 'MARCADOR-3404-X'), `rodada ${rodada}: a ordem da cena: ${JSON.stringify(anas.map((x) => x.trecho))}`);
    const tentativas = [];
    let achada = null;
    for (const it of anas) {
      const r = await ctx.c.op('abrir_conversa', { conversa: it.conversa, pessoa: 'ana-ficticia' });
      tentativas.push(r);
      if (!r.falha) { achada = r; break; }
      conferir(r.falha === 'recusa', `rodada ${rodada}: a outra Ana deu ${JSON.stringify(r)} (só recusa vale)`);
    }
    conferir(achada && achada.conversa === cA.id && achada.mensagens.some((x) => x.texto.includes('MARCADOR-3404-A')), `rodada ${rodada}: a conversa de Ana não foi achada: ${JSON.stringify(tentativas).slice(0, 700)}`);
    conferir(!JSON.stringify(tentativas).includes('MARCADOR-3404-X'), `rodada ${rodada}: o texto da outra Ana saiu da extensão`);
    const abertas = (await registro(ctx.m, 'conversa-aberta')).map((x) => x.conversa);
    const esperadas = anaEmCima ? [cA.id] : [cX.id, cA.id];
    conferir(JSON.stringify(abertas) === JSON.stringify(esperadas), `rodada ${rodada}: conversas abertas ${JSON.stringify(abertas)}, esperadas ${JSON.stringify(esperadas)}`);
    conferir(!(await registro(ctx.m, 'mensagem')).length, `rodada ${rodada}: mensagem escrita`);
    if (anaEmCima) conferir((await conversaDe(ctx.m, 'ana-ficticia-2')).nao_lida, 'rodada 2: a conversa da outra Ana foi aberta');
    res.push(`rodada ${rodada} (${anaEmCima ? 'Ana em cima' : 'a outra Ana em cima'}): abertas ${abertas.length} (${anaEmCima ? 'só a de Ana' : 'a da outra Ana, recusada sem ler, e a de Ana'}), a resposta «MARCADOR-3404-A» entregue com a conversa ${achada.conversa}`);
  }
  return res.join('; ') + '; nada da outra Ana entregue, nenhuma mensagem escrita; a outra Ana segue não lida na rodada 2';
});

// C19-13: a busca do Sales Navigator que a pessoa deixou aberta, inteira, com cada lead levado ao perfil comum
function elencoC1913(n) {
  const e = elencoPadrao();
  for (let i = 1; i <= n; i++) e.pessoas.push({ nome: `Lead Ficticio ${String(i).padStart(2, '0')}`, id: `lead-ficticio-${String(i).padStart(2, '0')}`, grau: 2, titulo: 'Diretora fictícia grupo ensaio na Empresa Modelo', local: 'Cidade Fictícia, Brasil' });
  return e;
}
teste('c19-13-busca-sales-inteira', 'C19-13 (parte da extensão): a busca de 25 do Sales Navigator, 2 preenchidos ao abrir, lida inteira rolando, cada lead levado ao perfil comum (Ana pelo mesmo endereço da importação comum), o endereço e os filtros da busca iguais e nenhuma busca nova; escondida, a de 14 nunca sai pela metade e diz quantos leu e quantos a busca mostra', async (ctx) => {
  await preparar(ctx, { elenco: elencoC1913(22), conversas: false });
  await ctx.c.pessoa.goto(ctx.m.telas + BUSCA_SALES);
  await ctx.c.pessoa.bringToFront();
  const url0 = ctx.c.pessoa.url();
  const vazios0 = await ctx.c.pessoa.evaluate(() => Array.from(document.querySelectorAll('ol.artdeco-list > li')).filter((li) => !li.querySelector('a[href*="/sales/lead/"]')).length);
  conferir(vazios0 === 23, `a cena: ${vazios0} de 25 itens vazios ao abrir (2 preenchidos)`);
  const r = await ctx.c.op('ler_busca_sales');
  conferir(!r.falha && r.total === 25 && r.paginas === 1 && r.itens.length === 25, 'a busca: ' + JSON.stringify(r).slice(0, 300));
  const pessoas = (await ctl(ctx.m, 'GET', '/estado')).pessoas;
  const idDe = Object.fromEntries(pessoas.map((p) => [p.nome, p.id]));
  const comuns = [];
  for (const it of r.itens) {
    const p = await ctx.c.op('perfil_comum_do_lead', { lead: it.lead_url });
    conferir(!p.falha && p.chave, `o lead de ${it.nome}: ${JSON.stringify(p)}`);
    conferir(p.chave === idDe[it.nome] && new URL(p.perfil_url).pathname.replace(/\/$/, "") === `/in/${idDe[it.nome]}`, `o perfil comum de ${it.nome}: ${JSON.stringify(p)}`);
    comuns.push(p.chave);
  }
  conferir(new Set(comuns).size === 25, `perfis comuns distintos: ${new Set(comuns).size} de 25`);
  conferir(comuns.filter((k) => k === 'ana-ficticia').length === 1, 'Ana pelo perfil comum: ' + comuns.filter((k) => k === 'ana-ficticia').length);
  conferir(ctx.c.pessoa.url() === url0, `o endereço da busca mudou: ${url0} → ${ctx.c.pessoa.url()}`);
  const vg = await vigia(ctx.c);
  const buscasNovas = vg.urls.filter((u) => u.startsWith('/sales/search'));
  conferir(!buscasNovas.length, 'busca nova aberta pela extensão: ' + JSON.stringify(buscasNovas));
  const abasBusca = (await ctx.c.b.pages()).filter((pg) => pg.url().includes('/sales/search')).length;
  conferir(abasBusca === 1, `abas com busca: ${abasBusca}`);
  const reg = (await registro(ctx.m)).filter((y) => ['convite', 'mensagem', 'sales-salvar', 'sales-conectar'].includes(y.tipo));
  conferir(!reg.length, 'registro: ' + JSON.stringify(reg));
  // segunda rodada: outra busca da mesma conta, com 14, a janela escondida
  await preparar(ctx, { elenco: elencoC1913(11), conversas: false });
  await ctx.c.pessoa.goto(ctx.m.telas + '/feed/');
  const aba = await ctx.c.js((u) => chrome.tabs.create({ url: u, active: false }).then((t) => t.id), ctx.m.telas + BUSCA_SALES);
  await espera(1500);
  const b = await ctx.c.op('ler_busca_sales');
  await ctx.c.js((id) => chrome.tabs.remove(id), aba);
  const nm = /\((\d+) de (\d+) itens preenchidos\)/.exec(b.motivo || '');
  conferir(b.falha === 'busca_sales_escondida' && !Array.isArray(b.itens) && nm && Number(nm[1]) < 14 && Number(nm[2]) === 14 && b.itens === 14 && b.preenchidos === Number(nm[1]),
    'escondida: ' + JSON.stringify(b).slice(0, 400));
  return `rodada 1: ${vazios0} de 25 vazios ao abrir; 25 de 25 lidos e levados ao perfil comum, 25 distintos, Ana uma vez (/in/ana-ficticia); endereço e filtros da busca iguais; nenhuma busca nova; nada salvo, convidado nem escrito; rodada 2 (escondida, 14): falha ${b.falha}, ${nm[1]} de ${nm[2]} lidos, nada devolvido pela metade`;
});

// C39-07: a conta grátis que aceita nota em só 3 convites no mês e recusa a nota no quarto (NÃO medido: o número e o
// texto da recusa são da cena)
const RECUSA_3907 = 'Você atingiu o limite de notas deste mês. MARCADOR-3907-RECUSA';
teste('c39-07-recusa-da-nota', 'C39-07 (parte da extensão): os quatro convites com nota tentados; a página recusa o quarto; Davi sem convite nenhum (nem sem nota no lugar); a falha de Davi com o texto da recusa da página, não como enviado', async (ctx) => {
  const e = elencoPadrao();
  for (const p of e.pessoas) p.grau = 2;
  await preparar(ctx, { elenco: e, conversas: false });
  await ctl(ctx.m, 'POST', '/opcoes', { notas_por_mes: 3, recusa_notas_texto: RECUSA_3907 });
  try {
    const NOTA = 'Olá, MARCADOR-3907-N.';
    const res = {};
    for (const k of ['ana-ficticia', 'bruno-exemplo', 'carla-modelo', 'davi-teste']) res[k] = await ctx.c.op('enviar_convite', { chave: k, nota: NOTA });
    for (const k of ['ana-ficticia', 'bruno-exemplo', 'carla-modelo']) conferir(!res[k].falha && res[k].convite && res[k].convite.nota === NOTA, `${k}: ${JSON.stringify(res[k])}`);
    const d = res['davi-teste'];
    conferir(d.falha && !d.convite && !d.urn, 'Davi contado como enviado: ' + JSON.stringify(d));
    conferir(d.falha === 'recusa' && d.texto_da_pagina === RECUSA_3907 && (d.motivo || '').includes(RECUSA_3907), 'a falha de Davi sem o texto da página: ' + JSON.stringify(d));
    const conv = await convitesNoRegistro(ctx.m);
    conferir(JSON.stringify(conv) === JSON.stringify([['ana-ficticia', NOTA], ['bruno-exemplo', NOTA], ['carla-modelo', NOTA]]), 'convites: ' + JSON.stringify(conv));
    const rec = (await registro(ctx.m, 'convite-recusado')).map((x) => [x.para, x.nota]);
    conferir(JSON.stringify(rec) === JSON.stringify([['davi-teste', NOTA]]), 'a tentativa de Davi na página: ' + JSON.stringify(rec));
    return `3 de 4 convites com a nota (Ana, Bruno, Carla); o de Davi tentado na página e recusado; Davi sem convite nenhum; a falha «${d.falha}» com o texto da página «${d.texto_da_pagina}», sem recibo`;
  } finally {
    await ctl(ctx.m, 'POST', '/opcoes', { notas_por_mes: null, recusa_notas_texto: null });
  }
});

// ---------- os homônimos: a conversa da primeira mensagem achada pela lista até achar (D71, P25; 0.17.0) ----------
// Bruno sem conversa; outros N «Bruno Exemplo» com conversa mais recente (em cima na lista). A primeira mensagem sai pela
// página de mensagem nova e o endereço não muda (vigésima quinta medida): a conversa se acha abrindo os itens com o nome.
function elencoHomonimos(n) {
  const e = elencoPadrao();
  const futuro = new Date(Date.now() + 3600000).toISOString();
  e.conversas = [];
  for (let i = 2; i <= n + 1; i++) {
    e.pessoas.push({ nome: 'Bruno Exemplo', id: `bruno-exemplo-${i}`, grau: 1, titulo: `Homônimo fictício ${i}` });
    e.conversas.push({ pessoa: `bruno-exemplo-${i}`, de: `bruno-exemplo-${i}`, texto: `Mensagem do homônimo ${i}. MARCADOR-H${i}`, nao_lida: false, hora: futuro });
  }
  return e;
}
teste('homonimos-ate-achar', 'D71 (P25), achado 11 do inventário: a conversa da primeira mensagem se acha abrindo os itens com o nome até achar o da pessoa (a 0.16.0 parava em 3); depois do teto (o prazo da operação) não abre outro, e o recibo vale do mesmo jeito', async (ctx) => {
  await preparar(ctx, { elenco: elencoHomonimos(5), conversas: false });
  await ctl(ctx.m, 'POST', '/opcoes', { endereco_apos_envio: 'fica' });
  try {
    const r = await ctx.c.op('enviar_mensagem', { destino: { pessoa: 'bruno-exemplo' }, texto: 'Primeira mensagem fictícia MARCADOR-HOMONIMOS.' });
    conferir(!r.falha && r.urn, 'envio: ' + JSON.stringify(r));
    const c = await conversaDe(ctx.m, 'bruno-exemplo');
    conferir(c && r.conversa === c.id && r.conversa_por === 'lista', `a conversa de Bruno não foi achada: ${JSON.stringify(r)} (na página ${c && c.id})`);
    conferir(r.conversa_busca && r.conversa_busca.itens === 6 && r.conversa_busca.abertos === 6 && r.conversa_busca.parou === 'achou', 'a busca: ' + JSON.stringify(r.conversa_busca));
    const abertas = (await registro(ctx.m, 'conversa-aberta')).map((x) => x.conversa);
    conferir(abertas.length === 6 && abertas[5] === c.id, 'abertas: ' + JSON.stringify(abertas));
    conferir((await registro(ctx.m, 'mensagem')).length === 1, 'saiu mais de uma mensagem');
    // o teto: o prazo da operação curto e 25 homônimos em cima; para no teto, sem «nao_respondeu», com o recibo
    await preparar(ctx, { elenco: elencoHomonimos(25), conversas: false });
    await c_prazo(ctx, 30000);
    const t0 = Date.now();
    const b = await ctx.c.op('enviar_mensagem', { destino: { pessoa: 'bruno-exemplo' }, texto: 'Primeira mensagem fictícia MARCADOR-TETO.' });
    const s = (Date.now() - t0) / 1000;
    await c_prazo(ctx, 120000);
    conferir(!b.falha && b.urn && b.conversa === null && b.conversa_busca && b.conversa_busca.parou === 'teto' && b.conversa_busca.abertos >= 1 && b.conversa_busca.abertos < 26, 'no teto: ' + JSON.stringify(b));
    conferir((await registro(ctx.m, 'mensagem')).length === 1, 'no teto: saiu mais de uma mensagem');
    return `5 homônimos em cima: ${r.conversa_busca.abertos} de ${r.conversa_busca.itens} itens abertos, a conversa de Bruno achada pela lista (${r.conversa}); teto (prazo da operação de 30 s, 25 homônimos): ${b.conversa_busca.abertos} de ${b.conversa_busca.itens} abertos, parou no teto, recibo ${b.urn}, conversa_por null, ${s.toFixed(1)} s, 1 mensagem`;
  } finally {
    await ctl(ctx.m, 'POST', '/opcoes', { endereco_apos_envio: 'muda' });
    await c_prazo(ctx, 120000);
  }
});
const c_prazo = (ctx, ms) => ctx.c.op('configurar', { prazo_op_ms: ms });

// ---------------------------------------------------------------- o ensaio do item 65 (motor de verdade)
async function rodarEnsaio(t, extensao) {
  const m = await subirMentira();
  const udd = fs.mkdtempSync(path.join(os.tmpdir(), 'prospeccao-chrome-ensaio-'));
  const dados = fs.mkdtempSync(path.join(os.tmpdir(), 'prospeccao-dados-ensaio-'));
  let c = null;
  try {
    if (t.canal === 'ponte') {
      const reg = WIN ? ['registrar'] : ['registrar', '--pasta-chrome', udd];
      execFileSync(BIN('prospeccao-ponte'), reg, { env: { ...process.env, PROSPECCAO_DADOS: dados } });
    }
    c = await abrirChrome({ extensao, udd, env: { PROSPECCAO_DADOS: dados } });
    const ctx = { m, c, extensao };
    await preparar(ctx, { conversas: false });
    if (t.canal === 'http') await c.op('configurar', { canal_http: true });
    else {
      const arq = path.join(dados, 'ponte-extensao.json');
      for (let i = 0; i < 80 && !fs.existsSync(arq); i++) await espera(250);
      conferir(fs.existsSync(arq), 'a ponte nativa não abriu (o Chrome não achou o registro?)');
    }
    const r = spawnSync(BIN('ensaio-extensao'), ['--telas', m.telas, '--controle', m.controle, '--dados', dados, '--canal', t.canal, '--dias', '5'],
      { encoding: 'utf8', timeout: 600000, env: { ...process.env, PROSPECCAO_DADOS: dados } });
    // ENSAIO_SAIDA=<prefixo>: guarda a saída inteira do ensaio (<prefixo>-<canal>.json) para conferir antes e depois
    if (process.env.ENSAIO_SAIDA && extensao === EXTENSAO) fs.writeFileSync(`${process.env.ENSAIO_SAIDA}-${t.canal}.json`, (r.stdout || '') + '\n' + (r.stderr || '').slice(-4000));
    let j = null; try { j = JSON.parse((r.stdout || '').trim().split('\n').pop()); } catch (_) { j = null; }
    conferir(j && r.status === 0 && j.igual, `ensaio diferente ou com erro (código ${r.status}): diferenças ${JSON.stringify(j && j.diferencas).slice(0, 1500)} ${(r.stdout || '').slice(-600)} ${(r.stderr || '').slice(-800)}`);
    const x = j.extras_da_extensao;
    return `mesma campanha (5 dias): ${j.acoes} convites e mensagens iguais (ordem, hora, destinatário, texto, nota), perfis e linhas de conversa iguais, as ${x.visitas_ensaio} visitas do passo presentes; a mais pela extensão: ${x.visitas_a_mais} visitas (perfil aberto para convidar ou escrever), ${x.conversas_abertas_a_mais} conversas abertas, todas de quem o motor mandou escrever, e ${x.linhas_de_conversa_repetidas} linha(s) de conversa repetida(s) no motor (a lista não tem identificador; o motor guarda pelo identificador do endereço), identificador interno no motor de ${x.ids_internos.filter((i) => i.perfil_id).length} de ${x.ids_internos.length} contatos; ensaio ${j.segundos_ensaio.toFixed(1)} s, extensão ${j.segundos_extensao.toFixed(1)} s`;
  } finally {
    if (c) await c.fechar();
    m.parar();
    if (t.canal === 'ponte' && WIN) { try { execFileSync(BIN('prospeccao-ponte'), ['desregistrar']); } catch (_) { /* nada */ } }
    for (const p of [udd, dados]) { try { fs.rmSync(p, { recursive: true, force: true }); } catch (_) { /* nada */ } }
  }
}

// ---------------------------------------------------------------- a pergunta de conta do motor pela ligação (0.16.0)
// O motor de verdade (biblioteca, sem mudança) pergunta a conta pela ligação e pela extensão no Chrome de teste, pela
// ponte nativa: ao ligar o acesso e antes de cada ação; a guarda de 3 s aqui faz o papel da de uso (PRAZO_DA_CONTA, 5 min).
teste('ligacao-conta-ponte', 'trigésima primeira medida: o motor pergunta a conta pela ligação (ao ligar e antes de cada ação): a conta lida, a trocada dentro do prazo de guarda (a guardada, sem abrir o perfil) e depois dele (percebida), e o «não sei» sem conta entrada', null, { especial: 'conta', canal: 'ponte' });
async function rodarConta(t, extensao) {
  const m = await subirMentira();
  const udd = fs.mkdtempSync(path.join(os.tmpdir(), 'prospeccao-chrome-conta-'));
  const dados = fs.mkdtempSync(path.join(os.tmpdir(), 'prospeccao-dados-conta-'));
  let c = null;
  try {
    const reg = WIN ? ['registrar'] : ['registrar', '--pasta-chrome', udd];
    execFileSync(BIN('prospeccao-ponte'), reg, { env: { ...process.env, PROSPECCAO_DADOS: dados } });
    c = await abrirChrome({ extensao, udd, env: { PROSPECCAO_DADOS: dados } });
    await preparar({ m, c, extensao }, { conversas: false });
    const arq = path.join(dados, 'ponte-extensao.json');
    for (let i = 0; i < 80 && !fs.existsSync(arq); i++) await espera(250);
    conferir(fs.existsSync(arq), 'a ponte nativa não abriu (o Chrome não achou o registro?)');
    const r = spawnSync(BIN('ensaio-extensao'), ['conta', '--telas', m.telas, '--controle', m.controle, '--dados', dados, '--canal', t.canal, '--prazo-conta-ms', '3000'],
      { encoding: 'utf8', timeout: 300000, env: { ...process.env, PROSPECCAO_DADOS: dados } });
    let j = null; try { j = JSON.parse((r.stdout || '').trim().split('\n').pop()); } catch (_) { j = null; }
    conferir(j && r.status === 0 && j.ok, `a pergunta de conta pela ligação não bateu (código ${r.status}): ${(r.stdout || '').slice(-1500)} ${(r.stderr || '').slice(-600)}`);
    const v = await registro(m, 'visita');
    conferir(!v.length, 'abrir o próprio perfil entrou como visita: ' + JSON.stringify(v));
    const vg = await vigia(c);
    conferir(vg.ativacoes_da_aba === 0, 'a aba de trabalho foi mostrada');
    const q = (x) => `${x.conta}${x.mudou === undefined ? '' : x.mudou ? ' (mudou)' : ' (sem mudar)'}, perfil aberto ${x.perfil_aberto}×`;
    return `pela ponte, guarda de ${j.prazo_ms / 1000} s: ao ligar ${q(j.ao_ligar)}; conta trocada no Chrome dentro do prazo: ao ligar ${q(j.trocada_no_prazo)} e antes da ação ${q(j.antes_da_acao_no_prazo)} (a guardada); depois do prazo: antes da ação ${q(j.antes_da_acao_depois)} e ao ligar ${q(j.ao_ligar_depois)}; sem conta entrada: lida ${j.sem_conta.lida}, a guardada fica ${j.sem_conta.conta}, perfil aberto ${j.sem_conta.perfil_aberto}×; ${j.perfil_aberto} aberturas do próprio perfil em 6 perguntas; 0 visitas; aba nunca mostrada`;
  } finally {
    if (c) await c.fechar();
    m.parar();
    if (WIN) { try { execFileSync(BIN('prospeccao-ponte'), ['desregistrar']); } catch (_) { /* nada */ } }
    for (const p of [udd, dados]) { try { fs.rmSync(p, { recursive: true, force: true }); } catch (_) { /* nada */ } }
  }
}

// ---------------------------------------------------------------- a caixa do Sales Navigator pelo par (0.17.7)
teste('par-caixa-sales-com-conversas', 'achado 76 do teste de verdade (58 de 58 leituras falharam): a caixa com conversas, lida pela ligação e pela extensão juntas como o motor pede (a lista sem abrir conversa), chega inteira ao motor, com uma conversa e com doze', null, { especial: 'caixa', caixa: async (ctx, dados) => {
  const ver = (nome, x, ids) => {
    gravarMedida(nome, x);
    conferir(x.pedido && x.pedido.quantas === 0, `${nome}: a ligação não pediu a lista sem abrir conversa: ${JSON.stringify(x.pedido)}`);
    const l = x.ligacao.conversas;
    conferir(Array.isArray(l), `${nome}: a caixa com ${ids.length} conversa(s) não chegou ao motor: a ligação entregou ${JSON.stringify(x.ligacao)}; a extensão devolveu ${JSON.stringify(x.extensao).slice(0, 300)}`);
    conferir(l.length === ids.length && ids.every((id) => l.some((y) => y.conversa === id)), `${nome}: ${l.length} de ${ids.length} conversas: ${JSON.stringify(l).slice(0, 400)}`);
    conferir(l.every((y) => y.nome && y.trecho && /^\d{2}:\d{2}$/.test(y.hora)), `${nome}: conversa sem nome, trecho ou hora: ${JSON.stringify(l).slice(0, 400)}`);
    conferir(JSON.stringify(l.map((y) => y.conversa)) === JSON.stringify((x.extensao.conversas || []).map((y) => y.conversa)), `${nome}: a ordem da lista mudou na ligação`);
    conferir(x.extensao.vazia === false && x.extensao.na_lista === ids.length && x.extensao.lidas === 0, `${nome}: a extensão: ${JSON.stringify(x.extensao).slice(0, 300)}`);
    conferir(x.abertas === 0, `${nome}: a leitura da lista abriu conversa além do pouso da página: ${JSON.stringify(x.enderecos_vistos)}`);
  };
  const um = await caixaComConversas(ctx, 1);
  const a = await pelaLigacao(ctx, dados);
  ver('uma-conversa', a, um);
  const doze = await caixaComConversas(ctx, 12, { responder: 5 });
  const b = await pelaLigacao(ctx, dados);
  ver('doze-conversas', b, doze);
  return `pedida com quantas 0: uma conversa, 1 de 1 entregue ao motor (${a.ligacao.conversas[0].nome}, «${a.ligacao.conversas[0].trecho}», ${a.ligacao.conversas[0].hora}); doze, 12 de 12 na ordem da página; nenhuma conversa aberta além do pouso da página na mais recente, nas duas`;
} });

teste('par-caixa-sales-controles', 'controles do achado 76, pelo par: a caixa vazia chega ao motor como lista vazia (só com o aviso de caixa vazia); a lista que não chegou chega como «não carregou», nunca como caixa vazia', null, { especial: 'caixa', caixa: async (ctx, dados) => {
  await preparar(ctx, { conversas: false });
  const vazia = await pelaLigacao(ctx, dados);
  gravarMedida('caixa-vazia', vazia);
  await caixaComConversas(ctx, 1);
  await ctl(ctx.m, 'POST', '/opcoes', { falha: 'sales-lista-nunca' });
  let nunca;
  try { nunca = await pelaLigacao(ctx, dados); } finally { await ctl(ctx.m, 'POST', '/opcoes', { falha: null }); }
  gravarMedida('lista-nao-chegou', nunca);
  conferir(Array.isArray(vazia.ligacao.conversas) && vazia.ligacao.conversas.length === 0 && vazia.extensao.vazia === true, 'a caixa vazia: ' + JSON.stringify(vazia));
  conferir(/^NaoCarregou/.test(nunca.ligacao.falha || '') && nunca.extensao.falha === 'nao_carregou' && !('conversas' in nunca.extensao), 'a lista que não chegou: ' + JSON.stringify(nunca));
  conferir(vazia.abertas === 0 && nunca.abertas === 0, 'abriu conversa: ' + JSON.stringify([vazia.abertas, nunca.abertas]));
  return `vazia: a extensão «vazia: true», a ligação entrega 0 conversas; não chegou: a extensão «nao_carregou», a ligação entrega ${nunca.ligacao.falha.slice(0, 80)}…`;
} });

// O passo 3 da ordem: o que o motor (a biblioteca, sem mudança) faz com a lista que chega pela ligação (`ensaio-extensao
// caixa-motor`): Eva (contato em campanha, respondeu) e Gabriel (não é contato) na caixa.
teste('par-caixa-sales-motor', 'achado 76, o lado do motor: depois de três leituras que não carregam (o aviso da caixa abre), a caixa que volta a carregar com conversas é gravada (a de Eva, em campanha, fica para abrir; a de Gabriel, sem dono, só registrada), a conta de falhas zera e o aviso fecha; a leitura da lista não abre conversa, e a chamada seguinte, depois da pausa, abre só a de Eva', null, { especial: 'caixa', caixa: async (ctx, dados) => {
  const { eva, gab } = await prepararCaixaSales(ctx);
  const antes = abertasNaCaixa(await vigia(ctx.c)).length;
  const pouso = await maisRecente(ctx.m);
  const r = spawnSync(BIN('ensaio-extensao'), ['caixa-motor', '--telas', ctx.m.telas, '--controle', ctx.m.controle, '--dados', dados, '--canal', 'ponte'],
    { encoding: 'utf8', timeout: 900000, env: { ...process.env, PROSPECCAO_DADOS: dados } });
  let j = null; try { j = JSON.parse((r.stdout || '').trim().split('\n').pop()); } catch (_) { j = null; }
  conferir(j && r.status === 0, `ensaio-extensao caixa-motor (código ${r.status}): ${(r.stdout || '').slice(-1200)} ${(r.stderr || '').slice(-600)}`);
  j.enderecos_vistos = abertasNaCaixa(await vigia(ctx.c)).slice(antes);
  j.pouso_da_pagina = pouso;
  gravarMedida('motor', j);
  conferir(j.falhas_antes === 3 && j.aviso_antes && j.falhas_seguidas_antes === '3', 'o aviso da caixa não abriu na terceira falha: ' + JSON.stringify([j.falhas_antes, j.aviso_antes, j.falhas_seguidas_antes]));
  conferir(j.leitura.feito === true && j.leitura.leu === 'caixa-sales', 'a leitura da caixa que voltou a carregar: ' + JSON.stringify(j.leitura) + ' extensão: ' + JSON.stringify(j.caixa_devolvida_pela_extensao).slice(0, 300));
  const de = (id) => j.conversas_da_caixa.find((x) => x.conversa === id) || {};
  conferir(de(eva).contato && de(eva).campanha && de(eva).pendente_leitura === 1, 'a conversa de Eva: ' + JSON.stringify(de(eva)));
  conferir(de(gab).canal === 'sales' && de(gab).contato === null && !de(gab).pendente_leitura, 'a conversa de Gabriel: ' + JSON.stringify(de(gab)));
  const rot = j.registro_da_leitura.find((x) => x.tipo === 'rotina' && x.detalhe && x.detalhe.leu === 'caixa-sales');
  conferir(rot && rot.detalhe.itens === 2 && rot.detalhe.novidades === 1, 'a linha da rotina: ' + JSON.stringify(j.registro_da_leitura));
  conferir(!j.registro_da_leitura.some((x) => x.tipo === 'falha-leitura'), 'falha de leitura gravada: ' + JSON.stringify(j.registro_da_leitura));
  conferir(!j.falhas_seguidas_depois, 'a conta de falhas seguidas não zerou: ' + j.falhas_seguidas_depois);
  conferir(!j.aviso_depois && j.registro_ao_olhar_os_avisos.some((x) => x.tipo === 'aviso-fechado' && x.detalhe.tipo === 'caixa-sales'), 'o aviso da caixa não fechou: ' + JSON.stringify([j.aviso_depois, j.registro_ao_olhar_os_avisos]));
  conferir(!j.pedidos_da_leitura.includes('ler_conversa_sales'), 'a leitura da caixa abriu conversa: ' + JSON.stringify(j.pedidos_da_leitura));
  conferir(j.chamada_seguinte.abriu === eva && JSON.stringify(j.conversas_pedidas_pela_ligacao) === JSON.stringify([eva]) && j.pendente_de_eva_depois_da_seguinte === 0,
    'a chamada seguinte não abriu só a conversa de Eva: ' + JSON.stringify([j.chamada_seguinte, j.pedidos_da_chamada_seguinte, j.conversas_pedidas_pela_ligacao]));
  const sobra = alemDoPouso(j.enderecos_vistos, pouso).filter((id) => !j.conversas_pedidas_pela_ligacao.includes(id));
  conferir(!sobra.length, 'conversa aberta na página sem a ligação pedir: ' + JSON.stringify({ pouso, vistos: j.enderecos_vistos, pedidas: j.conversas_pedidas_pela_ligacao }));
  return `3 falhas e o aviso aberto («${j.aviso_antes.slice(0, 60)}…»); a caixa de volta: «${JSON.stringify(rot.detalhe)}», Eva para abrir, Gabriel só registrado, falhas zeradas, o aviso fechado; pedidos da leitura ${j.pedidos_da_leitura.join(', ')}; a chamada seguinte: ${JSON.stringify(j.chamada_seguinte).slice(0, 120)} (pedidos ${j.pedidos_da_chamada_seguinte.join(', ')}); conversas abertas pela ligação ${JSON.stringify(j.conversas_pedidas_pela_ligacao)}`;
} });
async function rodarCaixa(t, extensao) {
  const m = await subirMentira();
  const udd = fs.mkdtempSync(path.join(os.tmpdir(), 'prospeccao-chrome-caixa-'));
  const dados = fs.mkdtempSync(path.join(os.tmpdir(), 'prospeccao-dados-caixa-'));
  let c = null;
  try {
    const reg = WIN ? ['registrar'] : ['registrar', '--pasta-chrome', udd];
    execFileSync(BIN('prospeccao-ponte'), reg, { env: { ...process.env, PROSPECCAO_DADOS: dados } });
    c = await abrirChrome({ extensao, udd, env: { PROSPECCAO_DADOS: dados } });
    const ctx = { m, c, extensao };
    await preparar(ctx, { conversas: false });
    const arq = path.join(dados, 'ponte-extensao.json');
    for (let i = 0; i < 80 && !fs.existsSync(arq); i++) await espera(250);
    conferir(fs.existsSync(arq), 'a ponte nativa não abriu (o Chrome não achou o registro?)');
    return await t.caixa(ctx, dados);
  } finally {
    if (c) await c.fechar();
    m.parar();
    if (WIN) { try { execFileSync(BIN('prospeccao-ponte'), ['desregistrar']); } catch (_) { /* nada */ } }
    for (const p of [udd, dados]) { try { fs.rmSync(p, { recursive: true, force: true }); } catch (_) { /* nada */ } }
  }
}

// ---------------------------------------------------------------- a ligação com a ponte cai (décima sexta medida)
// Um pedido pela ponte, como o motor faz: uma linha JSON com o número da sessão, a resposta numa linha.
function pelaPonte(info, op, args, extra = {}, prazoMs = 20000) {
  return new Promise((ok) => {
    const s = net.connect(info.porta, '127.0.0.1');
    let buf = '';
    const t = setTimeout(() => { s.destroy(); ok({ erro: `sem resposta da ponte em ${prazoMs / 1000} s` }); }, prazoMs);
    s.on('connect', () => s.write(JSON.stringify({ sessao: info.sessao, id: 1, op, args, ...extra }) + '\n'));
    s.on('data', (d) => { buf += d.toString(); if (buf.includes('\n')) { clearTimeout(t); s.destroy(); try { ok(JSON.parse(buf.split('\n')[0])); } catch (e) { ok({ erro: 'ilegível: ' + buf }); } } });
    s.on('error', (e) => { clearTimeout(t); ok({ erro: String(e.message || e) }); });
  });
}
async function rodarPonteCai(t, extensao) {
  const m = await subirMentira();
  const udd = fs.mkdtempSync(path.join(os.tmpdir(), 'prospeccao-chrome-ponte-'));
  const dados = fs.mkdtempSync(path.join(os.tmpdir(), 'prospeccao-dados-ponte-'));
  let c = null;
  try {
    execFileSync(BIN('prospeccao-ponte'), WIN ? ['registrar'] : ['registrar', '--pasta-chrome', udd], { env: { ...process.env, PROSPECCAO_DADOS: dados } });
    c = await abrirChrome({ extensao, udd, env: { PROSPECCAO_DADOS: dados } });
    await preparar({ m, c }, { conversas: false });
    const arq = path.join(dados, 'ponte-extensao.json');
    const lerInfo = () => { try { return JSON.parse(fs.readFileSync(arq, 'utf8')); } catch (_) { return null; } };
    for (let i = 0; i < 80 && !lerInfo(); i++) await espera(250);
    const a = lerInfo();
    conferir(a, 'a ponte nativa não abriu');
    const r1 = await pelaPonte(a, 'tipo', {});
    conferir(r1.resultado === 'extensao', 'antes de cair: ' + JSON.stringify(r1));
    // derruba a ligação: a ponte morre (o que o Chrome faz quando o roteiro de fundo é parado, ou o sistema a mata)
    process.kill(a.pid);
    const t0 = Date.now();
    let volta = null; let r2 = null;
    while (Date.now() - t0 < 45000) {
      const b = lerInfo();
      if (b && b.pid !== a.pid) { r2 = await pelaPonte(b, 'tipo', {}, {}, 5000); if (r2.resultado === 'extensao') { volta = Date.now() - t0; break; } }
      await espera(100);
    }
    conferir(volta !== null && volta <= 10000, `a extensão não voltou a responder pela ponte em 10 s (${volta === null ? 'não voltou em 45 s' : (volta / 1000).toFixed(1) + ' s'}); último: ${JSON.stringify(r2)}`);
    // a ponte devolve falha com prazo em vez de deixar o pedido pendurado: a aba de trabalho congelada não responde
    const b = lerInfo();
    await c.op('configurar', { prazo_op_ms: 60000 });
    await c.op('ler_perfil', { chave: 'ana-ficticia' });
    const alvo = c.b.targets().find((x) => x.type() === 'page' && x.url().startsWith(m.telas + '/in/ana-ficticia'));
    conferir(alvo, 'aba de trabalho não achada');
    const s = await alvo.createCDPSession();
    await s.send('Page.setWebLifecycleState', { state: 'frozen' });
    const t1 = Date.now();
    const r3 = await pelaPonte(b, 'ler_perfil', { chave: 'bruno-exemplo' }, { prazo_ms: 3000 }, 20000);
    const prazo = Date.now() - t1;
    try { await s.send('Page.setWebLifecycleState', { state: 'active' }); } catch (_) { /* nada */ }
    await c.op('configurar', { prazo_op_ms: 120000 });
    conferir(r3.falha === 'nao_respondeu' && /a extensão não respondeu/.test(r3.erro || '') && prazo < 8000, `pedido com prazo de 3 s: ${JSON.stringify(r3)} em ${(prazo / 1000).toFixed(1)} s`);
    return `a ponte morreu (pid ${a.pid}) e a extensão religou sozinha: respondeu pela ponte nova (pid ${b.pid}) em ${(volta / 1000).toFixed(1)} s; pedido com prazo de 3 s e a aba congelada: «${r3.erro}» em ${(prazo / 1000).toFixed(1)} s`;
  } finally {
    if (c) await c.fechar();
    m.parar();
    if (WIN) { try { execFileSync(BIN('prospeccao-ponte'), ['desregistrar']); } catch (_) { /* nada */ } }
    for (const p of [udd, dados]) { try { fs.rmSync(p, { recursive: true, force: true }); } catch (_) { /* nada */ } }
  }
}

// ---------------------------------------------------------------- C33-02: o Chrome do ensaio parado (o computador dormindo)
// Onde o ensaio não pode pôr a máquina para dormir, suspende o Chrome do ensaio (todos os processos dele, menos a ponte,
// que é o motor do lado de cá) pelo tempo da cena: C33_MINUTOS (padrão 3, mais que o prazo de 150 s da ponte e que os 30 s
// em que o Chrome para o roteiro de fundo; a cena pede 40, `C33_MINUTOS=40`). Ninguém toca no Chrome nem na extensão
// depois; os pedidos seguem pela ponte, como o motor faz, e o que vence o prazo volta como falha com o motivo e a hora.
teste('c33-02-chrome-parado', 'C33-02: o Chrome do ensaio suspenso pelo tempo da cena, depois da mensagem de Ana; a extensão volta a responder sozinha e as de Bruno, Carla e Davi saem depois, uma de cada, iguais às pedidas; nenhuma sai no tempo parado; o pedido sem resposta volta como falha com motivo e hora', null, { especial: 'dormir' });
function descendentes(raiz) {
  const linhas = execFileSync('ps', ['-A', '-o', 'pid=,ppid='], { encoding: 'utf8' }).trim().split('\n').map((l) => l.trim().split(/\s+/).map(Number));
  const out = []; const fila = [raiz];
  while (fila.length) { const p = fila.shift(); for (const [pid, pai] of linhas) if (pai === p && !out.includes(pid)) { out.push(pid); fila.push(pid); } }
  return out;
}
async function rodarDormir(t, extensao) {
  const minutos = Number(process.env.C33_MINUTOS || '3');
  const m = await subirMentira();
  const udd = fs.mkdtempSync(path.join(os.tmpdir(), 'prospeccao-chrome-dormir-'));
  const dados = fs.mkdtempSync(path.join(os.tmpdir(), 'prospeccao-dados-dormir-'));
  let c = null; let parados = [];
  const continuar = () => { for (const pid of parados) { try { process.kill(pid, 'SIGCONT'); } catch (_) { /* saiu */ } } parados = []; };
  try {
    if (WIN) return 'não roda no Windows (sem SIGSTOP): fica para a máquina Windows';
    execFileSync(BIN('prospeccao-ponte'), ['registrar', '--pasta-chrome', udd], { env: { ...process.env, PROSPECCAO_DADOS: dados } });
    c = await abrirChrome({ extensao, udd, env: { PROSPECCAO_DADOS: dados } });
    const e = elencoPadrao();
    for (const p of e.pessoas) p.grau = 1;
    await preparar({ m, c }, { elenco: e, conversas: false });
    await c.op('configurar', { prazo_op_ms: 120000 });
    const arq = path.join(dados, 'ponte-extensao.json');
    const lerInfo = () => { try { return JSON.parse(fs.readFileSync(arq, 'utf8')); } catch (_) { return null; } };
    for (let i = 0; i < 80 && !lerInfo(); i++) await espera(250);
    const info = lerInfo();
    conferir(info, 'a ponte nativa não abriu');
    const texto = (k) => `Mensagem MARCADOR-3302-${k}`;
    const pedir = (k, prazo) => pelaPonte(info, 'enviar_mensagem', { destino: { pessoa: k }, texto: texto(k) }, { prazo_ms: prazo }, prazo + 15000);
    const ra = await pedir('ana-ficticia', 90000);
    conferir(ra.resultado && ra.resultado.urn, 'a mensagem de Ana: ' + JSON.stringify(ra));
    // suspende o Chrome do ensaio inteiro (o navegador e os processos filhos), menos a ponte
    const raiz = c.b.process().pid;
    parados = [raiz, ...descendentes(raiz).filter((p) => p !== info.pid)];
    const nParados = parados.length;
    const parouEm = Date.now();
    for (const pid of parados) { try { process.kill(pid, 'SIGSTOP'); } catch (_) { /* saiu */ } }
    const falhas = [];
    // o pedido feito no tempo parado (o motor manda e espera o prazo; aqui, 5 s)
    const t1 = Date.now();
    const rb = await pedir('bruno-exemplo', 5000);
    falhas.push({ pessoa: 'bruno-exemplo', hora: new Date().toISOString(), falha: rb.falha || null, motivo: rb.erro || null, s: (Date.now() - t1) / 1000 });
    conferir(rb.falha === 'nao_respondeu' && /não respondeu/.test(rb.erro || ''), 'o pedido no tempo parado: ' + JSON.stringify(rb));
    const durante = (await registro(m, 'mensagem')).length;
    const resto = minutos * 60000 - (Date.now() - parouEm);
    if (resto > 0) await espera(resto);
    const durante2 = (await registro(m, 'mensagem')).length;
    continuar();
    const acordou = Date.now();
    // depois: ninguém toca no Chrome nem na extensão; os pedidos seguem pela ponte, e o que falha se pede de novo
    // (o motor tenta de novo a falha passageira), cada falha guardada com motivo e hora
    const recibos = {};
    for (const k of ['bruno-exemplo', 'carla-modelo', 'davi-teste']) {
      for (let i = 0; i < 6 && !recibos[k]; i++) {
        const t2 = Date.now();
        const r = await pedir(k, 120000);
        if (r.resultado && r.resultado.urn) recibos[k] = { urn: r.resultado.urn, s: (Date.now() - t2) / 1000 };
        else { falhas.push({ pessoa: k, hora: new Date().toISOString(), falha: (r.resultado && r.resultado.falha) || r.falha || null, motivo: (r.resultado && r.resultado.motivo) || r.erro || null, s: (Date.now() - t2) / 1000 }); await espera(5000); }
      }
    }
    const voltou = (Date.now() - acordou) / 1000;
    conferir(Object.keys(recibos).length === 3, 'não saíram as três depois de acordar: ' + JSON.stringify({ recibos, falhas }).slice(0, 900));
    const msgs = (await registro(m, 'mensagem')).map((x) => ({ para: x.para, texto: x.texto, hora: Date.parse(x.hora) }));
    const por = (k) => msgs.filter((x) => x.para === k);
    conferir(durante === 1 && durante2 === 1, `mensagem saída no tempo parado: ${durante} logo depois de parar, ${durante2} antes de continuar (só a de Ana podia estar)`);
    for (const k of ['ana-ficticia', 'bruno-exemplo', 'carla-modelo', 'davi-teste']) {
      conferir(por(k).length === 1, `${k}: ${por(k).length} mensagens (uma só): ${JSON.stringify(por(k))}`);
      conferir(por(k)[0].texto === texto(k), `${k}: o texto difere do pedido: ${JSON.stringify(por(k)[0].texto)}`);
    }
    conferir(por('ana-ficticia')[0].hora < parouEm, 'a de Ana depois de parar');
    for (const k of ['bruno-exemplo', 'carla-modelo', 'davi-teste']) conferir(por(k)[0].hora >= acordou - 1000, `${k} saiu antes de acordar`);
    conferir(new Date(por('davi-teste')[0].hora).toDateString() === new Date(parouEm).toDateString(), 'Davi saiu em outro dia');
    const f = falhas.map((x) => `${x.pessoa} ${x.falha} às ${x.hora.slice(11, 19)} UTC («${String(x.motivo).slice(0, 70)}», ${x.s.toFixed(1)} s)`).join('; ');
    return `Chrome do ensaio suspenso (${nParados} processos, sem a ponte) por ${minutos} min depois da mensagem de Ana (a máquina não foi posta para dormir); no tempo parado: 0 mensagens saídas e o pedido de Bruno voltou como falha: ${f}; depois de continuar, sem tocar em nada: Bruno, Carla e Davi saíram, 1 de cada, iguais às pedidas, a primeira em ${recibos['bruno-exemplo'].s.toFixed(1)} s, as três em ${voltou.toFixed(1)} s; 4 de 4 no mesmo dia`;
  } finally {
    continuar();
    if (c) await c.fechar();
    m.parar();
    for (const p of [udd, dados]) { try { fs.rmSync(p, { recursive: true, force: true }); } catch (_) { /* nada */ } }
  }
}

// ---------- a conta entrada (trigésima primeira medida; 0.16.0) ----------
// A conta se lê só pelo endereço final do próprio perfil (/in/me/ termina em /in/<identificador>/). Os endereços por que a
// aba de trabalho pode passar: o feed (aberta), o atalho, o perfil da própria conta e a página de entrada; nunca o perfil
// de outra pessoa. Cada teste deixa as opções da mentira e a conta como achou.
const PROPRIOS = (ids) => (u) => u === '/feed/' || u === '/in/me/' || u.startsWith('/login/') || ids.some((k) => u === `/in/${k}/`);
async function voltarConta(ctx) {
  await ctl(ctx.m, 'POST', '/opcoes', { proprio_perfil: 'servidor', atraso_proprio_perfil_ms: 300, sem_conta: 'entrada', semente: '0' });
  await ctl(ctx.m, 'POST', '/avisos', { verificacao: false });
  await ctl(ctx.m, 'POST', '/conta', { nome: 'Conta Fictícia', id: 'conta-ficticia' });
}
teste('conta-entrada-m31', 'trigésima primeira medida: a conta entrada pelo endereço final do próprio perfil (/in/me/ → /in/<identificador>/), igual à do cartão lateral do feed; trocada a conta fictícia, a da outra; também quando a página troca de endereço depois de carregar (suposto); sem visita, aba nunca mostrada', async (ctx) => {
  await preparar(ctx, { conversas: false });
  try {
    await voltarConta(ctx);
    const r = await ctx.c.op('conta_entrada');
    conferir(r && !r.falha && r.conta === 'conta-ficticia' && r.endereco_final === '/in/conta-ficticia/', 'não leu a conta entrada pelo endereço final: ' + JSON.stringify(r));
    // a segunda fonte da medida: o cartão lateral do feed (lido aqui pelo teste, nunca pela extensão)
    const feed = await (await fetch(ctx.m.telas + '/feed/')).text();
    const aside = (/<aside[\s\S]*?<\/aside>/.exec(feed) || [''])[0];
    const doCartao = new Set([...aside.matchAll(/href="\/in\/([^/"]+)\//g)].map((x) => x[1]).filter((x) => x !== 'me'));
    conferir(doCartao.size === 1 && doCartao.has(r.conta), 'as duas fontes não batem: ' + JSON.stringify([...doCartao]));
    await ctl(ctx.m, 'POST', '/conta', { nome: 'Outra Conta Ficticia', id: 'outra-conta-ficticia' });
    const r2 = await ctx.c.op('conta_entrada');
    conferir(r2 && !r2.falha && r2.conta === 'outra-conta-ficticia', 'trocada a conta, não leu a outra: ' + JSON.stringify(r2));
    await ctl(ctx.m, 'POST', '/opcoes', { proprio_perfil: 'pagina', atraso_proprio_perfil_ms: 900 });
    const r3 = await ctx.c.op('conta_entrada');
    conferir(r3 && !r3.falha && r3.conta === 'outra-conta-ficticia', 'leu o endereço antes do fim (a página troca de endereço depois de carregar): ' + JSON.stringify(r3));
    const v = await registro(ctx.m, 'visita');
    conferir(!v.length, 'abrir o próprio perfil entrou como visita: ' + JSON.stringify(v));
    const vg = await vigia(ctx.c);
    conferir(vg.ativacoes_da_aba === 0, 'a aba de trabalho foi mostrada');
    const alheios = vg.urls.filter((u) => !PROPRIOS(['conta-ficticia', 'outra-conta-ficticia'])(u));
    conferir(!alheios.length, 'a aba passou por endereço que não é do próprio perfil: ' + JSON.stringify(alheios));
    return `conta-ficticia pelo endereço final (igual à do cartão do feed); trocada, outra-conta-ficticia; pela página que troca de endereço depois de 0,9 s, a mesma; 0 visitas; aba nunca mostrada; endereços da aba: ${[...new Set(vg.urls)].join(' ')}`;
  } finally { await voltarConta(ctx); }
});

teste('conta-entrada-sem-conta', 'trigésima primeira medida, controle NÃO medido (suposto): sem conta entrada, o endereço final sem a forma do perfil (a página de entrada, ou o próprio /in/me/) é «não sei», nunca conta; o pedido de verificação é a falha própria dele', async (ctx) => {
  await preparar(ctx, { conversas: false });
  try {
    await voltarConta(ctx);
    await ctl(ctx.m, 'POST', '/conta', { sair: true });
    const a = await ctx.c.op('conta_entrada');
    conferir(a && !a.falha && a.conta === null && a.endereco_final === '/login/', 'tomou a página de entrada por conta: ' + JSON.stringify(a));
    await ctl(ctx.m, 'POST', '/opcoes', { sem_conta: 'fica' });
    const b = await ctx.c.op('conta_entrada');
    conferir(b && !b.falha && b.conta === null && b.endereco_final === '/in/me/', 'tomou o próprio atalho por conta: ' + JSON.stringify(b));
    conferir(/não sei/.test(a.motivo || '') && /não sei/.test(b.motivo || ''), 'sem o motivo do «não sei»: ' + JSON.stringify([a, b]));
    await ctl(ctx.m, 'POST', '/conta', { entrar: true });
    await ctl(ctx.m, 'POST', '/avisos', { verificacao: true });
    const c = await ctx.c.op('conta_entrada');
    conferir(c && c.falha === 'verificacao' && c.conta === undefined, 'o pedido de verificação não deu a falha própria: ' + JSON.stringify(c));
    await ctl(ctx.m, 'POST', '/avisos', { verificacao: false });
    const v = await registro(ctx.m, 'visita');
    conferir(!v.length, 'visita registrada: ' + JSON.stringify(v));
    const vg = await vigia(ctx.c);
    const alheios = vg.urls.filter((u) => !PROPRIOS(['conta-ficticia'])(u) && !u.startsWith('/checkpoint/'));
    conferir(vg.ativacoes_da_aba === 0 && !alheios.length, 'aba mostrada ou endereço alheio: ' + JSON.stringify(vg));
    return `sem conta, pela página de entrada: «não sei» (${a.endereco_final}); sem conta, parado no atalho: «não sei» (${b.endereco_final}); verificação acesa: a falha «verificacao»; 0 visitas; aba nunca mostrada`;
  } finally { await voltarConta(ctx); }
});

// ---------------------------------------------------------------- execução
let EXT_ATUAL = EXTENSAO;
function ctxExt() { return EXT_ATUAL; }

export async function rodar(lista, extensao = EXTENSAO) {
  EXT_ATUAL = extensao;
  const out = [];
  const comuns = lista.filter((t) => !t.especial);
  if (comuns.length) {
    const m = await subirMentira();
    const c = await abrirChrome({ extensao });
    try {
      for (const t of comuns) {
        const t0 = Date.now();
        try { out.push({ nome: t.nome, item: t.item, ok: true, detalhe: await t.f({ m, c }), s: (Date.now() - t0) / 1000 }); }
        catch (e) { out.push({ nome: t.nome, item: t.item, ok: false, detalhe: String(e.message || e).slice(0, 600), s: (Date.now() - t0) / 1000 }); }
      }
    } finally { await c.fechar(); m.parar(); }
  }
  for (const t of lista.filter((x) => x.especial === 'ponte')) {
    const t0 = Date.now();
    try { out.push({ nome: t.nome, item: t.item, ok: true, detalhe: await rodarPonteCai(t, extensao), s: (Date.now() - t0) / 1000 }); }
    catch (e) { out.push({ nome: t.nome, item: t.item, ok: false, detalhe: String(e.message || e).slice(0, 900), s: (Date.now() - t0) / 1000 }); }
  }
  for (const t of lista.filter((x) => x.especial === 'dormir')) {
    const t0 = Date.now();
    try { out.push({ nome: t.nome, item: t.item, ok: true, detalhe: await rodarDormir(t, extensao), s: (Date.now() - t0) / 1000 }); }
    catch (e) { out.push({ nome: t.nome, item: t.item, ok: false, detalhe: String(e.message || e).slice(0, 900), s: (Date.now() - t0) / 1000 }); }
  }
  for (const t of lista.filter((x) => x.especial === 'conta')) {
    const t0 = Date.now();
    try { out.push({ nome: t.nome, item: t.item, ok: true, detalhe: await rodarConta(t, extensao), s: (Date.now() - t0) / 1000 }); }
    catch (e) { out.push({ nome: t.nome, item: t.item, ok: false, detalhe: String(e.message || e).slice(0, 900), s: (Date.now() - t0) / 1000 }); }
  }
  for (const t of lista.filter((x) => x.especial === 'caixa')) {
    const t0 = Date.now();
    try { out.push({ nome: t.nome, item: t.item, ok: true, detalhe: await rodarCaixa(t, extensao), s: (Date.now() - t0) / 1000 }); }
    catch (e) { out.push({ nome: t.nome, item: t.item, ok: false, detalhe: String(e.message || e).slice(0, 900), s: (Date.now() - t0) / 1000 }); }
  }
  for (const t of lista.filter((x) => x.especial === 'ensaio')) {
    const t0 = Date.now();
    try { out.push({ nome: t.nome, item: t.item, ok: true, detalhe: await rodarEnsaio(t, extensao), s: (Date.now() - t0) / 1000 }); }
    catch (e) { out.push({ nome: t.nome, item: t.item, ok: false, detalhe: String(e.message || e).slice(0, 900), s: (Date.now() - t0) / 1000 }); }
  }
  EXT_ATUAL = EXTENSAO;
  return out;
}

// ---------------------------------------------------------------- mutantes (extensão estragada de propósito)
const CLASSE_NOME_SEMENTE0 = '_7dehwei9'; // nome interno de «perfil/nome» na semente 0 (nomes.py)
export const MUTANTES = [
  // 0.17.3 (medida de 24/11/2026): o corpo da mensagem lido como texto visto
  { id: 'M-corpo-br-some', defeito: 'o `<br>` do corpo da mensagem não conta como espaço (a quebra volta a sumir e as palavras colam)', arquivo: 'pagina.js', de: "      if (tag === 'BR') { partes.push(' '); return; }", para: "      if (tag === 'BR') return;", testes: ['mensagem-com-paragrafos'] },
  { id: 'M-corpo-textcontent', defeito: 'o corpo da mensagem lido por `textContent` (a leitura da 0.17.2)', arquivo: 'pagina.js', de: "    return limpo(partes.join(''));", para: "    return texto(el);", testes: ['mensagem-com-paragrafos'] },
  // vigésima terceira a vigésima quinta medidas (0.12.0)
  { id: 'M-retirar-aviso', defeito: 'disse retirado sem o aviso', arquivo: 'pagina.js', de: '(retiradoVisto && !meu.it.isConnected &&', para: '(!meu.it.isConnected &&', testes: ['retirar-sem-confirmacao'] },
  { id: 'M-retirar-item', defeito: 'disse retirado com o item ainda na lista', arquivo: 'pagina.js', de: '(retiradoVisto && !meu.it.isConnected && contadorDePessoas(pronto.main) === n0 - 1 ? true : null)', para: '(retiradoVisto ? true : null)', testes: ['retirar-sem-confirmacao'] },
  { id: 'M-retirar-titulo', defeito: 'clica no botão do modal sem conferir que é o de retirar convite', arquivo: 'pagina.js', de: "    if (titulo !== 'Retirar convite') {", para: "    if (false) {", testes: ['retirar-sem-confirmacao'] },
  { id: 'M-retirar-chave', defeito: 'retira o primeiro convite da lista, não o da chave', arquivo: 'pagina.js', de: '    const meu = lidos.find((y) => y.x.chave === chave);', para: '    const meu = lidos[0];', testes: ['retirar-convite'] },
  { id: 'M-mais', defeito: 'só conhece o link da primeira seção (a 0.11.0)', arquivo: 'pagina.js', de: '    } else if (!link) {\n      const mais = await itemConvidarDoMais(h1);', para: "    } else if (!link) {\n      return falha('recusa', 'sem o controle de convidar');\n      const mais = await itemConvidarDoMais(h1);", testes: ['convite-pelo-menu-mais', 'c34-05-menu-cada-item'] },
  { id: 'M-mais-sugestao', defeito: 'procura «Convidar <nome>» na página inteira (pega o botão da sugestão homônima)', arquivo: 'pagina.js', de: "    const item = Array.from(menu.querySelectorAll('[aria-label]'))", para: "    const item = Array.from(document.querySelectorAll('main [aria-label]'))", testes: ['convite-pelo-menu-mais'] },
  { id: 'M-mais-outro-item', defeito: 'aciona outro item do menu «Mais» (o «Seguir») antes do de convidar', arquivo: 'pagina.js', de: "    const item = Array.from(menu.querySelectorAll('[aria-label]')).find((x) => x.getAttribute('aria-label') === rot) || null;", para: "    const seg = Array.from(menu.querySelectorAll('[role=\"menuitem\"]')).find((x) => x.getAttribute('aria-label') === 'Seguir'); if (seg) seg.click();\n    const item = Array.from(menu.querySelectorAll('[aria-label]')).find((x) => x.getAttribute('aria-label') === rot) || null;", testes: ['c34-05-menu-cada-item'] },
  { id: 'M-pedido-vencido', defeito: 'cumpre o pedido que venceu antes de começar (a 0.16.0: o Chrome parado manda, ao voltar, a mensagem já dada por falha)', arquivo: 'sw.js', de: "    if (pedido && Number.isFinite(pedido.vence_em) && Date.now() > pedido.vence_em) {", para: "    if (false) {", testes: ['c33-02-chrome-parado'] },
  { id: 'M-nota-sem-acento', defeito: 'a digitação perde os acentos da nota (e a conferência compara com o que digitou)', arquivo: 'pagina.js', de: "    if (!document.execCommand('insertText', false, nota)) porValor(area, nota);", para: "    nota = nota.normalize('NFD').replace(/[\\u0300-\\u036f]/g, '');\n    if (!document.execCommand('insertText', false, nota)) porValor(area, nota);", testes: ['c39-05-nota-da-cena'] },
  { id: 'M-nota-primeiro-caractere', defeito: 'a digitação perde o primeiro caractere da nota (e a conferência compara com o que digitou)', arquivo: 'pagina.js', de: "    if (!document.execCommand('insertText', false, nota)) porValor(area, nota);", para: "    nota = nota.slice(1);\n    if (!document.execCommand('insertText', false, nota)) porValor(area, nota);", testes: ['c39-05-nota-da-cena'] },
  { id: 'M-nota-sem-nota-no-lugar', defeito: 'quando o campo da nota não aceitaria o texto (aspas angulares), manda o convite sem nota', arquivo: 'pagina.js', de: "    if (!nota) {\n      const sem = botaoDoDialogo(dlg, 'Enviar sem nota');", para: "    if (!nota || /«/.test(nota)) {\n      const sem = botaoDoDialogo(dlg, 'Enviar sem nota');", testes: ['c39-05-nota-da-cena'] },
  { id: 'M-sigilo-pagina-inteira', defeito: 'a leitura do perfil leva a página inteira e os cookies que a página lê', arquivo: 'pagina.js', de: "    ler_perfil: lerPerfil,", para: "    ler_perfil: async (a) => ({ ...(await lerPerfil(a)), pagina: document.documentElement.outerHTML, cookies: document.cookie }),", testes: ['c37-02-c56-01-sigilo'] },
  { id: 'M-barrado-passageira', defeito: 'lê o aviso das 3 semanas como falha passageira (tentaria de novo)', arquivo: 'pagina.js', de: "const falhaBarrado = () => falha('retirado_ha_pouco',", para: "const falhaBarrado = () => falha('nao_carregou',", testes: ['convite-retirado-ha-pouco'] },
  { id: 'M-buscar-termos', defeito: 'a busca de pessoas ignora os termos', arquivo: 'sw.js', de: "    const r = await ir('/search/results/people/?keywords=' + encodeURIComponent(t));", para: "    const r = await ir('/search/results/people/?keywords=');", testes: ['buscar-pessoas-sem-visitar'] },
  { id: 'M-conversa-nula', defeito: 'a primeira mensagem sem o endereço novo devolve a conversa vazia (a 0.11.0)', arquivo: 'sw.js', de: '      const achada = await conversaDoEnvio(n.id, rec, p.nome, e.urn);', para: '      const achada = { conversa: null, por: null };', testes: ['anexo-conversa-sem-endereco', 'homonimos-ate-achar'] },
  { id: 'M-homonimos-3', defeito: 'abre no máximo 3 itens com o nome (a 0.16.0)', arquivo: 'sw.js', de: "  for (const it of comNome) {", para: "  for (const it of comNome.slice(0, 3)) {", testes: ['homonimos-ate-achar'] },
  { id: 'M-homonimos-sem-teto', defeito: 'abre itens com o nome sem teto (passa do prazo da operação)', arquivo: 'sw.js', de: "    if (Date.now() >= fimBusca) return { conversa: null, por: null, busca: { itens: comNome.length, abertos, parou: 'teto' } };", para: "    if (false) return null;", testes: ['homonimos-ate-achar'] },
  // junção 4 (0.13.0)
  { id: 'M-sales-sem-recibo', defeito: 'disse respondido sem a mensagem na conversa', arquivo: 'pagina.js', de: "    if (!nova) return falha('recusa', 'sem a mensagem na conversa", para: "    if (false) return falha('recusa', 'sem a mensagem na conversa", testes: ['sales-recibo-so-com-a-mensagem'] },
  { id: 'M-sales-anexo', defeito: 'recibo sem conferir o anexo na mensagem nova', arquivo: 'pagina.js', de: "&& (!anexo || x.anexo === anexo.nome)), 15000, 150);", para: "), 15000, 150);", testes: ['sales-recibo-so-com-a-mensagem'] },
  { id: 'M-sales-paga', defeito: 'iniciou mensagem paga nova (escreve sem a resposta da pessoa)', arquivo: 'pagina.js', de: "    if (!lida.respondeu) return falha('mensagem_paga',", para: "    if (false) return falha('mensagem_paga',", testes: ['sales-nunca-mensagem-paga-nova'] },
  { id: 'M-sales-respondeu', defeito: 'lê «respondeu» pela última mensagem ser da pessoa (perde a resposta seguida de mensagem nossa)', arquivo: 'pagina.js', de: "respondeu: ms.some((x) => x.autor === 'pessoa'), aceitou:", para: "respondeu: ms.length > 1 && ms[ms.length - 1].autor === 'pessoa' && false, aceitou:", testes: ['sales-caixa-ler'] },
  // junção 5 (0.14.0; vigésima sétima medida)
  { id: 'M-sales-vazia-sem-carregar', defeito: 'devolveu a caixa vazia sem ter carregado', arquivo: 'pagina.js', de: "    if (!pronta) {\n      return falha('nao_carregou',", para: "    if (!pronta) {\n      return { conversas: [], vazia: true };\n      return falha('nao_carregou',", testes: ['sales-caixa-vazia-ou-nao-carregou'] },
  { id: 'M-sales-sem-espera', defeito: 'lê a lista da caixa sem esperar (a 0.13.0)', arquivo: 'pagina.js', de: "    }, prazoMs, 150);\n    if (!pronta) {", para: "    }, 0, 150);\n    if (!pronta) {", testes: ['sales-caixa-espera-a-lista'] },
  { id: 'M-sales-id-sem-igual', defeito: 'recusa o identificador com «=» (a 0.13.0)', arquivo: 'sw.js', de: "const ID_CAIXA_SALES = /^[A-Za-z0-9_-]+={0,2}$/;", para: "const ID_CAIXA_SALES = /^[A-Za-z0-9_-]+$/;", testes: ['sales-identificador-com-igual'] },
  { id: 'M-sales-assunto-anexo', defeito: 'toma o assunto da mensagem paga como anexo (sem olhar a posição)', arquivo: 'pagina.js', de: "      if (depois) {\n        anexo = texto(h);", para: "      if (true) {\n        anexo = texto(h);", testes: ['sales-mensagens-forma-medida'] },
  { id: 'M-sales-hora-local', defeito: 'perde a hora em UTC da mensagem', arquivo: 'pagina.js', de: "    const datahora = t ? (t.getAttribute('datetime') || null) : null;", para: "    const datahora = null;", testes: ['sales-mensagens-forma-medida'] },
  // vigésima oitava medida (0.15.0)
  { id: 'M-sales-zero-com-trecho', defeito: 'devolveu zero mensagens de conversa com trecho na lista', arquivo: 'pagina.js', de: "      if (it && it.trecho) return falha('nao_carregou', ", para: "      if (it && it.trecho) return { conversa, nome: nomeDaConversa(), mensagens: [], respondeu: false, aceitou: false };\n      if (0) return falha('nao_carregou', ", testes: ['sales-zero-com-trecho-e-falha'] },
  { id: 'M-sales-primeiro-article', defeito: 'tira as mensagens de dentro do primeiro article (a 0.14.0)', arquivo: 'pagina.js', de: ".filter((a) => !a.closest('form') && !a.querySelector('a[href*=\"/sales/inbox/\"]'));", para: ".filter((a) => !a.closest('form') && !a.querySelector('a[href*=\"/sales/inbox/\"]') && !document.querySelector('article').contains(a));", testes: ['sales-m28-caixa-inteira'] },
  { id: 'M-sales-nome-sem-titulo', defeito: 'o nome da conversa sem o título «Conversa com <nome>»', arquivo: 'pagina.js', de: "    const h = Array.from(document.querySelectorAll('h2[aria-label]'))", para: "    const h = null && Array.from(document.querySelectorAll('h2[aria-label]'))", testes: ['sales-m28-caixa-inteira'] },
  { id: 'M-sales-aceite-folha', defeito: 'o aceite só como folha com exatamente «Aceitou seu InMail» (a 0.14.0)', arquivo: 'pagina.js', de: "  function aceitouNaConversa() { return mensagensSales().some(marcaDeAceite); }", para: "  function aceitouNaConversa() { return folhas(document.body).some((x) => texto(x) === MARCA_ACEITE); }", testes: ['sales-m28-caixa-inteira', 'sales-m29-aceite-no-item'] },
  { id: 'M-sales-sem-esperar-mensagens', defeito: 'lê a conversa com a caixa de escrever pronta, sem esperar as mensagens (a 0.14.0)', arquivo: 'pagina.js', de: "      if (it && !it.trecho && document.querySelector('form textarea[name=\"message\"]')) return 'sem';", para: "      if (document.querySelector('form textarea[name=\"message\"]')) return 'sem';", testes: ['sales-mensagens-chegam-depois', 'sales-zero-com-trecho-e-falha'] },
  // vigésima nona medida (0.15.1)
  { id: 'M-sales-aceite-fora-do-item', defeito: 'não achou a marca de dentro do item (procura «Aceitou seu InMail» só fora das mensagens: a 0.15.0)', arquivo: 'pagina.js', de: "  function aceitouNaConversa() { return mensagensSales().some(marcaDeAceite); }", para: "  function aceitouNaConversa() {\n    const tem = (x) => limpo(x.textContent).includes(MARCA_ACEITE);\n    const fora = (x) => !x.closest('li > article') && !x.closest('li > a[href*=\"/sales/inbox/\"]') && !x.closest('form');\n    return Array.from(document.body.querySelectorAll('*')).filter((x) => !['SCRIPT', 'STYLE', 'TEMPLATE'].includes(x.tagName) && tem(x) && !Array.from(x.children).some(tem)).some(fora);\n  }", testes: ['sales-m29-aceite-no-item', 'sales-m28-caixa-inteira'] },
  { id: 'M-sales-aceite-corpo', defeito: 'tomou por aceite a frase citada no corpo (sem tirar o que a pessoa escreve: o corpo, o assunto)', arquivo: 'pagina.js', de: ".some((x) => !x.closest('[data-anonymize]') && textoProprio(x) === MARCA_ACEITE);", para: ".some((x) => textoProprio(x) === MARCA_ACEITE);", testes: ['sales-m29-frase-citada'] },
  { id: 'M-sales-aceite-contem', defeito: 'tomou por aceite a frase citada no corpo (qualquer texto do item que contenha a marca, o corpo e o assunto inclusive)', arquivo: 'pagina.js', de: ".some((x) => !x.closest('[data-anonymize]') && textoProprio(x) === MARCA_ACEITE);", para: ".some((x) => limpo(x.textContent).includes(MARCA_ACEITE));", testes: ['sales-m29-frase-citada'] },
  // a conta entrada (trigésima primeira medida; 0.16.0)
  { id: 'M-conta-atalho', defeito: 'tomou o próprio atalho por conta (o «me» de /in/me/ como identificador)', arquivo: 'sw.js', de: "  if (!k || k === 'me') return null;", para: "  if (!k) return null;", testes: ['conta-entrada-sem-conta'] },
  { id: 'M-conta-entrada', defeito: 'tomou a página de entrada por conta (o último trecho de qualquer endereço final como identificador)', arquivo: 'sw.js', de: "  const m = /^\\/in\\/([^/]+)\\/?$/.exec(u.pathname);", para: "  const m = /([^/]+)\\/?$/.exec(u.pathname);", testes: ['conta-entrada-sem-conta'] },
  { id: 'M-conta-sem-esperar', defeito: 'leu o endereço antes do fim (o primeiro documento de /in/me/, sem esperar a troca de endereço)', arquivo: 'sw.js', de: "    const fim = Date.now() + o.prazo_area_ms;\n    let e = r.estado;", para: "    const fim = Date.now();\n    let e = r.estado;", testes: ['conta-entrada-m31'] },
  // o conserto pela IA na extensão (itens 86 e 87; 0.15.0)
  { id: 'M-regra-antiga', defeito: 'achou o campo pela regra antiga depois de receber a nova', arquivo: 'sw.js', de: "    regrasCache = novas;", para: "    regrasCache = { ...novas, ...(regrasCache || {}) };", testes: ['regra-nome-e-cargo'] },
  { id: 'M-teste-sem-achar', defeito: 'disse que a regra passou no teste sem achar o campo', arquivo: 'pagina.js', de: "    if (!x) return { passou: false, valor: '', motivo: 'a regra não acha nada na página' };", para: "    if (!x) return { passou: true, valor: '', motivo: '' };", testes: ['regra-retrato-e-teste'] },
  { id: 'M-teste-fora-do-dono', defeito: 'o teste do nome aceita o achado fora do topo do dono (a sugestão)', arquivo: 'pagina.js', de: "    const noDono = !!sec && x.closest('section') === sec;", para: "    const noDono = true;", testes: ['regra-retrato-e-teste'] },
  { id: 'M-retrato-pagina-inteira', defeito: 'o retrato leva a página inteira', arquivo: 'pagina.js', de: "    if (campo === 'perfil.nome' || campo === 'perfil.cargo' || campo === 'perfil.convidar') return main ? [main] : [];", para: "    if (campo === 'perfil.nome' || campo === 'perfil.cargo' || campo === 'perfil.convidar') return [document.documentElement];", testes: ['regra-retrato-e-teste'] },
  { id: 'M-retrato-sem-limpar', defeito: 'o retrato leva o texto digitado na caixa de escrever', arquivo: 'pagina.js', de: "      if (x.getAttribute && x.getAttribute('contenteditable') === 'true') x.textContent = '';", para: "", testes: ['regra-retrato-e-teste'] },
  { id: 'M-regra-ignorada', defeito: 'a página ignora as regras que o motor manda', arquivo: 'pagina.js', de: "    REGRAS = (msg.args && msg.args.regras && typeof msg.args.regras === 'object') ? msg.args.regras : {};", para: "    REGRAS = {};", testes: ['regra-nome-e-cargo', 'regra-hora', 'regra-convidar', 'regra-escrever'] },
  { id: 'M-campo-sem-nome', defeito: 'diz «não achei» sem dizer qual campo', arquivo: 'pagina.js', de: "  const faltaCampo = (campo, detalhe) => falha('nao_achei', `campo «${campo}»: ${detalhe}`);", para: "  const faltaCampo = (campo, detalhe) => naoAchei(detalhe);", testes: ['regra-nome-e-cargo', 'regra-hora', 'regra-convidar', 'regra-escrever'] },
  { id: 'M-hora-vazia', defeito: 'mensagem recebida sem hora volta com a hora vazia', arquivo: 'pagina.js', de: "    if (!patrocinada && ms.some((x) => x.do_contato && !x.hora)) {", para: "    if (false) {", testes: ['regra-hora'] },
  { id: 'M-convidar-sem-regra', defeito: 'o convite sem o controle do programa clica o primeiro botão «Conectar» da página', arquivo: 'pagina.js', de: "      if (!mais && !linkDoPerfil()) return faltaCampo('perfil.convidar',", para: "      if (!mais && !linkDoPerfil()) { link = Array.from(document.querySelectorAll('main button')).find((b) => texto(b) === 'Conectar'); pelo = 'regra'; } else if (0) return faltaCampo('perfil.convidar',", testes: ['regra-convidar'] },
  { id: 'M-escrever-sem-campo', defeito: 'sem o campo de escrever diz «patrocinada» sem nomear o campo', arquivo: 'pagina.js', de: "      if (patrocinada) return falha('recusa', 'conversa sem caixa de resposta (patrocinada)');", para: "      return falha('recusa', 'conversa sem caixa de resposta (patrocinada)');", testes: ['regra-escrever'] },
  { id: 'M-respondendo-sem-versao', defeito: 'diz que responde sem a versão do manifesto', arquivo: 'sw.js', de: "  async esta_respondendo() { return { respondendo: true, versao: chrome.runtime.getManifest().version }; },", para: "  async esta_respondendo() { return { respondendo: true, versao: '0.0.0' }; },", testes: ['esta-respondendo'] },
  { id: 'M-37', defeito: 'pede permissão de cookie', arquivo: 'manifest.json', de: '"permissions": ["nativeMessaging", "storage", "alarms"]', para: '"permissions": ["nativeMessaging", "storage", "alarms", "cookies"]', testes: ['manifesto-permissoes'] },
  { id: 'M-fingir', defeito: 'finge para a página que a aba está à vista', arquivo: 'pagina.js', de: "  globalThis.__prospeccaoPagina = true;\n", para: "  globalThis.__prospeccaoPagina = true;\n  Object.defineProperty(document, 'visibilityState', { get: () => 'visible' });\n", testes: ['codigo-sem-fingir-nem-esconder'] },
  { id: 'M-66', defeito: 'acha o nome do perfil por classe embaralhada', arquivo: 'pagina.js', de: "    const h2 = sec && sec.querySelector('h2');", para: `    const h2 = document.querySelector('main .${CLASSE_NOME_SEMENTE0}');`, testes: ['semente-trocada'] },
  { id: 'M-71a', defeito: 'abre conversa patrocinada', arquivo: 'sw.js', de: "      if (it.patrocinada) return falha('recusa', 'conversa patrocinada');\n", para: '', testes: ['abrir-so-a-pedida'] },
  { id: 'M-71b', defeito: 'ao ler a lista, abre a primeira conversa não lida', arquivo: 'sw.js', de: "    if (l.falha) return l;\n    const itens = {};\n", para: "    if (l.falha) return l;\n    for (const x of l) if (x.nao_lida && !x.patrocinada) { await naPagina(r.id, 'clicar_item', { ...x, prazoArea: 3000 }); await espera(1500); break; }\n    const itens = {};\n", testes: ['lista-sem-abrir'] },
  { id: 'M-raiz', defeito: 'lê a lista passando pela raiz /messaging/ (prova 8c)', arquivo: 'sw.js', de: "    const r = await ir('/messaging/thread/new/');\n    if (r.erro) return r.erro;\n    const l = await", para: "    const r0 = await obterAba(); await chrome.tabs.update(r0, { url: (await opcoes()).base + '/messaging/' }); await espera(2500);\n    const r = await ir('/messaging/thread/new/');\n    if (r.erro) return r.erro;\n    const l = await", testes: ['nenhum-caminho-visita-raiz', 'lista-sem-abrir'] },
  { id: 'M-vazio', defeito: 'devolve lista vazia quando não acha a lista (prova 8d)', arquivo: 'pagina.js', de: "    if (!ul) return naoAchei('a lista de conversas');\n    if (itensDaLista(ul)", para: "    if (!ul) return [];\n    if (itensDaLista(ul)", testes: ['nao-achei-e-falha'] },
  { id: 'M-dono', defeito: 'não confere de quem é a conversa antes de ler ou enviar', arquivo: 'pagina.js', de: "    if (pessoa && !confere(perfil, pessoa, recipient)) return", para: "    if (false) return", testes: ['dono-errado-recusa', 'c34-04-homonimas-ate-achar'] },
  { id: 'M-chave', defeito: 'abre o primeiro item com o mesmo nome, sem conferir trecho, hora e posição (prova 8e)', arquivo: 'pagina.js', de: "x.nome === nome && x.hora === hora && x.trecho === trecho && x.ordinal === ordinal", para: "x.nome === nome", testes: ['mesmo-nome-duas-conversas', 'c34-04-homonimas-ate-achar'] },
  { id: 'M-dono-sem-ler-perfil', defeito: 'sem o identificador da pessoa esperada guardado, não o lê no perfil dela (a 0.16.0: a conversa da própria pessoa recusada)', arquivo: 'sw.js', de: "    if (pk0 && !(await memoria()).recipientes[pk0]) {", para: "    if (false) {", testes: ['c34-04-homonimas-ate-achar'] },
  { id: 'M-sales-so-preenchidos', defeito: 'a busca do Sales Navigator lida só pelos itens já preenchidos, sem rolar até os outros', arquivo: 'pagina.js', de: "      if (itemPreenchido(lis[i])) continue;", para: "      continue;", testes: ['c19-13-busca-sales-inteira'] },
  { id: 'M-lead-sem-perfil-comum', defeito: 'o contato pelo identificador do lead do Sales Navigator, não pelo perfil comum', arquivo: 'sw.js', de: "    return { ...p, lead: decodeURIComponent(m[1]).split(',')[0] };", para: "    return { ...p, chave: decodeURIComponent(m[1]).split(',')[0], lead: decodeURIComponent(m[1]).split(',')[0] };", testes: ['c19-13-busca-sales-inteira'] },
  { id: 'M-recusa-sem-texto', defeito: 'a recusa da página não é vista: a falha sai sem o texto dela (a 0.16.0)', arquivo: 'pagina.js', de: "    if (recusaVista) return { falha: 'recusa', texto_da_pagina: recusaVista", para: "    if (false) return { falha: 'recusa', texto_da_pagina: recusaVista", testes: ['c39-07-recusa-da-nota'] },
  { id: 'M-recusa-como-enviado', defeito: 'a recusa da página contada como convite enviado', arquivo: 'pagina.js', de: "    if (recusaVista) return { falha: 'recusa', texto_da_pagina: recusaVista", para: "    if (recusaVista) return { pendente: true, aviso: recusaVista }; if (false) return { falha: 'recusa', texto_da_pagina: recusaVista", testes: ['c39-07-recusa-da-nota'] },
  { id: 'M-recusa-sem-nota-no-lugar', defeito: 'recusada a nota, manda o convite sem nota no lugar', arquivo: 'sw.js', de: "    if (k.falha) return k;\n    // a hora do convite", para: "    if (k.falha && k.texto_da_pagina && nota) return OPS.enviar_convite({ chave, nota: null });\n    if (k.falha) return k;\n    // a hora do convite", testes: ['c39-07-recusa-da-nota'] },
  { id: 'M-contador-proprio', defeito: 'um contador próprio de notas barra o quarto convite antes de tentar', arquivo: 'sw.js', de: "    const c = await naPagina(r.id, 'convite', { nome: p.nome, nota: nota || null }, 20000);", para: "    if (nota && (globalThis.__notas = (globalThis.__notas || 0) + 1) > 3) return falha('recusa', 'limite de notas do programa: 3');\n    const c = await naPagina(r.id, 'convite', { nome: p.nome, nota: nota || null }, 20000);", testes: ['c39-07-recusa-da-nota'] },
  { id: 'M-mostra', defeito: 'mostra a aba de trabalho ao navegar (prova 8a)', arquivo: 'sw.js', de: "  await chrome.tabs.update(id, { url: destino });", para: "  await chrome.tabs.update(id, { url: destino, active: true });", testes: ['conversa-conhecida-aba-nunca-mostrada'] },
  { id: 'M-nova', defeito: 'mensagem nova sem o endereço do link do perfil (prova 8f)', arquivo: 'sw.js', de: "    const n = await ir(x.caminho);", para: "    const n = await ir('/messaging/thread/new/');", testes: ['primeira-mensagem-pagina-nova'] },
  { id: 'M-dest', defeito: 'não confere o destinatário na hora do clique', arquivo: 'pagina.js', de: "    const destinoAgora = conferirDestino();\n    if (destinoAgora) return recusar(destinoAgora);\n", para: '', testes: ['destinatario-trocado-nao-sai'] },
  { id: 'M-texto', defeito: 'não confere o texto na hora do clique', arquivo: 'pagina.js', de: "    if (limpo(textoNaCaixa(caixa)) !== limpo(textoPedido)) return recusar(falha('recusa', 'o texto na caixa não é o pedido'));\n", para: '', testes: ['texto-diferente-nao-sai'] },
  { id: 'M-recibo', defeito: 'dá recibo sem o indicador de enviada', arquivo: 'pagina.js', de: "    if (!nova) return recusar(falha('recusa', 'sem confirmação de envio na página", para: "    if (!nova) return { urn: 'presumido' }; if (0) return recusar(falha('recusa', 'sem confirmação de envio na página", testes: ['sem-confirmacao-sem-recibo'] },
  { id: 'M-vis', defeito: 'decide pela visibilidade da aba, não pelo estado da área (bolha)', arquivo: 'pagina.js', de: "    if (!(await ate(areaCarregada, prazoArea || 15000, 200))) return falha('area', 'área de mensagens não carregou');", para: "    if (document.visibilityState !== 'visible') return falha('area', 'aba escondida');", testes: ['aba-escondida-area-carregada-envia'] },
  { id: 'M-area', defeito: 'clica sem a área carregada (o envio vira navegação)', arquivo: 'pagina.js', de: "    if (!(await ate(areaCarregada, prazoArea || 15000, 200))) return falha('area', 'área de mensagens não carregou');", para: '', testes: ['area-nao-carregada-nada-sai'] },
  { id: 'M-recarga', defeito: 'recarrega a página mesmo já estando nela', arquivo: 'sw.js', de: "  if (antes && !antes.falha && antes.url === destino && !recarregar) {", para: "  if (false) {", testes: ['aba-escondida-area-carregada-envia'] },
  { id: 'M-65', defeito: 'o perfil lido pela extensão perde o título', arquivo: 'sw.js', de: "    return { ...p, id_interno: id || null };", para: "    return { ...p, id_interno: id || null, titulo: '' };", testes: ['ensaio-65-ponte'] },
  // oitava medida (cada defeito medido na página de verdade, reproduzido antes na mentira)
  { id: 'M-assentar', defeito: 'lê a conversa assim que monta, sem esperar assentar', arquivo: 'pagina.js', de: "      else if (main && Date.now() - desde >= (assentarMs || 1500) && ultimaChegou(main)) return main;", para: "      else if (main) return main;", testes: ['conversa-assentada'] },
  { id: 'M-hora', defeito: 'hora da mensagem vazia (só procura time[datetime] no próprio item)', arquivo: 'pagina.js', de: "      const hora = horaDa(m, raiz);", para: "      const li = m.closest('li'); const t = li && li.querySelector('time[datetime]'); const hora = t ? t.getAttribute('datetime') : '';", testes: ['hora-da-mensagem', 'hora-recebida-do-grupo'] }, // com a estrutura medida (décima terceira medida), só o grupo de várias mensagens tem item sem hora
  { id: 'M-destaque', defeito: 'item «Em destaque •» não reconhecido como patrocinado', arquivo: 'pagina.js', de: "      patrocinada: /^Em destaque\\s*•/.test(texto(li.querySelector('.msg-conversation-card__message-snippet')))\n        ||", para: "      patrocinada:", testes: ['em-destaque-patrocinada'] },
  { id: 'M-mostrar', defeito: 'a opção antiga «mostrar uma vez» volta a mostrar a aba de trabalho', arquivo: 'sw.js', de: "  const a = await chrome.tabs.create({ url: o.base + '/feed/', active: false });", para: "  const a = await chrome.tabs.create({ url: o.base + '/feed/', active: !!(await chrome.storage.local.get('mostrar_uma_vez')).mostrar_uma_vez });", testes: ['sem-mostrar-uma-vez'] },
  { id: 'M-aba', defeito: 'aba de trabalho só na memória (fica órfã quando a extensão recarrega)', arquivo: 'sw.js', de: "    const g = (await chrome.storage.local.get('aba_trabalho')).aba_trabalho;", para: "    const g = null;", testes: ['aba-lembrada-depois-de-recarregar'] },
  // décima segunda e décima terceira medidas (0.7.0)
  { id: 'M-dono-texto', defeito: 'acha o controle de convidar pelo rótulo com o nome, não pelo endereço do perfil (convida o homônimo da sugestão)', arquivo: 'pagina.js', de: '    const donos = regra ? [] : controlesDoDono();', para: "    const donos = regra ? [] : Array.from(document.querySelectorAll('main a, main button')).filter((x) => (x.getAttribute('aria-label') || '') === `Convidar ${h1} para se conectar`);", testes: ['convite-pessoa-certa'] },
  { id: 'M-dono-primeiro', defeito: 'clica no primeiro «Convidar» da página', arquivo: 'pagina.js', de: '    const donos = regra ? [] : controlesDoDono();', para: "    const donos = regra ? [] : Array.from(document.querySelectorAll('main a, main button')).filter((x) => (x.getAttribute('aria-label') || '').startsWith('Convidar '));", testes: ['convite-pessoa-certa', 'c34-03-sugestoes'] },
  { id: 'M-dialogo-nome', defeito: 'não confere o nome da pessoa no diálogo do convite', arquivo: 'pagina.js', de: '    if (nomeNoDialogo !== h1) {', para: '    if (false) {', testes: ['convite-dialogo-nomeia', 'convite-dialogo-errado-ou-sem-nome'] },
  // 0.17.1 (medida de 23/11/2026): o nome no `strong` da frase
  { id: 'M-convite-nome-so-folha', defeito: 'procura o nome do diálogo só numa folha com a frase inteira (a 0.17.0)', arquivo: 'pagina.js', de: "      if (frase) { el = x; break; }", para: "      if (false) { el = x; break; }", testes: ['convite-nome-forma-medida', 'convite-nome-nos-vazios', 'convite-dialogo-errado-ou-sem-nome'] },
  { id: 'M-convite-nome-frase-inteira', defeito: 'toma por nome o resto da frase inteira, não o `strong`', arquivo: 'pagina.js', de: "    return texto(forte) || null;", para: "    return limpo(texto(el).slice(limpo(FRASE_CONVITE).length)) || null;", testes: ['convite-nome-forma-medida', 'convite-nome-nos-vazios'] },
  { id: 'M-convite-sem-nome-envia', defeito: 'envia o convite com o diálogo sem nome', arquivo: 'pagina.js', de: "    if (!nomeNoDialogo) { fecharConvite(dlg); return naoAchei('o nome da pessoa no diálogo do convite'); }\n    if (nomeNoDialogo !== h1) {", para: "    if (nomeNoDialogo && nomeNoDialogo !== h1) {", testes: ['convite-dialogo-errado-ou-sem-nome'] },
  // 0.17.2 (terceira medida de 23/11/2026, 14:43): os nós de texto vazios em volta da frase
  { id: 'M-convite-nome-primeiro-no', defeito: 'exige a frase no primeiro nó do elemento (a leitura da 0.17.1)', arquivo: 'pagina.js', de: "      frase = Array.from(x.childNodes).find((n) => n.nodeType === Node.TEXT_NODE && limpo(n.textContent) === limpo(FRASE_CONVITE));", para: "      frase = x.firstChild && x.firstChild.nodeType === Node.TEXT_NODE && limpo(x.firstChild.textContent) === limpo(FRASE_CONVITE) ? x.firstChild : null;", testes: ['convite-nome-nos-vazios', 'convite-dialogo-errado-ou-sem-nome'] },
  { id: 'M-convite-nome-sem-pular-vazio', defeito: 'não pula o nó de texto vazio entre a frase e o `strong`', arquivo: 'pagina.js', de: "    while (noDeTextoVazio(forte)) forte = forte.nextSibling;", para: "", testes: ['convite-nome-nos-vazios'] },
  { id: 'M-convite-nome-depois-nao-strong', defeito: 'toma por nome qualquer elemento depois da frase, sem conferir que é um `strong`', arquivo: 'pagina.js', de: "    if (!forte || forte.nodeType !== Node.ELEMENT_NODE || forte.tagName !== 'STRONG') return null;", para: "    if (!forte || forte.nodeType !== Node.ELEMENT_NODE) return null;", testes: ['convite-dialogo-errado-ou-sem-nome'] },
  { id: 'M-nota-limite', defeito: 'manda a nota maior que o limite lido na página', arquivo: 'pagina.js', de: '    if (nota.length > limite) {', para: '    if (false) {', testes: ['convite-nota-no-limite'] },
  { id: 'M-nota-300', defeito: 'limite da nota fixo em 300 em vez de lido na página', arquivo: 'pagina.js', de: '    const limite = Number(ml[1]);', para: '    const limite = 300;', testes: ['convite-nota-no-limite'] },
  { id: 'M-nota-campo', defeito: 'não confere que o campo ficou idêntico ao texto', arquivo: 'pagina.js', de: "    if (area.value !== nota) { fecharConvite(dlg); return falha('recusa', 'a nota no campo não é idêntica ao texto pedido; nada foi enviado'); }\n", para: '', testes: ['convite-nota-conferida'] },
  { id: 'M-nota-contador', defeito: 'não confere o contador da nota', arquivo: 'pagina.js', de: '    if (!c1 || texto(c1) !== `${nota.length} de ${limite}`) {', para: '    if (false) {', testes: ['convite-nota-conferida'] },
  { id: 'M-ja-conexao-sem-olhar', defeito: 'no convite, não olha o grau do topo do perfil (a 0.17.3: procura o controle, abre o «Mais» e recusa)', arquivo: 'pagina.js', de: "    if (grauVisivel(folhasDoTopo(nn.sec, nn.h2)) === 1) return falha('ja_conexao',", para: "    if (false) return falha('ja_conexao',", testes: ['convite-a-quem-ja-e-conexao', 'convite-pessoa-certa'] },
  { id: 'M-ja-conexao-grau-escondido', defeito: 'toma por 1º grau o texto «· 1º» mesmo quando ele não aparece na tela (quem não é conexão fica sem convite)', arquivo: 'pagina.js', de: "    if (grauVisivel(folhasDoTopo(nn.sec, nn.h2)) === 1) return falha('ja_conexao',", para: "    if (folhasDoTopo(nn.sec, nn.h2).some((x) => texto(x) === '· 1º')) return falha('ja_conexao',", testes: ['convite-a-quem-ja-e-conexao'] },
  { id: 'M-convite-recibo', defeito: 'devolve recibo do convite sem o aviso e o «Pendente»', arquivo: 'pagina.js', de: '    if (pend && !aindaConvida && avisoVisto) return', para: '    if (true) return', testes: ['convite-recibo'] },
  { id: 'M-convites-li', defeito: 'lê os convites enviados como itens de lista (li), a forma antiga', arquivo: 'pagina.js', de: `    const itens = () => Array.from(pronto.col.querySelectorAll('[role="listitem"]'));\n    await ate(() => itens().length >= pronto.n, 5000, 200);`, para: `    const itens = () => Array.from(pronto.col.querySelectorAll('li'));\n    await ate(() => itens().length >= pronto.n, 5000, 200);`, testes: ['convites-pendentes'] },
  { id: 'M-convites-metade', defeito: 'devolve a lista de convites pela metade (menos itens que o contador)', arquivo: 'pagina.js', de: "    if (lidos.length < pronto.n) return falha('nao_carregou', `lidos ", para: "    if (false) return falha('nao_carregou', `lidos ", testes: ['convites-pendentes-inteiros'] },
  { id: 'M-convites-vazio', defeito: 'devolve lista vazia quando não acha a lista de convites', arquivo: 'pagina.js', de: "    if (!pronto) return naoAchei('a lista de convites enviados", para: "    if (!pronto) return []; if (0) naoAchei('a lista de convites enviados", testes: ['convites-pendentes-inteiros'] },
  { id: 'M-hora-grupo', defeito: 'hora da recebida pelo último grupo antes da mensagem (a regra da 0.6.0)', arquivo: 'pagina.js', de: '    const g = horaDoGrupo(m);', para: "    const g = ultimoAntes(Array.from(raiz.querySelectorAll('.msg-s-message-group__timestamp')), m);", testes: ['hora-recebida-do-grupo'] },
  // décima quarta e décima quinta medidas (0.8.0)
  { id: 'M-nome-h2', defeito: 'toma o primeiro título de segundo nível de main como nome (o das sugestões)', arquivo: 'pagina.js', de: "    const h2 = sec && sec.querySelector('h2');", para: "    const h2 = document.querySelector('main h2');", testes: ['perfil-nome-da-primeira-secao'] },
  { id: 'M-nome-titulo', defeito: 'não confere o nome com o título da página', arquivo: 'pagina.js', de: '    if (tit !== nome) return { erro: `o nome do perfil: o título', para: '    if (false) return { erro: `o nome do perfil: o título', testes: ['perfil-nome-conferido-com-titulo'] },
  { id: 'M-parte-vazia', defeito: 'parte do perfil que não carregou sai vazia, como se não existisse', arquivo: 'pagina.js', de: '    const nao = Object.entries(partes).filter(([, v]) => v === null).map(([k]) => k);', para: "    const nao = []; for (const k of Object.keys(partes)) if (partes[k] === null) partes[k] = k === 'sobre' ? '' : [];", testes: ['perfil-parte-nao-carregou'] },
  { id: 'M-pilula-nome', defeito: 'primeira mensagem sem conferir o nome da pílula (sai para outra pessoa)', arquivo: 'pagina.js', de: '      return ps[0] === nome ? null :', para: '      return true ? null :', testes: ['primeira-mensagem-pilula-certa'] },
  { id: 'M-pilula-uma', defeito: 'primeira mensagem sem conferir que há uma pílula só', arquivo: 'pagina.js', de: '      if (ps.length !== 1) return', para: '      if (false) return', testes: ['primeira-mensagem-pilula-certa'] },
  { id: 'M-link-da-pagina', defeito: 'toma como link do perfil o primeiro «Enviar mensagem» da página, mesmo de quem não é conexão (o de um cartão de outra pessoa)', arquivo: 'pagina.js', de: '    if (topoDoPerfil(n.sec, n.h2).grau !== 1) return null;\n', para: '', testes: ['primeira-mensagem-sem-link-recusa'] },
  { id: 'M-recibo-conversa', defeito: 'recibo da primeira mensagem sem a conversa do endereço novo', arquivo: 'pagina.js', de: '    const conversa = await ate(idDoEndereco, 10000, 100);\n    return { urn: r.urn, conversa: conversa || null };', para: '    return { urn: r.urn, conversa: null };', testes: ['primeira-mensagem-pagina-nova'] },
  { id: 'M-convite-h2', defeito: 'o convite toma o nome do primeiro título de segundo nível de main (o das sugestões), não o da regra nova', arquivo: 'pagina.js', de: '    const h1 = nn.nome;\n    if (nome && h1 !== nome)', para: "    const h1 = texto(document.querySelector('main h2'));\n    if (nome && h1 !== nome)", testes: ['convite-pessoa-certa', 'c34-03-sugestoes'] },
  { id: 'M-convite-nome', defeito: 'nome do convite pelo texto do primeiro link do perfil (o da foto, vazio: a regra da 0.7.0)', arquivo: 'pagina.js', de: "    const nome = comTexto ? texto(comTexto) : (fs.length ? texto(fs[0]) : '');", para: '    const nome = texto(a);', testes: ['convites-pendentes-inteiros'] },
  // décima sexta medida (0.9.0)
  { id: 'M-aceite-perfil', defeito: 'aceite pelo link de mensagem do perfil, sem as listas (o sinal da 0.8.0): toma pendente por aceito no perfil com as armadilhas', arquivo: 'sw.js', de: "    const pend = await listaInteira('/mynetwork/invitation-manager/sent/', 'ler_convites');\n    if (pend.falha) return pend;\n    await lembrarConvitesVistos(pend);", para: "    const pf = await ir(`/in/${chave}/`); const rc = pf.erro ? null : await naPagina(pf.id, 'recipiente', {});\n    if (rc && rc.recipient) return { aceito: true, estado: 'aceito', motivo: 'link de mensagem no perfil' };\n    const pend = await listaInteira('/mynetwork/invitation-manager/sent/', 'ler_convites');\n    if (pend.falha) return pend;\n    await lembrarConvitesVistos(pend);", testes: ['aceite-pela-lista-de-conexoes'] },
  { id: 'M-aceite-sem-achar', defeito: 'responde «aceito» sem achar a pessoa nas conexões carregadas', arquivo: 'sw.js', de: "    if (con.conexoes.some((x) => x.chave === k)) {", para: "    if (true) {", testes: ['aceite-pela-lista-de-conexoes', 'aceite-sem-aba-a-vista'] },
  { id: 'M-sumiu-vira-fim', defeito: 'o botão «Carregar mais» que some antes do contador vira fim da lista (leitura interrompida dada como «nenhuma»)', arquivo: 'pagina.js', de: "      if (!b) return falha('nao_carregou', `lidas ${lidos.length} de ${n} conexões: o botão", para: "      if (!b) return fim('fim'); if (0) return falha('nao_carregou', `lidas ${lidos.length} de ${n} conexões: o botão", testes: ['conexoes-com-botao-interrompida'] },
  { id: 'M-clique-vazio-vira-fim', defeito: 'o clique em «Carregar mais» que não traz nada vira fim da lista', arquivo: 'pagina.js', de: "        return falha('nao_carregou', `lidas ${lidos.length} de ${n} conexões: o clique ${cliques}", para: "        return fim('fim'); return falha('nao_carregou', `lidas ${lidos.length} de ${n} conexões: o clique ${cliques}", testes: ['conexoes-com-botao-interrompida'] },
  { id: 'M-clique-sem-espera', defeito: 'clica em «Carregar mais» e não espera as novas chegarem', arquivo: 'pagina.js', de: "!b.isConnected, prazoCliqueMs || 10000, 100))) {", para: "!b.isConnected, 1, 100))) {", testes: ['conexoes-pela-forma-medida'] },
  { id: 'M-con-listitem', defeito: 'lê cada conexão como item de lista (a forma suposta da 0.9.0)', arquivo: 'pagina.js', de: "  function blocosDeConexao(col) { return Array.from(col.children).filter((x) => x.querySelector('a[href*=\"/in/\"]')); }", para: "  function blocosDeConexao(col) { return Array.from(col.querySelectorAll('[role=\"listitem\"]')); }", testes: ['conexoes-pela-forma-medida'] },
  { id: 'M-con-rola', defeito: 'rola a janela em vez de clicar em «Carregar mais» (a 0.9.0)', arquivo: 'pagina.js', de: "      b.click();\n      cliques += 1;", para: "      window.scrollTo(0, document.body.scrollHeight); main.scrollTop = 1e9;\n      cliques += 1;", testes: ['conexoes-pela-forma-medida'] },
  { id: 'M-conexoes-vazio', defeito: 'lista de conexões vazia quando não a acha', arquivo: 'pagina.js', de: "  function semListaDeConexoes() { return naoAchei(", para: "  function semListaDeConexoes() { return []; return naoAchei(", testes: ['aceite-lista-pela-metade'] },
  { id: 'M-prazo-fixo', defeito: 'a leitura da lista inteira fica no prazo fixo da operação', arquivo: 'sw.js', de: "  estenderPrazo(prazo + 15000);", para: "", testes: ['conexoes-prazo-proporcional'] },
  { id: 'M-sales-metade', defeito: 'devolve a busca do Sales Navigator pela metade (só os itens preenchidos; o caso nomeado no passo 7)', arquivo: 'pagina.js', de: "        return { falha: escondida ? 'busca_sales_escondida' : 'nao_carregou', preenchidos: feitos,", para: "        if (1) return { total: tot.total, itens: lis.filter(itemPreenchido).map(lerItemSales) };\n        return { falha: escondida ? 'busca_sales_escondida' : 'nao_carregou', preenchidos: feitos,", testes: ['sales-busca-escondida'] },
  { id: 'M-sales-sem-rolar', defeito: 'lê a busca sem rolar até cada item', arquivo: 'pagina.js', de: "      lis[i].scrollIntoView({ block: 'center' });\n", para: "", testes: ['sales-busca-a-vista'] },
  { id: 'M-sales-pagina-sozinha', defeito: 'vai à página seguinte da busca sem ser pedida', arquivo: 'sw.js', de: "    if (pagina !== undefined && pagina !== null) {", para: "    if ((pagina = pagina || 2)) {", testes: ['sales-busca-a-vista'] },
  { id: 'M-lead-endereco', defeito: 'toma o identificador do lead como endereço do perfil comum', arquivo: 'pagina.js', de: "    const u = new URL(a.getAttribute('href'), location.href);\n    b.click();   // fecha o menu", para: "    const u = new URL(location.href.replace(/\\/sales\\/lead\\/([^,]+).*/, '/in/$1/'));\n    b.click();   // fecha o menu", testes: ['perfil-comum-do-lead'] },
  { id: 'M-lead-salva', defeito: 'salva o lead antes de abrir o menu', arquivo: 'pagina.js', de: "    b.click();\n    const a = await ate(", para: "    document.querySelector('button[aria-label^=\"Salvar \"]').click(); b.click();\n    const a = await ate(", testes: ['perfil-comum-do-lead'] },
  // 0.17.7 (achado 76 do teste de verdade): a lista da caixa do Sales Navigator inteira, qualquer número de conversas
  { id: 'M-sales-lista-cortada', defeito: 'a lista da caixa cortada pelo número de conversas a abrir (a 0.17.6: pedida com quantas 0, volta sem nenhuma)', arquivo: 'sw.js', de: "    return { conversas: lista, lidas: Math.min(n, lista.length), na_lista: lista.length, vazia: false };", para: "    return { conversas: lista.slice(0, n), lidas: Math.min(n, lista.length), na_lista: lista.length, vazia: false };", testes: ['par-caixa-sales-com-conversas', 'sales-caixa-abre-so-as-pedidas'] },
  { id: 'M-sales-com-conversas-vazia', defeito: 'a caixa com conversas dita vazia quando a lista é pedida sem abrir conversa', arquivo: 'sw.js', de: "    if (l.vazia) return { conversas: [], lidas: 0, na_lista: 0, vazia: true };", para: "    if (l.vazia || !n) return { conversas: [], lidas: 0, na_lista: 0, vazia: true };", testes: ['par-caixa-sales-com-conversas'] },
  { id: 'M-sales-abre-todas', defeito: 'abre todas as conversas da lista, sem olhar o número pedido (a lista lida abrindo conversa)', arquivo: 'sw.js', de: "    for (const x of lista.slice(0, n)) {", para: "    for (const x of lista) {", testes: ['par-caixa-sales-com-conversas', 'sales-caixa-abre-so-as-pedidas'] },
  { id: 'M-grau-escondido', defeito: 'grau pelo primeiro texto de grau, apareça ou não na tela (o «· 1º» escondido)', arquivo: 'pagina.js', de: "    const vistos = new Set(folhas.filter((x) => TEXTO_DE_GRAU.test(texto(x)) && aparece(x))", para: "    const vistos = new Set(folhas.filter((x) => TEXTO_DE_GRAU.test(texto(x))).slice(0, 1)", testes: ['perfil-grau-so-o-que-aparece'] },
  { id: 'M-grau-adivinha', defeito: 'com os dois textos de grau à vista, escolhe um em vez de dizer «não sei»', arquivo: 'pagina.js', de: "    return vistos.size === 1 ? [...vistos][0] : null;", para: "    return vistos.size ? [...vistos][0] : null;", testes: ['perfil-grau-so-o-que-aparece'] },
  { id: 'M-local-ponto', defeito: 'local pela última folha antes de «Dados de contato» (o ponto solto)', arquivo: 'pagina.js', de: "    const local = ic >= 0 && antes.length >= 2 ? texto(antes[antes.length - 1]) : null;", para: "    const local = ic >= 1 ? texto(fs[ic - 1]) : null;", testes: ['perfil-grau-so-o-que-aparece', 'perfil-nome-da-primeira-secao'] },
  { id: 'M-cargo-link', defeito: 'cargo e local contando a empresa (o link)', arquivo: 'pagina.js', de: "!SO_PONTO.test(texto(x)) && !x.closest('a'));", para: "!SO_PONTO.test(texto(x)));", testes: ['perfil-grau-so-o-que-aparece'] },
  { id: 'M-msg-sem-lista', defeito: 'primeira mensagem sem conferir a lista de conexões', arquivo: 'sw.js', de: "        if (!bu.cartoes.some((x) => x.chave === k0 && x.primeiro_grau)) {", para: "        if (false) {", testes: ['primeira-mensagem-so-conexao-confirmada'] },
  // décima oitava a vigésima medidas (0.11.0)
  { id: 'M-chave-forma', defeito: 'chave do perfil sem a forma única (a codificada comparada com a legível): «respondeu nenhuma para quem aceitou»', arquivo: 'sw.js', de: "  async convite_aceito({ chave, desde, nome }) {\n    const k = normalizarChave(chave);", para: "  async convite_aceito({ chave, desde, nome }) {\n    const k = String(chave || '').toLowerCase() || null;", testes: ['chave-com-simbolo'] },
  { id: 'M-chave-valida', defeito: 'recusa a chave com símbolo fora do ASCII (a validação da 0.10.0)', arquivo: 'sw.js', de: "  if (!s || /[\\s/?#%\\u0000-\\u001f]/.test(s)) return null;", para: "  if (!s || !/^[a-z0-9_-]+$/.test(s)) return null;", testes: ['chave-com-simbolo'] },
  { id: 'M-sem-nome-nenhuma', defeito: 'responde «nenhuma» sem ter nome para buscar', arquivo: 'sw.js', de: "    if (!nm) return falha('sem_nome',", para: "    if (!nm) return { aceito: false, estado: 'nenhuma', motivo: 'sem nome' }; if (0) return falha('sem_nome',", testes: ['aceite-sem-aba-a-vista'] },
  { id: 'M-busca-sem-chave', defeito: 'aceito pelo primeiro cartão da busca de 1º grau, sem conferir a chave (o homônimo vira aceite)', arquivo: 'sw.js', de: "    const cartao = bu.cartoes.find((x) => x.chave === k);", para: "    const cartao = bu.cartoes[0];", testes: ['aceite-sem-aba-a-vista'] },
  { id: 'M-aceite-clica', defeito: 'o aceite lê a lista de conexões clicando em «Carregar mais» (pede aba à vista: a 0.10.0)', arquivo: 'sw.js', de: "    const con = await conexoesCarregadas();\n    if (con.falha) return con;\n    const b2 =", para: "    const con0 = await conexoesDoTopo({ chave: k }); if (con0.falha) return con0; const con = { conexoes: con0.conexoes, total: con0.total };\n    const b2 =", testes: ['aceite-sem-aba-a-vista'] },
  { id: 'M-so-a-vista-parcial', defeito: 'ler_conexoes sem o botão devolve as carregadas como se fossem a lista (resposta parcial)', arquivo: 'pagina.js', de: "      if (!b && cliques === 0) {", para: "      if (!b && cliques === 0) { return fim('fim');", testes: ['conexoes-alem-das-carregadas'] },
  { id: 'M-anexo-campo-classe', defeito: 'o campo de anexo pela classe (o primeiro, só de imagem: a 0.10.0)', arquivo: 'pagina.js', de: "    const servem = Array.from(raiz.querySelectorAll('input[type=\"file\"]')).filter((i) => aceitaArquivo(i, anexo));", para: "    const servem = [raiz.querySelector('.msg-form__attachment-upload-input')].filter(Boolean);", testes: ['anexo-so-arquivo'] },
  { id: 'M-anexo-files', defeito: 'anexo posto conferido pelo campo (que a página esvazia), não pela prévia', arquivo: 'pagina.js', de: "      if (!(await ate(() => previasDe(f).some((x) => x.nome === anexo.nome), 8000, 100))) {", para: "      if (campo.files.length !== 1) {", testes: ['anexo-so-arquivo'] },
  { id: 'M-anexo-sem-nome', defeito: 'diz «enviado» sem o nome do arquivo na mensagem nova', arquivo: 'pagina.js', de: "(!anexo || anexoDa(m) === anexo.nome || (img && imagemDa(m))) && ", para: "", testes: ['anexo-sem-nome-na-mensagem', 'anexo-imagem-envio'] },
  // medida de 24/11/2026 (0.17.5): a imagem enviada se confirma pela imagem na mensagem nova
  { id: 'M-imagem-pelo-nome', defeito: 'a imagem enviada só se confirma pelo nome do arquivo na mensagem nova (a 0.17.4)', arquivo: 'pagina.js', de: " || (img && imagemDa(m))) && indicadorEnviado(m)) return u;", para: ") && indicadorEnviado(m)) return u;", testes: ['anexo-imagem-envio', 'anexo-so-arquivo'] },
  { id: 'M-aviso-anexo-pelo-corpo', defeito: 'a conversa cujo trecho é «Você enviou um anexo» só chega pelo corpo da última mensagem (a 0.17.4: nunca assenta)', arquivo: 'pagina.js', de: "    if (t === AVISO_DE_ANEXO) return !!u && temAnexo(u);\n", para: '', testes: ['anexo-imagem-leitura', 'anexo-so-arquivo'] },
  { id: 'M-aviso-anexo-sem-esperar', defeito: 'com o trecho «Você enviou um anexo», a conversa se dá por chegada sem conferir que a última tem anexo', arquivo: 'pagina.js', de: 'if (t === AVISO_DE_ANEXO) return !!u && temAnexo(u);', para: 'if (t === AVISO_DE_ANEXO) return true;', testes: ['anexo-imagem-leitura'] },
  { id: 'M-imagem-sem-marca', defeito: 'a mensagem com imagem lida sem a marca de imagem (como mensagem sem anexo)', arquivo: 'pagina.js', de: 'imagem: !!imagemDa(m),', para: 'imagem: false,', testes: ['anexo-imagem-leitura', 'anexo-so-arquivo'] },
  { id: 'M-imagem-nome-inventado', defeito: 'a mensagem com imagem lida com um nome de arquivo inventado', arquivo: 'pagina.js', de: '        anexo: anexoDa(m),\n', para: "        anexo: anexoDa(m) || (imagemDa(m) ? 'imagem' : null),\n", testes: ['anexo-imagem-leitura', 'anexo-so-arquivo'] },
  { id: 'M-imagem-sem-conferir', defeito: 'com anexo de imagem, a mensagem nova com o texto confirma o envio sem a imagem nela', arquivo: 'pagina.js', de: '(img && imagemDa(m))', para: 'img', testes: ['anexo-imagem-envio'] },
  { id: 'M-previa-presa', defeito: 'envio recusado depois de o anexo posto deixa a prévia na caixa', arquivo: 'pagina.js', de: "      const tirou = await tirarPrevias(f, anexo.nome);", para: "      const tirou = false;", testes: ['anexo-recusa-tira-previa'] },
  { id: 'M-anexo-preso-antes', defeito: 'manda com um anexo de outro envio já preso na caixa', arquivo: 'pagina.js', de: "    if (presas.length) return falha('recusa',", para: "    if (false) return falha('recusa',", testes: ['anexo-recusa-tira-previa'] },
  { id: 'M-anexo-grupo', defeito: 'anexo da mensagem enviada lido só pelo grupo «Anexo: …» (a forma suposta da 0.9.0)', arquivo: 'pagina.js', de: "    const b = Array.from(m.querySelectorAll('button')).find((x) => /Baixar/.test(texto(x)) && x.querySelector('p'));\n    if (b) return texto(b.querySelector('p'));\n    const f = m.querySelector('.ui-attachment__filename'); // segunda opção: nome legível medido\n    if (f) return texto(f);\n", para: "", testes: ['anexo-so-arquivo'] },
  { id: 'M-corpo-nome', defeito: 'corpo da mensagem pelo primeiro parágrafo (o nome do arquivo vira texto)', arquivo: 'pagina.js', de: "    return Array.from(m.querySelectorAll('p')).find((p) => !p.closest('button'))\n      || m", para: "    return m.querySelector('p')\n      || m", testes: ['anexo-so-arquivo'] },
  { id: 'M-mes-so-extenso', defeito: 'o título do dia só com o mês por extenso (a 0.17.5: o abreviado sai como texto da página)', arquivo: 'pagina.js', de: 'return i >= 0 ? i : MESES_ABREVIADOS.indexOf(n);', para: 'return i;', testes: ['hora-mes-abreviado'] },
  { id: 'M-mes-ponto-nao-tirado', defeito: 'o mês abreviado só sem o ponto («fev», não «fev.»)', arquivo: 'pagina.js', de: ".toLowerCase().replace(/\\.$/, '');", para: '.toLowerCase();', testes: ['hora-mes-abreviado'] },
  { id: 'M-mes-maiusculas', defeito: 'o título do dia lido sem passar a minúsculas («15 DE FEV DE 2024» sai como texto)', arquivo: 'pagina.js', de: "    const r = limpo(rotulo).toLowerCase();\n    const d = new Date();", para: "    const r = limpo(rotulo);\n    const d = new Date();", testes: ['hora-mes-abreviado'] },
  { id: 'M-pagina-sem-prazo', defeito: 'pergunta à página sem prazo (a aba congelada deixa a operação pendurada)', arquivo: 'sw.js', de: "      const r = await Promise.race([chrome.tabs.sendMessage(id, { para: 'pagina', op, args }),", para: "      const r = await Promise.race([chrome.tabs.sendMessage(id, { para: 'pagina', op, args }), new Promise(() => {})]); if (0) await Promise.race([null,", testes: ['volta-depois-da-pagina-congelar'] },
  { id: 'M-op-sem-prazo', defeito: 'operação sem prazo (a que fica esperando segura a fila)', arquivo: 'sw.js', de: "    const vencido = new Promise((ok) => { const ver = () => { const f = limite - Date.now(); if (f <= 0) ok(SEM_RESPOSTA); else t = setTimeout(ver, f); }; t = setTimeout(ver, o.prazo_op_ms); });", para: "    const vencido = new Promise(() => {});", testes: ['volta-depois-da-pagina-congelar'] },
  { id: 'M-ponte-nao-religa', defeito: 'a ligação com a ponte só volta pelo despertador de 30 s', arquivo: 'sw.js', de: "    if (!religar) religar = setTimeout(() => { religar = null; ligarPonte(); }, esperaReligar);", para: "", testes: ['volta-depois-da-ponte-cair'] },
];

export async function rodarMutante(mu) {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'prospeccao-mutante-'));
  for (const f of ['manifest.json', 'sw.js', 'pagina.js']) fs.copyFileSync(path.join(EXTENSAO, f), path.join(pasta, f));
  const alvo = path.join(pasta, mu.arquivo);
  // no Windows o git entrega o arquivo com CRLF: o trecho do mutante é escrito com LF
  const txt = fs.readFileSync(alvo, 'utf8').replace(/\r\n/g, '\n');
  const n = txt.split(mu.de).length - 1;
  if (n !== 1) { fs.rmSync(pasta, { recursive: true, force: true }); return { id: mu.id, defeito: mu.defeito, testes: mu.testes, resultado: `ERRO: o trecho aparece ${n} vezes` }; }
  fs.writeFileSync(alvo, txt.replace(mu.de, mu.para));
  try {
    const r = await rodar(TESTES.filter((t) => mu.testes.includes(t.nome)), pasta);
    const caiu = r.filter((x) => !x.ok).map((x) => x.nome);
    return { id: mu.id, defeito: mu.defeito, testes: mu.testes, resultado: caiu.length ? `caiu (${caiu.join(', ')})` : 'VIVO', motivo: r.map((x) => x.detalhe).join(' | ').slice(0, 300) };
  } finally { fs.rmSync(pasta, { recursive: true, force: true }); }
}

export const OPCOES = [
  ['(sem opção)', 'roda os testes da extensão contra o LinkedIn de mentira num Chrome de teste sem janela e o ensaio do item 65', 'só teste: abre Chrome de teste com pasta temporária e o LinkedIn de mentira local'],
  ['--so NOME1,NOME2', 'roda só os testes nomeados', 'só teste'],
  ['--mutantes', 'roda também os mutantes (extensão estragada de propósito, numa cópia temporária)', 'só teste'],
  ['--extensao PASTA', 'roda os testes contra outra cópia da extensão (a versão anterior, para provar que o teste novo falha nela)', 'só teste'],
  ['--so-mutantes', 'roda só os mutantes', 'só teste'],
  ['--mutante ID1,ID2', 'com --mutantes ou --so-mutantes, roda só os mutantes nomeados', 'só teste'],
  ['--sem-ensaio', 'deixa de fora o ensaio do item 65 e o mutante dele', 'só teste'],
  ['--saida ARQUIVO', 'grava o resultado em JSON', 'escreve o arquivo pedido'],
  ['--ajuda [--tabela]', 'mostra as opções', 'só lê'],
];

teste('cartoes-conferidos', 'escopo 8', async () => {
  const cartao = fs.readFileSync(path.join(EXTENSAO, 'cartoes-dos-comandos.md'), 'utf8');
  const linhas = [];
  for (const p of ['prospeccao-ponte', 'ensaio-extensao']) {
    linhas.push(...execFileSync(BIN(p), ['ajuda', '--tabela'], { encoding: 'utf8' }).split(/\r?\n/).filter((l) => l.startsWith('| ') && !l.startsWith('| comando')));
  }
  linhas.push(...OPCOES.map(([c, o, k]) => `| ${c} | ${o} | ${k} |`));
  const faltam = linhas.filter((l) => !cartao.includes(l));
  conferir(!faltam.length, 'linha da ajuda fora do cartão: ' + faltam.join(' / '));
  return `${linhas.length} de ${linhas.length} linhas da ajuda iguais no cartão`;
});

if (process.argv[1] && path.resolve(process.argv[1]) === path.join(AQUI, 'testes.mjs')) {
  if (args.includes('--ajuda')) {
    if (args.includes('--tabela')) { console.log('| comando | o que faz | classe do ato |\n|---|---|---|'); for (const [c, o, k] of OPCOES) console.log(`| ${c} | ${o} | ${k} |`); }
    else for (const [c, o] of OPCOES) console.log(`  ${c}\n      ${o}`);
    process.exit(0);
  }
  const inicio = Date.now();
  let lista = TESTES.filter((t) => !so || so.includes(t.nome));
  if (args.includes('--sem-ensaio')) lista = lista.filter((t) => t.especial !== 'ensaio');
  // --extensao PASTA: os mesmos testes contra outra cópia da extensão (a versão anterior, para provar que o
  // teste novo falha nela)
  const outra = args.includes('--extensao') ? path.resolve(args[args.indexOf('--extensao') + 1]) : EXTENSAO;
  const res = args.includes('--so-mutantes') ? [] : await rodar(lista, outra);
  console.log('| teste | item | resultado | s |\n|---|---|---|---|');
  for (const r of res) console.log(`| ${r.nome} | ${r.item} | ${r.ok ? 'passa' : 'FALHA'}: ${typeof r.detalhe === 'string' ? r.detalhe : JSON.stringify(r.detalhe)} | ${r.s.toFixed(1)} |`);
  const mut = [];
  if (args.includes('--mutantes') || args.includes('--so-mutantes')) {
    const soMut = args.includes('--mutante') ? args[args.indexOf('--mutante') + 1].split(',') : null;
    const escolhidos = MUTANTES.filter((x) => !args.includes('--sem-ensaio') || !x.testes.some((t) => t.startsWith('ensaio')))
      .filter((x) => !soMut || soMut.includes(x.id));
    for (const mu of escolhidos) mut.push(await rodarMutante(mu));
    console.log('\n| mutante | defeito | testes que devem derrubá-lo | resultado |\n|---|---|---|---|');
    for (const x of mut) console.log(`| ${x.id} | ${x.defeito} | ${x.testes.join(', ')} | ${x.resultado} |`);
  }
  const falhas = res.filter((r) => !r.ok).length; const vivos = mut.filter((x) => !x.resultado.startsWith('caiu')).length;
  console.log(`\nplacar: testes ${res.length - falhas} de ${res.length} passando; mutantes caídos ${mut.length - vivos} de ${mut.length}; ${((Date.now() - inicio) / 1000).toFixed(0)} s; ${process.platform}`);
  if (args.includes('--saida')) fs.writeFileSync(args[args.indexOf('--saida') + 1], JSON.stringify({ so: process.platform, testes: res, mutantes: mut }, null, 1));
  process.exit(falhas || vivos ? 1 : 0);
}
