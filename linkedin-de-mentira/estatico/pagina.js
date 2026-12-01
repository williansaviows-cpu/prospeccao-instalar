// Roteiro das telas do LinkedIn de mentira. Só fala com o próprio servidor de telas (/_acoes/..., /_dados/...).
// Os ids que ele usa vêm do servidor em window.__MENTIRA__ (embaralhados pela semente).
//
// A ÁREA DE MENSAGENS (medido em 19/11/2026, arquivo de medida da página de verdade, três medidas):
// mora numa raiz separada aberta (shadow root, modo aberto) do elemento #interop-outlet, com as classes
// legíveis «msg-…». A raiz existe desde o início, mas a área só é CARREGADA depois que a aba foi mostrada
// uma vez; numa aba nunca mostrada ela fica vazia e o clique em «Enviar mensagem» segue o link para
// /messaging/compose/ (que leva a /messaging/thread/new/). Depois de carregada, a conversa abre, lê e envia
// mesmo com a aba escondida. A carga vale POR PÁGINA (quinta medida): só a página que ficou à vista (aba
// ativa na janela) carrega a área; recarregada em segundo plano, não carrega de novo.
//
// A PÁGINA DA CONVERSA (/messaging/thread/<id>/, quinta medida) não usa a raiz separada: lista e conversa
// estão no documento principal e carregam numa aba nunca mostrada. Cada item da lista é um <li> sem link e
// sem identificador da conversa; clicar nele abre a conversa. A RAIZ /messaging/ abre sozinha a conversa
// mais recente e a marca como lida (quinta medida). A «mensagem nova» (/messaging/thread/new/, sexta medida)
// mostra a lista sem abrir conversa.
(function () {
  const C = window.__MENTIRA__ || {};
  // geração do roteiro: na troca de conversa sem recarregar (oitava medida) o roteiro roda de novo no mesmo
  // documento; o que ficou ligado ao documento pela geração anterior para de agir
  const G = (window.__MENTIRA_G__ = (window.__MENTIRA_G__ || 0) + 1);
  const vivo = () => window.__MENTIRA_G__ === G;
  const $ = (id, raiz) => (id ? (raiz || document).getElementById(id) : null);
  const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // medida de 24/11/2026 (TELAS.md 6n; a mesma forma de `corpo_html` em telas.py): o corpo com quebra de linha tem
  // cada linha num nó de texto cercado por comentários vazios e as linhas separadas por <br> (linha em branco: dois),
  // sem espaço no texto entre elas; o e-mail vira um <a href="mailto:…"> precedido por um <span> só com um espaço.
  // Sem quebra de linha, o texto escapado, como antes.
  const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
  function linhaMedida(linha, ultima) {
    let out = ''; let i = 0;
    for (const mt of linha.matchAll(EMAIL)) {
      let antes = linha.slice(i, mt.index);
      const espaco = antes.endsWith(' ');
      if (espaco) antes = antes.slice(0, -1);
      if (antes) out += '<!---->' + esc(antes) + (espaco ? '' : '<!---->');
      if (espaco) out += '<span class="white-space-pre"> </span>';
      out += `<a href="mailto:${esc(mt[0])}"><!---->${esc(mt[0])}<!----></a>`;
      i = mt.index + mt[0].length;
    }
    if (linha.slice(i)) out += '<!---->' + esc(linha.slice(i)) + (ultima ? '' : '<!---->');
    return out;
  }
  function corpoHtml(texto) {
    const s = String(texto == null ? '' : texto);
    if (!s.includes('\n')) return esc(s);
    const linhas = s.replace(/\r\n/g, '\n').split('\n');
    return linhas.map((x, i) => linhaMedida(x, i === linhas.length - 1)).join('<br>');
  }

  // medida de 24/11/2026 (TELAS.md 6p; o mesmo de telas.py): a imagem enviada na mensagem
  const TEXTO_DA_IMAGEM = 'Clique ou pressione Enter para exibir na pré-visualização da imagem';
  const ESCONDIDO = 'position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)';
  const IMAGEM_FIXA = 'data:image/gif;base64,R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==';
  const eImagem = (a) => String((a && a.tipo) || '').toLowerCase().startsWith('image/');

  async function postar(caminho, corpo) {
    const r = await fetch(caminho, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo),
    });
    let j = {};
    try { j = await r.json(); } catch (_) { j = {}; }
    return { status: r.status, j };
  }

  // 403 = pedido de verificação; 429 = aviso de limite
  function tratarErro(r) {
    if (r.status === 403) { location.href = '/checkpoint/challenge/'; return true; }
    if (r.status === 429) { const a = $(C.limite); if (a) a.hidden = false; return true; }
    return r.status !== 200;
  }

  function enviadoEm(iso) {
    const d = new Date(iso);
    const dd = String(d.getDate()).padStart(2, '0'); const mm = String(d.getMonth() + 1).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0'); const mi = String(d.getMinutes()).padStart(2, '0');
    // a hora vem do relógio do ensaio, com o fuso dele: lê-se do texto ISO para não depender do fuso da máquina
    const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(iso || '');
    if (m) return `Enviado em ${m[3]}/${m[2]}/${m[1]} às ${m[4]}:${m[5]}`;
    return `Enviado em ${dd}/${mm}/${d.getFullYear()} às ${hh}:${mi}`;
  }

  if (C.limiteFechar) {
    const b = $(C.limiteFechar);
    if (b) b.addEventListener('click', () => { $(C.limite).hidden = true; });
  }

  // ---------- convite com e sem nota ----------
  const d = $(C.dialogo);
  let pessoaAtual = null;
  function fecharDialogo() {
    if (!d) return;
    d.hidden = true;
    $(C.notaArea).hidden = true; $(C.enviarComNota).hidden = true;
    $(C.semNota).hidden = false; $(C.addNota).hidden = false; $(C.nota).value = '';
  }
  (C.conectar || []).forEach(([bid, pid]) => {
    const b = $(bid);
    if (b) b.addEventListener('click', () => { pessoaAtual = pid; d.hidden = false; });
  });
  if (d) {
    $(C.addNota).addEventListener('click', () => {
      $(C.notaArea).hidden = false; $(C.enviarComNota).hidden = false;
      $(C.semNota).hidden = true; $(C.addNota).hidden = true; $(C.nota).focus();
    });
    $(C.fechar).addEventListener('click', fecharDialogo);
    const enviar = async (nota) => {
      const r = await postar('/_acoes/convite', { pessoa: pessoaAtual, nota });
      fecharDialogo();
      if (!tratarErro(r)) location.reload();
    };
    $(C.semNota).addEventListener('click', () => enviar(null));
    $(C.enviarComNota).addEventListener('click', () => enviar($(C.nota).value));
  }

  // ---------- escrever e enviar mensagem (com anexo opcional) ----------
  function tamanhoB(n) {
    n = Number(n) || 0;
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1).replace('.', ',')} KB`;
    return `${(n / 1024 / 1024).toFixed(1).replace('.', ',')} MB`;
  }
  function lerArquivo(arquivo) {
    return new Promise((ok, falha) => {
      const leitor = new FileReader();
      leitor.onload = () => ok(String(leitor.result).split(',')[1] || '');
      leitor.onerror = () => falha(leitor.error);
      leitor.readAsDataURL(arquivo);
    });
  }

  // Décima oitava medida: os campos de arquivo do formulário (dois, sem rótulo; o primeiro só de imagem). Posto um
  // arquivo que o campo aceita, a prévia aparece no formulário (nome, tamanho «192 b», «Anexo», botão de tirar sem
  // rótulo) e o CAMPO FICA VAZIO: o anexo posto mora na prévia, não no campo. Arquivo que o campo não aceita: o campo
  // se esvazia e nada aparece (suposto). Um anexo por vez (o segundo troca o primeiro: suposto).
  function aceita(accept, arquivo) {
    const tipos = String(accept || '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
    if (!tipos.length) return true;
    const nome = arquivo.name.toLowerCase(); const mime = (arquivo.type || '').toLowerCase();
    return tipos.some((t) => (t.startsWith('.') ? nome.endsWith(t) : (t.endsWith('/*') ? mime.startsWith(t.slice(0, -1)) : mime === t)));
  }
  function ligarAnexos(campos, previas, rever) {
    const estado = { anexo: null };
    const tirar = () => { estado.anexo = null; if (previas) previas.replaceChildren(); rever(); };
    for (const campo of campos) {
      campo.addEventListener('change', async () => {
        const arq = campo.files && campo.files[0];
        if (!arq) return;
        if (!aceita(campo.getAttribute('accept'), arq)) { campo.value = ''; return; }
        const b64 = await lerArquivo(arq);
        await espera(Number(C.atrasoPrevia) || 0);
        if (!vivo()) return;
        campo.value = '';
        estado.anexo = { nome: arq.name, tipo: arq.type || 'application/octet-stream', conteudo_base64: b64, tamanho: arq.size };
        if (previas) {
          previas.innerHTML = '<figure class="msg-form__attachment-preview">'
            + `<h3>${esc(arq.name)}</h3><span>${esc(arq.size)} b</span><p>Anexo</p>`
            + '<button type="button" class="msg-attachment-preview__remove-attachment"><span class="close-small" aria-hidden="true">×</span></button>'
            + '</figure>';
          previas.querySelector('button').addEventListener('click', tirar);
        }
        rever();
      });
    }
    return { estado, tirar };
  }

  // a caixa de escrever: o editável medido ou, na versão mudada do campo (itens 86 e 87, só teste), uma caixa de texto
  const textoDaCaixa = (c) => (c.tagName === 'TEXTAREA' ? c.value : c.innerText);
  const limparCaixa = (c) => { if (c.tagName === 'TEXTAREA') c.value = ''; else c.textContent = ''; };

  // O botão de enviar fica desligado até a caixa ter texto (ou anexo) e liga um instante depois da
  // digitação, não no mesmo passo (medido na bolha). Com o anexo posto e a caixa vazia fica LIGADO (18ª medida).
  function ligarBotao(caixa, botao, campoArquivo, temAnexo) {
    let prazo = null;
    const rever = () => {
      clearTimeout(prazo);
      botao.disabled = true;
      const tem = textoDaCaixa(caixa).trim() || (temAnexo && temAnexo())
        || (campoArquivo && campoArquivo.files && campoArquivo.files.length);
      if (tem) prazo = setTimeout(() => { botao.disabled = false; }, Number(C.atrasoBotao) || 0);
    };
    caixa.addEventListener('input', rever);
    if (campoArquivo) campoArquivo.addEventListener('change', rever);
    if (C.falha === 'caixa-altera-texto') {
      // defeito de propósito (só teste): a página mexe no texto depois da digitação
      caixa.addEventListener('input', () => setTimeout(() => {
        if (caixa.innerText.trim() && !caixa.innerText.endsWith(' [editado]')) caixa.append(' [editado]');
      }, 20));
    }
    return rever;
  }

  // `campos` (lista de campos de arquivo, com prévia; o formulário da página da conversa e da mensagem nova) ou
  // `campoArquivo` (um campo só, sem prévia: a bolha, cuja forma de anexo não foi medida)
  function ligarCompositor(caixa, botao, alvo, aoEnviar, campoArquivo, campos, previas) {
    if (!caixa || !botao) return;
    let anexos = null;
    const rever = ligarBotao(caixa, botao, campos ? null : campoArquivo, () => !!(anexos && anexos.estado.anexo));
    if (campos && campos.length) anexos = ligarAnexos(campos, previas, rever);
    botao.addEventListener('click', async (e) => {
      e.preventDefault();
      if (botao.disabled) return;
      const texto = textoDaCaixa(caixa).trim();
      let anexo = anexos ? anexos.estado.anexo : null;
      const arquivo = !anexos && campoArquivo && campoArquivo.files && campoArquivo.files[0];
      if (!texto && !anexo && !arquivo) return;
      const corpo = Object.assign({ texto }, typeof alvo === 'function' ? alvo() : alvo);
      if (arquivo) {
        anexo = { nome: arquivo.name, tipo: arquivo.type || 'application/octet-stream',
          conteudo_base64: await lerArquivo(arquivo), tamanho: arquivo.size };
      }
      if (anexo) corpo.anexo = { nome: anexo.nome, tipo: anexo.tipo, conteudo_base64: anexo.conteudo_base64 };
      const meta = anexo ? { nome: anexo.nome, tamanho: anexo.tamanho, tipo: anexo.tipo } : null;
      if (C.falha === 'envio-sem-confirmacao') {
        // defeito de propósito (só teste): a mensagem aparece na tela sem identificador nem indicador de
        // enviada, e nada chega ao servidor
        aoEnviar({ urn: '', hora: '' , semConfirmacao: true }, texto, meta);
        limparCaixa(caixa); if (anexos) anexos.tirar(); rever();
        return;
      }
      if (C.falha === 'anexo-some-no-envio' && anexo) {
        // defeito de propósito (só teste): a mensagem sai SEM o anexo (só o texto), e a prévia some
        delete corpo.anexo;
        const r0 = await postar('/_acoes/mensagem', Object.assign(corpo, { texto: texto || '(sem texto)' }));
        if (!tratarErro(r0)) { aoEnviar(r0.j, corpo.texto, null); limparCaixa(caixa); if (anexos) anexos.tirar(); rever(); }
        return;
      }
      const r = await postar('/_acoes/mensagem', corpo);
      if (!tratarErro(r)) {
        if (campoArquivo) campoArquivo.value = '';
        aoEnviar(r.j, texto, meta);
        // décima nona medida: depois do envio a prévia sai da caixa de escrever
        limparCaixa(caixa); if (anexos) anexos.tirar(); rever();
      }
    });
  }

  // página da conversa e página de mensagem nova: a mensagem enviada entra na lista, sem recarregar (suposto).
  // Na mensagem nova, depois do primeiro envio o endereço passa a /messaging/thread/<id>/ sem recarregar
  // (suposto) e o título vira o nome do destinatário.
  function ligarConversa(raiz) {
    const alvo = () => (C.conversa ? { conversa: C.conversa } : (C.nova ? { pessoa: C.nova } : null));
    if (alvo()) {
      ligarCompositor($(C.caixa, raiz), $(C.enviar, raiz), alvo, (j, texto, anexo) => {
        const listas = Array.from(document.querySelectorAll('ul[role="list"]'))
          .filter((u) => u.querySelector('[data-event-urn]'));
        const lista = $(C.novaMsgs) || listas[listas.length - 1] || document.querySelector('main');
        const li = document.createElement('li');
        const linha = document.createElement('div');
        linha.className = 'msg-s-event-listitem';
        if (j.urn) linha.setAttribute('data-event-urn', j.urn);
        // décima nona medida: mensagem só com anexo não tem corpo de texto; o anexo é um botão sem rótulo com o nome,
        // o tamanho («785 B») e «Baixar»
        if (texto) { const p = document.createElement('p'); p.className = 'msg-s-event-listitem__body'; p.innerHTML = corpoHtml(texto); linha.append(p); }
        if (anexo && eImagem(anexo)) {
          // medida de 24/11/2026 (TELAS.md 6p): a imagem enviada, num botão com a frase da pré-visualização; sem «Baixar» nem nome
          const g = document.createElement('button'); g.type = 'button';
          g.innerHTML = `<span style="${ESCONDIDO}">${esc(TEXTO_DA_IMAGEM)}</span><img class="msg-s-event-listitem__image" src="${IMAGEM_FIXA}" alt="">`;
          linha.append(g);
        } else if (anexo) {
          const g = document.createElement('button'); g.type = 'button';
          g.className = 'msg-s-event-listitem__download-attachment-button';
          g.innerHTML = `<p class="ui-attachment__filename">${esc(anexo.nome)}</p><p class="ui-attachment__filesize">${esc(tamanhoB(anexo.tamanho))}</p><span>Baixar</span>`;
          linha.append(g);
        }
        if (j.hora) {
          const ind = document.createElement('span'); ind.setAttribute('role', 'img');
          ind.className = 'msg-s-event-with-indicator__sending-indicator--sent';
          ind.setAttribute('aria-label', 'Enviado'); ind.title = enviadoEm(j.hora); linha.append(ind);
        }
        li.append(linha); lista.append(li);
        if (C.nova && !C.conversa && j.conversa) {
          C.conversa = j.conversa;
          // vigésima quinta medida (causa não medida): com «fica» o endereço não passa ao da conversa
          if (C.enderecoAposEnvio !== 'fica') history.replaceState(null, '', '/messaging/thread/' + j.conversa + '/');
          const tit = $(C.novaTitulo) || document.querySelector('h2');
          if (tit && C.novaNome) tit.textContent = C.novaNome;
        }
      }, null, (C.arquivos || []).map((id) => $(id, raiz)).filter(Boolean), $(C.previas, raiz));
    }
    const naoLida = $(C.marcarNaoLida);
    if (naoLida) {
      naoLida.addEventListener('click', async () => {
        const r = await postar('/_acoes/marcar-nao-lida', { conversa: C.conversa });
        if (!tratarErro(r)) location.href = '/messaging/';
      });
    }
  }

  // ---------- a raiz separada (#interop-outlet) ----------
  const fora = document.getElementById('interop-outlet');
  const raiz = fora ? fora.attachShadow({ mode: 'open' }) : null;
  if (raiz) {
    // medido: com a aba escondida a raiz existe, com 3 filhos e 0 elementos de mensagem
    raiz.innerHTML = '<style>.msg-overlay-conversation-bubble{position:fixed;bottom:0;right:16px;width:320px;'
      + 'background:#fff;border:1px solid #888}.msg-overlay-list-bubble{position:fixed;bottom:0;right:360px;'
      + 'width:280px;background:#fff;border:1px solid #888}</style>'
      + '<div class="interop-outlet__camada"></div><div class="interop-outlet__avisos" aria-live="polite"></div>';
  }
  let carregada = false;

  function listaHtml(dados) {
    const itens = dados.conversas.map((c) => `<li class="msg-conversation-listitem${c.nao_lida ? ' msg-conversation-card--unread' : ''}">`
      + `<a class="msg-conversation-listitem__link" href="/messaging/thread/${esc(c.conversa)}/">`
      + `<h3 class="msg-conversation-listitem__participant-names">${esc(c.nome)}</h3>`
      + `<p class="msg-conversation-card__message-snippet">${esc(c.trecho)}</p>`
      + (c.patrocinada ? '<span class="msg-conversation-card__pill">Patrocinado</span>' : '')
      + (c.nao_lida ? '<span class="msg-conversation-card__unread-count">Não lida</span>' : '')
      + '</a></li>').join('');
    // suposto: a forma da lista minimizada (a medida contou 112 elementos «msg-» e «lista minimizada»)
    return '<aside class="msg-overlay-list-bubble msg-overlay-list-bubble--is-minimized">'
      + '<header class="msg-overlay-bubble-header"><h2 class="msg-overlay-bubble-header__title">Mensagens</h2></header>'
      + `<ul class="msg-overlay-list-bubble__conversations-list">${itens}</ul></aside>`
      + '<div class="msg-overlay-container"></div>';
  }

  async function carregar() {
    if (carregada || !raiz) return;
    carregada = true;
    if (C.montarAlvo && C.montarQuando === 'depois-de-mostrada') montarPagina();
    try {
      const r = await fetch('/_dados/mensagens');
      const j = await r.json();
      const camada = raiz.querySelector('.interop-outlet__camada');
      camada.innerHTML = listaHtml(j);
    } catch (_) { /* sem a lista minimizada; a bolha ainda abre */ }
  }

  // medido (quinta medida): a carga da área vale por página carregada e pede a aba ativa na janela
  let vistaNestaPagina = false;
  function verVisibilidade() {
    if (document.visibilityState === 'visible') vistaNestaPagina = true;
    if (C.carga === 'sempre' || vistaNestaPagina) carregar();
    if (vistaNestaPagina) montarPerfil();
  }

  // décima quinta medida: com a aba escondida o perfil carregou só o cartão do topo e «Atividades»; o resto
  // (com `carga_do_perfil` «topo-e-atividades») monta quando a página fica à vista
  let perfilMontado = false;
  function montarPerfil() {
    if (perfilMontado || !C.perfilPreguica) return;
    perfilMontado = true;
    for (const [alvo, modelo] of C.perfilPreguica) {
      const a = $(alvo); const mo = $(modelo);
      if (a && mo) a.replaceWith(mo.content.cloneNode(true));
    }
  }

  // ---------- a bolha da conversa (medido: classes, rótulos, título, destinatário, indicador) ----------
  function mensagemHtml(x) {
    const ind = x.de_mim && x.hora
      ? `<span class="msg-s-event-with-indicator__sending-indicator msg-s-event-with-indicator__sending-indicator--sent" title="${esc(enviadoEm(x.hora))}"></span>` : '';
    const nomeAnexo = x.anexo && typeof x.anexo === 'object' ? x.anexo.nome : x.anexo;
    // a bolha (raiz separada): a forma do anexo nela não foi medida; fica a antiga (suposta)
    const anexo = nomeAnexo ? `<div role="group" aria-label="Anexo: ${esc(nomeAnexo)}" class="msg-s-event-listitem__attachment">${esc(nomeAnexo)}</div>` : '';
    const urn = x.urn ? ` data-event-urn="${esc(x.urn)}"` : '';
    return `<div class="msg-s-event-listitem${x.de_mim ? '' : ' msg-s-event-listitem--other'}"${urn}>`
      + `<p class="msg-s-event-listitem__body">${corpoHtml(x.texto)}</p>${anexo}${ind}`
      + '<button class="msg-s-event-listitem__reply" type="button" aria-label="Responder a esta mensagem">↩</button></div>';
  }

  // décima terceira medida: a mensagem é um div[data-event-urn] dentro de li.msg-s-message-list__event, e a
  // hora do grupo fica no mesmo item, DEPOIS da mensagem (aqui cada mensagem da bolha abre um grupo: suposto)
  function grupoHtml(x) {
    const h = (x.hora || '').slice(11, 16);
    return `<li class="msg-s-message-list__event">${mensagemHtml(x)}`
      + `<div class="msg-s-message-group__meta"><span class="msg-s-message-group__name">${esc(x.autor)}</span> `
      + `<time class="msg-s-message-group__timestamp">${esc(h)}</time></div></li>`;
  }

  async function abrirBolha(recipient) {
    await espera(Number(C.atrasoBolha) || 0);
    const r = await fetch('/_dados/conversa?recipient=' + encodeURIComponent(recipient));
    if (r.status !== 200) return;
    const j = await r.json();
    const nova = !j.conversa;
    let pessoa = j.pessoa;
    const camada = raiz.querySelector('.msg-overlay-container') || raiz.querySelector('.interop-outlet__camada');
    camada.querySelectorAll('.msg-overlay-conversation-bubble').forEach((b) => b.remove());
    const b = document.createElement('div');
    b.className = 'msg-overlay-conversation-bubble' + (nova ? ' msg-overlay-conversation-bubble--is-compose' : '');
    const titulo = nova ? 'Nova mensagem' : pessoa.nome;
    b.innerHTML = '<header class="msg-overlay-bubble-header">'
      + `<h2 class="msg-overlay-bubble-header__title">${esc(titulo)}</h2>`
      + `<button type="button" aria-label="Minimizar conversa com ${esc(pessoa.nome)}">_</button>`
      + `<button type="button" class="msg-overlay-bubble-header__control" aria-label="Feche sua conversa com ${esc(pessoa.nome)}">×</button></header>`
      + (nova ? `<div class="msg-compose__recipients"><span class="artdeco-pill__text">${esc(pessoa.nome)}</span></div>` : '')
      + '<div class="msg-s-message-list"><ul class="msg-s-message-list-content">'
      + (j.mensagens.length ? '<li class="msg-s-message-list__time-heading">HOJE</li>' : '')
      + j.mensagens.map(grupoHtml).join('') + '</ul></div>'
      + '<form class="msg-form"><div class="msg-form__contenteditable" contenteditable="true" role="textbox" '
      + 'aria-multiline="true" aria-label="Escreva uma mensagem"></div>'
      + `<input type="file" class="msg-form__attachment-upload-input" aria-label="Anexar arquivo à conversa com ${esc(pessoa.nome)}">`
      + `<button type="button" aria-label="Anexar imagem à conversa com ${esc(pessoa.nome)}">▣</button>`
      + '<button class="msg-form__send-button" type="submit" disabled>Enviar</button></form>';
    camada.append(b);
    b.querySelector('[aria-label^="Feche sua conversa com"]').addEventListener('click', () => b.remove());
    if (C.falha === 'bolha-destinatario-trocado') {
      // defeito de propósito (só teste): depois da digitação, antes do clique, a bolha passa a ser de outra
      // pessoa (só a conferência na hora do clique pega)
      b.querySelector('.msg-form__contenteditable').addEventListener('input', () => setTimeout(async () => {
        const rr = await fetch('/_dados/mensagens'); const lj = await rr.json();
        const outra = lj.conversas.find((c) => c.nome !== pessoa.nome && !c.patrocinada);
        if (!outra) return;
        const pid = (await (await fetch('/_dados/conversa-pessoa?conversa=' + encodeURIComponent(outra.conversa))).json()).pessoa;
        if (!pid) return;
        pessoa = pid;
        const pill = b.querySelector('.artdeco-pill__text');
        if (pill) pill.textContent = pid.nome; else b.querySelector('.msg-overlay-bubble-header__title').textContent = pid.nome;
        b.querySelector('[aria-label^="Feche sua conversa com"]').setAttribute('aria-label', 'Feche sua conversa com ' + pid.nome);
      }, 10), { once: true });
    }
    const caixa = b.querySelector('.msg-form__contenteditable');
    ligarCompositor(caixa, b.querySelector('.msg-form__send-button'), () => ({ pessoa: pessoa.id }), (resp, texto, anexo) => {
      const ul = b.querySelector('.msg-s-message-list-content');
      if (!ul.querySelector('.msg-s-message-list__time-heading')) ul.insertAdjacentHTML('afterbegin', '<li class="msg-s-message-list__time-heading">HOJE</li>');
      ul.insertAdjacentHTML('beforeend', grupoHtml({ urn: resp.urn, de_mim: !resp.semConfirmacao, autor: 'Você',
        texto, hora: resp.hora, anexo }));
      // medido: depois do envio a bolha troca o título para o nome do destinatário e a caixa esvazia
      if (!resp.semConfirmacao) {
        b.classList.remove('msg-overlay-conversation-bubble--is-compose');
        const rec = b.querySelector('.msg-compose__recipients'); if (rec) rec.remove();
        b.querySelector('.msg-overlay-bubble-header__title').textContent = pessoa.nome;
      }
    }, b.querySelector('.msg-form__attachment-upload-input'));
  }

  // ---------- convite pelo perfil (décima segunda medida) ----------
  // O link do DONO (`a[href*="/preload/custom-invite/"]`, `?vanityName=`) e os BOTÕES das sugestões abrem o
  // mesmo diálogo, DENTRO da raiz separada (a mesma da bolha), sem trocar o endereço, com
  // `aria-labelledby="send-invite-modal"`, nomeando a pessoa: «Adicione uma nota para personalizar seu convite a
  // <nome>.», «Fechar», «Adicionar nota», «Enviar sem nota». «Adicionar nota» troca o conteúdo do MESMO diálogo:
  // «Restrinja a nota pessoal a <limite> caracteres.», `textarea#custom-message` (name=message, minlength=1),
  // contador «N de <limite>», «Cancelar a inclusão da nota» e «Enviar convite» (desligado com o campo vazio).
  // Depois do envio: o diálogo fecha, o aviso «Convite enviado a <primeiro nome>.», o link do dono vira
  // «Pendente; clique para retirar o convite enviado a <nome>» e «Seguir» vira «Seguindo»; a página NÃO recarrega.
  // Supostos: o papel «dialog», os rótulos dos botões além de «Enviar sem nota», o lugar do aviso (a região de
  // avisos da raiz separada) e a forma do contador.
  function botaoDe(d, rot) { return Array.from(d.querySelectorAll('button')).find((b) => b.getAttribute('aria-label') === rot); }
  function abrirConvite(pessoa) {
    if (!raiz) return;
    raiz.querySelectorAll('[aria-labelledby="send-invite-modal"]').forEach((x) => x.remove());
    let alvo = pessoa;
    if (C.falha === 'convite-dialogo-de-outra-pessoa') {
      // defeito de propósito (só teste): o diálogo que abre é de outra pessoa (e o envio iria para ela)
      const o = (C.sugeridos || []).find((x) => x[1] !== pessoa.id);
      if (o) alvo = { id: o[1], nome: o[2], primeiro: o[2].split(' ')[0] };
    }
    // defeito de propósito (só teste): o diálogo não diz o nome da pessoa (o lugar do nome vazio, nas duas formas)
    const nomeNoDialogo = C.falha === 'convite-dialogo-sem-nome' ? '' : alvo.nome;
    const lim = Number(C.limiteNota) || 300;
    const d = document.createElement('div');
    d.setAttribute('role', 'dialog');
    d.setAttribute('aria-labelledby', 'send-invite-modal');
    d.className = 'artdeco-modal send-invite';
    const enviar = async (nota) => {
      // defeito de propósito (só teste): o diálogo fecha e nada sai (sem aviso, sem «Pendente»)
      if (C.falha === 'convite-sem-confirmacao') { d.remove(); return; }
      const r = await postar('/_acoes/convite', { pessoa: alvo.id, nota });
      d.remove();
      if (r.status === 409 && r.j && r.j.erro === 'retirado-ha-pouco') {
        avisar(`O convite não foi enviado a ${alvo.primeiro}. Você pode reenviar um convite 3 semanas após retirá-lo.`);
        return;
      }
      if (r.status === 409 && r.j && r.j.erro === 'notas-do-mes') {
        // C39-07 (NÃO medido, suposto): a recusa da nota do mês, no lugar do aviso de enviado; nada saiu
        const avr = raiz.querySelector('.interop-outlet__avisos');
        if (avr) avr.innerHTML = `<div class="artdeco-toast-item" role="alert"><p>${esc(r.j.detalhe)}</p></div>`;
        return;
      }
      if (tratarErro(r)) return;
      const av = raiz.querySelector('.interop-outlet__avisos');
      if (av) av.innerHTML = `<div class="artdeco-toast-item" role="alert"><p>Convite enviado a ${esc(alvo.primeiro)}.</p></div>`;
      if (C.dono && alvo.id === C.dono.id) {
        // convite pelo menu «Mais» (sem o link na primeira seção): o «Pendente» entra no lugar do botão «Mais» (suposto)
        const link = document.querySelector('main a[href*="/preload/custom-invite/"]') || (C.mais && $(C.mais.botao))
          || document.querySelector('main button[data-papel="convidar-dono"]');   // a versão mudada (itens 86 e 87, só teste)
        if (link) {
          const pend = document.createElement('a');
          pend.href = '/mynetwork/invitation-manager/sent/'; pend.textContent = 'Pendente';
          pend.setAttribute('aria-label', 'Pendente; clique para retirar o convite enviado a ' + alvo.nome);
          link.replaceWith(pend);
          const seg = Array.from(document.querySelectorAll('main button')).find((b) => b.textContent.trim() === 'Seguir');
          if (seg) seg.textContent = 'Seguindo';
        }
      } else {
        const b = (C.sugeridos || []).find((x) => x[1] === alvo.id);
        if (b && $(b[0])) { $(b[0]).disabled = true; $(b[0]).textContent = 'Pendente'; }
      }
    };
    const passo1 = () => {
      if (C.formaConvite === 'frase-numa-folha') {
        // a forma de antes (décima segunda medida, 19/11/2026), mantida por controle: a frase inteira numa folha
        d.innerHTML = '<h2 id="send-invite-modal">Adicionar nota ao seu convite?</h2>'
          + `<p>Adicione uma nota para personalizar seu convite a ${esc(nomeNoDialogo)}.</p>`
          + '<button type="button" aria-label="Fechar">×</button>'
          + '<button type="button" aria-label="Adicionar nota">Adicionar nota</button>'
          + '<button type="button" aria-label="Enviar sem nota">Enviar sem nota</button>';
      } else {
        // a forma medida em 23/11/2026: a frase num `span` que TEM um filho, o texto «Adicione uma nota para
        // personalizar seu convite a », o nome completo num `strong` e o resto da frase depois; as folhas na ordem
        // medida: «Início do conteúdo do diálogo.», o `h2`, o `strong` com o nome, «Adicionar nota», «Enviar sem
        // nota», «Término do conteúdo do diálogo.». Supostos: as classes, o ícone do «Fechar» sem texto e os
        // botões com o texto num `span`. Os nós do `span` da frase (terceira medida, 14:43, padrão
        // «frase-entre-nos-vazios»): CINCO, [texto vazio ou só de espaços] + [texto com a frase] + `strong` com o
        // nome + [texto com o resto da frase] + [texto vazio ou só de espaços]; montados nó a nó, porque o HTML lido
        // de uma vez junta o texto vizinho num nó só. Não medido se o nó vazio tem zero caracteres ou só espaços: a
        // forma padrão usa só espaços e quebra de linha, e «frase-entre-nos-vazios-zero» (só teste) usa zero
        // caracteres; «frase-vazio-antes-do-strong» (só teste, suposto) põe mais um nó vazio entre a frase e o
        // `strong`; «frase-com-nome-em-strong» (a forma da ordem @1, três nós, sem os vazios) fica por controle
        d.innerHTML = '<span class="a11y-text">Início do conteúdo do diálogo.</span>'
          + '<h2 id="send-invite-modal">Adicionar nota ao seu convite?</h2>'
          + '<p></p>'
          + '<button type="button" aria-label="Fechar"><svg aria-hidden="true" width="16" height="16"></svg></button>'
          + '<button type="button" aria-label="Adicionar nota"><span>Adicionar nota</span></button>'
          + '<button type="button" aria-label="Enviar sem nota"><span>Enviar sem nota</span></button>'
          + '<span class="a11y-text">Término do conteúdo do diálogo.</span>';
        const frase = document.createElement('span');
        const forte = document.createElement('strong');
        forte.textContent = nomeNoDialogo;
        const txt = (s) => document.createTextNode(s);
        // defeito de propósito (só teste): o nome num `span` depois da frase, no lugar do `strong`
        const outro = document.createElement('span');
        outro.textContent = nomeNoDialogo;
        const nome = C.falha === 'convite-dialogo-nome-sem-strong' ? outro : forte;
        const vazio = () => txt(C.formaConvite === 'frase-entre-nos-vazios-zero' ? '' : '\n          ');
        const FRASE = 'Adicione uma nota para personalizar seu convite a ';
        const RESTO = '. Os usuários do LinkedIn são mais propensos a aceitar convites que incluem uma nota.';
        if (C.formaConvite === 'frase-com-nome-em-strong') frase.append(txt(FRASE), nome, txt(RESTO));
        else if (C.formaConvite === 'frase-vazio-antes-do-strong') frase.append(vazio(), txt(FRASE), vazio(), nome, txt(RESTO), vazio());
        else frase.append(vazio(), txt(FRASE), nome, txt(RESTO), vazio());
        d.querySelector('p').append(frase);
      }
      botaoDe(d, 'Fechar').addEventListener('click', () => d.remove());
      botaoDe(d, 'Enviar sem nota').addEventListener('click', () => enviar(null));
      botaoDe(d, 'Adicionar nota').addEventListener('click', passo2);
    };
    const passo2 = () => {
      d.innerHTML = '<h2 id="send-invite-modal">Adicione uma nota ao seu convite.</h2>'
        + `<p>Restrinja a nota pessoal a ${lim} caracteres.</p>`
        + '<textarea id="custom-message" name="message" minlength="1"></textarea>'
        + `<div class="send-invite__count">0 de ${lim}</div>`
        + '<button type="button" aria-label="Fechar">×</button>'
        + '<button type="button" aria-label="Cancelar a inclusão da nota">Cancelar</button>'
        + '<button type="button" aria-label="Enviar convite" disabled>Enviar convite</button>';
      const ta = d.querySelector('#custom-message');
      const cont = d.querySelector('.send-invite__count');
      const env = botaoDe(d, 'Enviar convite');
      const rever = () => {
        const n = ta.value.length + (C.falha === 'nota-contador-errado' ? 1 : 0);
        cont.textContent = `${n} de ${lim}`;
        env.disabled = !ta.value.trim();
      };
      ta.addEventListener('input', () => {
        rever();
        if (C.falha === 'nota-campo-alterado') {
          // defeito de propósito (só teste): a página troca a primeira letra da nota depois da digitação (o
          // tamanho fica igual: só a conferência do campo pega, não a do contador)
          setTimeout(() => { if (ta.value && ta.value[0] !== '*') { ta.value = '*' + ta.value.slice(1); rever(); } }, 20);
        }
      });
      botaoDe(d, 'Fechar').addEventListener('click', () => d.remove());
      botaoDe(d, 'Cancelar a inclusão da nota').addEventListener('click', passo1);
      env.addEventListener('click', () => { if (!env.disabled) enviar(ta.value); });
    };
    passo1();
    raiz.append(d);
  }
  (C.sugeridos || []).forEach(([bid, pid, nome]) => {
    const b = $(bid);
    if (b) b.addEventListener('click', () => { if (vivo()) abrirConvite({ id: pid, nome, primeiro: nome.split(' ')[0] }); });
  });
  document.addEventListener('click', (e) => {
    if (!vivo()) return;
    // itens 86 e 87 (só teste): na versão mudada, o controle de convidar do dono é um botão com `data-vanity`
    const bt = e.target && e.target.closest ? e.target.closest('button[data-papel="convidar-dono"]') : null;
    if (bt) { if (C.dono && C.dono.id === bt.getAttribute('data-vanity')) abrirConvite(C.dono); return; }
    const a = e.target && e.target.closest ? e.target.closest('a[href*="/preload/custom-invite/"]') : null;
    if (!a) return;
    e.preventDefault();
    const vanity = new URL(a.href, location.href).searchParams.get('vanityName');
    if (C.dono && C.dono.id === vanity) abrirConvite(C.dono);
  }, true);

  // ---------- retirar convite (vigésima terceira e vigésima quarta medidas) ----------
  // Na lista de convites enviados, o link «Retirar convite enviado a <nome>» abre o `dialog` do documento («Retirar
  // convite», o texto das 3 semanas, «Cancelar» e «Retirar») sem navegar. «Cancelar» e «Fechar» fecham sem mudar nada.
  // «Retirar»: o modal fecha; depois de um instante (até 4 s medidos) o item sai da lista sem recarregar, o contador
  // «Pessoas N» desce um e aparece o aviso «O convite enviado a <primeiro nome> foi retirado.».
  function avisar(textoAviso) {
    const av = $(C.avisosTela);
    if (av) av.innerHTML = `<div class="artdeco-toast-item" role="alert"><p>${esc(textoAviso)}</p></div>`;
  }
  if (C.modalRetirar) {
    const M = C.modalRetirar;
    const dlg = $(M.modal);
    let alvoRetirar = null;
    const fechar = () => { if (dlg.open) dlg.close(); alvoRetirar = null; };
    (C.retirar || []).forEach(([lid, pid, nome, primeiro]) => {
      const a = $(lid);
      if (a) a.addEventListener('click', (ev) => {
        ev.preventDefault();
        if (!vivo()) return;
        alvoRetirar = { pid, nome, primeiro, a };
        if (C.falha === 'retirar-modal-de-outro') {
          // defeito de propósito (só teste): o modal que abre não é o de retirar convite
          dlg.querySelector('h2').textContent = 'Ignorar convite';
        }
        dlg.showModal();
      });
    });
    $(M.cancelar).addEventListener('click', fechar);
    $(M.fechar).addEventListener('click', fechar);
    $(M.confirmar).addEventListener('click', async () => {
      const alvo = alvoRetirar;
      fechar();
      if (!alvo) return;
      const item = alvo.a.closest('[role="listitem"]');
      await espera(Number(C.atrasoRetirar) || 0);
      const cont = Array.from(document.querySelectorAll('main *')).find((x) => !x.children.length && /^Pessoas \d+$/.test(x.textContent.trim()));
      const descer = () => { if (cont) cont.textContent = 'Pessoas ' + Math.max(0, Number(cont.textContent.trim().slice(8)) - 1); };
      // só teste: o item some e o contador desce, mas sem o aviso e sem retirar
      if (C.falha === 'retirar-sem-aviso') { if (item) item.remove(); descer(); return; }
      if (C.falha === 'retirar-item-fica') { avisar(`O convite enviado a ${alvo.primeiro} foi retirado.`); return; } // só teste
      const r = await postar('/_acoes/retirar', { pessoa: alvo.pid });
      if (tratarErro(r)) return;
      if (item) item.remove();
      descer();
      avisar(`O convite enviado a ${alvo.primeiro} foi retirado.`);
    });
  }

  // ---------- o menu «Mais» do perfil (vigésima quarta medida) ----------
  // Com o convite retirado há menos de 3 semanas, «Convidar <nome> para se conectar» não abre diálogo e mostra o aviso
  // «O convite não foi enviado a <primeiro nome>. Você pode reenviar um convite 3 semanas após retirá-lo.»; depois das 3
  // semanas abre o mesmo diálogo do convite (suposto).
  if (C.mais) {
    const bt = $(C.mais.botao); const menu = $(C.mais.menu);
    if (bt && menu) bt.addEventListener('click', () => { menu.hidden = !menu.hidden; bt.setAttribute('aria-expanded', String(!menu.hidden)); });
    // medida de 24/11/2026 (instrumento do teste): no perfil de quem já é conexão, o clique no próprio botão entra no registro
    if (bt && C.mais.botaoNoRegistro) bt.addEventListener('click', () => { if (vivo()) postar('/_acoes/menu', { pessoa: C.mais.pessoa, item: '(o botão «Mais»)' }); });
    // C34-05 (instrumento do teste): cada item do menu acionado entra no registro, o de convidar também
    if (menu) menu.addEventListener('click', (ev) => {
      const it = ev.target && ev.target.closest ? ev.target.closest('[role="menuitem"]') : null;
      if (it && vivo() && C.dono) postar('/_acoes/menu', { pessoa: C.dono.id, item: it.getAttribute('aria-label') || it.textContent.trim() });
    });
    const conv = $(C.mais.convidar);
    if (conv) conv.addEventListener('click', () => {
      if (!vivo() || !C.dono) return;
      if (menu) { menu.hidden = true; bt.setAttribute('aria-expanded', 'false'); }
      if (C.mais.barrado) { avisar(`O convite não foi enviado a ${C.dono.primeiro}. Você pode reenviar um convite 3 semanas após retirá-lo.`); return; }
      abrirConvite(C.dono);
    });
  }

  document.addEventListener('click', (e) => {
    if (!vivo()) return;
    const a = e.target && e.target.closest ? e.target.closest('a[href*="/messaging/compose/"]') : null;
    if (!a || !carregada) return;   // sem a área carregada, o link segue para a página de mensagens
    e.preventDefault();
    const rec = new URL(a.href, location.href).searchParams.get('recipient');
    abrirBolha(rec);
  }, true);

  // ---------- a página de mensagens (lista e conversa) ----------
  let montada = false;
  function montarPagina() {
    if (montada) return;
    montada = true;
    $(C.montarAlvo).append($(C.montarModelo).content.cloneNode(true));
    ligarConversa();
  }

  if (C.montarAlvo && C.montarQuando === 'a-vista') {
    // chave antiga (versão 1, hipótese da parte 1): monta só com a página à vista naquele instante
    const montar = () => { if (vivo() && document.visibilityState === 'visible') montarPagina(); };
    montar();
    document.addEventListener('visibilitychange', montar);
  } else if (!C.montarAlvo) {
    ligarConversa();
  }
  verVisibilidade();
  document.addEventListener('visibilitychange', () => { if (vivo()) verVisibilidade(); });

  // ---------- a raiz /messaging/ abre sozinha a conversa mais recente (medido) ----------
  if (C.raizAbre && /^\/messaging\/?$/.test(location.pathname)) {
    location.replace('/messaging/thread/' + encodeURIComponent(C.raizAbre) + '/');
  }

  // ---------- a lista da página da conversa e da mensagem nova ----------
  // o item não tem link: clicar nele abre a conversa (só a mentira sabe qual é, por C.itens). Oitava medida:
  // a página troca de conversa SEM recarregar (o endereço muda, a origem de tempo do documento fica a mesma)
  // e mostra as mensagens aos poucos. Opção `troca_de_conversa`: «sem-recarregar» (medido, padrão) ou
  // «recarrega» (o comportamento antigo da mentira).
  async function trocarConversa(id) {
    const destino = '/messaging/thread/' + encodeURIComponent(id) + '/';
    if (C.trocaDeConversa === 'recarrega') { location.assign(destino); return; }
    history.pushState(null, '', destino);     // o endereço muda na hora
    const r = await fetch(destino);            // a página da conversa (o servidor registra a abertura)
    const html = await r.text();
    const doc = new DOMParser().parseFromString(html, 'text/html');
    let cfg = {};
    for (const sc of doc.querySelectorAll('script')) {
      const m = /^window\.__MENTIRA__=(.*);$/s.exec(sc.textContent.trim());
      if (m) cfg = JSON.parse(m[1]);
      sc.remove();
    }
    document.title = doc.title;
    document.body.replaceChildren(...Array.from(doc.body.childNodes).map((n) => document.importNode(n, true)));
    window.__MENTIRA__ = cfg;
    const s = document.createElement('script');
    s.src = '/_estatico/pagina.js';
    document.body.append(s);
  }
  document.addEventListener('click', (e) => {
    if (!vivo()) return;
    const li = e.target && e.target.closest ? e.target.closest('li[id]') : null;
    if (!li || !C.itens || !C.itens[li.id]) return;
    trocarConversa(C.itens[li.id]);
  });
  // as mensagens aparecem aos poucos (oitava medida): a primeira na hora, as outras a cada C.aosPoucosMs
  if (C.conversaMsgs && C.aosPoucosMs > 0) {
    // cada mensagem chega com o item dela (li.msg-s-message-list__event, com a hora do grupo quando tem)
    const ul = $(C.conversaMsgs);
    const msgs = ul ? Array.from(ul.querySelectorAll('[data-event-urn]')).map((m) => m.closest('li') || m) : [];
    let resto;
    if (C.tituloDoDia && msgs.length) {
      // vigésimo terceiro acréscimo (cj), só com a opção `titulo_do_dia`: o que vem depois da primeira mensagem (as
      // mensagens e os títulos do dia) volta na ordem, cada título junto da mensagem que vem logo depois dele (sem a
      // opção, as mensagens voltam no fim da lista, depois de todos os títulos: a forma de antes)
      const depois = [];
      for (let x = msgs[0].nextElementSibling; x; x = x.nextElementSibling) depois.push(x);
      resto = [];
      let titulos = [];
      for (const x of depois) {
        if (x.querySelector('[data-event-urn]')) { resto.push({ m: x, pai: x.parentNode, antes: titulos }); titulos = []; } else titulos.push(x);
      }
      depois.forEach((x) => x.remove());
    } else {
      resto = msgs.slice(1).map((m) => ({ m, pai: m.parentNode, antes: [] }));
      resto.forEach((x) => x.m.remove());
    }
    (async () => {
      for (const x of resto) { await espera(C.aosPoucosMs); if (!vivo()) return; for (const t of x.antes) x.pai.append(t); x.pai.append(x.m); }
    })();
  }
  // ---------- a lista de conexões (décima sétima medida) ----------
  // 10 na abertura; o resto só pelo botão «Carregar mais», 10 por clique, também com a aba escondida; rolar a janela
  // (ou o main#workspace) não carrega nada. Fim da lista (suposto): o botão some quando chegou a última.
  if (C.conexoes && C.conexoes.botaoModelo) {
    // vigésima medida: o botão «Carregar mais» só existe depois que a página ficou à vista uma vez (aba nunca
    // mostrada: 10 blocos e nenhum botão, mesmo muito depois da carga; janela recém-criada: o botão em 1 s)
    let posto = false;
    const porBotao = () => {
      if (posto || !vivo() || (document.visibilityState !== 'visible' && C.conexoes.botaoQuando !== 'sempre')) return;
      posto = true;
      const por = () => {
        const a = $(C.conexoes.botaoAlvo); const mo = $(C.conexoes.botaoModelo);
        if (a && mo) a.replaceWith(mo.content.cloneNode(true));
      };
      // «sempre» (só teste): a janela já mostrada, com o botão desde a carga; à vista pela primeira vez: em 1 s (medido)
      if (C.conexoes.botaoQuando === 'sempre') por(); else setTimeout(por, 300);
    };
    porBotao();
    document.addEventListener('visibilitychange', porBotao);
  }
  if (C.conexoes && C.conexoes.botao) {
    let ocupado = false;
    document.addEventListener('click', async (ev) => {
      const b = ev.target && ev.target.closest ? ev.target.closest('button') : null;
      if (!vivo() || !b || b.id !== C.conexoes.botao || ocupado) return;
      ocupado = true;
      try {
        const col = $(C.conexoes.coluna);
        const de = col ? Array.from(col.children).filter((x) => x.querySelector('a[href^="/in/"]')).length : 0;
        await espera(C.conexoes.atraso || 0);
        const r = await fetch('/_dados/conexoes?de=' + de);
        const j = await r.json();
        if (col && j.html) col.insertAdjacentHTML('beforeend', j.html);
        if (j.fim) b.remove();
      } catch (_) { /* nada chegou */ } finally { ocupado = false; }
    });
  }

  // ---------- Sales Navigator (décima e décima primeira medidas) ----------
  // Na busca de pessoas só 2 dos 25 itens vêm preenchidos; cada um dos outros se preenche quando a página rola até
  // ele, e só com a página à vista (com a janela escondida, rolar não preencheu).
  if (C.sales && C.sales.vazios) {
    const pendentes = new Map(Object.entries(C.sales.vazios));
    const vistos = new Set();
    const preencher = async (li) => {
      const pid = pendentes.get(li.id);
      if (!pid) return;
      pendentes.delete(li.id);
      await espera(C.sales.atraso || 0);
      try {
        const r = await fetch('/_dados/sales-item?pessoa=' + encodeURIComponent(pid));
        const j = await r.json();
        if (vivo() && j.ok) li.innerHTML = j.html;
      } catch (_) { pendentes.set(li.id, pid); }
    };
    const tentar = () => {
      if (document.visibilityState !== 'visible') return;
      for (const id of Array.from(vistos)) { const li = $(id); if (li) preencher(li); }
    };
    const io = new IntersectionObserver((es) => {
      for (const x of es) { if (x.isIntersecting) vistos.add(x.target.id); else vistos.delete(x.target.id); }
      tentar();
    });
    for (const id of pendentes.keys()) { const li = $(id); if (li) io.observe(li); }
    document.addEventListener('visibilitychange', tentar);
  }
  if (C.salesPaginas) {
    // suposto: o clique em «Página N» recarrega a busca com o número da página no endereço
    document.addEventListener('click', (ev) => {
      const b = ev.target && ev.target.closest ? ev.target.closest('button[aria-label^="Página "]') : null;
      if (!vivo() || !b) return;
      const u = new URL(location.href);
      u.searchParams.set('page', b.getAttribute('aria-label').slice('Página '.length));
      location.assign(u.pathname + u.search);
    });
  }
  // a página do lead: o menu de ações (décima e décima segunda medidas); «Conectar» e «Salvar» entram no registro
  if (C.lead) {
    document.addEventListener('click', (ev) => {
      if (!vivo()) return;
      const b = ev.target && ev.target.closest ? ev.target.closest('button, a') : null;
      if (!b) return;
      const menu = $(C.lead.menu);
      if (b.id === C.lead.botaoMenu) {
        if (menu.childElementCount) { menu.replaceChildren(); return; }
        menu.innerHTML = '<div role="menu" aria-label="Ações">'
          + '<button type="button" role="menuitem" data-acao="sales-conectar">Conectar</button>'
          + '<button type="button" role="menuitem">Adicionar nota</button>'
          + '<a role="menuitem" href="' + esc(location.origin + C.lead.perfil) + '">Visualizar perfil do LinkedIn</a>'
          + '<button type="button" role="menuitem">Copiar URL do LinkedIn.com</button></div>';
        return;
      }
      const acao = b.id === C.lead.salvar ? 'sales-salvar' : b.getAttribute('data-acao');
      if (acao) postar('/_acoes/sales', { tipo: acao, pessoa: C.lead.pessoa });
    });
  }
  // ---------- a caixa do Sales Navigator (vigésima segunda medida) ----------
  // «Enviar» desligado com a caixa vazia; «Anexar arquivo» abre o campo de arquivo sem rótulo que fica FORA do
  // formulário; posto o arquivo, a prévia com `h3.attachment-filename` e «Remover anexo <nome>». «Enviar» manda texto
  // e anexo JUNTOS; depois de um instante a caixa esvazia e a mensagem aparece com «Você HH:MM», o texto e o anexo.
  if (C.salesCaixa) {
    const S = C.salesCaixa;
    const caixa = $(S.caixa); const enviar = $(S.enviar); const campo = $(S.arquivo); const previa = $(S.previa);
    let anexo = null;
    const rever = () => { enviar.disabled = !(caixa.value.trim() || anexo); };
    const tirar = () => { anexo = null; previa.replaceChildren(); rever(); };
    caixa.addEventListener('input', rever);
    $(S.anexar).addEventListener('click', () => campo.click());
    campo.addEventListener('change', async () => {
      const arq = campo.files && campo.files[0];
      if (!arq) return;
      if (!aceita(campo.getAttribute('accept'), arq)) { campo.value = ''; return; }
      const b64 = await lerArquivo(arq);
      if (!vivo()) return;
      campo.value = '';
      anexo = { nome: arq.name, tipo: arq.type || 'application/octet-stream', conteudo_base64: b64, tamanho: arq.size };
      previa.innerHTML = `<div class="attachment-preview"><h3 class="attachment-filename">${esc(arq.name)}</h3>`
        + `<button type="button"><span class="a11y-text">Remover anexo ${esc(arq.name)}</span></button></div>`;
      previa.querySelector('button').addEventListener('click', tirar);
      rever();
    });
    enviar.addEventListener('click', async () => {
      if (enviar.disabled || !vivo()) return;
      const texto = caixa.value.trim();
      const corpo = { conversa: S.conversa, texto };
      if (anexo) corpo.anexo = { nome: anexo.nome, tipo: anexo.tipo, conteudo_base64: anexo.conteudo_base64 };
      if (C.falha === 'sales-anexo-some') delete corpo.anexo; // defeito de propósito (só teste): sai só o texto
      const meta = corpo.anexo ? anexo : null;
      enviar.disabled = true;
      const r = await postar('/_acoes/sales-mensagem', corpo);
      if (tratarErro(r)) { rever(); return; }
      await espera(S.atraso || 0);
      if (!vivo()) return;
      caixa.value = ''; tirar();
      if (C.falha === 'sales-nao-aparece') return; // defeito de propósito (só teste): a mensagem não aparece na conversa
      // a forma medida (vigésima sétima medida): li › article, o autor, o time com datetime em UTC, o corpo e o anexo
      const hh = /T(\d{2}:\d{2})/.exec(r.j.hora || '');
      let quando = '';
      try { quando = new Date(r.j.hora).toISOString(); } catch (_) { quando = ''; }
      const li = document.createElement('li');
      li.innerHTML = `<article tabindex="-1"><span>Você</span><time datetime="${esc(quando)}">${hh ? hh[1] : ''}</time>`
        + `<p data-anonymize="general-blurb">${esc(texto)}</p>`
        + (meta ? `<h3 data-anonymize="general-blurb">${esc(meta.nome)}</h3><p>${esc(meta.tamanho)} b</p><a href="#">Baixar</a>` : '')
        + '</article>';
      $(S.msgs).appendChild(li);
    });
  }

  // vigésima sétima medida: a lista de conversas da caixa do Sales Navigator chega DEPOIS da página (o painel e a
  // caixa de escrever já estão lá); a falha só de teste `sales-lista-nunca` deixa a lista sem chegar
  if (C.salesLista && !C.salesLista.nunca) {
    (async () => {
      await espera(C.salesLista.atraso || 0);
      if (!vivo()) return;
      const alvo = $(C.salesLista.alvo);
      if (alvo) alvo.innerHTML = C.salesLista.html;
    })();
  }

  // só teste: as mensagens da conversa da caixa chegam depois da página (`atraso_sales_mensagens_ms`) ou nunca chegam
  // (`sales-mensagens-nunca`: a conversa que não carregou, com o trecho na lista)
  if (C.salesMensagens && !C.salesMensagens.nunca) {
    (async () => {
      await espera(C.salesMensagens.atraso || 0);
      if (!vivo()) return;
      const alvo = $(C.salesMensagens.alvo);
      if (alvo) alvo.insertAdjacentHTML('afterbegin', C.salesMensagens.html);
    })();
  }

  // a lista se atualiza sozinha (suposto: na página de verdade chega sem recarregar)
  if (C.listaUl) {
    let ultimo = null;
    const relogio = setInterval(async () => {
      if (!vivo()) { clearInterval(relogio); return; }
      const ul = $(C.listaUl);
      if (!ul) return;
      try {
        const r = await fetch('/_dados/lista-medida?ativa=' + encodeURIComponent(C.listaAtiva || ''));
        if (r.status !== 200) return;
        const j = await r.json();
        if (j.html === ultimo) return;
        if (ultimo !== null) ul.outerHTML = j.html;
        ultimo = j.html; C.itens = j.itens;
      } catch (_) { /* nada */ }
    }, 1000);
  }
})();
