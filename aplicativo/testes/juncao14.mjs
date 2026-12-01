// O bloco da junção 14 do ensaio da tela (ordem prospeccao-juncao-14@1): o que a junção 14 mudou e a tela mostra. Numa
// instalação só dele (pasta de dados temporária), contra o LinkedIn de mentira e com a IA de mentira; o que um agente faz
// por comando é o programa de comando do motor, noutro processo, sobre a mesma pasta de dados. Chamado por
// percorrer-telas.mjs, também sozinho (PROSPECCAO_SO_JUNCAO14=1). Cada conferência é um caso `J14-…` ou `C…-na-tela`;
// cada defeito plantado da página, um `MUTANTE-M-T…`.
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';

export async function blocoJuncao14({ browser, tmp, pTelas, pCtl, procs, caso, portaLivre, esperarPorta, app, aqui }) {
  const iaSh = path.join(tmp, 'ia-de-mentira-j14.sh'); fs.copyFileSync(path.join(aqui, 'ia-de-mentira.sh'), iaSh);
  const ia = JSON.stringify({ comando: ['/bin/sh', iaSh], forma: 'texto', entrada: 'stdin', tempo_limite: 30 });
  const MOTOR_BIN = process.env.PROSPECCAO_MOTOR_BIN || path.join(app, '..', 'motor', 'target', 'debug', 'prospeccao');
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
    const valor = async (sel) => pg.locator(sel).first().evaluate((x) => (x.type === 'checkbox' ? x.checked : x.value)).catch(() => null);
    const texto = async (sel) => (await pg.locator(sel).allTextContents().catch(() => [])).join(' ');
    const modal = async () => { await pg.waitForTimeout(150); return (await pg.locator('#modal').count()) ? ((await pg.locator('#modal').first().textContent().catch(() => '')) || '').replace(/\s+/g, ' ').trim() : ''; };
    const comando = (args) => spawnSync(MOTOR_BIN, ['--dados', pasta, ...args], { encoding: 'utf8' });
    await pg.goto(base); await pronto();
    const fechar = async () => { await pg.close().catch(() => null); pr.kill('SIGTERM'); await new Promise((ok) => pr.once('exit', ok)); };
    return { p, pr, base, pasta, m, pg, pronto, clicar, ir, valor, texto, modal, comando, fechar };
  };
  const tentar = async (id, fazer) => { try { await fazer(); } catch (e) { caso(id, false, `o passo pela tela não deu certo: ${String(e.message || e).split('\n')[0].slice(0, 220)}`); } };
  let n = 0;
  const pasta = () => path.join(tmp, `dados-j14-${++n}`);
  const abrirCamp = async (X, id) => { await X.ir('campanhas'); await X.clicar(`[data-campanha="${id}"]`); await X.clicar('[data-aba="campanha"]'); };
  // o que está à vista depois de um gesto: a pergunta aberta, o que ela diz, a recusa (na pergunta ou na página) e se a
  // recusa está à vista de verdade (o ponto do meio dela não está coberto por outra coisa, como a pergunta por cima)
  const vista = (X) => X.pg.evaluate(() => {
    const dlg = document.querySelector('dialog[open]');
    const coberto = (el) => { if (!el) return null; const q = el.getBoundingClientRect(); if (!q.width || !q.height) return 'sem tamanho'; const x = q.left + q.width / 2; const y = q.top + q.height / 2; if (y < 0 || y > window.innerHeight) return 'fora da vista'; const topo = document.elementFromPoint(x, y); return topo && (el === topo || el.contains(topo)) ? 'à vista' : `coberto por ${topo ? (topo.closest('dialog') ? 'a pergunta' : topo.tagName.toLowerCase()) : 'nada'}`; };
    const naPergunta = dlg ? dlg.querySelector('[data-recusa-da-pergunta]') : null;
    const naPagina = [...document.querySelectorAll('#recado')].find((x) => !x.closest('dialog')) || null;
    return {
      aberta: !!dlg, pergunta: dlg ? dlg.textContent.replace(/\s+/g, ' ').trim() : '',
      naPergunta: naPergunta ? naPergunta.textContent.trim() : '', naPerguntaVista: coberto(naPergunta),
      naPagina: naPagina ? naPagina.textContent.trim() : '', naPaginaVista: coberto(naPagina), naPaginaJunto: !!(naPagina && naPagina.dataset.junto === 'sim'),
      area: (document.querySelector('.menu-item[aria-current="page"]') || {}).dataset?.area || '',
      botoes: dlg ? ['#modal-continuar', '#modal-descartar', '#modal-guardar'].filter((s) => dlg.querySelector(s)).length : 0,
    };
  });
  const dizer = (v) => `a pergunta ${v.aberta ? `aberta (${v.pergunta.slice(0, 260)}; ${v.botoes} de 3 escolhas)` : 'fechada'}; a recusa na pergunta ${v.naPergunta} (${v.naPerguntaVista || 'não há'}); na página ${v.naPagina} (${v.naPaginaVista || 'não há'}${v.naPagina ? (v.naPaginaJunto ? ', junto do campo' : ', NÃO junto do campo') : ''}); a parte aberta ${v.area}`;

  // Passo 2 (achado E42): com o nome da campanha apagado, sair para Regras abre a pergunta; «Guardar» é recusado. A recusa
  // aparece junto da pergunta, à vista, e a pessoa escolhe de novo: continuar editando fica na campanha com o que ela
  // digitou; descartar sai para Regras e a campanha fica como estava guardada. Nada é guardado com o nome vazio.
  const guardarRecusado = async (X) => {
    const k = ++n;
    const nome = `Nome J14 ${k}`;
    const b = (await X.m('campanha.criar', { nome, objetivo: 'Conversa fictícia.', passos: [{ tipo: 'mensagem', dias: 0, texto: 'Olá.' }] })).id;
    const guardado = async () => (await X.m('campanhas')).find((x) => x.id === b).nome;
    // (1) apaga o nome, sai para Regras e escolhe guardar
    await abrirCamp(X, b);
    await X.pg.fill('#campanha-nome', '');
    await X.pg.click('.menu-item[data-area="regras"]');
    const p1 = await X.modal();
    if (!p1) return [false, `(1) a pergunta NÃO apareceu ao sair com o nome apagado; ${dizer(await vista(X))}`];
    await X.clicar('#modal-guardar');
    const v1 = await vista(X);
    const g1 = await guardado();
    const junto1 = await X.pg.evaluate(() => { const r = [...document.querySelectorAll('#recado')].find((x) => !x.closest('dialog')); if (!r) return 'não há'; const c = document.getElementById('campanha-nome'); const q = r.getBoundingClientRect(); const k = c ? c.getBoundingClientRect() : null; return `junto=${r.dataset.junto || 'não'}; a ${k ? Math.round(Math.abs(q.top - k.bottom)) : '?'} px abaixo da caixa do nome`; });
    // a medida de antes (achado E42): se a pergunta fechou, a pessoa tenta sair de novo; a pergunta abre por cima da recusa?
    let v1b = null;
    if (!v1.aberta && process.env.PROSPECCAO_J14_MEDIR_SAIR_DE_NOVO === '1') { await X.pg.click('.menu-item[data-area="regras"]'); await X.modal(); v1b = await vista(X); }
    // (2) continuar editando: fica na campanha, com a caixa do nome como ela deixou (vazia)
    let v2 = null; let n2 = null;
    if (v1.aberta && v1.botoes === 3) { await X.clicar('#modal-continuar'); v2 = await vista(X); n2 = await X.valor('#campanha-nome'); }
    // (3) sai de novo, guarda (recusado de novo) e descarta: Regras abre, e a campanha fica com o nome guardado
    let v3 = null; let v4 = null; let g4 = null;
    if (v2 && !v2.aberta) {
      await X.pg.click('.menu-item[data-area="regras"]');
      if (await X.modal()) { await X.clicar('#modal-guardar'); v3 = await vista(X); if (v3.aberta && v3.botoes === 3) { await X.clicar('#modal-descartar'); v4 = await vista(X); g4 = await guardado(); } }
    }
    const recusa = 'Não deu certo: Dê um nome à campanha.';
    const ok = v1.aberta && v1.botoes === 3 && v1.naPergunta === recusa && v1.naPerguntaVista === 'à vista' && v1.area === 'campanhas' && g1 === nome
      && !!v2 && !v2.aberta && v2.area === 'campanhas' && n2 === '' && v2.naPagina === recusa && v2.naPaginaJunto && v2.naPaginaVista === 'à vista'
      && !!v3 && v3.aberta && v3.naPergunta === recusa && v3.naPerguntaVista === 'à vista'
      && !!v4 && !v4.aberta && v4.area === 'regras' && g4 === nome;
    return [ok, `(1) depois de Guardar com o nome apagado: ${dizer(v1)}; a recusa na página ${junto1}; guardado ${g1};${v1b ? ` saindo de novo: ${dizer(v1b)};` : ''} (2) ${v2 ? `com Continuar editando: ${dizer(v2)}; a caixa do nome ${n2}` : 'não deu para escolher Continuar editando'}; (3) ${v3 ? `saindo de novo e guardando: ${dizer(v3)}` : 'não chegou'}${v4 ? `; com Descartar: ${dizer(v4)}; guardado ${g4}` : ''}`];
  };

  // Passo 1 (a medida): depois de um guardar recusado na própria campanha, trocar de campanha pergunta? Três campos
  // digitados de formas diferentes: a nota (caixa de texto), o modelo da resposta (caixa de texto que aparece com a ação)
  // e o horário da reunião
  const recusadoETrocar = async (X) => {
    const k = ++n;
    const res = [];
    for (const [rotulo, criar, mexer, peloMenu] of [
      ['a nota e a espera −2', { passos: [{ tipo: 'convite', dias: 0, nota: 'Nota antes' }, { tipo: 'acompanhamento', dias: 3, texto: 'Fico à disposição.' }] },
        async () => { await X.pg.fill('[data-passo="1"] [name="passo-nota"]', `Nota MARCADOR-J14-T${k}`); await X.pg.fill('[data-passo="2"] [name="passo-dias"]', '-2'); }],
      ['o modelo da resposta apagado', { passos: [{ tipo: 'mensagem', dias: 0, texto: 'Olá.' }], acoes_por_tipo: { abertura: { acao: 'responder com modelo', modelo: 'Modelo antes.' } } },
        async () => { await X.pg.locator('[name="modelo-do-tipo"]').first().fill(''); }],
      ['os horários da reunião apagados', { passos: [{ tipo: 'mensagem', dias: 0, texto: 'Olá.' }], reuniao: { forma: 'horarios', horarios: 'terças das 9h' } },
        async () => { await X.pg.fill('#reuniao-horarios', ''); }],
      // como o bloco «editar todo campo» faz: toca no menu «Campanhas» antes de trocar
      ['os horários da reunião apagados, e o menu Campanhas antes de trocar', { passos: [{ tipo: 'mensagem', dias: 0, texto: 'Olá.' }], reuniao: { forma: 'horarios', horarios: 'terças das 9h' } },
        async () => { await X.pg.fill('#reuniao-horarios', ''); }, true],
      ['o modelo da resposta apagado, e o menu Campanhas antes de trocar', { passos: [{ tipo: 'mensagem', dias: 0, texto: 'Olá.' }], acoes_por_tipo: { abertura: { acao: 'responder com modelo', modelo: 'Modelo antes.' } } },
        async () => { await X.pg.locator('[name="modelo-do-tipo"]').first().fill(''); }, true],
    ]) {
      const b = (await X.m('campanha.criar', { nome: `Recusa J14 ${k} ${res.length}`, objetivo: 'Conversa fictícia.', ...criar })).id;
      const c = (await X.m('campanha.criar', { nome: `Outra J14 ${k} ${res.length}`, objetivo: 'Conversa fictícia.', passos: [{ tipo: 'mensagem', dias: 0 }] })).id;
      await abrirCamp(X, b);
      await mexer();
      await X.clicar('#guardar-campanha');
      const recado = (await X.texto('#recado')).trim();
      if (peloMenu) await X.ir('campanhas');
      await X.pg.click(`[data-campanha="${c}"]`);
      const p = await X.modal();
      // descarta, para a próxima medida começar sem digitado
      if (p) await X.clicar('#modal-descartar'); else await X.pronto();
      res.push([rotulo, recado, !!p]);
    }
    return [res.every((r) => /^Não deu certo/.test(r[1]) && r[2]), res.map((r) => `${r[0]}: o guardar ${/^Não deu certo/.test(r[1]) ? 'recusado' : `NÃO recusado (${r[1]})`}; ao tocar em outra campanha, a pergunta ${r[2] ? 'apareceu' : 'NÃO apareceu'}`).join('; ')];
  };

  // Passo 1 (a medida): a sequência do bloco «editar todo campo»: dois guardares recusados seguidos em V, cada um depois
  // de abrir V de novo (menu, V na lista, a aba «Campanha e briefing»), e então abrir outra campanha
  const doisRecusados = async (X) => {
    const k = ++n;
    const v = (await X.m('campanha.criar', { nome: `V J14 ${k}`, objetivo: 'Conversa fictícia.', passos: [{ tipo: 'mensagem', dias: 0, texto: 'Olá.' }], acoes_por_tipo: { abertura: { acao: 'responder com modelo', modelo: 'Modelo antes.' } }, reuniao: { forma: 'horarios', horarios: 'terças das 9h' } })).id;
    const o = (await X.m('campanha.criar', { nome: `O J14 ${k}`, objetivo: 'Conversa fictícia.', passos: [{ tipo: 'mensagem', dias: 0 }] })).id;
    await abrirCamp(X, v); await X.pg.locator('[name="modelo-do-tipo"]').first().fill(''); await X.clicar('#guardar-campanha');
    const r1 = (await X.texto('#recado')).trim(); const m1 = await X.pg.locator('[name="modelo-do-tipo"]').first().inputValue().catch(() => '?');
    await abrirCamp(X, v);
    const m1b = await X.pg.locator('[name="modelo-do-tipo"]').first().inputValue().catch(() => '?');
    await X.pg.fill('#reuniao-horarios', ''); await X.clicar('#guardar-campanha');
    const r2 = (await X.texto('#recado')).trim();
    await X.ir('campanhas'); await X.pg.click(`[data-campanha="${o}"]`);
    const p = await X.modal();
    if (p) await X.clicar('#modal-descartar'); else await X.pronto();
    return [!!p, `o modelo apagado: ${r1.slice(0, 80)}, a caixa ${m1}; V aberta de novo: a caixa do modelo ${m1b}; os horários apagados: ${r2.slice(0, 80)}; ao abrir outra campanha, a pergunta ${p ? 'apareceu' : 'NÃO apareceu'}`];
  };

  // ---------- a rodada certa ----------
  {
    const X = await subir(pasta());
    try {
      await tentar('J14-DOIS-RECUSADOS-E-TROCAR', async () => { const [ok, d] = await doisRecusados(X); caso('J14-DOIS-RECUSADOS-E-TROCAR', ok, `Campanhas: ${d}`); });
      await tentar('J14-RECUSADO-E-TROCAR', async () => { const [ok, d] = await recusadoETrocar(X); caso('J14-RECUSADO-E-TROCAR', ok, `Campanhas: ${d}`); });
      await tentar('J14-GUARDAR-RECUSADO-NA-PERGUNTA', async () => { const [ok, d] = await guardarRecusado(X); caso('J14-GUARDAR-RECUSADO-NA-PERGUNTA', ok, `Campanhas: ${d}`); });
    } finally { await X.fechar(); }
  }

  // ---------- defeitos plantados da página ----------
  for (const [id, descricao, pegar] of [
    ['M-T40', 'o guardar recusado na pergunta do rascunho fecha a pergunta, e a recusa fica longe dela e do campo', async (Z) => !(await guardarRecusado(Z))[0]],
  ]) {
    await tentar(`MUTANTE-${id}`, async () => {
      const Z = await subir(pasta(), { PROSPECCAO_MUTANTE_TELA: id });
      let pegou = false;
      try { pegou = await pegar(Z); } finally { await Z.fechar(); }
      caso(`MUTANTE-${id}`, pegou, `defeito plantado (${descricao}): ${pegou ? 'pego' : 'NÃO pego'}`);
    });
  }
}
