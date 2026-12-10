import { describe, expect, it } from 'vitest';
import { validarLinhaFrequencia } from './frequencia.js';

const boa = {
  cpf: '52998224725', escola: 'AL-MCZ-01', turma: 'EF6A-M', ano_letivo: '2026',
  aulas_dadas: '720', faltas: '18', percentual: '97,5',
};
const motivo = (v: Record<string, string>) => {
  const r = validarLinhaFrequencia(v);
  if (r.ok) throw new Error('esperava rejeição');
  return r.motivo;
};

describe('validarLinhaFrequencia', () => {
  it('aceita frequência consistente, com vírgula decimal', () => {
    expect(validarLinhaFrequencia(boa)).toEqual({
      ok: true,
      dados: { cpf: '52998224725', escola: 'AL-MCZ-01', turma: 'EF6A-M', anoLetivo: 2026, aulas: 720, faltas: 18, percentual: 97.5 },
    });
  });
  it('rejeita campo vazio e CPF pela validação comum', () => {
    expect(motivo({ ...boa, faltas: '' })).toBe('Campo obrigatório vazio: faltas.');
    expect(motivo({ ...boa, cpf: '123' })).toMatch(/^CPF inválido/);
  });
  it('rejeita aulas zero ou não inteiras', () => {
    expect(motivo({ ...boa, aulas_dadas: '0' })).toBe('Aulas dadas inválidas: "0" (use um inteiro maior que zero).');
    expect(motivo({ ...boa, aulas_dadas: '7,5' })).toMatch(/^Aulas dadas inválidas/);
  });
  it('rejeita faltas acima das aulas, negativas ou não inteiras', () => {
    expect(motivo({ ...boa, aulas_dadas: '100', faltas: '120', percentual: '0' })).toMatch(/^Faltas inválidas: "120"/);
    expect(motivo({ ...boa, faltas: '-1' })).toMatch(/^Faltas inválidas/);
    expect(motivo({ ...boa, faltas: 'x' })).toMatch(/^Faltas inválidas/);
  });
  it('rejeita percentual fora de 0 a 100', () => {
    expect(motivo({ ...boa, percentual: '101' })).toBe('Percentual inválido: "101" (use um número de 0 a 100).');
  });
  it('rejeita percentual que não confere, citando o esperado', () => {
    expect(motivo({ ...boa, percentual: '90' })).toBe(
      'Percentual "90" não confere com 720 aulas e 18 faltas (esperado 97,5).',
    );
  });
  it('tolera até 0,1 de diferença e grava com uma casa', () => {
    expect(validarLinhaFrequencia({ ...boa, percentual: '97.4' })).toMatchObject({ ok: true, dados: { percentual: 97.4 } });
    expect(validarLinhaFrequencia({ ...boa, percentual: '97.6' })).toMatchObject({ ok: true, dados: { percentual: 97.6 } });
    expect(motivo({ ...boa, percentual: '97.7' })).toMatch(/esperado 97,5/);
  });
});
