// A casa única das regras de aparência: lê desenho/regras.json (os papéis: letra, cor, espaço, tamanho, raio, sombra,
// transição, borda; e o catálogo de componentes), acha para cada papel o lugar medido na página de referência que ele
// nomeia (desenho/medidas/paginas/<página>.json: lugares nomeados, índice de valores e posições) e gera ui/regras.css,
// a ÚNICA folha com valores de aparência: só variáveis (--letra-…, --cor-…, --espaco-…, --tamanho-…, --raio-…,
// --sombra-…, --transicao-…, --borda-…). A folha de estilo e o programa da tela usam só var(--…).
// Sai com código 1 se um papel não tem origem medida, ou se um componente do catálogo não tem origem nem regra de uso.
// Uso: node testes/gerar-regras.mjs            (grava ui/regras.css)
//      import { resolverPapeis, cssDosPapeis } from './gerar-regras.mjs'   (o conferente e o gerador da origem)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const appPadrao = path.join(aqui, '..');

// a família do papel → a categoria do índice de valores medido (as mesmas do teste de estilo)
const CAT = { fonte: 'fonte', cor: 'cor', espaco: 'espaco', raio: 'raio', sombra: 'sombra', transicao: 'transicao', borda: 'borda' };
export const FAMILIAS = ['fonte', 'letra', 'cor', 'espaco', 'tamanho', 'raio', 'sombra', 'transicao', 'borda', 'imagem'];

function lerPaginas(app) {
  const pasta = path.join(app, 'desenho', 'medidas', 'paginas');
  const paginas = {};
  for (const f of fs.readdirSync(pasta).filter((x) => x.endsWith('.json') && !['icones.json', 'posicoes.json'].includes(x))) {
    const d = JSON.parse(fs.readFileSync(path.join(pasta, f), 'utf8'));
    paginas[d.pagina] = d;
  }
  const posicoes = JSON.parse(fs.readFileSync(path.join(pasta, 'posicoes.json'), 'utf8')).medidas;
  return { paginas, posicoes };
}

// onde o valor foi medido numa página: o lugar nomeado (entre «»), ou o elemento pela caixa; null se não foi
function acharNaPagina(p, fam, valor, posicoes) {
  if (!p) return null;
  const ind = p.indice || {};
  if (fam === 'letra') {
    const t = ind.tamanho && ind.tamanho[valor.tamanho];
    const e = ind.entrelinha && ind.entrelinha[valor.entrelinha];
    const w = ind.peso && ind.peso[valor.peso];
    // a letra precisa do tamanho, da entrelinha e do peso no MESMO lugar, ou ao menos os três na mesma página
    const junto = (p.lugares || []).find((l) => l.achado && l.estilo && l.estilo['font-size'] === valor.tamanho && l.estilo['line-height'] === valor.entrelinha && (l.estilo['font-weight'] || '400') === valor.peso);
    if (junto) return `«${junto.lugar}»`;
    return t && e && w ? `${t} (entrelinha: ${e}; peso: ${w})` : null;
  }
  if (fam === 'tamanho') {
    const n = parseFloat(valor);
    const l = (p.lugares || []).find((x) => x.achado && x.caixa && (x.caixa.l === n || x.caixa.a === n));
    if (l) return `«${l.lugar}» (${l.caixa.l}×${l.caixa.a})`;
    const pz = posicoes.find((x) => x.pagina === p.pagina && new RegExp(`(^|\\D)${String(n).replace('.', '\\.')}px`).test(x.valor));
    if (pz) return `${pz.lugar}`;
    // a caixa de um lugar medido dentro de um pseudo-elemento (o trilho, o botão redondo) ou a posição dele
    const ps = (p.lugares || []).find((x) => x.achado && x.estilo && ['left', 'top', 'width', 'height'].some((k) => x.estilo[k] === valor));
    if (ps) return `«${ps.lugar}» (${['left', 'top', 'width', 'height'].filter((k) => ps.estilo[k] === valor).join(', ')})`;
    const comoEspaco = ind.espaco && ind.espaco[valor];
    return comoEspaco ? `${comoEspaco} (a mesma medida, como espaço)` : null;
  }
  const cat = CAT[fam];
  if (ind[cat] && ind[cat][valor]) return ind[cat][valor];
  if (fam === 'cor') {
    for (const c of ['sombra', 'borda']) for (const [k, onde] of Object.entries(ind[c] || {})) if (k.includes(valor)) return `${onde} (na ${c})`;
  }
  if (fam === 'transicao') {
    for (const [k, onde] of Object.entries(ind.transicao || {})) if (k.endsWith(valor)) return `${onde} (${k})`;
  }
  if (fam === 'espaco') {
    const pz = posicoes.find((x) => x.pagina === p.pagina && x.valor.includes(valor));
    if (pz) return pz.lugar;
  }
  return null;
}

