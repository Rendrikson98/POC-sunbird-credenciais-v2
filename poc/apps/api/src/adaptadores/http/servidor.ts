import type { ErroResposta, TipoPlanilha } from '@poc/contratos';
import Fastify, { type FastifyError } from 'fastify';
import { serializerCompiler, validatorCompiler } from 'fastify-type-provider-zod';
import type { DepsApresentacao } from '../../aplicacao/concluir-apresentacao.js';
import type { DepsConsulta } from '../../aplicacao/consultar-credenciais.js';
import { aoImportarMatriculas } from '../../aplicacao/emissao-automatica.js';
import type { DepsValidacao } from '../../aplicacao/validar-certificado.js';
import type { DepsLotes } from '../../aplicacao/lotes-emissao.js';
import { marcarDesatualizadas } from '../../aplicacao/reemitir-credencial.js';
import type { CarteiraTeste } from '../../portas/carteira-teste.js';
import type { GeradorPdf } from '../../portas/gerador-pdf.js';
import type { ConsultaAlunos } from '../../portas/consulta-alunos.js';
import type { RepositorioMatriculas } from '../../portas/repositorio-matriculas.js';
import type { SondaSaude } from '../../portas/sonda-saude.js';
import { rotasAlunos } from './rotas-alunos.js';
import { rotasCarteiraTeste } from './rotas-carteira-teste.js';
import { rotasCredenciais } from './rotas-credenciais.js';
import { rotasCatalogo } from './rotas-catalogo.js';
import { rotasDados } from './rotas-dados.js';
import { rotasEscola } from './rotas-escola.js';
import { rotasLotesEmissao } from './rotas-lotes-emissao.js';
import { rotasPlanilhas } from './rotas-planilhas.js';
import { rotasValidacao } from './rotas-validacao.js';
import { rotasSaude } from './rotas-saude.js';
import { rotasServicos } from './rotas-servicos.js';

const LIMITE_CORPO_BYTES = 2 * 1024 * 1024; // cerca de 25 000 linhas de planilha

export function criarServidor({
  sondas,
  repositorioMatriculas,
  consultaAlunos,
  credenciais,
  lotes,
  apresentacoes,
  certificados,
  carteiraTeste,
}: {
  sondas: SondaSaude[];
  repositorioMatriculas: RepositorioMatriculas;
  consultaAlunos: ConsultaAlunos;
  credenciais?: Omit<DepsConsulta, 'consulta'>; // ausente nos testes de rotas que não a usam
  lotes?: DepsLotes; // idem
  apresentacoes?: DepsApresentacao; // idem
  /** PDF e validação pública do certificado; exige `credenciais`. */
  certificados?: Pick<DepsValidacao, 'verificador' | 'emissorConfiavel'> & { gerador: GeradorPdf };
  /** Só com CARTEIRA_TESTE=1. */
  carteiraTeste?: CarteiraTeste;
}) {
  // logger só em erro: o 500 esconde o detalhe do cliente, então ele precisa ir para o console
  const app = Fastify({ bodyLimit: LIMITE_CORPO_BYTES, logger: { level: 'error' } });
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  app.setErrorHandler((erro: FastifyError, req, reply) => {
    let status = 500;
    let corpo: ErroResposta = { erro: 'erro interno' };
    if (erro.validation) {
      status = 400;
      corpo = { erro: `Requisição inválida: ${erro.message}` };
    } else if (erro.code === 'FST_ERR_CTP_BODY_TOO_LARGE') {
      status = 413;
      corpo = { erro: 'arquivo grande demais' };
    } else if (erro.statusCode && erro.statusCode >= 400 && erro.statusCode < 500) {
      // erro do cliente detectado pelo Fastify (JSON vazio ou malformado, content-type errado)
      status = erro.statusCode;
      corpo = { erro: `Requisição inválida: ${erro.message}` };
    } else {
      req.log.error(erro);
    }
    return reply.code(status).send(corpo);
  });
  app.register(async (a) => rotasSaude(a, sondas));
  app.register(rotasCatalogo);
  const aoImportar = async (tipo: TipoPlanilha) => {
    if (tipo === 'matricula' && lotes) await aoImportarMatriculas(lotes)();
    if ((tipo === 'frequencia' || tipo === 'notas') && credenciais) {
      await marcarDesatualizadas({ ...credenciais, consulta: consultaAlunos })();
    }
  };
  app.register(async (a) => rotasPlanilhas(a, repositorioMatriculas, aoImportar));
  app.register(async (a) => rotasDados(a, repositorioMatriculas));
  app.register(async (a) => rotasAlunos(a, consultaAlunos));
  if (credenciais) {
    const pdf = certificados && { ...credenciais, gerador: certificados.gerador };
    app.register(async (a) => rotasCredenciais(a, { ...credenciais, consulta: consultaAlunos }, pdf));
    if (certificados) app.register(async (a) => rotasValidacao(a, { ...credenciais, ...certificados }));
  }
  if (lotes) app.register(async (a) => rotasLotesEmissao(a, lotes));
  if (carteiraTeste) app.register(async (a) => rotasCarteiraTeste(a, carteiraTeste));
  if (apresentacoes) app.register(async (a) => rotasServicos(a, apresentacoes));
  if (apresentacoes && credenciais && lotes) {
    app.register(async (a) =>
      rotasEscola(a, {
        ...apresentacoes,
        credenciais: credenciais.repo,
        matriculas: repositorioMatriculas,
        emissor: credenciais.emissor,
        aoMatricular: aoImportarMatriculas(lotes),
        registrarErro: (erro) => app.log.error(erro),
      }),
    );
  }
  return app;
}
