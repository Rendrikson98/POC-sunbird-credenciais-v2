import { EnvioPlanilha, ErroResposta, ListaLotes, ResumoLote, type TipoPlanilha } from '@poc/contratos';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { importarPlanilha } from '../../aplicacao/importar-planilha.js';
import { listarLotes } from '../../aplicacao/listar-lotes.js';
import type { RepositorioMatriculas } from '../../portas/repositorio-matriculas.js';

export async function rotasPlanilhas(
  app: FastifyInstance,
  repo: RepositorioMatriculas,
  aoImportar?: (tipo: TipoPlanilha) => Promise<void>,
): Promise<void> {
  const a = app.withTypeProvider<ZodTypeProvider>();
  a.post(
    '/planilhas',
    { schema: { body: EnvioPlanilha, response: { 201: ResumoLote, 422: ErroResposta } } },
    async (req, reply) => {
      const r = await importarPlanilha(repo, req.body);
      if ('lote' in r) {
        // a planilha já está gravada: falha no gancho não a desfaz
        if (aoImportar) await aoImportar(r.lote.tipo).catch((erro) => req.log.error(erro));
        return reply.code(201).send(r.lote);
      }
      return reply.code(422).send({ erro: r.recusada, colunasFaltando: r.colunasFaltando });
    },
  );
  a.get('/planilhas', { schema: { response: { 200: ListaLotes } } }, () => listarLotes(repo));
}
