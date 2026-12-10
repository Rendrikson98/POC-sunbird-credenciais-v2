import { describe, expect, it } from 'vitest';
import { podeConcluir, validarLinhaConclusao } from './conclusao.js';
import { SITUACOES } from './matricula.js';

const boa = { cpf: '52998224725', escola: 'AL-MCZ-01', turma: 'EF6A-M', ano_letivo: '2025', data_conclusao: '20/12/2025' };

describe('validarLinhaConclusao', () => {
  it('aceita data nos dois formatos e devolve ISO', () => {
    expect(validarLinhaConclusao(boa)).toEqual({
      ok: true,
      dados: { cpf: '52998224725', escola: 'AL-MCZ-01', turma: 'EF6A-M', anoLetivo: 2025, dataConclusao: '2025-12-20' },
    });
    expect(validarLinhaConclusao({ ...boa, data_conclusao: '2025-12-20' })).toMatchObject({ ok: true });
  });
  it('rejeita data que não existe', () => {
    expect(validarLinhaConclusao({ ...boa, data_conclusao: '2025-02-30' })).toEqual({
      ok: false,
      motivo: 'Data de conclusão inválida: "2025-02-30" (use AAAA-MM-DD ou DD/MM/AAAA).',
    });
  });
  it('rejeita turma fora do catálogo pela validação comum', () => {
    expect(validarLinhaConclusao({ ...boa, turma: 'EM1A-M' })).toMatchObject({ ok: false });
  });
});

describe('podeConcluir', () => {
  it('é falso só para transferida e cancelada', () => {
    expect(Object.fromEntries(SITUACOES.map((s) => [s, podeConcluir(s)]))).toEqual({
      ativa: true, transferida: false, cancelada: false, concluida: true,
    });
  });
});
