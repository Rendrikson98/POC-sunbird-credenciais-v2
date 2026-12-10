import {
  ApresentacaoEnviada,
  Catalogo,
  CredencialCarteira,
  ListaCarteira,
  ResgateCarteira,
  ConferenciaCertificado,
  ConferenciaTransferencia,
  type ConfirmacaoCertificado,
  EmissaoCriada,
  type PedidoConferenciaCertificado,
  type TipoCredencial,
  type ConfirmacaoTransferencia,
  MatriculaCriada,
  ModeloPedido,
  type NovaMatriculaManual,
  type PedidoConferenciaTransferencia,
  TransferenciaConfirmada,
  ChaveEmissao,
  DetalheAluno,
  DetalheLote,
  Desatualizadas,
  Elegiveis,
  ListaChaves,
  ListaLotesEmissao,
  ListaModelos,
  LoteEmissao,
  EmissaoCredencial,
  ErroResposta,
  type FiltroAlunos,
  ListaEmissoes,
  ListaLotes,
  PaginaAlunos,
  ApresentacaoPendente,
  PedidoCriado,
  ResultadoApresentacao,
  ResumoLote,
  ResumoZerar,
  ResultadoValidacao,
  SaudeResposta,
  type TipoPlanilha,
} from '@poc/contratos';
import { z, type ZodType } from 'zod';

export class ApiForaDoAr extends Error {
  constructor(causa?: unknown) {
    super('api fora do ar', { cause: causa });
    this.name = 'ApiForaDoAr';
  }
}

export class RespostaInvalida extends Error {
  constructor(causa?: unknown) {
    super('resposta da api fora do contrato', { cause: causa });
    this.name = 'RespostaInvalida';
  }
}

/** 404 sem corpo de erro da api: a rota não existe (por exemplo, carteira de teste desligada). */
export class RotaInexistente extends RespostaInvalida {}

export class ErroDaApi extends Error {
  constructor(
    mensagem: string,
    readonly colunasFaltando?: string[],
  ) {
    super(mensagem);
    this.name = 'ErroDaApi';
  }
}

async function requisitar<T>(caminho: string, init: RequestInit | undefined, esquema: ZodType<T>): Promise<T> {
  let resposta: Response;
  try {
    resposta = await fetch(`/api${caminho}`, init);
  } catch (erro) {
    throw new ApiForaDoAr(erro);
  }
  try {
    const corpo: unknown = await resposta.json().catch((e: unknown) => {
      // 5xx sem corpo de erro da api (proxy, queda) = api fora do ar
      if (resposta.status >= 500) throw new ApiForaDoAr(e);
      throw e;
    });
    if (resposta.status >= 500 && !ErroResposta.safeParse(corpo).success) throw new ApiForaDoAr(resposta.status);
    if (resposta.status === 404 && !ErroResposta.safeParse(corpo).success) throw new RotaInexistente(404);
    if (resposta.ok) return esquema.parse(corpo);
    const { erro, colunasFaltando } = ErroResposta.parse(corpo);
    throw new ErroDaApi(erro, colunasFaltando);
  } catch (erro) {
    if (erro instanceof ErroDaApi || erro instanceof ApiForaDoAr || erro instanceof RespostaInvalida) throw erro;
    throw new RespostaInvalida(erro);
  }
}

// sem corpo, sem content-type: o Fastify recusa JSON vazio
const post = (corpo?: unknown): RequestInit =>
  corpo === undefined
    ? { method: 'POST' }
    : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo) };

export const obterSaude = () => requisitar('/saude', undefined, SaudeResposta);
export const obterCatalogo = () => requisitar('/catalogo', undefined, Catalogo);
export const listarLotes = () => requisitar('/planilhas', undefined, ListaLotes);
export const zerarDados = () => requisitar('/dados/zerar', post(), ResumoZerar);
export function listarAlunos(filtro: Partial<Record<keyof FiltroAlunos, string | number>>) {
  const params = new URLSearchParams();
  for (const [campo, valor] of Object.entries(filtro)) if (valor !== undefined && valor !== '') params.set(campo, String(valor));
  const qs = params.toString();
  return requisitar(`/alunos${qs ? `?${qs}` : ''}`, undefined, PaginaAlunos);
}
export const obterAluno = (cpf: string) => requisitar(`/alunos/${encodeURIComponent(cpf)}`, undefined, DetalheAluno);
export async function enviarPlanilha(arquivo: File, tipo: TipoPlanilha): Promise<ResumoLote> {
  const conteudo = await arquivo.text();
  return requisitar('/planilhas', post({ tipo, arquivo: arquivo.name, conteudo }), ResumoLote);
}
export const emitirCredencial = (matricula: string, tipo: TipoCredencial = 'escolar') =>
  requisitar('/credenciais', post({ tipo, matricula }), EmissaoCriada);
