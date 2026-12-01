// Roteiro de fundo da extensão (Manifest V3). Recebe do motor local, pela mensagem nativa do Chrome
// (ponte `com.prospeccao.ponte`) ou, como reserva, pelo HTTP local (127.0.0.1:47615), uma operação da
// interface `Acesso` do motor, cumpre-a numa aba do LinkedIn pelo roteiro de página (pagina.js) e
// devolve o resultado. Não lê cookie, senha nem a rede: as permissões do manifesto são só mensagem
// nativa, guarda das opções e despertador.
//
// Regras: só abre a conversa que o motor pedir; conversa patrocinada é reconhecida e deixada de lado;
// antes de ler ou enviar numa conversa lê o perfil do outro participante e recusa quando não é o pedido;
// antes de clicar em enviar confere destinatário e texto, e depois o indicador de enviada (recibo =
// identificador da mensagem). Conversa conhecida: abre, lê e envia pela página /messaging/thread/<id>/ na
// aba de trabalho em segundo plano (quinta medida: carrega numa aba nunca mostrada). A lista de conversas se
// lê na página «mensagem nova» (/messaging/thread/new/), que não abre conversa (sexta medida); NENHUM caminho
// visita a raiz /messaging/, que abre sozinha a conversa mais recente e a marca como lida (quinta medida).
// Toda leitura que não acha o lugar devolve falha com o motivo, nunca vazio. A área da bolha se decide pelo
// estado observado dentro de um prazo, nunca pela visibilidade da aba, e a extensão não finge para a página
// que a aba está à vista.
//
// 0.9.0 (décima sexta medida): o aceite de um convite se decide pela lista de conexões e pela de convites enviados,
// lidas inteiras, sem abrir o perfil (o perfil de quem não aceitou engana); a primeira mensagem a quem não tem
// conversa só sai para quem a lista de conexões confirma. A extensão volta a responder sozinha: cada pergunta à
// página tem prazo (uma aba congelada pelo Chrome não responde e deixava a operação pendurada, e as seguintes
// esperando atrás dela), cada operação tem prazo (`prazo_op_ms`; vencido, falha «nao_respondeu», a aba de trabalho
// é trocada e a fila anda), e a ligação com a ponte se refaz logo que cai.
//
// 0.10.0 (décima sétima medida, e décima a décima segunda no Sales Navigator): a lista de conexões se lê pelo bloco
// medido (sem item de lista; a data «Conexão feita em …» em cada bloco; da mais nova para a mais antiga) e cresce só
// pelo botão «Carregar mais». `convite_aceito` lê a lista de convites enviados inteira e, se a pessoa não está nela, a
// de conexões do topo até achar a pessoa, passar da data do convite ou chegar ao fim; leitura interrompida antes de
// uma dessas paradas é falha. Operações novas: `ler_busca_sales` (a busca de pessoas do Sales Navigator aberta numa
// aba, nunca pela metade) e `perfil_comum_do_lead` (do lead ao endereço comum do perfil, só lendo o menu do lead).
//
// 0.11.0 (décima oitava a vigésima medidas): a chave do perfil vale numa forma só em toda operação (decodificada, em
// minúsculas, NFC), com letra acentuada e símbolo («®»): a legível e a codificada da mesma pessoa dão a mesma resposta.
// Numa aba NUNCA mostrada a lista de conexões traz só as 10 primeiras e não tem o botão «Carregar mais»: nada no caminho
// do aceite depende de aba à vista. `convite_aceito {chave, desde?, nome?}`: a lista de convites enviados inteira
// («pendente»), depois as conexões já carregadas pela chave («aceito»), depois a busca de pessoas só de 1º grau pelo nome,
// conferindo a chave do cartão («aceito» ou «nenhuma»); o nome vem do argumento ou do que a extensão guardou ao ver a
// pessoa (`nomes_vistos`); sem nome, a falha própria `sem_nome`, nunca «nenhuma». `ler_conexoes` além das carregadas sem
// o botão: falha própria `conexoes_so_a_vista`, sem resposta parcial. O anexo: o campo escolhido pelo que ele aceita, a
// prévia com o nome do arquivo como sinal de anexo posto, «enviado» só com o nome do arquivo na mensagem nova, o anexo de
// mensagem enviada lido pela forma medida, e a prévia tirada da caixa quando o envio é recusado depois de posto.

//
// 0.17.7 (achado 76 do teste de verdade; ordem prospeccao-caixa-do-sales-navigator@2): `ler_caixa_sales` devolve a lista
// da caixa do Sales Navigator INTEIRA (identificador, nome, trecho e hora de cada conversa), para qualquer número de
// conversas; `quantas` só limita quantas se abrem. A 0.17.6 devolvia só as conversas que abriu: o motor pede a lista com
// `quantas: 0`, a resposta vinha sem conversa nenhuma e sem o aviso de caixa vazia, e a ligação a lia como «não carregou»
// (58 de 58 leituras no teste de verdade). Caixa vazia e lista que não chegou ficam como na 0.14.0.
//
// 0.17.0 (os testes que faltavam, pelo placar único dos 213 casos): o pedido vencido antes de começar não se cumpre
// (C33-02: a ponte e o HTTP local mandam `vence_em`; o Chrome parado lia o pedido velho quando voltava e mandava a
// mensagem que o motor já tinha dado por falha, e o motor mandava de novo: duas mensagens).
// C34-04: a conversa pedida com a pessoa esperada pela chave do perfil, sem o identificador interno dela guardado, lê o
// identificador no perfil dela antes (a 0.16.0 recusava a conversa da própria pessoa). C39-07: um alerta novo da página
// depois do clique de enviar o convite é a recusa dela, devolvida com o texto (`texto_da_pagina`); antes, falha sem texto.
// D71 (P25): a conversa da primeira mensagem pela lista abre os itens com o nome até achar, com o prazo da operação como
// teto (a 0.16.0 parava em 3).
//
// 0.16.0 (trigésima primeira medida): `conta_entrada` diz a conta do LinkedIn entrada no Chrome pelo endereço final do
// próprio perfil: abre `/in/me/` na aba de trabalho (em segundo plano) e lê o endereço em que a página termina. Com a
// forma `/in/<identificador>/`, a conta é o identificador; todo endereço final sem essa forma (a página de entrada, o
// próprio atalho `/in/me/`, outra página) é «não sei» (`conta: null`), nunca conta. Nunca por classe, cookie, pedido de
// rede ou pelo perfil de outra pessoa; abrir o próprio perfil não é visita a outra pessoa.
//
// 0.15.1 (vigésima nona medida): «Aceitou seu InMail» se lê DENTRO do item da mensagem de resposta da pessoa (o `span`
// com o ícone e o texto solto, antes do corpo), nunca do corpo nem do assunto; a 0.15.0 procurava a marca fora das
// mensagens e, na página de verdade, devolvia «aceitou: falso».
//
// 0.15.0 (vigésima oitava medida, que corrige a vigésima sétima; itens 86 e 87): na caixa do Sales Navigator o primeiro
// `article` ENVOLVE a caixa inteira; mensagem é todo `li` › `article`, a lista é todo `li` › `a` com o link da caixa, o
// nome da conversa vem do título «Conversa com <nome>» e «Aceitou seu InMail» do menor elemento que tem a marca, fora das
// mensagens; nada depende de estar ou não no primeiro bloco. A conversa que a lista mostra com trecho nunca volta com
// zero mensagens: é a falha `nao_carregou`.
// O conserto pela IA (itens 86 e 87): `usar_regras` (as regras em uso, que a página usa para achar o nome, o cargo, a hora,
// o controle de convidar e o campo de escrever), `retrato_para_achar` (só o pedaço da página onde o campo mora) e
// `testar_regra` (o teste próprio do campo, no navegador); campo não achado volta «campo «<campo>»: …».
//
// 0.14.0 (junção 5; vigésima sétima medida, a caixa de verdade do Sales Navigator): `ler_caixa_sales` ESPERA a lista,
// que chega depois da página; caixa vazia (`vazia: true`) só com o painel dizendo que está vazia, e lista que não
// chegou é a falha `nao_carregou`, nunca caixa vazia; o identificador de verdade (termina em «=»); as mensagens pela
// forma medida (li › article; autor, hora com o `datetime` em UTC, assunto, corpo e anexo pela posição).
//
// 0.13.0 (junção 4; vigésima segunda medida): `esta_respondendo` (a pergunta com nome próprio, sem página) e a caixa do
// Sales Navigator: `ler_caixa_sales`, `ler_conversa_sales` e `responder_sales` (só em conversa que já existe e em que a
// pessoa já respondeu; nunca mensagem paga nova; recibo só com a mensagem na conversa, com o texto e o anexo).
//
// 0.12.0 (vigésima terceira a vigésima quinta medidas): `retirar_convite {chave, nome?}` pela lista de convites enviados
// (o link «Retirar convite enviado a <nome>», o modal «Retirar convite» conferido pelo título e pelo texto das 3 semanas,
// o botão «Retirar»), com recibo SÓ depois do aviso «O convite enviado a <primeiro nome> foi retirado.», do sumiço do
// item e do contador um a menos. O convite pelo item «Convidar <nome> para se conectar» do menu «Mais» quando a primeira
// seção não tem o link (depois de uma retirada). O aviso «Você pode reenviar um convite 3 semanas após retirá-lo.» é a
// falha própria `retirado_ha_pouco` (nada saiu; não é passageira). A primeira mensagem devolve o identificador da
// conversa também quando o endereço da página não muda depois do envio (pela conversa já vista com o mesmo destinatário
// ou pela lista de conversas, conferindo a mensagem nova pelo identificador dela).