export function resolverPapeis(app = appPadrao, regrasDadas = null) {
  const regras = regrasDadas || JSON.parse(fs.readFileSync(path.join(app, 'desenho', 'regras.json'), 'utf8'));
  const { paginas, posicoes } = lerPaginas(app);
  const papeis = [];
  const semOrigem = [];
  // a imagem de fundo (a seta da caixa de escolha): o desenho de um ícone medido, na cor de um papel de cor; a folha de
  // estilo não pode pôr var() dentro do endereço da imagem, e por isso a imagem inteira é um papel daqui
  const icones = JSON.parse(fs.readFileSync(path.join(app, 'ui', 'icones.js'), 'utf8').replace(/^[\s\S]*?export const ICONES = /, '').replace(/;\s*$/, ''));
  for (const fam of FAMILIAS) {
    for (const [nome, def] of Object.entries(regras[fam] || {})) {
      if (fam === 'imagem') {
        const ic = icones[def.icone]; const cor = (regras.cor || {})[def.cor];
        const valor = ic && cor ? `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='${ic.viewBox}'>${ic.corpo.replace(/currentColor/g, cor.valor.replace(/\s/g, ''))}</svg>`).replace(/%20/g, ' ').replace(/%3D/g, '=').replace(/%2F/g, '/').replace(/%3A/g, ':').replace(/%2C/g, ',')}")` : null;
        const item = { familia: fam, nome, variavel: `--${fam}-${nome}`, valor, uso: def.uso, origem: valor ? `ícone ${def.icone} (${ic.origem}) na cor do papel --cor-${def.cor}` : null };
        papeis.push(item);
        if (!valor) semOrigem.push(`${item.variavel} (ícone ${def.icone} ou cor ${def.cor} não achados)`);
        continue;
      }
      const valor = fam === 'letra' ? { tamanho: def.tamanho, entrelinha: def.entrelinha, peso: def.peso } : def.valor;
      let onde = acharNaPagina(paginas[def.pagina], fam, valor, posicoes);
      let pagina = def.pagina;
      if (!onde) for (const [pn, p] of Object.entries(paginas)) { onde = acharNaPagina(p, fam, valor, posicoes); if (onde) { pagina = `${pn} (não ${def.pagina})`; break; } }
      const item = { familia: fam, nome, variavel: `--${fam}-${nome}`, valor, uso: def.uso, origem: onde ? `${pagina} · ${onde}` : null };
      papeis.push(item);
      if (!onde) semOrigem.push(`${item.variavel} = ${JSON.stringify(valor)} (página dita: ${def.pagina})`);
    }
  }
  const componentes = Object.entries(regras.componentes || {}).map(([nome, c]) => ({ nome, ...c }));
  const compSemOrigem = componentes.filter((c) => !c.origem || !c.quando || !Array.isArray(c.estados) || !c.funcao).map((c) => c.nome);
  return { regras, papeis, semOrigem, componentes, compSemOrigem };
}

// as variáveis: a letra vira três (-tamanho, -entrelinha, -peso)
export function cssDosPapeis(papeis) {
  const L = ['/* GERADO por `node testes/gerar-regras.mjs` a partir de desenho/regras.json (a casa única das regras de', '   aparência). Não editar à mão: cada papel aponta para o lugar medido na página de referência (ORIGEM.md, «Papéis»). */', ':root {'];
  for (const p of papeis) {
    if (p.familia === 'letra') {
      L.push(`  ${p.variavel}-tamanho: ${p.valor.tamanho};`, `  ${p.variavel}-entrelinha: ${p.valor.entrelinha};`, `  ${p.variavel}-peso: ${p.valor.peso};`);
    } else L.push(`  ${p.variavel}: ${p.valor};`);
  }
  L.push('}', '');
  return L.join('\n');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { papeis, semOrigem, componentes, compSemOrigem } = resolverPapeis();
  fs.writeFileSync(path.join(appPadrao, 'ui', 'regras.css'), cssDosPapeis(papeis));
  const com = papeis.length - semOrigem.length;
  console.log(`ui/regras.css: ${papeis.length} papéis, ${com} de ${papeis.length} com origem medida; componentes: ${componentes.length}, ${componentes.length - compSemOrigem.length} de ${componentes.length} com origem, estados e regra de uso`);
  if (semOrigem.length) console.log('sem origem:\n  ' + semOrigem.join('\n  '));
  if (compSemOrigem.length) console.log('componente sem origem, estados, função ou regra de uso: ' + compSemOrigem.join(', '));
  process.exit(semOrigem.length || compSemOrigem.length ? 1 : 0);
}
