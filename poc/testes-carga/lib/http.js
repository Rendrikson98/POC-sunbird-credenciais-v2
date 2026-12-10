// http.js — helpers JSON sobre k6/http (copiado da POC Inji) com as bases da POC Sunbird.
import http from 'k6/http';

// Bases (decisão 2 do design):
//   api da POC: porta local, sem o proxy do Vite (4100; outra se a 4100 estiver ocupada, via API_URL);
//   carteira: gateway HTTPS emissor.sunbird.test, como o celular. CAMINHO=direto troca o gateway pela porta local do oid4vc (3500).
export const API_URL = (__ENV.API_URL || 'http://127.0.0.1:4100').replace(/\/$/, '');
export const CAMINHO = __ENV.CAMINHO || 'gateway';
if (!['gateway', 'direto'].includes(CAMINHO)) throw new Error(`CAMINHO inválido: "${CAMINHO}". Use gateway ou direto.`);
export const GATEWAY = 'https://emissor.sunbird.test';
const GATEWAY_HOST = __ENV.GATEWAY_HOST || '127.0.0.1:8444';
const OID4VC_DIRETO = (__ENV.OID4VC_URL || 'http://127.0.0.1:3500').replace(/\/$/, '');

/** Opções de rede para espalhar em `options`: o nome do gateway aponta para a porta local, com o certificado próprio. */
export const OPCOES_REDE = CAMINHO === 'gateway'
  ? { hosts: { 'emissor.sunbird.test:443': GATEWAY_HOST }, insecureSkipTLSVerify: true }
  : {};

/** Endereço que a carteira chama para uma URL do gateway (as ofertas e pedidos trazem sempre o gateway). */
export function carteiraUrl(url) {
  if (CAMINHO === 'gateway' || !url.startsWith(GATEWAY + '/')) return url;
  return OID4VC_DIRETO + url.slice(GATEWAY.length);
}

/** Base do emissor para a carteira (token, nonce, credencial e metadados). */
export const EMISSOR_CARTEIRA = carteiraUrl(GATEWAY + '/').replace(/\/$/, '');

const tentaJson = (txt) => { try { return txt ? JSON.parse(txt) : null; } catch (_) { return txt; } };

/**
 * Requisição sem lançar erro por status. Devolve { status, dados, res }.
 * opts: { name (tag da etapa), token, headers, ok: [200], timeout, tags, binario, form }
 * `form: true` manda o corpo como application/x-www-form-urlencoded (objeto simples).
 */
export function bruto(metodo, url, corpo, opts = {}) {
  const headers = Object.assign({}, opts.headers);
  let body = null;
  if (corpo !== undefined && corpo !== null) {
    if (opts.form) body = corpo; // o k6 codifica objeto como formulário
    else { headers['Content-Type'] = 'application/json'; body = JSON.stringify(corpo); }
  }
  if (opts.token) headers.Authorization = 'Bearer ' + opts.token;
  const params = {
    headers,
    tags: Object.assign({ name: opts.name || url }, opts.tags),
    timeout: opts.timeout || '60s',
    responseCallback: http.expectedStatuses(...(opts.ok || [200])),
  };
  if (opts.binario) params.responseType = 'binary';
  const res = http.request(metodo, url, body, params);
  return { status: res.status, dados: opts.binario ? res.body : tentaJson(res.body), res };
}

function chamar(metodo, url, corpo, opts = {}) {
  const r = bruto(metodo, url, corpo, opts);
  const esperados = opts.ok || [200];
  if (!esperados.includes(r.status)) {
    const txt = opts.binario ? '' : String(r.res.body || '');
    throw new Error(`[${opts.name || url}] ${metodo} ${url} -> HTTP ${r.status}${r.res.error ? ' (' + r.res.error + ')' : ''}: ${txt.slice(0, 300)}`);
  }
  return r.dados;
}

// Todos lançam Error (etapa, URL, status e 300 caracteres do corpo) se o status não estiver em opts.ok.
export const get = (url, opts) => chamar('GET', url, undefined, opts);
export const post = (url, corpo, opts) => chamar('POST', url, corpo === undefined ? {} : corpo, opts);
export const put = (url, corpo, opts) => chamar('PUT', url, corpo, opts);
