import { describe, expect, it } from 'vitest';
import { chaveMatricula } from '../matricula.js';
import { PLANILHAS } from './tipos.js';

describe('PLANILHAS', () => {
  it('tem os quatro tipos com colunas e validação', () => {
    expect(Object.keys(PLANILHAS)).toEqual(['matricula', 'frequencia', 'notas', 'concluintes']);
    expect(PLANILHAS.notas.colunas).toEqual(['cpf', 'escola', 'turma', 'ano_letivo', 'disciplina', 'nota']);
  });
});

describe('chaveMatricula', () => {
  it('junta cpf, escola e turma', () => {
    expect(chaveMatricula({ cpf: '52998224725', escola: 'AL-MCZ-01', turma: 'EF6A-M' })).toBe('52998224725|AL-MCZ-01|EF6A-M');
  });
});
