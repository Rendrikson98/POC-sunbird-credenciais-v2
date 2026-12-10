// O último pedido de apresentação gerado neste navegador, para a página da carteira de teste.
export const CHAVE_ULTIMO_PEDIDO = 'poc.ultimoPedido';
const VALIDADE_MS = 5 * 60_000; // a transação do oid4vc expira em 5 minutos

export function guardarUltimoPedido(link: string, agora = Date.now()) {
  localStorage.setItem(CHAVE_ULTIMO_PEDIDO, JSON.stringify({ link, em: agora }));
}

export function lerUltimoPedido(agora = Date.now()): string | null {
  try {
    const { link, em } = JSON.parse(localStorage.getItem(CHAVE_ULTIMO_PEDIDO) ?? 'null') ?? {};
    return typeof link === 'string' && typeof em === 'number' && agora - em <= VALIDADE_MS ? link : null;
  } catch {
    return null;
  }
}
