import { z } from 'zod';

export const TipoCredencial = z.enum(['escolar', 'certificado']);
export type TipoCredencial = z.infer<typeof TipoCredencial>;

// A chave de emissão automática existe só para a Credencial Escolar.
export const TipoChave = z.enum(['escolar']);
export type TipoChave = z.infer<typeof TipoChave>;

export const SituacaoEmissao = z.enum(['ofertada', 'recebida', 'expirada', 'revogada', 'substituida']);
export type SituacaoEmissao = z.infer<typeof SituacaoEmissao>;

export const NovaEmissao = z.object({
  tipo: TipoCredencial,
  matricula: z.string().min(1).max(20),
});
export type NovaEmissao = z.infer<typeof NovaEmissao>;

export const EmissaoCredencial = z.object({
  id: z.string().uuid(),
  tipo: TipoCredencial,
  numeroMatricula: z.string(),
  situacao: SituacaoEmissao,
  emitidaEm: z.string(),
  expiraEm: z.string(),
  recebidaEm: z.string().nullable(),
  revogadaEm: z.string().nullable(),
  motivoRevogacao: z.string().nullable(),
  ofertaUri: z.string().nullable(),
  desatualizada: z.boolean(),
});
export type EmissaoCredencial = z.infer<typeof EmissaoCredencial>;

export const Revogacao = z.enum(['revogada', 'pendente', 'nenhuma']);
export type Revogacao = z.infer<typeof Revogacao>;

/** Resposta de `POST /credenciais`; `revogacao` só vem na emissão do certificado. */
export const EmissaoCriada = EmissaoCredencial.extend({ revogacao: Revogacao.optional() });
export type EmissaoCriada = z.infer<typeof EmissaoCriada>;

export const ListaEmissoes = z.object({ itens: z.array(EmissaoCredencial) });
export type ListaEmissoes = z.infer<typeof ListaEmissoes>;

export const PedidoRevogacao = z.object({ motivo: z.string().min(1).max(500) });
export type PedidoRevogacao = z.infer<typeof PedidoRevogacao>;
