import { describe, expect, it } from 'vitest';
import { validarLinhaNota } from './nota.js';

const boa = {
  cpf: '52998224725', escola: 'AL-MCZ-01', turma: 'EF6A-M', ano_letivo: '2026',
  disciplina: 'lingua portuguesa', nota: '7,85',
};
const motivo = (v: Record<string, string>) => {
  const r = validarLinhaNota(v);
  if (r.ok) throw new Error('esperava rejeição');
  return r.motivo;
};

describe('validarLinhaNota', () => {
  it('grava a disciplina com o nome do catálogo e a nota com uma casa (7,85 → 7,9)', () => {
    expect(validarLinhaNota(boa)).toEqual({
      ok: true,
      dados: { cpf: '52998224725', escola: 'AL-MCZ-01', turma: 'EF6A-M', anoLetivo: 2026, disciplina: 'Língua Portuguesa', nota: 7.9 },
    });
  });
  it('compara a disciplina sem acento, caixa e espaços extras', () => {
    expect(validarLinhaNota({ ...boa, disciplina: '  EDUCACAO   fisica ' })).toMatchObject({ dados: { disciplina: 'Educação Física' } });
  });
  it('rejeita disciplina de outra etapa', () => {
    expect(motivo({ ...boa, disciplina: 'Física' })).toBe('Disciplina "Física" não existe no Ensino Fundamental.');
    expect(validarLinhaNota({ ...boa, escola: 'AL-MCZ-02', turma: 'EM1A-M', disciplina: 'Física' })).toMatchObject({ ok: true });
    expect(motivo({ ...boa, escola: 'AL-MCZ-02', turma: 'EM1A-M', disciplina: 'Ciências' })).toMatch(/no Ensino Médio\.$/);
  });
  it('rejeita nota fora de 0 a 10 ou não numérica; aceita os limites', () => {
    expect(motivo({ ...boa, nota: '11' })).toBe('Nota inválida: "11" (use um número de 0 a 10).');
    expect(motivo({ ...boa, nota: '-1' })).toMatch(/^Nota inválida/);
    expect(motivo({ ...boa, nota: 'abc' })).toMatch(/^Nota inválida/);
    expect(validarLinhaNota({ ...boa, nota: '0' })).toMatchObject({ dados: { nota: 0 } });
    expect(validarLinhaNota({ ...boa, nota: '10' })).toMatchObject({ dados: { nota: 10 } });
  });
  it('rejeita nota vazia', () => {
    expect(motivo({ ...boa, nota: '' })).toBe('Campo obrigatório vazio: nota.');
  });
});
