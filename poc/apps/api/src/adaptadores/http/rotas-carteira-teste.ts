import {
  ApresentacaoEnviada,
  CredencialCarteira,
  ErroResposta,
  ListaCarteira,
  PedidoApresentacaoCarteira,
  PedidoResgate,
  ResgateCarteira,
} from '@poc/contratos';
import type { FastifyInstance, FastifyReply } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { ErroCarteira, type CarteiraTeste, type MotivoErroCarteira } from '../../portas/carteira-teste.js';

const STATUS: Record<MotivoErroCarteira, 400 | 404 | 409 | 502> = {
  'link-invalido': 400,
  inexistente: 404,
  'nao-atende': 409,
  nenhuma: 409,
  servico: 502,
};
const ERROS = { 400: ErroResposta, 404: ErroResposta, 409: ErroResposta, 502: ErroResposta };

async function tratar<T>(reply: FastifyReply, fazer: () => Promise<T>) {
  try {
    return await fazer();
  } catch (e) {
    if (e instanceof ErroCarteira) return reply.code(STATUS[e.motivo]).send({ erro: e.message });
    throw e;
  }
}

/** Só registradas com CARTEIRA_TESTE=1: a carteira guarda e usa chaves privadas. */
export async function rotasCarteiraTeste(app: FastifyInstance, carteira: CarteiraTeste): Promise<void> {
  const a = app.withTypeProvider<ZodTypeProvider>();
  a.get('/carteira-teste/credenciais', { schema: { response: { 200: ListaCarteira } } }, async () => ({
    itens: (await carteira.listar()).map((c) => ({ ...c, recebidaEm: c.recebidaEm.toISOString() })),
  }));
  a.get(
    '/carteira-teste/credenciais/:id',
    { schema: { params: z.object({ id: z.string() }), response: { 200: CredencialCarteira, 404: ErroResposta } } },
    async (req, reply) => (await carteira.obter(req.params.id)) ?? reply.code(404).send({ erro: 'Credencial não encontrada na carteira.' }),
  );
  a.post(
    '/carteira-teste/resgates',
    { schema: { body: PedidoResgate, response: { 201: ResgateCarteira, ...ERROS } } },
    async (req, reply) => tratar(reply, async () => reply.code(201).send(await carteira.resgatar(req.body.oferta))),
  );
  a.post(
    '/carteira-teste/apresentacoes',
    { schema: { body: PedidoApresentacaoCarteira, response: { 200: ApresentacaoEnviada, ...ERROS } } },
    async (req, reply) =>
      tratar(reply, async () => {
        await carteira.apresentar(req.body.pedido, req.body.credencial);
        return { enviada: true as const };
      }),
  );
}
