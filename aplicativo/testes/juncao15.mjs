// O bloco da junção 15 do ensaio da tela (ordem prospeccao-juncao-15@2): o que a junção 15 mudou e a tela mostra. Numa
// instalação só dele (pasta de dados temporária), contra o LinkedIn de mentira e com a IA de mentira. Chamado por
// percorrer-telas.mjs, também sozinho (PROSPECCAO_SO_JUNCAO15=1). Cada conferência é um caso `J15-…`; cada defeito
// plantado da página, um `MUTANTE-M-T…`.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

export async function blocoJuncao15({ browser, tmp, pTelas, pCtl, procs, caso, portaLivre, esperarPorta, app, aqui }) {
  const pCtlJ15 = pCtl;
  const iaSh = path.join(tmp, 'ia-de-mentira-j15.sh'); fs.copyFileSync(path.join(aqui, 'ia-de-mentira.sh'), iaSh);
  const ia = JSON.stringify({ comando: ['/bin/sh', iaSh], forma: 'texto', entrada: 'stdin', tempo_limite: 30 });
  const subir = async (pasta, extra = {}) => {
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
    await pg.goto(base); await pronto();
    const fechar = async () => { await pg.close().catch(() => null); pr.kill('SIGTERM'); await new Promise((ok) => pr.once('exit', ok)); };
    return { m, pg, pronto, clicar, ir, fechar };
  };
  const tentar = async (id, fazer) => { try { await fazer(); } catch (e) { caso(id, false, `o passo pela tela não deu certo: ${String(e.message || e).split('\n')[0].slice(0, 220)}`); } };
  let n = 0;
  const pasta = () => path.join(tmp, `dados-j15-${++n}`);
  // depois do gesto: a pergunta do rascunho apareceu? (espera curta: ela abre na hora, sem pedir nada ao motor)
  const perguntou = (X) => X.pg.waitForSelector('dialog[open][data-pergunta="rascunho"]', { timeout: 1500 }).then(() => true).catch(() => false);
  const aberta = (X) => X.pg.evaluate(() => { const a = document.querySelector('[data-campanha][aria-current="true"]'); return a ? a.dataset.campanha : null; });
  const nomeNaCaixa = (X) => X.pg.locator('#campanha-nome').first().inputValue({ timeout: 1500 }).catch(() => null);

  // Passo 1 (a observação aberta da junção 14): cada gesto da área Campanhas que muda o que está aberto, feito com o nome
  // digitado e não guardado. Certo: ou a pergunta do rascunho aparece, ou o digitado continua na caixa. Errado: o
  // digitado some sem pergunta. Cada gesto numa campanha nova (A, ativa; R, arquivada; o par muda a cada medida).
  const gestos = [
    // o controle: tocar noutra campanha da lista pergunta desde a junção 13
    ['outra campanha', false, async (X, ids) => X.pg.click(`[data-campanha="${ids.b}"]`)],
    ['Mostrar as arquivadas', false, async (X) => X.pg.click('#ver-arquivadas')],
    ['Voltar às campanhas', true, async (X) => X.pg.click('#ver-arquivadas')],
    ['o menu Campanhas', false, async (X) => X.pg.click('.menu-item[data-area="campanhas"]')],
    ['a aba Pessoas e de volta', false, async (X) => { await X.clicar('[data-aba="pessoas"]'); await X.pg.click('[data-aba="campanha"]'); }],
    ['Duplicar', false, async (X) => X.pg.click('#duplicar-campanha')],
    ['Desligar', false, async (X) => X.pg.click('#desligar-campanha'), true],
  ];
  const medir = async (X, [nomeGesto, naArquivada, gesto, ligada]) => {
    const k = ++n;
    const a = (await X.m('campanha.criar', { nome: `A J15 ${k}`, objetivo: 'Conversa fictícia.', passos: [{ tipo: 'mensagem', dias: 0, texto: 'Olá.' }] })).id;
    const b = (await X.m('campanha.criar', { nome: `B J15 ${k}`, objetivo: 'Conversa fictícia.', passos: [{ tipo: 'mensagem', dias: 0, texto: 'Olá.' }] })).id;
    const r = (await X.m('campanha.criar', { nome: `R J15 ${k}`, objetivo: 'Conversa fictícia.', passos: [{ tipo: 'mensagem', dias: 0, texto: 'Olá.' }] })).id;
    await X.m('campanha.arquivar', { id: r, arquivar: true });
    if (ligada) await X.m('campanha.ligar', { id: a, ligada: true });
    const alvo = naArquivada ? r : a;
    await X.ir('fila'); await X.ir('campanhas');
    // a lista certa para começar: a das ativas, ou a das arquivadas (o botão diz em qual a pessoa está)
    const naListaDasArquivadas = /Voltar às campanhas/.test((await X.pg.locator('#ver-arquivadas').first().textContent({ timeout: 1500 }).catch(() => '')) || '');
    if (naListaDasArquivadas !== naArquivada) await X.clicar('#ver-arquivadas');
    await X.clicar(`[data-campanha="${alvo}"]`); await X.clicar('[data-aba="campanha"]');
    const digitado = `Digitado J15 ${k}`;
    await X.pg.fill('#campanha-nome', digitado);
    try { await gesto(X, { a, b, r }); } catch (e) { throw new Error(`no gesto: ${String(e.message || e).split('\n')[0]}`); }
    const p = await perguntou(X);
    let detalhe;
    let ok;
    if (p) {
      // «Continuar editando» volta ao formulário com o digitado
      await X.clicar('#modal-continuar');
      const v = await nomeNaCaixa(X);
      ok = v === digitado;
      detalhe = `a pergunta apareceu; com Continuar editando, a caixa do nome ${v}`;
      // e «Descartar», depois, faz o gesto e não guarda nada
      await gesto(X, { a, b, r });
      if (await perguntou(X)) await X.clicar('#modal-descartar'); else await X.pronto();
    } else {
      await X.pronto();
      const v = await nomeNaCaixa(X);
      const ab = await aberta(X);
      ok = v === digitado && ab === String(alvo);
      detalhe = `a pergunta NÃO apareceu; aberta depois ${ab === String(alvo) ? 'a mesma' : `outra (${ab})`}, a caixa do nome ${v}`;
      // o digitado ficou: sair para a Fila do dia pergunta por ele (e o teste descarta, para a medida seguinte começar limpa)
      if (v === digitado) {
        await X.pg.click('.menu-item[data-area="fila"]');
        const p2 = await perguntou(X);
        detalhe += `; ao sair para a Fila do dia, a pergunta ${p2 ? 'apareceu' : 'NÃO apareceu'}`;
        ok = ok && p2;
        if (p2) await X.clicar('#modal-descartar'); else await X.pronto();
      }
    }
    const guardado = (await X.m('campanhas')).find((x) => x.id === alvo).nome;
    ok = ok && guardado === `${naArquivada ? 'R' : 'A'} J15 ${k}`;
    return [ok, `${nomeGesto} com o nome digitado ${digitado} e não guardado: ${detalhe}; guardado ${guardado}`];
  };

  // Passo 3 (C26-10): numa instalação nova, em que ninguém digitou nada, cada área da tela; por programa, cada campo que
  // a pessoa preenche e cada controle que ela aciona; cada um tem, à vista ou a um clique (a explicação do lugar onde está,
  // o texto do próprio controle quando ele diz o que faz, ou a dica ao passar o mouse), um texto que diz o que faz e como se
  // usa; e nenhum campo de texto vem preenchido. A lista de pessoas da campanha pede uma campanha: o teste cria uma com o
  // nome só (escolha do teste), depois de medir o resto. Junção 16 (versão 18 do caso; nono acréscimo (ap)): os controles
  // de navegação (as abas, os filtros e o menu das seções) contam por grupo (os do mesmo pai na página): o grupo tem a
  // frase quando todos os controles dele apontam (aria-describedby) para o mesmo texto e esse texto diz o nome de cada um;
  // os campos e os outros controles seguem a regra de antes, cada um com a explicação dele.
  const NAVEGACAO = '[role="tab"], .aba, .pilula, .msg-pilula, [data-secao]';
  const medirArea = (X, area) => X.pg.evaluate(({ area, NAVEGACAO }) => {
    const vis = (el) => { if (el.closest('.so-leitor') || el.closest('#menu') || el.closest('#chave-parar') || el.closest('#busca')) return false; const st = getComputedStyle(el); if (st.display === 'none' || st.visibility === 'hidden') return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
    const raiz = document.getElementById('tela');
    const texto = (x) => (x ? x.textContent.replace(/\s+/g, ' ').trim() : '');
    const itens = [];
    let g = 0;
    for (const el of raiz.querySelectorAll('input, select, textarea, button')) {
      if (el.type === 'file' || el.type === 'hidden' || !vis(el)) continue;
      // ordem prospeccao-desenho-cortes-e-funcao@1, passo 1 (D134, que vale sobre o caso): nenhuma explicação junto do
      // controle; a explicação do lugar é a da chave marcada no próprio controle ou no bloco, na linha ou no cartão dele
      // (data-explica), e vale quando a parte da Ajuda que o item Ajuda da barra abre desta tela a traz (o mesmo contexto
      // que o item leva, lido sem sair da tela; DT-AJUDA-NA-PARTE abre de verdade e confere cada uma)
      const ctx = window.ajudaDaTela ? window.ajudaDaTela() : { chaves: [], textos: {} };
      const chaves = [];
      for (let x = el; x && x !== raiz; x = x.parentElement) { if (x.dataset && x.dataset.explica) chaves.push(x.dataset.explica, ...String(x.dataset.explicaTambem || '').split(' ').filter(Boolean)); }
      // sem chave no controle nem nos blocos dele: a do campo logo antes da linha do botão (a linha de botões embaixo do campo
      // que ela usa), ou a de um bloco do mesmo cartão ou linha (o que antes era o saber mais do cartão); a marca posta num
      // controle de navegação vale só para ele
      const deBloco = (x) => (x && x.dataset && x.dataset.explica && !x.closest('button') ? [x.dataset.explica, ...String(x.dataset.explicaTambem || '').split(' ').filter(Boolean)] : []);
      if (!chaves.length) for (let linha = el.parentElement, n = 0; linha && linha !== raiz && n < 3 && !chaves.length; linha = linha.parentElement, n++) {
        const ant = linha.previousElementSibling;
        if (ant) chaves.push(...deBloco(ant), ...[...ant.querySelectorAll('[data-explica]')].flatMap(deBloco));
      }
      const cartaoDoEl = el.closest('[data-componente="cartao-de-ajustes"], [data-componente="cartao"], .config-linha, li');
      if (!chaves.length && cartaoDoEl) chaves.push(...[...cartaoDoEl.querySelectorAll('[data-explica]')].filter(vis).flatMap(deBloco));
      const chave = chaves.find((k) => ctx.chaves.includes(k)) || chaves[0] || null;
      const naAjuda = !!chave && ctx.chaves.includes(chave);
      const rotulo = texto(el.tagName === 'BUTTON' ? el : (el.id && document.querySelector(`label[for="${el.id}"]`))) || el.getAttribute('aria-label') || el.getAttribute('placeholder') || '';
      const nome = `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${el.name ? `[${el.name}]` : ''} ${rotulo.slice(0, 40)}`;
      const nav = el.tagName === 'BUTTON' && el.matches(NAVEGACAO);
      if (nav && !el.parentElement.dataset.grupoMedido) el.parentElement.dataset.grupoMedido = String(++g);
      // o nome do controle de navegação, sem o número que ele conta («Todos 3», «Voltou para você (2)»)
      const nomeNav = nav ? rotulo.replace(/\s*\(\d+\)\s*$/, '').replace(/\s+\d+\s*$/, '').trim() : '';
      // a frase do grupo de navegação: a explicação da chave do grupo, como a Ajuda a mostra
      const descr = nav && naAjuda ? (ctx.textos[chave] || '') : '';
      // a linha que abre um ajuste de Regras leva à página dele, cuja explicação está na parte da Ajuda daquela página: a um clique
      const abreAjuste = el.matches('[data-abre-ajuste]') || !!el.closest('[data-componente="item-vazio"]');
      const explicado = !!(naAjuda || abreAjuste);
      const textoLivre = (el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && ['text', 'url', 'email', 'search', ''].includes(el.type)));
      // preenchido com dado de alguém: texto livre que não é número, hora ou dia (os valores de partida do sistema)
      const v = textoLivre ? el.value.trim() : '';
      itens.push({ area, nome, id: el.id, controle: el.tagName === 'BUTTON', nav, grupo: nav ? el.parentElement.dataset.grupoMedido : null, nomeNav, frase: nav ? descr : '',
        explicado, como: naAjuda ? 'na Ajuda da área' : abreAjuste ? 'na página do ajuste' : '', preenchido: v && !/^[\d\s:,.]+$/.test(v) ? v.slice(0, 60) : '' });
    }
    for (const x of raiz.querySelectorAll('[data-grupo-medido]')) delete x.dataset.grupoMedido;
    return itens;
  }, { area, NAVEGACAO });
  const c26_10 = async (X) => {
    const res = [];
    const em = async (area, abrir) => { await abrir(); res.push(...(await medirArea(X, area))); };
    await em('contatos', () => X.ir('contatos'));
    await em('campanhas e criar campanha', () => X.ir('campanhas'));
    await em('fila do dia', () => X.ir('fila'));
    for (const aba of await X.pg.locator('[data-aba-fila]').evaluateAll((els) => els.map((e) => e.dataset.abaFila))) await em(`fila do dia › ${aba}`, () => X.clicar(`[data-aba-fila="${aba}"]`));
    await em('conversas', () => X.ir('conversas'));
    await em('registro', () => X.ir('registro'));
    await X.ir('regras');
    for (const sec of await X.pg.locator('[data-secao]').evaluateAll((els) => els.map((e) => e.dataset.secao))) await em(`regras › ${sec}`, () => X.clicar(`[data-secao="${sec}"]`));
    const c = (await X.m('campanha.criar', { nome: 'Campanha J15 só com o nome', passos: [{ tipo: 'visitar', dias: 0 }] })).id;
    await X.ir('fila'); await X.ir('campanhas'); await X.clicar(`[data-campanha="${c}"]`);
    for (const aba of await X.pg.locator('[data-aba]').evaluateAll((els) => els.map((e) => e.dataset.aba))) await em(`campanha › ${aba}`, () => X.clicar(`[data-aba="${aba}"]`));
    // os campos e os botões de ação, um a um (os de navegação contam por grupo, abaixo)
    const unicos = new Map(); for (const r of res.filter((x) => !x.nav)) { const k = `${r.area.split(' › ')[0]} · ${r.nome}`; if (!unicos.has(k) || !unicos.get(k).explicado) unicos.set(k, r); }
    const lista = [...unicos.values()];
    const sem = lista.filter((r) => !r.explicado);
    // os grupos de navegação: cada medida de um lugar dá os grupos à vista nele; o mesmo grupo visto em vários lugares (o
    // menu das seções, em cada seção) conta uma vez, e vale a pior medida dele
    const grupos = new Map();
    for (const area of [...new Set(res.map((r) => r.area))]) {
      const porGrupo = new Map(); for (const r of res.filter((x) => x.nav && x.area === area)) { if (!porGrupo.has(r.grupo)) porGrupo.set(r.grupo, []); porGrupo.get(r.grupo).push(r); }
      for (const membros of porGrupo.values()) {
        const nomes = membros.map((r) => r.nomeNav);
        const k = `${area.split(' › ')[0]} · ${[...nomes].sort().join(' | ')}`;
        const frases = new Set(membros.map((r) => r.frase));
        const frase = frases.size === 1 ? [...frases][0] : '';
        const faltam = frase ? nomes.filter((n) => !frase.toLowerCase().includes(n.toLowerCase())) : nomes;
        const ok = !!frase && !faltam.length;
        if (!grupos.has(k) || (grupos.get(k).ok && !ok)) grupos.set(k, { area, nomes, frase, faltam, ok, todosComFrase: frases.size === 1 && !!frase });
      }
    }
    const gs = [...grupos.values()];
    const gsSem = gs.filter((x) => !x.ok);
    const controlesNav = gs.reduce((a, x) => a + x.nomes.length, 0);
    // a pasta de exportar vem com a pasta de partida desta máquina (a de Downloads; no ensaio, a da pasta de dados), que
    // o motor calcula e não é dado de alguém; a campanha criada pelo teste leva o nome que o teste deu
    const partida = (await X.m('exportar.pasta')).pasta;
    // ordem prospeccao-tela-comunicacao-e-nomes@1: a comunicação geral vem com o texto inicial do sistema (a constante do
    // motor, aprovada pelo operador na D132, igual em toda instalação), que vale enquanto a pessoa não grava o seu: valor
    // de partida, não dado de alguém; só enquanto o motor diz que é o inicial
    const com = await X.m('comunicacao').catch(() => ({}));
    const cheios = lista.filter((r) => r.preenchido && !(r.id === 'pasta-exportar' && partida.startsWith(r.preenchido.slice(0, 50)))
      && !(r.id === 'comunicacao-geral' && com.inicial === true && String(com.texto_inicial || '').startsWith(r.preenchido.slice(0, 50))) && r.preenchido !== 'Campanha J15 só com o nome');
    const campos = lista.filter((r) => !r.controle).length;
    return [!sem.length && !gsSem.length && !cheios.length && lista.length > 0 && gs.length > 0,
      `${lista.length} campos e botões de ação (${campos} campos, ${lista.length - campos} botões) em ${new Set(res.map((r) => r.area)).size} lugares; com a explicação na parte da Ajuda que a barra abre (ou a um clique, na página do ajuste) ${lista.length - sem.length} de ${lista.length}${sem.length ? `; sem: ${sem.map((r) => `${r.area}: ${r.nome}`).join(' | ')}` : ''}; grupos de navegação (abas, filtros e o menu das seções) com a frase que diz o que cada controle mostra ${gs.length - gsSem.length} de ${gs.length} (${controlesNav} controles: ${gs.map((x) => `${x.area.split(' › ')[0]}: ${x.nomes.join(', ')}`).join(' / ')})${gsSem.length ? `; sem: ${gsSem.map((x) => `${x.area}: ${x.frase ? `a frase não diz ${x.faltam.map((n) => `${n}`).join(', ')}` : `sem frase (${x.nomes.join(', ')})`}`).join(' | ')}` : ''}; campos de texto que vêm preenchidos ${cheios.length}${cheios.length ? `: ${cheios.map((r) => `${r.area}: ${r.nome} ${r.preenchido}`).join(' | ')}` : ''}`];
  };

  // Passo 3 (C60-02): a rotina que lê respostas ligada pela tela, o intervalo escolhido na tela em 10 minutos, depois em
  // 30. No ensaio, um minuto vale PROSPECCAO_ROTINAS_MINUTO_MS (150 ms: 10 minutos são 1,5 s; 30 são 4,5 s), e a escolha da
  // pessoa continua valendo. Junção 16 (versão 18 do caso; nono acréscimo (ao)): a cada 50 ms, o «estado» diz a última
  // coisa que a rotina fez e em que rodada estava; daí saem o tempo entre as leituras da lista de conversas (pelo relógio
  // de verdade), em que rodada a conversa com novidade se abre, quanto tempo do relógio do ensaio passou entre a leitura
  // da lista e a abertura (a pausa entre ações) e quanto a resposta de Ana leva para aparecer nas conversas.
  const MINUTO_MS = 150;
  const PAUSA_MIN = 5; // a pausa entre ações de partida do motor (PADRAO_PAUSA_MINUTOS): o caso não a muda
  const c60_02 = async (X, ctlM) => {
    const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
    const agora = async () => new Date((await X.m('ensaio.relogio', {})).agora).getTime();
    const ana = await ctlM('/pessoas', { nome: 'Ana Fictícia J15', grau: 1, titulo: 'Cargo Fictício' });
    const urlAna = `https://www.linkedin-de-mentira.test/in/${ana.pessoa.id}`;
    const c = (await X.m('campanha.criar', { nome: 'Campanha J15 das leituras', objetivo: 'Conversa fictícia.', passos: [{ tipo: 'mensagem', dias: 0, texto: 'Olá.' }] })).id;
    await X.m('contatos.importar', { texto: urlAna, campanha: c });
    await X.ir('regras'); await X.clicar('[data-secao="acesso"]'); if (await X.pg.locator('#ligar-acesso').count()) await X.clicar('#ligar-acesso');
    const intervalo = async (min) => { await X.ir('regras'); await X.clicar('[data-secao="rotinas"]'); const cx = X.pg.locator('#rotinas-intervalo').first(); if ((await cx.evaluate((x) => x.tagName)) === 'SELECT') await cx.selectOption(String(min)); else await cx.fill(String(min)); await X.clicar('#guardar-rotinas-intervalo'); };
    await intervalo(10);
    await X.clicar('[data-rotina-chave="ler-respostas"]');
    // o relógio do ensaio anda junto com o de verdade (um minuto a cada MINUTO_MS), para a pausa entre ações e a hora de
    // cada leitura andarem como andariam
    let andando = true;
    const andar = (async () => { while (andando) { await X.m('ensaio.relogio', { adiantar_minutos: 1 }).catch(() => null); await esperar(MINUTO_MS); } })();
    // O1: cada coisa que a rotina fez, com a hora do ensaio, a hora de verdade e a rodada
    const feitos = [];
    let olhando = true;
    const olhar = (async () => {
      let u = null;
      while (olhando) {
        const e = await X.m('estado').catch(() => null);
        const f = e && ((e.rotinas.find((x) => x.nome === 'ler-respostas') || {}).feita || null);
        const k = f ? `${f.hora}|${f.texto}` : null;
        if (k && k !== u) { feitos.push({ t: Date.now(), hora: new Date(f.hora).getTime(), texto: f.texto, rodada: e.rotinas_rodadas }); u = k; }
        await esperar(50);
      }
    })();
    const listas = () => feitos.filter((x) => /^Leu a lista de conversas/.test(x.texto));
    const esperarListas = async (n, limite) => { const fim = Date.now() + limite; const n0 = listas().length; while (listas().length < n0 + n && Date.now() < fim) await esperar(50); };
    const passos = (t) => t.slice(1).map((x, i) => x - t[i]);
    // o ritmo das leituras da lista: o tempo de uma leitura à seguinte quando nenhuma conversa se abriu entre as duas (a
    // abertura gasta a pausa entre ações, e a leitura seguinte pode esperar por ela: isso é a pausa, não o intervalo);
    // escolha do teste, dita na entrega da junção 16
    const ritmo = (ls) => ls.slice(1).map((x, i) => [x.t - ls[i].t, feitos.some((f) => f.t > ls[i].t && f.t < x.t && /^Abriu uma conversa/.test(f.texto))]);
    const media = (v) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : NaN);
    // quanto tempo do relógio do ensaio (em minutos) a resposta leva para aparecer nas conversas da tela
    const apareceu = async (marca, desde, limite) => { const fim = Date.now() + limite; while (Date.now() < fim) { const cs = await X.m('conversas'); if (JSON.stringify(cs).includes(marca)) return Math.round(((await agora()) - desde) / 60000); await esperar(100); } return null; };
    // a leitura da lista que viu a resposta (a primeira com novidade depois dela) e a abertura que veio em seguida
    const abertura = (desde) => {
      const i = feitos.findIndex((x) => x.t >= desde && /^Leu a lista de conversas: [1-9]/.test(x.texto));
      if (i < 0) return null;
      const a = feitos.slice(i + 1).find((x) => /^Abriu uma conversa/.test(x.texto));
      return { lista: feitos[i], abriu: a || null, rodadas: a ? a.rodada - feitos[i].rodada : null, pausa: a ? Math.round((a.hora - feitos[i].hora) / 6000) / 10 : null };
    };
    // (1) com 10 minutos: leituras seguidas, e Ana responde no meio
    await esperarListas(2, 8000);
    const t1 = Date.now();
    await ctlM('/responder', { pessoa: ana.pessoa.id, texto: 'Resposta das 10h, MARCADOR-6002-A' });
    const r1 = await agora();
    const a1 = await apareceu('MARCADOR-6002-A', r1, 8000);
    await esperarListas(3, 10000);
    const ab1 = abertura(t1);
    const l10 = listas();
    // (2) a pessoa muda para 30 minutos na tela; Ana responde de novo
    await intervalo(30);
    await esperarListas(1, 15000); // a leitura que já estava marcada com 10 minutos
    const n30 = listas().length;
    await esperarListas(3, 20000);
    const l30 = listas().slice(n30);
    const t2 = Date.now();
    await ctlM('/responder', { pessoa: ana.pessoa.id, texto: 'Resposta das 11h05, MARCADOR-6002-B' });
    const r2 = await agora();
    const a2 = await apareceu('MARCADOR-6002-B', r2, 14000);
    await esperar(400);
    const ab2 = abertura(t2);
    andando = false; olhando = false; await andar; await olhar;
    const r10 = ritmo(l10.slice(-5)); const r30 = ritmo(l30);
    const m10 = media(r10.filter((x) => !x[1]).map((x) => x[0])); const m30 = media(r30.filter((x) => !x[1]).map((x) => x[0]));
    const comPausa = [...r10, ...r30].filter((x) => x[1]).map((x) => x[0]);
    const alvo10 = 10 * MINUTO_MS; const alvo30 = 30 * MINUTO_MS;
    // medido com o intervalo certo: 1495 a 1532 ms para 1500, 4467 a 4542 para 4500; com o intervalo fixo, 1143
    const perto = (m, alvo) => m >= alvo * 0.85 && m <= alvo * 1.25;
    // a abertura na mesma rodada da leitura da lista que mostrou a novidade, depois da pausa entre ações (a pausa da
    // pessoa varia de 100% a 160% e nunca fica abaixo de 61 segundos)
    const certa = (ab) => !!(ab && ab.abriu && ab.rodadas === 0 && ab.pausa >= PAUSA_MIN);
    // a resposta aparece até um intervalo depois, mais a pausa entre ações medida (o caso, na versão 18: a das 10h00 até as
    // 10h10, a das 11h05 até as 11h35, mais as pausas), com 2 minutos de folga pelo passo do relógio do ensaio
    const noPrazo = (a, ab, int) => a !== null && ab && ab.pausa !== null && a <= int + Math.ceil(ab.pausa) + 2;
    const intervalos = perto(m10, alvo10) && perto(m30, alvo30);
    const ok = intervalos && certa(ab1) && certa(ab2) && noPrazo(a1, ab1, 10) && noPrazo(a2, ab2, 30);
    const dita = (ab) => (!ab ? 'a leitura da lista com a novidade NÃO foi vista' : !ab.abriu ? 'a conversa NÃO se abriu no prazo da medida'
      : `a conversa se abriu ${ab.rodadas === 0 ? 'na mesma rodada' : `${ab.rodadas} rodada(s) depois`} da leitura da lista que mostrou a novidade, ${ab.pausa} minutos do ensaio depois dela (a pausa entre ações: ao menos ${PAUSA_MIN})`);
    return [ok, `um minuto do ensaio = ${MINUTO_MS} ms de verdade; com 10 minutos, o tempo entre leituras da lista de conversas ${Math.round(m10)} ms (alvo ${alvo10}; ${r10.filter((x) => !x[1]).length} intervalos sem abertura no meio)${comPausa.length ? `; com uma abertura no meio, ${comPausa.map((x) => `${x} ms`).join(', ')} (a leitura esperou a pausa da abertura)` : ''}; ${dita(ab1)}; a resposta de Ana apareceu nas conversas da tela ${a1 === null ? 'NÃO (no prazo da medida)' : `${a1} minutos do ensaio depois`} (o caso: até 10, mais a pausa); com 30 minutos (mudado na tela), ${Math.round(m30)} ms (alvo ${alvo30}); ${dita(ab2)}; a segunda resposta apareceu ${a2 === null ? 'NÃO (no prazo da medida)' : `${a2} minutos depois`} (o caso: até 30, mais a pausa)`,
      intervalos, { rodadas: [ab1 && ab1.rodadas, ab2 && ab2.rodadas], pausas: [ab1 && ab1.pausa, ab2 && ab2.pausa] }];
  };

  // Junção 16, passo 1 (nono acréscimo (ao): «respeitando a pausa entre ações e os limites»): a rodada que continua para
  // abrir a conversa com novidade obedece à pausa que a pessoa escolheu e às paradas. Com a pausa entre ações em 20
  // minutos (3 s de verdade) e o intervalo em 60 (a pausa da pessoa varia até 160%, 32 minutos, e cabe numa rodada), a lista mostra a resposta de Bia; a conversa se abre na mesma rodada,
  // ao menos 20 minutos do ensaio depois da leitura da lista (a pausa da pessoa, não a de partida). Na segunda resposta,
  // a pessoa aciona a chave de parar tudo na tela durante a pausa: a conversa não se abre, nem depois de a pausa acabar;
  // solta a chave na tela, ela se abre numa rodada seguinte, também depois da pausa.
  const paradas = async (X, ctlM) => {
    const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
    const bia = await ctlM('/pessoas', { nome: 'Bia Fictícia J16', grau: 1, titulo: 'Cargo Fictício' });
    const c = (await X.m('campanha.criar', { nome: 'Campanha J16 das paradas', objetivo: 'Conversa fictícia.', passos: [{ tipo: 'mensagem', dias: 0, texto: 'Olá.' }] })).id;
    await X.m('contatos.importar', { texto: `https://www.linkedin-de-mentira.test/in/${bia.pessoa.id}`, campanha: c });
    await X.m('campo.definir', { campo: 'pausa-minutos', valor: '20' });
    await X.ir('regras'); await X.clicar('[data-secao="acesso"]'); if (await X.pg.locator('#ligar-acesso').count()) await X.clicar('#ligar-acesso');
    await X.ir('regras'); await X.clicar('[data-secao="rotinas"]'); await X.pg.locator('#rotinas-intervalo').first().selectOption('60'); await X.clicar('#guardar-rotinas-intervalo');
    await X.clicar('[data-rotina-chave="ler-respostas"]');
    let andando = true;
    const andar = (async () => { while (andando) { await X.m('ensaio.relogio', { adiantar_minutos: 1 }).catch(() => null); await esperar(MINUTO_MS); } })();
    const feitos = [];
    let olhando = true;
    const olhar = (async () => {
      let u = null;
      while (olhando) {
        const e = await X.m('estado').catch(() => null);
        const f = e && ((e.rotinas.find((x) => x.nome === 'ler-respostas') || {}).feita || null);
        const k = f ? `${f.hora}|${f.texto}` : null;
        if (k && k !== u) { feitos.push({ t: Date.now(), hora: new Date(f.hora).getTime(), texto: f.texto, rodada: e.rotinas_rodadas }); u = k; }
        await esperar(40);
      }
    })();
    const ate = async (cond, limite) => { const fim = Date.now() + limite; while (!cond() && Date.now() < fim) await esperar(40); return cond(); };
    const comNovidade = (desde) => feitos.find((x) => x.t >= desde && /^Leu a lista de conversas: [1-9]/.test(x.texto));
    const abriuDepois = (l) => feitos.find((x) => x.t > l.t && /^Abriu uma conversa/.test(x.texto));
    let detalhe; let ok = false;
    try {
      await ate(() => feitos.some((x) => /^Leu a lista/.test(x.texto)), 12000);
      // (1) sem parada: a pausa da pessoa vale entre a leitura da lista e a abertura
      let t = Date.now();
      await ctlM('/responder', { pessoa: bia.pessoa.id, texto: 'Primeira resposta, MARCADOR-J16-BIA-1' });
      await ate(() => comNovidade(t), 20000);
      const l1 = comNovidade(t);
      await ate(() => l1 && abriuDepois(l1), 8000);
      const a1 = l1 && abriuDepois(l1);
      const p1 = a1 ? Math.round((a1.hora - l1.hora) / 6000) / 10 : null;
      const ok1 = !!(a1 && a1.rodada === l1.rodada && p1 >= 20);
      // (2) a chave de parar tudo acionada na tela durante a pausa
      t = Date.now();
      await ctlM('/responder', { pessoa: bia.pessoa.id, texto: 'Segunda resposta, MARCADOR-J16-BIA-2' });
      await ate(() => comNovidade(t), 20000);
      const l2 = comNovidade(t);
      if (!l2) throw new Error('a lista não mostrou a segunda resposta');
      await X.clicar('#parar-tudo');
      const tParou = Date.now();
      const relogioParou = new Date((await X.m('ensaio.relogio', {})).agora).getTime();
      // a pausa inteira (até 32 minutos, 4,8 s) e mais 8 minutos, com a rodada seguinte ainda longe (60 minutos)
      await esperar(40 * MINUTO_MS);
      const durante = abriuDepois(l2);
      const relogioSoltou = new Date((await X.m('ensaio.relogio', {})).agora).getTime();
      await X.clicar('#soltar-tudo'); await X.clicar('#modal-confirmar');
      const tSoltou = Date.now();
      await ate(() => abriuDepois(l2), 15000);
      const a2 = abriuDepois(l2);
      const ok2 = !durante && !!a2 && a2.t >= tSoltou && a2.rodada > l2.rodada && (a2.hora - l2.hora) / 60000 >= 20;
      ok = ok1 && ok2 && l2.t < tParou;
      detalhe = `pausa entre ações de 20 minutos e intervalo de 60 (escolhas da cena): (1) sem parada, a conversa ${a1 ? `se abriu ${a1.rodada === l1.rodada ? 'na mesma rodada' : `${a1.rodada - l1.rodada} rodada(s) depois`} da leitura da lista, ${p1} minutos do ensaio depois dela` : 'NÃO se abriu'}; (2) com a chave de parar tudo acionada na tela durante a pausa, por ${Math.round((relogioSoltou - relogioParou) / 60000)} minutos do ensaio: ${durante ? 'a conversa SE ABRIU com a chave acionada' : 'a conversa não se abriu'}; solta a chave, ${a2 ? `se abriu ${a2.rodada - l2.rodada} rodada(s) depois da leitura da lista, ${Math.round((a2.hora - l2.hora) / 6000) / 10} minutos do ensaio depois dela` : 'NÃO se abriu no prazo da medida'}`;
    } finally { andando = false; olhando = false; await andar; await olhar; }
    return [ok, detalhe];
  };

  // Passo 1, o efeito do conserto noutro gesto (achado na prévia do ensaio inteiro): subir um arquivo no próprio passo põe
  // o anexo novo no rascunho antes do gesto; guardar o digitado no começo do gesto não pode trocá-lo pelo formulário da
  // página, que ainda não o mostra
  const anexoNoPasso = async (X) => {
    const k = ++n;
    const c = (await X.m('campanha.criar', { nome: `Anexo J15 ${k}`, objetivo: 'Conversa fictícia.', passos: [{ tipo: 'convite', dias: 0 }, { tipo: 'mensagem', dias: 1, texto: 'Olá.' }] })).id;
    await X.ir('fila'); await X.ir('campanhas'); await X.clicar(`[data-campanha="${c}"]`); await X.clicar('[data-aba="campanha"]');
    await X.pg.fill('#campanha-nome', `Anexo J15 ${k} digitado`);
    const nome = `folheto-j15-${k}.pdf`;
    await X.pg.setInputFiles('[data-passo="2"] input[name="passo-arquivo"]', { name: nome, mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 ficticio') });
    await X.pronto();
    const escolhido = await X.pg.inputValue('[data-passo="2"] select[name="passo-anexo"]').catch(() => '?');
    const digitado = await X.pg.inputValue('#campanha-nome').catch(() => '?');
    await X.pg.click('.menu-item[data-area="fila"]'); if (await perguntou(X)) await X.clicar('#modal-descartar'); else await X.pronto();
    return [escolhido === nome && digitado === `Anexo J15 ${k} digitado`, `subido ${nome} no passo 2: o passo mostra ${escolhido}; o nome digitado continua ${digitado}`];
  };

  // ---------- a rodada certa ----------
  // junção 16: PROSPECCAO_J16_SO=C26,C60,PARADAS,ANEXO,GESTOS,MUTANTES roda só essas partes do bloco (para medir sem o resto)
  const so16 = (k) => !process.env.PROSPECCAO_J16_SO || process.env.PROSPECCAO_J16_SO.split(',').includes(k);
  if (so16('ANEXO')) await tentar('J15-ANEXO-DO-PASSO-COM-O-DIGITADO', async () => { const Z = await subir(pasta()); try { const [ok, d] = await anexoNoPasso(Z); caso('J15-ANEXO-DO-PASSO-COM-O-DIGITADO', ok, `Campanhas: ${d}`); } finally { await Z.fechar(); } });
  if (so16('C26')) await tentar('C26-10', async () => { const Z = await subir(pasta()); try { const [ok, d] = await c26_10(Z); caso('C26-10', ok, d); } finally { await Z.fechar(); } });
  const ctlM = async (rota, corpo) => (await fetch(`http://127.0.0.1:${pCtl}${rota}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) })).json();
  if (so16('C60')) await tentar('C60-02', async () => { const Z = await subir(pasta(), { PROSPECCAO_ROTINAS_MINUTO_MS: String(MINUTO_MS) }); try { const [ok, d] = await c60_02(Z, ctlM); caso('C60-02', ok, d); } finally { await Z.fechar(); } });
  if (so16('PARADAS')) await tentar('J16-PAUSA-E-PARADA-NA-MESMA-RODADA', async () => { const Z = await subir(pasta(), { PROSPECCAO_ROTINAS_MINUTO_MS: String(MINUTO_MS) }); try { const [ok, d] = await paradas(Z, ctlM); caso('J16-PAUSA-E-PARADA-NA-MESMA-RODADA', ok, `Rotinas: ${d}`); } finally { await Z.fechar(); } });
  const vezes = Number(process.env.PROSPECCAO_J15_VEZES || 1);
  if (so16('GESTOS')) {
    const X = await subir(pasta());
    try {
      for (const g of gestos.filter((x) => !process.env.PROSPECCAO_J15_SO || x[0].includes(process.env.PROSPECCAO_J15_SO))) {
        const id = `J15-DIGITADO-${g[0].replace(/[]/g, '').replace(/\s+/g, '-').toUpperCase()}`;
        await tentar(id, async () => {
          const res = [];
          for (let i = 0; i < vezes; i++) { try { res.push(await medir(X, g)); } catch (e) { res.push([false, `a medida não deu certo: ${String(e.message || e).split('\n')[0].slice(0, 160)}`]); } }
          const bons = res.filter((x) => x[0]).length;
          caso(id, bons === res.length, `Campanhas: ${bons} de ${res.length} sem perder o digitado; ${res.map((x) => x[1]).join(' | ')}`);
        });
      }
    } finally { await X.fechar(); }
  }

  // ---------- defeitos plantados da página ----------
  for (const [id, descricao, pegar, julgar] of [
    ['M-T42', 'o intervalo das rotinas fixo no programa (a escolha da pessoa sem efeito)', null],
    // junção 16 (C60-02, versão 18; nono acréscimo (ao)): a abertura deixada para a rodada seguinte, e a abertura na mesma
    // rodada sem a pausa entre ações
    ['M-T43', 'a conversa com novidade aberta só na rodada seguinte à leitura da lista (como até a junção 15)', 'c60', (r) => r[3].rodadas.some((x) => x === null || x >= 1)],
    ['M-T44', 'a conversa com novidade aberta na mesma rodada, sem esperar a pausa entre ações', 'c60', (r) => r[3].pausas.some((x) => x === null || x < PAUSA_MIN)],
    // junção 16 (C26-10, versão 18; nono acréscimo (ap)): o grupo de abas com a frase que não diz um dos controles, e o
    // botão de ação sem a explicação
    ['M-T45', 'a frase das abas da Fila do dia sem dizer o que Voltou para você mostra', 'c26', (r) => !r[0] && r[1].includes('a frase não diz Voltou para você')],
    ['M-T46', 'Nova campanha sem a explicação', 'c26', (r) => !r[0] && r[1].includes('button#nova-campanha')],
    ['M-T41', 'o menu Campanhas, a troca de aba, Desligar, Duplicar e Mostrar as arquivadas refazem a página sem o digitado e sem perguntar',
      async (Z) => { const r = []; for (const g of gestos.slice(1)) { try { r.push((await medir(Z, g))[0]); } catch { r.push(false); } } return r.every((x) => !x); }],
  ]) {
    if (process.env.PROSPECCAO_J15_SO || !so16('MUTANTES')) continue;
    if (process.env.PROSPECCAO_J16_MUTANTE && !process.env.PROSPECCAO_J16_MUTANTE.split(',').includes(id)) continue;
    if (pegar === 'c60' || pegar === 'c26') {
      await tentar(`MUTANTE-${id}`, async () => {
        const Z = await subir(pasta(), { PROSPECCAO_MUTANTE_TELA: id, ...(pegar === 'c60' ? { PROSPECCAO_ROTINAS_MINUTO_MS: String(MINUTO_MS) } : {}) });
        let r = [true, '', true, { rodadas: [], pausas: [] }]; try { r = pegar === 'c60' ? await c60_02(Z, ctlM) : await c26_10(Z); } finally { await Z.fechar(); }
        const pegou = julgar(r);
        caso(`MUTANTE-${id}`, pegou, `defeito plantado (${descricao}): ${pegou ? 'pego' : 'NÃO pego'}; ${r[1]}`);
      });
      continue;
    }
    if (id === 'M-T42') {
      await tentar(`MUTANTE-${id}`, async () => {
        const Z = await subir(pasta(), { PROSPECCAO_MUTANTE_TELA: id, PROSPECCAO_ROTINAS_MINUTO_MS: String(MINUTO_MS) });
        // pego quando os intervalos medidos deixam de seguir a escolha (a parte do caso que este defeito quebra)
        let r = [true, '', true]; try { r = await c60_02(Z, ctlM); } finally { await Z.fechar(); }
        caso(`MUTANTE-${id}`, !r[2], `defeito plantado (${descricao}): ${!r[2] ? 'pego pelos intervalos' : 'NÃO pego'}; ${r[1]}`);
      });
      continue;
    }
    await tentar(`MUTANTE-${id}`, async () => {
      const Z = await subir(pasta(), { PROSPECCAO_MUTANTE_TELA: id });
      let pegou = false;
      try { pegou = await pegar(Z); } finally { await Z.fechar(); }
      caso(`MUTANTE-${id}`, pegou, `defeito plantado (${descricao}): ${pegou ? 'pego' : 'NÃO pego'}`);
    });
  }
}
