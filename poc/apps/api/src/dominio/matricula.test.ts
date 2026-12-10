import { describe, expect, it } from 'vitest';
import { validarLinhaMatricula } from './matricula.js';

const boa = {
  cpf: '52998224725',
  nome: 'Ana Silva',
  data_nascimento: '2014-03-12',
  escola: 'AL-MCZ-01',
  turma: 'EF6A-M',
  ano_letivo: '2026',
  situacao: 'ativa',
};

const motivo = (v: Record<string, string>) => {
  const r = validarLinhaMatricula(v);
  if (r.ok) throw new Error('esperava rejeição');
  return r.motivo;
};

describe('validarLinhaMatricula', () => {
  it('aceita linha correta', () => {
    expect(validarLinhaMatricula(boa)).toEqual({
      ok: true,
      dados: {
        cpf: '52998224725', nome: 'Ana Silva', nascimento: '2014-03-12',
        escola: 'AL-MCZ-01', turma: 'EF6A-M', anoLetivo: 2026, situacao: 'ativa',
      },
    });
  });

  it('rejeita campo obrigatório vazio', () => {
    expect(motivo({ ...boa, nome: '', situacao: '' })).toBe('Campo obrigatório vazio: nome, situacao.');
  });

  it('rejeita CPF com dígito errado citando o valor', () => {
    expect(motivo({ ...boa, cpf: '11122233301' })).toContain('"11122233301"');
    expect(motivo({ ...boa, cpf: '123' })).toMatch(/^CPF inválido: "123"/);
  });

  it('rejeita escola ou turma fora do catálogo', () => {
    expect(motivo({ ...boa, turma: 'EM1A-M' })).toBe(
      'Escola ou turma fora do catálogo: escola "AL-MCZ-01", turma "EM1A-M".',
    );
  });

  it('rejeita ano letivo fora de 2000 a 2100', () => {
    expect(motivo({ ...boa, ano_letivo: '1999' })).toBe('Ano letivo inválido: "1999".');
  });

  it('rejeita data de nascimento impossível', () => {
    expect(motivo({ ...boa, data_nascimento: '2014-02-30' })).toMatch(/^Data de nascimento inválida: "2014-02-30"/);
  });

  it('rejeita situação desconhecida', () => {
    expect(motivo({ ...boa, situacao: 'suspensa' })).toMatch(/^Situação inválida: "suspensa"/);
  });

  it('segue a ordem dos motivos', () => {
    expect(motivo({ ...boa, cpf: '1', turma: 'X', ano_letivo: '1', data_nascimento: 'x', situacao: 'x' })).toMatch(/^CPF/);
    expect(motivo({ ...boa, turma: 'X', ano_letivo: '1', data_nascimento: 'x', situacao: 'x' })).toMatch(/^Escola/);
    expect(motivo({ ...boa, ano_letivo: '1', data_nascimento: 'x', situacao: 'x' })).toMatch(/^Ano/);
    expect(motivo({ ...boa, data_nascimento: 'x', situacao: 'x' })).toMatch(/^Data/);
  });

  it('normaliza CPF, data, turma e situação', () => {
    const r = validarLinhaMatricula({
      ...boa, cpf: '529.982.247-25', data_nascimento: '12/03/2014', turma: 'ef6a-m', escola: 'al-mcz-01', situacao: 'Ativa',
    });
    expect(r).toMatchObject({
      ok: true,
      dados: { cpf: '52998224725', nascimento: '2014-03-12', turma: 'EF6A-M', escola: 'AL-MCZ-01', situacao: 'ativa' },
    });
    expect(validarLinhaMatricula({ ...boa, situacao: 'Concluída' })).toMatchObject({ dados: { situacao: 'concluida' } });
  });
});
