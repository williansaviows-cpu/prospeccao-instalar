// O bloco da junção 13 do ensaio da tela (ordem prospeccao-juncao-13@2): o que a junção 13 mudou e a tela mostra. Numa
// instalação só dele (pasta de dados temporária), contra o LinkedIn de mentira e com a IA de mentira; o que um agente faz
// por comando é o programa de comando do motor, noutro processo, sobre a mesma pasta de dados. Chamado por
// percorrer-telas.mjs, também sozinho (PROSPECCAO_SO_JUNCAO13=1). Cada conferência é um caso `J13-…`; cada defeito
// plantado da página, um `MUTANTE-M-T…`.
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';

export async function blocoJuncao13({ browser, tmp, pTelas, pCtl, procs, caso, portaLivre, esperarPorta, app, aqui }) {
  const ctlM = async (rota, corpo) => (await fetch(`http://127.0.0.1:${pCtl}${rota}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) })).json();
  const iaSh = path.join(tmp, 'ia-de-mentira-j13.sh'); fs.copyFileSync(path.join(aqui, 'ia-de-mentira.sh'), iaSh);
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
  const pasta = () => path.join(tmp, `dados-j13-${++n}`);
  const pessoaNova = async (X, nome) => {
    const pessoa = (await ctlM('/pessoas', { nome, grau: 1, titulo: 'Cargo Fictício' })).pessoa.id;
    await X.m('contatos.importar', { texto: `https://www.linkedin-de-mentira.test/in/${pessoa}` });
    return (await X.m('contatos')).find((x) => x.perfil_url.includes(String(pessoa)));
  };
  const podeLigarDireto = async (X) => { await X.m('campo.definir', { campo: 'erro-maximo', valor: '10' }); await X.m('ensaio.taxa', { erros: 0, total: 16 }); };
  const abrirCamp = async (X, id) => { await X.ir('campanhas'); await X.clicar(`[data-campanha="${id}"]`); await X.clicar('[data-aba="campanha"]'); };

  // ---------- as conferências (cada uma devolve [ok, detalhe]); usadas também para pegar os defeitos plantados ----------
  // Passo 1 (D96 (e)): em envio direto, a mensagem pedida por comando, com o texto do agente, aparece na Fila do dia
  // esperando o «ok», e a fila diz que ela foi escrita por comando e por isso espera o «ok»
  const filaPorComando = async (X) => {
    const k = ++n;
    const c = await pessoaNova(X, `Lia Comando J13 ${k}`);
    const camp = (await X.m('campanha.criar', { nome: `Direta J13 ${k}`, objetivo: 'Conversa fictícia.', passos: [{ tipo: 'mensagem', dias: 30, texto: 'Olá.' }] })).id;
    await X.m('campanha.incluir', { id: camp, contatos: [c.id] });
    await X.m('campanha.ligar', { id: camp, ligada: true });
    await podeLigarDireto(X);
    await X.m('campanha.envio_direto', { id: camp, ligado: true });
    const r = X.comando(['mensagem', 'pedir', '--campanha', String(camp), '--para', c.perfil_url, '--texto', `Texto MARCADOR-J13-FILA${k}`]);
    const acao = (() => { try { return JSON.parse(r.stdout).acao; } catch { return null; } })();
    await X.ir('fila');
    const linha = (await X.texto(`[data-acao="${acao}"]`)).replace(/\s+/g, ' ').trim();
    const diz = (await X.texto(`[data-acao="${acao}"] [data-por-comando]`)).trim();
    const ok = r.status === 0 && !!acao && /Espera o seu ok/.test(linha) && diz === 'Escrita por comando: um agente escreveu esta mensagem. Em campanha de envio direto, a mensagem escrita por comando espera o seu ok.';
    return [ok, `o comando: saída ${r.status}, ação ${acao}; a linha na Fila do dia: ${linha.slice(0, 300)}; o que ela diz: ${diz}`];
  };

  // Passo 3 (sexto acréscimo (aj); C41-03): ao ligar o envio direto, a tela mostra o que foi mudado por comando desde a
  // última vez em envio direto, ou desde que a campanha foi criada, com o valor novo; o que foi mudado antes da última vez
  // não aparece; a mudança pela tela não aparece
  const ligarMostra = async (X) => {
    const k = ++n;
    const c = await pessoaNova(X, `Rita Ligar J13 ${k}`);
    const camp = (await X.m('campanha.criar', { nome: `Ligar J13 ${k}`, objetivo: 'Objetivo fictício.', passos: [{ tipo: 'mensagem', dias: 30, texto: `Mensagem MARCADOR-J13-L${k}-ANTES` }] })).id;
    await X.m('campanha.incluir', { id: camp, contatos: [c.id] });
    await X.m('campanha.ligar', { id: camp, ligada: true });
    await podeLigarDireto(X);
    const passos = (t) => JSON.stringify([{ tipo: 'mensagem', dias: 30, texto: t }]);
    const r1 = X.comando(['campanhas', 'editar', '--campanha', String(camp), '--campo', 'passos', '--valor', passos(`Mensagem MARCADOR-J13-L${k}-DEPOIS`)]);
    const r2 = X.comando(['campanhas', 'editar', '--campanha', String(camp), '--campo', 'objetivo', '--valor', `Objetivo MARCADOR-J13-L${k}-NOVO`]);
    await X.m('campanha.editar', { id: camp, tom: 'Tom pela tela.' });
    await abrirCamp(X, camp);
    await X.pg.click('#ligar-direto');
    const m1 = await X.modal();
    await X.clicar('#modal-confirmar');
    const modo1 = (await X.m('campanhas')).find((x) => x.id === camp).modo;
    // por comando, de volta ao modo com aprovação, e o texto do passo de novo
    const r3 = X.comando(['campanhas', 'aprovacao', '--campanha', String(camp)]);
    const r4 = X.comando(['campanhas', 'editar', '--campanha', String(camp), '--campo', 'passos', '--valor', passos(`Mensagem MARCADOR-J13-L${k}-TERCEIRO`)]);
    await abrirCamp(X, camp);
    await X.pg.click('#ligar-direto');
    const m2 = await X.modal();
    await X.clicar('#modal-confirmar');
    // sem nada mudado por comando desde então
    await X.m('campanha.envio_direto', { id: camp, ligado: false });
    await abrirCamp(X, camp);
    await X.pg.click('#ligar-direto');
    const m3 = await X.modal();
    await X.clicar('#modal-cancelar');
    const ok = [r1, r2, r3, r4].every((r) => r.status === 0) && modo1 === 'direto'
      && /Mudado por comando nesta campanha desde que foi criada/.test(m1) && !/criada por comando/.test(m1) && m1.includes(`Mensagem MARCADOR-J13-L${k}-DEPOIS`) && m1.includes(`Objetivo MARCADOR-J13-L${k}-NOVO`) && !m1.includes('Tom pela tela')
      && /desde a última vez em que esteve em envio direto/.test(m2) && m2.includes(`MARCADOR-J13-L${k}-TERCEIRO`) && !m2.includes(`MARCADOR-J13-L${k}-DEPOIS`) && !m2.includes('Objetivo MARCADOR')
      && /Nada foi mudado por comando nesta campanha desde a última vez em que esteve em envio direto/.test(m3);
    return [ok, `os comandos: ${[r1, r2, r3, r4].map((r) => r.status).join(', ')}; a primeira vez: ${m1}; depois de ligar, o modo ${modo1}; a segunda: ${m2}; sem mudança: ${m3}`];
  };

  // Passo 5 (quinto acréscimo (ai); C26-22; achado E41): trocar de campanha, ou sair dela, com o texto digitado e não
  // guardado: a tela pergunta antes (guardar, descartar ou continuar editando), e cada escolha faz o que diz. O controle:
  // sem nada digitado, troca sem pergunta
  const rascunhoPergunta = async (X) => {
    const k = ++n;
    const b = (await X.m('campanha.criar', { nome: `Nota B J13 ${k}`, objetivo: 'Conversa fictícia.', passos: [{ tipo: 'convite', dias: 0, nota: 'Nota MARCADOR-2611-ANTES' }] })).id;
    const c = (await X.m('campanha.criar', { nome: `Nota C J13 ${k}`, objetivo: 'Conversa fictícia.', passos: [{ tipo: 'mensagem', dias: 0 }] })).id;
    const nota = '[data-passo="1"] [name="passo-nota"]';
    const aberta = async () => (await X.pg.locator('[data-campanha][aria-current="true"]').first().getAttribute('data-campanha').catch(() => null));
    const notaGuardada = async () => (await X.m('campanhas')).find((x) => x.id === b).passos[0].nota;
    // o controle: nada digitado, troca sem pergunta
    await abrirCamp(X, b);
    await X.clicar(`[data-campanha="${c}"]`);
    const semPergunta = (await X.modal()) === '' && (await aberta()) === String(c);
    // (1) digita, toca em C, escolhe continuar editando
    await abrirCamp(X, b);
    await X.pg.fill(nota, 'Nota MARCADOR-2622-A');
    await X.pg.click(`[data-campanha="${c}"]`);
    const p1 = await X.modal();
    const tres = (await X.pg.locator('#modal-guardar').count()) + (await X.pg.locator('#modal-descartar').count()) + (await X.pg.locator('#modal-continuar').count());
    if (tres) await X.clicar('#modal-continuar'); else await X.pronto();
    const [a1, n1] = [await aberta(), await X.valor(nota)];
    // (2) toca em C de novo e escolhe guardar
    await X.pg.click(`[data-campanha="${c}"]`);
    const p2 = await X.modal();
    if (p2) await X.clicar('#modal-guardar'); else await X.pronto();
    const [a2, g2] = [await aberta(), await notaGuardada()];
    // (3) abre B, digita, sai para Regras e escolhe descartar
    await abrirCamp(X, b);
    await X.pg.fill(nota, 'Nota MARCADOR-2622-B');
    await X.pg.click('.menu-item[data-area="regras"]');
    const p3 = await X.modal();
    if (p3) await X.clicar('#modal-descartar'); else await X.pronto();
    const naRegras = (await X.pg.locator('.menu-item[data-area="regras"][aria-current="page"]').count()) === 1;
    await abrirCamp(X, b);
    const [n3, g3] = [await X.valor(nota), await notaGuardada()];
    const pergunta = /O que você digitou ainda não foi guardado/.test(p1) && /Quer guardar antes de sair, descartar o que digitou ou continuar editando\?/.test(p1);
    const ok = semPergunta && pergunta && tres === 3 && a1 === String(b) && n1 === 'Nota MARCADOR-2622-A'
      && !!p2 && a2 === String(c) && g2 === 'Nota MARCADOR-2622-A'
      && !!p3 && naRegras && n3 === 'Nota MARCADOR-2622-A' && g3 === 'Nota MARCADOR-2622-A';
    return [ok, `o controle (nada digitado, sem pergunta): ${semPergunta}; (1) a pergunta ${p1}, ${tres} de 3 escolhas; com continuar editando, aberta ${a1 === String(b) ? 'B' : a1}, a nota ${n1}; (2) a pergunta ${p2 ? 'apareceu' : 'NÃO apareceu'}; com guardar, aberta ${a2 === String(c) ? 'C' : a2}, B guardada com ${g2}; (3) a pergunta ao sair ${p3 ? 'apareceu' : 'NÃO apareceu'}; com descartar, Regras ${naRegras ? 'aberta' : 'não aberta'}; B reaberta: a caixa ${n3}, guardada ${g3}`];
  };

  // C26-21 (terceiro acréscimo (aa)), na tela: B com a nota «Nota MARCADOR-2611-ANTES», aberta; a pessoa digita
  // «Nota MARCADOR-2621», toca em B na lista (a mesma que está aberta) e guarda: o digitado não se perde, e não há pergunta
  const tocarNaAberta = async (X) => {
    const k = ++n;
    const b = (await X.m('campanha.criar', { nome: `Nota aberta J13 ${k}`, objetivo: 'Conversa fictícia.', passos: [{ tipo: 'convite', dias: 0, nota: 'Nota MARCADOR-2611-ANTES' }] })).id;
    const nota = '[data-passo="1"] [name="passo-nota"]';
    await abrirCamp(X, b);
    await X.pg.fill(nota, 'Nota MARCADOR-2621');
    await X.clicar(`[data-campanha="${b}"]`);
    const semPergunta = (await X.modal()) === '';
    const depois = await X.valor(nota);
    await X.clicar('#guardar-campanha');
    await abrirCamp(X, b);
    const reaberta = await X.valor(nota);
    const guardada = (await X.m('campanhas')).find((x) => x.id === b).passos[0].nota;
    return [semPergunta && depois === 'Nota MARCADOR-2621' && reaberta === 'Nota MARCADOR-2621' && guardada === 'Nota MARCADOR-2621', `sem pergunta: ${semPergunta}; depois do toque, a caixa ${depois}; B reaberta ${reaberta}, guardada ${guardada}`];
  };

  // Passo 2 (D97 (c)): o aviso de volta ao modo com aprovação aparece na tela, em Avisos, e a campanha diz o modo
  const avisoCampoGeral = async (X) => {
    const k = ++n;
    const camp = (await X.m('campanha.criar', { nome: `Geral J13 ${k}`, objetivo: 'Conversa fictícia.', passos: [{ tipo: 'mensagem', dias: 30, texto: 'Olá.' }] })).id;
    await podeLigarDireto(X);
    await X.m('campanha.envio_direto', { id: camp, ligado: true });
    const r = X.comando(['sobre', 'definir', '--texto', `Apresentação MARCADOR-J13-G${k}`]);
    await X.ir('avisos');
    const av = (await X.texto('main')).replace(/\s+/g, ' ');
    const modo = (await X.m('campanhas')).find((x) => x.id === camp).modo;
    const ok = r.status === 0 && modo === 'aprovacao' && av.includes('Como você se apresenta mudou por comando, e ') && av.includes(`Geral J13 ${k}`) && /voltaram? ao modo com aprovação/.test(av);
    return [ok, `o comando: saída ${r.status}, ${(r.stdout || '').trim().slice(0, 300)}; o modo ${modo}; em Avisos: ${av.slice(0, 400)}`];
  };

  // ---------- a rodada certa ----------
  {
    const X = await subir(pasta());
    try {
      await tentar('J13-FILA-POR-COMANDO', async () => { const [ok, d] = await filaPorComando(X); caso('J13-FILA-POR-COMANDO', ok, `Fila do dia: ${d}`); });
      await tentar('C41-03-na-tela', async () => { const [ok, d] = await ligarMostra(X); caso('C41-03-na-tela', ok, `Campanhas › ligar o envio direto: ${d}`); });
      await tentar('C26-22-na-tela', async () => { const [ok, d] = await rascunhoPergunta(X); caso('C26-22-na-tela', ok, `Campanhas: ${d}`); });
      await tentar('C26-21-na-tela', async () => { const [ok, d] = await tocarNaAberta(X); caso('C26-21-na-tela', ok, `Campanhas: ${d}`); });
      await tentar('J13-AVISO-CAMPO-GERAL', async () => { const [ok, d] = await avisoCampoGeral(X); caso('J13-AVISO-CAMPO-GERAL', ok, `Avisos: ${d}`); });
    } finally { await X.fechar(); }
  }

  // ---------- defeitos plantados da página ----------
  for (const [id, descricao, pegar] of [
    ['M-T37', 'a fila não diz que a mensagem foi escrita por comando e por isso espera o ok', async (Z) => !(await filaPorComando(Z))[0]],
    ['M-T38', 'ligar o envio direto sem mostrar o que foi mudado por comando', async (Z) => !(await ligarMostra(Z))[0]],
    ['M-T39', 'trocar de campanha ou sair dela descarta o digitado sem perguntar', async (Z) => !(await rascunhoPergunta(Z))[0]],
  ]) {
    await tentar(`MUTANTE-${id}`, async () => {
      const Z = await subir(pasta(), { PROSPECCAO_MUTANTE_TELA: id });
      let pegou = false;
      try { pegou = await pegar(Z); } finally { await Z.fechar(); }
      caso(`MUTANTE-${id}`, pegou, `defeito plantado (${descricao}): ${pegou ? 'pego' : 'NÃO pego'}`);
    });
  }
}
