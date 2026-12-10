import { EmissaoCredencial, EmissaoCriada, ErroResposta, ListaEmissoes, NovaEmissao, PedidoRevogacao } from '@poc/contratos';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { listarEmissoesDoAluno, obterEmissao, type DepsConsulta } from '../../aplicacao/consultar-credenciais.js';
import { gerarPdfCertificado, type DepsPdf } from '../../aplicacao/gerar-pdf-certificado.js';
import { emitirCredencial } from '../../aplicacao/emitir-credencial.js';
import { reemitirCredencial } from '../../aplicacao/reemitir-credencial.js';
import { revogarCredencial } from '../../aplicacao/revogar-credencial.js';
import type { Emissao } from '../../portas/repositorio-credenciais.js';

const paraContrato = (e: Emissao): EmissaoCredencial => ({
  id: e.id,
  tipo: e.tipo,
  numeroMatricula: e.numeroMatricula,
  situacao: e.situacao,
  emitidaEm: e.emitidaEm.toISOString(),
  expiraEm: e.expiraEm.toISOString(),
  recebidaEm: e.recebidaEm?.toISOString() ?? null,
  revogadaEm: e.revogadaEm?.toISOString() ?? null,
  motivoRevogacao: e.motivoRevogacao,
  ofertaUri: e.situacao === 'ofertada' ? e.ofertaUri : null,
  desatualizada: e.desatualizada,
});

export async function rotasCredenciais(app: FastifyInstance, deps: DepsConsulta, pdf?: DepsPdf): Promise<void> {
  const a = app.withTypeProvider<ZodTypeProvider>();
  if (pdf) {
    a.get(
      '/credenciais/:id/pdf',
      {
        schema: {
          params: z.object({ id: z.string().uuid() }),
          querystring: z.object({ download: z.string().optional() }),
        },
      },
      async (req, reply) => {
        const r = await gerarPdfCertificado(pdf)(req.params.id);
        if (r.tipo === 'inexistente') return reply.code(404).send({ erro: 'Certificado não encontrado.' });
        if (r.tipo === 'recusada') return reply.code(409).send({ erro: r.mensagem });
        if (r.tipo === 'emissor-indisponivel') return reply.code(502).send({ erro: 'Emissor indisponível.' });
        const disposicao =req.query.download === '1' ? 'attachment' : 'inline';
        return reply
          .header('content-type', 'application/pdf')
          .header('content-disposition', `${disposicao}; filename="certificado-${r.numeroMatricula}.pdf"`)
          .send(Buffer.from(r.pdf));
      },
    );
  }
  a.post(
    '/credenciais',
    {
      schema: {
        body: NovaEmissao,
        response: { 201: EmissaoCriada, 404: ErroResposta, 409: ErroResposta, 502: ErroResposta },
      },
    },
    async (req, reply) => {
      const r = await emitirCredencial(deps)(req.body.tipo, req.body.matricula);
      if (r.tipo === 'matricula-inexistente') return reply.code(404).send({ erro: 'Matrícula não encontrada.' });
      if (r.tipo === 'recusada') return reply.code(409).send({ erro: r.mensagem });
      if (r.tipo === 'emissor-indisponivel') return reply.code(502).send({ erro: 'Emissor indisponível.' });
      return reply.code(201).send({ ...paraContrato(r.emissao), revogacao: r.revogacao });
    },
  );
  a.get(
    '/credenciais/:id',
    {
      schema: {
        params: z.object({ id: z.string().uuid() }),
        response: { 200: EmissaoCredencial, 404: ErroResposta },
      },
    },
    async (req, reply) => {
      const e = await obterEmissao(deps, req.params.id);
      return e ? paraContrato(e) : reply.code(404).send({ erro: 'Emissão não encontrada.' });
    },
  );
  a.post(
    '/credenciais/:id/revogacao',
    {
      schema: {
        params: z.object({ id: z.string().uuid() }),
        body: PedidoRevogacao,
        response: { 200: EmissaoCredencial, 400: ErroResposta, 404: ErroResposta, 409: ErroResposta, 502: ErroResposta },
      },
    },
    async (req, reply) => {
      const r = await revogarCredencial(deps)(req.params.id, req.body.motivo);
      if (r.tipo === 'motivo-invalido')
        return reply.code(400).send({ erro: 'Informe o motivo da revogação (até 200 caracteres).' });
      if (r.tipo === 'inexistente') return reply.code(404).send({ erro: 'Emissão não encontrada.' });
      if (r.tipo === 'recusada') return reply.code(409).send({ erro: r.mensagem });
      if (r.tipo === 'emissor-indisponivel') return reply.code(502).send({ erro: 'Emissor indisponível.' });
      return paraContrato(r.emissao);
    },
  );
  a.post(
    '/credenciais/:id/reemissao',
    {
      schema: {
        params: z.object({ id: z.string().uuid() }),
        response: { 201: EmissaoCredencial, 404: ErroResposta, 409: ErroResposta, 502: ErroResposta },
      },
    },
    async (req, reply) => {
      const r = await reemitirCredencial(deps)(req.params.id);
      if (r.tipo === 'inexistente') return reply.code(404).send({ erro: 'Emissão não encontrada.' });
      if (r.tipo === 'recusada') return reply.code(409).send({ erro: r.mensagem });
      if (r.tipo === 'emissor-indisponivel') return reply.code(502).send({ erro: 'Emissor indisponível.' });
      return reply.code(201).send(paraContrato(r.emissao));
    },
  );
  a.get(
    '/alunos/:cpf/credenciais',
    {
      schema: {
        params: z.object({ cpf: z.string().max(20) }),
        response: { 200: ListaEmissoes, 400: ErroResposta, 404: ErroResposta },
      },
    },
    async (req, reply) => {
      const r = await listarEmissoesDoAluno(deps, req.params.cpf);
      if (r.tipo === 'invalido') return reply.code(400).send({ erro: 'CPF inválido.' });
      if (r.tipo === 'inexistente') return reply.code(404).send({ erro: 'Aluno não encontrado.' });
      return { itens: r.emissoes.map(paraContrato) };
    },
  );
}
