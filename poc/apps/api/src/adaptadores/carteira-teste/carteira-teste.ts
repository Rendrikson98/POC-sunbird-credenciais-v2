// Carteira mínima para a POC: resgata uma oferta OID4VCI (pre-authorized) e apresenta a credencial
// a um pedido OID4VP, como uma carteira real faria. Guarda { chavePrivadaJwk, didJwk, credencial } por arquivo.
// Uma só implementação: usada pelas rotas da api e pelo script de linha de comando.
import { createPrivateKey, generateKeyPairSync, sign } from 'node:crypto';
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { request } from 'node:https';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ErroCarteira, type CarteiraTeste, type ResumoCarteira } from '../../portas/carteira-teste.js';
import { descreverErroRede } from '../http-cliente/erro-rede.js';

export const PASTA_CARTEIRA = fileURLToPath(new URL('../../../../../.carteira-teste/', import.meta.url));
const CERT_PEM = new URL('../../../../../infra/certs/cert.pem', import.meta.url);
const HOST = 'emissor.sunbird.test';
const BASE = `https://${HOST}`;
const ID_VALIDO = /^\d{11}-[0-9a-f-]{36}$/;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any; // shortcut: respostas do oid4vc sem esquema, aceitável numa ferramenta de teste local; validar com zod se virar produção
const b64u = (b: string | Buffer) => Buffer.from(b).toString('base64url');

interface Arquivo {
  chavePrivadaJwk: Json;
  didJwk: string;
  credencial: Json;
}

export interface Resposta {
  status: number;
  texto: string;
}
/** Chamada HTTP ao gateway; trocável nos testes de unidade. */
export type Transporte = (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string }) => Promise<Resposta>;

/** Fala com o gateway local (127.0.0.1:<porta>) como se fosse https://emissor.sunbird.test, confiando no certificado da POC (S26). */
function transporteGateway(porta: number): Transporte {
  return (url, init = {}) => {
    const u = new URL(url);
    if (u.hostname !== HOST) throw new Error(`Host inesperado: ${u.hostname}`);
    const ca = readFileSync(process.env.NODE_EXTRA_CA_CERTS ?? CERT_PEM);
    return new Promise((resolve, reject) => {
      const req = request(
        { host: '127.0.0.1', port: porta, path: u.pathname + u.search, method: init.method ?? 'GET', headers: { Host: HOST, ...init.headers }, ca, servername: HOST, timeout: 15_000 },
        (res) => {
          const partes: Buffer[] = [];
          res.on('data', (p: Buffer) => partes.push(p));
          res.on('end', () => resolve({ status: res.statusCode ?? 0, texto: Buffer.concat(partes).toString() }));
        },
      );
      req.on('timeout', () => req.destroy(Object.assign(new Error('timeout'), { name: 'TimeoutError' })));
      req.on('error', reject);
      req.end(init.body);
    });
  };
}

/** Lê o link e confere o esquema e o parâmetro; o endereço interno tem de ser o do emissor (não busca URL qualquer). */
function linkDe(link: string, esquema: string, parametro: string, erro: string): string {
  let url: URL;
  try {
    url = new URL(link.trim());
  } catch {
    throw new ErroCarteira('link-invalido', erro);
  }
  const alvo = url.protocol === esquema ? url.searchParams.get(parametro) : null;
  if (!alvo?.startsWith(BASE + '/')) throw new ErroCarteira('link-invalido', erro);
  return alvo;
}

const texto = (v: unknown) => (typeof v === 'string' ? v : null);

export class CarteiraTesteArquivos implements CarteiraTeste {
  private readonly transporte: Transporte;
  private readonly pasta: string;

  constructor(opcoes: { gatewayPorta?: number; pasta?: string; transporte?: Transporte } = {}) {
    this.pasta = opcoes.pasta ?? PASTA_CARTEIRA;
    this.transporte = opcoes.transporte ?? transporteGateway(opcoes.gatewayPorta ?? Number(process.env.GATEWAY_PORTA ?? 8444));
  }

  /** Chama o gateway; falha vira ErroCarteira('servico') com a mensagem do serviço, sem a URL. */
  private async pedir(servico: string, url: string, init?: Parameters<Transporte>[1]): Promise<Json> {
    let r: Resposta;
    try {
      r = await this.transporte(url, init);
    } catch (e) {
      throw new ErroCarteira('servico', `${servico} indisponível: ${descreverErroRede({ name: (e as Error).name, cause: e })}.`);
    }
    let corpo: Json = null;
    try {
      corpo = r.texto ? JSON.parse(r.texto) : null;
    } catch {
      corpo = null;
    }
    if (r.status >= 300) {
      const detalhe = corpo?.error_description ?? (typeof corpo?.error === 'string' ? corpo.error : corpo?.message) ?? '';
      throw new ErroCarteira('servico', `${servico} recusou (HTTP ${r.status})${detalhe ? `: ${detalhe}` : ''}.`);
    }
    return corpo;
  }

