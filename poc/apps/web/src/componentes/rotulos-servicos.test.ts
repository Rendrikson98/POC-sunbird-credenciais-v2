import { describe, expect, it } from 'vitest';
import { rotuloServico } from './rotulos-servicos';

describe('rotuloServico', () => {
  it('traduz os cinco serviços', () => {
    expect(rotuloServico('banco')).toBe('Banco da POC');
    expect(rotuloServico('identity')).toBe('Sunbird Identity');
    expect(rotuloServico('credential-schema')).toBe('Sunbird Schema');
    expect(rotuloServico('credential')).toBe('Sunbird Credentials');
    expect(rotuloServico('oid4vc')).toBe('Sunbird OID4VC');
  });

  it('nome desconhecido volta como veio', () => {
    expect(rotuloServico('novo-servico')).toBe('novo-servico');
  });
});
