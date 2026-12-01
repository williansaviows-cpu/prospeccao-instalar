// O bloco da comunicação geral e dos nomes do ensaio da tela (ordem prospeccao-tela-comunicacao-e-nomes@1). Numa
// instalação só dele (pasta de dados temporária), contra o LinkedIn de mentira e com a IA de mentira da tela, que guarda
// cada pedido em texto corrido ao lado da cópia dela. Chamado por percorrer-telas.mjs, também sozinho
// (PROSPECCAO_SO_COMUNICACAO=1). Cada conferência é um caso `CN-…`; cada defeito plantado, um `MUTANTE-M-T…` ou
// `MUTANTE-M-NOMES-…`. Só nomes fictícios.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { conferirNomes, mapaDaTela } from './nomes-do-motor.mjs';

// o texto inicial da comunicação geral lido do código do motor (a constante, partes de `concat!`), sem passar pela tela
function textoInicialDoMotor(casa) {
  const f = fs.readFileSync(path.join(casa, 'motor', 'src', 'campanha.rs'), 'utf8');
  const i = f.indexOf('pub const COMUNICACAO_GERAL_INICIAL: &str = concat!(');
  const j = f.indexOf(');', i);
  return [...f.slice(i, j).matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((x) => x[1].replace(/\\n/g, '\n').replace(/\\"/g, '"').replace(/\\\\/g, '\\')).join('');
}

// D147 (ordem prospeccao-textos-padrao@1): as duas instruções com que nascem o passo de mensagem e o de acompanhamento, lidas do
// código do motor (as constantes), sem passar pela tela
function instrucoesDoMotor(casa) {
  const f = fs.readFileSync(path.join(casa, 'motor', 'src', 'campanha.rs'), 'utf8');
  const ler = (nome) => (f.match(new RegExp(`pub const ${nome}: &str = "((?:[^"\\\\]|\\\\.)*)";`)) || [])[1];
  return { mensagem: ler('INSTRUCAO_INICIAL_DO_PASSO_DE_MENSAGEM'), acompanhamento: ler('INSTRUCAO_INICIAL_DO_PASSO_DE_ACOMPANHAMENTO') };
}

// ordem prospeccao-depois-do-horario-ocupado@2, passo 7: a forma e o motivo que o motor grava na linha do pedido do contato
// quando ele mesmo confere o horário escolhido na agenda, lidos do código do motor (as constantes), sem passar pela tela
function conferenciaDoMotor(casa) {
  const f = fs.readFileSync(path.join(casa, 'motor', 'src', 'agenda.rs'), 'utf8');
  const ler = (nome) => (f.match(new RegExp(`pub const ${nome}: &str = "((?:[^"\\\\]|\\\\.)*)";`)) || [])[1];
  return { forma: ler('FORMA_CONFERENCIA_DO_PROGRAMA'), motivo: ler('MOTIVO_CONFERENCIA_DO_ESCOLHIDO') };
}

export async function blocoComunicacaoENomes({ browser, tmp, pTelas, pCtl, procs, caso, portaLivre, esperarPorta, app, aqui, telasDir }) {
  const casa = path.join(app, '..');
  const ctlM = async (rota, corpo) => (await fetch(`http://127.0.0.1:${pCtl}${rota}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) })).json();
  const fonteApp = fs.readFileSync(path.join(process.env.PROSPECCAO_UI || path.join(app, 'ui'), 'app.js'), 'utf8');
  const EVENTO = mapaDaTela(fonteApp, 'EVENTO');
  const TIPO_AVISO = mapaDaTela(fonteApp, 'TIPO_AVISO');
  const ESTADO_ACAO = mapaDaTela(fonteApp, 'ESTADO_ACAO');
  const INICIAL = textoInicialDoMotor(casa);
  const INSTR = instrucoesDoMotor(casa);
  let n = 0;
  const subir = async (extra = {}) => {
    const k = ++n;
    const pastaIa = path.join(tmp, `ia-cn-${k}`); fs.mkdirSync(pastaIa, { recursive: true });
    const iaSh = path.join(pastaIa, 'ia-de-mentira.sh'); fs.copyFileSync(path.join(aqui, 'ia-de-mentira.sh'), iaSh);
    fs.writeFileSync(path.join(pastaIa, 'guardar-pedidos'), '');
    const log = path.join(pastaIa, 'pedidos-da-ia.txt'); fs.writeFileSync(log, '');
    const ia = JSON.stringify({ comando: ['/bin/sh', iaSh], forma: 'texto', entrada: 'stdin', tempo_limite: 30 });
    const p = await portaLivre();
    const pr = spawn(path.join(process.env.PROSPECCAO_ALVO || path.join(app, 'target'), 'debug', 'ponte-de-ensaio'), [String(p)], {
      env: { ...process.env, PROSPECCAO_DADOS: path.join(tmp, `dados-cn-${k}`), PROSPECCAO_MENTIRA_TELAS: `http://127.0.0.1:${pTelas}`, PROSPECCAO_MENTIRA_CONTROLE: `http://127.0.0.1:${pCtl}`, PROSPECCAO_IA_ENSAIO: ia, ...extra },
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    procs.push(pr);
    await esperarPorta(p);
    const base = `http://127.0.0.1:${p}`;
    const m = async (nome, args = {}) => { const r = await (await fetch(`${base}/pedido`, { method: 'POST', body: JSON.stringify({ nome, args }) })).json(); if (!r.ok) throw new Error(`${nome}: ${r.erro}`); return r.dado; };
    await m('ensaio.relogio', {});
    const pg = await browser.newPage({ viewport: { width: 1280, height: 800 }, locale: 'pt-BR' });
    pg.setDefaultTimeout(6000);
    pg.on('dialog', (d) => d.dismiss().catch(() => null));
    const pronto = async () => { await pg.waitForTimeout(60); await pg.waitForFunction(() => document.body.dataset.pronto === 'sim', null, { timeout: 30000 }); };
    const clicar = async (sel) => { await pg.click(sel); await pronto(); };
    const ir = async (area) => clicar(`.menu-item[data-area="${area}"]`);
    const secao = async (s) => { await ir('regras'); await clicar(`[data-secao="${s}"]`); };
    const texto = async (sel) => (await pg.locator(sel).allTextContents().catch(() => [])).join(' ').replace(/\s+/g, ' ').trim();
    const visivel = async (sel) => pg.locator(sel).first().isVisible().catch(() => false);
    const recado = async () => ((await pg.locator('#recado').first().textContent({ timeout: 1500 }).catch(() => '')) || '').replace(/\s+/g, ' ').trim();
    const pedidos = () => fs.readFileSync(log, 'utf8').split('=====FIM-DO-PEDIDO=====').map((x) => x.trim()).filter(Boolean);
    await pg.goto(base); await pronto();
    const fechar = async () => { await pg.close().catch(() => null); pr.kill('SIGTERM'); await new Promise((ok) => pr.once('exit', ok)); };
    return { m, pg, base, pronto, clicar, ir, secao, texto, visivel, recado, pedidos, fechar, mutante: extra.PROSPECCAO_MUTANTE_TELA || null };
  };
  const tentar = async (id, fazer) => { try { await fazer(); } catch (e) { caso(id, false, `o passo pela tela não deu certo: ${String(e.message || e).split('\n')[0].slice(0, 260)}`); } };
  const pessoaNova = async (nome, grau = 1) => (await ctlM('/pessoas', { nome, grau, titulo: 'Cargo Fictício' })).pessoa.id;
  const contatoDe = async (X, id) => (await X.m('contatos')).find((x) => x.perfil_url.includes(String(id)));
  const urlDe = (id) => `https://www.linkedin-de-mentira.test/in/${id}`;
  let k = 0;
  // uma campanha de um passo de mensagem escrita pela IA, para uma pessoa nova que já é conexão; monta a fila
  const escritaPelaIa = async (X, objetivo = 'Conversa fictícia.') => {
    const id = await pessoaNova(`Lia Escrita CN ${++k}`);
    await X.m('contatos.importar', { texto: urlDe(id) });
    const c = await contatoDe(X, id);
    const camp = (await X.m('campanha.criar', { nome: `Escrita CN ${k}`, objetivo, passos: [{ tipo: 'mensagem', dias: 0 }] })).id;
    await X.m('campanha.incluir', { id: camp, contatos: [c.id] });
    await X.m('campanha.ligar', { id: camp, ligada: true });
    await X.m('acesso.ligar', { ligado: true });
    await X.m('fila.montar');
    return { camp, c };
  };

  // ---------- as conferências (cada uma devolve [ok, detalhe]); usadas também para pegar os defeitos plantados ----------
  // (1) ler o texto inicial: o campo mostra a constante do motor, e a tela diz que é o do sistema
  const inicial = async (X) => {
    await X.secao('sobre');
    const v = await X.pg.locator('#comunicacao-geral').inputValue();
    const sit = await X.texto('#comunicacao-situacao');
    await imagem(X, '05b-regras-comunicacao-geral.png', '[data-comunicacao]');
    const ok = v === INICIAL && INICIAL.length > 500 && sit === 'Vale agora o texto inicial do sistema: você ainda não gravou o seu.';
    return [ok, `o campo tem ${v.length} caracteres, ${v === INICIAL ? 'igual' : 'DIFERENTE d'}a constante do motor lida do código (${INICIAL.length} caracteres, ${INICIAL.split('\n\n').length} parágrafos); a tela diz: ${sit}`];
  };
  // a imagem do cartão (só com o texto inicial do sistema: nenhum dado de ninguém), para a revisão de quem lê a entrega
  const imagem = async (X, nome, sel) => { if (!telasDir || X.mutante) return; await X.pg.locator(sel).first().screenshot({ path: path.join(telasDir, nome) }).catch(() => null); };
  // (2) editar e gravar; o gravado depois de recarregar; o pedido de escrita seguinte e o da revisão levam o texto gravado
  const MARCA = 'Escreva de forma breve, cordial e sem pressa. MARCADOR-CN-COMUNICACAO-GRAVADA';
  const gravar = async (X) => {
    await X.secao('sobre');
    await X.pg.fill('#comunicacao-geral', MARCA);
    const naoGravado = await X.texto('#comunicacao-nao-gravado');
    await X.clicar('#gravar-comunicacao');
    const r = await X.recado();
    await X.pg.reload(); await X.pronto(); await X.secao('sobre');
    const v = await X.pg.locator('#comunicacao-geral').inputValue();
    const sit = await X.texto('#comunicacao-situacao');
    const motor = await X.m('comunicacao');
    const antes = X.pedidos().length;
    await escritaPelaIa(X);
    const novos = X.pedidos().slice(antes);
    const escrita = novos.filter((p) => p.includes('[TIPO] escrever'));
    const revisao = novos.filter((p) => p.includes('[TIPO] conferir'));
    const ok = naoGravado === 'O que está no campo ainda não foi gravado: vale o texto de antes.'
      && r === 'Comunicação geral gravada: vale no próximo texto que a IA escrever e na próxima revisão, em todas as campanhas.'
      && v === MARCA && sit === 'Vale agora o seu texto, gravado por você.' && motor.texto === MARCA && motor.inicial === false
      && escrita.length >= 1 && escrita.every((p) => p.includes(MARCA)) && revisao.length >= 1 && revisao.every((p) => p.includes(MARCA)) && !novos.some((p) => p.includes(INICIAL.split('\n')[0]));
    return [ok, `antes de gravar: ${naoGravado}; o recado: ${r}; recarregada a página, o campo ${v.slice(0, 90)} e a tela diz ${sit}; o motor: inicial ${motor.inicial}, ${motor.texto === MARCA ? 'o texto gravado' : `${String(motor.texto).slice(0, 60)}`}; a montagem seguinte: ${escrita.length} pedido(s) de escrita e ${revisao.length} de revisão à IA de mentira, ${escrita.filter((p) => p.includes(MARCA)).length} e ${revisao.filter((p) => p.includes(MARCA)).length} com o texto gravado`];
  };
  // (3) trazer o texto inicial de volta: vem da constante, só vale depois de gravar
  const trazer = async (X) => {
    await X.secao('sobre');
    await X.clicar('#trazer-comunicacao-inicial');
    const v = await X.pg.locator('#comunicacao-geral').inputValue();
    const dito = await X.texto('#comunicacao-trazido');
    const motorAntes = await X.m('comunicacao');
    await X.pg.reload(); await X.pronto(); await X.secao('sobre');
    const vRecarregada = await X.pg.locator('#comunicacao-geral').inputValue();
    await X.clicar('#trazer-comunicacao-inicial');
    await X.clicar('#gravar-comunicacao');
    const motorDepois = await X.m('comunicacao');
    const sit = await X.texto('#comunicacao-situacao');
    const ok = v === INICIAL && dito === 'Texto inicial do sistema posto no campo, ainda não gravado.'
      && motorAntes.texto === MARCA && vRecarregada === MARCA && motorDepois.texto === INICIAL && motorDepois.inicial === false
      && sit === 'Vale agora o seu texto, gravado por você, igual ao texto inicial do sistema.';
    return [ok, `trazido: o campo ${v === INICIAL ? 'igual à constante do motor' : `DIFERENTE (${v.length} caracteres)`}, ${dito}; sem gravar, o motor ${motorAntes.texto === MARCA ? 'segue com o texto gravado antes' : 'MUDOU'} e a página recarregada ${vRecarregada === MARCA ? 'mostra o gravado antes' : 'mostra OUTRO texto'}; trazido e gravado, o motor tem ${motorDepois.texto === INICIAL ? 'o texto inicial' : 'OUTRO texto'} (inicial ${motorDepois.inicial}) e a tela diz ${sit}`];
  };
  // (4) gravar vazio: o aviso antes, o botão que diz «Gravar vazio», o recado, a tela depois e o pedido seguinte sem o campo
  const vazio = async (X) => {
    await X.secao('sobre');
    await X.pg.fill('#comunicacao-geral', '');
    const aviso = (await X.visivel('#comunicacao-aviso-vazio')) ? await X.texto('#comunicacao-aviso-vazio') : '';
    const botao = await X.texto('#gravar-comunicacao');
    await X.clicar('#gravar-comunicacao');
    const r = await X.recado();
    await X.pg.reload(); await X.pronto(); await X.secao('sobre');
    const sit = await X.texto('#comunicacao-situacao');
    const motor = await X.m('comunicacao');
    const antes = X.pedidos().length;
    await escritaPelaIa(X);
    const novos = X.pedidos().slice(antes).filter((p) => p.includes('[TIPO] escrever') || p.includes('[TIPO] conferir'));
    await X.ir('registro'); await X.clicar('.pilula:has-text("Acontecimentos")');
    const linha = await X.texto('[data-evento="comunicacao-geral"]');
    // passo 13 da ordem prospeccao-desenho-telas-nomes-e-textos@2 (regra d): o aviso diz o que o campo vazio faz, sem a instrução que citava o botão
    const ok = aviso === 'Com o campo vazio, ao gravar, os textos da IA e as revisões saem sem comunicação geral.'
      && botao === 'Gravar vazio' && r === 'Comunicação geral gravada vazia: os textos da IA e as revisões saem sem ela.'
      && sit === 'Vale agora o campo vazio, gravado por você: os textos da IA e as revisões saem sem comunicação geral.' && motor.texto === '' && motor.inicial === false
      && novos.length >= 2 && novos.every((p) => !p.includes('"comunicacao_geral"') && !p.includes(MARCA) && !p.includes(INICIAL.split('\n')[0])) && linha.startsWith('Comunicação geral gravada: vazia: os textos saem sem comunicação geral');
    return [ok, `antes de gravar, o aviso: ${aviso}, o botão ${botao}; o recado: ${r}; recarregada, a tela diz ${sit}; o motor: ${motor.texto}, inicial ${motor.inicial}; a montagem seguinte: ${novos.length} pedido(s) de escrita e revisão, ${novos.filter((p) => p.includes('"comunicacao_geral"') || p.includes(MARCA) || p.includes(INICIAL.split('\n')[0])).length} com o campo ou com um dos textos; no Registro: ${linha.slice(0, 200)}`];
  };
  // (5) a explicação embaixo do campo e na Ajuda, o mesmo texto
  const ajuda = async (X) => {
    await X.secao('sobre');
    // ordem prospeccao-desenho-cortes-e-funcao@1, passo 1: nada junto do campo; o item Ajuda da barra, aberto de Regras ›
    // Sobre você, abre a Ajuda na parte desta seção, com esta explicação
    await X.ir('ajuda');
    const noCampo = (await X.pg.locator('#ajuda-da-area[data-ajuda-secao="sobre"] [data-ajuda-item="comunicacao-geral"] .sobre').count()) === 1 ? (await X.texto('#ajuda-da-area [data-ajuda-item="comunicacao-geral"] .sobre')) : '';
    await X.secao('sobre');
    await X.ir('ajuda');
    const naAjuda = await X.texto('[data-ajuda-item="comunicacao-geral"]');
    const trazerNaAjuda = await X.texto('[data-ajuda-item="comunicacao-inicial"]');
    const vazioNaAjuda = await X.texto('[data-ajuda-item="comunicacao-vazia"]');
    const ok = noCampo.startsWith('Um texto seu sobre como a IA deve se comunicar') && /em todo texto que a IA escreve/.test(noCampo) && /em toda revisão antes de um texto sair/.test(noCampo)
      && /vale o que a campanha diz/.test(noCampo) && /tentado de novo, uma vez/.test(noCampo) && naAjuda.includes(noCampo) && /Comunicação geral/.test(naAjuda) && /só passa a valer depois/.test(trazerNaAjuda) && /gravar o campo vazio/.test(vazioNaAjuda);
    return [ok, `na parte da Ajuda que a barra abre de Sobre você: ${noCampo}; na Ajuda: ${naAjuda.includes(noCampo) ? 'o mesmo texto' : `${naAjuda.slice(0, 120)}`}, com Trazer o texto inicial e Campo vazio`];
  };

  // (6) a conferência por programa: os tipos do código do motor contra os mapas de nomes da tela; e a mesma conferência
  // com um nome tirado de cada mapa (o teste que falha quando falta nome)
  const programa = () => {
    const r = conferirNomes({ casa });
    const ok = r.every((x) => x.total > 0 && x.sem.length === 0 && x.soltos.length === 0);
    return [ok, r.map((x) => `${x.nome}: ${x.com} de ${x.total}${x.sem.length ? ` (sem nome: ${x.sem.join(', ')})` : ''}${x.soltos.length ? ` (não resolvidos: ${x.soltos.join(' | ')})` : ''}`).join('; ')];
  };
  const tirarDoMapa = (mapa, chave) => {
    const i = fonteApp.indexOf(`const ${mapa} = {`);
    const pedaco = fonteApp.slice(i);
    // só a entrada, sem o espaço antes (que juntaria a linha de baixo a um comentário de cima)
    const re = new RegExp(`(?<=[\\s{,])'?${chave.replace(/-/g, '\\-')}'?: (\\[[^\\]]*\\]|'[^']*'),`);
    return fonteApp.slice(0, i) + pedaco.replace(re, '');
  };
  const programaComDefeito = (mapa, chave) => {
    const r = conferirNomes({ casa, appJs: tirarDoMapa(mapa, chave) });
    const x = r.find((y) => ({ EVENTO: 'linhas do registro', ESTADO_ACAO: 'estados de ação', TIPO_AVISO: 'tipos de aviso' })[mapa] === y.nome);
    return [x.sem.length === 0, `${x.nome}: ${x.com} de ${x.total}; sem nome: ${x.sem.join(', ') || 'nenhum'}`];
  };

  // (7) as linhas do registro: uma de cada tipo que o motor grava, posta pela função do motor, com o detalhe na forma do
  // motor para as que têm detalhe; no Registro, cada uma com o nome da tela e o detalhe em palavras
  const DETALHES = {
    'revisao-segurou': [{ forma: 'responder de forma mais contida', motivo: 'o contato só cumprimentou (ensaio)', tentativa: 2 }, ['Revisão segurou a resposta: vai de forma mais contida, na 2ª tentativa. Motivo: o contato só cumprimentou (ensaio)']],
    'revisao-pulou': [{ forma: 'pular este passo', motivo: 'a conversa já seguiu (ensaio)', tentativa: 1 }, ['Revisão pulou o passo: a ação ficou pulada, na 1ª tentativa. Motivo: a conversa já seguiu (ensaio)']],
    'revisao-passou-a-pessoa': [{ forma: 'PASSAR PARA A PESSOA:', nao_cabe_aqui: false, motivo: 'pede um dado que a campanha não dá (ensaio)', tentativa: 1 }, ['Revisão passou para você: a ação ficou com você, na 1ª tentativa. Motivo: pede um dado que a campanha não dá (ensaio)']],
    'revisao-sem-forma': [{ respostas: ['Talvez.', 'Hum.'], tentativas: 2, motivo: 'a revisão não respondeu numa das quatro formas' }, ['Revisão sem resposta clara: 2 vezes sem uma das quatro formas. Motivo: a revisão não respondeu numa das quatro formas']],
    'resposta-contida': [{ acao: 1, tipo_resposta: 'abertura', acao_ligada: 'propor o próximo passo do objetivo', motivo: 'o contato só disse oi (ensaio)' }, ['Resposta escrita de forma mais contida: resposta do tipo Abertura, sem a ação ligada ao tipo. Motivo: o contato só disse oi (ensaio)']],
    'aviso-interpretado': [{ acao: 1, tipo: 'convite', aviso: 'Convite enviado a Ana Fictícia', origem: 'texto que a página mostrou', forma: 'DEU CERTO', motivo: 'o aviso diz que o convite saiu (ensaio)' }, ['Aviso do LinkedIn lido pela IA: o aviso Convite enviado a Ana Fictícia. A IA leu: deu certo (a ação fica esperando a prova). Motivo: o aviso diz que o convite saiu (ensaio)']],
    'deu-certo-conferido': [{ acao: 1, tipo: 'convite', pela: 'a lista de convites pendentes' }, ['Ação dada como certa, com a prova achada: a prova veio pela lista de convites pendentes; a ação conta como feita']],
    'deu-certo-sem-prova': [{ acao: 1, tipo: 'convite', pela: 'a lista de convites pendentes' }, ['Ação dada como certa, sem a prova achada: a prova não veio pela lista de convites pendentes; a ação ficou com você']],
    'parados-por-ligacao-devolvidos': [{ quantas: 2, membros: [], acoes: [], por: 'abertura do banco', motivo: 'falha de ligação (ensaio)' }, ['Parados por falha de ligação devolvidos à fila: 2 pessoas voltaram à fila no mesmo passo']],
    'horario-lido-pela-ia': [{ forma: 'HORÁRIO', horario: '2026-12-01T15:00:00-03:00', motivo: 'o contato disse pode ser ao único horário (ensaio)' }, ['Horário escolhido lido pela IA: escolheu um horário. O horário 01/12', '15:00', 'Motivo: o contato disse pode ser ao único horário (ensaio)']],
    'pedido-do-contato': [{ forma: 'PEDIU', motivo: 'pediu terça ou quinta às 15h (ensaio)', dias: ['2026-12-01T15:00', '2026-12-03T15:00'], pedidos: [{ pedido: 'terça 01/12 15h', situacao: 'livre' }, { pedido: 'quinta 03/12 15h', situacao: 'ocupado' }] }, ['Dia e hora pedidos pelo contato, lidos pela IA: pediu. Terça 01/12 15h: livre; quinta 03/12 15h: ocupado. Motivo: pediu terça ou quinta às 15h (ensaio)']],
    'convite-agenda-pede-email-passado': [{ inicio: '2026-12-01T15:00:00-03:00', motivo: 'o contato não deu o e-mail (ensaio)' }, ['Pedido do e-mail passado para você: o horário 01/12', 'Motivo: o contato não deu o e-mail (ensaio)']],
    'passo-barrado-de-novo': [{ acao: 1, marca_guardada: true, motivo: 'as regras ou a conferência mudaram: o passo foi montado de novo' }, ['Passo barrado montado de novo: motivo: as regras ou a conferência mudaram: o passo foi montado de novo']],
    'comunicacao-geral': [{ quem: 'Tela', tamanho: 120 }, ['Comunicação geral gravada: 120 caracteres']],
    'convite-pulado': [{ motivo: 'a pessoa já respondeu na conversa', pelo: 'a conversa', passo: 2, hora: '2026-11-25T10:00:00-03:00' }, ['Convite pulado: a pessoa já respondeu na conversa']],
  };
  const FRASE_PROPRIA = new Set(['campanha', 'campanha-nova', 'campanha-editada', 'briefing', 'acoes-por-tipo', 'reuniao', 'sem-aceite']);
  const registro = async (X) => {
    const tipos = conferirNomes({ casa })[0].tipos;
    for (const t of tipos) await X.m('ensaio.registrar', { tipo: t, detalhe: (DETALHES[t] || [{}])[0] });
    await X.m('ensaio.registrar', { tipo: 'convite-pulado', detalhe: { motivo: 'já era conexão', pelo: 'o grau guardado do contato', passo: 1, hora: '2026-11-25T10:00:00-03:00' } });
    await X.m('campo.definir', { campo: 'registro-quantos', valor: '2000' });
    await X.ir('registro'); await X.clicar('.pilula:has-text("Acontecimentos")');
    const linhas = await X.pg.locator('#registro-eventos [data-evento]').evaluateAll((els) => els.map((e) => ({ tipo: e.dataset.evento, texto: (e.querySelector('strong') || e).textContent.replace(/\s+/g, ' ').trim() })));
    // ordem prospeccao-desenho-telas-nomes-e-textos@2, passo 9: nenhuma linha do Registro com formato de programa (chave entre
    // aspas, chaves, colchetes, nome com sublinhado)
    const FORMATO_DE_PROGRAMA = /[{}\[\]]|"[a-z_]+"\s*:|\b[a-z]+_[a-z_]+\b/;
    const linhasInteiras = await X.pg.locator('#registro-eventos [data-evento]').evaluateAll((els) => els.map((e) => ({ tipo: e.dataset.evento, texto: (e.closest('li') || e).innerText.replace(/\s+/g, ' ').trim() })));
    const comFormato = [...new Set(linhasInteiras.filter((l) => FORMATO_DE_PROGRAMA.test(l.texto)).map((l) => l.tipo))];
    const semNome = []; const semDetalhe = [];
    for (const t of tipos) {
      const achadas = linhas.filter((l) => l.tipo === t);
      const nome = EVENTO[t];
      // as linhas que já tinham frase própria antes desta ordem (oQueAconteceu: «Campanha ligada», «Forma de marcar: …»)
      // valem pela frase delas, desde que não seja o nome interno
      const propria = FRASE_PROPRIA.has(t) && achadas.length && achadas.every((l) => l.texto && !l.texto.includes(t));
      if (!propria && (!achadas.length || !achadas.every((l) => l.texto.startsWith(nome)))) semNome.push(`${t} (${achadas.map((l) => l.texto).join(' / ').slice(0, 80)})`);
      if (DETALHES[t] && !achadas.some((l) => DETALHES[t][1].every((x) => l.texto.includes(x)))) semDetalhe.push(`${t}: ${achadas.map((l) => l.texto).join(' / ').slice(0, 200)}`);
    }
    const conexao = linhas.some((l) => l.tipo === 'convite-pulado' && l.texto === 'Convite pulado: a pessoa já era conexão');
    const ok = semNome.length === 0 && semDetalhe.length === 0 && conexao && comFormato.length === 0;
    return [ok, `${tipos.length} tipos de linha postos pela função do motor; ${tipos.length - semNome.length} de ${tipos.length} com o nome da tela no Registro; ${tipos.length - comFormato.length} de ${tipos.length} tipos de linha sem formato de programa${comFormato.length ? ` (com: ${comFormato.join(', ')})` : ''}; ${Object.keys(DETALHES).length - semDetalhe.length} de ${Object.keys(DETALHES).length} com o detalhe em palavras; o convite pulado de quem já era conexão ${conexao ? 'diz o motivo dele' : 'NÃO diz o motivo dele'}${semNome.length ? `; sem nome: ${semNome.join(', ')}` : ''}${semDetalhe.length ? `; sem o detalhe: ${semDetalhe.join(' | ')}` : ''}`];
  };
  // (7b) ordem prospeccao-depois-do-horario-ocupado@2, passo 7: a linha do pedido do contato que o motor grava quando ele
  // mesmo confere na agenda o horário escolhido aparece com o nome que diz que o sistema conferiu e o detalhe em palavras
  // (o horário e o que a agenda mostrou), sem a forma em maiúsculas nem o motivo interno; a linha lida pela IA continua
  // igual. Com PROSPECCAO_IMAGEM_CONFERIDO, guarda a imagem do Registro com as duas linhas nesse caminho
  const CONFERIDA = 'Horário escolhido conferido na agenda pelo sistema: quinta 26/11 15h, ocupado';
  const LIDA = 'Dia e hora pedidos pelo contato, lidos pela IA: pediu. Quinta 26/11 15h: livre. Motivo: pediu a quinta às 15h (ensaio)';
  const conferidoPeloSistema = async (X) => {
    const { forma, motivo } = conferenciaDoMotor(casa);
    if (!forma || !motivo) return [false, `a forma ou o motivo da conferência não foram achados no código do motor: ${forma} / ${motivo}`];
    await X.m('ensaio.registrar', { tipo: 'pedido-do-contato', detalhe: { forma: 'PEDIU', motivo: 'pediu a quinta às 15h (ensaio)', dias: ['2026-11-26T15:00'], pedidos: [{ pedido: 'quinta 26/11 15h', situacao: 'livre' }] } });
    await X.m('ensaio.registrar', { tipo: 'pedido-do-contato', detalhe: { forma, motivo, dias: [], pedidos: [{ pedido: 'quinta 26/11 15h', situacao: 'ocupado' }] } });
    await X.ir('registro'); await X.clicar('.pilula:has-text("Acontecimentos")');
    const linhas = await X.pg.locator('#registro-eventos [data-evento="pedido-do-contato"]').evaluateAll((els) => els.map((e) => (e.querySelector('strong') || e).textContent.replace(/\s+/g, ' ').trim()));
    const inteiras = await X.pg.locator('#registro-eventos [data-evento="pedido-do-contato"]').evaluateAll((els) => els.map((e) => (e.closest('li') || e).innerText.replace(/\s+/g, ' ').trim()));
    const conferida = linhas.filter((t) => t.startsWith('Horário escolhido conferido'));
    const sobra = inteiras.filter((t) => t.includes(forma) || t.toLowerCase().includes(forma.toLowerCase()) || t.includes(motivo));
    const ok = conferida.length === 1 && conferida[0] === CONFERIDA && linhas.includes(LIDA) && sobra.length === 0 && !linhas.some((t) => t.startsWith('Dia e hora pedidos pelo contato') && t.includes('ocupado') && t.includes('15h') && !t.includes('livre'));
    if (process.env.PROSPECCAO_IMAGEM_CONFERIDO && !X.mutante) {
      // as duas linhas são as mais novas: o alto do Registro, na janela
      await X.pg.screenshot({ path: process.env.PROSPECCAO_IMAGEM_CONFERIDO, fullPage: false });
    }
    return [ok, `as linhas do pedido do contato no Registro: ${JSON.stringify(linhas)}${sobra.length ? `; com a forma ou o motivo interno: ${JSON.stringify(sobra)}` : ''}`];
  };
  // (8) os avisos: um de cada tipo que o motor grava, posto pela função do motor; em Avisos, o nome da tela, e nos que pedem
  // ver a ação, o que fazer e o botão que leva à Fila do dia
  const avisos = async (X) => {
    const tipos = conferirNomes({ casa })[2].tipos;
    // ordem prospeccao-desenho-telas-nomes-e-textos@2, passo 1: o aviso se fecha sozinho quando a causa passa; os tipos cuja
    // causa o motor vê ganham a causa antes, e ela sai depois da leitura
    const CAUSAS = ['verificacao', 'limite', 'regra-nova', 'agenda', 'agenda-autorizacao-vencida', 'caixa-sales', 'campo-nao-achado', 'erro'];
    for (const t of CAUSAS) await X.m('ensaio.causa_do_aviso', { tipo: t });
    for (const t of tipos) await X.m('ensaio.aviso', { tipo: t, texto: `Aviso fictício do tipo do motor, para a conferência dos nomes (${t.length} letras).` });
    await X.ir('avisos');
    const lis = await X.pg.locator('#lista-avisos [data-aviso]').evaluateAll((els) => els.map((e) => ({ nome: (e.querySelector('strong') || e).textContent.trim(), fazer: (e.querySelector('[data-aviso-o-que-fazer]') || {}).dataset?.avisoOQueFazer || null, botao: !!e.querySelector('[data-ver-voltou]') })));
    const nomes = new Set(lis.map((x) => x.nome));
    const semNome = tipos.filter((t) => !nomes.has(TIPO_AVISO[t]));
    for (const t of CAUSAS) await X.m('ensaio.causa_do_aviso', { tipo: t, tirar: true });
    const quatro = ['revisao', 'ligacao', 'aviso-nao-reconhecido', 'recusa-da-pagina'];
    const comFazer = quatro.filter((t) => lis.some((x) => x.fazer === t && x.botao && x.nome === TIPO_AVISO[t]));
    let foi = '';
    if (lis.some((x) => x.botao)) { await X.clicar('[data-ver-voltou]'); foi = await X.pg.evaluate(() => `${document.body.dataset.area}/${document.querySelector('[data-aba-fila][aria-selected="true"]')?.dataset.abaFila || '?'}`); }
    const ok = semNome.length === 0 && comFazer.length === 4 && foi === 'fila/voltou';
    return [ok, `${tipos.length} tipos de aviso postos pela função do motor; ${tipos.length - semNome.length} de ${tipos.length} com o nome da tela em Avisos${semNome.length ? ` (sem nome: ${semNome.join(', ')})` : ''}; o que fazer e Ver na Fila do dia em ${comFazer.length} de 4 (${comFazer.join(', ')}); o botão leva a ${foi}`];
  };
  // (9) a revisão de verdade (motor, com a IA de mentira) que passa a ação para a pessoa: na Fila do dia, «Voltou para você»
  // com o estado da ação e o motivo; em Avisos, o nome; no Registro, a linha com o estado e o motivo
  const revisaoNaFila = async (X) => {
    const { c } = await escritaPelaIa(X, 'Conversa fictícia MARCADOR-CN-PASSAR.');
    await X.ir('fila'); await X.clicar('[data-aba-fila="voltou"]');
    const fila = await X.texto('main');
    // (ordem prospeccao-desenho-lugar-de-cada-coisa@1, fecho dos passos 5 e 7: a situação Com você, igual em todos os itens,
    // é dita pela aba Voltou para você, e a frase do que ela quer dizer está na parte da Ajuda desta tela; a mesma
    // exigência: o estado da ação dito, com o que ele quer dizer)
    const naAba = await X.texto('[data-aba-fila="voltou"][aria-selected="true"]');
    const naAjudaDaTela = await X.pg.evaluate(() => (window.ajudaDaTela().doMotor || []).map(([t, x]) => `${t}: ${x}`).join(' | '));
    const estado = `${(await X.texto('[data-estado-acao="humano"]')) || (naAba.startsWith('Voltou para você') ? ESTADO_ACAO.humano[0] : '')}${naAjudaDaTela.includes(`${ESTADO_ACAO.humano[0]}: ${ESTADO_ACAO.humano[1]}`) ? `: ${ESTADO_ACAO.humano[1]}` : ''}`;
    await X.ir('avisos');
    const av = await X.texto('#lista-avisos');
    await X.ir('registro'); await X.clicar('.pilula:has-text("Acontecimentos")');
    const reg = await X.texto('[data-evento="revisao-passou-a-pessoa"]');
    await imagem(X, '06b-registro-revisao.png', '#registro-eventos');
    const ok = estado.startsWith(`${ESTADO_ACAO.humano[0]}: ${ESTADO_ACAO.humano[1]}`) && fila.includes('a ação voltou para você; o motivo está abaixo') && fila.includes('Motivo: o texto promete um dado que a campanha não dá (ensaio)')
      && av.includes(TIPO_AVISO.revisao) && reg.startsWith('Revisão passou para você: a ação ficou com você') && reg.includes('o texto promete um dado que a campanha não dá');
    return [ok, `${c.nome}: na Fila do dia, ${estado.slice(0, 120)} e ${fila.includes('Motivo: o texto promete') ? 'o motivo da revisão' : `SEM o motivo (${fila.slice(0, 300)})`}; em Avisos, ${av.includes(TIPO_AVISO.revisao) ? `${TIPO_AVISO.revisao}` : `SEM o nome (${av.slice(0, 120)})`}; no Registro: ${reg.slice(0, 220)}`];
  };
  const revisaoPulou = async (X) => {
    await escritaPelaIa(X, 'Conversa fictícia MARCADOR-CN-PULAR.');
    await X.ir('registro'); await X.clicar('.pilula:has-text("Acontecimentos")');
    const reg = await X.texto('[data-evento="revisao-pulou"]');
    const ok = reg.startsWith('Revisão pulou o passo: a ação ficou pulada') && reg.includes('a conversa já seguiu por outro caminho');
    return [ok, `no Registro: ${reg.slice(0, 220)}`];
  };
  // (10) o convite pulado porque a pessoa já respondeu: a visita sai, a mensagem dela é lida, a montagem do dia seguinte pula
  // o convite (o motor); em Campanhas › Pessoas, a linha diz que ela já respondeu, e não que já era conexão nem que aceitou
  const puladoPorResposta = async (X) => {
    const id = await pessoaNova(`Rui Respondeu CN ${++k}`, 2);
    await X.m('contatos.importar', { texto: urlDe(id) });
    const c = await contatoDe(X, id);
    const camp = (await X.m('campanha.criar', { nome: `Respondeu CN ${k}`, objetivo: 'Conversa fictícia.', passos: [{ tipo: 'visitar', dias: 0 }, { tipo: 'convite', dias: 1 }] })).id;
    await X.m('campanha.editar', { id: camp, sem_aceite: { escolha: 'sair', dias: 10 } });
    await X.m('campanha.incluir', { id: camp, contatos: [c.id] });
    await X.m('campanha.ligar', { id: camp, ligada: true });
    await X.m('acesso.ligar', { ligado: true });
    await X.m('fila.montar');
    await X.m('ensaio.rotina', { nome: 'enviar', vezes: 3, passo_minutos: 10 });
    await X.m('ensaio.mensagem_do_contato', { contato: c.id, texto: 'Olá, vi a sua visita. Podemos conversar? (ensaio)' });
    await X.m('ensaio.relogio', { adiantar_minutos: 24 * 60 + 30 });
    await X.m('fila.montar');
    const membro = (await X.m('campanha.membros', { id: camp })).find((x) => x.contato === c.id) || {};
    await X.ir('campanhas'); await X.clicar(`[data-campanha="${camp}"]`); await X.clicar('[data-aba="pessoas"]');
    const linha = await X.texto(`[data-membro="${c.id}"] [data-situacao-membro]`);
    await X.ir('registro'); await X.clicar('.pilula:has-text("Acontecimentos")');
    const reg = await X.texto('[data-evento="convite-pulado"]');
    const ok = !!membro.convite_pulado_resposta_em && !membro.convite_pulado_em && /^Já respondeu na conversa: o convite foi pulado\s*/.test(linha)
      && /Convite pulado em .*, porque a pessoa já tinha respondido/.test(linha) && !/Já era conexão/.test(linha) && !/Aceitou em/.test(linha) && reg.startsWith('Convite pulado: a pessoa já respondeu na conversa');
    return [ok, `o motor: estado ${membro.estado}, etapa ${membro.etapa}, aceite_em ${membro.aceite_em ? 'com a hora' : 'vazio'}, convite_pulado_em ${membro.convite_pulado_em ? 'com a hora' : 'vazio'}; a tela achou o pulo por resposta: ${membro.convite_pulado_resposta_em ? 'sim' : 'NÃO'}; a linha da pessoa: ${linha}; no Registro: ${reg.slice(0, 160)}`];
  };

  // (11) D147: o passo acrescentado nasce com a instrução do seu tipo; a troca de tipo; o que fica gravado
  const MINHA_INSTRUCAO = 'Instrução fictícia escrita pela pessoa. MARCADOR-CN-MINHA-INSTRUCAO';
  // a página recarregada antes: um formulário com o que foi digitado pergunta antes de sair, e o caso começa de um formulário limpo
  const novaCampanha = async (X) => { await X.pg.reload(); await X.pronto(); await X.ir('campanhas'); await X.clicar('#nova-campanha'); };
  const passoNasce = async (X) => {
    await novaCampanha(X);
    const antes = await X.pg.locator('[data-passo]').count();
    const semCampo = (await X.pg.locator('[data-passo="1"] [name="passo-conteudo"], [data-passo="2"] [name="passo-conteudo"]').count()) === 0;
    await X.pg.click('#acrescentar-passo'); await X.pg.waitForTimeout(80);
    const v3 = { tipo: await X.pg.inputValue('[data-passo="3"] select[name="passo-tipo"]'), escrita: await X.pg.inputValue('[data-passo="3"] select[name="passo-escrita"]'), texto: await X.pg.inputValue('[data-passo="3"] [name="passo-conteudo"]') };
    await imagem(X, '02i-campanha-passo-mensagem-novo.png', '[data-passo="3"]');
    await X.pg.click('#acrescentar-passo'); await X.pg.waitForTimeout(80);
    const v4 = { tipo: await X.pg.inputValue('[data-passo="4"] select[name="passo-tipo"]'), escrita: await X.pg.inputValue('[data-passo="4"] select[name="passo-escrita"]'), texto: await X.pg.inputValue('[data-passo="4"] [name="passo-conteudo"]') };
    await imagem(X, '02j-campanha-passo-acompanhamento-novo.png', '[data-passo="4"]');
    const ok = antes === 2 && semCampo && v3.tipo === 'mensagem' && v3.escrita === 'instrucao' && v3.texto === INSTR.mensagem && v4.tipo === 'acompanhamento' && v4.escrita === 'instrucao' && v4.texto === INSTR.acompanhamento
      && !!INSTR.mensagem && !!INSTR.acompanhamento && INSTR.mensagem !== INSTR.acompanhamento;
    return [ok, `a campanha nova tem ${antes} passos, sem campo de instrução (visitar e convite: ${semCampo ? 'sem campo' : 'COM campo'}); Acrescentar passo: o passo 3 é ${v3.tipo}, escrito pela ${v3.escrita === 'instrucao' ? 'IA, seguindo a instrução' : v3.escrita}, com o campo ${v3.texto === INSTR.mensagem ? 'igual à instrução inicial da mensagem do motor' : `DIFERENTE (${v3.texto.length} caracteres)`}; o passo 4 é ${v4.tipo}, com o campo ${v4.texto === INSTR.acompanhamento ? 'igual à instrução inicial do acompanhamento do motor' : `DIFERENTE (${v4.texto.length} caracteres)`}`];
  };
  const passoTroca = async (X) => {
    await novaCampanha(X);
    await X.pg.click('#acrescentar-passo'); await X.pg.waitForTimeout(80);
    const sel = '[data-passo="3"] select[name="passo-tipo"]'; const cont = '[data-passo="3"] [name="passo-conteudo"]'; const esc = '[data-passo="3"] select[name="passo-escrita"]';
    const ver = async (t) => { await X.pg.selectOption(sel, t); await X.pg.waitForTimeout(60); };
    const campo = async () => ((await X.pg.locator(cont).count()) ? X.pg.inputValue(cont) : null);
    await ver('acompanhamento'); const aAcomp = await campo();
    await imagem(X, '02k-campanha-passo-troca-de-tipo.png', '[data-passo="3"]');
    await ver('convite'); const aConvite = await campo();
    await ver('mensagem'); const aMsg = await campo();
    await X.pg.fill(cont, MINHA_INSTRUCAO); await ver('acompanhamento'); const minha1 = await campo();
    await ver('convite'); await ver('mensagem'); const minha2 = await campo();
    await X.pg.fill(cont, ''); await ver('acompanhamento'); const vazio = await campo();
    // «Texto fixo» não leva a instrução inicial como texto; o texto fixo digitado não é tocado pela troca de tipo
    await X.pg.selectOption(esc, 'texto'); await X.pg.waitForTimeout(60); const fixo0 = await campo();
    await X.pg.fill(cont, 'Texto fixo fictício. MARCADOR-CN-FIXO'); await ver('mensagem'); const fixo1 = await campo();
    const ok = aAcomp === INSTR.acompanhamento && aConvite === null && aMsg === INSTR.mensagem && minha1 === MINHA_INSTRUCAO && minha2 === MINHA_INSTRUCAO && vazio === INSTR.acompanhamento && fixo0 === '' && fixo1 === 'Texto fixo fictício. MARCADOR-CN-FIXO';
    const q = (v) => (v === null ? 'sem campo' : v === INSTR.mensagem ? 'a inicial da mensagem' : v === INSTR.acompanhamento ? 'a inicial do acompanhamento' : v === MINHA_INSTRUCAO ? 'a da pessoa' : v === '' ? 'vazio' : `OUTRO (${v.slice(0, 40)})`);
    return [ok, `mensagem → acompanhamento: ${q(aAcomp)}; → convite: ${q(aConvite)}; → mensagem: ${q(aMsg)}; com a instrução da pessoa, → acompanhamento: ${q(minha1)}, e de volta pelo convite à mensagem: ${q(minha2)}; com o campo vazio, → acompanhamento: ${q(vazio)}; passando para texto fixo: ${q(fixo0)}; o texto fixo digitado, trocado o tipo: ${q(fixo1) === 'OUTRO' ? fixo1 : fixo1 === 'Texto fixo fictício. MARCADOR-CN-FIXO' ? 'intacto' : q(fixo1)}`];
  };
  const passoGravado = async (X) => {
    await novaCampanha(X);
    await X.pg.fill('#campanha-nome', 'Campanha Padrão CN');
    await X.pg.click('#acrescentar-passo'); await X.pg.click('#acrescentar-passo'); await X.pg.waitForTimeout(80);
    await X.clicar('#criar-campanha');
    const lida = async () => (await X.m('campanhas')).find((x) => x.nome === 'Campanha Padrão CN') || { passos: [] };
    const c1 = await lida();
    const a = c1.passos.map((x) => [x.tipo, x.instrucao || null, x.texto || null]);
    // a pessoa muda a instrução do passo 3 e apaga a do passo 4; o que está no campo é o que fica gravado
    await X.ir('campanhas'); await X.clicar(`[data-campanha="${c1.id}"]`);
    await X.pg.fill('[data-passo="3"] [name="passo-conteudo"]', MINHA_INSTRUCAO);
    await X.pg.fill('[data-passo="4"] [name="passo-conteudo"]', '');
    await X.clicar('#guardar-campanha');
    const c2 = await lida();
    const b = c2.passos.map((x) => [x.tipo, x.instrucao || null, x.texto || null]);
    const ok = c1.passos.length === 4 && a[2][0] === 'mensagem' && a[2][1] === INSTR.mensagem && a[2][2] === null && a[3][0] === 'acompanhamento' && a[3][1] === INSTR.acompanhamento && a[0][1] === null && a[1][1] === null
      && b.length === 4 && b[2][1] === MINHA_INSTRUCAO && b[3][1] === null && b[3][2] === null;
    return [ok, `criada pelos campos com os passos acrescentados: o passo 3 guardou ${a[2] && a[2][1] === INSTR.mensagem ? 'a instrução inicial da mensagem' : `OUTRA coisa (${JSON.stringify(a[2])})`} e o passo 4 ${a[3] && a[3][1] === INSTR.acompanhamento ? 'a do acompanhamento' : `OUTRA coisa (${JSON.stringify(a[3])})`}; depois de mudar a do passo 3 e apagar a do 4: o passo 3 guardou ${b[2] && b[2][1] === MINHA_INSTRUCAO ? 'a da pessoa' : `OUTRA coisa (${JSON.stringify(b[2])})`} e o passo 4 ${b[3] && b[3][1] === null ? 'ficou sem instrução' : `guardou ${JSON.stringify(b[3])}`}`];
  };

  // ---------- a rodada certa ----------
  const X = await subir();
  try {
    await tentar('CN-COMUNICACAO-INICIAL', async () => { const [ok, d] = await inicial(X); caso('CN-COMUNICACAO-INICIAL', ok, `Regras › Sobre você › Comunicação geral: ${d}`); });
    await tentar('CN-COMUNICACAO-GRAVAR', async () => { const [ok, d] = await gravar(X); caso('CN-COMUNICACAO-GRAVAR', ok, d); });
    await tentar('CN-COMUNICACAO-TRAZER', async () => { const [ok, d] = await trazer(X); caso('CN-COMUNICACAO-TRAZER', ok, d); });
    await tentar('CN-COMUNICACAO-VAZIO', async () => { const [ok, d] = await vazio(X); caso('CN-COMUNICACAO-VAZIO', ok, d); });
    await tentar('CN-COMUNICACAO-AJUDA', async () => { const [ok, d] = await ajuda(X); caso('CN-COMUNICACAO-AJUDA', ok, d); });
    await tentar('CN-REVISAO-NA-FILA', async () => { const [ok, d] = await revisaoNaFila(X); caso('CN-REVISAO-NA-FILA', ok, d); });
    await tentar('CN-REVISAO-PULOU', async () => { const [ok, d] = await revisaoPulou(X); caso('CN-REVISAO-PULOU', ok, d); });
    await tentar('CN-CONTATO-PULADO-POR-RESPOSTA', async () => { const [ok, d] = await puladoPorResposta(X); caso('CN-CONTATO-PULADO-POR-RESPOSTA', ok, `Campanhas › Pessoas: ${d}`); });
  } finally { await X.fechar(); }
  // as linhas e os avisos de cada tipo numa instalação à parte (os do ensaio acima não se misturam)
  const Y = await subir();
  try {
    await tentar('CN-REGISTRO-NOMES', async () => { const [ok, d] = await registro(Y); caso('CN-REGISTRO-NOMES', ok, `Registro › Acontecimentos: ${d}`); });
    await tentar('CN-REGISTRO-CONFERIDO-PELO-SISTEMA', async () => { const [ok, d] = await conferidoPeloSistema(Y); caso('CN-REGISTRO-CONFERIDO-PELO-SISTEMA', ok, `Registro › Acontecimentos: ${d}`); });
    await tentar('CN-AVISOS-NOMES', async () => { const [ok, d] = await avisos(Y); caso('CN-AVISOS-NOMES', ok, `Avisos: ${d}`); });
  } finally { await Y.fechar(); }
  // o passo acrescentado e a troca de tipo, numa instalação à parte (D147)
  const V = await subir();
  try {
    await tentar('CN-PASSO-NASCE', async () => { const [ok, d] = await passoNasce(V); caso('CN-PASSO-NASCE', ok, `Campanhas › Nova campanha: ${d}`); });
    await tentar('CN-PASSO-TROCA-DE-TIPO', async () => { const [ok, d] = await passoTroca(V); caso('CN-PASSO-TROCA-DE-TIPO', ok, `Campanhas › Nova campanha: ${d}`); });
    await tentar('CN-PASSO-GRAVADO', async () => { const [ok, d] = await passoGravado(V); caso('CN-PASSO-GRAVADO', ok, `Campanhas › Nova campanha: ${d}`); });
  } finally { await V.fechar(); }
  { const [ok, d] = programa(); caso('CN-NOMES-PELO-CODIGO-DO-MOTOR', ok, `a conferência por programa (testes/nomes-do-motor.mjs): ${d}`); }

  // ---------- os defeitos plantados: cada um tem de ser pego ----------
  for (const [mapa, chave, id] of [['EVENTO', 'revisao-segurou', 'M-NOMES-1'], ['ESTADO_ACAO', 'esperando-prova', 'M-NOMES-2'], ['TIPO_AVISO', 'revisao', 'M-NOMES-3']]) {
    const [passou, d] = programaComDefeito(mapa, chave);
    caso(`MUTANTE-${id}`, !passou, `a conferência por programa com ${chave} tirado de ${mapa}: ${passou ? 'NÃO pegou' : 'pegou'} (${d})`);
  }
  const plantados = [
    ['M-T50', 'o texto inicial trazido de volta é uma cópia escrita na tela, e não a constante do motor', async (Z) => { await gravar(Z); return !(await trazer(Z))[0]; }],
    ['M-T51', 'a tela não diz que o texto é o inicial do sistema', async (Z) => !(await inicial(Z))[0]],
    ['M-T52', 'gravar vazio sem o aviso antes', async (Z) => { await gravar(Z); return !(await vazio(Z))[0]; }],
    ['M-T57', 'o texto inicial trazido passa a valer sem gravar', async (Z) => { await gravar(Z); return !(await trazer(Z))[0]; }],
    ['M-T53', 'uma linha do registro com o nome interno', async (Z) => !(await registro(Z))[0]],
    ['M-T55', 'o estado esperando a prova com o nome interno', async (Z) => !(await registro(Z))[0]],
    ['M-T56', 'um aviso com o nome interno', async (Z) => !(await avisos(Z))[0]],
    ['M-T54', 'o contato sem o convite pulado por resposta', async (Z) => !(await puladoPorResposta(Z))[0]],
    ['M-T58', 'a linha do horário escolhido conferido pelo sistema com o nome e o detalhe da linha lida pela IA', async (Z) => !(await conferidoPeloSistema(Z))[0]],
    ['M-T60', 'as instruções iniciais dos passos são uma cópia escrita na tela, e não as do motor', async (Z) => !(await passoNasce(Z))[0]],
    ['M-T61', 'o passo acrescentado nasce com o campo da instrução vazio', async (Z) => !(await passoNasce(Z))[0]],
    ['M-T62', 'o passo acrescentado nasce com a instrução do outro tipo', async (Z) => !(await passoNasce(Z))[0]],
    ['M-T63', 'a troca de tipo deixa o campo como está, mesmo vazio ou igual à instrução inicial', async (Z) => !(await passoTroca(Z))[0]],
    ['M-T64', 'a troca de tipo põe a instrução inicial também no campo que a pessoa mudou', async (Z) => !(await passoTroca(Z))[0]],
    ['M-T65', 'passando para texto fixo, o campo fica com a instrução inicial, que sairia como texto', async (Z) => !(await passoTroca(Z))[0]],
    ['M-T66', 'a campanha gravada não leva a instrução que estava no campo, quando ela é igual à inicial', async (Z) => !(await passoGravado(Z))[0]],
  ];
  const so = process.env.PROSPECCAO_CN_MUTANTES ? process.env.PROSPECCAO_CN_MUTANTES.split(',') : null;
  for (const [id, o_que, pegou] of plantados) {
    if (so && !so.includes(id)) continue;
    const Z = await subir({ PROSPECCAO_MUTANTE_TELA: id });
    try {
      let p = false; let erro = '';
      try { p = await pegou(Z); } catch (e) { erro = String(e.message || e).split('\n')[0].slice(0, 160); }
      caso(`MUTANTE-${id}`, p, `${o_que}: ${p ? 'pego' : `NÃO pego${erro ? ` (o passo falhou: ${erro})` : ''}`}`);
    } finally { await Z.fechar(); }
  }
}
