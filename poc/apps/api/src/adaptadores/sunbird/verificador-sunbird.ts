import { z } from 'zod';
import {
  VerificadorIndisponivel,
  type ResultadoVerificacao,
  type VerificadorApresentacoes,
} from '../../portas/verificador-apresentacoes.js';
import { descreverErroRede } from '../http-cliente/erro-rede.js';

const Pedido = z.object({ transaction_id: z.string(), qr_data: z.string() });
const Checks = z.record(z.string(), z.unknown());
const Status = z.discriminatedUnion('status', [
  z.object({ status: z.literal('pending') }),
  z.object({
    status: z.literal('verified'),
    checks: Checks,
    claims: z.record(z.string(), z.record(z.string(), z.unknown())).default({}),
    holderDid: z.string(),
  }),
  z.object({ status: z.literal('failed'), error: z.string().optional() }),
]);

/** O `error` do oid4vc vira o motivo que o domínio já usa. */
function motivoDaFalha(erro = ''): string {
  if (/revoked/i.test(erro)) return 'Credencial revogada pelo emissor.';
  if (/signature invalid/i.test(erro)) return 'Assinatura da credencial inválida.';
  if (/holder|nonce|audience/i.test(erro)) return 'A apresentação não foi feita pelo titular da credencial.';
  if (/DCQL/i.test(erro)) return 'A credencial apresentada não atende ao pedido.';
  return 'Apresentação recusada pelo verificador.';
}

export class VerificadorSunbird implements VerificadorApresentacoes {
  constructor(
    private readonly urls: { oid4vc: string; credential: string; emissor: string },
    private readonly buscar: typeof fetch = fetch,
  ) {}

  async criarPedido(dcql: Record<string, unknown>) {
    const { corpo } = await this.chamar('POST', `${this.urls.oid4vc}/vp/request`, { dcql_query: dcql, signed: false });
    const p = Pedido.safeParse(corpo);
    if (!p.success) throw new VerificadorIndisponivel('resposta inesperada do pedido');
    return { transactionId: p.data.transaction_id, qr: p.data.qr_data };
  }

  async resultado(transactionId: string): Promise<ResultadoVerificacao | 'pendente' | null> {
    const { status, corpo } = await this.chamar('GET', `${this.urls.oid4vc}/vp/status/${encodeURIComponent(transactionId)}`, undefined, [404]);
    if (status === 404) return null;
    const s = Status.safeParse(corpo);
    if (!s.success) throw new VerificadorIndisponivel('resposta inesperada do status');
    if (s.data.status === 'pending') return 'pendente';
    if (s.data.status === 'failed') return { credenciais: [], recusa: motivoDaFalha(s.data.error) };

    const { checks, claims, holderDid } = s.data;
    // O id da consulta DCQL é o tipo do modelo (consultaDcql): volta como chave de `claims`.
    const [tipo, pedidas] = Object.entries(claims)[0] ?? ['', {}];
    const credencial = await this.buscarCredencial(holderDid, pedidas['numeroMatricula'], tipo);
    if (!credencial) return { credenciais: [], recusa: 'Emissor não reconhecido.' };
    return {
      credenciais: [
        {
          credencial,
          assinaturaValida: checks['credentialSignatures'] === 'OK',
          titularValido: checks['holderSignature'] === 'OK' && checks['holderBinding'] === 'OK',
          // O Sunbird não confere validade; o domínio lê credentialSubject.validoAte (S31).
          validadeOk: true,
          // Falha aberta no Sunbird (S32): `erro` nunca é verdadeiro.
          revogacao: { valida: checks['revocation'] === 'OK', erro: false },
        },
      ],
    };
  }

  /** Confirma o emissor: só acha credencial gravada com o DID do emissor para esse titular, matrícula e tipo. */
  private async buscarCredencial(holderDid: string, matricula: unknown, tipo: string): Promise<Record<string, unknown> | null> {
    const { status, corpo } = await this.chamar(
      'POST',
      `${this.urls.credential}/credentials/search?page=1&limit=50`,
      { issuer: { id: this.urls.emissor }, subject: { id: holderDid } },
      [500], // sem resultado o credentials responde 500 "Error fetching credentials"
    );
    if (status === 500 || !Array.isArray(corpo)) return null;
    // O mesmo titular tem Credencial Escolar e certificado com o mesmo número (S34): o tipo desempata.
    const achada = (corpo as Record<string, unknown>[]).find(
      (c) =>
        (c['credentialSubject'] as { numeroMatricula?: unknown } | undefined)?.numeroMatricula === matricula &&
        [c['type']].flat().includes(tipo),
    );
    return achada ?? null;
  }

  private async chamar(method: string, url: string, corpo?: unknown, toleradas: number[] = []): Promise<{ status: number; corpo: unknown }> {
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
      throw new VerificadorIndisponivel(descreverErroRede(erro));
    }
    if (resposta.status >= 300 && !toleradas.includes(resposta.status)) throw new VerificadorIndisponivel(`HTTP ${resposta.status}`);
    try {
      return { status: resposta.status, corpo: texto ? JSON.parse(texto) : null };
    } catch {
      if (toleradas.includes(resposta.status)) return { status: resposta.status, corpo: null };
      throw new VerificadorIndisponivel('resposta ilegível');
    }
  }
}
