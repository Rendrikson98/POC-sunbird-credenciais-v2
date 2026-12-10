export interface GeradorPdf {
  /** PDF A4 paisagem do certificado já recebido pela carteira; o QR leva à página pública de validação. Falha do emissor lança EmissorIndisponivel. */
  gerarCertificado(credentialId: string): Promise<Uint8Array>;
}
