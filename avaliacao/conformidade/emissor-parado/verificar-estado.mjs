// Uso: node verificar-estado.mjs <1|2|3|4|snapshot>   (design D7; adaptado de Poc-Inji/avaliacao/.../verificar-estado.mjs)
// Estados 1-3: DID e status list ao vivo pelo gateway; estado 4: cache tirado no snapshot. Contextos JSON-LD sempre locais.
// Em cada estado roda, nos 52 itens da amostra, o verificador externo e o verify do Sunbird (POST /credentials/verify direto no credentials-service, 3100).
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, rmSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { verificar } from '../verificador-externo/verificar.mjs';
import { nomeArquivo, carregarListas } from '../verificador-externo/snapshot.mjs';
import { gateway, HOST_EMISSOR } from '../lib/rede.mjs';
import { verificarNoSunbird } from '../lib/sunbird-verify.mjs';

const AQUI = dirname(fileURLToPath(import.meta.url));
const estado = process.argv[2];
const INFRA = join(AQUI, '../../../poc/infra');
const AMOSTRA = join(AQUI, '../verificador-externo/amostra');
const OUT = join(AQUI, 'resultados'), CACHE = join(OUT, 'cache');
const { itens } = JSON.parse(readFileSync(join(AMOSTRA, 'amostra.json'), 'utf8'));
for (const i of itens) i.cred = JSON.parse(readFileSync(join(AMOSTRA, i.arquivo), 'utf8'));

const emissor = (c) => (typeof c.issuer === 'string' ? c.issuer : c.issuer?.id);
const urlDid = (did) => `https://${decodeURIComponent(did.slice(8).split(':')[0])}/.well-known/did.json`;
// a chave da lista é o did:rcw; a URL é a rota do credentials-service publicada no gateway (S15)
const urlLista = (c) => [].concat(c.credentialStatus ?? []).find((s) => s.type === 'RevocationList2020Status')?.revocationListCredential;
const rotaLista = (id) => `https://${HOST_EMISSOR}/credentials/status-list/${id}`;
const dids = [...new Set(itens.map((i) => emissor(i.cred)))];
const listasUrls = [...new Set(itens.map((i) => urlLista(i.cred)).filter(Boolean))];
const buscar = async (url) => { const r = await gateway(url, { timeoutMs: 3000 }); return r.status === 200 ? { json: r.corpo } : { erro: r.erro ?? `HTTP ${r.status}` }; };

/** Baixa DIDs e listas para dir/dids e dir/listas; devolve os erros por URL. */
async function baixar(dir) {
  const erros = {};
  mkdirSync(join(dir, 'dids'), { recursive: true }); mkdirSync(join(dir, 'listas'), { recursive: true });
  for (const d of dids) { const r = await buscar(urlDid(d)); if (r.erro) erros[d] = r.erro; else writeFileSync(join(dir, 'dids', nomeArquivo(d)), JSON.stringify(r.json)); }
  for (const u of listasUrls) { const r = await buscar(rotaLista(u)); if (r.erro) erros[u] = r.erro; else writeFileSync(join(dir, 'listas', nomeArquivo(u)), JSON.stringify(r.json)); }
  return erros;
}

if (estado === 'snapshot') {
  rmSync(CACHE, { recursive: true, force: true });
  const erros = await baixar(CACHE);
  if (Object.keys(erros).length) throw new Error('snapshot incompleto: ' + JSON.stringify(erros));
  console.log(`snapshot: ${dids.length} DID(s), ${listasUrls.length} lista(s) em ${CACHE}`);
  process.exit(0);
}
if (!['1', '2', '3', '4'].includes(estado)) { console.error('uso: node verificar-estado.mjs <1|2|3|4|snapshot>'); process.exit(2); }

// prova de que os containers estão como esperado neste estado
const ps = spawnSync('docker', ['compose', 'ps', '-a', '--format', '{{.Service}}={{.State}}', 'identity', 'credential', 'oid4vc-service', 'gateway'], { cwd: INFRA, encoding: 'utf8' });
const containers = Object.fromEntries(ps.stdout.trim().split(/\r?\n/).filter(Boolean).map((l) => l.split('=')));

