// G4. Validação pública e PDF do Certificado de Conclusão (decisão 6 do design). Três fluxos com taxas separadas:
// - validar (fluxo_g4_validacao_*): GET /validacao/:id, como a página do QR do certificado;
// - arquivo (fluxo_g4_arquivo_*): POST /validacao/arquivo com a credencial assinada, que passa por POST /credentials/verify do Sunbird
//   (fluxo com a taxa da validação);
// - pdf (fluxo_g4_pdf_*): GET /credenciais/:id/pdf.
// Taxas: D05 G4 (carga 2 validações/s + 1 PDF/s; pico 5 + 3; estresse 20 + 10), em lib/perfis.js.
// Certificados: o setup() lista os alunos com matrícula concluída, resgata G4_CERTS (50) certificados ofertados com a
//   carteira do k6 e espera a api marcar o último como recebido (varredura a cada 30 s, até 90 s).
//   Rode DEPOIS do G2 (usa os certificados que ele emitiu).
// Rodar (de testes-carga/):  PERFIL=smoke|carga|pico|estresse k6 run cenarios/g4.js
import { check, sleep } from 'k6';
import { montarScenarios, limites, OPCOES_BASE } from '../lib/perfis.js';
import { criarFluxo } from '../lib/fluxo.js';
import { criarResumo } from '../lib/resumo.js';
import { API_URL, OPCOES_REDE, get, post, bruto } from '../lib/http.js';
import { receber } from '../lib/carteira.js';
import { registrarErro, credenciaisDo } from '../lib/poc.js';

const fVal = criarFluxo('g4_validacao');
const fArq = criarFluxo('g4_arquivo');
const fPdf = criarFluxo('g4_pdf');

export const options = {
  ...OPCOES_BASE, ...OPCOES_REDE, setupTimeout: '10m',
  scenarios: montarScenarios([{ id: 'g4_validacao', exec: 'validar' }, { id: 'g4_arquivo', exec: 'arquivo' }, { id: 'g4_pdf', exec: 'pdf' }]),
  thresholds: limites([{ id: 'g4_validacao', tipo: 'validacao' }, { id: 'g4_arquivo', tipo: 'validacao' }, { id: 'g4_pdf', tipo: 'pdf' }]),
};

export async function setup() {
  const alvo = Number(__ENV.G4_CERTS) || 50;
  const certs = [];
  for (let pagina = 1; certs.length < alvo; pagina++) {
    const p = get(`${API_URL}/alunos?situacao=concluida&tamanho=100&pagina=${pagina}`, { name: 'setup_alunos' });
    for (const a of p.itens) {
      if (certs.length >= alvo) break;
      const c = credenciaisDo(a.cpf, { tag: 'setup_' }).find((x) => x.tipo === 'certificado' && x.situacao === 'ofertada' && x.ofertaUri);
      if (!c) continue;
      const { credencial } = await receber(c.ofertaUri, { tag: 'setup_' });
      const dono = (credencial.credentialSubject || {}).cpf;
      if (dono !== a.cpf) throw new Error(`credencial trocada: oferta do aluno ${a.cpf} devolveu a do aluno ${dono}`);
      certs.push({ id: c.id, cpf: a.cpf, credencial });
    }
    if (p.pagina * p.tamanho >= p.total) break;
  }
  if (!certs.length) throw new Error('Sem certificados ofertados: rode o G2 antes (ou o seed com --concluintes).');
  const ultimo = certs[certs.length - 1];
  for (let t = 0; t < 90 && !credenciaisDo(ultimo.cpf, { tag: 'setup_' }).some((x) => x.id === ultimo.id && x.situacao === 'recebida'); t++) sleep(1);
  console.log(`G4: ${certs.length} certificados resgatados para a validação.`);
  return { certs };
}

const sorteio = (d) => d.certs[Math.floor(Math.random() * d.certs.length)];

export async function validar(d) {
  const c = sorteio(d);
  const r = await fVal.executar(async () => {
    const v = get(`${API_URL}/validacao/${c.id}`, { name: 'api_validacao_id' });
    if (v.situacao !== 'valido') throw new Error('validação por id: ' + v.situacao);
  });
  check(r, { 'certificado válido (id)': (x) => x.ok });
  registrarErro('g4 validar', r);
}

export async function arquivo(d) {
  const c = sorteio(d);
  const r = await fArq.executar(async () => {
    const v = post(`${API_URL}/validacao/arquivo`, { credencial: c.credencial }, { name: 'api_validacao_arquivo' });
    if (v.situacao !== 'valido') throw new Error('validação pelo arquivo: ' + v.situacao);
  });
  check(r, { 'certificado válido (arquivo)': (x) => x.ok });
  registrarErro('g4 arquivo', r);
}

export async function pdf(d) {
  const c = sorteio(d);
  const r = await fPdf.executar(async () => {
    const res = bruto('GET', `${API_URL}/credenciais/${c.id}/pdf`, undefined, { name: 'api_certificado_pdf', binario: true, timeout: '120s' });
    const b = res.dados;
    if (res.status !== 200) throw new Error('HTTP ' + res.status);
    if (!b || b.byteLength < 1000 || String.fromCharCode(...new Uint8Array(b, 0, 5)) !== '%PDF-') throw new Error('resposta não é um PDF');
    return b.byteLength;
  });
  check(r, { 'PDF gerado': (x) => x.ok });
  registrarErro('g4 pdf', r);
}

export const handleSummary = criarResumo('g4');
