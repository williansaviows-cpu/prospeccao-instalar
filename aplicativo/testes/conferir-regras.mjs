// O conferente das regras de desenho (ordem prospeccao-desenho-regras-e-componentes@1), chamado pelo bloco
// testes/desenho-regras.mjs, que roda dentro do ensaio da tela. Confere, e falha (um caso `DR-…` por regra):
//   R1 valor de aparência escrito fora da casa das regras (ui/estilo.css e ui/app.js só com var(--…)), e ui/regras.css
//      diferente do que desenho/regras.json gera (mão na folha gerada);
//   R2 papel ou componente sem origem medida (ou sem estados e regra de uso), e papel usado que não existe;
//   R3 elemento clicável montado sem passar pelo catálogo (na tela: sem data-componente do catálogo; no código:
//      h('button' …), h('input' …), h('select' …), h('textarea' …) ou h('a' …) fora das funções do catálogo);
//   R4 elemento clicável sem forma de clicável PARADO (só texto sem a cor de ação, sem fundo, sem contorno);
//   R5 texto de leitura abaixo de 14px (12px só no número do selo);
//   R6 um mesmo tipo de estado com duas formas (ligar e desligar por botão quando há interruptor; linha que leva a
//      outro lugar sem a seta).
// Cada regra tem um defeito plantado, que tem de ser pego (`DR-PLANTADO-…`); o placar diz N de M pegos.
import fs from 'node:fs';
import path from 'node:path';
import { levantar, valoresSoltos } from './desenho-regras.mjs';
import { medirFuncao } from './medir-funcao.mjs';
import { medirLugar, literaisDoPrograma, arquivosDoPrograma } from './medir-lugar.mjs';
import { resolverPapeis, cssDosPapeis } from './gerar-regras.mjs';

const FORMAS_CLICAVEIS = new Set(['fundo', 'contorno', 'so-texto-cor-de-acao', 'so-icone', 'aba', 'item-de-navegacao', 'campo', 'caixa-de-marcar', 'marca-de-opcao', 'interruptor', 'linha-que-abre']);
const VERBO_DE_DOIS_ESTADOS = /^(Ligar|Desligar|Ativar|Desativar|Soltar o parar|Parar tudo)\b/;
// o que tem verbo de ligar mas não é um estado de dois valores, com o porquê (dito também na entrega)
const NAO_E_DOIS_ESTADOS = { 'ligar-agenda': 'cria a ligação de uma agenda nova: um ato de formulário, não um estado de dois valores' };

