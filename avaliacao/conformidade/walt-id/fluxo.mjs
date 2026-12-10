// Interoperabilidade com a walt.id (design D6). Adaptado de Poc-Inji/avaliacao/conformidade/walt-id/fluxo.mjs.
// Uso: node walt-id/fluxo.mjs receber [v2|v1]      OID4VCI: oferta pre-authorized do oid4vc-service (pelo gateway da POC)
//      node walt-id/fluxo.mjs apresentar [v2|v1]   OID4VP: pedido criado pela api da POC (POST /servicos/pedidos), como a tela cria
// As ofertas vêm do seed da amostra (poc/testes-carga/.dados/seed.json), índices não usados pela amostra (>= 100).
// Grava walt-id/resultados/<versao>-<fluxo>.json, com as últimas linhas de log do container quando algo falha.
import fs from 'node:fs';
import { randomBytes } from 'node:crypto';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { API, http } from '../lib/rede.mjs';
import { verificar } from '../verificador-externo/verificar.mjs';
import { carregarListas } from '../verificador-externo/snapshot.mjs';

const V2 = 'http://localhost:7106', V1 = 'http://localhost:7101'; // portas do host (compose: 7106->7006, 7101->7001)
const CONTAINER = { v2: 'poc-sunbird-v2-waltid-wallet-api2-1', v1: 'poc-sunbird-v2-waltid-wallet-api-1' };
// conta local da v1 (domínio reservado example.com); montada em partes e mascarada nos registros, para não gravar e-mail nos resultados
const CONTA = ['avaliacao', 'example.com'].join('@');
const AUTH = { type: 'email', email: CONTA, password: 'senha-avaliacao' };
const OFERTA = { v2: 100, v1: 101 }; // índice em seed.json, um por carteira (cada código vale um resgate)
const SEED = fileURLToPath(new URL('../../../poc/testes-carga/.dados/seed.json', import.meta.url));

async function req(metodo, url, { json, texto, token } = {}) {
  const headers = {};
  let body;
  if (json !== undefined) { headers['content-type'] = 'application/json'; body = JSON.stringify(json); }
  if (texto !== undefined) { headers['content-type'] = 'text/plain'; body = texto; }
  if (token) headers.authorization = 'Bearer ' + token;
  try {
    const r = await fetch(url, { method: metodo, headers, body, signal: AbortSignal.timeout(60_000) });
    const t = await r.text();
    let corpo = t; try { corpo = JSON.parse(t); } catch { /* texto */ }
    return { status: r.status, corpo };
  } catch (e) { return { status: 0, corpo: e.cause?.code || e.message }; }
}
const logs = (v, desde) => { try { return execSync(`docker logs --since ${desde} ${CONTAINER[v]} 2>&1`, { encoding: 'utf8', maxBuffer: 1 << 26 }).split('\n').slice(-80).join('\n'); } catch (e) { return 'erro ao ler logs: ' + e.message; } };
const gravar = (nome, o) => {
  fs.mkdirSync(new URL('./resultados/', import.meta.url), { recursive: true });
  fs.writeFileSync(new URL(`./resultados/${nome}.json`, import.meta.url), JSON.stringify(o, null, 2).replaceAll(CONTA, '<conta-de-teste>'));
  console.log(JSON.stringify({ ...o, logs: o.logs ? '(gravado)' : undefined }, null, 2).slice(0, 4000));
};
const oferta = (v) => JSON.parse(fs.readFileSync(SEED, 'utf8')).escolares[OFERTA[v]];

// ---------- carteiras ----------
async function carteiraV2() {
  const w = (await req('GET', V2 + '/wallet')).corpo;
  let wid = Array.isArray(w) && w.length ? (w[0].walletId || w[0].id || w[0]) : null;
  const prep = [];
  if (!wid) {
    const c = await req('POST', V2 + '/wallet', { json: { noDidStore: false } }); wid = c.corpo.walletId; prep.push(['criar carteira', c]);
    prep.push(['gerar chave', await req('POST', `${V2}/wallet/${wid}/keys/generate`, { json: { backend: 'jwk', keyType: 'secp256r1' } })]);
    prep.push(['criar did:jwk', await req('POST', `${V2}/wallet/${wid}/dids/create`, { json: { method: 'jwk', options: {} } })]);
  }
  return { wid, prep };
}
async function carteiraV1() {
  let l = await req('POST', V1 + '/wallet-api/auth/login', { json: AUTH });
  if (l.status >= 300) { await req('POST', V1 + '/wallet-api/auth/register', { json: { ...AUTH, name: 'avaliacao' } }); l = await req('POST', V1 + '/wallet-api/auth/login', { json: AUTH }); }
  const token = l.corpo.token;
  const wid = (await req('GET', V1 + '/wallet-api/wallet/accounts/wallets', { token })).corpo.wallets[0].id;
  return { wid, token };
}
const credenciaisV2 = async (wid) => (await req('GET', `${V2}/wallet/${wid}/credentials`)).corpo;
const credenciaisV1 = async ({ wid, token }) => (await req('GET', `${V1}/wallet-api/wallet/${wid}/credentials`, { token })).corpo;