  private postJson(servico: string, url: string, corpo: unknown, auth?: string) {
    const headers = { 'content-type': 'application/json', ...(auth ? { authorization: `Bearer ${auth}` } : {}) };
    return this.pedir(servico, url, { method: 'POST', headers, body: JSON.stringify(corpo) });
  }

  private async arquivos(): Promise<{ id: string; mtime: number }[]> {
    let nomes: string[];
    try {
      nomes = await readdir(this.pasta);
    } catch {
      return [];
    }
    const ids = nomes.filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).filter((id) => ID_VALIDO.test(id));
    const comData = await Promise.all(ids.map(async (id) => ({ id, mtime: (await stat(join(this.pasta, id + '.json'))).mtimeMs })));
    return comData.sort((a, b) => b.mtime - a.mtime);
  }

  private async ler(id: string): Promise<Arquivo | null> {
    if (!ID_VALIDO.test(id)) return null;
    try {
      return JSON.parse(await readFile(join(this.pasta, id + '.json'), 'utf8')) as Arquivo;
    } catch {
      return null;
    }
  }

  async listar(): Promise<ResumoCarteira[]> {
    const lista: ResumoCarteira[] = [];
    for (const { id, mtime } of await this.arquivos()) {
      const c = (await this.ler(id))?.credencial;
      if (!c) continue;
      const s = c.credentialSubject ?? {};
      lista.push({
        id,
        tipos: Array.isArray(c.type) ? c.type.filter((t: unknown) => typeof t === 'string') : [],
        nome: texto(s.nomeCompleto),
        cpf: texto(s.cpf),
        numeroMatricula: texto(s.numeroMatricula),
        emissor: texto(c.issuer) ?? texto(c.issuer?.id),
        recebidaEm: new Date(mtime),
      });
    }
    return lista;
  }

  async obter(id: string): Promise<Record<string, unknown> | null> {
    return (await this.ler(id))?.credencial ?? null;
  }

  async resgatar(ofertaUri: string): Promise<{ id: string; credencial: Record<string, unknown> }> {
    const link = linkDe(ofertaUri, 'openid-credential-offer:', 'credential_offer_uri', 'Link de oferta inválido.');
    const oferta = await this.pedir('Emissor', link);
    const configId: string = oferta?.credential_configuration_ids?.[0];
    const codigo: string = oferta?.grants?.['urn:ietf:params:oauth:grant-type:pre-authorized_code']?.['pre-authorized_code'];
    if (!configId || !codigo) throw new ErroCarteira('servico', 'Emissor devolveu uma oferta sem código.');
    const meta = await this.pedir('Emissor', `${BASE}/.well-known/openid-credential-issuer`);

    const token = await this.pedir('Emissor', `${meta.credential_issuer}/oid4vc/token`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:pre-authorized_code', 'pre-authorized_code': codigo }).toString(),
    });
    const nonce: string = (await this.postJson('Emissor', meta.nonce_endpoint, {}))?.c_nonce;

    const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
    const didJwk = 'did:jwk:' + b64u(JSON.stringify(publicKey.export({ format: 'jwk' })));
    const entrada =
      b64u(JSON.stringify({ alg: 'ES256', typ: 'openid4vci-proof+jwt', kid: `${didJwk}#0` })) +
      '.' +
      b64u(JSON.stringify({ aud: meta.credential_issuer, iat: Math.floor(Date.now() / 1000), nonce }));
    const prova = entrada + '.' + b64u(sign('sha256', Buffer.from(entrada), { key: privateKey, dsaEncoding: 'ieee-p1363' }));

    const resposta = await this.postJson(
      'Emissor',
      meta.credential_endpoint,
      { credential_configuration_id: configId, proofs: { jwt: [prova] } },
      token.access_token,
    );
    const credencial = resposta?.credentials?.[0]?.credential ?? resposta?.credential;
    if (!credencial || typeof credencial !== 'object') throw new ErroCarteira('servico', 'Emissor respondeu sem credencial.');

    // A chave do resgate é a do titular da credencial: fica guardada para a apresentação.
    const id = `${credencial.credentialSubject?.cpf ?? 'sem-cpf'}-${link.split('/').pop()}`;
    await mkdir(this.pasta, { recursive: true });
    const arquivo: Arquivo = { chavePrivadaJwk: privateKey.export({ format: 'jwk' }), didJwk, credencial };
    await writeFile(join(this.pasta, id + '.json'), JSON.stringify(arquivo, null, 2));
    return { id, credencial };
  }

  /** Responde ao pedido com uma JWT-VP ES256 do titular, com a ldp_vc embutida (S29). Devolve a resposta do verificador. */
  async apresentar(pedidoUri: string, idCredencial?: string): Promise<Json> {
    const requestUri = linkDe(pedidoUri, 'openid4vp:', 'request_uri', 'Link de pedido inválido.');
    const pedido = await this.pedir('Verificador', requestUri, { headers: { accept: '*/*' } });
    const alvo = pedido?.dcql_query?.credentials?.[0];
    if (!alvo || !pedido.response_uri) throw new ErroCarteira('servico', 'Verificador devolveu um pedido ilegível.');
    const tipos: string[] = alvo.meta?.type_values?.[0] ?? [];
    const atende = (a: Arquivo | null) => Array.isArray(a?.credencial?.type) && tipos.every((t) => a!.credencial.type.includes(t));

    let carteira: Arquivo | null = null;
    if (idCredencial) {
      carteira = await this.ler(idCredencial);
      if (!carteira) throw new ErroCarteira('inexistente', 'Credencial não encontrada na carteira.');
      if (!atende(carteira)) throw new ErroCarteira('nao-atende', 'A credencial escolhida não atende ao pedido.');
    } else {
      for (const { id } of await this.arquivos()) {
        const a = await this.ler(id);
        if (atende(a)) {
          carteira = a;
          break;
        }
      }
      if (!carteira) throw new ErroCarteira('nenhuma', 'Nenhuma credencial guardada atende ao pedido.');
    }

    const { chavePrivadaJwk, didJwk, credencial } = carteira;
    const entrada =
      b64u(JSON.stringify({ alg: 'ES256', typ: 'JWT', kid: `${didJwk}#0` })) +
      '.' +
      b64u(
        JSON.stringify({
          iss: didJwk,
          aud: pedido.client_id,
          nonce: pedido.nonce,
          iat: Math.floor(Date.now() / 1000),
          vp: { '@context': ['https://www.w3.org/2018/credentials/v1'], type: ['VerifiablePresentation'], verifiableCredential: [credencial] },
        }),
      );
    const chave = createPrivateKey({ key: chavePrivadaJwk, format: 'jwk' });
    const jwtVp = entrada + '.' + b64u(sign('sha256', Buffer.from(entrada), { key: chave, dsaEncoding: 'ieee-p1363' }));
    return this.postJson('Verificador', pedido.response_uri, { state: pedido.state, vp_token: { [alvo.id]: [jwtVp] } });
  }
}

