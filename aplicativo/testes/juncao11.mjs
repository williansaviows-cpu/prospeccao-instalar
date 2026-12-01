// O bloco da junção 11 do ensaio da tela (ordem prospeccao-juncao-11@1): o que a junção 11 mudou e a tela mostra. Numa
// instalação só dele (pasta de dados temporária), contra o LinkedIn de mentira e com a IA de mentira. Chamado por
// percorrer-telas.mjs, também sozinho (PROSPECCAO_SO_JUNCAO11=1). Cada conferência é um caso `J11-…`; cada defeito
// plantado da página, um `MUTANTE-M-T…`.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export async function blocoJuncao11({ browser, tmp, pTelas, pCtl, procs, caso, portaLivre, esperarPorta, app, aqui }) {
  const ctlM = async (rota, corpo) => (await fetch(`http://127.0.0.1:${pCtl}${rota}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) })).json();
  const ctlG = async (rota) => (await fetch(`http://127.0.0.1:${pCtl}${rota}`)).json();
  const iaSh = path.join(tmp, 'ia-de-mentira-j11.sh'); fs.copyFileSync(path.join(aqui, 'ia-de-mentira.sh'), iaSh);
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
  const pasta = () => path.join(tmp, `dados-j11-${++n}`);

  // ---------- as conferências (cada uma devolve [ok, detalhe]); usadas também para pegar os defeitos plantados ----------
  // Passo 2 (achado A-J10-2; segundo acréscimo (v)): quem recebeu o convite como último passo aparece esperando o aceite,
  // e não como quem fez todos os passos
  const espera = async (X) => {
    const k = ++n;
    const pessoa = (await ctlM('/pessoas', { nome: `Noa Convite J11 ${k}`, grau: 2, titulo: 'Cargo Fictício' })).pessoa.id;
    await X.m('contatos.importar', { texto: `https://www.linkedin-de-mentira.test/in/${pessoa}` });
    const c = (await X.m('contatos')).find((x) => x.perfil_url.includes(String(pessoa)));
    const camp = (await X.m('campanha.criar', { nome: `Só convite J11 ${k}`, objetivo: 'Conversa fictícia.', passos: [{ tipo: 'convite', dias: 0 }] })).id;
    await X.m('campanha.editar', { id: camp, sem_aceite: { escolha: 'sair', dias: 10 } });
    await X.m('campanha.incluir', { id: camp, contatos: [c.id] });
    await X.m('campanha.ligar', { id: camp, ligada: true });
    await X.m('acesso.ligar', { ligado: true });
    await X.m('fila.montar');
    const f = await X.m('fila'); if (f.impressao) await X.m('fila.ok', { impressao: f.impressao });
    await X.m('ensaio.rotina', { nome: 'enviar', vezes: 4, passo_minutos: 10 });
    const membro = (await X.m('campanha.membros', { id: camp })).find((x) => x.contato === c.id) || {};
    await X.ir('campanhas'); await X.clicar(`[data-campanha="${camp}"]`); await X.clicar('[data-aba="pessoas"]');
    const linha = (await X.texto(`[data-membro="${c.id}"] [data-situacao-membro]`)).trim();
    const ok = !!membro.convite_em && membro.esperando_aceite === true && /^Esperando o aceite do convite\s*1 de 1 passos feitos/.test(linha) && !/^1 de 1 passos feitos/.test(linha);
    return [ok, `o motor: estado ${membro.estado}, esperando_aceite ${membro.esperando_aceite}; a linha da pessoa: ${linha}`];
  };

  // Passo 3 (segundo acréscimo (w)): desligar a IA por comando vale para o aplicativo aberto, sem fechar e abrir. A ponte
  // (o aplicativo) aberta com a IA de mentira, que anota cada pedido num arquivo, e as rotinas rodando sozinhas a cada
  // segundo; fora do horário de trabalho, nada roda. O programa de comando, noutro processo e sobre a mesma pasta de
  // dados, desliga a IA (ou não, no controle) e põe o horário de volta; nenhum gesto na tela depois disso. Em seguida as
  // rotinas montam a fila com um passo escrito pela IA: com a IA desligada por comando, nenhum pedido chega a ela, e a
  // tela, reaberta a página, diz que a IA está desligada.
  const MOTOR_BIN = process.env.PROSPECCAO_MOTOR_BIN || path.join(app, '..', 'motor', 'target', 'debug', 'prospeccao');
  const iaDesligada = async (desligar, extraAlvo = {}) => {
    const k = ++n;
    const log = path.join(tmp, `ia-pedidos-j11-${k}.txt`); fs.writeFileSync(log, '');
    const sh = path.join(tmp, `ia-contadora-j11-${k}.sh`);
    fs.writeFileSync(sh, `#!/bin/sh\necho pedido >> '${log}'\nexec /bin/sh '${iaSh}'\n`);
    const iaK = JSON.stringify({ comando: ['/bin/sh', sh], forma: 'texto', entrada: 'stdin', tempo_limite: 30 });
    const dados = pasta();
    const X = await subir(dados, { PROSPECCAO_IA_ENSAIO: iaK, PROSPECCAO_ROTINAS_SEGUNDOS: '1', ...extraAlvo });
    try {
      const pessoa = (await ctlM('/pessoas', { nome: `Bia Escrita J11 ${k}`, grau: 1, titulo: 'Cargo Fictício' })).pessoa.id;
      await X.m('contatos.importar', { texto: `https://www.linkedin-de-mentira.test/in/${pessoa}` });
      const c = (await X.m('contatos')).find((x) => x.perfil_url.includes(String(pessoa)));
      await X.m('campo.definir', { campo: 'horario', valor: '11:00 18:00' });
      const camp = (await X.m('campanha.criar', { nome: `Escrita pela IA J11 ${k}`, objetivo: 'Conversa fictícia.', passos: [{ tipo: 'mensagem', dias: 0 }] })).id;
      await X.m('campanha.incluir', { id: camp, contatos: [c.id] });
      await X.m('campanha.ligar', { id: camp, ligada: true });
      await X.m('acesso.ligar', { ligado: true });
      await X.m('rotina.sozinha', { nome: 'montar-fila', ligada: true });
      const ligadaAntes = (await X.m('estado')).chaves?.ia?.ligada;
      await X.pg.close();
      const pedidosAntes = fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).length;
      const cmd = (args) => spawnSync(MOTOR_BIN, ['--dados', dados, ...args], { encoding: 'utf8' });
      const r1 = desligar ? cmd(['ia', 'desligar']) : { status: 0 };
      const r2 = cmd(['config', 'definir', '--campo', 'horario', '--valor', '09:00 18:00']);
      await new Promise((ok) => setTimeout(ok, 4000));
      const pedidos = fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).length - pedidosAntes;
      const fila = await X.m('fila');
      const pg = await browser.newPage({ viewport: { width: 1280, height: 800 }, locale: 'pt-BR' });
      await pg.goto(X.base); await pg.waitForFunction(() => document.body.dataset.pronto === 'sim', null, { timeout: 30000 });
      const ligadaDepois = (await X.m('estado')).chaves?.ia?.ligada;
      await pg.close();
      X.pg = { close: async () => null };
      const d = `IA ligada antes ${ligadaAntes}; o comando: ${desligar ? `ia desligar saída ${r1.status}` : 'sem desligar (controle)'}, horário saída ${r2.status}; pedidos à IA depois: ${pedidos}; itens na fila ${(fila.itens || []).length}; a tela diz a IA ${ligadaDepois ? 'ligada' : 'desligada'}`;
      return [ligadaAntes === true && r1.status === 0 && r2.status === 0 && (desligar ? pedidos === 0 && ligadaDepois === false : pedidos >= 1), d];
    } finally { await X.fechar(); }
  };

  // ---------- passo 5: os casos novos da versão 12 que a tela alcança ----------
  const pessoaNova = async (nome) => (await ctlM('/pessoas', { nome, grau: 1, titulo: 'Cargo Fictício' })).pessoa.id;
  const urlDe = (id) => `https://www.linkedin-de-mentira.test/in/${id}`;
  const contatoDe = async (X, id) => (await X.m('contatos')).find((x) => x.perfil_url.includes(String(id)));
  // C19-21: editar o contato é tudo ou nada; depois da recusa, as caixas ficam com o digitado; a correção vale sem redigitar
  const c19_21 = async (X) => {
    const k = ++n; const id = await pessoaNova(`Davi Teste J11 ${k}`);
    await X.m('contatos.importar', { texto: urlDe(id) });
    const c = await contatoDe(X, id);
    await X.m('contato.editar', { id: c.id, nome: 'Davi Teste', cargo: 'Analista', empresa: 'Empresa Modelo Ltda.', email: '' });
    await X.ir('contatos'); await X.clicar(`[data-editar-contato="${c.id}"]`);
    await X.pg.fill(`#contato-nome-${c.id}`, 'Davi Teste MARCADOR-1921-N'); await X.pg.fill(`#contato-cargo-${c.id}`, 'Gerente MARCADOR-1921-C'); await X.pg.fill(`#contato-email-${c.id}`, 'davi-sem-arroba');
    await X.clicar(`#guardar-contato-${c.id}`);
    const r1 = await X.recado();
    const junto = await X.pg.evaluate((cid) => { const r = document.getElementById('recado'); const f = document.querySelector(`[data-editando-contato="${cid}"]`); return !!(r && f && (f.contains(r) || f.nextElementSibling === r || f.parentElement.contains(r))); }, c.id);
    const caixas = [await X.valor(`#contato-nome-${c.id}`), await X.valor(`#contato-cargo-${c.id}`), await X.valor(`#contato-email-${c.id}`)];
    const g1 = await contatoDe(X, id);
    await X.pg.fill(`#contato-email-${c.id}`, 'davi@exemplo-ficticio.test');
    await X.clicar(`#guardar-contato-${c.id}`);
    const r2 = await X.recado(); const g2 = await contatoDe(X, id);
    const ok = /^Não deu certo/.test(r1) && !/[a-z]+_[a-z]+/.test(r1) && junto && caixas[0] === 'Davi Teste MARCADOR-1921-N' && caixas[1] === 'Gerente MARCADOR-1921-C' && caixas[2] === 'davi-sem-arroba'
      && g1.nome === 'Davi Teste' && g1.cargo === 'Analista' && !g1.email && /guardado/.test(r2) && g2.nome === 'Davi Teste MARCADOR-1921-N' && g2.cargo === 'Gerente MARCADOR-1921-C' && g2.email === 'davi@exemplo-ficticio.test';
    return [ok, `recusa ${r1} (${junto ? 'junto da edição' : 'LONGE da edição'}); caixas depois: ${caixas.map((x) => `${x}`).join(', ')}; guardado depois da recusa: ${g1.nome}, ${g1.cargo}, ${g1.email || ''}; depois da correção do e-mail só: ${r2}, ${g2.nome}, ${g2.cargo}, ${g2.email}`];
  };
  // C19-22: quatro linhas coladas; a que não é endereço fica de lado inteira, como um item só; C26-20 em seguida: o recado
  // de cada gesto some quando o seguinte é feito
  const c19_22_e_c26_20 = async (X) => {
    const k = ++n;
    const [ana, bruno, davi, gabriel] = [await pessoaNova(`Ana Fictícia J11 ${k}`), await pessoaNova(`Bruno Exemplo J11 ${k}`), await pessoaNova(`Davi Teste J11c ${k}`), await pessoaNova(`Gabriel Solto J11 ${k}`)];
    await X.m('contatos.importar', { texto: urlDe(ana) });
    const linha = 'elisa amostra, gerente comercial na Empresa Modelo';
    await X.ir('contatos');
    await X.pg.fill('#colar-contatos', [urlDe(bruno), linha, urlDe(ana), urlDe(davi)].join('\n'));
    await X.clicar('#importar');
    const r = await X.recado(); const lado = (await X.texto('[data-de-lado]')).trim();
    const itens = (lado.match(/Linha \d+:/g) || []).length;
    const ok22 = /2 pessoas entraram/.test(r) && /1 já existia/.test(r) && /1 linha ficou de lado/.test(r) && itens === 1 && lado.includes(`Linha 2: ${linha}`);
    // C26-20: guardar o cargo de Bruno; depois colar só Gabriel
    const b = await contatoDe(X, bruno);
    await X.clicar(`[data-editar-contato="${b.id}"]`);
    await X.pg.fill(`#contato-cargo-${b.id}`, 'Gerente MARCADOR-2620');
    await X.clicar(`#guardar-contato-${b.id}`);
    const depoisCargo = await X.texto('#recado');
    await X.pg.fill('#colar-contatos', urlDe(gabriel));
    await X.clicar('#importar');
    const depoisColar = await X.texto('#recado'); const nRecados = await X.pg.locator('#recado').count();
    const ok20 = !/entraram|ficou de lado/.test(depoisCargo) && /guardado/.test(depoisCargo) && nRecados === 1 && /1 pessoa entrou/.test(depoisColar) && !/2 pessoas|1 já existia|ficou de lado/.test(depoisColar);
    return [[ok22, `C19-22: recado ${r}; de lado: ${lado} (${itens} item)`], [ok20, `C26-20: depois de guardar o cargo de Bruno, o recado à vista ${depoisCargo}; depois de colar Gabriel, ${nRecados} recado(s): ${depoisColar}`]];
  };
  // C26-19: depois de cada recusa (a campanha e Regras), as caixas continuam com o digitado; a correção vale com a nota não
  // redigitada
  const c26_19 = async (X) => {
    const k = ++n;
    const camp = (await X.m('campanha.criar', { nome: `B J11 ${k}`, objetivo: 'Conversa fictícia.', passos: [{ tipo: 'convite', dias: 0, nota: 'Nota MARCADOR-2611-ANTES' }, { tipo: 'acompanhamento', dias: 3, texto: 'Fico à disposição.' }] })).id;
    await X.m('campo.definir', { campo: 'erro-maximo', valor: '10' });
    await X.ir('campanhas'); await X.clicar(`[data-campanha="${camp}"]`); await X.clicar('[data-aba="campanha"]');
    await X.pg.fill('[data-passo="1"] [name="passo-nota"]', 'Nota MARCADOR-2619'); await X.pg.fill('[data-passo="2"] [name="passo-dias"]', '-2');
    await X.clicar('#guardar-campanha');
    const rc = await X.recado(); const nota = await X.valor('[data-passo="1"] [name="passo-nota"]'); const dias = await X.valor('[data-passo="2"] [name="passo-dias"]');
    // junção 14, passo 1: em B corrige só a espera, sem redigitar a nota, antes de ir a Regras. Desde a junção 13 (quinto
    // acréscimo (ai)), sair da campanha com o digitado não guardado pergunta antes; a nota e a espera recusada são
    // digitado não guardado, e nenhuma das três escolhas deixa a pessoa sair levando o digitado (descartar perde a nota),
    // então a correção de B vem antes de Regras. O caso não muda: cada recusa, as caixas e a correção sem redigitar
    const notaVolta = await X.valor('[data-passo="1"] [name="passo-nota"]');
    await X.pg.fill('[data-passo="2"] [name="passo-dias"]', '2'); await X.clicar('#guardar-campanha');
    const rc2 = await X.recado();
    await X.secao('seguranca');
    await X.pg.fill('[data-item="erro-maximo"] [name="erro-maximo"]', '140'); await X.clicar('[data-guardar="erro-maximo"]');
    const rr = await X.recado(); const erro = await X.valor('[data-item="erro-maximo"] [name="erro-maximo"]');
    await X.pg.fill('[data-item="erro-maximo"] [name="erro-maximo"]', '14'); await X.clicar('[data-guardar="erro-maximo"]');
    const guardada = (await X.m('campanhas')).find((x) => x.id === camp);
    await X.pg.reload(); await X.pronto(); await X.secao('seguranca');
    const erroReaberto = await X.valor('[data-item="erro-maximo"] [name="erro-maximo"]');
    const ok = /^Não deu certo/.test(rc) && nota === 'Nota MARCADOR-2619' && dias === '-2' && /^Não deu certo/.test(rr) && erro === '140'
      && guardada.passos[0].nota === 'Nota MARCADOR-2619' && guardada.passos[1].dias === 2 && String(erroReaberto) === '14';
    return [ok, `campanha: recusa ${rc}, caixas ${nota} e ${dias}; Regras: recusa ${rr}, caixa ${erro}; antes de corrigir a espera, a nota ${notaVolta}; depois de corrigir só a espera: ${rc2}, guardada a nota ${guardada.passos[0].nota} e a espera ${guardada.passos[1].dias}; o número de erro reaberto ${erroReaberto}`];
  };
  // C28-03: com o baixar do navegador bloqueado, a exportação grava o arquivo e a tela diz o caminho inteiro dele
  const c28_03 = async (X) => {
    const ctx = await browser.newContext({ acceptDownloads: false, viewport: { width: 1280, height: 800 }, locale: 'pt-BR' });
    let baixou = 0;
    try {
      const pg = await ctx.newPage(); pg.on('download', () => { baixou += 1; });
      await pg.goto(X.base); await pg.waitForFunction(() => document.body.dataset.pronto === 'sim', null, { timeout: 30000 });
      const saida = path.join(tmp, `exportar-j11-${++n}`); fs.mkdirSync(saida, { recursive: true });
      await pg.click('.menu-item[data-area="registro"]'); await pg.waitForTimeout(60); await pg.waitForFunction(() => document.body.dataset.pronto === 'sim');
      await pg.fill('#pasta-exportar', saida); await pg.click('#exportar'); await pg.waitForTimeout(60); await pg.waitForFunction(() => document.body.dataset.pronto === 'sim');
      const r = ((await pg.locator('#recado').first().textContent().catch(() => '')) || '').trim();
      const m = /^Planilha gravada em (\/.+\.csv)$/.exec(r);
      const arq = m ? m[1] : null;
      const lido = arq && fs.existsSync(arq) ? fs.readFileSync(arq, 'utf8') : null;
      const csv = await X.m('exportar');
      return [!!arq && path.isAbsolute(arq) && path.dirname(arq) === saida && lido === csv && baixou === 0, `baixar bloqueado; o navegador baixou ${baixou}; a tela: ${r.replace(tmp, '<pasta temporária>')}; o arquivo ${lido === null ? 'NÃO está no caminho dito' : `está no caminho dito, ${lido === csv ? 'igual' : 'DIFERENTE'} à planilha do motor (${lido.length} letras)`}`];
    } finally { await ctx.close(); }
  };
  // C20-20: junto do convite, da mensagem e do acompanhamento (campanha sem passo de visitar), e no guia de uso (a Ajuda),
  // a frase de que convidar ou escrever abre o perfil e de que a pessoa pode ver a visita
  const c20_20 = async (X) => {
    const camp = (await X.m('campanha.criar', { nome: `Sem visita J11 ${++n}`, objetivo: 'Conversa fictícia.', passos: [{ tipo: 'convite', dias: 0 }, { tipo: 'mensagem', dias: 1, texto: 'Olá {nome}.' }, { tipo: 'acompanhamento', dias: 3, texto: 'Fico à disposição.' }] })).id;
    await X.ir('campanhas'); await X.clicar(`[data-campanha="${camp}"]`); await X.clicar('[data-aba="campanha"]');
    const naCampanha = await Promise.all(['convite', 'mensagem', 'acompanhamento'].map((t) => X.texto(`[data-abre-perfil="${t}"]`)));
    await X.ir('ajuda');
    const naAjuda = await Promise.all(['convite', 'mensagem', 'acompanhamento'].map((t) => X.texto(`[data-abre-perfil-ajuda="${t}"]`)));
    const diz = (t) => /abre o perfil da pessoa/.test(t) && /pode ver a sua visita/.test(t);
    return [[...naCampanha, ...naAjuda].every(diz), `na campanha: ${naCampanha.map((t, i) => `${['convite', 'mensagem', 'acompanhamento'][i]} ${diz(t) ? 'diz' : 'NÃO diz'}`).join(', ')}; na Ajuda: ${naAjuda.map((t, i) => `${['convite', 'mensagem', 'acompanhamento'][i]} ${diz(t) ? 'diz' : 'NÃO diz'}`).join(', ')}`];
  };
  // C63-06 (em parte: sem as duas máquinas limpas): a primeira abertura e o guia de instalação dizem que o LinkedIn da
  // pessoa precisa estar em português
  const c63_06 = async (X) => {
    const naAbertura = await X.texto('#idioma-do-linkedin');
    const guia = fs.readFileSync(path.join(app, '..', 'instalar', 'INSTALAR.md'), 'utf8');
    const noGuia = /LinkedIn da pessoa em português/.test(guia);
    return [/precisa estar em português/.test(naAbertura) && noGuia, `primeira abertura: ${naAbertura}; o guia de instalação ${noGuia ? 'diz' : 'NÃO diz'} que o LinkedIn da pessoa precisa estar em português (as duas máquinas limpas, Mac e Windows, não estão aqui)`];
  };

  // C20-19 (a parte da tela): a escolha do convite sumido de cada campanha, que começa na de Regras («tratar como quem não
  // aceitou»), muda na tela da campanha e fica guardada
  const c20_19 = async (X) => {
    const camp = (await X.m('campanha.criar', { nome: `R2 J11 ${++n}`, objetivo: 'Conversa fictícia.', passos: [{ tipo: 'convite', dias: 0 }, { tipo: 'mensagem', dias: 1, texto: 'Olá.' }] })).id;
    const regras = (await X.m('sumido')).opcao;
    await X.ir('campanhas'); await X.clicar(`[data-campanha="${camp}"]`); await X.clicar('[data-aba="campanha"]');
    const antes = await X.valor('#convite-sumido-campanha');
    const opcoes = await X.pg.locator('#convite-sumido-campanha option').count();
    if (!opcoes) return [false, `Regras começa em ${regras}; a campanha NÃO tem a escolha do convite sumido`];
    await X.pg.selectOption('#convite-sumido-campanha', 'esperar-o-prazo');
    await X.clicar('#guardar-campanha');
    const r = await X.recado();
    const guardada = (await X.m('campanhas')).find((x) => x.id === camp);
    return [regras === 'como-quem-nao-aceitou' && antes === '' && opcoes === 4 && /guardada/.test(r) && guardada.convite_sumido === 'esperar-o-prazo',
      `Regras começa em ${regras}; a campanha começa em ${antes || 'como em Regras'}, ${opcoes} opções; depois de escolher e guardar: ${r}, guardada ${guardada.convite_sumido}`];
  };

  // Passo 7 (segundo acréscimo (y)): o que o comando grava, a tela mostra (o programa de comando, noutro processo, sobre a
  // pasta de dados da ponte aberta; depois a página recarregada)
  const comandoATelaLe = async (X) => {
    const cmd = (args) => spawnSync(MOTOR_BIN, ['--dados', X.pasta, ...args], { encoding: 'utf8' });
    const camp = (await X.m('campanha.criar', { nome: `Por comando J11 ${++n}`, objetivo: 'Antes.', passos: [{ tipo: 'visitar', dias: 0 }] })).id;
    const nome = (await X.m('campanhas')).find((x) => x.id === camp).nome;
    const r = [cmd(['sobre', 'definir', '--texto', 'Apresentação gravada por comando MARCADOR-J11-SOBRE.']),
      cmd(['campanhas', 'editar', '--campanha', nome, '--campo', 'objetivo', '--valor', 'Objetivo gravado por comando MARCADOR-J11-OBJ.']),
      cmd(['agenda', 'prazo-guardado', '--horas', '36'])];
    await X.pg.reload(); await X.pronto();
    await X.secao('sobre'); const sobre = await X.valor('#sobre-voce');
    await X.secao('agenda'); const prazo = await X.valor('#prazo-guardado');
    await X.ir('campanhas'); await X.clicar(`[data-campanha="${camp}"]`); await X.clicar('[data-aba="campanha"]');
    const obj = await X.valor('#briefing-objetivo');
    const ok = r.every((x) => x.status === 0) && /MARCADOR-J11-SOBRE/.test(sobre) && /MARCADOR-J11-OBJ/.test(obj) && String(prazo) === '36';
    return [ok, `comandos: saídas ${r.map((x) => x.status).join(', ')}; a tela mostra: Sobre você ${sobre}, o objetivo ${obj}, o prazo do horário guardado ${prazo}`];
  };

  // C24-17 (a parte da tela): o lugar do compromisso da instalação em Regras › Agenda, guardado e lido de volta
  const c24_17 = async (X) => {
    await X.secao('agenda');
    if (!(await X.pg.locator('#compromisso-geral-titulo').count())) return [false, 'Regras › Agenda sem o lugar do compromisso da instalação'];
    await X.pg.fill('#compromisso-geral-titulo', 'Conversa MARCADOR-2417-I'); await X.pg.fill('#compromisso-geral-texto', 'Pauta MARCADOR-2417-IX');
    await X.clicar('#guardar-compromisso-geral');
    const r = await X.recado();
    await X.pg.reload(); await X.pronto(); await X.secao('agenda');
    const [t, x] = [await X.valor('#compromisso-geral-titulo'), await X.valor('#compromisso-geral-texto')];
    const regra = await X.pg.locator('#guardar-regra').count();
    return [/guardado/.test(r) && t === 'Conversa MARCADOR-2417-I' && x === 'Pauta MARCADOR-2417-IX' && regra === 1, `recado ${r}; reaberto: título ${t}, texto ${x}; a regra dos horários da instalação ${regra ? 'ao lado' : 'AUSENTE'}`];
  };

  // ---------- a rodada certa ----------
  await tentar('C63-06', async () => {
    const A = await subir(pasta(), { PROSPECCAO_PRIMEIRA_ABERTURA: '1' });
    try { const [ok, d] = await c63_06(A); caso('C63-06', ok, `em parte: ${d}`); } finally { await A.fechar(); }
  });
  {
    const Y = await subir(pasta());
    try {
      await tentar('C19-21', async () => { const [ok, d] = await c19_21(Y); caso('C19-21', ok, `Contatos › Editar: ${d}`); });
      await tentar('C19-22', async () => { const [[ok22, d22], [ok20, d20]] = await c19_22_e_c26_20(Y); caso('C19-22', ok22, `Contatos › Importar: ${d22}`); caso('C26-20', ok20, `Contatos: ${d20}`); });
      await tentar('C26-19', async () => { const [ok, d] = await c26_19(Y); caso('C26-19', ok, d); });
      await tentar('C28-03', async () => { const [ok, d] = await c28_03(Y); caso('C28-03', ok, `Registro › Exportar a planilha: ${d}`); });
      await tentar('C20-20', async () => { const [ok, d] = await c20_20(Y); caso('C20-20', ok, d); });
      await tentar('C20-19', async () => { const [ok, d] = await c20_19(Y); caso('C20-19', ok, `Campanhas › Campanha e briefing: ${d}`); });
      await tentar('C24-17', async () => { const [ok, d] = await c24_17(Y); caso('C24-17', ok, `Regras › Agenda: ${d}`); });
      await tentar('J11-COMANDO-A-TELA-LE', async () => { const [ok, d] = await comandoATelaLe(Y); caso('J11-COMANDO-A-TELA-LE', ok, d); });
    } finally { await Y.fechar(); }
  }
  await tentar('J11-IA-DESLIGADA-CONTROLE', async () => { const [ok, d] = await iaDesligada(false); caso('J11-IA-DESLIGADA-CONTROLE', ok, `sem o desligar, as rotinas pedem à IA: ${d}`); });
  await tentar('J11-IA-DESLIGADA-NO-APLICATIVO-ABERTO', async () => { const [ok, d] = await iaDesligada(true); caso('J11-IA-DESLIGADA-NO-APLICATIVO-ABERTO', ok, `com o ia desligar por comando: ${d}`); });
  const X = await subir(pasta());
  try {
    await tentar('J11-ESPERA-ACEITE', async () => { const [ok, d] = await espera(X); caso('J11-ESPERA-ACEITE', ok, `Campanhas › Pessoas: ${d}`); });
  } finally { await X.fechar(); }

  // ---------- defeitos plantados da página ----------
  for (const [id, descricao, pegar] of [
    ['M-T28', 'quem espera o aceite com o convite como último passo aparece com todos os passos feitos', async (Z) => !(await espera(Z))[0]],
    ['M-T29', 'o acompanhamento e a Ajuda sem a frase de que escrever abre o perfil', async (Z) => !(await c20_20(Z))[0]],
    ['M-T30', 'a campanha sem a escolha do convite sumido', async (Z) => !(await c20_19(Z))[0]],
    ['M-T31', 'Regras › Agenda sem o lugar do compromisso da instalação', async (Z) => !(await c24_17(Z))[0]],
  ]) {
    await tentar(`MUTANTE-${id}`, async () => {
      const Z = await subir(pasta(), { PROSPECCAO_MUTANTE_TELA: id });
      let pegou = false;
      try { pegou = await pegar(Z); } finally { await Z.fechar(); }
      caso(`MUTANTE-${id}`, pegou, `defeito plantado (${descricao}): ${pegou ? 'pego' : 'NÃO pego'}`);
    });
  }
}
