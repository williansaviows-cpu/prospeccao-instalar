// A tabela de antes e depois da medida do lugar de cada coisa (ordem prospeccao-desenho-lugar-de-cada-coisa@1), por tela e
// estado, com as listas cheias e vazias (os estados `vazia/…`). Uso: node testes/resumir-lugar.mjs <antes.json> <depois.json>
import fs from 'node:fs';
import { COLUNAS_DO_LUGAR, numerosDoLugar } from './medir-lugar.mjs';
const [a, d] = process.argv.slice(2).map((f) => JSON.parse(fs.readFileSync(f, 'utf8')));
const porEstado = (l) => Object.fromEntries(l.estados.filter((e) => e.lugar).map((e) => [e.estado, numerosDoLugar(e.lugar)]));
const A = porEstado(a); const D = porEstado(d);
const nomes = [...new Set([...Object.keys(A), ...Object.keys(D)])];
const soma = (o, ks) => Object.fromEntries(COLUNAS_DO_LUGAR.map((c) => [c, ks.reduce((n, k) => n + ((o[k] || {})[c] || 0), 0)]));
console.log(`| tela e estado | ${COLUNAS_DO_LUGAR.join(' | ')} |`);
console.log(`|---|${COLUNAS_DO_LUGAR.map(() => '---').join('|')}|`);
for (const n of nomes) console.log(`| ${n} | ${COLUNAS_DO_LUGAR.map((c) => `${A[n] ? A[n][c] : '–'} → ${D[n] ? D[n][c] : '–'}`).join(' | ')} |`);
for (const [rot, f] of [['todas', () => true], ['fora da Ajuda', (k) => k !== 'ajuda'], ['listas cheias', (k) => !k.startsWith('vazia/')], ['listas vazias', (k) => k.startsWith('vazia/')]]) {
  const ka = Object.keys(A).filter(f); const kd = Object.keys(D).filter(f);
  const sa = soma(A, ka); const sd = soma(D, kd);
  console.log(`| **${rot} (${ka.length} → ${kd.length})** | ${COLUNAS_DO_LUGAR.map((c) => `${sa[c]} → ${sd[c]}`).join(' | ')} |`);
}
