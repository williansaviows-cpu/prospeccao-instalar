// O bloco da junção 10 do ensaio da tela (ordem prospeccao-juncao-10@2): os achados do segundo teste de edição do
// gerente (E30 a E34) e o que a junção 10 pôs na tela. Numa instalação só dele (pasta de dados temporária), contra o
// LinkedIn de mentira e com a IA de mentira. Chamado por percorrer-telas.mjs, também sozinho
// (PROSPECCAO_SO_JUNCAO10=1). Cada conferência é um caso `J10-…`; cada defeito plantado da página, um `MUTANTE-M-T…`.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export async function blocoJuncao10({ browser, tmp, pTelas, pCtl, procs, caso, portaLivre, esperarPorta, app, aqui }) {
  const ctlM = async (rota, corpo) => (await fetch(`http://127.0.0.1:${pCtl}${rota}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) })).json();
  const iaSh = path.join(tmp, 'ia-de-mentira-j10.sh'); fs.copyFileSync(path.join(aqui, 'ia-de-mentira.sh'), iaSh);
  const ia = JSON.stringify({ comando: ['/bin/sh', iaSh], forma: 'texto', entrada: 'stdin', tempo_limite: 30 });
  const ids = {};
  for (const n of ['Lia Fictícia J10', 'Rui Exemplo J10', 'Ivo Teste J10']) { const r = await ctlM('/pessoas', { nome: n, grau: 2, titulo: 'Cargo Fictício' }); ids[n] = r.pessoa.id; }
  const url = (n) => `https://www.linkedin-de-mentira.test/in/${ids[n]}`;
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
    const temRecado = async () => (await pg.locator('#recado').count()) > 0;
    const valor = async (sel) => pg.locator(sel).first().evaluate((x) => (x.type === 'checkbox' ? x.checked : x.value)).catch(() => null);
    const texto = async (sel) => (await pg.locator(sel).allTextContents().catch(() => [])).join(' ');
    await pg.goto(base); await pronto();
    const fechar = async () => { await pg.close().catch(() => null); pr.kill('SIGTERM'); await new Promise((ok) => pr.once('exit', ok)); };
    return { p, pr, base, m, pg, pronto, clicar, ir, secao, recado, temRecado, valor, texto, fechar };
  };
  const tentar = async (id, fazer) => { try { await fazer(); } catch (e) { caso(id, false, `o passo pela tela não deu certo: ${String(e.message || e).split('\n')[0].slice(0, 220)}`); } };
  let n = 0;
  const pasta = () => path.join(tmp, `dados-j10-${++n}`);

  // ---------- as conferências (cada uma devolve [ok, detalhe]); usadas também para pegar os defeitos plantados ----------
  // E31: depois da recusa, a caixa de Regras continua com o que a pessoa digitou
  const e31 = async (X) => {
    await X.secao('limites');
    await X.pg.fill('[data-item="limite-convites"] [name="limite-convites"]', 'abc');
    await X.clicar('[data-guardar="limite-convites"]');
    const r = await X.recado(); const v = await X.valor('[data-item="limite-convites"] [name="limite-convites"]');
    return [r.startsWith('Não deu certo') && v === 'abc', `recado ${r}; a caixa ficou com ${v}`];
  };
  // E32: na importação colada, cada linha é um item; o recado e a lista usam a mesma palavra («linha»)
  const e32 = async (X) => {
    await X.ir('contatos');
    await X.pg.fill('#colar-contatos', [url('Lia Fictícia J10'), 'texto que não é endereço', `${url('Rui Exemplo J10')} ${url('Ivo Teste J10')}`].join('\n'));
    await X.clicar('#importar');
    const r = await X.recado(); const l = await X.texto('[data-de-lado]');
    const ok = r.includes('3 pessoas entraram') && r.includes('1 linha ficou de lado') && /^Linha 2: texto que não é endereço/.test(l.trim());
    return [ok, `recado ${r}; lista ${l.trim()}`];
  };
  // E33: editar o contato é tudo ou nada (com o e-mail recusado, o cargo e a empresa não mudam, lidos depois de reabrir)
  const e33 = async (X, reabrir) => {
    await X.ir('contatos');
    const c = (await X.m('contatos')).find((x) => x.perfil_url.includes(String(ids['Lia Fictícia J10'])));
    await X.clicar(`[data-editar-contato="${c.id}"]`);
    await X.pg.fill(`#contato-cargo-${c.id}`, 'Cargo Novo J10'); await X.pg.fill(`#contato-empresa-${c.id}`, 'Empresa Nova J10'); await X.pg.fill(`#contato-email-${c.id}`, 'lia arroba exemplo');
    await X.clicar(`#guardar-contato-${c.id}`);
    const r = await X.recado();
    const ficou = await X.valor(`#contato-cargo-${c.id}`);
    const Y = reabrir ? await reabrir() : X;
    const d = (await Y.m('contatos')).find((x) => x.id === c.id);
    return [[r.startsWith('Não deu certo'), ficou === 'Cargo Novo J10', d.cargo !== 'Cargo Novo J10', d.empresa !== 'Empresa Nova J10'].every(Boolean), `recado ${r}; a caixa continua com ${ficou}; guardado: cargo ${d.cargo}, empresa ${d.empresa}`, Y];
  };
  // E34: o recado de um gesto some quando outro gesto é feito (a recusa ao guardar a campanha, e depois «Descer»)
  const e34 = async (X) => {
    const camp = (await X.m('campanha.criar', { nome: `Dois passos J10 ${n}`, objetivo: 'Conversa fictícia.', passos: [{ tipo: 'visitar', dias: 0 }, { tipo: 'convite', dias: 1 }] })).id;
    await X.ir('campanhas'); await X.clicar(`[data-campanha="${camp}"]`); await X.clicar('[data-aba="campanha"]');
    await X.pg.fill('#campanha-nome', ''); await X.clicar('#guardar-campanha');
    const r1 = await X.recado();
    await X.pg.click('[data-descer-passo="1"]'); await X.pronto();
    const fica = await X.temRecado();
    return [r1.startsWith('Não deu certo') && !fica, `recusa ${r1}; depois de Descer: ${fica ? `o recado CONTINUA (${await X.recado()})` : 'o recado sumiu'}`];
  };

  // E30: exportar grava o arquivo pelo motor e a tela diz o caminho inteiro; lido de volta, é a planilha (nada de clicar
  // num navegador com janela: o ensaio roda sem janela e lê o arquivo gravado e o que a tela diz)
  const e30 = async (X) => {
    const saida = path.join(tmp, `exportar-j10-${++n}`); fs.mkdirSync(saida, { recursive: true });
    await X.ir('registro');
    await X.pg.fill('#pasta-exportar', path.join(saida, 'nao-existe'));
    await X.clicar('#exportar');
    const recusa = await X.recado();
    await X.pg.fill('#pasta-exportar', saida);
    await X.clicar('#exportar');
    const r = await X.recado(); const linha = await X.texto('#exportado');
    const m = /^Planilha gravada em (\/.+\.csv)$/.exec(r.trim());
    const arquivo = m ? m[1] : null;
    const lido = arquivo && fs.existsSync(arquivo) ? fs.readFileSync(arquivo, 'utf8') : null;
    const csv = await X.m('exportar');
    const naPasta = fs.readdirSync(saida).filter((x) => x.endsWith('.csv'));
    // o caminho inteiro, sem espaço, cabe no cartão (quebra depois das barras)
    const fora = await X.pg.evaluate(() => ['recado', 'exportado'].map((id) => { const el = document.getElementById(id); const c = el && el.closest('.cartao'); if (!el || !c) return null; const a = el.getBoundingClientRect(); const b = c.getBoundingClientRect(); return a.right > b.right + 1 || el.scrollWidth > el.clientWidth + 1 ? `${id} (${Math.round(a.right)} > ${Math.round(b.right)}; ${el.scrollWidth} > ${el.clientWidth})` : null; }).filter(Boolean));
    const ok = recusa.startsWith('Não deu certo') && !!arquivo && path.dirname(arquivo) === saida && lido === csv && linha.includes(arquivo) && naPasta.length === 1 && fora.length === 0;
    return [ok, `pasta que não existe: ${recusa}; depois: ${r.replace(tmp, '<pasta temporária>')}; lido de volta ${lido === null ? 'NADA' : `${lido.length} letras, ${lido === csv ? 'igual' : 'DIFERENTE'} à planilha`}; ${naPasta.length} arquivo(s) na pasta; o caminho ${fora.length ? `PASSA DA BORDA do cartão (${fora.join(', ')})` : 'cabe no cartão'}`];
  };

  // D90: a primeira abertura (que abre na Ajuda, nos primeiros passos) e a Ajuda dizem que o LinkedIn precisa estar em
  // português
  const d90 = async (X, primeira) => {
    const area = await X.pg.evaluate(() => document.querySelector('.menu-item[aria-current="page"], .menu-item[aria-current="true"]')?.dataset.area || null);
    const naAbertura = await X.texto('#idioma-do-linkedin');
    await X.ir('fila'); await X.ir('ajuda');
    const naAjuda = await X.texto('#idioma-do-linkedin');
    const ok = /precisa estar em português/.test(naAjuda) && (!primeira || /precisa estar em português/.test(naAbertura));
    return [ok, `${primeira ? `primeira abertura (área ${area}): ${naAbertura}; ` : ''}Ajuda: ${naAjuda}`];
  };

  // P62: junto dos passos de convite e de mensagem, a tela diz que convidar ou escrever abre o perfil e que a pessoa pode
  // ver a visita (numa campanha sem passo de visitar)
  const p62 = async (X) => {
    const camp = (await X.m('campanha.criar', { nome: `Sem visita J10 ${++n}`, objetivo: 'Conversa fictícia.', passos: [{ tipo: 'convite', dias: 0 }, { tipo: 'mensagem', dias: 1, texto: 'Olá {nome}.' }] })).id;
    await X.ir('campanhas'); await X.clicar(`[data-campanha="${camp}"]`); await X.clicar('[data-aba="campanha"]');
    const c = await X.texto('[data-abre-perfil="convite"]'); const mm = await X.texto('[data-abre-perfil="mensagem"]');
    const ok = [c, mm].every((t) => /abre o perfil da pessoa/.test(t) && /pode ver a sua visita/.test(t));
    return [ok, `junto do convite: ${c}; junto da mensagem: ${mm}`];
  };

  // P61: o envio que pedia um anexo tirado da lista não sai; volta à pessoa, em «Voltou para você», que escolhe outro
  // arquivo; com o «ok» de novo, sai com o arquivo escolhido (no LinkedIn de mentira)
  const ctlG = async (rota) => (await fetch(`http://127.0.0.1:${pCtl}${rota}`)).json();
  const p61 = async (X) => {
    const k = ++n;
    const pessoa = (await ctlM('/pessoas', { nome: `Teo Anexo J10 ${k}`, grau: 1, titulo: 'Cargo Fictício' })).pessoa.id;
    const tirado = `proposta-ficticia-j10-${k}.pdf`; const outro = `catalogo-ficticio-j10-${k}.pdf`;
    await X.m('anexo.enviar', { nome: tirado, tipo: 'application/pdf', base64: 'JVBERi0xLjQK' });
    await X.m('anexo.enviar', { nome: outro, tipo: 'application/pdf', base64: 'JVBERi0xLjQKJSUK' });
    await X.m('contatos.importar', { texto: `https://www.linkedin-de-mentira.test/in/${pessoa}` });
    const c = (await X.m('contatos')).find((x) => x.perfil_url.includes(String(pessoa)));
    const camp = (await X.m('campanha.criar', { nome: `Anexo J10 ${k}`, objetivo: 'Conversa fictícia.', passos: [{ tipo: 'mensagem', dias: 0, texto: `Segue a proposta MARCADOR-J10-ANEXO-${k}.`, anexo: tirado }] })).id;
    await X.m('campanha.incluir', { id: camp, contatos: [c.id] });
    await X.m('campanha.ligar', { id: camp, ligada: true });
    await X.m('acesso.ligar', { ligado: true });
    await X.m('fila.montar');
    let f = await X.m('fila'); if (f.impressao) await X.m('fila.ok', { impressao: f.impressao });
    await X.m('anexo.tirar', { nome: tirado });
    await X.m('ensaio.rotina', { nome: 'enviar', vezes: 4, passo_minutos: 10 });
    const antes = JSON.stringify(await ctlG('/enviados'));
    await X.ir('fila'); await X.clicar('[data-aba-fila="voltou"]');
    const naTela = await X.texto('[data-anexo-tirado]');
    const sel = X.pg.locator('select[id^="outro-anexo-"]').first();
    if (!(await sel.count())) return [false, `Voltou para você sem a escolha do arquivo (${naTela || 'nada'}); enviados antes: ${antes.includes(`MARCADOR-J10-ANEXO-${k}`) ? 'SAIU' : 'nada'}`];
    await sel.selectOption(outro);
    await X.clicar('[data-usar-anexo]');
    const r = await X.recado();
    f = await X.m('fila'); if (f.impressao) await X.m('fila.ok', { impressao: f.impressao });
    await X.m('ensaio.rotina', { nome: 'enviar', vezes: 4, passo_minutos: 10 });
    const depois = JSON.stringify(await ctlG('/enviados'));
    const saiuAntes = antes.includes(`MARCADOR-J10-ANEXO-${k}`);
    const saiuDepois = depois.split(`MARCADOR-J10-ANEXO-${k}`).length - 1;
    // ordem prospeccao-desenho-telas-nomes-e-textos@2, passo 5: a tela diz o que houve, e a escolha do arquivo está ali
    const ok = !saiuAntes && /O arquivo saiu da lista de anexos/.test(naTela) && r.includes(outro) && saiuDepois === 1 && depois.includes(outro) && !depois.includes(tirado);
    return [ok, `antes da escolha: ${saiuAntes ? 'SAIU' : 'nada saiu'}; a tela: ${naTela.slice(0, 160)}; recado ${r}; depois: ${saiuDepois} mensagem(ns), ${depois.includes(outro) ? 'com o arquivo escolhido' : 'SEM o arquivo escolhido'}${depois.includes(tirado) ? ', COM o tirado' : ''}`];
  };

  // C63-05: no lugar de ligar a agenda pela API, o texto do cadastro da agenda à vista ou a um clique, e o botão que põe
  // na área de transferência o mesmo texto que a tela mostra junto dele (a área de transferência do navegador do ensaio é
  // trocada por uma que guarda o que recebeu, para ler de volta)
  const c63_05 = async (X) => {
    await X.pg.evaluate(() => { Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (t) => { window.__copiado = t; } } }); });
    await X.ir('regras'); await X.clicar('[data-secao="agenda"]'); await X.pg.selectOption('#agenda-forma', 'api'); await X.pronto(); await X.pg.selectOption('#agenda-opcao', 'google'); await X.pronto();
    if (!(await X.pg.locator('#texto-para-a-ia').count())) await X.clicar('#abrir-cadastro');
    const mostrado = await X.pg.inputValue('#texto-para-a-ia');
    await X.pg.click('#copiar-texto-ia'); await X.pg.waitForTimeout(150);
    const copiado = await X.pg.evaluate(() => window.__copiado || null);
    const tres = [/controle o meu navegador/.test(mostrado), /nunca cole esses valores na nossa conversa/.test(mostrado), /Client secret/.test(mostrado)];
    return [mostrado.length > 200 && copiado === mostrado && tres.every(Boolean), `o texto à vista (${mostrado.length} letras, ${tres.filter(Boolean).length} de 3 itens conferidos); o botão copiou ${copiado === null ? 'NADA' : copiado === mostrado ? 'o mesmo texto' : 'OUTRO texto'}`];
  };

  // ---------- a rodada certa ----------
  await tentar('J10-D90-portugues-na-abertura-e-na-ajuda', async () => {
    const A = await subir(pasta(), { PROSPECCAO_PRIMEIRA_ABERTURA: '1' });
    try { const [ok, d] = await d90(A, true); caso('J10-D90-portugues-na-abertura-e-na-ajuda', ok, d); } finally { await A.fechar(); }
  });
  const pastaA = pasta();
  let X = await subir(pastaA);
  try {
    await tentar('J10-E31-caixa-depois-da-recusa', async () => { const [ok, d] = await e31(X); caso('J10-E31-caixa-depois-da-recusa', ok, `Regras › Limites: ${d}`); });
    await tentar('J10-E32-colados-por-linha', async () => { const [ok, d] = await e32(X); caso('J10-E32-colados-por-linha', ok, `Contatos › Importar: ${d}`); });
    await tentar('J10-E33-contato-tudo-ou-nada', async () => {
      const [ok, d, Y] = await e33(X, async () => { await X.fechar(); X = await subir(pastaA); return X; });
      X = Y; caso('J10-E33-contato-tudo-ou-nada', ok, `Contatos › Editar (reaberto): ${d}`);
    });
    await tentar('J10-E30-exportar-grava', async () => { const [ok, d] = await e30(X); caso('J10-E30-exportar-grava', ok, `Registro › Exportar a planilha: ${d}`); });
    await tentar('J10-P62-abre-o-perfil', async () => { const [ok, d] = await p62(X); caso('J10-P62-abre-o-perfil', ok, `Campanhas › passos: ${d}`); });
    await tentar('J10-P61-anexo-tirado-volta', async () => { const [ok, d] = await p61(X); caso('J10-P61-anexo-tirado-volta', ok, `Fila do dia › Voltou para você: ${d}`); });
    await tentar('C63-05-texto-do-cadastro-na-agenda', async () => { const [ok, d] = await c63_05(X); caso('C63-05-texto-do-cadastro-na-agenda', ok, `Regras › Agenda › pela API: ${d}`); });
    await tentar('J10-E34-recado-some', async () => { const [ok, d] = await e34(X); caso('J10-E34-recado-some', ok, `Campanhas: ${d}`); });
  } finally { await X.fechar(); }

  // ---------- defeitos plantados da página ----------
  for (const [id, descricao, pegar] of [
    ['M-T19', 'a caixa volta ao valor em uso depois da recusa', async (Z) => !(await e31(Z))[0]],
    ['M-T20', 'o recado de um gesto continua depois de outro gesto', async (Z) => !(await e34(Z))[0]],
    ['M-T22', 'a exportação grava sem a tela dizer onde ficou', async (Z) => !(await e30(Z))[0]],
    ['M-T23', 'a primeira abertura e a Ajuda não dizem que o LinkedIn precisa estar em português', async (Z) => !(await d90(Z, true))[0]],
    ['M-T24', 'os passos de convite e de mensagem não dizem que abrem o perfil', async (Z) => !(await p62(Z))[0]],
    ['M-T25', 'Voltou para você não oferece outro arquivo para o envio cujo anexo saiu da lista', async (Z) => !(await p61(Z))[0]],
    ['M-T26', 'o botão do cadastro na agenda copia outro texto, não o que a tela mostra', async (Z) => !(await c63_05(Z))[0]],
    ['M-T27', 'o caminho inteiro da planilha passa da borda do cartão', async (Z) => !(await e30(Z))[0]],
    ['M-T21', 'a lista da importação colada fala em Item e o recado em linha', async (Z) => !(await e32(Z))[0]],
  ]) {
    await tentar(`MUTANTE-${id}`, async () => {
      const Z = await subir(pasta(), { PROSPECCAO_MUTANTE_TELA: id, ...(id === 'M-T23' ? { PROSPECCAO_PRIMEIRA_ABERTURA: '1' } : {}) });
      let pegou = false;
      try { pegou = await pegar(Z); } finally { await Z.fechar(); }
      caso(`MUTANTE-${id}`, pegou, `defeito plantado (${descricao}): ${pegou ? 'pego' : 'NÃO pego'}`);
    });
  }
}
