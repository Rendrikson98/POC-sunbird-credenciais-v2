import { z } from 'zod';
import type { ResultadoVerificacaoCredencial } from '../../dominio/validacao.js';
import { VerificadorIndisponivel } from '../../portas/verificador-apresentacoes.js';
import type { VerificadorCredenciais } from '../../portas/verificador-credenciais.js';
import { descreverErroRede } from '../http-cliente/erro-rede.js';

const Checks = z.object({ checks: z.array(z.object({ revoked: z.string().optional(), expired: z.string().optional(), proof: z.string().optional() })).min(1) });
const PorId = Checks.extend({ status: z.string() });

/** `revoked` ausente é erro de conferência (indeterminado); o Sunbird nunca marca a falha da lista como erro (S32). */
function traduzir(checks: z.infer<typeof Checks>['checks'], revogada: boolean): ResultadoVerificacaoCredencial {
  const c = checks[0]!;
  return {
    assinaturaValida: c.proof === 'OK',
    validadeOk: c.expired !== 'NOK',
    revogacao: { valida: !revogada && c.revoked === 'OK', erro: c.revoked === undefined && !revogada },
  };
}

/** Confere credenciais no credentials-service do Sunbird RC (`/credentials/:id/verify` e `/credentials/verify`, S37). */
export class VerificadorCredenciaisSunbird implements VerificadorCredenciais {
  constructor(
    private readonly urls: { credential: string },
    private readonly buscar: typeof fetch = fetch,
  ) {}

  async verificarPorId(credentialId: string): Promise<ResultadoVerificacaoCredencial | null> {
    const { status, corpo } = await this.chamar('GET', `${this.urls.credential}/credentials/${encodeURIComponent(credentialId)}/verify`, undefined, [404]);
    if (status === 404) return null;
    const r = PorId.safeParse(corpo);
    if (!r.success) throw new VerificadorIndisponivel('resposta inesperada do verify');
    return traduzir(r.data.checks, r.data.status === 'REVOKED');
  }

  async verificar(credencial: Record<string, unknown>): Promise<ResultadoVerificacaoCredencial> {
    const { corpo } = await this.chamar('POST', `${this.urls.credential}/credentials/verify`, { verifiableCredential: credencial });
    const r = Checks.safeParse(corpo);
    // 200 com `errors` (credencial malformada) e corpo fora do formato: não deu para conferir.
    if (!r.success) throw new VerificadorIndisponivel('resposta inesperada do verify');
    return traduzir(r.data.checks, false);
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
