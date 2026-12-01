// O bloco da junção 18 do ensaio da tela (ordem prospeccao-juncao-18@1): o que a junção 18 mudou e a tela mostra. A
// campanha criada pela IA com texto num passo de visita e de convite (décimo primeiro acréscimo (ba)): a tela cria a
// campanha e diz, no recado, o que foi ajustado. Numa instalação só dele (pasta de dados temporária), com a IA de mentira
// da tela (`ia-de-mentira.sh`, que com «MARCADOR-J18-VISITA» na descrição devolve a proposta com texto na visita e no
// convite). Chamado por percorrer-telas.mjs, também sozinho (PROSPECCAO_SO_JUNCAO18=1). Cada conferência é um caso `J18-…`.
import path from 'node:path';
import fs from 'node:fs';
import { spawn } from 'node:child_process';

export async function blocoJuncao18({ browser, tmp, pTelas, pCtl, procs, caso, portaLivre, esperarPorta, app, aqui }) {
  const iaSh = path.join(tmp, 'ia-de-mentira-j18.sh'); fs.copyFileSync(path.join(aqui, 'ia-de-mentira.sh'), iaSh);
  const ia = JSON.stringify({ comando: ['/bin/sh', iaSh], forma: 'texto', entrada: 'stdin', tempo_limite: 30 });
  const p = await portaLivre();
  const pr = spawn(path.join(process.env.PROSPECCAO_ALVO || path.join(app, 'target'), 'debug', 'ponte-de-ensaio'), [String(p)], {
    env: { ...process.env, PROSPECCAO_DADOS: path.join(tmp, 'dados-j18'), PROSPECCAO_MENTIRA_TELAS: `http://127.0.0.1:${pTelas}`, PROSPECCAO_MENTIRA_CONTROLE: `http://127.0.0.1:${pCtl}`, PROSPECCAO_IA_ENSAIO: ia },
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
  try {
    await pg.goto(base); await pronto();
    await clicar('.menu-item[data-area="campanhas"]');
    await clicar('#nova-campanha');
    await pg.fill('#auto-descricao', 'Descrição MARCADOR-J18-VISITA: apresentar um serviço fictício.');
    await pg.fill('#auto-publico', 'Sócios de empresas fictícias');
    await pg.fill('#auto-regiao', 'Cidade Fictícia');
    await clicar('#criar-automatica');
    const recado = ((await pg.locator('#recado').first().textContent({ timeout: 4000 }).catch(() => '')) || '').replace(/\s+/g, ' ').trim();
    const camp = (await m('campanhas')).find((c) => String(c.nome).includes('MARCADOR-J18-AUTO'));
    const passos = camp && Array.isArray(camp.passos) ? camp.passos : [];
    const certo = !!camp && !camp.ligada && passos.length === 3 && passos[0].tipo === 'visitar' && !passos[0].texto && passos[1].tipo === 'convite'
      && String(passos[1].nota || '').includes('MARCADOR-J18-C') && !passos[1].texto;
    caso('J18-CAMPANHA-IA-AJUSTE', certo && /passo 1 \(visita\)/.test(recado) && /passo 2 \(convite\)/.test(recado) && /Campanha proposta pela IA e criada desligada/.test(recado),
      camp ? `criada, ${camp.ligada ? 'LIGADA' : 'desligada'}, com ${passos.length} passos (visita ${passos[0] && passos[0].texto ? 'COM texto' : 'sem texto'}; convite com a nota ${passos[1] ? passos[1].nota : ''}); o recado: ${recado}`
        : `a campanha não foi criada; o recado: ${recado}`);
  } catch (e) {
    caso('J18-CAMPANHA-IA-AJUSTE', false, `o passo pela tela não deu certo: ${String(e.message || e).split('\n')[0].slice(0, 220)}`);
  } finally {
    await pg.close().catch(() => null);
    pr.kill('SIGTERM'); await new Promise((ok) => pr.once('exit', ok));
  }
}
