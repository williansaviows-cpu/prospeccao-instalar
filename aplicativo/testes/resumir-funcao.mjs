// Os números da medida da função (testes/medir-funcao.mjs), tela por tela, antes e depois (ordem
// prospeccao-desenho-cortes-e-funcao@1, passos A e 7). Uso: node testes/resumir-funcao.mjs <antes.json> [<depois.json>]
import fs from 'node:fs';
import { numerosDaFuncao } from './medir-funcao.mjs';
const [a, d] = process.argv.slice(2).map((f) => JSON.parse(fs.readFileSync(f, 'utf8')));
const COLS = ['ajuda_junto', 'itens_com_texto_repetido', 'linhas_de_dado_ausente', 'dados_iguais_em_todos', 'sem_conteudo', 'campos_sem_nome', 'valores_duas_vezes', 'texto_de_programa', 'fora_do_cartao', 'frases_com_verbo', 'frases_sem_funcao', 'palavras_de_explicacao'];
const porEstado = (L) => Object.fromEntries((L ? L.estados : []).map((e) => [e.estado, numerosDaFuncao(e.funcao)]));
const A = porEstado(a), D = porEstado(d);
const nomes = [...new Set([...Object.keys(A), ...Object.keys(D)])];
console.log(`| tela e estado | ${COLS.join(' | ')} |`); console.log(`|---|${COLS.map(() => '---').join('|')}|`);
const soma = (X, c, ns) => ns.reduce((n, k) => n + ((X[k] && X[k][c]) || 0), 0);
for (const k of nomes) console.log(`| ${k} | ${COLS.map((c) => `${A[k] ? A[k][c] : '—'}${d ? ` → ${D[k] ? D[k][c] : '—'}` : ''}`).join(' | ')} |`);
const comuns = nomes.filter((k) => A[k] && (!d || D[k]));
console.log(`| **todas (${comuns.length})** | ${COLS.map((c) => `${soma(A, c, comuns)}${d ? ` → ${soma(D, c, comuns)}` : ''}`).join(' | ')} |`);
const semAjuda = comuns.filter((k) => k !== 'ajuda');
console.log(`| **fora da Ajuda (${semAjuda.length})** | ${COLS.map((c) => `${soma(A, c, semAjuda)}${d ? ` → ${soma(D, c, semAjuda)}` : ''}`).join(' | ')} |`);
