import { consultaDcql, MODELOS } from '../dominio/apresentacao.js';
import { VerificadorIndisponivel, type VerificadorApresentacoes } from '../portas/verificador-apresentacoes.js';

export type ResultadoPedido =
  | { tipo: 'ok'; transactionId: string; qr: string }
  | { tipo: 'modelo-inexistente' }
  | { tipo: 'verificador-indisponivel' };

export const criarPedido =
  (deps: { verificador: VerificadorApresentacoes }) =>
  async (idModelo: string): Promise<ResultadoPedido> => {
    const modelo = MODELOS.find((m) => m.id === idModelo);
    if (!modelo) return { tipo: 'modelo-inexistente' };
    try {
      return { tipo: 'ok', ...(await deps.verificador.criarPedido(consultaDcql(modelo))) };
    } catch (erro) {
      if (erro instanceof VerificadorIndisponivel) return { tipo: 'verificador-indisponivel' };
      throw erro;
    }
  };
