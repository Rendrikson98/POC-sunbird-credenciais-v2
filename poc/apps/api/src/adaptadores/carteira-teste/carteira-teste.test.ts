import { generateKeyPairSync } from 'node:crypto';
import { mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ErroCarteira } from '../../portas/carteira-teste.js';
import { CarteiraTesteArquivos, type Transporte } from './carteira-teste.js';

const ESCOLAR = '11122230109-00000000-0000-0000-0000-000000000001';
const CERTIFICADO = '11122230109-00000000-0000-0000-0000-000000000002';
const PEDIDO =
  'openid4vp://?client_id=x&request_uri=' + encodeURIComponent('https://emissor.sunbird.test/vp/request-object/req_1');
const OFERTA = 'openid-credential-offer://?credential_offer_uri=' + encodeURIComponent('https://emissor.sunbird.test/oid4vc/credential-offer/abc');

const pastas: string[] = [];
afterEach(() => pastas.splice(0).forEach((p) => rmSync(p, { recursive: true, force: true })));

function montar() {
  const pasta = mkdtempSync(join(tmpdir(), 'carteira-'));
  pastas.push(pasta);
  const guardar = (id: string, tipo: string, segundos: number) => {
    const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
    const credencial = {
      '@context': ['https://www.w3.org/2018/credentials/v1'],
      type: ['VerifiableCredential', tipo],
      issuer: 'did:web:emissor.sunbird.test',
      credentialSubject: { nomeCompleto: 'Ana Clara', cpf: '11122230109', numeroMatricula: 'M-1' },
    };
    const arquivo = join(pasta, id + '.json');
    writeFileSync(arquivo, JSON.stringify({ chavePrivadaJwk: privateKey.export({ format: 'jwk' }), didJwk: 'did:jwk:x', credencial }));
    utimesSync(arquivo, segundos, segundos);
  };
  guardar(ESCOLAR, 'CredencialEscolar', 1_000);
  guardar(CERTIFICADO, 'CertificadoConclusao', 2_000);
  writeFileSync(join(pasta, ESCOLAR + '.credencial.json'), '{}'); // exportada: não é carteira

  const chamadas: { url: string; corpo?: string }[] = [];
  let tipoPedido = 'CredencialEscolar';
  const transporte: Transporte = async (url, init) => {
    chamadas.push({ url, corpo: init?.body });
    const corpo = url.endsWith('req_1')
      ? {
          nonce: 'n',
          client_id: 'x',
          state: 's',
          response_uri: 'https://emissor.sunbird.test/vp/response',
          dcql_query: { credentials: [{ id: 'credencial', meta: { type_values: [[tipoPedido]] } }] },
        }
      : {};
    return { status: 200, texto: JSON.stringify(corpo) };
  };
  const carteira = new CarteiraTesteArquivos({ pasta, transporte });
  return { carteira, chamadas, pedirTipo: (t: string) => (tipoPedido = t) };
}

const motivo = (p: Promise<unknown>) => p.then(() => null, (e: ErroCarteira) => [e.motivo, e.message]);

describe('CarteiraTesteArquivos', () => {
  it('lista da mais recente para a mais antiga, sem chave privada e sem as exportadas', async () => {
    const { carteira } = montar();
    const lista = await carteira.listar();
    expect(lista.map((c) => c.id)).toEqual([CERTIFICADO, ESCOLAR]);
    expect(lista[1]).toMatchObject({ tipos: ['VerifiableCredential', 'CredencialEscolar'], nome: 'Ana Clara', numeroMatricula: 'M-1' });
    expect(JSON.stringify(lista)).not.toContain('chavePrivadaJwk');
    expect(JSON.stringify(await carteira.obter(ESCOLAR))).not.toContain('"d"');
  });

  it('recusa id fora do formato (sem ler caminho arbitrário)', async () => {
    const { carteira } = montar();
    expect(await carteira.obter('../../etc/passwd')).toBeNull();
    expect(await carteira.obter(ESCOLAR + '.credencial')).toBeNull();
  });

  it('sem escolha, apresenta a mais recente do tipo pedido', async () => {
    const { carteira, chamadas } = montar();
    await carteira.apresentar(PEDIDO);
    expect(chamadas.map((c) => c.url)).toEqual(['https://emissor.sunbird.test/vp/request-object/req_1', 'https://emissor.sunbird.test/vp/response']);
    const { state, vp_token } = JSON.parse(chamadas[1]!.corpo!);
    expect(state).toBe('s');
    const [cab, corpo, assinatura] = vp_token.credencial[0].split('.') as string[];
    expect(JSON.parse(Buffer.from(cab!, 'base64url').toString())).toMatchObject({ alg: 'ES256', kid: 'did:jwk:x#0' });
    const vp = JSON.parse(Buffer.from(corpo!, 'base64url').toString());
    expect(vp).toMatchObject({ iss: 'did:jwk:x', aud: 'x', nonce: 'n' });
    expect(vp.vp.verifiableCredential[0].type).toContain('CredencialEscolar');
    expect(assinatura).toBeTruthy();
  });

  it('tipo errado ou nenhum do tipo: recusa sem enviar nada ao verificador', async () => {
    const { carteira, chamadas, pedirTipo } = montar();
    expect(await motivo(carteira.apresentar(PEDIDO, CERTIFICADO))).toEqual(['nao-atende', 'A credencial escolhida não atende ao pedido.']);
    pedirTipo('OutroTipo');
    expect(await motivo(carteira.apresentar(PEDIDO))).toEqual(['nenhuma', 'Nenhuma credencial guardada atende ao pedido.']);
    expect(chamadas.every((c) => c.url.endsWith('req_1'))).toBe(true);
  });

  it('link fora do esquema ou fora do gateway: recusa sem chamar ninguém', async () => {
    const { carteira, chamadas } = montar();
    expect(await motivo(carteira.resgatar(PEDIDO))).toEqual(['link-invalido', 'Link de oferta inválido.']);
    expect(await motivo(carteira.resgatar('openid-credential-offer://?credential_offer_uri=http%3A%2F%2Foutro%2Fx'))).toEqual([
      'link-invalido',
      'Link de oferta inválido.',
    ]);
    expect(await motivo(carteira.apresentar('qualquer coisa'))).toEqual(['link-invalido', 'Link de pedido inválido.']);
    expect(chamadas).toHaveLength(0);
  });

  it('falha do serviço vira erro com a mensagem dele, sem URL', async () => {
    const pasta = mkdtempSync(join(tmpdir(), 'carteira-'));
    pastas.push(pasta);
    const transporte: Transporte = async () => ({ status: 400, texto: JSON.stringify({ error: 'invalid_grant' }) });
    const carteira = new CarteiraTesteArquivos({ pasta, transporte });
    expect(await motivo(carteira.resgatar(OFERTA))).toEqual(['servico', 'Emissor recusou (HTTP 400): invalid_grant.']);
  });
});
