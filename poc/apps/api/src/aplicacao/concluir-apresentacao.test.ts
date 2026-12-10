import { describe, expect, it } from 'vitest';
import {
  VerificadorIndisponivel,
  type ResultadoVerificacao,
  type VerificadorApresentacoes,
} from '../portas/verificador-apresentacoes.js';
import { concluirApresentacao } from './concluir-apresentacao.js';

const EMISSOR = 'did:web:emissor.sunbird.test';

const resultadoValido: ResultadoVerificacao = {
  credenciais: [
    {
      credencial: {
        issuer: EMISSOR,
        type: ['VerifiableCredential', 'CredencialEscolar'],
        validUntil: '2026-12-31T23:59:59Z',
        credentialSubject: { nomeCompleto: 'Ana', escola: 'A', anoLetivo: 2026, situacaoMatricula: 'ATIVA' },
      },
      assinaturaValida: true,
      titularValido: true,
      validadeOk: true,
      revogacao: { valida: true, erro: false },
    },
  ],
};

function concluir(resultado: () => Promise<ResultadoVerificacao | 'pendente' | null>) {
  const verificador: VerificadorApresentacoes = { resultado, criarPedido: async () => ({ transactionId: 't', qr: 'q' }) };
  return concluirApresentacao({ verificador, emissorConfiavel: EMISSOR, agora: () => new Date('2026-06-01T00:00:00Z') });
}

describe('concluirApresentacao', () => {
  it('ok com a avaliação', async () => {
    const r = await concluir(async () => resultadoValido)('biblioteca', 't');
    expect(r).toMatchObject({ tipo: 'ok', avaliacao: { decisao: 'aceita', motivos: [] } });
  });

  it('modelo inexistente, sem consultar o verificador', async () => {
    let chamou = false;
    const r = await concluir(async () => {
      chamou = true;
      return null;
    })('x', 't');
    expect(r).toEqual({ tipo: 'modelo-inexistente' });
    expect(chamou).toBe(false);
  });

  it('expirado quando o verificador não tem o pedido', async () => {
    expect(await concluir(async () => null)('biblioteca', 't')).toEqual({ tipo: 'expirado' });
  });

  it('pendente enquanto a carteira não respondeu', async () => {
    expect(await concluir(async () => 'pendente')('biblioteca', 't')).toEqual({ tipo: 'pendente' });
  });

  it('recusa já decidida pelo verificador vira recusada com campos vazios', async () => {
    const r = await concluir(async () => ({ credenciais: [], recusa: 'Credencial revogada pelo emissor.' }))('biblioteca', 't');
    expect(r).toMatchObject({ tipo: 'ok', avaliacao: { decisao: 'recusada', motivos: ['Credencial revogada pelo emissor.'] } });
    if (r.tipo === 'ok') expect(r.avaliacao.campos.every((c) => c.valor === null)).toBe(true);
  });

  it('verificador indisponível', async () => {
    const r = await concluir(async () => {
      throw new VerificadorIndisponivel('HTTP 500');
    })('biblioteca', 't');
    expect(r).toEqual({ tipo: 'verificador-indisponivel' });
  });

  it('outros erros sobem', async () => {
    await expect(
      concluir(async () => {
        throw new Error('bug');
      })('biblioteca', 't'),
    ).rejects.toThrow('bug');
  });
});
