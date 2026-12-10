// G5. Operadores consultando o módulo de credenciais enquanto um lote de certificados é processado (decisão 6).
// O setup() dispara o lote de certificados logo antes das leituras; as leituras imitam a atualização das telas
// (features/modulo-credenciais), 50% cada:
//   aba Alunos:   GET /alunos?pagina=P (70% página 1, 30% outra) e, em 60% das vezes, o detalhe de um aluno da lista
//                 (GET /alunos/:cpf + GET /alunos/:cpf/credenciais, como o painel do aluno)
//   aba Emissões: GET /lotes-emissao + GET /chaves-emissao + GET /emissoes/elegiveis?tipo=escolar
// Uma iteração = uma atualização de tela (fluxo_g5_leitura_*); por rota: g5_alunos_lista_ms, g5_aluno_detalhe_ms, g5_emissoes_ms.
// Um VU extra ("lote") acompanha o lote até o fim das leituras (g5_lote_terminou 0/1, g5_lote_segundos, g5_lote_pendentes).
// Taxa: D05 G5 (carga 10 leituras/s; pico 30; estresse 100). Lote: o nº de concluintes semeados (D05: 5.000).
// Cada execução consome os concluintes: semeie de novo antes de repetir.
// Rodar (de testes-carga/):  PERFIL=smoke|carga|pico|estresse k6 run cenarios/g5.js
import { check } from 'k6';
import { Trend, Gauge } from 'k6/metrics';
import { montarScenarios, limites, scenarioUnico, OPCOES_BASE, loteDe } from '../lib/perfis.js';
import { criarFluxo } from '../lib/fluxo.js';
import { criarResumo } from '../lib/resumo.js';
import { API_URL, get } from '../lib/http.js';
import { registrarErro, elegiveis, criarLote, esperarLote } from '../lib/poc.js';

const fluxo = criarFluxo('g5_leitura');
const tAlunos = new Trend('g5_alunos_lista_ms', true);
const tDetalhe = new Trend('g5_aluno_detalhe_ms', true);
const tEmissoes = new Trend('g5_emissoes_ms', true);
const gTerminou = new Gauge('g5_lote_terminou');
const gSegundos = new Gauge('g5_lote_segundos');
const gPendentes = new Gauge('g5_lote_pendentes');

// janela das leituras (s): soma das etapas/duração do scenario de leitura
const seg = (t) => { const m = /^(\d+(?:\.\d+)?)(s|m|h)$/.exec(t); return Number(m[1]) * { s: 1, m: 60, h: 3600 }[m[2]]; };
const leitura = montarScenarios('g5_leitura').g5_leitura;
const JANELA_S = leitura.duration ? seg(leitura.duration) : leitura.stages.reduce((a, s) => a + seg(s.duration), 0);

export const options = {
  ...OPCOES_BASE,
  scenarios: { ...montarScenarios('g5_leitura'), lote: scenarioUnico('vigiar', '2h') },
  thresholds: limites([{ id: 'g5_leitura', tipo: 'interativo' }]),
};

export function setup() {
  const esperado = loteDe('g2');
  const aguardando = elegiveis('certificado');
  if (aguardando !== esperado) console.warn(`G5: o perfil pede lote de ${esperado}, mas há ${aguardando} matrículas elegíveis (vale o seed).`);
  const lote = criarLote('certificado');
  console.log(`G5: lote ${lote.id} disparado com ${lote.total} certificados; leituras por ${JANELA_S} s.`);
  return { lote: lote.id, t0: Date.now() };
}

export function vigiar(d) {
  const falta = Math.max(1, JANELA_S - (Date.now() - d.t0) / 1000);
  const r = esperarLote(d.lote, { limiteS: falta });
  gTerminou.add(r.terminou ? 1 : 0);
  if (r.terminou) gSegundos.add((Date.now() - d.t0) / 1000);
  gPendentes.add(r.lote.total - r.lote.emitidas - r.lote.falhas);
  console.log(`G5: lote ${r.terminou ? 'terminou' : 'ainda em andamento'} após ${((Date.now() - d.t0) / 1000).toFixed(0)} s; ${r.lote.emitidas}/${r.lote.total} emitidas, ${r.lote.falhas} falhas`);
}

const tempo = (trend, fn) => { const t0 = Date.now(); const r = fn(); trend.add(Date.now() - t0); return r; };

export default async function () {
  const r = await fluxo.executar(async () => {
    if (Math.random() < 0.5) {
      const pagina = Math.random() < 0.7 ? 1 : 1 + Math.floor(Math.random() * 20);
      const alunos = tempo(tAlunos, () => get(`${API_URL}/alunos?pagina=${pagina}`, { name: 'api_alunos_lista' }));
      if (alunos.itens.length && Math.random() < 0.6) {
        const a = alunos.itens[Math.floor(Math.random() * alunos.itens.length)];
        tempo(tDetalhe, () => {
          get(`${API_URL}/alunos/${a.cpf}`, { name: 'api_aluno_detalhe' });
          get(`${API_URL}/alunos/${a.cpf}/credenciais`, { name: 'api_aluno_credenciais' });
        });
      }
    } else {
      tempo(tEmissoes, () => {
        get(`${API_URL}/lotes-emissao`, { name: 'api_lotes' });
        get(`${API_URL}/chaves-emissao`, { name: 'api_chaves' });
        get(`${API_URL}/emissoes/elegiveis?tipo=escolar`, { name: 'api_elegiveis' });
      });
    }
  });
  check(r, { 'leitura ok': (x) => x.ok });
  registrarErro('g5', r);
}

const resumoPadrao = criarResumo('g5');
export function handleSummary(data) {
  const v = (n) => data.metrics[n] && data.metrics[n].values.value;
  const saida = resumoPadrao(data);
  const fim = v('g5_lote_terminou') ? `sim, em ${Number(v('g5_lote_segundos')).toFixed(0)} s` : `não (restavam ${v('g5_lote_pendentes')} pendentes)`;
  const extra = `\nLote durante as leituras (G5)\n  terminou dentro da janela  ${fim}\n`;
  for (const k of Object.keys(saida)) if (k.endsWith('.txt')) saida[k] += extra;
  saida.stdout += extra;
  return saida;
}