/** Credencial ldp_vc guardada pela carteira (o formato do registro difere entre v1 e v2). */
function ldpDe(reg) {
  const c = reg?.credential ?? reg?.document ?? reg?.parsedDocument ?? reg;
  if (typeof c === 'string') { try { return JSON.parse(c); } catch { return null; } }
  return c?.proof ? c : c?.credential?.proof ? c.credential : null;
}

// ---------- OID4VCI ----------
async function receber(v) {
  const o = oferta(v);
  const desde = new Date(Date.now() - 2000).toISOString();
  let r, antes, depois, extra = {};
  if (v === 'v2') {
    const { wid, prep } = await carteiraV2(); extra = { walletId: wid, preparacao: prep };
    antes = await credenciaisV2(wid);
    r = await req('POST', `${V2}/wallet/${wid}/credentials/receive`, { json: { offerUrl: o.ofertaUri } });
    await new Promise((s) => setTimeout(s, 1500));
    depois = await credenciaisV2(wid);
  } else {
    const c = await carteiraV1(); extra = { walletId: c.wid };
    antes = await credenciaisV1(c);
    r = await req('POST', `${V1}/wallet-api/wallet/${c.wid}/exchange/useOfferRequest`, { texto: o.ofertaUri, token: c.token });
    await new Promise((s) => setTimeout(s, 1500));
    depois = await credenciaisV1(c);
  }
  const novas = Array.isArray(depois) ? depois.length - (Array.isArray(antes) ? antes.length : 0) : 0;
  const reg = novas > 0 ? depois.at(-1) : null;
  const ldp = ldpDe(reg);
  // cruzamento: a credencial que a walt.id guardou passa pelo verificador externo (snapshots da amostra)
  const cruzamento = ldp ? await verificar(ldp, carregarListas()) : null;
  gravar(`${v}-recebimento`, { quando: new Date().toISOString(), versao: '1.2.0', cpf: o.cpf, offerUrl: o.ofertaUri, ...extra,
    http_status: r.status, resposta: r.corpo, recebeu: novas > 0, cpf_confere: ldp ? ldp.credentialSubject?.cpf === o.cpf : null,
    verificador_externo: cruzamento, registro_carteira: reg, logs: novas > 0 && r.status < 300 ? undefined : logs(v, desde) });
}

// ---------- OID4VP ----------
async function apresentar(v) {
  // a api cria o pedido no oid4vc-service (POST /vp/request) e devolve o link openid4vp:// (S30)
  const pedido = await http(API + '/servicos/pedidos', { metodo: 'POST', corpo: { modelo: 'transporte' } });
  if (pedido.status !== 200 && pedido.status !== 201) return gravar(`${v}-apresentacao`, { erro: 'pedido não criado', pedido });
  const { transactionId, qr: url } = pedido.corpo;
  const desde = new Date(Date.now() - 2000).toISOString();
  let r, extra = {};
  if (v === 'v2') {
    const { wid } = await carteiraV2(); extra = { walletId: wid, credenciais_na_carteira: (await credenciaisV2(wid))?.length };
    r = await req('POST', `${V2}/wallet/${wid}/credentials/present`, { json: { requestUrl: url } });
  } else {
    const c = await carteiraV1(); extra = { walletId: c.wid, credenciais_na_carteira: (await credenciaisV1(c))?.length };
    const regs = await credenciaisV1(c);
    r = await req('POST', `${V1}/wallet-api/wallet/${c.wid}/exchange/usePresentationRequest`, { json: { presentationRequest: url, selectedCredentials: (regs ?? []).map((x) => x.id) }, token: c.token });
  }
  await new Promise((s) => setTimeout(s, 1500));
  // a decisão é da api: POST /servicos/apresentacoes lê o /vp/status do oid4vc-service e aplica as regras do domínio
  const decisao = await http(API + '/servicos/apresentacoes', { metodo: 'POST', corpo: { modelo: 'transporte', transactionId } });
  gravar(`${v}-apresentacao`, { quando: new Date().toISOString(), versao: '1.2.0', ...extra, pedido: url, transactionId,
    carteira: { http_status: r.status, resposta: r.corpo }, decisao_api: { http_status: decisao.status, corpo: decisao.corpo },
    logs: decisao.corpo?.decisao === 'aceita' ? undefined : logs(v, desde) });
}

const [modo, alvo] = process.argv.slice(2);
const alvos = alvo ? [alvo] : ['v2', 'v1'];
if (!['receber', 'apresentar'].includes(modo) || alvos.some((x) => !CONTAINER[x])) { console.error('uso: node walt-id/fluxo.mjs <receber|apresentar> [v2|v1]'); process.exit(1); }
for (const x of alvos) await (modo === 'receber' ? receber : apresentar)(x);
