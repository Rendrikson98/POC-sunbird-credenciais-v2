import { EmissorIndisponivel, type DadosEmissao, type EmissorCredenciais } from '../../portas/emissor-credenciais.js';
import type { Recebimento, TipoCredencial } from '../../portas/repositorio-credenciais.js';
import { descreverErroRede } from '../http-cliente/erro-rede.js';
import * as certificado from './esquema-certificado-conclusao.js';
import * as escolar from './esquema-credencial-escolar.js';
import { DID_EMISSOR } from './sonda-identity.js';

export interface UrlsSunbird {
  schema: string;
  credential: string;
  oid4vc: string;
}

interface Resposta {
  status: number;
  corpo: unknown;
}

interface DefinicaoTipo {
  nome: string;
  json: object;
  hash: string;
  exibicao: string;
}

// Um schema por tipo (S34): nome, definição e hash próprios; a tag da oferta continua `ge-em-<idEmissao>`.
const TIPOS: Record<TipoCredencial, DefinicaoTipo> = {
  escolar: { nome: escolar.NOME_ESQUEMA, json: escolar.ESQUEMA_JSON, hash: escolar.HASH_ESQUEMA, exibicao: 'Credencial Escolar' },
  certificado: { nome: certificado.NOME_ESQUEMA, json: certificado.ESQUEMA_JSON, hash: certificado.HASH_ESQUEMA, exibicao: 'Certificado de Conclusão' },
};

export class EmissorSunbird implements EmissorCredenciais {
  private esquemas = new Map<TipoCredencial, Promise<string>>();

  constructor(
    private readonly urls: UrlsSunbird,
    private readonly buscar: typeof fetch = fetch,
  ) {}

  async criarOferta(tipo: TipoCredencial, dados: DadosEmissao): Promise<{ ofertaUri: string }> {
    // O oid4vc usa o OFFER_TTL global; a validade pedida só serve à api para calcular expira_em.
    const schemaId = await this.garantirEsquema(tipo);
    const { idEmissao, ...claims } = dados;
    const { corpo } = await this.chamar('POST', `${this.urls.oid4vc}/oid4vc/offer`, {
      credential_configuration_id: schemaId,
      format: 'ldp_vc',
      claims,
      tags: [`ge-em-${idEmissao}`],
    });
    const ofertaUri = (corpo as { qr_data?: unknown } | null)?.qr_data;
    if (typeof ofertaUri !== 'string') throw new EmissorIndisponivel('resposta sem oferta');
    return { ofertaUri };
  }

  async buscarRecebimento(_tipo: TipoCredencial, idEmissao: string): Promise<Recebimento | null> {
    const { corpo } = await this.chamar('GET', `${this.urls.credential}/credentials?tags=ge-em-${idEmissao}&page=1&limit=5`);
    if (!Array.isArray(corpo)) throw new EmissorIndisponivel('resposta inesperada do credentials');
    if (corpo.length === 0) return null;
    if (corpo.length > 1) console.warn(`Resgate repetido: ${corpo.length} credenciais para a emissão ${idEmissao}; usando a primeira.`);
    const vc = corpo[0] as { id?: unknown; issuanceDate?: unknown; credentialStatus?: Record<string, unknown> };
    const recebidaEm = new Date(String(vc.issuanceDate));
    if (typeof vc.id !== 'string' || Number.isNaN(recebidaEm.getTime())) throw new EmissorIndisponivel('credencial inválida');
    const status = vc.credentialStatus;
    const indice = Number(status?.revocationListIndex);
    return {
      credentialId: vc.id,
      recebidaEm,
      statusListUrl: typeof status?.revocationListCredential === 'string' ? status.revocationListCredential : null,
      statusListIndex: Number.isInteger(indice) ? indice : null,
      statusPurpose: status ? 'revocation' : null,
    };
  }

  async revogar(ref: { credentialId: string }): Promise<void> {
    // Id inexistente dá 500 e repetir dá 200 (S27); a status list é atualizada na hora.
    await this.chamar('DELETE', `${this.urls.credential}/credentials/${encodeURIComponent(ref.credentialId)}`);
  }

  /** Público para o gerador de PDF registrar o template no schema do certificado. */
  garantirEsquema(tipo: TipoCredencial): Promise<string> {
    let p = this.esquemas.get(tipo);
    if (!p) {
      p = this.sincronizar(TIPOS[tipo]).catch((erro: unknown) => {
        this.esquemas.delete(tipo);
        throw erro;
      });
      this.esquemas.set(tipo, p);
    }
    return p;
  }

  private async sincronizar(def: DefinicaoTipo): Promise<string> {
    const { corpo } = await this.chamar('GET', `${this.urls.schema}/credential-schema/oid4vci-configs`);
    if (!Array.isArray(corpo)) throw new EmissorIndisponivel('resposta inesperada do credential-schema');
    const achado = (corpo as { schemaId?: unknown; name?: unknown; author?: unknown; tags?: unknown }[]).find(
      (s) =>
        s.name === def.nome &&
        s.author === DID_EMISSOR &&
        Array.isArray(s.tags) &&
        s.tags.includes(`def-${def.hash}`),
    );
    if (typeof achado?.schemaId === 'string') return achado.schemaId;
    // Nunca PUT: ele cria uma versão sem oid4vciConfig.
    const criado = await this.chamar('POST', `${this.urls.schema}/credential-schema`, {
      schema: {
        type: 'https://w3c-ccg.github.io/vc-json-schemas/',
        version: '1.0.0',
        name: def.nome,
        author: DID_EMISSOR,
        authored: new Date().toISOString(),
        schema: def.json,
      },
      tags: ['poc-sunbird', `def-${def.hash}`],
      status: 'PUBLISHED',
      oid4vciConfig: {
        oid4vciEnabled: true,
        oid4vciFormats: ['ldp_vc'],
        display: [{ name: def.exibicao, locale: 'pt-BR' }],
      },
    });
    const id = (criado.corpo as { schema?: { id?: unknown } } | null)?.schema?.id;
    if (typeof id !== 'string') throw new EmissorIndisponivel('resposta sem schemaId');
    return id;
  }

  /** Só 2xx volta; erro de rede e HTTP de falha viram EmissorIndisponivel sem URL. */
  private async chamar(method: string, url: string, corpo?: unknown): Promise<Resposta> {
    let resposta: Response;
    let texto: string;
    try {
      resposta = await this.buscar(url, {
        method,
        headers: { 'content-type': 'application/json' },
        body: corpo === undefined ? undefined : JSON.stringify(corpo),
        signal: AbortSignal.timeout(10_000),
      });
      texto = await resposta.text();
    } catch (erro) {
      throw new EmissorIndisponivel(descreverErroRede(erro));
    }
    if (resposta.status >= 300) throw new EmissorIndisponivel(`HTTP ${resposta.status}`);
    try {
      return { status: resposta.status, corpo: texto ? JSON.parse(texto) : null };
    } catch {
      throw new EmissorIndisponivel('resposta ilegível');
    }
  }
}
