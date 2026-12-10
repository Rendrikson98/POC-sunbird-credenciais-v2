export type SituacaoLote = 'na_fila' | 'em_andamento' | 'concluido';
export type SituacaoItem = 'pendente' | 'emitida' | 'ignorada' | 'falha';
export type OrigemLote = 'manual' | 'automatica' | 'reemissao';

// Estruturalmente igual a ResultadoEmissao (aplicacao): o dominio nao importa de fora.
export type ResultadoDaEmissao =
  | { tipo: 'ok'; emissao: { id: string } }
  | { tipo: 'matricula-inexistente' }
  | { tipo: 'recusada'; mensagem: string }
  | { tipo: 'emissor-indisponivel' };

export interface ResultadoItem {
  situacao: Exclude<SituacaoItem, 'pendente'>;
  mensagem: string | null;
  emissaoId: string | null;
}

export function resultadoDoItem(r: ResultadoDaEmissao): ResultadoItem {
  switch (r.tipo) {
    case 'ok':
      return { situacao: 'emitida', mensagem: null, emissaoId: r.emissao.id };
    case 'recusada':
      return { situacao: 'ignorada', mensagem: r.mensagem, emissaoId: null };
    case 'matricula-inexistente':
      return { situacao: 'ignorada', mensagem: 'Matrícula não encontrada.', emissaoId: null };
    case 'emissor-indisponivel':
      return { situacao: 'falha', mensagem: 'Emissor indisponível.', emissaoId: null };
  }
}

/** null = pode reprocessar; senão, o motivo da recusa. */
export function podeReprocessar(lote: { situacao: SituacaoLote; falhas: number }): string | null {
  if (lote.situacao !== 'concluido') return 'O lote ainda não terminou.';
  if (lote.falhas === 0) return 'O lote não tem falhas.';
  return null;
}
