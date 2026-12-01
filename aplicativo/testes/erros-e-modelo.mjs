// O bloco da ordem prospeccao-erros-e-modelo-da-ia@1 no ensaio da tela: as partes da página que o sistema não achou (o
// cartão com ação esperando, sem ação esperando, e o «Tentar de novo» com cada motivo), o motivo sem o envelope do programa
// em cada lugar da tela que mostra motivo, e a linha da IA em uso com o modelo e o esforço. Numa instalação só dele (pasta de
// dados temporária), contra o LinkedIn de mentira, com uma IA de mentira própria (responde ao pedido de achar a parte com o
// texto do arquivo «resposta-achar» ao lado dela) e, para a linha do modelo, com um programa de mentira do Claude (nunca o de
// verdade). Chamado por percorrer-telas.mjs, também sozinho (PROSPECCAO_SO_ERROS_E_MODELO=1). Cada conferência é um caso
// `EM-…`; o defeito plantado da página, `MUTANTE-M-T59`. Só nomes fictícios.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

// a IA de mentira deste bloco: ao pedido de achar a parte, o texto do arquivo «resposta-achar» (o ensaio troca entre os
// casos); à revisão antes de sair, «PODE SAIR»; ao resto, um texto fixo
const IA_DO_BLOCO = `#!/bin/sh
entrada=$(cat)
D=$(dirname "$0")
case "$entrada" in
  *"responda apenas «Tudo certo.»"*) echo "Tudo certo." ;;
  *"achar-campo"*) cat "$D/resposta-achar" 2>/dev/null ;;
  *"[TIPO] conferir"*) echo "PODE SAIR" ;;
  *) echo "Olá! Obrigado pelo retorno. MARCADOR-EM-IA" ;;
esac
`;

// o programa de mentira do Claude deste bloco: entrado pela assinatura; ao pedido, «Tudo certo.»; cada chamada fica anotada
const CLAUDE_DE_MENTIRA = `#!/bin/sh
D=$(dirname "$0")
printf '%s\\n' "$*" >> "$D/chamadas-claude"
if [ "$1" = auth ] && [ "$2" = status ]; then echo '{"loggedIn": true, "authMethod": "claude.ai", "subscriptionType": "max"}'; exit 0; fi
cat > /dev/null
echo '{"texto": "Tudo certo. MARCADOR-EM-CLAUDE"}'
`;

