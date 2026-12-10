import { describe, expect, it } from 'vitest';
import { cpfValido, normalizarCpf } from './cpf.js';

describe('cpf', () => {
  it('aceita CPF com dígitos verificadores corretos', () => {
    expect(cpfValido('52998224725')).toBe(true);
  });
  it('recusa dígito verificador errado', () => {
    expect(cpfValido('11122233301')).toBe(false);
  });
  it('recusa todos os dígitos iguais', () => {
    expect(cpfValido('11111111111')).toBe(false);
  });
  it('recusa tamanho errado e texto', () => {
    expect(cpfValido('5299822472')).toBe(false);
    expect(cpfValido('abcdefghijk')).toBe(false);
  });
  it('normaliza a máscara', () => {
    expect(normalizarCpf('529.982.247-25')).toBe('52998224725');
  });
});
