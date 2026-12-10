import { describe, expect, it } from 'vitest';
import { sanitizarErro } from './sanitizar-erro.js';

describe('sanitizarErro', () => {
  it('não vaza senha nem string de conexão, mas mantém o código', () => {
    const erro = Object.assign(
      new Error('password authentication failed for user "poc" postgres://poc:segredo123@10.0.0.9:5437/gestao_escolar'),
      { code: '28P01' },
    );
    const texto = sanitizarErro(erro);
    expect(texto).toBe('28P01 falha de autenticação');
    for (const s of ['segredo123', 'postgres://', '10.0.0.9', 'poc:']) expect(texto).not.toContain(s);
  });

  it('usa o código do primeiro filho de AggregateError', () => {
    const agregado = new AggregateError([Object.assign(new Error('connect 127.0.0.1:5437'), { code: 'ECONNREFUSED' })]);
    expect(sanitizarErro(agregado)).toBe('ECONNREFUSED conexão recusada');
  });

  it('erro sem código devolve texto genérico', () => {
    expect(sanitizarErro(new Error('host=db senha=x'))).toBe('Error erro no banco');
  });
});
