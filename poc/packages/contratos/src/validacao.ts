import { z } from 'zod';

export const SituacaoValidacao = z.enum(['valido', 'revogado', 'nao_encontrado', 'nao_reconhecido', 'indeterminado']);
export type SituacaoValidacao = z.infer<typeof SituacaoValidacao>;

/** O que a página pública pode mostrar: sem nascimento, histórico nem matrícula; CPF mascarado. */
export const DadosPublicos = z.object({
  nomeCompleto: z.string(),
  cpf: z.string(),
  escola: z.string(),
  municipio: z.string(),
  estado: z.string(),
  etapa: z.string(),
  serie: z.string(),
  anoLetivo: z.number(),
  dataConclusao: z.string(),
});
export type DadosPublicos = z.infer<typeof DadosPublicos>;

/** Em `nao_encontrado` e `nao_reconhecido` só `situacao` vem preenchida. */
export const ResultadoValidacao = z.object({
  situacao: SituacaoValidacao,
  tipo: z.string().optional(),
  emissor: z.string().optional(),
  emitidoEm: z.string().optional(),
  revogadaEm: z.string().optional(),
  dados: DadosPublicos.optional(),
});
export type ResultadoValidacao = z.infer<typeof ResultadoValidacao>;

export const PedidoValidacaoArquivo = z.object({ credencial: z.record(z.string(), z.unknown()) });
export type PedidoValidacaoArquivo = z.infer<typeof PedidoValidacaoArquivo>;
