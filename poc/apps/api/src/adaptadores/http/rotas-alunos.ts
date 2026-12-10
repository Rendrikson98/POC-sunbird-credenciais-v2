import { DetalheAluno, ErroResposta, FiltroAlunos, PaginaAlunos } from '@poc/contratos';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { detalharAluno, listarAlunos } from '../../aplicacao/consultar-alunos.js';
import type { ConsultaAlunos } from '../../portas/consulta-alunos.js';

export async function rotasAlunos(app: FastifyInstance, consultaAlunos: ConsultaAlunos): Promise<void> {
  const a = app.withTypeProvider<ZodTypeProvider>();
  a.get('/alunos', { schema: { querystring: FiltroAlunos, response: { 200: PaginaAlunos } } }, (req) =>
    listarAlunos(consultaAlunos, req.query),
  );
  a.get(
    '/alunos/:cpf',
    {
      schema: {
        params: z.object({ cpf: z.string().max(20) }),
        response: { 200: DetalheAluno, 400: ErroResposta, 404: ErroResposta },
      },
    },
    async (req, reply) => {
      const r = await detalharAluno(consultaAlunos, req.params.cpf);
      if (r.tipo === 'invalido') return reply.code(400).send({ erro: 'CPF inválido.' });
      if (r.tipo === 'inexistente') return reply.code(404).send({ erro: 'Aluno não encontrado.' });
      return r.aluno;
    },
  );
}
