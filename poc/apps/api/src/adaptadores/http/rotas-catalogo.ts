import { Catalogo } from '@poc/contratos';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { catalogo } from '../../dominio/catalogo.js';

export async function rotasCatalogo(app: FastifyInstance): Promise<void> {
  app.withTypeProvider<ZodTypeProvider>().get('/catalogo', { schema: { response: { 200: Catalogo } } }, () => catalogo());
}
