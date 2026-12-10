import { describe, expect, it, vi } from 'vitest';
import type { DadosCredencialEscolar } from '../../dominio/credencial-escolar.js';
import { EmissorIndisponivel } from '../../portas/emissor-credenciais.js';
import { EmissorSunbird } from './emissor-sunbird.js';
import { HASH_ESQUEMA as HASH_CERTIFICADO } from './esquema-certificado-conclusao.js';
import { ESQUEMA_JSON, HASH_ESQUEMA } from './esquema-credencial-escolar.js';

const urls = { schema: 'http://user:senha@schema:3533', credential: 'http://user:senha@cred:3100', oid4vc: 'http://user:senha@oid4vc:3500' };
const OFERTA = 'openid-credential-offer://?credential_offer_uri=x';
const DID = 'did:web:emissor.sunbird.test';

const dados = { idEmissao: 'e1', nomeCompleto: 'Zé "Z" Silva', anoLetivo: 2026, historico: [] } as unknown as DadosCredencialEscolar;

interface Chamada {
  method: string;
  url: string;
  corpo: unknown;
  init: RequestInit;
}
type Roteador = (c: Chamada) => Response | Promise<Response>;

function fake(rota: Roteador) {
  const chamadas: Chamada[] = [];
  const buscar = (async (url: string, init: RequestInit) => {
    const c = { method: init.method ?? 'GET', url, corpo: init.body ? JSON.parse(init.body as string) : undefined, init };
    chamadas.push(c);
    return rota(c);
  }) as unknown as typeof fetch;
  return { chamadas, buscar };
}
const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status });
const rotulo = (c: Chamada) => `${c.method} ${c.url.replace(/^http:\/\/user:senha@/, '')}`;

const achado = [
  { schemaId: 'outro', name: 'CredencialEscolar', author: DID, tags: ['def-0000'] },
  { schemaId: 'did:schema:1', name: 'CredencialEscolar', author: DID, tags: ['poc-sunbird', `def-${HASH_ESQUEMA}`] },
];

function sunbirdOk(existentes: unknown[]): Roteador {
  return (c) => {
    if (c.url.endsWith('/credential-schema/oid4vci-configs')) return json(existentes);
    if (c.url.endsWith('/credential-schema')) return json({ schema: { id: 'did:schema:novo' } }, 201);
    if (c.url.endsWith('/oid4vc/offer')) return json({ qr_data: OFERTA }, 201);
    return json([]);
  };
}

async function detalhe(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (e) {
    expect(e).toBeInstanceOf(EmissorIndisponivel);
    return (e as Error).message;
  }
  throw new Error('deveria falhar');
}

