// Uso: node matriz.mjs — lê resultados/estado-1..4.json e gera matriz.json + matriz.md (adaptado da POC Inji).
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const OUT = join(dirname(fileURLToPath(import.meta.url)), 'resultados');
const NOME = { 1: '1 tudo no ar', 2: '2 credential parado', 3: '3 credential + identity + gateway parados', 4: '4 parados + cache' };
const matriz = {};
for (const n of [1, 2, 3, 4]) {
  const e = JSON.parse(readFileSync(join(OUT, `estado-${n}.json`), 'utf8'));
  matriz[n] = { containers: e.containers, fonte: e.fonte, dimensoes: Object.fromEntries(Object.entries(e.agregado).map(([d, a]) => [d, {
    contagem: a.contagem, motivos: a.motivos, resultado: Object.keys(a.contagem).filter((k) => k !== 'n/a').length === 1 ? Object.keys(a.contagem).find((k) => k !== 'n/a') : 'misto' }])) };
}
writeFileSync(join(OUT, 'matriz.json'), JSON.stringify(matriz, null, 1));
// motivo só para o que não é "ok"
const cel = (d) => `${d.resultado}: ${Object.entries(d.contagem).map(([k, c]) => `${k} ${c}`).join(', ')}` +
  Object.entries(d.motivos).filter(([k]) => !['ok', 'n/a'].includes(k)).map(([k, m]) => `<br>_${k}: ${String(m).slice(0, 160)}_`).join('');
let md = '# Emissor parado\n\n52 itens (50 íntegros, 10 deles revogados, e 2 adulterados). `ok` = resultado correto frente à verdade conhecida da amostra; `n/a` = revogação das adulteradas, que não conta.\n\n';
md += '| Estado | Containers | Assinatura (externa) | Revogação (externa) | verify do Sunbird: assinatura | verify do Sunbird: revogação |\n|---|---|---|---|---|---|\n';
for (const n of [1, 2, 3, 4]) {
  const m = matriz[n], g = m.dimensoes;
  md += `| ${NOME[n]} | ${Object.entries(m.containers).map(([k, v]) => `${k}=${v}`).join(' ')} | ${cel(g.assinatura)} | ${cel(g.revogacao)} | ${cel(g.verifyAssinatura)} | ${cel(g.verifyRevogacao)} |\n`;
}
writeFileSync(join(OUT, 'matriz.md'), md);
console.log(md);