const PONTE = 'com.prospeccao.ponte';
// o identificador da conversa da caixa do Sales Navigator (vigésima sétima medida): letras, números, «-», «_» e «=» no fim
const ID_CAIXA_SALES = /^[A-Za-z0-9_-]+={0,2}$/;
const HTTP_RESERVA = 'http://127.0.0.1:47615';
const BASE_PADRAO = 'https://www.linkedin.com';

const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));
const falha = (tipo, motivo) => ({ falha: tipo, motivo });
// décima sétima medida: cada clique em «Carregar mais» traz 10 conexões em menos de 3 s; o prazo de cada clique é
// folgado, e o prazo de uma leitura da lista é proporcional ao número de cliques que ela pode pedir
const PRAZO_CLIQUE_MS = 10000;
// a data do convite, quando o motor não a dá e a extensão não a guardou: 45 dias atrás (a ordem)
const DIAS_SEM_DATA = 45;

// ---------------------------------------------------------------- opções (guardadas na extensão)
// base: https://www.linkedin.com ou a página de mentira local dos testes (http://127.0.0.1:<porta>).
// primeira_mensagem: caminho da primeira mensagem a quem ainda não tem conversa, para o gerente medir na
//   página de verdade: «pagina-nova» (padrão; /messaging/thread/new/?recipient=<do link do perfil>) ou
//   «bolha» (a bolha do perfil, na raiz separada; a carga dela vale por página e pede a aba ativa).
// prazo_area_ms: quanto esperar o lugar (lista, conversa, bolha) aparecer, e a conversa assentar, antes de
//   devolver a falha.
// assentar_ms: a conversa está lida inteira quando a contagem de mensagens fica igual por este tempo (oitava
//   medida: a página troca de conversa na hora e mostra as mensagens aos poucos).
// A aba de trabalho NUNCA é mostrada pela extensão (a opção antiga de mostrá-la uma vez saiu na 0.6.0: medida
// inútil na quinta medida e, na oitava, deixou a aba à vista).
// prazo_op_ms: quanto uma operação pode levar antes de a extensão desistir dela com a falha «nao_respondeu» (e
//   trocar a aba de trabalho, que pode estar congelada); a fila segue com a próxima.
const OPCOES_PADRAO = { base: BASE_PADRAO, primeira_mensagem: 'pagina-nova', prazo_area_ms: 15000, assentar_ms: 1500, canal_http: false, prazo_op_ms: 120000 };
async function opcoes() {
  const o = await chrome.storage.local.get(Object.keys(OPCOES_PADRAO));
  return { ...OPCOES_PADRAO, ...o };
}
function baseValida(b) {
  return b === BASE_PADRAO || /^http:\/\/127\.0\.0\.1:\d{1,5}$/.test(b);
}

// ---------------------------------------------------------------- o que a extensão sabe das conversas
// itens: a última lista lida (chave do item → nome, hora, trecho, posição entre iguais, patrocinada). O
//   item da lista não traz identificador (medido): a chave é da leitura e só vale enquanto o item estiver
//   igual na página.
// conversas: chave do item ou identificador da conversa → {conversa (do endereço), perfil do participante}.
// recipientes: chave do perfil → identificador do destinatário tirado do link «Enviar mensagem».
async function memoria() {
  const m = await chrome.storage.local.get(['itens', 'conversas', 'recipientes']);
  return { itens: m.itens || {}, conversas: m.conversas || {}, recipientes: m.recipientes || {} };
}
async function guardar(parte) { await chrome.storage.local.set(parte); }
async function chaveDoItem(x) {
  const bruto = new TextEncoder().encode([x.nome, x.hora, x.trecho, x.ordinal].join('\u001f'));
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', bruto));
  return 'item-' + Array.from(h.slice(0, 10)).map((b) => b.toString(16).padStart(2, '0')).join('');
}
const CONVERSA_VALIDA = /^[A-Za-z0-9_=-]+$/;

