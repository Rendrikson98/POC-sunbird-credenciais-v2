// verificador.js — o papel do verificador na tela do portal de serviços: pede à api o pedido OID4VP do modelo (S30).
// No Sunbird o POST /vp/request do oid4vc fica fechado no gateway; quem o chama é a api. O pedido entra na medida do G3.
import { post, API_URL } from './http.js';

/** Cria o pedido do modelo na api. Devolve { transactionId, requestUri } (o link do gateway que a carteira lê). */
export function criarPedido(modelo, opts = {}) {
  const r = post(API_URL + '/servicos/pedidos', { modelo }, { name: (opts.tag || '') + 'api_pedido', ok: [201] });
  const m = /[?&]request_uri=([^&]+)/.exec(r.qr);
  if (!m) throw new Error('pedido sem request_uri: ' + r.qr);
  return { transactionId: r.transactionId, requestUri: decodeURIComponent(m[1]) };
}
