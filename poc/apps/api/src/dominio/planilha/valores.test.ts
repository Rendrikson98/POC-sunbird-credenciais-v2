import { describe, expect, it } from 'vitest';
import { anoLetivo, data, normalizarTexto, numero } from './valores.js';

describe('data', () => {
  it('aceita AAAA-MM-DD e DD/MM/AAAA', () => {
    expect(data('2014-03-12')).toBe('2014-03-12');
    expect(data('12/03/2014')).toBe('2014-03-12');
  });
  it('recusa datas que não existem e formatos desconhecidos', () => {
    expect(data('2014-02-30')).toBeNull();
    expect(data('31/04/2014')).toBeNull();
    expect(data('12-03-2014')).toBeNull();
    expect(data('')).toBeNull();
  });
});

describe('anoLetivo', () => {
  it('aceita 2000 a 2100', () => {
    expect(anoLetivo('2026')).toBe(2026);
    expect(anoLetivo('2000')).toBe(2000);
    expect(anoLetivo('2100')).toBe(2100);
  });
  it('recusa fora da faixa ou fora do formato', () => {
    expect(anoLetivo('1999')).toBeNull();
    expect(anoLetivo('2101')).toBeNull();
    expect(anoLetivo('26')).toBeNull();
    expect(anoLetivo('20x6')).toBeNull();
  });
});

describe('normalizarTexto', () => {
  it('tira acento, baixa caixa e troca espaço e hífen por _', () => {
    expect(normalizarTexto(' Data Nascimento ')).toBe('data_nascimento');
    expect(normalizarTexto('Ano-Letivo')).toBe('ano_letivo');
    expect(normalizarTexto('Situação')).toBe('situacao');
  });
});

describe('numero', () => {
  it('aceita vírgula, ponto, negativo e inteiro', () => {
    expect(numero('7,5')).toBe(7.5);
    expect(numero('7.5')).toBe(7.5);
    expect(numero('-1')).toBe(-1);
    expect(numero('10')).toBe(10);
  });
  it('devolve null para o que não é número', () => {
    expect(numero('abc')).toBeNull();
    expect(numero('')).toBeNull();
    expect(numero('7,5,2')).toBeNull();
    expect(numero('1e3')).toBeNull();
  });
});
