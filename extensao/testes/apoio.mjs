// Apoio dos testes da extensão: sobe o LinkedIn de mentira em portas livres, abre um Chrome de teste
// (SEM JANELA na máquina de quem testa; com janela só na nuvem, por TESTE_COM_JANELA=1), carrega a
// extensão pelo protocolo de depuração (o mesmo caminho que a parte 1 mediu: Extensions.loadUnpacked) e
// fala com o roteiro de fundo dela. Nada aqui toca o LinkedIn de verdade nem o Chrome da pessoa: o
// Chrome de teste usa uma pasta de dados própria, temporária.
import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const AQUI = path.dirname(fileURLToPath(import.meta.url));
export const EXTENSAO = path.resolve(AQUI, '..');
export const CASA = path.resolve(EXTENSAO, '..');
export const MENTIRA = path.join(CASA, 'linkedin-de-mentira', 'servidor.py');
export const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));
const WIN = process.platform === 'win32';

export function acharChrome() {
  if (process.env.CHROME) return process.env.CHROME;
  const local = path.join(AQUI, '.navegador', 'chrome');
  if (fs.existsSync(local)) {
    for (const v of fs.readdirSync(local)) {
      const mac = path.join(local, v, 'chrome-mac-arm64', 'Google Chrome for Testing.app', 'Contents', 'MacOS', 'Google Chrome for Testing');
      const mac64 = path.join(local, v, 'chrome-mac-x64', 'Google Chrome for Testing.app', 'Contents', 'MacOS', 'Google Chrome for Testing');
      const win = path.join(local, v, 'chrome-win64', 'chrome.exe');
      for (const c of [mac, mac64, win]) if (fs.existsSync(c)) return c;
    }
  }
  const padrao = WIN ? ['C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'] : ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'];
  return padrao.find((c) => fs.existsSync(c));
}

export async function subirMentira(extra = []) {
  const py = process.env.PYTHON || (WIN ? 'python' : 'python3');
  const filho = spawn(py, ['-u', MENTIRA, '--porta-telas', '0', '--porta-controle', '0', '--vazio', ...extra], { stdio: ['ignore', 'pipe', 'pipe'] });
  let buf = ''; let erro = '';
  filho.stderr.on('data', (d) => { erro = (erro + d.toString()).slice(-2000); });
  const urls = await new Promise((ok, falha) => {
    // na máquina limpa da nuvem a primeira subida do Python pode demorar: prazo de 60 s
    const t = setTimeout(() => falha(new Error(`LinkedIn de mentira não subiu em 60 s (${py}); saída: ${buf.slice(-500)}; erro: ${erro}`)), 60000);
    filho.on('exit', (c) => { clearTimeout(t); falha(new Error(`LinkedIn de mentira saiu com ${c}: ${erro}`)); });
    filho.stdout.on('data', (d) => {
      buf += d.toString();
      const telas = /telas em (\S+)/.exec(buf); const ctl = /controle em (\S+)/.exec(buf);
      if (telas && ctl) { clearTimeout(t); ok({ telas: telas[1].replace(/\/$/, ''), controle: ctl[1].replace(/\/$/, '') }); }
    });
  });
  return { ...urls, parar: () => { try { filho.kill(); } catch (_) { /* nada */ } } };
}

export async function ctl(m, metodo, caminho, corpo) {
  const r = await fetch(m.controle + caminho, { method: metodo, headers: { 'Content-Type': 'application/json' }, body: corpo ? JSON.stringify(corpo) : undefined });
  const j = await r.json();
  if (r.status !== 200) throw new Error(`controle ${caminho}: ${r.status} ${JSON.stringify(j)}`);
  return j;
}

export async function abrirChrome({ extensao = EXTENSAO, env = {}, udd } = {}) {
  const pasta = udd || fs.mkdtempSync(path.join(os.tmpdir(), 'prospeccao-chrome-teste-'));
  const comJanela = process.env.TESTE_COM_JANELA === '1';
  const b = await puppeteer.launch({ executablePath: acharChrome(), headless: !comJanela, pipe: true, enableExtensions: true,
    userDataDir: pasta, env: { ...process.env, ...env }, args: ['--no-first-run', '--no-default-browser-check'] });
  const id = await b.installExtension(extensao);
  const alvo = await b.waitForTarget((t) => t.type() === 'service_worker' && t.url().startsWith(`chrome-extension://${id}/`), { timeout: 20000 });
  let w = await alvo.worker();
  const pessoa = (await b.pages())[0];   // a aba «da pessoa»: a que está à vista
  const fundo = async () => {
    // o roteiro de fundo pode ser parado pelo Chrome (ou recarregado pelo teste); pega o de agora, o que
    // responde (um alvo antigo pode continuar listado por um instante depois de recarregar a extensão)
    const fim = Date.now() + 20000;
    while (Date.now() < fim) {
      const alvos = b.targets().filter((x) => x.type() === 'service_worker' && x.url().startsWith(`chrome-extension://${id}/`)).reverse();
      for (const t of alvos) {
        try {
          const ww = await Promise.race([t.worker(), espera(1500).then(() => null)]);
          if (ww && await Promise.race([ww.evaluate(() => typeof executar).catch(() => null), espera(1500).then(() => null)]) === 'function') { w = ww; return w; }
        } catch (_) { /* alvo morto */ }
      }
      await espera(200);
    }
    const t = await b.waitForTarget((x) => x.type() === 'service_worker' && x.url().startsWith(`chrome-extension://${id}/`), { timeout: 40000 });
    w = await t.worker();
    return w;
  };
  const op = async (nome, args = {}) => (await fundo()).evaluate((n, a) => executar({ op: n, args: a }), nome, args);
  const js = async (f, ...a) => (await fundo()).evaluate(f, ...a);
  const fechar = async () => { try { await b.close(); } catch (_) { /* nada */ } try { fs.rmSync(pasta, { recursive: true, force: true }); } catch (_) { /* nada */ } };
  return { b, id, pessoa, op, js, fechar, pasta };
}

// a aba de trabalho da extensão: mostrar uma vez (como a pessoa clicaria nela) e voltar à aba da pessoa
export async function mostrarAbaUmaVez(c) {
  const st = await c.op('estado_da_aba');
  if (!st.aba) throw new Error('sem aba de trabalho');
  await c.js((id) => chrome.tabs.update(id, { active: true }), st.aba);
  await espera(700);
  await c.pessoa.bringToFront();
  await espera(300);
  return st.aba;
}

export function elencoPadrao() {
  return {
    conta: { nome: 'Conta Fictícia', id: 'conta-ficticia' }, limpar: true,
    pessoas: [
      { nome: 'Ana Fictícia', grau: 1, titulo: 'Diretora fictícia grupo ensaio', sobre: 'MARCADOR-ANA', destaques: ['Destaque fictício'], servicos: ['Serviço fictício'], publicacoes: ['Publicação fictícia de Ana.'] },
      { nome: 'Bruno Exemplo', grau: 1, titulo: 'Gerente fictício grupo ensaio', sobre: 'MARCADOR-BRUNO' },
      { nome: 'Carla Modelo', grau: 2, titulo: 'Sócia fictícia grupo ensaio', sobre: 'MARCADOR-CARLA' },
      { nome: 'Davi Teste', grau: 3, titulo: 'Analista fictício', sobre: 'MARCADOR-DAVI' },
    ],
  };
}