// --- Atalhos usados pela linha de comando e pelos testes de integração --------------------------

const idDoArquivo = (arquivo: string) => arquivo.replace(/\\/g, '/').split('/').pop()!.replace(/\.json$/, '');

export async function resgatarOferta(ofertaUri: string, { gatewayPorta }: { gatewayPorta?: number } = {}) {
  return (await new CarteiraTesteArquivos({ gatewayPorta }).resgatar(ofertaUri)).credencial;
}

/** Responde a um pedido `openid4vp://`; sem arquivo, usa a credencial mais recente do tipo pedido. */
export function apresentar(pedidoUri: string, { gatewayPorta, arquivo }: { gatewayPorta?: number; arquivo?: string } = {}) {
  return new CarteiraTesteArquivos({ gatewayPorta }).apresentar(pedidoUri, arquivo && idDoArquivo(arquivo));
}

/** Grava só a credencial assinada (sem a chave privada) em `<carteira>.credencial.json`, para a página de validação. */
export async function exportarCredencial(arquivo?: string): Promise<string> {
  const carteira = new CarteiraTesteArquivos();
  const id = arquivo ? idDoArquivo(arquivo) : (await carteira.listar())[0]?.id;
  const credencial = id && (await carteira.obter(id));
  if (!credencial) throw new Error('Nenhuma credencial na carteira.');
  const destino = join(PASTA_CARTEIRA, `${id}.credencial.json`);
  await writeFile(destino, JSON.stringify(credencial, null, 2));
  return destino;
}
