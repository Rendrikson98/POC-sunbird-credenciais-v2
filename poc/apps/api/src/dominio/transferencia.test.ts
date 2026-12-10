import { describe, expect, it } from 'vitest';
import type { Avaliacao } from './apresentacao.js';
import { avaliarTransferencia, turmasParaTransferencia, type OrigemTransferencia } from './transferencia.js';

const ACEITA: Avaliacao = { decisao: 'aceita', motivos: [], campos: [] };
// EF5B-T é a turma da tarde; AL-MCZ-02 só tem Médio. O catálogo não tem turno faltando, então o "senão a primeira" não é exercitável.
const ORIGEM: OrigemTransferencia = { escola: 'AL-MCZ-01', turma: 'EF5B-T', situacao: 'ativa' };

describe('turmasParaTransferencia', () => {
  it('sugere a turma do mesmo turno', () => {
    const r = turmasParaTransferencia(ORIGEM, 'AL-ARA-02');
    expect(r.turmas.map((t) => t.cod)).toEqual(['EF5A-M', 'EF5B-T']);
    expect(r.sugerida).toBe('EF5B-T');
  });

  it('escola sem a série devolve o motivo', () => {
    const r = turmasParaTransferencia(ORIGEM, 'AL-MCZ-02');
    expect(r).toMatchObject({ turmas: [], sugerida: null, motivo: 'A escola não oferece 5º ano do Ensino Fundamental.' });
  });
});

describe('avaliarTransferencia', () => {
  const avaliar = (origem: OrigemTransferencia | null, destino: string, avaliacao = ACEITA) =>
    avaliarTransferencia({ avaliacao, origem, escolaDestino: destino });

  it('aceita com turmas e sugerida', () => {
    expect(avaliar(ORIGEM, 'AL-ARA-02')).toMatchObject({ decisao: 'aceita', motivos: [], sugerida: 'EF5B-T' });
  });

  it('mesma escola', () => {
    expect(avaliar(ORIGEM, 'AL-MCZ-01').motivos).toEqual(['O aluno já está matriculado nesta escola.']);
  });

  it('origem inativa soma aos motivos da apresentação', () => {
    const r = avaliar({ ...ORIGEM, situacao: 'transferida' }, 'AL-ARA-02', {
      decisao: 'recusada',
      motivos: ['Credencial revogada pelo emissor.'],
      campos: [],
    });
    expect(r.decisao).toBe('recusada');
    expect(r.motivos).toEqual(['Credencial revogada pelo emissor.', 'A matrícula de origem não está ativa.']);
  });

  it('origem inexistente', () => {
    expect(avaliar(null, 'AL-ARA-02')).toMatchObject({
      decisao: 'recusada',
      motivos: ['Matrícula de origem não encontrada.'],
      turmas: [],
    });
  });

  it('destino sem a série', () => {
    expect(avaliar(ORIGEM, 'AL-MCZ-02').motivos).toEqual(['A escola não oferece 5º ano do Ensino Fundamental.']);
  });
});
