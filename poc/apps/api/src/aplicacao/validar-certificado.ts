import type { ResultadoValidacao } from '@poc/contratos';
import { situacaoAtual } from '../dominio/credencial-escolar.js';
import {
  dadosPublicos,
  situacaoPorChecks,
  situacaoPorVerificacao,
  TIPO_CERTIFICADO,
  type SituacaoPorVerificacao,
} from '../dominio/validacao.js';
import type { Emissao } from '../portas/repositorio-credenciais.js';
import { VerificadorIndisponivel } from '../portas/verificador-apresentacoes.js';
import type { VerificadorCredenciais } from '../portas/verificador-credenciais.js';
import { atualizarRecebimento, type DepsConsulta } from './consultar-credenciais.js';

export interface DepsValidacao extends Pick<DepsConsulta, 'repo' | 'emissor' | 'agora'> {
  verificador: VerificadorCredenciais;
  emissorConfiavel: string;
}

export type ResultadoValidacaoArquivo = { tipo: 'ok'; resultado: ResultadoValidacao } | { tipo: 'verificador-indisponivel' };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Confere pelo credentials-service; sem resposta ou sem a credencial é `indeterminado` (falha fechada). */
async function conferirPorId(verificador: VerificadorCredenciais, credentialId: string): Promise<SituacaoPorVerificacao> {
  try {
    const r = await verificador.verificarPorId(credentialId);
    return r ? situacaoPorChecks(r) : 'indeterminado';
  } catch (erro) {
    if (erro instanceof VerificadorIndisponivel) return 'indeterminado';
    throw erro;
  }
}

/** Pelo registro da api e pelo `verify` do Sunbird RC (assinatura e situação); o id é o uuid da emissão ou o `credentialId`. */
export const validarPorId =
  (deps: DepsValidacao) =>
  async (id: string): Promise<ResultadoValidacao> => {
    const lida = await (UUID.test(id) ? deps.repo.obter(id) : deps.repo.obterPorCredentialId(id));
    if (!lida || lida.tipo !== 'certificado') return { situacao: 'nao_encontrado' };
    const e = await atualizarRecebimento(deps, lida);
    const situacao = situacaoAtual(e, deps.agora());
    // `ofertada`: sem credencial no Sunbird ainda, nada a conferir (coerente com o 409 do PDF).
    if (situacao !== 'recebida' && situacao !== 'revogada') return { situacao: 'nao_encontrado' };
    let decisao: SituacaoPorVerificacao = 'revogado';
    if (situacao === 'recebida') {
      decisao = e.credentialId === null ? 'indeterminado' : await conferirPorId(deps.verificador, e.credentialId);
    }
    if (decisao === 'nao_reconhecido') return { situacao: decisao };
    return {
      situacao: decisao,
      tipo: TIPO_CERTIFICADO,
      emissor: deps.emissorConfiavel,
      emitidoEm: e.emitidaEm.toISOString(),
      ...(decisao === 'revogado' && e.revogadaEm ? { revogadaEm: e.revogadaEm.toISOString() } : {}),
      dados: dadosPublicos(e.dados),
    };
  };

const PIOR: SituacaoPorVerificacao[] = ['nao_reconhecido', 'revogado', 'indeterminado', 'valido'];

/** Pelo `POST /credentials/verify`, emissor e tipo; se o id for de uma emissão nossa, confirma também por id (a revogação falha aberta, S32). */
export const validarArquivo =
  (deps: Pick<DepsValidacao, 'verificador' | 'emissorConfiavel' | 'repo'>) =>
  async (credencial: Record<string, unknown>): Promise<ResultadoValidacaoArquivo> => {
    let situacao: SituacaoPorVerificacao;
    let nossa: Emissao | null = null;
    try {
      const resultado = await deps.verificador.verificar(credencial);
      situacao = situacaoPorVerificacao({ resultado, credencial, emissorConfiavel: deps.emissorConfiavel });
      const id = credencial['id'];
      if (situacao !== 'nao_reconhecido' && typeof id === 'string') {
        nossa = await deps.repo.obterPorCredentialId(id);
        if (nossa) {
          const porId = await conferirPorId(deps.verificador, id);
          situacao = PIOR.find((s) => s === situacao || s === porId)!;
        }
      }
    } catch (erro) {
      if (erro instanceof VerificadorIndisponivel) return { tipo: 'verificador-indisponivel' };
      throw erro;
    }
    if (situacao === 'nao_reconhecido') return { tipo: 'ok', resultado: { situacao } };
    const emitidoEm = credencial['validFrom'] ?? credencial['issuanceDate'];
    return {
      tipo: 'ok',
      resultado: {
        situacao,
        tipo: TIPO_CERTIFICADO,
        emissor: deps.emissorConfiavel,
        ...(typeof emitidoEm === 'string' ? { emitidoEm } : {}),
        ...(situacao === 'revogado' && nossa?.revogadaEm ? { revogadaEm: nossa.revogadaEm.toISOString() } : {}),
        dados: dadosPublicos(credencial['credentialSubject']),
      },
    };
  };
