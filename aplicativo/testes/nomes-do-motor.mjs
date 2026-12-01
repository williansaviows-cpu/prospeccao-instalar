// A conferência dos nomes da tela contra o código do motor (ordem prospeccao-tela-comunicacao-e-nomes@1, passos 2 e 3).
// Lê o código do motor (motor/src/*.rs, sem os programas de bin/ e sem os módulos de teste) e acha, por programa:
//   - todo tipo de linha que o motor grava no registro (as chamadas de `registrar(` e o INSERT direto na tabela);
//   - todo estado que uma ação pode ter (o que se grava na coluna `estado` da tabela das ações);
//   - todo tipo de aviso (as chamadas de `avisar(`).
// O primeiro argumento de cada chamada pode ser um texto, uma constante, um «se … senão …» com dois textos, ou o
// parâmetro de uma função; o parâmetro se segue até as chamadas dessa função. O que não se resolve aparece como «não
// resolvido» e faz a conferência falhar: um tipo que a conferência não vê não pode passar por nomeado.
// Depois lê, do código da tela (ui/app.js), os mapas de nomes: EVENTO (as linhas do Registro), ESTADO_ACAO (os estados
// de ação) e TIPO_AVISO (os avisos), e diz, de cada lista, quantos têm nome e quais faltam.
// Uso sozinho: node aplicativo/testes/nomes-do-motor.mjs [caminho do app.js] — sai com 1 quando falta nome.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const casaPadrao = path.join(aqui, '..', '..');

