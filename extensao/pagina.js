// Roteiro de página da extensão: lê e age SÓ quando o roteiro de fundo (sw.js) pede, e só na aba em que
// roda. Acha cada campo pelo rótulo, pelo papel, pelo texto do botão, pelo endereço do link e por
// identificador estável (o `data-event-urn` de cada mensagem); NUNCA por classe embaralhada. Na área de
// mensagens a medida da página de verdade (19/11/2026) deu os nomes legíveis «msg-…»: onde a medida só
// deu esse nome, ele é a forma de achar (nome legível medido, não classe embaralhada); onde há rótulo ou
// papel, o nome legível entra como SEGUNDA opção, marcada «segunda opção».
//
// Não lê cookie, senha nem a rede; não finge para a página que a aba está à vista; não esconde da página
// que há um programa agindo. Decide pelo estado observado (o lugar apareceu dentro do prazo ou não), nunca
// pela visibilidade da aba. Toda leitura que não acha o lugar onde a coisa mora devolve falha com o motivo;
// lista vazia só quando o lugar foi achado e está vazio.
(() => {
  if (globalThis.__prospeccaoPagina) return;
  globalThis.__prospeccaoPagina = true;

  const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));
  const limpo = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  const texto = (el) => limpo(el ? el.textContent : '');
  // O corpo de uma mensagem lido como a pessoa o vê (0.17.3; medida de 24/11/2026): na página de verdade as linhas do
  // corpo são nós de texto separados por `<br>`, sem espaço entre eles, e `textContent` cola as palavras («sistema.Nome,»).
  // Aqui o `<br>` e o começo e o fim de um elemento de bloco contam como espaço; comentário não conta; o resto é o texto
  // dos nós, como em `texto()`. Não usa `innerText` (depende do desenho da página, que muda com o estilo e com a
  // aba escondida): só a árvore de nós, igual no Chrome de verdade e no dos testes.
  const BLOCOS = new Set(['P', 'DIV', 'LI', 'UL', 'OL', 'BLOCKQUOTE', 'PRE', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'SECTION',
    'ARTICLE', 'HEADER', 'FOOTER', 'TABLE', 'TR', 'TD', 'TH', 'DL', 'DT', 'DD', 'FIGURE', 'FIGCAPTION', 'ADDRESS', 'HR']);
  function textoVisto(el) {
    if (!el) return '';
    const partes = [];
    const andar = (n) => {
      if (n.nodeType === Node.TEXT_NODE) { partes.push(n.data); return; }
      if (n.nodeType !== Node.ELEMENT_NODE) return;   // comentário e o resto: nada
      const tag = n.tagName.toUpperCase();
      if (tag === 'BR') { partes.push(' '); return; }
      if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'TEMPLATE') return;
      const bloco = BLOCOS.has(tag);
      if (bloco) partes.push(' ');
      for (const f of n.childNodes) andar(f);
      if (bloco) partes.push(' ');
    };
    for (const f of el.childNodes) andar(f);
    return limpo(partes.join(''));
  }
  const falha = (tipo, motivo) => ({ falha: tipo, motivo });
  const naoAchei = (onde) => falha('nao_achei', 'não achei na página: ' + onde);

  // ---------- as regras aprendidas (itens 86 e 87) ----------
  // O motor manda a regra em uso de cada campo (`usar_regras`, guardada pelo roteiro de fundo) e o roteiro de fundo a
  // passa em toda pergunta a esta página; sem regra aprendida, vale a do programa. A forma é a do motor
  // (`motor/src/regras.rs`; `acesso::achar_pela_regra`): «tag» ou «tag[atributo=valor]» (valor entre aspas ou não;
  // «tag[atributo]» quer o atributo vazio); vale o primeiro elemento que casa, na ordem do documento, dentro da raiz.
  // Campo que não se acha (pela regra em uso ou pela do programa) volta como `nao_achei` com «campo «<campo>»: …», que o
  // motor lê para pedir o conserto à IA.
  let REGRAS = {};
  const CAMPOS_DE_REGRA = ['perfil.nome', 'perfil.cargo', 'conversa.hora', 'perfil.convidar', 'conversa.escrever'];
  function lerRegra(regra) {
    const r = String(regra || '').trim();
    const i = r.indexOf('[');
    const tag = (i < 0 ? r : r.slice(0, i)).trim().toLowerCase();
    if (!/^[a-z][a-z0-9-]*$/.test(tag)) return null;
    if (i < 0) return { tag, attr: null, valor: null };
    const dentro = r.slice(i + 1).replace(/\]+$/, '');
    const j = dentro.indexOf('=');
    const attr = (j < 0 ? dentro : dentro.slice(0, j)).trim();
    const valor = j < 0 ? '' : dentro.slice(j + 1).trim().replace(/^"+|"+$/g, '');
    if (!/^[A-Za-z_:][A-Za-z0-9_:.-]*$/.test(attr)) return null;
    return { tag, attr, valor };
  }
  function pelaRegra(raiz, regra) {
    const r = lerRegra(regra);
    if (!r || !raiz) return null;
    return Array.from(raiz.querySelectorAll(r.tag)).find((x) => !r.attr || x.getAttribute(r.attr) === r.valor) || null;
  }
  const regraDe = (campo) => (typeof REGRAS[campo] === 'string' && REGRAS[campo].trim()) || null;
  const faltaCampo = (campo, detalhe) => falha('nao_achei', `campo «${campo}»: ${detalhe}`);
  const textoNaCaixa = (c) => (c && c.tagName === 'TEXTAREA' ? c.value : (c ? c.innerText : ''));
  // a chave do perfil numa forma só (vigésima medida): decodificada, em minúsculas, em NFC
  const chaveDe = (seg) => { let x = String(seg || ''); try { x = decodeURIComponent(x); } catch (_) { /* fica */ } return x.normalize('NFC').toLowerCase(); };

  async function ate(cond, prazoMs, passo = 100) {
    const fim = Date.now() + prazoMs;
    for (;;) {
      const v = cond();
      if (v) return v;
      if (Date.now() >= fim) return null;
      await espera(passo);
    }
  }

  // ---------- a raiz separada da bolha (medido: #interop-outlet, raiz aberta; só nas páginas com bolha) ----------
  function raizMensagens() {
    const fora = document.getElementById('interop-outlet');
    return fora && fora.shadowRoot ? fora.shadowRoot : null;
  }
  // a área da bolha está carregada quando a raiz tem a caixa, uma mensagem, um item de conversa ou o nome legível
  function areaCarregada() {
    const r = raizMensagens();
    if (!r) return false;
    return !!(r.querySelector('[role="textbox"], [data-event-urn], a[href*="/messaging/thread/"]')
      || r.querySelector('[class*="msg-"]'));   // segunda opção: nome legível medido
  }

  // ---------- leitura de mensagens (página da conversa e bolha) ----------
  // décima nona medida: a mensagem só com anexo não tem corpo; o `p` do nome do arquivo (dentro do botão do anexo) não é
  // o corpo
  function corpoDa(m) {
    return Array.from(m.querySelectorAll('p')).find((p) => !p.closest('button'))
      || m.querySelector('.msg-s-event-listitem__body'); // segunda opção
  }
  // décima nona medida: o anexo da mensagem enviada é um BOTÃO sem rótulo com o nome (`p`), o tamanho e «Baixar»
  function anexoDa(m) {
    const b = Array.from(m.querySelectorAll('button')).find((x) => /Baixar/.test(texto(x)) && x.querySelector('p'));
    if (b) return texto(b.querySelector('p'));
    const f = m.querySelector('.ui-attachment__filename'); // segunda opção: nome legível medido
    if (f) return texto(f);
    const g = m.querySelector('[role="group"][aria-label^="Anexo: "]'); // a forma antiga, suposta (bolha)
    return g ? g.getAttribute('aria-label').slice('Anexo: '.length) : null;
  }
  // medida de 24/11/2026 (0.17.5; vigésimo segundo acréscimo): a imagem enviada é um `img` de classe
  // `msg-s-event-listitem__image` dentro de um botão cujo texto é a frase da pré-visualização; não há «Baixar», nome de
  // arquivo, `.ui-attachment__filename` nem grupo «Anexo: ». A imagem não tem nome na página, e nenhum se inventa.
  const FRASE_DA_IMAGEM = 'Clique ou pressione Enter para exibir na pré-visualização da imagem';
  function imagemDa(m) {
    const b = Array.from(m.querySelectorAll('button')).find((x) => texto(x) === FRASE_DA_IMAGEM && x.querySelector('img'));
    if (b) return b.querySelector('img');
    return m.querySelector('img.msg-s-event-listitem__image'); // segunda opção: nome legível medido
  }
  // o anexo pedido é imagem: pelo tipo («image/…») ou, sem tipo de imagem, pela extensão do nome (escolha: o que a página
  // de verdade faz com cada tipo de arquivo só foi medido com imagem e com PDF)
  function eImagem(anexo) {
    if (!anexo) return false;
    if (String(anexo.tipo || '').toLowerCase().startsWith('image/')) return true;
    return /\.(png|jpe?g|gif|webp|bmp)$/i.test(String(anexo.nome || ''));
  }
  // ---------- a hora da mensagem (oitava e décima terceira medidas) ----------
  // Medido: a hora mora na hora do grupo de mensagens (`.msg-s-message-group__timestamp`, uma por grupo,
  // «15:47»), o dia no título do dia (`.msg-s-message-list__time-heading`, «HOJE»), e a mensagem enviada traz
  // o indicador «Enviado em <dd/mm/aaaa> às <hh:mm>». Décima terceira medida: cada mensagem é um
  // `div[data-event-urn]` dentro de um `li.msg-s-message-list__event`; a hora do grupo fica DENTRO do item da
  // PRIMEIRA mensagem do grupo e DEPOIS do elemento da mensagem; as mensagens seguintes do grupo têm item próprio
  // sem hora e valem a do item anterior que tem. A regra: o item da mensagem e, para trás, os itens irmãos
  // anteriores, até o primeiro com a hora do grupo (sem passar do título do dia). «O último grupo antes da
  // mensagem» (0.6.0) pegava o grupo anterior. Sai no formato do motor (aaaa-mm-ddThh:mm:00±hh:mm) quando a
  // data é conhecida (indicador, atributo datetime, «Hoje», «Ontem» ou «<d> de <mês> [de <aaaa>]»); senão, o
  // texto da página («<dia> <hh:mm>»); vazio só quando a mensagem não está num item da lista com hora.
  const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const dois = (n) => String(n).padStart(2, '0');
  function fuso() {
    const m = -new Date().getTimezoneOffset();
    return (m >= 0 ? '+' : '-') + dois(Math.floor(Math.abs(m) / 60)) + ':' + dois(Math.abs(m) % 60);
  }
  // 0.17.6 (vigésimo terceiro acréscimo (cf); medida de 24/11/2026): o título do dia de mensagens antigas traz o mês
  // abreviado («15 DE FEV. DE 2024»; no texto do nó, «15 de fev. de 2024»). O mês se lê por extenso ou abreviado, com ou
  // sem o ponto, em maiúsculas ou minúsculas. Medidas: jan., fev., jul., ago., set., nov.; as outras seis, supostas.
  const MESES_ABREVIADOS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  function numeroDoMes(nome) {
    const n = String(nome || '').toLowerCase().replace(/\.$/, '');
    const i = MESES.indexOf(n);
    return i >= 0 ? i : MESES_ABREVIADOS.indexOf(n);
  }
  function dataDoDia(rotulo) {
    const r = limpo(rotulo).toLowerCase();
    const d = new Date();
    if (r === 'hoje') return `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}`;
    if (r === 'ontem') { d.setDate(d.getDate() - 1); return `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}`; }
    const m = /^(\d{1,2}) de ([a-zç]+\.?)(?: de (\d{4}))?$/.exec(r);
    const mes = m ? numeroDoMes(m[2]) : -1;
    if (mes >= 0) return `${m[3] || d.getFullYear()}-${dois(mes + 1)}-${dois(m[1])}`;
    return null;
  }
  function antes(a, b) { return !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING); }
  function ultimoAntes(lista, m) { let x = null; for (const el of lista) { if (antes(el, m)) x = el; else break; } return x; }
  function horaDoGrupo(m) {
    let li = m.closest('li.msg-s-message-list__event') || m.closest('li');
    while (li) {
      if (li.classList.contains('msg-s-message-list__time-heading')) return null;
      const t = li.querySelector('.msg-s-message-group__timestamp');
      if (t) return t;
      li = li.previousElementSibling;
    }
    return null;
  }
  function horaDa(m, raiz) {
    const ind = indicadorEnviado(m);
    const tit = ind && (ind.getAttribute('title') || '');
    const e = /Enviado em (\d{2})\/(\d{2})\/(\d{4}) às (\d{2}):(\d{2})/.exec(tit || '');
    if (e) return `${e[3]}-${e[2]}-${e[1]}T${e[4]}:${e[5]}:00${fuso()}`;
    const regra = regraDe('conversa.hora');
    if (regra) {
      // a hora pela regra em uso: no item da mensagem ou, para trás, nos itens irmãos do mesmo dia (a hora do grupo)
      for (let li = m.closest('li'); li; li = li.previousElementSibling) {
        if (li.classList.contains('msg-s-message-list__time-heading')) break;
        const x = pelaRegra(li, regra);
        if (x) return x.getAttribute('datetime') || x.getAttribute('data-quando') || '';
      }
      return '';
    }
    const g = horaDoGrupo(m);
    if (!g) return '';
    const dt = g.getAttribute('datetime');
    if (dt && /^\d{4}-\d{2}-\d{2}T/.test(dt)) return dt;
    const hm = /(\d{1,2}):(\d{2})/.exec(texto(g));
    if (!hm) return texto(g);
    const dia = ultimoAntes(Array.from(raiz.querySelectorAll('.msg-s-message-list__time-heading')), m);
    const data = dia && dataDoDia(texto(dia));
    if (data) return `${data}T${dois(hm[1])}:${hm[2]}:00${fuso()}`;
    return limpo(`${dia ? texto(dia) : ''} ${dois(hm[1])}:${hm[2]}`);
  }
  function lerMensagens(raiz) {
    return Array.from(raiz.querySelectorAll('[data-event-urn]')).map((m) => {
      const hora = horaDa(m, raiz);
      return {
        urn: m.getAttribute('data-event-urn'),
        // medido: a mensagem do outro tem a classe estável «msg-s-event-listitem--other» no mesmo elemento
        do_contato: m.classList.contains('msg-s-event-listitem--other'),
        texto: textoVisto(corpoDa(m)),
        hora,
        anexo: anexoDa(m),
        // 0.17.5 (medida de 24/11/2026): a mensagem com imagem é mensagem com anexo, sem nome (o `anexo` fica nulo)
        imagem: !!imagemDa(m),
        enviada: !!indicadorEnviado(m),
      };
    });
  }
  // medido: o indicador de envio tem o título «Enviado em <data> às <hora>»
  function indicadorEnviado(m) {
    return m.querySelector('[title^="Enviado em"]')
      || m.querySelector('.msg-s-event-with-indicator__sending-indicator--sent'); // segunda opção
  }

  // ---------- busca de pessoas ----------
  function grauDoTexto(t) {
    if (t.includes('Conexão de 1º grau')) return 1;
    if (t.includes('Conexão de 2º grau')) return 2;
    if (t.includes('Conexão de 3º+ grau')) return 3;
    return null;
  }
  function tituloDoBloco(raiz, excluir) {
    // o primeiro bloco só de texto que não é o nome, o grau nem um botão
    for (const d of raiz.querySelectorAll('div')) {
      if (!d.childNodes.length) continue;
      if (Array.from(d.childNodes).every((n) => n.nodeType === 3) && !excluir.includes(texto(d))) return texto(d);
    }
    return '';
  }
  async function lerBusca() {
    // a lista de resultados, ou o aviso de que não há resultado; nenhum dos dois no prazo = não achei
    const achado = await ate(() => document.querySelector('main ul[role="list"]')
      || (/Nenhum resultado/.test(texto(document.querySelector('main'))) ? 'vazio' : null), 5000);
    if (!achado) return naoAchei('a lista de resultados da busca');
    const out = [];
    for (const ul of document.querySelectorAll('main ul[role="list"]')) {
      for (const li of ul.querySelectorAll(':scope > li')) {
        const a = li.querySelector('a[href*="/in/"]');
        if (!a) continue;
        const nome = texto(a);
        out.push({ nome, perfil_url: new URL(a.getAttribute('href'), location.href).href,
          grau: grauDoTexto(li.textContent), titulo: tituloDoBloco(li, [nome]) });
      }
    }
    return out;
  }

  // ---------- perfil (décima quinta medida) ----------
  // O perfil novo NÃO tem título de primeiro nível: o nome está num título de segundo nível dentro da PRIMEIRA
  // seção de main e no título da página («<nome> | LinkedIn»). Os dois têm de bater; se não baterem (ou faltar
  // um), «não achei» com o motivo, nunca um nome errado. A primeira seção traz, em linhas: nome, grau («· 1º»),
  // cargo, local, «Dados de contato», empresa, escola, seguidores, conexões. Com a aba escondida só carregaram o
  // cartão do topo e «Atividades»: parte que não apareceu sai em `nao_carregou` (e o campo dela `null`), nunca
  // vazia como se não existisse (a página não diz se a parte não carregou ou não existe: as duas saem assim).
  function primeiraSecao() { return document.querySelector('main section'); }
  function nomeNoTitulo() {
    const t = limpo(document.title).replace(/^\(\d+\+?\)\s*/, '');   // «(15) …»: o número de avisos, se houver
    const m = /^(.+) \| LinkedIn$/.exec(t);
    return m ? m[1] : null;
  }
  function lerNome() {
    const sec = primeiraSecao();
    const regra = regraDe('perfil.nome');
    if (regra) {
      // o nome pela regra em uso (item 86); confere com o título da página, como o do programa
      const el = pelaRegra(document.querySelector('main') || document, regra);
      if (!el || !texto(el)) return { erro: `a regra em uso (${regra}) não achou o nome do dono do perfil`, campo: sec ? 'perfil.nome' : null };
      const nome = texto(el);
      const tit = nomeNoTitulo();
      if (tit !== nome) return { erro: `a regra em uso (${regra}) achou «${nome}», que não é o nome do dono do perfil (o título da página diz «${limpo(document.title)}»)`, campo: 'perfil.nome' };
      return { nome, sec: el.closest('section') || sec, h2: el };
    }
    const h2 = sec && sec.querySelector('h2');
    // com a primeira seção na página e sem o nome nela, o campo do nome não foi achado (a regra do programa)
    if (!h2 || !texto(h2)) return { erro: 'o nome do perfil (sem título de segundo nível na primeira seção de main)', campo: sec ? 'perfil.nome' : null };
    const nome = texto(h2);
    const tit = nomeNoTitulo();
    if (tit !== nome) return { erro: `o nome do perfil: o título de segundo nível da primeira seção («${nome}») não bate com o título da página («${limpo(document.title)}»)` };
    return { nome, sec, h2 };
  }
  const semNome = (n) => (n.campo ? faltaCampo(n.campo, n.erro) : naoAchei(n.erro));
  async function nomeDoPerfil(prazo = 5000) {
    let ultimo = null;
    const r = await ate(() => { ultimo = lerNome(); return ultimo.nome ? ultimo : null; }, prazo);
    return r || ultimo;
  }
  const GRAUS = { '1º': 1, '2º': 2, '3º': 3, '3º+': 3 };
  const TEXTO_DE_GRAU = /^[·•]\s*(1º|2º|3º\+?)$/;
  const SO_PONTO = /^[·•|]$/;
  // as folhas do topo: as folhas com texto da primeira seção, na ordem, depois do nome, fora de botões
  function folhasDoTopo(sec, h2) {
    return Array.from(sec.querySelectorAll('*'))
      .filter((x) => !x.children.length && texto(x) && x !== h2 && !h2.contains(x) && !x.closest('button'));
  }
  // Décima sexta medida: o texto «aparece na tela» quando tem caixa desenhada de mais de 1 px e não está oculto
  // pelo estilo (a forma de texto só para leitor de tela: 1 px, recortado). Lido pelo estilo calculado, que vale
  // com a aba escondida.
  function aparece(el) {
    if (!el.isConnected) return false;
    for (let x = el; x && x.nodeType === 1; x = x.parentElement) {
      const cs = getComputedStyle(x);
      if (cs.display === 'none' || cs.visibility === 'hidden' || cs.visibility === 'collapse') return false;
      if (cs.clip && cs.clip !== 'auto' && /rect\(0(px)?,? 0(px)?,? 0(px)?,? 0(px)?\)/.test(cs.clip)) return false;
      if (cs.clipPath && /inset\(50%\)/.test(cs.clipPath)) return false;
    }
    const r = el.getBoundingClientRect();
    return r.width > 1 && r.height > 1;
  }
  // Décima sexta medida: o topo traz DOIS textos de grau («· 1º» e «• 2º»), um deles que não aparece na tela. O grau
  // é o do texto que aparece; se nenhum ou mais de um (com graus diferentes) aparece, não se sabe: null.
  function grauVisivel(folhas) {
    const vistos = new Set(folhas.filter((x) => TEXTO_DE_GRAU.test(texto(x)) && aparece(x))
      .map((x) => GRAUS[texto(x).replace(/^[·•]\s*/, '')]));
    return vistos.size === 1 ? [...vistos][0] : null;
  }
  // Cargo e local pelas folhas medidas (décima sexta medida: nome, os dois textos de grau, cargo, empresa como link,
  // local, ponto, «Dados de contato»): tirados os textos de grau e os pontos soltos, o cargo é a primeira folha fora
  // de link e o local é a última fora de link antes de «Dados de contato» (sem ela, só o cargo).
  function topoDoPerfil(sec, h2) {
    const fs = folhasDoTopo(sec, h2);
    const grau = grauVisivel(fs);
    const ic = fs.findIndex((x) => texto(x) === 'Dados de contato');
    const antes = (ic >= 0 ? fs.slice(0, ic) : fs).filter((x) => !TEXTO_DE_GRAU.test(texto(x)) && !SO_PONTO.test(texto(x)) && !x.closest('a'));
    let cargo = antes.length ? texto(antes[0]) : '';
    const local = ic >= 0 && antes.length >= 2 ? texto(antes[antes.length - 1]) : null;
    const regra = regraDe('perfil.cargo');
    if (regra) {
      // o cargo pela regra em uso (item 86): o primeiro elemento que casa, na página do perfil
      const el = pelaRegra(document.querySelector('main') || document, regra);
      if (!el || !texto(el)) return { falta: faltaCampo('perfil.cargo', `a regra em uso (${regra}) não achou o cargo do dono do perfil`) };
      cargo = texto(el);
    }
    return { grau, cargo, local };
  }
  const PARTES = { Sobre: 'sobre', Destaques: 'destaques', 'Serviços': 'servicos', Atividade: 'publicacoes', Atividades: 'publicacoes' };
  function lerPartes() {
    const p = { sobre: null, destaques: null, servicos: null, publicacoes: null };
    const sec0 = primeiraSecao();
    for (const h2 of document.querySelectorAll('main section h2')) {
      const s = h2.closest('section');
      if (s === sec0) continue;
      const k = PARTES[texto(h2)];
      if (!k) continue;
      const itens = () => Array.from(s.querySelectorAll('li')).map(texto);
      if (k === 'sobre') {
        const caixa = s.querySelector('[data-testid="expandable-text-box"]');
        p.sobre = caixa ? texto(caixa) : limpo(texto(s).replace(/^Sobre/, ''));
      } else if (k === 'publicacoes') {
        p.publicacoes = Array.from(s.querySelectorAll('article')).map((a) => Array.from(a.querySelectorAll('p')).map(texto).join(' '));
      } else p[k] = itens();
    }
    return p;
  }
  async function lerPerfil({ prazoPartesMs } = {}) {
    const n = await nomeDoPerfil();
    if (!n.nome) return semNome(n);
    const t = topoDoPerfil(n.sec, n.h2);
    if (t.falta) return t.falta;
    // as partes de baixo: espera um instante por elas; o que não apareceu sai como «não carregou»
    let partes = lerPartes();
    await ate(() => { partes = lerPartes(); return Object.values(partes).every((v) => v !== null); }, prazoPartesMs || 1500, 150);
    const nao = Object.entries(partes).filter(([, v]) => v === null).map(([k]) => k);
    return { nome: n.nome, grau: t.grau, titulo: t.cargo, local: t.local, ...partes, nao_carregou: nao };
  }

  // O link de mensagem do PRÓPRIO perfil (a página tem outros, de cartões de outras pessoas: «havia 10 na
  // página»): o `a[href*="/messaging/compose/"]` «Enviar mensagem» da primeira seção (suposto: que ele mora nela);
  // sem ele, e só com o topo dizendo 1º grau, o primeiro dentro de main (medido num perfil de 1º grau). Perfil
  // que não é de 1º grau e não tem o link na primeira seção: não tem link (os de cartões são de outras pessoas).
  function eLinkDeMensagem(a) { return texto(a) === 'Enviar mensagem' || (a.getAttribute('aria-label') || '').startsWith('Enviar mensagem'); }
  function linkDoPerfil() {
    const n = lerNome();
    if (!n.nome) return null;
    const naSecao = Array.from(n.sec.querySelectorAll('a[href*="/messaging/compose/"]')).find(eLinkDeMensagem);
    if (naSecao) return naSecao;
    if (topoDoPerfil(n.sec, n.h2).grau !== 1) return null;
    return Array.from(document.querySelectorAll('main a[href*="/messaging/compose/"]')).find(eLinkDeMensagem) || null;
  }
  function recipiente() {
    const a = linkDoPerfil();
    if (!a) return { recipient: null };
    const u = new URL(a.getAttribute('href'), location.href);
    return { recipient: u.searchParams.get('recipient'), profileUrn: u.searchParams.get('profileUrn'),
      caminho: u.origin === location.origin ? u.pathname + u.search : null };
  }

  // O aceite de um convite NÃO se lê no perfil (décima sexta medida: o perfil de quem não aceitou mostra «· 1º»
  // num texto que não aparece e link de mensagem com destinatário): lê-se nas listas de conexões e de convites
  // enviados (ver `lerConexoes` e `lerConvites`; a decisão fica no roteiro de fundo, `convite_aceito`).

  // ---------- convite (décima segunda medida) ----------
  // O controle de convidar do DONO do perfil é um LINK `a[href*="/preload/custom-invite/"]` com
  // `?vanityName=<endereço do perfil>`; a mesma página tem BOTÕES «Convidar <outra pessoa> para se conectar» nas
  // sugestões (até homônimos). O do dono se acha pelo endereço do perfil aberto (o `vanityName` igual ao
  // `/in/<endereço>/` da página), NUNCA pelo texto: sem ele, recusa sem clicar. O diálogo abre na raiz separada
  // (a mesma da bolha), com `aria-labelledby="send-invite-modal"`, e nomeia a pessoa («…seu convite a <nome>.»):
  // confere-se o nome antes de qualquer clique dentro dele. Com nota: «Adicionar nota» troca o conteúdo do mesmo
  // diálogo; o limite se lê no texto («Restrinja a nota pessoal a <N> caracteres.») e no contador («0 de <N>»);
  // nota maior que ele é recusada sem enviar (falha `nota_longa`, com o limite lido); a nota se digita e se
  // confere (o campo idêntico ao texto e o contador «<tamanho> de <N>») antes de «Enviar convite». Depois:
  // o aviso «Convite enviado a <primeiro nome>.» e o link «Pendente; clique para retirar o convite enviado a
  // <nome>» no lugar do controle do dono.
  function visivel(el) { return !!el && !el.hidden && !el.closest('[hidden]'); }
  function limiteVisivel() {
    const r = raizMensagens();
    return [document, r].filter(Boolean).some((x) => visivel(x.querySelector('[role="alertdialog"][aria-label="Limite de convites"]')));
  }
  function porValor(campo, valor) {
    // valor posto pelo caminho do próprio elemento, com o evento que a página escuta
    const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(campo), 'value').set;
    setter.call(campo, valor);
    campo.dispatchEvent(new Event('input', { bubbles: true }));
  }
  function enderecoDoPerfil() {
    const m = /^\/in\/([^/?#]+)\/?$/.exec(location.pathname);
    return m ? chaveDe(m[1]) : null;
  }
  function controlesDoDono() {
    const v = enderecoDoPerfil();
    if (!v) return [];
    return Array.from(document.querySelectorAll('main a[href*="/preload/custom-invite/"]')).filter((a) => {
      const u = new URL(a.getAttribute('href'), location.href);
      return u.pathname.startsWith('/preload/custom-invite/') && (u.searchParams.get('vanityName') || '').toLowerCase() === v;
    });
  }
  function pendenteDoDono(nome) {
    return Array.from(document.querySelectorAll('main a, main button'))
      .some((a) => (a.getAttribute('aria-label') || '') === `Pendente; clique para retirar o convite enviado a ${nome}`);
  }
  function dialogoDoConvite() {
    const r = raizMensagens();
    return r ? r.querySelector('[aria-labelledby="send-invite-modal"]') : null;
  }
  function botaoDoDialogo(d, nome) {
    return Array.from(d.querySelectorAll('button')).find((b) => (b.getAttribute('aria-label') || '') === nome || texto(b) === nome) || null;
  }
  function folhas(raiz) { return Array.from(raiz.querySelectorAll('*')).filter((x) => !x.children.length && texto(x)); }
  function fecharConvite(d) {
    if (!d || !d.isConnected) return;
    const b = botaoDoDialogo(d, 'Fechar') || botaoDoDialogo(d, 'Cancelar a inclusão da nota');
    if (b) b.click();
  }
  // O nome da pessoa no diálogo do convite (0.17.2). A forma de antes (décima segunda medida, 19/11/2026): a frase
  // inteira numa folha, «Adicione uma nota para personalizar seu convite a <nome>.». As medidas de 23/11/2026: a frase
  // num elemento que TEM um filho, o nome completo num `strong` logo depois do texto «Adicione uma nota para
  // personalizar seu convite a », com o resto da frase depois; nenhuma folha começa pela frase. Na terceira medida
  // (14:43) o elemento tem CINCO nós: um nó de texto vazio ou só de espaços, a frase, o `strong`, o resto e outro nó
  // vazio; a frase não é o primeiro nó (a leitura da 0.17.1 exigia que fosse e não achou). Por isso a frase se procura
  // entre os nós de texto filhos do elemento, e os vazios se pulam até o `strong`. Só dentro do diálogo (a raiz
  // separada tem também os botões do módulo de mensagens). Sem o `strong` logo depois da frase (pulados os nós de
  // texto vazios), ou com o nome vazio: sem nome (null), e nada se clica
  const FRASE_CONVITE = 'Adicione uma nota para personalizar seu convite a ';
  const noDeTextoVazio = (n) => !!n && n.nodeType === Node.TEXT_NODE && !limpo(n.textContent);
  function nomeNoDialogoDoConvite(d) {
    const folha = folhas(d).map(texto).find((x) => x.startsWith(FRASE_CONVITE));
    if (folha) return limpo(folha.slice(FRASE_CONVITE.length).replace(/\.$/, '')) || null;
    let el = null;
    let frase = null;
    for (const x of d.querySelectorAll('*')) {
      frase = Array.from(x.childNodes).find((n) => n.nodeType === Node.TEXT_NODE && limpo(n.textContent) === limpo(FRASE_CONVITE));
      if (frase) { el = x; break; }
    }
    if (!el) return null;
    let forte = frase.nextSibling;
    while (noDeTextoVazio(forte)) forte = forte.nextSibling;
    if (!forte || forte.nodeType !== Node.ELEMENT_NODE || forte.tagName !== 'STRONG') return null;
    return texto(forte) || null;
  }
  function contadorDaNota(d) { return folhas(d).find((x) => /^\d+ de \d+$/.test(texto(x))) || null; }
  // o aviso aparece por um instante: vigia desde antes do clique e guarda o que viu. 0.17.0 (C39-07): um alerta NOVO da
  // página (papel «alert», no documento ou na raiz separada) com outro texto é a recusa da página, guardada com o texto
  // dela (a recusa da nota do mês não foi medida na página de verdade: o lugar é suposto, o texto vem da página)
  let avisoVisto = null;
  let recusaVista = null;
  const alertasDaPagina = () => [document, raizMensagens()].filter(Boolean).flatMap((r) => Array.from(r.querySelectorAll('[role="alert"]')));
  function vigiarAviso(primeiro) {
    avisoVisto = null; recusaVista = null;
    const alvo = `Convite enviado a ${primeiro}.`;
    const antes = new Set(alertasDaPagina());
    const fim = Date.now() + 30000;
    const t = setInterval(() => {
      const r = raizMensagens();
      const a = [document, r].filter(Boolean).flatMap(folhas).find((x) => texto(x) === alvo);
      if (a) { avisoVisto = texto(a); clearInterval(t); return; }
      const novo = alertasDaPagina().find((x) => !antes.has(x) && texto(x) && texto(x) !== alvo);
      if (novo) { recusaVista = texto(novo); clearInterval(t); } else if (Date.now() > fim) clearInterval(t);
    }, 100);
  }
  // Vigésima quarta medida: depois de uma retirada a primeira seção NÃO tem o link de convite; o convite mora no menu
  // «Mais» (o item «Convidar <nome> para se conectar», um `div` do menu com `aria-label`). O item se procura SÓ no menu
  // que o botão «Mais» da primeira seção abriu (as sugestões têm botões «Convidar <outra pessoa>…», às vezes homônima).
  async function itemConvidarDoMais(h1) {
    const sec = primeiraSecao();
    const bt = sec && Array.from(sec.querySelectorAll('button')).find((b) => texto(b) === 'Mais');
    if (!bt) return null;
    const menusAntes = new Set(Array.from(document.querySelectorAll('[role="menu"]')).filter(visivel));
    bt.click();
    const menu = await ate(() => {
      const ms = Array.from(document.querySelectorAll('[role="menu"]')).filter(visivel);
      return ms.find((x) => sec.contains(x)) || ms.find((x) => !menusAntes.has(x)) || null;
    }, 3000);
    if (!menu) return { semMenu: true };
    const rot = `Convidar ${h1} para se conectar`;
    const item = Array.from(menu.querySelectorAll('[aria-label]')).find((x) => x.getAttribute('aria-label') === rot) || null;
    if (!item) bt.click();   // fecha o menu
    return { item };
  }
  // o aviso das 3 semanas (vigésima quarta medida): «O convite não foi enviado a <primeiro nome>. Você pode reenviar um
  // convite 3 semanas após retirá-lo.» Vigiado desde antes do clique, no documento e na raiz separada
  let barradoVisto = null;
  function vigiarBarrado(primeiro) {
    barradoVisto = null;
    const alvo = `O convite não foi enviado a ${primeiro}. Você pode reenviar um convite 3 semanas após retirá-lo.`;
    const fim = Date.now() + 30000;
    const t = setInterval(() => {
      const r = raizMensagens();
      const a = [document, r].filter(Boolean).flatMap(folhas).find((x) => texto(x) === alvo);
      if (a) { barradoVisto = texto(a); clearInterval(t); } else if (Date.now() > fim) clearInterval(t);
    }, 100);
  }
  const falhaBarrado = () => falha('retirado_ha_pouco', `a página avisou «${barradoVisto}»: o convite a esta pessoa foi retirado há menos de 3 semanas; nada foi enviado`);
  async function convite({ nome, nota }) {
    const nn = await nomeDoPerfil();
    if (!nn.nome) return semNome(nn);
    const h1 = nn.nome;
    if (nome && h1 !== nome) return falha('recusa', `perfil aberto é de «${h1}», não de «${nome}»`);
    // D94 e D118 (décimo nono acréscimo (bq); medida de 24/11/2026): antes de procurar o controle de convidar, o topo do
    // perfil; o texto de grau que aparece na tela dizendo 1º grau é de quem já é conexão: nada é clicado e a resposta é a
    // de quem já é conexão (no motor, o convite pulado e a pessoa segue)
    if (grauVisivel(folhasDoTopo(nn.sec, nn.h2)) === 1) return falha('ja_conexao', `o topo do perfil de «${h1}» diz 1º grau (o texto de grau que aparece na tela): já é conexão; nada foi clicado`);
    if (pendenteDoDono(h1)) return falha('recusa', 'convite já pendente');
    const regra = regraDe('perfil.convidar');
    const donos = regra ? [] : controlesDoDono();
    let link = donos[0] || null;
    let pelo = 'link';
    if (regra) {
      // o controle de convidar pela regra em uso (item 86), só na primeira seção (a do dono); o nome no diálogo do
      // convite segue conferido antes de qualquer envio
      link = pelaRegra(nn.sec || primeiraSecao(), regra);
      if (!link) return faltaCampo('perfil.convidar', `a regra em uso (${regra}) não achou o controle de convidar na primeira seção; nada foi clicado`);
      pelo = 'regra';
    } else if (!link) {
      const mais = await itemConvidarDoMais(h1);
      if (!mais && !linkDoPerfil()) return faltaCampo('perfil.convidar', 'sem o controle de convidar do dono do perfil (o link com o endereço do perfil aberto) e sem o botão «Mais» na primeira seção; nada foi clicado');
      if (!mais) return falha('recusa', 'sem o controle de convidar do dono do perfil (o link com o endereço do perfil aberto) e sem o botão «Mais» na primeira seção; nada foi clicado');
      if (mais.semMenu) return naoAchei('o menu do botão «Mais» do perfil');
      if (!mais.item) return falha('recusa', `o menu «Mais» não tem «Convidar ${h1} para se conectar»; nada foi clicado`);
      link = mais.item; pelo = 'menu-mais';
    }
    if (pelo !== 'regra' && (link.getAttribute('aria-label') || '') !== `Convidar ${h1} para se conectar`) {
      return falha('recusa', `o controle com o endereço do perfil diz «${link.getAttribute('aria-label') || ''}», não «Convidar ${h1} para se conectar»; nada foi clicado`);
    }
    const velho = dialogoDoConvite();
    if (velho) { fecharConvite(velho); await ate(() => !velho.isConnected, 2000); }
    vigiarBarrado(h1.split(' ')[0]);
    link.click();
    const dlg = await ate(() => { if (barradoVisto) return 'barrado'; const d = dialogoDoConvite(); return d && d !== velho ? d : null; }, 5000);
    if (dlg === 'barrado') return falhaBarrado();
    if (!dlg) return naoAchei('o diálogo do convite (na raiz separada)' + (pelo === 'menu-mais' ? ', aberto pelo item do menu «Mais»' : ''));
    const nomeNoDialogo = nomeNoDialogoDoConvite(dlg);
    if (!nomeNoDialogo) { fecharConvite(dlg); return naoAchei('o nome da pessoa no diálogo do convite'); }
    if (nomeNoDialogo !== h1) {
      fecharConvite(dlg);
      return falha('recusa', `o diálogo do convite é de «${nomeNoDialogo}», não de «${h1}»; nada foi enviado`);
    }
    if (!nota) {
      const sem = botaoDoDialogo(dlg, 'Enviar sem nota');
      if (!sem) { fecharConvite(dlg); return naoAchei('o botão «Enviar sem nota»'); }
      vigiarAviso(h1.split(' ')[0]);
      setTimeout(() => sem.click(), 0);
      return { clicado: true, nota: null, limite: null };
    }
    const add = botaoDoDialogo(dlg, 'Adicionar nota');
    if (!add) { fecharConvite(dlg); return naoAchei('o botão «Adicionar nota»'); }
    add.click();
    const area = await ate(() => (dlg.isConnected ? dlg.querySelector('textarea#custom-message') || dlg.querySelector('textarea[name="message"]') : null), 3000);
    if (!area) { fecharConvite(dlg); return naoAchei('o campo da nota'); }
    const ml = /Restrinja a nota pessoal a (\d+) caracteres/.exec(texto(dlg));
    if (!ml) { fecharConvite(dlg); return naoAchei('o limite de caracteres da nota no diálogo'); }
    const limite = Number(ml[1]);
    const c0 = contadorDaNota(dlg);
    if (!c0 || Number(texto(c0).split(' de ')[1]) !== limite) {
      fecharConvite(dlg);
      return falha('recusa', `o contador da nota (${c0 ? '«' + texto(c0) + '»' : 'nenhum'}) não diz o limite do texto (${limite}); nada foi enviado`);
    }
    if (nota.length > limite) {
      fecharConvite(dlg);
      return { falha: 'nota_longa', limite, tamanho: nota.length,
        motivo: `a nota tem ${nota.length} caracteres e o limite lido na página é ${limite}; nada foi enviado` };
    }
    area.focus();
    area.select();
    if (!document.execCommand('insertText', false, nota)) porValor(area, nota);
    const env = botaoDoDialogo(dlg, 'Enviar convite');
    if (!env) { fecharConvite(dlg); return naoAchei('o botão «Enviar convite»'); }
    await ate(() => !env.disabled, 3000, 50);
    await espera(150);   // a página reage à digitação um instante depois: confere depois disso
    if (area.value !== nota) { fecharConvite(dlg); return falha('recusa', 'a nota no campo não é idêntica ao texto pedido; nada foi enviado'); }
    const c1 = contadorDaNota(dlg);
    if (!c1 || texto(c1) !== `${nota.length} de ${limite}`) {
      fecharConvite(dlg);
      return falha('recusa', `o contador da página diz «${c1 ? texto(c1) : ''}», não «${nota.length} de ${limite}»; nada foi enviado`);
    }
    if (env.disabled || !dlg.isConnected) { fecharConvite(dlg); return falha('recusa', 'o botão «Enviar convite» não ligou'); }
    vigiarAviso(h1.split(' ')[0]);
    setTimeout(() => env.click(), 0);
    return { clicado: true, nota, limite };
  }
  function conferirConvite({ nome }) {
    if (location.pathname.startsWith('/checkpoint/')) return falha('verificacao', 'pedido de verificação');
    if (limiteVisivel()) return falha('limite', 'aviso de limite de convites');
    if (barradoVisto) return falhaBarrado();
    if (recusaVista) return { falha: 'recusa', texto_da_pagina: recusaVista, motivo: `a página recusou o convite: «${recusaVista}»; nada foi enviado` };
    const pend = pendenteDoDono(nome);
    const rc = regraDe('perfil.convidar');
    const aindaConvida = rc ? !!pelaRegra(primeiraSecao(), rc) : controlesDoDono().length > 0;
    if (pend && !aindaConvida && avisoVisto) return { pendente: true, aviso: avisoVisto };
    return falha('recusa', `sem a confirmação do convite na página (aviso: ${avisoVisto ? 'visto' : 'não visto'}; «Pendente» do dono: ${pend ? 'sim' : 'não'}; controle de convidar do dono: ${aindaConvida ? 'ainda lá' : 'sumiu'})`);
  }

  // ---------- escrever e enviar (bolha, página da conversa, página de mensagem nova) ----------
  function caixaDe(raiz) {
    const regra = regraDe('conversa.escrever');
    if (regra) return pelaRegra(raiz, regra);   // a regra em uso (item 86)
    return Array.from(raiz.querySelectorAll('[role="textbox"][contenteditable="true"]'))
      .find((c) => (c.getAttribute('aria-label') || '').startsWith('Escreva uma mensagem'))
      || raiz.querySelector('.msg-form__contenteditable'); // segunda opção
  }
  function botaoEnviar(raiz, caixa) {
    const form = caixa.closest('form') || raiz;
    return Array.from(form.querySelectorAll('button')).find((b) => b.type === 'submit' || texto(b) === 'Enviar')
      || form.querySelector('.msg-form__send-button'); // segunda opção
  }
  // Décima oitava medida: o formulário tem DOIS campos de arquivo, sem rótulo; o primeiro aceita só imagem. O campo se
  // escolhe pelo que ele aceita (`accept`): o que aceita o arquivo, e entre os que aceitam, o que não é só de imagem.
  function aceitaDo(i) { return String(i.getAttribute('accept') || '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean); }
  function aceitaArquivo(i, anexo) {
    const tipos = aceitaDo(i);
    if (!tipos.length) return true;
    const nome = String(anexo.nome || '').toLowerCase(); const mime = String(anexo.tipo || '').toLowerCase();
    return tipos.some((t) => (t.startsWith('.') ? nome.endsWith(t) : (t.endsWith('/*') ? mime.startsWith(t.slice(0, -1)) : mime === t)));
  }
  const soImagem = (i) => { const t = aceitaDo(i); return t.length > 0 && t.every((x) => x.startsWith('image/')); };
  function campoArquivoDe(raiz, anexo) {
    const servem = Array.from(raiz.querySelectorAll('input[type="file"]')).filter((i) => aceitaArquivo(i, anexo));
    return servem.find((i) => !soImagem(i)) || servem[0] || null;
  }
  // a prévia de anexo posto no formulário (décima oitava medida: `figure` com o nome no `h3`, o tamanho, «Anexo» e um
  // botão de tirar sem rótulo); é ELA o sinal de anexo posto (o campo fica vazio depois que a página aceita o arquivo)
  function previasDe(form) {
    const fs = Array.from(form.querySelectorAll('figure'));
    const xs = fs.length ? fs : Array.from(form.querySelectorAll('.msg-form__attachment-preview')); // segunda opção
    return xs.map((el) => ({ el, nome: texto(el.querySelector('h3')) }));
  }
  async function tirarPrevias(form, nome) {
    for (const p of previasDe(form).filter((x) => x.nome === nome)) {
      const b = p.el.querySelector('button') || p.el.querySelector('.msg-attachment-preview__remove-attachment'); // segunda opção
      if (b) b.click();
    }
    return !!(await ate(() => !previasDe(form).some((x) => x.nome === nome), 3000, 100));
  }
  function arquivoDe(anexo) {
    const bin = atob(anexo.base64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new File([bytes], anexo.nome, { type: anexo.tipo || 'application/octet-stream' });
  }

  // Escreve, põe o anexo, confere destinatário, texto e anexo na hora do clique, clica e confere a mensagem nova (o
  // identificador, o indicador de enviada, o texto e, com anexo, o NOME do arquivo nela, décima nona medida, ou, se o anexo
  // é imagem, a IMAGEM nela, medida de 24/11/2026). Anexo
  // posto e envio recusado depois: a prévia sai da caixa (ficaria e iria junto na mensagem seguinte: décima oitava).
  async function escreverEEnviar({ raiz, caixa, conferirDestino, textoPedido, anexo, form }) {
    const destinoAntes = conferirDestino();
    if (destinoAntes) return destinoAntes;
    const f = form || caixa.closest('form') || raiz;
    // anexo de outro envio preso na caixa iria junto: nada sai
    const presas = previasDe(f).filter((x) => x.nome);
    if (presas.length) return falha('recusa', `a caixa já tem anexo posto (${presas.map((x) => '«' + x.nome + '»').join(', ')}): nada foi enviado`);
    let posto = false;
    const recusar = async (x) => {
      if (!posto) return x;
      const tirou = await tirarPrevias(f, anexo.nome);
      return { ...x, motivo: x.motivo + (tirou ? '; a prévia do anexo foi tirada da caixa' : '; a prévia do anexo NÃO saiu da caixa') };
    };
    caixa.focus();
    document.execCommand('selectAll', false, null);
    document.execCommand('delete', false, null);
    if (textoPedido) document.execCommand('insertText', false, textoPedido);
    if (anexo) {
      const campo = campoArquivoDe(f, anexo);
      if (!campo) return falha('recusa', `nenhum campo de arquivo do formulário aceita «${anexo.nome}»; nada foi enviado`);
      const dt = new DataTransfer();
      dt.items.add(arquivoDe(anexo));
      campo.files = dt.files;
      campo.dispatchEvent(new Event('change', { bubbles: true }));
      posto = true;
      if (!(await ate(() => previasDe(f).some((x) => x.nome === anexo.nome), 8000, 100))) {
        try { campo.value = ''; } catch (_) { /* nada */ }
        return recusar(falha('nao_carregou', `a prévia do anexo «${anexo.nome}» não apareceu no formulário em 8 s: o anexo não foi posto; nada foi enviado`));
      }
    }
    const botao = botaoEnviar(raiz, caixa);
    if (!botao) return recusar(falha('recusa', 'sem botão de enviar'));
    // medido: o botão liga um instante depois da digitação
    if (!(await ate(() => !botao.disabled, 5000, 50))) return recusar(falha('recusa', 'o botão de enviar não ligou'));
    await espera(80);
    // na hora do clique: o destinatário, o texto e o anexo ainda são os pedidos?
    const destinoAgora = conferirDestino();
    if (destinoAgora) return recusar(destinoAgora);
    if (limpo(textoNaCaixa(caixa)) !== limpo(textoPedido)) return recusar(falha('recusa', 'o texto na caixa não é o pedido'));
    const pv = previasDe(f);
    if (anexo ? !(pv.length === 1 && pv[0].nome === anexo.nome) : pv.length) return recusar(falha('recusa', `o anexo na caixa não é o pedido (${pv.map((x) => '«' + x.nome + '»').join(', ') || 'nenhum'})`));
    const antes = new Set(Array.from(raiz.querySelectorAll('[data-event-urn]')).map((m) => m.getAttribute('data-event-urn')));
    // 0.17.5 (medida de 24/11/2026): o anexo que é imagem se confirma pela imagem na mensagem nova (ela não mostra o nome);
    // o arquivo que não é imagem, pelo nome (décima nona medida); o texto que chega sem o anexo continua recusa
    const img = eImagem(anexo);
    botao.click();
    // depois: a mensagem apareceu, com identificador próprio, o indicador de enviada, o texto e o anexo (o nome ou a imagem)
    const nova = await ate(() => {
      for (const m of raiz.querySelectorAll('[data-event-urn]')) {
        const u = m.getAttribute('data-event-urn');
        if (!u || antes.has(u)) continue;
        if (textoVisto(corpoDa(m)) === limpo(textoPedido) && (!anexo || anexoDa(m) === anexo.nome || (img && imagemDa(m))) && indicadorEnviado(m)) return u;
      }
      return null;
    }, 15000, 150);
    if (location.pathname.startsWith('/checkpoint/')) return falha('verificacao', 'pedido de verificação');
    if (!nova) return recusar(falha('recusa', 'sem confirmação de envio na página (sem identificador e indicador de enviada)' + (anexo ? ` ou sem o anexo «${anexo.nome}» na mensagem nova${img ? ' (nem a imagem nem o nome)' : ''}` : '')));
    return { urn: nova };
  }

  // ---------- mensagem pela bolha (perfil; raiz separada) ----------
  // a bolha é o menor bloco que contém a caixa e o botão de fechar com o rótulo medido
  function bolhaDa(caixa) {
    let el = caixa;
    while (el && el.parentElement) {
      el = el.parentElement;
      if (el.querySelector('button[aria-label^="Feche sua conversa com"]')) return el;
    }
    return caixa.closest('.msg-overlay-conversation-bubble'); // segunda opção
  }
  function destinatarioDaBolha(b) {
    const pill = b.querySelector('.artdeco-pill__text'); // medido (nome legível; único ponto da medida)
    if (pill) return texto(pill);
    const fechar = b.querySelector('button[aria-label^="Feche sua conversa com"]');
    return fechar ? limpo(fechar.getAttribute('aria-label').slice('Feche sua conversa com'.length)) : '';
  }
  async function abrirBolha({ nome, prazoArea }) {
    const nn = await nomeDoPerfil();
    if (!nn.nome) return semNome(nn);
    const h1 = nn.nome;
    if (h1 !== nome) return falha('recusa', `perfil aberto é de «${h1}», não de «${nome}»`);
    const link = linkDoPerfil();
    if (!link) return falha('recusa', 'sem o botão «Enviar mensagem» (sem conexão de 1º grau)');
    // sem a área carregada, o clique levaria a página embora; decide-se pelo que se vê, dentro do prazo
    if (!(await ate(areaCarregada, prazoArea || 15000, 200))) return falha('area', 'área de mensagens não carregou');
    const raiz = raizMensagens();
    const antes = new Set(Array.from(raiz.querySelectorAll('[role="textbox"]')));
    link.click();
    const caixa = await ate(() => { const c = caixaDe(raiz); return c && !antes.has(c) ? c : null; }, prazoArea || 15000, 150);
    if (!caixa) return falha('area', 'a conversa não montou no prazo');
    return { aberta: true, destinatario: destinatarioDaBolha(bolhaDa(caixa)) };
  }
  async function enviarNaBolha({ nome, texto: t, anexo }) {
    const raiz = raizMensagens();
    const caixa = raiz && caixaDe(raiz);
    if (!caixa) return falha('area', 'a conversa não está aberta');
    const b = bolhaDa(caixa);
    const conferirDestino = () => {
      const d = destinatarioDaBolha(b);
      return d === nome ? null : falha('recusa', `destinatário na página é «${d}», não «${nome}»`);
    };
    return escreverEEnviar({ raiz: b, caixa, conferirDestino, textoPedido: t, anexo, form: b });
  }

  // ---------- a lista de conversas (página da conversa e «mensagem nova»; quinta e sexta medidas) ----------
  // Medido: lista `ul.msg-conversations-container__conversations-list`; item `li.msg-conversation-listitem`
  // SEM link e sem identificador da conversa; hora `.msg-conversation-listitem__time-stamp`; trecho
  // `.msg-conversation-card__message-snippet`; não lida `.msg-conversation-card__unread-count`; conversa aberta
  // `.msg-conversation-listitem__active-text`. Nome: `.msg-conversation-card__participant-names` (medido na
  // bolha; na página, suposto). Patrocinada (oitava medida): o trecho começa por «Em destaque •»; o selo
  // «Patrocinado» fica como segunda opção (suposto, não visto na página de verdade).
  function ulDaLista() { return document.querySelector('ul.msg-conversations-container__conversations-list'); }
  function itensDaLista(ul) {
    return Array.from(ul.querySelectorAll('li.msg-conversation-listitem')).map((li) => ({
      li,
      nome: texto(li.querySelector('.msg-conversation-card__participant-names') || li.querySelector('h3')),
      hora: texto(li.querySelector('.msg-conversation-listitem__time-stamp')),
      trecho: textoVisto(li.querySelector('.msg-conversation-card__message-snippet')),
      nao_lida: !!li.querySelector('.msg-conversation-card__unread-count'),
      ativa: !!li.querySelector('.msg-conversation-listitem__active-text'),
      patrocinada: /^Em destaque\s*•/.test(texto(li.querySelector('.msg-conversation-card__message-snippet')))
        || Array.from(li.querySelectorAll('*')).some((x) => x.children.length === 0 && texto(x) === 'Patrocinado'), // segunda opção
    }));
  }
  // ordinal: a posição do item entre os de mesmo nome, hora e trecho (para não confundir dois iguais)
  function comOrdinal(itens) {
    const vistos = new Map();
    return itens.map((x) => {
      const k = [x.nome, x.hora, x.trecho].join('\u001f');
      const n = vistos.get(k) || 0;
      vistos.set(k, n + 1);
      return { ...x, ordinal: n };
    });
  }
  async function lerLista({ prazoArea }) {
    const ul = await ate(ulDaLista, prazoArea || 15000, 200);
    if (!ul) return naoAchei('a lista de conversas');
    if (itensDaLista(ul).some((x) => x.ativa)) return falha('recusa', 'há conversa aberta nesta página: a lista se lê na página «mensagem nova», que não abre conversa');
    return comOrdinal(itensDaLista(ul)).map(({ li, ativa, ...x }) => x);
  }
  async function clicarItem({ nome, hora, trecho, ordinal, prazoArea }) {
    const ul = await ate(ulDaLista, prazoArea || 15000, 200);
    if (!ul) return naoAchei('a lista de conversas');
    const alvo = comOrdinal(itensDaLista(ul)).find((x) => x.nome === nome && x.hora === hora && x.trecho === trecho && x.ordinal === ordinal);
    if (!alvo) return falha('recusa', 'o item pedido não está mais na lista como foi lido (leia a lista de novo)');
    const clicavel = alvo.li.querySelector('[tabindex], a, [role="button"]') || alvo.li;
    setTimeout(() => clicavel.click(), 0);
    return { clicado: true };
  }

  // ---------- a página da conversa (/messaging/thread/<id>/; quinta medida, documento principal) ----------
  function idDoEndereco() {
    const m = /^\/messaging\/thread\/([^/]+)\/?$/.exec(location.pathname);
    return m && m[1] !== 'new' ? decodeURIComponent(m[1]) : null;
  }
  // o outro participante (sétima medida): o link `a.msg-thread__link-to-profile` do cabeçalho da conversa,
  // na forma /in/<identificador interno>/, o mesmo do `recipient` do link «Enviar mensagem» do perfil; o
  // nome vem do título (.msg-entity-lockup__entity-title). Que o título fica dentro do link é suposto: se não
  // estiver, vale o link do cabeçalho.
  function participante() {
    const tit = document.querySelector('main .msg-entity-lockup__entity-title');
    if (!tit) return null;
    const a = tit.closest('a[href*="/in/"]') || document.querySelector('main a.msg-thread__link-to-profile[href*="/in/"]');
    const href = a ? new URL(a.getAttribute('href'), location.href) : null;
    const m = href && /\/in\/([^/?#]+)/.exec(href.pathname);
    return { nome: texto(tit), chave: m ? decodeURIComponent(m[1]) : null, url: href ? href.href : null };
  }
  // confere pelo identificador do perfil, nunca pelo nome: o identificador interno guardado do perfil da
  // pessoa (recipient) ou, se a página trouxer o endereço com o nome, a chave do perfil
  function confere(perfil, pessoa, recipient) {
    if (!perfil || !perfil.chave) return false;
    return (!!recipient && perfil.chave === String(recipient)) || perfil.chave.toLowerCase() === String(pessoa).toLowerCase();
  }
  function conversaMontada() {
    const main = document.querySelector('main');
    if (!main || !idDoEndereco()) return null;
    const p = participante();
    if (!p || !p.nome) return null;
    if (main.querySelector('[data-event-urn], [role="textbox"]')) return main;
    if (Array.from(main.querySelectorAll('p')).some((x) => texto(x) === 'Patrocinado')) return main;
    return null;
  }
  // Depois de abrir e ANTES de ler ou enviar: de quem é a conversa. Recusa quando o motor disse de quem
  // deveria ser e não é, ou quando o nome não é o do item da lista que foi clicado.
  function donoConfere({ pessoa, recipient, nomeEsperado }) {
    const perfil = participante();
    if (nomeEsperado && perfil.nome !== nomeEsperado) return { erro: falha('recusa', `a conversa aberta é de «${perfil.nome}», não do item pedido («${nomeEsperado}»)`), perfil };
    if (pessoa && !confere(perfil, pessoa, recipient)) return { erro: falha('recusa', `a conversa é de «${perfil.nome}» (${perfil.chave || 'sem perfil'}), não de «${pessoa}»${recipient ? '' : ' (sem o identificador do perfil dela: leia o perfil antes)'}`), perfil };
    const ul = ulDaLista();
    const ativa = ul && itensDaLista(ul).find((x) => x.ativa);
    if (ativa && ativa.nome !== perfil.nome) return { erro: falha('recusa', `a lista marca «${ativa.nome}» como conversa ativa, não «${perfil.nome}»`), perfil };
    return { perfil };
  }
  // Oitava medida: a página troca de conversa na hora e mostra as mensagens aos poucos (1 de 7 em 0,1 s; as 7
  // em 5 s). A conversa só se lê ASSENTADA: a mesma conversa no endereço, o mesmo participante e a mesma
  // contagem de mensagens por `assentarMs` seguidos, e a última mensagem igual ao trecho do item ativo da
  // lista; sem assentar no prazo, falha própria («não carregou»), nunca a conversa pela metade.
  // Sinal de que chegou a última: o item ativo da lista (a mesma página) traz o trecho da última mensagem
  // («<primeiro nome>: <texto>» ou «Você: <texto>», talvez cortado com «…»); a última mensagem na conversa
  // tem de ser ele. Sem item ativo, vale só a contagem parada.
  function trechoDaAtiva() {
    const ul = ulDaLista();
    const a = ul && itensDaLista(ul).find((x) => x.ativa);
    if (!a || !a.trecho || /^Em destaque\s*•/.test(a.trecho)) return null;
    const i = a.trecho.indexOf(': ');
    return limpo(i >= 0 ? a.trecho.slice(i + 2) : a.trecho).replace(/(…|\.\.\.)$/, '');
  }
  // medida de 24/11/2026 (0.17.5): o trecho da conversa cuja última mensagem é nossa com imagem é este aviso, nunca o começo
  // do corpo. O trecho de quando a OUTRA pessoa manda anexo não foi medido (suposto: fica como antes, pelo corpo)
  const AVISO_DE_ANEXO = 'Você enviou um anexo';
  const temAnexo = (m) => !!(anexoDa(m) || imagemDa(m));
  function ultimaChegou(main) {
    const t = trechoDaAtiva();
    if (t === null) return true;
    const ms = main.querySelectorAll('[data-event-urn]');
    const u = ms.length ? ms[ms.length - 1] : null;
    // o aviso de anexo: chegou quando a última tem anexo, numa forma ou na outra (o nome ou a imagem), com ou sem texto
    if (t === AVISO_DE_ANEXO) return !!u && temAnexo(u);
    // a última só com anexo (décima nona medida: sem corpo de texto) chegou quando tem o anexo (o nome do arquivo ou a
    // imagem); o trecho que a lista mostra para ela, fora o aviso acima, não foi medido (suposto)
    if (u && !textoVisto(corpoDa(u)) && temAnexo(u)) return true;
    const ult = u ? textoVisto(corpoDa(u)) : '';
    return !!ult && (ult === t || ult.startsWith(t));
  }
  async function assentada(prazoArea, assentarMs) {
    const fim = Date.now() + (prazoArea || 15000);
    let marca = null; let desde = 0;
    for (;;) {
      const main = conversaMontada();
      const p = main && participante();
      const agora = main ? [idDoEndereco(), p && p.chave, main.querySelectorAll('[data-event-urn]').length].join('|') : null;
      if (agora !== marca) { marca = agora; desde = Date.now(); }
      else if (main && Date.now() - desde >= (assentarMs || 1500) && ultimaChegou(main)) return main;
      if (Date.now() >= fim) return null;
      await espera(150);
    }
  }
  async function lerConversa({ conversa, pessoa, recipient, nomeEsperado, prazoArea, assentarMs }) {
    const main = await assentada(prazoArea, assentarMs);
    if (!main) return falha('nao_carregou', 'a conversa não terminou de carregar no prazo (a contagem de mensagens não assentou)');
    if (conversa && idDoEndereco() !== conversa) return falha('recusa', 'a conversa aberta não é a pedida');
    const d = donoConfere({ pessoa, recipient, nomeEsperado });
    if (d.erro) return d.erro;
    const patrocinada = !caixaDe(main) && Array.from(main.querySelectorAll('p')).some((p) => texto(p) === 'Patrocinado');
    const ms = lerMensagens(main);
    // mensagem recebida sem hora: o campo da hora não foi achado (item 86), nunca hora vazia
    if (!patrocinada && ms.some((x) => x.do_contato && !x.hora)) {
      const regra = regraDe('conversa.hora');
      return faltaCampo('conversa.hora', regra ? `a regra em uso (${regra}) não achou a hora das mensagens recebidas` : 'não achei a hora das mensagens recebidas');
    }
    return { conversa: idDoEndereco(), perfil: d.perfil, patrocinada, mensagens: ms };
  }
  async function enviarNaConversa({ conversa, pessoa, recipient, texto: t, anexo, prazoArea, assentarMs }) {
    const main = await assentada(prazoArea, assentarMs);
    if (!main) return falha('nao_carregou', 'a conversa não terminou de carregar no prazo (a contagem de mensagens não assentou)');
    if (idDoEndereco() !== conversa) return falha('recusa', 'a conversa aberta não é a pedida');
    const d = donoConfere({ pessoa, recipient });
    if (d.erro) return d.erro;
    const caixa = caixaDe(main);
    if (!caixa) {
      const patrocinada = Array.from(main.querySelectorAll('p')).some((p) => texto(p) === 'Patrocinado');
      if (patrocinada) return falha('recusa', 'conversa sem caixa de resposta (patrocinada)');
      const regra = regraDe('conversa.escrever');
      return faltaCampo('conversa.escrever', regra ? `a regra em uso (${regra}) não achou o campo de escrever; nada foi enviado` : 'não achei o campo de escrever da conversa; nada foi enviado');
    }
    const conferirDestino = () => {
      if (idDoEndereco() !== conversa) return falha('recusa', 'a conversa mudou');
      const agora = participante();
      return agora && agora.nome === d.perfil.nome && agora.chave === d.perfil.chave ? null : falha('recusa', 'o participante da conversa mudou');
    };
    const form = caixa.closest('form') || main;
    const r = await escreverEEnviar({ raiz: main, caixa, conferirDestino, textoPedido: t, anexo, form });
    return r.falha ? r : { ...r, perfil: d.perfil };
  }

  // ---------- a primeira mensagem pela página de mensagem nova (décima quinta medida) ----------
  // O endereço do link de mensagem do próprio perfil (/messaging/compose/?profileUrn=…&recipient=…) abre uma página
  // inteira: «Mensagem nova», a área «Inserir destinatários da mensagem» com UMA pílula (`span.artdeco-pill__text`
  // = o nome), a caixa e o botão desligado. Confere-se, antes de digitar e na hora do clique: o `recipient` do
  // endereço é o do perfil, há UMA pílula e ela traz o nome da pessoa pedida. Depois do envio o endereço passa a
  // /messaging/thread/<id>/ sem recarregar: a conversa do recibo é a desse endereço.
  function pilulas(main) { return Array.from(main.querySelectorAll('.artdeco-pill__text')).map(texto); }
  async function enviarNaNova({ nome, recipient, texto: t, anexo, prazoArea }) {
    const pronto = await ate(() => {
      const main = document.querySelector('main');
      const caixa = main && caixaDe(main);
      return caixa && pilulas(main).length ? { main, caixa } : null;
    }, prazoArea || 15000, 200);
    if (!pronto) {
      const main = document.querySelector('main');
      if (main && pilulas(main).length) return faltaCampo('conversa.escrever', (regraDe('conversa.escrever') ? `a regra em uso (${regraDe('conversa.escrever')})` : 'a regra do programa') + ' não achou o campo de escrever da mensagem nova; nada foi enviado');
      return falha('area', 'a página de mensagem nova não montou (destinatário e caixa) no prazo');
    }
    const { main, caixa } = pronto;
    const conferirDestino = () => {
      const rec = new URLSearchParams(location.search).get('recipient');
      if (rec !== recipient) return falha('recusa', 'o destinatário do endereço não é o do perfil');
      const ps = pilulas(main);
      if (ps.length !== 1) return falha('recusa', `a página de mensagem nova tem ${ps.length} destinatários (${ps.map((x) => '«' + x + '»').join(', ')}), não um só; nada foi enviado`);
      return ps[0] === nome ? null : falha('recusa', `destinatário na página é «${ps[0]}», não «${nome}»; nada foi enviado`);
    };
    const form = caixa.closest('form') || main;
    const r = await escreverEEnviar({ raiz: main, caixa, conferirDestino, textoPedido: t, anexo, form });
    if (r.falha) return r;
    const conversa = await ate(idDoEndereco, 10000, 100);
    return { urn: r.urn, conversa: conversa || null };
  }

  // ---------- convites enviados (décima terceira medida) ----------
  // /mynetwork/invitation-manager/sent/: contador «Pessoas N»; cada convite é um `[role="listitem"]` dentro de
  // `[data-testid="lazy-column"]`, SEM `ul` nem `li`, com o link do perfil, o nome, o cargo, «Enviados há
  // <tempo>», o controle «Retirar» e, quando foi com nota, a nota logo abaixo. Sem o contador ou sem a coluna:
  // «não achei». Menos itens que o contador: «não carregou» (lista pela metade nunca sai, porque convite que
  // falta na lista é lido como aceito). Lista vazia só com o contador «Pessoas 0».
  function contadorDePessoas(main) {
    const f = folhas(main).find((x) => /^Pessoas \d+$/.test(texto(x)));
    return f ? Number(texto(f).slice('Pessoas '.length)) : null;
  }
  // A lista de conexões (/mynetwork/invite-connect/connections/), pela décima sétima medida: o contador é um `p`
  // «<N> conexões» com ponto de milhar; a coluna é `main [data-testid="lazy-column"]`, SEM item com papel de item de
  // lista; os filhos diretos dela alternam o bloco da conexão (com os links para `/in/<chave>/`) e um separador sem link;
  // cada bloco traz «Conexão feita em <dia> de <mês> de <ano>»; a ordem é da mais nova para a mais antiga; 10 na
  // abertura e mais 10 a cada clique no botão «Carregar mais» (dentro de `main`, texto exato), também com a aba
  // escondida; rolar a janela não carrega nada. Lê-se do topo para baixo e para em uma de quatro paradas: achou a
  // chave pedida, passou da data pedida (um bloco com data anterior), leu a quantidade pedida ou chegou ao contador
  // (o fim). Qualquer outra parada (o botão sumiu antes do contador, o clique não trouxe nada no prazo, bloco sem
  // endereço, bloco sem data quando se para por data) é falha, nunca resposta.
  function contadorDeConexoes(main) {
    const f = folhas(main).find((x) => /^\d[\d.]* conex(ão|ões)$/.test(texto(x)));
    return f ? Number(texto(f).split(' ')[0].replace(/\./g, '')) : null;
  }
  function dataDaConexao(t) {
    const m = /^Conexão feita em (\d{1,2}) de (\S+) de (\d{4})$/.exec(limpo(t));
    const mes = m ? MESES.indexOf(m[2].toLowerCase()) : -1;
    return mes >= 0 ? `${m[3]}-${dois(mes + 1)}-${dois(m[1])}` : null;
  }
  function colunaDeConexoes() {
    const main = document.querySelector('main');
    const col = main && main.querySelector('[data-testid="lazy-column"]');
    const n = main && contadorDeConexoes(main);
    return col && n !== null ? { main, col, n } : null;
  }
  function blocosDeConexao(col) { return Array.from(col.children).filter((x) => x.querySelector('a[href*="/in/"]')); }
  function lerBlocoDeConexao(b) {
    const links = Array.from(b.querySelectorAll('a[href*="/in/"]'));
    const u = new URL(links[0].getAttribute('href'), location.href);
    const m = /^\/in\/([^/?#]+)\/?$/.exec(u.pathname);
    if (!m) return null;
    const comTexto = links.find((x) => texto(x) && new URL(x.getAttribute('href'), location.href).pathname === u.pathname);
    const fs = folhas(b);
    const iData = fs.findIndex((x) => /^Conexão feita em /.test(texto(x)));
    // o cargo: a folha entre o nome e a data, fora de link (medido: `p` nome, `span` cargo, `p` data)
    const cargo = fs.slice(0, iData >= 0 ? iData : fs.length).find((x) => !x.closest('a'));
    return { chave: chaveDe(m[1]), perfil_url: u.origin + u.pathname, nome: comTexto ? texto(comTexto) : '',
      cargo: cargo ? texto(cargo) : '', conectado_em: iData >= 0 ? dataDaConexao(texto(fs[iData])) : null };
  }
  function semListaDeConexoes() { return naoAchei('a lista de conexões (o contador «<N> conexões» e a coluna)'); }
  function botaoCarregarMais(main) { return Array.from(main.querySelectorAll('button')).find((b) => texto(b) === 'Carregar mais') || null; }
  async function contarConexoes({ prazoArea }) {
    const pronto = await ate(colunaDeConexoes, prazoArea || 15000, 200);
    if (!pronto) return semListaDeConexoes();
    return { n: pronto.n, carregadas: blocosDeConexao(pronto.col).length };
  }
  async function lerConexoes({ prazoArea, prazoCliqueMs, chave, ate: ateData, quantidade }) {
    const pronto = await ate(colunaDeConexoes, prazoArea || 15000, 200);
    if (!pronto) return semListaDeConexoes();
    const { main, col, n } = pronto;
    const lidos = [];
    let cliques = 0;
    const fim = (parada) => ({ conexoes: lidos, total: n, lidas: lidos.length, cliques, parada,
      lido_ate: lidos.length ? lidos[lidos.length - 1].conectado_em : null });
    for (;;) {
      const bs = blocosDeConexao(col);
      for (let i = lidos.length; i < bs.length; i++) {
        const x = lerBlocoDeConexao(bs[i]);
        if (!x) return naoAchei(`o endereço do perfil no bloco ${i + 1} da lista de conexões`);
        if (ateData && !x.conectado_em) return naoAchei(`a data «Conexão feita em …» no bloco ${i + 1} da lista de conexões`);
        lidos.push(x);
        if (chave && x.chave === chave) return fim('achou');
        if (ateData && x.conectado_em < ateData) return fim('data');
        if (quantidade && lidos.length >= quantidade) return fim('quantidade');
      }
      if (lidos.length >= n) return fim('fim');
      // vigésima medida: numa aba nunca mostrada o botão não existe (só as 10 primeiras se leem); numa janela à vista
      // ele aparece em 1 s. Sem o botão desde o começo: a falha própria, sem resposta parcial
      const b = await ate(() => botaoCarregarMais(main), 3000, 100);
      if (!b && cliques === 0) {
        if (bs.length < Math.min(10, n)) return falha('nao_carregou', `lidas ${lidos.length} de ${n} conexões: as primeiras não terminaram de carregar (a página mostra ${Math.min(10, n)} na abertura)`);
        return falha('conexoes_so_a_vista', `a lista de conexões só carrega mais que as ${lidos.length} primeiras com a aba à vista (sem o botão «Carregar mais» nesta aba; o contador diz ${n}); nada foi devolvido`);
      }
      if (!b) return falha('nao_carregou', `lidas ${lidos.length} de ${n} conexões: o botão «Carregar mais» sumiu antes do fim da lista (o contador da página diz ${n})`);
      const antes = bs.length;
      b.click();
      cliques += 1;
      // espera chegar mais, ou o botão sumir (aí a volta seguinte diz se foi o fim ou se a lista parou antes dele)
      if (!(await ate(() => blocosDeConexao(col).length > antes || !b.isConnected, prazoCliqueMs || 10000, 100))) {
        return falha('nao_carregou', `lidas ${lidos.length} de ${n} conexões: o clique ${cliques} em «Carregar mais» não trouxe nenhuma em ${((prazoCliqueMs || 10000) / 1000).toFixed(0)} s`);
      }
    }
  }

  // As conexões já carregadas, sem clicar (vigésima medida: numa aba nunca mostrada só as 10 primeiras existem). Menos
  // blocos que os que a página mostra na abertura (10, ou o contador se for menor) depois do prazo: lista incompleta.
  async function conexoesCarregadasNaPagina({ prazoArea }) {
    const pronto = await ate(colunaDeConexoes, prazoArea || 15000, 200);
    if (!pronto) return semListaDeConexoes();
    const { col, n } = pronto;
    const minimo = Math.min(10, n);
    await ate(() => blocosDeConexao(col).length >= minimo, 5000, 200);
    const bs = blocosDeConexao(col);
    if (bs.length < minimo) return falha('nao_carregou', `lidas ${bs.length} de ${minimo} conexões da abertura da lista (o contador diz ${n}): a lista não terminou de carregar`);
    const lidos = [];
    for (let i = 0; i < bs.length; i++) {
      const x = lerBlocoDeConexao(bs[i]);
      if (!x) return naoAchei(`o endereço do perfil no bloco ${i + 1} da lista de conexões`);
      lidos.push(x);
    }
    return { conexoes: lidos, total: n };
  }
  // A busca de pessoas só de 1º grau pelo nome (vigésima medida): cada resultado é um cartão `main [role="listitem"]` com
  // o link `/in/<chave>` e «• 1°»; sem resultado, «Nenhum resultado». Nenhum dos dois no prazo: «não achei». «Nenhum
  // resultado» se confere de novo um instante depois (a página pode montar os cartões aos poucos: suposto).
  async function lerBuscaPrimeiroGrau({ prazoArea }) {
    const cartoes = () => Array.from(document.querySelectorAll('main [role="listitem"]')).filter((x) => x.querySelector('a[href*="/in/"]'));
    const vazio = () => /Nenhum resultado/.test(texto(document.querySelector('main')));
    let achado = await ate(() => (cartoes().length ? 'cartoes' : (vazio() ? 'vazio' : null)), prazoArea || 15000, 200);
    if (achado === 'vazio') { await espera(1500); achado = cartoes().length ? 'cartoes' : (vazio() ? 'vazio' : null); }
    if (!achado) return naoAchei('os resultados da busca de 1º grau (nem cartão, nem «Nenhum resultado»)');
    const out = [];
    for (const c of cartoes()) {
      const a = c.querySelector('a[href*="/in/"]');
      const u = new URL(a.getAttribute('href'), location.href);
      const m = /^\/in\/([^/?#]+)\/?$/.exec(u.pathname);
      if (!m) continue;
      const comTexto = Array.from(c.querySelectorAll('a[href*="/in/"]')).find((x) => texto(x));
      // o grau numa folha própria (medido: «• 1°»; o «º» também vale)
      const grau1 = Array.from(c.querySelectorAll('*')).some((el) => !el.children.length && /^[·•]?\s*1[°º]$/.test(texto(el)));
      out.push({ chave: chaveDe(m[1]), nome: comTexto ? texto(comTexto) : '', primeiro_grau: grau1 });
    }
    return { cartoes: out };
  }

  // ---------- Sales Navigator (décima a décima segunda medidas) ----------
  // A busca de pessoas: o total em texto («340 mil resultados»), `ol.artdeco-list` com até 25 `li.artdeco-list__item`
  // por página, paginação `.artdeco-pagination` com botões «Página N» (nomes legíveis medidos). Só 2 dos 25 itens vêm
  // preenchidos; cada um dos outros se preenche quando a página rola até ele, e só com a página à vista (décima
  // primeira medida). Lê-se rolando item a item; um item que não se preenche no prazo encerra a leitura com falha (a
  // busca nunca sai pela metade). Campos pelo `data-anonymize` medido; o lead pelo link `/sales/lead/`.
  function noBoasVindas() { return location.pathname.startsWith('/sales/on-boarding/'); }
  const BOAS_VINDAS = 'o Sales Navigator está nas boas-vindas (aceite de termos, que é da pessoa): nada foi clicado';
  const anon = (raiz, k) => raiz.querySelector(`[data-anonymize="${k}"]`);
  function itemPreenchido(li) { return !!(li.querySelector('a[href*="/sales/lead/"]') && texto(anon(li, 'person-name'))); }
  function lerItemSales(li) {
    const a = li.querySelector('a[href*="/sales/lead/"]');
    const u = new URL(a.getAttribute('href'), location.href);
    const emp = li.querySelector('a[href*="/sales/company/"]');
    const g = folhas(li).map(texto).find((x) => TEXTO_DE_GRAU.test(x));
    return { nome: texto(anon(li, 'person-name')), cargo: texto(anon(li, 'title')), empresa: texto(anon(li, 'company-name')),
      local: texto(anon(li, 'location')), grau: g ? GRAUS[g.replace(/^[·•]\s*/, '')] : null,
      lead_url: u.origin + u.pathname, lead: decodeURIComponent(u.pathname.split('/')[3] || '').split(',')[0],
      empresa_url: emp ? new URL(emp.getAttribute('href'), location.href).pathname : null };
  }
  function totalDaBusca(raiz) {
    const f = folhas(raiz).map(texto).find((x) => /^\d[\d.,]*( mil)? resultados?$/.test(x));
    if (!f) return null;
    const n = Number(f.split(' ')[0].replace(/[.,]/g, ''));
    return { texto: f, total: / mil /.test(f) ? n * 1000 : n, aproximado: / mil /.test(f) };
  }
  async function lerBuscaSales({ prazoItemMs }) {
    if (noBoasVindas()) return falha('recusa', BOAS_VINDAS);
    const ol = await ate(() => document.querySelector('ol.artdeco-list'), 8000, 200);
    if (!ol) return naoAchei('a lista de resultados da busca do Sales Navigator');
    const tot = totalDaBusca(document.body);
    if (!tot) return naoAchei('o total de resultados da busca do Sales Navigator');
    const lis = Array.from(ol.children).filter((x) => x.tagName === 'LI');
    const y0 = window.scrollY;
    for (let i = 0; i < lis.length; i++) {
      if (itemPreenchido(lis[i])) continue;
      lis[i].scrollIntoView({ block: 'center' });
      if (!(await ate(() => itemPreenchido(lis[i]), prazoItemMs || 4000, 100))) {
        const feitos = lis.filter(itemPreenchido).length;
        window.scrollTo(0, y0);
        const escondida = document.visibilityState === 'hidden';
        return { falha: escondida ? 'busca_sales_escondida' : 'nao_carregou', preenchidos: feitos, itens: lis.length,
          motivo: (escondida ? 'a busca do Sales Navigator só se preenche com a aba à vista' : 'a busca do Sales Navigator não terminou de se preencher')
            + `: o item ${i + 1} não se preencheu em ${((prazoItemMs || 4000) / 1000).toFixed(0)} s depois de rolado até ele (${feitos} de ${lis.length} itens preenchidos); nada foi devolvido` };
      }
    }
    window.scrollTo(0, y0);
    const pag = document.querySelector('.artdeco-pagination');
    const bts = pag ? Array.from(pag.querySelectorAll('button[aria-label^="Página "]')) : [];
    const atual = bts.find((b) => b.getAttribute('aria-current') === 'true');
    return { total: tot.total, total_texto: tot.texto, aproximado: tot.aproximado,
      pagina: atual ? Number(atual.getAttribute('aria-label').slice(7)) : 1,
      paginas: bts.length ? Math.max(...bts.map((b) => Number(b.getAttribute('aria-label').slice(7)) || 0)) : 1,
      endereco: location.pathname + location.search, itens: lis.map(lerItemSales) };
  }
  function irParaPaginaSales({ pagina }) {
    if (noBoasVindas()) return falha('recusa', BOAS_VINDAS);
    const b = Array.from(document.querySelectorAll('.artdeco-pagination button')).find((x) => x.getAttribute('aria-label') === `Página ${pagina}`);
    if (!b) return falha('recusa', `a busca não tem a página ${pagina}`);
    if (b.getAttribute('aria-current') === 'true') return { mudou: false };
    setTimeout(() => b.click(), 0);
    return { mudou: true };
  }
  // Do lead ao perfil comum (décima segunda medida): na página do lead, o botão «Abrir menu de estouro de ações» abre
  // o menu com o link «Visualizar perfil do LinkedIn», que leva ao endereço COMUM do perfil. Abre o menu, lê o link,
  // fecha o menu; não salva, não convida, não escreve nada.
  async function perfilDoLead() {
    if (noBoasVindas()) return falha('recusa', BOAS_VINDAS);
    const nome = await ate(() => texto(anon(document, 'person-name')), 8000, 200);
    const b = await ate(() => Array.from(document.querySelectorAll('button')).find((x) => x.getAttribute('aria-label') === 'Abrir menu de estouro de ações'), 5000, 200);
    if (!b) return naoAchei('o botão «Abrir menu de estouro de ações» do lead');
    b.click();
    const a = await ate(() => Array.from(document.querySelectorAll('a')).find((x) => texto(x) === 'Visualizar perfil do LinkedIn'), 5000, 100);
    if (!a) { b.click(); return naoAchei('o link «Visualizar perfil do LinkedIn» no menu do lead'); }
    const u = new URL(a.getAttribute('href'), location.href);
    b.click();   // fecha o menu
    const m = /^\/in\/([^/?#]+)\/?$/.exec(u.pathname);
    if (!m || ![location.origin, 'https://www.linkedin.com'].includes(u.origin)) return falha('recusa', `o link «Visualizar perfil do LinkedIn» não é um perfil comum: ${u.href}`);
    return { perfil_url: u.origin + u.pathname, chave: chaveDe(m[1]), nome: nome || null };
  }
  function lerItemDeConvite(it) {
    const a = it.querySelector('a[href*="/in/"]');
    if (!a) return null;
    const u = new URL(a.getAttribute('href'), location.href);
    const m = /\/in\/([^/?#]+)/.exec(u.pathname);
    if (!m) return null;
    const fs = folhas(it);
    const retirar = fs.findIndex((x) => texto(x) === 'Retirar');
    const tempo = fs.map(texto).find((x) => /^Enviad[oa]s? há /.test(x)) || '';
    const nota = retirar >= 0 ? fs.slice(retirar + 1).map(texto).join(' ') : '';
    // décima quinta medida: o primeiro link do item é o da foto, sem texto (a 0.7.0 leu o nome vazio por ele): o
    // nome é o primeiro link do mesmo perfil com texto ou, sem ele, a primeira linha de texto do item
    const comTexto = Array.from(it.querySelectorAll('a[href*="/in/"]')).find((x) => texto(x) && new URL(x.getAttribute('href'), location.href).pathname === u.pathname);
    const nome = comTexto ? texto(comTexto) : (fs.length ? texto(fs[0]) : '');
    return { chave: chaveDe(m[1]), perfil_url: u.origin + u.pathname, nome, tempo, nota: nota || null };
  }
  async function lerConvites({ prazoArea }) {
    const pronto = await ate(() => {
      const main = document.querySelector('main');
      if (!main) return null;
      const col = main.querySelector('[data-testid="lazy-column"]');
      const n = contadorDePessoas(main);
      return col && n !== null ? { col, n } : null;
    }, prazoArea || 15000, 200);
    if (!pronto) return naoAchei('a lista de convites enviados (o contador «Pessoas» e a coluna dos convites)');
    const itens = () => Array.from(pronto.col.querySelectorAll('[role="listitem"]'));
    await ate(() => itens().length >= pronto.n, 5000, 200);
    const lidos = itens().map(lerItemDeConvite).filter(Boolean);
    if (lidos.length < pronto.n) return falha('nao_carregou', `lidos ${lidos.length} de ${pronto.n} convites (o contador da página diz ${pronto.n}): a lista não terminou de carregar`);
    return lidos;
  }

  // ---------- retirar convite (vigésima terceira e vigésima quarta medidas) ----------
  // Na lista de convites enviados: o item pela chave do perfil; o link «Retirar convite enviado a <nome>» (um `a`, o
  // destino é a página inicial e o clique só abre o modal); o modal é um `dialog` aberto no documento, conferido pelo
  // título «Retirar convite» e pelo texto das 3 semanas (outro modal: «Cancelar» e nada retirado); o botão «Retirar»
  // dele. Recibo SÓ com as três coisas: o aviso «O convite enviado a <primeiro nome> foi retirado.», o item fora da lista
  // e o contador «Pessoas N» um a menos; faltando uma, falha sem recibo.
  let retiradoVisto = null;
  function vigiarRetirado(primeiro) {
    retiradoVisto = null;
    const alvo = `O convite enviado a ${primeiro} foi retirado.`;
    const fim = Date.now() + 30000;
    const t = setInterval(() => {
      const r = raizMensagens();
      const a = [document, r].filter(Boolean).flatMap(folhas).find((x) => texto(x) === alvo);
      if (a) { retiradoVisto = texto(a); clearInterval(t); } else if (Date.now() > fim) clearInterval(t);
    }, 100);
  }
  function modalAberto() { return Array.from(document.querySelectorAll('dialog')).find((d) => d.open) || null; }
  async function retirarConvite({ chave, nome, prazoArea }) {
    const pronto = await ate(() => {
      const main = document.querySelector('main');
      if (!main) return null;
      const col = main.querySelector('[data-testid="lazy-column"]');
      const n = contadorDePessoas(main);
      return col && n !== null ? { main, col, n } : null;
    }, prazoArea || 15000, 200);
    if (!pronto) return naoAchei('para retirar: a lista de convites enviados (o contador «Pessoas» e a coluna)');
    const itensR = () => Array.from(pronto.col.querySelectorAll('[role="listitem"]'));
    await ate(() => itensR().length >= pronto.n, 5000, 200);
    const lidos = itensR().map((it) => ({ it, x: lerItemDeConvite(it) })).filter((y) => y.x);
    const meu = lidos.find((y) => y.x.chave === chave);
    if (!meu) {
      if (pronto.n > lidos.length) return falha('nao_carregou', `lidos ${lidos.length} de ${pronto.n} convites, sem «${chave}»: a lista não terminou de carregar; nada foi retirado`);
      return falha('sem_convite', `«${chave}» não está na lista de convites enviados (${lidos.length} lidos, inteira): não há convite pendente a retirar; nada foi clicado`);
    }
    const nomeItem = meu.x.nome;
    if (!nomeItem) return naoAchei('o nome no item do convite');
    if (nome && nome !== nomeItem) return falha('recusa', `o convite da chave «${chave}» é de «${nomeItem}», não de «${nome}»; nada foi clicado`);
    const rot = `Retirar convite enviado a ${nomeItem}`;
    const link = Array.from(meu.it.querySelectorAll('a')).find((a) => (a.getAttribute('aria-label') || '') === rot);
    if (!link) return naoAchei(`o link «${rot}» no item do convite`);
    if (modalAberto()) return falha('recusa', 'já há um modal aberto na página; nada foi clicado');
    link.click();
    const dlg = await ate(modalAberto, 5000);
    if (!dlg) return naoAchei('o modal «Retirar convite» (um dialog aberto no documento)');
    const cancelar = () => { const b = Array.from(dlg.querySelectorAll('button')).find((x) => texto(x) === 'Cancelar'); if (b) b.click(); else if (dlg.open) dlg.close(); };
    const titulo = texto(dlg.querySelector('h2') || dlg.querySelector('header'));
    if (titulo !== 'Retirar convite') { cancelar(); return falha('recusa', `o modal aberto diz «${titulo}», não «Retirar convite»; nada foi retirado`); }
    if (!/3 semanas/.test(texto(dlg))) { cancelar(); return falha('recusa', 'o modal «Retirar convite» sem o texto das 3 semanas; nada foi retirado'); }
    const bot = Array.from(dlg.querySelectorAll('button')).find((b) => texto(b) === 'Retirar');
    if (!bot) { cancelar(); return naoAchei('o botão «Retirar» do modal'); }
    const n0 = pronto.n;
    vigiarRetirado(nomeItem.split(' ')[0]);
    setTimeout(() => bot.click(), 0);
    const ok = await ate(() => (retiradoVisto && !meu.it.isConnected && contadorDePessoas(pronto.main) === n0 - 1 ? true : null), 10000, 150);
    const depois = contadorDePessoas(pronto.main);
    if (!ok) return falha('recusa', `sem a confirmação da retirada na página (aviso: ${retiradoVisto ? 'visto' : 'não visto'}; item: ${meu.it.isConnected ? 'ainda na lista' : 'saiu'}; contador: ${n0} → ${depois})`);
    return { retirado: true, aviso: retiradoVisto, nome: nomeItem, contador_antes: n0, contador_depois: depois };
  }

  // O número do link de mensagens do menu do topo NÃO é sinal confiável de resposta nova (quarta e quinta
  // medidas: no feed vem sem número havendo não lida; varia com a página). Lido só como informação.
  // ---------- a caixa do Sales Navigator (vigésima segunda, vigésima sétima e vigésima oitava medidas) ----------
  // Vigésima oitava medida (CORRIGE a vigésima sétima): o primeiro `article` da página ENVOLVE A CAIXA INTEIRA, a lista e
  // a conversa; nada aqui se acha por estar ou não dentro dele (a 0.14.0 tirava tudo o que estava dentro e lia zero
  // mensagens). A lista é todo `li` › `a` com o link /sales/inbox/<identificador> (o `li` da lista não tem `article`),
  // com `[data-anonymize="person-name"]` (o nome), `[data-anonymize="general-blurb"]` (o trecho) e `time` («HH:MM»);
  // ela CHEGA DEPOIS DA PÁGINA e a leitura espera (vigésima sétima). Mensagem é todo `li` › `article`, fora do
  // formulário; as folhas, na ordem: o autor (`span` «Você» ou `span[data-anonymize="person-name"]`), `time` («HH:MM» e
  // `datetime` em UTC), o assunto da mensagem paga (`h3[data-anonymize="general-blurb"]` ANTES do corpo, só na
  // primeira), o corpo (`p[data-anonymize="general-blurb"]`) e o anexo (o mesmo `h3` DEPOIS do corpo, e o `p` do
  // tamanho). O nome da conversa aberta: `h2[aria-label="Conversa com <nome>"]`, com `[data-anonymize="person-name"]`
  // dentro. «Aceitou seu InMail» (vigésima nona medida, que corrige o lugar suposto na 0.15.0): mora DENTRO do item da
  // mensagem de resposta da pessoa, antes do corpo, num `span` com o ícone e o texto solto (ver `aceitouNaConversa`).
  // Uma conversa que a lista mostra com trecho
  // NUNCA volta com zero mensagens: é a falha `nao_carregou`. Caixa vazia só com o aviso de caixa vazia (o texto da
  // caixa vazia de verdade NÃO foi medido: aqui «Nenhuma conversa ainda.», o da mentira); sem itens e sem esse aviso no
  // prazo, `nao_carregou`. O identificador termina em «=» (um ou dois).
  // Da vigésima segunda: a caixa é `textarea[name="message"]` num formulário com «Anexar arquivo» e «Enviar»
  // (`type=button`); UM campo de arquivo sem rótulo FORA do formulário; a prévia é `h3.attachment-filename`.
  const ID_CAIXA = /^[A-Za-z0-9_-]+={0,2}$/;
  const CAIXA_VAZIA = 'Nenhuma conversa ainda.';
  const MARCA_ACEITE = 'Aceitou seu InMail';
  function idDaCaixa(href) {
    const m = /^\/sales\/inbox\/([^/?#]+)\/?$/.exec(new URL(href, location.href).pathname);
    if (!m) return null;
    let id = m[1];
    try { id = decodeURIComponent(id); } catch (_) { /* fica */ }
    return ID_CAIXA.test(id) ? id : null;
  }
  function linksDaLista() {
    return Array.from(document.querySelectorAll('li > a[href*="/sales/inbox/"]')).filter((a) => idDaCaixa(a.getAttribute('href')));
  }
  function caixaVazia() { return folhas(document.body).some((x) => texto(x) === CAIXA_VAZIA); }
  function itemDaLista(a) {
    return { conversa: idDaCaixa(a.getAttribute('href')), nome: texto(a.querySelector('[data-anonymize="person-name"]')),
      trecho: textoVisto(a.querySelector('[data-anonymize="general-blurb"]')), hora: texto(a.querySelector('time')) || null };
  }
  function itemDaConversa(conversa) {
    const a = linksDaLista().find((x) => idDaCaixa(x.getAttribute('href')) === conversa);
    return a ? itemDaLista(a) : null;
  }
  async function lerListaSales({ prazoMs = 12000 } = {}) {
    if (!location.pathname.startsWith('/sales/inbox')) return naoAchei('a caixa do Sales Navigator (/sales/inbox)');
    const pronta = await ate(() => {
      if (linksDaLista().length) return 'itens';
      if (caixaVazia()) return 'vazia';
      return null;
    }, prazoMs, 150);
    if (!pronta) {
      return falha('nao_carregou', `a lista da caixa do Sales Navigator não chegou em ${(prazoMs / 1000).toFixed(0)} s (nem conversa nem o aviso de caixa vazia): não sei se está vazia`);
    }
    if (pronta === 'vazia') return { conversas: [], vazia: true, aberta: idDaCaixa(location.href) };
    const vistos = new Set();
    const out = [];
    for (const a of linksDaLista()) {
      const it = itemDaLista(a);
      if (vistos.has(it.conversa)) continue;
      vistos.add(it.conversa);
      out.push(it);
    }
    return { conversas: out, vazia: false, aberta: idDaCaixa(location.href) };
  }
  // as mensagens: todo `li` › `article` fora do formulário (e nenhum que traga o link de um item da lista)
  function mensagensSales() {
    return Array.from(document.querySelectorAll('li > article'))
      .filter((a) => !a.closest('form') && !a.querySelector('a[href*="/sales/inbox/"]'));
  }
  function lerMensagemSales(art, i, conversa) {
    const fs = Array.from(art.querySelectorAll('*')).filter((x) => !x.children.length && (texto(x) || x.tagName === 'TIME'));
    const pessoa = art.querySelector('[data-anonymize="person-name"]');
    const primeira = fs[0] || null;
    const eu = !!primeira && !primeira.matches('[data-anonymize]') && texto(primeira) === 'Você';
    const t = art.querySelector('time');
    const corpo = art.querySelector('p[data-anonymize="general-blurb"]');
    let assunto = null; let anexo = null; let tamanho = null;
    for (const h of art.querySelectorAll('h3[data-anonymize="general-blurb"]')) {
      // a posição separa: antes do corpo é o assunto; depois do corpo é o nome do anexo (e o tamanho logo depois)
      const depois = corpo ? !!(corpo.compareDocumentPosition(h) & Node.DOCUMENT_POSITION_FOLLOWING) : false;
      if (depois) {
        anexo = texto(h);
        const prox = h.nextElementSibling;
        if (prox && /^\d+(?:[.,]\d+)?\s*(?:b|kb|mb)$/i.test(texto(prox))) tamanho = texto(prox);
      } else assunto = texto(h);
    }
    const datahora = t ? (t.getAttribute('datetime') || null) : null;
    return { urn: `sn:${conversa}:${i}:${datahora || ''}`, autor: eu ? 'eu' : (pessoa ? 'pessoa' : 'desconhecido'),
      nome: eu ? null : texto(pessoa), hora: t ? (texto(t) || null) : null, datahora_utc: datahora,
      assunto, texto: textoVisto(corpo), anexo, tamanho };
  }
  // o nome da conversa aberta: o título com rótulo «Conversa com <nome>» (vigésima oitava medida)
  function nomeDaConversa() {
    const h = Array.from(document.querySelectorAll('h2[aria-label]')).find((x) => x.getAttribute('aria-label').startsWith('Conversa com '));
    if (!h) return '';
    return texto(h.querySelector('[data-anonymize="person-name"]')) || limpo(h.getAttribute('aria-label').slice('Conversa com '.length));
  }
  // «Aceitou seu InMail» (vigésima nona medida): a marca mora DENTRO do item da mensagem de resposta da pessoa
  // (`li` › `article` › `div` › `div` › `span`), antes do corpo; o `span` tem um ícone (`li-icon`) e o texto solto ao
  // lado, sem folha própria. Vale o elemento DENTRO de um item de mensagem cujo texto PRÓPRIO (só os nós de texto
  // dele, sem os filhos) é exatamente a marca, fora do que a pessoa escreve: nada com `data-anonymize` (o corpo `p`, o
  // assunto e o nome do anexo `h3`, o nome do autor), nem dentro disso. A mensagem que só CITA a frase, da pessoa ou
  // do dono da conta, no corpo ou no assunto, não é aceite.
  function textoProprio(x) {
    return limpo(Array.from(x.childNodes).filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => n.textContent).join(' '));
  }
  function marcaDeAceite(art) {
    return Array.from(art.querySelectorAll('*')).some((x) => !x.closest('[data-anonymize]') && textoProprio(x) === MARCA_ACEITE);
  }
  function aceitouNaConversa() { return mensagensSales().some(marcaDeAceite); }
  async function lerConversaSales({ conversa, prazoMs = 12000 }) {
    if (idDaCaixa(location.href) !== conversa) return falha('recusa', `a página aberta não é a conversa ${conversa}`);
    // espera as mensagens; zero mensagens só vale quando a lista já chegou e mostra a conversa SEM trecho
    const pronto = await ate(() => {
      if (mensagensSales().length) return 'mensagens';
      const it = itemDaConversa(conversa);
      if (it && !it.trecho && document.querySelector('form textarea[name="message"]')) return 'sem';
      return null;
    }, prazoMs, 150);
    if (!pronto) {
      const it = itemDaConversa(conversa);
      if (it && it.trecho) return falha('nao_carregou', `a lista mostra esta conversa com o trecho «${it.trecho.slice(0, 60)}», e nenhuma mensagem dela apareceu em ${(prazoMs / 1000).toFixed(0)} s: a conversa não carregou (não é conversa sem mensagem)`);
      return falha('nao_carregou', `a conversa da caixa do Sales Navigator não carregou em ${(prazoMs / 1000).toFixed(0)} s (nem mensagens nem a lista que diga se ela tem trecho)`);
    }
    if (pronto === 'mensagens') {
      // as mensagens assentadas: o mesmo número por meio segundo (no máximo 3 s)
      let n = -1; const fimA = Date.now() + 3000;
      while (Date.now() < fimA) { const k = mensagensSales().length; if (k === n) break; n = k; await new Promise((ok) => setTimeout(ok, 500)); }
    }
    const ms = mensagensSales().map((a, i) => lerMensagemSales(a, i, conversa));
    return { conversa, nome: nomeDaConversa(), mensagens: ms, respondeu: ms.some((x) => x.autor === 'pessoa'), aceitou: aceitouNaConversa() };
  }
  function previaSales(nome) {
    return Array.from(document.querySelectorAll('h3.attachment-filename')).some((h) => texto(h) === nome)
      || folhas(document.body).some((x) => texto(x) === 'Remover anexo ' + nome);
  }
  function previasSales() { return Array.from(document.querySelectorAll('h3.attachment-filename')).map(texto); }
  async function responderSales({ conversa, texto: t, anexo, nome }) {
    const lida = await lerConversaSales({ conversa });
    if (lida.falha) return lida;
    // só responder em conversa em que a pessoa já respondeu: escrever sem o aceite é mensagem paga nova
    if (!lida.respondeu) return falha('mensagem_paga', `a pessoa ainda não respondeu nesta conversa: escrever aqui seria outra mensagem paga; nada foi enviado`);
    if (nome && lida.nome !== nome) return falha('recusa', `a conversa aberta é de «${lida.nome}», não de «${nome}»; nada foi enviado`);
    const form = Array.from(document.querySelectorAll('form')).find((f) => f.querySelector('textarea[name="message"]'));
    if (!form) return naoAchei('a caixa de escrever da conversa (textarea[name="message"])');
    const caixa = form.querySelector('textarea[name="message"]');
    const botao = Array.from(form.querySelectorAll('button')).find((b) => texto(b) === 'Enviar');
    if (!botao) return naoAchei('o botão «Enviar» da caixa');
    if (previasSales().length) return falha('recusa', 'a caixa já tem anexo posto: nada foi enviado');
    caixa.focus();
    caixa.select();
    document.execCommand('delete', false, null);
    if (t) document.execCommand('insertText', false, t);
    if (anexo) {
      const campo = campoArquivoDe(document, anexo);
      if (!campo) return falha('recusa', `nenhum campo de arquivo aceita «${anexo.nome}»; nada foi enviado`);
      const dt = new DataTransfer();
      dt.items.add(arquivoDe(anexo));
      campo.files = dt.files;
      campo.dispatchEvent(new Event('change', { bubbles: true }));
      if (!(await ate(() => previaSales(anexo.nome), 8000, 100))) return falha('nao_carregou', `a prévia do anexo «${anexo.nome}» não apareceu em 8 s; nada foi enviado`);
    }
    if (!(await ate(() => !botao.disabled, 5000, 50))) return falha('recusa', '«Enviar» não ligou');
    // na hora do clique: a conversa, a pessoa, o texto e o anexo ainda são os pedidos?
    if (idDaCaixa(location.href) !== conversa) return falha('recusa', 'a conversa mudou antes do clique; nada foi enviado');
    if (limpo(caixa.value) !== limpo(t)) return falha('recusa', 'o texto na caixa não é o pedido; nada foi enviado');
    const pv = previasSales();
    if (anexo ? !(pv.length === 1 && pv[0] === anexo.nome) : pv.length) return falha('recusa', `o anexo na caixa não é o pedido (${pv.join(', ') || 'nenhum'}); nada foi enviado`);
    const antes = mensagensSales().length;
    botao.click();
    // o recibo só com a mensagem NOVA na conversa (depois das que havia), nossa, com o texto e o nome do arquivo
    const nova = await ate(() => mensagensSales().map((a, i) => lerMensagemSales(a, i, conversa)).slice(antes)
      .find((x) => x.autor === 'eu' && limpo(x.texto) === limpo(t) && (!anexo || x.anexo === anexo.nome)), 15000, 150);
    if (location.pathname.startsWith('/checkpoint/')) return falha('verificacao', 'pedido de verificação');
    if (!nova) return falha('recusa', 'sem a mensagem na conversa (com o texto' + (anexo ? ` e o anexo «${anexo.nome}»` : '') + ') depois de «Enviar»: sem recibo');
    return { urn: nova.urn || null, conversa, mensagem: nova };
  }

  // ---------- o conserto pela IA: o retrato do pedaço e o teste da regra (itens 86 e 87) ----------
  // O retrato leva SÓ o pedaço onde o campo mora: a área principal (`main`) do perfil para o nome, o cargo e o controle
  // de convidar; os formulários de escrever para o campo de escrever; a lista das mensagens para a hora. Cópia sem
  // roteiro, estilo, modelo, imagem, quadro, valor de campo, texto digitado na caixa e atributo de estilo, de evento ou
  // de endereço de mídia; até 60 mil letras. Nunca cookie, nunca a página inteira.
  const TETO_RETRATO = 60000;
  function pedacoDe(campo) {
    const main = document.querySelector('main');
    if (campo === 'perfil.nome' || campo === 'perfil.cargo' || campo === 'perfil.convidar') return main ? [main] : [];
    if (campo === 'conversa.escrever') return main ? Array.from(main.querySelectorAll('form')) : [];
    if (campo === 'conversa.hora') {
      const m = document.querySelector('[data-event-urn]');
      const ul = m && m.closest('ul');
      return ul ? [ul] : (main ? [main] : []);
    }
    return [];
  }
  function limparCopia(el) {
    const c = el.cloneNode(true);
    for (const x of c.querySelectorAll('script, style, template, noscript, iframe, object, embed, svg, img, picture, video, audio, canvas, link, meta')) x.remove();
    for (const x of c.querySelectorAll('textarea')) x.textContent = '';
    for (const x of [c, ...c.querySelectorAll('*')]) {
      if (x.getAttribute && x.getAttribute('contenteditable') === 'true') x.textContent = '';
      for (const a of Array.from(x.attributes || [])) {
        const n = a.name.toLowerCase();
        if (n === 'style' || n === 'value' || n === 'src' || n === 'srcset' || n.startsWith('on')) x.removeAttribute(a.name);
      }
    }
    const tw = document.createTreeWalker(c, NodeFilter.SHOW_COMMENT);
    const comentarios = [];
    while (tw.nextNode()) comentarios.push(tw.currentNode);
    for (const x of comentarios) x.remove();
    return c.outerHTML;
  }
  function retrato({ campo }) {
    if (!CAMPOS_DE_REGRA.includes(campo)) return falha('recusa', 'campo desconhecido: ' + campo);
    const ps = pedacoDe(campo);
    if (!ps.length) return naoAchei(`o pedaço da página onde mora ${campo}`);
    let html = ps.map(limparCopia).join('\n');
    const cortado = html.length > TETO_RETRATO;
    if (cortado) html = html.slice(0, TETO_RETRATO);
    return { campo, retrato: html, letras: html.length, cortado };
  }
  // O teste próprio de cada campo (o mesmo do acesso de ensaio): o nome e o cargo do DONO (na primeira seção, com
  // texto); o controle de convidar do dono (na primeira seção); a hora (um instante legível em `datetime` ou
  // `data-quando`); o campo de escrever (dentro de um formulário, caixa de texto ou editável).
  function testarRegra({ campo, regra }) {
    if (!CAMPOS_DE_REGRA.includes(campo)) return falha('recusa', 'campo desconhecido: ' + campo);
    if (!lerRegra(regra)) return { passou: false, valor: '', motivo: 'a regra não está na forma tag ou tag[atributo=valor]' };
    const raiz = document.querySelector('main') || document;
    const x = pelaRegra(raiz, regra);
    if (!x) return { passou: false, valor: '', motivo: 'a regra não acha nada na página' };
    const sec = primeiraSecao();
    const noDono = !!sec && x.closest('section') === sec;
    let passou = false; let valor = ''; let motivo = '';
    if (campo === 'perfil.nome' || campo === 'perfil.cargo') {
      valor = texto(x); passou = noDono && !!valor; motivo = 'fora do topo do dono do perfil';
    } else if (campo === 'perfil.convidar') {
      valor = texto(x) || x.getAttribute('aria-label') || ''; passou = noDono; motivo = 'não é o controle do dono do perfil';
    } else if (campo === 'conversa.hora') {
      valor = x.getAttribute('datetime') || x.getAttribute('data-quando') || ''; passou = !!valor && !Number.isNaN(Date.parse(valor)); motivo = 'não é uma hora';
    } else if (campo === 'conversa.escrever') {
      passou = !!x.closest('form') && (x.tagName === 'TEXTAREA' || x.getAttribute('contenteditable') === 'true'); motivo = 'não é campo de escrever';
    }
    return { passou, valor, motivo: passou ? '' : motivo };
  }

  function lerMenu() {
    const a = Array.from(document.querySelectorAll('header a[href*="/messaging/"], nav a[href*="/messaging/"]'))[0];
    const aviso = 'o número do menu não é sinal confiável de resposta nova (some no feed e varia com a página); use a lista de conversas';
    if (!a) return { nao_lidas: null, confiavel: false, aviso };
    const m = /^(\d+)\s/.exec(texto(a));
    return { nao_lidas: m ? Number(m[1]) : null, confiavel: false, aviso };
  }

  const OPS = {
    estado: () => ({ origem: performance.timeOrigin, url: location.href, caminho: location.pathname + location.search,
      verificacao: location.pathname.startsWith('/checkpoint/'),
      area_carregada: areaCarregada(), visibilidade_informada_pela_pagina: document.visibilityState }),
    ler_busca: lerBusca,
    ler_perfil: lerPerfil,
    recipiente,
    convite,
    conferir_convite: conferirConvite,
    abrir_bolha: abrirBolha,
    enviar_na_bolha: enviarNaBolha,
    ler_lista: lerLista,
    clicar_item: clicarItem,
    ler_conversa: lerConversa,
    enviar_na_conversa: enviarNaConversa,
    enviar_na_nova: enviarNaNova,
    ler_convites: lerConvites,
    retirar_convite: retirarConvite,
    ler_conexoes: lerConexoes,
    contar_conexoes: contarConexoes,
    conexoes_carregadas: conexoesCarregadasNaPagina,
    ler_busca_primeiro_grau: lerBuscaPrimeiroGrau,
    ler_busca_sales: lerBuscaSales,
    ir_para_pagina_sales: irParaPaginaSales,
    perfil_do_lead: perfilDoLead,
    ler_menu: lerMenu,
    ler_lista_sales: lerListaSales,
    ler_conversa_sales: lerConversaSales,
    responder_sales: responderSales,
    retrato,
    testar_regra: testarRegra,
  };

  chrome.runtime.onMessage.addListener((msg, remetente, responder) => {
    if (!msg || msg.para !== 'pagina' || remetente.id !== chrome.runtime.id) return false;
    const f = OPS[msg.op];
    // as regras em uso vêm com toda pergunta (o roteiro de fundo as guarda); sem elas, as do programa
    REGRAS = (msg.args && msg.args.regras && typeof msg.args.regras === 'object') ? msg.args.regras : {};
    if (!f) { responder(falha('rede', 'operação desconhecida na página: ' + msg.op)); return false; }
    Promise.resolve().then(() => f(msg.args || {})).then(responder, (e) => responder(falha('rede', String(e && e.message || e))));
    return true;
  });
})();