describe('EmissorSunbird.criarOferta', () => {
  it('schema achado por nome, autor e tag → sem POST; oferta sem idEmissao e com a tag', async () => {
    const { chamadas, buscar } = fake(sunbirdOk(achado));
    const r = await new EmissorSunbird(urls, buscar).criarOferta('escolar', dados);
    expect(r).toEqual({ ofertaUri: OFERTA });
    expect(chamadas.map(rotulo)).toEqual(['GET schema:3533/credential-schema/oid4vci-configs', 'POST oid4vc:3500/oid4vc/offer']);
    const { idEmissao, ...claims } = dados;
    expect(idEmissao).toBe('e1');
    expect(chamadas[1]!.corpo).toEqual({ credential_configuration_id: 'did:schema:1', format: 'ldp_vc', claims, tags: ['ge-em-e1'] });
    expect(chamadas[1]!.init.signal).toBeInstanceOf(AbortSignal);
  });

  it('schema não achado → POST com oid4vciConfig, uma vez por processo, nunca PUT', async () => {
    const { chamadas, buscar } = fake(sunbirdOk([achado[0]]));
    const emissor = new EmissorSunbird(urls, buscar);
    await emissor.criarOferta('escolar', dados);
    await emissor.criarOferta('escolar', dados);
    const rotas = chamadas.map(rotulo);
    expect(rotas.filter((r) => r.startsWith('POST schema'))).toHaveLength(1);
    expect(rotas.filter((r) => r.startsWith('GET schema'))).toHaveLength(1);
    expect(rotas.some((r) => r.startsWith('PUT'))).toBe(false);
    const criacao = chamadas.find((c) => c.method === 'POST' && c.url.endsWith('/credential-schema'))!.corpo as { oid4vciConfig: unknown; schema: unknown; tags: unknown };
    expect(criacao.oid4vciConfig).toMatchObject({ oid4vciEnabled: true, oid4vciFormats: ['ldp_vc'] });
    expect(criacao.schema).toMatchObject({ name: 'CredencialEscolar', author: DID, schema: ESQUEMA_JSON });
    expect(criacao.tags).toEqual(['poc-sunbird', `def-${HASH_ESQUEMA}`]);
    expect(chamadas.filter((c) => c.url.endsWith('/oid4vc/offer'))[0]!.corpo).toMatchObject({ credential_configuration_id: 'did:schema:novo' });
  });

  it('tenta de novo a garantia do schema depois de uma falha', async () => {
    let falhar = true;
    const ok = sunbirdOk(achado);
    const { chamadas, buscar } = fake((c) => (falhar ? json({}, 500) : ok(c)));
    const emissor = new EmissorSunbird(urls, buscar);
    expect(await detalhe(emissor.criarOferta('escolar', dados))).toBe('HTTP 500');
    falhar = false;
    await expect(emissor.criarOferta('escolar', dados)).resolves.toEqual({ ofertaUri: OFERTA });
    expect(chamadas.filter((c) => c.method === 'GET')).toHaveLength(2);
  });

  it('oferta sem qr_data ou recusada falha', async () => {
    const ok = sunbirdOk(achado);
    const vazia = fake((c) => (c.url.endsWith('/oid4vc/offer') ? json({}, 201) : ok(c)));
    expect(await detalhe(new EmissorSunbird(urls, vazia.buscar).criarOferta('escolar', dados))).toBe('resposta sem oferta');
    const recusa = fake((c) => (c.url.endsWith('/oid4vc/offer') ? json({}, 400) : ok(c)));
    expect(await detalhe(new EmissorSunbird(urls, recusa.buscar).criarOferta('escolar', dados))).toBe('HTTP 400');
  });

  it('erro de rede não vaza URL nem credenciais', async () => {
    const buscar = (async () => {
      throw Object.assign(new TypeError('fetch failed http://user:senha@schema:3533'), { cause: { code: 'ECONNREFUSED' } });
    }) as unknown as typeof fetch;
    const d = await detalhe(new EmissorSunbird(urls, buscar).criarOferta('escolar', dados));
    expect(d).toBe('ECONNREFUSED conexão recusada');
    for (const s of ['schema', 'senha', '3533']) expect(d).not.toContain(s);
  });
});

describe('EmissorSunbird por tipo (S34)', () => {
  it('cada tipo garante o seu schema uma vez e oferece com o schemaId do tipo', async () => {
    const { chamadas, buscar } = fake((c) => {
      if (c.url.endsWith('/oid4vci-configs')) return json([]);
      if (c.url.endsWith('/credential-schema')) {
        const nome = (c.corpo as { schema: { name: string } }).schema.name;
        return json({ schema: { id: `did:schema:${nome}` } }, 201);
      }
      return json({ qr_data: OFERTA }, 201);
    });
    const emissor = new EmissorSunbird(urls, buscar);
    await emissor.criarOferta('escolar', dados);
    await emissor.criarOferta('certificado', dados);
    await emissor.criarOferta('certificado', dados);
    const criados = chamadas.filter((c) => c.url.endsWith('/credential-schema')).map((c) => (c.corpo as { schema: { name: string }; tags: string[] }));
    expect(criados.map((c) => c.schema.name)).toEqual(['CredencialEscolar', 'CertificadoConclusao']);
    expect(criados[1]!.tags).toContain(`def-${HASH_CERTIFICADO}`);
    const ofertas = chamadas.filter((c) => c.url.endsWith('/oid4vc/offer')).map((c) => (c.corpo as { credential_configuration_id: string }).credential_configuration_id);
    expect(ofertas).toEqual(['did:schema:CredencialEscolar', 'did:schema:CertificadoConclusao', 'did:schema:CertificadoConclusao']);
  });
});