// o código do motor, sem as linhas que são só comentário e sem o módulo de teste do fim de cada arquivo
function lerMotor(casa) {
  const pasta = path.join(casa, 'motor', 'src');
  const arquivos = fs.readdirSync(pasta).filter((f) => f.endsWith('.rs')).sort();
  return arquivos.map((f) => {
    let t = fs.readFileSync(path.join(pasta, f), 'utf8');
    const teste = t.search(/\n#\[cfg\(test\)\]\s*\nmod /);
    if (teste >= 0) t = t.slice(0, teste);
    t = t.split('\n').map((l) => (/^\s*\/\//.test(l) ? '' : l)).join('\n');
    // o nome de um defeito plantado não é valor: «mutante::ativo("M-…")» vira «false» antes da leitura
    t = t.replace(/(?:crate::)?mutante::ativo\("[^"]*"\)/g, 'false');
    return { arquivo: f, t };
  });
}

// os argumentos de uma chamada que abre em `i` (o índice logo depois do «(»), separados por vírgula no nível de cima
function argumentos(t, i) {
  const args = []; let atual = ''; let fundo = 0; let aspas = false;
  for (let k = i; k < t.length; k++) {
    const c = t[k];
    if (aspas) { atual += c; if (c === '\\') { atual += t[++k]; continue; } if (c === '"') aspas = false; continue; }
    if (c === '"') { aspas = true; atual += c; continue; }
    if ('([{'.includes(c)) fundo++;
    if (')]}'.includes(c)) { if (fundo === 0) { args.push(atual.trim()); return args; } fundo--; }
    if (c === ',' && fundo === 0) { args.push(atual.trim()); atual = ''; continue; }
    atual += c;
  }
  return args;
}

function montar(casa = casaPadrao) {
  const fontes = lerMotor(casa);
  const tudo = fontes.map((x) => x.t).join('\n');
  const consts = {};
  for (const m of tudo.matchAll(/const\s+([A-Z0-9_]+)\s*:\s*&(?:'static\s+)?str\s*=\s*"([^"]*)"/g)) consts[m[1]] = m[2];
  // cada função, com a lista de parâmetros (sem o self) e onde começa
  const funcoes = [];
  for (const { arquivo, t } of fontes) {
    for (const m of t.matchAll(/\bfn\s+([a-z_0-9]+)\s*(?:<[^>]*>)?\(/g)) {
      const params = argumentos(t, m.index + m[0].length).filter((p) => p && !/^&?(mut\s+)?self$|^&'?\w*\s*self$/.test(p) && !/self$/.test(p.split(':')[0].trim()))
        .map((p) => p.split(':')[0].replace(/^mut\s+/, '').trim());
      funcoes.push({ arquivo, nome: m[1], params, ini: m.index });
    }
  }
  const funcaoEm = (arquivo, pos) => funcoes.filter((f) => f.arquivo === arquivo && f.ini < pos).sort((a, b) => b.ini - a.ini)[0];
  // os valores de um argumento: textos, constantes, ou o parâmetro seguido até as chamadas da função
  const resolver = (arg, arquivo, pos, fundo = 0) => {
    const r = { valores: [], soltos: [] };
    const lits = [...arg.matchAll(/"([^"\\]*)"/g)].map((x) => x[1]);
    if (lits.length) { r.valores.push(...lits); return r; }
    const c = arg.match(/^(?:[a-z_:]+::)?([A-Z][A-Z0-9_]+)$/);
    if (c) { if (c[1] in consts) r.valores.push(consts[c[1]]); else r.soltos.push(`${arquivo}: ${arg}`); return r; }
    const v = arg.match(/^&?([a-z_][a-z0-9_]*)$/);
    const f = v && funcaoEm(arquivo, pos);
    const idx = f ? f.params.indexOf(v[1]) : -1;
    if (idx < 0 || fundo > 4) { r.soltos.push(`${arquivo}: ${arg}`); return r; }
    let achou = 0;
    for (const { arquivo: a2, t } of fontes) {
      for (const m of t.matchAll(new RegExp(`(?<!fn\\s)\\b${f.nome}\\(`, 'g'))) {
        if (/fn\s+$/.test(t.slice(Math.max(0, m.index - 4), m.index))) continue;
        const args = argumentos(t, m.index + m[0].length);
        if (args.length <= idx) continue;
        achou++;
        const s = resolver(args[idx], a2, m.index, fundo + 1);
        r.valores.push(...s.valores); r.soltos.push(...s.soltos);
      }
    }
    if (!achou) r.soltos.push(`${arquivo}: ${arg} (parâmetro de ${f.nome} sem chamada)`);
    return r;
  };
  const chamadas = (nome) => {
    const r = { valores: new Map(), soltos: [] };
    for (const { arquivo, t } of fontes) {
      for (const m of t.matchAll(new RegExp(`\\.${nome}\\(`, 'g'))) {
        const args = argumentos(t, m.index + m[0].length);
        const s = resolver(args[0] || '', arquivo, m.index);
        for (const x of s.valores) { if (!r.valores.has(x)) r.valores.set(x, new Set()); r.valores.get(x).add(arquivo); }
        r.soltos.push(...s.soltos);
      }
    }
    return r;
  };
  const linhas = chamadas('registrar');
  // o INSERT direto na tabela do registro, com o tipo escrito no próprio comando (a migração do banco)
  for (const { arquivo, t } of fontes) {
    for (const m of t.matchAll(/INSERT INTO registro \(hora, tipo[^)]*\) VALUES \([^,]+,\s*'([a-z0-9-]+)'/g)) {
      if (!linhas.valores.has(m[1])) linhas.valores.set(m[1], new Set()); linhas.valores.get(m[1]).add(arquivo);
    }
  }
  const avisos = chamadas('avisar');
  // os estados de ação: o texto escrito no comando que muda a coluna (`UPDATE acoes SET … estado = 'x'`), o valor ligado
  // ao «?N» do mesmo comando (texto, constante ou a variável `let` logo acima), e o campo `estado` de cada ação criada
  const estados = { valores: new Map(), soltos: [] };
  const pôr = (x, arquivo) => { if (!estados.valores.has(x)) estados.valores.set(x, new Set()); estados.valores.get(x).add(arquivo); };
  for (const { arquivo, t } of fontes) {
    for (const m of t.matchAll(/"UPDATE acoes SET ([^"]*?)\bestado\s*=\s*(?:'([a-z-]+)'|\?(\d+))/g)) {
      if (m[2]) { pôr(m[2], arquivo); continue; }
      const n = Number(m[3]);
      const resto = t.slice(m.index, m.index + 1500);
      const p = resto.match(/params!\[/);
      if (!p) { estados.soltos.push(`${arquivo}: UPDATE acoes … estado = ?${n} sem params!`); continue; }
      const args = argumentos(resto, p.index + p[0].length);
      const arg = args[n - 1] || '';
      const lits = [...arg.matchAll(/"([^"\\]*)"/g)].map((x) => x[1]);
      if (lits.length) { lits.forEach((x) => pôr(x, arquivo)); continue; }
      const c = arg.match(/^(?:[a-z_:]+::)?([A-Z][A-Z0-9_]+)$/);
      if (c && c[1] in consts) { pôr(consts[c[1]], arquivo); continue; }
      const v = arg.match(/^&?([a-z_][a-z0-9_]*)$/);
      if (v) {
        const antes = t.slice(Math.max(0, m.index - 1500), m.index);
        const lets = [...antes.matchAll(new RegExp(`let\\s+${v[1]}\\s*=([^;]*);`, 'g'))];
        const ultimo = lets[lets.length - 1];
        const ls = ultimo ? [...ultimo[1].matchAll(/"([^"\\]*)"/g)].map((x) => x[1]) : [];
        if (ls.length) { ls.forEach((x) => pôr(x, arquivo)); continue; }
      }
      estados.soltos.push(`${arquivo}: UPDATE acoes … estado = ?${n} ligado a «${arg}»`);
    }
    for (const m of t.matchAll(/NovaAcao\s*\{/g)) {
      const bloco = argumentos(t, m.index + m[0].length).find((x) => /^estado\s*:/.test(x));
      if (!bloco) continue;
      const val = bloco.replace(/^estado\s*:\s*/, '');
      const lits = [...val.matchAll(/"([^"\\]*)"/g)].map((x) => x[1]);
      if (lits.length) lits.forEach((x) => pôr(x, arquivo));
      else if (/^[A-Z][A-Z0-9_]+$/.test(val) && val in consts) pôr(consts[val], arquivo);
      else if (/^[a-z_][a-z0-9_]*$/.test(val) && val !== 'estado') {
        const antes = t.slice(Math.max(0, m.index - 3000), m.index);
        const lets = [...antes.matchAll(new RegExp(`let\\s+${val}\\s*=([^;]*);`, 'g'))];
        const ultimo = lets[lets.length - 1];
        const ls = ultimo ? [...ultimo[1].matchAll(/"([^"\\]*)"|\b([A-Z][A-Z0-9_]+)\b/g)].map((x) => x[1] ?? consts[x[2]]).filter(Boolean) : [];
        // a variável que vem de um par desmontado («let (texto, estado) = match …»): o segundo valor de cada par
        const par = !ls.length && [...antes.matchAll(new RegExp(`let\\s*\\(\\s*[a-z_][a-z0-9_]*\\s*,\\s*${val}\\s*\\)\\s*=`, 'g'))].pop();
        const doPar = par ? [...antes.slice(par.index).matchAll(/\(\s*[^,()]+(?:\([^()]*\))?\s*,\s*(?:"([a-z-]+)"|([A-Z][A-Z0-9_]+))\s*\)/g)].map((x) => x[1] ?? consts[x[2]]).filter(Boolean) : [];
        if (ls.length) ls.forEach((x) => pôr(x, arquivo)); else if (doPar.length) doPar.forEach((x) => pôr(x, arquivo)); else estados.soltos.push(`${arquivo}: NovaAcao { estado: ${val} }`);
      } else if (val !== 'estado') estados.soltos.push(`${arquivo}: NovaAcao { estado: ${val} }`);
    }
  }
  // a NovaAcao montada com `estado` vindo de quem chama (criar_acao recebe a ação pronta): o próprio struct é público e
  // só é criado nos lugares acima
  return { linhas, avisos, estados };
}

// os mapas de nomes do código da tela: o objeto literal que segue `const NOME = `
export function mapaDaTela(fonte, nome) {
  const i = fonte.indexOf(`const ${nome} = {`);
  if (i < 0) return {};
  const ini = fonte.indexOf('{', i);
  let fundo = 0; let aspas = null; let k = ini;
  for (; k < fonte.length; k++) {
    const c = fonte[k];
    if (aspas) { if (c === '\\') { k++; continue; } if (c === aspas) aspas = null; continue; }
    if (c === "'" || c === '"' || c === '`') { aspas = c; continue; }
    if (c === '{') fundo++;
    if (c === '}') { fundo--; if (fundo === 0) break; }
  }
  return new Function(`return ${fonte.slice(ini, k + 1)}`)();
}

// a conferência: de cada lista do motor, quantos têm nome na tela e quais faltam
export function conferirNomes({ casa = casaPadrao, appJs = path.join(casa, 'aplicativo', 'ui', 'app.js') } = {}) {
  const motor = montar(casa);
  const fonte = typeof appJs === 'string' && appJs.endsWith('.js') ? fs.readFileSync(appJs, 'utf8') : String(appJs);
  const listas = [
    ['linhas do registro', motor.linhas, mapaDaTela(fonte, 'EVENTO')],
    ['estados de ação', motor.estados, mapaDaTela(fonte, 'ESTADO_ACAO')],
    ['tipos de aviso', motor.avisos, mapaDaTela(fonte, 'TIPO_AVISO')],
  ];
  return listas.map(([nome, achado, mapa]) => {
    const tipos = [...achado.valores.keys()].sort();
    const sem = tipos.filter((t) => !(t in mapa) || !String(Array.isArray(mapa[t]) ? mapa[t][0] : mapa[t]).trim());
    return { nome, total: tipos.length, com: tipos.length - sem.length, sem, soltos: [...new Set(achado.soltos)], tipos };
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const appJs = process.argv[2] ? path.resolve(process.argv[2]) : undefined;
  const r = conferirNomes(appJs ? { appJs } : {});
  let falhou = false;
  for (const x of r) {
    console.log(`${x.nome}: ${x.com} de ${x.total} com nome na tela${x.sem.length ? `; sem nome: ${x.sem.join(', ')}` : ''}${x.soltos.length ? `; NÃO RESOLVIDOS no código do motor: ${x.soltos.join(' | ')}` : ''}`);
    if (process.env.PROSPECCAO_NOMES_LISTAR === '1') console.log(`  ${x.tipos.join(', ')}`);
    if (x.sem.length || x.soltos.length) falhou = true;
  }
  process.exit(falhou ? 1 : 0);
}
