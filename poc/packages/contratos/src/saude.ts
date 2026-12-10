import { z } from 'zod';

export const SaudeResposta = z.object({
  estado: z.enum(['ok', 'degradado']),
  servicos: z.array(
    z.object({
      nome: z.string(),
      disponivel: z.boolean(),
      detalhe: z.string().optional(),
    }),
  ),
});
export type SaudeResposta = z.infer<typeof SaudeResposta>;