describe('EmissorSunbird.buscarRecebimento', () => {
  const vc = (id: string) => ({
    id,
    issuanceDate: '2026-12-10T16:40:05.123Z',
    credentialStatus: { revocationListCredential: 'https://emissor.sunbird.test/credentials/status-list/abc', revocationListIndex: '7' },
  });

  it('consulta o credentials pela tag da emissão', async () => {
    const { chamadas, buscar } = fake(() => json([]));
    await new EmissorSunbird(urls, buscar).buscarRecebimento('escolar', 'e1');
    expect(rotulo(chamadas[0]!)).toBe('GET cred:3100/credentials?tags=ge-em-e1&page=1&limit=5');
  });

  it('lista vazia → null', async () => {
    const { buscar } = fake(() => json([]));
    expect(await new EmissorSunbird(urls, buscar).buscarRecebimento('escolar', 'e1')).toBeNull();
  });

  it('uma credencial → campos mapeados', async () => {
    const { buscar } = fake(() => json([vc('did:rcw:1')]));
    expect(await new EmissorSunbird(urls, buscar).buscarRecebimento('escolar', 'e1')).toEqual({
      credentialId: 'did:rcw:1',
      recebidaEm: new Date('2026-12-10T16:40:05.123Z'),
      statusListUrl: 'https://emissor.sunbird.test/credentials/status-list/abc',
      statusListIndex: 7,
      statusPurpose: 'revocation',
    });
  });

  it('duas credenciais → usa a primeira e registra', async () => {
    const aviso = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { buscar } = fake(() => json([vc('did:rcw:1'), vc('did:rcw:2')]));
    expect((await new EmissorSunbird(urls, buscar).buscarRecebimento('escolar', 'e1'))?.credentialId).toBe('did:rcw:1');
    expect(aviso).toHaveBeenCalledOnce();
    aviso.mockRestore();
  });

  it('5xx e rede viram EmissorIndisponivel sem URL', async () => {
    const cinco = fake(() => json({}, 500));
    expect(await detalhe(new EmissorSunbird(urls, cinco.buscar).buscarRecebimento('escolar', 'e1'))).toBe('HTTP 500');
    const rede = (async () => {
      throw Object.assign(new TypeError('x http://user:senha@cred:3100'), { cause: { code: 'ECONNRESET' } });
    }) as unknown as typeof fetch;
    const d = await detalhe(new EmissorSunbird(urls, rede).buscarRecebimento('escolar', 'e1'));
    for (const s of ['cred', 'senha', '3100']) expect(d).not.toContain(s);
  });
});

describe('EmissorSunbird.revogar', () => {
  const ref = { credentialId: 'did:rcw:a/b', statusListUrl: null, statusListIndex: null, statusPurpose: null };

  it('DELETE com o id codificado; 200 é ok', async () => {
    const { chamadas, buscar } = fake(() => json({}));
    await new EmissorSunbird(urls, buscar).revogar(ref);
    expect(chamadas.map(rotulo)).toEqual(['DELETE cred:3100/credentials/did%3Arcw%3Aa%2Fb']);
  });

  it('5xx e rede viram EmissorIndisponivel sem URL', async () => {
    expect(await detalhe(new EmissorSunbird(urls, fake(() => json({}, 500)).buscar).revogar(ref))).toBe('HTTP 500');
    const rede = (async () => {
      throw Object.assign(new TypeError('x http://user:senha@cred:3100'), { cause: { code: 'ECONNRESET' } });
    }) as unknown as typeof fetch;
    const d = await detalhe(new EmissorSunbird(urls, rede).revogar(ref));
    for (const s of ['cred', 'senha', '3100']) expect(d).not.toContain(s);
  });
});
