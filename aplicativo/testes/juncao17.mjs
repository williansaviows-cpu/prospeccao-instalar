// O bloco da junção 17 do ensaio da tela (ordem prospeccao-juncao-17@1): o que a junção 17 mudou e a tela mostra, na
// autorização da agenda pelo navegador. Numa instalação só dele (pasta de dados temporária), com a agenda de mentira
// no papel da página de autorização do Google e da Microsoft. Chamado por percorrer-telas.mjs, também sozinho
// (PROSPECCAO_SO_JUNCAO17=1; PROSPECCAO_J17_SO=ENDERECO,PERMISSAO,MUTANTES escolhe as partes). Cada conferência é um
// caso `J17-…`; cada defeito plantado da página, um `MUTANTE-M-T…`.
import path from 'node:path';
import fs from 'node:fs';
import { spawn, execFileSync } from 'node:child_process';

export async function blocoJuncao17({ browser, tmp, pTelas, pCtl, procs, caso, portaLivre, esperarPorta, app, casa }) {
  const partes = (process.env.PROSPECCAO_J17_SO || 'ENDERECO,PERMISSAO,MUTANTES,V19').split(',');
  const agM = spawn('python3', ['-u', path.join(casa, 'agenda-de-mentira', 'servidor.py'), '--porta-agendas', '0', '--porta-controle', '0'], { stdio: ['ignore', 'pipe', 'ignore'] });
  procs.push(agM);
  const ag = await new Promise((ok, falha) => { let b = ''; agM.stdout.on('data', (d) => { b += d; const i = b.indexOf('\n'); if (i >= 0) ok(JSON.parse(b.slice(0, i))); }); setTimeout(() => falha(new Error('a agenda de mentira não subiu')), 15000); });
  const agCtl = async (rota, corpo) => (await fetch(`${ag.controle}${rota}`, corpo ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) } : {})).json();
  // valores fictícios: o marcador do segredo não pode aparecer no endereço que a tela mostra
  const ID_G = 'identificador-ficticio-MARCADOR-J17-ID'; const SEG_G = 'segredo-ficticio-MARCADOR-J17-S';
  const ID_M = 'identificador-ficticio-MARCADOR-J17-MS'; const SEG_M = 'segredo-ficticio-MARCADOR-J17-MSS';
  await agCtl('/agenda', { id: 'gj17', fornecedor: 'google', cliente_id: ID_G, cliente_segredo: SEG_G, eventos: [] });
  await agCtl('/agenda', { id: 'mj17', fornecedor: 'microsoft', cliente_id: ID_M, cliente_segredo: SEG_M, eventos: [] });
  await agCtl('/autorizacao', { decisao: null, troca: null, prefixo: 'MARCADOR-J17-' });
  let n = 0;
  const subir = async (extra = {}) => {
    const p = await portaLivre();
    const pr = spawn(path.join(process.env.PROSPECCAO_ALVO || path.join(app, 'target'), 'debug', 'ponte-de-ensaio'), [String(p)], {
      env: { ...process.env, PROSPECCAO_DADOS: path.join(tmp, `dados-j17-${++n}`), PROSPECCAO_MENTIRA_TELAS: `http://127.0.0.1:${pTelas}`, PROSPECCAO_MENTIRA_CONTROLE: `http://127.0.0.1:${pCtl}`, ...extra },
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    procs.push(pr);
    await esperarPorta(p);
    const base = `http://127.0.0.1:${p}`;
    const m = async (nome, args = {}) => { const r = await (await fetch(`${base}/pedido`, { method: 'POST', body: JSON.stringify({ nome, args }) })).json(); if (!r.ok) throw new Error(`${nome}: ${r.erro}`); return r.dado; };
    await m('ensaio.relogio', {});
    for (const op of ['google', 'microsoft']) await m('ensaio.autorizacao_base', { opcao: op, base: ag.agendas }).catch(() => null);
    const pg = await browser.newPage({ viewport: { width: 1280, height: 800 }, locale: 'pt-BR' });
    pg.setDefaultTimeout(6000);
    pg.on('dialog', (d) => d.dismiss().catch(() => null));
    const pronto = async () => { await pg.waitForTimeout(60); await pg.waitForFunction(() => document.body.dataset.pronto === 'sim', null, { timeout: 30000 }); };
    const clicar = async (sel) => { await pg.click(sel); await pronto(); };
    const ir = async (area) => clicar(`.menu-item[data-area="${area}"]`);
    const texto = async (sel) => (await pg.locator(sel).first().textContent({ timeout: 2000 }).catch(() => '')) || '';
    await pg.goto(base); await pronto();
    // a área de transferência do ensaio: o que a tela copia fica em window.__copiado (os dois motores de navegador)
    await pg.evaluate(() => { Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (t) => { window.__copiado = t; } } }); });
    const fechar = async () => { await pg.close().catch(() => null); pr.kill('SIGTERM'); await new Promise((ok) => pr.once('exit', ok)); };
    return { m, pg, pronto, clicar, ir, texto, fechar };
  };
  const tentar = async (id, fazer) => { try { await fazer(); } catch (e) { caso(id, false, `o passo pela tela não deu certo: ${String(e.message || e).split('\n')[0].slice(0, 220)}`); } };
  // começa a autorização pelos controles e devolve a aba que abriu, o endereço dela e o que a tela mostra
  const comecar = async (X, opcao, id, segredo) => {
    await X.ir('regras'); await X.clicar('[data-secao="agenda"]');
    await X.pg.selectOption('#agenda-forma', 'api'); await X.pronto();
    await X.pg.selectOption('#agenda-opcao', opcao); await X.pronto();
    await X.pg.fill('[data-autorizar="identificador"]', id);
    await X.pg.fill('[data-autorizar="segredo"]', segredo);
    const aba = X.pg.waitForEvent('popup', { timeout: 8000 });
    await X.clicar('#autorizar-agenda');
    const pop = await aba;
    await pop.waitForURL(/oauth2/, { timeout: 8000 }).catch(() => null);
    const aberto = pop.url();
    const mostrado = await X.pg.locator('#autorizacao-endereco').first().inputValue({ timeout: 2000 }).catch(() => null);
    return { pop, aberto, mostrado };
  };
  // o endereço não traz segredo: nem o segredo do aplicativo, nem o verificador da prova de posse, nem código; e só
  // os nomes que a página de autorização pede
  const PERMITIDOS = ['client_id', 'response_type', 'redirect_uri', 'scope', 'state', 'code_challenge', 'code_challenge_method', 'access_type', 'prompt', 'response_mode'];
  const semSegredo = (u, id, segredo) => {
    try {
      const x = new URL(u); const nomes = [...x.searchParams.keys()];
      const fora = nomes.filter((k) => !PERMITIDOS.includes(k));
      const ok = !u.includes(segredo) && !/client_secret|code_verifier|[?&]code=|refresh_token|access_token/.test(u) && fora.length === 0 && x.searchParams.get('client_id') === id;
      return [ok, `nomes no endereço: ${nomes.join(', ')}${fora.length ? `; FORA da lista: ${fora.join(', ')}` : ''}; o segredo ${u.includes(segredo) ? 'ESTÁ nele' : 'não está'}`];
    } catch { return [false, 'endereço ilegível']; }
  };

  // ---------- passo 2 (décimo acréscimo (av)): o endereço da página de autorização, com «Copiar o endereço» ----------
  if (partes.includes('ENDERECO')) {
    const medirEndereco = async (X, opcao, id, segredo, fim) => {
      const a = await comecar(X, opcao, id, segredo);
      await X.pg.click('#copiar-endereco', { timeout: 2000 }).catch(() => null); await X.pg.waitForTimeout(150);
      const copiado = await X.pg.evaluate(() => window.__copiado || null);
      const avisoCopia = await X.texto('#endereco-copiado');
      // ordem prospeccao-desenho-cortes-e-funcao@1, passo 1: nada junto do campo; a explicação vale se a parte da Ajuda que o
      // item Ajuda da barra abre desta tela a traz (o mesmo contexto que o item leva, lido sem sair da tela)
      const ctx = await X.pg.evaluate(() => window.ajudaDaTela());
      const explicacao = ctx.chaves.includes('agenda-autorizar-endereco') ? (ctx.textos['agenda-autorizar-endereco'] || '') : '';
      const [limpo, det] = a.mostrado ? semSegredo(a.mostrado, id, segredo) : [false, 'nenhum endereço na tela'];
      if (fim === 'cancelar') await X.clicar('#cancelar-autorizacao');
      else { await a.pop.click('button[value="aceitar"]'); await X.pg.waitForFunction(() => { const r = document.getElementById('recado'); return r && /Agenda ligada/.test(r.textContent); }, null, { timeout: 15000 }); await X.pronto(); }
      const depois = await X.pg.locator('#autorizacao-endereco').count();
      const naPagina = a.mostrado ? (await X.pg.content()).includes(a.mostrado.slice(0, 60)) : false;
      await a.pop.close().catch(() => null);
      const ok = !!a.mostrado && a.mostrado === a.aberto && copiado === a.mostrado && limpo && /Copiar o endereço/.test(explicacao) && /não leva o segredo/.test(explicacao) && avisoCopia.length > 0 && depois === 0 && !naPagina;
      return [ok, `${opcao}: enquanto espera, a tela mostra ${a.mostrado ? `o endereço (${a.mostrado === a.aberto ? 'o mesmo da aba que abriu' : 'OUTRO que o da aba'})` : 'NENHUM endereço'}; Copiar o endereço copiou ${copiado === null ? 'NADA' : copiado === a.mostrado ? 'o endereço mostrado' : 'OUTRO texto'} (${avisoCopia}); ${det}; a explicação ${explicacao ? `${explicacao.slice(0, 70)}…` : 'NÃO aparece'}; depois de ${fim === 'cancelar' ? 'Cancelar' : 'autorizar'}, o endereço na tela: ${depois + (naPagina ? 1 : 0)}`];
    };
    await tentar('J17-ENDERECO-A-COPIAR-google', async () => {
      const X = await subir();
      try { const [ok, d] = await medirEndereco(X, 'google', ID_G, SEG_G, 'cancelar'); caso('J17-ENDERECO-A-COPIAR-google', ok, `Regras › Agenda › pela API: ${d}`); } finally { await X.fechar(); }
    });
    await tentar('J17-ENDERECO-A-COPIAR-microsoft', async () => {
      const X = await subir();
      try { const [ok, d] = await medirEndereco(X, 'microsoft', ID_M, SEG_M, 'aceitar'); caso('J17-ENDERECO-A-COPIAR-microsoft', ok, `Regras › Agenda › pela API: ${d}`); } finally { await X.fechar(); }
    });
    if (partes.includes('MUTANTES')) {
      for (const [id, descricao] of [['M-T7', 'o endereço que a tela mostra leva o segredo do aplicativo'], ['M-T47', 'a tela não mostra o endereço enquanto espera a autorização'], ['M-T48', 'o endereço continua na tela depois que a autorização termina']]) {
        await tentar(`MUTANTE-${id}`, async () => {
          const Z = await subir({ PROSPECCAO_MUTANTE_TELA: id });
          let pegou = false;
          try { pegou = !(await medirEndereco(Z, 'google', ID_G, SEG_G, 'cancelar'))[0]; } finally { await Z.fechar(); }
          caso(`MUTANTE-${id}`, pegou, `defeito plantado (${descricao}): ${pegou ? 'pego' : 'NÃO pego'}`);
        });
      }
    }
  }
  // ---------- passo 3 (décimo acréscimo (aw)): a autorização do Google sem uma das duas permissões ----------
  if (partes.includes('PERMISSAO')) {
    const FB = 'https://www.googleapis.com/auth/calendar.freebusy';
    await tentar('J17-PERMISSAO-PARCIAL', async () => {
      const X = await subir();
      try {
        // a página de mentira mostra uma caixa por permissão; aqui, só a dos horários livres vem marcada
        await agCtl('/autorizacao', { decisao: null, marcadas: [FB] });
        const antes = (await X.m('agenda')).agendas.length;
        const a = await comecar(X, 'google', ID_G, SEG_G);
        const caixas = await a.pop.locator('input[name="permissao"]').evaluateAll((els) => els.map((e) => `${e.value.split('/').pop()}=${e.checked ? 'marcada' : 'desmarcada'}`));
        await a.pop.click('button[value="aceitar"]');
        await X.pg.waitForFunction(() => { const x = document.getElementById('autorizacao'); return x && x.dataset.andamento !== 'esperando'; }, null, { timeout: 15000 }); await X.pronto();
        const andamento = await X.pg.locator('#autorizacao').getAttribute('data-andamento');
        const frase = await X.texto('#autorizacao-frase');
        const tentar2 = await X.pg.locator('#tentar-autorizacao').count();
        const depois = (await X.m('agenda')).agendas.length;
        await a.pop.close().catch(() => null);
        // refazer: «Tentar de novo», com as duas marcadas, liga
        await agCtl('/autorizacao', { marcadas: null });
        const aba = X.pg.waitForEvent('popup', { timeout: 8000 });
        await X.clicar('#tentar-autorizacao');
        const pop2 = await aba; await pop2.waitForURL(/oauth2/, { timeout: 8000 }).catch(() => null);
        await pop2.click('button[value="aceitar"]');
        await X.pg.waitForFunction(() => { const r = document.getElementById('recado'); return r && /Agenda ligada/.test(r.textContent); }, null, { timeout: 15000 }).catch(() => null); await X.pronto();
        const recado = await X.texto('#recado');
        const depois2 = (await X.m('agenda')).agendas.length;
        await pop2.close().catch(() => null);
        const ok = andamento === 'permissao-faltando' && /não foi ligada/.test(frase) && /cria o compromisso/.test(frase) && !/horários livres/.test(frase) && /marque as duas/.test(frase) /* ordem prospeccao-desenho-cortes-e-funcao@1, passo 6: a frase do motor não cita o botão; Tentar de novo segue à vista (tentar2) */
          && tentar2 === 1 && depois === antes && /Agenda ligada/.test(recado) && depois2 === antes + 1;
        caso('J17-PERMISSAO-PARCIAL', ok, `Regras › Agenda › pela API, Google: na página, as caixas ${caixas.join(', ')}; Permitir: ${frase} (andamento ${andamento}), Tentar de novo ${tentar2 ? 'à vista' : 'AUSENTE'}, agendas ${antes} → ${depois}; Tentar de novo com as duas marcadas: ${recado.slice(0, 40)}…, agendas ${depois2}`);
      } finally { await agCtl('/autorizacao', { marcadas: null }); await X.fechar(); }
    });
  }
  // ---------- os casos da versão 19 (décimo acréscimo à nota do gerente à D89), pelo identificador ----------
  if (partes.includes('V19')) {
    const registro = async () => ((await agCtl('/registro')).registro || []);
    const leiturasDe = async (id) => (await registro()).filter((x) => x.tipo === 'leitura' && x.agenda === id).length;
    // C55-07 (av): o endereço copiado, aberto num segundo navegador, autoriza e liga a agenda
    const ID7G = 'identificador-ficticio-MARCADOR-5507-ID'; const SEG7G = 'segredo-ficticio-MARCADOR-5507-S';
    const ID7M = 'identificador-ficticio-MARCADOR-5507-MID'; const SEG7M = 'segredo-ficticio-MARCADOR-5507-MS';
    await agCtl('/agenda', { id: 'g5507', fornecedor: 'google', cliente_id: ID7G, cliente_segredo: SEG7G, eventos: [] });
    await agCtl('/agenda', { id: 'm5507', fornecedor: 'microsoft', cliente_id: ID7M, cliente_segredo: SEG7M, eventos: [] });
    for (const [opcao, id, seg, idAg, rotulo, nomeDoCaso] of [['google', ID7G, SEG7G, 'g5507', 'Google', 'C55-07-google'], ['microsoft', ID7M, SEG7M, 'm5507', 'Microsoft', 'C55-07-microsoft']]) {
      await tentar(nomeDoCaso, async () => {
        const X = await subir();
        const segundo = await browser.newContext({ locale: 'pt-BR' });
        try {
          await agCtl('/autorizacao', { decisao: null, marcadas: null, prefixo: `MARCADOR-5507-${opcao}-` });
          const antes = (await X.m('agenda')).agendas.length;
          const a = await comecar(X, opcao, id, seg);
          await a.pop.close().catch(() => null); // não autoriza na página que o aplicativo abriu
          await X.pg.click('#copiar-endereco'); await X.pg.waitForTimeout(150);
          const copiado = await X.pg.evaluate(() => window.__copiado || null);
          const botao = await X.pg.locator('#copiar-endereco').count();
          const pg2 = await segundo.newPage();
          await pg2.goto(copiado || 'about:blank');
          const recebido = pg2.url();
          await pg2.click('button[value="aceitar"]');
          await X.pg.waitForFunction(() => { const r = document.getElementById('recado'); return r && /Agenda ligada/.test(r.textContent); }, null, { timeout: 15000 }).catch(() => null); await X.pronto();
          const ags = (await X.m('agenda')).agendas;
          const nova = ags.length === antes + 1 ? ags[ags.length - 1] : null;
          const l0 = await leiturasDe(idAg);
          const teste = nova ? await X.m('agenda.testar', { id: nova.id }).catch((e) => ({ erro: String(e.message) })) : null;
          const l1 = await leiturasDe(idAg);
          const semSeg = copiado && !copiado.includes(seg) && !/MARCADOR-5507-[a-z]+-(acesso|renovacao|codigo)|access_token|refresh_token|client_secret|code_verifier/.test(copiado);
          const ok = !!a.mostrado && botao === 1 && copiado === a.mostrado && recebido === copiado && semSeg && !!nova && nova.autorizada && teste && teste.ok && l1 === l0 + 1;
          caso(nomeDoCaso, ok, `${rotulo}: enquanto espera, o endereço ${a.mostrado ? 'à vista' : 'AUSENTE'} e o botão ${botao ? 'à vista' : 'AUSENTE'}; copiado ${copiado === a.mostrado ? 'igual ao mostrado' : 'DIFERENTE'}; aberto num segundo navegador, a página recebeu ${recebido === copiado ? 'o mesmo endereço' : 'OUTRO'}; sem o segredo nem valor de acesso ou renovação: ${semSeg ? 'sim' : 'NÃO'}; autorizado ali: agenda ${nova ? 'ligada' : 'NÃO ligada'}; leitura com o acesso que nasceu dela: ${l1 - l0}`);
        } finally { await segundo.close().catch(() => null); await X.fechar(); }
      });
    }
    // C55-08 (aw): a página com as duas caixas desmarcadas; marca só a primeira, só a segunda, as duas
    await agCtl('/agenda', { id: 'g5508', fornecedor: 'google', cliente_id: 'identificador-ficticio-5508', cliente_segredo: 'segredo-ficticio-5508', eventos: [] });
    await tentar('C55-08', async () => {
      const X = await subir();
      try {
        await agCtl('/autorizacao', { decisao: null, marcadas: [], prefixo: 'MARCADOR-5508-' });
        const rodadas = [];
        const nomes = ['primeira', 'segunda', 'as duas'];
        for (let k = 0; k < 3; k++) {
          const antes = (await X.m('agenda')).agendas.length;
          const a = k === 0 ? await comecar(X, 'google', 'identificador-ficticio-5508', 'segredo-ficticio-5508') : await (async () => {
            const aba = X.pg.waitForEvent('popup', { timeout: 8000 }); await X.clicar('#tentar-autorizacao'); const pop = await aba; await pop.waitForURL(/oauth2/, { timeout: 8000 }).catch(() => null); return { pop };
          })();
          const caixas = a.pop.locator('input[name="permissao"]');
          const valores = await caixas.evaluateAll((els) => els.map((e) => ({ v: e.value.split('/').pop(), marcada: e.checked })));
          const marcar = k === 2 ? [0, 1] : [k];
          for (const i of marcar) await caixas.nth(i).check();
          const reg0 = (await registro()).length;
          await a.pop.click('button[value="aceitar"]');
          await X.pg.waitForFunction(() => { const x = document.getElementById('autorizacao'); const r = document.getElementById('recado'); return (r && /Agenda ligada/.test(r.textContent)) || (x && x.dataset.andamento !== 'esperando'); }, null, { timeout: 15000 }); await X.pronto();
          const frase = k === 2 ? await X.texto('#recado') : await X.texto('#autorizacao-frase');
          const ags = (await X.m('agenda')).agendas;
          let usou = (await registro()).slice(reg0).filter((x) => x.tipo === 'leitura' || x.tipo === 'compromisso').length;
          if (k === 2 && ags.length === antes + 1) { await X.m('agenda.testar', { id: ags[ags.length - 1].id }).catch(() => null); usou = (await registro()).slice(reg0).filter((x) => x.tipo === 'leitura').length; }
          const desmarcada = k === 2 ? null : valores[1 - k].v; // a que ficou desmarcada nesta rodada
          const diz = desmarcada === 'calendar.freebusy' ? /horários livres e ocupados/.test(frase) && !/cria o compromisso/.test(frase) : desmarcada === 'calendar.events' ? /cria o compromisso/.test(frase) && !/horários livres e ocupados/.test(frase) : true;
          const ok = k === 2 ? ags.length === antes + 1 && /Agenda ligada/.test(frase) && usou >= 1
            : ags.length === antes && usou === 0 && diz && /marque as duas/.test(frase) && valores.every((x) => !x.marcada);
          rodadas.push([ok, `marcada ${nomes[k]} (${marcar.map((i) => valores[i].v).join(' e ')}): ${frase.slice(0, 150)}…; agendas ${antes} → ${ags.length}; leituras ou compromissos depois da página ${usou}`]);
          await a.pop.close().catch(() => null);
        }
        caso('C55-08', rodadas.every(([ok]) => ok), `as duas caixas vêm desmarcadas na página; ${rodadas.map(([, d]) => d).join(' | ')}`);
      } finally { await agCtl('/autorizacao', { marcadas: null }); await X.fechar(); }
    });
    // C63-07 (ax): os nove pontos nos três lugares (a tela, a saída do comando e o guia de instalação): 27 conferências
    await tentar('C63-07', async () => {
      const X = await subir();
      try {
        const lerTela = async (opcao, tipo) => {
          await X.ir('regras'); await X.clicar('[data-secao="agenda"]');
          await X.pg.selectOption('#agenda-forma', 'api'); await X.pronto();
          await X.pg.selectOption('#agenda-opcao', opcao); await X.pronto();
          await X.pg.selectOption('#agenda-tipo-conta', tipo); await X.pronto();
          if (!(await X.pg.locator('#passo-a-passo').count())) await X.clicar('#abrir-cadastro');
          const passos = await X.pg.locator('#passo-a-passo').innerText();
          const ia = await X.pg.inputValue('#texto-para-a-ia');
          const ajuda = (await X.pg.locator('#autorizar-pelo-navegador').innerText().catch(() => '')) || '';
          return `${passos}\n${ia}\n${ajuda}`;
        };
        const comando = (sv, tc) => { try { return execFileSync(path.join(casa, 'motor', 'target', 'debug', 'prospeccao'), ['agenda', 'cadastro', '--servico', sv, '--conta', tc], { encoding: 'utf8' }); } catch (e) { return `ERRO ${e.message}`; } };
        const lugares = {
          tela: { g: await lerTela('google', 'pessoal'), m: await lerTela('microsoft', 'empresa') },
          comando: { g: comando('google', 'pessoal'), m: comando('microsoft', 'empresa') },
          guia: (() => { const t = fs.readFileSync(path.join(casa, 'instalar', 'INSTALAR.md'), 'utf8'); return { g: t, m: t }; })(),
        };
        // o guia quebra as linhas: compara com os espaços juntados
        const junto = (t) => String(t).replace(/\s+/g, ' ');
        const tem = (t, xs) => xs.every((x) => junto(t).includes(x));
        const pontos = [
          ['1', 'g', ['Biblioteca (Library)', 'Ativar (Enable)', 'Público-alvo (Audience)', 'App para computador (Desktop app)']],
          ['2', 'g', ['Cliente OAuth criado', 'uma vez só']],
          ['3', 'g', ['marque as duas']],
          ['4', 'm', ['You do not have access', 'menu de conta']],
          ['5', 'm', ['Register', 'políticas da plataforma da Microsoft']],
          ['6', 'm', ['Add Redirect URI', 'Mobile and desktop applications', 'manifesto']],
          ['7', 'm', ['Directory (tenant) ID', 'Overview do aplicativo']],
          ['8', 'm', ['Consent on behalf of your organization', 'desmarcada']],
          ['9', 'g', ['In production', 'não verificou este app']],
        ];
        const faltam = [];
        let n = 0;
        for (const [onde, txt] of Object.entries(lugares)) for (const [ponto, sv, xs] of pontos) { if (tem(txt[sv], xs)) n++; else faltam.push(`${onde}: ponto ${ponto}`); }
        // o ponto 5 também na voz da IA: o texto não manda a IA tocar em «Register»
        const iaNaoToca = /Não toque em Register/.test(lugares.tela.m) && /Não toque em Register/.test(lugares.comando.m) && !/Register; toque em|toque em Register\./.test(lugares.comando.m);
        // o ponto 9 com a fonte e a escolha da pessoa, nos três
        const fonte9 = ['tela', 'comando', 'guia'].every((o) => /15549945/.test(junto(lugares[o].g)) && /(A escolha é sua|A escolha é da pessoa)/.test(junto(lugares[o].g)));
        caso('C63-07', n === 27 && iaNaoToca && fonte9, `${n} de 27 conferências (nove pontos em três lugares: a tela, a saída do comando e o guia)${faltam.length ? `; faltam: ${faltam.join(', ')}` : ''}; o texto para a IA não manda tocar em Register: ${iaNaoToca ? 'sim' : 'NÃO'}; os 7 dias com a fonte e a escolha da pessoa nos três: ${fonte9 ? 'sim' : 'NÃO'}`);
      } finally { await X.fechar(); }
    });
  }
  agM.kill('SIGTERM');
}
