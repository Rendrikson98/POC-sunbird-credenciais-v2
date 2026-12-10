import { ApresentacaoPendente, ErroResposta, ListaModelos, NovaApresentacao, NovoPedido, PedidoCriado, ResultadoApresentacao } from '@poc/contratos';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { criarPedido } from '../../aplicacao/criar-pedido.js';
import { concluirApresentacao, type DepsApresentacao } from '../../aplicacao/concluir-apresentacao.js';
import { consultaDcql, MODELOS } from '../../dominio/apresentacao.js';

export async function rotasServicos(app: FastifyInstance, deps: DepsApresentacao): Promise<void> {
  const a = app.withTypeProvider<ZodTypeProvider>();
  a.get('/servicos/modelos', { schema: { response: { 200: ListaModelos } } }, async () => ({
    modelos: MODELOS.map((m) => ({ ...m, dcqlQuery: consultaDcql(m) })),
  }));
  a.post(
    '/servicos/pedidos',
    { schema: { body: NovoPedido, response: { 201: PedidoCriado, 400: ErroResposta, 404: ErroResposta, 502: ErroResposta } } },
    async (req, reply) => {
      const r = await criarPedido(deps)(req.body.modelo);
      if (r.tipo === 'modelo-inexistente') return reply.code(404).send({ erro: 'Modelo não encontrado.' });
      if (r.tipo === 'verificador-indisponivel') return reply.code(502).send({ erro: 'Verificador indisponível.' });
      return reply.code(201).send({ transactionId: r.transactionId, qr: r.qr });
    },
  );
  a.post(
    '/servicos/apresentacoes',
    {
      schema: {
        body: NovaApresentacao,
        response: { 200: ResultadoApresentacao, 202: ApresentacaoPendente, 400: ErroResposta, 404: ErroResposta, 502: ErroResposta },
      },
    },
    async (req, reply) => {
      const r = await concluirApresentacao(deps)(req.body.modelo, req.body.transactionId);
      if (r.tipo === 'modelo-inexistente') return reply.code(404).send({ erro: 'Modelo não encontrado.' });
      if (r.tipo === 'expirado') return reply.code(404).send({ erro: 'Pedido expirado.' });
      if (r.tipo === 'pendente') return reply.code(202).send({ estado: 'pendente' });
      if (r.tipo === 'verificador-indisponivel') return reply.code(502).send({ erro: 'Verificador indisponível.' });
      return r.avaliacao;
    },
  );
}
