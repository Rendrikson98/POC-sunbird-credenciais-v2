import { z } from 'zod';

export const ErroResposta = z.object({
  erro: z.string(),
  colunasFaltando: z.array(z.string()).optional(),
});
export type ErroResposta = z.infer<typeof ErroResposta>;
