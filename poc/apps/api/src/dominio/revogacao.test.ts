import { describe, expect, it } from 'vitest';
import { motivoValido, podeRevogar } from './revogacao.js';

describe('podeRevogar', () => {
  it('só recebida pode', () => {
    expect(podeRevogar('recebida')).toBeNull();
    expect(podeRevogar('revogada')).toBe('A credencial já está revogada.');
    expect(podeRevogar('ofertada')).toBe('Só credencial recebida pela carteira pode ser revogada.');
    expect(podeRevogar('substituida')).toBe('Só credencial recebida pela carteira pode ser revogada.');
    expect(podeRevogar('expirada')).toBe('Só credencial recebida pela carteira pode ser revogada.');
  });
});

describe('motivoValido', () => {
  it('apara espaços, recusa vazio e acima de 200', () => {
    expect(motivoValido('  Transferência  ')).toBe('Transferência');
    expect(motivoValido('')).toBeNull();
    expect(motivoValido('   ')).toBeNull();
    expect(motivoValido('a'.repeat(200))).toBe('a'.repeat(200));
    expect(motivoValido('a'.repeat(201))).toBeNull();
    expect(motivoValido(` ${'a'.repeat(200)} `)).toBe('a'.repeat(200));
  });
});
