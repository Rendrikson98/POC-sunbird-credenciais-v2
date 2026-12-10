import {
  AlteracaoChave,
  ChaveEmissao,
  DetalheLote,
  Desatualizadas,
  Elegiveis,
  ErroResposta,
  ListaChaves,
  ListaLotesEmissao,
  LoteEmissao,
  NovoLote,
  TipoChave,
  TipoCredencial,
} from '@poc/contratos';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { criarLote, reprocessar, type DepsLotes } from '../../aplicacao/lotes-emissao.js';
import type { Lote } from '../../portas/repositorio-lotes-emissao.js';

const paraContrato = (l: Lote): LoteEmissao => ({
  ...l,
  criadoEm: l.criadoEm.toISOString(),
  concluidoEm: l.concluidoEm?.toISOString() ?? null,
});

export async function rotasLotesEmissao(app: FastifyInstance, deps: DepsLotes): Promise<void> {
  const a = app.withTypeProvider<ZodTypeProvider>();
  const { repo } = deps;
  a.get(
    '/emissoes/elegiveis',
    { schema: { querystring: z.object({ tipo: TipoCredencial }), response: { 200: Elegiveis } } },
    async (req) => {
      const { tipo } = req.query;
      return { tipo, total: (await deps.credenciais.matriculasElegiveis(tipo, deps.agora())).length };
    },
  );
  a.get(
    '/emissoes/desatualizadas',
    { schema: { querystring: z.object({ tipo: TipoCredencial }), response: { 200: Desatualizadas } } },
    async (req) => ({ total: (await deps.credenciais.matriculasDesatualizadas(req.query.tipo, deps.agora())).length }),
  );
  a.post(
    '/lotes-emissao',
    { schema: { body: NovoLote, response: { 202: LoteEmissao, 409: ErroResposta } } },
    async (req, reply) => {
      const r = await criarLote(deps)(req.body.tipo, req.body.reemissao ? 'reemissao' : 'manual');
      if (r.tipo === 'nenhuma-desatualizada') return reply.code(409).send({ erro: 'Nenhuma credencial desatualizada.' });
      if (r.tipo !== 'ok') return reply.code(409).send({ erro: 'Nenhuma matrícula elegível.' });
      return reply.code(202).send(paraContrato(r.lote));
    },
  );
  a.get('/lotes-emissao', { schema: { response: { 200: ListaLotesEmissao } } }, async () => ({
    itens: (await repo.listar(20)).map(paraContrato),
  }));
  a.get(
    '/lotes-emissao/:id',
    { schema: { params: z.object({ id: z.string().uuid() }), response: { 200: DetalheLote, 404: ErroResposta } } },
    async (req, reply) => {
      const lote = await repo.obter(req.params.id);
      if (!lote) return reply.code(404).send({ erro: 'Lote não encontrado.' });
      // o serializador do contrato descarta matriculaId
      return { ...paraContrato(lote), itens: (await repo.itensNaoEmitidos(lote.id)) as DetalheLote['itens'] };
    },
  );
  a.post(
    '/lotes-emissao/:id/reprocessamento',
    {
      schema: {
        params: z.object({ id: z.string().uuid() }),
        response: { 202: LoteEmissao, 404: ErroResposta, 409: ErroResposta },
      },
    },
    async (req, reply) => {
      const r = await reprocessar(deps)(req.params.id);
      if (r.tipo === 'inexistente') return reply.code(404).send({ erro: 'Lote não encontrado.' });
      if (r.tipo === 'recusada') return reply.code(409).send({ erro: r.mensagem });
      return reply.code(202).send(paraContrato(r.lote));
    },
  );
  a.get('/chaves-emissao', { schema: { response: { 200: ListaChaves } } }, async () => ({ itens: await repo.chaves() }));
  a.put(
    '/chaves-emissao/:tipo',
    { schema: { params: z.object({ tipo: TipoChave }), body: AlteracaoChave, response: { 200: ChaveEmissao } } },
    async (req) => {
      await repo.definirChave(req.params.tipo, req.body.ligada);
      return { tipo: req.params.tipo, ligada: req.body.ligada };
    },
  );
}
