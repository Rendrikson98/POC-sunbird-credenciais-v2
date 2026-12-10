import { describe, expect, it } from 'vitest';
import { VerificadorIndisponivel } from '../../portas/verificador-apresentacoes.js';
import { VerificadorSunbird } from './verificador-sunbird.js';

const DID = 'did:web:emissor.sunbird.test';
const urls = { oid4vc: 'http://o:3500', credential: 'http://c:3100', emissor: DID };
const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status });

const vc = (matricula: string) => ({ id: 'did:rcw:1', issuer: DID, type: ['VerifiableCredential', 'CredencialEscolar'], credentialSubject: { numeroMatricula: matricula } });
const checks = { holderSignature: 'OK', nonce: 'OK', audience: 'OK', credentialSignatures: 'OK', holderBinding: 'OK', revocation: 'OK', dcql: 'OK' };
const verificado = { status: 'verified', verified: true, checks, claims: { CredencialEscolar: { numeroMatricula: 'M2' } }, holderDid: 'did:jwk:abc' };

function fake(rota: (url: string, init: RequestInit) => Response | Promise<Response>) {
  const chamadas: { url: string; init: RequestInit }[] = [];
  const buscar = (async (url: string, init: RequestInit) => {
    chamadas.push({ url, init });
    return rota(url, init);
  }) as unknown as typeof fetch;
  return { chamadas, v: new VerificadorSunbird(urls, buscar) };
}

describe('VerificadorSunbird', () => {
  it('criarPedido envia a DCQL sem assinar e devolve transação e QR', async () => {
    const { v, chamadas } = fake(() => json({ transaction_id: 't1', request_uri: 'u', qr_data: 'openid4vp://?x' }));
    expect(await v.criarPedido({ credentials: [] })).toEqual({ transactionId: 't1', qr: 'openid4vp://?x' });
    expect(chamadas[0]!.url).toBe('http://o:3500/vp/request');
    expect(JSON.parse(chamadas[0]!.init.body as string)).toEqual({ dcql_query: { credentials: [] }, signed: false });
  });

  it('criarPedido com resposta estranha ou 5xx é indisponível', async () => {
    await expect(fake(() => json({}) ).v.criarPedido({})).rejects.toBeInstanceOf(VerificadorIndisponivel);
    await expect(fake(() => json({}, 500)).v.criarPedido({})).rejects.toBeInstanceOf(VerificadorIndisponivel);
  });

  it('pendente e 404', async () => {
    expect(await fake(() => json({ status: 'pending' })).v.resultado('t')).toBe('pendente');
    expect(await fake(() => json({ message: 'x' }, 404)).v.resultado('t')).toBeNull();
  });

  it('verificado: busca a credencial pelo emissor e titular e escolhe a da matrícula', async () => {
    const { v, chamadas } = fake((url) => (url.includes('/vp/status/') ? json(verificado) : json([vc('M1'), vc('M2')])));
    const r = await v.resultado('t');
    expect(r).toMatchObject({
      credenciais: [{ assinaturaValida: true, titularValido: true, validadeOk: true, revogacao: { valida: true, erro: false } }],
    });
    expect((r as { credenciais: { credencial: unknown }[] }).credenciais[0]!.credencial).toEqual(vc('M2'));
    const busca = chamadas[1]!;
    expect(busca.url).toContain('/credentials/search');
    expect(JSON.parse(busca.init.body as string)).toEqual({ issuer: { id: DID }, subject: { id: 'did:jwk:abc' } });
  });

  it('checks não OK viram flags falsas', async () => {
    const ruim = { ...verificado, checks: { ...checks, credentialSignatures: 'NOK', holderBinding: 'NOK', revocation: 'NOK' } };
    const r = await fake((url) => (url.includes('/vp/status/') ? json(ruim) : json([vc('M2')]))).v.resultado('t');
    expect(r).toMatchObject({ credenciais: [{ assinaturaValida: false, titularValido: false, revogacao: { valida: false, erro: false } }] });
  });

  it('o tipo do modelo desempata credenciais do mesmo titular e da mesma matrícula (S34)', async () => {
    const certificado = { ...vc('M2'), id: 'did:rcw:2', type: ['VerifiableCredential', 'CertificadoConclusao'] };
    const status = { ...verificado, claims: { CertificadoConclusao: { numeroMatricula: 'M2' } } };
    const r = await fake((url) => (url.includes('/vp/status/') ? json(status) : json([vc('M2'), certificado]))).v.resultado('t');
    expect((r as { credenciais: { credencial: unknown }[] }).credenciais[0]!.credencial).toEqual(certificado);
    const soEscolar = await fake((url) => (url.includes('/vp/status/') ? json(status) : json([vc('M2')]))).v.resultado('t');
    expect(soEscolar).toEqual({ credenciais: [], recusa: 'Emissor não reconhecido.' });
  });

  it('sem credencial do emissor (500 do credentials ou matrícula diferente) recusa por emissor', async () => {
    for (const busca of [() => json({ message: 'Error fetching credentials' }, 500), () => json([vc('M9')])]) {
      const r = await fake((url) => (url.includes('/vp/status/') ? json(verificado) : busca())).v.resultado('t');
      expect(r).toEqual({ credenciais: [], recusa: 'Emissor não reconhecido.' });
    }
  });

  it.each([
    ['Error: embedded VC revoked', 'Credencial revogada pelo emissor.'],
    ['Error: embedded VC signature invalid', 'Assinatura da credencial inválida.'],
    ['Error: holder binding failed', 'A apresentação não foi feita pelo titular da credencial.'],
    ['Error: DCQL not satisfied', 'A credencial apresentada não atende ao pedido.'],
    ['Error: outra coisa', 'Apresentação recusada pelo verificador.'],
  ])('failed %s', async (error, motivo) => {
    const r = await fake(() => json({ status: 'failed', verified: false, checks, error })).v.resultado('t');
    expect(r).toEqual({ credenciais: [], recusa: motivo });
  });

  it('rede fora e 5xx do status são indisponíveis', async () => {
    const rede = new VerificadorSunbird(urls, (async () => {
      throw new Error('ECONNREFUSED');
    }) as unknown as typeof fetch);
    await expect(rede.resultado('t')).rejects.toBeInstanceOf(VerificadorIndisponivel);
    await expect(fake(() => json({}, 503)).v.resultado('t')).rejects.toBeInstanceOf(VerificadorIndisponivel);
  });
});
