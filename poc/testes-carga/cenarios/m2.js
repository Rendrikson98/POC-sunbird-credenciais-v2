// M2. Soak (D05): G1 (resgate) + G3 (portal de serviços) juntos a 50% da taxa de `carga` (perfil `soak`: G1 2,15/s,
// G3 2,5/s), 30 min (1 min de subida + 30). O monitor (executar.sh) registra a memória da api e dos containers;
// aqui vemos a latência. Na suíte original o M2 incluía o U1 (DPI), que esta POC não tem (DECISOES.md).
// Reaproveita g1.js e g3.js (default/setup/teardown). Cada fluxo também grava m2_<g1|g3>_ms com tag fase = f1|f2|f3
// (terços da duração total, DM04); o resumo traz o p95 de cada terço.
// Ofertas: o G1 a 2,15/s por 31 min consome ~4.000 (seed de 5.000).
// Seed: node seed/seed.mjs --alunos 5000 && npx tsx seed/carteiras-g3.ts
// Rodar (de testes-carga/): PERFIL=soak k6 run cenarios/m2.js     (teste curto: PERFIL=smoke, ou PERFIL=soak DURACAO=3m)
import { Trend } from 'k6/metrics';
import { montarScenarios, limites, OPCOES_BASE, PERFIL } from '../lib/perfis.js';
import { criarResumo } from '../lib/resumo.js';
import { OPCOES_REDE } from '../lib/http.js';
import { comFase, decorridoS, linhasFases } from '../lib/fase.js';
import g1Default, { teardown as teardownG1 } from './g1.js';
import g3Default from './g3.js';

const FASES = ['f1', 'f2', 'f3'];
const scenarios = montarScenarios([{ id: 'g1_resgate', exec: 'g1' }, { id: 'g3_validacao', exec: 'g3' }]);
const seg = (t) => { const m = /^(\d+(?:\.\d+)?)(s|m|h)$/.exec(t); return Number(m[1]) * { s: 1, m: 60, h: 3600 }[m[2]]; };
const sc = scenarios.g1_resgate;
const totalS = sc.duration ? seg(sc.duration) : sc.stages.reduce((a, s) => a + seg(s.duration), 0);
const fase = () => FASES[Math.min(2, Math.floor(decorridoS() / (totalS / 3)))];
const tG1 = new Trend('m2_g1_ms', true), tG3 = new Trend('m2_g3_ms', true);

// p95 de cada terço também com limite (2 s, D08): se só o último terço estoura, o threshold acusa a deriva
const porFase = {};
for (const m of ['m2_g1_ms', 'm2_g3_ms']) for (const f of FASES) porFase[`${m}{fase:${f}}`] = ['p(95)<2000'];
export const options = {
  ...OPCOES_BASE, ...OPCOES_REDE, scenarios,
  thresholds: {
    ...limites([{ id: 'g1_resgate', tipo: 'interativo' }, { id: 'g3_validacao', tipo: 'interativo' }]),
    ...(PERFIL === 'estresse' ? {} : porFase),
  },
};

export const teardown = teardownG1;
export const g1 = () => comFase(tG1, fase, () => g1Default());
export const g3 = (d) => comFase(tG3, fase, () => g3Default(d));

const resumoPadrao = criarResumo('m2');
export function handleSummary(data) {
  const saida = resumoPadrao(data);
  const linhas = ['', `Deriva no tempo (M2): p95 por terço da duração (${Math.round(totalS / 3)} s cada)`];
  for (const [nome, rot] of [['m2_g1_ms', 'G1 resgate'], ['m2_g3_ms', 'G3 passe']]) {
    linhas.push(...linhasFases(data, ` ${rot}`, nome, FASES));
    const p = (f) => { const m = data.metrics[`${nome}{fase:${f}}`]; return m && m.values['p(95)']; };
    if (p('f1') && p('f3')) linhas.push(`  p95 último / primeiro terço: ${(p('f3') / p('f1')).toFixed(2)}x`);
  }
  const extra = linhas.join('\n') + '\n(memória: ver resultados/monitor-m2-soak-*.csv)\n';
  for (const k of Object.keys(saida)) if (k.endsWith('.txt')) saida[k] += extra;
  saida.stdout += extra;
  return saida;
}
