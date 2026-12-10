import { describe, expect, it } from 'vitest';
import { SondaHealth } from './sonda-health.js';

const base = 'http://user:senha@host:3100';

async function detalhe(buscar: typeof fetch): Promise<string> {
  try {
    await new SondaHealth('credential', base, buscar).verificar();
  } catch (e) {
    return (e as Error).message;
  }
  throw new Error('deveria falhar');
}

function semUrl(d: string) {
  expect(d).not.toContain('host');
  expect(d).not.toContain('senha');
  expect(d).not.toContain('3100');
}

describe('SondaHealth', () => {
  it('200 em /health com timeout', async () => {
    let chamada: [unknown, RequestInit | undefined] | undefined;
    const buscar = (async (u: unknown, i?: RequestInit) => {
      chamada = [u, i];
      return new Response('{}');
    }) as typeof fetch;
    const sonda = new SondaHealth('credential', base, buscar);
    await expect(sonda.verificar()).resolves.toBeUndefined();
    expect(sonda.nome).toBe('credential');
    expect(chamada?.[0]).toBe(`${base}/health`);
    expect(chamada?.[1]?.signal).toBeInstanceOf(AbortSignal);
  });

  it('HTTP 503', async () => {
    const d = await detalhe((async () => new Response('', { status: 503 })) as typeof fetch);
    expect(d).toBe('HTTP 503');
    semUrl(d);
  });

  it('ECONNREFUSED', async () => {
    const buscar = (async () => {
      throw new TypeError(`fetch failed ${base}`, { cause: { code: 'ECONNREFUSED' } });
    }) as typeof fetch;
    const d = await detalhe(buscar);
    expect(d).toBe('ECONNREFUSED conexão recusada');
    semUrl(d);
  });
});
