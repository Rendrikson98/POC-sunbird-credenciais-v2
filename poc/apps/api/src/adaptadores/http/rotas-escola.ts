import {
  ApresentacaoPendente,
  ConferenciaCertificado,
  ConferenciaTransferencia,
  ConfirmacaoCertificado,
  ConfirmacaoTransferencia,
  ErroResposta,
  MatriculaCriada,
  ModeloPedido,
  NovaMatriculaManual,
  PedidoCriado,
  PedidoConferenciaCertificado,
  PedidoConferenciaTransferencia,
  PedidoTransferencia,
  TransferenciaConfirmada,
} from '@poc/contratos';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { matricular } from '../../aplicacao/matricular.js';
import { conferirPorCertificado, confirmarPorCertificado, criarPedidoCertificado } from '../../aplicacao/matricular-por-certificado.js';
import { conferirTransferencia, confirmarTransferencia, criarPedidoTransferencia, type DepsTransferencia } from '../../aplicacao/transferir.js';
import { consultaDcql, MODELO_CERTIFICADO, MODELO_TRANSFERENCIA } from '../../dominio/apresentacao.js';
import { contextoDaTurma } from '../../dominio/catalogo.js';

export async function rotasEscola(app: FastifyInstance, deps: DepsTransferencia): Promise<void> {
  const a = app.withTypeProvider<ZodTypeProvider>();

  a.post(
    '/escola/matriculas',
    { schema: { body: NovaMatriculaManual, response: { 201: MatriculaCriada, 400: ErroResposta, 409: ErroResposta } } },
    async (req, reply) => {
      const r = await matricular({ ...deps, repo: deps.matriculas })(req.body);
      if (r.tipo === 'invalida') return reply.code(400).send({ erro: r.mensagem });
      if (r.tipo === 'conflito') return reply.code(409).send({ erro: r.mensagem });
      return reply.code(201).send({ ...r.matricula, situacao: 'ativa' });
    },
  );

  a.get('/escola/transferencias/modelo', { schema: { response: { 200: ModeloPedido } } }, async () => ({
    ...MODELO_TRANSFERENCIA,
    dcqlQuery: consultaDcql(MODELO_TRANSFERENCIA),
  }));

  a.post(
    '/escola/transferencias/pedido',
    { schema: { body: PedidoTransferencia, response: { 201: PedidoCriado, 400: ErroResposta, 502: ErroResposta } } },
    async (req, reply) => {
      const r = await criarPedidoTransferencia(deps)(req.body.escola);
      if (r.tipo === 'escola-inexistente') return reply.code(400).send({ erro: 'Escola fora do catálogo.' });
      if (r.tipo === 'verificador-indisponivel') return reply.code(502).send({ erro: 'Verificador indisponível.' });
      return reply.code(201).send({ transactionId: r.transactionId, qr: r.qr });
    },
  );

  a.post(
    '/escola/transferencias/conferencia',
    {
      schema: {
        body: PedidoConferenciaTransferencia,
        response: { 200: ConferenciaTransferencia, 202: ApresentacaoPendente, 400: ErroResposta, 404: ErroResposta, 502: ErroResposta },
      },
    },
    async (req, reply) => {
      const r = await conferirTransferencia(deps)(req.body.escola, req.body.transactionId);
      if (r.tipo === 'escola-inexistente') return reply.code(400).send({ erro: 'Escola fora do catálogo.' });
      if (r.tipo === 'expirado') return reply.code(404).send({ erro: 'Pedido expirado.' });
      if (r.tipo === 'pendente') return reply.code(202).send({ estado: 'pendente' });
      if (r.tipo === 'verificador-indisponivel') return reply.code(502).send({ erro: 'Verificador indisponível.' });
      return {
        ...r.avaliacao,
        origem: r.origem && {
          numero: r.origem.numero,
          escola: r.origem.escola,
          turma: r.origem.turma,
          anoLetivo: r.origem.anoLetivo,
        },
        turmas: r.turmas.map((t) => ({ cod: t.cod, nome: t.nome, turno: t.turno })),
        sugerida: r.sugerida,
      };
    },
  );

  a.post(
    '/escola/transferencias',
    {
      schema: {
        body: ConfirmacaoTransferencia,
        response: {
          201: TransferenciaConfirmada,
          400: ErroResposta,
          404: ErroResposta,
          409: ErroResposta,
          502: ErroResposta,
        },
      },
    },
    async (req, reply) => {
      const r = await confirmarTransferencia(deps)(req.body.escola, req.body.transactionId, req.body.turma);
      if (r.tipo === 'escola-inexistente') return reply.code(400).send({ erro: 'Escola fora do catálogo.' });
      if (r.tipo === 'turma-invalida') return reply.code(400).send({ erro: 'Turma fora da lista oferecida.' });
      if (r.tipo === 'expirado') return reply.code(404).send({ erro: 'Pedido expirado.' });
      if (r.tipo === 'pendente') return reply.code(409).send({ erro: 'A apresentação ainda não chegou.' });
      if (r.tipo === 'recusada') return reply.code(409).send({ erro: r.motivos.join(' ') });
      if (r.tipo === 'verificador-indisponivel') return reply.code(502).send({ erro: 'Verificador indisponível.' });
      return reply.code(201).send({
        matricula: { ...r.matricula, situacao: 'ativa' },
        origem: { numero: r.origem.numero, situacao: 'transferida' },
        revogacao: r.revogacao,
      });
    },
  );

  a.get('/escola/certificados/modelo', { schema: { response: { 200: ModeloPedido } } }, async () => ({
    ...MODELO_CERTIFICADO,
    dcqlQuery: consultaDcql(MODELO_CERTIFICADO),
  }));

  a.post(
    '/escola/certificados/pedido',
    { schema: { body: PedidoTransferencia, response: { 201: PedidoCriado, 400: ErroResposta, 502: ErroResposta } } },
    async (req, reply) => {
      const r = await criarPedidoCertificado(deps)(req.body.escola);
      if (r.tipo === 'escola-inexistente') return reply.code(400).send({ erro: 'Escola fora do catálogo.' });
      if (r.tipo === 'verificador-indisponivel') return reply.code(502).send({ erro: 'Verificador indisponível.' });
      return reply.code(201).send({ transactionId: r.transactionId, qr: r.qr });
    },
  );

  a.post(
    '/escola/certificados/conferencia',
    {
      schema: {
        body: PedidoConferenciaCertificado,
        response: { 200: ConferenciaCertificado, 202: ApresentacaoPendente, 400: ErroResposta, 404: ErroResposta, 502: ErroResposta },
      },
    },
    async (req, reply) => {
      const r = await conferirPorCertificado(deps)(req.body.escola, req.body.transactionId);
      if (r.tipo === 'escola-inexistente') return reply.code(400).send({ erro: 'Escola fora do catálogo.' });
      if (r.tipo === 'expirado') return reply.code(404).send({ erro: 'Pedido expirado.' });
      if (r.tipo === 'pendente') return reply.code(202).send({ estado: 'pendente' });
      if (r.tipo === 'verificador-indisponivel') return reply.code(502).send({ erro: 'Verificador indisponível.' });
      const ctx = r.origem && contextoDaTurma(r.origem.escola, r.origem.turma);
      return {
        ...r.avaliacao,
        origem: r.origem && {
          numero: r.origem.numero,
          escola: r.origem.escola,
          turma: r.origem.turma,
          anoLetivo: r.origem.anoLetivo,
          etapa: ctx?.etapa ?? '',
          serie: ctx?.serie ?? '',
        },
        anoLetivo: r.anoLetivo,
        turmas: r.turmas.map((t) => ({ cod: t.cod, nome: t.nome, turno: t.turno })),
        sugerida: r.sugerida,
      };
    },
  );

  a.post(
    '/escola/certificados',
    {
      schema: {
        body: ConfirmacaoCertificado,
        response: { 201: MatriculaCriada, 400: ErroResposta, 404: ErroResposta, 409: ErroResposta, 502: ErroResposta },
      },
    },
    async (req, reply) => {
      const r = await confirmarPorCertificado(deps)(req.body.escola, req.body.transactionId, req.body.turma);
      if (r.tipo === 'escola-inexistente') return reply.code(400).send({ erro: 'Escola fora do catálogo.' });
      if (r.tipo === 'turma-invalida') return reply.code(400).send({ erro: 'Turma inválida para esta matrícula.' });
      if (r.tipo === 'expirado') return reply.code(404).send({ erro: 'Pedido expirado.' });
      if (r.tipo === 'pendente') return reply.code(409).send({ erro: 'A apresentação ainda não chegou.' });
      if (r.tipo === 'recusada') return reply.code(409).send({ erro: r.motivos.join(' ') });
      if (r.tipo === 'verificador-indisponivel') return reply.code(502).send({ erro: 'Verificador indisponível.' });
      return reply.code(201).send({ ...r.matricula, situacao: 'ativa' });
    },
  );
}
