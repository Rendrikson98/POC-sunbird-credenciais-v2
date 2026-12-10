import type { SituacaoEmissao } from './credencial-escolar.js';

/** null = pode revogar; senão, o motivo da recusa. */
export function podeRevogar(situacao: SituacaoEmissao): string | null {
  if (situacao === 'recebida') return null;
  if (situacao === 'revogada') return 'A credencial já está revogada.';
  return 'Só credencial recebida pela carteira pode ser revogada.';
}

/** Motivo sem espaços nas pontas, ou null se vazio ou com mais de 200 caracteres. */
export function motivoValido(motivo: string): string | null {
  const m = motivo.trim();
  return m.length === 0 || m.length > 200 ? null : m;
}
