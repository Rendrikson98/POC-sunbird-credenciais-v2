import { z } from 'zod';
import { TipoChave, TipoCredencial } from './credenciais.js';

export const NovoLote = z
  .object({ tipo: TipoCredencial, reemissao: z.boolean().optional() })
  .refine((l) => !(l.tipo === 'certificado' && l.reemissao), { message: 'Só a Credencial Escolar tem reemissão.' });
export type NovoLote = z.infer<typeof NovoLote>;

export const LoteEmissao = z.object({
  id: z.string().uuid(),
  tipo: TipoCredencial,
  origem: z.enum(['manual', 'automatica', 'reemissao']),
  situacao: z.enum(['na_fila', 'em_andamento', 'concluido']),
  criadoEm: z.string(),
  concluidoEm: z.string().nullable(),
  total: z.number(),
  pendentes: z.number(),
  emitidas: z.number(),
  ignoradas: z.number(),
  falhas: z.number(),
});
export type LoteEmissao = z.infer<typeof LoteEmissao>;

export const ItemLoteEmissao = z.object({
  cpf: z.string(),
  nome: z.string(),
  numeroMatricula: z.string(),
  situacao: z.enum(['pendente', 'ignorada', 'falha']),
  mensagem: z.string().nullable(),
});
export type ItemLoteEmissao = z.infer<typeof ItemLoteEmissao>;

export const DetalheLote = LoteEmissao.extend({ itens: z.array(ItemLoteEmissao) });
export type DetalheLote = z.infer<typeof DetalheLote>;

export const ListaLotesEmissao = z.object({ itens: z.array(LoteEmissao) });
export type ListaLotesEmissao = z.infer<typeof ListaLotesEmissao>;

export const Elegiveis = z.object({ tipo: TipoCredencial, total: z.number() });
export type Elegiveis = z.infer<typeof Elegiveis>;

export const Desatualizadas = z.object({ total: z.number() });
export type Desatualizadas = z.infer<typeof Desatualizadas>;

export const ChaveEmissao = z.object({ tipo: TipoChave, ligada: z.boolean() });
export type ChaveEmissao = z.infer<typeof ChaveEmissao>;

export const ListaChaves = z.object({ itens: z.array(ChaveEmissao) });
export type ListaChaves = z.infer<typeof ListaChaves>;

export const AlteracaoChave = z.object({ ligada: z.boolean() });
export type AlteracaoChave = z.infer<typeof AlteracaoChave>;
