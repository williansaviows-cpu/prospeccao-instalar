// A medida da FUNÇÃO de cada elemento da tela aberta (ordem prospeccao-desenho-cortes-e-funcao@1, passo A). Conta, na tela
// e no estado abertos, o que um programa vê das regras desta rodada: controles de ajuda junto de campo (o link de saber
// mais, o texto de explicação só para o leitor de tela, a dica que aparece ao passar o ponteiro e o ícone de ajuda fora da
// barra), itens de lista com texto repetido dentro do item, linhas que só dizem que um dado não chegou, dados iguais em
// todos os itens de uma lista, cartões, faixas e caixas sem conteúdo, campos sem nome à vista, valores ditos duas vezes na
// mesma linha, texto de programa à vista, elementos que passam da margem do cartão, e as frases com verbo à vista, cada uma
// com a função dela (estado de agora, resultado de um ato, erro, confirmação pedida antes de um ato, ou sem função dita).
// A função de uma frase vem da marca que a tela põe (data-frase-funcao) ou do lugar em que ela está (o recado do ato, o
// recado de erro, o modal); a que não tem nem uma nem outro conta como «sem função dita». O verbo se acha por um léxico
// de formas verbais do português e pelas terminações do infinitivo: é uma medida aproximada, e a entrega diz isso.
// Usada pelo levantamento (testes/desenho-regras.mjs) e pelo conferente (testes/conferir-regras.mjs). Só dado fictício.
export async function medirFuncao(page) {
  return page.evaluate(() => {
    const vis = (el) => {
      if (!el || el.nodeType !== 1) return false;
      const r = el.getBoundingClientRect(); if (r.width < 1 || r.height < 1) return false;
      for (let x = el; x && x.nodeType === 1; x = x.parentElement) { const s = getComputedStyle(x); if (s.display === 'none' || s.visibility === 'hidden' || s.opacity === '0') return false; }
      return !el.closest('.so-leitor');
    };
    const raiz = document.querySelector('dialog[open]') || document.querySelector('#tela') || document.body;
    const ehDeQuemUsa = (el) => !!el.closest('.nota, .balao, .trecho, .nome-link, textarea, input, [data-de-quem-usa]');
    const ehControle = (el) => !!el.closest('button, a, select, option, [role=tab], [role=switch], [data-componente="interruptor"], label.caixa-de-marcar');
    const norm = (t) => String(t || '').replace(/\s+/g, ' ').trim().toLowerCase();
    // ---- controles de ajuda junto de campo ----
    const saberMais = [...raiz.querySelectorAll('[data-saber-mais]')].filter(vis);
    const leitor = [...raiz.querySelectorAll('.so-leitor')].filter((x) => x.tagName !== 'INPUT' && (x.textContent || '').trim().split(/\s+/).length >= 3 && !x.closest('[hidden]'));
    const dicas = [...raiz.querySelectorAll('[title]')].filter((x) => { if (!vis(x) && x.tagName !== 'OPTION') return false; const t = norm(x.getAttribute('title')); const proprio = norm(x.dataset.nomeInteiro || x.textContent || x.value || ''); return t && t !== proprio && !proprio.startsWith(t.replace(/…$/, '')) && !t.startsWith(proprio.replace(/…$/, '')); });
    const iconesDeAjuda = [...raiz.querySelectorAll('svg')].filter((s) => vis(s) && !s.closest('header, .barra, .menu-item') && /info|question|help/i.test(s.getAttribute('data-icone') || s.dataset.icone || s.getAttribute('class') || ''));
    // ---- os itens de lista: o li e a linha de conversa e de campanha (o item de uma coluna de lista) ----
    const itens = [...raiz.querySelectorAll('li, [data-conversa], .item-esq[data-campanha]')].filter((x) => vis(x) && !x.closest('header') && !x.querySelector('li') && !x.matches('.item-vazio'));
    // as linhas de um item: o texto de cada bloco (o ancestral de bloco mais perto do texto, dentro do item), com a marca
    // de controle (o texto de um botão, link, caixa ou interruptor não é dado)
    const linhasDe = (item) => {
      const grupos = new Map();
      const w = document.createTreeWalker(item, NodeFilter.SHOW_TEXT);
      for (let n = w.nextNode(); n; n = w.nextNode()) {
        const t = n.textContent.replace(/\s+/g, ' ').trim(); if (!t) continue;
        const el = n.parentElement; if (!el || !vis(el) || el.closest('svg, script, style, option')) continue;
        let b = el; while (b !== item && b.parentElement && getComputedStyle(b).display.startsWith('inline') && !b.matches('button, a, label')) b = b.parentElement;
        const g = grupos.get(b) || { texto: '', controle: ehControle(el), deQuemUsa: ehDeQuemUsa(el) };
        g.texto = `${g.texto} ${t}`.trim(); grupos.set(b, g);
      }
      return [...grupos.values()];
    };
    const AUSENTE = /\b(ainda não (lid[oa]s?|chegou|veio|sabid[oa]|medid[oa])|não (lid[oa]s?|informad[oa]s?|chegou|veio)|sem (dado|informação)|desconhecid[oa]|não sei)\b|^[—–-]$/i;
    const repetidos = []; const ausentes = [];
    for (const it of itens) {
      const ls = linhasDe(it).filter((l) => !l.deQuemUsa);
      const vistos = new Map();
      for (const l of ls) {
        const k = norm(l.texto); if (k.length < 3) continue;
        if (vistos.has(k)) repetidos.push(l.texto.slice(0, 80)); else vistos.set(k, l);
        // texto de uma linha que se repete dentro de outra linha do mesmo item (o nome dito no título e de novo na frase)
      }
      // (a linha que contém a outra é uma linha de item, de até 80 letras; num parágrafo de explicação o nome do campo volta
      // de propósito, e isso não é dado repetido)
      const ks = [...vistos.keys()].filter((k) => k.length >= 8);
      for (const a of ks) for (const b of ks) if (a !== b && b.length <= 80 && b.includes(a) && !vistos.get(a).controle) { repetidos.push(`${a.slice(0, 40)} ⊂ ${b.slice(0, 40)}`); break; }
      // a linha que SÓ diz que um dado não chegou (curta); a frase longa que cita um caso assim não conta
      for (const l of ls) if (!l.controle && l.texto.length <= 60 && AUSENTE.test(l.texto)) ausentes.push(l.texto.slice(0, 80));
    }
    // dado igual em todos os itens de uma lista de dois ou mais itens (o texto de controle fica de fora)
    const listas = new Map();
    for (const it of itens) { const pai = it.parentElement; if (!listas.has(pai)) listas.set(pai, []); listas.get(pai).push(it); }
    const iguais = [];
    for (const [pai, its] of listas) {
      if (its.length < 2) continue;
      const conj = its.map((it) => new Set(linhasDe(it).filter((l) => !l.controle && !l.deQuemUsa).map((l) => norm(l.texto)).filter((k) => k.length >= 2)));
      for (const k of conj[0]) if (conj.every((c) => c.has(k))) iguais.push({ lista: pai.id || pai.className || pai.tagName, dado: k.slice(0, 60), itens: its.length });
    }
    // ---- cartões, faixas e caixas sem conteúdo ----
    const temConteudo = (el, foraDe) => {
      const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let n = w.nextNode(); n; n = w.nextNode()) { const p = n.parentElement; if (n.textContent.trim() && vis(p) && !(foraDe && foraDe.some((f) => f.contains(p)))) return true; }
      return [...el.querySelectorAll('svg, img, input, select, textarea, canvas, [data-componente="interruptor"]')].some((x) => vis(x) && !(foraDe && foraDe.some((f) => f.contains(x))));
    };
    const cartoesVazios = [];
    for (const c of raiz.querySelectorAll('[data-componente="cartao"], [data-componente="cartao-de-ajustes"]')) {
      if (!vis(c)) continue;
      const titulos = [...c.querySelectorAll(':scope > h1, :scope > h2, :scope > h3, :scope > .cartao-titulo, :scope > .cartao-titulo-18, :scope > .cabeca-lista > h1, :scope > .cabeca-lista > h2, :scope > .cabeca-lista > h3')];
      if (!temConteudo(c, titulos)) { cartoesVazios.push({ tipo: titulos.length ? 'só o título' : 'vazio', titulo: titulos.map((t) => t.textContent.trim()).join(' ').slice(0, 60) }); continue; }
      const resto = [...c.children].filter((x) => !titulos.includes(x) && vis(x));
      // (o link do item vazio é o componente que cria o primeiro, no lugar do item: o cartão com ele tem conteúdo)
      const controles = [...c.querySelectorAll('button, a, select, input, textarea')].filter((x) => vis(x) && !titulos.some((t) => t.contains(x)) && !x.closest('[data-componente="item-vazio"]'));
      const textoFora = resto.map((x) => { const cl = x.cloneNode(true); cl.querySelectorAll('button, a').forEach((b) => b.remove()); return cl.textContent.trim(); }).join('');
      if (controles.length === 1 && !textoFora && !c.querySelector('[data-componente="item-vazio"]')) cartoesVazios.push({ tipo: titulos.length ? 'o título e um controle só' : 'um controle só', titulo: titulos.map((t) => t.textContent.trim()).join(' ').slice(0, 60) });
    }
    const faixasVazias = [];
    for (const el of raiz.querySelectorAll('div, section, header, p, span, ul, nav')) {
      // (a linha de cima ou de baixo vazia, com a folga do bloco, também é faixa: o separador é a borda de um bloco com conteúdo)
      if (!vis(el) || el.matches('.foto-vazia, .interruptor-trilho, .foto, .avatar, hr, [aria-hidden="true"]') || el.closest('[aria-hidden="true"], .interruptor, .foto, .item-vazio')) continue;
      const r = el.getBoundingClientRect(); if (r.height < 8 || r.width < 100) continue;
      if (temConteudo(el)) continue;
      const pai = el.parentElement; if (pai && vis(pai) && !temConteudo(pai)) continue;
      faixasVazias.push(`${el.tagName.toLowerCase()}.${(typeof el.className === 'string' ? el.className : '').trim().split(/\s+/).join('.')} ${Math.round(r.width)}×${Math.round(r.height)}`);
    }
    // ---- campos sem nome à vista ----
    const nomeAVista = (f) => {
      if (f.id) { const l = document.querySelector(`label[for="${CSS.escape(f.id)}"]`); if (l && vis(l) && l.textContent.trim()) return true; }
      const lab = f.closest('label'); if (lab && vis(lab)) { const cl = lab.cloneNode(true); cl.querySelectorAll('input, select, textarea').forEach((x) => x.remove()); if (cl.textContent.trim()) return true; }
      // um rótulo à vista antes do campo, no mesmo bloco (o rótulo da linha, o título da página do ajuste, a legenda)
      // (o título de um cartão ou de uma seção não é o nome do campo; o título da página de um ajuste é, quando o campo é
      // o único da página, como na referência)
      for (let b = f.parentElement, k = 0; b && k < 3 && b !== raiz; b = b.parentElement, k++) {
        const ant = [...b.querySelectorAll('.rotulo, .linha-rotulo, .rotulo-cfg > p, legend, label')].filter((x) => vis(x) && !x.contains(f) && x.textContent.trim() && (x.compareDocumentPosition(f) & Node.DOCUMENT_POSITION_FOLLOWING));
        if (ant.length) return true;
      }
      const pag = f.closest('[data-pagina-do-ajuste]');
      if (pag && [...pag.querySelectorAll('input, select, textarea')].filter((x) => vis(x) && !['checkbox', 'radio', 'hidden', 'file'].includes(x.type)).length === 1) return true;
      return false;
    };
    const camposSemNome = [...raiz.querySelectorAll('input, select, textarea')].filter((f) => vis(f) && !['hidden', 'file', 'search', 'checkbox', 'radio'].includes(f.type) && f.getAttribute('role') !== 'switch' && !nomeAVista(f))
      .map((f) => f.id || f.getAttribute('aria-label') || f.placeholder || f.tagName.toLowerCase());
    // ---- valores ditos duas vezes na mesma linha: o valor à direita e o mesmo valor escolhido na caixa da mesma linha ----
    const duasVezes = [];
    for (const l of raiz.querySelectorAll('[data-componente="linha-de-ajuste"], .config-linha, .linha-cfg, [data-componente="linha-que-abre"], li')) {
      if (!vis(l) || l.querySelector('[data-componente="linha-de-ajuste"], .config-linha, li')) continue;
      const valores = [...l.querySelectorAll('.valor-cfg, .linha-valor')].filter(vis).map((x) => norm(x.textContent)).filter(Boolean);
      const escolhidos = [...l.querySelectorAll('select')].filter(vis).map((s) => norm(s.options[s.selectedIndex] ? s.options[s.selectedIndex].textContent : '')).concat([...l.querySelectorAll('input[type=text], input[type=number], input:not([type])')].filter(vis).map((i) => norm(i.value)));
      for (const v of valores) if (escolhidos.some((e) => e && (e === v || e.replace(/^a cada /, '') === v.replace(/^a cada /, '')))) duasVezes.push(v.slice(0, 60));
    }
    // ---- texto de programa à vista (caminho de arquivo, comando, formato de programa) ----
    const PROGRAMA = /(^|\s)(~\/|\/(Users|home|usr|bin|opt|tmp|private)\/)|[A-Za-z]:\\|\{\s*"|"\s*:\s*[\[{"\d]|(^|\s)--[a-z][\w-]+|\.(sh|json|toml|rs|mjs|exe)\b|\$\{|(^|\s)(sh|bash|zsh|npx?|node|python3?)\s+-/;
    const programa = [];
    { const w = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT); for (let n = w.nextNode(); n; n = w.nextNode()) { const t = n.textContent.trim(); if (t && PROGRAMA.test(t) && vis(n.parentElement)) programa.push(t.slice(0, 80)); } }
    for (const f of raiz.querySelectorAll('input, textarea')) if (vis(f) && PROGRAMA.test(f.value || '')) programa.push(`(no campo) ${String(f.value).slice(0, 60)}`);
    // ---- o que passa da margem do cartão em que está ----
    const foraDoCartao = [];
    for (const c of raiz.querySelectorAll('[data-componente="cartao"], [data-componente="cartao-de-ajustes"]')) {
      if (!vis(c)) continue; const b = c.getBoundingClientRect();
      for (const e of c.querySelectorAll('*')) { if (!vis(e) || e.closest('dialog')) continue; const q = e.getBoundingClientRect(); if (q.right > b.right + 1 || q.left < b.left - 1) { foraDoCartao.push(`${e.tagName.toLowerCase()} ${Math.round(q.right - b.right)}`); break; } }
    }
    // ---- as frases com verbo à vista, com a função ----
    const VERBO = new Set(('é são era foi foram será seria está estão estava esteve fica ficam ficou ficará fique sai saem saiu sairá saia rodam roda rodou rodará rode vale valem valeu vai vão pode podem pôde deve devem tem têm teve há houve faz fazem fez fará faça abre abrem abriu abra mostra mostram mostrou mostre guarda guardam guardou guarde manda mandam mandou mande espera esperam esperou espere liga ligam ligou ligue desliga desligou desligue usa usam usou use toque toca escolha escolhe escolheu escreva escreve escreveu diga diz dizem disse leia lê leem leu volta voltam voltou volte para parou pare conta contam contou entra entram entrou entre precisa precisam precisou falta faltam faltou aceitou aceita aceitam aceite respondeu responde recusou pediu pede pedem achou acha achei cria criam criou crie aparece aparecem apareceu continua continuam passa passam passou passe muda mudam mudou mude grava gravou grave apaga apagou apague tira tirou tire põe pôs ponha traz trouxe traga confere conferiu confira marca marcou marque vem vieram veio chega chegou chegam deixa deixou deixe indica indique indicou envia enviou envie recebe recebeu receba age agem segue seguem seguiu siga serve servem permite precisava conseguiu consegue tenta tentou tente sabe souber quer quiser ajusta ajustou começa começou começam termina terminou acaba acabou dá deu dê ver vê viu veja').split(' '));
    const INF = /^[a-zà-ú]{3,}(ar|er|ir|ará|erá|irá|ando|endo|indo|ado|ada|ados|adas|ido|ida|idos|idas)$/;
    const NAO_VERBO = new Set('lugar celular par mar ar ter qualquer mulher colher prazer poder dever lar bar militar familiar similar particular popular regular mensal anual agenda nada cada data entrada saída chamada jornada estrada grade idade cidade unidade vida partida ida subida medida tentativa senado mercado estado lado resultado contado período emprego cargo comando escolhido convidado'.split(' '));
    const temVerbo = (t) => t.toLowerCase().split(/[^a-zà-úç]+/).some((p) => VERBO.has(p) || (INF.test(p) && !NAO_VERBO.has(p)));
    const funcaoDe = (el) => {
      const m = el.closest('[data-frase-funcao]'); if (m) return m.dataset.fraseFuncao;
      if (el.closest('.recado.erro, [role=alert]')) return 'erro';
      if (el.closest('.recado')) return 'resultado';
      if (el.closest('dialog')) return 'confirmação';
      return 'sem função dita';
    };
    const frases = [];
    const blocos = new Set();
    { const w = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT);
      for (let n = w.nextNode(); n; n = w.nextNode()) {
        const el = n.parentElement; if (!n.textContent.trim() || !vis(el) || el.closest('svg, script, style, option, button, a, select, label, h1, h2, h3, legend, [role=tab], [data-componente="interruptor"], .linha-rotulo, .rotulo, .rotulo-cfg > p, .valor-cfg, .linha-valor, .rotulo-esq, [data-nome-de-grupo]')) continue;
        if (ehDeQuemUsa(el)) continue;
        const b = el.closest('p, li, div, td, dd') || el; if (blocos.has(b)) continue; blocos.add(b);
        let t = (b.innerText || '').replace(/\s+/g, ' ').trim();
        // o texto dos controles e dos nomes dentro do bloco fica de fora (o bloco que é só um item de lista com botões)
        const cl = b.cloneNode(true); cl.querySelectorAll('button, a, select, label, h1, h2, h3, [data-de-quem-usa], .nota, .balao, .trecho, .linha-rotulo, .rotulo, .rotulo-cfg > p, .valor-cfg, .linha-valor, [data-nome-de-grupo]').forEach((x) => x.remove());
        t = (cl.textContent || '').replace(/\s+/g, ' ').trim();
        if (t.split(' ').length < 3 || !temVerbo(t)) continue;
        frases.push({ texto: t.slice(0, 240), funcao: funcaoDe(el), palavras: t.split(' ').length, onde: (b.id || b.dataset.fraseFuncao || b.className || b.tagName).toString().slice(0, 40) });
      } }
    const palavrasDeExplicacao = frases.filter((f) => f.funcao === 'sem função dita' || f.funcao === 'explicação').reduce((n, f) => n + f.palavras, 0);
    return {
      ajuda_junto: { total: saberMais.length + leitor.length + dicas.length + iconesDeAjuda.length, saber_mais: saberMais.length, leitor_de_tela: leitor.length, dicas: dicas.length, icones: iconesDeAjuda.length,
        exemplos: [...saberMais.map((x) => `saber mais ${x.dataset.saberMais}`), ...leitor.map((x) => `leitor: ${x.textContent.trim().slice(0, 50)}`), ...dicas.map((x) => `dica: ${x.getAttribute('title').slice(0, 50)}`)].slice(0, 200) },
      itens: itens.length, itens_com_texto_repetido: repetidos, linhas_de_dado_ausente: ausentes, dados_iguais_em_todos: iguais,
      sem_conteudo: { cartoes: cartoesVazios, faixas: faixasVazias }, campos_sem_nome: camposSemNome, valores_duas_vezes: duasVezes,
      texto_de_programa: programa, fora_do_cartao: foraDoCartao, frases, palavras_de_explicacao: palavrasDeExplicacao,
    };
  });
}

// os números de uma medida, para a tabela de antes e depois
export function numerosDaFuncao(f) {
  if (!f) return null;
  return { ajuda_junto: f.ajuda_junto.total, itens_com_texto_repetido: f.itens_com_texto_repetido.length, linhas_de_dado_ausente: f.linhas_de_dado_ausente.length,
    dados_iguais_em_todos: f.dados_iguais_em_todos.length, sem_conteudo: f.sem_conteudo.cartoes.length + f.sem_conteudo.faixas.length, campos_sem_nome: f.campos_sem_nome.length,
    valores_duas_vezes: f.valores_duas_vezes.length, texto_de_programa: f.texto_de_programa.length, fora_do_cartao: f.fora_do_cartao.length,
    frases_com_verbo: f.frases.length, frases_sem_funcao: f.frases.filter((x) => x.funcao === 'sem função dita').length, palavras_de_explicacao: f.palavras_de_explicacao };
}
