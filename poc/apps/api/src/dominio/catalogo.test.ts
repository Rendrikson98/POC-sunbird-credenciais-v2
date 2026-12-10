import { describe, expect, it } from 'vitest';
import { catalogo, contextoDaTurma, disciplinasDa, escolaPorCodigo, serieSeguinte, turmaDe } from './catalogo.js';

describe('catalogo', () => {
  it('tem 3 UFs, 6 municípios e 13 escolas', () => {
    const c = catalogo();
    expect(c.estados.map((e) => e.cod)).toEqual(['AL', 'PE', 'SP']);
    expect(c.municipios).toHaveLength(6);
    expect(c.escolas).toHaveLength(13);
    expect(c.etapas.map((e) => e.series.length)).toEqual([9, 3]);
    expect(c.etapas[1]?.series[0]).toEqual({ numero: 1, nome: '1ª série' });
    expect(c.turnos).toHaveLength(4);
  });

  it('conhece AL-MCZ-03 com EF e EM', () => {
    expect(escolaPorCodigo('AL-MCZ-03')).toMatchObject({
      nome: 'Escola Municipal Monteiro Lobato',
      municipio: 'AL-MCZ',
      uf: 'AL',
      etapas: ['EF', 'EM'],
    });
  });

  it('AL-MCZ-01 tem 18 turmas do Fundamental e nenhuma EM', () => {
    const turmas = catalogo().turmas.filter((t) => t.escola === 'AL-MCZ-01');
    expect(turmas).toHaveLength(18);
    expect(turmas.some((t) => t.cod === 'EF6A-M')).toBe(true);
    expect(turmas.some((t) => t.cod.startsWith('EM'))).toBe(false);
  });

  it('Médio tem turmas A manhã, B noite e C integral', () => {
    const cods = catalogo().turmas.filter((t) => t.escola === 'AL-MCZ-02').map((t) => t.cod);
    expect(cods).toHaveLength(9);
    expect(cods).toContain('EM3C-I');
  });

  it('turma inexistente não é encontrada', () => {
    expect(turmaDe('AL-MCZ-01', 'EM1A-M')).toBeNull();
    expect(contextoDaTurma('AL-MCZ-01', 'EM1A-M')).toBeNull();
    expect(contextoDaTurma('XX-XXX-99', 'EF6A-M')).toBeNull();
  });

  it('busca ignora caixa e espaços nas pontas', () => {
    expect(contextoDaTurma(' al-mcz-01 ', 'ef6a-m')).toEqual({
      escola: 'Escola Municipal Jaraguá', escolaCod: 'AL-MCZ-01',
      municipio: 'Maceió', municipioCod: 'AL-MCZ',
      estado: 'Alagoas', uf: 'AL',
      etapa: 'Ensino Fundamental', etapaCod: 'EF',
      serie: '6º ano', serieNum: 6,
      turma: '6º ano A (manhã)', turmaCod: 'EF6A-M',
      turno: 'Manhã', turnoCod: 'M',
    });
  });

  it('disciplinas: Médio tem 12 com Física, Química, Filosofia e Sociologia; Fundamental tem 8 sem elas', () => {
    const em = disciplinasDa('EM');
    const ef = disciplinasDa('EF');
    expect(em).toHaveLength(12);
    expect(ef).toHaveLength(8);
    for (const d of ['Física', 'Química', 'Filosofia', 'Sociologia']) {
      expect(em).toContain(d);
      expect(ef).not.toContain(d);
    }
  });
});

describe('serieSeguinte', () => {
  it('avança no Fundamental, passa do 9º ano para a 1ª série do Médio e acaba na 3ª série', () => {
    expect(serieSeguinte('EF', 1)).toEqual({ etapa: 'EF', serie: 2 });
    expect(serieSeguinte('EF', 8)).toEqual({ etapa: 'EF', serie: 9 });
    expect(serieSeguinte('EF', 9)).toEqual({ etapa: 'EM', serie: 1 });
    expect(serieSeguinte('EM', 2)).toEqual({ etapa: 'EM', serie: 3 });
    expect(serieSeguinte('EM', 3)).toBeNull();
    expect(serieSeguinte('EM', 4)).toBeNull();
  });
});
