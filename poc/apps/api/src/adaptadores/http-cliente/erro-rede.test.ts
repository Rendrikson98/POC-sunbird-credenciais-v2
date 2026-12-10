import { describe, expect, it } from 'vitest';
import { descreverErroRede } from './erro-rede.js';

const url = 'http://user:senha@host:3532/did/resolve/x';

function erroFetch(codigo: string): TypeError {
  return new TypeError(`fetch failed ${url}`, { cause: { code: codigo, message: url } });
}

describe('descreverErroRede', () => {
  it.each([
    ['ECONNREFUSED', 'ECONNREFUSED conexão recusada'],
    ['ENOTFOUND', 'ENOTFOUND servidor não encontrado'],
    ['ECONNRESET', 'ECONNRESET conexão encerrada pelo servidor'],
    ['ETIMEDOUT', 'ETIMEDOUT tempo de conexão esgotado'],
    ['UND_ERR_CONNECT_TIMEOUT', 'UND_ERR_CONNECT_TIMEOUT falha de rede'],
  ])('traduz %s', (codigo, esperado) => {
    expect(descreverErroRede(erroFetch(codigo))).toBe(esperado);
  });

  it('traduz AbortError e TimeoutError', () => {
    expect(descreverErroRede(new DOMException(url, 'TimeoutError'))).toBe('tempo esgotado');
    expect(descreverErroRede(new DOMException(url, 'AbortError'))).toBe('tempo esgotado');
  });

  it('desconhecido vira erro de rede, sem vazar a mensagem', () => {
    expect(descreverErroRede(new Error(url))).toBe('erro de rede');
    expect(descreverErroRede(new TypeError(url, { cause: { code: url } }))).toBe('erro de rede');
    expect(descreverErroRede(null)).toBe('erro de rede');
  });
});
