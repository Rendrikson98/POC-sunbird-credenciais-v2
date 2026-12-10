// G3. Verificação no portal de serviços: modelo Transporte escolar (decisões 2 e 3 do design).
// Fluxo medido (fluxo_g3_validacao_*), igual à tela do portal de serviços + carteira:
//   a api cria o pedido do modelo (POST /servicos/pedidos, S30), a carteira lê o pedido pelo gateway e envia a JWT-VP
//   ES256 do titular com a ldp_vc embutida (assinada no k6, S29), e a api conclui a apresentação
//   (POST /servicos/apresentacoes: status no oid4vc e emissor em credentials/search, S31). Sucesso só com decisão "aceita" e nenhum motivo.
// Carteiras: G3_CARTEIRAS (50) preparadas por seed/carteiras-g3.ts; cada iteração usa uma ao acaso (pedido e nonce novos).
// Taxa: D05 G3 (carga 5/s; pico 15/s; estresse até 50/s), em lib/perfis.js.
// Seed: node seed/seed.mjs --alunos 5000 && npx tsx seed/carteiras-g3.ts
// Rodar (de testes-carga/):  PERFIL=smoke|carga|pico|estresse k6 run cenarios/g3.js
import { SharedArray } from 'k6/data';
import { check } from 'k6';
import { montarScenarios, limites, OPCOES_BASE } from '../lib/perfis.js';
import { criarFluxo } from '../lib/fluxo.js';
import { criarResumo } from '../lib/resumo.js';
import { OPCOES_REDE } from '../lib/http.js';
import { apresentar } from '../lib/carteira.js';
import { criarPedido } from '../lib/verificador.js';
import { registrarErro, concluirApresentacao } from '../lib/poc.js';

const carteiras = new SharedArray('carteiras', () => JSON.parse(open('../.dados/carteiras-g3.json')));
const fluxo = criarFluxo('g3_validacao');
const MODELO = 'transporte';

export const options = {
  ...OPCOES_BASE, ...OPCOES_REDE,
  scenarios: montarScenarios('g3_validacao'),
  thresholds: limites([{ id: 'g3_validacao', tipo: 'interativo' }]),
};

export default async function () {
  const carteira = carteiras[Math.floor(Math.random() * carteiras.length)];
  const r = await fluxo.executar(async () => {
    const s = criarPedido(MODELO);
    await apresentar(carteira, s.requestUri);
    const av = concluirApresentacao(MODELO, s.transactionId);
    if (av.decisao !== 'aceita' || (av.motivos || []).length) throw new Error(`apresentação ${av.decisao}: ${(av.motivos || []).join('; ')}`);
  });
  check(r, { 'passe verificado': (x) => x.ok });
  registrarErro('g3', r);
}

export const handleSummary = criarResumo('g3');
