import { describe, expect, it } from 'vitest';
import { PedidoValidacaoArquivo, ResultadoValidacao } from './validacao.js';

describe('contratos de validação', () => {
  it('ResultadoValidacao aceita só a situação e rejeita situação desconhecida', () => {
    expect(ResultadoValidacao.safeParse({ situacao: 'nao_encontrado' }).success).toBe(true);
    expect(ResultadoValidacao.safeParse({ situacao: 'talvez' }).success).toBe(false);
  });

  it('ResultadoValidacao completo', () => {
    const dados = {
      nomeCompleto: 'Ana', cpf: '***.001.553-**', escola: 'E', municipio: 'M', estado: 'AL',
      etapa: 'EF', serie: '9º ano', anoLetivo: 2025, dataConclusao: '2025-12-12',
    };
    expect(
      ResultadoValidacao.safeParse({ situacao: 'valido', tipo: 'CertificadoConclusao', emissor: 'did:web:x', emitidoEm: '2026-01-01T00:00:00Z', dados })
        .success,
    ).toBe(true);
  });

  it('PedidoValidacaoArquivo exige um objeto', () => {
    expect(PedidoValidacaoArquivo.safeParse({ credencial: { a: 1 } }).success).toBe(true);
    expect(PedidoValidacaoArquivo.safeParse({ credencial: 'x' }).success).toBe(false);
    expect(PedidoValidacaoArquivo.safeParse({ credencial: [1] }).success).toBe(false);
    expect(PedidoValidacaoArquivo.safeParse({}).success).toBe(false);
  });
});
