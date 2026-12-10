import { z } from 'zod';

export const TipoPlanilha = z.enum(['matricula', 'frequencia', 'notas', 'concluintes']);
export type TipoPlanilha = z.infer<typeof TipoPlanilha>;

export const EnvioPlanilha = z.object({
  tipo: TipoPlanilha,
  arquivo: z.string().min(1).max(200),
  conteudo: z.string(),
});
export type EnvioPlanilha = z.infer<typeof EnvioPlanilha>;

export const ResumoLote = z.object({
  id: z.string(),
  tipo: TipoPlanilha,
  arquivo: z.string(),
  recebidoEm: z.string(),
  total: z.number(),
  aceitas: z.number(),
  rejeitadas: z.number(),
  novas: z.number(),
  atualizadas: z.number(),
  rejeicoes: z.array(z.object({ linha: z.number(), motivo: z.string() })),
});
export type ResumoLote = z.infer<typeof ResumoLote>;

export const ListaLotes = z.array(ResumoLote);
export type ListaLotes = z.infer<typeof ListaLotes>;

export const ResumoZerar = z.object({
  alunos: z.number(),
  matriculas: z.number(),
  frequencias: z.number(),
  notas: z.number(),
  conclusoes: z.number(),
  credenciais: z.number(),
  lotes: z.number(),
  lotesEmissao: z.number(),
});
export type ResumoZerar = z.infer<typeof ResumoZerar>;
