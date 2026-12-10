import { SaudeResposta } from '@poc/contratos';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { consultarSaude } from '../../aplicacao/consultar-saude.js';
import type { SondaSaude } from '../../portas/sonda-saude.js';

export async function rotasSaude(app: FastifyInstance, sondas: SondaSaude[]): Promise<void> {
  app.withTypeProvider<ZodTypeProvider>().get(
    '/saude',
    { schema: { response: { 200: SaudeResposta } } },
    () => consultarSaude(sondas),
  );
}
