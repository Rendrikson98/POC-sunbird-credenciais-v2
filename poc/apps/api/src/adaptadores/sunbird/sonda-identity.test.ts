import { describe, expect, it } from 'vitest';
import { DID_EMISSOR, SondaIdentity } from './sonda-identity.js';

const base = 'http://user:senha@host:3532';
const json = (corpo: unknown, status = 200) =>
  (async () => new Response(JSON.stringify(corpo), { status })) as typeof fetch;

async function detalhe(buscar: typeof fetch): Promise<string> {
  try {
    await new SondaIdentity(base, buscar).verificar();
  } catch (e) {
    return (e as Error).message;
  }
  throw new Error('deveria falhar');
}

function semUrl(d: string) {
  expect(d).not.toContain('host');
  expect(d).not.toContain('senha');
  expect(d).not.toContain('3532');
}

describe('SondaIdentity', () => {
  it('resolve o DID com timeout e aceita o DID do emissor', async () => {
    let chamada: [unknown, RequestInit | undefined] | undefined;
    const buscar = (async (u: unknown, i?: RequestInit) => {
      chamada = [u, i];
      return new Response(JSON.stringify({ id: DID_EMISSOR }));
    }) as typeof fetch;
    await expect(new SondaIdentity(base, buscar).verificar()).resolves.toBeUndefined();
    expect(chamada?.[0]).toBe(`${base}/did/resolve/did:web:emissor.sunbird.test`);
    expect(chamada?.[1]?.signal).toBeInstanceOf(AbortSignal);
  });

  it('404: DID ausente', async () => {
    const d = await detalhe(json({}, 404));
    expect(d).toBe('DID do emissor ausente');
    semUrl(d);
  });

  it('id diferente', async () => {
    const d = await detalhe(json({ id: 'did:web:outro.exemplo' }));
    expect(d).toBe('DID do emissor ausente');
    semUrl(d);
  });

  it('corpo ilegível', async () => {
    const buscar = (async () => new Response('<html>')) as typeof fetch;
    expect(await detalhe(buscar)).toBe('DID ilegível');
  });

  it('HTTP 500', async () => {
    const d = await detalhe(json({}, 500));
    expect(d).toBe('HTTP 500');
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
