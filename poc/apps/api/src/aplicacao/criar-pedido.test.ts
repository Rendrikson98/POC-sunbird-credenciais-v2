import { describe, expect, it } from 'vitest';
import { VerificadorIndisponivel, type VerificadorApresentacoes } from '../portas/verificador-apresentacoes.js';
import { criarPedido } from './criar-pedido.js';

const verificador = (criar: VerificadorApresentacoes['criarPedido']): VerificadorApresentacoes => ({ criarPedido: criar, resultado: async () => null });

describe('criarPedido', () => {
  it('cria o pedido com a DCQL do modelo', async () => {
    let dcql: unknown;
    const r = await criarPedido({
      verificador: verificador(async (d) => {
        dcql = d;
        return { transactionId: 't', qr: 'openid4vp://x' };
      }),
    })('biblioteca');
    expect(r).toEqual({ tipo: 'ok', transactionId: 't', qr: 'openid4vp://x' });
    expect(JSON.stringify(dcql)).toContain('numeroMatricula');
  });

  it('modelo inexistente, sem chamar o verificador', async () => {
    const r = await criarPedido({
      verificador: verificador(async () => {
        throw new Error('não devia chamar');
      }),
    })('x');
    expect(r).toEqual({ tipo: 'modelo-inexistente' });
  });

  it('verificador indisponível; outros erros sobem', async () => {
    const fora = verificador(async () => {
      throw new VerificadorIndisponivel('HTTP 500');
    });
    expect(await criarPedido({ verificador: fora })('biblioteca')).toEqual({ tipo: 'verificador-indisponivel' });
    const bug = verificador(async () => {
      throw new Error('bug');
    });
    await expect(criarPedido({ verificador: bug })('biblioteca')).rejects.toThrow('bug');
  });
});
