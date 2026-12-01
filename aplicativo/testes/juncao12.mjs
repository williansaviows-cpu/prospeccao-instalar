// O bloco da junção 12 do ensaio da tela (ordem prospeccao-juncao-12@1): o que a junção 12 mudou e a tela mostra. Numa
// instalação só dele (pasta de dados temporária), contra o LinkedIn de mentira e com a IA de mentira. Chamado por
// percorrer-telas.mjs, também sozinho (PROSPECCAO_SO_JUNCAO12=1). Cada conferência é um caso `J12-…`; cada defeito
// plantado da página, um `MUTANTE-M-T…`.
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
// ordem prospeccao-desenho-telas-nomes-e-textos@2, passo 2: a tela tira a aspa angular de todo texto do sistema (inclusive
// do que vem do motor); para comparar a tela com um texto do motor, o texto do motor perde a aspa do mesmo jeito
const semAspaAngular = (t) => String(t ?? '').replace(/[\u00ab\u00bb]/g, '');

export async function blocoJuncao12({ browser, tmp, pTelas, pCtl, procs, caso, portaLivre, esperarPorta, app, aqui }) {
  const ctlM = async (rota, corpo) => (await fetch(`http://127.0.0.1:${pCtl}${rota}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) })).json();
  const iaSh = path.join(tmp, 'ia-de-mentira-j12.sh'); fs.copyFileSync(path.join(aqui, 'ia-de-mentira.sh'), iaSh);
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
    const secao = async (s) => { await ir('regras'); await clicar(`[data-secao="${s}"]`); };
    const recado = async () => (await pg.locator('#recado').first().textContent({ timeout: 1500 }).catch(() => '')) || '';
    const valor = async (sel) => pg.locator(sel).first().evaluate((x) => (x.type === 'checkbox' ? x.checked : x.value)).catch(() => null);
    const texto = async (sel) => (await pg.locator(sel).allTextContents().catch(() => [])).join(' ');
    await pg.goto(base); await pronto();
    const fechar = async () => { await pg.close().catch(() => null); pr.kill('SIGTERM'); await new Promise((ok) => pr.once('exit', ok)); };
    return { p, pr, base, pasta, m, pg, pronto, clicar, ir, secao, recado, valor, texto, fechar };
  };
  const tentar = async (id, fazer) => { try { await fazer(); } catch (e) { caso(id, false, `o passo pela tela não deu certo: ${String(e.message || e).split('\n')[0].slice(0, 220)}`); } };
  let n = 0;
  const pasta = () => path.join(tmp, `dados-j12-${++n}`);

  // ---------- as conferências (cada uma devolve [ok, detalhe]); usadas também para pegar os defeitos plantados ----------
  // Passo 2 (D94 (e)): quem já era conexão teve o convite pulado; a linha da pessoa diz isso, e não «aceitou»
  const pulado = async (X) => {
    const k = ++n;
    const pessoa = (await ctlM('/pessoas', { nome: `Ivo Conexão J12 ${k}`, grau: 1, titulo: 'Cargo Fictício' })).pessoa.id;
    await X.m('contatos.importar', { texto: `https://www.linkedin-de-mentira.test/in/${pessoa}` });
    const c = (await X.m('contatos')).find((x) => x.perfil_url.includes(String(pessoa)));
    const camp = (await X.m('campanha.criar', { nome: `Só convite J12 ${k}`, objetivo: 'Conversa fictícia.', passos: [{ tipo: 'convite', dias: 0 }] })).id;
    await X.m('campanha.editar', { id: camp, sem_aceite: { escolha: 'sair', dias: 10 } });
    await X.m('campanha.incluir', { id: camp, contatos: [c.id] });
    await X.m('campanha.ligar', { id: camp, ligada: true });
    await X.m('acesso.ligar', { ligado: true });
    await X.m('fila.montar');
    const f = await X.m('fila'); if (f.impressao) await X.m('fila.ok', { impressao: f.impressao });
    const rodadas = await X.m('ensaio.rotina', { nome: 'enviar', vezes: 4, passo_minutos: 10 });
    const membro = (await X.m('campanha.membros', { id: camp })).find((x) => x.contato === c.id) || {};
    await X.ir('campanhas'); await X.clicar(`[data-campanha="${camp}"]`); await X.clicar('[data-aba="pessoas"]');
    const linha = (await X.texto(`[data-membro="${c.id}"] [data-situacao-membro]`)).trim();
    const ok = !!membro.convite_pulado_em && membro.estado === 'concluido' && /^Já era conexão: o convite foi pulado\s*1 de 1 passos feitos/.test(linha)
      && /Convite pulado em /.test(linha) && !/Aceitou em/.test(linha);
    // o que aconteceu (para a conferência dizer, quando falha): a fila, os avisos e os últimos acontecimentos do registro
    let extra = '';
    if (!ok) {
      const fila2 = await X.m('fila').catch(() => ({}));
      const reg = await X.m('registro').catch(() => ({}));
      const ev = (reg.eventos || []).slice(0, 12).map((x) => `${x.tipo}:${JSON.stringify(x.detalhe || {}).slice(0, 160)}`);
      extra = `; as rodadas do envio ${JSON.stringify(rodadas).slice(0, 600)}; a fila ${JSON.stringify((fila2.itens || []).map((x) => [x.tipo, x.estado, x.erro]))}; o registro, do mais novo ${JSON.stringify(ev)}`;
    }
    return [ok, `o motor: estado ${membro.estado}, convite_pulado_em ${membro.convite_pulado_em ? 'com a hora' : 'vazio'}; a linha da pessoa: ${linha}${extra}`];
  };

  // Correção da junção 12, passo 2 (quarto acréscimo (ag); achado E39): o grau guardado diz 1, mas a pessoa NÃO é conexão
  // (grau posto à mão, como a sonda do gerente). O convite é pulado; a mensagem seguinte é recusada pela página; o sistema
  // desfaz o pulo, apaga o grau e volta a pessoa ao passo do convite. A linha da pessoa e o Registro dizem isso; ela não
  // fica «parou por erro»
  const desfeito = async (X) => {
    const k = ++n;
    const pessoa = (await ctlM('/pessoas', { nome: `Igor Grau Velho J12 ${k}`, grau: 2, titulo: 'Cargo Fictício' })).pessoa.id;
    await X.m('contatos.importar', { texto: `https://www.linkedin-de-mentira.test/in/${pessoa}` });
    const c = (await X.m('contatos')).find((x) => x.perfil_url.includes(String(pessoa)));
    await X.m('ensaio.grau', { contato: c.id, grau: 1 });
    const camp = (await X.m('campanha.criar', { nome: `Grau velho J12 ${k}`, objetivo: 'Conversa fictícia.', passos: [{ tipo: 'convite', dias: 0 }, { tipo: 'mensagem', dias: 0, texto: `Olá. MARCADOR-J12-GV${k}` }] })).id;
    await X.m('campanha.editar', { id: camp, sem_aceite: { escolha: 'sair', dias: 10 } });
    await X.m('campanha.incluir', { id: camp, contatos: [c.id] });
    await X.m('campanha.ligar', { id: camp, ligada: true });
    await X.m('acesso.ligar', { ligado: true });
    await X.m('fila.montar');
    const f = await X.m('fila'); if (f.impressao) await X.m('fila.ok', { impressao: f.impressao });
    const rodadas = await X.m('ensaio.rotina', { nome: 'enviar', vezes: 4, passo_minutos: 10 });
    const membro = (await X.m('campanha.membros', { id: camp })).find((x) => x.contato === c.id) || {};
    await X.ir('campanhas'); await X.clicar(`[data-campanha="${camp}"]`); await X.clicar('[data-aba="pessoas"]');
    const linha = (await X.texto(`[data-membro="${c.id}"] [data-situacao-membro]`)).trim();
    await X.ir('registro'); await X.clicar('button.pilula:has-text("Acontecimentos")');
    const noRegistro = (await X.texto('[data-evento="convite-pulado-desfeito"]')).trim();
    const ok = !!membro.pulo_desfeito_em && !membro.convite_pulado_em && membro.estado === 'ativo' && membro.etapa === 0
      && /^Não era conexão: o convite pulado foi desfeito e o convite volta a sair\s*Passo 1 de 2\s*Em andamento/.test(linha)
      && /Pulo do convite desfeito em /.test(linha) && !/Já era conexão|parou por erro/.test(linha)
      && /^Convite pulado desfeito: a pessoa não era conexão/.test(noRegistro);
    // no dia seguinte, o convite sai de novo, e a linha diz que ele saiu
    await X.m('ensaio.relogio', { adiantar_minutos: 24 * 60 });
    await X.m('fila.montar');
    const f2 = await X.m('fila'); if (f2.impressao) await X.m('fila.ok', { impressao: f2.impressao });
    await X.m('ensaio.rotina', { nome: 'enviar', vezes: 4, passo_minutos: 10 });
    const membro2 = (await X.m('campanha.membros', { id: camp })).find((x) => x.contato === c.id) || {};
    await X.ir('campanhas'); await X.clicar(`[data-campanha="${camp}"]`); await X.clicar('[data-aba="pessoas"]');
    const linha2 = (await X.texto(`[data-membro="${c.id}"] [data-situacao-membro]`)).trim();
    const ok2 = !!membro2.convite_em && /^Não era conexão: o convite pulado foi desfeito e o convite saiu\s*Esperando o aceite do convite\s*1 de 2 passos feitos/.test(linha2);
    const extra = ok && ok2 ? '' : `; as rodadas do envio ${JSON.stringify(rodadas).slice(0, 500)}`;
    return [ok && ok2, `o motor: estado ${membro.estado}, etapa ${membro.etapa}, pulo_desfeito_em ${membro.pulo_desfeito_em ? 'com a hora' : 'vazio'}, convite_pulado_em ${membro.convite_pulado_em ? 'com a hora' : 'vazio'}; a linha da pessoa: ${linha}; no Registro: ${noRegistro}; no dia seguinte, convite_em ${membro2.convite_em ? 'com a hora' : 'vazio'}, a linha: ${linha2}${extra}`];
  };

  // Passo 3 (terceiro acréscimo (z); achado E38): o campo vazio do compromisso, o da instalação e o da campanha, mostra o
  // texto que vai valer: o modelo de partida ou o da instalação. O campo continua vazio (o que a pessoa não escreveu não
  // vira escrito por ela), e o texto que ele mostra é o que o motor diz que sai.
  const compromissoVazio = async (X) => {
    const k = ++n;
    const camp = (await X.m('campanha.criar', { nome: `Compromisso vazio J12 ${k}`, objetivo: 'Conversa fictícia.', passos: [{ tipo: 'mensagem', dias: 0 }] })).id;
    const ag0 = await X.m('campanha.agenda', { id: camp });
    const [mt, mx] = [semAspaAngular(ag0.modelo_titulo), semAspaAngular(ag0.modelo_texto)];
    const mostra = async (sel) => {
      const v = await X.valor(sel);
      const ph = await X.pg.locator(sel).first().getAttribute('placeholder').catch(() => null);
      const perto = (await X.texto(`[data-vale-de="${sel.slice(1)}"]`)).trim();
      return { v, ph, perto };
    };
    // 1. a instalação, sem nada escrito
    await X.secao('agenda');
    const gt = await mostra('#compromisso-geral-titulo'); const gx = await mostra('#compromisso-geral-texto');
    const ok1 = gt.v === '' && gx.v === '' && gt.ph === mt && gx.ph === mx && gt.perto.includes(mt) && gx.perto.includes(mx);
    // 2. a campanha, sem o seu e com a instalação vazia: o modelo de partida
    const abrirCamp = async () => { await X.ir('campanhas'); await X.clicar(`[data-campanha="${camp}"]`); await X.clicar('[data-aba="campanha"]'); };
    await abrirCamp();
    const ct = await mostra('#compromisso-titulo'); const cx = await mostra('#compromisso-texto');
    const ok2 = ct.v === '' && cx.v === '' && ct.ph === mt && cx.ph === mx && ct.perto.includes(mt) && cx.perto.includes(mx) && /modelo de partida/.test(ct.perto);
    // 3. a instalação com o seu: o campo vazio da campanha mostra o da instalação, e é o que o motor diz que sai
    await X.secao('agenda');
    await X.pg.fill('#compromisso-geral-titulo', `Conversa MARCADOR-J12-I${k}`); await X.pg.fill('#compromisso-geral-texto', `Pauta MARCADOR-J12-IX${k}`);
    await X.clicar('#guardar-compromisso-geral');
    await abrirCamp();
    const ct2 = await mostra('#compromisso-titulo'); const cx2 = await mostra('#compromisso-texto');
    const ag2 = await X.m('campanha.agenda', { id: camp });
    const ok3 = ct2.v === '' && cx2.v === '' && ct2.ph === `Conversa MARCADOR-J12-I${k}` && cx2.ph === `Pauta MARCADOR-J12-IX${k}` && ct2.perto.includes(`Conversa MARCADOR-J12-I${k}`) && /compromisso geral/.test(ct2.perto) /* ordem prospeccao-desenho-cortes-e-funcao@1, passo 3: a frase diz de onde vem o valor sem citar a parte da tela */
      && ag2.compromisso.titulo === ct2.ph && ag2.compromisso.texto === cx2.ph;
    const d = `instalação vazia: valor ${gt.v}, dica ${gt.ph}, junto ${gt.perto} / texto: dica ${gx.ph}; campanha sem o seu: valor ${ct.v}, dica ${ct.ph}, junto ${ct.perto}; depois da instalação com o seu: valor ${ct2.v}, dica ${ct2.ph}, junto ${ct2.perto}; o motor diz que sai ${ag2.compromisso.titulo} / ${ag2.compromisso.texto}`;
    return [ok1 && ok2 && ok3, d];
  };

  // Passo 4 (terceiro acréscimo (aa); achado A-J11-4): tocar, na lista, na campanha que já está aberta não descarta o que a
  // pessoa digitou e não guardou. O controle: trocar de campanha descarta, como antes; e nada foi guardado no motor.
  const rascunho = async (X) => {
    const k = ++n;
    const a = (await X.m('campanha.criar', { nome: `Rascunho A J12 ${k}`, objetivo: 'Conversa fictícia.', passos: [{ tipo: 'convite', dias: 0, nota: 'Nota guardada' }] })).id;
    const b = (await X.m('campanha.criar', { nome: `Rascunho B J12 ${k}`, objetivo: 'Conversa fictícia.', passos: [{ tipo: 'mensagem', dias: 0 }] })).id;
    await X.ir('campanhas'); await X.clicar(`[data-campanha="${a}"]`); await X.clicar('[data-aba="campanha"]');
    await X.pg.fill('[data-passo="1"] [name="passo-nota"]', `Nota digitada MARCADOR-J12-RAS${k}`);
    await X.pg.fill('#campanha-nome', `Nome digitado MARCADOR-J12-RAS${k}`);
    const nota0 = await X.valor('[data-passo="1"] [name="passo-nota"]');
    await X.clicar(`[data-campanha="${a}"]`);
    // com o defeito plantado M-T35, o toque na campanha aberta passa pela troca e abre a pergunta da junção 13: responde
    // «Descartar», e a conferência vê o descarte (em vez de parar por tempo esgotado)
    await X.pg.waitForTimeout(150);
    if (await X.pg.locator('#modal-descartar').count()) await X.clicar('#modal-descartar');
    const [nota1, nome1] = [await X.valor('[data-passo="1"] [name="passo-nota"]'), await X.valor('#campanha-nome')];
    // o controle: trocar de campanha, à pergunta da tela (junção 13, passo 5; quinto acréscimo (ai)) escolher descartar, e
    // voltar: o que não foi guardado se descarta
    await X.pg.click(`[data-campanha="${b}"]`); await X.pg.waitForTimeout(150);
    if (await X.pg.locator('#modal-descartar').count()) await X.clicar('#modal-descartar'); else await X.pronto();
    await X.clicar(`[data-campanha="${a}"]`);
    const [nota2, nome2] = [await X.valor('[data-passo="1"] [name="passo-nota"]'), await X.valor('#campanha-nome')];
    const guardada = (await X.m('campanhas')).find((x) => x.id === a);
    const ok = nota0 === `Nota digitada MARCADOR-J12-RAS${k}` && nota1 === `Nota digitada MARCADOR-J12-RAS${k}` && nome1 === `Nome digitado MARCADOR-J12-RAS${k}` && nota2 === 'Nota guardada' && nome2 === `Rascunho A J12 ${k}`
      && guardada.nome === `Rascunho A J12 ${k}` && guardada.passos[0].nota === 'Nota guardada';
    return [ok, `digitado: a nota ${nota0}; depois de tocar na campanha aberta: a nota ${nota1}, o nome ${nome1}; o controle, depois de trocar de campanha e voltar: a nota ${nota2}, o nome ${nome2}; no motor, o nome ${guardada.nome} e a nota ${guardada.passos[0].nota}`];
  };

  // Passo 7 (terceiro acréscimo (ac)): o comando, noutro processo e sobre a mesma pasta de dados, para a rotina de montar
  // a fila de rodar sozinha com o aplicativo aberto (ou não, no controle); nenhum gesto na tela depois disso. Fora do
  // horário nada roda; o comando põe o horário de volta, e só com a rotina ainda ligada a fila ganha itens.
  const MOTOR_BIN = process.env.PROSPECCAO_MOTOR_BIN || path.join(app, '..', 'motor', 'target', 'debug', 'prospeccao');
  const rotinaPorComando = async (desligar) => {
    const k = ++n;
    const dados = pasta();
    const X = await subir(dados, { PROSPECCAO_ROTINAS_SEGUNDOS: '1' });
    try {
      const pessoa = (await ctlM('/pessoas', { nome: `Rui Rotina J12 ${k}`, grau: 1, titulo: 'Cargo Fictício' })).pessoa.id;
      await X.m('contatos.importar', { texto: `https://www.linkedin-de-mentira.test/in/${pessoa}` });
      const c = (await X.m('contatos')).find((x) => x.perfil_url.includes(String(pessoa)));
      await X.m('campo.definir', { campo: 'horario', valor: '11:00 18:00' });
      const camp = (await X.m('campanha.criar', { nome: `Rotina J12 ${k}`, objetivo: 'Conversa fictícia.', passos: [{ tipo: 'mensagem', dias: 0 }] })).id;
      await X.m('campanha.incluir', { id: camp, contatos: [c.id] });
      await X.m('campanha.ligar', { id: camp, ligada: true });
      await X.m('acesso.ligar', { ligado: true });
      await X.m('rotina.sozinha', { nome: 'montar-fila', ligada: true });
      await X.pg.close();
      const cmd = (args) => spawnSync(MOTOR_BIN, ['--dados', dados, ...args], { encoding: 'utf8' });
      const r1 = desligar ? cmd(['rotina', 'sozinha', '--nome', 'montar-fila', '--ligada', 'nao']) : { status: 0 };
      const r2 = cmd(['config', 'definir', '--campo', 'horario', '--valor', '09:00 18:00']);
      await new Promise((ok) => setTimeout(ok, 4000));
      const fila = await X.m('fila');
      const pg = await browser.newPage({ viewport: { width: 1280, height: 800 }, locale: 'pt-BR' });
      await pg.goto(X.base); await pg.waitForFunction(() => document.body.dataset.pronto === 'sim', null, { timeout: 30000 });
      await pg.click('.menu-item[data-area="fila"]').catch(() => null); await pg.waitForFunction(() => document.body.dataset.pronto === 'sim');
      const hoje = ((await pg.locator('[data-hoje-rotina="montar-fila"] .conta-esq').first().textContent().catch(() => '')) || '').trim();
      // ordem prospeccao-desenho-telas-nomes-e-textos@2, passo 4: o cartão do dia diz a rotina na palavra do interruptor
      const chave = hoje === 'Ativado' ? true : (hoje === 'Desativado' ? false : null);
      await pg.close();
      X.pg = { close: async () => null };
      const itens = (fila.itens || []).length;
      const d = `o comando: ${desligar ? `rotina sozinha --ligada nao saída ${r1.status}` : 'sem desligar (controle)'}, horário saída ${r2.status}; itens na fila depois: ${itens}; a chave na tela ${chave === null ? 'não achada' : (chave ? 'ligada' : 'desligada')}`;
      return [r1.status === 0 && r2.status === 0 && (desligar ? itens === 0 && chave === false : itens >= 1 && chave === true), d];
    } finally { await X.fechar(); }
  };

  // ---------- a rodada certa ----------
  {
    const X = await subir(pasta());
    try {
      await tentar('J12-CONVITE-PULADO', async () => { const [ok, d] = await pulado(X); caso('J12-CONVITE-PULADO', ok, `Campanhas › Pessoas: ${d}`); });
      await tentar('J12-PULO-DESFEITO', async () => { const [ok, d] = await desfeito(X); caso('J12-PULO-DESFEITO', ok, `Campanhas › Pessoas e Registro: ${d}`); });
      await tentar('J12-RASCUNHO-DA-CAMPANHA', async () => { const [ok, d] = await rascunho(X); caso('J12-RASCUNHO-DA-CAMPANHA', ok, `Campanhas: ${d}`); });
      await tentar('J12-COMPROMISSO-VAZIO', async () => { const [ok, d] = await compromissoVazio(X); caso('J12-COMPROMISSO-VAZIO', ok, `Regras › Agenda e Campanhas › agenda da campanha: ${d}`); });
    } finally { await X.fechar(); }
  }

  await tentar('J12-ROTINA-SOZINHA-CONTROLE', async () => { const [ok, d] = await rotinaPorComando(false); caso('J12-ROTINA-SOZINHA-CONTROLE', ok, `sem o comando, a rotina monta a fila: ${d}`); });
  await tentar('J12-ROTINA-SOZINHA-POR-COMANDO', async () => { const [ok, d] = await rotinaPorComando(true); caso('J12-ROTINA-SOZINHA-POR-COMANDO', ok, `com o aplicativo aberto: ${d}`); });

  // ---------- defeitos plantados da página ----------
  for (const [id, descricao, pegar] of [
    ['M-T32', 'a linha de quem já era conexão sem dizer que o convite foi pulado (diz aceitou)', async (Z) => !(await pulado(Z))[0]],
    ['M-T36', 'a linha de quem não era conexão sem dizer que o pulo do convite foi desfeito', async (Z) => !(await desfeito(Z))[0]],
    ['M-T33', 'o campo vazio do compromisso não mostra o texto que vai valer', async (Z) => !(await compromissoVazio(Z))[0]],
    ['M-T35', 'tocar na campanha aberta, na lista, descarta o que foi digitado e não guardado', async (Z) => !(await rascunho(Z))[0]],
    ['M-T34', 'o campo da campanha sem compromisso próprio preenchido com o texto que vale, como se a pessoa o tivesse escrito', async (Z) => !(await compromissoVazio(Z))[0]],
  ]) {
    await tentar(`MUTANTE-${id}`, async () => {
      const Z = await subir(pasta(), { PROSPECCAO_MUTANTE_TELA: id });
      let pegou = false;
      try { pegou = await pegar(Z); } finally { await Z.fechar(); }
      caso(`MUTANTE-${id}`, pegou, `defeito plantado (${descricao}): ${pegou ? 'pego' : 'NÃO pego'}`);
    });
  }
}