export const obterEmissao = (id: string) => requisitar(`/credenciais/${encodeURIComponent(id)}`, undefined, EmissaoCredencial);
export const listarCredenciaisDoAluno = (cpf: string) =>
  requisitar(`/alunos/${encodeURIComponent(cpf)}/credenciais`, undefined, ListaEmissoes);
export const revogarCredencial = (id: string, motivo: string) =>
  requisitar(`/credenciais/${encodeURIComponent(id)}/revogacao`, post({ motivo }), EmissaoCredencial);

export const contarElegiveis = (tipo: TipoCredencial = 'escolar') =>
  requisitar(`/emissoes/elegiveis?tipo=${tipo}`, undefined, Elegiveis);
export const criarLote = ({ tipo = 'escolar', reemissao }: { tipo?: TipoCredencial; reemissao?: boolean } = {}) =>
  requisitar('/lotes-emissao', post({ tipo, ...(reemissao && { reemissao }) }), LoteEmissao);
export const contarDesatualizadas = () => requisitar('/emissoes/desatualizadas?tipo=escolar', undefined, Desatualizadas);
export const reemitirCredencial = (id: string) =>
  requisitar(`/credenciais/${encodeURIComponent(id)}/reemissao`, post(), EmissaoCredencial);
export const listarLotesEmissao = () => requisitar('/lotes-emissao', undefined, ListaLotesEmissao);
export const obterLote = (id: string) => requisitar(`/lotes-emissao/${encodeURIComponent(id)}`, undefined, DetalheLote);
export const reprocessarLote = (id: string) =>
  requisitar(`/lotes-emissao/${encodeURIComponent(id)}/reprocessamento`, post(), LoteEmissao);
export const listarChaves = () => requisitar('/chaves-emissao', undefined, ListaChaves);
export const definirChave = (ligada: boolean) =>
  requisitar(
    '/chaves-emissao/escolar',
    { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ligada }) },
    ChaveEmissao,
  );

export const listarModelos = () => requisitar('/servicos/modelos', undefined, ListaModelos);
export const criarPedido = (modelo: string) => requisitar('/servicos/pedidos', post({ modelo }), PedidoCriado);
// 202 `{ estado: 'pendente' }` enquanto a carteira não respondeu
export const concluirApresentacao = (modelo: string, transactionId: string) =>
  requisitar('/servicos/apresentacoes', post({ modelo, transactionId }), z.union([ResultadoApresentacao, ApresentacaoPendente]));

export const matricularManual = (corpo: NovaMatriculaManual) => requisitar('/escola/matriculas', post(corpo), MatriculaCriada);
export const modeloTransferencia = () => requisitar('/escola/transferencias/modelo', undefined, ModeloPedido);
export const criarPedidoTransferencia = (escola: string) => requisitar('/escola/transferencias/pedido', post({ escola }), PedidoCriado);
// 202 `{ estado: 'pendente' }` enquanto a carteira não respondeu
export const conferirTransferencia = (corpo: PedidoConferenciaTransferencia) =>
  requisitar('/escola/transferencias/conferencia', post(corpo), z.union([ConferenciaTransferencia, ApresentacaoPendente]));
export const confirmarTransferencia = (corpo: ConfirmacaoTransferencia) =>
  requisitar('/escola/transferencias', post(corpo), TransferenciaConfirmada);

export const modeloCertificado = () => requisitar('/escola/certificados/modelo', undefined, ModeloPedido);
export const criarPedidoCertificado = (escola: string) => requisitar('/escola/certificados/pedido', post({ escola }), PedidoCriado);
// 202 `{ estado: 'pendente' }` enquanto a carteira não respondeu
export const conferirPorCertificado = (corpo: PedidoConferenciaCertificado) =>
  requisitar('/escola/certificados/conferencia', post(corpo), z.union([ConferenciaCertificado, ApresentacaoPendente]));
export const confirmarPorCertificado = (corpo: ConfirmacaoCertificado) =>
  requisitar('/escola/certificados', post(corpo), MatriculaCriada);

export const listarCarteira = () => requisitar('/carteira-teste/credenciais', undefined, ListaCarteira);
export const obterCredencialCarteira = (id: string) =>
  requisitar(`/carteira-teste/credenciais/${encodeURIComponent(id)}`, undefined, CredencialCarteira);
export const resgatarNaCarteira = (oferta: string) => requisitar('/carteira-teste/resgates', post({ oferta }), ResgateCarteira);
export const apresentarDaCarteira = (pedido: string, credencial?: string) =>
  requisitar('/carteira-teste/apresentacoes', post({ pedido, ...(credencial && { credencial }) }), ApresentacaoEnviada);

export const validarPorId = (id: string) => requisitar(`/validacao/${encodeURIComponent(id)}`, undefined, ResultadoValidacao);
export const validarArquivo = (credencial: Record<string, unknown>) =>
  requisitar('/validacao/arquivo', post({ credencial }), ResultadoValidacao);
export const urlPdf = (id: string, baixar = false) => `/api/credenciais/${encodeURIComponent(id)}/pdf${baixar ? '?download=1' : ''}`;