const cache = estado === '4';
const dir = cache ? CACHE : mkdtempSync(join(tmpdir(), 'sunbird-estado-'));
const erros = cache ? {} : await baixar(dir);
const listas = carregarListas(join(dir, 'listas'));
const dirDids = join(dir, 'dids');

async function item(i) {
  const c = i.cred, did = emissor(c), url = urlLista(c);
  const espValida = i.esperado.assinatura === 'valida', espRevogada = i.esperado.revogacao === 'revogada';
  const o = { arquivo: i.arquivo, tipo: i.tipo, adulterada: i.adulterada ?? null, revogada: espRevogada };
  // (a) assinatura e (b) revogação, verificador externo
  if (erros[did] || !existsSync(join(dirDids, nomeArquivo(did)))) {
    o.assinatura = { r: 'indisponivel', motivo: erros[did] ? `DID não resolvido: ${erros[did]}` : 'DID ausente no cache' };
    o.revogacao = { r: 'indisponivel', motivo: 'sem DID não há como validar a lista' };
  } else {
    const v = await verificar(c, listas, dirDids);
    o.assinatura = { r: (v.assinatura === 'valida') === espValida ? 'ok' : 'falhou', motivo: v.assinatura === 'valida' ? 'ok' : v.motivo };
    if (i.adulterada) o.revogacao = { r: 'n/a', motivo: 'adulterada (vale só a assinatura)' };
    else if (erros[url]) o.revogacao = { r: 'indisponivel', motivo: `status list: ${erros[url]}` };
    else if (!listas[url]) o.revogacao = { r: 'indisponivel', motivo: 'status list ausente no cache' };
    else o.revogacao = { r: ['revogada', 'nao_revogada'].includes(v.revogacao) ? ((v.revogacao === 'revogada') === espRevogada ? 'ok' : 'falhou') : v.revogacao, motivo: v.revogacao };
  }
  // (c) verify do Sunbird (POST /credentials/verify): assinatura e revogação, cada uma contra a verdade; erro da fonte = indisponivel
  const w = await verificarNoSunbird(c);
  if (!(w.http >= 200 && w.http < 300)) o.verifyAssinatura = o.verifyRevogacao = { r: 'indisponivel', motivo: `HTTP ${w.http}` };
  else {
    o.verifyAssinatura = { r: (w.assinatura === 'valida') === espValida ? 'ok' : 'falhou', motivo: JSON.stringify(w.bruto?.checks?.[0] ?? w.bruto) };
    if (i.adulterada) o.verifyRevogacao = { r: 'n/a', motivo: 'adulterada' };
    else if (w.revogacao === 'sem_status') o.verifyRevogacao = { r: 'sem_status', motivo: 'sem o check revoked na resposta' };
    else o.verifyRevogacao = { r: (w.revogacao === 'revogada') === espRevogada ? 'ok' : 'falhou', motivo: w.revogacao };
  }
  return o;
}

const res = [];
for (let n = 0; n < itens.length; n += 10) res.push(...await Promise.all(itens.slice(n, n + 10).map(item)));
if (!cache) rmSync(dir, { recursive: true, force: true });

const agregado = {};
for (const d of ['assinatura', 'revogacao', 'verifyAssinatura', 'verifyRevogacao']) {
  const cont = {}, mot = {};
  for (const x of res) { cont[x[d].r] = (cont[x[d].r] ?? 0) + 1; mot[x[d].r] ??= x[d].motivo; }
  agregado[d] = { contagem: cont, motivos: mot };
}
mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, `estado-${estado}.json`), JSON.stringify({ estado: Number(estado), fonte: cache ? 'cache local' : 'ao vivo', containers, errosDeFonte: erros, agregado, itens: res }, null, 1));
console.log(`estado ${estado}`, containers, JSON.stringify(Object.fromEntries(Object.entries(agregado).map(([d, a]) => [d, a.contagem]))));
