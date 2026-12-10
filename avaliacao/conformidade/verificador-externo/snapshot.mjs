// Salva os snapshots usados pelo verificador externo, que não acessa a rede:
// - contextos JSON-LD: cópias locais (os do emissor pelo gateway, os do W3C da web uma única vez);
// - DID document do emissor e status lists: buscados pelo gateway da POC (emissor.sunbird.test).
// Uso: node snapshot.mjs [--dir <pasta>] <credencial.json> ...   (--dir: pasta de destino de DIDs e listas; padrão o snapshot oficial)
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const AQUI = dirname(fileURLToPath(import.meta.url));
export const DIR_CONTEXTOS = join(AQUI, 'contextos');
export const DIR_DIDS = join(AQUI, 'dids');
export const DIR_LISTAS = join(AQUI, 'listas');
export const nomeArquivo = (chave) => encodeURIComponent(chave) + '.json';

/** Status lists salvas: { [did:rcw da lista]: credencialDaLista }. */
export function carregarListas(dir = DIR_LISTAS) {
  if (!existsSync(dir)) return {};
  return Object.fromEntries(readdirSync(dir).filter((f) => f.endsWith('.json'))
    .map((f) => [decodeURIComponent(f.slice(0, -5)), JSON.parse(readFileSync(join(dir, f), 'utf8'))]));
}

// Contextos do emissor (emissor.sunbird.test/contexts/*) vêm do gateway; os do W3C e da suíte, da web uma única vez.
const urlsDeContexto = (ctx, acc = new Set()) => {
  if (typeof ctx === 'string') acc.add(ctx);
  else if (Array.isArray(ctx)) ctx.forEach((c) => urlsDeContexto(c, acc));
  return acc; // objetos inline não precisam de cópia
};

async function salvarContexto(url) {
  const destino = join(DIR_CONTEXTOS, nomeArquivo(url));
  if (existsSync(destino)) return;
  const { gateway, HOST_EMISSOR } = await import('../lib/rede.mjs');
  let doc;
  if (new URL(url).hostname === HOST_EMISSOR) {
    const r = await gateway(url);
    if (r.status !== 200) throw new Error(`${url} -> ${r.status || r.erro}`);
    doc = r.corpo;
  } else {
    const r = await fetch(url, { headers: { accept: 'application/ld+json, application/json' } });
    if (!r.ok) throw new Error(`${url} -> HTTP ${r.status}`);
    doc = await r.json();
  }
  writeFileSync(destino, JSON.stringify(doc, null, 2));
  console.log('contexto salvo:', url);
}

export async function salvar(creds, dir = AQUI) {
  const { gateway, HOST_EMISSOR } = await import('../lib/rede.mjs');
  const dids = join(dir, 'dids'), listas = join(dir, 'listas');
  for (const d of [DIR_CONTEXTOS, dids, listas]) mkdirSync(d, { recursive: true });
  const docs = [...creds];
  for (const c of creds) {
    for (const st of [].concat(c.credentialStatus ?? [])) {
      // a lista só é lida pela rota própria do credentials-service, publicada pelo gateway (S15)
      const r = await gateway(`https://${HOST_EMISSOR}/credentials/status-list/${st.revocationListCredential}`);
      if (r.status !== 200) throw new Error(`status list ${st.revocationListCredential} -> ${r.status || r.erro}`);
      writeFileSync(join(listas, nomeArquivo(st.revocationListCredential)), JSON.stringify(r.corpo, null, 2));
      docs.push(r.corpo);
    }
  }
  for (const d of docs) {
    for (const u of urlsDeContexto(d['@context'])) await salvarContexto(u);
    for (const p of [].concat(d.proof ?? [])) for (const u of urlsDeContexto(p['@context'])) await salvarContexto(u);
  }
  for (const did of new Set(docs.map((d) => (typeof d.issuer === 'string' ? d.issuer : d.issuer?.id)).filter(Boolean))) {
    if (!did.startsWith('did:web:')) throw new Error('só did:web é resolvido: ' + did);
    const host = decodeURIComponent(did.slice(8).split(':')[0]);
    const r = await gateway(`https://${host}/.well-known/did.json`);
    if (r.status !== 200) throw new Error(`DID ${did} -> ${r.status || r.erro}`);
    writeFileSync(join(dids, nomeArquivo(did)), JSON.stringify(r.corpo, null, 2));
    for (const u of urlsDeContexto(r.corpo['@context'])) await salvarContexto(u);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const a = process.argv.slice(2), i = a.indexOf('--dir');
  const dir = i < 0 ? AQUI : a.splice(i, 2)[1];
  await salvar(a.map((f) => JSON.parse(readFileSync(f, 'utf8'))), dir);
}
