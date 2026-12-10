// Verificador externo e independente de credenciais do Sunbird RC (ldp_vc VCDM 1.1, prova Ed25519Signature2020,
// revogação por RevocationList2020, com a lista publicada como credencial assinada pelo mesmo emissor).
// Adaptado de Poc-Inji/avaliacao/conformidade/verificador-externo/verificar.mjs e de
// poc-sunbird-rc/avaliacao/conformidade/verificador-externo/verificar.mjs (mesmas bibliotecas e o mesmo patch do n3).
// Sem rede: contextos JSON-LD e DID documents vêm de snapshots locais (ver snapshot.mjs).
import { readFileSync, existsSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { ed25519 } from '@noble/curves/ed25519.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { base58 } from '@scure/base';
import { JsonLdParser } from 'jsonld-streaming-parser';
import { RDFC10 } from 'rdfjs-c14n';
import N3 from 'n3';
import { DIR_CONTEXTOS, DIR_DIDS, nomeArquivo } from './snapshot.mjs';

const enc = new TextEncoder();
const concat = (a, b) => Uint8Array.from([...a, ...b]);

// ---------- snapshots locais ----------
const lerSnapshot = (dir, chave, o) => {
  const f = join(dir, nomeArquivo(chave));
  if (!existsSync(f)) throw new Error(`snapshot ausente (${o}): ${chave}`);
  return JSON.parse(readFileSync(f, 'utf8'));
};
/** Contextos buscados durante a canonicalização (o teste confere que todos vieram do disco). */
export const contextosLidos = [];
const carregadorLocal = { load: async (url) => { contextosLidos.push(url); return lerSnapshot(DIR_CONTEXTOS, url, 'contexto'); } };
export const carregarDid = (did, dir = DIR_DIDS) => lerSnapshot(dir, did, 'DID');

// ---------- JSON-LD -> RDF -> RDFC-1.0 ----------
export async function canonicalizar(doc) {
  const quads = await new Promise((ok, falha) => {
    const q = [];
    const p = new JsonLdParser({ documentLoader: carregadorLocal });
    p.on('data', (x) => q.push(x)).on('error', falha).on('end', () => ok(q));
    p.write(JSON.stringify(doc));
    p.end();
  });
  // Documento que expande para 0 quads assina "vazio": qualquer adulteração passaria. Recusar.
  if (!quads.length) throw new Error('documento expande para zero quads (termos descartados)');
  return new RDFC10().canonicalize(quads);
}

const ESC = { '\\': '\\\\', '"': '\\"', '\n': '\\n', '\r': '\\r' };
const escLit = (v) => v.replace(/[\\"\n\r]/g, (c) => ESC[c]);
const XSD_STRING = 'http://www.w3.org/2001/XMLSchema#string';
const termo = (t) => t.termType === 'NamedNode' ? `<${t.value}>` : t.termType === 'BlankNode' ? `_:${t.value}`
  : `"${escLit(t.value)}"` + (t.language ? `@${t.language}` : t.datatype.value === XSD_STRING ? '' : `^^<${t.datatype.value}>`);
// shortcut: monkey-patch global do n3 (usado pelo rdfjs-c14n), que abrevia literais tipados e quebra o N-Quads canônico
// (A29 da POC Sunbird); remover se o rdfjs-c14n passar a emitir N-Quads estrito.
N3.Writer.prototype.quadToString = (s, p, o, g) => nquad({ subject: s, predicate: p, object: o, graph: g ?? { termType: 'DefaultGraph' } });
const nquad = (q) => `${termo(q.subject)} ${termo(q.predicate)} ${termo(q.object)}` + (q.graph.termType === 'DefaultGraph' ? '' : ` ${termo(q.graph)}`) + ' .\n';

// ---------- chaves ----------
// publicKeyMultibase: 'z' + base58btc; com ou sem prefixo multicodec ed25519-pub (0xed 0x01).
export function chavePublicaEd25519(vm) {
  if (!vm.publicKeyMultibase?.startsWith('z')) throw new Error('verificationMethod sem publicKeyMultibase base58btc');
  let b = base58.decode(vm.publicKeyMultibase.slice(1));
  if (b.length === 34 && b[0] === 0xed && b[1] === 0x01) b = b.slice(2);
  if (b.length !== 32) throw new Error(`chave ed25519 com ${b.length} bytes`);
  return b;
}
const achaVm = (did, id, dir) => carregarDid(did, dir).verificationMethod?.find((v) => v.id === id);

// ---------- Ed25519Signature2020 sobre RDFC ----------
// hashData = sha256(c14n(proofConfig)) || sha256(c14n(doc sem proof)), com proofConfig = proof sem proofValue e com o
// @context do documento (proof primeiro; ordem conferida com credenciais reais, como na A29 da POC Sunbird v1).
export async function verificarProva(cred, dirDids) {
  const { proof: provas, ...doc } = cred;
  const proof = [].concat(provas ?? []).find((x) => x?.type === 'Ed25519Signature2020');
  if (!proof) throw new Error(`proof ausente ou tipo não suportado: ${[].concat(provas ?? []).map((x) => x?.type)}`);
  const { proofValue, ...config } = proof;
  if (!proofValue?.startsWith('z')) throw new Error('proofValue não é multibase base58btc');
  const sig = base58.decode(proofValue.slice(1));
  const did = proof.verificationMethod.split('#')[0];
  if (did !== (typeof cred.issuer === 'string' ? cred.issuer : cred.issuer?.id)) throw new Error('verificationMethod não é do emissor');
  const vm = achaVm(did, proof.verificationMethod, dirDids);
  if (!vm) throw new Error(`verificationMethod não encontrado no DID snapshot: ${proof.verificationMethod}`);
  const dados = concat(sha256(enc.encode(await canonicalizar({ ...config, '@context': doc['@context'] }))), sha256(enc.encode(await canonicalizar(doc))));
  return ed25519.verify(sig, dados, chavePublicaEd25519(vm));
}

// ---------- revogação (RevocationList2020) ----------
// encodedList: base64 (url-safe) de GZIP, sem prefixo multibase; bit 0 é o bit mais à esquerda do primeiro byte.
export function bitDaLista(encodedList, indice) {
  if (!encodedList) throw new Error('encodedList ausente');
  const bytes = gunzipSync(Buffer.from(encodedList, 'base64url'));
  if (indice < 0 || indice >> 3 >= bytes.length) throw new Error('índice fora da lista');
  return (bytes[indice >> 3] & (0x80 >> (indice & 7))) !== 0;
}

// O credentialStatus traz um did:rcw em revocationListCredential, não uma URL (S15): quem verifica tem de conhecer a rota
// https://<emissor>/credentials/status-list/<did:rcw>. O snapshot é indexado pelo did:rcw.
const statusDe = (cred) => [].concat(cred.credentialStatus ?? []).find((s) => s.type === 'RevocationList2020Status');

/** listas: { [did:rcw da lista]: credencialDaLista }; sem lista disponível => indisponivel. */
export function verificarRevogacao(credencial, listas = {}) {
  const st = statusDe(credencial);
  if (!st) return 'sem_status';
  const lista = listas[st.revocationListCredential]?.credentialSubject?.encodedList;
  const idx = Number(st.revocationListIndex);
  if (!lista || !Number.isInteger(idx)) return 'indisponivel';
  try { return bitDaLista(lista, idx) ? 'revogada' : 'nao_revogada'; } catch { return 'indisponivel'; }
}

// A lista é uma VC do emissor: o bit só vale se a assinatura dela conferir.
async function listaValida(cred, listas, dirDids) {
  const st = statusDe(cred);
  const lista = st && listas[st.revocationListCredential];
  if (!lista) return true; // sem lista, verificarRevogacao responde indisponivel
  try { return await verificarProva(lista, dirDids); } catch { return false; }
}

// ---------- API pública ----------
/** Devolve { id, assinatura: valida|invalida|indisponivel, motivo, revogacao }. DID ausente no snapshot = indisponivel. */
export async function verificar(cred, listas = {}, dirDids = DIR_DIDS) {
  const r = { id: cred?.id ?? null, assinatura: 'invalida', motivo: '', revogacao: 'indisponivel' };
  try {
    const ok = await verificarProva(cred, dirDids);
    r.assinatura = ok ? 'valida' : 'invalida';
    r.motivo = ok ? 'ok' : 'assinatura Ed25519 não confere';
    r.revogacao = (await listaValida(cred, listas, dirDids)) ? verificarRevogacao(cred, listas) : 'lista_invalida';
  } catch (e) {
    r.motivo = e.message;
    if (/snapshot ausente \(DID\)/.test(e.message)) r.assinatura = 'indisponivel';
  }
  return r;
}

// CLI: node verificar.mjs <credencial.json> ...  (listas e DIDs dos snapshots locais)
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { carregarListas } = await import('./snapshot.mjs');
  for (const f of process.argv.slice(2)) console.log(JSON.stringify(await verificar(JSON.parse(readFileSync(f, 'utf8')), carregarListas())));
}
