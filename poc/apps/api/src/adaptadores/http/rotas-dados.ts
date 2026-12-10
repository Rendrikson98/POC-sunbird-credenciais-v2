import { ErroResposta, ResumoZerar } from '@poc/contratos';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { zerarDados } from '../../aplicacao/zerar-dados.js';
import type { RepositorioMatriculas } from '../../portas/repositorio-matriculas.js';

export async function rotasDados(app: FastifyInstance, repo: RepositorioMatriculas): Promise<void> {
  app
    .withTypeProvider<ZodTypeProvider>()
    .post(
      '/dados/zerar',
      { schema: { response: { 200: ResumoZerar, 409: ErroResposta } } },
      async (_req, reply) => {
        const r = await zerarDados(repo);
        return 'recusado' in r ? reply.code(409).send({ erro: r.recusado }) : r;
      },
    );
}
