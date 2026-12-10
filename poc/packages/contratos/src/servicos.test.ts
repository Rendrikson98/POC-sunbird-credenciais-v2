import { describe, expect, it } from 'vitest';
import { ListaModelos, NovaApresentacao, NovoPedido, PedidoCriado, ResultadoApresentacao } from './servicos.js';

describe('contratos de serviços', () => {
  it('aceita a lista de modelos', () => {
    const modelo = {
      id: 'biblioteca',
      nome: 'Biblioteca',
      descricao: 'd',
      tipoCredencial: 'CredencialEscolar',
      campos: [{ rotulo: 'Nome', caminho: ['nomeCompleto'] }],
      dcqlQuery: { credentials: [] },
    };
    expect(ListaModelos.safeParse({ modelos: [modelo] }).success).toBe(true);
    expect(ListaModelos.safeParse({ modelos: [{ ...modelo, dcqlQuery: undefined }] }).success).toBe(false);
  });

  it('NovaApresentacao exige modelo e transactionId', () => {
    expect(NovaApresentacao.safeParse({ modelo: 'a', transactionId: 'b' }).success).toBe(true);
    expect(NovaApresentacao.safeParse({ modelo: 'a', transactionId: '' }).success).toBe(false);
    expect(NovaApresentacao.safeParse({ modelo: 'a' }).success).toBe(false);
  });

  it('NovoPedido exige modelo e PedidoCriado traz transação e QR', () => {
    expect(NovoPedido.safeParse({ modelo: 'a' }).success).toBe(true);
    expect(NovoPedido.safeParse({}).success).toBe(false);
    expect(PedidoCriado.safeParse({ transactionId: 't', qr: 'openid4vp://x' }).success).toBe(true);
  });

  it('ResultadoApresentacao aceita valor nulo e rejeita decisão desconhecida', () => {
    const ok = { decisao: 'recusada', motivos: ['x'], campos: [{ rotulo: 'Nome', valor: null }] };
    expect(ResultadoApresentacao.safeParse(ok).success).toBe(true);
    expect(ResultadoApresentacao.safeParse({ ...ok, decisao: 'talvez' }).success).toBe(false);
  });
});
