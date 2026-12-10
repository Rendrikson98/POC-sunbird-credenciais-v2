export class VerificadorIndisponivel extends Error {
  constructor(detalhe: string) {
    super(detalhe);
    this.name = 'VerificadorIndisponivel';
  }
}

export interface ResultadoVerificacao {
  credenciais: {
    credencial: Record<string, unknown>;
    assinaturaValida: boolean;
    titularValido: boolean | null;
    validadeOk: boolean;
    revogacao: { valida: boolean; erro: boolean } | null;
  }[];
  /** Motivo de recusa que o verificador já decidiu (sem credencial para as regras do domínio). */
  recusa?: string;
}

export interface VerificadorApresentacoes {
  /** Cria o pedido OID4VP; `qr` é o `openid4vp://` que a carteira lê. */
  criarPedido(dcql: Record<string, unknown>): Promise<{ transactionId: string; qr: string }>;
  /** `'pendente'` enquanto a carteira não respondeu; null quando o pedido expirou ou não existe. */
  resultado(transactionId: string): Promise<ResultadoVerificacao | 'pendente' | null>;
}
