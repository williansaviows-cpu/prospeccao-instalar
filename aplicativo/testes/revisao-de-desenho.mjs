// A revisão de desenho por programa (C26-08), tirada de percorrer-telas.mjs para os blocos do ensaio a usarem também (ordem
// prospeccao-desenho-telas-nomes-e-textos@2, passo 11: a revisão com dado do tamanho que a vida real tem, no bloco do
// desenho). Mede, na tela aberta: nada fora da janela, nenhum controle fora da caixa dele, nenhum texto fora do botão ou da
// caixa, nenhum texto cortado sem reticências (inclusive a dica dentro do campo e a opção escolhida de cada caixa de
// escolha) e nada sobre outro. Igual ao que era, só mudou de arquivo.
export async function medirDesenho(page) {
  return page.evaluate(() => {
    const W = document.documentElement.clientWidth;
    const problemas = [];
    const nomeDe = (el) => {
      const t = (el.innerText || el.value || el.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 40);
      return el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (typeof el.className === 'string' && el.className ? '.' + el.className.trim().split(/\s+/).join('.') : '') + (t ? ` ${t}` : '');
    };
    const vis = (el) => {
      if (el.closest('.so-leitor')) return false;
      const st = getComputedStyle(el);
      if (st.display === 'none' || st.visibility === 'hidden' || Number(st.opacity) === 0) return false;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    };
    const temTexto = (el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    const retTexto = (el) => {
      let u = null;
      for (const n of el.childNodes) {
        if (n.nodeType !== 3 || !n.textContent.trim()) continue;
        const rg = document.createRange(); rg.selectNodeContents(n);
        for (const r of rg.getClientRects()) {
          if (r.width < 0.5) continue;
          u = u ? { left: Math.min(u.left, r.left), right: Math.max(u.right, r.right), top: Math.min(u.top, r.top), bottom: Math.max(u.bottom, r.bottom) } : { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
        }
      }
      return u;
    };
    const CAIXA = '.modal, .cartao, .config-cartao, .msg-cartao, .passo, .nota, .config-lado, .topo, li, button';
    const modal = document.querySelector('dialog[open]');
    const camada = (el) => { for (let x = el; x && x !== document.body; x = x.parentElement) { const st = getComputedStyle(x); if (['absolute', 'fixed', 'sticky'].includes(st.position) && st.zIndex !== 'auto') return x; } return null; };
    if (document.documentElement.scrollWidth > W + 1) problemas.push({ tipo: 'fora-da-janela', el: 'página', det: `largura da página ${document.documentElement.scrollWidth} > janela ${W}` });
    const todos = [...(modal || document.body).querySelectorAll('*')].filter((el) => !['SCRIPT', 'STYLE', 'OPTION', 'BR'].includes(el.tagName) && !(el instanceof SVGElement) && vis(el));
    if (modal) { const r = modal.getBoundingClientRect(); if (r.left < -1 || r.right > W + 1 || r.top < -1 || r.bottom > document.documentElement.clientHeight + 1) problemas.push({ tipo: 'fora-da-janela', el: 'modal', det: `modal de ${Math.round(r.left)},${Math.round(r.top)} a ${Math.round(r.right)},${Math.round(r.bottom)}` }); }
    const controles = todos.filter((el) => el.matches('button, input, select, textarea, a[href]'));
    const textos = todos.filter(temTexto);
    let medidos = 0;
    for (const el of controles) {
      medidos++;
      const r = el.getBoundingClientRect();
      if (r.left < -1 || r.right > W + 1) problemas.push({ tipo: 'fora-da-janela', el: nomeDe(el), det: `de ${Math.round(r.left)} a ${Math.round(r.right)}, janela ${W}` });
      const cx = el.parentElement && el.parentElement.closest(CAIXA);
      if (cx) { const c = cx.getBoundingClientRect(); if (r.left < c.left - 1 || r.right > c.right + 1) problemas.push({ tipo: 'fora-da-caixa', el: nomeDe(el), det: `controle de ${Math.round(r.left)} a ${Math.round(r.right)}; caixa ${nomeDe(cx)} de ${Math.round(c.left)} a ${Math.round(c.right)}` }); }
    }
    for (const el of textos) {
      medidos++;
      const t = retTexto(el);
      if (!t) continue;
      // a caixa do próprio texto, a do botão ou caixa em volta, e toda caixa que corta (overflow escondido)
      const dono = el.closest(CAIXA);
      let comReticencias = false;
      for (let x = el; x && x !== document.body; x = x.parentElement) {
        const st = getComputedStyle(x);
        const c = x.getBoundingClientRect();
        const passa = t.left < c.left - 1 || t.right > c.right + 1;
        const corta = ['hidden', 'clip'].includes(st.overflowX);
        const rola = ['auto', 'scroll'].includes(st.overflowX);
        if (passa && corta) {
          const reticencias = st.textOverflow === 'ellipsis' || getComputedStyle(el).textOverflow === 'ellipsis';
          if (!reticencias) problemas.push({ tipo: 'cortado-sem-reticencias', el: nomeDe(el), det: `texto de ${Math.round(t.left)} a ${Math.round(t.right)} cortado por ${nomeDe(x)}` });
          // cortado com reticências dentro da caixa que corta: o resto do texto não aparece, nem fora da janela
          else { const c2 = x.getBoundingClientRect(); comReticencias = c2.right <= W + 1 && c2.left >= -1; }
          break;
        }
        if (passa && rola) break;
        if (passa && (x === el || x === dono)) { problemas.push({ tipo: 'texto-fora-da-caixa', el: nomeDe(el), det: `texto de ${Math.round(t.left)} a ${Math.round(t.right)}; caixa ${nomeDe(x)} de ${Math.round(c.left)} a ${Math.round(c.right)}` }); break; }
        if (x === dono) break;
      }
      if (!comReticencias && (t.right > W + 1 || t.left < -1)) problemas.push({ tipo: 'fora-da-janela', el: nomeDe(el), det: `texto de ${Math.round(t.left)} a ${Math.round(t.right)}, janela ${W}` });
    }
    // dica dentro do campo (placeholder) de uma linha: tem de caber na largura útil do campo
    const tela = document.createElement('canvas').getContext('2d');
    for (const el of controles.filter((x) => x.matches('input[placeholder]') && !x.value)) {
      const st = getComputedStyle(el);
      tela.font = `${st.fontWeight} ${st.fontSize} ${st.fontFamily}`;
      const util = el.clientWidth - parseFloat(st.paddingLeft) - parseFloat(st.paddingRight);
      const largura = tela.measureText(el.placeholder).width;
      if (largura > util + 1) problemas.push({ tipo: 'cortado-sem-reticencias', el: nomeDe(el), det: `dica ${el.placeholder} com ${Math.round(largura)} px num campo de ${Math.round(util)} px` });
    }
    // caixa de escolha (select): a opção escolhida tem de caber antes da seta (a seta do navegador ocupa ~20 px)
    for (const el of controles.filter((x) => x.matches('select') && x.selectedIndex >= 0)) {
      const st = getComputedStyle(el);
      tela.font = `${st.fontWeight} ${st.fontSize} ${st.fontFamily}`;
      // a seta nativa (~20 px) só existe com a aparência nativa; sem ela, a seta mora no recuo da direita
      const util = el.clientWidth - parseFloat(st.paddingLeft) - parseFloat(st.paddingRight) - (st.appearance === 'none' || st.webkitAppearance === 'none' ? 0 : 20);
      const texto = el.options[el.selectedIndex].text;
      const largura = tela.measureText(texto).width;
      if (largura > util + 1) problemas.push({ tipo: 'cortado-sem-reticencias', el: nomeDe(el), det: `opção ${texto.slice(0, 50)} com ${Math.round(largura)} px numa caixa de ${Math.round(util)} px úteis` });
    }
    // sobreposição: textos e controles que não são da mesma família nem estão em camadas diferentes
    // a parte à vista: o que a rolagem de uma caixa (o corpo do modal com o texto comprido) esconde não está sobre nada
    const recorte = (el, r) => {
      let q = { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
      for (let x = el.parentElement; x && x !== document.body; x = x.parentElement) {
        const st = getComputedStyle(x);
        if (['hidden', 'auto', 'scroll', 'clip'].includes(st.overflowY)) { const c = x.getBoundingClientRect(); q = { left: Math.max(q.left, c.left), right: Math.min(q.right, c.right), top: Math.max(q.top, c.top), bottom: Math.min(q.bottom, c.bottom) }; }
      }
      return q;
    };
    const itens = [...new Set([...controles, ...textos])].map((el) => {
      const r = el.matches('button, input, select, textarea, a[href]') ? el.getBoundingClientRect() : (retTexto(el) || el.getBoundingClientRect());
      return { el, r: recorte(el, r), camada: camada(el) };
    });
    for (let a = 0; a < itens.length; a++) {
      for (let b = a + 1; b < itens.length; b++) {
        const A = itens[a]; const B = itens[b];
        if (A.camada !== B.camada || A.el.contains(B.el) || B.el.contains(A.el)) continue;
        const l = Math.max(A.r.left, B.r.left); const r = Math.min(A.r.right, B.r.right);
        const tp = Math.max(A.r.top, B.r.top); const bt = Math.min(A.r.bottom, B.r.bottom);
        if (r - l > 2 && bt - tp > 2) problemas.push({ tipo: 'sobreposto', el: nomeDe(A.el), det: `sobre ${nomeDe(B.el)} (${Math.round(r - l)}×${Math.round(bt - tp)})` });
      }
    }
    return { medidos, problemas };
  });
}
