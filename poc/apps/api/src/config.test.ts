import { describe, expect, it } from 'vitest';
import { lerConfig } from './config.js';

describe('lerConfig', () => {
  it('falha se DATABASE_URL faltar', () => {
    expect(() => lerConfig({})).toThrow(/DATABASE_URL/);
  });

  it('usa 4100 como porta padrão', () => {
    expect(lerConfig({ DATABASE_URL: 'postgres://x' })).toEqual({
      DATABASE_URL: 'postgres://x',
      API_PORTA: 4100,
      IDENTITY_URL: 'http://localhost:3532',
      SCHEMA_URL: 'http://localhost:3533',
      CREDENTIAL_URL: 'http://localhost:3100',
      OID4VC_URL: 'http://localhost:3500',
      URL_VALIDACAO: 'http://localhost:5174/validar',
      VARREDURA_RECEBIMENTO_MS: 30000,
      CARTEIRA_TESTE: false,
    });
  });

  it('CARTEIRA_TESTE só liga com 1', () => {
    expect(lerConfig({ DATABASE_URL: 'x', CARTEIRA_TESTE: '1' }).CARTEIRA_TESTE).toBe(true);
    expect(lerConfig({ DATABASE_URL: 'x', CARTEIRA_TESTE: '0' }).CARTEIRA_TESTE).toBe(false);
  });

  it('URL_VALIDACAO perde a barra no fim', () => {
    expect(lerConfig({ DATABASE_URL: 'x', URL_VALIDACAO: 'https://t.exemplo/validar/' }).URL_VALIDACAO).toBe('https://t.exemplo/validar');
  });

  it('aceita 0 para desligar a varredura e recusa valor negativo', () => {
    expect(lerConfig({ DATABASE_URL: 'x', VARREDURA_RECEBIMENTO_MS: '0' }).VARREDURA_RECEBIMENTO_MS).toBe(0);
    expect(() => lerConfig({ DATABASE_URL: 'x', VARREDURA_RECEBIMENTO_MS: '-1' })).toThrow(/VARREDURA_RECEBIMENTO_MS/);
  });
});
