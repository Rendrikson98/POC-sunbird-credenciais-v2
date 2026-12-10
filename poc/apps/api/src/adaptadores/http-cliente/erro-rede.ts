const FRASES: Record<string, string> = {
  ECONNREFUSED: 'conexão recusada',
  ENOTFOUND: 'servidor não encontrado',
  ECONNRESET: 'conexão encerrada pelo servidor',
  ETIMEDOUT: 'tempo de conexão esgotado',
};

/** Devolve só código e frase fixa; a mensagem do erro (que pode ter URL e credenciais) é descartada. */
export function descreverErroRede(erro: unknown): string {
  const nome = (erro as { name?: unknown } | null)?.name;
  if (nome === 'AbortError' || nome === 'TimeoutError') return 'tempo esgotado';
  const codigo = (erro as { cause?: { code?: unknown } } | null)?.cause?.code;
  if (typeof codigo === 'string' && /^[A-Z0-9_]{1,30}$/.test(codigo)) {
    return `${codigo} ${FRASES[codigo] ?? 'falha de rede'}`;
  }
  return 'erro de rede';
}
