// G2. Emissão em lote de Certificados de Conclusão no fim do ano letivo (decisão 6 do design).
// Não é taxa de chegada (D05 G2): 1 VU confere os elegíveis, dispara POST /lotes-emissao (tipo certificado) e acompanha
// GET /lotes-emissao/:id a cada 1 s até "concluido": tempo total, vazão (certificados/min), falhas e a extrapolação
// linear para 730 mil certificados, impressa no resumo.
// O lote é processado em segundo plano pela api com 4 trabalhadores (ProcessadorLotes, CONCORRENCIA = 4).
// Seed (o lote é o nº de concluintes semeados):
//   smoke:  node seed/seed.mjs --alunos 100 --concluintes 50 --sem-escolar
//   carga:  node seed/seed.mjs --alunos 5000 --concluintes 5000
//   pico:   node seed/seed.mjs --alunos 20000 --concluintes 20000
// Rodar (de testes-carga/):  PERFIL=smoke|carga|pico k6 run cenarios/g2.js
import { check } from 'k6';
import { Gauge, Counter } from 'k6/metrics';
import { loteDe, scenarioUnico, OPCOES_BASE } from '../lib/perfis.js';
import { criarFluxo } from '../lib/fluxo.js';
import { criarResumo } from '../lib/resumo.js';
import { elegiveis, criarLote, esperarLote } from '../lib/poc.js';

const fluxo = criarFluxo('g2_lote');
const gTamanho = new Gauge('g2_lote_tamanho');
const gSegundos = new Gauge('g2_lote_segundos');
const gVazao = new Gauge('g2_vazao_cert_min');
const cFalhas = new Counter('g2_falhas');

const TOTAL_ESTADO = 730000; // D05: matrículas na rede pública de Alagoas

export const options = {
  ...OPCOES_BASE,
  scenarios: { g2_lote: scenarioUnico() },
  // sem p95 de D08 (não é fluxo interativo): o lote tem de terminar sem falhas e sem erros HTTP
  thresholds: { http_req_failed: ['rate<0.01'], g2_falhas: ['count==0'], fluxo_g2_lote_ok: ['rate==1'] },
};

export default async function () {
  const esperado = loteDe('g2');
  const aguardando = elegiveis('certificado');
  if (aguardando !== esperado) console.warn(`G2: o perfil pede lote de ${esperado}, mas há ${aguardando} matrículas elegíveis (vale o seed).`);

  const r = await fluxo.executar(async () => {
    const t0 = Date.now();
    const lote = criarLote('certificado');
    const fim = esperarLote(lote.id).lote;
    const seg = (Date.now() - t0) / 1000;
    gTamanho.add(fim.total); gSegundos.add(seg); gVazao.add((fim.total / seg) * 60); cFalhas.add(fim.falhas);
    console.log(`G2: lote ${lote.id} com ${fim.total} certificados em ${seg.toFixed(1)} s; ${fim.emitidas} emitidas, ${fim.ignoradas} ignoradas, ${fim.falhas} falhas`);
    if (fim.falhas) throw new Error(`${fim.falhas} emissão(ões) em falha`);
    return fim.total;
  });
  if (!r.ok) console.error('G2: ' + r.erro.message);
  check(r, { 'lote concluído sem falhas': (x) => x.ok });
}

// Texto do lote (G2) a partir do resumo do k6; usado também pelo M1. Vazio se o lote não rodou.
export function textoLote(data) {
  const v = (n) => (data.metrics[n] && data.metrics[n].values.value);
  const n = v('g2_lote_tamanho'); const s = v('g2_lote_segundos');
  if (!n || !s) return '';
  const vazao = (n / s) * 60;
  const horas = TOTAL_ESTADO / vazao / 60;
  const falhas = data.metrics.g2_falhas ? data.metrics.g2_falhas.values.count : 0;
  return [
    '', 'Lote de certificados (G2)',
    `  tamanho do lote            ${n}`,
    `  tempo até concluir         ${s.toFixed(1)} s (${(s / 60).toFixed(1)} min)`,
    `  vazão                      ${vazao.toFixed(1)} certificados/min (${(n / s).toFixed(2)}/s)`,
    `  falhas                     ${falhas}`,
    `  extrapolação linear p/ 730 mil (D05): ${horas.toFixed(1)} h (${(horas / 24).toFixed(1)} dias) com 4 trabalhadores na api`,
    '  (linear: ignora o crescimento do Postgres e do oid4vc-service)',
    '',
  ].join('\n');
}

const resumoPadrao = criarResumo('g2');
export function handleSummary(data) {
  const saida = resumoPadrao(data);
  const extra = textoLote(data);
  if (!extra) return saida;
  for (const k of Object.keys(saida)) if (k.endsWith('.txt')) saida[k] += extra;
  saida.stdout += extra;
  return saida;
}
