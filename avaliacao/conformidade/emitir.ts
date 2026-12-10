// emitir.ts — gera a amostra da avaliação (design D4). Rode de poc/ (usa o tsx do monorepo):
//   npx tsx ../avaliacao/conformidade/emitir.ts
// 1. seed sintético de 200 + 200 (zera a base da POC) e lote de certificados;
// 2. resgate SEQUENCIAL de 25 Credenciais Escolares e 25 Certificados com o adaptador da carteira de teste,
//    conferindo tipo e CPF (achado 7 dos testes de carga: troca de credencial sob concorrência);
// 3. revogação de 5 + 5 pela api da POC e conferência do bit na status list publicada (o Sunbird atualiza na hora);
// 4. duas adulteradas (proofValue e nomeCompleto) e amostra.json com a verdade de cada item.
// Revogação não se desfaz: o script recusa rodar se amostra.json já existir.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CarteiraTesteArquivos } from '../../poc/apps/api/src/adaptadores/carteira-teste/carteira-teste.js';
import { API, gateway, http } from './lib/rede.mjs';
import { bitDaLista } from './verificador-externo/verificar.mjs';

const AQUI = fileURLToPath(new URL('.', import.meta.url));
const AMOSTRA = join(AQUI, 'verificador-externo', 'amostra');
const SAIDA = join(AMOSTRA, 'amostra.json');
const TESTES_CARGA = fileURLToPath(new URL('../../poc/testes-carga/', import.meta.url));
const POR_TIPO = 25, REVOGAR_POR_TIPO = 5;
const log = (m: string) => console.log(`[${new Date().toISOString().slice(11, 19)}] ${m}`);
const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));
type Cred = Record<string, any>;

async function api(caminho: string, opts: { metodo?: string; corpo?: unknown; ok?: number[] } = {}) {
  const r = await http(API + caminho, opts);
  if (!(opts.ok ?? [200]).includes(r.status)) throw new Error(`${opts.metodo ?? 'GET'} ${caminho} -> ${r.status || r.erro}: ${JSON.stringify(r.corpo).slice(0, 300)}`);
  return r.corpo;
}
const credenciaisDo = async (cpf: string) => (await api(`/alunos/${cpf}/credenciais`)).itens as Cred[];

if (existsSync(SAIDA)) {
  console.error(`Recusado: ${SAIDA} já existe. A revogação não se desfaz; apague a amostra só se quiser outra base.`);
  process.exit(1);
}
mkdirSync(AMOSTRA, { recursive: true });

// 1. base sintética
log('seed 200 + 200 (zera a base da POC)');
execFileSync('node', ['seed/seed.mjs', '--alunos', '200', '--concluintes', '200', '--api', API], { cwd: TESTES_CARGA, stdio: 'inherit' });
const seed = JSON.parse(readFileSync(join(TESTES_CARGA, '.dados', 'seed.json'), 'utf8')) as { escolares: { cpf: string; ofertaUri: string }[] };
const lote = await api('/lotes-emissao', { metodo: 'POST', corpo: { tipo: 'certificado' }, ok: [202] });
for (let t = 0; ; t++) {
  const l = await api(`/lotes-emissao/${lote.id}`);
  if (l.situacao === 'concluido') { log(`lote de certificados: ${l.emitidas}/${l.total}, ${l.falhas} falhas`); break; }
  if (t > 300) throw new Error('lote de certificados não terminou em 5 min');
  await esperar(1000);
}
const concluintes = (await api('/alunos?situacao=concluida&tamanho=100')).itens as { cpf: string }[];
const certs: { cpf: string; ofertaUri: string }[] = [];
for (const a of concluintes) {
  const c = (await credenciaisDo(a.cpf)).find((x) => x.tipo === 'certificado' && x.situacao === 'ofertada' && x.ofertaUri);
  if (c) certs.push({ cpf: a.cpf, ofertaUri: c.ofertaUri });
  if (certs.length === POR_TIPO) break;
}
if (certs.length < POR_TIPO) throw new Error(`só ${certs.length} certificados ofertados`);

