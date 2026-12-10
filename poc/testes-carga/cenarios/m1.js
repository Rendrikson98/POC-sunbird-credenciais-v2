// M1. Carga mista (D05): G3 `pico` (portal de serviços) ao mesmo tempo que o G2 dispara e esvazia um lote de
// certificados. Mede se a emissão em lote (api + oid4vc-service) degrada a verificação, que passa pela mesma api.
// Métrica principal: p95 do G3 < 5 s no pico (D08), a comparar com o G3 `pico` isolado (cenarios/g3.js, PERFIL=pico).
// Na suíte original o M1 usava o U1 (catraca do RU, DPI); esta POC não tem a universidade e usa o G3 (DECISOES.md).
// Reaproveita g3.js (fluxo, setup) e g2.js (lote, texto do resumo): nada copiado.
// Duração: o patamar do G3 vai a 10m (lib/duracao-padrao.js), como na POC Sunbird.
//   m1_g3_ms{fase:lote} = chamadas nos primeiros LOTE_MIN min (padrão 3: o lote de 5.000 leva ~2 min); {fase:pos} = depois.
// Seed: node seed/seed.mjs --alunos 5000 --concluintes 5000 && npx tsx seed/carteiras-g3.ts
// Rodar (de testes-carga/): PERFIL=pico LOTE=5000 k6 run cenarios/m1.js   (smoke: PERFIL=smoke, seed 200/50)
import '../lib/duracao-padrao.js';
import { Trend } from 'k6/metrics';
import { OPCOES_BASE, limites, montarScenarios, scenarioUnico, PERFIL } from '../lib/perfis.js';
import { criarResumo } from '../lib/resumo.js';
import { OPCOES_REDE } from '../lib/http.js';
import { comFase, decorridoS, linhasFases } from '../lib/fase.js';
import g3Default from './g3.js';
import g2Default, { textoLote } from './g2.js';

const tG3 = new Trend('m1_g3_ms', true);
const LOTE_MIN = Number(__ENV.LOTE_MIN) || 3;
const fase = () => (decorridoS() < LOTE_MIN * 60 ? 'lote' : 'pos');
const P95 = PERFIL === 'pico' ? 5000 : 2000;

export const options = {
  ...OPCOES_BASE, ...OPCOES_REDE,
  scenarios: { ...montarScenarios([{ id: 'g3_validacao', exec: 'g3' }]), g2_lote: scenarioUnico('g2') },
  thresholds: {
    ...limites([{ id: 'g3_validacao', tipo: 'interativo' }]), // http_req_failed, fluxo_g3_validacao_ms p95 e _ok
    ...(PERFIL === 'estresse' ? {} : { 'm1_g3_ms{fase:lote}': [`p(95)<${P95}`], 'm1_g3_ms{fase:pos}': ['max>=0'] }),
    g2_falhas: ['count==0'], fluxo_g2_lote_ok: ['rate==1'],
  },
};

export const g3 = (d) => comFase(tG3, fase, () => g3Default(d));
export const g2 = g2Default;

const resumoPadrao = criarResumo('m1');
export function handleSummary(data) {
  const saida = resumoPadrao(data);
  const extra = [
    ...linhasFases(data, '\nG3 durante e depois do lote (M1): comparar com o G3 pico isolado', 'm1_g3_ms', ['lote', 'pos']),
    `  (fase "lote" = primeiros ${LOTE_MIN} min; o tempo real do lote está abaixo)`,
    textoLote(data) || '\nLote (G2): não terminou/sem métricas',
  ].join('\n') + '\n';
  for (const k of Object.keys(saida)) if (k.endsWith('.txt')) saida[k] += extra;
  saida.stdout += extra;
  return saida;
}
