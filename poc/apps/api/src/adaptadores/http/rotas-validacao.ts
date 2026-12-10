import { ErroResposta, PedidoValidacaoArquivo, ResultadoValidacao } from '@poc/contratos';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { validarArquivo, validarPorId, type DepsValidacao } from '../../aplicacao/validar-certificado.js';

const LIMITE_ARQUIVO_BYTES = 256 * 1024; // o certificado com histórico tem poucos KB

/** Rotas públicas: sem autenticação e sem gravar nada. */
export async function rotasValidacao(app: FastifyInstance, deps: DepsValidacao): Promise<void> {
  const a = app.withTypeProvider<ZodTypeProvider>();
  a.get(
    '/validacao/:id',
    { schema: { params: z.object({ id: z.string().min(1).max(200) }), response: { 200: ResultadoValidacao } } },
    async (req) => validarPorId(deps)(req.params.id),
  );
  a.post(
    '/validacao/arquivo',
    {
      bodyLimit: LIMITE_ARQUIVO_BYTES,
      schema: { body: PedidoValidacaoArquivo, response: { 200: ResultadoValidacao, 400: ErroResposta, 502: ErroResposta } },
    },
    async (req, reply) => {
      const r = await validarArquivo(deps)(req.body.credencial);
      if (r.tipo === 'verificador-indisponivel') return reply.code(502).send({ erro: 'Verificador indisponível.' });
      return r.resultado;
    },
  );
}