// A chave do perfil numa forma só (vigésima medida: o endereço do contato de teste 4 tem «®», que a página escreve
// «%C2%AE»): decodificada, em minúsculas, em NFC. Letra acentuada e símbolo valem; barra, «?», «#», «%» (depois de
// decodificar), espaço e controle, não. `null` = chave inválida. O endereço vai codificado (`caminhoDoPerfil`).
function normalizarChave(c) {
  if (typeof c !== 'string' || !c.trim()) return null;
  let s = c.trim();
  try { s = decodeURIComponent(s); } catch (_) { return null; }
  s = s.normalize('NFC').toLowerCase();
  if (!s || /[\s/?#%\u0000-\u001f]/.test(s)) return null;
  return s;
}
const caminhoDoPerfil = (k) => `/in/${encodeURIComponent(k)}/`;
const CHAVE_INVALIDA = 'chave de perfil inválida';

// A conta entrada (0.16.0, trigésima primeira medida): o endereço do próprio perfil termina em `/in/<identificador>/`.
// A conta se lê SÓ do endereço final, na página do LinkedIn (ou da mentira) que a extensão usa; `null` = «não sei».
const ATALHO_DO_PROPRIO_PERFIL = '/in/me/';
function contaDoEndereco(url, base) {
  let u;
  try { u = new URL(url); } catch (_) { return null; }
  if (u.origin !== new URL(base).origin) return null;
  const m = /^\/in\/([^/]+)\/?$/.exec(u.pathname);
  if (!m) return null;
  const k = normalizarChave(m[1]);
  if (!k || k === 'me') return null;
  return k;
}

// ---------------------------------------------------------------- a aba de trabalho
// id da aba que a extensão usa (aberta em segundo plano). Fica também guardado (`aba_trabalho`): o roteiro de
// fundo perde a memória quando a extensão recarrega ou o Chrome o para, e sem isso a aba antiga ficava órfã
// (oitava medida). Ao abrir o Chrome o número guardado não vale (as abas renascem com outro número): esquece.
let abaTrabalho = null;

async function abaViva(id) {
  if (id == null) return null;
  try { return await chrome.tabs.get(id); } catch (_) { return null; }
}

function esperarCarga(id, prazo = 20000) {
  return new Promise((ok) => {
    let feito = false;
    const fim = (v) => { if (!feito) { feito = true; chrome.tabs.onUpdated.removeListener(ouvir); clearTimeout(t); ok(v); } };
    const ouvir = (tid, info) => { if (tid === id && info.status === 'complete') fim(true); };
    const t = setTimeout(() => fim(false), prazo);
    chrome.tabs.onUpdated.addListener(ouvir);
    chrome.tabs.get(id).then((a) => { if (a.status === 'complete' && a.url && !a.pendingUrl) fim(true); }, () => fim(false));
  });
}

// As regras aprendidas em uso (itens 86 e 87): o motor as manda inteiras por `usar_regras` (`{campo: regra}`; vazio = as
// do programa); ficam guardadas e vão junto em toda pergunta à página. A forma de cada regra é a do motor
// (`motor/src/regras.rs`): «tag» ou «tag[atributo=valor]».
const CAMPOS_DE_REGRA = ['perfil.nome', 'perfil.cargo', 'conversa.hora', 'perfil.convidar', 'conversa.escrever'];
const FORMA_DA_REGRA = /^[A-Za-z][A-Za-z0-9-]*(\[\s*[A-Za-z_:][A-Za-z0-9_:.-]*\s*(=[^\]]*)?\])?$/;
let regrasCache = null;
async function regrasEmUso() {
  if (regrasCache) return regrasCache;
  regrasCache = (await chrome.storage.local.get('regras')).regras || {};
  return regrasCache;
}

const SEM_RESPOSTA = Symbol('sem resposta');
async function naPagina(id, op, args, prazo = 30000) {
  args = { ...(args || {}), regras: await regrasEmUso() };
  // o roteiro de página entra quando a página termina de carregar; tenta até ele responder. Cada pergunta tem o
  // prazo que resta: uma página congelada (o Chrome congela abas em segundo plano) aceita a pergunta e nunca
  // responde, e sem prazo a operação ficava pendurada para sempre (décima sexta medida)
  const fim = Date.now() + prazo;
  let ultimo = null;
  while (Date.now() < fim) {
    try {
      let t = null;
      const r = await Promise.race([chrome.tabs.sendMessage(id, { para: 'pagina', op, args }),
        new Promise((ok) => { t = setTimeout(() => ok(SEM_RESPOSTA), Math.max(1, fim - Date.now())); })]);
      clearTimeout(t);
      if (r === SEM_RESPOSTA) return falha('nao_respondeu', `a página não respondeu (${op}) em ${(prazo / 1000).toFixed(1)} s`);
      if (r !== undefined) return r;
    } catch (e) { ultimo = e; }
    await espera(150);
  }
  return falha('nao_carregou', `a página não respondeu (${op}): ${ultimo ? ultimo.message : 'sem resposta'}`);
}

// a aba de trabalho que não responde (congelada) sai: a próxima operação abre outra, em segundo plano
async function trocarAba(id) {
  if (abaTrabalho === id) abaTrabalho = null;
  await chrome.storage.local.set({ aba_trabalho: null });
  try { await chrome.tabs.remove(id); } catch (_) { /* já fechada */ }
}

async function obterAba() {
  const o = await opcoes();
  if (abaTrabalho == null) {
    // memória perdida (extensão recarregada ou roteiro de fundo parado): a aba guardada, se ainda está viva e
    // no LinkedIn (ou na página de mentira), continua sendo a de trabalho
    const g = (await chrome.storage.local.get('aba_trabalho')).aba_trabalho;
    const t = await abaViva(g);
    if (t && (t.url || t.pendingUrl || '').startsWith(o.base + '/')) {
      abaTrabalho = t.id;
      // o roteiro de página da extensão antiga não responde mais: recarrega a página para ele entrar de novo
      const e = await naPagina(t.id, 'estado', {}, 1500);
      if (e.falha) { await chrome.tabs.reload(t.id); await esperarCarga(t.id); }
    }
  }
  const viva = await abaViva(abaTrabalho);
  if (viva) return viva.id;
  // aba nova, em segundo plano: não tira a pessoa do que ela está fazendo (e nunca é mostrada)
  const a = await chrome.tabs.create({ url: o.base + '/feed/', active: false });
  abaTrabalho = a.id;
  await chrome.storage.local.set({ aba_trabalho: a.id });
  await esperarCarga(a.id);
  return abaTrabalho;
}

// A raiz de mensagens abre sozinha a conversa mais recente e a marca como lida (quinta medida): nenhum
// caminho da extensão vai até ela.
function eRaizDeMensagens(caminho) {
  return /^\/messaging\/?(\?.*)?$/.test(caminho);
}

// recarregar: só para página que não se atualiza sozinha (a lista de convites enviados); as outras, se a aba
// já está nelas, ficam como estão
async function ir(caminho, { recarregar = false } = {}) {
  const o = await opcoes();
  if (eRaizDeMensagens(caminho)) return { erro: falha('recusa', 'a raiz de mensagens abre conversa sozinha: a extensão não vai até ela') };
  const id = await obterAba();
  const destino = o.base + caminho;
  // cada documento tem a sua origem de tempo: espera-se a resposta de um documento NOVO (o antigo ainda
  // responde durante a troca de página)
  // (a página congelada que não respondeu aqui volta com a navegação abaixo: medido no teste da aba congelada)
  const antes = await naPagina(id, 'estado', {}, 3000);
  // já está na página certa: não recarrega (a carga da bolha vale por página; recarregar a perderia)
  if (antes && !antes.falha && antes.url === destino && !recarregar) {
    if (antes.verificacao) return { id, erro: falha('verificacao', 'pedido de verificação') };
    return { id, estado: antes };
  }
  const origemAntes = antes && !antes.falha ? antes.origem : null;
  await chrome.tabs.update(id, { url: destino });
  const fim = Date.now() + 30000;
  while (Date.now() < fim) {
    const e = await naPagina(id, 'estado', {}, 5000);
    if (!e.falha && e.origem !== origemAntes) {
      if (e.verificacao) return { id, erro: falha('verificacao', 'pedido de verificação') };
      return { id, estado: e };
    }
    await espera(100);
  }
  return { id, erro: falha('nao_carregou', 'a página não carregou: ' + caminho) };
}

// depois do clique num item da lista: espera a aba estar na página de uma conversa (troca de documento ou
// troca de endereço sem recarregar, as duas servem)
async function esperarConversaAberta(id, prazo) {
  const fim = Date.now() + prazo;
  while (Date.now() < fim) {
    const e = await naPagina(id, 'estado', {}, 3000);
    if (!e.falha) {
      if (e.verificacao) return falha('verificacao', 'pedido de verificação');
      const m = /^\/messaging\/thread\/([^/?]+)\/?/.exec(e.caminho);
      if (m && m[1] !== 'new') return { conversa: decodeURIComponent(m[1]) };
    }
    await espera(150);
  }
  return falha('area', 'a conversa não abriu depois do clique no item da lista');
}

// a conversa conhecida: o identificador do endereço, pela chave do item (aberta antes) ou direto
async function resolverConversa(conversa) {
  if (!CONVERSA_VALIDA.test(conversa || '')) return { erro: falha('recusa', 'conversa inválida') };
  if (!conversa.startsWith('item-')) {
    const mem = await memoria();
    return { id: conversa, conhecida: mem.conversas[conversa] || null };
  }
  const mem = await memoria();
  const c = mem.conversas[conversa];
  if (!c) return { erro: falha('recusa', 'conversa da lista ainda não aberta: abra-a antes (abrir_conversa)') };
  return { id: c.conversa, conhecida: c };
}

// ---------------------------------------------------------------- as operações do motor
const OPS = {
  async tipo() { return 'extensao'; },

  // junção 4: a pergunta com nome próprio «está respondendo?»; não lê nem mexe em página nenhuma
  async esta_respondendo() { return { respondendo: true, versao: chrome.runtime.getManifest().version }; },

  // 0.16.0 (trigésima primeira medida): a conta do LinkedIn entrada no Chrome. Abre o endereço do próprio perfil na aba
  // de trabalho, que nunca é mostrada, e espera o endereço final (a medida viu a página pronta em até 6 s; aqui, até
  // `prazo_area_ms`): com a forma do perfil, `{conta, endereco_final}`; sem ela no prazo, ou fora do atalho e parado por
  // `assentar_ms`, `{conta: null, endereco_final, motivo}` («não sei»). O pedido de verificação é a falha própria dele.
  async conta_entrada() {
    const o = await opcoes();
    const r = await ir(ATALHO_DO_PROPRIO_PERFIL, { recarregar: true });
    if (r.erro) return r.erro;
    const fim = Date.now() + o.prazo_area_ms;
    let e = r.estado;
    let desde = Date.now();
    for (;;) {
      if (e.verificacao) return falha('verificacao', 'pedido de verificação');
      const conta = contaDoEndereco(e.url, o.base);
      if (conta) return { conta, endereco_final: new URL(e.url).pathname };
      const caminho = new URL(e.url).pathname;
      const noAtalho = /^\/in\/me\/?$/.test(caminho);
      if (Date.now() >= fim || (!noAtalho && Date.now() - desde >= o.assentar_ms)) {
        return { conta: null, endereco_final: caminho, motivo: `o endereço final do próprio perfil (${caminho}) não tem a forma do perfil: não sei a conta entrada` };
      }
      await espera(200);
      const n = await naPagina(r.id, 'estado', {}, 3000);
      if (!n.falha) { if (n.url !== e.url) desde = Date.now(); e = n; }
    }
  },

  async configurar(a) {
    const novo = {};
    const antes = await opcoes();
    if (a.base !== undefined) {
      if (!baseValida(a.base)) return falha('recusa', 'endereço fora do LinkedIn e da página de mentira local');
      novo.base = a.base;
    }
    if (a.primeira_mensagem !== undefined) {
      if (!['pagina-nova', 'bolha'].includes(a.primeira_mensagem)) return falha('recusa', 'primeira_mensagem: pagina-nova ou bolha');
      novo.primeira_mensagem = a.primeira_mensagem;
    }
    if (a.prazo_area_ms !== undefined) novo.prazo_area_ms = Math.max(1000, Math.min(120000, Number(a.prazo_area_ms) || 15000));
    if (a.assentar_ms !== undefined) novo.assentar_ms = Math.max(300, Math.min(30000, Number(a.assentar_ms) || 1500));
    if (a.canal_http !== undefined) novo.canal_http = !!a.canal_http;
    if (a.prazo_op_ms !== undefined) novo.prazo_op_ms = Math.max(5000, Math.min(600000, Number(a.prazo_op_ms) || 120000));
    await chrome.storage.local.set(novo);
    if (novo.base && novo.base !== antes.base) { abaTrabalho = null; await guardar({ itens: {}, conversas: {}, recipientes: {}, conexoes: {}, convites_vistos: {}, nomes_vistos: {}, aba_trabalho: null, limite_nota: null }); }
    if (novo.canal_http) laçoHttp();
    return await opcoes();
  },

  // a busca que a PESSOA deixou aberta: a aba mais recente com uma busca de pessoas
  async ler_busca_aberta() {
    const o = await opcoes();
    const abas = (await chrome.tabs.query({ url: o.base.replace(/:\d+$/, '') + '/search/results/people/*' }))
      .filter((t) => t.url && t.url.startsWith(o.base + '/search/results/people/'))
      .sort((x, y) => (y.lastAccessed || 0) - (x.lastAccessed || 0));
    if (!abas.length) return falha('recusa', 'nenhuma aba com busca de pessoas aberta');
    return naPagina(abas[0].id, 'ler_busca', {});
  },

  async ler_perfil({ chave }) {
    const k = normalizarChave(chave);
    if (!k) return falha('recusa', CHAVE_INVALIDA);
    const r = await ir(caminhoDoPerfil(k));
    if (r.erro) return r.erro;
    const p = await naPagina(r.id, 'ler_perfil', {});
    if (p.falha) return p;
    if (p.nome) await lembrarNomes({ [k]: p.nome });
    // o identificador interno da pessoa (o recipient do link «Enviar mensagem» do próprio perfil; só com conexão)
    const id = await lembrarRecipiente(r.id, k);
    return { ...p, id_interno: id || null };
  },

  // O convite a esta pessoa foi aceito? Sem abrir o perfil (décima sexta medida: o perfil de quem não aceitou engana) e
  // sem nada que dependa de aba à vista (vigésima medida: numa aba nunca mostrada a lista de conexões só traz as 10
  // primeiras, sem o botão «Carregar mais»). Três passos, nesta ordem: (1) a lista de convites enviados, lida inteira:
  // está nela, «pendente»; (2) as conexões já carregadas (as 10 do topo, sem clicar), pela chave: achou, «aceito»;
  // (3) a busca de pessoas só de 1º grau pelo NOME, conferindo a chave do cartão: o cartão dela, «aceito»; nenhum cartão
  // com a chave dela («Nenhum resultado» ou só homônimos), «nenhuma» (recusado ou retirado). O nome: o argumento `nome`,
  // senão o que a extensão guardou ao ver a pessoa (lista de enviados, convite, perfil). Sem nome para buscar, a falha
  // própria `sem_nome`: sem procurar a pessoa nunca se responde «nenhuma». `desde` (opcional, a data do convite) só se
  // devolve: não decide (parar pela data respondia «nenhuma» sem procurar a pessoa). Leitura interrompida (lista que não
  // se achou, as primeiras conexões incompletas, busca sem resultado nem «Nenhum resultado») é a falha dela.
  async convite_aceito({ chave, desde, nome }) {
    const k = normalizarChave(chave);
    if (!k) return falha('recusa', CHAVE_INVALIDA);
    if (nome !== undefined && nome !== null && typeof nome !== 'string') return falha('recusa', 'nome: um texto');
    const d = await dataDoConvite(k, desde);
    if (d.falha) return d;
    const base = { desde: d.data, desde_fonte: d.fonte };
    const pend = await listaInteira('/mynetwork/invitation-manager/sent/', 'ler_convites');
    if (pend.falha) return pend;
    await lembrarConvitesVistos(pend);
    if (pend.some((x) => x.chave === k)) {
      return { aceito: false, estado: 'pendente', por: 'convites-enviados', motivo: `o convite está na lista de convites enviados (${pend.length} lidos, inteira)`, lidas: 0, cliques: 0, ...base };
    }
    const con = await conexoesCarregadas();
    if (con.falha) return con;
    const b2 = { ...base, lidas: con.conexoes.length, total: con.total, cliques: 0 };
    if (con.conexoes.some((x) => x.chave === k)) {
      await confirmarConexoes([k]);
      return { aceito: true, estado: 'aceito', por: 'conexoes-carregadas', motivo: `o endereço do perfil está nas ${con.conexoes.length} conexões carregadas (de ${con.total})`, ...b2 };
    }
    const nm = typeof nome === 'string' && nome.trim() ? { nome: nome.trim(), fonte: 'argumento' } : await nomeGuardado(k);
    if (!nm) return falha('sem_nome', `«${k}» não está na lista de convites enviados (${pend.length}, inteira) nem nas ${con.conexoes.length} conexões carregadas, e não há nome para a busca de 1º grau (nem o argumento «nome», nem o nome visto pela extensão): sem procurar a pessoa não há resposta, e nada foi dito como «nenhuma»`);
    const bu = await buscaPrimeiroGrau(nm.nome);
    if (bu.falha) return bu;
    const b3 = { ...b2, nome_fonte: nm.fonte, cartoes: bu.cartoes.length };
    const cartao = bu.cartoes.find((x) => x.chave === k);
    if (cartao) {
      if (!cartao.primeiro_grau) return falha('nao_achei', `não achei na página: o grau «1°» no cartão de «${k}» da busca de 1º grau pelo nome «${nm.nome}»`);
      await confirmarConexoes([k]);
      return { aceito: true, estado: 'aceito', por: 'busca-primeiro-grau', motivo: `o cartão de «${k}» está na busca de pessoas só de 1º grau pelo nome «${nm.nome}» (${bu.cartoes.length} cartão(ões))`, ...b3 };
    }
    return { aceito: false, estado: 'nenhuma', por: 'busca-primeiro-grau', motivo: `não está na lista de convites enviados (${pend.length}, inteira), nem nas ${con.conexoes.length} conexões carregadas, nem na busca de 1º grau pelo nome «${nm.nome}» (${bu.cartoes.length ? bu.cartoes.length + ' cartão(ões), nenhum com a chave dela' : '«Nenhum resultado»'}): o convite foi recusado ou retirado, não aceito`, ...b3 };
  },

  // a lista de conexões (para o motor, o gerente e os testes): cada uma com a chave, o endereço, o nome, o cargo e a data
  // em que foi feita. `ate` (data, opcional): do topo até passar dela; `quantidade` (opcional): as N primeiras; sem
  // limite, a lista inteira, com prazo proporcional ao contador. As chaves lidas ficam guardadas como confirmadas.
  async ler_conexoes({ ate, quantidade } = {}) {
    let dia = null;
    if (ate !== undefined && ate !== null) { dia = diaLocal(ate); if (!dia) return falha('recusa', 'ate: uma data (aaaa-mm-dd)'); }
    const q = quantidade === undefined || quantidade === null ? null : Number(quantidade);
    if (q !== null && !(Number.isInteger(q) && q > 0)) return falha('recusa', 'quantidade: um número inteiro positivo');
    const con = await conexoesDoTopo({ ate: dia, quantidade: q });
    if (con.falha) return con;
    return con.conexoes;
  },

  // Décima segunda medida: o controle do dono pelo endereço do perfil, o diálogo na raiz separada conferido pelo
  // nome, a nota conferida contra o limite lido na página (guardado: `limite_nota`, o da conta ligada) e o
  // recibo só depois do aviso e do «Pendente». A página NÃO recarrega depois do envio; o pedido de verificação
  // leva a outra página: confere-se até a confirmação, o aviso de limite ou a verificação, com prazo.
  async enviar_convite({ chave, nota }) {
    const kc = normalizarChave(chave);
    if (!kc) return falha('recusa', CHAVE_INVALIDA);
    const r = await ir(caminhoDoPerfil(kc));
    if (r.erro) return r.erro;
    const p = await naPagina(r.id, 'ler_perfil', {});
    if (p.falha) return p;
    const c = await naPagina(r.id, 'convite', { nome: p.nome, nota: nota || null }, 20000);
    if (c.limite) await guardar({ limite_nota: c.limite });
    if (c.falha) return c;
    const fim = Date.now() + 15000;
    let k = null;
    while (Date.now() < fim) {
      await espera(300);
      await esperarCarga(r.id, 5000);
      k = await naPagina(r.id, 'conferir_convite', { nome: p.nome });
      if (!k.falha || k.falha === 'limite' || k.falha === 'verificacao' || k.texto_da_pagina) break;
    }
    if (k.falha) return k;
    // a hora do convite, para `convite_aceito` saber até onde ler a lista de conexões
    const vistos = (await chrome.storage.local.get('convites_vistos')).convites_vistos || {};
    vistos[kc] = new Date().toISOString();
    await chrome.storage.local.set({ convites_vistos: vistos });
    await lembrarNomes({ [kc]: p.nome });
    return { urn: null, conversa: null, convite: { pendente: true, aviso: k.aviso, nota: c.nota, limite: c.limite } };
  },

  // o limite de caracteres da nota lido na página no último convite com nota (null = ainda não lido)
  async limite_nota() {
    const m = await chrome.storage.local.get('limite_nota');
    return { limite: m.limite_nota || null };
  },

  async enviar_mensagem({ destino, texto, anexo }) {
    const o = await opcoes();
    if (!texto && !anexo) return falha('recusa', 'sem texto e sem anexo');
    if (destino && destino.conversa) {
      // conversa conhecida: pela página da conversa, na aba de trabalho em segundo plano
      const c = await resolverConversa(destino.conversa);
      if (c.erro) return c.erro;
      if (c.conhecida && c.conhecida.patrocinada) return falha('recusa', 'conversa patrocinada');
      const mem = await memoria();
      // de quem a conversa deve ser: o que o motor disse ou, sem isso, o participante visto ao abri-la
      const pessoa = (destino.pessoa ? normalizarChave(destino.pessoa) : null) || (c.conhecida && c.conhecida.perfil && c.conhecida.perfil.chave) || null;
      const r = await ir(`/messaging/thread/${c.id}/`);
      if (r.erro) return r.erro;
      const e = await naPagina(r.id, 'enviar_na_conversa', { conversa: c.id, pessoa, recipient: pessoa ? mem.recipientes[pessoa] : null,
        texto, anexo, prazoArea: o.prazo_area_ms, assentarMs: o.assentar_ms }, o.prazo_area_ms + 30000);
      return e.falha ? e : { urn: e.urn, conversa: c.id, perfil: e.perfil };
    }
    if (!(destino && destino.pessoa)) return falha('recusa', 'sem destino');
    const chave = normalizarChave(destino.pessoa);
    if (!chave) return falha('recusa', CHAVE_INVALIDA);
    // décima sexta medida: a primeira mensagem só sai para quem é conexão confirmada (o link de mensagem do perfil
    // aparece também para quem não é conexão, na conta que escreve a quem não é conexão). Confirmada antes (guardada em
    // `conexoes` por uma leitura da lista ou pelo aceite) não pede outra leitura. Senão, sem aba à vista (vigésima
    // medida): as conexões já carregadas pela chave e, fora delas, a busca de 1º grau pelo nome com a chave do cartão
    const k0 = chave;
    if (!((await chrome.storage.local.get('conexoes')).conexoes || {})[k0]) {
      const con = await conexoesCarregadas();
      if (con.falha) return con;
      if (!con.conexoes.some((x) => x.chave === k0)) {
        let nm = await nomeGuardado(k0);
        if (!nm) {
          const r0 = await ir(caminhoDoPerfil(k0));
          if (r0.erro) return r0.erro;
          const p0 = await naPagina(r0.id, 'ler_perfil', {});
          if (p0.falha) return p0;
          nm = { nome: p0.nome, fonte: 'perfil' };
        }
        const bu = await buscaPrimeiroGrau(nm.nome);
        if (bu.falha) return bu;
        if (!bu.cartoes.some((x) => x.chave === k0 && x.primeiro_grau)) {
          return falha('nao_conexao', `«${k0}» não está nas ${con.conexoes.length} conexões carregadas nem na busca de 1º grau pelo nome «${nm.nome}»: a primeira mensagem só sai para conexão confirmada; nada foi aberto nas mensagens`);
        }
      }
      await confirmarConexoes([k0]);
    }
    const r = await ir(caminhoDoPerfil(chave));
    if (r.erro) return r.erro;
    const p = await naPagina(r.id, 'ler_perfil', {});
    if (p.falha) return p;
    if (o.primeira_mensagem === 'bolha') {
      const b = await naPagina(r.id, 'abrir_bolha', { nome: p.nome, prazoArea: o.prazo_area_ms }, o.prazo_area_ms * 2 + 10000);
      if (b.falha) return b;
      const e = await naPagina(r.id, 'enviar_na_bolha', { nome: p.nome, texto, anexo }, 40000);
      if (e.falha) return e;
      return { urn: e.urn, conversa: null };
    }
    // padrão (décima quinta medida): a página de mensagem nova pelo ENDEREÇO do link «Enviar mensagem» do próprio
    // perfil (/messaging/compose/?profileUrn=…&recipient=…); sem ele (não é conexão), recusa sem abrir nada
    const x = await naPagina(r.id, 'recipiente', {});
    const rec = x && !x.falha ? x.recipient : null;
    if (!rec || !x.caminho || !x.caminho.startsWith('/messaging/compose/')) return falha('recusa', 'sem o link «Enviar mensagem» do próprio perfil (não é conexão de 1º grau); nada foi aberto');
    const mem0 = await memoria();
    mem0.recipientes[chave] = rec;
    await guardar({ recipientes: mem0.recipientes });
    const n = await ir(x.caminho);
    if (n.erro) return n.erro;
    const e = await naPagina(n.id, 'enviar_na_nova', { nome: p.nome, recipient: rec, texto, anexo, prazoArea: o.prazo_area_ms }, o.prazo_area_ms + 40000);
    if (e.falha) return e;
    if (!e.conversa) {
      // vigésima quinta medida: a resposta do envio veio sem a conversa (o endereço não mudou no prazo). A mensagem já
      // saiu (recibo pelo identificador dela): a conversa se acha sem enviar nada de novo
      const achada = await conversaDoEnvio(n.id, rec, p.nome, e.urn);
      e.conversa = achada.conversa; e.conversa_por = achada.por; e.conversa_busca = achada.busca || null;
    }
    if (e.conversa) {
      const mem = await memoria();
      // o participante como a página da conversa o mostra: o identificador interno do perfil (sétima medida)
      mem.conversas[e.conversa] = { conversa: e.conversa, perfil: { nome: p.nome, chave: rec, url: null }, patrocinada: false };
      await guardar({ conversas: mem.conversas });
    }
    return { urn: e.urn, conversa: e.conversa, ...(e.conversa_por ? { conversa_por: e.conversa_por } : {}), ...(e.conversa_busca ? { conversa_busca: e.conversa_busca } : {}) };
  },

  // Vigésima quarta medida: retirar o convite ainda pendente. Lista de convites enviados (recarregada), o item pela chave,
  // o link «Retirar convite enviado a <nome>», o modal conferido, o botão «Retirar»; recibo só depois do aviso, do sumiço
  // do item e do contador um a menos. A hora da retirada fica guardada (`retirados`).
  async retirar_convite({ chave, nome }) {
    const kc = normalizarChave(chave);
    if (!kc) return falha('recusa', CHAVE_INVALIDA);
    const o = await opcoes();
    const r = await ir('/mynetwork/invitation-manager/sent/', { recarregar: true });
    if (r.erro) return r.erro;
    const x = await naPagina(r.id, 'retirar_convite', { chave: kc, nome: nome || null, prazoArea: o.prazo_area_ms }, o.prazo_area_ms + 30000);
    if (x.falha) return x;
    const ret = (await chrome.storage.local.get('retirados')).retirados || {};
    ret[kc] = new Date().toISOString();
    await chrome.storage.local.set({ retirados: ret });
    await lembrarNomes({ [kc]: x.nome });
    return { urn: null, conversa: null, retirada: { retirado: true, aviso: x.aviso, nome: x.nome, contador_antes: x.contador_antes, contador_depois: x.contador_depois, em: ret[kc] } };
  },

  // D80, item 5 (junção 3): a busca de pessoas pelos termos, na aba de trabalho, lida como a busca aberta; não abre perfil,
  // não convida, não escreve
  async buscar_pessoas({ termos }) {
    const t = String(termos || '').trim();
    if (!t) return falha('recusa', 'sem termos para buscar');
    const r = await ir('/search/results/people/?keywords=' + encodeURIComponent(t));
    if (r.erro) return r.erro;
    return naPagina(r.id, 'ler_busca', {});
  },

  // a lista na página «mensagem nova», que não abre conversa; nunca pela raiz
  async ler_lista_conversas() {
    const o = await opcoes();
    const r = await ir('/messaging/thread/new/');
    if (r.erro) return r.erro;
    const l = await naPagina(r.id, 'ler_lista', { prazoArea: o.prazo_area_ms }, o.prazo_area_ms + 10000);
    if (l.falha) return l;
    const itens = {};
    const out = [];
    for (const x of l) {
      const chave = await chaveDoItem(x);
      itens[chave] = { nome: x.nome, hora: x.hora, trecho: x.trecho, ordinal: x.ordinal, patrocinada: x.patrocinada };
      out.push({ conversa: chave, chave, nome: x.nome, trecho: x.trecho, hora: x.hora, nao_lida: x.nao_lida, patrocinada: x.patrocinada });
    }
    await guardar({ itens });
    return out;
  },

  // só a conversa pedida: pela chave do item (clica nele na página «mensagem nova») ou pelo identificador
  // da conversa (abre a página dela). A patrocinada já reconhecida não se abre. `pessoa` (opcional): de
  // quem a conversa deve ser; se não for, recusa sem ler.
  async abrir_conversa({ conversa, pessoa }) {
    const o = await opcoes();
    if (!CONVERSA_VALIDA.test(conversa || '')) return falha('recusa', 'conversa inválida');
    // 0.17.0 (C34-04): a pessoa esperada pela chave do perfil, sem o identificador interno dela guardado (a extensão a viu
    // só antes de ser conexão, no convite): a página da conversa mostra o participante pelo identificador interno, e sem
    // ele a conversa da própria pessoa era recusada. Lê o identificador no perfil dela antes (uma vez; fica guardado)
    const pk0 = pessoa ? normalizarChave(pessoa) : null;
    if (pk0 && !(await memoria()).recipientes[pk0]) {
      const r0 = await ir(caminhoDoPerfil(pk0));   // sem o perfil (a chave é o próprio identificador interno), segue
      if (!r0.erro) await lembrarRecipiente(r0.id, pk0);
    }
    const mem = await memoria();
    let id = null; let nomeEsperado = null; let aba = null;
    if (conversa.startsWith('item-')) {
      const it = mem.itens[conversa];
      if (!it) return falha('recusa', 'item da lista desconhecido (leia a lista de novo)');
      if (it.patrocinada) return falha('recusa', 'conversa patrocinada');
      const r = await ir('/messaging/thread/new/');
      if (r.erro) return r.erro;
      const k = await naPagina(r.id, 'clicar_item', { ...it, prazoArea: o.prazo_area_ms }, o.prazo_area_ms + 10000);
      if (k.falha) return k;
      const a = await esperarConversaAberta(r.id, o.prazo_area_ms + 10000);
      if (a.falha) return a;
      id = a.conversa; nomeEsperado = it.nome; aba = r.id;
    } else {
      const c = mem.conversas[conversa];
      if (c && c.patrocinada) return falha('recusa', 'conversa patrocinada');
      const r = await ir(`/messaging/thread/${conversa}/`);
      if (r.erro) return r.erro;
      id = conversa; aba = r.id;
    }
    const pk = pessoa ? normalizarChave(pessoa) : null;
    const lida = await naPagina(aba, 'ler_conversa', { conversa: id, pessoa: pk, recipient: pk ? mem.recipientes[pk] : null,
      nomeEsperado, prazoArea: o.prazo_area_ms, assentarMs: o.assentar_ms }, o.prazo_area_ms + 10000);
    if (lida.falha) return lida;
    const registro = { conversa: lida.conversa, perfil: lida.perfil, patrocinada: lida.patrocinada };
    mem.conversas[lida.conversa] = registro;
    if (conversa !== lida.conversa) mem.conversas[conversa] = registro;
    await guardar({ conversas: mem.conversas });
    if (lida.patrocinada) return falha('recusa', 'conversa patrocinada');
    return { conversa: lida.conversa, perfil: lida.perfil, mensagens: lida.mensagens.map(({ enviada, ...m }) => m) };
  },

  // de quem é a conversa (identificador interno do participante), SEM abrir: só o que a extensão já viu ao
  // abrir antes aquela chave ou conversa; item novo da lista = não sei (null)
  async perfil_da_conversa({ conversa }) {
    const mem = await memoria();
    const c = mem.conversas[conversa];
    return { perfil: c && c.perfil && c.perfil.chave ? c.perfil.chave : null };
  },

  // o identificador interno da pessoa cujo perfil tem esta chave, lido antes no perfil (sem abrir página)
  async id_interno({ chave }) {
    const mem = await memoria();
    const k = normalizarChave(chave);
    return { id: (k && mem.recipientes[k]) || null };
  },

  // décima terceira medida: cada convite com o endereço do perfil, a chave, o nome, o tempo e a nota
  async ler_convites_pendentes() {
    const o = await opcoes();
    const r = await ir('/mynetwork/invitation-manager/sent/', { recarregar: true });
    if (r.erro) return r.erro;
    const l = await naPagina(r.id, 'ler_convites', { prazoArea: o.prazo_area_ms }, o.prazo_area_ms + 15000);
    if (!l.falha) await lembrarConvitesVistos(l);
    return l;
  },

  // A busca de pessoas do Sales Navigator que a PESSOA deixou aberta numa aba (décima e décima primeira medidas): o
  // total, a página e, de cada item, o nome, o cargo, a empresa, o local, o grau e o endereço do lead. Rola item a item
  // na aba dela; nunca devolve a busca pela metade: com a página escondida os itens não se preenchem e a resposta é a
  // falha «busca_sales_escondida». `pagina` (opcional): vai a essa página da busca antes de ler (só quando pedida).
  async ler_busca_sales({ pagina } = {}) {
    const o = await opcoes();
    const raiz = o.base.replace(/:\d+$/, '');
    const abas = (await chrome.tabs.query({ url: raiz + '/sales/*' }))
      .filter((t) => t.url && t.url.startsWith(o.base + '/sales/'))
      .sort((x, y) => (y.lastAccessed || 0) - (x.lastAccessed || 0));
    const busca = abas.find((t) => new URL(t.url).pathname.replace(/\/$/, '') === '/sales/search/people'
      || new URL(t.url).pathname.startsWith('/sales/search/people/'));
    if (!busca) {
      if (abas.some((t) => new URL(t.url).pathname.startsWith('/sales/on-boarding/'))) return falha('recusa', 'o Sales Navigator está nas boas-vindas (aceite de termos, que é da pessoa): nada foi clicado');
      return falha('recusa', 'nenhuma aba com a busca de pessoas do Sales Navigator aberta');
    }
    if (pagina !== undefined && pagina !== null) {
      const n = Number(pagina);
      if (!(Number.isInteger(n) && n > 0)) return falha('recusa', 'pagina: um número inteiro positivo');
      const antes = await naPagina(busca.id, 'estado', {}, 5000);
      if (antes.falha) return antes;
      const p = await naPagina(busca.id, 'ir_para_pagina_sales', { pagina: n }, 5000);
      if (p.falha) return p;
      if (p.mudou) {
        const fimP = Date.now() + 30000;
        let e = null;
        while (Date.now() < fimP) { e = await naPagina(busca.id, 'estado', {}, 5000); if (!e.falha && e.origem !== antes.origem) break; await espera(150); }
        if (!e || e.falha || e.origem === antes.origem) return falha('nao_carregou', `a página ${n} da busca não carregou`);
      }
    }
    estenderPrazo(25 * 5000 + 30000);
    return naPagina(busca.id, 'ler_busca_sales', { prazoItemMs: 4000 }, 25 * 5000 + 20000);
  },

  // Do endereço de um lead do Sales Navigator ao endereço comum do perfil (décima segunda medida), pelo link
  // «Visualizar perfil do LinkedIn» do menu de ações do lead, na aba de trabalho. Não salva, não convida, não escreve.
  // Abrir a página do lead conta como visita ao perfil (décima medida).
  async perfil_comum_do_lead({ lead }) {
    const o = await opcoes();
    let caminho = null;
    try { const u = new URL(String(lead || ''), o.base); caminho = u.origin === new URL(o.base).origin ? u.pathname : null; } catch (_) { caminho = null; }
    const m = caminho && /^\/sales\/lead\/([^/?#]+)\/?$/.exec(caminho);
    if (!m || !/^ACw[A-Za-z0-9_-]+,[A-Z_]+,[A-Za-z0-9_-]+$/.test(decodeURIComponent(m[1]))) return falha('recusa', 'endereço de lead inválido (/sales/lead/<ACw…>,NAME_SEARCH,<código>)');
    const r = await ir(`/sales/lead/${m[1]}`);
    if (r.erro) return r.erro;
    const p = await naPagina(r.id, 'perfil_do_lead', {}, 20000);
    if (p.falha) return p;
    return { ...p, lead: decodeURIComponent(m[1]).split(',')[0] };
  },

  // ---------- a caixa do Sales Navigator (vigésima segunda medida; junção 4) ----------
  // Ler: a lista de conversas (nome, trecho) e, de cada uma (até `quantas`), se a pessoa respondeu, abrindo a conversa
  // pelo endereço /sales/inbox/<id>. Responder: só numa conversa que já existe e em que a pessoa já respondeu (aceitou a
  // mensagem paga); nunca inicia mensagem paga nova; o recibo só com a mensagem na conversa, com o texto e o anexo.
  // 0.17.7 (achado 76 do teste de verdade): a lista volta INTEIRA, para qualquer número de conversas; `quantas` só limita
  // quantas se abrem para ler dentro (as primeiras da lista), e só essas trazem `respondeu`, `aceitou` e `mensagens`. A
  // 0.17.6 devolvia só as abertas: pedida com `quantas: 0`, como o motor pede, a caixa com conversas voltava sem nenhuma.
  async ler_caixa_sales({ quantas = 10 } = {}) {
    const r = await ir('/sales/inbox');
    if (r.erro) return r.erro;
    const l = await naPagina(r.id, 'ler_lista_sales', { prazoMs: 12000 }, 20000);
    if (l.falha) return l;
    const n = Math.max(0, Math.min(50, Number(quantas) || 0));
    if (l.vazia) return { conversas: [], lidas: 0, na_lista: 0, vazia: true };
    const lista = l.conversas.map((x) => ({ ...x }));
    for (const x of lista.slice(0, n)) {
      const c = await OPS.ler_conversa_sales({ conversa: x.conversa });
      if (c.falha) return { ...c, motivo: `conversa ${x.conversa}: ${c.motivo}` };
      Object.assign(x, { respondeu: c.respondeu, aceitou: c.aceitou, mensagens: c.mensagens.length });
    }
    return { conversas: lista, lidas: Math.min(n, lista.length), na_lista: lista.length, vazia: false };
  },

  async ler_conversa_sales({ conversa }) {
    if (!ID_CAIXA_SALES.test(String(conversa || ''))) return falha('recusa', 'conversa: o identificador da caixa do Sales Navigator');
    const r = await ir(`/sales/inbox/${conversa}`);
    if (r.erro) return r.erro;
    return naPagina(r.id, 'ler_conversa_sales', { conversa }, 20000);
  },

  async responder_sales({ conversa, texto, anexo, nome }) {
    if (!ID_CAIXA_SALES.test(String(conversa || ''))) return falha('recusa', 'conversa: o identificador de uma conversa que já existe na caixa do Sales Navigator');
    if (!String(texto || '').trim() && !anexo) return falha('recusa', 'texto vazio e sem anexo');
    const r = await ir(`/sales/inbox/${conversa}`);
    if (r.erro) return r.erro;
    estenderPrazo(60000);
    return naPagina(r.id, 'responder_sales', { conversa, texto: String(texto || ''), anexo: anexo || null, nome: nome || null }, 45000);
  },

  // ---------- o conserto pela IA (itens 86 e 87) ----------
  // `usar_regras {regras}`: as regras em uso, inteiras (a nova troca a anterior do mesmo campo; o campo que não vem
  // volta à regra do programa). `retrato_para_achar {campo, alvo}`: abre a página onde o campo mora (o perfil da
  // chave, para o nome, o cargo e o controle de convidar; a conversa, para a hora; a conversa ou a mensagem nova da
  // chave, para o campo de escrever) e devolve só o pedaço da página onde ele mora. `testar_regra {campo, alvo,
  // regra}`: na mesma página, o teste próprio do campo para a regra proposta, `{passou, valor, motivo}`. Nada escreve.
  async usar_regras({ regras } = {}) {
    if (!regras || typeof regras !== 'object' || Array.isArray(regras)) return falha('recusa', 'regras: um objeto {campo: regra}');
    const novas = {};
    for (const [c, r] of Object.entries(regras)) {
      if (!CAMPOS_DE_REGRA.includes(c)) return falha('recusa', 'campo desconhecido: ' + c);
      if (typeof r !== 'string' || !FORMA_DA_REGRA.test(r.trim())) return falha('recusa', `a regra de ${c} não está na forma tag ou tag[atributo=valor]`);
      novas[c] = r.trim();
    }
    regrasCache = novas;
    await chrome.storage.local.set({ regras: novas });
    return { ok: true, regras: novas };
  },

  async retrato_para_achar({ campo, alvo }) {
    const a = await abrirAlvo(campo, alvo);
    if (a.falha) return a;
    return naPagina(a.id, 'retrato', { campo }, 20000);
  },

  async testar_regra({ campo, alvo, regra }) {
    if (typeof regra !== 'string' || !FORMA_DA_REGRA.test(regra.trim())) return { passou: false, valor: '', motivo: 'a regra não está na forma tag ou tag[atributo=valor]' };
    const a = await abrirAlvo(campo, alvo);
    if (a.falha) return a;
    return naPagina(a.id, 'testar_regra', { campo, regra: regra.trim() }, 20000);
  },

  // o número do menu do topo, na aba de trabalho como está: NÃO é sinal confiável de resposta nova (quarta
  // e quinta medidas); devolvido só como informação, com confiavel: false
  async ler_menu() {
    const id = await obterAba();
    return naPagina(id, 'ler_menu', {});
  },

  // para o teste e para a pessoa conferir: o que a aba de trabalho mostra agora, sem mudar nada
  async estado_da_aba() {
    const id = await abaViva(abaTrabalho);
    if (!id) return { aba: null };
    return { aba: id.id, ...(await naPagina(id.id, 'estado', {})) };
  },
};

// A página onde o campo mora, aberta na aba de trabalho: o perfil da chave (nome, cargo, convidar); a conversa (hora); a
// conversa ou, para uma chave de perfil, a página de mensagem nova do link do próprio perfil (escrever). Só abre.
async function abrirAlvo(campo, alvo) {
  if (!CAMPOS_DE_REGRA.includes(campo)) return falha('recusa', 'campo desconhecido: ' + campo);
  const a = String(alvo || '');
  if (campo.startsWith('perfil.')) {
    const k = normalizarChave(a);
    if (!k) return falha('recusa', CHAVE_INVALIDA);
    const r = await ir(caminhoDoPerfil(k));
    return r.erro || { id: r.id };
  }
  const mem = await memoria();
  const conversa = CONVERSA_VALIDA.test(a) && (mem.conversas[a] || /^2-/.test(a) || campo === 'conversa.hora');
  if (conversa) {
    const r = await ir(`/messaging/thread/${a}/`);
    return r.erro || { id: r.id };
  }
  const k = normalizarChave(a);
  if (!k) return falha('recusa', 'alvo: o identificador da conversa ou a chave do perfil');
  const r = await ir(caminhoDoPerfil(k));
  if (r.erro) return r.erro;
  const x = await naPagina(r.id, 'recipiente', {});
  if (!x || x.falha || !x.caminho || !x.caminho.startsWith('/messaging/compose/')) return falha('recusa', 'sem o link «Enviar mensagem» do próprio perfil (não é conexão de 1º grau); nada foi aberto');
  const n = await ir(x.caminho);
  return n.erro || { id: n.id };
}

// A conversa de uma primeira mensagem já enviada cuja página não trocou de endereço (vigésima quinta medida): o endereço
// da aba lido de novo; a conversa já vista com o mesmo destinatário (identificador interno); ou a lista de conversas, só
// os itens com o nome da pessoa, abertos um a um até achar a mensagem nova pelo identificador dela. 0.17.0 (D71, P25):
// abre os itens com o nome ATÉ ACHAR, sem número fixo (a 0.16.0 parava em 3); o teto é o prazo da operação
// (`prazo_op_ms`), contado do começo da busca: depois dele não se abre outro item, e o prazo da operação se estende para
// a abertura em curso terminar (a mensagem já saiu: a operação nunca acaba em «nao_respondeu» por causa da busca, que
// o motor tomaria por falha passageira e mandaria de novo). Não achou: `null`, dito na resposta como `conversa_por:
// null`, com `conversa_busca` (itens com o nome, abertos, e se parou no fim da lista ou no teto); o recibo da mensagem
// vale do mesmo jeito.
const UMA_ABERTURA_MS = (o) => 3 * (o.prazo_area_ms + 10000) + 5000;   // o pior caso de uma `abrir_conversa` por item
async function conversaDoEnvio(aba, rec, nome, urn) {
  const est = await naPagina(aba, 'estado', {}, 3000);
  const m = est && !est.falha && /^\/messaging\/thread\/([A-Za-z0-9_=-]+)\/?/.exec(est.caminho || '');
  if (m && m[1] !== 'new') return { conversa: m[1], por: 'endereco' };
  const mem = await memoria();
  const vista = Object.values(mem.conversas).find((c) => c && c.perfil && c.perfil.chave === rec && !c.patrocinada && !String(c.conversa).startsWith('item-'));
  if (vista) return { conversa: vista.conversa, por: 'conversa-vista' };
  const o = await opcoes();
  const fimBusca = Date.now() + o.prazo_op_ms;
  estenderPrazo(o.prazo_op_ms + UMA_ABERTURA_MS(o) + 15000);
  const l = await OPS.ler_lista_conversas();
  if (l.falha) return { conversa: null, por: null, busca: { itens: null, abertos: 0, parou: 'lista: ' + l.falha } };
  const comNome = l.filter((x) => x.nome === nome && !x.patrocinada);
  let abertos = 0;
  for (const it of comNome) {
    if (Date.now() >= fimBusca) return { conversa: null, por: null, busca: { itens: comNome.length, abertos, parou: 'teto' } };
    estenderPrazo(UMA_ABERTURA_MS(o));
    const a = await OPS.abrir_conversa({ conversa: it.chave });
    abertos++;
    if (!a.falha && a.mensagens.some((x) => x.urn === urn)) return { conversa: a.conversa, por: 'lista', busca: { itens: comNome.length, abertos, parou: 'achou' } };
  }
  return { conversa: null, por: null, busca: { itens: comNome.length, abertos, parou: 'fim da lista' } };
}

// uma lista que só vale inteira (convites enviados, conexões): a página recarregada, lida até o contador
async function listaInteira(caminho, op) {
  const o = await opcoes();
  const r = await ir(caminho, { recarregar: true });
  if (r.erro) return r.erro;
  return naPagina(r.id, op, { prazoArea: o.prazo_area_ms }, o.prazo_area_ms + 15000);
}

// A lista de conexões do topo para baixo (décima sétima medida), até achar `chave`, passar da data `ate`, ler
// `quantidade` ou chegar ao fim; o prazo é proporcional aos cliques em «Carregar mais» que a leitura pode pedir. Quem
// foi lido fica guardado como conexão confirmada (`conexoes`: chave → hora em que a lista o confirmou).
async function conexoesDoTopo({ chave = null, ate = null, quantidade = null } = {}) {
  const o = await opcoes();
  const r = await ir('/mynetwork/invite-connect/connections/', { recarregar: true });
  if (r.erro) return r.erro;
  const c = await naPagina(r.id, 'contar_conexoes', { prazoArea: o.prazo_area_ms }, o.prazo_area_ms + 5000);
  if (c.falha) return c;
  const cliques = Math.ceil((quantidade ? Math.min(quantidade, c.n) : c.n) / 10);
  const prazo = o.prazo_area_ms + 10000 + cliques * PRAZO_CLIQUE_MS;
  estenderPrazo(prazo + 15000);
  const l = await naPagina(r.id, 'ler_conexoes', { prazoArea: o.prazo_area_ms, prazoCliqueMs: PRAZO_CLIQUE_MS, chave, ate, quantidade }, prazo);
  if (l.falha) return l;
  const g = (await chrome.storage.local.get('conexoes')).conexoes || {};
  const agora = new Date().toISOString();
  for (const x of l.conexoes) g[x.chave] = agora;
  await chrome.storage.local.set({ conexoes: g });
  return l;
}

// As conexões já carregadas na abertura da lista (as 10 do topo; vigésima medida: numa aba nunca mostrada são as únicas),
// sem clicar em nada. Menos que as primeiras que a página deveria mostrar (o contador ou 10) é lista incompleta: falha.
async function conexoesCarregadas() {
  const o = await opcoes();
  const r = await ir('/mynetwork/invite-connect/connections/', { recarregar: true });
  if (r.erro) return r.erro;
  const l = await naPagina(r.id, 'conexoes_carregadas', { prazoArea: o.prazo_area_ms }, o.prazo_area_ms + 10000);
  if (l.falha) return l;
  await confirmarConexoes(l.conexoes.map((x) => x.chave));
  return l;
}
// A busca de pessoas só de 1º grau pelo nome (vigésima medida: monta numa aba nunca mostrada; o cartão de quem é conexão
// traz o link /in/<chave> e «• 1°»; quem não é: «Nenhum resultado»). Devolve os cartões (chave, nome, primeiro_grau).
async function buscaPrimeiroGrau(nome) {
  const o = await opcoes();
  const r = await ir('/search/results/people/?keywords=' + encodeURIComponent(nome) + '&network=%5B%22F%22%5D', { recarregar: true });
  if (r.erro) return r.erro;
  return naPagina(r.id, 'ler_busca_primeiro_grau', { prazoArea: o.prazo_area_ms }, o.prazo_area_ms + 10000);
}
async function confirmarConexoes(chaves) {
  if (!chaves.length) return;
  const g = (await chrome.storage.local.get('conexoes')).conexoes || {};
  const agora = new Date().toISOString();
  for (const k of chaves) g[k] = agora;
  await chrome.storage.local.set({ conexoes: g });
}
// o nome de cada pessoa que a extensão viu (lista de convites enviados, convite, perfil), por chave
async function lembrarNomes(mapa) {
  const g = (await chrome.storage.local.get('nomes_vistos')).nomes_vistos || {};
  let mudou = false;
  for (const [k, n] of Object.entries(mapa)) if (k && n && g[k] !== n) { g[k] = n; mudou = true; }
  if (mudou) await chrome.storage.local.set({ nomes_vistos: g });
}
async function nomeGuardado(k) {
  const n = ((await chrome.storage.local.get('nomes_vistos')).nomes_vistos || {})[k];
  return n ? { nome: n, fonte: 'guardado pela extensão' } : null;
}

// a data (aaaa-mm-dd, no fuso da máquina) de uma data ou hora dada
function diaLocal(v) {
  if (typeof v !== 'string' || !v) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
  const t = new Date(v);
  if (Number.isNaN(t.getTime())) return null;
  const d2 = (n) => String(n).padStart(2, '0');
  return `${t.getFullYear()}-${d2(t.getMonth() + 1)}-${d2(t.getDate())}`;
}
// a data do convite: o argumento, senão a hora guardada pela extensão, senão 45 dias atrás
async function dataDoConvite(k, desde) {
  if (desde !== undefined && desde !== null) {
    const d = diaLocal(desde);
    return d ? { data: d, fonte: 'argumento' } : falha('recusa', 'desde: uma data ou hora (aaaa-mm-dd ou ISO)');
  }
  const g = ((await chrome.storage.local.get('convites_vistos')).convites_vistos || {})[k];
  if (g) return { data: diaLocal(g), fonte: 'guardada pela extensão' };
  return { data: diaLocal(new Date(Date.now() - DIAS_SEM_DATA * 86400000).toISOString()), fonte: `sem data: ${DIAS_SEM_DATA} dias` };
}
// a primeira vez que a extensão vê cada convite na lista de enviados (sem apagar a hora do envio já guardada)
async function lembrarConvitesVistos(lista) {
  const g = (await chrome.storage.local.get('convites_vistos')).convites_vistos || {};
  let mudou = false;
  const agora = new Date().toISOString();
  for (const x of lista) if (x && x.chave && !g[x.chave]) { g[x.chave] = agora; mudou = true; }
  if (mudou) await chrome.storage.local.set({ convites_vistos: g });
  await lembrarNomes(Object.fromEntries(lista.filter((x) => x && x.chave && x.nome).map((x) => [x.chave, x.nome])));
}

// o destinatário do link «Enviar mensagem» do perfil aberto, guardado por chave do perfil
async function lembrarRecipiente(aba, chave) {
  const x = await naPagina(aba, 'recipiente', {});
  if (!x || x.falha || !x.recipient) return null;
  const mem = await memoria();
  mem.recipientes[chave] = x.recipient;
  await guardar({ recipientes: mem.recipientes });
  return x.recipient;
}

// uma operação por vez, na ordem de chegada, cada uma com prazo (décima sexta medida: uma operação pendurada
// deixava as seguintes esperando para sempre): vencido o prazo, a falha «nao_respondeu», a aba de trabalho sai
// (pode estar congelada) e a fila segue
function executar(pedido) {
  const p = fila.then(async () => {
    const f = OPS[pedido && pedido.op];
    if (!f) return falha('rede', 'operação desconhecida: ' + (pedido && pedido.op));
    // 0.17.0 (C33-02): o pedido que venceu antes de começar (o Chrome parado, o computador dormindo, ou a fila atrás de
    // outra operação) não se cumpre: quem pediu já recebeu «nao_respondeu» e pede de novo; cumpri-lo agora mandaria a
    // mesma mensagem duas vezes. `vence_em` vem da ponte e do HTTP local (milissegundos desde 1970)
    if (pedido && Number.isFinite(pedido.vence_em) && Date.now() > pedido.vence_em) {
      return falha('nao_respondeu', `o pedido «${pedido.op}» venceu às ${new Date(pedido.vence_em).toISOString()}, antes de a extensão começar (${((Date.now() - pedido.vence_em) / 1000).toFixed(0)} s depois); nada foi feito`);
    }
    const o = await opcoes();
    let t = null;
    // o prazo da operação; a leitura longa da lista de conexões o estende pelo tamanho dela (`estenderPrazo`)
    let limite = Date.now() + o.prazo_op_ms;
    estenderAtual = (ms) => { limite = Math.max(limite, Date.now() + ms); };
    const vencido = new Promise((ok) => { const ver = () => { const f = limite - Date.now(); if (f <= 0) ok(SEM_RESPOSTA); else t = setTimeout(ver, f); }; t = setTimeout(ver, o.prazo_op_ms); });
    try {
      const r = await Promise.race([Promise.resolve().then(() => f(pedido.args || {})), vencido]);
      if (r !== SEM_RESPOSTA) return r;
      if (abaTrabalho != null) await trocarAba(abaTrabalho);
      return falha('nao_respondeu', `a extensão não terminou «${pedido.op}» em ${(o.prazo_op_ms / 1000).toFixed(0)} s; a aba de trabalho foi trocada`);
    } catch (e) { return falha('rede', String(e && e.message || e)); } finally { clearTimeout(t); estenderAtual = null; }
  });
  fila = p.catch(() => {});
  return p;
}
let fila = Promise.resolve();
let estenderAtual = null;
function estenderPrazo(ms) { if (estenderAtual) estenderAtual(ms); }
globalThis.executar = executar; // usado pelos testes pelo protocolo de depuração do Chrome de teste

// ---------------------------------------------------------------- canal 1: mensagem nativa (ponte)
// A ligação cai quando a ponte sai (o sistema a mata, o Chrome a fecha) ou o roteiro de fundo é parado; ao cair,
// religa logo (décima sexta medida), com espera crescente enquanto a ponte não abre (sem ponte registrada, a cada
// até 30 s) e o despertador de 30 s como reserva. A resposta vai pela porta em que o pedido chegou.
let porta = null;
let religar = null;
let esperaReligar = 300;
function ligarPonte() {
  if (porta) return;
  if (religar) { clearTimeout(religar); religar = null; }
  let p;
  try { p = chrome.runtime.connectNative(PONTE); } catch (_) { p = null; }
  if (!p) { religar = setTimeout(ligarPonte, esperaReligar); esperaReligar = Math.min(30000, esperaReligar * 2); return; }
  porta = p;
  const desde = Date.now();
  p.onMessage.addListener(async (m) => {
    esperaReligar = 300;
    if (!m || m.id === undefined) return;
    const r = await executar(m);
    try { p.postMessage({ id: m.id, resultado: r }); } catch (_) { /* porta caiu */ }
  });
  p.onDisconnect.addListener(() => {
    void chrome.runtime.lastError;
    if (porta === p) porta = null;
    if (Date.now() - desde > 5000) esperaReligar = 300;
    if (!religar) religar = setTimeout(() => { religar = null; ligarPonte(); }, esperaReligar);
    esperaReligar = Math.min(30000, esperaReligar * 2);
  });
}

// ---------------------------------------------------------------- canal 2: HTTP local (reserva)
let lacoHttpAtivo = false;
async function laçoHttp() {
  if (lacoHttpAtivo) return;
  const o = await opcoes();
  if (!o.canal_http) return;
  lacoHttpAtivo = true;
  const ate = Date.now() + 25000; // cada volta dura até o despertador seguinte
  try {
    while (Date.now() < ate) {
      let pedido = null;
      try {
        const r = await fetch(HTTP_RESERVA + '/proxima', { cache: 'no-store' });
        if (r.status === 200) pedido = await r.json();
      } catch (_) { pedido = null; }
      if (pedido && pedido.id !== undefined) {
        const res = await executar(pedido);
        try {
          await fetch(HTTP_RESERVA + '/resposta', { method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: pedido.id, resultado: res }) });
        } catch (_) { /* motor saiu */ }
      } else {
        await espera(300);
      }
    }
  } finally { lacoHttpAtivo = false; }
}

chrome.alarms.create('acordar', { periodInMinutes: 0.5 });
chrome.alarms.onAlarm.addListener((a) => { if (a.name === 'acordar') { ligarPonte(); laçoHttp(); } });
// Chrome aberto de novo: as abas renascem com outro número, a aba guardada não vale
chrome.runtime.onStartup.addListener(() => { chrome.storage.local.remove('aba_trabalho'); ligarPonte(); laçoHttp(); });
// instalada ou atualizada: a opção antiga de mostrar a aba (0.5.0 e antes) sai do armazenamento
chrome.runtime.onInstalled.addListener(() => { chrome.storage.local.remove('mostrar_uma_vez'); ligarPonte(); laçoHttp(); });
ligarPonte();
laçoHttp();
