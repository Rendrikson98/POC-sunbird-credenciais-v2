// carteira.js — a carteira dentro do k6 (decisões 2 e 3 do design), igual ao adaptador da carteira de teste da api:
//   receber(ofertaUri): OID4VCI pre-authorized pelo gateway, chave do titular nova por iteração, prova ES256 (did:jwk);
//   apresentar(carteira, requestUri): OID4VP com JWT-VP ES256 do titular, com a ldp_vc embutida (S29).
// Funções assíncronas (crypto.subtle): chame de dentro de `export default async function`.
import { get, post, bruto, carteiraUrl, EMISSOR_CARTEIRA } from './http.js';
import { gerarChave, didJwk as didDe, assinarES256 } from './jwt.js';

const GRANT = 'urn:ietf:params:oauth:grant-type:pre-authorized_code';

const parametro = (link, nome) => {
  const m = new RegExp('[?&]' + nome + '=([^&]+)').exec(link);
  return m ? decodeURIComponent(m[1]) : null;
};

/**
 * Resgata a oferta. Devolve { credencial, didJwk, chavePrivadaJwk }.
 * opts.tag: prefixo das tags `name` (ex.: 'setup_') para não misturar com as etapas medidas.
 */
export async function receber(ofertaUri, opts = {}) {
  const t = opts.tag || '';
  const link = parametro(ofertaUri, 'credential_offer_uri');
  if (!link) throw new Error('oferta sem credential_offer_uri: ' + ofertaUri);
  const oferta = get(carteiraUrl(link), { name: t + 'carteira_oferta' });
  const configId = (oferta.credential_configuration_ids || [])[0];
  const codigo = ((oferta.grants || {})[GRANT] || {})['pre-authorized_code'];
  if (!configId || !codigo) throw new Error('oferta sem código: ' + JSON.stringify(oferta).slice(0, 200));
  const meta = get(EMISSOR_CARTEIRA + '/.well-known/openid-credential-issuer', { name: t + 'carteira_metadados' });

  const token = post(EMISSOR_CARTEIRA + '/oid4vc/token', { grant_type: GRANT, 'pre-authorized_code': codigo }, { name: t + 'carteira_token', form: true });
  const nonce = (post(EMISSOR_CARTEIRA + '/oid4vc/nonce', {}, { name: t + 'carteira_nonce' }) || {}).c_nonce;

  const { publicJwk, privateJwk } = await gerarChave();
  const did = didDe(publicJwk);
  const prova = await assinarES256(privateJwk,
    { alg: 'ES256', typ: 'openid4vci-proof+jwt', kid: did + '#0' },
    { aud: meta.credential_issuer, iat: Math.floor(Date.now() / 1000), nonce });
  const r = post(EMISSOR_CARTEIRA + '/oid4vc/credential',
    { credential_configuration_id: configId, proofs: { jwt: [prova] } },
    { name: t + 'carteira_credencial', token: token.access_token });
  const credencial = (r && r.credentials && r.credentials[0] && r.credentials[0].credential) || (r && r.credential);
  if (!credencial || typeof credencial !== 'object') throw new Error('oid4vc respondeu sem credencial');
  return { credencial, didJwk: did, chavePrivadaJwk: privateJwk };
}

/**
 * Responde ao pedido OID4VP `requestUri` (URL do gateway) com a credencial da carteira preparada pelo seed
 * ({ credencial, didJwk, chavePrivadaJwk }). O pedido não é assinado (S32): o corpo já é o request object em JSON.
 */
export async function apresentar(carteira, requestUri) {
  const r = bruto('GET', carteiraUrl(requestUri), undefined, { name: 'carteira_pedido', headers: { Accept: '*/*' } });
  const pedido = r.dados;
  const alvo = pedido && pedido.dcql_query && (pedido.dcql_query.credentials || [])[0];
  if (r.status !== 200 || !alvo || !pedido.response_uri) throw new Error('verificador devolveu um pedido ilegível: ' + String(r.res.body || '').slice(0, 200));

  const jwtVp = await assinarES256(carteira.chavePrivadaJwk,
    { alg: 'ES256', typ: 'JWT', kid: carteira.didJwk + '#0' },
    { iss: carteira.didJwk, aud: pedido.client_id, nonce: pedido.nonce, iat: Math.floor(Date.now() / 1000),
      vp: { '@context': ['https://www.w3.org/2018/credentials/v1'], type: ['VerifiablePresentation'], verifiableCredential: [carteira.credencial] } });
  post(carteiraUrl(pedido.response_uri), { state: pedido.state, vp_token: { [alvo.id]: [jwtVp] } }, { name: 'carteira_envio', ok: [200, 201] });
}