// 2. resgate sequencial
const pasta = join(AQUI, '.dados', 'carteira');
const carteira = new CarteiraTesteArquivos({ pasta });
const itens: Cred[] = [];
for (const [tipo, tipoVc, ofertas] of [['escolar', 'CredencialEscolar', seed.escolares.slice(0, POR_TIPO)], ['certificado', 'CertificadoConclusao', certs]] as const) {
  for (const o of ofertas) {
    const { id } = await carteira.resgatar(o.ofertaUri);
    const { credencial } = JSON.parse(readFileSync(join(pasta, id + '.json'), 'utf8')) as { credencial: Cred };
    const tipos: string[] = [].concat(credencial.type);
    if (!tipos.includes(tipoVc)) throw new Error(`tipo inesperado ${tipos} para ${o.cpf}`);
    if (credencial.credentialSubject?.cpf !== o.cpf) throw new Error(`credencial de outro aluno: esperado ${o.cpf}, veio ${credencial.credentialSubject?.cpf}`);
    itens.push({ tipo, cpf: o.cpf, credencial });
  }
  log(`${tipo}: ${ofertas.length} resgatadas, tipo e CPF conferidos`);
}

// a api marca "recebida" pela varredura do recebimento (GET /credentials?tags=, S22); só então a revogação vale
for (let t = 0; ; t++) {
  let faltam = 0;
  for (const it of itens) {
    const e = (await credenciaisDo(it.cpf)).find((x) => x.tipo === it.tipo && x.situacao === 'recebida');
    if (e) it.emissaoId = e.id; else faltam++;
  }
  if (!faltam) break;
  if (t > 12) throw new Error(`${faltam} credenciais não constam como recebidas após 2 min`);
  await esperar(10_000);
}
log('50 recebidas na api');

// 3. revogação: 5 de cada tipo, pela api da POC
const revogar = [...itens.filter((i) => i.tipo === 'escolar').slice(0, REVOGAR_POR_TIPO), ...itens.filter((i) => i.tipo === 'certificado').slice(0, REVOGAR_POR_TIPO)];
for (const it of revogar) {
  await api(`/credenciais/${it.emissaoId}/revogacao`, { metodo: 'POST', corpo: { motivo: 'Avaliação de conformidade (amostra)' } });
  it.revogada = true;
}
// a lista é lida pela rota do credentials-service que o gateway publica (S15); o Sunbird a atualiza na hora, sem job
const bitLigado = async (c: Cred) => {
  const st = c.credentialStatus;
  const r = await gateway(`https://emissor.sunbird.test/credentials/status-list/${st.revocationListCredential}`);
  return r.status === 200 && bitDaLista(r.corpo.credentialSubject.encodedList, Number(st.revocationListIndex));
};
for (let t = 0; ; t++) {
  const pendentes = [];
  for (const it of revogar) if (!(await bitLigado(it.credencial))) pendentes.push(it.cpf);
  if (!pendentes.length) break;
  if (t > 24) throw new Error(`bit não ligado na status list após 2 min: ${pendentes}`);
  await esperar(5000);
}
for (const it of itens.filter((i) => !i.revogada)) if (await bitLigado(it.credencial)) throw new Error(`bit ligado em credencial não revogada: ${it.cpf}`);
log('10 revogadas; bits conferidos na status list publicada (e desligados nas outras 40)');

// 4. arquivos e adulteradas
const registro: Cred[] = [];
itens.forEach((it, n) => {
  const arquivo = `${String(n + 1).padStart(2, '0')}-${it.tipo}.json`;
  writeFileSync(join(AMOSTRA, arquivo), JSON.stringify(it.credencial, null, 2));
  registro.push({ arquivo, tipo: it.tipo, cpf: it.cpf, emissaoId: it.emissaoId, id: it.credencial.id,
    esperado: { assinatura: 'valida', revogacao: it.revogada ? 'revogada' : 'nao_revogada' } });
});
const base = itens.find((i) => i.tipo === 'escolar' && !i.revogada)!;
const adult1 = structuredClone(base.credencial);
const pv: string = adult1.proof.proofValue;
adult1.proof.proofValue = pv.slice(0, -2) + (pv.at(-2) === 'A' ? 'B' : 'A') + pv.at(-1);
const adult2 = structuredClone(base.credencial);
adult2.credentialSubject.nomeCompleto = adult2.credentialSubject.nomeCompleto + ' Adulterado';
for (const [arquivo, cred, como] of [['51-adulterada-proofvalue.json', adult1, 'proofValue alterado'], ['52-adulterada-nome.json', adult2, 'credentialSubject.nomeCompleto alterado']] as const) {
  writeFileSync(join(AMOSTRA, arquivo), JSON.stringify(cred, null, 2));
  registro.push({ arquivo, tipo: 'escolar', cpf: base.cpf, id: cred.id, adulterada: como, esperado: { assinatura: 'invalida', revogacao: 'qualquer' } });
}
writeFileSync(SAIDA, JSON.stringify({ criadoEm: new Date().toISOString(), api: API, itens: registro }, null, 2));
log(`amostra gravada: ${registro.length} itens em ${SAIDA}`);
