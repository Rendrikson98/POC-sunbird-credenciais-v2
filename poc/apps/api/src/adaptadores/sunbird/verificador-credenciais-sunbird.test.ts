import { describe, expect, it } from 'vitest';
import { VerificadorIndisponivel } from '../../portas/verificador-apresentacoes.js';
import { VerificadorCredenciaisSunbird } from './verificador-credenciais-sunbird.js';

const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status });
const ok = { revoked: 'OK', expired: 'OK', proof: 'OK' };

function fake(rota: (url: string, init: RequestInit) => Response | Promise<Response>) {
  const chamadas: { url: string; init: RequestInit }[] = [];
  const buscar = (async (url: string, init: RequestInit) => {
    chamadas.push({ url, init });
    return rota(url, init);
  }) as unknown as typeof fetch;
  return { chamadas, v: new VerificadorCredenciaisSunbird({ credential: 'http://c:3100' }, buscar) };
}

describe('VerificadorCredenciaisSunbird.verificarPorId', () => {
  it('ISSUED com os três checks OK é válido', async () => {
    const { v, chamadas } = fake(() => json({ status: 'ISSUED', checks: [ok] }));
    expect(await v.verificarPorId('did:rcw:1')).toEqual({ assinaturaValida: true, validadeOk: true, revogacao: { valida: true, erro: false } });
    expect(chamadas[0]!.url).toBe('http://c:3100/credentials/did%3Arcw%3A1/verify');
  });

  it('REVOKED ou revoked NOK é revogação inválida', async () => {
    for (const corpo of [{ status: 'REVOKED', checks: [ok] }, { status: 'ISSUED', checks: [{ ...ok, revoked: 'NOK' }] }]) {
      const { v } = fake(() => json(corpo));
      expect(await v.verificarPorId('x')).toMatchObject({ revogacao: { valida: false, erro: false } });
    }
  });

  it('proof NOK é assinatura inválida', async () => {
    const { v } = fake(() => json({ status: 'ISSUED', checks: [{ ...ok, proof: 'NOK' }] }));
    expect(await v.verificarPorId('x')).toMatchObject({ assinaturaValida: false });
  });

  it('revoked ausente é erro de conferência', async () => {
    const { v } = fake(() => json({ status: 'ISSUED', checks: [{ proof: 'OK', expired: 'OK' }] }));
    expect(await v.verificarPorId('x')).toMatchObject({ revogacao: { valida: false, erro: true } });
  });

  it('404 devolve null', async () => {
    const { v } = fake(() => json({ message: 'not found' }, 404));
    expect(await v.verificarPorId('x')).toBeNull();
  });

  it('5xx, corpo estranho, ilegível e erro de rede são indisponível', async () => {
    for (const r of [() => json({}, 500), () => json({ foo: 1 }), () => new Response('<html>'), () => { throw new Error('ECONNREFUSED'); }]) {
      const { v } = fake(r);
      await expect(v.verificarPorId('x')).rejects.toBeInstanceOf(VerificadorIndisponivel);
    }
  });
});

describe('VerificadorCredenciaisSunbird.verificar', () => {
  it('envia a credencial como objeto e traduz os checks', async () => {
    const { v, chamadas } = fake(() => json({ checks: [ok] }));
    expect(await v.verificar({ id: 'did:rcw:1' })).toEqual({ assinaturaValida: true, validadeOk: true, revogacao: { valida: true, erro: false } });
    expect(chamadas[0]!.url).toBe('http://c:3100/credentials/verify');
    expect(JSON.parse(chamadas[0]!.init.body as string)).toEqual({ verifiableCredential: { id: 'did:rcw:1' } });
  });

  it('credencial adulterada (proof NOK)', async () => {
    const { v } = fake(() => json({ checks: [{ ...ok, proof: 'NOK' }] }));
    expect(await v.verificar({})).toMatchObject({ assinaturaValida: false });
  });

  it('200 com errors não deu para conferir', async () => {
    const { v } = fake(() => json({ errors: ['malformada'] }));
    await expect(v.verificar({})).rejects.toBeInstanceOf(VerificadorIndisponivel);
  });
});
