import { readFile } from 'node:fs/promises';
import { EmissorIndisponivel } from '../../portas/emissor-credenciais.js';
import type { GeradorPdf } from '../../portas/gerador-pdf.js';
import { descreverErroRede } from '../http-cliente/erro-rede.js';

const MODELO = new URL('./modelos/certificado-conclusao.hbs.html', import.meta.url);

interface Template {
  templateId: string;
  template: string;
}

/** PDF nativo do credentials-service (Handlebars + wkhtmltopdf); o modelo mora no repositório e é registrado no schema do certificado (S35). */
export class GeradorPdfSunbird implements GeradorPdf {
  private templateId: Promise<string> | null = null;

  constructor(
    private readonly urls: { schema: string; credential: string; urlValidacao: string },
    /** Id do schema do certificado no credential-schema (`EmissorSunbird.garantirEsquema('certificado')`). */
    private readonly esquemaId: () => Promise<string>,
    private readonly buscar: typeof fetch = fetch,
  ) {}

  async gerarCertificado(credentialId: string): Promise<Uint8Array> {
    const templateid = await this.garantirTemplate();
    const { status, bytes } = await this.chamar(
      'GET',
      `${this.urls.credential}/credentials/${encodeURIComponent(credentialId)}`,
      { accept: 'application/pdf', templateid, validationurl: `${this.urls.urlValidacao}/{id}` },
    );
    if (status >= 300) throw new EmissorIndisponivel(`HTTP ${status}`);
    // O serviço pode responder JSON de erro com 200; o PDF começa com %PDF.
    if (Buffer.from(bytes.subarray(0, 4)).toString('latin1') !== '%PDF') throw new EmissorIndisponivel('resposta não é PDF');
    return bytes;
  }

  /** Uma vez por processo: lista, `POST` se não há, `PUT` se o texto do modelo mudou. */
  private garantirTemplate(): Promise<string> {
    this.templateId ??= this.sincronizar().catch((erro: unknown) => {
      this.templateId = null;
      throw erro;
    });
    return this.templateId;
  }

  private async sincronizar(): Promise<string> {
    const [texto, schemaId] = await Promise.all([readFile(MODELO, 'utf8'), this.esquemaId()]);
    const lista = await this.json('GET', `${this.urls.schema}/template?schemaId=${encodeURIComponent(schemaId)}`);
    if (!Array.isArray(lista)) throw new EmissorIndisponivel('resposta inesperada do template');
    const existente = (lista as Partial<Template>[]).find((t) => typeof t.templateId === 'string');
    const corpo = { schemaId, schemaVersion: '1.0.0', template: texto, type: 'Handlebar' };
    if (!existente) {
      const criado = (await this.json('POST', `${this.urls.schema}/template`, corpo)) as { template?: { templateId?: unknown } } | null;
      const id = criado?.template?.templateId;
      if (typeof id !== 'string') throw new EmissorIndisponivel('resposta sem templateId');
      return id;
    }
    if (existente.template !== texto) await this.json('PUT', `${this.urls.schema}/template/${encodeURIComponent(existente.templateId!)}`, corpo);
    return existente.templateId!;
  }

  private async json(method: string, url: string, corpo?: unknown): Promise<unknown> {
    const { status, bytes } = await this.chamar(method, url, { 'content-type': 'application/json', accept: 'application/json' }, corpo);
    if (status >= 300) throw new EmissorIndisponivel(`HTTP ${status}`);
    try {
      const texto = Buffer.from(bytes).toString('utf8');
      return texto ? JSON.parse(texto) : null;
    } catch {
      throw new EmissorIndisponivel('resposta ilegível');
    }
  }

  private async chamar(method: string, url: string, headers: Record<string, string>, corpo?: unknown): Promise<{ status: number; bytes: Uint8Array }> {
    try {
      const r = await this.buscar(url, {
        method,
        headers,
        body: corpo === undefined ? undefined : JSON.stringify(corpo),
        signal: AbortSignal.timeout(30_000),
      });
      return { status: r.status, bytes: new Uint8Array(await r.arrayBuffer()) };
    } catch (erro) {
      throw new EmissorIndisponivel(descreverErroRede(erro));
    }
  }
}
