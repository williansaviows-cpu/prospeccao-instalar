// Gera desenho/origem.json (a casa única dos valores visuais que o teste de estilo confere) e
// desenho/ORIGEM.md, versão 2: cada valor aponta para a página de referência e o lugar nela.
// Entradas:
//   desenho/telas/estilos-usados.json — todo valor de estilo computado nas telas, com o primeiro elemento
//     onde aparece (gravado por `PROSPECCAO_COLETAR=1 node testes/percorrer-telas.mjs`);
//   desenho/medidas/paginas/*.json — as medidas das dez páginas (testes/recortar-medidas.mjs): lugares
//     nomeados e o índice valor → lugar;
//   desenho/medidas/paginas/posicoes.json — pseudo-elementos e posições tiradas da diferença entre caixas;
//   desenho/excecoes.json — o que não tem medida, dito como IMPOSTA PELO NAVEGADOR ou SUPOSTO, com o porquê.
// Sai com código 1 se um valor usado não tem origem nem exceção declarada, ou se um número com unidade da
// folha de estilo não aparece em nenhuma medida.
// Uso: node testes/gerar-origem.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolverPapeis } from './gerar-regras.mjs';

const app = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const d = (...p) => path.join(app, 'desenho', ...p);
const usados = JSON.parse(fs.readFileSync(d('telas', 'estilos-usados.json'), 'utf8'));
const pastaPag = d('medidas', 'paginas');
const ORDEM = ['minha-rede', 'convites-recebidos', 'convites-enviados', 'conexoes', 'mensagens', 'notificacoes', 'configuracoes', 'busca-pessoas', 'inicio', 'perfil', 'modal-confirmacao'];
const paginas = ORDEM.map((p) => JSON.parse(fs.readFileSync(path.join(pastaPag, `${p}.json`), 'utf8')));
const posicoes = JSON.parse(fs.readFileSync(path.join(pastaPag, 'posicoes.json'), 'utf8')).medidas;
const excecoes = JSON.parse(fs.readFileSync(d('excecoes.json'), 'utf8')).valores;
// os números com unidade moram só na casa das regras (ui/regras.css, gerada de desenho/regras.json); a folha de estilo
// só usa var(--…), e o que ela ainda tiver de número também tem de ter medida
const css = ['regras.css', 'estilo.css'].map((f) => fs.readFileSync(path.join(app, 'ui', f), 'utf8')).join('\n').replace(/\/\*[\s\S]*?\*\//g, '');
// os papéis da casa única: cada um com o valor e o lugar medido (ordem prospeccao-desenho-regras-e-componentes@1)
const { papeis, semOrigem: papeisSemOrigem, componentes, compSemOrigem } = resolverPapeis(app);
const valorDaVar = Object.fromEntries(papeis.flatMap((p) => (p.familia === 'letra' ? [[`${p.variavel}-tamanho`, p.valor.tamanho], [`${p.variavel}-entrelinha`, p.valor.entrelinha], [`${p.variavel}-peso`, p.valor.peso]] : [[p.variavel, p.valor]])));
const resolver = (v) => v.replace(/var\((--[a-z0-9-]+)\)/g, (m, n) => valorDaVar[n] || m);

// onde cada área da tela copia (para dizer qual página procurar primeiro)
const valores = [];
const semOrigem = [];
for (const [cat, mapa] of Object.entries(usados)) {
  for (const [valor, elemento] of Object.entries(mapa)) {
    const fontes = [];
    for (const p of paginas) {
      const onde = p.indice[cat] && p.indice[cat][valor];
      if (onde) fontes.push({ p: p.pagina, onde, nomeado: onde.startsWith('«') });
    }
    fontes.sort((a, b) => Number(b.nomeado) - Number(a.nomeado));
    if (!fontes.length && cat === 'espaco') { const pz = posicoes.find((x) => x.valor.startsWith(valor) || x.valor.includes(` ${valor}`)); if (pz) fontes.push({ p: pz.pagina, onde: pz.lugar, nomeado: true }); }
    const exc = excecoes.find((x) => x.prop === cat && x.valor === valor);
    if (fontes.length) valores.push({ prop: cat, valor, uso: elemento, fonte: fontes.slice(0, 2).map((f) => `${f.p} · ${f.onde}`).join('; ') });
    else if (exc) valores.push({ prop: cat, valor, uso: elemento, fonte: exc.fonte });
    else semOrigem.push(`${cat} = ${valor} (em ${elemento})`);
  }
}
// cada valor de papel entra na lista do que o teste de estilo aceita, com a origem do papel (a transição, pela forma que
// o navegador devolve: «propriedade duração curva», lida das declarações da folha com os papéis resolvidos)
const CAT_DO_PAPEL = { fonte: 'fonte', cor: 'cor', espaco: 'espaco', raio: 'raio', sombra: 'sombra', borda: 'borda' };
for (const p of papeis) {
  if (!p.origem) continue;
  const add = (prop, valor) => { if (!valores.some((v) => v.prop === prop && v.valor === valor)) valores.push({ prop, valor, uso: `papel ${p.variavel}`, fonte: p.origem }); };
  if (p.familia === 'letra') { add('tamanho', p.valor.tamanho); add('entrelinha', p.valor.entrelinha); add('peso', p.valor.peso); }
  else if (CAT_DO_PAPEL[p.familia]) add(CAT_DO_PAPEL[p.familia], p.valor);
}
for (const m of css.matchAll(/transition\s*:\s*([^;]+);/g)) {
  for (const parte of resolver(m[1]).split(/,\s*(?=[a-z-]+\s+[\d.]+m?s)/).map((x) => x.trim())) {
    const pp = papeis.find((p) => p.familia === 'transicao' && parte.endsWith(p.valor));
    const forma = /^\d/.test(parte) ? `all ${parte}` : parte;
    if (pp && !valores.some((v) => v.prop === 'transicao' && v.valor === forma)) valores.push({ prop: 'transicao', valor: forma, uso: `papel ${pp.variavel}`, fonte: pp.origem });
  }
}
// o que só a folha declara e o teste não lê por elemento (estados das pílulas e botões já entram pelo
// estado forçado): mantém também as exceções declaradas, para a tabela ser a lista completa
for (const x of excecoes) if (!valores.some((v) => v.prop === x.prop && v.valor === x.valor)) valores.push({ prop: x.prop, valor: x.valor, uso: x.uso || 'declarado', fonte: x.fonte });
valores.sort((a, b) => a.prop.localeCompare(b.prop) || a.valor.localeCompare(b.valor));

// medidas de caixa: cada número com unidade da folha que não é um valor de estilo acima vem de uma caixa
// medida (largura ou altura de um lugar nomeado) ou de posicoes.json
const textoValores = JSON.stringify(valores);
const numeros = [...new Set([...css.matchAll(/(?<![\w.(,-])(\d+(?:\.\d+)?)(px|s)\b/g)].map((m) => m[1] + m[2]))];
const medidas_de_caixa = [];
const semMedida = [];
for (const n of numeros) {
  if (papeis.some((p) => p.origem && JSON.stringify(p.valor).includes(n))) continue;
  if (textoValores.includes(`"${n}"`) || textoValores.includes(` ${n} `) || textoValores.includes(` ${n}"`) || textoValores.includes(`"${n} `)) continue;
  const num = Number(n.replace(/px|s/, ''));
  let achou = null;
  for (const p of paginas) {
    for (const l of p.lugares) if (l.achado && (l.caixa.l === num || l.caixa.a === num)) { achou = `${p.pagina} · «${l.lugar}» (${l.caixa.l}×${l.caixa.a})`; break; }
    if (achou) break;
  }
  if (!achou) { const pz = posicoes.find((x) => x.valor.includes(n)); if (pz) achou = `${pz.pagina} · ${pz.lugar}`; }
  if (achou) medidas_de_caixa.push({ o_que: n, valor: n, fonte: achou });
  else semMedida.push(n);
}
for (const pz of posicoes) medidas_de_caixa.push({ o_que: pz.o_que, valor: pz.valor, fonte: `${pz.pagina} · ${pz.lugar}` });

const icones = Object.entries(JSON.parse(fs.readFileSync(path.join(app, 'ui', 'icones.js'), 'utf8').replace(/^[\s\S]*?export const ICONES = /, '').replace(/;\s*$/, '')))
  .filter(([id]) => fs.readFileSync(path.join(app, 'ui', 'app.js'), 'utf8').includes(`'${id}'`) || fs.readFileSync(path.join(app, 'ui', 'index.html'), 'utf8').includes(`'${id}'`))
  .map(([id, v]) => ({ icone: id, fonte: v.origem }));

const o = {
  _leia: 'Casa única dos valores visuais da tela (versão 2, cópia da montagem do LinkedIn página por página). GERADO por testes/gerar-origem.mjs; não editar à mão. Cada valor aponta para a página de referência (cópia local do gerente, fora do repositório) e o lugar nela; as medidas sem texto estão em desenho/medidas/paginas/. O teste testes/percorrer-telas.mjs confere cada estilo computado da tela contra «valores».',
  arquivos: Object.fromEntries(ORDEM.map((p, k) => [p, `medidas/paginas/${p}.json (${paginas[k].copia.startsWith('vigésima') ? paginas[k].copia : `cópia ${p}.html da caixa do gerente, aberta no navegador sem janela em 20/11/2026, janela 1280×900`})`])),
  valores, medidas_de_caixa, icones,
};
fs.writeFileSync(d('origem.json'), JSON.stringify(o, null, 1) + '\n');

const semMed = (f) => /^(SUPOSTO|IMPOSTA PELO NAVEGADOR|DIFERENTE DA MEDIDA)/.test(f);
const M = valores.length + medidas_de_caixa.length + icones.length;
const N = [...valores, ...medidas_de_caixa, ...icones].filter((v) => !semMed(v.fonte)).length;
const esc = (s) => String(s).replace(/\|/g, '\\|');
const L = [];
L.push('# Origem de cada valor visual da tela (versão 2)', '');
L.push('> GERADO por `node testes/gerar-origem.mjs` a partir das medidas das dez páginas de referência; a casa dos valores é `desenho/origem.json`. Não editar à mão.');
L.push('> Regra do operador (D76): cópia o mais fiel possível do desenho do LinkedIn, formas de botão e o resto; a montagem também é copiada, página por página. As páginas de referência são cópias locais na caixa do gerente e não entram no repositório; aqui só entram as medidas, sem nenhum texto.', '');
L.push(`**Contagem:** ${M} valores (${valores.length} de estilo, ${medidas_de_caixa.length} medidas de caixa e posição, ${icones.length} ícones); **${N} de ${M} com origem medida** numa página de referência. Os ${M - N} sem medida própria estão marcados IMPOSTA PELO NAVEGADOR ou SUPOSTO, com o porquê.`, '');
L.push(`**Valores usados na tela sem origem nem exceção:** ${semOrigem.length ? 'FALHOU: ' + semOrigem.join('; ') : 'nenhum.'}`);
L.push(`**Números da folha de estilo sem medida:** ${semMedida.length ? 'FALHOU: ' + semMedida.join(', ') : 'nenhum.'}`, '');
L.push('## Qual página cada área copia', '');
L.push('| área | página de referência | o que se copiou |', '|---|---|---|');
for (const [a, p, q] of [
  ['barra do topo', 'barra global (todas as páginas; medida em minha-rede)', 'altura 52, marca 34, busca 280×34 redonda, itens 80×52 com ícone 24 e rótulo 12px, traço preto de 2px no escolhido, selo vermelho, divisa e item largo à direita'],
  ['Fila do dia', 'convites-recebidos e convites-enviados', 'cabeçalho «Gerenciar convites» 18px com engrenagem, abas verdes, faixa de pílulas, linha de convite (foto 72, linha 12px, frase 16px com nome em negrito, «Ignorar» e «Aceitar» à direita), caixa da nota do convite enviado'],
  ['Campanhas', 'minha-rede (coluna de gerenciar) e busca-pessoas (lista de pessoas)', 'coluna 312 «Gerenciar…» com itens 48, cartão das abas, cabeça de lista 16px com «Exibir tudo»; a lista de pessoas como resultado de busca (foto 48, nome 16/600, grau, cargo, local, linha 12px) com a caixa de seleção'],
  ['Contatos', 'conexoes', 'cartão 792 com «N conexões» 18px, «Classificar por», campo «Pesquisar nome», linha 8×24 com foto 72, nome 16/600, cargo, linha cinza e botão de contorno 14px'],
  ['Conversas', 'mensagens', 'cartão 782 + coluna 322, cabeça «Mensagens» com campo azul-claro, pílulas verdes, lista 312 com item escolhido (fundo azul-claro e faixa verde de 4px), conversa com grupos (nome, hora 12px, balões com recuo de 56) e a caixa de escrever bege'],
  ['Regras', 'configuracoes', 'coluna lateral branca 240 com título 30px e itens 64 (escolhido verde com barra de 4px), cartões 720 com borda, título 20px, linhas 16px com valor cinza à direita'],
  ['modal de confirmação', 'modal-confirmacao (vigésima terceira medida: o modal de verdade «Retirar convite», janela 564×507)', 'fundo escuro atrás, caixa branca de 320 com raio 8 e sombra, cabeçalho de 50 com título 20/25 peso 600 e linha de baixo, botão de fechar 32×32 a 12 do topo e da direita, texto 12/15, «Cancelar» de contorno e o ato preenchido à direita, 8 entre eles; NÃO medido (dito em modal-confirmacao.json, «nao_medido»): a posição em janela grande, o recuo do corpo e da linha dos botões fora da direita, o efeito ao passar o mouse'],
  ['Registro e Avisos', 'notificacoes', 'três colunas 216 / 552 / 312, cartão das pílulas, linhas 16×12×16×24 com foto 48, texto 14/20, hora 12px, «Via…» 12px, item «Gerenciar notificações» com flecha'],
]) L.push(`| ${a} | ${p} | ${q} |`);
L.push('', '## Papéis (a casa única das regras: `desenho/regras.json`, gerada em `ui/regras.css` por `testes/gerar-regras.mjs`)', '');
L.push(`**${papeis.length - papeisSemOrigem.length} de ${papeis.length} papéis com origem medida.** A folha de estilo e o programa da tela só usam estes papéis (var(--…)); o conferente das regras (testes/conferir-regras.mjs) barra valor escrito fora daqui.`, '');
L.push('| papel (variável) | valor | quando se usa | de onde saiu (página · lugar) |', '|---|---|---|---|');
for (const p of papeis) L.push(`| \`${p.variavel}\` | \`${esc(p.familia === 'letra' ? `${p.valor.tamanho} / ${p.valor.entrelinha} / ${p.valor.peso}` : p.valor)}\` | ${esc(p.uso)} | ${esc(p.origem || 'SEM ORIGEM')} |`);
if (componentes.length) {
  L.push('', '## Componentes (o catálogo fechado: `desenho/regras.json`, «componentes»; cada um montado por uma função só em `ui/app.js`)', '');
  L.push('| componente | função | estados | quando se usa | de onde saiu |', '|---|---|---|---|---|');
  for (const c of componentes) L.push(`| ${esc(c.nome)} | \`${esc(c.funcao || '')}\` | ${esc((c.estados || []).join(', '))} | ${esc(c.quando || '')} | ${esc(c.origem || 'SEM ORIGEM')} |`);
}
L.push('', '## Valores de estilo', '', '| propriedade | valor | onde se usa (primeiro elemento) | de onde saiu (página · lugar) |', '|---|---|---|---|');
for (const v of valores) L.push(`| ${v.prop} | \`${esc(v.valor)}\` | ${esc(v.uso)} | ${esc(v.fonte)} |`);
L.push('', '## Medidas de caixa e posição', '', '| o quê | valor | de onde saiu |', '|---|---|---|');
for (const v of medidas_de_caixa) L.push(`| ${esc(v.o_que)} | ${esc(v.valor)} | ${esc(v.fonte)} |`);
L.push('', '## Ícones (desenho vetorial medido, sem mudança; `ui/icones.js` é gerado por `testes/gerar-icones.mjs`)', '', '| ícone | de onde saiu |', '|---|---|');
for (const v of icones) L.push(`| \`${v.icone}\` | ${esc(v.fonte)} |`);
L.push('', '## Como a tabela se faz e se confere', '');
L.push('1. `node testes/medir-paginas.mjs <cópias> <pasta fora do repositório>` abre as dez cópias e mede tudo (com os textos; fica fora do repositório).');
L.push('2. `node testes/recortar-medidas.mjs <pasta da medição> <cópias>` grava em `desenho/medidas/paginas/` só caixas e estilos dos lugares nomeados e o índice de valores, sem texto, e os ícones pelo id.');
L.push('3. `PROSPECCAO_COLETAR=1 node testes/percorrer-telas.mjs` percorre as telas e grava em `desenho/telas/estilos-usados.json` todo valor computado.');
L.push('4. Este gerador liga cada valor usado a uma página e um lugar onde o mesmo valor foi medido; o que não acha precisa estar em `desenho/excecoes.json`, com o porquê, ou o gerador falha.');
L.push('5. `node testes/percorrer-telas.mjs` confere de novo todo estilo computado (parado, ao passar o mouse e ao clicar) contra «valores» e planta uma sombra e uma cor vermelha, que têm de ser pegas.');
L.push('', 'Limite dito: a ligação é por valor igual numa página medida; o «lugar» mostra onde o LinkedIn usa aquele valor, que nem sempre é o mesmo papel do elemento da tela (por exemplo, um espaço de 12px). A montagem de cada área está na tabela «Qual página cada área copia» e nos comentários de `ui/estilo.css`.');
fs.writeFileSync(d('ORIGEM.md'), L.join('\n') + '\n');
console.log(`ORIGEM.md: ${N} de ${M} com origem medida; valores usados sem origem: ${semOrigem.length}; números sem medida: ${semMedida.length}`);
if (semOrigem.length) console.log('sem origem:\n  ' + semOrigem.join('\n  '));
if (semMedida.length) console.log('números sem medida: ' + semMedida.join(', '));
if (papeisSemOrigem.length) console.log('papéis sem origem: ' + papeisSemOrigem.join('; '));
if (compSemOrigem.length) console.log('componentes sem origem: ' + compSemOrigem.join('; '));
process.exit(semOrigem.length || semMedida.length || papeisSemOrigem.length || compSemOrigem.length ? 1 : 0);
