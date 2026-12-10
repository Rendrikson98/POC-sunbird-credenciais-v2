import type { ResultadoVerificacaoCredencial } from '../dominio/validacao.js';

export interface VerificadorCredenciais {
  /** Confere uma credencial já emitida pelo id; null se o serviço não a conhece. Lança VerificadorIndisponivel se não responder. */
  verificarPorId(credentialId: string): Promise<ResultadoVerificacaoCredencial | null>;
  /** Confere a credencial inteira (assinatura, validade e revogação); lança VerificadorIndisponivel se o verificador não responder. */
  verificar(credencial: Record<string, unknown>): Promise<ResultadoVerificacaoCredencial>;
}