const ENVELOPE = /\b(?:Recusa|NaoAchei|NaoCarregou|Rede)\("/;
const PROIBIDOS_NO_CARTAO = [/achado da IA/i, /\bregra\b/i, /\bcampo\b/i, /perfil\.(?:nome|cargo|convidar)|conversa\.(?:hora|escrever)/];

export async function blocoErrosEModelo({ browser, tmp, pTelas, pCtl, procs, caso, portaLivre, esperarPorta, app, telasDir: telasDaCasa }) {
  // as imagens vão para as telas da casa; contra a tela de antes, para outra pasta (PROSPECCAO_IMAGENS_EM)
  const telasDir = process.env.PROSPECCAO_IMAGENS_EM || telasDaCasa;
  const ctlM = async (rota, corpo) => (await fetch(`http://127.0.0.1:${pCtl}${rota}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) })).json();
  const pastaIa = path.join(tmp, 'ia-em'); fs.mkdirSync(pastaIa, { recursive: true });
  const iaSh = path.join(pastaIa, 'ia-de-mentira-em.sh'); fs.writeFileSync(iaSh, IA_DO_BLOCO);
  const responder = (t) => fs.writeFileSync(path.join(pastaIa, 'resposta-achar'), `${t}\n`);
  const ia = JSON.stringify({ comando: ['/bin/sh', iaSh], forma: 'texto', entrada: 'stdin', tempo_limite: 30 });
  let n = 0;
  const subir = async (extra = {}, comIa = true) => {
    const p = await portaLivre();
    const env = { ...process.env, PROSPECCAO_DADOS: path.join(tmp, `dados-em-${++n}`), PROSPECCAO_MENTIRA_TELAS: `http://127.0.0.1:${pTelas}`, PROSPECCAO_MENTIRA_CONTROLE: `http://127.0.0.1:${pCtl}`, ...extra };
    if (comIa) env.PROSPECCAO_IA_ENSAIO = ia; else delete env.PROSPECCAO_IA_ENSAIO;
    const pr = spawn(path.join(process.env.PROSPECCAO_ALVO || path.join(app, 'target'), 'debug', 'ponte-de-ensaio'), [String(p)], { env, stdio: ['ignore', 'pipe', 'inherit'] });
    procs.push(pr);
    await esperarPorta(p);
    const base = `http://127.0.0.1:${p}`;
    const m = async (nome, args = {}) => { const r = await (await fetch(`${base}/pedido`, { method: 'POST', body: JSON.stringify({ nome, args }) })).json(); if (!r.ok) throw new Error(`${nome}: ${r.erro}`); return r.dado; };
    // terça-feira, 9h: dentro do horário de agir
    await m('ensaio.relogio', { fixar: '2026-11-24T09:00:00-03:00' });
    const pg = await browser.newPage({ viewport: { width: 1280, height: 800 }, locale: 'pt-BR' });
    pg.setDefaultTimeout(6000);
    pg.on('dialog', (d) => d.dismiss().catch(() => null));
    const pronto = async () => { await pg.waitForTimeout(60); await pg.waitForFunction(() => document.body.dataset.pronto === 'sim', null, { timeout: 30000 }); };
    const clicar = async (sel) => { await pg.click(sel); await pronto(); };
    const ir = async (area) => clicar(`.menu-item[data-area="${area}"]`);
    const secao = async (s) => { await ir('regras'); await clicar(`[data-secao="${s}"]`); };
    const recado = async () => ((await pg.locator('#recado').first().textContent({ timeout: 1500 }).catch(() => '')) || '').replace(/\s+/g, ' ').trim();
    const texto = async (sel) => ((await pg.locator(sel).allInnerTexts().catch(() => [])).join(' ')).replace(/\s+/g, ' ').trim();
    const imagem = async (nome, sel) => { if (!telasDir || extra.PROSPECCAO_MUTANTE_TELA) return; await pg.locator(sel).first().screenshot({ path: path.join(telasDir, nome) }).catch(() => null); };
    await pg.goto(base); await pronto();
    const fechar = async () => { await pg.close().catch(() => null); pr.kill('SIGTERM'); await new Promise((ok) => pr.once('exit', ok)); };
    return { m, pg, pronto, clicar, ir, secao, recado, texto, imagem, fechar };
  };
  const tentar = async (id, fazer) => { try { await fazer(); } catch (e) { caso(id, false, `o passo pela tela não deu certo: ${String(e.message || e).split('\n')[0].slice(0, 260)}`); } };

  // ---------- o cartão das partes não achadas e o «Tentar de novo» (passos 2 a 4) ----------
  await tentar('EM-CARTAO-COM-ACAO', async () => {
    const X = await subir();
    try {
      responder('span[data-n=9]');
      const ids = [];
      for (const nome of ['Bruno Parte EM', 'Carla Parte EM']) ids.push((await ctlM('/pessoas', { nome, grau: 2, titulo: 'Cargo Fictício EM' })).pessoa.id);
      await ctlM('/opcoes', { campos_mudados: ids.map((i) => `perfil.cargo@${i}`) });
      const camp = (await X.m('campanha.criar', { nome: 'Partes EM', objetivo: 'Conversa fictícia.', passos: [{ tipo: 'visitar', dias: 0 }] })).id;
      await X.m('contatos.importar', { texto: ids.map((i) => `https://www.linkedin-de-mentira.test/in/${i}`).join('\n'), campanha: camp });
      await X.m('campanha.ligar', { id: camp, ligada: true });
      await X.m('acesso.ligar', { ligado: true });
      await X.m('fila.montar');
      const f = await X.m('fila'); if (f.impressao) await X.m('fila.ok', { impressao: f.impressao });
      await X.m('ensaio.rotina', { nome: 'enviar', vezes: 8, passo_minutos: 5 });
      await X.secao('aprendidas');
      const sel = '[data-pendente="perfil.cargo"]';
      const t = await X.texto(sel);
      await X.imagem('em-01-cartao-com-acao.png', sel);
      const proibido = PROIBIDOS_NO_CARTAO.filter((r) => r.test(t)).map(String);
      // a pessoa sem nome lido (a leitura que parou era a do perfil) aparece pelo pedaço do endereço, como nas outras listas
      caso('EM-CARTAO-COM-ACAO', /2 ações paradas esperando esta parte: [^;]*bruno-parte-em[^;]*, na campanha Partes EM; [^;]*carla-parte-em[^;]*, na campanha Partes EM\./i.test(t)
        && t.includes('O lugar que a IA indicou não existe na página.') && t.includes('O idioma da página pode ser a causa') && !proibido.length && !ENVELOPE.test(t),
        `o cartão: ${t}${proibido.length ? `; termos proibidos: ${proibido.join(', ')}` : ''}`);

      // «Tentar de novo» reprovado de novo, com cada motivo: a frase de verdade; a do idioma só quando a parte não foi achada
      const motivos = [
        ['EM-TENTAR-FORA-DA-FORMA', 'Desculpe, não consegui achar com certeza.', 'A IA respondeu fora da forma que o sistema lê.', false],
        ['EM-TENTAR-NAO-EXISTE', 'span[data-n=9]', 'O lugar que a IA indicou não existe na página.', true],
        ['EM-TENTAR-OUTRA-PESSOA', 'span[data-n=1]', 'O que a IA indicou é de outra pessoa da página, não do dono do perfil.', false],
      ];
      for (const [id, resposta, frase, idioma] of motivos) {
        responder(resposta);
        await X.secao('aprendidas');
        await X.clicar('[data-tentar="perfil.cargo"]');
        const r = await X.recado();
        if (id === 'EM-TENTAR-FORA-DA-FORMA') await X.imagem('em-02-tentar-de-novo.png', '#recado');
        caso(id, r === `Ainda não achada. ${frase}${idioma ? ' O idioma da página pode ser a causa: o sistema acha os botões e os avisos do LinkedIn pelos textos em português. Se o seu LinkedIn estiver em outro idioma, mude para português nas configurações do LinkedIn e tente de novo.' : ''}`,
          `a resposta da IA ${JSON.stringify(resposta)}; o recado: ${r}`);
      }
      // a IA desligada
      await X.m('ia.desligar');
      await X.secao('aprendidas');
      await X.clicar('[data-tentar="perfil.cargo"]');
      const rD = await X.recado();
      caso('EM-TENTAR-IA-DESLIGADA', rD === 'Ainda não achada. A IA está desligada: ligue a IA e tente de novo.', `o recado: ${rD}`);

      // sem ação esperando: as duas pessoas saem da campanha; o cartão não existe e o aviso fechou
      const membros = await X.m('campanha.membros', { id: camp });
      await X.m('campanha.marcar', { id: camp, dentro: false, contatos: membros.map((x) => x.contato) });
      await X.secao('aprendidas');
      const nCartao = await X.pg.locator('[data-pendente]').count();
      const pend = (await X.m('aprendidas')).pendentes;
      await X.ir('avisos');
      const tAv = await X.texto('#lista-avisos');
      caso('EM-CARTAO-SEM-ACAO', nCartao === 0 && !pend.length && !tAv.includes('Uma parte da página não foi achada'), `cartões ${nCartao}; partes pendentes no motor ${pend.length}; os avisos: ${tAv.slice(0, 300)}`);
    } finally {
      await ctlM('/opcoes', { campos_mudados: [] });
      await X.fechar();
    }
  });

  // ---------- o motivo sem o envelope do programa (passo 6) ----------
  const envelope = async (X) => {
    const pessoa = (await ctlM('/pessoas', { nome: 'Davi Envelope EM', grau: 2, titulo: 'Cargo Fictício EM' })).pessoa.id;
    await X.m('contatos.importar', { texto: `https://www.linkedin-de-mentira.test/in/${pessoa}` });
    const c = (await X.m('contatos')).find((x) => x.perfil_url.includes(String(pessoa)));
    const camp = (await X.m('campanha.criar', { nome: 'Envelope EM', objetivo: 'Conversa fictícia.', passos: [{ tipo: 'convite', dias: 0 }] })).id;
    await X.m('campanha.incluir', { id: camp, contatos: [c.id] });
    // o que o motor grava com o envelope: a ação que voltou para a pessoa, a ação que falhou (a pessoa em erro), a linha da
    // falha de leitura e a linha da falha
    await X.m('ensaio.acao_com_erro', { contato: c.id, campanha: camp, tipo: 'convite', estado: 'humano', erro: 'Recusa("o perfil não mostra o botão MARCADOR-EM-ENV1")' });
    await X.m('ensaio.acao_com_erro', { contato: c.id, campanha: camp, tipo: 'convite', estado: 'falhou', membro: 'erro', erro: 'NaoAchei("o controle MARCADOR-EM-ENV2 não apareceu")' });
    await X.m('ensaio.registrar', { tipo: 'falha-leitura', campanha: camp, contato: c.id, detalhe: { acao: 1, tipo: 'visita', motivo: 'NaoCarregou("a página MARCADOR-EM-ENV3 não terminou de carregar")' } });
    await X.m('ensaio.registrar', { tipo: 'falha', campanha: camp, contato: c.id, detalhe: { acao: 2, tipo: 'convite', falha: 'Rede("a ligação MARCADOR-EM-ENV4 caiu")' } });
    const lugares = {};
    await X.ir('fila'); await X.clicar('[data-aba-fila="voltou"]').catch(() => null);
    lugares['Fila do dia'] = await X.texto('main');
    await X.ir('campanhas'); await X.clicar(`[data-campanha="${camp}"]`); await X.clicar('[data-aba="pessoas"]');
    lugares['a pessoa na campanha'] = await X.texto('main');
    await X.ir('avisos');
    lugares.Avisos = await X.texto('main');
    await X.ir('registro'); await X.pg.locator('.pilulas >> text=Acontecimentos').first().click().catch(() => null); await X.pronto();
    lugares.Registro = await X.texto('main');
    return Object.entries(lugares).map(([onde, t]) => ({ onde, envelope: ENVELOPE.test(t), marcas: ['ENV1', 'ENV2', 'ENV3', 'ENV4'].filter((k) => t.includes(`MARCADOR-EM-${k}`)) }));
  };
  await tentar('EM-MOTIVO-SEM-ENVELOPE', async () => {
    const X = await subir();
    try {
      const v = await envelope(X);
      await X.ir('fila'); await X.clicar('[data-aba-fila="voltou"]').catch(() => null);
      await X.imagem('em-03-fila-motivo-sem-envelope.png', 'main');
      caso('EM-MOTIVO-SEM-ENVELOPE', v.every((x) => !x.envelope) && v.some((x) => x.marcas.length), v.map((x) => `${x.onde}: ${x.envelope ? 'COM o envelope' : 'sem o envelope'} (motivos à vista: ${x.marcas.join(', ') || 'nenhum'})`).join('; '));
    } finally { await X.fechar(); }
  });
  await tentar('MUTANTE-M-T59', async () => {
    const X = await subir({ PROSPECCAO_MUTANTE_TELA: 'M-T59' });
    try {
      const v = await envelope(X);
      const pegou = v.some((x) => x.envelope);
      caso('MUTANTE-M-T59', pegou, `defeito plantado (o motivo com o envelope do programa): ${pegou ? 'pego' : 'NÃO pego'} (${v.filter((x) => x.envelope).map((x) => x.onde).join(', ')})`);
    } finally { await X.fechar(); }
  });

  // ---------- a linha da IA em uso com o modelo e o esforço (passo 7) ----------
  await tentar('EM-LINHA-DO-MODELO', async () => {
    const progs = path.join(tmp, 'programas-em'); fs.mkdirSync(progs, { recursive: true });
    const claude = path.join(progs, 'claude'); fs.writeFileSync(claude, CLAUDE_DE_MENTIRA); fs.chmodSync(claude, 0o755);
    const X = await subir({ PROSPECCAO_IA_PROGRAMAS: progs }, false);
    try {
      await X.m('ia.usar', { forma: 'claude' });
      // «Usar esta IA» roda numa linha à parte: espera a IA ficar em uso (até 15 s)
      for (let i = 0; i < 75 && !(await X.m('estado')).ia; i++) await X.pg.waitForTimeout(200);
      // «Testar a IA» (a linha à parte): o pedido chega ao programa de mentira com as opções que o motor manda
      await X.m('ia.testar').catch(() => null);
      const pedidos = () => (fs.existsSync(path.join(progs, 'chamadas-claude')) ? fs.readFileSync(path.join(progs, 'chamadas-claude'), 'utf8').split('\n').filter((l) => l && !l.startsWith('auth ')) : []);
      for (let i = 0; i < 75 && !pedidos().length; i++) await X.pg.waitForTimeout(200);
      await X.secao('acesso');
      const t = await X.texto('#ia-em-uso');
      await X.imagem('em-04-linha-do-modelo.png', '[data-chave="ia"]');
      const chamadas = pedidos();
      const comModelo = chamadas.some((l) => l.includes('--strict-mcp-config --model claude-sonnet-5-5 --effort high --system-prompt'));
      caso('EM-LINHA-DO-MODELO', t === 'Em uso: Claude, pela sua assinatura (modelo Sonnet 5.5, esforço alto).' && comModelo,
        `a linha: ${t}; os pedidos ao programa de mentira: ${chamadas.length} (${comModelo ? 'com o modelo e o esforço' : chamadas.slice(-1)[0] || 'nenhum'})`);
    } finally { await X.fechar(); }
  });
}
