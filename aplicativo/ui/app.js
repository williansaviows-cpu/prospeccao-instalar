// A tela do aplicativo, versão 2: cada área é a cópia da montagem de uma página do LinkedIn (a lista em
// LEIA.md, «Qual página cada área copia»). Fala com o motor só por pedidos («pedido» no Tauri; POST
// /pedido na ponte de ensaio e no modo local), e o motor atende como tela. Nenhum valor visual aqui: a
// aparência mora em estilo.css.
import { ICONES } from './icones.js';

// ---------- ponte com o motor ----------
async function pedir(nome, args = {}) {
  let r;
  if (window.__TAURI__ && window.__TAURI__.core) {
    r = await window.__TAURI__.core.invoke('pedido', { nome, args });
  } else {
    const resp = await fetch('/pedido', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ nome, args }) });
    r = await resp.json();
  }
  if (!r.ok) throw new Error(r.erro || 'erro sem motivo');
  return r.dado;
}

// ---------- ajudantes ----------
// junção 10: o caminho inteiro de uma pasta não tem espaço e passaria da borda do cartão; ele pode quebrar depois de
// cada barra e, num pedaço comprido sem espaço, a cada 10 letras (o elemento de quebra não entra no texto copiado).
// O defeito plantado M-T27 o deixa inteiro.
function quebravel(t) {
  const x = String(t || '');
  if (mutanteDaTela('M-T27') || !/[\\/]\S{12,}/.test(x)) return x;
  const quebra = () => document.createElement('wbr');
  return x.split(/([\\/])/).flatMap((p) => {
    if (p === '/' || p === '\\') return [p, quebra()];
    if (p.length <= 16 || /\s/.test(p)) return [p];
    const partes = p.match(/.{1,10}/g) || [p];
    return partes.flatMap((q, k) => (k ? [quebra(), q] : [q]));
  });
}
// o levantamento por programa (testes/desenho-regras.mjs) lê o que cada controle faz: o texto da função ligada ao clique e à
// mudança dele fica guardado no próprio elemento; nada do que o controle faz muda
const ligarEvento = EventTarget.prototype.addEventListener;
EventTarget.prototype.addEventListener = function (tipo, f, o) {
  if (f && (tipo === 'click' || tipo === 'change' || tipo === 'input') && typeof Element !== 'undefined' && this instanceof Element) (this.levantamentoFaz ||= []).push(String(f));
  return ligarEvento.call(this, tipo, f, o);
};
// ordem prospeccao-desenho-telas-nomes-e-textos@2, passo 2: todo texto do sistema passa por esta função só de mostrar,
// que tira a aspa angular (inclusive do texto que vem do motor e da Ajuda), sem pôr outro destaque no lugar. Texto de quem
// usa (mensagem a contato, conteúdo de conversa, regra, nome digitado) não passa por ela: vai como nó de texto pronto
// (`deQuemUsa`), ou dentro de um elemento de conteúdo (as classes de CONTEUDO, o campo de texto)
const ASPA_ANGULAR = /[\u00ab\u00bb]/g;
function mostrar(t) { return String(t).replace(ASPA_ANGULAR, ''); }
const deQuemUsa = (t) => document.createTextNode(t === null || t === undefined ? '' : String(t));
const CONTEUDO = /(^|\s)(nota|balao|trecho|nome-link)(\s|$)/;
const ATRIBUTO_DE_TEXTO = new Set(['placeholder', 'title', 'aria-label']);
class MarcaDaAjuda { constructor(chave) { this.chave = chave; } }
function h(tag, attrs = {}, ...filhos) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : (ATRIBUTO_DE_TEXTO.has(k) ? mostrar(v) : v));
  }
  const conteudo = tag === 'textarea' || CONTEUDO.test(el.className || '') || el.hasAttribute('data-de-quem-usa');
  for (const f of filhos.flat()) {
    if (f === null || f === undefined || f === false) continue;
    // a marca de que a explicação de uma chave vale para este lugar (passo 1): vira só o atributo data-explica do elemento
    // (nada vai à tela nem ao leitor de tela); a segunda chave do mesmo elemento vai para data-explica-tambem
    if (f instanceof MarcaDaAjuda) { if (!el.dataset.explica) el.dataset.explica = f.chave; else el.dataset.explicaTambem = `${el.dataset.explicaTambem || ''} ${f.chave}`.trim(); continue; }
    el.append(f instanceof Node ? f : document.createTextNode(conteudo ? String(f) : mostrar(f)));
  }
  return el;
}
function icone(nome) {
  const i = ICONES[nome];
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  if (!i) return svg;
  svg.setAttribute('viewBox', i.viewBox);
  svg.setAttribute('fill', i.fill || 'currentColor');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = i.corpo;
  return svg;
}

// ---------- o catálogo de componentes (ordem prospeccao-desenho-regras-e-componentes@1) ----------
// Todo elemento clicável da tela nasce de uma destas funções, uma por componente do catálogo fechado
// (desenho/regras.json, «componentes», com os estados, a regra de quando se usa e a origem medida). Cada uma põe a
// classe do componente e a marca data-componente, que o conferente das regras (testes/conferir-regras.mjs) lê; as
// telas chamam estas funções e nunca escrevem h('button' …), h('input' …), h('select' …) ou h('textarea' …) por
// conta própria (o conferente barra). A aparência de cada componente mora em estilo.css, só com os papéis.
function comClasse(base, attrs) {
  const a = { ...(attrs || {}) };
  a.class = a.class ? `${base} ${a.class}` : base;
  return a;
}
function componente(nome, tag, base, attrs, filhos) {
  const el = h(tag, comClasse(base, attrs), ...filhos);
  el.dataset.componente = nome;
  return el;
}
const CLASSE_DO_BOTAO = { principal: 'bt-azul', contorno: 'bt-contorno', discreto: 'bt-fantasma' };
// botão: «principal» (o ato do lugar, um por lugar), «contorno» (os outros atos), «discreto» (ato de menos peso numa
// linha ou cartão); «-pequeno» é a letra de apoio forte (14px), para linha e cartão cheios
function botao(tipo, attrs, ...filhos) {
  const [t, tam] = tipo.split('-');
  return componente(`botao-${t}`, 'button', `${CLASSE_DO_BOTAO[t]}${tam === 'pequeno' ? ' p14' : ''}`, attrs, filhos);
}
const botaoIcone = (attrs, ...filhos) => componente('botao-icone', 'button', 'bt-icone', attrs, filhos);
const link = (attrs, ...filhos) => componente('link', 'button', 'link-azul', attrs, filhos);
const aba = (attrs, ...filhos) => componente('aba', 'button', 'aba', { role: 'tab', ...attrs }, filhos);
const pilula = (attrs, ...filhos) => componente('pilula', 'button', 'pilula', attrs, filhos);
const pilulaDeConversas = (attrs, ...filhos) => componente('pilula-de-conversas', 'button', 'msg-pilula', attrs, filhos);
const itemDaBarra = (attrs, ...filhos) => componente('item-da-barra', 'button', 'menu-item', attrs, filhos);
const itemDaColuna = (attrs, ...filhos) => componente('item-da-coluna', 'button', 'item-esq', attrs, filhos);
const itemDaConversa = (attrs, ...filhos) => componente('item-da-conversa', 'button', 'msg-item', attrs, filhos);
const campoTexto = (attrs) => componente('campo', 'input', 'campo', attrs, []);
const campoDeBusca = (attrs) => componente('campo-de-busca', 'input', 'campo-de-busca', { type: 'search', ...attrs }, []);
const arquivoEscondido = (attrs) => componente('arquivo-escondido', 'input', 'so-leitor', { type: 'file', ...attrs }, []);
const areaDeTexto = (attrs, ...filhos) => componente('area-de-texto', 'textarea', 'area', attrs, filhos);
const caixaDeEscolha = (attrs, ...opcoes) => componente('caixa-de-escolha', 'select', 'campo', attrs, opcoes);
const caixaDeMarcar = (attrs) => componente('caixa-de-marcar', 'input', 'caixa-de-marcar', { type: 'checkbox', ...attrs }, []);
// interruptor (cópia do controle de ligar e desligar das páginas de ajustes): a palavra do estado à esquerda e o
// trilho à direita; a caixa de marcar de verdade fica por cima do trilho, invisível, com papel de interruptor. O toque
// não muda nada sozinho: chama `aoMudar` (a mesma função que o botão de antes chamava, com a mesma confirmação) e a
// tela se redesenha pelo estado que o motor devolve. `attrs` vai para a caixa de marcar (id e marcas do ensaio).
// a palavra do estado do interruptor, a mesma em toda a tela, como a referência (ordem
// prospeccao-desenho-telas-nomes-e-textos@2, passo 4); o nome da coisa fica no rótulo da linha
const PALAVRA_DO_INTERRUPTOR = ['Desativado', 'Ativado'];
function interruptor({ ligado, palavra, rotulo, aoMudar, disabled = false, attrs = {}, attrsPalavra = {} }) {
  const caixa = h('input', {
    type: 'checkbox', role: 'switch', class: 'interruptor-caixa', checked: ligado ? true : null, disabled: disabled ? true : null,
    'aria-label': rotulo, 'aria-checked': ligado ? 'true' : 'false', ...attrs,
    onclick: (ev) => { ev.preventDefault(); if (!disabled) aoMudar(ev); },
    onkeydown: (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); ev.target.click(); } },
  });
  const el = h('label', { class: 'interruptor', 'data-ligado': ligado ? 'sim' : 'nao' },
    h('span', { class: 'interruptor-palavra', ...attrsPalavra }, ligado ? PALAVRA_DO_INTERRUPTOR[1] : PALAVRA_DO_INTERRUPTOR[0]), caixa,
    h('span', { class: 'interruptor-trilho', 'aria-hidden': 'true' }));
  el.dataset.componente = 'interruptor';
  return el;
}
// linha que abre outro lugar (cópia da linha de ajuste da lista de uma categoria): a linha inteira é o controle, com
// o rótulo à esquerda, o valor de agora à direita e a seta depois dele
function linhaQueAbre({ rotulo, valor, ic, attrs = {}, attrsValor = {}, onclick }) {
  const el = h('button', { class: 'linha-que-abre', onclick, ...attrs },
    ic ? (() => { const x = icone(ic); x.classList.add('linha-icone'); return x; })() : null,
    h('span', { class: 'linha-rotulo' }, rotulo),
    valor ? h('span', { class: 'linha-valor', ...attrsValor }, valor) : null,
    (() => { const s = icone('arrow-right-outline-small'); s.setAttribute('data-seta', ''); s.classList.add('linha-seta'); return s; })());
  el.dataset.componente = 'linha-que-abre';
  return el;
}
// os componentes que não se clicam, também do catálogo: cartão, cartão de ajustes, linha de ajuste, linha de lista
// (convite, conexão, notificação), recado, estado vazio, modal, selo e foto
const cartaoDeAjustes = (attrs, ...filhos) => componente('cartao-de-ajustes', 'section', 'config-cartao', attrs, filhos);
const linhaDeAjuste = (tag, attrs, ...filhos) => componente('linha-de-ajuste', tag, 'config-linha', attrs, filhos);
const CLASSE_DA_LINHA = { convite: 'linha-convite', conexao: 'linha-conexao', notificacao: 'linha-not' };
const linhaDeLista = (tipo, tag, attrs, ...filhos) => componente('linha-de-lista', tag, CLASSE_DA_LINHA[tipo], attrs, filhos);
// a notificação que abre o lugar onde se resolve (ordem prospeccao-desenho-telas-nomes-e-textos@2, passo 7): a linha inteira
// é o controle, como a linha da página de notificações da referência
const notificacaoQueAbre = (attrs, ...filhos) => componente('notificacao-que-abre', 'button', 'linha-not notificacao-que-abre', { type: 'button', ...attrs }, filhos);
const recado = (erro, attrs, ...filhos) => componente('recado', 'p', erro ? 'recado erro' : 'recado', attrs, filhos);
const modal = (attrs) => componente('modal', 'dialog', 'modal', attrs, []);
const selo = (attrs, ...filhos) => componente('selo', 'span', 'selo', attrs, filhos);
// linha de informação: a mesma montagem da linha que abre, sem a seta e sem efeito ao passar o mouse (não se clica)
const linhaDeInformacao = (ic, rotulo, valor, attrs = {}, attrsValor = {}) => componente('linha-de-informacao', 'div', 'linha-info', attrs,
  [(() => { const x = icone(ic); x.classList.add('linha-icone'); return x; })(), h('span', { class: 'linha-rotulo' }, rotulo), h('span', { class: 'linha-valor', ...attrsValor }, valor)]);
// ---------- fim do catálogo de componentes ----------
function hora(iso) {
  if (!iso) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(iso);
  return m ? `${m[3]}/${m[2]} ${m[4]}:${m[5]}` : iso;
}
// a data e a hora inteiras (dd/mm/aaaa hh:mm), sem corte; a hora que o LinkedIn dá em texto vai como veio (passo 8)
// passo 13 da ordem prospeccao-desenho-telas-nomes-e-textos@2 (regra b): o tipo, a campanha, a conta e quem escreve, cada um
// na sua linha (antes, juntados pela bolinha, coisas de natureza diferente)
const maiuscula = (t) => (t ? String(t).charAt(0).toUpperCase() + String(t).slice(1) : t);
function linhasSobre(partes) { return partes.filter(Boolean).map((t) => h('p', { class: 'sobre' }, t)); }
// ordem prospeccao-desenho-cortes-e-funcao@1, passo 2: a linha de apoio de um item de lista (um fato que existe e distingue o
// item). Sem o dado, não há linha. A marca data-apoio diz de que dado é a linha; `comum` é como a linha se diz no alto da
// lista quando o dado é o mesmo em todos os itens
function apoio(chave, texto, attrs = {}, comum = null) { return texto ? h('p', { class: 'sobre', 'data-apoio': chave, 'data-comum': comum, 'data-frase-funcao': 'estado', ...attrs }, texto) : null; }
// ordem prospeccao-desenho-cortes-e-funcao@1, passo 3: toda frase com verbo que a tela mostra tem uma função, dita na marca
// data-frase-funcao: o estado de agora, montado do estado (estado); o resultado de um ato e o erro vêm no recado; a
// confirmação pedida antes de um ato, no modal. A frase que diz como usar a tela, para que serve um controle ou o que fazer
// em seguida não fica na tela: a explicação mora na Ajuda
const FRASE_DE_ESTADO = { 'data-frase-funcao': 'estado' };
// ordem prospeccao-desenho-lugar-de-cada-coisa@1, passo 5: a lista sem o dado que a tela já diz noutro lugar. O dado igual
// em todos os itens (dois ou mais) que a mesma tela diz noutro lugar (o filtro escolhido, a aba, o título, o cartão ao
// lado) sai de cada item; `ditos` são as chaves de apoio (data-apoio) que a tela de quem chama diz noutro lugar. O dado igual
// em todos os itens que a tela não diz noutro lugar fica em cada item, como fato do item (escolha do executor, trocável: a
// referência medida não tem lista com dado igual em todos os itens). Antes (terceira rodada), o dado comum ia para linhas
// soltas no alto da lista, sem dizer o que eram: esse bloco não existe mais. Devolve o que vai no lugar da lista.
function listaSemODitoNaTela(ul, ditos = []) {
  const itens = [...ul.children].filter((x) => x.tagName === 'LI' && !x.matches('[data-componente="item-vazio"], .vazio'));
  if (!itens.length || !ditos.length) return [ul];
  for (const k of ditos) {
    const em = itens.map((it) => [...it.querySelectorAll(`[data-apoio="${k}"]`)]);
    if (!em.every((xs) => xs.length === 1 && xs[0].textContent === em[0][0].textContent)) continue;
    for (const xs of em) xs[0].remove();
  }
  return [ul];
}
function quandoInteiro(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(iso || '');
  return m ? `${m[3]}/${m[2]}/${m[1]} ${m[4]}:${m[5]}` : String(iso || '');
}
function diaDe(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
}
function iniciais(nome) {
  const p = String(nome || '?').trim().split(/\s+/);
  return ((p[0] || '?')[0] + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase();
}
const foto = (nome, tam) => componente('foto', 'div', `foto f${tam}`, { 'aria-hidden': 'true' }, [iniciais(nome)]);
// quem ainda não tem nome lido: as letras da foto saem do pedaço do endereço do perfil (nunca «?»), e a linha diz
// quando o nome vem
const pedacoDoPerfil = (u) => { const t = legivel(u); const m = /\/in\/([^/?#]+)/.exec(t); return m ? m[1] : t; };
// passo 2: o nome que ainda não chegou não ganha linha; o título do item mostra o que identifica a pessoa (o pedaço do
// endereço do perfil, como o LinkedIn o escreve no endereço), com a marca data-sem-nome
const nomeOuPerfil = (nome, perfil) => nome || pedacoDoPerfil(perfil) || '';
const tituloDaPessoa = (nome, perfil, attrs = {}) => h('p', { class: 'titulo-do-item', 'data-sem-nome': nome ? null : '', ...attrs }, h('strong', {}, deQuemUsa(nomeOuPerfil(nome, perfil))));
const TIPO_ACAO = { visita: 'Visita ao perfil', convite: 'Convite', mensagem: 'Mensagem', sugestao: 'Sugestão de resposta', resposta: 'Resposta', classificada: 'Resposta', retirada: 'Retirada do convite', 'convite-agenda': 'Convite de agenda' };
// os tipos de resposta e as ações da D79, como a pessoa lê
const TIPO_RESPOSTA = { 'cumpriu o objetivo': 'Cumpriu o objetivo', abertura: 'Abertura', pergunta: 'Pergunta', 'objeção': 'Objeção', adiamento: 'Adiamento', 'indicação': 'Indicação de outra pessoa', recusa: 'Recusa', 'ambíguo': 'Ambígua' };
const ACAO_RESPOSTA = { 'responder com modelo': 'Responder com um modelo seu', 'propor o próximo passo do objetivo': 'Propor o próximo passo do objetivo', 'esperar e retomar em data': 'Esperar e retomar numa data',
  'mandar anexo': 'Mandar um anexo', 'passar para a pessoa': 'Passar a conversa para você', 'agradecer e encerrar': 'Agradecer e encerrar', retomada: 'Retomar a conversa' };
// a forma de marcar serve para reunião, inscrição em evento ou outro objetivo (D78: o «sim» depende do objetivo)
const FORMA_REUNIAO = { horarios: 'Mandar os horários fixos da campanha', link: 'Mandar um link (agenda, inscrição ou outro)', agenda: 'Propor horários livres da sua agenda', pessoa: 'Passar a conversa para você marcar' };
// a agenda (D82 a D84): o fornecedor de cada forma e a situação do convite de agenda, como a pessoa lê
const OPCAO_AGENDA = { google: 'Google', outlook: 'Outlook', microsoft: 'Microsoft' };
const FORMA_AGENDA = { link: 'Link de agendamento', publicada: 'Endereço de agenda publicada', api: 'Ligação por API', comando: 'Comando da instalação' };
const ESTADO_CONVITE_AGENDA = { pendente: 'esperando', feita: 'enviado', falhou: 'não saiu', humano: 'passado para você', descartada: 'tirado da fila' };
const CHAVE_CONVITE = { esperar: 'Esperando a aprovação de cada um', sozinho: 'Enviado sozinho' };
// o convite que some sem a pessoa virar conexão (D84 (g), D85): as três escolhas, ditas em português simples
const SUMIDO = { 'como-quem-nao-aceitou': 'Tratar como quem não aceitou, no dia em que o convite some, e seguir a escolha da campanha', 'esperar-o-prazo': 'Esperar o prazo da campanha para quem não aceita, sem pedir retirada', 'parar-e-perguntar': 'Parar a pessoa e perguntar a você' };
// os campos que o sistema acha nas páginas (as regras aprendidas), pelo nome que a pessoa entende
const CAMPO_REGRA = { 'perfil.nome': 'O nome da pessoa, no perfil', 'perfil.cargo': 'O cargo da pessoa, no perfil', 'conversa.hora': 'A hora de cada mensagem, na conversa', 'perfil.convidar': 'O botão de convidar, no perfil', 'conversa.escrever': 'A caixa de escrever, na conversa' };
// o texto que o motor escreve num aviso, sem o nome interno do campo
const semCampoInterno = (t) => String(t || '').replace(/\s?\((perfil|conversa)\.[a-z]+\)/g, '').replace(/\b(perfil|conversa)\.[a-z]+\b/g, (k) => (CAMPO_REGRA[k] || 'um campo').replace(/^O /, 'o ').replace(/^A /, 'a ').replace(/, (no|na) .*$/, ''));
// os campos da campanha que o motor conta (campos_vazios), como a pessoa lê
const CAMPO_DA_CAMPANHA = { nome: 'Nome', objetivo: 'Objetivo da campanha', quem: 'Quem você é', tom: 'Tom de voz', regras: 'Regras só desta campanha', passos: 'Passos',
  acoes_por_tipo: 'O que fazer com cada tipo de resposta', reuniao: 'Como a pessoa marca', sem_aceite: 'Quem não aceita o convite' };
const SEM_ACEITE = { sair: 'Tirar da campanha depois de alguns dias', retirar: 'Retirar o convite depois de alguns dias', 'mensagem-paga': 'Mandar mensagem paga' };
const ROTINA = { 'montar-fila': 'Montar a fila do dia', 'ler-respostas': 'Ler as respostas', enviar: 'Enviar a fila' };
// as sete escolhas do sistema: cada uma nasce no padrão do sistema e a pessoa troca na tela; cada opção dita em português simples
const ESCOLHAS = {
  P38: ['Pessoa posta de volta', { 'pessoa-escolhe': 'Você escolhe, a cada vez, entre retomar de onde parou e encerrar', retomar: 'Retoma sempre de onde parou, sem perguntar' }],
  P39: ['Início da espera entre passos', { 'mais-recente': 'Do mais recente entre a última resposta da pessoa e o seu último contato', 'nosso-toque': 'Do seu último contato (convite, mensagem ou resposta)', 'resposta-dela': 'Da última resposta da pessoa', 'so-o-passo': 'Só do passo anterior da campanha' }],
  P40: ['Mensagem paga sem aceite', { indisponivel: 'Aparece na lista como ainda não disponível e não se escolhe' }],
  P41: ['Tipo de cada resposta', { 'sempre-confirma': 'Toda resposta espera você confirmar o tipo, mesmo com o envio direto ligado', 'direto-sem-confirmar': 'Com o envio direto ligado, a ação do tipo roda sem a sua confirmação' }],
  P42: ['Campanha automática', { 'pessoas-desmarcadas': 'Preenche os campos e também põe as pessoas da busca, desmarcadas', 'so-campos': 'Só preenche os campos da campanha; as pessoas você põe depois' }],
  P43: ['Texto fixo digitado por você', { 'pede-aprovacao': 'Confere com as regras; se descumprir, para e você decide se aprova', 'nao-confere': 'Sai como você digitou, sem conferir', 'confere-e-conta': 'Confere com as regras; se descumprir, para e conta como erro da IA' }],
  P44: ['Quem não aceita o convite', { 'nao-liga-sem-escolha': 'A campanha só liga depois que você escolhe o que fazer com quem não aceita', 'liga-sem-escolha': 'A campanha liga sem essa escolha; quem não aceita fica na campanha' }],
};
const TIPO_CONTA = { gratis: 'Grátis', 'gratis-sales-navigator': 'Grátis, com Sales Navigator', premium: 'Premium', 'premium-sales-navigator': 'Premium, com Sales Navigator' };
const PRIMEIRA_MENSAGEM = { 'pagina-nova': 'Mensagem nova', bolha: 'Janela de conversa' };
const EVENTO = { 'contato-de-teste-tirado': 'Contato de teste deixado de usar', 'anexo-tirado': 'Arquivo tirado da lista', 'campanha-duplicada': 'Campanha duplicada', 'campanha-arquivada': 'Campanha arquivada', 'campanha-desarquivada': 'Campanha tirada do arquivo', 'campanha-apagada': 'Campanha apagada', 'contato-editado': 'Contato editado', 'contato-apagado': 'Contato apagado', 'contato-arquivado': 'Contato arquivado', 'contato-desarquivado': 'Contato tirado do arquivo', 'perfil-diferente-do-digitado': 'Perfil lido diferente do que você digitou', 'regra-editada': 'Regra de texto mudada', 'regra-apagada': 'Regra de texto apagada', 'taxa-medida': 'Taxa de erro medida', recusa: 'Pedido recusado', importacao: 'Importação de contatos', rotina: 'Rotina', volta: 'Voltou a agir', modo: 'Modo de envio mudado', item: 'Regra ligada ou desligada', 'falha-leitura': 'Falha ao ler o LinkedIn',
  'conversa-de-outra-pessoa': 'Conversa de outra pessoa', 'conferencia-barrou': 'Texto barrado na conferência', campo: 'Valor de regra mudado', campanha: 'Campanha ligada ou desligada', aprovacao: 'Ok dado', aceite: 'Convite aceito',
  'tirado-da-campanha': 'Tirada da campanha', 'tipo-trocado': 'Tipo de resposta trocado', taxa: 'Taxa de erro', 'sem-aceite': 'Escolha para quem não aceita', segredo: 'Segredo usado', 'saiu-sem-aceite': 'Saiu sem aceitar o convite',
  reuniao: 'Forma de marcar reunião', retomada: 'Retomada', 'resposta-tipo': 'Tipo de resposta dito pela IA', 'resposta-passada': 'Resposta passada para você', 'resposta-aplicada': 'Ação da resposta feita', resposta: 'Resposta',
  regra: 'Regra de texto', 'posto-de-volta-na-campanha': 'Posta de volta na campanha', 'parar-tudo': 'Parar tudo', parada: 'Parada pelo LinkedIn', opcao: 'Escolha do sistema trocada', 'nunca-contatar': 'Lista de quem nunca contatar',
  'inclusao-a-forca': 'Incluída à força', falha: 'Falha', envio: 'Envio', edicao: 'Texto editado', descartada: 'Saiu da fila', 'convite-sem-aceite': 'Convite sem aceite', 'conta-trocada': 'Conta trocada',
  'conferencia-barrou-texto-fixo': 'Texto fixo barrado na conferência', 'texto-fixo-aprovado': 'Texto fixo aprovado por você', 'convite-retirado': 'Convite retirado', 'convite-pulado': 'Convite pulado', 'convite-pulado-desfeito': 'Convite pulado desfeito: a pessoa não era conexão', 'campanha-nova': 'Campanha criada', 'campanha-editada': 'Campanha editada', 'campanha-automatica': 'Campanha criada automaticamente', briefing: 'Briefing guardado',
  aviso: 'Aviso', 'aviso-fechado': 'Aviso fechado sozinho', anexo: 'Anexo deixado disponível', apresentacao: 'Apresentação guardada', 'agenda-ligada': 'Agenda ligada', 'agenda-religada': 'Agenda ligada de novo', 'agenda-desligada': 'Agenda desligada',
  'agenda-apagada': 'Agenda apagada', 'agenda-falha': 'A agenda não respondeu', 'agenda-leitura': 'Agenda lida', 'convite-agenda-chave': 'Chave do convite de agenda mudada', 'convite-agenda-preparado': 'Convite de agenda preparado',
  'convite-agenda-pede-email': 'Pedido o e-mail para o convite de agenda', 'convite-agenda-sem-horario': 'Horário da reunião não achado', 'contato-de-teste': 'Contato de teste indicado', 'campanha-de-teste': 'Campanha de teste criada',
  'teste-no-contato': 'Teste no contato de teste', 'regra-em-uso': 'Regra aprendida em uso', 'regra-desfeita': 'Regra aprendida desfeita', 'regra-esperando': 'Regra nova esperando aprovação', 'regra-aprovada': 'Regra nova aprovada',
  'regra-recusada': 'Regra nova recusada', 'achado-pedido': 'Pedido à IA onde está uma parte da página', 'achado-reprovado': 'Achado da IA reprovado no teste', 'campo-nao-achado': 'Parte da página não achada', 'parte-sem-acao-esperando': 'Parte da página sem ação esperando', 'convite-sumido': 'Convite sumido', 'acoes-por-tipo': 'Ações por tipo de resposta', acao: 'Ação',
  // ordem prospeccao-tela-comunicacao-e-nomes@1 (passo 2): toda linha que o motor grava tem nome aqui; a conferência
  // `testes/nomes-do-motor.mjs` lê os tipos do código do motor e falha quando falta um
  'revisao-segurou': 'Revisão segurou a resposta', 'revisao-pulou': 'Revisão pulou o passo', 'revisao-passou-a-pessoa': 'Revisão passou para você',
  'revisao-sem-forma': 'Revisão sem resposta clara', 'resposta-contida': 'Resposta escrita de forma mais contida', 'aviso-interpretado': 'Aviso do LinkedIn lido pela IA',
  'deu-certo-conferido': 'Ação dada como certa, com a prova achada', 'deu-certo-sem-prova': 'Ação dada como certa, sem a prova achada',
  'parados-por-ligacao-devolvidos': 'Parados por falha de ligação devolvidos à fila', 'parados-por-ja-conexao-devolvidos': 'Parados por já ser conexão devolvidos à fila',
  'horario-lido-pela-ia': 'Horário escolhido lido pela IA', 'convite-agenda-pede-email-passado': 'Pedido do e-mail passado para você', 'passo-barrado-de-novo': 'Passo barrado montado de novo',
  'comunicacao-geral': 'Comunicação geral gravada', 'pedido-do-contato': 'Dia e hora pedidos pelo contato, lidos pela IA',
  'agenda-autorizacao': 'Autorização da agenda pedida pelo navegador', 'agenda-autorizacao-troca': 'Autorização da agenda: troca do código com o Google ou a Microsoft',
  'agenda-renovacao-falhou': 'A autorização da agenda não se renovou', 'agenda-renovada': 'Autorização da agenda renovada', 'campo-geral-por-comando': 'Regra geral mudada por comando',
  'compromisso-da-campanha': 'Compromisso da campanha guardado', 'compromisso-da-instalacao': 'Compromisso de Regras › Agenda guardado', 'compromisso-mudado': 'Compromisso mudado de horário',
  'compromisso-mudanca-preparada': 'Mudança de horário do compromisso preparada', 'compromisso-mudanca-recusada': 'Mudança de horário do compromisso recusada',
  'conversa-reordenada': 'Conversa posta em ordem', 'convite-agenda-confirmacao': 'Confirmação do convite de agenda preparada',
  'convite-agenda-confirmacao-passada': 'Confirmação do convite de agenda passada para você', 'convite-agenda-ja-criado': 'Compromisso já criado para esta pessoa',
  'convite-agenda-pede-horario': 'Pedido o horário da reunião', 'email-da-conversa-guardado': 'E-mail lido na conversa e guardado', 'envio-confirmado-na-conversa': 'Envio confirmado na conversa',
  'envios-com-anexo-acertados': 'Envios com anexo acertados pela conversa', 'esperas-de-email-resolvidas': 'Esperas do e-mail resolvidas', exportacao: 'Planilha exportada',
  'fora-de-campanha': 'Pessoa deixada fora da campanha', 'homonimos-nao-abertos': 'Conversas de mesmo nome não abertas', 'horario-guardado': 'Horário guardado para a pessoa',
  'horario-guardado-venceu': 'Prazo do horário guardado acabou', 'ia-ativada': 'IA posta em uso', 'ia-comando-guardado': 'Comando da IA guardado', 'ia-desativada': 'IA desligada',
  'ia-entrar': 'Entrada na conta da IA começada', 'ia-entrar-terminou': 'Entrada na conta da IA terminada', 'ia-sair': 'Saída da conta da IA',
  'marcacao-passada': 'Marcação da reunião passada para você', 'marcacao-retomada': 'Marcação da reunião retomada', 'marcacao-segue-com-a-pessoa': 'Marcação da reunião segue com você',
  'mensagem-anterior-a-campanha': 'Mensagem de antes da campanha, não contada como resposta', migracao: 'Dados do sistema postos em dia', 'prazo-do-horario-guardado': 'Prazo do horário guardado mudado',
  'regra-de-horarios': 'Regra dos horários de reunião guardada', 'resposta-barrada-de-novo': 'Resposta barrada escrita de novo', 'respostas-antigas-desfeitas': 'Respostas antigas desfeitas',
  'sales-homonimo': 'Conversa do Sales Navigator com nome repetido', 'sequencia-segue': 'A sequência da campanha segue', 'sobra-do-que-voltou-descartada': 'Sobra do que voltou para você descartada',
  'troca-de-horario': 'Troca de horário pedida pela pessoa', 'troca-de-horario-ocupado': 'Troca de horário: o horário pedido está ocupado' };
// os estados de uma ação (passo 3): o nome curto e a frase do que ele quer dizer, para toda tela que mostra o estado
const ESTADO_ACAO = {
  pendente: ['Na fila', 'Espera a vez de sair, dentro do horário e dos limites do dia; se a campanha pede, espera o seu ok.'],
  feita: ['Feita', 'Saiu no LinkedIn.'],
  falhou: ['Não saiu', 'A tentativa falhou; o motivo fica no Registro.'],
  humano: ['Com você', 'Voltou para você decidir; nada sai até lá.'],
  descartada: ['Tirada da fila', 'Não vai sair.'],
  barrada: ['Barrada', 'O texto descumpre uma regra; não sai até você aprovar ou mudar.'],
  pulada: ['Pulada', 'O passo foi pulado: nada saiu, e a pessoa segue para o passo seguinte no prazo dele.'],
  'esperando-prova': ['Esperando a prova', 'A IA leu no aviso da página que esta ação deu certo; o sistema espera a prova na página para contar como feita, sem enviar de novo.'],
};
const primeira = (t) => { const x = String(t || ''); return x ? x[0].toUpperCase() + x.slice(1) : x; };
const deTraco = (t) => primeira(String(t || '').replace(/-/g, ' '));
// endereço de perfil legível: a parte com acento aparece com o acento, não como «%c3%a9»
function legivel(u) { try { return decodeURIComponent(String(u || '')); } catch { return String(u || ''); } }
// erro do motor dito sem o código das decisões, perguntas e casos (P38, D71, C26-05...) que ele cita
function limpar(t) {
  return semEnvelope(String(t || '')).replace(/\s*\([^()]*\b(?:D\d+|P\d+|C\d+-\d+|item \d+|itens? [\d, e]+|mutante)\b[^()]*\)/g, '').replace(/\(mutante\)\s*/g, '').trim();
}
// ordem prospeccao-erros-e-modelo-da-ia@1, passo 6: o motivo de uma ação ou de uma leitura que falhou, gravado com o
// envelope do programa («Recusa("…")», «NaoAchei("…")», «NaoCarregou("…")», «Rede("…")»), mostra só a frase de dentro; o
// que está gravado não muda (limpa-se ao mostrar). A função de todos os lugares que mostram motivo é `limpar`, que passa
// por aqui. M-T59, defeito plantado: o envelope fica
function semEnvelope(t) {
  if (mutanteDaTela('M-T59')) return t;
  return t.replace(/\b(?:Recusa|NaoAchei|NaoCarregou|Rede)\("((?:[^"\\]|\\.)*)"\)/g, (_, dentro) => dentro.replace(/\\(["\\])/g, '$1').replace(/\\n/g, ' '));
}
// por que a campanha não liga, em português simples
function motivoSimples(m) {
  if (!m) return null;
  if (/objetivo/i.test(m)) return 'Falta o objetivo da campanha. Preencha na Montagem para poder ligar.';
  if (/não aceita/i.test(m)) return 'Falta escolher o que fazer com quem não aceita o convite. Escolha na Montagem para poder ligar.';
  return limpar(m);
}
// o limite da nota do convite: o que a página disse e o motor guardou; sem ele, o do tipo de conta (300 na
// premium, medido; 200 na grátis); sem os dois, só a contagem
function limiteDaNota() {
  const e = est.estado || {};
  if (e.limite_nota) return e.limite_nota;
  if (/^premium/.test(e.tipo_conta || '')) return 300;
  if (/^gratis/.test(e.tipo_conta || '')) return 200;
  return null;
}
function contador(area, limite) {
  const el = h('span', { class: 'ajuda', 'data-contador': '' });
  const contar = () => { const n = [...area.value].length; el.textContent = limite ? `${n} de ${limite}` : `${n} ${n === 1 ? 'caractere' : 'caracteres'}`; el.className = limite && n > limite ? 'ajuda erro' : 'ajuda'; };
  area.addEventListener('input', contar);
  contar();
  return el;
}
// o link mandado à pessoa tem de ser um endereço; senão, ela recebe o texto como está
const ehEndereco = (t) => /^https?:\/\/[^\s/]+\.[^\s]+$/i.test(String(t || '').trim());
const kb = (b) => (b < 1024 ? `${b} bytes` : `${Math.round(b / 1024)} KB`);
const TIPO_PASSO = { visitar: 'Visitar o perfil', convite: 'Convite', mensagem: 'Mensagem depois do aceite', acompanhamento: 'Acompanhamento' };

// ---------- a ajuda: como cada coisa funciona ----------
// Uma casa só para cada explicação: a área «Ajuda» reúne todas, na ordem em que uma pessoa monta e liga uma campanha, e
// abre pela parte da área de onde a pessoa veio (passo 1 da ordem prospeccao-desenho-cortes-e-funcao@1). Nenhum dado de ninguém aqui: os exemplos são genéricos.
const AREA_AJUDA = {
  fila: 'Tudo o que o sistema vai fazer hoje no LinkedIn, pessoa por pessoa. Convites e mensagens esperam o seu ok, menos nas campanhas com envio direto. Visitas ao perfil saem sem ok.',
  campanhas: 'Cada campanha é uma sequência de passos (visitar o perfil, convidar, mandar mensagem) para um grupo de pessoas. Aqui você monta, liga e desliga cada uma.',
  contatos: 'Todas as pessoas que o sistema conhece. Aqui você traz pessoas novas, vê em que campanha cada uma está e diz quem nunca deve ser contatado.',
  conversas: 'As conversas com quem respondeu, lidas do LinkedIn. A resposta não se escreve aqui: o sistema a prepara e ela espera o seu ok na Fila do dia.',
  avisos: 'Só aparece aqui o que pede uma ação sua: uma parada pedida pelo LinkedIn, um texto parado, uma mensagem que não saiu, uma resposta esperando você.',
  registro: 'Tudo o que saiu, quando, para quem e quem escreveu, e cada coisa que aconteceu no sistema. Nada aqui se apaga.',
  regras: 'O que vale para todas as campanhas: o acesso ao LinkedIn, a IA, os limites do dia, o horário, as regras de texto e o que roda sozinho.',
  ajuda: 'Como cada parte do sistema funciona, na ordem em que você monta e liga uma campanha. Aberta pelo item Ajuda do alto, ela começa pela área em que você estava, com a explicação de cada campo dela.',
};
const AJUDA = {
  busca: ['Pesquisar', 'Acha um contato, uma campanha ou uma conversa pelo nome ou por uma palavra da mensagem.'],
  parar: ['Parar tudo', 'Para na hora todas as campanhas e tudo o que roda sozinho. Nada sai enquanto o sistema estiver parado.'],
  acesso: ['Acesso ao LinkedIn', 'Desligado, o sistema não lê nem faz nada no LinkedIn. Ligado, ele usa a extensão da Prospecção no seu Chrome, com a sua conta. Começa desligado toda vez que o aplicativo abre.'],
  'acesso-testar': ['Testar a extensão', 'Pergunta à extensão se ela está respondendo, sem abrir nem mexer em página nenhuma. A mesma pergunta é feita ao ligar a chave. A resposta espera só alguns segundos: se ela não vier nesse prazo, a tela diz o que conferir.'],
  ia: ['IA que escreve as mensagens', 'Escreve as notas e as mensagens que você deixar para ela, lê as respostas e diz o tipo de cada uma. Desligada, nada vai à IA.'],
'primeiros-passos': ['Primeiros passos', 'O que falta montar depois de instalar, na ordem da Ajuda. Cada passo diz se já está feito (o sistema confere), onde fazer e o que a sua IA pode fazer por você. Esta lista aparece sozinha na primeira abertura e fica aqui, na Ajuda.'],
  'agenda-cadastro': ['Criar o aplicativo no Google ou na Microsoft', 'Para autorizar pelo navegador, cada pessoa cria o próprio aplicativo no Google ou na Microsoft, uma vez. O passo a passo diz onde tocar. A sua própria IA pode controlar o seu navegador e fazer o cadastro por você: copie o texto pronto e entregue a ela.'],
  'agenda-tipo-conta': ['Tipo de conta da agenda', 'Conta pessoal ou da empresa: o cadastro muda com o tipo (no Google, quem pode usar o aplicativo; na Microsoft, os tipos de conta aceitos e o locatário). Escolha o da conta em que está a sua agenda.'],
  'agenda-texto-ia': ['Texto para entregar à sua IA', 'Um pedido completo para a IA que você usa (a que controla o seu navegador): o que cadastrar, o tipo de aplicativo, o endereço de retorno, as permissões e o que trazer de volta. Ele diz à IA para nunca colar os valores na conversa nem guardá-los em arquivo: quem cola no sistema é você.'],
  'prazo-guardado': ['Horas do horário guardado', 'Quando a pessoa escolhe um dos horários propostos e ainda não deu o e-mail, o sistema guarda o horário: ele deixa de ser proposto a outras pessoas por este prazo, em horas (de 1 a 720). Nada é criado na agenda enquanto isso. Acabado o prazo sem o e-mail, o horário volta a ser proposto e a conversa volta para você, com um aviso.'],
  guardados: ['Horários guardados agora', 'Quem escolheu um horário e ainda não deu o e-mail, com o horário e até quando ele fica guardado.'],
  'ia-formas': ['Formas de usar a IA', 'O sistema usa a IA só pela sua assinatura ou plano, nunca por chave de API, que cobra por uso. São três formas: o programa do Claude, o do Codex, ou o comando de outra IA que você já usa no computador. Escolha uma e toque em Usar esta IA.'],
  'ia-conferir': ['Conferir de novo', 'Pergunta ao próprio programa se ele está instalado e com que conta está entrado. Pode levar alguns segundos; enquanto isso a forma diz Conferindo… e o resto da tela continua funcionando.'],
  'ia-entrar': ['Entrar', 'O próprio programa abre a página de entrada no seu navegador, e você entra com a conta da sua assinatura; o sistema nunca vê nem guarda a sua senha. Cancelar desiste. Terminar de entrar não liga a IA: depois, toque em Usar esta IA.'],
  'ia-usar': ['Usar esta IA', 'O sistema passa a usar esta forma para escrever, ler as respostas e dizer o tipo de cada uma. A escolha fica guardada; ao abrir o aplicativo, o sistema confere de novo com o programa antes de usar.'],
  'ia-sair': ['Sair', 'Tira a conta do programa neste computador, em todo uso dele, não só no sistema. Se a forma estava em uso, a IA desliga.'],
  'ia-comando': ['O comando que chama a sua IA', 'Para outra IA que você usa no computador pelo plano dela: o programa e as opções, como você digitaria no terminal. Conferir e guardar faz um teste inofensivo, sem dado de ninguém, e só guarda o comando se a IA responder o que o teste pede (Tudo certo.). Sem chave de API: o comando que leva uma é recusado.'],
  'ia-desligar': ['Desligar a IA', 'Para de usar a IA: nada vai a ela até você escolher uma forma de novo. As notas e as mensagens deixadas para a IA esperam.'],
  'ia-testar': ['Testar a IA', 'Faz um pedido de teste à IA, sem dado de ninguém, e mostra a resposta.'],
  'limite-convites': ['Convites por dia', 'Quantos convites saem por dia, no máximo, somando todas as campanhas. Número inteiro de 0 a 1000; caixa vazia volta ao padrão do sistema.'],
  'limite-mensagens': ['Mensagens por dia', 'Quantas mensagens saem por dia, no máximo, somando todas as campanhas. Número inteiro de 0 a 1000; caixa vazia volta ao padrão do sistema.'],
  'limite-visitas': ['Visitas por dia', 'Quantas visitas ao perfil por dia, no máximo. Número inteiro de 0 a 1000; caixa vazia volta ao padrão do sistema.'],
  horario: ['Horário de trabalho', 'Os dias e as horas em que o sistema age no LinkedIn. Marque cada dia de trabalho e escreva as horas no formato 09:00; o fim vem depois do início, no mesmo dia. Fora deles, nada sai e nada roda sozinho.'],
  pausa: ['Pausa entre ações', 'O tempo mínimo entre uma ação no LinkedIn e a seguinte, em minutos (de 0 a 1440; pode ter vírgula, como 1,5). O sistema espera um pouco mais, variando, e nunca menos.'],
  'periodo-volta': ['Volta sozinho depois de parada', 'Quando o LinkedIn pede uma parada, o sistema espera este tempo (de 1 a 999 horas ou dias) e volta sozinho. Caixa vazia: só volta quando você mandar. Você também pode mandar voltar antes.'],
  'erro-maximo': ['Número de erro', 'A porcentagem de erro da IA que você aceita, de 0 a 100. Acima dela vem um aviso; e o envio direto só liga com a taxa medida da IA e a de cada campanha nela ou abaixo.'],
  taxa: ['Taxa de erro', 'O sistema escreve 16 mensagens de teste com a IA em uso, cada uma com uma regra, para contatos fictícios: nada vai a ninguém. O que dá para conferir sozinho ele confere; o resto você julga, lendo o que a IA escreveu e o que conta como certo. Gravada, a taxa vale para a IA em uso; o envio direto só liga com ela.'],
  'taxa-medir': ['Medir a taxa de erro da IA', 'Pede à IA em uso as 16 mensagens de teste. Com a IA de verdade pode levar alguns minutos; enquanto isso, o resto da tela continua funcionando.'],
  'limite-trocas': ['Trocas por conversa', 'Com o envio direto, quantas mensagens o sistema troca numa conversa antes de passar a conversa para você (número inteiro de 0 a 100).'],
  'assuntos-humano': ['Assuntos que passam para você', 'Assuntos que, quando aparecem numa resposta, passam a conversa para você. Separe um do outro com ponto e vírgula.'],
  'sugestao-fora': ['Sugerir resposta fora de campanha', 'Ligado, o sistema também sugere resposta para quem escreveu fora de uma campanha. A sugestão espera o seu ok.'],
  'primeira-mensagem': ['Caminho da primeira mensagem', 'Por onde sai a primeira mensagem a quem aceitou o convite: pela página de mensagem nova ou pela janela pequena de conversa.'],
  'tipo-conta': ['Tipo de conta', 'O tipo da sua conta do LinkedIn, escolhido por você: o sistema não o lê da página. Ele decide qual limite por dia vale (o deste tipo, se você deu um em Limites e horário; senão, o geral) e o tamanho da nota do convite enquanto a página não disse o dela.'],
  'adiamento-dias': ['Adiamento sem data', 'Quando a resposta é um adiamento e nem a pessoa nem a IA disseram a data, a conversa volta depois deste número de dias (inteiro de 1 a 365). Caixa vazia volta ao padrão do sistema.'],
  'rotinas-intervalo': ['Intervalo das rotinas', 'De quanto em quanto tempo as rotinas ligadas rodam sozinhas, enquanto o aplicativo está aberto. Em cada rodada, cada rotina dá um passo; quando a leitura da lista de conversas mostra resposta nova, a mesma rodada abre essas conversas, uma a uma. Sempre com a pausa entre ações e os limites do dia.'],
  'registro-quantos': ['Quantos acontecimentos mostrar', 'Quantos acontecimentos, dos mais novos, a lista mostra. O total fica no filtro; a planilha exportada leva o que saiu, inteiro.'],
  'limite-por-tipo': ['Limites por conta', 'Se a sua conta muda de tipo, cada tipo pode ter os próprios limites. Vale o do tipo escolhido em Conta; caixa vazia, vale o limite geral acima. Número inteiro de 0 a 1000.'],
  'nunca-contatar': ['Lista de quem nunca contatar', 'Quantas pessoas estão na lista de quem nunca contatar. A lista se edita em Contatos.'],
  'regra-nova': ['Regras de texto', 'Regras que a IA segue em todas as campanhas, e que também conferem o texto fixo que você digita. Ex.: nunca cite preço.'],
  escolhas: ['Escolhas do sistema', 'Como o sistema age em sete situações. Cada uma começa no padrão do sistema, dito embaixo dela; você pode trocar qualquer uma, e só aqui.'],
  'conta-entrada': ['Conta entrada no LinkedIn', 'A conta do LinkedIn em que o Chrome está entrado. O sistema pergunta ao ligar o acesso, quando a extensão sabe dizer, e confere de novo antes de cada ação. Se a conta mudar, o ok dado na outra deixa de valer.'],
  rotinas: ['Rodar sozinha', 'Ligada, a rotina roda sozinha de intervalo em intervalo (o que você escolher abaixo; a cada minuto, se não mudar) enquanto o aplicativo está aberto. Ela não roda com a chave de parar tudo, com o acesso ao LinkedIn desligado nem fora do horário de trabalho, e nada sai sem o seu ok (ou sem o envio direto que você ligou numa campanha).'],
  'rotina-montar-fila': ['Montar a fila do dia', 'Põe na Fila do dia os passos de hoje de cada campanha ligada. Não faz nada no LinkedIn.'],
  'rotina-ler-respostas': ['Ler as respostas', 'Lê a lista de conversas e quem aceitou o convite, e prepara a resposta para quem respondeu. A resposta espera o seu ok.'],
  'rotina-enviar': ['Enviar a fila', 'Faz no LinkedIn o que já tem o seu ok, um item por vez, com a pausa entre um e outro e dentro dos limites do dia.'],
  'contato-editar': ['Editar o contato', 'O que você digitar vale sobre o que o sistema ler do perfil: a leitura não troca o seu texto (quando o perfil disser outra coisa, a linha mostra). Caixa vazia volta a ser o que o perfil disser. O nome vai nas mensagens com {nome}.'],
  'planilha-contatos': ['Planilha (CSV)', 'Uma planilha salva como CSV, separada por vírgula ou ponto e vírgula. Cada linha com um endereço de perfil do LinkedIn vira um contato; a coluna nome, se houver, dá o nome. Linhas sem endereço de perfil ficam de lado e são ditas, uma a uma.'],
  'auto-descricao': ['Descrição da campanha', 'Em poucas palavras, o que você quer oferecer e para quê.'],
  'auto-publico': ['Público que você quer atingir', 'Quem você quer atingir: cargo, área, tamanho da empresa.'],
  'auto-regiao': ['Região das pessoas', 'Onde estão essas pessoas: cidade, estado ou país.'],
  'auto-botao': ['Criar campanha automaticamente', 'A IA preenche todos os campos da campanha com uma proposta. A campanha nasce desligada, e você muda o que quiser antes de ligar.'],
  nome: ['Nome', 'Um nome para você achar a campanha. As pessoas contatadas não veem este nome.'],
  objetivo: ['Objetivo da campanha', 'O que você quer dessa pessoa: uma reunião, uma inscrição ou outro passo. É o que conta como cumpriu o objetivo. Sem objetivo, a campanha não liga.'],
  quem: ['Quem você é', 'Como você se apresenta e o que oferece nesta campanha. A IA usa isto ao escrever.'],
  tom: ['Tom de voz', 'Como a IA deve soar ao escrever: formal, próximo, direto.'],
  'regras-campanha': ['Regras só desta campanha', 'Regras só desta campanha. As regras gerais, em Regras, continuam valendo.'],
  'passo-tipo': ['Tipo', 'O que o sistema faz neste passo: visitar o perfil, mandar o convite, mandar uma mensagem depois do aceite ou um acompanhamento.'],
  'passo-espera': ['Espera', 'Quantos dias esperar antes deste passo, contados como está em Regras › Escolhas do sistema.'],
  'passo-nota': ['Nota do convite', 'O texto que vai junto do convite; vazia, o convite sai sem nota. Escreva {nome} onde quiser o primeiro nome da pessoa: o sistema troca pelo nome guardado, e quem ainda não tem nome guardado não recebe (o convite para e volta para você na Fila do dia).'],
  'passo-nota-ia': ['A IA escreve a nota', 'Marcado, a IA escreve uma nota para cada pessoa, e o texto acima não é usado.'],
  'passo-escrita': ['Quem escreve', 'Quem escreve a mensagem: a IA, seguindo uma instrução sua, ou um texto fixo, que sai como você digitou.'],
  'passo-texto': ['Texto fixo', 'Sai como você digitou, para todos. Escreva {nome} onde quiser o primeiro nome da pessoa: o sistema troca pelo nome guardado. Quem ainda não tem nome guardado não recebe: a mensagem para e volta para você na Fila do dia. O texto ainda passa pela conferência das suas regras.'],
  'passo-instrucao': ['Instrução para a IA', 'A IA recebe esta instrução junto com o briefing e o perfil da pessoa, e pode tratar cada pessoa pelo nome. Vazia, a IA escreve pelo briefing.'],
  'passo-anexo': ['Anexo deste passo', 'Um arquivo que vai junto desta mensagem, na mesma mensagem. Escolha um já disponível ou suba um aqui.'],
  anexos: ['Anexos disponíveis', 'Arquivos que as campanhas podem mandar. Um arquivo deixado aqui fica disponível para todas as campanhas.'],
  'tipos-resposta': ['O que fazer com cada tipo de resposta', 'A IA lê cada resposta e diz o tipo. Para cada tipo, escolha o que o sistema faz. Na Fila do dia você vê o tipo, a ação e o texto, e pode trocar o tipo antes do ok. Tipo sem escolha passa a conversa para você.'],
  modelo: ['Modelo da resposta', 'O texto que a IA adapta à resposta da pessoa.'],
  'anexo-mandar': ['Anexo a mandar', 'O arquivo que vai para quem deu esta resposta.'],
  'reuniao-forma': ['Como a pessoa marca', 'Como a pessoa marca quando topar: com os horários fixos, por um link, com os horários livres da sua agenda ou com você. Vale quando a ação é Propor o próximo passo do objetivo.'],
  'reuniao-horarios': ['Horários fixos', 'Os dias e horários que o sistema oferece, do jeito que você escrever.'],
  'reuniao-link': ['Link a mandar', 'O endereço da agenda, da inscrição ou de outro passo do objetivo. Começa com https://.'],
  'sem-aceite': ['Quem não aceita o convite', 'O que fazer com quem não aceita o convite. A campanha com convite só liga depois desta escolha.'],
  'sem-aceite-dias': ['Dias depois do convite', 'Conta em dias do calendário, a partir do convite. Retirar o convite também espera o seu ok na Fila do dia.'],
  'convite-sumido-campanha': ['Convite que some', 'Quando o convite some da lista de convites enviados e a pessoa não virou conexão, ela pode ter recusado; o sistema nunca supõe que a retirada foi dele. Aqui você escolhe o que fazer nesta campanha; sem escolha, vale a de Regras › Escolhas do sistema.'],
  'ligar-campanha': ['Ligar a campanha', 'Ligada, a campanha entra na Fila do dia. Ligar é sempre aqui na tela, por você; desligar vale na hora.'],
  'envio-direto': ['Envio direto', 'Com o envio direto, os passos desta campanha saem sem esperar o seu ok. Toda resposta ainda espera você confirmar o tipo.'],
  'partes-campanha': ['As partes da campanha', 'Briefing tem o nome, o objetivo e o que a IA sabe da campanha; Passos, o que sai e quando, e os arquivos; Respostas, o que fazer com cada tipo de resposta e como a pessoa marca; Sem aceite, o que fazer com quem não aceita o convite.'],
  selecionar: ['Seleção de pessoas', 'A caixa de cada pessoa a marca, e Selecionar todos marca todas. Tirar da campanha tira as marcadas sem apagar o que já aconteceu; Pôr de volta pergunta se cada uma retoma de onde parou.'],
  'colar-campanha': ['Pôr pessoas nesta campanha', 'Cole endereços de perfil, um por linha. Quem já está ativo noutra campanha fica de fora, e você pode incluir à força.'],
  'auto-pessoas': ['Pessoas da campanha automática', 'A IA também busca pessoas pelo público e pela região e as põe na campanha, desmarcadas: ninguém é contatado até você marcar.'],
  'trazer-busca': ['Trazer da busca do Sales Navigator', 'Lê a busca de pessoas que você deixou aberta e à vista no Chrome e traz todas, sem convidar nem salvar ninguém. Com uma campanha escolhida, as pessoas entram nela. Precisa do acesso ao LinkedIn ligado.'],
  'busca-resultado': ['Quem veio da busca', 'Depois de trazer da busca para uma campanha, a tela diz quantas pessoas foram lidas, quem entrou na campanha e quem ficou sem entrar, com o motivo de cada um. Quem está ativo noutra campanha pode ser incluído à força nesta.'],
  'pesquisar-contato': ['Pesquisar nome', 'Mostra só quem tem este nome, cargo ou endereço.'],
  'colar-contatos': ['Endereços colados', 'Cole endereços de perfil do LinkedIn ou do Sales Navigator, um por linha. Quem já existe não se repete.'],
  'importar-campanha': ['Pôr numa campanha', 'Escolha uma campanha para pôr nela quem você importar agora. Sem campanha, as pessoas só entram em Contatos.'],
  nunca: ['Quem nunca contatar', 'Quem está aqui não recebe visita, convite nem mensagem de nenhuma campanha. Tirar alguém da lista só se faz aqui na tela.'],
  'ok-fila': ['Dar o ok na fila', 'O ok libera a lista exata que você está vendo. Se um texto, uma pessoa ou um anexo mudar, a fila pede o ok de novo.'],
  'editar-texto': ['Editar o texto', 'Você pode mudar o texto antes do ok. O texto mudado pede um novo ok.'],
  'trocar-tipo': ['Trocar o tipo', 'Se a IA errou o tipo da resposta, escolha o certo: o texto é refeito e pede um novo ok.'],
  'data-retomar': ['Data para retomar', 'Só no adiamento: o dia em que o sistema volta a falar com a pessoa.'],
  'montar-fila': ['Montar a fila agora', 'Põe na fila agora os passos de hoje das campanhas ligadas, sem esperar a rotina.'],
  'pesquisar-mensagens': ['Pesquisar mensagens', 'Mostra só as conversas com este nome ou esta palavra.'],
  exportar: ['Exportar a planilha', 'Grava uma planilha (CSV) com os contatos, as campanhas e o que saiu, para abrir em qualquer programa de planilha. O arquivo fica na pasta escrita abaixo, com o dia e a hora no nome, e a tela diz o caminho inteiro de onde ele ficou.'],
  'pasta-exportar': ['Pasta da planilha', 'A pasta inteira, a partir do começo do disco. Nasce com a sua pasta de Downloads; a que você escrever fica guardada para a próxima vez. Ela precisa existir e não pode ficar dentro da pasta do programa.'],
  'comunicacao-geral': ['Comunicação geral', 'Um texto seu sobre como a IA deve se comunicar, que vale para todas as campanhas: você escreve uma vez e não precisa repetir em cada campanha. Ele entra em todo texto que a IA escreve (a nota do convite, as mensagens, as respostas e as sugestões) e em toda revisão antes de um texto sair. Onde a campanha diz algo mais específico, vale o que a campanha diz. Mudar este texto faz o que estava barrado e foi escrito pela IA ser tentado de novo, uma vez.'],
  'comunicacao-inicial': ['Trazer o texto inicial', 'Põe no campo o texto inicial do sistema, o mesmo que vale enquanto você não grava o seu. Ele só passa a valer depois de você tocar em Gravar.'],
  'comunicacao-vazia': ['Campo vazio', 'Você pode gravar o campo vazio: aí os textos da IA e as revisões saem sem comunicação geral, e cada campanha segue só o que ela mesma diz.'],
  'sobre-voce': ['Como você se apresenta', 'Escreva uma vez quem você é e o que faz, do jeito que quer ser apresentado. A IA usa este texto em todas as campanhas. O campo Quem você é de cada campanha continua valendo para o que é só daquela campanha.'],
  'agenda-forma': ['Forma de ligar a agenda', 'Como o sistema chega à sua agenda. O link só é mandado à pessoa. O endereço publicado, a ligação por API e o comando deixam o sistema ver os seus horários livres e propor alguns; só a ligação por API e o comando criam o compromisso e mandam o convite de agenda.'],
  'agenda-opcao': ['De onde é a agenda', 'O serviço da sua agenda: Google ou Outlook, no endereço publicado; Google ou Microsoft, na ligação por API.'],
  'agenda-link': ['Link de agendamento', 'O endereço da sua página de agendamento, criada no serviço de agenda que você usa (por exemplo, a página de agendamento da Agenda Google ou o Bookings with me do Outlook). Começa com https://. O sistema manda este link à pessoa quando ela topar.'],
  'agenda-publicada': ['Endereço secreto da agenda', 'No Google: abra a Agenda Google no computador, entre em Configurações, clique no nome da sua agenda e, em Integrar agenda, copie o Endereço secreto no formato iCal (o endereço só aparece depois de você clicar no botão de mostrar). No Outlook: procure em Configurações › Agenda a opção de publicar a agenda e copie o endereço que termina em .ics; se a opção não aparecer, a sua empresa pode tê-la desligado. Quem tem este endereço lê a agenda inteira: ele é guardado como segredo, e o sistema usa só as horas ocupadas.'],
  'agenda-api': ['Chave ou token da agenda', 'Os valores que o Google ou a Microsoft entregam ao aplicativo que você criou para usar a sua agenda; o passo a passo para criar o aplicativo está em Como criar o aplicativo, acima. O código de renovação só sai quando você autoriza o aplicativo, por isso autorizar pelo navegador, acima, é mais simples. Com os três valores, a ligação não vence. Com a ligação, o sistema lê os horários e pode criar o compromisso e mandar o convite de agenda.'],
  'agenda-autorizar': ['Autorizar pelo navegador', 'O caminho mais seguro para ligar a agenda pela API: você informa o identificador do aplicativo que criou no Google ou na Microsoft (e o segredo, quando o serviço pede), toca em Autorizar no navegador e autoriza na página do serviço, que abre no seu navegador. O sistema recebe e guarda sozinho, no cofre, o valor que faltava, sem você copiar nem colar código, e a agenda passa a renovar o acesso sozinha. Enquanto espera, Cancelar desiste sem guardar nada.'],
  'agenda-autorizar-endereco': ['Endereço da página de autorização', 'Enquanto o sistema espera, este é o endereço da página do Google ou da Microsoft em que você autoriza. Se a página não abriu, ou abriu num navegador em que a conta da agenda não está entrada, toque em Copiar o endereço e cole na barra de endereço do navegador em que você usa essa conta. O endereço leva o identificador do aplicativo, que não é segredo, e não leva o segredo do aplicativo nem código nenhum. Ele vale só para este pedido: quando a autorização termina ou é cancelada, ele sai da tela.'],
  'agenda-colar': ['Colar os valores em vez de autorizar', 'Se preferir, cole aqui os valores do aplicativo. Não é a forma ideal: autorizar pelo navegador evita copiar código. O que você colar vai para o cofre e não aparece de novo.'],
  'agenda-comando': ['Comando da agenda', 'Um programa desta máquina que lê e cria compromissos na sua agenda, se você tiver um preparado. Cole aqui o texto da configuração desse programa.'],
  'agenda-campos': ['Campos da ligação', 'Cada campo pede um dos valores que o serviço da agenda entrega a quem liga um programa a ela. Campo opcional pode ficar vazio. O que é segredo se digita escondido e não aparece de novo depois de guardado.'],
  'agenda-ligadas': ['Agendas ligadas', 'As agendas que o sistema usa. Desligada, a agenda não é lida. Apagar tira a agenda e o segredo dela. O endereço secreto, a chave ou o token nunca aparecem de novo depois de guardados; o link de agendamento, que não é segredo, aparece na linha dele.'],
  'agenda-testar': ['Testar a agenda', 'Lê a agenda agora e diz quantos compromissos achou nos próximos dias, sem mostrar nada deles.'],
  'agenda-livres': ['Horários livres', 'Os horários que o sistema proporia agora, livres em todas as agendas ligadas ao mesmo tempo. Da agenda saem só as horas: título, descrição, local e convidados ficam de fora.'],
  'convite-agenda-chave': ['Convite de agenda', 'Quando a pessoa aceita a reunião, o sistema cria o compromisso na sua agenda e manda o convite ao e-mail dela. Esperando a aprovação, cada convite espera o seu ok na Fila do dia; enviado sozinho, sai sem esperar. Começa esperando a aprovação, e só muda aqui, com a sua confirmação.'],
  'regra-horarios': ['Regra dos horários propostos', 'Os dias e as horas em que você aceita reunião, quanto dura cada uma, até quantos dias à frente o sistema propõe e com quanta antecedência. O sistema só propõe horário que cabe nesta regra e está livre em todas as agendas ligadas. Enquanto você não escolher, a regra parte do seu horário de trabalho.'],
  'regra-dias': ['Dias da reunião', 'Os dias da semana em que você aceita reunião. Marque ao menos um.'],
  'regra-inicio': ['Começa às', 'A hora mais cedo em que uma reunião pode começar, no formato 09:00.'],
  'regra-fim': ['Termina até', 'A hora em que a última reunião do dia tem de terminar, no formato 18:00.'],
  'regra-duracao': ['Duração da reunião (minutos)', 'Quanto dura cada reunião, de 15 a 480 minutos. É também o passo entre um horário proposto e o seguinte: com 45 minutos, saem 9:00, 9:45, 10:30.'],
  'regra-dias-a-frente': ['Quantos dias à frente', 'Até quantos dias depois de hoje o sistema propõe horário, de 1 a 60.'],
  'regra-antecedencia': ['Antecedência (horas)', 'Quantas horas, no mínimo, entre agora e o horário proposto, de 0 a 720. Com 24, nada é proposto para as próximas 24 horas.'],
  'regra-campanha': ['Regra só desta campanha', 'Os horários que esta campanha propõe seguem a regra geral, de Regras › Agenda, a menos que você dê a ela uma regra própria aqui. A regra própria vale só para esta campanha; o que você não mudar segue a regra geral.'],
  'regra-voltar': ['Voltar à regra geral', 'Tira a regra própria desta campanha: ela volta a propor os horários pela regra geral, inclusive a duração.'],
  'campanha-livres': ['Horários desta campanha', 'Os horários que esta campanha proporia agora, pela regra que vale para ela, livres em todas as agendas ligadas.'],
  'compromisso-geral': ['Compromisso', 'O título e o texto do compromisso que o sistema cria na sua agenda e manda no convite de agenda, para as campanhas que não têm o seu (a campanha pode ter o seu, na agenda dela). A duração é a da regra dos horários acima.'],
  'compromisso-geral-titulo': ['Título do compromisso', 'Escreva {nome} onde quiser o nome de quem aceitou e {campanha} onde quiser o nome da campanha. Vazio, vale o modelo de partida.'],
  'compromisso-geral-texto': ['Texto do compromisso', 'O texto que vai no compromisso e no convite. Vazio, vale o modelo de partida.'],
  'compromisso-titulo': ['Título do compromisso', 'O título do compromisso que o sistema cria na sua agenda e manda no convite de agenda, quando a pessoa aceita a reunião. Escreva {nome} onde quiser o nome de quem aceitou e {campanha} onde quiser o nome desta campanha: o sistema troca as duas marcas na hora. Vazio, vale o modelo de partida.'],
  'compromisso-texto': ['Texto do compromisso', 'A descrição que vai no compromisso e no convite de agenda. As marcas {nome} e {campanha} se trocam do mesmo jeito. Vazio, vale o modelo de partida.'],
  'compromisso-duracao': ['Duração do compromisso (minutos)', 'Quanto dura o compromisso criado. É a mesma duração dos horários que esta campanha propõe: mudar aqui dá a esta campanha uma regra própria de horários.'],
  'convite-agenda-detalhe': ['O que vai no convite de agenda', 'O título, o texto e a duração do compromisso que o sistema cria, já com o nome da pessoa. É exatamente o que o ok libera: se algo mudar, o convite pede o ok de novo.'],
  'ok-convite-agenda': ['Dar o ok no convite de agenda', 'O ok libera este convite: o sistema cria o compromisso na sua agenda, na hora mostrada, e manda o convite ao e-mail da pessoa.'],
  'convite-sumido': ['Convite que sumiu', 'Quando um convite some da lista de convites enviados e a pessoa não virou conexão, ela pode ter recusado. O sistema nunca supõe que a retirada foi dele. Escolha o que fazer com a pessoa.'],
  'contato-teste': ['Contato de teste', 'Uma pessoa que topou receber os testes, por exemplo alguém da sua equipe já conectado a você. Ela nunca entra numa campanha comum. É nela que o sistema confere um envio antes de valer, com a mensagem de teste abaixo.'],
  'contato-teste-endereco': ['Endereço do perfil', 'O endereço do perfil dessa pessoa no LinkedIn. Se ela ainda não está nos seus contatos, o sistema a traz e a indica como contato de teste.'],
  'campanha-teste': ['Campanha de teste', 'Uma campanha só com o contato de teste, para ver os passos funcionando antes de ligar a campanha de verdade. Ela copia os passos e o briefing da campanha que você escolher, nasce desligada, e as mensagens saem como são.'],
  'regras-aprendidas': ['Regras aprendidas', 'Quando o LinkedIn muda uma página e o sistema não acha uma parte dela (o nome, o cargo, a hora de uma mensagem, o botão de convidar, a caixa de escrever), a IA acha de novo e o sistema testa. Para ler, a regra nova vale na hora; para enviar, espera a sua aprovação aqui. Cada parte guarda a regra em uso e a anterior, com a data, para desfazer.'],
  'regra-indicar': ['Indicar onde está', 'Se você sabe onde a parte está na página, escreva no mesmo formato da regra em uso (por exemplo: h1[class=nome]). O sistema testa antes de usar. Em dúvida, use Tentar de novo.'],
  'modal-escolha': ['Como a pessoa volta', 'Retomar segue os passos de onde a pessoa parou; encerrar deixa a pessoa marcada na lista, sem mais passos.'],
  // junção 16 (nono acréscimo à nota do gerente à D89, (ap)): a frase de cada grupo de controles de navegação (as abas,
  // os filtros e o menu das seções), que diz o que cada controle do grupo mostra, e a explicação dos botões de ação que
  // não tinham
  'abas-fila': ['As abas da Fila do dia', 'Para sair hoje mostra o que as campanhas ligadas fazem hoje no LinkedIn, pessoa por pessoa; Mensagens avulsas, as mensagens que não são passo de campanha, cada uma com o próprio ok; Voltou para você, o que o sistema não fez sozinho e espera você decidir; Convites de agenda, quando houver, os convites de reunião que o sistema vai mandar.'],
  'filtros-fila': ['Os filtros da fila', 'Todos mostra a fila inteira; Convites, Mensagens, Visitas, Respostas e Retiradas mostram só os itens desse tipo. O número ao lado de cada um é quantos há.'],
  hoje: ['O cartão Hoje', 'Cada linha diz como está agora o acesso ao LinkedIn, a IA e cada uma das três rotinas (se roda sozinha ou só quando você manda).'],
  'filtros-conversas': ['Os filtros das conversas', 'Todas mostra todas as conversas; Esperando você, as que voltaram para você decidir; Em andamento, as que o sistema ainda acompanha; Encerradas, as que já terminaram.'],
  'filtros-registro': ['Os filtros do registro', 'O que saiu mostra cada visita, convite e mensagem que saiu, para quem e quem escreveu; Acontecimentos, tudo o que aconteceu no sistema, do mais novo para o mais antigo. O número ao lado de cada um é quantos há.'],
  'abas-campanha': ['As abas da campanha', 'Pessoas mostra quem está na campanha e como está cada pessoa; Montagem, os passos, o briefing e o que fazer com cada tipo de resposta; Números, quantos receberam, aceitaram, responderam, cumpriram o objetivo e saíram sem aceitar.'],
  'secoes-regras': ['As seções das regras', 'Cada botão abre uma seção das regras que valem para todas as campanhas: Acesso ao LinkedIn e IA, o acesso e a IA que escreve; Sobre você, como você se apresenta e a comunicação geral, como a IA se comunica em todas as campanhas; Agenda, a sua agenda e os horários de reunião; Limites e horário, quanto sai por dia, em que horas e a pausa entre ações; Segurança e paradas, quem nunca contatar, o número de erro, a taxa de erro da IA e a volta depois de uma parada; Conversas e IA, o que passa para você, as trocas no envio direto e o adiamento sem data; Conta, o tipo da sua conta e o caminho da primeira mensagem; Seguido pela IA, as regras de texto; Escolhas do sistema, como o sistema age em sete situações; Contato de teste, quem recebe os testes; Regras aprendidas, o que o sistema aprendeu a achar nas páginas do LinkedIn; Rotinas, o que roda sozinho e de quanto em quanto tempo.'],
  'lista-campanhas': ['A lista das campanhas', 'Tocar numa campanha abre os dados dela ao lado. Junto do nome, quantas pessoas estão nela e se está ligada ou desligada. Mostrar as arquivadas mostra só as arquivadas, e Voltar às campanhas, as outras.'],
  'nova-campanha': ['Nova campanha', 'Abre ao lado uma campanha em branco, para você preencher campo por campo ou pedir à IA. Ela só passa a existir quando você toca em Criar campanha, e nasce desligada.'],
  'indicar-teste': ['Indicar o contato de teste', 'Faz da pessoa do endereço colado o seu contato de teste. A mensagem que ela recebe nos testes é a que aparece embaixo, em A mensagem de teste.'],
};
// a área de Ajuda: os passos, na ordem em que uma pessoa monta e liga uma campanha, cada um com as explicações
const PASSOS_DA_AJUDA = [
  ['Ligue o acesso ao LinkedIn e a IA', 'Em Regras › Acesso ao LinkedIn e IA.', ['primeiros-passos', 'acesso', 'acesso-testar', 'ia', 'ia-formas', 'ia-conferir', 'ia-entrar', 'ia-usar', 'ia-sair', 'ia-comando', 'ia-desligar', 'ia-testar']],
  ['Diga quem você é', 'Em Regras › Sobre você. Uma vez, para todas as campanhas.', ['sobre-voce', 'comunicacao-geral', 'comunicacao-inicial', 'comunicacao-vazia']],
  ['Ligue a sua agenda', 'Em Regras › Agenda. Só se quiser mandar o seu link, propor horários livres ou mandar o convite de agenda.', ['agenda-forma', 'agenda-opcao', 'agenda-link', 'agenda-publicada', 'agenda-cadastro', 'agenda-tipo-conta', 'agenda-texto-ia', 'agenda-autorizar', 'agenda-autorizar-endereco', 'agenda-colar', 'agenda-api', 'agenda-comando', 'agenda-campos', 'agenda-ligadas', 'agenda-testar', 'regra-horarios', 'regra-dias', 'regra-inicio', 'regra-fim', 'regra-duracao', 'regra-dias-a-frente', 'regra-antecedencia', 'compromisso-geral', 'compromisso-geral-titulo', 'compromisso-geral-texto', 'agenda-livres', 'prazo-guardado', 'guardados', 'convite-agenda-chave']],
  ['Diga o que vale para todas as campanhas', 'Em Regras: os limites do dia, o horário, a pausa, a conta, as regras de texto, quem nunca contatar e as escolhas do sistema.', ['limite-convites', 'limite-mensagens', 'limite-visitas', 'limite-por-tipo', 'horario', 'pausa', 'tipo-conta', 'conta-entrada', 'regra-nova', 'nunca', 'nunca-contatar', 'escolhas', 'convite-sumido', 'secoes-regras']],
  ['Monte a campanha', 'Em Campanhas › Nova campanha: pela IA, com a descrição, o público e a região, ou campo por campo.', ['auto-descricao', 'auto-publico', 'auto-regiao', 'auto-botao', 'nome', 'objetivo', 'quem', 'tom', 'regras-campanha', 'passo-tipo', 'passo-espera', 'passo-nota', 'passo-nota-ia', 'passo-escrita', 'passo-texto', 'passo-instrucao', 'passo-anexo', 'anexos', 'lista-campanhas', 'nova-campanha', 'abas-campanha', 'tipos-resposta', 'modelo', 'anexo-mandar', 'reuniao-forma', 'reuniao-horarios', 'reuniao-link', 'regra-campanha', 'regra-voltar', 'campanha-livres', 'compromisso-titulo', 'compromisso-texto', 'compromisso-duracao', 'sem-aceite', 'sem-aceite-dias', 'convite-sumido-campanha']],
  ['Ponha as pessoas', 'Na aba Pessoas da campanha, ou em Contatos › Importar.', ['colar-campanha', 'trazer-busca', 'busca-resultado', 'selecionar', 'modal-escolha', 'colar-contatos', 'importar-campanha', 'planilha-contatos', 'contato-editar', 'pesquisar-contato']],
  ['Teste com o contato de teste', 'Em Regras › Contato de teste, antes de ligar a campanha de verdade.', ['contato-teste', 'contato-teste-endereco', 'indicar-teste', 'campanha-teste']],
  ['Ligue a campanha', 'No alto da campanha. Antes de ligar, a tela diz o que falta.', ['ligar-campanha', 'envio-direto']],
  ['Deixe rodar sozinho, ou mande você', 'Em Regras › Rotinas, ou no cartão Hoje da Fila do dia.', ['rotinas', 'rotinas-intervalo', 'rotina-montar-fila', 'rotina-ler-respostas', 'rotina-enviar', 'montar-fila', 'hoje']],
  ['Dê o ok na Fila do dia', 'Leia cada convite e cada mensagem antes de sair.', ['abas-fila', 'filtros-fila', 'ok-fila', 'editar-texto', 'trocar-tipo', 'data-retomar', 'convite-agenda-detalhe', 'ok-convite-agenda']],
  ['Acompanhe as respostas e o que saiu', 'Em Conversas, Avisos e Registro; e, em Regras › Regras aprendidas, o que o sistema aprendeu a achar nas páginas.', ['pesquisar-mensagens', 'filtros-conversas', 'filtros-registro', 'exportar', 'pasta-exportar', 'registro-quantos', 'busca', 'regras-aprendidas', 'regra-indicar']],
  ['Pare quando quiser', 'A chave fica no alto de toda tela.', ['parar', 'limite-trocas', 'assuntos-humano', 'sugestao-fora', 'primeira-mensagem', 'periodo-volta', 'erro-maximo', 'taxa', 'taxa-medir', 'adiamento-dias']],
];
// os primeiros passos de quem acabou de instalar: o que falta montar, na ordem da Ajuda (os passos 1, 2, 3, 5 e 7 dela,
// os que o sistema sabe dizer se estão feitos), cada um com o que a IA da pessoa pode fazer por ela e o lugar de
// fazer. O «feito» vem do motor (pedido «passos»), nunca de suposição da tela.
const PRIMEIROS_PASSOS = [
  { id: 'ia', passo: 1, titulo: 'Escolha a sua IA', faz: 'Em Regras › Acesso ao LinkedIn e IA, escolha o programa do Claude, o do Codex ou o comando de outra IA, e toque em Usar esta IA. O sistema usa a IA só pela sua assinatura ou plano. O acesso ao LinkedIn você liga ali também, a cada abertura do aplicativo.',
    ia: 'Este passo liga a sua IA. Se o programa dela ainda não está no computador, a própria IA, pelo site ou aplicativo dela, explica como instalar.', ir: ['regras', { secaoRegras: 'acesso' }] },
  { id: 'sobre', passo: 2, titulo: 'Diga quem você é', faz: 'Em Regras › Sobre você, escreva como você se apresenta. Vale para todas as campanhas.',
    ia: 'A sua IA pode escrever com você a apresentação: peça um parágrafo curto sobre quem você é e o que oferece, e cole aqui.', ir: ['regras', { secaoRegras: 'sobre' }] },
  { id: 'agenda', passo: 3, titulo: 'Ligue a sua agenda (se quiser)', faz: 'Em Regras › Agenda, ligue o seu link de agendamento, a agenda publicada ou a ligação por API. Para autorizar pelo navegador, você cria antes o seu aplicativo no Google ou na Microsoft.',
    ia: 'A sua IA pode controlar o seu navegador e fazer o cadastro do aplicativo no Google ou na Microsoft por você: em Regras › Agenda, Como criar o aplicativo tem o texto pronto para entregar a ela.', ir: ['regras', { secaoRegras: 'agenda', agendaForma: 'api' }] },
  { id: 'campanha', passo: 5, titulo: 'Monte a primeira campanha', faz: 'Em Campanhas › Nova campanha, pela IA ou campo por campo. Ela nasce desligada.',
    ia: 'Com a IA ligada, Criar campanha automaticamente monta a campanha inteira a partir de uma descrição, do público e da região; você revisa cada campo.', ir: ['campanhas', { novaCampanha: true }] },
  { id: 'teste', passo: 7, titulo: 'Indique o contato de teste', faz: 'Em Regras › Contato de teste, indique uma pessoa que topou receber os testes. É nela que o sistema confere um envio antes de valer.',
    ia: 'A sua IA não escolhe essa pessoa por você: é alguém que aceitou receber os testes. Depois de indicada, a IA escreve as mensagens da campanha de teste.', ir: ['regras', { secaoRegras: 'teste' }] },
];
// ordem prospeccao-desenho-cortes-e-funcao@1, passo 1: nenhum controle de ajuda junto de campo, de linha ou de cartão (nem
// link, nem ícone, nem dica ao passar o ponteiro, nem texto só para o leitor de tela). A explicação mora na Ajuda (a casa
// única, AJUDA), e o item Ajuda da barra a abre na parte da área em que a pessoa está, com a explicação de cada campo que a
// tela desenhou: `naAjuda` só anota, durante o desenho, que a explicação daquela chave vale nesta tela (nada vai à tela)
const CHAVES_DA_TELA = new Set();
// as explicações que vêm do motor (o que cada forma de IA pede e faz, o padrão de cada escolha do sistema): a tela as anota
// durante o desenho, e a parte da Ajuda da área as mostra, com o título de cada uma (o texto continua o do motor)
const EXPLICACOES_DO_MOTOR = new Map();
const naAjudaDoMotor = (titulo, ...textos) => { const t = textos.filter(Boolean).join(' '); if (t) EXPLICACOES_DO_MOTOR.set(titulo, t); return null; };
const naAjuda = (chave) => {
  // defeito plantado (C26-10): a Ajuda aberta de Campanhas sem a explicação de Nova campanha
  if (chave === 'nova-campanha' && mutanteDaTela('M-T46')) return null;
  if (!AJUDA[chave]) return null;
  CHAVES_DA_TELA.add(chave);
  return new MarcaDaAjuda(chave);
};
// o campo com a explicação dele: o rótulo, o controle e a explicação, juntos
function campo(chave, ...filhos) { naAjuda(chave); return h('div', { 'data-explica': chave }, ...filhos); }
// a frase do alto de cada área, que diz para que ela serve
// a marca do nome oferecida no texto fixo e na nota do convite: um botão põe «{nome}» onde está o cursor
function botaoMarca(area) {
  return botao('discreto-pequeno', { type: 'button', 'data-marca-nome': '', onclick: () => {
    const m = (est.estado && est.estado.marca_do_nome) || '{nome}';
    const ini = area.selectionStart ?? area.value.length; const fim = area.selectionEnd ?? ini;
    area.value = area.value.slice(0, ini) + m + area.value.slice(fim);
    area.focus(); area.setSelectionRange(ini + m.length, ini + m.length);
    area.dispatchEvent(new Event('input', { bubbles: true }));
  } }, icone('plus-outline-small'), 'Pôr o primeiro nome da pessoa');
}

// As áreas e a página do LinkedIn que cada uma copia.
const AREAS = [
  { id: 'fila', nome: 'Fila do dia', icone: 'house-outline-medium', icone_escolhido: 'house-fill-medium' },
  { id: 'campanhas', nome: 'Campanhas', icone: 'people-two-outline-medium', icone_escolhido: 'people-two-fill-medium' },
  { id: 'contatos', nome: 'Contatos', icone: 'person-outline-medium' },
  { id: 'conversas', nome: 'Conversas', icone: 'message-outline-medium' },
  { id: 'avisos', nome: 'Avisos', icone: 'bell-outline-medium', icone_escolhido: 'bell-fill-medium' },
  { id: 'registro', nome: 'Registro', icone: 'newspaper-outline-medium' },
  { id: 'regras', nome: 'Regras', icone: 'gear-outline-medium' },
  { id: 'ajuda', nome: 'Ajuda', icone: 'square-info-outline-small' },
];

const est = {
  area: 'fila', campanha: null, novaCampanha: false, abaCampanha: 'pessoas', conversa: null, recado: null, estado: null,
  resultadoImport: null, filtroFila: 'todos', abaFila: 'sair', filtroConversa: 'todas', filtroRegistro: 'saiu', secaoRegras: 'acesso',
  selecionados: new Set(), buscaContatos: '', buscaConversas: '', voltando: null, rascunho: null, auto: { descricao: '', publico: '', regiao: '' },
};

function cartao(attrs, ...filhos) { return componente('cartao', 'section', 'cartao', attrs, filhos); }
// a lista sem nada que a pessoa cria (regra (f) da D134; ordem prospeccao-desenho-telas-nomes-e-textos@2): no lugar exato
// do primeiro item e no mesmo desenho dele (a foto de 48 como sombra e a linha do título), um link que cria o primeiro
function itemVazio(texto, criar, attrs = {}) {
  return componente('item-vazio', 'li', 'item-vazio', attrs, [h('span', { class: 'foto-vazia', 'aria-hidden': 'true' }), link({ type: 'button', onclick: criar }, texto)]);
}
function vazio(t) { return componente('estado-vazio', 'p', 'vazio', FRASE_DE_ESTADO, [t]); }
function indisponivel(oque) { return h('p', { class: 'indisponivel', ...FRASE_DE_ESTADO }, h('strong', {}, 'Ainda não disponível: '), `${oque}.`); }

// o defeito plantado da tela que mora na página: só a ponte de ensaio o liga (o aplicativo de uso nunca)
const mutanteDaTela = (id) => !!(est.estado && est.estado.mutante_tela === id);
// ---------- o recado junto do campo (junção 9, passo 10; achados E1 e E14) ----------
// O botão de onde o ato saiu se acha de novo depois de a tela se redesenhar, pelo identificador ou pelos atributos
// «data-»; o recado vai para logo depois da linha de botões dele, e a página não sobe.
document.addEventListener('click', (ev) => {
  const b = ev.target && ev.target.closest ? ev.target.closest('button, [role=switch]') : null;
  if (!b || b.closest('dialog')) return;
  est.ultimoBotao = b;
  // junção 10, passo 1 (nota do gerente à D89 (q); achado E34): o recado de um gesto some quando outro gesto é feito
  if (!mutanteDaTela('M-T20') && est.recado) { est.recado = null; const r = document.getElementById('recado'); if (r) { const c = r.closest('.cartao'); r.remove(); if (c && !c.textContent.trim()) c.remove(); } }
}, true);
// junção 10, passo 1 (nota do gerente à D89 (o); achado E31): depois de uma recusa, cada caixa continua com o que a
// pessoa digitou. Antes do gesto, a tela anota o valor de cada caixa (pelo identificador, ou pela linha e pelo nome);
// depois da recusa e do redesenho, devolve a cada caixa o que estava nela.
function chaveDaCaixa(el) {
  if (el.id) return `#${el.id}`;
  const dono = el.closest('[data-item], [data-regra-livre], [data-contato], [data-campanha], section');
  const marca = dono ? [...dono.attributes].filter((a) => a.name.startsWith('data-')).map((a) => `${a.name}=${a.value}`).join(',') : '';
  const nome = el.name || el.getAttribute('aria-label') || '';
  return nome ? `${marca}|${nome}` : null;
}
function lerCaixas() {
  const m = new Map();
  for (const el of document.querySelectorAll('input, textarea, select')) {
    if (el.type === 'file' || el.closest('dialog')) continue;
    const k = chaveDaCaixa(el); if (!k) continue;
    m.set(k, m.has(k) ? undefined : (el.type === 'checkbox' || el.type === 'radio' ? { marcado: el.checked } : { valor: el.value }));
  }
  return m;
}
function devolverCaixas(m) {
  if (!m || mutanteDaTela('M-T19')) return;
  for (const el of document.querySelectorAll('input, textarea, select')) {
    if (el.type === 'file' || el.closest('dialog')) continue;
    const v = m.get(chaveDaCaixa(el)); if (!v) continue;
    if ('marcado' in v) el.checked = v.marcado; else if (el.value !== v.valor) { el.value = v.valor; if (el.matches('textarea.area')) ajustar(el); }
  }
}
function seletorDoBotao(b) {
  if (!b) return null;
  if (b.id) return `#${CSS.escape(b.id)}`;
  const dados = [...b.attributes].filter((a) => a.name.startsWith('data-'));
  return dados.length ? `${b.tagName.toLowerCase()}${dados.map((a) => `[${a.name}="${CSS.escape(a.value)}"]`).join('')}` : null;
}
function recadoJuntoDoCampo(sel) {
  const r = document.getElementById('recado');
  if (!r || !sel) return;
  const alvo = document.querySelector(sel);
  if (!alvo || alvo.closest('.topo')) return;
  const cartaoDoRecado = r.closest('.cartao');
  const lugar = alvo.closest('.acoes') || alvo.closest('.interruptor') || alvo;
  lugar.after(r);
  r.dataset.junto = 'sim';
  if (cartaoDoRecado && !cartaoDoRecado.textContent.trim()) cartaoDoRecado.remove();
}
async function ato(fn, recadoOk) {
  guardarDigitadoNoRascunho();
  document.body.dataset.pronto = 'nao';
  const origem = est.origemDoAto || est.ultimoBotao; est.origemDoAto = null;
  const sel = seletorDoBotao(origem);
  est.recado = null;
  const caixas = lerCaixas();
  let recusado = false;
  try {
    const v = await fn();
    // o recado pode depender do que o motor devolveu (a importação diz quantos entraram e quantos ficaram de lado)
    const t = typeof recadoOk === 'function' ? recadoOk(v) : recadoOk;
    if (t) est.recado = { texto: t };
  } catch (e) {
    est.recado = { texto: `Não deu certo: ${limpar(e.message)}`, erro: true };
    recusado = true;
  }
  // a tela só se diz pronta depois de o recado ir para junto do campo (abaixo)
  est.noAto = true;
  try { await desenhar(); } finally { est.noAto = false; }
  if (recusado) devolverCaixas(caixas);
  // o foco do teclado volta ao controle de onde o ato saiu (pelo mesmo identificador, se a tela foi redesenhada)
  if (est.focoDepois) { const el = document.getElementById(est.focoDepois); est.focoDepois = null; if (el) el.focus(); }
  // o recado vai para junto do botão de onde o ato saiu; se mesmo assim ficou fora da vista, ele (e não o alto da
  // página) entra na vista
  if (!mutanteDaTela('M-T18')) recadoJuntoDoCampo(sel);
  const r = document.getElementById('recado');
  // passo 13 da ordem prospeccao-desenho-telas-nomes-e-textos@2: o recado entra na vista com a folga do espaço 4 (com a
  // rolagem até a borda mais perto, ele ficava rente à borda de baixo, e o motor do Safari o media meio pixel fora)
  if (r) { const q = r.getBoundingClientRect(); if (q.top < 0 || q.bottom > window.innerHeight) {
    if (mutanteDaTela('M-T18')) window.scrollTo(0, 0);
    else { const folga = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--espaco-4')) || 0; window.scrollBy(0, q.top < 0 ? q.top - folga : q.bottom - window.innerHeight + folga); }
  } }
  document.body.dataset.pronto = 'sim';
}

// ---------- o clique que a rolagem desvia ----------
// Medido (entrega das campanhas pela tela): a página rolou entre apertar e soltar o botão «Criar campanha»; o
// navegador só conta o clique quando apertar e soltar caem no mesmo elemento, e o clique se perdeu sem recado.
// Aqui, apertar um botão e soltar no MESMO ponto da janela (até 8 px, em até 1,5 s) vale como o clique dele,
// uma vez só, mesmo que a página tenha rolado no meio. Soltar em cima do próprio botão é o clique normal.
let apertado = null;
document.addEventListener('pointerdown', (ev) => {
  const b = ev.button === 0 && ev.target && ev.target.closest ? ev.target.closest('button, [role=switch]') : null;
  apertado = b && !b.disabled ? { b, x: ev.clientX, y: ev.clientY, t: Date.now() } : null;
}, true);
document.addEventListener('pointercancel', () => { apertado = null; }, true);
document.addEventListener('pointerup', (ev) => {
  const a = apertado; apertado = null;
  if (!a || !a.b.isConnected || a.b.disabled || a.b.contains(ev.target)) return;
  if (Math.abs(ev.clientX - a.x) > 8 || Math.abs(ev.clientY - a.y) > 8 || Date.now() - a.t > 1500) return;
  a.b.click();
}, true);

// ---------- caixas de texto que crescem com o texto (como a caixa de mensagem do LinkedIn) ----------
function ajustar(el) {
  if (!el || el.readOnly || !el.isConnected) return;
  const st = getComputedStyle(el);
  el.style.height = 'auto';
  el.style.height = `${el.scrollHeight + parseFloat(st.borderTopWidth) + parseFloat(st.borderBottomWidth)}px`;
}
document.addEventListener('input', (ev) => { if (ev.target && ev.target.matches && ev.target.matches('textarea.area')) ajustar(ev.target); }, true);
// a opção que não cabe na caixa de escolha termina em reticências, com o nome inteiro no title (passo 11 da ordem
// prospeccao-desenho-telas-nomes-e-textos@2): a caixa nativa do navegador não põe reticências sozinha; a escolha, o valor e o
// que a opção faz não mudam
const reguaDeTexto = document.createElement('canvas').getContext('2d');
function caberOpcoes(raiz = document) {
  for (const sel of raiz.querySelectorAll('select.campo')) {
    if (!sel.clientWidth) continue;
    const st = getComputedStyle(sel);
    reguaDeTexto.font = `${st.fontWeight} ${st.fontSize} ${st.fontFamily}`;
    const util = sel.clientWidth - parseFloat(st.paddingLeft) - parseFloat(st.paddingRight) - (st.appearance === 'none' || st.webkitAppearance === 'none' ? 0 : 20);
    for (const op of sel.options) {
      const inteiro = op.dataset.nomeInteiro ?? op.textContent;
      if (op.dataset.nomeInteiro === undefined) op.dataset.nomeInteiro = inteiro;
      if (reguaDeTexto.measureText(inteiro).width <= util) { op.textContent = inteiro; op.removeAttribute('title'); continue; }
      let n = inteiro.length;
      while (n > 1 && reguaDeTexto.measureText(`${inteiro.slice(0, n).trimEnd()}…`).width > util) n -= 1;
      op.textContent = `${inteiro.slice(0, n).trimEnd()}…`;
      op.title = inteiro;
    }
    const escolhida = sel.options[sel.selectedIndex];
    if (escolhida?.title) sel.title = escolhida.title; else sel.removeAttribute('title');
  }
}
const ajustarTodas = (raiz = document) => { raiz.querySelectorAll('textarea.area').forEach(ajustar); caberOpcoes(raiz); };

// ---------- o modal: cópia do modal de confirmação de verdade do LinkedIn («Retirar convite», vigésima
// terceira medida): um <dialog> aberto no próprio documento, fundo escuro atrás, cabeçalho com título e botão
// de fechar, texto e os botões alinhados à direita, «Cancelar» de contorno e o do ato preenchido. Fecha por
// «Cancelar», pelo botão de fechar e pela tecla Esc; prende o foco do teclado enquanto aberto (Tab e
// Shift+Tab giram dentro dele) e devolve o foco a quem o abriu. O que está atrás não recebe clique (modal do
// navegador: o resto da página fica inerte). Devolve o valor do botão escolhido, ou null.
let modalAberto = null;
function confirmar({ titulo, texto, ato: rotuloAto, extra = null, idAto = 'modal-confirmar' }) {
  if (modalAberto) modalAberto.close();
  return new Promise((fim) => {
    const antes = document.activeElement;
    const idAntes = antes && antes.id ? antes.id : null;
    let valor = null;
    const dlg = modal({ id: 'modal', 'aria-labelledby': 'modal-titulo', 'aria-describedby': 'modal-texto' });
    const fechar = (v) => { valor = v; dlg.close(); };
    const cancelar = botao('contorno', { id: 'modal-cancelar', onclick: () => fechar(null) }, 'Cancelar');
    const fazer = botao('principal', { id: idAto, onclick: () => fechar(extra ? extra.valor() : true) }, rotuloAto);
    dlg.append(
      h('header', { class: 'modal-cabeca' }, h('h2', { id: 'modal-titulo' }, titulo),
        botaoIcone({ class: 'modal-fechar', id: 'modal-fechar', 'aria-label': 'Fechar', title: 'Fechar', onclick: () => fechar(null) }, icone('close-medium'))),
      h('div', { class: 'modal-corpo' }, ...[].concat(texto).map((t, k) => h('p', { class: 'modal-texto', id: k ? null : 'modal-texto' }, t)), extra ? extra.el : null),
      h('div', { class: 'modal-botoes' }, cancelar, fazer));
    // Esc: o navegador pede para fechar; fecha como «Cancelar»
    dlg.addEventListener('cancel', (ev) => { ev.preventDefault(); fechar(null); });
    dlg.addEventListener('keydown', (ev) => {
      if (ev.key !== 'Tab') return;
      const alvos = [...dlg.querySelectorAll('button, select, input, textarea')].filter((x) => !x.disabled);
      const i = alvos.indexOf(document.activeElement);
      const prox = ev.shiftKey ? (i <= 0 ? alvos.length - 1 : i - 1) : (i === alvos.length - 1 ? 0 : i + 1);
      ev.preventDefault();
      alvos[prox].focus();
    });
    dlg.addEventListener('close', () => {
      dlg.remove();
      modalAberto = null;
      document.body.dataset.modal = 'fechado';
      if (valor === null) { if (antes && antes.isConnected) antes.focus(); else if (idAntes && document.getElementById(idAntes)) document.getElementById(idAntes).focus(); }
      else est.focoDepois = idAntes;
      fim(valor);
    });
    document.body.append(dlg);
    modalAberto = dlg;
    dlg.showModal();
    cancelar.focus();
    document.body.dataset.modal = 'aberto';
  });
}
// junção 13, passo 3 (sexto acréscimo (aj)): ao ligar o envio direto, o que foi mudado por comando na campanha desde a
// última vez em que ela esteve em envio direto, ou desde que foi criada; ligar é a autorização em lote da campanha como está
function mudadoPorComando(mud) {
  if (!mud || mutanteDaTela('M-T38')) return [];
  const desde = mud.desde === 'direto' ? 'desde a última vez em que esteve em envio direto' : 'desde que foi criada';
  if (!mud.itens.length) return [`Nada foi mudado por comando nesta campanha ${desde}.`];
  return [`Mudado por comando nesta campanha ${desde}, e que passa a sair sem o seu ok: ${mud.itens.map((x) => `${x.texto} (${hora(x.hora)})`).join('; ')}.`];
}
// junção 15, passo 1 (quinto acréscimo (ai)): antes de a página da campanha se refazer no mesmo lugar (o menu «Campanhas»,
// a troca de aba, um gesto como «Desligar»), o que foi digitado e não guardado passa ao rascunho, e o formulário volta com
// ele; a pergunta de antes de trocar ou sair continua valendo para esse digitado. Antes, a página se refazia com a campanha
// guardada e o digitado sumia sem pergunta (medido no ensaio: 0 de 3 em cada gesto, nos dois motores de navegador)
function guardarDigitadoNoRascunho() {
  if (est.rascunho && est.rascunho.posto) { delete est.rascunho.posto; return; }
  if (mutanteDaTela('M-T41') || est.area !== 'campanhas' || !campanhaSuja()) return;
  const r = est.lerFormCampanha && est.lerFormCampanha();
  if (r) est.rascunho = r;
}
// junção 13, passo 5 (quinto acréscimo (ai); achado E41): o formulário da campanha tem o que foi digitado e não guardado?
function campanhaSuja() {
  const r = est.lerFormCampanha && est.lerFormCampanha();
  if (!r) return false;
  if (!est.formBase || est.formBase.chave !== r.chave) return !!(est.rascunho && est.rascunho.chave === r.chave);
  return JSON.stringify(r.dados) !== est.formBase.json;
}
// antes de trocar de campanha ou de sair dela: com o digitado não guardado, a tela pergunta se a pessoa quer guardar,
// descartar ou continuar editando. Devolve se pode seguir (guardar recusado fica onde está, com o motivo)
async function antesDeSairDaCampanha() {
  if (mutanteDaTela('M-T39') || !campanhaSuja()) return true;
  const nome = (document.getElementById('campanha-nome') || {}).value || '';
  if (mutanteDaTela('M-T40')) {
    // defeito plantado: o guardar recusado fecha a pergunta, e a recusa fica longe dela e do campo
    const v = await perguntarRascunho(nome, null);
    if (v === 'continuar' || v === null) return false;
    if (v === 'descartar') { est.rascunho = null; est.formBase = null; return true; }
    let guardou = false;
    await ato(async () => { await est.guardarFormCampanha(); guardou = true; }, 'Campanha guardada.');
    return guardou;
  }
  // junção 14, passo 2 (achado E42): «Guardar» na pergunta tenta guardar com a pergunta aberta; se o guardar é recusado,
  // a recusa aparece na própria pergunta, à vista, e a pessoa escolhe de novo (continuar editando, descartar ou guardar
  // depois de corrigir). Com continuar editando, a recusa fica junto do botão de guardar da campanha
  let recusa = null;
  const v = await perguntarRascunho(nome, async () => {
    try { await est.guardarFormCampanha(); recusa = null; return null; } catch (e) { recusa = e; return `Não deu certo: ${limpar(e.message)}`; }
  });
  if (v === 'guardado') return true;
  if (v === 'descartar') { est.rascunho = null; est.formBase = null; return true; }
  if (recusa) {
    est.origemDoAto = document.getElementById('guardar-campanha') || document.getElementById('criar-campanha');
    const r = recusa;
    await ato(async () => { throw r; }, null);
  }
  return false;
}
// a pergunta do rascunho; `guardar` (async) tenta guardar e devolve a recusa em frase, ou null quando guardou
function perguntarRascunho(nome, guardar) {
  if (modalAberto) modalAberto.close();
  return new Promise((fim) => {
    let valor = null;
    const dlg = modal({ id: 'modal', 'data-pergunta': 'rascunho', 'aria-labelledby': 'modal-titulo', 'aria-describedby': 'modal-texto' });
    const fechar = (v) => { valor = v; dlg.close(); };
    const continuar = botao('contorno', { id: 'modal-continuar', onclick: () => fechar('continuar') }, 'Continuar editando');
    const descartar = botao('contorno', { id: 'modal-descartar', onclick: () => fechar('descartar') }, 'Descartar');
    const recusa = h('p', { class: 'ajuda erro', id: 'modal-recusa', 'data-recusa-da-pergunta': '', role: 'alert', hidden: true });
    const botaoGuardar = botao('principal', { id: 'modal-guardar', onclick: async () => {
      if (!guardar) { fechar('guardar'); return; }
      document.body.dataset.pronto = 'nao';
      botaoGuardar.disabled = true;
      const r = await guardar();
      botaoGuardar.disabled = false;
      if (r === null) { fechar('guardado'); return; }
      recusa.textContent = r; recusa.hidden = false;
      document.body.dataset.pronto = 'sim';
    } }, 'Guardar');
    dlg.append(
      h('header', { class: 'modal-cabeca' }, h('h2', { id: 'modal-titulo' }, 'O que você digitou ainda não foi guardado'),
        botaoIcone({ class: 'modal-fechar', id: 'modal-fechar', 'aria-label': 'Fechar', title: 'Fechar', onclick: () => fechar('continuar') }, icone('close-medium'))),
      h('div', { class: 'modal-corpo' }, h('p', { class: 'modal-texto', id: 'modal-texto' }, nome ? `Você mudou a campanha ${nome} e ainda não guardou.` : 'Você mudou esta campanha e ainda não guardou.'),
        h('p', { class: 'modal-texto' }, 'Quer guardar antes de sair, descartar o que digitou ou continuar editando?'), recusa),
      h('div', { class: 'modal-botoes' }, continuar, descartar, botaoGuardar));
    dlg.addEventListener('cancel', (ev) => { ev.preventDefault(); fechar('continuar'); });
    dlg.addEventListener('close', () => { dlg.remove(); modalAberto = null; document.body.dataset.modal = 'fechado'; fim(valor); });
    document.body.append(dlg);
    modalAberto = dlg;
    dlg.showModal();
    continuar.focus();
    document.body.dataset.modal = 'aberto';
  });
}
// pede a confirmação no modal e, confirmado, faz o ato
async function confirmarEFazer(opcoes, fazer, recado) {
  // o recado do ato confirmado aparece junto do botão que abriu o modal (junção 9, passo 10)
  const origem = est.ultimoBotao;
  const v = await confirmar(opcoes);
  if (v === null) return;
  est.origemDoAto = origem;
  await ato(() => fazer(v), recado);
}
function ir(area, extra = {}) { guardarDigitadoNoRascunho(); Object.assign(est, { area, recado: null, ajudaDe: null }, area === 'regras' ? {} : { iaSecaoVista: false }, extra); desenhar(); }
// o contexto da Ajuda (passo 1): a área, a seção de Regras e as explicações dos campos que a tela de agora desenhou
function contextoDaAjuda() { const chaves = [...CHAVES_DA_TELA]; return { area: est.area, secao: est.area === 'regras' ? est.secaoRegras : null, chaves, textos: Object.fromEntries(chaves.map((k) => [k, textoDaAjuda(k)])), doMotor: [...EXPLICACOES_DO_MOTOR] }; }
// o ensaio lê o mesmo contexto que o item Ajuda da barra levaria, sem sair da tela
window.ajudaDaTela = contextoDaAjuda;
// mudar de seção ou de aba dentro da área: o recado do gesto anterior sai junto (ele era da tela de antes)
function mudar(extra) { guardarDigitadoNoRascunho(); Object.assign(est, { recado: null }, extra); return desenhar(); }

// ---------- barra global (minha-rede, topo) ----------
function desenharTopo(estado) {
  const menu = document.getElementById('menu');
  menu.replaceChildren(...AREAS.map((a) => {
    const escolhida = est.area === a.id;
    const n = a.id === 'avisos' && estado ? estado.avisos.length : (a.id === 'fila' && estado ? estado.fila + estado.avulsas + (estado.barrados || 0) : 0);
    // junção 13, passo 5 (quinto acréscimo (ai)): sair da campanha para outra parte da tela com o digitado não guardado pergunta antes
    return itemDaBarra({ 'data-area': a.id, 'aria-current': escolhida ? 'page' : null, title: a.nome, onclick: () => { const ctx = a.id === 'ajuda' && est.area !== 'ajuda' ? contextoDaAjuda() : null; return (est.area === 'campanhas' && a.id !== 'campanhas' ? antesDeSairDaCampanha() : Promise.resolve(true)).then((segue) => { if (segue) ir(a.id, ctx ? { ajudaDe: ctx } : {}); }); } },
      icone(escolhida && a.icone_escolhido ? a.icone_escolhido : a.icone),
      n ? selo({ 'aria-label': `${n} esperando você` }, String(n)) : null,
      h('span', { class: 'rotulo-menu' }, a.nome));
  }));
  const chave = document.getElementById('chave-parar');
  if (!estado) { chave.replaceChildren(); return; }
  // ordem prospeccao-desenho-telas-nomes-e-textos@2, passo 6: a chave diz o sistema, e ligado quer dizer funcionando (antes,
  // ligado queria dizer parado); o toque chama as mesmas funções, com as mesmas confirmações: desligar para na hora, ligar
  // de novo pede o modal
  chave.replaceChildren(h('div', { class: 'chave-da-barra' }, h('span', { class: 'rotulo-da-barra' }, 'Sistema'), interruptor({ ligado: !estado.parar_tudo, rotulo: 'Sistema',
    attrs: { id: estado.parar_tudo ? 'soltar-tudo' : 'parar-tudo', 'data-dois-estados': 'parar_tudo' },
    aoMudar: estado.parar_tudo
    ? () => confirmarEFazer({ titulo: 'Ativar o sistema', ato: 'Ativar',
        texto: 'As campanhas ligadas e as rotinas voltam a agir.' },
      () => pedir('parar_tudo', { parar: false }), 'Sistema ativado: volta a agir.')
    : () => ato(() => pedir('parar_tudo', { parar: true }), 'Sistema desativado: nada age.') })));
}

// busca global: contato, campanha e conversa
function montarBusca() {
  const caixa = document.getElementById('busca');
  const campo = caixa.querySelector('input');
  campo.title = AJUDA.busca[1];
  caixa.dataset.explica = 'busca';
  let lista = null;
  const fechar = () => { if (lista) { lista.remove(); lista = null; } };
  let vez = 0;
  campo.addEventListener('input', async () => {
    const t = campo.value.trim();
    const minha = ++vez;
    if (t.length < 2) { fechar(); return; }
    let r;
    try { r = await pedir('busca', { texto: t }); } catch { return; }
    if (minha !== vez) return;
    fechar();
    const item = (ic, titulo, sub, fn) => linhaQueAbre({ ic, rotulo: titulo, valor: sub, attrs: { 'data-abre': 'resultado da busca' }, onclick: () => { fechar(); campo.value = ''; fn(); } });
    const linhas = [
      ...r.contatos.map((c) => item('person-outline-medium', c.nome || c.chave, c.titulo || 'Contato', () => ir('contatos', { buscaContatos: c.nome || c.chave }))),
      ...r.campanhas.map((c) => item('people-two-outline-medium', c.nome, c.ligada ? 'Campanha ligada' : 'Campanha desligada', () => ir('campanhas', { campanha: c.id, novaCampanha: false }))),
      ...r.conversas.map((c) => item('message-outline-medium', c.nome || 'Conversa', c.trecho || 'Conversa', () => ir('conversas', { conversa: c.conversa }))),
    ];
    lista = h('div', { class: 'resultados-busca', id: 'resultados-busca', role: 'listbox' }, ...(linhas.length ? linhas : [vazio(`Nada achado para ${t}.`)]));
    caixa.append(lista);
  });
  // ordem prospeccao-desenho-cortes-e-funcao@1, passo 1: ao tocar na busca vazia, nada se abre para explicar o que ela acha
  // (a explicação mora na Ajuda, na parte de cada área, porque a busca está em toda tela)
  campo.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') { fechar(); campo.value = ''; } });
  document.addEventListener('click', (ev) => { if (!caixa.contains(ev.target)) fechar(); });
}

function faixasDeCima(estado) {
  const out = [];
  if (est.recado) out.push(cartao({}, recado(est.recado.erro, { id: 'recado' }, quebravel(est.recado.texto))));
  if (estado && estado.parar_tudo) {
    out.push(cartao({}, h('div', { class: 'cabeca-lista' }, h('div', {}, h('h2', {}, h('strong', {}, 'Sistema desativado.')),
      h('p', { class: 'sobre', ...FRASE_DE_ESTADO }, 'Nenhuma campanha e nenhuma rotina age.')))));
  }
  if (estado && estado.parada) {
    out.push(cartao({}, h('div', { class: 'cabeca-lista' },
      h('div', {}, h('h2', {}, h('strong', {}, estado.parada.motivo === 'verificacao' ? 'Parado: o LinkedIn pediu verificação.' : 'Parado: o LinkedIn avisou limite.')),
        h('p', { class: 'sobre', ...FRASE_DE_ESTADO }, estado.parada.volta_em ? `Volta sozinho em ${hora(estado.parada.volta_em)}, ou quando você mandar.` : 'Volta quando você mandar.')),
      botao('principal', { id: 'mandar-voltar', onclick: () => ato(() => pedir('voltar'), 'O sistema voltou a agir.') }, 'Mandar voltar'))));
  }
  return out.length ? h('div', { class: 'faixas' }, ...out) : null;
}

// a frase do pé da fila quando nada espera o ok, montada do estado de agora da rotina de enviar (ordem
// prospeccao-desenho-telas-nomes-e-textos@2, passo 3: frase que diz como o sistema age vem do estado)
function fraseDoEnvio(estado) {
  const enviar = ((estado && estado.rotinas) || []).find((r) => r.nome === 'enviar');
  if (estado && estado.parar_tudo) return 'Nada aqui espera o seu ok. O sistema está parado.';
  return enviar && enviar.sozinha ? 'Nada aqui espera o seu ok. O envio roda sozinho, dentro do horário e dos limites do dia.' : 'Nada aqui espera o seu ok. O envio roda quando você mandar.';
}

// ---------- Fila do dia = gerenciar convites (convites-recebidos / convites-enviados) ----------
async function telaFila() {
  const [f, estado] = [await pedir('fila'), est.estado];
  const barrados = f.barrados || [];
  const precisam = f.itens.filter((i) => i.precisa_ok && !i.aprovada);
  const contar = (t) => f.itens.filter((i) => i.tipo === t).length;
  const filtros = [['todos', 'Todos', f.itens.length], ['convite', 'Convites', contar('convite')], ['mensagem', 'Mensagens', contar('mensagem')], ['visita', 'Visitas', contar('visita')],
    ['classificada', 'Respostas', contar('classificada')], ['retirada', 'Retiradas', contar('retirada')]].filter(([id, , n]) => n || ['todos', 'convite', 'mensagem', 'visita'].includes(id));
  const visiveis = est.filtroFila === 'todos' ? f.itens : f.itens.filter((i) => i.tipo === est.filtroFila);
  const convAg = f.convites_agenda || [];
  const convEsperando = convAg.filter((c) => c.estado === 'pendente' && !c.aprovado).length;
  const abas = [['sair', 'Para sair hoje'], ['avulsas', `Mensagens avulsas${f.avulsas.length ? ` (${f.avulsas.length})` : ''}`], ['voltou', `Voltou para você${f.com_a_pessoa.length ? ` (${f.com_a_pessoa.length})` : ''}`],
    ...(convAg.length ? [['agenda', `Convites de agenda${convEsperando ? ` (${convEsperando})` : ''}`]] : [])];
  if (est.abaFila === 'agenda' && !convAg.length) est.abaFila = 'sair';

  const cabeca = cartao({},
    h('div', { class: 'cabeca-lista' }, h('h1', { class: 'cartao-titulo-18' }, 'Fila do dia'),
      botaoIcone({ title: 'Regras de envio', 'aria-label': 'Regras de envio', onclick: () => ir('regras') }, icone('gear-outline-medium'))),
    h('div', { class: 'abas', role: 'tablist' }, naAjuda('abas-fila'), ...abas.map(([id, nome]) => aba({ 'data-aba-fila': id, 'aria-selected': est.abaFila === id ? 'true' : 'false', onclick: () => mudar({ abaFila: id }) }, nome))));

  let corpo;
  if (est.abaFila === 'sair') {
    corpo = cartao({},
      h('div', { class: 'pilulas' }, naAjuda('filtros-fila'), ...filtros.map(([id, nome, n]) => pilula({ 'aria-pressed': est.filtroFila === id ? 'true' : 'false', onclick: () => { est.filtroFila = id; desenhar(); } }, `${nome} ${n}`))),
      barrados.length ? h('div', { class: 'linha-de-baixo' }, h('div', { class: 'cabeca-lista' }, h('h2', {}, h('strong', {}, `Parados por uma regra (${barrados.length})`)),
        null),
        // o título Parados por uma regra já diz o que cada item diria (fecho do passo 5)
        listaSemODitoNaTela(h('ul', { id: 'barrados' }, ...barrados.map(itemBarrado)), ['parado'])) : null,
      listaSemODitoNaTela(h('ul', { id: 'fila-itens' }, ...(visiveis.length ? visiveis.map(itemDaFila) : [vazio(f.itens.length ? 'Nada deste tipo na fila.' : (barrados.length ? 'Nada mais na fila do dia.' : 'Nada na fila do dia. Ligue uma campanha com contatos e monte a fila.'))])),
        // passo 5: a conta sai do item quando é a conta entrada que o cartão Hoje, ao lado, diz; o tipo sai quando o filtro
        // escolhido o diz
        [...(visiveis.length && visiveis.every((i) => i.conta && i.conta === contaEntrada(estado)) ? ['conta'] : []), ...(est.filtroFila !== 'todos' ? ['tipo'] : [])]),
      // o botão conta só o que espera o «ok»; sem nada esperando, não há botão: as visitas saem sozinhas
      precisam.length ? h('div', { class: 'cabeca-lista', 'data-explica': 'ok-fila' },
        h('p', { class: 'sobre', 'data-espera-ok': '', ...FRASE_DE_ESTADO }, `${precisam.length} ${precisam.length === 1 ? 'item espera' : 'itens esperam'} o seu ok.`), naAjuda('ok-fila'),
        botao('principal', { id: 'ok-fila', 'data-impressao': f.impressao,
          onclick: () => ato(async () => { const r = await pedir('fila.ok', { impressao: f.impressao }); est.recado = { texto: `Ok dado: ${r.aprovadas} itens liberados.` }; }, null) }, `Dar o ok na fila (${precisam.length})`))
        : (f.itens.length ? h('p', { class: 'sobre bloco', id: 'nada-espera-ok', 'data-frase-de-estado': 'rotina-enviar', ...FRASE_DE_ESTADO }, fraseDoEnvio(estado)) : null));
  } else if (est.abaFila === 'agenda') {
    corpo = cartao({}, h('p', { class: 'sobre linha-de-baixo bloco', 'data-chave-convite-fila': '', ...FRASE_DE_ESTADO }, `Convite de agenda: ${(CHAVE_CONVITE[f.chave_convite] || f.chave_convite).toLowerCase()}.`),
      listaSemODitoNaTela(h('ul', { id: 'convites-agenda' }, ...convAg.map(itemConviteAgenda))));
  } else if (est.abaFila === 'avulsas') {
    corpo = cartao({}, ...listaSemODitoNaTela(h('ul', { id: 'fila-avulsas' }, ...(f.avulsas.length ? f.avulsas.map((a) => linhaDeLista('convite', 'li', { 'data-acao': a.acao },
      foto(a.para, 72),
      h('div', { class: 'corpo' }, tituloDaPessoa(null, a.para), apoio('tipo', TIPO_ACAO[a.tipo] || a.tipo),
        a.texto ? h('div', { class: 'nota' }, a.texto) : null),
      h('div', { class: 'acoes' }, a.texto ? botao('discreto', { 'data-editar-avulsa': a.acao, onclick: (ev) => editarTexto(ev, { acao: a.acao, texto: a.texto, nome: a.para }) }, 'Editar o texto') : null,
        botao('contorno', { 'data-ok-avulsa': a.acao, onclick: () => ato(() => pedir('acao.ok', { acao: a.acao, ficha: a.ficha }), 'Ok dado à mensagem.') }, 'Dar o ok'))))
      : [vazio('Nenhuma mensagem fora da fila esperando ok.')]))));
  } else {
    const anexosDaFila = f.com_a_pessoa.some((a) => anexoTirado(a.motivo)) ? await pedir('anexos') : [];
    corpo = cartao({}, ...listaSemODitoNaTela(h('ul', { id: 'fila-com-a-pessoa' }, ...(f.com_a_pessoa.length ? f.com_a_pessoa.map((a) => linhaDeLista('convite', 'li', {}, foto(a.nome, 72),
      h('div', { class: 'corpo' }, apoio('tipo', TIPO_ACAO[a.tipo] || a.tipo), apoio('campanha', a.campanha_nome || 'Fora de campanha'),
        h('p', { class: 'frase', ...FRASE_DE_ESTADO }, h('strong', {}, deQuemUsa(nomeOuPerfil(a.nome, a.chave || a.para) || 'Esta pessoa')), a.estado === 'barrada' ? ': o texto da IA ficou barrado na segunda conferência' : anexoTirado(a.motivo) ? ` não recebeu a mensagem: o arquivo ${a.anexo} saiu da lista de anexos` : (semNome(a.motivo) ? ': não saiu, porque o texto tem o primeiro nome da pessoa e o nome ainda não está guardado' : (a.texto && a.motivo ? ': a ação voltou para você; o motivo está abaixo' : ' voltou para você: a IA não decidiu'))),
        // fecho dos passos 5 e 7: a situação diz o nome curto (o estado de agora); a frase do que a situação quer dizer (a
        // mesma em toda ação nela) vai para a Ajuda desta tela; a situação igual em todos os itens que a aba Voltou para você
        // já diz sai do item
        apoio('estado', (ESTADO_ACAO[a.estado] || [deTraco(a.estado)])[0], { 'data-estado-acao': a.estado }), naAjudaDoMotor((ESTADO_ACAO[a.estado] || [deTraco(a.estado)])[0], (ESTADO_ACAO[a.estado] || ['', ''])[1]),
        semNome(a.motivo) ? h('p', { class: 'sobre', 'data-sem-nome': '' }, 'Visite o perfil ou troque {nome} pelo nome no texto.') : null,
        // junção 10, passo 6 (nota do gerente à P61): o anexo saiu da lista; a pessoa escolhe outro arquivo ou nenhum
        anexoTirado(a.motivo) && !mutanteDaTela('M-T25') ? escolherOutroAnexo(a, anexosDaFila) : null,
        a.texto && a.motivo && !semNome(a.motivo) && !anexoTirado(a.motivo) ? h('p', { class: 'sobre', 'data-motivo-voltou': '', ...FRASE_DE_ESTADO }, `Motivo: ${semCampoInterno(datasLegiveis(limpar(a.motivo)))}`) : null,
        h('div', { class: 'nota' }, a.texto || limpar(a.motivo) || '')))) : [vazio('Nada voltou para você.')])), ['estado']));
  }

  const hoje = cartao({}, h('h2', { class: 'cartao-titulo' }, `Hoje, ${diaDe(f.dia + 'T')}`), naAjuda('hoje'),
    linhaDeInformacao('person-outline-medium', 'Tipo de conta', tipoDeConta(estado), { 'data-hoje-tipo-conta': '' }, { class: 'linha-valor conta-esq' }),
    linhaDeInformacao('person-outline-medium', 'Conta entrada', contaEntrada(estado), { 'data-hoje-conta': '' }, { class: 'linha-valor conta-esq' }),
    linhaQueAbre({ ic: 'lock-outline-medium', rotulo: 'Acesso ao LinkedIn', valor: situacaoAcesso(estado), attrs: { id: 'hoje-acesso', 'data-abre': 'regras › acesso' },
      attrsValor: { class: 'linha-valor conta-esq', 'data-hoje-acesso': '' }, onclick: () => ir('regras', { secaoRegras: 'acesso' }) }),
    linhaQueAbre({ ic: 'message-outline-medium', rotulo: 'IA', valor: estado.ia ? PALAVRA_DO_INTERRUPTOR[1] : PALAVRA_DO_INTERRUPTOR[0], attrs: { id: 'hoje-ia', 'data-abre': 'regras › acesso' },
      attrsValor: { class: 'linha-valor conta-esq', 'data-hoje-ia': '' }, onclick: () => ir('regras', { secaoRegras: 'acesso' }) }),
    ...estado.rotinas.map((r) => linhaQueAbre({ ic: 'gear-outline-medium', rotulo: ROTINA[r.nome] || deTraco(r.nome), valor: r.sozinha ? PALAVRA_DO_INTERRUPTOR[1] : PALAVRA_DO_INTERRUPTOR[0],
      attrs: { 'data-hoje-rotina': r.nome, 'data-abre': 'regras › rotinas' }, attrsValor: { class: 'linha-valor conta-esq' }, onclick: () => ir('regras', { secaoRegras: 'rotinas' }) })),
    h('div', { class: 'bloco linha-de-cima', 'data-explica': 'montar-fila' }, botao('contorno-pequeno', { id: 'montar-fila', onclick: () => ato(async () => { const r = await pedir('fila.montar'); if (!r.feito) throw new Error(porQueNaoMontou(r.motivo, est.estado, r.parada)); }, 'Fila montada.') }, 'Montar a fila agora'), naAjuda('montar-fila')));
  return h('div', { class: 'pagina' }, h('div', { class: 'col-792' }, cabeca, corpo), h('div', { class: 'col-312' }, hoje));
}

// um convite de agenda: para quem, quando, e o «ok» quando ele espera
function itemConviteAgenda(c) {
  const quando = c.inicio ? `${diaDe(c.inicio)}, das ${hora(c.inicio).slice(6)} às ${hora(c.fim).slice(6)}` : '';
  // o compromisso inteiro à vista antes do «ok»: sem o título, o texto ou a duração, o «ok» não aparece
  const completo = !!c.titulo && typeof c.texto === 'string' && !!c.duracao_minutos;
  const espera = c.estado === 'pendente' && !c.aprovado;
  return linhaDeLista('convite', 'li', { 'data-convite-agenda': c.acao }, foto(c.nome, 72),
    h('div', { class: 'corpo' }, h('p', { class: 'titulo-do-item' }, h('strong', {}, deQuemUsa(c.nome))),
      apoio('tipo', 'Convite de agenda'), apoio('estado', maiuscula(ESTADO_CONVITE_AGENDA[c.estado] || (ESTADO_ACAO[c.estado] ? ESTADO_ACAO[c.estado][0] : deTraco(c.estado)))),
      c.convidado ? h('p', { class: 'sobre', 'data-convidado': '' }, c.convidado) : null,
      quando ? h('p', { class: 'sobre', 'data-quando': '' }, `Quando: ${quando}`) : null,
      h('div', { 'data-explica': 'convite-agenda-detalhe' },
        c.titulo ? h('p', { class: 'sobre', 'data-convite-titulo': '', ...FRASE_DE_ESTADO }, `Título: ${c.titulo}`) : null,
        c.duracao_minutos ? h('p', { class: 'sobre', 'data-convite-duracao': '' }, `Duração: ${duracaoDita(c.duracao_minutos)}`) : null,
        c.texto ? h('div', { class: 'nota', 'data-convite-texto': '' }, c.texto) : null,
        naAjuda('convite-agenda-detalhe')),
      h('p', { class: 'sobre', ...FRASE_DE_ESTADO }, c.aprovado ? 'Ok dado' : (espera ? (completo ? 'Espera o seu ok' : 'Falta o título, o texto ou a duração do compromisso: sem ver o que vai, não há ok.') : '')),
      espera && completo ? naAjuda('ok-convite-agenda') : null),
    espera && completo ? h('div', { class: 'acoes' }, botao('contorno', { 'data-ok-convite-agenda': c.acao, onclick: () => ato(() => pedir('acao.ok', { acao: c.acao, ficha: c.ficha }), `Ok dado ao convite de agenda de ${c.nome}.`) }, 'Dar o ok')) : null);
}
// a duração em minutos dita como a pessoa fala: «45 minutos», «1 hora», «1 hora e 30 minutos»
function duracaoDita(min) {
  const n = Number(min) || 0; const hh = Math.floor(n / 60); const mm = n % 60;
  const ph = hh ? `${hh} ${hh === 1 ? 'hora' : 'horas'}` : ''; const pm = mm ? `${mm} ${mm === 1 ? 'minuto' : 'minutos'}` : '';
  return [ph, pm].filter(Boolean).join(' e ') || '0 minutos';
}

// o tipo de conta e a conta entrada no LinkedIn: o mesmo texto no painel «Hoje» e em Regras › «Conta»
const tipoDeConta = (e) => TIPO_CONTA[(e || {}).tipo_conta] || primeira((e || {}).tipo_conta) || 'não informado';
const contaEntrada = (e) => ((e || {}).conta ? e.conta : 'ainda não lida');
// por que a fila não montou, com o que fazer em seguida: pelo motivo próprio que o motor dá a cada parada (`parada`,
// junção 7); sem ele (um motor de antes), pelo estado que a tela já mostra (a chave do topo e a rotina)
const NAO_MONTOU = {
  'parar-tudo': 'A fila não monta com o sistema parado.',
  'rotina-desligada': 'A fila não monta com a rotina Montar a fila do dia desativada.',
};
function porQueNaoMontou(motivo, estado, parada) {
  if (parada && NAO_MONTOU[parada]) return NAO_MONTOU[parada];
  const m = String(motivo || '');
  const rot = ((estado && estado.rotinas) || []).find((x) => x.nome === 'montar-fila');
  if (/parar tudo/.test(m) && estado && estado.parar_tudo) return 'A fila não monta com o sistema parado.';
  if (/rotina desligada/.test(m) && rot && !rot.ligada) return 'A fila não monta com a rotina Montar a fila do dia desativada.';
  if (/parar tudo|rotina desligada/.test(m)) return 'A fila não montou: o sistema estava parado ou a rotina Montar a fila do dia, desativada.';
  return limpar(m) || 'A fila não montou, e o sistema não disse por quê.';
}
// a situação do acesso ao LinkedIn, em poucas palavras
function situacaoAcesso(estado) {
  const a = estado.chaves && estado.chaves.acesso;
  if (!a || !a.ligado) return PALAVRA_DO_INTERRUPTOR[0];
  if (a.teste && !a.teste.ok) return 'Sem resposta';
  return PALAVRA_DO_INTERRUPTOR[1];
}
// «Trazer da busca do Sales Navigator»: a busca que a pessoa deixou aberta no Chrome, pela extensão
function trazerDaBusca(campanha, id, de) {
  const ligado = est.estado && est.estado.chaves && est.estado.chaves.acesso.ligado;
  return h('div', { class: 'bloco' },
    h('div', { class: 'acoes' }, botao('contorno-pequeno', { id, disabled: ligado ? null : true, onclick: () => ato(async () => {
      const camp = typeof campanha === 'function' ? campanha() : campanha;
      const r = await pedir('busca.trazer', camp ? { campanha: camp } : {});
      est.resultadoImport = { ...r, campanha: camp || null, de, daBusca: true };
      return r;
    }, (r) => (r && r.feito !== false ? recadoDaImportacao(r) : null)) }, 'Trazer da busca do Sales Navigator')),
    ligado ? null : h('p', { class: 'ajuda', 'data-ajuda-busca': '', ...FRASE_DE_ESTADO }, 'O acesso ao LinkedIn está desligado.'));
}

// o texto fixo parado por uma regra (D80, item 6): o motivo à vista; «Ver e aprovar» abre o modal, e só o «Aprovo»
// do modal solta o texto (pela função do motor), uma vez, igual ao digitado
// o motivo do motor, com um ponto final só
const regraDita = (m) => `${(limpar(m) || 'não informada').replace(/[.\s]+$/, '')}.`;
function itemBarrado(b) {
  const nomeLido = b.nome;
  b = { ...b, nome: b.nome || legivel(b.chave) || 'esta pessoa' };
  const anexo = b.anexo ? `Anexo: ${b.anexo}${b.anexo_tamanho ? `, ${kb(b.anexo_tamanho)}` : ''}.` : null;
  const abrir = (ev) => aprovarBarrado(b, ev.currentTarget.id);
  return linhaDeLista('convite', 'li', { 'data-barrado': b.acao }, foto(nomeLido || pedacoDoPerfil(b.chave), 72), h('div', { class: 'corpo' },
    tituloDaPessoa(nomeLido, b.chave),
    apoio('tipo', 'Mensagem'), apoio('campanha', b.campanha_nome), apoio('quem', 'Texto fixo escrito por você'), apoio('parado', 'Parado por uma regra'),
    h('p', { class: 'sobre', 'data-motivo': '', ...FRASE_DE_ESTADO }, `Regra descumprida: ${regraDita(b.motivo)}`),
    h('div', { class: 'nota', 'data-texto': '' }, b.texto),
    anexo ? h('p', { class: 'sobre' }, anexo) : null,
    h('p', { class: 'sobre', ...FRASE_DE_ESTADO }, 'Não sai até você aprovar.')),
    h('div', { class: 'acoes' }, botao('contorno-pequeno', { id: `aprovar-${b.acao}`, 'data-aprovar': b.acao, onclick: abrir }, 'Ver e aprovar')));
}
async function aprovarBarrado(b) {
  const corpo = h('div', {},
    h('div', { class: 'nota', id: 'modal-texto-fixo' }, b.texto),
    h('p', { class: 'modal-texto', 'data-modal-anexo': '' }, b.anexo ? `Anexo: ${b.anexo}${b.anexo_tamanho ? `, ${kb(b.anexo_tamanho)}` : ''}.` : 'Sem anexo.'),
    h('p', { class: 'modal-texto' }, 'Com Aprovo, você declara que aprova o texto como está: ele sai uma vez, igual ao digitado, na próxima rodada de envio, e não conta como erro da IA. Cancelar deixa o texto parado.'));
  const v = await confirmar({ titulo: 'Aprovar o texto fixo', ato: 'Aprovo', idAto: 'modal-aprovo', extra: { el: corpo, valor: () => true },
    texto: [`O texto fixo do passo para ${b.nome}${b.campanha_nome ? `, na campanha ${b.campanha_nome}` : ''}, descumpre uma regra e não saiu.`, `Regra descumprida: ${regraDita(b.motivo)}`] });
  if (v === null) return;
  await ato(() => pedir('texto.aprovar', { acao: b.acao, ficha: b.ficha }), `Aprovado por você: o texto para ${b.nome} sai como foi digitado, na próxima rodada de envio.`);
}

// a ação que não saiu porque o texto tem a marca do nome e o nome ainda não está guardado (o motivo do motor)
const anexoTirado = (m) => /^anexo tirado:/.test(String(m || ''));
// o envio parado porque o anexo saiu da lista: a pessoa escolhe outro arquivo da lista, ou nenhum, e o envio volta à fila
function escolherOutroAnexo(a, anexos) {
  const sel = caixaDeEscolha({ id: `outro-anexo-${a.acao}`, 'aria-label': `Arquivo para a mensagem a ${a.nome || 'esta pessoa'}` },
    h('option', { value: '' }, 'Nenhum arquivo: sai só o texto'), ...anexos.map((x) => h('option', { value: x.nome }, x.nome)));
  return h('div', { class: 'bloco', 'data-anexo-tirado': a.acao },
    h('p', { class: 'sobre' }, 'O arquivo saiu da lista de anexos.'),
    sel, h('div', { class: 'acoes bloco' }, botao('contorno-pequeno', { 'data-usar-anexo': a.acao, onclick: () => ato(() => pedir('acao.anexo', { acao: a.acao, anexo: sel.value }), sel.value ? `A mensagem vai com ${sel.value} e voltou à fila.` : 'A mensagem vai sem arquivo e voltou à fila.') }, 'Usar esta escolha')));
}
const semNome = (m) => /marca do nome/.test(String(m || ''));
// a última vez que a rotina tentou rodar sozinha, e o que fez
function ultimaDaRotina(x) {
  if (!x.ultima && !x.feita) return x.sozinha ? 'Ainda não rodou desde que o aplicativo abriu.' : '';
  const fez = x.feita ? `Fez por último em ${hora(x.feita.hora)}: ${x.feita.texto}` : null;
  const tentou = x.ultima && !x.ultima.fez ? `Última tentativa, ${hora(x.ultima.hora)}: ${x.ultima.texto}` : null;
  return [fez, tentou].filter(Boolean).join(' ');
}
// o que a caixa de cada tipo de resposta escolhe

function linhaInfo(ic, rotulo, valor) {
  return linhaDeInformacao(ic, rotulo, valor);
}

function itemDaFila(i) {
  if (i.tipo === 'classificada') return itemResposta(i);
  if (i.tipo === 'retirada') {
    return linhaDeLista('convite', 'li', { 'data-acao': i.acao, 'data-retirada': '' }, foto(i.nome || pedacoDoPerfil(i.para), 72), h('div', { class: 'corpo' },
      tituloDaPessoa(i.nome, i.para),
      apoio('tipo', 'Retirada do convite'), apoio('campanha', i.campanha_nome),
      // fecho do passo 7: o porquê da retirada (o mesmo em toda retirada, o que a escolha de quem não aceita faz) vai para a
      // Ajuda desta tela
      naAjudaDoMotor('Retirada do convite', 'O prazo para aceitar o convite passou, e a campanha retira o convite, como manda a escolha do que fazer com quem não aceita.'),
      apoio('ok', i.aprovada ? 'Ok dado' : 'Espera o seu ok')));
  }
  const quem = i.origem === 'ia' ? (i.editada_por ? `Escrito pela IA, editado por ${i.editada_por === 'pessoa' ? 'você' : 'um agente'}` : 'Escrito pela IA') : 'Escrito por você';
  const tipo = i.tipo === 'convite' ? (i.texto ? 'Convite com nota' : 'Convite sem nota') : (TIPO_ACAO[i.tipo] || deTraco(i.tipo));
  const corpo = h('div', { class: 'corpo' },
    tituloDaPessoa(i.nome, i.para),
    apoio('tipo', tipo), apoio('campanha', i.campanha_nome), apoio('conta', i.conta ? `Conta ${i.conta}` : null), apoio('quem', i.tipo === 'visita' ? null : quem),
    i.texto && i.tipo !== 'visita' ? h('div', { class: 'nota', 'data-texto': '' }, i.texto) : null,
    i.anexo ? h('p', { class: 'sobre' }, `Anexo: ${i.anexo}`) : null,
    // junção 13, passo 1 (D96 (e)): em envio direto, a mensagem escrita ou mudada por comando diz por que espera o «ok»
    i.motivo_do_ok && !mutanteDaTela('M-T37') ? h('p', { class: 'sobre', 'data-por-comando': i.por_comando || '' }, i.motivo_do_ok) : null,
    apoio('ok', i.aprovada ? 'Ok dado' : (i.precisa_ok ? 'Espera o seu ok' : 'Sai sem ok')));
  return linhaDeLista('convite', 'li', { 'data-acao': i.acao }, foto(i.nome || pedacoDoPerfil(i.para), 72), corpo,
    i.texto && i.tipo !== 'visita' ? h('div', { class: 'acoes' }, botao('discreto', { 'data-editar-item': i.acao, onclick: (ev) => editarTexto(ev, i) }, 'Editar o texto')) : null);
}

// a resposta com tipo (D79): o tipo que a IA disse, a ação, o texto e o anexo, num «ok» só; o tipo se troca antes do «ok»
function itemResposta(i) {
  const tipo = caixaDeEscolha({ name: 'trocar-tipo', 'aria-label': `Tipo da resposta de ${i.nome}` }, ...Object.entries(TIPO_RESPOSTA).map(([v, t]) => h('option', { value: v }, t)));
  tipo.value = i.tipo_resposta || '';
  const data = campoTexto({ type: 'date', name: 'retomar-em', 'aria-label': 'Data para retomar' });
  data.value = i.retomar_em || '';
  const trocou = i.tipo_ia && i.tipo_resposta && i.tipo_ia !== i.tipo_resposta;
  const acao = ACAO_RESPOSTA[i.acao_resposta] || primeira(i.acao_resposta || 'passar para a pessoa');
  return linhaDeLista('convite', 'li', { 'data-acao': i.acao, 'data-resposta': '' }, foto(i.nome, 72), h('div', { class: 'corpo' },
    tituloDaPessoa(i.nome, i.para),
    h('p', { class: 'sobre' }, 'Resposta do tipo ', h('strong', { 'data-tipo': '' }, TIPO_RESPOSTA[i.tipo_resposta] || primeira(i.tipo_resposta))),
    apoio('campanha', i.campanha_nome), apoio('quem', i.origem === 'ia' ? 'Texto escrito pela IA' : null),
    h('p', { class: 'sobre', ...FRASE_DE_ESTADO }, trocou ? `A IA disse ${TIPO_RESPOSTA[i.tipo_ia] || i.tipo_ia}; você trocou para ${TIPO_RESPOSTA[i.tipo_resposta] || i.tipo_resposta}.` : 'Tipo dito pela IA ao ler a resposta.'),
    h('p', { class: 'sobre', 'data-acao-resposta': '', ...FRASE_DE_ESTADO }, `Com o ok: ${acao}${i.retomar_em ? `, em ${diaDe(i.retomar_em)}` : ''}.`),
    i.texto ? h('div', { class: 'nota', 'data-texto': '' }, i.texto) : h('p', { class: 'sobre', ...FRASE_DE_ESTADO }, 'Nenhum texto sai para a pessoa.'),
    i.anexo ? h('p', { class: 'sobre' }, `Anexo: ${i.anexo}`) : null,
    i.motivo_do_ok && !mutanteDaTela('M-T37') ? h('p', { class: 'sobre', 'data-por-comando': i.por_comando || '' }, i.motivo_do_ok) : null,
    h('div', { class: 'grade-2 bloco' },
      campo('trocar-tipo', h('label', { class: 'rotulo' }, 'Trocar o tipo'), tipo),
      campo('data-retomar', h('label', { class: 'rotulo' }, 'Data para retomar (só em adiamento)'), data)),
    h('div', { class: 'acoes bloco' }, botao('contorno-pequeno', { 'data-trocar': i.acao, onclick: () => ato(async () => {
      await pedir('resposta.trocar_tipo', { acao: i.acao, tipo: tipo.value, data: data.value });
    }, 'Tipo trocado. O texto foi refeito e precisa de um novo ok.') }, 'Trocar o tipo')),
    h('p', { class: 'sobre', ...FRASE_DE_ESTADO }, i.aprovada ? 'Ok dado' : 'Espera o seu ok')));
}

function editarTexto(ev, i) {
  const li = ev.target.closest('li');
  const area = areaDeTexto({});
  area.value = i.texto;
  li.replaceChildren(foto(i.nome, 72), h('div', { class: 'corpo' }, h('p', { class: 'frase' }, h('strong', {}, deQuemUsa(i.nome))), campo('editar-texto', area),
    h('div', { class: 'acoes bloco' },
      botao('contorno-pequeno', { 'data-guardar-texto': i.acao, onclick: () => ato(() => pedir('acao.editar', { acao: i.acao, texto: area.value }), 'Texto guardado. Ele precisa de um novo ok.') }, 'Guardar o texto'),
      botao('discreto-pequeno', { onclick: () => desenhar() }, 'Cancelar'))));
}

// ---------- Campanhas = minha rede, com a coluna de gerenciar ----------
const ESTADO_MEMBRO = { ativo: 'em andamento', concluido: 'todos os passos feitos', respondeu: 'respondeu', pausado: 'parado, esperando você', erro: 'parou por erro', fora: 'fora da campanha',
  'sem-aceite': 'saiu sem aceitar o convite', encerrado: 'encerrada', adiado: 'adiada, retoma depois', retomando: 'retomando a conversa' };
const nuncaAndou = (m) => m.estado === 'fora' && !m.etapa && !m.convite_em && !m.aceite_em && !m.respondeu_em && !m.saiu_em;
// a situação da pessoa na campanha, uma linha por coisa (ordem prospeccao-desenho-telas-nomes-e-textos@2, passo 10: o
// motivo do convite pulado, o passo em que está e o estado não se juntam por ponto no meio)
function situacaoMembro(m, total) {
  if (nuncaAndou(m)) return ['Fora da campanha, sem nenhum passo feito'];
  if (m.estado === 'fora') return ['Fora da campanha'];
  // junção 12, passo 2 (D94 (e)): quem já era conexão teve o convite pulado (o motor diz, `convite_pulado_em`); o pulo
  // desfeito, porque o LinkedIn disse que a pessoa não é conexão (`pulo_desfeito_em`); passo 3 (D128 (co)): o convite pulado
  // porque a pessoa já tinha respondido na conversa (`convite_pulado_resposta_em`)
  const desfeito = !m.convite_pulado_em && m.pulo_desfeito_em && !mutanteDaTela('M-T36') ? `Não era conexão: o convite pulado foi desfeito e o convite ${m.convite_em ? 'saiu' : 'volta a sair'}` : '';
  const porResposta = m.convite_pulado_resposta_em && !mutanteDaTela('M-T54') ? 'Já respondeu na conversa: o convite foi pulado' : '';
  const pulado = m.convite_pulado_em && !mutanteDaTela('M-T32') ? 'Já era conexão: o convite foi pulado' : (porResposta || desfeito);
  const com = (x) => (pulado ? [pulado, ...x] : x);
  if (m.estado === 'concluido') return com([`${total} de ${total} passos feitos`]);
  // junção 11, passo 2: quem recebeu o convite e ainda espera o aceite (o motor diz, `esperando_aceite`)
  if (m.esperando_aceite && !mutanteDaTela('M-T28')) return com(['Esperando o aceite do convite', `${Math.min(m.etapa, total)} de ${total} passos feitos`]);
  if (['sem-aceite', 'encerrado'].includes(m.estado)) return [primeira(ESTADO_MEMBRO[m.estado])];
  return com([`Passo ${Math.min(m.etapa + 1, total)} de ${total}`, primeira(ESTADO_MEMBRO[m.estado] || m.estado)]);
}

async function telaCampanhas() {
  const todas = await pedir('campanhas');
  // junção 9, passo 6: a arquivada sai da lista; «Mostrar as arquivadas» mostra só elas
  const arquivadas = todas.filter((c) => c.arquivada_em);
  const camps = est.verArquivadas ? arquivadas : todas.filter((c) => !c.arquivada_em || c.id === est.campanha);
  if (est.campanha === null && camps.length && !est.novaCampanha) est.campanha = camps[0].id;
  // passo 2: o estado igual em todas as campanhas da coluna (duas ou mais) aparece uma vez, no alto, e sai de cada item
  const estadoComum = camps.length > 1 && camps.every((c) => !!c.ligada === !!camps[0].ligada) ? (camps[0].ligada ? 'Todas ativadas' : 'Todas desativadas') : null;
  const esq = cartao({}, h('h2', { class: 'cartao-titulo' }, 'Gerenciar campanhas'),
    estadoComum ? h('p', { class: 'sobre bloco', 'data-dado-comum': 'estado', ...FRASE_DE_ESTADO }, estadoComum) : null,
    ...camps.map((c) => itemDaColuna({ 'data-campanha': c.id, 'aria-current': c.id === est.campanha && !est.novaCampanha ? 'true' : null,
      onclick: () => {
        // junção 12, passo 4 (terceiro acréscimo (aa); achado A-J11-4): tocar na campanha que já está aberta não descarta o que
        // foi digitado e não guardado; trocar de campanha continua descartando
        if (c.id === est.campanha && !est.novaCampanha && !mutanteDaTela('M-T35')) { const r = est.lerFormCampanha && est.lerFormCampanha(); if (r) est.rascunho = r; est.recado = null; desenhar(); return; }
        // junção 13, passo 5 (quinto acréscimo (ai); achado E41): trocar de campanha com o digitado não guardado pergunta antes
        antesDeSairDaCampanha().then((segue) => { if (!segue) return;
          est.campanha = c.id; est.novaCampanha = false; est.recado = null; est.rascunho = null; est.voltando = null; est.selecionados.clear(); desenhar(); }); } },
      naAjuda('lista-campanhas'), icone('people-two-outline-medium'), h('span', { class: 'rotulo-esq' }, deQuemUsa(c.nome)), estadoComum ? null : h('span', { class: 'conta-esq', 'data-estado-na-coluna': '' }, c.ligada ? PALAVRA_DO_INTERRUPTOR[1] : PALAVRA_DO_INTERRUPTOR[0]))),
    itemDaColuna({ id: 'nova-campanha', 'aria-current': est.novaCampanha ? 'true' : null, onclick: () => antesDeSairDaCampanha().then((segue) => { if (!segue) return; est.novaCampanha = true; est.campanha = null; est.recado = null; est.rascunho = null; desenhar(); }) },
      naAjuda('nova-campanha'), icone('plus-outline-small'), h('span', { class: 'rotulo-esq' }, 'Nova campanha')),
    arquivadas.length || est.verArquivadas ? itemDaColuna({ id: 'ver-arquivadas', onclick: () => (mutanteDaTela('M-T41') ? Promise.resolve(true) : antesDeSairDaCampanha()).then((segue) => { if (!segue) return; est.verArquivadas = !est.verArquivadas; est.campanha = null; est.rascunho = null; desenhar(); }) },
      naAjuda('lista-campanhas'), h('span', { class: 'rotulo-esq' }, est.verArquivadas ? 'Voltar às campanhas' : `Mostrar as arquivadas (${arquivadas.length})`)) : null);
  let dir;
  if (est.novaCampanha || !camps.length) {
    const [anexos, listas] = [await pedir('anexos'), await pedir('campanha.listas')];
    dir = [cartaoAutomatico(), formCampanha(null, anexos, listas)];
  }
  else {
    const c = camps.find((x) => x.id === est.campanha) || camps[0];
    dir = await detalheCampanha(c, camps);
  }
  return h('div', { class: 'pagina' }, h('div', { class: 'col-312' }, esq), h('div', { class: 'col-792 pilha-16' }, ...dir));
}

function camposBriefing(bf = {}) {
  const campos = [['objetivo', 'objetivo'], ['quem', 'quem'], ['tom', 'tom'], ['regras', 'regras-campanha']];
  const areas = {};
  const els = campos.map(([k, chave]) => {
    const a = areaDeTexto({ name: `briefing-${k}`, id: `briefing-${k}` });
    a.value = bf[k] || '';
    areas[k] = a;
    return campo(chave, h('label', { class: 'rotulo', for: `briefing-${k}` }, AJUDA[chave][0]), a);
  });
  return { els, ler: () => Object.fromEntries(Object.entries(areas).map(([k, a]) => [k, a.value])) };
}

// o botão «Criar campanha automaticamente» (D79): descrição, público e região; a IA propõe todos os campos
function cartaoAutomatico() {
  const ia = est.estado && est.estado.ia;
  const desc = areaDeTexto({ id: 'auto-descricao', placeholder: 'Ex.: apresentar o seu serviço a donos de pequenas empresas' });
  const pub = campoTexto({ id: 'auto-publico', placeholder: 'Ex.: sócios de empresas de 10 a 50 pessoas' });
  const reg = campoTexto({ id: 'auto-regiao', placeholder: 'Ex.: uma cidade, um estado ou o país' });
  desc.value = est.auto.descricao; pub.value = est.auto.publico; reg.value = est.auto.regiao;
  const guardar = () => { est.auto = { descricao: desc.value, publico: pub.value, regiao: reg.value }; };
  for (const x of [desc, pub, reg]) x.addEventListener('input', guardar);
  return cartao({ id: 'cartao-automatico' },
    h('div', { class: 'cabeca-lista linha-de-baixo' }, h('h2', {}, h('strong', {}, 'Criar campanha automaticamente')),
      null),
    h('div', { class: 'bloco' },
      campo('auto-descricao', h('label', { class: 'rotulo', for: 'auto-descricao' }, 'Descrição da campanha'), desc),
      campo('auto-publico', h('label', { class: 'rotulo', for: 'auto-publico' }, 'Público que você quer atingir'), pub),
      campo('auto-regiao', h('label', { class: 'rotulo', for: 'auto-regiao' }, 'Região das pessoas'), reg),
      ia ? (est.estado && est.estado.chaves && est.estado.chaves.acesso.ligado ? naAjuda('auto-pessoas')
        : h('span', { class: 'ajuda', id: 'auto-pessoas', ...FRASE_DE_ESTADO }, 'Com o acesso ao LinkedIn desligado, a busca de pessoas não roda: a campanha fica só com os campos.'))
        : h('p', { class: 'indisponivel', id: 'sem-ia', ...FRASE_DE_ESTADO }, h('strong', {}, 'A IA está desativada. '), 'Sem ela, a campanha se monta pelos campos.'),
      h('div', { class: 'acoes bloco' }, botao('contorno-pequeno', { id: 'criar-automatica', disabled: ia ? null : true, onclick: () => ato(async () => {
        guardar();
        const r = await pedir('campanha.automatica', est.auto);
        est.campanha = r.id; est.novaCampanha = false; est.abaCampanha = 'campanha'; est.auto = { descricao: '', publico: '', regiao: '' };
        est.recado = { texto: recadoAutomatica(r.pessoas_postas, r.ajustado) };
      }, null) }, 'Criar campanha automaticamente'))));
}

// o recado da campanha criada automaticamente: quantas pessoas a busca pôs, desmarcadas, ou por que não buscou; e, quando
// o sistema ajustou a proposta (passo de visita ou de convite com texto; junção 18), o que foi ajustado, pela frase do motor
function recadoAutomatica(pp, ajustado) {
  const base = `Campanha proposta pela IA e criada desligada.${ajustado ? ` ${limpar(ajustado)}` : ''}`;
  if (pp && pp.postas > 0) return `${base} A busca trouxe ${pp.postas} ${pp.postas === 1 ? 'pessoa, que está' : 'pessoas, que estão'} na campanha, ${pp.postas === 1 ? 'desmarcada' : 'todas desmarcadas'}: ninguém é contatado até você marcar.`;
  const m = String((pp && pp.motivo) || '');
  let porque;
  if (/nenhum acesso/.test(m)) porque = 'O acesso ao LinkedIn está desligado, então ninguém foi buscado e a campanha ficou só com os campos.';
  else if (/só os campos/.test(m)) porque = 'Ninguém foi buscado: a escolha do sistema é preencher só os campos.';
  else if (/sem público nem região/.test(m)) porque = 'Ninguém foi buscado: faltou dizer o público e a região.';
  else if (/ainda não busca/.test(m)) porque = 'Ninguém foi buscado: o acesso ao LinkedIn ligado ainda não faz a busca de pessoas. A campanha ficou só com os campos.';
  else if (m) porque = `Ninguém foi trazido: ${limpar(m)}.`;
  else porque = 'A busca não trouxe ninguém.';
  return `${base} ${porque}`;
}

const vazioCampanha = () => ({ nome: '', passos: [{ tipo: 'visitar', dias: 0 }, { tipo: 'convite', dias: 0 }], briefing: {}, acoes_por_tipo: {}, reuniao: {}, sem_aceite: {} });

// formulário de criar (c = null) ou editar a campanha: todos os campos da campanha, pela tela
// as partes do formulário da campanha (passo 10) e a troca, que só mostra e esconde (o digitado continua nos campos)
const PARTES_DA_CAMPANHA = [['briefing', 'Briefing'], ['passos', 'Passos'], ['respostas', 'Respostas'], ['sem-aceite', 'Sem aceite']];
function parteDaCampanha() { return PARTES_DA_CAMPANHA.some(([id]) => id === est.parteCampanha) ? est.parteCampanha : 'briefing'; }
function parte(id, ...filhos) { return h('div', { 'data-parte': id, hidden: parteDaCampanha() === id ? null : true }, ...filhos); }
function mostrarParte(id) {
  est.parteCampanha = id;
  for (const el of document.querySelectorAll('[data-parte]')) el.hidden = el.dataset.parte !== id;
  for (const el of document.querySelectorAll('[data-parte-aba]')) el.setAttribute('aria-selected', el.dataset.parteAba === id ? 'true' : 'false');
  requestAnimationFrame(() => caberOpcoes(document));
}
function formCampanha(c, anexos = [], listas = { tipos: Object.keys(TIPO_RESPOSTA), acoes: Object.keys(ACAO_RESPOSTA).slice(0, 6), formas: Object.keys(FORMA_REUNIAO), sem_aceite: [] }) {
  const chave = c ? c.id : 'nova';
  const base = est.rascunho && est.rascunho.chave === chave ? est.rascunho.dados : (c || vazioCampanha());
  const nome = campoTexto({ id: 'campanha-nome', name: 'campanha-nome', placeholder: 'Ex.: Diretores de compras, região Sul' });
  nome.value = base.nome || '';
  const opcoesAnexo = (atual) => [h('option', { value: '' }, 'Sem anexo'), ...anexos.map((a) => h('option', { value: a.nome }, `${a.nome} (${kb(a.tamanho)})`)),
    ...(atual && !anexos.some((a) => a.nome === atual) ? [h('option', { value: atual }, `${atual} (não está mais disponível)`)] : [])];
  const passos = [];
  const lista = h('div', { id: 'passos' });
  // D147 (ordem prospeccao-textos-padrao@1): as instruções com que nascem o passo de mensagem e o de acompanhamento, vindas do motor
  // (`campanha.listas`); só a sugestão no campo, que quem usa muda ou apaga, e o que ficar gravado é o que vale
  const iniciais = listas.instrucoes_iniciais || {};
  const instrucaoInicial = (t) => iniciais[t] || '';
  const ehInicial = (v) => v !== '' && (v === iniciais.mensagem || v === iniciais.acompanhamento);
  function linhaPasso(p) {
    const k = passos.length + 1;
    const tipo = caixaDeEscolha({ name: 'passo-tipo', 'aria-label': `Tipo do passo ${k}` }, ...Object.entries(TIPO_PASSO).map(([v, t]) => h('option', { value: v }, t)));
    tipo.value = p.tipo;
    const nota = areaDeTexto({ name: 'passo-nota', placeholder: 'Nota do convite (vazia: convite sem nota)' });
    nota.value = p.nota || '';
    const ia = caixaDeMarcar({ name: 'passo-nota-ia', id: `passo-ia-${k}` });
    ia.checked = !!p.nota_ia;
    const dias = campoTexto({ name: 'passo-dias', type: 'number', min: '0', 'aria-label': `Espera do passo ${k} em dias` });
    dias.value = String(p.dias || 0);
    const quemEscreve = caixaDeEscolha({ name: 'passo-escrita', 'aria-label': `Quem escreve o passo ${k}` },
      h('option', { value: 'instrucao' }, 'A IA escreve, seguindo uma instrução sua'), h('option', { value: 'texto' }, 'Texto fixo: sai como você digitou'));
    quemEscreve.value = p.texto ? 'texto' : 'instrucao';
    const conteudo = areaDeTexto({ name: 'passo-conteudo', 'aria-label': `Texto ou instrução do passo ${k}` });
    conteudo.value = p.texto || p.instrucao || '';
    const anexo = caixaDeEscolha({ name: 'passo-anexo', 'aria-label': `Anexo do passo ${k}` }, ...opcoesAnexo(p.anexo));
    anexo.value = p.anexo || '';
    const contaNota = contador(nota, limiteDaNota());
    const contaTexto = contador(conteudo, null);
    // subir o anexo dentro do próprio passo: o arquivo fica disponível na instalação e já escolhido neste passo
    const arquivoPasso = arquivoEscondido({ name: 'passo-arquivo', id: `passo-arquivo-${chave}-${k}`, 'aria-label': `Arquivo para o passo ${k}` });
    arquivoPasso.addEventListener('change', () => {
      const f = arquivoPasso.files[0];
      if (!f) return;
      const dados = ler();
      const i = passos.indexOf(obj);
      if (dados.passos[i]) dados.passos[i].anexo = f.name;
      // `posto`: este rascunho já traz o anexo novo escolhido no passo, que a página ainda não mostra; o gesto que vem a
      // seguir não o troca pelo formulário da página (junção 15, passo 1)
      est.rascunho = { chave, dados, posto: true };
      ato(async () => {
        const b64 = await new Promise((ok, falha) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = falha; r.readAsDataURL(f); });
        await pedir('anexo.enviar', { nome: f.name, tipo: f.type || 'application/octet-stream', base64: b64 });
      }, `Arquivo ${f.name} deixado disponível e escolhido no passo ${i + 1}.`);
    });
    const caixa = h('div', { class: 'passo', 'data-passo': k });
    const reDesenhar = () => {
      const t = tipo.value;
      const escrito = t === 'mensagem' || t === 'acompanhamento';
      conteudo.placeholder = quemEscreve.value === 'texto' ? 'O texto exato que a pessoa recebe' : 'Ex.: agradeça a conexão e ofereça o material, sem citar preço (vazio: a IA escreve pelo briefing)';
      const escolhido = anexos.find((a) => a.nome === anexo.value);
      caixa.replaceChildren(...[
        // junção 9, passo 6: o passo muda de ordem (subir, descer) e qualquer passo se tira, o primeiro também, enquanto
        // sobrar um; o formulário se refaz com o que já foi digitado (nada se perde)
        h('div', { class: 'passo-cabeca' }, h('p', { class: 'forte', 'data-nome-de-grupo': '' }, `Passo ${k}`), h('div', { class: 'acoes' },
          passos.indexOf(obj) > 0 ? botao('discreto-pequeno', { 'data-subir-passo': k, onclick: () => moverPasso(obj, -1) }, 'Subir') : null,
          passos.indexOf(obj) < passos.length - 1 ? botao('discreto-pequeno', { 'data-descer-passo': k, onclick: () => moverPasso(obj, 1) }, 'Descer') : null,
          passos.length > 1 ? botao('discreto-pequeno', { 'data-tirar-passo': k, onclick: () => moverPasso(obj, 0) }, icone('xmark-outline-small'), 'Tirar') : null)),
        h('div', { class: 'grade-2' },
          campo('passo-tipo', h('label', { class: 'rotulo' }, 'Tipo'), tipo),
          campo('passo-espera', h('label', { class: 'rotulo' }, k === 1 ? 'Espera antes (dias)' : (t === 'mensagem' ? 'Espera depois do aceite (dias)' : 'Dias depois do passo anterior')), dias)),
        t === 'convite' ? campo('passo-nota', h('label', { class: 'rotulo' }, 'Nota do convite'), nota, contaNota,
          h('div', { class: 'acoes' }, botaoMarca(nota))) : null,
        t === 'convite' ? campo('passo-nota-ia', h('label', { class: 'ajuda', for: `passo-ia-${k}` }, ia, ' A IA escreve a nota (o texto acima é ignorado)')) : null,
        escrito ? campo('passo-escrita', h('label', { class: 'rotulo' }, 'Quem escreve'), quemEscreve) : null,
        escrito ? campo(quemEscreve.value === 'texto' ? 'passo-texto' : 'passo-instrucao',
          h('label', { class: 'rotulo' }, quemEscreve.value === 'texto' ? 'Texto fixo' : 'Instrução para a IA'), conteudo,
          quemEscreve.value === 'texto' ? contaTexto : null,
          quemEscreve.value === 'texto' ? h('div', { class: 'acoes' }, botaoMarca(conteudo)) : null) : null,
        t === 'visitar' ? h('p', { class: 'ajuda', ...FRASE_DE_ESTADO }, 'Visita ao perfil: sem texto e sem ok.') : null,
        // junção 10, passo 5 (nota do gerente à P62; nota à D89 (u)): convidar ou escrever abre o perfil da pessoa, e ela
        // pode ver a visita
        (t === 'convite' || t === 'mensagem' || (t === 'acompanhamento' && !mutanteDaTela('M-T29'))) && !mutanteDaTela('M-T24') ? h('p', { class: 'ajuda', 'data-abre-perfil': t, 'data-frase-funcao': 'exigida pelo caso C20-20' }, ABRE_O_PERFIL[t]) : null,
        escrito ? campo('passo-anexo', h('label', { class: 'rotulo' }, 'Anexo deste passo'), anexo,
          h('span', { class: 'ajuda', 'data-anexo-escolhido': '', ...FRASE_DE_ESTADO }, escolhido ? `${escolhido.nome}, ${kb(escolhido.tamanho)}. Vai junto desta mensagem.` : 'Nenhum arquivo escolhido.'),
          h('div', { class: 'acoes bloco' }, h('label', { class: 'bt-fantasma p14', for: arquivoPasso.id }, icone('plus-outline-small'), 'Arquivo do passo'), arquivoPasso)) : null].filter(Boolean));
      requestAnimationFrame(() => ajustarTodas(caixa));
    };
    // trocado o tipo, o campo da instrução vazio ou ainda igual a uma das duas iniciais traz a inicial do tipo novo; o campo que a
    // pessoa mudou não é tocado (M-T63: o campo não troca; M-T64: o campo mudado também é trocado)
    tipo.addEventListener('change', () => {
      if (quemEscreve.value === 'instrucao' && !mutanteDaTela('M-T63') && (mutanteDaTela('M-T64') || conteudo.value.trim() === '' || ehInicial(conteudo.value))) conteudo.value = instrucaoInicial(tipo.value);
      reDesenhar();
    });
    // a instrução inicial não é texto fixo: passando para «Texto fixo» com o campo ainda igual a uma inicial, o campo esvazia, para ela
    // não sair como texto para a pessoa (M-T65: o campo fica com a instrução)
    quemEscreve.addEventListener('change', () => {
      if (quemEscreve.value === 'texto' && ehInicial(conteudo.value) && !mutanteDaTela('M-T65')) conteudo.value = '';
      reDesenhar();
    });
    anexo.addEventListener('change', reDesenhar);
    const obj = { tipo, nota, ia, dias, anexo, quemEscreve, conteudo, reDesenhar };
    passos.push(obj);
    reDesenhar();
    lista.append(caixa);
    // o passo de antes passa a poder descer, e o primeiro a poder sair
    for (const o of passos) if (o !== obj) o.reDesenhar();
  }
  function moverPasso(obj, d) {
    const dados = ler(); const i = passos.indexOf(obj);
    if (d === 0) dados.passos.splice(i, 1);
    else { const j = i + d; if (j < 0 || j >= dados.passos.length) return; [dados.passos[i], dados.passos[j]] = [dados.passos[j], dados.passos[i]]; }
    est.rascunho = { chave, dados };
    desenhar();
  }
  for (const p of (base.passos && base.passos.length ? base.passos : vazioCampanha().passos)) linhaPasso(p);
  // o passo novo segue o último: depois de visitar, o convite; depois do convite, a mensagem depois do aceite;
  // depois de uma mensagem, um acompanhamento, com a espera do último acompanhamento (ou 3 dias)
  function proximoPasso() {
    const ult = passos[passos.length - 1];
    const tipo = ult ? ult.tipo.value : 'visitar';
    const esperas = passos.filter((x) => x.tipo.value === 'acompanhamento').map((x) => Number(x.dias.value || 0));
    // D147: o passo de mensagem e o de acompanhamento nascem com a instrução inicial do seu tipo (M-T61: vazia; M-T62: a do outro tipo)
    const nasce = (t) => (mutanteDaTela('M-T61') ? '' : instrucaoInicial(mutanteDaTela('M-T62') ? (t === 'mensagem' ? 'acompanhamento' : 'mensagem') : t));
    if (tipo === 'visitar') return { tipo: 'convite', dias: 1 };
    if (tipo === 'convite') return { tipo: 'mensagem', dias: 1, instrucao: nasce('mensagem') };
    return { tipo: 'acompanhamento', dias: esperas.length ? esperas[esperas.length - 1] : 3, instrucao: nasce('acompanhamento') };
  }
  const bf = camposBriefing(base.briefing || {});

  // o que fazer com cada tipo de resposta (D79)
  const regras = {};
  const linhasTipo = listas.tipos.map((t) => {
    const atual = (base.acoes_por_tipo || {})[t] || {};
    const a = typeof atual === 'string' ? { acao: atual } : atual;
    // uma verdade só: o que a caixa mostra escolhido é o que fica guardado e conta como preenchido; o tipo ainda sem
    // escolha aparece como «Nenhuma escolha» (e, como no motor, passa a conversa para você)
    const acao = caixaDeEscolha({ name: 'acao-do-tipo', 'data-tipo': t, 'aria-label': `O que fazer com ${TIPO_RESPOSTA[t] || t}` },
      h('option', { value: '' }, 'Nenhuma escolha (passa para você)'),
      ...listas.acoes.filter((x) => x !== 'passar para a pessoa').map((x) => h('option', { value: x }, ACAO_RESPOSTA[x] || primeira(x))),
      h('option', { value: 'passar para a pessoa' }, 'Passar a conversa para você'));
    acao.value = a.acao || '';
    const anexoT = caixaDeEscolha({ name: 'anexo-do-tipo', 'aria-label': `Anexo para ${TIPO_RESPOSTA[t] || t}` }, ...opcoesAnexo(a.anexo));
    anexoT.value = a.anexo || '';
    const modelo = areaDeTexto({ name: 'modelo-do-tipo', placeholder: 'O texto do modelo que a IA adapta à resposta', 'aria-label': `Modelo para ${TIPO_RESPOSTA[t] || t}` });
    modelo.value = a.modelo || '';
    const extra = h('div', {});
    const mostrar = () => extra.replaceChildren(...[
      acao.value === 'mandar anexo' ? campo('anexo-mandar', h('label', { class: 'rotulo' }, 'Anexo a mandar'), anexoT) : null,
      acao.value === 'responder com modelo' ? campo('modelo', h('label', { class: 'rotulo' }, 'Modelo da resposta'), modelo) : null].filter(Boolean));
    const r = { acao, anexoT, modelo };
    acao.addEventListener('change', () => { mostrar(); requestAnimationFrame(() => ajustarTodas(extra)); });
    mostrar();
    regras[t] = r;
    return linhaDeAjuste('div', { 'data-linha-tipo': t, 'data-explica': 'tipos-resposta' }, h('div', { class: 'rotulo-cfg' }, h('p', {}, TIPO_RESPOSTA[t] || primeira(t)), acao, extra));
  });
  // vai ao motor exatamente o que as caixas mostram escolhido; «Nenhuma escolha» não vai
  const lerAcoes = () => Object.fromEntries(Object.entries(regras).filter(([, r]) => r.acao.value).map(([t, r]) => {
    const o = { acao: r.acao.value };
    if (r.acao.value === 'mandar anexo') o.anexo = r.anexoT.value;
    if (r.acao.value === 'responder com modelo') o.modelo = r.modelo.value;
    return [t, o];
  }));

  // como marcar a reunião (D78, três formas)
  const reu = base.reuniao || {};
  const forma = caixaDeEscolha({ id: 'reuniao-forma', 'aria-label': 'Como a pessoa marca' }, h('option', { value: '' }, 'Nenhuma forma escolhida'), ...listas.formas.map((f) => h('option', { value: f }, FORMA_REUNIAO[f] || primeira(f))));
  forma.value = reu.forma || '';
  const horarios = areaDeTexto({ id: 'reuniao-horarios', placeholder: 'Ex.: terças das 8h às 9h; quintas das 19h às 20h' });
  horarios.value = reu.horarios || '';
  const link = campoTexto({ id: 'reuniao-link', placeholder: 'Ex.: https://sua-agenda.com/conversa' });
  link.value = reu.link || '';
  const avisoLink = h('span', { class: 'ajuda', id: 'aviso-link', 'data-ajuda-de': 'reuniao-link' });
  const conferirLink = () => {
    const v = link.value.trim();
    avisoLink.className = v && !ehEndereco(v) ? 'ajuda erro' : 'ajuda';
    avisoLink.textContent = v && !ehEndereco(v) ? 'Isto não é um endereço (começa com https://). A pessoa receberia este texto como está.' : AJUDA['reuniao-link'][1];
  };
  link.addEventListener('input', conferirLink);
  conferirLink();
  const reuExtra = h('div', {});
  const mostrarReu = () => reuExtra.replaceChildren(...{
    horarios: [campo('reuniao-horarios', h('label', { class: 'rotulo', for: 'reuniao-horarios' }, 'Horários fixos'), horarios)],
    link: [h('div', { 'data-explica': 'reuniao-link' }, h('label', { class: 'rotulo', for: 'reuniao-link' }, 'Link a mandar'), link, avisoLink)],
    // passo 7: a frase de cada forma (o mesmo texto em todo estado, dizendo o que a forma faz) sai da tela: está na Ajuda
    // (reuniao-forma); a forma escolhida fica na caixa
  }[forma.value] || []);
  forma.addEventListener('change', () => { mostrarReu(); requestAnimationFrame(() => ajustarTodas(reuExtra)); });
  mostrarReu();

  // quem não aceita o convite (D78)
  const sa = base.sem_aceite || {};
  const disponivel = Object.fromEntries((listas.sem_aceite || []).map((x) => [x.escolha, x.disponivel]));
  const escolha = caixaDeEscolha({ id: 'sem-aceite-escolha', 'aria-label': 'O que fazer com quem não aceita o convite' }, h('option', { value: '' }, 'Nenhuma escolha'),
    ...Object.entries(SEM_ACEITE).map(([v, t]) => h('option', { value: v, disabled: disponivel[v] === false ? true : null }, disponivel[v] === false ? `${t} (ainda não disponível)` : t)));
  escolha.value = sa.escolha || '';
  const diasSa = campoTexto({ id: 'sem-aceite-dias', type: 'number', min: '1', 'aria-label': 'Depois de quantos dias' });
  diasSa.value = String(sa.dias || 21);
  // junção 11, passo 6 (C20-19): o que fazer com o convite que some, nesta campanha (vazio: a escolha de Regras)
  const sumido = caixaDeEscolha({ id: 'convite-sumido-campanha', 'aria-label': 'O que fazer com o convite que some sem a pessoa virar conexão, nesta campanha' },
    h('option', { value: '' }, 'Como nas escolhas do sistema'), ...Object.entries(SUMIDO).map(([v, t]) => h('option', { value: v }, t)));
  sumido.value = base.convite_sumido || '';

  const ler = () => {
    const passosLidos = passos.map((p) => {
      const t = p.tipo.value;
      const escrito = t === 'mensagem' || t === 'acompanhamento';
      const x = { tipo: t, dias: Number(p.dias.value || 0) };
      if (t === 'convite') { x.nota = p.nota.value; x.nota_ia = p.ia.checked; }
      if (escrito && p.conteudo.value.trim() && !(mutanteDaTela('M-T66') && ehInicial(p.conteudo.value))) x[p.quemEscreve.value] = p.conteudo.value; // M-T66: a instrução igual à inicial não é guardada
      if (escrito && p.anexo.value) x.anexo = p.anexo.value;
      return x;
    });
    const r = forma.value ? { forma: forma.value, ...(forma.value === 'horarios' ? { horarios: horarios.value } : {}), ...(forma.value === 'link' ? { link: link.value } : {}) } : {};
    return { nome: nome.value, passos: passosLidos, briefing: bf.ler(), acoes_por_tipo: lerAcoes(), reuniao: r,
      sem_aceite: escolha.value ? { escolha: escolha.value, dias: Number(diasSa.value || 0) } : {}, convite_sumido: sumido.value };
  };
  // junção 12, passo 4: o que está digitado neste formulário, para tocar de novo na campanha aberta não descartar
  est.lerFormCampanha = () => (nome.isConnected ? { chave, dados: ler() } : null);
  // junção 13, passo 5 (quinto acréscimo (ai)): o formulário como a campanha guardada o deixa (quando ele vem dela, e não de
  // um rascunho) e o guardar, para a pergunta de antes de trocar ou sair
  if (!(est.rascunho && est.rascunho.chave === chave)) est.formBase = { chave, json: JSON.stringify(ler()) };
  else if (!est.formBase || est.formBase.chave !== chave) est.formBase = null;
  est.guardarFormCampanha = async () => {
    const d = ler();
    est.rascunho = { chave, dados: d };
    if (c) await pedir('campanha.editar', { id: c.id, ...d });
    else await pedir('campanha.criar', { nome: d.nome, passos: d.passos, ...d.briefing, acoes_por_tipo: d.acoes_por_tipo, reuniao: d.reuniao, sem_aceite: d.sem_aceite });
    est.rascunho = null; est.formBase = null;
  };
  const arquivo = arquivoEscondido({ id: 'anexo-arquivo' });
  arquivo.addEventListener('change', () => {
    // o que já foi digitado fica guardado enquanto o arquivo sobe
    est.rascunho = { chave, dados: ler() };
    ato(async () => {
      const f = arquivo.files[0];
      if (!f) return;
      const b64 = await new Promise((ok, falha) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = falha; r.readAsDataURL(f); });
      await pedir('anexo.enviar', { nome: f.name, tipo: f.type || 'application/octet-stream', base64: b64 });
    }, 'Arquivo deixado disponível como anexo.');
  });
  return cartao({ id: 'form-campanha' },
    // ordem prospeccao-desenho-lugar-de-cada-coisa@1, passo 2: o título tem a linha dele; a contagem de campos preenchidos
    // e a lista do que falta ficam cada uma na sua linha, logo abaixo (antes, as três na mesma linha, com o título em duas
    // linhas e a contagem em três na janela de 1024). A referência medida não tem contagem de progresso: o lugar é escolha
    // do executor, dita na entrega (o título sozinho na linha dele, como em 17 de 17 títulos de cartão medidos)
    h('div', { class: 'cabeca-lista linha-de-baixo' }, h('div', {}, h('h2', {}, h('strong', {}, c ? 'Editar a campanha' : 'Nova campanha')),
      c ? h('p', { class: 'sobre', id: 'campos-preenchidos', ...FRASE_DE_ESTADO }, `${c.campos_preenchidos} de ${c.campos_total} campos preenchidos.`) : null,
      c && (c.campos_vazios || []).length ? h('p', { class: 'sobre', id: 'campos-que-faltam', ...FRASE_DE_ESTADO }, `Falta preencher: ${c.campos_vazios.map((k) => CAMPO_DA_CAMPANHA[k] || deTraco(k)).join(', ')}.`) : null)),
    // ordem prospeccao-desenho-telas-nomes-e-textos@2, passo 10: o formulário em partes com nome (as abas da referência), em
    // vez de uma coluna só de milhares de pixels; cada campo guarda o mesmo de antes, e o ato principal (Guardar ou Criar)
    // fica à vista em toda parte; trocar de parte só mostra e esconde, sem perder o digitado
    h('div', { class: 'abas abas-do-formulario', role: 'tablist' }, ...PARTES_DA_CAMPANHA.map(([id, nomeP]) => aba({ 'data-parte-aba': id, 'aria-selected': parteDaCampanha() === id ? 'true' : 'false', onclick: () => mostrarParte(id) }, nomeP)), naAjuda('partes-campanha')),
    parte('briefing', h('div', { class: 'bloco' }, campo('nome', h('label', { class: 'rotulo', for: 'campanha-nome' }, 'Nome'), nome)),
      // passo 4: sem o nome do grupo Briefing, que a aba Briefing já diz
      h('div', { class: 'bloco linha-de-cima' }, ...bf.els)),
    parte('passos', h('div', { class: 'bloco' }, lista,
      h('div', { class: 'acoes bloco' }, botao('discreto-pequeno', { id: 'acrescentar-passo', onclick: () => linhaPasso(proximoPasso()) }, icone('plus-outline-small'), 'Acrescentar passo'))),
    h('div', { class: 'bloco linha-de-cima', 'data-explica': 'anexos' }, h('p', { class: 'forte', 'data-nome-de-grupo': '' }, 'Anexos disponíveis'), naAjuda('anexos'),
      h('ul', { id: 'lista-anexos' }, ...(anexos.length ? anexos.map((a) => h('li', { class: 'item-esq', 'data-anexo': a.nome }, h('div', {}, h('p', { class: 'ajuda' }, a.nome), h('p', { class: 'ajuda' }, kb(a.tamanho))),
        // junção 9, passo 7: tirar o arquivo da lista, com o aviso de cada passo ou resposta que ainda o usa
        botao('discreto-pequeno', { 'data-tirar-anexo': a.nome, onclick: async () => {
          let uso = []; try { uso = await pedir('anexo.uso', { nome: a.nome }); } catch { /* sem a lista, o modal diz só o básico */ }
          confirmarEFazer({ titulo: 'Tirar o arquivo da lista', ato: 'Tirar',
            texto: [`${a.nome} sai da lista de arquivos disponíveis em todas as campanhas.`,
              uso.length ? `Ainda usam este arquivo: ${uso.join('; ')}. Esses envios não saem até você escolher outro arquivo ou nenhum.` : 'Nenhum passo nem resposta usa este arquivo agora.'] },
          () => pedir('anexo.tirar', { nome: a.nome }), `Arquivo ${a.nome} tirado da lista.`);
        } }, 'Tirar'))) : [h('li', { class: 'ajuda' }, 'Nenhum arquivo disponível ainda.')])),
      h('div', { class: 'acoes bloco' }, h('label', { class: 'bt-fantasma p14', for: 'anexo-arquivo' }, icone('plus-outline-small'), 'Deixar um arquivo disponível'), arquivo))),
    parte('respostas', h('div', { class: 'bloco', id: 'tipos-de-resposta' }, h('p', { class: 'forte', 'data-nome-de-grupo': '' }, 'O que fazer com cada tipo de resposta'),
      naAjuda('tipos-resposta'),
      ...linhasTipo),
    h('div', { class: 'bloco linha-de-cima' }, campo('reuniao-forma', h('p', { class: 'forte', 'data-nome-de-grupo': '' }, 'Como a pessoa marca'), forma), reuExtra)),
    parte('sem-aceite', h('div', { class: 'bloco' }, h('p', { class: 'forte', 'data-nome-de-grupo': '' }, 'Quem não aceita o convite'),
      h('div', { class: 'grade-2' }, campo('sem-aceite', h('label', { class: 'rotulo', for: 'sem-aceite-escolha' }, 'O que fazer'), escolha),
        campo('sem-aceite-dias', h('label', { class: 'rotulo', for: 'sem-aceite-dias' }, 'Dias depois do convite'), diasSa)),
      disponivel['mensagem-paga'] === false ? indisponivel('mensagem paga') : null),
    mutanteDaTela('M-T30') ? null : h('div', { class: 'bloco linha-de-cima' }, campo('convite-sumido-campanha', h('label', { class: 'rotulo', for: 'convite-sumido-campanha' }, 'Convite que some'), sumido))),
    h('div', { class: 'cabeca-lista linha-de-cima' }, h('span', {}),
      botao('principal', { id: c ? 'guardar-campanha' : 'criar-campanha', onclick: () => ato(async () => {
        const d = ler();
        // o que foi digitado fica guardado até o motor aceitar: se ele recusar, o formulário volta com tudo
        est.rascunho = { chave, dados: d };
        if (c) { await pedir('campanha.editar', { id: c.id, ...d }); est.rascunho = null; return; }
        const r = await pedir('campanha.criar', { nome: d.nome, passos: d.passos, ...d.briefing, acoes_por_tipo: d.acoes_por_tipo, reuniao: d.reuniao, sem_aceite: d.sem_aceite });
        est.rascunho = null; est.campanha = r.id; est.novaCampanha = false; est.abaCampanha = 'campanha';
      }, c ? 'Campanha guardada.' : 'Campanha criada, desligada.') }, c ? 'Guardar' : 'Criar campanha')));
}

// junção 12, passo 3 (terceiro acréscimo (z)): embaixo do campo vazio do compromisso, o texto que vai valer e de onde ele vem
function valeVazio(id, escrito, de, vale) {
  if (mutanteDaTela('M-T33') || String(escrito || '').trim()) return null;
  const origem = de === 'instalacao' ? 'o compromisso geral' : 'o modelo de partida';
  return h('p', { class: 'ajuda', 'data-vale-de': id, ...FRASE_DE_ESTADO }, `Vazio, vale ${origem}: ${vale || ''}.`);
}

// a agenda desta campanha: a regra que vale para ela (a própria, ou a geral com o jeito de voltar a ela), o
// compromisso que ela cria (título, texto e duração, partindo do modelo do motor) e os horários que ela proporia
async function cartaoAgendaDaCampanha(c) {
  const r = await pedir('campanha.agenda', { id: c.id });
  const g = r.regra || {};
  const ed = editorDaRegra('regra-camp', g, r.dias_da_semana || []);
  const k = r.compromisso || {};
  // junção 12, passo 3 (terceiro acréscimo (z); achado E38): o campo mostra só o que é desta campanha; vazio, mostra (na
  // dica e embaixo dele) o texto que vai valer: o de Regras › Agenda ou o modelo de partida
  const pr = k.proprio || { titulo: k.modelo ? '' : (k.titulo || ''), texto: k.modelo ? '' : (k.texto || '') };
  const deK = k.de || {};
  const titulo = campoTexto({ id: 'compromisso-titulo', autocomplete: 'off', 'aria-label': 'Título do compromisso' }); titulo.value = mutanteDaTela('M-T34') ? (k.titulo || '') : (pr.titulo || '');
  const texto = areaDeTexto({ id: 'compromisso-texto', 'aria-label': 'Texto do compromisso' }); texto.value = mutanteDaTela('M-T34') ? (k.texto || '') : (pr.texto || '');
  if (!mutanteDaTela('M-T33')) { titulo.placeholder = mostrar(k.titulo || ''); texto.placeholder = mostrar(k.texto || ''); }
  const dur = campoTexto({ id: 'compromisso-duracao', inputmode: 'numeric', autocomplete: 'off', 'aria-label': 'Duração do compromisso em minutos' }); dur.value = k.duracao_minutos ? String(k.duracao_minutos) : '';
  return cartao({ id: 'agenda-da-campanha' },
    h('div', { class: 'cabeca-lista linha-de-baixo' }, h('h2', {}, h('strong', {}, 'Agenda desta campanha')),
      h('p', { class: 'sobre' }, '')),
    h('div', { class: 'bloco' }, h('p', { class: 'forte', 'data-nome-de-grupo': '' }, 'Horários que esta campanha propõe'),
      h('div', { 'data-explica': 'regra-campanha' }, naAjuda('regra-campanha'),
        h('p', { class: 'sobre bloco', id: 'regra-campanha-hoje', ...FRASE_DE_ESTADO }, g.da_campanha ? 'Hoje: esta campanha tem uma regra própria.' : 'Hoje: esta campanha segue a regra geral.')),
      ...ed.els,
      h('div', { class: 'acoes bloco' },
        botao('contorno-pequeno', { id: 'guardar-regra-campanha', onclick: () => ato(() => pedir('campanha.regra', { id: c.id, ...ed.ler() }), 'Regra só desta campanha guardada.') }, 'Guardar a regra desta campanha'),
        g.da_campanha ? botao('discreto-pequeno', { id: 'voltar-regra-geral', onclick: () => ato(() => pedir('campanha.regra', { id: c.id, geral: true }), 'A campanha voltou à regra geral dos horários.') }, 'Voltar à regra geral') : null),
      g.da_campanha ? naAjuda('regra-voltar') : null),
    h('div', { class: 'bloco linha-de-cima', 'data-explica': 'campanha-livres' }, h('p', { class: 'forte', 'data-nome-de-grupo': '' }, 'Horários que esta campanha proporia agora'), naAjuda('campanha-livres'),
      listaDeLivres(r, 'livres-campanha', 'data-livre-campanha')),
    h('div', { class: 'bloco linha-de-cima' }, h('p', { class: 'forte', 'data-nome-de-grupo': '' }, 'O compromisso que esta campanha cria'),
      h('p', { class: 'sobre', id: 'compromisso-hoje', ...FRASE_DE_ESTADO }, k.modelo ? `Hoje: o modelo de partida (${r.modelo_titulo}).` : (deK.titulo === 'campanha' || deK.texto === 'campanha' ? 'Hoje: o compromisso que você escreveu para esta campanha.' : 'Hoje: o compromisso geral.')),
      h('div', { class: 'bloco' }, campo('compromisso-titulo', h('label', { class: 'rotulo', for: 'compromisso-titulo' }, 'Título do compromisso'), titulo), valeVazio('compromisso-titulo', pr.titulo, deK.titulo, k.titulo)),
      h('div', { class: 'bloco' }, campo('compromisso-texto', h('label', { class: 'rotulo', for: 'compromisso-texto' }, 'Texto do compromisso'), texto), valeVazio('compromisso-texto', pr.texto, deK.texto, k.texto)),
      h('div', { class: 'bloco' }, campo('compromisso-duracao', h('label', { class: 'rotulo', for: 'compromisso-duracao' }, 'Duração do compromisso (minutos)'), dur)),
      h('div', { class: 'acoes bloco' }, botao('principal', { id: 'guardar-compromisso', onclick: () => ato(() => pedir('campanha.compromisso', { id: c.id, titulo: titulo.value, texto: texto.value, duracao_minutos: dur.value }), 'Compromisso desta campanha guardado.') }, 'Guardar o compromisso'))));
}

async function detalheCampanha(c, camps) {
  const [membros, anexos, listas, perguntas] = [await pedir('campanha.membros', { id: c.id }), await pedir('anexos'), await pedir('campanha.listas'), await pedir('perguntas')];
  const n = c.numeros;
  const motivo = !c.ligada ? motivoSimples(c.motivo_para_nao_ligar) : null;
  // ordem prospeccao-desenho-lugar-de-cada-coisa@1, passo 4: a contagem de pessoas fica uma vez, no alto da lista (como a
  // referência põe a contagem de uma lista: no alto do cartão dela, nunca na aba); a aba de cima não repete a palavra da aba
  // de baixo (Briefing)
  const abas = [['pessoas', 'Pessoas'], ['campanha', 'Montagem'], ['numeros', 'Números']];
  // ordem prospeccao-desenho-telas-nomes-e-textos@2, passo 6: o título e os dados de um lado, os atos do outro (como a
  // seção com itens medida); cada estado de ligar e desligar fica na sua linha, com o nome da coisa no rótulo
  const interruptorDireto =
interruptor({ ligado: c.modo === 'direto', rotulo: 'Envio direto',
          attrs: { id: c.modo === 'direto' ? 'desligar-direto' : 'ligar-direto', 'data-dois-estados': 'campanha.envio_direto' },
          aoMudar: c.modo === 'direto' ? () => ato(() => pedir('campanha.envio_direto', { id: c.id, ligado: false }), 'Envio direto desligado: tudo volta a pedir o seu ok.')
          : async () => { const mud = await pedir('campanha.mudado_por_comando', { id: c.id }).catch(() => null); return confirmarEFazer({ titulo: 'Ligar o envio direto', ato: 'Ligar o envio direto',
            texto: [`Com o envio direto, os passos da campanha ${c.nome} saem sem esperar o seu ok. Toda resposta ainda espera você confirmar o tipo.`, ...mudadoPorComando(mud), 'Você pode desligar a qualquer momento, nesta mesma página.'] },
            () => pedir('campanha.envio_direto', { id: c.id, ligado: true }), 'Envio direto ligado nesta campanha.'); } });
  const interruptorCampanha =
interruptor({ ligado: c.ligada, rotulo: 'Campanha', attrsPalavra: { id: 'estado-campanha' },
          attrs: { id: c.ligada ? 'desligar-campanha' : 'ligar-campanha', 'data-falta': !c.ligada && motivo ? 'sim' : null, 'data-dois-estados': 'campanha.ligar' },
          aoMudar: () => (c.ligada ? ato(() => pedir('campanha.ligar', { id: c.id, ligada: false }), 'Campanha desligada.')
          : motivo ? ato(() => { throw new Error(motivo); }) : confirmarEFazer({ titulo: 'Ligar a campanha', ato: 'Ligar',
            texto: [c.membros ? `A campanha ${c.nome} entra na fila do dia com ${c.membros === 1 ? 'a pessoa' : `as ${c.membros} pessoas`} dela.` : `A campanha ${c.nome} ainda não tem pessoas: ela liga, e a fila do dia só ganha itens quando você puser pessoas nela.`,
              c.modo === 'direto' ? 'O envio direto está ligado: os passos saem sem o seu ok.' : 'Visitas ao perfil saem sem ok; convites e mensagens esperam o seu ok na Fila do dia.'] },
            () => pedir('campanha.ligar', { id: c.id, ligada: true }), 'Campanha ligada.')) });
  const atosDaCampanha = [
        botao('discreto-pequeno', { id: 'duplicar-campanha', onclick: () => (mutanteDaTela('M-T41') ? Promise.resolve(true) : antesDeSairDaCampanha()).then((segue) => { if (!segue) return; est.rascunho = null;
          // junção 15, passo 1: duplicar abre a cópia, então pergunta antes pelo digitado não guardado (como trocar de campanha)
          ato(async () => { const r = await pedir('campanha.duplicar', { id: c.id }); est.campanha = r.id; est.abaCampanha = 'campanha'; est.verArquivadas = false; const n = (await pedir('campanhas')).find((x) => x.id === r.id); return n ? n.nome : `${c.nome} (cópia)`; }, (nome) => `Campanha duplicada, desligada: ${nome}, sem as pessoas. Revise e mude o nome.`); }) }, 'Duplicar'),
        c.arquivada_em
          ? botao('discreto-pequeno', { id: 'desarquivar-campanha', onclick: () => ato(() => pedir('campanha.arquivar', { id: c.id, arquivar: false }), 'Campanha tirada do arquivo, desligada.') }, 'Tirar do arquivo')
          : c.ja_agiu
            ? botao('discreto-pequeno', { id: 'arquivar-campanha', onclick: () => confirmarEFazer({ titulo: 'Arquivar a campanha', ato: 'Arquivar',
              texto: [`A campanha ${c.nome} desliga e sai da lista; nada mais sai por ela.`, 'Os números, as conversas e o registro continuam. Você pode tirá-la do arquivo depois.'] },
            () => pedir('campanha.arquivar', { id: c.id, arquivar: true }), 'Campanha arquivada.') }, 'Arquivar')
            : botao('discreto-pequeno', { id: 'apagar-campanha', onclick: () => confirmarEFazer({ titulo: 'Apagar a campanha', ato: 'Apagar',
              texto: [`A campanha ${c.nome} nunca agiu: ela sai, com os passos, o briefing e a lista de pessoas dela (os contatos continuam em Contatos).`, 'O registro de acontecimentos continua como está.'] },
            () => pedir('campanha.apagar', { id: c.id }).then(() => { est.campanha = null; }), 'Campanha apagada.') }, 'Apagar')];
  const topo = cartao({},
    h('div', { class: 'cabeca-lista' },
      h('div', {}, h('h2', { id: 'nome-campanha' }, h('strong', {}, deQuemUsa(c.nome))),
        motivo ? h('p', { class: 'sobre', id: 'motivo-nao-liga' }, motivo) : null),
      h('div', { class: 'acoes' }, ...atosDaCampanha)),
    linhaDeAjuste('div', { 'data-linha-campanha': 'ligada' }, h('div', { class: 'rotulo-cfg' }, h('p', {}, 'Campanha'), naAjuda('ligar-campanha')), interruptorCampanha),
    linhaDeAjuste('div', { 'data-linha-campanha': 'envio-direto' }, h('div', { class: 'rotulo-cfg' }, h('p', {}, 'Envio direto'), naAjuda('envio-direto')), interruptorDireto),
    h('div', { class: 'abas', role: 'tablist' }, naAjuda('abas-campanha'), ...abas.map(([id, nome]) => aba({ 'data-aba': id, 'aria-selected': est.abaCampanha === id ? 'true' : 'false', onclick: () => mudar({ abaCampanha: id }) }, nome))));
  if (est.abaCampanha === 'campanha') return [topo, formCampanha(c, anexos, listas), parte('respostas', await cartaoAgendaDaCampanha(c))];
  if (est.abaCampanha === 'numeros') {
    return [topo, cartao({}, h('div', { class: 'cabeca-lista' }, h('h2', {}, 'Números da campanha')),
      h('div', { class: 'numeros', id: 'numeros' }, ...[['Enviados', n.enviados], ['Aceitos', n.aceitos], ['Respostas', n.respostas], ['Cumpriram o objetivo', n.cumpriram || 0], ['Saíram sem aceitar', n.sem_aceite || 0]]
        .map(([r, v]) => h('div', {}, h('p', { class: 'numero' }, v), h('p', { class: 'sobre', 'data-nome-de-grupo': '' }, r)))))];
  }
  const p38 = (perguntas.find((x) => x.pergunta === 'P38') || {}).em_vigor;
  return [topo, listaDePessoas(c, membros, camps, p38)];
}

// a lista de pessoas da campanha como resultados de busca de pessoas (busca-pessoas), com caixa de seleção
function listaDePessoas(c, membros, camps, p38) {
  const sel = est.selecionados;
  for (const id of [...sel]) if (!membros.some((m) => m.contato === id)) sel.delete(id);
  const todos = caixaDeMarcar({ id: 'selecionar-todos', 'aria-label': 'Selecionar todos' });
  todos.checked = membros.length > 0 && membros.every((m) => sel.has(m.contato));
  todos.addEventListener('change', () => { if (todos.checked) membros.forEach((m) => sel.add(m.contato)); else sel.clear(); desenhar(); });
  const escolhidos = membros.filter((m) => sel.has(m.contato));
  const marcar = (ids, dentro, recado, escolha) => ato(() => pedir('campanha.marcar', { id: c.id, contatos: ids, dentro, escolha }).then(() => { sel.clear(); }), recado);
  // pôr de volta pede a escolha retomar ou encerrar (a decisão em vigor da P38: a pessoa escolhe)
  const porDeVolta = async (ids) => {
    const nomes = membros.filter((m) => ids.includes(m.contato)).map((m) => m.nome || legivel(m.chave));
    const quem = nomes.length > 3 ? `${nomes.slice(0, 3).join(', ')} e mais ${nomes.length - 3}` : nomes.join(', ');
    if (p38 === 'retomar') {
      return confirmarEFazer({ titulo: 'Pôr de volta na campanha', ato: 'Pôr de volta', texto: [`Pôr de volta: ${quem}.`, 'Cada pessoa segue os passos de onde parou, com as esperas contando de agora.'] },
        () => pedir('campanha.marcar', { id: c.id, contatos: ids, dentro: true, escolha: 'retomar' }).then(() => sel.clear()), 'Posta de volta na campanha, de onde parou.');
    }
    const escolha = caixaDeEscolha({ id: 'modal-escolha', 'aria-label': 'Como a pessoa volta' },
      h('option', { value: 'retomar' }, 'Retomar de onde parou'), h('option', { value: 'encerrar' }, 'Encerrar, sem mais passos'));
    const extra = { el: h('div', { class: 'modal-escolha', 'data-explica': 'modal-escolha' }, h('label', { class: 'rotulo', for: 'modal-escolha' }, 'Como a pessoa volta'), escolha, naAjuda('modal-escolha')), valor: () => escolha.value };
    const v = await confirmar({ titulo: 'Pôr de volta na campanha', ato: 'Pôr de volta', extra,
      texto: [`Pôr de volta: ${quem}.`, 'Retomar segue os passos de onde a pessoa parou, com as esperas contando de agora. Encerrar deixa a pessoa marcada na lista, sem mais passos.'] });
    if (v === null) { desenhar(); return; }
    await ato(() => pedir('campanha.marcar', { id: c.id, contatos: ids, dentro: true, escolha: v }).then(() => sel.clear()),
      v === 'retomar' ? 'Posta de volta na campanha, de onde parou.' : 'Posta de volta na lista, sem mais passos.');
  };
  const colar = areaDeTexto({ id: 'colar-na-campanha', placeholder: 'Cole endereços de perfil, um por linha (do LinkedIn ou do Sales Navigator)' });
  const resultado = est.resultadoImport && est.resultadoImport.campanha === c.id ? est.resultadoImport : null;
  return cartao({ 'data-explica': 'selecionar' },
    // passo 4: a contagem da lista, uma vez, no alto do cartão dela (como Contatos e a lista de conexões medida); conta as
    // linhas da lista, cada uma com a situação dela
    h('h1', { class: 'cartao-titulo-18', 'data-pessoas-da-campanha': '' }, `${membros.length} ${membros.length === 1 ? 'pessoa' : 'pessoas'}`),
    // ordem prospeccao-desenho-telas-nomes-e-textos@2, passo 10: um jeito só de tirar e de pôr pessoa, o da lista com seleção
    // da referência (lista-de-pessoas e lista-com-selecao): a caixa de cada linha marca a pessoa, selecionar todos marca
    // todas, e os atos acima da lista agem sobre as marcadas. Ordem prospeccao-desenho-cortes-e-funcao@1, passo 5: os atos
    // só aparecem com linha marcada, e só os que valem para as marcadas (Tirar da campanha para quem está nela, Pôr de
    // volta para quem saiu, os dois quando a marcação é mista); sem linha marcada, nada deles ocupa lugar
    h('div', { class: 'barra-de-selecao linha-de-baixo' },
      h('label', { class: 'caixa-sel selecionar-todos', for: 'selecionar-todos' }, todos, h('span', {}, 'Selecionar todos')),
      // ordem prospeccao-desenho-lugar-de-cada-coisa@1, passo 8: a barra segue a medida da referência (a lista de pessoas com
      // seleção do Sales Navigator, nos dois estados): ela fica à vista com os dois atos, apagados sem linha marcada (2 de 2
      // na medida) e acesos só os que valem para as marcadas (1 de 2 apagado com uma linha marcada); na marcação mista, que
      // a referência não mostra, os dois acesos (escolha do executor). Os atos chamam as mesmas funções, com a mesma
      // confirmação. A forma de cada ato é a do botão de contorno pequeno, a dos atos da barra medida (contorno e texto de
      // ação, 32 px; sem poder mexer, texto apagado de 30%, o mesmo papel do botão de contorno desligado)
      h('div', { class: 'acoes', 'data-atos-da-selecao': '' },
        botao('contorno-pequeno', { id: 'tirar-selecionados', disabled: escolhidos.some((m) => m.dentro) ? null : true, onclick: () => marcar(escolhidos.filter((m) => m.dentro).map((m) => m.contato), false, 'Tiradas da campanha. O histórico de cada uma fica guardado.') }, 'Tirar da campanha'),
        botao('contorno-pequeno', { id: 'por-de-volta', disabled: escolhidos.some((m) => !m.dentro) ? null : true, onclick: () => porDeVolta(escolhidos.filter((m) => !m.dentro).map((m) => m.contato)) }, 'Pôr de volta'))),
    ...listaSemODitoNaTela(h('ul', { id: 'membros', ...FRASE_DE_ESTADO }, ...(membros.length ? membros.map((m) => {
      const nomeM = m.nome || legivel(m.chave);
      const caixa = caixaDeMarcar({ 'data-selecionar': m.contato, 'aria-label': `Selecionar ${nomeM}` });
      caixa.checked = sel.has(m.contato);
      caixa.addEventListener('change', () => { if (caixa.checked) sel.add(m.contato); else sel.delete(m.contato); desenhar(); });
      return h('li', { class: `linha-pessoa${m.dentro ? '' : ' fora'}`, 'data-membro': m.contato },
        h('label', { class: 'caixa-sel' }, caixa),
        foto(m.nome || pedacoDoPerfil(m.chave), 48),
        h('div', { class: 'corpo' },
          h('p', { 'data-sem-nome': m.nome ? null : '' }, h('span', { class: 'nome-link' }, m.nome || pedacoDoPerfil(m.chave))),
          m.cargo ? h('p', { 'data-cargo': '' }, m.cargo) : null,
          // a empresa e o local, cada um na sua linha (natureza diferente); a situação e cada acontecimento, uma linha cada
          m.empresa ? h('p', { class: 'cinza', 'data-empresa-local': '' }, deQuemUsa(m.empresa)) : null,
          m.local ? h('p', { class: 'cinza', 'data-local': '' }, deQuemUsa(m.local)) : null,
          h('div', { class: 'miuda', 'data-situacao-membro': '', ...FRASE_DE_ESTADO }, ...situacaoMembro(m, c.passos.length).map((t, k) => h('p', { 'data-apoio': `situacao-${k}` }, t)),
            ...[m.convite_em ? `Convite em ${hora(m.convite_em)}` : '', m.convite_pulado_em && !mutanteDaTela('M-T32') ? `Convite pulado em ${hora(m.convite_pulado_em)}` : (m.convite_pulado_resposta_em && !mutanteDaTela('M-T54') ? `Convite pulado em ${hora(m.convite_pulado_resposta_em)}, porque a pessoa já tinha respondido` : (m.aceite_em ? `Aceitou em ${hora(m.aceite_em)}` : '')),
              !m.convite_pulado_em && m.pulo_desfeito_em && !mutanteDaTela('M-T36') ? `Pulo do convite desfeito em ${hora(m.pulo_desfeito_em)}` : '', m.respondeu_em ? `Respondeu em ${hora(m.respondeu_em)}` : '', m.saiu_em ? `Saiu em ${hora(m.saiu_em)}` : ''].filter(Boolean).map((t) => h('p', {}, t))),
          conviteDeNovo(m.convite_livre_em)));
    }) : [itemVazio('Pôr a primeira pessoa', () => document.getElementById('colar-na-campanha')?.focus(), { 'data-vazio-campanha': '' })]))),
    naAjuda('selecionar'),
    h('div', { class: 'bloco linha-de-cima' }, campo('colar-campanha', h('label', { class: 'rotulo', for: 'colar-na-campanha' }, 'Pôr pessoas nesta campanha'), colar),
      h('div', { class: 'acoes bloco' }, botao('contorno-pequeno', { id: 'por-na-campanha', onclick: () => ato(async () => {
        const r = await pedir('contatos.importar', { texto: colar.value, campanha: c.id });
        est.resultadoImport = { ...r, campanha: c.id };
        return r;
      }, recadoDaImportacao) }, 'Pôr na campanha')),
      trazerDaBusca(c.id, 'trazer-busca'),
      resultado ? resultadoImportacao(resultado, camps) : null));
}

// quem teve o convite retirado: a data em que pode ser convidado de novo (o LinkedIn barra por 3 semanas)
function conviteDeNovo(livre) {
  if (!livre) return null;
  const agora = (est.estado && est.estado.agora) || '';
  return h('p', { class: 'miuda', 'data-convite-de-novo': '', ...FRASE_DE_ESTADO }, livre > agora ? `Convite retirado: pode ser convidada de novo a partir de ${diaDe(livre)}.` : `Convite retirado: já pode ser convidada de novo (desde ${diaDe(livre)}).`);
}

// o recado de toda importação (colada, planilha, busca): quantos entraram, quantos já existiam e quantas linhas ficaram
// de lado (junção 9, passo 3; achado E25)
function recadoDaImportacao(r) {
  const n = r.novos || 0; const j = r.ja_existiam || 0; const l = (r.de_lado || []).length;
  return `${n} ${n === 1 ? 'pessoa entrou' : 'pessoas entraram'} em Contatos, ${j} já ${j === 1 ? 'existia' : 'existiam'}${l ? `, ${l} ${l === 1 ? 'linha ficou' : 'linhas ficaram'} de lado (veja quais em Importar)` : ''}.`;
}
function linhasDeLado(r) {
  const lado = r.de_lado || [];
  if (!lado.length) return null;
  return h('div', { 'data-linhas-de-lado': '', 'data-frase-funcao': 'resultado' }, h('p', { class: 'sobre' }, `Ficaram de lado (${lado.length}):`),
    ...lado.map((x) => h('p', { class: 'frase', 'data-de-lado': String(x.linha) }, `${mutanteDaTela('M-T21') && !(r.de === 'planilha' || r.daPlanilha) ? 'Item' : 'Linha'} ${x.linha}: ${x.texto}: ${x.motivo}.`)));
}
function resultadoImportacao(r, camps) {
  const camp = camps.find((c) => c.id === r.campanha);
  // da busca para dentro de uma campanha (a importação do motor que diz quem entrou): quem foi lido, quem entrou e
  // quem ficou sem entrar, com o motivo de cada um como o motor o escreve
  if (r.daBusca && Array.isArray(r.lidos)) {
    const nomeDe = (x) => x.nome || legivel(x.perfil);
    const fora = r.ficaram_sem_entrar || [];
    return h('div', { id: 'resultado-importacao', 'data-explica': 'busca-resultado', 'data-frase-funcao': 'resultado' },
      h('p', { class: 'sobre', id: 'resultado-busca' }, `${r.lidas} ${r.lidas === 1 ? 'pessoa lida' : 'pessoas lidas'} na busca${r.lidos.length ? `: ${r.lidos.map(nomeDe).join(', ')}` : ''}. ${r.novos} ${r.novos === 1 ? 'nova' : 'novas'} em Contatos, ${r.ja_existiam} já ${r.ja_existiam === 1 ? 'existia' : 'existiam'}.`),
      h('p', { class: 'sobre', id: 'busca-entraram' }, `Entraram em ${camp ? camp.nome : 'a campanha'} (${r.entraram.length}): ${r.entraram.map(nomeDe).join(', ') || 'ninguém'}.`),
      h('p', { class: 'sobre', id: 'busca-sem-entrar', ...FRASE_DE_ESTADO }, fora.length ? `Ficaram sem entrar (${fora.length}):` : 'Ninguém ficou sem entrar.'),
      ...fora.map((f) => linhaDeLista('convite', 'div', { 'data-sem-entrar': nomeDe(f) }, h('div', { class: 'corpo' },
        h('p', { class: 'frase' }, h('strong', {}, nomeDe(f)), `: ${String(f.motivo || 'motivo não informado').replace(/[.\s]+$/, '')}.`)),
        f.a_forca && f.contato ? botao('contorno-pequeno', { 'data-forca': f.contato, onclick: () => ato(async () => {
          await pedir('campanha.incluir_a_forca', { id: r.campanha, contato: f.contato });
          est.resultadoImport.ficaram_sem_entrar = fora.filter((x) => x.contato !== f.contato);
        }, `Incluído à força em ${camp ? camp.nome : ''}.`) }, 'Incluir à força nesta campanha') : null)),
      linhasDeLado(r), naAjuda('busca-resultado'));
  }
  return h('div', { id: 'resultado-importacao', 'data-frase-funcao': 'resultado' },
    r.daBusca ? h('p', { class: 'sobre', id: 'resultado-busca' }, `${r.lidas} ${r.lidas === 1 ? 'pessoa veio' : 'pessoas vieram'} da busca: ${r.novos} ${r.novos === 1 ? 'nova' : 'novas'}, ${r.ja_existiam} já ${r.ja_existiam === 1 ? 'existia' : 'existiam'}.`)
      : h('p', { class: 'sobre', 'data-importacao-conta': '' }, recadoDaImportacao(r).replace(' (veja quais em Importar)', '')),
    r.daBusca ? null : linhasDeLado(r),
    r.entraram ? h('p', { class: 'sobre' }, `Entraram na campanha: ${r.entraram.join(', ') || 'ninguém'}.`) : null,
    ...(r.de_fora || []).map((f) => linhaDeLista('convite', 'div', {}, h('div', { class: 'corpo' },
      h('p', { class: 'frase' }, h('strong', {}, deQuemUsa(f.nome || legivel(f.chave))), ` ficou de fora: já está ativo em ${f.ja_esta_em}.`)),
      botao('contorno-pequeno', { 'data-forca': f.contato, onclick: () => ato(async () => {
        await pedir('campanha.incluir_a_forca', { id: r.campanha, contato: f.contato });
        est.resultadoImport.de_fora = est.resultadoImport.de_fora.filter((x) => x.contato !== f.contato);
      }, `Incluído à força em ${camp ? camp.nome : ''}.`) }, 'Incluir à força nesta campanha'))));
}

// ---------- Contatos = conexões ----------
// o contato editado à mão (junção 9, passo 5): cada caixa nasce com o valor em uso; caixa vazia volta ao que o perfil disser
function formularioDoContato(c) {
  const dig = c.digitado || {};
  const caixa = (k, rotulo, valor) => h('label', { class: 'rotulo' }, rotulo, campoTexto({ id: `contato-${k}-${c.id}`, 'data-contato-campo': k, value: valor || null, 'aria-label': rotulo }));
  const campos = [caixa('nome', 'Nome', dig.nome || c.nome), caixa('cargo', 'Cargo', dig.cargo || c.cargo || ''), caixa('empresa', 'Empresa', dig.empresa || c.empresa || ''), caixa('email', 'E-mail', c.email)];
  const ler = () => Object.fromEntries(campos.map((x) => { const el = x.querySelector('input'); return [el.dataset.contatoCampo, el.value]; }));
  return h('div', { class: 'config-edita bloco', 'data-editando-contato': c.id }, ...campos,
    naAjuda('contato-editar'),
    h('div', { class: 'acoes' }, botao('contorno-pequeno', { id: `guardar-contato-${c.id}`, onclick: () => ato(async () => { await pedir('contato.editar', { id: c.id, ...ler() }); est.contatoEditando = null; }, 'Contato guardado.') }, 'Guardar'),
      botao('discreto-pequeno', { onclick: () => { est.contatoEditando = null; desenhar(); } }, 'Cancelar')));
}
async function telaContatos() {
  const [contatos, camps, nunca] = [await pedir('contatos'), await pedir('campanhas'), await pedir('nunca.lista')];
  const area = areaDeTexto({ id: 'colar-contatos', placeholder: 'Cole endereços de perfil do LinkedIn, um por linha' });
  const sel = caixaDeEscolha({ id: 'importar-campanha' }, h('option', { value: '' }, 'Nenhuma campanha'), ...camps.map((c) => h('option', { value: String(c.id) }, c.nome)));
  const nuncaCampo = campoTexto({ id: 'nunca-endereco', placeholder: 'Endereço do perfil' });
  const planilha = campoTexto({ id: 'planilha-contatos', type: 'file', accept: '.csv,text/csv', 'aria-label': 'Planilha (CSV)' });
  const r = est.resultadoImport && est.resultadoImport.de === 'contatos' ? est.resultadoImport : null;
  const filtro = campoTexto({ id: 'pesquisar-contato', type: 'search', placeholder: 'Pesquisar nome', 'aria-label': 'Pesquisar nome' });
  filtro.value = est.buscaContatos;
  const t = est.buscaContatos.trim().toLowerCase();
  // junção 9, passo 5: o arquivado sai da lista; «Mostrar os arquivados» mostra só eles
  const arquivados = contatos.filter((c) => c.arquivado_em);
  const daVez = est.verArquivados ? arquivados : contatos.filter((c) => !c.arquivado_em);
  const vistos = t ? daVez.filter((c) => `${c.nome} ${c.titulo} ${legivel(c.chave)}`.toLowerCase().includes(t)) : daVez;
  filtro.addEventListener('change', () => { est.buscaContatos = filtro.value; desenhar(); });
  const lista = cartao({},
    h('h1', { class: 'cartao-titulo-18' }, `${contatos.length} ${contatos.length === 1 ? 'contato' : 'contatos'}`),
    h('div', { class: 'cabeca-lista linha-de-baixo' }, t ? h('p', { class: 'cinza', ...FRASE_DE_ESTADO }, `${vistos.length} com ${est.buscaContatos}`) : null, h('div', {}, naAjuda('pesquisar-contato'), filtro)),
    ...listaSemODitoNaTela(h('ul', { id: 'lista-contatos', ...FRASE_DE_ESTADO }, ...(vistos.length ? vistos.map((c) => linhaDeLista('conexao', 'li', { 'data-contato': c.id },
      foto(c.nome || pedacoDoPerfil(c.chave), 72),
      // passo 2: sem o nome, o título é o pedaço do endereço do perfil, e o endereço inteiro não se repete numa linha
      h('div', { class: 'corpo' }, h('p', { class: 'nome-16', 'data-sem-nome': c.nome ? null : '', 'data-endereco': c.nome ? null : '' }, c.nome || pedacoDoPerfil(c.perfil_url || c.chave)),
        c.cargo || c.titulo ? h('p', { 'data-cargo': '' }, c.cargo || c.titulo) : null,
        ...[c.empresa, c.local].filter(Boolean).map((x, n) => h('p', { class: 'cinza', 'data-empresa-local': n === 0 ? '' : null }, x)),
        c.nome ? h('p', { class: 'sobre', 'data-endereco': '' }, legivel(c.perfil_url)) : null,
        ...(c.campanhas.length ? c.campanhas.map((k, n) => h('p', { class: 'cinza', 'data-apoio': `campanha-${n}` }, `${k.nome}: ${ESTADO_MEMBRO[k.estado] || k.estado}`)) : [h('p', { class: 'cinza', 'data-apoio': 'campanha-0' }, 'Em nenhuma campanha')]),
        conviteDeNovo(c.convite_livre_em),
        c.nunca ? h('p', { class: 'forte', ...FRASE_DE_ESTADO }, 'Na lista de quem nunca contatar') : null,
        c.email ? h('p', { class: 'cinza', 'data-email': '' }, `E-mail: ${c.email}`) : null,
        ...Object.entries(c.lido_diferente || {}).map(([k, v]) => h('p', { class: 'ajuda', 'data-lido-diferente': k }, `O perfil diz ${k === 'nome' ? 'o nome' : k === 'cargo' ? 'o cargo' : 'a empresa'} ${v}; vale o que você digitou.`)),
        c.arquivado_em ? h('p', { class: 'forte', 'data-arquivado': '' }, `Arquivado em ${diaDe(c.arquivado_em)}`) : null,
        est.contatoEditando === c.id ? formularioDoContato(c) : null),
      h('div', { class: 'acoes' },
        c.campanhas.length ? botao('contorno-pequeno', { onclick: () => ir('campanhas', { campanha: c.campanhas[0].id, novaCampanha: false, abaCampanha: 'pessoas' }) }, 'Ver na campanha') : null,
        est.contatoEditando === c.id ? null : botao('discreto-pequeno', { 'data-editar-contato': c.id, onclick: () => { est.contatoEditando = c.id; desenhar(); } }, 'Editar'),
        c.arquivado_em
          ? botao('discreto-pequeno', { 'data-desarquivar': c.id, onclick: () => ato(() => pedir('contato.arquivar', { id: c.id, arquivar: false }), `${c.nome || legivel(c.chave)} voltou para a lista de contatos.`) }, 'Tirar do arquivo')
          : c.contatado
            ? botao('discreto-pequeno', { 'data-arquivar': c.id, onclick: () => confirmarEFazer({ titulo: 'Arquivar o contato', ato: 'Arquivar',
              texto: [`${c.nome || legivel(c.chave)} sai da lista de contatos e das campanhas em andamento; o que esperava na fila para essa pessoa é descartado.`, 'Tudo o que já houve com ela continua nas conversas e no registro. Você pode tirá-la do arquivo depois.'] },
            () => pedir('contato.arquivar', { id: c.id, arquivar: true }), 'Contato arquivado.') }, 'Arquivar')
            : botao('discreto-pequeno', { 'data-apagar-contato': c.id, onclick: () => confirmarEFazer({ titulo: 'Apagar o contato', ato: 'Apagar',
              texto: [`${c.nome || legivel(c.chave)} nunca foi contatado: sai de Contatos e das campanhas, e o que esperava na fila para essa pessoa sai junto.`, 'O registro de acontecimentos continua como está.'] },
            () => pedir('contato.apagar', { id: c.id }), 'Contato apagado.') }, 'Apagar'))))
      // passo 7: sem contato nenhum, no lugar do primeiro item, o link que leva ao campo que traz os primeiros (regra (f) da
      // D134), em vez da frase que mandava colar endereços em Importar
      : [est.verArquivados || contatos.length ? vazio(est.verArquivados ? 'Nenhum contato arquivado.' : 'Ninguém com esse nome.')
        : itemVazio('Importar contatos', () => { const a = document.getElementById('colar-contatos'); if (a) a.focus(); }, { 'data-importar-primeiro': '' })]))),
    arquivados.length || est.verArquivados ? h('div', { class: 'acoes bloco' }, botao('discreto-pequeno', { id: 'ver-arquivados', onclick: () => { est.verArquivados = !est.verArquivados; desenhar(); } },
      est.verArquivados ? 'Voltar aos contatos' : `Mostrar os arquivados (${arquivados.length})`)) : null);
  const lado = [
    cartao({}, h('h2', { class: 'cartao-titulo' }, 'Importar'), h('div', { class: 'bloco' }, campo('colar-contatos', h('label', { class: 'rotulo', for: 'colar-contatos' }, 'Endereços colados'), area),
      campo('importar-campanha', h('label', { class: 'rotulo', for: 'importar-campanha' }, 'Pôr numa campanha (opcional)'), sel),
      h('div', { class: 'acoes bloco' }, botao('contorno-pequeno', { id: 'importar', onclick: () => ato(async () => {
        const camp = sel.value ? Number(sel.value) : null;
        const res = await pedir('contatos.importar', camp ? { texto: area.value, campanha: camp } : { texto: area.value });
        est.resultadoImport = { ...res, campanha: camp, de: 'contatos' };
        return res;
      }, recadoDaImportacao) }, 'Importar')),
      campo('planilha-contatos', h('label', { class: 'rotulo', for: 'planilha-contatos' }, 'Planilha (CSV)'), planilha),
      h('div', { class: 'acoes bloco' }, botao('contorno-pequeno', { id: 'importar-planilha', onclick: () => ato(async () => {
        const arq = planilha.files && planilha.files[0];
        if (!arq) throw new Error('Escolha o arquivo da planilha (CSV) antes de importar.');
        const camp = sel.value ? Number(sel.value) : null;
        const texto = await arq.text();
        const res = await pedir('contatos.planilha', camp ? { texto, campanha: camp } : { texto });
        est.resultadoImport = { ...res, campanha: camp, de: 'contatos', daPlanilha: true };
        return res;
      }, recadoDaImportacao) }, 'Importar planilha')),
      trazerDaBusca(() => (sel.value ? Number(sel.value) : null), 'trazer-busca-contatos', 'contatos'),
      r ? resultadoImportacao(r, camps) : null)),
    cartao({}, h('h2', { class: 'cartao-titulo' }, 'Quem nunca contatar'),
      h('div', { class: 'bloco', 'data-explica': 'nunca' }, naAjuda('nunca'), nuncaCampo,
        h('div', { class: 'acoes bloco' }, botao('discreto-pequeno', { id: 'nunca-incluir', onclick: () => ato(() => pedir('nunca.incluir', { endereco: nuncaCampo.value }), 'Posto na lista de quem nunca contatar.') }, icone('plus-outline-small'), 'Pôr na lista'))),
      nunca.length ? h('ul', { id: 'lista-nunca', class: 'linha-de-cima' }, ...(nunca.length ? nunca.map((x) => h('li', { class: 'item-esq' }, h('span', { class: 'rotulo-esq sobre' }, legivel(x)),
        botao('discreto-pequeno', { 'data-tirar': x, onclick: () => confirmarEFazer({ titulo: 'Tirar da lista', ato: 'Tirar',
          texto: [`${legivel(x)} sai da lista de quem nunca contatar.`, 'Depois disso, as campanhas podem visitar o perfil, convidar e mandar mensagem a essa pessoa.'] },
          () => pedir('nunca.tirar', { endereco: x }), 'Tirado da lista de quem nunca contatar.') }, 'Tirar')))
        : [])) : null),
    // passo 6: sem a frase de lista vazia junto do campo que cria o primeiro item (o campo e o Pôr na lista já estão ali)

  ];
  return h('div', { class: 'pagina' }, h('div', { class: 'col-792' }, lista), h('div', { class: 'col-312' }, ...lado));
}

// junção 10, passo 5: o que o passo de convite e o de mensagem fazem na página (medidas 12 e 15 da página de verdade)
const ABRE_O_PERFIL = {
  convite: 'Convidar abre o perfil da pessoa no LinkedIn: o botão de convidar só existe na página do perfil. A pessoa pode ver a sua visita, mesmo que esta campanha não tenha um passo de visitar.',
  mensagem: 'Escrever a mensagem abre o perfil da pessoa no LinkedIn: a primeira mensagem sai pelo botão Enviar mensagem do perfil. A pessoa pode ver a sua visita, mesmo que esta campanha não tenha um passo de visitar.',
  // junção 11, passo 5 (C20-20: o acompanhamento conta como passo de mensagem)
  acompanhamento: 'O acompanhamento sai na conversa com a pessoa; quando o sistema ainda não achou a conversa, escrever abre o perfil da pessoa no LinkedIn, como na primeira mensagem, e a pessoa pode ver a sua visita, mesmo que esta campanha não tenha um passo de visitar.',
};

// ---------- Regras = configurações ----------
const FIXOS = {
  'limite-convites': { nome: 'Convites por dia', campos: [['limite-convites', 'número']], secao: 'limites' },
  'limite-mensagens': { nome: 'Mensagens por dia', campos: [['limite-mensagens', 'número']], secao: 'limites' },
  'limite-visitas': { nome: 'Visitas por dia', campos: [['limite-visitas', 'número']], secao: 'limites' },
  // os dias do horário: uma caixa de marcar por dia, o mesmo controle da regra dos horários propostos
  horario: { nome: 'Horário de trabalho', campos: [['horario-inicio', 'início 09:00'], ['horario-fim', 'fim 18:00'], ['horario-dias', 'dias', 'dias']], secao: 'limites' },
  pausa: { nome: 'Pausa entre ações (minutos)', campos: [['pausa-minutos', 'minutos']], secao: 'limites' },
  'periodo-volta': { nome: 'Volta sozinho depois de parada', campos: [['periodo-volta', 'número', 'periodo']], secao: 'seguranca' },
  // o motor não consulta a chave de ligar e desligar destes dois (só o número): a tela não oferece uma chave que nada faz
  'erro-maximo': { nome: 'Número de erro (%)', campos: [['erro-maximo', 'porcentagem']], semChave: true, secao: 'seguranca' },
  'limite-trocas': { nome: 'Trocas por conversa', campos: [['limite-trocas', 'número']], semChave: true, secao: 'conversas' },
  'assuntos-humano': { nome: 'Assuntos que passam para você', campos: [['assuntos-humano', 'separados por ;']], secao: 'conversas' },
  'sugestao-fora': { nome: 'Sugerir resposta fora de campanha', campos: [], secao: 'conversas' },
  'primeira-mensagem': { nome: 'Caminho da primeira mensagem', campos: [['primeira-mensagem', 'caminho', PRIMEIRA_MENSAGEM]], secao: 'conta' },
  'tipo-conta': { nome: 'Tipo de conta', campos: [['tipo-conta', 'tipo de conta', TIPO_CONTA]], semChave: true, secao: 'conta' },
  'nunca-contatar': { nome: 'Lista de quem nunca contatar', campos: [], secao: 'seguranca' },
  // junção 9, passo 13: o adiamento sem data é de quem usa (o intervalo das rotinas mora em «Rotinas»; quantos
  // acontecimentos o Registro mostra, no próprio Registro)
  'adiamento-dias': { nome: 'Retomar adiamento sem data', campos: [['adiamento-dias', 'dias']], semChave: true, secao: 'conversas' },
};
const SECOES = [
  ['acesso', 'Acesso ao LinkedIn e IA', 'lock-outline-medium'], ['sobre', 'Sobre você', 'compose-medium'], ['agenda', 'Agenda', 'video-outline-medium'],
  ['limites', 'Limites e horário', 'clock-outline-small'], ['seguranca', 'Segurança e paradas', 'shield-check-outline-medium'],
  ['conversas', 'Conversas e IA', 'message-outline-medium'], ['conta', 'Conta', 'person-outline-medium'],
  ['ia', 'Seguido pela IA', 'newspaper-outline-medium'], ['abertas', 'Escolhas do sistema', 'square-info-outline-small'], ['teste', 'Contato de teste', 'paper-plane-diagonal-outline-feed-compact'],
  ['aprendidas', 'Regras aprendidas', 'magnifying-glass-outline-small'], ['rotinas', 'Rotinas', 'gear-outline-medium'],
];
// o que cada regra fixa faz hoje, numa frase: o valor e se ela vale, sem «—» nem «Ativado» soltos
function situacaoDoItem(it) {
  // ordem prospeccao-desenho-telas-nomes-e-textos@2, passo 4: o valor à direita é o estado de agora em uma a quatro
  // palavras; ligado e desligado ficam no interruptor da linha (a palavra dele), e o detalhe fica na página do ajuste
  const v = it.valor; const vale = it.ligado;
  const vazio = v === null || v === undefined || v === '';
  switch (it.tipo) {
    case 'limite-convites': case 'limite-mensagens': case 'limite-visitas': {
      if (!vale) return 'Sem limite';
      const l = it.limite || { vale: v, de: 'geral' };
      return `${l.de === 'tipo' ? l.vale : v} por dia`;
    }
    case 'horario': return vale ? `${v.inicio} às ${v.fim}` : 'Qualquer hora';
    case 'pausa': return vale ? `${v} minutos` : 'Padrão';
    case 'periodo-volta': return vale && v && v.numero ? `${v.numero} ${v.unidade}` : 'Nenhum';
    case 'erro-maximo': return vazio ? 'Nenhum' : `${v}%`;
    case 'limite-trocas': return `${v} por conversa`;
    case 'assuntos-humano': return vale && Array.isArray(v) && v.length ? `${v.length} ${v.length === 1 ? 'assunto' : 'assuntos'}` : 'Nenhum';
    case 'sugestao-fora': return '';
    case 'nunca-contatar': return `${v} ${Number(v) === 1 ? 'pessoa' : 'pessoas'}`;
    case 'primeira-mensagem': return vale ? (PRIMEIRA_MENSAGEM[v] || String(v)) : 'Padrão';
    case 'tipo-conta': return TIPO_CONTA[v] || String(v);
    case 'adiamento-dias': return `${v} ${Number(v) === 1 ? 'dia' : 'dias'}`;
    default: { const t = valorTexto(it); return t && t.split(' ').length <= 4 ? t : (t ? 'Escolhido' : 'Nenhum'); }
  }
}
function valorTexto(it) {
  const v = it.valor;
  if (v === null || v === undefined) return '';
  if (it.tipo === 'horario') return `${v.inicio} às ${v.fim}, ${v.dias.join(', ')}`;
  if (it.tipo === 'periodo-volta') return v.numero ? `${v.numero} ${v.unidade}` : 'não definido';
  if (Array.isArray(v)) return v.join('; ') || 'nenhum';
  if (it.tipo === 'nunca-contatar') return `${v} na lista`;
  if (it.tipo === 'tipo-conta') return TIPO_CONTA[v] || String(v);
  if (it.tipo === 'primeira-mensagem') return PRIMEIRA_MENSAGEM[v] || String(v);
  return String(v);
}
// ---------- a taxa de erro da IA, medida pela tela como ato seu (junção 9, passo 1) ----------
let lerTaxa = null;
function pct(x) { return `${Number(x).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`; }
function situacaoDaTaxa(t) {
  if (!t.ia_ligada) return 'A IA está desativada.';
  const max = t.erro_maximo !== null && t.erro_maximo !== undefined && t.erro_maximo !== '' ? Number(String(t.erro_maximo).replace(',', '.')) : null;
  const d = t.da_ia_em_uso;
  if (d) {
    const base = `Medida em ${diaDe(d.hora)} às ${hora(d.hora).slice(6)}: ${d.erros} ${d.erros === 1 ? 'erro' : 'erros'} em ${d.total} casos (${pct(d.porcento)})${d.nome_da_ia ? `, com a IA ${d.nome_da_ia}` : ''}.`;
    if (max === null) return `${base} Sem número de erro escolhido, o envio direto não liga.`;
    return d.porcento <= max ? `${base} Dentro do seu número de erro (${pct(max)}): o envio direto pode ser ligado em cada campanha.` : `${base} Acima do seu número de erro (${pct(max)}): o envio direto não liga.`;
  }
  if (t.ultima) return 'A última taxa foi medida com outra IA: com a IA em uso, o envio direto não liga.';
  // passo 7: o estado (ainda não medida) fica; o que isso faz com o envio direto está na Ajuda (taxa)
  return 'Ainda não medida para a IA em uso.';
}
function acompanharTaxa() {
  clearInterval(lerTaxa);
  lerTaxa = setInterval(async () => {
    if (est.area !== 'regras' || est.secaoRegras !== 'seguranca') { clearInterval(lerTaxa); return; }
    let t; try { t = await pedir('taxa'); } catch { return; }
    if (t.medir && t.medir.rodando) return;
    clearInterval(lerTaxa);
    if (t.medir) est.recado = { texto: t.medir.ok ? t.medir.frase : `Não deu certo: ${limpar(t.medir.frase || '')}`, erro: !t.medir.ok, junto: 'taxa-medir' };
    if (!modalAberto) desenhar();
  }, 1000);
}
async function cartaoTaxa() {
  const t = await pedir('taxa');
  const rodando = !!(t.medir && t.medir.rodando);
  if (rodando) acompanharTaxa();
  const m = t.em_curso;
  const casos = m ? m.linhas.map((l, n) => {
    const julgado = l.certo === true ? 'Certo' : l.certo === false ? 'Erro' : null;
    return linhaDeAjuste('li', { 'data-caso': l.id },
      h('div', { class: 'rotulo-cfg' }, h('p', {}, `Caso ${n + 1} de ${m.total}: regra ${l.regra}`),
        h('span', { class: 'ajuda', 'data-caso-entrada': l.id }, `O que o contato fictício tem ou escreveu: ${l.entrada}`),
        h('span', { class: 'ajuda', 'data-caso-escrito': l.id }, `O que a IA escreveu: ${l.escrito}`),
        l.por === 'programa'
          ? h('span', { class: 'ajuda', 'data-caso-programa': l.id }, `Conferido pelo sistema: ${julgado}. ${l.motivo}`)
          : h('span', { class: 'ajuda', 'data-caso-juizo': l.id }, `O que conta como certo: ${l.certo_quando} ${julgado ? `Seu juízo: ${julgado}.` : 'Falta o seu juízo.'}`),
        l.por === 'pessoa' ? h('div', { class: 'acoes bloco' },
          botao('contorno-pequeno', { 'data-julgar': l.id, 'data-certo': 'sim', id: `julgar-${l.id}-sim`, onclick: () => ato(() => pedir('taxa.julgar', { id: l.id, certo: true })) }, 'Certo'),
          botao('contorno-pequeno', { 'data-julgar': l.id, 'data-certo': 'nao', id: `julgar-${l.id}-nao`, onclick: () => ato(() => pedir('taxa.julgar', { id: l.id, certo: false })) }, 'Erro')) : null));
  }) : [];
  return cartaoDeAjustes({ 'data-taxa': '' }, h('h2', {}, 'Taxa de erro'),
    h('div', { class: 'config-bloco', 'data-explica': 'taxa' }, naAjuda('taxa'),
      h('p', { class: 'sobre', 'data-taxa-situacao': '', ...FRASE_DE_ESTADO }, situacaoDaTaxa(t)),
      rodando ? h('p', { class: 'ajuda', 'data-taxa-andamento': '' }, t.medir.frase) : null),
    h('div', { class: 'config-bloco', 'data-explica': 'taxa-medir' },
      h('div', { class: 'acoes bloco' }, botao('contorno-pequeno', { id: 'taxa-medir', disabled: rodando, onclick: async () => { await ato(() => pedir('taxa.medir')); acompanharTaxa(); } }, 'Medir a taxa de erro da IA')),
      naAjuda('taxa-medir')),
    m ? h('div', { class: 'config-bloco', 'data-medicao': '' },
      m.mesma_ia ? null : recado(true, {}, 'A IA em uso mudou depois desta medição: meça de novo com a IA em uso.'),
      h('ul', {}, ...casos),
      h('p', { class: 'valor-cfg', 'data-medicao-conta': '' }, `${m.erros} ${m.erros === 1 ? 'erro' : 'erros'} em ${m.total} casos${m.falta_julgar ? `; falta julgar ${m.falta_julgar}` : ''}.`),
      h('div', { class: 'acoes bloco' },
        botao('principal-pequeno', { id: 'taxa-gravar', onclick: () => ato(() => pedir('taxa.gravar'), 'Taxa de erro gravada para a IA em uso.') }, 'Gravar a taxa'),
        botao('discreto-pequeno', { id: 'taxa-descartar', onclick: () => ato(() => pedir('taxa.descartar'), 'Medição descartada: nada foi gravado.') }, 'Descartar a medição'))) : null);
}
// ---------- o limite por dia de cada tipo de conta (junção 9, passo 2) ----------
function cartaoLimitePorTipo(fixos) {
  const lims = ['limite-convites', 'limite-mensagens', 'limite-visitas'].map((k) => fixos.find((x) => x.tipo === k)).filter(Boolean);
  const atual = lims.length && lims[0].limite ? lims[0].limite.tipo_conta : null;
  return cartaoDeAjustes({ 'data-limite-por-tipo': '' }, h('h2', {}, 'Limites por conta'),
    ...Object.entries(TIPO_CONTA).map(([t, nome]) => {
      const caixas = lims.map((it) => {
        const v = it.limite && it.limite.por_tipo ? it.limite.por_tipo[t] : null;
        const el = campoTexto({ id: `limite-${it.tipo}-${t}`, inputmode: 'numeric', 'data-limite-tipo': `${it.tipo}@${t}`, placeholder: `o geral: ${it.valor}`, 'aria-label': `${FIXOS[it.tipo].nome}, conta ${nome}`, value: v === null || v === undefined ? null : String(v) });
        return h('label', { class: 'rotulo' }, FIXOS[it.tipo].nome, el);
      });
      return linhaDeAjuste('div', { 'data-tipo-conta-limite': t },
        h('div', { class: 'rotulo-cfg' }, h('p', {}, `${nome}${t === atual ? ' (o tipo em uso)' : ''}`),
          h('div', { 'data-explica': 'limite-por-tipo' }, h('div', { class: 'config-edita bloco' }, ...caixas,
            botao('contorno-pequeno', { 'data-guardar-tipo': t, id: `guardar-limite-${t}`, onclick: () => ato(async () => {
              for (const c of caixas) { const el = c.querySelector('input'); await pedir('campo.definir', { campo: el.dataset.limiteTipo, valor: el.value.trim() }); }
            }, `Limites da conta ${nome}: guardados.`) }, 'Guardar')), naAjuda('limite-por-tipo'))));
    }));
}
// o intervalo das rotinas, escolha de quem usa (junção 9, passo 13)
function linhaDoIntervalo(fixos) {
  const it = (fixos || []).find((x) => x.tipo === 'rotinas-intervalo');
  const atual = it ? Number(it.valor) : 1;
  const sel = caixaDeEscolha({ id: 'rotinas-intervalo', 'aria-label': 'Intervalo das rotinas' }, ...[1, 2, 5, 10, 15, 30, 60].map((n) => h('option', { value: String(n) }, n === 1 ? 'a cada minuto' : `a cada ${n} minutos`)));
  sel.value = String(atual);
  return linhaDeAjuste('div', { 'data-rotinas-intervalo': '' },
    h('div', { class: 'rotulo-cfg', 'data-explica': 'rotinas-intervalo' }, h('p', {}, 'Intervalo das rotinas'), naAjuda('rotinas-intervalo'),
      h('div', { class: 'config-edita bloco' }, sel, botao('contorno-pequeno', { id: 'guardar-rotinas-intervalo', onclick: () => ato(() => pedir('campo.definir', { campo: 'rotinas-intervalo', valor: sel.value }), 'Intervalo das rotinas guardado: vale a partir da próxima rodada.') }, 'Guardar'))),
    null);
}
// a página de um ajuste só (passo 6): voltar, título, uma frase (a primeira da explicação), o saber mais e o controle
function paginaDoAjuste(it, controle) {
  const d = FIXOS[it.tipo];
  return cartaoDeAjustes({ 'data-pagina-do-ajuste': it.id }, naAjuda(it.tipo),
    h('div', { class: 'cabeca-do-ajuste' }, link({ type: 'button', 'data-voltar-ajuste': '', 'aria-label': 'Voltar', onclick: () => mudar({ ajuste: null }) }, icone('arrow-left-outline-medium'), 'Voltar')),
    h('div', { class: 'corpo-do-ajuste' }, h('h1', { class: 'titulo-do-ajuste' }, d.nome)),
    controle);
}
async function telaRegras() {
  const r = await pedir('regras');
  const lado = h('nav', { class: 'config-lado', 'aria-label': 'Seções das regras' },
    h('div', { class: 'config-titulo' }, 'Regras'), naAjuda('secoes-regras'),
    ...SECOES.map(([id, nome, ic]) => itemDaColuna({ 'data-secao': id, 'aria-current': est.secaoRegras === id ? 'true' : null, onclick: () => mudar({ secaoRegras: id, ajuste: null }) }, icone(ic), h('span', { class: 'rotulo-esq' }, nome))));
  let cartoes;
  if (est.secaoRegras !== 'acesso') est.iaSecaoVista = false;
  if (est.secaoRegras === 'acesso') {
    cartoes = await secaoAcesso(est.estado.chaves);
  } else if (est.secaoRegras === 'sobre') {
    cartoes = await secaoSobre();
  } else if (est.secaoRegras === 'agenda') {
    cartoes = await secaoAgenda();
  } else if (est.secaoRegras === 'teste') {
    cartoes = await secaoTeste();
  } else if (est.secaoRegras === 'aprendidas') {
    cartoes = await secaoAprendidas();
  } else if (est.secaoRegras === 'ia') {
    const nova = areaDeTexto({ id: 'nova-regra', placeholder: 'Ex.: nunca cite preço' });
    cartoes = [cartaoDeAjustes({}, h('h2', {}, 'Regras de texto'),
      h('ul', { id: 'regras-livres' }, ...(r.livres.length ? r.livres.map((g) => {
        // junção 9, passo 4: a regra se edita no próprio lugar (a caixa nasce com o texto em uso) e se apaga, com o modal
        const caixa = areaDeTexto({ id: `regra-texto-${g.id}`, 'aria-label': 'Texto da regra' }, g.texto);
        const editando = est.regraEditando === g.id;
        return linhaDeAjuste('li', { 'data-regra-livre': g.id },
          h('div', { class: 'rotulo-cfg' }, editando ? caixa : h('p', { 'data-regra-texto': g.id, 'data-de-quem-usa': '' }, g.texto),
            editando ? h('div', { class: 'acoes bloco' },
              botao('contorno-pequeno', { id: `guardar-regra-${g.id}`, onclick: () => ato(async () => { await pedir('regra.editar', { id: g.id, texto: caixa.value }); est.regraEditando = null; }, 'Regra guardada com o texto novo.') }, 'Guardar'),
              botao('discreto-pequeno', { onclick: () => { est.regraEditando = null; desenhar(); } }, 'Cancelar')) : null),
          h('div', { class: 'acoes' },
            interruptor({ ligado: g.ligada, palavra: g.ligada ? 'Ativada' : 'Desativada', rotulo: 'Regra ativada', attrs: { 'data-regra-chave': g.id, 'data-dois-estados': 'item.mudar' },
              aoMudar: () => ato(() => pedir('item.mudar', { item: `regra:${g.id}`, ligado: !g.ligada }), g.ligada ? 'Regra desligada.' : 'Regra ligada.') }),
            editando ? null : botao('discreto-pequeno', { 'data-editar-regra': g.id, onclick: () => { est.regraEditando = g.id; desenhar(); } }, 'Editar'),
            botao('discreto-pequeno', { 'data-apagar-regra': g.id, onclick: () => confirmarEFazer({ titulo: 'Apagar a regra', ato: 'Apagar',
              texto: [`A regra ${g.texto} sai da lista e deixa de ir à IA e de conferir o texto fixo.`, 'O registro de acontecimentos continua mostrando o que ela fez até hoje.'] },
            () => pedir('regra.apagar', { id: g.id }), 'Regra apagada.') }, 'Apagar')));
      })
        : [itemVazio('Escrever a primeira regra', () => document.getElementById('nova-regra')?.focus(), { 'data-vazio-regras': '' })])),
      h('div', { class: 'config-bloco', 'data-explica': 'regra-nova' }, h('label', { class: 'rotulo', for: 'nova-regra' }, 'Nova regra'), nova, naAjuda('regra-nova'),
        h('div', { class: 'acoes bloco' }, botao('contorno-pequeno', { id: 'criar-regra', onclick: () => ato(() => pedir('regra.nova', { texto: nova.value }), 'Regra criada.') }, icone('plus-outline-small'), 'Criar regra'))))];
  } else if (est.secaoRegras === 'abertas') {
    const perguntas = await pedir('perguntas');
    cartoes = [cartaoDeAjustes({}, h('h2', {}, 'Escolhas do sistema'),
      naAjuda('escolhas'),
      ...perguntas.map((q) => {
        const [titulo, nomes] = ESCOLHAS[q.pergunta] || [primeira(q.o_que_faz), {}];
        const dita = (v) => nomes[v] || deTraco(v);
        const sel = caixaDeEscolha({ name: 'escolha', 'aria-label': titulo }, ...q.opcoes.map((v) => h('option', { value: v }, dita(v))));
        sel.value = q.em_vigor;
        for (const o of sel.options) if (o.value === q.em_vigor) o.dataset.emVigor = '';
        return linhaDeAjuste('div', { 'data-escolha': q.pergunta },
          // passo 3: a explicação do motor de cada escolha vai para a parte da Ajuda desta seção; o valor de agora aparece uma
          // vez: na caixa de escolha (a opção escolhida, com a marca data-em-vigor), ou em Hoje quando só há uma opção
          // ordem prospeccao-desenho-lugar-de-cada-coisa@1, passo 7: o padrão do sistema (a primeira opção que o motor
          // construiu) é o mesmo texto em todo estado e diz o que a opção faz: sai da tela e vai para a parte da Ajuda desta
          // seção, junto da explicação do motor
          h('div', { class: 'rotulo-cfg', 'data-explica': 'escolhas' }, h('p', {}, titulo), naAjudaDoMotor(titulo, q.padrao, q.construida ? `Padrão do sistema: ${dita(q.construida)}.` : null),
            q.opcoes.length > 1 ? null : h('span', { class: 'ajuda', 'data-em-vigor': '', ...FRASE_DE_ESTADO }, `Hoje: ${dita(q.em_vigor)}.`),
            q.opcoes.length > 1 ? h('div', { class: 'bloco' }, sel, h('div', { class: 'acoes bloco' },
              botao('contorno-pequeno', { 'data-guardar-escolha': q.pergunta, onclick: () => ato(() => pedir('pergunta.definir', { pergunta: q.pergunta, valor: sel.value }), `${titulo}: guardado.`) }, 'Guardar'))) : null));
      })), await cartaoSumido()];
  } else if (est.secaoRegras === 'rotinas') {
    // as rotinas que rodam sozinhas enquanto o aplicativo está aberto: a chave de cada uma é da pessoa, e cada uma
    // mostra quando tentou rodar por último e o que fez
    cartoes = [cartaoDeAjustes({}, h('h2', {}, 'Rotinas'),
      naAjuda('rotinas'),
      linhaDoIntervalo(r.fixos),
      ...est.estado.rotinas.map((x) => linhaDeAjuste('div', { 'data-rotina': x.nome },
        h('div', { class: 'rotulo-cfg', 'data-explica': `rotina-${x.nome}` }, h('p', {}, ROTINA[x.nome] || deTraco(x.nome)), naAjuda(`rotina-${x.nome}`),
          h('span', { class: 'ajuda', 'data-rotina-ultima': x.nome, ...FRASE_DE_ESTADO }, ultimaDaRotina(x))),
        interruptor({ ligado: x.sozinha, palavra: x.sozinha ? 'Roda sozinha' : 'Só quando você manda', rotulo: `Rodar sozinha: ${ROTINA[x.nome] || deTraco(x.nome)}`,
          attrs: { 'data-rotina-chave': x.nome, 'data-dois-estados': 'rotina.sozinha' }, attrsPalavra: { 'data-rotina-situacao': x.nome },
          aoMudar: () => ato(() => pedir('rotina.sozinha', { nome: x.nome, ligada: !x.sozinha }),
            `${ROTINA[x.nome] || deTraco(x.nome)}: ${x.sozinha ? 'não roda mais sozinha; roda quando você mandar.' : 'roda sozinha enquanto o aplicativo estiver aberto.'}`) })))) ];
  } else {
    const fixos = r.fixos.filter((x) => FIXOS[x.tipo] && FIXOS[x.tipo].secao === est.secaoRegras);
    const titulo = SECOES.find((s) => s[0] === est.secaoRegras)[1];
    // em «Conta», também a conta entrada no LinkedIn, com o mesmo texto do painel «Hoje» da Fila do dia
    const contaLinha = est.secaoRegras === 'conta' ? linhaDeAjuste('div', { 'data-conta-entrada': '' },
      h('div', { class: 'rotulo-cfg', 'data-explica': 'conta-entrada' }, h('p', {}, 'Conta entrada no LinkedIn'), naAjuda('conta-entrada')),
      h('span', { class: 'valor-cfg' }, contaEntrada(est.estado))) : null;
    const extra = est.secaoRegras === 'seguranca' ? [await cartaoTaxa()] : est.secaoRegras === 'limites' ? [cartaoLimitePorTipo(r.fixos)] : [];
    // ordem prospeccao-desenho-telas-nomes-e-textos@2, passo 6: a seção é a lista dos ajustes (linha que abre, com o nome e o
    // estado de agora); cada ajuste tem a página dele (voltar, título, uma frase, o saber mais e o controle), como a página
    // de um ajuste da referência (ajustes-interruptor-ligado)
    const aberto = est.ajuste ? fixos.find((x) => x.id === est.ajuste) : null;
    if (est.ajuste && !aberto) est.ajuste = null;
    const montarAjuste = (it) => {
      const d = FIXOS[it.tipo];
      // cada controle diz como lê o valor que vai ao motor: os dias do horário são caixas de marcar
      // junção 9, passo 9: cada caixa nasce com o valor em uso (E6, E6b); o período é um número e a escolha de hora ou dia
      // (E8); o vazio também vai, e apaga o valor (E3)
      const emUso = (campo) => {
        const v = it.valor;
        if (campo === 'horario-inicio') return v && v.inicio; if (campo === 'horario-fim') return v && v.fim;
        if (v === null || v === undefined) return '';
        if (Array.isArray(v)) return v.join('; ');
        return String(v).replace('.', ',');
      };
      const inputs = d.campos.map(([campo, ph, opcoes]) => {
        if (opcoes === 'dias') {
          const cx = caixasDosDias(campo, new Set((it.valor && it.valor.dias) || []), []);
          return { el: cx.el, campo, valor: () => { const ds = cx.ler(); if (!ds.length) throw new Error('Marque ao menos um dia de trabalho.'); return ds.join(','); } };
        }
        if (opcoes === 'periodo') {
          const p = it.valor || {};
          const n = campoTexto({ name: 'periodo-numero', inputmode: 'numeric', placeholder: 'número', 'aria-label': `${d.nome}: número`, value: p.numero || null });
          const u = caixaDeEscolha({ name: 'periodo-unidade', 'aria-label': `${d.nome}: horas ou dias` }, h('option', { value: 'hora' }, 'horas'), h('option', { value: 'dia' }, 'dias'));
          u.value = p.unidade === 'dia' ? 'dia' : 'hora';
          return { el: h('span', { class: 'acoes' }, n, u), campo, valor: () => (n.value.trim() ? `${n.value.trim()} ${u.value}` : '') };
        }
        const el = opcoes
          ? caixaDeEscolha({ name: campo, 'aria-label': d.nome }, h('option', { value: '' }, 'Padrão do sistema'), ...Object.entries(opcoes).map(([v, t]) => h('option', { value: v }, t)))
          : campoTexto({ name: campo, placeholder: ph, 'aria-label': `${d.nome}: ${ph}`, value: emUso(campo) || null, inputmode: ['pausa-minutos', 'erro-maximo'].includes(campo) ? 'decimal' : /^limite-/.test(campo) ? 'numeric' : null });
        if (opcoes) el.value = it.valor || '';
        return { el, campo, valor: () => el.value.trim() };
      });
      const nunca = it.tipo === 'nunca-contatar';
      const chave = d.semChave ? null : interruptor({ ligado: it.ligado, palavra: it.ligado ? 'Ligado' : 'Desligado', rotulo: nunca ? (it.ligado ? 'Desligar a lista' : 'Ligar a lista') : d.nome, attrs: { 'data-chave-item': it.id, 'data-dois-estados': 'item.mudar' }, aoMudar: () => (nunca && it.ligado
        // desligar a lista de quem nunca contatar deixa de proteger quem está nela: pede a confirmação no modal
        ? confirmarEFazer({ titulo: 'Desligar a lista de quem nunca contatar', ato: 'Desligar a lista',
          texto: ['Desligada, a lista não protege ninguém: as campanhas podem visitar, convidar e mandar mensagem a quem está nela.', 'Você pode ligar de novo aqui quando quiser.'] },
        () => pedir('item.mudar', { item: it.id, ligado: false }), 'Lista de quem nunca contatar desligada: ela não protege ninguém até você ligar de novo.')
        : ato(() => pedir('item.mudar', { item: it.id, ligado: !it.ligado }), `${d.nome}: ${it.ligado ? 'desligado' : 'ligado'}.`)) });
      return linhaDeAjuste('div', { 'data-item': it.id },
        h('div', { class: 'rotulo-cfg', 'data-explica': it.tipo }, h('p', {}, d.nome),
          inputs.length ? h('div', { class: d.campos.some((x) => x[2] && typeof x[2] === 'object') ? 'bloco' : 'config-edita bloco' }, ...inputs.map((x) => x.el),
            botao('contorno-pequeno', { 'data-guardar': it.id, id: `guardar-${it.id}`, onclick: () => ato(async () => {
              const avisos = [];
              const ini = inputs.find((x) => x.campo === 'horario-inicio'); const fim = inputs.find((x) => x.campo === 'horario-fim');
              if (ini && fim) {
                // o início e o fim vão juntos: o motor confere que o fim vem depois do início
                const a = ini.valor(); const b = fim.valor();
                if (!!a !== !!b) throw new Error('Escreva o início e o fim do horário, como 09:00 e 18:00 (ou apague os dois para voltar ao padrão).');
                const r = await pedir('campo.definir', { campo: 'horario', valor: a ? `${a} ${b}` : '' }); if (r && r.aviso) avisos.push(r.aviso);
              }
              for (const x of inputs) {
                if (x === ini || x === fim) continue;
                const r = await pedir('campo.definir', { campo: x.campo, valor: x.valor() }); if (r && r.aviso) avisos.push(r.aviso);
              }
              return avisos;
            }, (avisos) => `${d.nome}: guardado.${avisos && avisos.length ? ` ${avisos.join(' ')}` : ''}`) }, 'Guardar')) : null),
        chave);
    };
    cartoes = aberto ? [paginaDoAjuste(aberto, montarAjuste(aberto))]
      : [cartaoDeAjustes({}, h('h2', {}, titulo), contaLinha, ...fixos.map((it) => {
        const d = FIXOS[it.tipo];
        const valor = situacaoDoItem(it) || (d.semChave ? '' : PALAVRA_DO_INTERRUPTOR[it.ligado ? 1 : 0]);
        return linhaQueAbre({ rotulo: d.nome, valor, attrs: { 'data-abre-ajuste': it.id, 'data-abre': `regras › ${est.secaoRegras} › ${it.id}` },
          attrsValor: { 'data-situacao-item': it.id }, onclick: () => mudar({ ajuste: it.id }) });
      })), ...extra];
  }
  return h('div', { class: 'config' }, lado, h('div', { class: 'config-meio' }, ...cartoes));
}

// ---------- a IA pela tela (junção 7; D81, D88): só as três formas de partida do motor, pela assinatura ou plano ----------
// O motor diz as formas (`formas_de_ia`) e o estado de cada uma, perguntado ao próprio programa; a pergunta pode levar
// até 20 s e roda em segundo plano: enquanto isso a forma diz «Conferindo…» e a tela continua atendendo. Nenhuma forma
// por chave de API, por token ou por arquivo aparece aqui (as formas por arquivo continuam para quem configura por
// comando). Ativar é ato da pessoa: terminar o «entrar» não liga a IA; a tela oferece «Usar esta IA».
let lerIa = null;
let lerEntrada = null;
async function conferirIa(forma) {
  try { est.ia = await pedir('ia.conferir', forma ? { forma } : {}); } catch (e) { est.recado = { texto: `Não deu certo: ${limpar(e.message)}`, erro: true }; }
  acompanharIa();
}
// enquanto alguma forma está conferindo, a tela lê de novo a cada segundo e redesenha só a seção da IA
function acompanharIa() {
  clearInterval(lerIa);
  const conferindo = () => est.ia && (Object.values(est.ia.estados || {}).some((x) => x.conferindo) || Object.values(est.ia.trabalhos || {}).some((x) => x.rodando));
  if (!conferindo()) return;
  lerIa = setInterval(async () => {
    if (est.area !== 'regras' || est.secaoRegras !== 'acesso') { clearInterval(lerIa); return; }
    let v; try { v = await pedir('ia.formas'); } catch { return; }
    const terminou = avisarFimDosTrabalhos(est.ia, v);
    est.ia = v;
    if (!conferindo()) clearInterval(lerIa);
    // um gesto que terminou traz o recado e muda o estado do topo: a tela inteira se redesenha; senão, só a seção da IA
    if (!modalAberto) { if (terminou) desenhar(); else redesenharIa(); }
  }, 1000);
}
// junção 8, passo 7: «Usar esta IA», «Testar a IA» e «Conferir e guardar» rodam numa linha à parte do motor; quando um
// deles termina, a frase do motor vira o recado da tela (o teste aparece no próprio lugar dele)
function avisarFimDosTrabalhos(antes, depois) {
  const a = (antes && antes.trabalhos) || {}; const d = (depois && depois.trabalhos) || {};
  let terminou = false;
  for (const tipo of ['usar', 'comando', 'testar']) {
    if (a[tipo] && a[tipo].rodando && d[tipo] && !d[tipo].rodando) {
      terminou = true;
      const x = d[tipo];
      if (tipo !== 'testar') est.recado = { texto: x.ok ? `${x.frase || ''}${x.resposta ? ` A IA respondeu: ${x.resposta}` : ''}` : `Não deu certo: ${limpar(x.frase || '')}`, erro: !x.ok };
    }
  }
  return terminou;
}
// o gesto que roda na linha à parte: pede, guarda o retrato da IA que volta e acompanha até terminar
async function gestoDaIa(nome, args) {
  await ato(async () => {
    const v = await pedir(nome, args);
    const antes = est.ia;
    est.ia = v && v.formas ? v : await pedir('ia.formas');
    // o gesto que já terminou antes da resposta (uma recusa na hora): o recado sai agora
    const tipo = nome.split('.')[1];
    const t = est.ia.trabalhos && est.ia.trabalhos[tipo];
    if (t && !t.rodando) avisarFimDosTrabalhos({ ...(antes || {}), trabalhos: { [tipo]: { rodando: true } } }, est.ia);
    acompanharIa();
  }, null);
}
async function entrarNaIa(forma) {
  await ato(async () => {
    const v = await pedir('ia.entrar', { forma });
    est.iaEntrada = { ...v };
    acompanharEntrada(v.pedido);
  }, null);
}
function acompanharEntrada(pedido) {
  clearInterval(lerEntrada);
  lerEntrada = setInterval(async () => {
    if (!est.iaEntrada || est.iaEntrada.pedido !== pedido) { clearInterval(lerEntrada); return; }
    let v; try { v = await pedir('ia.entrada', { pedido }); } catch { return; }
    if (!est.iaEntrada || est.iaEntrada.pedido !== pedido) return;
    const mudou = v.frase !== est.iaEntrada.frase || v.tem_endereco !== est.iaEntrada.tem_endereco || v.terminou;
    est.iaEntrada = { ...est.iaEntrada, ...v };
    if (v.terminou) { clearInterval(lerEntrada); try { est.ia = await pedir('ia.formas'); } catch { /* fica o de antes */ } acompanharIa(); }
    if (mudou && !modalAberto) redesenharIa();
  }, 1000);
}
async function cancelarEntrada() {
  const pedido = est.iaEntrada && est.iaEntrada.pedido;
  clearInterval(lerEntrada);
  await ato(async () => { const v = await pedir('ia.entrada.cancelar', { pedido }); est.iaEntrada = { ...est.iaEntrada, ...v }; }, null);
}
// a seção redesenhada sem refazer a tela inteira (o que a pessoa digita no comando não se perde)
async function redesenharIa() {
  const velho = document.getElementById('cartao-ia');
  if (!velho || est.area !== 'regras' || est.secaoRegras !== 'acesso') return;
  const campo = document.getElementById('ia-comando');
  const digitado = campo ? campo.value : null;
  try { est.estado = await pedir('estado'); } catch { /* fica o de antes */ }
  const novo = cartaoDaIa(est.estado.chaves.ia);
  velho.replaceWith(novo);
  const c2 = document.getElementById('ia-comando');
  if (c2 && digitado !== null) c2.value = digitado;
}
// o «entrar» esperando quando a tela fecha: o programa para (no aplicativo, a casca também cancela ao fechar)
window.addEventListener('pagehide', () => {
  const p = est.iaEntrada && !est.iaEntrada.terminou ? est.iaEntrada.pedido : null;
  if (!p) return;
  const args = { pedido: p };
  if (window.__TAURI__ && window.__TAURI__.core) window.__TAURI__.core.invoke('pedido', { nome: 'ia.entrada.cancelar', args });
  else navigator.sendBeacon('/pedido', JSON.stringify({ nome: 'ia.entrada.cancelar', args }));
});
// o que a forma diz na coluna da direita, numa palavra
function situacaoDaForma(x) {
  if (!x || x.conferindo) return x && x.saindo ? 'Saindo…' : 'Conferindo…';
  if (x.ativa) return 'Em uso';
  if (x.estado === 'pela-assinatura' || x.estado === 'conferido') return 'Pronta';
  return 'Não pronta';
}
// o nome curto de cada forma de IA, como o rótulo da linha (passo 4): o nome do programa; quem paga e como entra fica
// na explicação da forma
const NOME_DA_FORMA = { claude: 'Claude', codex: 'Codex', comando: 'Outra IA' };
function linhaDaForma(f, ia) {
  const x = (ia.estados || {})[f.id];
  const entrada = est.iaEntrada && est.iaEntrada.forma === f.id ? est.iaEntrada : null;
  const esperando = entrada && !entrada.terminou;
  const bts = [];
  const conferindo = !x || x.conferindo;
  const trab = ia.trabalhos || {};
  const usando = trab.usar && trab.usar.rodando && trab.usar.forma === f.id;
  if (f.tipo === 'programa') {
    bts.push(['ia-conferir', botao('contorno-pequeno', { 'data-ia-conferir': f.id, disabled: conferindo || esperando || usando ? true : null, onclick: () => conferirIa(f.id).then(() => redesenharIa()) }, 'Conferir de novo')]);
    if (x && !conferindo && x.pode_entrar && !esperando) bts.push(['ia-entrar', botao('contorno-pequeno', { 'data-ia-entrar': f.id, onclick: () => entrarNaIa(f.id) }, entrada && entrada.terminou ? 'Entrar de novo' : 'Entrar')]);
    if (x && !conferindo && x.pode_sair && !esperando && !usando) bts.push(['ia-sair', botao('discreto-pequeno', { 'data-ia-sair': f.id, onclick: () => ato(async () => { est.ia = await pedir('ia.sair', { forma: f.id }); est.iaEntrada = null; acompanharIa(); }, null) }, 'Sair')]);
  }
  if (x && !conferindo && x.pode_usar && !esperando && !usando) bts.push(['ia-usar', botao('principal', { 'data-ia-usar': f.id, onclick: () => gestoDaIa('ia.usar', { forma: f.id }) }, 'Usar esta IA')]);
  // o comando digitado: o campo que o motor descreve (não é segredo) e «Conferir e guardar»
  let blocoComando = null;
  if (f.tipo === 'comando') {
    const c = (f.campos || [])[0] || { nome: 'comando', rotulo: 'O comando que chama a sua IA' };
    const el = campoTexto({ id: 'ia-comando', type: 'text', autocomplete: 'off', spellcheck: 'false', 'aria-label': c.rotulo, placeholder: 'Ex.: minha-ia --responder' });
    const testando = trab.comando && trab.comando.rodando;
    blocoComando = h('div', { class: 'bloco', 'data-explica': 'ia-comando' },
      h('label', { class: 'rotulo', for: el.id }, x && x.estado === 'conferido' ? 'Trocar o comando' : c.rotulo), el, naAjuda('ia-comando'),
      testando ? h('p', { class: 'sobre bloco', 'data-ia-trabalho': 'comando', ...FRASE_DE_ESTADO }, trab.comando.frase) : null,
      h('div', { class: 'acoes bloco' }, botao('contorno-pequeno', { id: 'ia-conferir-comando', disabled: testando ? true : null, onclick: () => gestoDaIa('ia.comando', { comando: el.value }) }, 'Conferir e guardar')));
  }
  // os campos que o motor descrever para outra forma (o comando já está acima): desenhados como vêm
  const outros = f.tipo !== 'comando' && Array.isArray(f.campos) && f.campos.length ? h('div', { class: 'bloco', 'data-explica': 'ia-formas' },
    ...f.campos.map((c, k) => { const el = campoTexto({ id: `ia-campo-${f.id}-${k}`, type: c.segredo ? 'password' : 'text', 'aria-label': c.rotulo, 'data-ia-campo': c.nome }); return h('div', {}, h('label', { class: 'rotulo', for: el.id }, c.rotulo), el); })) : null;
  const andamento = entrada ? h('div', { class: 'bloco', 'data-ia-entrada': f.id, 'data-andamento': entrada.andamento },
    h('p', { class: entrada.terminou ? 'forte' : 'sobre', 'data-ia-entrada-frase': f.id, ...FRASE_DE_ESTADO }, entrada.frase),
    esperando ? h('div', { class: 'acoes bloco' },
      botao('contorno-pequeno', { 'data-ia-cancelar': f.id, onclick: () => cancelarEntrada() }, 'Cancelar'),
      entrada.tem_endereco ? botao('discreto-pequeno', { 'data-ia-abrir-de-novo': f.id, onclick: () => abrirEntradaDeNovo(entrada.pedido) }, 'Abrir a página de novo') : null) : null) : null;
  return linhaDeAjuste('div', { 'data-forma-ia': f.id, 'data-estado-ia': x ? (x.conferindo ? 'conferindo' : x.estado) : 'conferindo' },
    // passo 3: o que a forma pede e faz, e o que fazer em seguida (textos do motor), vão para a parte da Ajuda desta seção;
    // fica a frase do estado de agora
    h('div', { class: 'rotulo-cfg' }, h('p', {}, NOME_DA_FORMA[f.id] || f.nome), naAjudaDoMotor(NOME_DA_FORMA[f.id] || f.nome, f.pede, f.explicacao, x && !x.conferindo ? x.o_que_fazer : null),
      conferindo ? h('p', { class: 'sobre bloco', 'data-ia-frase': f.id, ...FRASE_DE_ESTADO }, x && x.saindo ? 'Saindo da conta no programa…' : 'Conferindo com o programa…')
        : h('div', { class: 'bloco' }, h('p', { class: x.estado === 'por-chave-de-api' ? 'forte' : 'sobre', 'data-ia-frase': f.id, ...FRASE_DE_ESTADO }, x.frase)),
      usando ? h('p', { class: 'sobre bloco', 'data-ia-trabalho': 'usar', ...FRASE_DE_ESTADO }, trab.usar.frase) : null,
      andamento, blocoComando, outros,
      ...bts.map(([chave, bt]) => h('div', { class: 'bloco', 'data-explica': chave, 'data-botao-explicado': chave }, h('div', { class: 'acoes' }, bt), naAjuda(chave)))),
    h('span', { class: 'valor-cfg', 'data-ia-situacao': f.id }, situacaoDaForma(x)));
}
async function abrirEntradaDeNovo(pedido) {
  const aba = window.__TAURI__ ? null : window.open('', '_blank');
  await ato(async () => {
    try {
      const v = await pedir('ia.entrada.abrir', { pedido });
      if (aba) { if (v.abrir) { aba.opener = null; aba.location.replace(v.abrir); } else aba.close(); }
    } catch (e) { if (aba) aba.close(); throw e; }
  }, null);
}
function cartaoDaIa(chIa) {
  const ia = est.ia || { formas: [], estados: {} };
  const tIa = ia.teste || chIa.teste;
  const teste = tIa ? (tIa.ok ? h('p', { class: 'ajuda', id: 'ia-teste', 'data-frase-funcao': 'resultado' }, `A IA respondeu às ${tIa.hora}: ${tIa.mensagem}`)
    : h('p', { class: 'forte', id: 'ia-teste', 'data-frase-funcao': 'erro' }, `A IA não respondeu: ${tIa.mensagem}`)) : null;
  const ligada = chIa.ligada;
  const testandoIa = ia.trabalhos && ia.trabalhos.testar && ia.trabalhos.testar.rodando;
  const eu = ia.ultima && ia.estados ? ia.estados[ia.ultima] : null;
  const ultimaPronta = !!(eu && !eu.conferindo && eu.pode_usar);
  // as formas aparecem com a IA ligada (para trocar) ou quando a pessoa liga sem forma pronta (a escolha); desligada, a
  // escolha fica fechada: ligar uma IA é uma opção, não uma pendência
  const mostrarFormas = ligada || est.iaEscolher || !!(ia.trabalhos && Object.values(ia.trabalhos).some((x) => x && x.rodando)) || !!ia.entrada;
  return cartaoDeAjustes({ id: 'cartao-ia' }, h('h2', {}, 'IA'),
    linhaDeAjuste('div', { 'data-chave': 'ia', 'data-botao-explicado': 'ia-desligar' },
      h('div', { class: 'rotulo-cfg' }, h('p', {}, 'IA que escreve as mensagens'),
        naAjuda('ia'),
        h('span', { class: 'ajuda', id: 'ia-em-uso', ...FRASE_DE_ESTADO }, ligada ? `Em uso: ${chIa.nome || 'a forma escolhida'}${chIa.modelo ? ` (${chIa.modelo})` : ''}.` : 'Nenhuma IA em uso.'),
        chIa.aviso && !ligada ? h('p', { class: 'sobre bloco', id: 'ia-aviso' }, chIa.aviso) : null,
        ligada ? naAjuda('ia-desligar') : null),
      // ordem prospeccao-desenho-telas-nomes-e-textos@2, passo 6 (item 3 da fila de melhorias): o interruptor liga e desliga
      // de verdade. Desligar chama a mesma função de antes; ligar usa a forma que esteve em uso por último (o mesmo pedido de
      // Usar esta IA, ato da pessoa na tela) e, sem forma usada antes ou sem ela pronta, abre a escolha das formas
      interruptor({ ligado: ligada, rotulo: 'IA que escreve as mensagens',
        attrs: { id: ligada ? 'desligar-ia' : 'ligar-ia', 'data-dois-estados': ligada ? 'ia.desligar' : 'ia.usar' }, attrsPalavra: { id: 'ia-situacao' },
        aoMudar: ligada ? () => ato(async () => { await pedir('ia.desligar'); est.ia = await pedir('ia.formas'); est.iaEscolher = false; }, 'IA desativada.')
          : (ultimaPronta ? () => gestoDaIa('ia.usar', { forma: ia.ultima }) : () => { est.iaEscolher = true; desenhar(); }) })),
    mostrarFormas ? h('div', { class: 'config-bloco', 'data-explica': 'ia-formas' }, h('p', { class: 'forte', 'data-nome-de-grupo': '' }, AJUDA['ia-formas'][0]), naAjuda('ia-formas')) : null,
    mostrarFormas ? h('div', { id: 'formas-de-ia' }, ...(ia.formas || []).map((f) => linhaDaForma(f, ia))) : null,
    linhaDeAjuste('div', { 'data-chave': 'ia-teste' },
      h('div', { class: 'rotulo-cfg' }, h('p', {}, 'Testar a IA'),
        naAjuda('ia-testar'), testandoIa ? h('p', { class: 'sobre', 'data-ia-trabalho': 'testar', id: 'ia-testando' }, ia.trabalhos.testar.frase) : teste,
        h('div', { class: 'acoes bloco' }, botao('contorno-pequeno', { id: 'testar-ia', disabled: ligada && !testandoIa ? null : true, onclick: () => gestoDaIa('ia.testar') }, 'Testar a IA')))));
}

// a chave «Acesso ao LinkedIn» e a IA, como as linhas das configurações
async function secaoAcesso(ch) {
  // ao abrir a seção: as formas e o estado de cada uma (a pergunta ao programa roda em segundo plano)
  if (!est.iaSecaoVista) { est.iaSecaoVista = true; await conferirIa(); }
  else {
    const antes = est.ia;
    try { est.ia = await pedir('ia.formas'); } catch { est.ia = est.ia || null; }
    // um gesto que terminou entre a última leitura e esta: o recado sai, numa tela redesenhada logo depois
    if (avisarFimDosTrabalhos(antes, est.ia)) setTimeout(() => { if (!modalAberto) desenhar(); }, 0);
    acompanharIa();
  }
  const a = ch.acesso; const ia = ch.ia;
  const teste = a.ligado && a.teste ? (a.teste.ok
    ? h('p', { class: 'ajuda', id: 'acesso-teste' }, `A extensão respondeu às ${a.teste.hora}.`)
    : h('p', { class: 'forte', id: 'acesso-teste' }, a.teste.mensagem)) : null;
  // passo 4: o cartão não leva título igual ao nome da linha dele (o nome fica uma vez, na linha)
  const acesso = cartaoDeAjustes({},
    linhaDeAjuste('div', { 'data-chave': 'acesso' },
      h('div', { class: 'rotulo-cfg' }, h('p', {}, 'Acesso ao LinkedIn'),
        a.pode_ligar ? naAjuda('acesso') : h('span', { class: 'ajuda', 'data-acesso-sem-poder': '' }, 'Este modo foi aberto sem o acesso ao LinkedIn, e nada lê nem sai.'),
        a.ligado ? naAjuda('acesso-testar') : null,
        teste,
        a.ligado ? h('div', { class: 'acoes bloco' }, botao('contorno-pequeno', { id: 'testar-acesso', onclick: () => ato(() => pedir('acesso.testar'), null) }, a.teste && !a.teste.ok ? 'Testar de novo' : 'Testar a extensão')) : null),
      interruptor({ ligado: a.ligado, palavra: a.ligado ? 'Ligado' : 'Desligado', rotulo: 'Acesso ao LinkedIn', disabled: !a.pode_ligar,
        attrs: { id: a.ligado ? 'desligar-acesso' : 'ligar-acesso', 'data-dois-estados': 'acesso.ligar' }, attrsPalavra: { id: 'acesso-situacao' },
        aoMudar: () => ato(() => pedir('acesso.ligar', { ligado: !a.ligado }), a.ligado ? 'Acesso ao LinkedIn desligado: nada lê nem sai.' : 'Acesso ao LinkedIn ligado.') })));
  // a conta entrada no LinkedIn, perguntada ao acesso quando a pessoa o liga (o motor a guarda; «não sei» fica dito)
  const conta = a.ligado && a.conta ? (a.conta.lida
    ? h('p', { class: 'ajuda', id: 'acesso-conta' }, `Conta entrada no LinkedIn: ${a.conta.conta}.`)
    : h('p', { class: 'ajuda', id: 'acesso-conta' }, `Conta entrada no LinkedIn: ainda não lida. ${primeira(a.conta.motivo || '')}${/\.$/.test(a.conta.motivo || '') ? '' : '.'}`)) : null;
  if (conta) acesso.querySelector('[data-chave="acesso"] .rotulo-cfg').append(conta);
  const cartaoIa = cartaoDaIa(ia);
  return [acesso, cartaoIa];
}

// ---------- Regras › Sobre você: a apresentação, uma vez, para todas as campanhas (C09-01) ----------
async function secaoSobre() {
  const r = await pedir('sobre');
  const area = areaDeTexto({ id: 'sobre-voce', placeholder: 'Ex.: Sou consultora de vendas e ajudo lojas a vender pela internet.' });
  area.value = r.apresentacao || '';
  return [cartaoDeAjustes({}, h('h2', {}, 'Sobre você'),
    h('div', { class: 'config-bloco', 'data-explica': 'sobre-voce' }, h('label', { class: 'rotulo', for: 'sobre-voce' }, 'Como você se apresenta'), area, naAjuda('sobre-voce'),
      h('div', { class: 'acoes bloco' }, botao('contorno-pequeno', { id: 'guardar-sobre', onclick: () => ato(() => pedir('sobre.definir', { texto: area.value }), 'Apresentação guardada: vale no próximo texto que a IA escrever, em todas as campanhas.') }, 'Guardar')))),
    await cartaoComunicacao()];
}

// ---------- Regras › Sobre você › Comunicação geral (D130 a D132; ordem prospeccao-tela-comunicacao-e-nomes@1) ----------
// O texto que vale vem do motor, com o dizer se é o inicial do sistema ou o da pessoa; o texto inicial que o controle
// traz de volta vem da constante do motor (o pedido «comunicacao» o devolve) e só vale depois de gravar; gravar vazio é
// permitido, e a tela diz antes o que isso faz.
const FRASES_DA_COMUNICACAO = {
  inicial: 'Vale agora o texto inicial do sistema: você ainda não gravou o seu.',
  sua: 'Vale agora o seu texto, gravado por você.',
  igual: 'Vale agora o seu texto, gravado por você, igual ao texto inicial do sistema.',
  vazia: 'Vale agora o campo vazio, gravado por você: os textos da IA e as revisões saem sem comunicação geral.',
  naoGravado: 'O que está no campo ainda não foi gravado: vale o texto de antes.',
  avisoVazio: 'Com o campo vazio, ao gravar, os textos da IA e as revisões saem sem comunicação geral.',
  trazido: 'Texto inicial do sistema posto no campo, ainda não gravado.',
  gravado: 'Comunicação geral gravada: vale no próximo texto que a IA escrever e na próxima revisão, em todas as campanhas.',
  gravadoVazio: 'Comunicação geral gravada vazia: os textos da IA e as revisões saem sem ela.',
};
function situacaoDaComunicacao(c) {
  if (c.inicial && !mutanteDaTela('M-T51')) return FRASES_DA_COMUNICACAO.inicial;
  if (!c.texto) return FRASES_DA_COMUNICACAO.vazia;
  return c.texto === c.texto_inicial ? FRASES_DA_COMUNICACAO.igual : FRASES_DA_COMUNICACAO.sua;
}
async function cartaoComunicacao() {
  const c = await pedir('comunicacao');
  const area = areaDeTexto({ id: 'comunicacao-geral', });
  area.value = c.texto || '';
  const naoGravado = h('p', { class: 'ajuda', id: 'comunicacao-nao-gravado', 'data-comunicacao-nao-gravado': '' });
  const avisoVazio = recado(true, { id: 'comunicacao-aviso-vazio', 'data-comunicacao-aviso-vazio': '' });
  const trazido = h('p', { class: 'ajuda', id: 'comunicacao-trazido', 'data-comunicacao-trazido': '' });
  const gravar = botao('contorno-pequeno', { id: 'gravar-comunicacao', onclick: () => {
    const vazio = !area.value.trim();
    return ato(() => pedir('comunicacao.definir', { texto: area.value }), vazio ? FRASES_DA_COMUNICACAO.gravadoVazio : FRASES_DA_COMUNICACAO.gravado);
  } }, 'Gravar');
  // o que está no campo, dito à vista a cada tecla: não gravado ainda, e o aviso do vazio antes de gravar
  const conferir = () => {
    const vazio = !area.value.trim();
    const semAviso = mutanteDaTela('M-T52');
    naoGravado.textContent = area.value.trim() !== (c.texto || '').trim() ? FRASES_DA_COMUNICACAO.naoGravado : '';
    naoGravado.hidden = !naoGravado.textContent;
    avisoVazio.textContent = vazio && !semAviso ? FRASES_DA_COMUNICACAO.avisoVazio : '';
    avisoVazio.hidden = !avisoVazio.textContent;
    gravar.textContent = vazio && !semAviso ? 'Gravar vazio' : 'Gravar';
    if (area.value !== c.texto_inicial) { trazido.textContent = ''; trazido.hidden = true; }
  };
  area.addEventListener('input', conferir);
  const trazer = botao('discreto-pequeno', { id: 'trazer-comunicacao-inicial', onclick: async () => {
    area.value = c.texto_inicial;
    conferir();
    trazido.textContent = FRASES_DA_COMUNICACAO.trazido; trazido.hidden = false;
    // M-T57, defeito plantado: o texto inicial passa a valer sem a pessoa gravar
    if (mutanteDaTela('M-T57')) await pedir('comunicacao.definir', { texto: c.texto_inicial });
  } }, 'Trazer o texto inicial');
  conferir();
  return cartaoDeAjustes({ 'data-comunicacao': '' },
    h('div', { class: 'config-bloco', 'data-explica': 'comunicacao-geral' },
      h('label', { class: 'rotulo', for: 'comunicacao-geral' }, 'Comunicação geral'),
      h('p', { class: 'sobre', id: 'comunicacao-situacao', ...FRASE_DE_ESTADO, 'data-comunicacao-situacao': c.inicial ? 'inicial' : (c.texto ? 'sua' : 'vazia') }, situacaoDaComunicacao(c)),
      area, naAjuda('comunicacao-geral'),
      naoGravado, avisoVazio, trazido,
      h('div', { class: 'acoes bloco' }, gravar, trazer),

      null));
}

// ---------- Regras › Agenda: as formas que o motor descreve, as agendas ligadas, os horários livres e a chave do
// convite de agenda. O segredo (endereço publicado, chave, token) se digita escondido e nunca volta à tela. ----------
const AJUDA_DA_FORMA = { link: 'agenda-link', publicada: 'agenda-publicada', api: 'agenda-api', comando: 'agenda-comando' };
// o rótulo de cada campo é o que o motor descreve; só dois ganham um rótulo sem termo de programa
const ROTULO_DO_CAMPO = { 'comando:comando': 'Comando da agenda', 'api:locatario': 'Locatário da Microsoft (só na Microsoft; em branco, vale para qualquer conta)' };
// a regra dos horários propostos (acabamento da agenda): os dias, as horas, a duração, quantos dias à frente e a
// antecedência; a mesma forma serve à regra geral e à regra só de uma campanha. Nada vem escrito no programa: os
// valores mostrados são os que o motor devolve (a regra que vale agora).
const DIA_DA_SEMANA = { seg: 'Segunda', ter: 'Terça', qua: 'Quarta', qui: 'Quinta', sex: 'Sexta', sab: 'Sábado', dom: 'Domingo' };
// os dias da semana como caixas de marcar: o mesmo controle no horário de trabalho e na regra dos horários propostos
function caixasDosDias(px, marcados, dias) {
  const caixas = (dias && dias.length ? dias : Object.keys(DIA_DA_SEMANA)).map((d) => {
    const c = caixaDeMarcar({ id: `${px}-dia-${d}`, 'data-dia': d, 'aria-label': DIA_DA_SEMANA[d] || d });
    c.checked = marcados.has(d);
    return c;
  });
  const el = h('div', { class: 'acoes', 'data-dias-da-regra': px }, ...caixas.map((c) => h('label', { class: 'ajuda', for: c.id }, c, ` ${DIA_DA_SEMANA[c.dataset.dia] || c.dataset.dia}`)));
  return { caixas, el, ler: () => caixas.filter((c) => c.checked).map((c) => c.dataset.dia) };
}
function editorDaRegra(px, regra, dias) {
  const cx = caixasDosDias(px, new Set(regra.dias || []), dias);
  const caixas = cx.caixas;
  const num = (id, v, rot) => { const el = campoTexto({ id, inputmode: 'numeric', autocomplete: 'off', 'aria-label': rot }); el.value = v === undefined || v === null ? '' : String(v); return el; };
  const ini = campoTexto({ id: `${px}-inicio`, placeholder: '09:00', autocomplete: 'off', 'aria-label': 'Começa às' }); ini.value = regra.inicio || '';
  const fim = campoTexto({ id: `${px}-fim`, placeholder: '18:00', autocomplete: 'off', 'aria-label': 'Termina até' }); fim.value = regra.fim || '';
  const dur = num(`${px}-duracao`, regra.duracao_minutos, 'Duração da reunião em minutos');
  const frente = num(`${px}-dias-a-frente`, regra.dias_a_frente, 'Quantos dias à frente');
  const antes = num(`${px}-antecedencia`, regra.antecedencia_horas, 'Antecedência em horas');
  const els = [
    h('div', { 'data-explica': 'regra-dias' }, h('label', { class: 'rotulo', for: caixas[0].id }, 'Dias da reunião'), cx.el, naAjuda('regra-dias')),
    h('div', { class: 'grade-2 bloco' }, campo('regra-inicio', h('label', { class: 'rotulo', for: ini.id }, 'Começa às'), ini), campo('regra-fim', h('label', { class: 'rotulo', for: fim.id }, 'Termina até'), fim)),
    h('div', { class: 'grade-2 bloco' }, campo('regra-duracao', h('label', { class: 'rotulo', for: dur.id }, 'Duração da reunião (minutos)'), dur),
      campo('regra-dias-a-frente', h('label', { class: 'rotulo', for: frente.id }, 'Quantos dias à frente'), frente)),
    h('div', { class: 'bloco' }, campo('regra-antecedencia', h('label', { class: 'rotulo', for: antes.id }, 'Antecedência (horas)'), antes)),
  ];
  const ler = () => ({ dias: cx.ler(), inicio: ini.value, fim: fim.value,
    duracao_minutos: dur.value, dias_a_frente: frente.value, antecedencia_horas: antes.value });
  return { els, ler };
}
// a lista dos horários que o sistema proporia, como a pessoa lê (os 12 primeiros e «e mais N»)
function listaDeLivres(r, id, marca) {
  const livres = r.livres || [];
  const mostrar = livres.slice(0, 12);
  if (r.erro_livres) return h('p', { class: 'config-bloco forte', id: `erro-${id}` }, `Não deu para ler as agendas agora: ${limpar(r.erro_livres)}`);
  if (!r.de_horarios) return h('p', { class: 'config-bloco sobre', id: `sem-${id}`, ...FRASE_DE_ESTADO }, 'Nenhuma agenda de onde ler horários está ligada.');
  return h('ul', { class: 'config-bloco', id }, ...(mostrar.length ? mostrar.map((x) => h('li', { class: 'sobre', [marca]: x.inicio }, x.fim ? `${x.por_extenso}, até ${hora(x.fim).slice(6)}` : x.por_extenso)) : [vazio('Nenhum horário livre que caiba na regra, nos dias à frente.')]),
    livres.length > mostrar.length ? h('li', { class: 'sobre' }, `e mais ${livres.length - mostrar.length}`) : null);
}

// passo 7: o que cada forma de agenda faz (o link só é mandado à pessoa; o endereço publicado lê os horários livres; a
// ligação por API e o comando também criam o compromisso e mandam o convite) é o mesmo texto para cada forma: está na Ajuda
// (agenda-forma), e a linha da agenda ligada diz a forma e a opção dela
// ---------- autorizar a agenda pelo navegador (D86 e o complemento) ----------
// A tela pede ao motor o começo; a página do Google ou da Microsoft abre numa aba nova (no modo local) ou no navegador
// padrão da pessoa (no aplicativo, pela casca): a aba vai a «/autorizar/<pedido>», que a leva à página uma vez. Desde a
// junção 17 (décimo acréscimo à nota do gerente à D89, (av)), enquanto espera a tela também mostra a página, com
// «Copiar o endereço», para a pessoa abri-la no navegador em que está a conta da agenda; ela chega à tela só se o motor
// confere que não traz segredo, e sai quando o pedido termina. A tela lê o andamento a cada segundo e mostra a frase.
let valoresDeAutorizar = null; // só em memória, para «Tentar de novo»; sai ao ligar e ao fechar a tela
let lerAndamento = null;
async function autorizar(opcao, valores) {
  // a aba nasce no próprio gesto (o navegador barra a que nasce depois) e só então vai à página de autorização
  const aba = window.__TAURI__ ? null : window.open('', '_blank');
  await ato(async () => {
    try {
      const v = await pedir('agenda.autorizar', { opcao, valores });
      valoresDeAutorizar = { opcao, valores };
      est.autorizacao = { ...v };
      if (aba) { if (v.abrir) { aba.opener = null; aba.location.replace(v.abrir); } else aba.close(); }
      acompanhar(v.pedido);
    } catch (e) { if (aba) aba.close(); throw e; }
  }, null);
}
function acompanhar(pedido) {
  clearInterval(lerAndamento);
  lerAndamento = setInterval(async () => {
    if (!est.autorizacao || est.autorizacao.pedido !== pedido) { clearInterval(lerAndamento); return; }
    let v; try { v = await pedir('agenda.autorizacao', { pedido }); } catch { return; }
    if (!est.autorizacao || est.autorizacao.pedido !== pedido) return;
    if (!v.terminou) {
      if (v.frase !== est.autorizacao.frase) { est.autorizacao = { ...est.autorizacao, ...v }; const el = document.getElementById('autorizacao-frase'); if (el) el.textContent = v.frase; }
      return;
    }
    clearInterval(lerAndamento);
    if (v.andamento === 'ligada') { est.autorizacao = null; valoresDeAutorizar = null; est.recado = { texto: v.frase }; }
    else est.autorizacao = semEndereco({ ...est.autorizacao, ...v });
    if (est.area === 'regras' && est.secaoRegras === 'agenda' && !modalAberto) await desenhar();
  }, 1000);
}
async function cancelarAutorizacao() {
  const pedido = est.autorizacao && est.autorizacao.pedido;
  clearInterval(lerAndamento);
  await ato(async () => { const v = await pedir('agenda.autorizacao.cancelar', { pedido }); est.autorizacao = semEndereco({ ...est.autorizacao, ...v }); }, null);
}
// junção 17, passo 2 (décimo acréscimo à nota do gerente à D89, (av)): o endereço da página de autorização vale só
// enquanto o pedido espera; terminado ou cancelado, sai da memória da tela (defeito plantado M-T48: fica)
function semEndereco(a) {
  if (a && a.terminou && !mutanteDaTela('M-T48')) { const { endereco_para_copiar: _fora, ...resto } = a; return resto; }
  return a;
}
// o endereço à vista, com «Copiar o endereço», enquanto o pedido espera (defeito plantado M-T47: não aparece)
function blocoDoEndereco(ae) {
  if (!ae || !ae.endereco_para_copiar || mutanteDaTela('M-T47')) return null;
  const campo = campoTexto({ id: 'autorizacao-endereco', readonly: true, value: ae.endereco_para_copiar, spellcheck: 'false' });
  return h('div', { class: 'bloco', 'data-explica': 'agenda-autorizar-endereco' },
    h('label', { class: 'rotulo', for: 'autorizacao-endereco' }, AJUDA['agenda-autorizar-endereco'][0]), campo, naAjuda('agenda-autorizar-endereco'),
    h('div', { class: 'acoes bloco' }, botao('contorno-pequeno', { id: 'copiar-endereco', onclick: async () => {
      let ok = false;
      try { await navigator.clipboard.writeText(campo.value); ok = true; } catch { /* sem a área de transferência: o endereço fica selecionado */ }
      if (!ok) { campo.focus(); campo.select(); try { ok = document.execCommand('copy'); } catch { ok = false; } }
      const r = document.getElementById('endereco-copiado'); if (r) r.textContent = ok ? 'Endereço copiado: cole na barra de endereço do navegador em que está a conta da agenda.' : 'Não deu para copiar sozinho: o endereço está selecionado; copie com o teclado.';
    } }, 'Copiar o endereço'), h('span', { class: 'ajuda', id: 'endereco-copiado', 'aria-live': 'polite' }, '')));
}
// a tela fechando (ou indo para outro endereço) com um pedido esperando: cancela, e a porta de retorno fecha. No
// aplicativo, a casca também cancela ao fechar a janela.
window.addEventListener('pagehide', () => {
  const p = est.autorizacao && !est.autorizacao.terminou ? est.autorizacao.pedido : null;
  valoresDeAutorizar = null;
  if (!p) return;
  const args = { pedido: p };
  if (window.__TAURI__ && window.__TAURI__.core) window.__TAURI__.core.invoke('pedido', { nome: 'agenda.autorizacao.cancelar', args });
  else navigator.sendBeacon('/pedido', JSON.stringify({ nome: 'agenda.autorizacao.cancelar', args }));
});
// ---------- o cadastro do aplicativo da agenda que cada pessoa faz (D87; junção 8, passo 5) ----------
// O passo a passo, as notas e o texto pronto para a IA da pessoa vêm inteiros do motor (`cadastro` do pedido «agenda»,
// por serviço e tipo de conta; `motor/src/cadastro.rs`): a tela só os mostra, sem texto próprio do cadastro. O bloco
// vem antes dos campos de autorizar (achado N15).
function blocoDoCadastro(opcao, cadastros) {
  const porTipo = cadastros && cadastros[opcao];
  const algum = porTipo ? Object.values(porTipo)[0] : null;
  // os tipos na ordem que o motor diz (a conta pessoal primeiro)
  const tipos = algum ? (algum.tipos_de_conta || []).map((x) => x.tipo).filter((x) => porTipo[x]) : [];
  if (!tipos.length) return null;
  const tipo = tipos.includes(est.agendaTipoConta) ? est.agendaTipoConta : tipos[0];
  const cad = porTipo[tipo];
  const aberto = est.agendaCadastro === opcao;
  const selTipo = caixaDeEscolha({ id: 'agenda-tipo-conta', 'aria-label': AJUDA['agenda-tipo-conta'][0] }, ...(cad.tipos_de_conta || []).map((x) => h('option', { value: x.tipo }, x.rotulo)));
  selTipo.value = tipo;
  selTipo.addEventListener('change', () => mudar({ agendaTipoConta: selTipo.value }));
  const texto = areaDeTexto({ id: 'texto-para-a-ia', 'aria-label': AJUDA['agenda-texto-ia'][0] });
  texto.value = cad.texto_para_a_ia || '';
  return h('div', { class: 'config-bloco', 'data-explica': 'agenda-cadastro', id: 'cadastro-do-aplicativo', 'data-cadastro-tipo': tipo },
    h('p', { class: 'forte', 'data-nome-de-grupo': '' }, AJUDA['agenda-cadastro'][0]), naAjuda('agenda-cadastro'),
    h('div', { class: 'bloco' }, campo('agenda-tipo-conta', h('label', { class: 'rotulo', for: selTipo.id }, AJUDA['agenda-tipo-conta'][0]), selTipo)),
    h('div', { class: 'acoes bloco' }, botao('contorno-pequeno', { id: 'abrir-cadastro', 'aria-expanded': aberto ? 'true' : 'false', onclick: () => mudar({ agendaCadastro: aberto ? null : opcao }) },
      aberto ? 'Esconder o passo a passo do cadastro' : cad.titulo)),
    aberto ? h('div', { class: 'bloco', id: 'passo-a-passo', 'data-cadastro': opcao },
      h('ul', {}, ...(cad.passos || []).map((x, k) => h('li', { class: 'sobre', 'data-passo-cadastro': k + 1 }, `${k + 1}. ${x}`))),
      ...(cad.notas || []).map((x) => h('p', { class: 'sobre bloco', 'data-cadastro-nota': '' }, x)),
      h('p', { class: 'sobre bloco', id: 'cadastro-retorno' }, `Endereço de retorno: ${cad.endereco_de_retorno}`),
      h('p', { class: 'sobre', id: 'cadastro-permissoes' }, `Permissões: ${(cad.permissoes || []).join(', ')}`),
      h('div', { class: 'bloco', 'data-explica': 'agenda-texto-ia' }, h('label', { class: 'rotulo', for: texto.id }, AJUDA['agenda-texto-ia'][0]), texto, naAjuda('agenda-texto-ia'),
        h('div', { class: 'acoes bloco' }, botao('contorno-pequeno', { id: 'copiar-texto-ia', onclick: async () => {
          let ok = false;
          try { await navigator.clipboard.writeText(mutanteDaTela('M-T26') ? (cad.titulo || '') : texto.value); ok = true; } catch { /* sem a área de transferência: o texto fica selecionado */ }
          if (!ok) { texto.focus(); texto.select(); try { ok = document.execCommand('copy'); } catch { ok = false; } }
          const r = document.getElementById('copiado'); if (r) r.textContent = ok ? 'Texto copiado: cole na conversa com a sua IA.' : 'Não deu para copiar sozinho: o texto está selecionado; copie com o teclado.';
        } }, 'Copiar o texto'), h('span', { class: 'ajuda', id: 'copiado', 'aria-live': 'polite' }, '')))) : null);
}
// a ligação de token colado sozinho: se a agenda já recusou o token (venceu), diz desde quando; senão, que ele vence
function ofertaDoToken(a) {
  const texto = a.vencido === true
    ? `O token colado venceu: a agenda o recusou em ${hora(a.vencido_em)}. Ela não está sendo lida e o convite de agenda não sai. Autorize pelo navegador para a ligação não vencer mais.`
    : a.vencido === false
      ? `O token colado respondeu na última leitura, em ${hora(a.conferido_em)}. Ele vence (em geral em uma hora); autorize pelo navegador para a ligação não vencer.`
      : 'Esta ligação usa o token colado sozinho, que vence: quando vencer, a agenda para de ser lida e o convite de agenda não sai. Autorize pelo navegador para a ligação não vencer.';
  return h('p', { class: a.vencido === true ? 'forte' : 'sobre', 'data-frase-funcao': 'exigida pelo caso C55-05', 'data-token-situacao': a.vencido === true ? 'vencido' : (a.vencido === false ? 'respondeu' : 'nao-lido') }, texto);
}
// o horário guardado (P53): o prazo, quem tem horário guardado agora e o que acontece quando o prazo acaba
function cartaoDoGuardado(r) {
  const prazo = campoTexto({ id: 'prazo-guardado', inputmode: 'numeric', autocomplete: 'off', 'aria-label': 'Prazo do horário guardado, em horas' });
  prazo.value = r.prazo_guardado === undefined || r.prazo_guardado === null ? '' : String(r.prazo_guardado);
  const guardados = r.guardados || [];
  return cartaoDeAjustes({ id: 'cartao-guardado' }, h('h2', {}, 'Horário guardado'),
    h('div', { class: 'config-bloco', 'data-explica': 'prazo-guardado' }, h('label', { class: 'rotulo', for: prazo.id }, 'Horas do horário guardado'), prazo, naAjuda('prazo-guardado'),
      h('div', { class: 'acoes bloco' }, botao('contorno-pequeno', { id: 'guardar-prazo', onclick: () => ato(async () => {
        const v = await pedir('agenda.prazo_guardado', { horas: prazo.value });
        est.recado = { texto: `Prazo do horário guardado: ${v.horas} ${v.horas === 1 ? 'hora' : 'horas'}. Vale para o próximo horário guardado.` };
      }, null) }, 'Guardar o prazo'))),
    h('div', { class: 'config-bloco', 'data-explica': 'guardados' }, h('p', { class: 'forte', 'data-nome-de-grupo': '' }, AJUDA.guardados[0]), naAjuda('guardados'),
      h('ul', { id: 'guardados' }, ...(guardados.length ? guardados.map((g) => h('li', { class: 'sobre', 'data-guardado': `${g.campanha}:${g.contato}`, ...FRASE_DE_ESTADO },
        `${g.nome || 'Uma pessoa'} escolheu ${g.por_extenso}${g.campanha_nome ? `, na campanha ${g.campanha_nome}` : ''}; guardado até ${hora(g.ate)}.`))
        : [vazio('Nenhum horário guardado agora.')]))));
}
async function secaoAgenda() {
  const r = await pedir('agenda');
  const formas = Array.isArray(r.formas) ? r.formas : [];
  if (!est.agendaForma || !formas.some((x) => x.forma === est.agendaForma)) est.agendaForma = (formas[0] || {}).forma || '';
  const f = formas.find((x) => x.forma === est.agendaForma) || {};
  const selForma = caixaDeEscolha({ id: 'agenda-forma', 'aria-label': 'Forma de ligar a agenda' }, ...formas.map((x) => h('option', { value: x.forma }, x.rotulo || FORMA_AGENDA[x.forma] || deTraco(x.forma))));
  selForma.value = est.agendaForma;
  selForma.addEventListener('change', () => mudar({ agendaForma: selForma.value, agendaColar: false }));
  const opcoes = Array.isArray(f.opcoes) ? f.opcoes : [];
  // a opção escolhida fica guardada enquanto a pessoa está na tela: os campos dependem dela (o locatário é só da Microsoft)
  const opcao = opcoes.length ? (opcoes.includes(est.agendaOpcao) ? est.agendaOpcao : opcoes[0]) : '';
  const selOpcao = opcoes.length ? caixaDeEscolha({ id: 'agenda-opcao', 'aria-label': 'De onde é a agenda' }, ...opcoes.map((o) => h('option', { value: o }, OPCAO_AGENDA[o] || primeira(o)))) : null;
  // só a ligação por API muda de campos com a opção (o locatário e os campos para autorizar): só ela redesenha
  if (selOpcao) { selOpcao.value = opcao; selOpcao.addEventListener('change', () => { est.agendaOpcao = selOpcao.value; if (f.forma === 'api') mudar({}); }); }
  // os campos: um por item de `campos`, quando o motor os descreve; sem eles, um campo só. O locatário só aparece na
  // Microsoft; «(opcional)» só quando há campo obrigatório ao lado (se todos são opcionais, a regra dos campos diz o
  // que vale); a ajuda do campo que repete o aviso do token não se repete (o aviso fica uma vez, embaixo)
  const todos = Array.isArray(f.campos) && f.campos.length ? f.campos : null;
  const campos = todos ? todos.filter((c) => !(c.nome === 'locatario' && opcao && opcao !== 'microsoft')) : null;
  const todosOpcionais = !!campos && campos.every((c) => c.opcional);
  const entradas = [];
  const cria = (id, rotulo, segredo, opcional, comprido) => {
    const el = comprido && !segredo ? areaDeTexto({ id, 'aria-label': rotulo }) : campoTexto({ id, type: segredo ? 'password' : 'text', autocomplete: 'off', spellcheck: 'false', 'aria-label': rotulo });
    if (opcional) el.dataset.opcional = '';
    return el;
  };
  let blocoCampos;
  if (campos) {
    const chaveAjuda = AJUDA_DA_FORMA[f.forma] || 'agenda-campos';
    blocoCampos = h('div', { 'data-explica': chaveAjuda, 'data-campos-do-motor': campos.length },
      ...campos.map((c, k) => {
        const rotulo = ROTULO_DO_CAMPO[`${f.forma}:${c.nome}`] || c.rotulo || deTraco(c.nome);
        const el = cria(`agenda-campo-${k}`, rotulo, !!c.segredo, !!c.opcional, f.forma === 'comando' && !c.segredo);
        el.dataset.nome = c.nome;
        if (f.forma === 'link' && c.nome === 'link') el.placeholder = 'Ex.: https://sua-agenda.com/conversa';
        entradas.push(el);
        const ajudaDoCampo = c.ajuda && c.ajuda !== f.aviso_do_token_que_vence ? c.ajuda : null;
        return h('div', { class: k ? 'bloco' : null }, h('label', { class: 'rotulo', for: el.id }, `${rotulo}${c.opcional && !todosOpcionais ? ' (opcional)' : ''}`), el,
          naAjudaDoMotor(rotulo, ajudaDoCampo));
      }), naAjuda(chaveAjuda),
      f.regra_dos_campos ? h('p', { class: 'sobre bloco', id: 'regra-dos-campos', ...FRASE_DE_ESTADO }, f.regra_dos_campos) : null);
  } else {
    const chave = AJUDA_DA_FORMA[f.forma] || 'agenda-campos';
    const el = cria('agenda-valor', AJUDA[chave][0], !!f.segredo, false, f.forma === 'comando');
    if (f.forma === 'link') el.placeholder = 'Ex.: https://sua-agenda.com/conversa';
    entradas.push(el);
    blocoCampos = campo(chave, h('label', { class: 'rotulo', for: el.id }, AJUDA[chave][0]), el);
  }
  // o aviso do motor para a chave colada (D84 (a)): à vista ANTES de guardar; não impede a escolha
  const aviso = f.aviso_da_chave_colada ? h('p', { class: 'forte bloco', id: 'aviso-chave-colada' }, f.aviso_da_chave_colada) : null;
  const avisoToken = f.aviso_do_token_que_vence ? h('p', { class: 'sobre bloco', id: 'aviso-token-que-vence' }, f.aviso_do_token_que_vence) : null;
  const ligar = botao('principal', { id: 'ligar-agenda', onclick: () => ato(async () => {
    const args = { forma: f.forma, opcao: selOpcao ? selOpcao.value : '' };
    if (campos) args.valores = Object.fromEntries(entradas.map((el) => [el.dataset.nome, el.value]));
    else args.valor = entradas[0].value;
    entradas.forEach((el) => { el.value = ''; });
    const x = await pedir('agenda.ligar', args);
    est.recado = { texto: `${f.segredo ? 'Agenda ligada. O que você colou ficou guardado no cofre do sistema e não aparece de novo.' : 'Agenda ligada.'}${x.vence ? ' Este token vence: quando vencer, autorize pelo navegador, na linha desta agenda, para a ligação não vencer.' : ''}` };
  }, null) }, 'Ligar a agenda');
  // a ligação por API (D86 e o complemento): autorizar pelo navegador vem primeiro; colar os valores fica como
  // alternativa recolhida, com o aviso de hoje (D84)
  const au = f.forma === 'api' && f.autorizar ? f.autorizar : null;
  let corpoNova;
  if (au) {
    const camposAu = ((au.campos || {})[opcao] || []);
    const entradasAu = [];
    const blocoAu = h('div', { 'data-explica': 'agenda-autorizar', 'data-autorizar-campos': camposAu.length },
      ...camposAu.map((c, k) => {
        const el = cria(`autorizar-campo-${c.nome}`, c.rotulo || deTraco(c.nome), !!c.segredo, !!c.opcional, false);
        el.dataset.autorizar = c.nome;
        entradasAu.push(el);
        return h('div', { class: k ? 'bloco' : null }, h('label', { class: 'rotulo', for: el.id }, `${c.rotulo || deTraco(c.nome)}${c.opcional ? ' (opcional)' : ''}`), el,
          naAjudaDoMotor(c.rotulo || deTraco(c.nome), c.ajuda));
      }), naAjuda('agenda-autorizar'));
    const ae = est.autorizacao && est.autorizacao.opcao === opcao ? est.autorizacao : (est.autorizacao && !est.autorizacao.terminou ? est.autorizacao : null);
    const andamento = ae ? h('div', { class: 'bloco', id: 'autorizacao', 'data-andamento': ae.andamento },
      h('p', { class: ae.terminou ? 'forte' : 'sobre', id: 'autorizacao-frase' }, ae.frase),
      blocoDoEndereco(ae),
      h('div', { class: 'acoes bloco' }, ae.terminou
        ? botao('contorno-pequeno', { id: 'tentar-autorizacao', onclick: () => (valoresDeAutorizar ? autorizar(valoresDeAutorizar.opcao, valoresDeAutorizar.valores) : mudar({ autorizacao: null })) }, 'Tentar de novo')
        : botao('contorno-pequeno', { id: 'cancelar-autorizacao', onclick: () => cancelarAutorizacao() }, 'Cancelar'))) : null;
    // enquanto o pedido espera, o botão sai (fica «Cancelar», embaixo): um pedido por vez
    const botaoAu = ae && !ae.terminou ? null : botao('principal', { id: 'autorizar-agenda', onclick: () => {
      const valores = Object.fromEntries(entradasAu.map((el) => [el.dataset.autorizar, el.value]));
      entradasAu.forEach((el) => { el.value = ''; });
      // «Autorizar de novo» (junção 8, passo 8): a nova autorização entra no lugar da agenda que venceu
      const velha = est.agendaSubstitui ? r.agendas.find((x) => x.id === est.agendaSubstitui && x.opcao === opcao) : null;
      if (velha) valores.substitui = String(velha.id);
      est.agendaSubstitui = null;
      autorizar(opcao, valores);
    } }, 'Autorizar no navegador');
    const colar = !!est.agendaColar;
    const vencida = est.agendaSubstitui ? r.agendas.find((x) => x.id === est.agendaSubstitui && x.opcao === opcao) : null;
    corpoNova = [
      blocoDoCadastro(opcao, r.cadastro),
      h('div', { class: 'config-bloco linha-de-cima', id: 'autorizar-pelo-navegador' }, h('p', { class: 'forte', 'data-nome-de-grupo': '' }, au.rotulo || AJUDA['agenda-autorizar'][0]),
        vencida ? h('p', { class: 'sobre', id: 'autorizar-de-novo' }, `Autorizando de novo a agenda ${OPCAO_AGENDA[vencida.opcao] || primeira(vencida.opcao)} que venceu: a nova autorização entra no lugar dela.`) : null,
        blocoAu, botaoAu ? h('div', { class: 'acoes bloco' }, botaoAu) : null, andamento),
      h('div', { class: 'config-bloco linha-de-cima', 'data-explica': 'agenda-colar' },
        h('div', { class: 'acoes' }, botao('discreto-pequeno', { id: 'abrir-colar', 'aria-expanded': colar ? 'true' : 'false', onclick: () => mudar({ agendaColar: !colar }) },
          colar ? 'Esconder o lugar de colar' : 'Colar os valores em vez de autorizar')),
        naAjuda('agenda-colar'),
        colar ? h('div', { class: 'bloco', id: 'lugar-de-colar' }, blocoCampos, avisoToken, aviso, h('div', { class: 'acoes bloco' }, ligar)) : null),
    ];
  } else {
    corpoNova = [h('div', { class: 'config-bloco' }, blocoCampos, avisoToken, aviso, h('div', { class: 'acoes bloco' }, ligar))];
  }
  const nova = cartaoDeAjustes({}, h('h2', {}, 'Ligar uma agenda'),
    h('div', { class: 'config-bloco' }, campo('agenda-forma', h('label', { class: 'rotulo', for: 'agenda-forma' }, 'Forma de ligar a agenda'), selForma)),
    selOpcao ? h('div', { class: 'config-bloco' }, campo('agenda-opcao', h('label', { class: 'rotulo', for: 'agenda-opcao' }, 'De onde é a agenda'), selOpcao)) : null,
    ...corpoNova);

  // as agendas ligadas, sem segredo: a forma, de onde é, quando foi ligada, e os atos de cada uma
  est.testesAgenda = est.testesAgenda || {};
  // passo 13 (regra b): a forma e de onde é, cada uma na sua linha
  const dita = (a) => [FORMA_AGENDA[a.forma] || deTraco(a.forma), OPCAO_AGENDA[a.opcao] || (a.opcao ? primeira(a.opcao) : null)].filter(Boolean).map((x, n) => h('p', { class: n ? 'ajuda' : null }, x));
  const lista = cartaoDeAjustes({}, h('h2', {}, 'Agendas ligadas'), naAjuda('agenda-ligadas'), naAjuda('agenda-forma'),
    h('ul', { id: 'agendas' }, ...(r.agendas.length ? r.agendas.map((a) => {
      const t = est.testesAgenda[a.id];
      return linhaDeAjuste('li', { 'data-agenda': a.id },
        h('div', { class: 'rotulo-cfg', ...FRASE_DE_ESTADO }, ...dita(a),
          h('div', { 'data-agenda-faz': a.id, ...FRASE_DE_ESTADO }, ...[`Ligada em ${hora(a.ligada_em)}`, a.tem_segredo ? 'Segredo guardado no cofre' : null, a.autorizada ? 'Autorizada pelo navegador' : null, a.renova && !a.autorizacao_vencida ? 'Renova o acesso sozinha' : null, a.vence ? 'Token que vence' : null].filter(Boolean).map((x) => h('p', { class: 'ajuda' }, x))),
          // junção 9, passo 8 (achado E13): com mais de um link, a linha diz qual é mandado
          a.forma === 'link' ? h('p', { class: a.mandado ? 'forte' : 'ajuda', 'data-link-mandado': a.id }, a.mandado ? `Este é o link mandado às pessoas: ${a.link}` : `Este link não é mandado: vale o link ligado mais novo. (${a.link})`) : null,
          // a autorização que parou de renovar (junção 8, passo 8): dita na linha, com «Autorizar de novo»
          a.autorizacao_vencida ? h('div', { class: 'bloco', 'data-autorizacao-vencida': a.id },
            h('p', { class: 'forte', 'data-frase-funcao': 'exigida pelo caso C55-05' }, `A autorização desta agenda venceu em ${hora(a.vencida_em)}: ela não está sendo lida e o convite de agenda não sai. Autorize de novo pelo navegador.`),
            h('div', { class: 'acoes bloco' }, botao('contorno-pequeno', { 'data-autorizar-de-novo': a.id, onclick: async () => {
              await mudar({ agendaForma: 'api', agendaOpcao: a.opcao, agendaColar: false, agendaSubstitui: a.id });
              const el = document.querySelector('[data-autorizar]'); if (el) { el.scrollIntoView({ block: 'center' }); el.focus(); }
            } }, 'Autorizar de novo'))) : null,
          // o token colado sozinho vence: a tela oferece, na linha da agenda, autorizar pelo navegador
          a.vence ? h('div', { class: 'bloco', 'data-vence-oferta': a.id }, ofertaDoToken(a),
            h('div', { class: 'acoes bloco' }, botao('contorno-pequeno', { 'data-autorizar-no-lugar': a.id, onclick: async () => {
              await mudar({ agendaForma: 'api', agendaOpcao: a.opcao, agendaColar: false });
              const el = document.querySelector('[data-autorizar]'); if (el) { el.scrollIntoView({ block: 'center' }); el.focus(); }
            } }, 'Autorizar pelo navegador'))) : null,
          a.forma === 'link' && a.link ? h('span', { class: 'ajuda', 'data-agenda-link': '' }, a.link) : null,
          t ? h('p', { class: t.ok ? 'ajuda' : 'forte', 'data-agenda-teste': a.id }, t.texto) : null,
          h('div', { class: 'acoes bloco' },
            botao('contorno-pequeno', { 'data-agenda-testar': a.id, onclick: () => ato(async () => {
              try {
                const x = await pedir('agenda.testar', { id: a.id });
                est.testesAgenda[a.id] = { ok: true, texto: x.ocupados === null || x.ocupados === undefined ? 'Link guardado: não há horários a ler nele.' : `A agenda respondeu: ${x.ocupados} ${x.ocupados === 1 ? 'compromisso' : 'compromissos'} nos próximos dias.` };
              } catch (e) { est.testesAgenda[a.id] = { ok: false, texto: `A agenda não respondeu: ${limpar(e.message)}` }; }
            }, null) }, 'Testar a agenda'),
            botao('discreto-pequeno', { 'data-agenda-apagar': a.id, onclick: () => confirmarEFazer({ titulo: 'Apagar a agenda', texto: [`${dita(a)}: o sistema deixa de usar esta agenda e apaga o que foi guardado dela no cofre.`, 'Para usar de novo, será preciso ligar outra vez.'], ato: 'Apagar' },
              () => pedir('agenda.apagar', { id: a.id }), 'Agenda apagada.') }, 'Apagar'))),
        interruptor({ ligado: a.ligada, palavra: a.autorizacao_vencida ? 'Vencida' : (a.ligada ? 'Ligada' : 'Desligada'), rotulo: `Agenda ligada: ${dita(a)}`,
          attrs: { 'data-agenda-chave': a.id, 'data-dois-estados': 'agenda.chave' }, attrsPalavra: { 'data-agenda-situacao': a.id },
          aoMudar: () => ato(() => pedir('agenda.chave', { id: a.id, ligada: !a.ligada }), a.ligada ? 'Agenda desligada: não é mais lida.' : 'Agenda ligada de novo.') }));
    }) : [itemVazio('Acrescentar a primeira agenda', () => document.getElementById('agenda-forma')?.focus(), { 'data-vazio-agendas': '' })])));

  // a regra dos horários propostos: parte do horário de trabalho até a pessoa escolher; a recusa do motor vem em frase simples
  const regra = r.regra || {};
  const ed = editorDaRegra('regra', regra, r.dias_da_semana || []);
  const cartaoRegra = cartaoDeAjustes({ id: 'cartao-regra' }, h('h2', {}, 'Regra dos horários propostos'),
    h('div', { class: 'config-bloco', 'data-explica': 'regra-horarios' }, naAjuda('regra-horarios'),
      h('p', { class: 'sobre bloco', id: 'regra-origem', ...FRASE_DE_ESTADO }, regra.origem === 'escolhida' ? 'Hoje: a regra que você escolheu.' : 'Hoje: a regra parte do seu horário de trabalho.')),
    h('div', { class: 'config-bloco' }, ...ed.els,
      h('div', { class: 'acoes bloco' }, botao('principal', { id: 'guardar-regra', onclick: () => ato(() => pedir('agenda.regra', ed.ler()), 'Regra dos horários guardada: os horários propostos seguem a regra nova.') }, 'Guardar a regra'))));
  // junção 11, passo 6 (C24-17; nota à P54): o compromisso da instalação, o que vale para a campanha que não tem o seu
  const kg = r.compromisso_geral || {};
  const tituloG = campoTexto({ id: 'compromisso-geral-titulo', autocomplete: 'off', 'aria-label': 'Título do compromisso, para todas as campanhas' }); tituloG.value = kg.titulo || '';
  const textoG = areaDeTexto({ id: 'compromisso-geral-texto', 'aria-label': 'Texto do compromisso, para todas as campanhas' }); textoG.value = kg.texto || '';
  // junção 12, passo 3 (terceiro acréscimo (z); achado E38): vazio, o campo mostra o modelo de partida, que é o que vai valer
  if (!mutanteDaTela('M-T33')) { tituloG.placeholder = mostrar(r.modelo_titulo || ''); textoG.placeholder = mostrar(r.modelo_texto || ''); }
  const cartaoCompromissoGeral = mutanteDaTela('M-T31') ? null : cartaoDeAjustes({ id: 'cartao-compromisso-geral' }, h('h2', {}, 'Compromisso'),
    h('div', { class: 'config-bloco' }, naAjuda('compromisso-geral'),
      campo('compromisso-geral-titulo', h('label', { class: 'rotulo', for: 'compromisso-geral-titulo' }, AJUDA['compromisso-geral-titulo'][0]), tituloG),
      valeVazio('compromisso-geral-titulo', kg.titulo, 'modelo', r.modelo_titulo),
      campo('compromisso-geral-texto', h('label', { class: 'rotulo', for: 'compromisso-geral-texto' }, AJUDA['compromisso-geral-texto'][0]), textoG),
      valeVazio('compromisso-geral-texto', kg.texto, 'modelo', r.modelo_texto),
      h('div', { class: 'acoes bloco' }, botao('principal', { id: 'guardar-compromisso-geral', onclick: () => ato(() => pedir('agenda.compromisso', { titulo: tituloG.value, texto: textoG.value }), 'Compromisso guardado: vale para as campanhas que não têm o seu.') }, 'Guardar o compromisso'))));
  // os horários que o sistema proporia agora, seguindo a regra
  const cartaoLivres = cartaoDeAjustes({ 'data-explica': 'agenda-livres' }, h('h2', {}, 'Horários livres'),
    naAjuda('agenda-livres'),
    listaDeLivres(r, 'livres', 'data-livre'));

  // a chave do convite de agenda: muda só pelo modal (D83 (a))
  const pos = r.chave_convite;
  const outra = pos === 'esperar' ? 'sozinho' : 'esperar';
  const chave = cartaoDeAjustes({},
    linhaDeAjuste('div', { 'data-chave': 'convite-agenda' },
      h('div', { class: 'rotulo-cfg', 'data-explica': 'convite-agenda-chave' }, h('p', {}, 'Convite de agenda'), naAjuda('convite-agenda-chave')),
      interruptor({ ligado: pos === 'sozinho', palavra: CHAVE_CONVITE[pos] || deTraco(pos), rotulo: 'Convite de agenda sai sozinho',
        attrs: { id: 'mudar-convite-agenda', 'data-dois-estados': 'convite_agenda.chave' }, attrsPalavra: { id: 'convite-agenda-situacao' }, aoMudar: () => confirmarEFazer({
        titulo: 'Convite de agenda',
        texto: outra === 'sozinho'
          ? ['Com esta mudança, o convite de agenda sai sozinho: quando a pessoa aceitar a reunião, o sistema cria o compromisso na sua agenda e manda o convite ao e-mail dela, sem esperar o seu ok.', 'Você pode voltar a esperar a aprovação de cada um quando quiser.']
          : ['Com esta mudança, cada convite de agenda volta a esperar o seu ok na Fila do dia antes de sair.'],
        ato: outra === 'sozinho' ? 'Enviar sozinho' : 'Esperar a aprovação',
      }, () => pedir('convite_agenda.chave', { posicao: outra }), outra === 'sozinho' ? 'Convite de agenda: sai sozinho.' : 'Convite de agenda: espera a aprovação de cada um.') })));
  return [nova, lista, cartaoRegra, cartaoCompromissoGeral, cartaoLivres, cartaoDoGuardado(r), chave].filter(Boolean);
}

// o convite que sumiu sem a pessoa virar conexão (D84 (g), D85): trocável só aqui
async function cartaoSumido() {
  const r = await pedir('sumido');
  const sel = caixaDeEscolha({ id: 'sumido-escolha', 'aria-label': 'Convite que sumiu' }, ...r.opcoes.map((v) => h('option', { value: v }, SUMIDO[v] || deTraco(v))));
  sel.value = r.opcao;
  return cartaoDeAjustes({}, h('h2', {}, 'Convite que sumiu'),
    linhaDeAjuste('div', { 'data-sumido': '' },
      h('div', { class: 'rotulo-cfg', 'data-explica': 'convite-sumido' }, h('p', {}, 'Convite que some'), naAjuda('convite-sumido'),
        h('div', { class: 'bloco' }, sel, h('div', { class: 'acoes bloco' }, botao('contorno-pequeno', { id: 'guardar-sumido', onclick: () => ato(() => pedir('sumido.definir', { valor: sel.value }), 'Convite que sumiu: guardado.') }, 'Guardar'))))));
}

// ---------- Regras › Contato de teste (item 87; D81 (b)) ----------
async function secaoTeste() {
  const [r, camps] = [await pedir('teste'), await pedir('campanhas')];
  // item 5 da fila de melhorias (passo 12 da ordem prospeccao-desenho-telas-nomes-e-textos@2): o contato de teste se indica só
  // pelo endereço do perfil, como o operador pediu; a lista de todos os contatos sai (era um segundo jeito de indicar,
  // regra g). Quem já está nos contatos se indica pelo mesmo endereço; quem está numa campanha comum, a tela recusa
  const endereco = campoTexto({ id: 'teste-endereco', autocomplete: 'off', spellcheck: 'false', placeholder: 'https://www.linkedin.com/in/…', 'aria-label': 'Endereço do perfil do contato de teste' });
  const quem = cartaoDeAjustes({}, h('h2', {}, 'Contato de teste'),
    h('div', { class: 'config-bloco' }, campo('contato-teste', h('label', { class: 'rotulo', for: 'teste-endereco' }, 'Endereço do perfil'), endereco),
      h('p', { class: 'sobre bloco', id: 'teste-quem', ...FRASE_DE_ESTADO }, r.contato ? `Hoje: ${r.nome || 'a pessoa indicada'}.` : 'Nenhum contato de teste indicado.'),
      naAjuda('indicar-teste'),
      h('div', { class: 'acoes bloco' }, botao('contorno-pequeno', { id: 'indicar-teste', onclick: () => ato(async () => {
        if (!endereco.value.trim()) throw new Error('Cole o endereço do perfil da pessoa.');
        return pedir('teste.indicar', { endereco: endereco.value.trim() });
      }, 'Contato de teste indicado.') }, 'Indicar'),
        // junção 9, passo 7: deixar de ter contato de teste
        r.contato ? botao('discreto-pequeno', { id: 'tirar-teste', onclick: () => confirmarEFazer({ titulo: 'Deixar de ter contato de teste', ato: 'Deixar de usar',
          texto: [`${r.nome || 'A pessoa indicada'} deixa de ser o contato de teste e volta a ser um contato comum.`, 'A campanha de teste, se houver, continua.'] },
        () => pedir('teste.tirar'), 'Não há mais contato de teste.') }, 'Deixar de usar este contato') : null)),
    h('div', { class: 'config-bloco' }, h('p', { class: 'forte', 'data-nome-de-grupo': '' }, 'A mensagem de teste'), h('div', { class: 'nota', id: 'texto-de-teste' }, r.texto),
      h('p', { class: 'sobre' }, '')));
  const nome = campoTexto({ id: 'teste-nome', 'aria-label': 'Nome da campanha de teste', placeholder: 'Ex.: Teste da campanha de reuniões' });
  const copiar = caixaDeEscolha({ id: 'teste-copiar', 'aria-label': 'Copiar os passos de' }, h('option', { value: '' }, 'Só visitar e convidar'),
    ...camps.filter((c) => !r.campanhas.some((x) => x.id === c.id)).map((c) => h('option', { value: String(c.id) }, c.nome)));
  const campanha = cartaoDeAjustes({}, h('h2', {}, 'Campanha de teste'),
    h('div', { class: 'config-bloco' }, campo('campanha-teste', h('label', { class: 'rotulo', for: 'teste-nome' }, 'Nome da campanha de teste'), nome,
      h('label', { class: 'rotulo bloco', for: 'teste-copiar' }, 'Copiar de outra campanha'), copiar),
      h('div', { class: 'acoes bloco' }, botao('contorno-pequeno', { id: 'criar-campanha-teste', disabled: r.contato ? null : true,
        onclick: () => ato(() => pedir('teste.campanha', { nome: nome.value, copiar: copiar.value ? Number(copiar.value) : null }), 'Campanha de teste criada, desligada, só com o contato de teste. Ela está em Campanhas.') }, 'Criar campanha de teste'))),
    r.campanhas.length ? h('ul', { id: 'campanhas-de-teste' }, ...r.campanhas.map((c) => h('li', {}, linhaQueAbre({ rotulo: c.nome, valor: c.ligada ? PALAVRA_DO_INTERRUPTOR[1] : PALAVRA_DO_INTERRUPTOR[0],
      attrs: { 'data-campanha-teste': c.id, 'data-abre': 'campanhas' }, onclick: () => ir('campanhas', { campanha: c.id, novaCampanha: false, abaCampanha: 'campanha' }) })))) : null);
  return [quem, campanha];
}

// ordem prospeccao-erros-e-modelo-da-ia@1, passo 3: as ações paradas esperando a parte, de quem e em que campanha
function oQueParou(p) {
  const quem = (p.quem || []).map((x) => `${x.nome}${x.campanha_nome ? `, na campanha ${x.campanha_nome}` : ''}`);
  const n = p.quantas || quem.length;
  return `${n === 1 ? 'Uma ação parada' : `${n} ações paradas`} esperando esta parte: ${quem.join('; ')}.`;
}

// ---------- Regras › Regras aprendidas (itens 86 e 87; D82) ----------
async function secaoAprendidas() {
  const r = await pedir('aprendidas');
  const nomeDe = (c) => CAMPO_REGRA[c] || 'Uma parte da página';
  const data = (x) => (x && x.data ? diaDe(x.data) : 'sem data');
  const origem = { ia: 'achada pela IA', atualizacao: 'veio com a atualização do programa', pessoa: 'indicada por você', programa: 'a do programa' };
  est.testesRegra = est.testesRegra || {};
  const pendentes = r.pendentes.length ? cartaoDeAjustes({}, h('h2', {}, 'Partes que o sistema não achou'),
    ...r.pendentes.map((p) => {
      const campoRegra = campoTexto({ id: `indicar-${p.campo.replace('.', '-')}`, 'aria-label': `Onde está: ${nomeDe(p.campo)}`, placeholder: 'Ex.: h1[class=nome]' });
      return linhaDeAjuste('div', { 'data-pendente': p.campo },
        h('div', { class: 'rotulo-cfg' }, h('p', {}, nomeDe(p.campo)),
          // ordem prospeccao-erros-e-modelo-da-ia@1, passo 3: o que parou (quantas ações e de quem) e por quê (a frase do
          // motor para o motivo da última tentativa)
          (p.quantas || (p.quem || []).length) ? h('span', { class: 'ajuda', 'data-parou': '', ...FRASE_DE_ESTADO }, oQueParou(p)) : null,
          p.frase ? h('span', { class: 'ajuda', 'data-por-que': '', ...FRASE_DE_ESTADO }, p.frase) : null,
          h('div', { class: 'acoes bloco' }, botao('contorno-pequeno', { 'data-tentar': p.campo, onclick: () => ato(async () => {
            const x = await pedir('regra.tentar', { campo: p.campo });
            est.recado = x.achou ? { texto: 'Parte achada e testada: a ação volta a correr.' } : { texto: `Ainda não achada. ${x.por_que || ''}`.trim(), erro: true };
          }, null) }, 'Tentar de novo')),
          h('div', { class: 'bloco', 'data-explica': 'regra-indicar' }, h('label', { class: 'rotulo', for: campoRegra.id }, 'Indicar onde está'), campoRegra, naAjuda('regra-indicar'),
            h('div', { class: 'acoes bloco' }, botao('contorno-pequeno', { 'data-indicar': p.campo, onclick: () => ato(async () => {
              const x = await pedir('regra.indicar', { campo: p.campo, regra: campoRegra.value });
              est.recado = x.passou ? { texto: 'O que você indicou passou no teste.' } : { texto: 'O que você indicou não passou no teste: nada mudou.', erro: true };
            }, null) }, 'Indicar')))));
    })) : null;
  const lista = cartaoDeAjustes({}, h('h2', {}, 'Regras aprendidas'), naAjuda('regras-aprendidas'),
    h('ul', { id: 'regras-aprendidas' }, ...(r.lista.length ? r.lista.map((x) => {
      const e = x.esperando;
      const teste = est.testesRegra[x.campo];
      const mensagem = x.campo === 'conversa.escrever';
      return linhaDeAjuste('li', { 'data-regra-aprendida': x.campo },
        h('div', { class: 'rotulo-cfg' }, h('p', {}, nomeDe(x.campo)),
          h('span', { class: 'ajuda', 'data-em-uso': '', ...FRASE_DE_ESTADO }, x.em_uso && x.em_uso.regra ? `Em uso: ${x.em_uso.regra} (${origem[x.em_uso.origem] || 'outra origem'}, ${data(x.em_uso)})` : 'Em uso: a do programa'),
          x.anterior && x.anterior.regra ? h('span', { class: 'ajuda', 'data-anterior': '' }, `Anterior: ${x.anterior.origem === 'programa' ? 'a do programa' : `${x.anterior.regra} (${data(x.anterior)})`}`) : null,
          e && e.regra ? h('div', { class: 'bloco', 'data-esperando': '' },
            h('p', { class: 'forte', ...FRASE_DE_ESTADO }, `Esperando a sua aprovação: ${e.regra} (${origem[e.origem] || 'outra origem'}, ${data(e)})`),
            e.o_que_mudou ? h('span', { class: 'ajuda' }, `O que mudou: ${semCampoInterno(e.o_que_mudou).replace(/\(\(([^()]*)\)\)/g, '($1)').replace(/\bo campo\b/g, 'a parte')}`) : null,
            e.exemplo ? h('span', { class: 'ajuda' }, `Exemplo do que ela acha: ${e.exemplo}`) : null,
            mensagem && r.contato_de_teste ? h('span', { class: 'ajuda', 'data-teste-regra': '' }, teste ? teste : (e.teste === 'confirmado' ? 'Teste no contato de teste: confirmado.' : 'Antes de aprovar, teste no contato de teste.')) : null,
            h('div', { class: 'acoes bloco' },
              mensagem && r.contato_de_teste ? botao('contorno-pequeno', { 'data-testar-regra': x.campo, onclick: () => ato(async () => {
                const t = await pedir('regra.testar', { campo: x.campo });
                est.testesRegra[x.campo] = t.confirmado ? 'Teste no contato de teste: confirmado. Já pode aprovar.' : 'Teste no contato de teste: não confirmado. Repita o teste.';
              }, null) }, 'Testar no contato de teste') : null,
              botao('principal', { 'data-aprovar-regra': x.campo, onclick: () => ato(() => pedir('regra.aprovar', { campo: x.campo }), 'Regra aprovada: vale a partir de agora.') }, 'Aprovar'),
              botao('discreto-pequeno', { 'data-recusar-regra': x.campo, onclick: () => ato(() => pedir('regra.recusar', { campo: x.campo }), 'Regra recusada: nada sai com ela.') }, 'Recusar'))) : null,
          x.anterior && x.anterior.regra ? h('div', { class: 'acoes bloco' }, botao('discreto-pequeno', { 'data-desfazer-regra': x.campo, onclick: () => ato(() => pedir('regra.desfazer', { campo: x.campo }), 'Desfeito: a regra anterior voltou a valer.') }, 'Desfazer')) : null));
    }) : [vazio('Nenhuma regra aprendida.')])));
  return [pendentes, lista].filter(Boolean);
}

// ---------- Conversas = mensagens ----------
const ESTADO_CONVERSA = { normal: 'em andamento', 'esperando-pessoa': 'voltou para você', encerrada: 'encerrada' };
async function telaConversas() {
  const todas = await pedir('conversas');
  // passo 2: a conversa cujo contato ainda não tem nome mostra no título o pedaço do endereço do perfil dele (o que a
  // identifica, como nas outras listas); sem contato ligado, o trecho da última mensagem
  const semNome = todas.filter((c) => !c.nome && c.contato);
  if (semNome.length) { const cts = await pedir('contatos').catch(() => []); for (const c of semNome) { const k = cts.find((x) => String(x.id) === String(c.contato)); if (k) c.perfilDoContato = k.perfil_url || k.chave; } }
  const filtros = [['todas', 'Todas'], ['esperando-pessoa', 'Esperando você'], ['normal', 'Em andamento'], ['encerrada', 'Encerradas']];
  const t = est.buscaConversas.trim().toLowerCase();
  let convs = est.filtroConversa === 'todas' ? todas : todas.filter((c) => c.estado === est.filtroConversa);
  if (t) convs = convs.filter((c) => `${c.nome} ${c.ultima || ''}`.toLowerCase().includes(t));
  if (!est.conversa && convs.length) est.conversa = convs[0].conversa;
  const busca = campoDeBusca({ placeholder: 'Pesquisar mensagens', 'aria-label': 'Pesquisar mensagens' });
  busca.value = est.buscaConversas;
  busca.addEventListener('change', () => { est.buscaConversas = busca.value; desenhar(); });
  const lista = h('ul', { class: 'msg-lista', id: 'lista-conversas' }, ...(convs.length ? convs.map((c) => h('li', {}, itemDaConversa({ 'data-conversa': c.conversa, 'aria-current': c.conversa === est.conversa ? 'true' : null,
    onclick: () => { est.conversa = c.conversa; desenhar(); } },
    foto(c.nome, 56),
    h('div', { class: 'corpo' }, h('div', { class: 'topo-item' }, h('span', { 'data-sem-nome': c.nome ? null : '' }, deQuemUsa(c.nome || (c.perfilDoContato ? pedacoDoPerfil(c.perfilDoContato) : `${c.autor === 'eu' ? 'Você: ' : ''}${c.ultima || c.trecho || ''}`))), h('span', { class: 'quando', 'data-quando-inteiro': '' }, quandoInteiro(c.hora || c.hora_item))),
      c.nome || c.perfilDoContato ? h('p', { class: 'trecho' }, `${c.autor === 'eu' ? 'Você: ' : ''}${c.ultima || c.trecho || ''}`) : null))))
    : [vazio('Nenhuma conversa ainda.')]));
  let conversa = null;
  let lado = null;
  const atual = todas.find((c) => c.conversa === est.conversa);
  if (atual) {
    const msgs = await pedir('conversa.mensagens', { conversa: atual.conversa });
    const corpo = [];
    let dia = null; let autor = null;
    for (const m of msgs) {
      const d = diaDe(m.hora);
      if (d !== dia) { corpo.push(h('p', { class: 'dia' }, d)); dia = d; autor = null; }
      if (m.autor !== autor) {
        const nome = m.autor === 'eu' ? 'Você' : (atual.nome || 'Contato');
        corpo.push(h('div', { class: 'grupo' }, foto(nome, 40), h('span', { class: 'grupo-nome' }, nome), h('span', { class: 'grupo-hora' }, quandoInteiro(m.hora).slice(11) || hora(m.hora))));
        autor = m.autor;
      }
      corpo.push(h('p', { class: 'balao', 'data-urn': m.urn }, m.texto));
      if (m.autor === 'eu' && m.origem) corpo.push(h('p', { class: 'balao cinza' }, m.origem === 'ia' ? `Escrita pela IA${m.editada_por ? `, editada por ${m.editada_por === 'pessoa' ? 'você' : 'um agente'}` : ''}` : 'Escrita por você'));
    }
    conversa = h('div', { class: 'msg-conversa' },
      h('div', { class: 'msg-conversa-cabeca' }, h('h2', {}, deQuemUsa(atual.nome || (atual.perfilDoContato ? pedacoDoPerfil(atual.perfilDoContato) : ''))), h('p', { class: 'cinza', 'data-conversa-campanha': '', ...FRASE_DE_ESTADO }, deQuemUsa(atual.campanha_nome || 'Fora de campanha')), h('p', { class: 'cinza', 'data-conversa-situacao': '', ...FRASE_DE_ESTADO }, ESTADO_CONVERSA[atual.estado] || atual.estado)),
      // passo 7: sai o pé com Ainda não disponível: escrever a resposta aqui (o mesmo texto em toda conversa, dizendo o que a
      // tela não faz; a Ajuda de Conversas diz que a resposta não se escreve aqui); Ver respostas esperando ok segue ao lado
      h('div', { class: 'fio', id: 'mensagens' }, ...(corpo.length ? corpo : [vazio('Sem mensagens guardadas nesta conversa.')])));
    lado = cartao({}, h('h2', { class: 'cartao-titulo' }, 'Sobre a conversa'),
      linhaInfo('people-two-outline-medium', 'Campanha', atual.campanha_nome || 'fora de campanha'),
      linhaInfo('message-outline-medium', 'Situação', ESTADO_CONVERSA[atual.estado] || atual.estado),
      h('div', { class: 'linha-de-cima' }, linhaQueAbre({ rotulo: 'Ver respostas esperando ok', attrs: { 'data-abre': 'fila › avulsas' }, onclick: () => ir('fila', { abaFila: 'avulsas' }) })));
  }
  const principal = h('section', { class: 'msg-cartao' },
    h('div', { class: 'msg-cabeca' }, h('h1', {}, 'Conversas'), h('div', { class: 'msg-busca' }, naAjuda('pesquisar-mensagens'), icone('magnifying-glass-outline-small'), busca)),
    h('div', { class: 'msg-filtros' }, naAjuda('filtros-conversas'), ...filtros.map(([id, nome]) => pilulaDeConversas({ 'aria-pressed': est.filtroConversa === id ? 'true' : 'false', onclick: () => { est.filtroConversa = id; est.conversa = null; desenhar(); } }, nome))),
    h('div', { class: 'msg-dentro' }, lista, conversa));
  // passo 3: sem conversa aberta, nem a coluna da direita (Sobre a conversa) nem o painel branco ao lado da lista: a lista
  // ocupa o cartão (a cópia da referência está com uma conversa aberta: o estado sem conversa não foi medido)
  return h('div', { class: 'pagina' }, h('div', { class: 'col-782' }, principal), lado ? h('div', { class: 'col-322 pilha-16' }, lado) : null);
}

// ---------- Registro = notificações ----------
async function telaRegistro() {
  const r = await pedir('registro');
  const quem = (s) => s.origem === 'ia' ? (s.editada_por ? `IA, editada por ${s.editada_por === 'pessoa' ? 'você' : 'um agente'}` : 'IA') : 'você';
  const filtros = [['saiu', `O que saiu ${r.saiu.length}`], ['eventos', `Acontecimentos ${r.eventos.length}`]];
  const linhas = est.filtroRegistro === 'saiu'
    ? (r.saiu.length ? r.saiu.map((s) => linhaDeLista('notificacao', 'li', {}, foto(s.nome || legivel(s.chave), 48),
      h('div', { class: 'corpo' }, h('p', {}, `${TIPO_ACAO[s.tipo] || deTraco(s.tipo)} para `, h('strong', {}, deQuemUsa(s.nome || legivel(s.chave)))),
        h('p', { class: 'via', 'data-saiu-campanha': '', 'data-apoio': 'campanha' }, deQuemUsa(s.campanha_nome || 'Fora de campanha')),
        ...(() => { const t = s.texto ? textoDaAcaoEmPalavras(s) : { frases: [], texto: '' }; return [...t.frases.map((f) => h('p', { 'data-saiu-em-palavras': '' }, f)), t.texto ? h('div', { class: 'nota' }, t.texto) : null]; })(),
        s.anexo ? h('p', { class: 'via' }, `Anexo: ${s.anexo}`) : null,
        s.tipo === 'visita' ? null : h('p', { class: 'via', 'data-apoio': 'quem' }, `Escrito por ${quem(s)}`),
        s.conta ? h('p', { class: 'via', 'data-apoio': 'conta' }, `Conta ${s.conta}`) : null),
      h('span', { class: 'hora' }, hora(s.hora)))) : [vazio('Nada saiu ainda.')])
    : (r.eventos.length ? r.eventos.slice(0, r.quantos || 120).map((e) => linhaDeLista('notificacao', 'li', {},
      h('div', { class: 'corpo' }, h('p', { 'data-evento': e.tipo }, h('strong', {}, oQueAconteceu(e))),
        e.contato_nome ? h('p', { class: 'via', 'data-evento-pessoa': '', 'data-apoio': 'pessoa' }, deQuemUsa(e.contato_nome)) : null,
        e.campanha_nome ? h('p', { class: 'via', 'data-evento-campanha': '', 'data-apoio': 'campanha' }, deQuemUsa(e.campanha_nome)) : null,
        e.tipo === 'resposta' && e.resposta_texto ? h('div', { class: 'nota', 'data-resposta-texto': '' }, e.resposta_texto) : null),
      h('span', { class: 'hora' }, hora(e.hora)))) : [vazio('Nenhum acontecimento ainda.')]);
  // ordem prospeccao-desenho-lugar-de-cada-coisa@1, passo 1: a caixa só de leitura com a planilha só aparece quando há a
  // planilha gravada, e com o nome à vista (antes, vazia à vista e com o nome só para o leitor de tela)
  const planilha = est.planilhaExportada ? areaDeTexto({ id: 'planilha', readonly: true }) : null;
  if (planilha) planilha.value = est.planilhaExportada;
  const pastaExp = campoTexto({ id: 'pasta-exportar', 'aria-label': 'Pasta da planilha', value: (await pedir('exportar.pasta')).pasta || null });
  const quantos = caixaDeEscolha({ id: 'registro-quantos' }, ...[50, 120, 500, 2000].map((n) => h('option', { value: String(n) }, `${n} mais novos`)));
  quantos.value = String([50, 120, 500, 2000].includes(r.quantos) ? r.quantos : 120);
  const esq = [
    // junção 10, passo 2 (nota do gerente à D89 (r); achado E30): o motor grava o arquivo na pasta da caixa, e a tela diz
    // o caminho inteiro de onde ele ficou; nada depende de o navegador baixar
    cartao({}, itemDaColuna({ id: 'exportar', onclick: () => ato(async () => {
      const x = await pedir('exportar.gravar', { pasta: pastaExp.value });
      est.exportado = mutanteDaTela('M-T22') ? null : x.arquivo; est.planilhaExportada = x.csv;
    }, () => (est.exportado ? `Planilha gravada em ${est.exportado}` : 'Planilha gravada.')) }, h('span', { class: 'rotulo-esq' }, 'Exportar a planilha'), icone('chevron-right-outline-small')),
    h('div', { class: 'bloco', 'data-explica': 'exportar' }, naAjuda('exportar'),
      h('label', { class: 'rotulo', for: 'pasta-exportar' }, 'Pasta da planilha'), pastaExp, naAjuda('pasta-exportar'),
      est.exportado ? h('p', { class: 'frase', id: 'exportado', 'data-exportado': '' }, quebravel(`A última planilha ficou em: ${est.exportado}`)) : null,
      planilha ? h('label', { class: 'rotulo', for: 'planilha' }, 'Planilha exportada') : null, planilha)),
    // junção 9, passo 13: quantos acontecimentos a lista mostra é escolha de quem usa
    cartao({}, h('div', { class: 'bloco', 'data-explica': 'registro-quantos' }, h('label', { class: 'rotulo', for: 'registro-quantos' }, 'Quantos acontecimentos mostrar'), quantos, naAjuda('registro-quantos'),
      h('div', { class: 'acoes bloco' }, botao('contorno-pequeno', { id: 'guardar-registro-quantos', onclick: () => ato(() => pedir('campo.definir', { campo: 'registro-quantos', valor: quantos.value }), 'Guardado: a lista mostra os acontecimentos mais novos até esse número.') }, 'Guardar')))),
  ];
  const meio = [
    cartao({}, h('div', { class: 'pilulas no-cartao' }, naAjuda('filtros-registro'), ...filtros.map(([id, nome]) => pilula({ 'aria-pressed': est.filtroRegistro === id ? 'true' : 'false', onclick: () => { est.filtroRegistro = id; desenhar(); } }, nome)))),
    cartao({}, ...listaSemODitoNaTela(h('ul', { id: est.filtroRegistro === 'saiu' ? 'registro-saiu' : 'registro-eventos', 'data-frase-funcao': 'resultado' }, ...linhas))),
  ];
  // passo 3: sem a coluna da direita, que ficava vazia; as duas com conteúdo no meio da página
  return h('div', { class: 'pagina' }, h('div', { class: 'col-216' }, ...esq), h('div', { class: 'col-552' }, ...meio));
}

// o que saiu, dito em palavras (ordem prospeccao-desenho-telas-nomes-e-textos@2, passo 9): quando o texto guardado da ação
// é um compromisso em formato de programa (o convite de agenda), a tela diz o título, quando, a duração e para quem, e o
// texto do convite vai como foi escrito
function textoDaAcaoEmPalavras(s) {
  let o = null;
  try { const v = JSON.parse(s.texto); if (v && typeof v === 'object' && !Array.isArray(v)) o = v; } catch { o = null; }
  if (!o) return { frases: [], texto: s.texto };
  const frases = [];
  if (o.titulo) frases.push(String(o.titulo));
  if (o.inicio) frases.push(`Em ${diaDe(o.inicio)}, das ${quandoInteiro(o.inicio).slice(11)}${o.fim ? ` às ${quandoInteiro(o.fim).slice(11)}` : ''}${o.duracao_minutos ? `, ${duracaoDita(o.duracao_minutos)}` : ''}.`);
  if (o.convidado) frases.push(`Para o e-mail ${o.convidado}.`);
  if (o.de) frases.push(`Muda o horário de ${quandoInteiro(o.de)}.`);
  return { frases, texto: o.texto || '' };
}
// o acontecimento dito pelo que aconteceu, com o detalhe que o motor guardou
function oQueAconteceu(e) {
  let d = {};
  try { d = typeof e.detalhe === 'string' ? JSON.parse(e.detalhe) : (e.detalhe || {}); } catch { d = {}; }
  const campo = (k) => (k in CAMPO_DA_CAMPANHA ? CAMPO_DA_CAMPANHA[k] : deTraco(k)).toLowerCase();
  if (e.tipo === 'campanha') {
    if (d.criada !== undefined) return `Campanha gravada com ${d.passos} ${d.passos === 1 ? 'passo' : 'passos'}`;
    return d.ligada ? 'Campanha ligada' : 'Campanha desligada';
  }
  if (e.tipo === 'campanha-nova') return d.ligada ? 'Campanha criada, ligada' : 'Campanha criada, desligada';
  if (e.tipo === 'campanha-editada' && d.campo) return d.apagado ? `Campanha editada: ${campo(d.campo)} apagado` : `Campanha editada: ${campo(d.campo)}`;
  if (e.tipo === 'briefing' && Array.isArray(d.campos) && d.campos.length) return `Briefing guardado: ${d.campos.map(campo).join(', ')}`;
  if (e.tipo === 'acoes-por-tipo' && d.tipos !== undefined) return `Ações por tipo de resposta guardadas (${d.tipos} ${d.tipos === 1 ? 'tipo' : 'tipos'})`;
  if (e.tipo === 'reuniao') return d.forma ? `Forma de marcar: ${(FORMA_REUNIAO[d.forma] || deTraco(d.forma)).toLowerCase()}` : 'Forma de marcar apagada';
  if (e.tipo === 'sem-aceite') return d.escolha ? `Quem não aceita: ${(SEM_ACEITE[d.escolha] || deTraco(d.escolha)).toLowerCase()}${d.dias ? `, ${d.dias} dias` : ''}` : 'Escolha para quem não aceita apagada';
  // o convite pulado diz o motivo que a linha traz (já era conexão, ou já respondeu na conversa), e não afirma um só
  if (e.tipo === 'convite-pulado') return d.motivo ? `Convite pulado: ${d.motivo === 'já era conexão' ? 'a pessoa já era conexão' : d.motivo}` : 'Convite pulado';
  // ordem prospeccao-depois-do-horario-ocupado@2, passo 7: o nome diz quem fez o que a linha conta. A linha do pedido do
  // contato que o motor grava quando ele mesmo confere na agenda o horário escolhido (a forma da conferência do programa) não
  // foi lida pela IA: o nome dela diz que o sistema conferiu, e o detalhe diz o horário e o que a agenda mostrou
  // (M-T58, defeito plantado: o nome e o detalhe da linha lida pela IA, o código de antes)
  if (e.tipo === 'pedido-do-contato' && d.forma === FORMA_DA_CONFERENCIA_DO_SISTEMA && !mutanteDaTela('M-T58')) {
    const ditos = Array.isArray(d.pedidos) ? d.pedidos.map((x) => `${x.pedido}, ${SITUACAO_CONFERIDA[x.situacao] || x.situacao}`).join('; ') : '';
    return `${CONFERIDO_PELO_SISTEMA}${ditos ? `: ${ditos}` : ''}`;
  }
  const nome = mutanteDaTela('M-T53') && e.tipo === 'revisao-segurou' ? null : EVENTO[e.tipo];
  const detalhe = detalheDaLinha(e.tipo, d);
  return `${nome || deTraco(e.tipo)}${detalhe ? `: ${detalhe}` : ''}`;
}
// o detalhe que a pessoa precisa para entender o que houve (passo 2), em palavras: o motivo da revisão, a forma lida, os
// dias pedidos e a situação de cada um, quantas tentativas, quantas pessoas voltaram
const FORMA_LIDA = { 'PEDIU': 'pediu', 'NÃO PEDIU': 'não pediu dia nem hora', 'SEM FORMA': 'a IA não respondeu na forma pedida', 'FALHA DA IA': 'a IA falhou',
  'HORÁRIO': 'escolheu um horário', NENHUM: 'não escolheu nenhum horário dos propostos', 'DEU CERTO': 'deu certo', 'TENTAR DE NOVO DEPOIS': 'tentar de novo depois',
  'PULAR ESTE PASSO': 'pular este passo', 'PARAR E AVISAR A PESSOA': 'parar e avisar você' };
// ordem prospeccao-depois-do-horario-ocupado@2, passo 7: a linha do horário escolhido conferido na agenda pelo próprio sistema
const FORMA_DA_CONFERENCIA_DO_SISTEMA = 'CONFERÊNCIA DO PROGRAMA';
const CONFERIDO_PELO_SISTEMA = 'Horário escolhido conferido na agenda pelo sistema';
const SITUACAO_CONFERIDA = { ocupado: 'ocupado', 'já passou': 'já tinha passado', 'não cabe nos horários em que a pessoa atende': 'fora dos horários em que você atende' };
const vezes = (n) => `${n} ${Number(n) === 1 ? 'vez' : 'vezes'}`;
const tentativaDita = (d) => (d.tentativa ? `, na ${d.tentativa}ª tentativa` : (d.tentativas ? `, depois de ${vezes(d.tentativas)}` : ''));
function detalheDaLinha(tipo, d) {
  const motivo = d.motivo ? `motivo: ${limpar(d.motivo)}` : '';
  const juntos = (...x) => x.filter(Boolean).map((t, i) => { const u = String(t).replace(/\.$/, ''); return i ? u.charAt(0).toUpperCase() + u.slice(1) : u; }).join('. ');
  switch (tipo) {
    case 'revisao-segurou': return juntos(`vai de forma mais contida${tentativaDita(d)}`, motivo);
    case 'revisao-pulou': return juntos(`a ação ficou ${ESTADO_ACAO.pulada[0].toLowerCase()}${d.texto_fixo ? ' (texto fixo seu)' : ''}${tentativaDita(d)}`, motivo);
    case 'revisao-passou-a-pessoa': return juntos(`a ação ficou ${ESTADO_ACAO.humano[0].toLowerCase()}${d.nao_cabe_aqui ? ' (a forma mais contida não cabe neste passo)' : ''}${tentativaDita(d)}`, motivo);
    case 'revisao-sem-forma': return juntos(d.tentativas ? `${vezes(d.tentativas)} sem uma das quatro formas` : '', motivo);
    case 'resposta-contida': return juntos(d.tipo_resposta ? `resposta do tipo ${TIPO_RESPOSTA[d.tipo_resposta] || d.tipo_resposta}, sem a ação ligada ao tipo` : '', motivo);
    case 'aviso-interpretado': return juntos(d.aviso ? `o aviso ${d.aviso}` : '', d.forma ? `a IA leu: ${FORMA_LIDA[d.forma] || String(d.forma).toLowerCase()}${d.forma === 'DEU CERTO' ? ` (a ação fica ${mutanteDaTela('M-T55') ? 'esperando-prova' : ESTADO_ACAO['esperando-prova'][0].toLowerCase()})` : ''}` : '', motivo);
    case 'deu-certo-conferido': return d.pela ? `a prova veio pela ${String(d.pela).replace(/^a /, '')}; a ação conta como ${ESTADO_ACAO.feita[0].toLowerCase()}` : '';
    case 'deu-certo-sem-prova': return d.pela ? `a prova não veio pela ${String(d.pela).replace(/^a /, '')}; a ação ficou com você` : '';
    case 'parados-por-ligacao-devolvidos': case 'parados-por-ja-conexao-devolvidos': return d.quantas !== undefined ? `${d.quantas} ${d.quantas === 1 ? 'pessoa voltou' : 'pessoas voltaram'} à fila no mesmo passo` : '';
    case 'horario-lido-pela-ia': return juntos(d.forma ? FORMA_LIDA[d.forma] || String(d.forma).toLowerCase() : '', d.horario ? `o horário ${hora(d.horario)}` : (d.lido ? `fora da lista: ${d.lido}` : ''), motivo);
    case 'pedido-do-contato': {
      const pedidos = Array.isArray(d.pedidos) ? d.pedidos.map((x) => `${x.pedido}: ${x.situacao}`).join('; ') : '';
      return juntos(d.forma ? FORMA_LIDA[d.forma] || String(d.forma).toLowerCase() : '', pedidos, Array.isArray(d.ignorados) && d.ignorados.length ? `sem data: ${d.ignorados.join(', ')}` : '', motivo);
    }
    case 'convite-agenda-pede-email-passado': return juntos(d.inicio ? `o horário ${hora(d.inicio)}` : '', motivo);
    case 'passo-barrado-de-novo': return motivo;
    case 'comunicacao-geral': return d.tamanho === 0 ? 'vazia: os textos saem sem comunicação geral' : (d.tamanho ? `${d.tamanho} caracteres` : '');
    default: return '';
  }
}

// ---------- Avisos = notificações ----------
// a data que o motor escreve no formato da máquina («2026-12-28T10:40:00-03:00») dita como dd/mm/aaaa
const datasLegiveis = (t) => String(t || '').replace(/(\d{4})-(\d{2})-(\d{2})(?:T[\d:.]+(?:[+-]\d{2}:\d{2}|Z)?)?/g, '$3/$2/$1');
const TIPO_AVISO = { verificacao: 'O LinkedIn pediu verificação', limite: 'O LinkedIn avisou limite', resposta: 'Resposta esperando você', erro: 'Erro acima do seu número', 'nota-longa': 'Nota do convite maior que o limite', 'texto-fixo': 'Texto fixo barrado pelas suas regras', 'convite-barrado': 'Convite barrado por 3 semanas', 'sem-nome': 'Mensagem parada: falta o nome da pessoa',
  'campo-nao-achado': 'Uma parte da página não foi achada', 'regra-nova': 'Regra nova esperando você', agenda: 'A agenda não foi lida', 'convite-agenda': 'Convite de agenda', 'convite-sumido': 'Convite sumiu sem a pessoa virar conexão',
  'horario-guardado': 'O prazo do horário guardado acabou', 'agenda-autorizacao-vencida': 'A autorização da agenda venceu',
  // passo 3: os avisos das rodadas de 25/11/2026 e os que ainda saíam com o nome interno
  revisao: 'A revisão passou uma ação para você', ligacao: 'A ligação com o LinkedIn falhou várias vezes', 'aviso-nao-reconhecido': 'Aviso do LinkedIn que o sistema não reconheceu',
  'recusa-da-pagina': 'O LinkedIn recusou a ação', 'anexo-tirado': 'Mensagem parada: o arquivo saiu da lista', 'caixa-sales': 'A caixa do Sales Navigator não está sendo lida',
  'campo-geral-por-comando': 'Regra geral mudada por comando', 'conversa-nao-achada': 'A conversa não foi achada' };
// o lugar onde cada aviso se resolve (o motor diz o nome do lugar em «onde»; passo 1), e a marca que o ensaio usa para achar a
// linha (as mesmas de antes, quando eram botões)
const LUGAR_DO_AVISO = {
  'fila-voltou': (a) => ir('fila', { abaFila: 'voltou' }), 'fila-sair': (a) => ir('fila', { abaFila: 'sair' }), 'fila-agenda': (a) => ir('fila', { abaFila: 'agenda' }),
  parada: (a) => ir('fila', { abaFila: 'sair' }), conversas: (a) => ir('conversas'),
  campanha: (a) => (a.campanha ? ir('campanhas', { campanha: a.campanha, abaCampanha: 'campanha' }) : ir('campanhas')),
  'campanha-pessoas': (a) => (a.campanha ? ir('campanhas', { campanha: a.campanha, abaCampanha: 'pessoas' }) : ir('campanhas')),
  'regras-aprendidas': (a) => ir('regras', { secaoRegras: 'aprendidas' }), 'regras-agenda': (a) => ir('regras', { secaoRegras: 'agenda' }),
  'regras-acesso': (a) => ir('regras', { secaoRegras: 'acesso' }), regras: (a) => ir('regras'),
};
const MARCA_DO_AVISO = { 'sem-nome': 'data-ver-sem-nome', 'campo-nao-achado': 'data-ver-aprendidas', 'regra-nova': 'data-ver-aprendidas', agenda: 'data-ver-agenda',
  'agenda-autorizacao-vencida': 'data-ver-autorizacao', 'horario-guardado': 'data-ver-guardado', 'convite-agenda': 'data-ver-convite-agenda', 'convite-sumido': 'data-ver-sumido',
  revisao: 'data-ver-voltou', ligacao: 'data-ver-voltou', 'aviso-nao-reconhecido': 'data-ver-voltou', 'recusa-da-pagina': 'data-ver-voltou' };
// o que a pessoa faz, nos tipos em que o texto do motor não traz essa parte (a linha inteira leva ao lugar onde se faz)
const FAZER_DO_AVISO = {
  revisao: 'Decida se a ação sai como está ou responda à mão.',
  ligacao: 'Confira se o Chrome está aberto, com a extensão, e se a internet responde.',
  'aviso-nao-reconhecido': 'Veja o que a página disse. Nada foi enviado de novo.',
  'recusa-da-pagina': 'Veja o que a página disse. Nada foi enviado de novo.',
  'sem-nome': 'Visite o perfil ou troque {nome} pelo nome no texto.',
};
// um aviso como a notificação da referência: título curto, de quem se trata, o que aconteceu em parágrafos curtos e o que
// a pessoa faz, e a linha inteira abre o lugar onde se resolve; o dispensar discreto só onde o sistema não vê a causa passar
const jaDito = (partes, t) => [...(partes.aconteceu || []), ...(partes.fazer || [])].some((x) => String(x || '').includes(t));
function itemDoAviso(a) {
  const partes = a.partes || { aconteceu: [a.acao], fazer: [] };
  const abre = LUGAR_DO_AVISO[a.onde] || ((x) => ir('fila'));
  const marca = MARCA_DO_AVISO[a.tipo];
  const nome = (mutanteDaTela('M-T56') && a.tipo === 'revisao' ? null : TIPO_AVISO[a.tipo]) || deTraco(a.tipo);
  const linha = notificacaoQueAbre({ 'data-abre-aviso': a.onde || 'fila', ...(marca ? { [marca]: a.id } : {}), 'aria-label': `${nome}: abrir onde se resolve`, onclick: () => abre(a) },
    h('div', { class: 'corpo' },
      h('p', { class: 'titulo-do-aviso' }, h('strong', {}, nome)),
      // passo 2: de quem e a campanha só quando o texto do aviso não os diz (nada dito duas vezes no item)
      a.contato_nome && !jaDito(partes, a.contato_nome) ? h('p', { class: 'via', 'data-aviso-de-quem': '', 'data-apoio': 'pessoa' }, deQuemUsa(a.contato_nome)) : null,
      a.campanha_nome && !jaDito(partes, a.campanha_nome) ? h('p', { class: 'via', 'data-aviso-campanha': '', 'data-apoio': 'campanha' }, deQuemUsa(a.campanha_nome)) : null,
      ...(partes.aconteceu || []).map((t) => h('p', { 'data-aviso-aconteceu': '' }, semCampoInterno(datasLegiveis(limpar(t))))),
      ...((partes.fazer && partes.fazer.length) ? partes.fazer : (FAZER_DO_AVISO[a.tipo] ? [FAZER_DO_AVISO[a.tipo]] : [])).map((t) => h('p', { class: 'sobre', 'data-aviso-o-que-fazer': a.tipo }, semCampoInterno(limpar(t))))),
    h('span', { class: 'hora' }, hora(a.hora)));
  const dispensar = a.fecha_sozinho ? null : botaoIcone({ type: 'button', 'aria-label': 'Dispensar', title: 'Dispensar', 'data-dispensar': a.id,
    onclick: () => ato(() => pedir('aviso.resolver', { id: a.id }), 'Aviso dispensado.') }, icone('xmark-outline-small'));
  return h('li', { 'data-aviso': a.id, class: 'aviso-da-lista' }, linha, dispensar);
}
async function telaAvisos() {
  const avisos = est.estado.avisos;
  // passo 6: a linha Gerenciar avisos levava a Regras › Segurança e paradas, onde nada tem esse nome: sai (o lugar continua
  // em Regras); o aviso se fecha sozinho quando a causa passa
  const esq = [];
  const meio = [cartao({}, ...listaSemODitoNaTela(h('ul', { id: 'lista-avisos', ...FRASE_DE_ESTADO }, ...(avisos.length ? avisos.map(itemDoAviso) : [vazio('Nenhum aviso.')]))))];
  // ordem prospeccao-desenho-lugar-de-cada-coisa@1, passo 3: só as colunas com conteúdo (a da esquerda e a da direita
  // ficavam vazias ao lado dos avisos); a coluna do meio, a da página de notificações medida (552), no meio da página
  return h('div', { class: 'pagina' }, esq.length ? h('div', { class: 'col-216' }, ...esq) : null, h('div', { class: 'col-552' }, ...meio));
}

// ---------- desenho ----------
// ---------- Ajuda = notificações (três colunas): como cada coisa funciona, na ordem de montar e ligar ----------
// uma explicação na Ajuda; a que o saber mais pediu fica marcada como a escolhida e vem para a vista (passo 5)
// o texto de uma explicação como a Ajuda o mostra
// defeito plantado (C26-10): a explicação das abas da Fila do dia sem dizer o que Voltou para você mostra
function textoDaAjuda(c) { return c === 'abas-fila' && mutanteDaTela('M-T45') ? AJUDA[c][1].replace(/; Voltou para você[^;]*/, '') : AJUDA[c][1]; }
function itemDaAjuda(c) {
  return linhaDeLista('notificacao', 'li', { 'data-ajuda-item': c },
    h('div', { class: 'corpo' }, h('p', {}, h('strong', {}, AJUDA[c][0])), h('p', { class: 'sobre' }, textoDaAjuda(c))));
}
// a parte da Ajuda que trata da área de onde a pessoa veio (passo 1): o que a área faz e a explicação de cada campo que a
// tela dela desenhou; vem primeiro, à vista
function parteDaArea(ctx) {
  const area = AREAS.find((a) => a.id === ctx.area);
  if (!area) return null;
  const sec = ctx.secao ? SECOES.find(([id]) => id === ctx.secao) : null;
  const chaves = ctx.chaves.filter((k) => AJUDA[k]);
  return cartao({ id: 'ajuda-da-area', 'data-ajuda-parte': ctx.area, 'data-ajuda-secao': ctx.secao || null },
    h('div', { class: 'cabeca-lista' }, h('h1', { class: 'cartao-titulo-18' }, sec ? sec[1] : area.nome)),
    h('ul', { class: 'linha-de-cima' }, linhaDeLista('notificacao', 'li', { 'data-ajuda-area-texto': ctx.area },
      h('div', { class: 'corpo' }, h('p', { class: 'sobre' }, AREA_AJUDA[ctx.area]))), ...chaves.map(itemDaAjuda),
      ...(ctx.doMotor || []).map(([titulo, texto]) => linhaDeLista('notificacao', 'li', { 'data-ajuda-do-motor': titulo },
        h('div', { class: 'corpo' }, h('p', {}, h('strong', {}, titulo)), h('p', { class: 'sobre' }, texto))))));
}
async function telaAjuda() {
  const esq = [cartao({}, h('h2', { class: 'cartao-titulo' }, 'Ir para uma área'),
      ...AREAS.filter((a) => a.id !== 'ajuda').map((a) => itemDaColuna({ 'data-ajuda-area': a.id, onclick: () => ir(a.id) }, icone(a.icone), h('span', { class: 'rotulo-esq' }, a.nome))))];
  let feitos = null;
  try { feitos = (await pedir('passos')).feitos; } catch { feitos = null; }
  const faltam = feitos ? PRIMEIROS_PASSOS.filter((x) => !feitos[x.id]).length : null;
  const primeiros = cartao({ id: 'primeiros-passos' }, h('div', { class: 'cabeca-lista' }, h('h1', { class: 'cartao-titulo-18' }, 'Primeiros passos')),
    h('p', { class: 'bloco sobre', 'data-ajuda-de': 'primeiros-passos' }, AJUDA['primeiros-passos'][1]),
    // junção 10, passo 4 (D90; nota do gerente à D89 (t)): a primeira abertura e a Ajuda dizem que o LinkedIn da pessoa
    // precisa estar em português (a frase é do motor)
    mutanteDaTela('M-T23') ? null : h('p', { class: 'bloco forte', id: 'idioma-do-linkedin', 'data-idioma': '' }, (est.estado && est.estado.idioma && est.estado.idioma.precisa) || ''),
    // junção 11, passo 5 (C20-20; nota à P62): o guia de uso que vai com o aplicativo diz o que convidar e escrever abrem
    mutanteDaTela('M-T29') ? null : h('div', { class: 'bloco', id: 'abre-o-perfil-na-ajuda' }, h('p', { class: 'forte', 'data-nome-de-grupo': '' }, 'Convidar e escrever abrem o perfil'),
      ...['convite', 'mensagem', 'acompanhamento'].map((t) => h('p', { class: 'ajuda', 'data-abre-perfil-ajuda': t }, ABRE_O_PERFIL[t]))),
    h('p', { class: 'bloco forte', id: 'passos-faltam' }, feitos ? (faltam ? `Faltam ${faltam} de ${PRIMEIROS_PASSOS.length}.` : `Os ${PRIMEIROS_PASSOS.length} estão feitos.`) : 'Não deu para ler agora o que já está feito.'),
    h('ul', { class: 'linha-de-cima' }, ...PRIMEIROS_PASSOS.map((x) => {
      const feito = feitos ? !!feitos[x.id] : null;
      return linhaDeLista('notificacao', 'li', { 'data-primeiro-passo': x.id, 'data-feito': feito === null ? 'nao-sei' : (feito ? 'sim' : 'nao') },
        h('div', { class: 'corpo' }, h('p', {}, h('strong', {}, `${x.titulo} (passo ${x.passo} da Ajuda)`)),
          h('p', { class: 'sobre', 'data-passo-situacao': x.id }, feito === null ? 'Não sei se está feito.' : (feito ? 'Feito.' : 'Falta fazer.')),
          h('p', { class: 'sobre' }, x.faz),
          h('p', { class: 'sobre', 'data-passo-ia': x.id }, `O que a sua IA pode fazer: ${x.ia}`),
          h('div', { class: 'acoes bloco' }, botao('contorno-pequeno', { 'data-ir-passo': x.id, onclick: () => ir(x.ir[0], { ...x.ir[1] }) }, feito ? 'Ver' : 'Fazer agora'))));
    })));
  const meio = [est.ajudaDe ? parteDaArea(est.ajudaDe) : null, primeiros,
    ...PASSOS_DA_AJUDA.map(([titulo, onde, chaves], k) => cartao({ 'data-passo-ajuda': k + 1 },
      k === 0 ? h('div', { class: 'cabeca-lista' }, h('h1', { class: 'cartao-titulo-18' }, 'Como montar e ligar uma campanha')) : null,
      h('h2', { class: 'cartao-titulo' }, `${k + 1}. ${titulo}`),
      h('p', { class: 'bloco sobre' }, onde),
      h('ul', { class: 'linha-de-cima' }, ...chaves.map(itemDaAjuda)))),
    // toda explicação que não está num passo (cada uma continua alcançável aqui)
    cartao({ 'data-outras-explicacoes': '' }, h('h2', { class: 'cartao-titulo' }, 'Outras explicações'),
      h('ul', { class: 'linha-de-cima' }, ...Object.keys(AJUDA).filter((k) => !PASSOS_DA_AJUDA.some(([, , ks]) => ks.includes(k))).map(itemDaAjuda))),
    cartao({}, h('h2', { class: 'cartao-titulo' }, 'O que cada área faz'), h('ul', { class: 'linha-de-cima' }, ...AREAS.filter((a) => a.id !== 'ajuda').map((a) => linhaDeLista('notificacao', 'li', { 'data-ajuda-area-texto': a.id },
      h('div', { class: 'corpo' }, h('p', {}, h('strong', {}, deQuemUsa(a.nome))), h('p', { class: 'sobre' }, AREA_AJUDA[a.id]))))))];
  // passo 3: sem a coluna da direita, que ficava vazia
  return h('div', { class: 'pagina' }, h('div', { class: 'col-216' }, ...esq), h('div', { class: 'col-552 pilha-16' }, ...meio));
}

const TELAS = { fila: telaFila, campanhas: telaCampanhas, contatos: telaContatos, regras: telaRegras, conversas: telaConversas, registro: telaRegistro, avisos: telaAvisos, ajuda: telaAjuda };

async function desenhar() {
  const tela = document.getElementById('tela');
  document.body.dataset.area = est.area;
  document.body.dataset.pronto = 'nao';
  if (!tela.childElementCount) tela.replaceChildren(h('div', { class: 'pagina' }, cartao({}, h('p', { class: 'carregando' }, 'Carregando…'))));
  try {
    est.estado = await pedir('estado');
    CHAVES_DA_TELA.clear(); EXPLICACOES_DO_MOTOR.clear();
    // a busca e a chave Sistema estão no alto de toda tela: a explicação delas vale em toda parte da Ajuda
    naAjuda('busca'); naAjuda('parar');
    desenharTopo(est.estado);
    const corpo = await TELAS[est.area]();
    const faixas = faixasDeCima(est.estado);
    // nas Regras (cópia das configurações) os recados ficam na coluna do meio, como os cartões
    if (faixas && corpo.querySelector('.config-meio')) { faixas.className = 'config-faixas'; corpo.querySelector('.config-meio').prepend(faixas); tela.replaceChildren(corpo); }
    else tela.replaceChildren(...[faixas, corpo].filter(Boolean));
    ajustarTodas(tela);
  } catch (e) {
    desenharTopo(est.estado);
    tela.replaceChildren(h('div', { class: 'pagina' }, h('div', { class: 'col-792' }, cartao({}, recado(true, { id: 'erro-tela' }, `Não deu certo abrir esta tela: ${e.message}`),
      h('div', { class: 'bloco' }, botao('contorno-pequeno', { onclick: () => desenhar() }, 'Tentar de novo'))))));
  }
  if (!est.noAto) document.body.dataset.pronto = 'sim';
}

// as rotinas que rodam sozinhas: a última vez de cada uma, posta em dia à vista sem redesenhar a tela (o que a pessoa
// está digitando não se perde)
setInterval(async () => {
  if (document.hidden || !document.querySelector('[data-rotina-ultima], [data-hoje-rotina]')) return;
  let e; try { e = await pedir('estado'); } catch { return; }
  est.estado = { ...est.estado, rotinas: e.rotinas };
  for (const x of e.rotinas) {
    const u = document.querySelector(`[data-rotina-ultima="${x.nome}"]`); if (u) u.textContent = ultimaDaRotina(x);
  }
}, 15000);

// a folha de amostras (ordem prospeccao-desenho-regras-e-componentes@1): só pelo endereço terminado em #amostras, que
// nenhum menu mostra; serve ao ensaio e a quem mexer na tela. Mostra cada papel de letra e de cor da casa das regras
// (lidos da própria folha gerada) e cada componente do catálogo nos estados que se veem parados (parado, escolhido, sem
// poder mexer, ligado e desligado), montados pelas mesmas funções e com a mesma folha de estilo; ao passar o mouse, ao
// clicar e com foco, o ensaio força os estados e guarda uma imagem de cada.
function folhaDeAmostras() {
  const vars = [];
  for (const f of document.styleSheets) { let rs = []; try { rs = [...f.cssRules]; } catch { /* folha de fora */ } for (const r of rs) if (r.selectorText === ':root') for (const k of r.style) if (k.startsWith('--')) vars.push(k); }
  const letras = [...new Set(vars.filter((v) => v.startsWith('--letra-') && v.endsWith('-tamanho')).map((v) => v.slice(8, -8)))];
  const cores = vars.filter((v) => v.startsWith('--cor-'));
  const amostraLetra = (nome) => { const el = h('p', { class: 'bloco' }, `${nome}: Prospecção de exemplo`);
    for (const [prop, k] of [['font-size', 'tamanho'], ['line-height', 'entrelinha'], ['font-weight', 'peso']]) el.style.setProperty(prop, `var(--letra-${nome}-${k})`); return el; };
  const amostraCor = (v) => { const q = h('span', { class: 'amostra-cor', 'aria-hidden': 'true' }); q.style.setProperty('background-color', `var(${v})`);
    return h('div', { class: 'amostra-linha' }, q, h('span', { class: 'sobre' }, v.slice(6))); };
  const titulo = (t) => h('h2', { class: 'cartao-titulo' }, t);
  const nada = () => null;
  return h('div', { class: 'pagina' }, h('div', { class: 'col-792' },
    cartao({}, titulo('Letra'), ...letras.map(amostraLetra)),
    cartao({}, titulo('Cor'), h('div', { class: 'bloco amostra-grade' }, ...cores.map(amostraCor))),
    cartao({}, titulo('Botões'),
      h('div', { class: 'acoes bloco' }, botao('principal', { onclick: nada }, 'Principal'), botao('contorno', { onclick: nada }, 'Contorno'), botao('discreto', { onclick: nada }, 'Discreto'), botaoIcone({ 'aria-label': 'Ajustes', onclick: nada }, icone('gear-outline-medium')), link({ onclick: nada }, 'Saiba mais')),
      h('div', { class: 'acoes bloco' }, botao('principal-pequeno', { onclick: nada }, 'Principal pequeno'), botao('contorno-pequeno', { onclick: nada }, 'Contorno pequeno'), botao('discreto-pequeno', { onclick: nada }, 'Discreto pequeno')),
      h('div', { class: 'acoes bloco' }, botao('principal', { disabled: true }, 'Sem poder mexer'), botao('contorno', { disabled: true }, 'Sem poder mexer'))),
    cartao({}, titulo('Interruptor'),
      linhaDeAjuste('div', {}, h('div', { class: 'rotulo-cfg' }, h('p', {}, 'Desligado')), interruptor({ ligado: false, rotulo: 'Desligado', aoMudar: nada })),
      linhaDeAjuste('div', {}, h('div', { class: 'rotulo-cfg' }, h('p', {}, 'Ligado')), interruptor({ ligado: true, rotulo: 'Ligado', aoMudar: nada })),
      linhaDeAjuste('div', {}, h('div', { class: 'rotulo-cfg' }, h('p', {}, 'Sem poder mexer')), interruptor({ ligado: false, rotulo: 'Sem poder mexer', disabled: true, aoMudar: nada }))),
    cartao({}, titulo('Linha que abre e linha de informação'),
      linhaQueAbre({ ic: 'eye-outline-medium', rotulo: 'Linha que abre', valor: 'valor de agora', onclick: nada }),
      linhaQueAbre({ rotulo: 'Linha que abre sem valor', onclick: nada }),
      linhaDeInformacao('person-outline-medium', 'Linha de informação', 'valor')),
    cartao({}, titulo('Abas e pílulas'),
      h('div', { class: 'abas', role: 'tablist' }, aba({ 'aria-selected': 'true', onclick: nada }, 'Escolhida'), aba({ 'aria-selected': 'false', onclick: nada }, 'Outra aba')),
      h('div', { class: 'pilulas' }, pilula({ 'aria-pressed': 'true', onclick: nada }, 'Escolhida 4'), pilula({ 'aria-pressed': 'false', onclick: nada }, 'Outra 2')),
      h('div', { class: 'msg-filtros' }, pilulaDeConversas({ 'aria-pressed': 'true', onclick: nada }, 'Escolhida'), pilulaDeConversas({ 'aria-pressed': 'false', onclick: nada }, 'Outra'))),
    cartao({}, titulo('Campos'),
      h('div', { class: 'bloco' }, h('label', { class: 'rotulo', for: 'amostra-campo' }, 'Campo'), campoTexto({ id: 'amostra-campo', placeholder: 'Dica do campo' }), h('span', { class: 'ajuda' }, 'Frase de apoio abaixo do campo.')),
      h('div', { class: 'bloco' }, h('label', { class: 'rotulo', for: 'amostra-sem' }, 'Campo sem poder mexer'), campoTexto({ id: 'amostra-sem', value: 'Valor', disabled: true })),
      h('div', { class: 'bloco' }, h('label', { class: 'rotulo', for: 'amostra-area' }, 'Área de texto'), areaDeTexto({ id: 'amostra-area' }, 'Texto de várias linhas.')),
      h('div', { class: 'bloco' }, h('label', { class: 'rotulo', for: 'amostra-escolha' }, 'Caixa de escolha'), caixaDeEscolha({ id: 'amostra-escolha' }, h('option', {}, 'Primeira opção'), h('option', {}, 'Segunda opção'))),
      h('div', { class: 'bloco amostra-linha' }, caixaDeMarcar({ id: 'amostra-marcar', checked: true }), h('label', { for: 'amostra-marcar' }, 'Caixa de marcar'))),
    cartao({}, titulo('Recado, estado vazio e linha de lista'), recado(false, {}, 'Recado do que acabou de acontecer.'), recado(true, {}, 'Recado de erro.'), vazio('Nada aqui ainda.'),
      h('ul', {}, linhaDeLista('convite', 'li', {}, foto('Ana Fictícia', 72), h('div', { class: 'corpo' }, h('p', { class: 'sobre' }, 'Linha de cima'), h('p', { class: 'frase' }, h('strong', {}, 'Ana Fictícia'), ' recebe um convite'))))),
    cartao({}, titulo('Itens de navegação'), itemDaColuna({ 'aria-current': 'true', onclick: nada }, icone('eye-outline-medium'), h('span', { class: 'rotulo-esq' }, 'Item escolhido')), itemDaColuna({ onclick: nada }, icone('person-outline-medium'), h('span', { class: 'rotulo-esq' }, 'Item')))));
}

if (location.hash === '#amostras') {
  desenharTopo(null);
  document.getElementById('tela').replaceChildren(folhaDeAmostras());
  document.body.dataset.pronto = 'sim';
} else {
  montarBusca();
  // na primeira abertura depois de instalar, a tela abre na Ajuda, nos primeiros passos (e fica marcado que já apareceram)
  (async () => {
    try {
      const p = await pedir('passos');
      if (!p.visto) { est.area = 'ajuda'; est.primeiraAbertura = true; await pedir('passos.visto'); }
    } catch { /* sem a leitura, abre como sempre */ }
    desenhar();
  })();
}
