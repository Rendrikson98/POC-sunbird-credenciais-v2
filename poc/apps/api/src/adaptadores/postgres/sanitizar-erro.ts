const FRASES: Record<string, string> = {
  '28P01': 'falha de autenticação',
  '28000': 'autorização recusada',
  '3D000': 'banco de dados inexistente',
  '57P03': 'banco em inicialização',
  '53300': 'conexões demais no banco',
  ECONNREFUSED: 'conexão recusada',
  ETIMEDOUT: 'tempo de conexão esgotado',
  ENOTFOUND: 'servidor não encontrado',
  ECONNRESET: 'conexão encerrada pelo servidor',
};

/** Devolve só código/classe e uma frase fixa; a mensagem do driver é descartada. */
export function sanitizarErro(erro: unknown): string {
  const codigo = (erro as { code?: unknown } | null)?.code;
  if (typeof codigo === 'string' && /^[A-Z0-9_]{1,20}$/.test(codigo)) {
    const frase = FRASES[codigo];
    return frase ? `${codigo} ${frase}` : `${codigo} erro no banco`;
  }
  // AggregateError (várias tentativas de conexão) traz o código nos filhos
  const filhos = (erro as { errors?: unknown } | null)?.errors;
  if (Array.isArray(filhos) && filhos.length > 0) return sanitizarErro(filhos[0]);
  return erro instanceof Error && /^[A-Za-z]{1,40}$/.test(erro.name)
    ? `${erro.name} erro no banco`
    : 'erro no banco';
}