// R1: valores soltos e a folha gerada igual à casa
export function r1(css, js, regrasCss, papeis) {
  const soltos = valoresSoltos(css, js);
  const gerada = cssDosPapeis(papeis);
  const drift = regrasCss !== gerada ? ['ui/regras.css difere do que desenho/regras.json gera'] : [];
  return [...soltos, ...drift];
}
// R2: papel ou componente sem origem; var(--…) usada sem papel; componente visto na tela fora do catálogo
export function r2(resolvido, css, vistos) {
  const nomes = new Set(resolvido.papeis.flatMap((p) => (p.familia === 'letra' ? ['tamanho', 'entrelinha', 'peso'].map((k) => `${p.variavel}-${k}`) : [p.variavel])));
  const usadas = [...new Set([...css.matchAll(/var\((--[a-z0-9-]+)\)/g)].map((m) => m[1]))];
  const catalogo = new Set(resolvido.componentes.map((c) => c.nome));
  return [
    ...resolvido.semOrigem.map((x) => `papel sem origem: ${x}`),
    ...resolvido.compSemOrigem.map((x) => `componente sem origem, estados ou regra de uso: ${x}`),
    ...usadas.filter((v) => !nomes.has(v)).map((v) => `papel usado e inexistente: ${v}`),
    ...[...vistos].filter((c) => c && !catalogo.has(c)).map((c) => `componente na tela fora do catálogo: ${c}`),
  ];
}
// R3 no código: os construtores de controle só dentro do catálogo (entre as marcas do começo e do fim dele)
export function r3Codigo(js) {
  const ini = js.indexOf('// ---------- o catálogo de componentes');
  const fim = js.indexOf('// ---------- fim do catálogo de componentes ----------');
  const fora = ini >= 0 && fim > ini ? js.slice(0, ini) + js.slice(fim) : js;
  return [...fora.replace(/^\s*\/\/.*$/gm, '').matchAll(/h\('(button|input|select|textarea|a)'/g)].map((m) => `app.js: ${m[0]} fora do catálogo`);
}
// R3, R4, R5 e R6 na tela, sobre o levantamento de um estado
export function regrasNaTela(lev, estado) {
  const r3 = [], r4 = [], r5 = [], r6 = [];
  for (const c of lev.clicaveis || []) {
    const quem = `${estado}: ${c.tag}${c.id ? '#' + c.id : ''} «${c.texto}»`;
    if (!c.comp) r3.push(quem);
    if (!FORMAS_CLICAVEIS.has(c.forma)) r4.push(`${quem} (${c.forma})`);
    if (c.comp !== 'interruptor' && c.forma !== 'interruptor' && VERBO_DE_DOIS_ESTADOS.test(c.texto) && !NAO_E_DOIS_ESTADOS[c.id]) r6.push(`${quem}: ligar e desligar por botão`);
    if (c.comp && c.comp !== 'linha-que-abre' && c.abre) r6.push(`${quem}: leva a outro lugar sem a linha que abre`);
  }
  for (const t of lev.textos || []) {
    const px = parseFloat(t.tamanho);
    if (px < 14 && !t.selo) r5.push(`${estado}: ${t.el} ${t.tamanho} «${t.texto}»`);
    if (px === 12 && !t.selo) r5.push(`${estado}: 12px fora do selo em ${t.el}`);
  }
  return { r3, r4, r5: [...new Set(r5)], r6 };
}

// R7 (ordem prospeccao-desenho-telas-nomes-e-textos@2, passo 2): nenhuma aspa angular em texto do sistema, na tela (todo
// bloco que não é texto de quem usa) e no código da tela (ui/app.js, fora dos comentários e da própria função de mostrar)
export function r7Tela(lev, estado) {
  return (lev.blocos || []).filter((b) => b.papel !== 'texto-de-quem-usa' && b.aspas > 0).map((b) => `${estado}: «${b.texto.slice(0, 60)}» (${b.papel})`);
}
export function r7Codigo(js) {
  return js.split('\n').map((l, i) => [l, i + 1]).filter(([l]) => !/^\s*\/\//.test(l) && !/ASPA_ANGULAR/.test(l))
    .map(([l, n]) => [l.replace(/\s\/\/\s.*$/, ''), n]).filter(([l]) => /[\u00ab\u00bb]/.test(l)).map(([l, n]) => `app.js:${n}: ${l.trim().slice(0, 80)}`);
}
// R13 (passo 4): os nomes pelo padrão da referência, por tipo de componente: o rótulo de linha, de campo e de linha que abre
// tem de duas a cinco palavras; o valor à direita, de uma a quatro; o título de grupo, de uma a quatro; a palavra do
// interruptor é a mesma em toda a tela. Cada exceção vem de desenho/regras.json («nomes», «excecoes»), com o porquê
export function r13(lev, estado, nomes) {
  const out = [];
  const exc = (nomes && nomes.excecoes) || {};
  const conta = (t) => t.trim().split(/\s+/).filter(Boolean).length;
  for (const b of lev.blocos || []) {
    if (exc[b.texto]) continue;
    const n = conta(b.texto);
    if (b.papel === 'rotulo' && (n < 2 || n > 5)) out.push(`${estado}: rótulo «${b.texto.slice(0, 60)}» com ${n} palavras`);
    if (b.papel === 'valor' && n > 4 && !/interruptor/.test(b.el || '')) out.push(`${estado}: valor «${b.texto.slice(0, 60)}» com ${n} palavras`);
    // o título da página de um ajuste é o nome do ajuste, o mesmo da linha que o abre: vale o tamanho do rótulo (ordem
    // prospeccao-desenho-cortes-e-funcao@1: o levantamento passou a abrir a página de cada ajuste)
    if (b.papel === 'titulo' && /titulo-do-ajuste/.test(b.el || '') && n <= 5) continue;
    if (b.papel === 'titulo' && n > 4) out.push(`${estado}: título «${b.texto.slice(0, 60)}» com ${n} palavras`);
  }
  const palavras = new Set((nomes && nomes.palavra_do_interruptor) || []);
  for (const p of lev.palavras_do_interruptor || []) if (!palavras.has(p)) out.push(`${estado}: palavra do interruptor «${p}» fora da palavra única`);
  return out;
}
// R8 (D134 (b)): separador (ponto no meio, bolinha, barra, travessão) só entre coisas da mesma natureza, pelos pares
// declarados no catálogo (desenho/regras.json, «separadores»); o ponto e vírgula, só em frase (nunca num rótulo, num valor
// ou num título)
export function r8(lev, estado, pares) {
  const out = [];
  const cats = Object.fromEntries((pares || []).map((p) => [p.entre, new RegExp(p.padrao, 'i')]));
  for (const sp of lev.separadores || []) {
    if (sp.sinal === 'linha') continue;
    if (sp.sinal === ';') { if (['rotulo', 'valor', 'titulo'].includes(sp.papel)) out.push(`${estado}: ponto e vírgula num ${sp.papel}: «${sp.antes} ; ${sp.depois}»`); continue; }
    // a bolinha e o ponto no meio nunca são de frase: no texto de explicação também contam (passo 13); o resto dos sinais, só fora dele
    if (sp.papel === 'texto-de-quem-usa' || (sp.papel === 'explicacao' && !['•', '·'].includes(sp.sinal))) continue;
    const mesma = Object.values(cats).some((re) => re.test(sp.antes.trim()) && re.test(sp.depois.trim()));
    if (!mesma) out.push(`${estado}: «${sp.antes.slice(-30)} ${sp.sinal} ${sp.depois.slice(0, 30)}» une coisas de natureza diferente`);
  }
  return out;
}
// R9 (D134 (e)): nada amontoado: dois controles de natureza diferente na mesma linha, no mesmo cartão, com menos de 8px
// entre eles (o passo 2 da escala da referência)
export function r9(lev, estado) {
  const out = [];
  const cs = (lev.clicaveis || []).filter((c) => typeof c.x === 'number');
  for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++) {
    const a = cs[i], b = cs[j];
    if (a.lugar !== b.lugar || (a.comp || a.forma) === (b.comp || b.forma)) continue;
    const sobre = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
    if (sobre < Math.min(a.h, b.h) * 0.5) continue;
    const gap = a.x < b.x ? b.x - (a.x + a.w) : a.x - (b.x + b.w);
    if (gap < 8 && gap > -1) out.push(`${estado}: ${a.comp || a.forma} «${a.texto || a.nome}» e ${b.comp || b.forma} «${b.texto || b.nome}» a ${gap}px na mesma linha`);
  }
  return out;
}
export async function conferirRegras({ pg, caso, app, ui, telasDir, levantamento }) {
  const ler = (f) => fs.readFileSync(path.join(ui, f), 'utf8');
  const [css, js, regrasCss] = [ler('estilo.css'), ler('app.js'), ler('regras.css')];
  const resolvido = resolverPapeis(app);
  const vistos = new Set(levantamento.estados.flatMap((e) => (e.clicaveis || []).map((c) => c.comp)));
  const relatorio = { hora: new Date().toISOString(), regras: {}, plantados: [] };
  const regra = (id, achados, ok) => {
    relatorio.regras[id] = achados;
    caso(`DR-${id}`, achados.length === 0, achados.length ? `${achados.length} fora da regra: ${achados.slice(0, 5).join(' | ')}` : ok);
  };
  const totalClic = levantamento.estados.reduce((n, e) => n + (e.clicaveis || []).length, 0);
  const totalTextos = levantamento.estados.reduce((n, e) => n + (e.textos || []).length, 0);
  const naTela = levantamento.estados.map((e) => regrasNaTela(e, e.estado));
  const juntar = (k) => naTela.flatMap((x) => x[k]);
  regra('R1-valor-solto', r1(css, js, regrasCss, resolvido.papeis), `nenhum valor de aparência escrito em ui/estilo.css nem em ui/app.js; ui/regras.css igual ao que desenho/regras.json gera (${resolvido.papeis.length} papéis)`);
  regra('R2-sem-origem', r2(resolvido, css, vistos), `${resolvido.papeis.length} de ${resolvido.papeis.length} papéis e ${resolvido.componentes.length} de ${resolvido.componentes.length} componentes com origem; toda var(--…) da folha é um papel; ${vistos.size} componentes vistos na tela, todos do catálogo`);
  regra('R3-fora-do-catalogo', [...r3Codigo(js), ...juntar('r3')], `${totalClic} de ${totalClic} elementos clicáveis em ${levantamento.estados.length} telas e estados montados pelo catálogo; nenhum construtor de controle fora dele no código`);
  regra('R4-sem-forma-parada', juntar('r4'), `${totalClic} de ${totalClic} elementos clicáveis com forma de clicável parados`);
  regra('R5-letra-pequena', juntar('r5'), `${totalTextos} textos lidos: nenhum de leitura abaixo de 14px; 12px só no número do selo`);
  regra('R6-duas-formas', juntar('r6'), 'nenhum ligar e desligar por botão e nenhum lugar que leva a outro sem a linha que abre');
  const r7 = [...r7Codigo(js), ...levantamento.estados.flatMap((e) => r7Tela(e, e.estado))];
  // a Ajuda é a casa das explicações (os passos são frases de fazer, de propósito): fica fora da regra dos nomes
  const r13x = levantamento.estados.filter((e) => e.estado !== 'ajuda').flatMap((e) => r13(e, e.estado, resolvido.regras.nomes));
  const r8x = levantamento.estados.filter((e) => e.estado !== 'ajuda').flatMap((e) => r8(e, e.estado, resolvido.regras.separadores));
  const r9x = levantamento.estados.flatMap((e) => r9(e, e.estado));
  regra('R7-aspa-angular', r7, `nenhuma aspa angular em texto do sistema em ${levantamento.estados.length} telas e estados e no código da tela`);
  regra('R8-separador', r8x, `separador só entre coisas da mesma natureza (${(resolvido.regras.separadores || []).map((p) => p.entre).join(', ')}) em ${levantamento.estados.length} telas e estados; ponto e vírgula só em frase`);
  regra('R9-amontoado', r9x, `nenhum par de controles de natureza diferente a menos de 8px na mesma linha em ${levantamento.estados.length} telas e estados`);
  // R14 (ordem prospeccao-desenho-cortes-e-funcao@1, passo 1): nenhum controle de ajuda junto de campo, de linha ou de cartão
  // (o saber mais, o texto só para o leitor de tela, a dica ao passar o ponteiro, o ícone de ajuda), fora da Ajuda
  const foraDaAjuda = levantamento.estados.filter((e) => e.estado !== 'ajuda' && e.funcao);
  regra('R14-ajuda-junto-de-campo', foraDaAjuda.flatMap((e) => e.funcao.ajuda_junto.exemplos.map((x) => `${e.estado}: ${x}`).concat(e.funcao.ajuda_junto.total > e.funcao.ajuda_junto.exemplos.length ? [`${e.estado}: ${e.funcao.ajuda_junto.total} controles`] : [])),
    `nenhum controle de ajuda junto de campo em ${foraDaAjuda.length} telas e estados (fora da Ajuda, que é a casa das explicações)`);
  // R15 (passo 2): o item de lista só com fatos que existem e não se repetem: nenhum texto dito duas vezes no item, nenhuma
  // linha que só diz que um dado não chegou, nenhum dado igual em todos os itens de uma lista de dois ou mais
  regra('R15-item-de-lista', foraDaAjuda.flatMap((e) => [...e.funcao.itens_com_texto_repetido.map((x) => `${e.estado}: repetido no item: ${x}`), ...e.funcao.linhas_de_dado_ausente.map((x) => `${e.estado}: linha de dado ausente: ${x}`), ...(e.lugar ? [...e.lugar.blocos_dado_comum.map((x) => `${e.estado}: bloco de dado comum no alto da lista: ${x}`), ...e.lugar.comum_dito_noutro_lugar.map((x) => `${e.estado}: dado comum que a tela diz noutro lugar: ${x}`), ...e.lugar.iguais_ditos_noutro_lugar.map((x) => `${e.estado}: ${x} igual em todos os itens e dito noutro lugar da tela`)] : [])]),
    `${foraDaAjuda.reduce((n, e) => n + e.funcao.itens, 0)} itens de lista em ${foraDaAjuda.length} telas e estados: nenhum texto repetido no item, nenhuma linha de dado ausente, nenhum bloco de dado comum no alto da lista e nenhum dado igual em todos os itens que a tela diz noutro lugar (ordem prospeccao-desenho-lugar-de-cada-coisa@1, passo 5)`);
  // R16 (passo 3): toda frase com verbo à vista tem uma função (o estado de agora, o resultado de um ato, o erro, a
  // confirmação pedida antes de um ato), fora da Ajuda; a que diz como usar a tela não fica nela
  regra('R16-frase-sem-funcao', foraDaAjuda.flatMap((e) => e.funcao.frases.filter((f) => f.funcao === 'sem função dita').map((f) => `${e.estado}: ${f.texto.slice(0, 80)}`)),
    `${foraDaAjuda.reduce((n, e) => n + e.funcao.frases.length, 0)} frases com verbo em ${foraDaAjuda.length} telas e estados, todas com a função dita`);
  // R17 (passo 4): nenhum cartão, faixa ou caixa sem conteúdo, todo campo com nome à vista, um valor uma vez por linha,
  // nenhum texto de programa à vista e nada além da margem do cartão
  regra('R17-sem-funcao', foraDaAjuda.concat(levantamento.estados.filter((e) => e.estado === 'ajuda' && e.funcao)).flatMap((e) => [...e.funcao.sem_conteudo.cartoes.map((x) => `${e.estado}: cartão ${x.tipo} (${x.titulo})`), ...e.funcao.sem_conteudo.faixas.map((x) => `${e.estado}: faixa vazia ${x}`),
    ...e.funcao.campos_sem_nome.map((x) => `${e.estado}: campo sem nome ${x}`), ...e.funcao.valores_duas_vezes.map((x) => `${e.estado}: valor dito duas vezes ${x}`), ...e.funcao.texto_de_programa.map((x) => `${e.estado}: texto de programa ${x}`), ...e.funcao.fora_do_cartao.map((x) => `${e.estado}: passa da margem do cartão ${x}`)]),
    `${levantamento.estados.length} telas e estados: nenhum cartão, faixa ou caixa sem conteúdo, nenhum campo sem nome, nenhum valor dito duas vezes, nenhum texto de programa, nada além da margem do cartão`);
  regra('R13-nomes', r13x, `rótulos de duas a cinco palavras, valores de uma a quatro, títulos de uma a quatro e a palavra do interruptor única em ${levantamento.estados.length} telas e estados (${Object.keys((resolvido.regras.nomes || {}).excecoes || {}).length} exceções ditas)`);

  // ---------- os defeitos plantados: um para cada regra, cada um tem de ser pego ----------
  const plantar = async (id, regraId, achou) => {
    let pegou = false;
    try { pegou = await achou(); } catch (e) { pegou = false; }
    relatorio.plantados.push({ id, regra: regraId, pegou });
    caso(`DR-PLANTADO-${id}`, pegou, `defeito plantado para ${regraId}: ${pegou ? 'pego' : 'NÃO pego'}`);
  };
  const naPagina = async (html, k) => {
    await pg.evaluate((x) => { const d = document.createElement('div'); d.id = '__plantado'; d.innerHTML = x; (document.querySelector('#tela .cartao') || document.getElementById('tela')).prepend(d); }, html);
    const lev = await levantar(pg);
    await pg.evaluate(() => document.getElementById('__plantado')?.remove());
    return regrasNaTela(lev, 'plantado')[k].length > 0;
  };
  await plantar('cor-escrita-na-folha', 'R1', async () => r1(`${css}\n.plantado { color: rgb(1, 2, 3); }`, js, regrasCss, resolvido.papeis).length > 0);
  await plantar('tamanho-escrito-no-programa', 'R1', async () => r1(css, `${js}\nconst x = h('div', { style: 'width: 13px' });`, regrasCss, resolvido.papeis).length > 0);
  await plantar('mao-na-folha-gerada', 'R1', async () => r1(css, js, regrasCss.replace('--cor-texto: rgba(0, 0, 0, 0.9);', '--cor-texto: rgba(0, 0, 0, 0.8);'), resolvido.papeis).length > 0);
  await plantar('papel-sem-medida', 'R2', async () => {
    const r = JSON.parse(JSON.stringify(resolvido.regras)); r.cor['inventada'] = { valor: 'rgb(255, 0, 255)', pagina: 'minha-rede', uso: 'defeito plantado' };
    return r2(resolverPapeis(app, r), css, vistos).length > 0;
  });
  await plantar('componente-sem-origem', 'R2', async () => {
    const r = JSON.parse(JSON.stringify(resolvido.regras)); r.componentes['inventado'] = { funcao: 'inventado()', estados: ['parado'], quando: 'nunca' };
    return r2(resolverPapeis(app, r), css, vistos).length > 0;
  });
  await plantar('papel-usado-inexistente', 'R2', async () => r2(resolvido, `${css}\n.plantado { color: var(--cor-inventada); }`, vistos).length > 0);
  await plantar('botao-fora-do-catalogo-no-codigo', 'R3', async () => r3Codigo(`${js}\nconst b = h('button', {}, 'x');`).length > 0);
  await plantar('botao-fora-do-catalogo-na-tela', 'R3', () => naPagina('<button class="bt-contorno">Botão plantado</button>', 'r3'));
  await plantar('texto-cinza-em-negrito', 'R4', () => naPagina('<button data-componente="botao-discreto" class="bt-fantasma" style="color: rgba(0, 0, 0, 0.75)">Botão plantado</button>', 'r4'));
  await plantar('letra-de-12', 'R5', () => naPagina('<p class="sobre" style="font-size: 12px">Texto plantado de 12px</p>', 'r5'));
  await plantar('desligar-por-botao', 'R6', () => naPagina('<button data-componente="botao-discreto" class="bt-fantasma">Desligar</button>', 'r6'));
  await plantar('leva-sem-a-seta', 'R6', () => naPagina('<button data-componente="item-da-coluna" class="item-esq" data-abre="regras">Gerenciar plantado</button>', 'r6'));
  await plantar('aspa-angular-na-tela', 'R7', async () => {
    await pg.evaluate(() => { const d = document.createElement('p'); d.id = '__plantado'; d.textContent = 'Toque em \u00abGuardar\u00bb para gravar.'; (document.querySelector('#tela .cartao') || document.getElementById('tela')).prepend(d); });
    const lev = await levantar(pg);
    await pg.evaluate(() => document.getElementById('__plantado')?.remove());
    return r7Tela(lev, 'plantado').length > 0;
  });
  await plantar('aspa-angular-no-codigo', 'R7', async () => r7Codigo(`${js}\nconst x = 'Toque em \u00abGuardar\u00bb';`).length > 0);
  await plantar('rotulo-com-instrucao', 'R13', async () => r13({ blocos: [{ papel: 'rotulo', texto: 'Toque aqui para escolher de quanto em quanto tempo as rotinas rodam' }] }, 'plantado', resolvido.regras.nomes).length > 0);
  await plantar('palavra-do-interruptor-diferente', 'R13', async () => r13({ blocos: [], palavras_do_interruptor: ['Roda sozinha'] }, 'plantado', resolvido.regras.nomes).length > 0);
  await plantar('separador-de-natureza-diferente', 'R8', async () => r8({ separadores: [{ sinal: '·', antes: 'Passo 1 de 3', depois: 'em andamento', papel: 'dado' }] }, 'plantado', resolvido.regras.separadores).length > 0);
  // passo 13: a bolinha que juntava o tipo, a campanha e a conta numa linha lida como explicação (a que a R8 deixava passar)
  await plantar('bolinha-em-linha-de-explicacao', 'R8', async () => r8({ separadores: [{ sinal: '•', antes: 'Visita ao perfil', depois: 'Campanha Fictícia de Exemplo', papel: 'explicacao' }] }, 'plantado', resolvido.regras.separadores).length > 0);
  await plantar('controles-amontoados', 'R9', async () => r9({ clicaveis: [{ comp: 'interruptor', texto: 'a', lugar: 'cartao', x: 0, y: 0, w: 100, h: 32 }, { comp: 'botao-discreto', texto: 'b', lugar: 'cartao', x: 102, y: 0, w: 60, h: 32 }] }, 'plantado').length > 0);
  // o defeito plantado da R14: um saber mais posto junto de um campo, e uma explicação posta só para o leitor de tela
  const naPaginaFuncao = async (html, ler) => {
    await pg.evaluate((x) => { const d = document.createElement('div'); d.id = '__plantado'; d.innerHTML = x; (document.querySelector('#tela .cartao, #tela [data-componente]') || document.getElementById('tela')).append(d); }, html);
    const f = await medirFuncao(pg);
    await pg.evaluate(() => document.getElementById('__plantado')?.remove());
    return ler(f);
  };
  await plantar('saber-mais-junto-do-campo', 'R14', () => naPaginaFuncao('<label>Campo plantado <input data-componente="campo" class="campo"></label><button data-componente="link" class="link-azul" data-saber-mais="plantado">Saber mais</button>', (f) => f.ajuda_junto.saber_mais > 0));
  await plantar('explicacao-so-para-o-leitor', 'R14', () => naPaginaFuncao('<p class="so-leitor">Explicação plantada que só o leitor de tela ouve junto do campo.</p>', (f) => f.ajuda_junto.leitor_de_tela > 0));
  // os defeitos plantados da R15: o nome dito de novo numa linha do item, a linha que diz que o cargo não chegou, e a mesma
  // campanha em cada item de uma lista
  await plantar('nome-repetido-no-item', 'R15', () => naPaginaFuncao('<ul><li><p><strong>Pessoa Plantada</strong></p><p>Pessoa Plantada recebe uma visita</p></li></ul>', (f) => f.itens_com_texto_repetido.length > 0));
  await plantar('linha-de-dado-ausente', 'R15', () => naPaginaFuncao('<ul><li><p><strong>Pessoa Plantada</strong></p><p>Cargo ainda não lido</p></li></ul>', (f) => f.linhas_de_dado_ausente.length > 0));

  // o defeito plantado da R16: uma frase de instrução posta na tela
  await plantar('frase-de-instrucao', 'R16', () => naPaginaFuncao('<p class="sobre">Toque em Guardar para gravar o que você mudou.</p>', (f) => f.frases.some((x) => x.funcao === 'sem função dita' && /Toque em Guardar/.test(x.texto))));
  // os defeitos plantados da R17: o cartão só com o título, a caixa de texto sem nome, o valor dito à direita e de novo na
  // caixa de escolha, o comando guardado mostrado inteiro e a faixa vazia
  await plantar('cartao-so-com-o-titulo', 'R17', () => naPaginaFuncao('<section data-componente="cartao" class="cartao"><h2 class="cartao-titulo">Título plantado</h2></section>', (f) => f.sem_conteudo.cartoes.some((x) => /Título plantado/.test(x.titulo))));
  await plantar('caixa-sem-nome', 'R17', () => naPaginaFuncao('<div><textarea data-componente="area-de-texto" class="area" id="plantada-sem-nome"></textarea></div>', (f) => f.campos_sem_nome.includes('plantada-sem-nome')));
  await plantar('valor-duas-vezes', 'R17', () => naPaginaFuncao('<div data-componente="linha-de-ajuste" class="config-linha"><select data-componente="caixa-de-escolha" class="campo"><option>A cada 5 minutos</option></select><span class="valor-cfg">A cada 5 minutos</span></div>', (f) => f.valores_duas_vezes.length > 0));
  await plantar('comando-mostrado', 'R17', () => naPaginaFuncao('<p class="sobre">Comando guardado: /bin/sh ~/minha-ia.sh --responder</p>', (f) => f.texto_de_programa.length > 0));
  await plantar('faixa-vazia', 'R17', () => naPaginaFuncao('<div class="bloco" style="height: 24px; width: 400px"></div>', (f) => f.sem_conteudo.faixas.length > 0));
  // ---------- ordem prospeccao-desenho-lugar-de-cada-coisa@1: o lugar de cada coisa (medir-lugar.mjs), em toda tela e
  // estado, com as listas cheias e vazias ----------
  const comLugar = levantamento.estados.filter((e) => e.lugar);
  const LITS = literaisDoPrograma(arquivosDoPrograma(ui, path.join(app, '..')));
  // (o defeito plantado vai para dentro do primeiro cartão, ou, com naTela, para a largura inteira da tela)
  const naPaginaLugar = async (html, ler, naTela = false) => {
    await pg.evaluate(([x, t]) => { const d = document.createElement('div'); d.id = '__plantado'; d.innerHTML = x; ((!t && document.querySelector('#tela .cartao, #tela [data-componente]')) || document.getElementById('tela')).append(d); }, [html, naTela]);
    const l = await medirLugar(pg, LITS);
    await pg.evaluate(() => document.getElementById('__plantado')?.remove());
    return ler(l);
  };
  // R18 (passo 1): caixa só de leitura sem conteúdo não aparece; a que aparece tem o nome à vista (a caixa vazia conta
  // mesmo quando tem nome para o leitor de tela)
  regra('R18-caixa-vazia', comLugar.flatMap((e) => [...e.lugar.caixas_vazias.map((x) => `${e.estado}: caixa vazia à vista ${x}`), ...e.lugar.caixas_nome_so_leitor.map((x) => `${e.estado}: caixa com nome só para o leitor de tela ${x}`)]),
    `${comLugar.length} telas e estados (listas cheias e vazias): nenhuma caixa só de leitura vazia à vista, nenhuma caixa com nome só para o leitor de tela`);
  await plantar('caixa-vazia-com-nome-para-o-leitor', 'R18', () => naPaginaLugar('<textarea data-componente="area-de-texto" class="area" readonly aria-label="Planilha plantada" id="plantada-vazia"></textarea>', (l) => l.caixas_vazias.includes('plantada-vazia')));
  await plantar('caixa-com-nome-so-para-o-leitor', 'R18', () => naPaginaLugar('<div><input data-componente="campo" class="campo" aria-label="Campo plantado" id="plantado-leitor" value="Valor plantado"></div>', (l) => l.caixas_nome_so_leitor.includes('plantado-leitor')));
  // R19 (passo 2): cada coisa do alto de um cartão tem lugar próprio: o título não divide a linha com outro texto, e nenhum
  // texto da cabeça quebra em mais de uma linha na janela de 1024 (a menor do aplicativo)
  regra('R19-alto-do-cartao', comLugar.flatMap((e) => [...e.lugar.cabecas_titulo_com_texto.map((x) => `${e.estado}: o título «${x.titulo}» divide a linha com ${x.com.join(' | ')}`), ...e.lugar.cabecas_texto_quebrado.map((x) => `${e.estado}: na largura de 1024, ${x}`)]),
    `${comLugar.length} telas e estados: nenhum título de cartão dividindo a linha com outro texto, nenhum texto do alto do cartão quebrado na largura de 1024`);
  await plantar('titulo-dividindo-a-linha', 'R19', () => naPaginaLugar('<section data-componente="cartao" class="cartao"><div class="cabeca-lista"><h2>Título plantado</h2><p class="sobre">3 de 9 campos plantados.</p></div><p>Conteúdo plantado</p></section>', (l) => l.cabecas_titulo_com_texto.some((x) => /Título plantado/.test(x.titulo))));
  await plantar('texto-do-alto-quebrado', 'R19', () => naPaginaLugar('<section data-componente="cartao" class="cartao" style="width: 300px"><div class="cabeca-lista"><h2>Título plantado bem comprido que não cabe numa linha do cartão estreito</h2></div><p>Conteúdo plantado</p></section>', (l) => l.cabecas_texto_quebrado.some((x) => /Título plantado/.test(x))));
  // R20 (passo 3): a página não deixa coluna sem conteúdo ao lado do conteúdo, nem o conteúdo encostado num lado, e a lista
  // sem itens não desenha painel vazio ao lado (com as listas cheias e vazias)
  regra('R20-coluna-e-painel-vazios', comLugar.flatMap((e) => [...e.lugar.colunas_vazias.map((x) => `${e.estado}: coluna vazia ${x}`), ...(e.lugar.conteudo_deslocado ? [`${e.estado}: o conteúdo encostado num lado da página`] : []), ...e.lugar.paineis_vazios.map((x) => `${e.estado}: painel ${x}`)]),
    `${comLugar.length} telas e estados (listas cheias e vazias): nenhuma coluna da página sem conteúdo, nenhum conteúdo encostado num lado, nenhum painel vazio`);
  await plantar('coluna-vazia-ao-lado', 'R20', () => naPaginaLugar('<div class="pagina"><div class="col-216"></div><div class="col-552"><p>Conteúdo plantado</p></div></div>', (l) => l.colunas_vazias.some((x) => /col-216/.test(x))));
  await plantar('conteudo-encostado', 'R20', () => naPaginaLugar('<div class="pagina" style="justify-content: flex-start"><div class="col-552"><p>Conteúdo plantado</p></div></div>', (l) => l.conteudo_deslocado > 0, true));
  await plantar('painel-vazio-ao-lado', 'R20', () => naPaginaLugar('<div style="display: flex; height: 300px"><ul style="width: 312px; height: 300px"><li>Conversa plantada</li></ul></div>', (l) => l.paineis_vazios.length > 0, true));
  // R21 (passo 4): dito uma vez: o mesmo nome não aparece em elementos vizinhos (o título do cartão e o nome da primeira
  // linha, o nome da aba e o título dentro dela, a palavra da aba de cima na aba de baixo), a mesma contagem não aparece
  // duas vezes, e dois números da mesma coisa com valores diferentes não ficam na mesma tela
  regra('R21-dito-uma-vez', comLugar.flatMap((e) => [...e.lugar.nomes_iguais_vizinhos.map((x) => `${e.estado}: nome repetido ${x}`), ...e.lugar.contagens_duas_vezes.map((x) => `${e.estado}: contagem dita duas vezes ${x}`), ...e.lugar.numeros_diferentes.map((x) => `${e.estado}: dois números da mesma coisa ${x}`)]),
    `${comLugar.length} telas e estados: nenhum nome repetido em vizinhos, nenhuma contagem dita duas vezes, nenhum par de números da mesma coisa com valores diferentes`);
  await plantar('titulo-igual-a-primeira-linha', 'R21', () => naPaginaLugar('<section data-componente="cartao-de-ajustes" class="cartao"><h2>Ajuste Plantado</h2><div data-componente="linha-de-ajuste" class="config-linha"><div class="rotulo-cfg"><p>Ajuste Plantado</p></div></div></section>', (l) => l.nomes_iguais_vizinhos.some((x) => /ajuste plantado/.test(x))));
  await plantar('contagem-sob-o-nome-e-na-aba', 'R21', () => naPaginaLugar('<section data-componente="cartao" class="cartao"><h2>Nome plantado</h2><p class="sobre">7 bananas</p><div role="tablist"><button role="tab">Bananas (7)</button></div></section>', (l) => l.contagens_duas_vezes.some((x) => /banana/.test(x))));
  await plantar('dois-numeros-da-mesma-coisa', 'R21', () => naPaginaLugar('<section data-componente="cartao" class="cartao"><h2>Nome plantado</h2><p class="sobre">7 bananas</p><div role="tablist"><button role="tab">Bananas (8)</button></div></section>', (l) => l.numeros_diferentes.some((x) => /banana/.test(x))));
  // os defeitos plantados da R15 mudada (passo 5): o dado igual em todos os itens que o título do cartão já diz, e o bloco de
  // linhas soltas no alto da lista
  await plantar('dado-igual-dito-no-titulo', 'R15', () => naPaginaLugar('<section data-componente="cartao" class="cartao"><h2>Campanha Plantada</h2><ul id="lista-plantada"><li><p>Pessoa A</p><p>Campanha Plantada</p></li><li><p>Pessoa B</p><p>Campanha Plantada</p></li></ul></section>', (l) => l.iguais_ditos_noutro_lugar.some((x) => /campanha plantada/.test(x))));
  await plantar('bloco-de-dado-comum-no-alto', 'R15', () => naPaginaLugar('<section data-componente="cartao" class="cartao"><div class="bloco"><p class="sobre">Passo 1 de 3</p><p class="sobre">Em andamento</p></div><ul><li><p>Pessoa A</p></li><li><p>Pessoa B</p></li></ul></section>', (l) => l.blocos_dado_comum.length > 0));
  // R22 (passo 6): o que tem forma de controle é controle: nenhum texto de nome e valor na linha de controles sem responder ao
  // toque, a linha entre itens chega ao fim do item (passa sob os botões, como na lista de conexões medida), e nenhuma
  // frase de lista vazia no cartão do campo que cria o primeiro item
  regra('R22-forma-de-controle', comLugar.flatMap((e) => [...e.lugar.nome_valor_sem_toque.map((x) => `${e.estado}: nome e valor sem toque «${x}»`), ...e.lugar.linhas_que_nao_atravessam.map((x) => `${e.estado}: linha entre itens que não chega ao fim: ${x}`), ...e.lugar.vazio_junto_de_criar.map((x) => `${e.estado}: frase de lista vazia junto do campo que cria: ${x}`)]),
    `${comLugar.length} telas e estados (listas cheias e vazias): nenhum nome e valor sem toque, nenhuma linha entre itens que pare antes do fim do item, nenhuma frase de lista vazia junto do campo que cria`);
  await plantar('ordenar-em-texto', 'R22', () => naPaginaLugar('<section data-componente="cartao" class="cartao"><div class="cabeca-lista"><p class="cinza">Ordenar por: mais novos primeiro</p><div><input type="search" aria-label="Pesquisar plantado"></div></div><ul><li>Item plantado</li></ul></section>', (l) => l.nome_valor_sem_toque.some((x) => /Ordenar por/.test(x))));
  await plantar('linha-que-para-antes-dos-botoes', 'R22', () => naPaginaLugar('<ul><li style="display: flex; width: 700px"><div style="flex: 1; border-bottom: 1px solid rgb(0, 0, 0)">Item plantado</div><button>Ato plantado</button></li><li>Outro</li></ul>', (l) => l.linhas_que_nao_atravessam.length > 0, true));
  await plantar('lista-vazia-junto-do-campo', 'R22', () => naPaginaLugar('<section data-componente="cartao" class="cartao"><h2>Lista plantada</h2><input data-componente="campo" class="campo" aria-label="Endereço plantado"><button data-componente="botao-discreto" class="bt-fantasma">Pôr na lista</button><p data-componente="estado-vazio" class="vazio">Lista vazia.</p></section>', (l) => l.vazio_junto_de_criar.length > 0, true));
  // R23 (passo 7): a frase com a marca de estado de texto fixo (o mesmo em todos os estados em que aparece) só fica na tela se
  // um dado a escolhe entre outras do mesmo lugar, dita em regras.json (frases_de_estado_fixas, com o dado); a de lista
  // vazia é estado da lista; a que diz o que uma opção, um passo ou uma escolha faz sai para a Ajuda
  const fixasDeclaradas = new Set(Object.keys(resolvido.regras.frases_de_estado_fixas || {}).filter((k) => !k.startsWith('_')));
  const fixaFora = (l) => l.frases_estado_fixas.filter((f) => !f.vazio && !fixasDeclaradas.has(f.texto));
  regra('R23-frase-que-diz-o-que-a-opcao-faz', comLugar.flatMap((e) => fixaFora(e.lugar).map((f) => `${e.estado}: frase fixa com a marca de estado: ${f.texto.slice(0, 100)}`)),
    `${comLugar.length} telas e estados: toda frase fixa com a marca de estado é escolhida por um dado (${fixasDeclaradas.size} ditas em regras.json, cada uma com o dado) ou é a de lista vazia`);
  await plantar('frase-que-diz-o-que-a-opcao-faz', 'R23', () => naPaginaLugar('<p class="sobre" data-frase-funcao="estado">Ligado, o sistema também sugere resposta para quem escreveu fora de uma campanha. A sugestão espera o seu ok.</p>', (l) => fixaFora(l).length > 0));
  const pegos = relatorio.plantados.filter((p) => p.pegou).length;
  caso('DR-PLANTADOS', pegos === relatorio.plantados.length, `${pegos} de ${relatorio.plantados.length} defeitos plantados pegos (${[...new Set(relatorio.plantados.map((p) => p.regra))].length} regras)`);
  fs.writeFileSync(path.join(telasDir, 'regras-conferidas.json'), JSON.stringify(relatorio, null, 1));
  return relatorio;
}
