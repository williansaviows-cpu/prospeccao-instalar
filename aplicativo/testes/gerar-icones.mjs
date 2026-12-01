// Gera ui/icones.js: o desenho vetorial dos ícones, sem mudança, de duas medidas: os 62 ícones medidos
// pelo gerente (desenho/medidas/linkedin-icones.json) e os tirados das cópias das páginas pelo id
// (desenho/medidas/paginas/icones.json, por testes/recortar-medidas.mjs). Uso: node testes/gerar-icones.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const app = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const ICONES = {};
const g = JSON.parse(fs.readFileSync(path.join(app, 'desenho', 'medidas', 'linkedin-icones.json'), 'utf8'));
for (const [id, v] of Object.entries(g)) {
  const abre = v.svg.slice(0, v.svg.indexOf('>') + 1);
  const vb = /viewBox="([^"]+)"/.exec(abre);
  const fill = /\sfill="([^"]+)"/.exec(abre);
  ICONES[id] = { viewBox: vb ? vb[1] : '0 0 24 24', fill: fill ? fill[1] : null, corpo: v.svg.slice(abre.length, v.svg.lastIndexOf('</svg>')), origem: 'medidas/linkedin-icones.json' };
}
const p = JSON.parse(fs.readFileSync(path.join(app, 'desenho', 'medidas', 'paginas', 'icones.json'), 'utf8'));
for (const [id, v] of Object.entries(p)) if (!ICONES[id]) ICONES[id] = { viewBox: v.viewBox, fill: v.fill, corpo: v.corpo, origem: `medidas/paginas/icones.json (cópia ${v.pagina})` };
fs.writeFileSync(path.join(app, 'ui', 'icones.js'), `// GERADO por testes/gerar-icones.mjs (não editar à mão): o desenho vetorial medido, sem mudança.\nexport const ICONES = ${JSON.stringify(ICONES)};\n`);
console.log(`icones.js: ${Object.keys(ICONES).length} ícones (${Object.keys(g).length} do arquivo do gerente, ${Object.keys(p).length} das cópias das páginas)`);
