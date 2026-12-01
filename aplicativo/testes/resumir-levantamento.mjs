// Resume o levantamento por programa (desenho/telas/rodada2/levantamento-antes.json e -depois.json, gravados pelo bloco
// testes/desenho-regras.mjs) em números, tela por tela, e compara antes e depois (ordem
// prospeccao-desenho-telas-nomes-e-textos@2): elementos por papel, controles com o que cada um chama, separadores com o
// que unem, lugares em que uma coisa se faz por mais de um controle, palavras de explicação e aspas angulares; e, com os
// dois arquivos, quantas funções de antes continuam alcançáveis depois (N de M). Só lê; imprime e, com
// PROSPECCAO_RESUMO_SAIDA=<arquivo>, grava o resumo em JSON.
// Uso: node testes/resumir-levantamento.mjs [antes.json] [depois.json]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const app = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const pasta = path.join(app, 'desenho', 'telas', 'rodada2');
const [arqAntes = path.join(pasta, 'levantamento-antes.json'), arqDepois = path.join(pasta, 'levantamento-depois.json')] = process.argv.slice(2);
const ler = (a) => (fs.existsSync(a) ? JSON.parse(fs.readFileSync(a, 'utf8')) : null);

export function resumir(lev) {
  const telas = {};
  const total = { elementos: 0, controles: 0, explicacao_palavras: 0, aspas: 0, separadores: 0, duplicados: 0, papeis: {}, sinais: {} };
  for (const e of lev.estados || []) {
    if (e.erro) { telas[e.estado] = { erro: e.erro }; continue; }
    const papeis = {};
    for (const b of e.blocos || []) papeis[b.papel] = (papeis[b.papel] || 0) + 1;
    const explic = (e.blocos || []).filter((b) => b.papel === 'explicacao').reduce((s, b) => s + b.palavras, 0);
    const aspas = (e.blocos || []).filter((b) => b.papel !== 'texto-de-quem-usa').reduce((s, b) => s + b.aspas, 0);
    const sinais = {};
    for (const s of e.separadores || []) sinais[s.sinal] = (sinais[s.sinal] || 0) + 1;
    const t = {
      elementos: (e.blocos || []).length + (e.clicaveis || []).length,
      controles: (e.clicaveis || []).length,
      controles_sem_funcao: (e.clicaveis || []).filter((c) => !c.faz && c.forma !== 'campo' && c.forma !== 'item-de-navegacao' && c.forma !== 'aba').length,
      papeis, explicacao_palavras: explic, aspas, separadores: (e.separadores || []).length, sinais,
      duplicados: (e.duplicados || []).map((d) => `${d.faz} por ${d.componentes.join(' e ')} (${d.controles} controles)`),
    };
    telas[e.estado] = t;
    total.elementos += t.elementos; total.controles += t.controles; total.explicacao_palavras += explic; total.aspas += aspas;
    total.separadores += t.separadores; total.duplicados += t.duplicados.length;
    for (const [k, v] of Object.entries(papeis)) total.papeis[k] = (total.papeis[k] || 0) + v;
    for (const [k, v] of Object.entries(sinais)) total.sinais[k] = (total.sinais[k] || 0) + v;
  }
  return { telas, total };
}

// as funções que os controles chamam (pedido ao motor, área aberta, modal), juntas de todas as telas
export function funcoes(lev) {
  const f = new Set();
  for (const e of lev.estados || []) for (const c of e.clicaveis || []) for (const x of (c.faz || '').split('; ').filter(Boolean)) if (/^(pedido|abre|modal) /.test(x)) f.add(x);
  return f;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const antes = ler(arqAntes); const depois = ler(arqDepois);
  const saida = {};
  for (const [nome, lev] of [['antes', antes], ['depois', depois]]) {
    if (!lev) continue;
    const r = resumir(lev); saida[nome] = r;
    console.log(`\n== ${nome} (${lev.ui || ''}, ${lev.hora || ''})`);
    for (const [tela, t] of Object.entries(r.telas)) {
      if (t.erro) { console.log(`${tela}: sem levantar (${t.erro})`); continue; }
      console.log(`${tela}: ${t.elementos} elementos (${t.controles} controles, ${t.controles_sem_funcao} sem função lida); papéis ${JSON.stringify(t.papeis)}; explicação ${t.explicacao_palavras} palavras; aspas ${t.aspas}; separadores ${t.separadores} ${JSON.stringify(t.sinais)}; duas formas: ${t.duplicados.length ? t.duplicados.join(' | ') : 'nenhuma'}`);
    }
    console.log(`TOTAL ${nome}: ${JSON.stringify(r.total)}`);
  }
  if (antes && depois) {
    const fa = funcoes(antes); const fd = funcoes(depois);
    // a seção de Regras aberta por um link (abre regras › X) continua alcançável pela coluna das seções de Regras (vista
    // secaoRegras), quando a seção X foi levantada depois
    const estadosDepois = new Set((depois.estados || []).filter((e) => !e.erro).map((e) => e.estado));
    const colunaDeRegras = (depois.estados || []).some((e) => (e.clicaveis || []).some((c) => (c.faz || '').split('; ').includes('vista secaoRegras')));
    const pelaColuna = (x) => { const m = /^abre regras › (.+)$/.exec(x); return m && colunaDeRegras && estadosDepois.has(`regras-${m[1]}`); };
    const faltam = [...fa].filter((x) => !fd.has(x) && !pelaColuna(x));
    const viaColuna = [...fa].filter((x) => !fd.has(x) && pelaColuna(x));
    if (viaColuna.length) console.log(`alcançáveis pela coluna das seções de Regras: ${viaColuna.join(', ')}`);
    console.log(`\nfunções de antes alcançáveis depois: ${fa.size - faltam.length} de ${fa.size}${faltam.length ? `; faltam: ${faltam.join(', ')}` : ''}`);
    console.log(`funções novas depois: ${[...fd].filter((x) => !fa.has(x)).join(', ') || 'nenhuma'}`);
    saida.funcoes = { antes: [...fa].sort(), depois: [...fd].sort(), faltam };
  }
  if (process.env.PROSPECCAO_RESUMO_SAIDA) fs.writeFileSync(process.env.PROSPECCAO_RESUMO_SAIDA, JSON.stringify(saida, null, 1));
}
