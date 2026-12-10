import { describe, expect, it } from 'vitest';
import {
  ConferenciaCertificado,
  ConfirmacaoCertificado,
  ConferenciaTransferencia,
  ConfirmacaoTransferencia,
  NovaMatriculaManual,
  PedidoTransferencia,
  TransferenciaConfirmada,
} from './escola.js';

describe('contratos da escola', () => {
  it('NovaMatriculaManual exige todos os campos e ano inteiro', () => {
    const ok = { escola: 'E', turma: 'T', anoLetivo: 2026, cpf: '1', nome: 'Ana', dataNascimento: '2010-01-01' };
    expect(NovaMatriculaManual.safeParse(ok).success).toBe(true);
    expect(NovaMatriculaManual.safeParse({ ...ok, anoLetivo: '2026' }).success).toBe(false);
    expect(NovaMatriculaManual.safeParse({ ...ok, nome: '' }).success).toBe(false);
  });

  it('PedidoTransferencia exige a escola', () => {
    expect(PedidoTransferencia.safeParse({ escola: 'E' }).success).toBe(true);
    expect(PedidoTransferencia.safeParse({ escola: '' }).success).toBe(false);
  });

  it('ConferenciaTransferencia aceita origem nula', () => {
    const base = { decisao: 'recusada', motivos: ['x'], campos: [], origem: null, turmas: [], sugerida: null };
    expect(ConferenciaTransferencia.safeParse(base).success).toBe(true);
    expect(ConferenciaTransferencia.safeParse({ ...base, decisao: 'talvez' }).success).toBe(false);
  });

  it('ConfirmacaoTransferencia exige a turma', () => {
    expect(ConfirmacaoTransferencia.safeParse({ escola: 'E', transactionId: 't' }).success).toBe(false);
    expect(ConfirmacaoTransferencia.safeParse({ escola: 'E', transactionId: 't', turma: 'X' }).success).toBe(true);
  });

  it('TransferenciaConfirmada limita a revogação', () => {
    const ok = {
      matricula: { numero: '2026-000001', escola: 'E', turma: 'T', anoLetivo: 2026, situacao: 'ativa' },
      origem: { numero: '2026-000002', situacao: 'transferida' },
      revogacao: 'pendente',
    };
    expect(TransferenciaConfirmada.safeParse(ok).success).toBe(true);
    expect(TransferenciaConfirmada.safeParse({ ...ok, revogacao: 'talvez' }).success).toBe(false);
  });

  it('ConferenciaCertificado aceita origem e ano nulos; ConfirmacaoCertificado exige a turma', () => {
    const base = { decisao: 'recusada', motivos: ['x'], campos: [], origem: null, anoLetivo: null, turmas: [], sugerida: null };
    expect(ConferenciaCertificado.safeParse(base).success).toBe(true);
    const origem = { numero: '2025-000001', escola: 'E', turma: 'T', anoLetivo: 2025, etapa: 'Ensino Fundamental', serie: '9º ano' };
    expect(ConferenciaCertificado.safeParse({ ...base, origem, anoLetivo: 2026 }).success).toBe(true);
    expect(ConferenciaCertificado.safeParse({ ...base, anoLetivo: '2026' }).success).toBe(false);
    expect(ConfirmacaoCertificado.safeParse({ escola: 'E', transactionId: 't' }).success).toBe(false);
    expect(ConfirmacaoCertificado.safeParse({ escola: 'E', transactionId: 't', turma: 'X' }).success).toBe(true);
  });
});
