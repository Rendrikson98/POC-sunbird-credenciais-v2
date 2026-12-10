import { avaliarApresentacao, consultaDcql, MODELO_TRANSFERENCIA, type Avaliacao } from '../dominio/apresentacao.js';
import { escolaPorCodigo, type Turma } from '../dominio/catalogo.js';
import { avaliarTransferencia } from '../dominio/transferencia.js';
import type { EmissorCredenciais } from '../portas/emissor-credenciais.js';
import type { MatriculaParaEmissao, RepositorioCredenciais, Revogacao } from '../portas/repositorio-credenciais.js';
import type { RepositorioMatriculas } from '../portas/repositorio-matriculas.js';
import { VerificadorIndisponivel, type VerificadorApresentacoes } from '../portas/verificador-apresentacoes.js';
import { atualizarRecebimento } from './consultar-credenciais.js';
import { depoisDeMatricular, type MatriculaGravada } from './matricular.js';
import { revogarEscolarDaMatricula } from './revogar-escolar-da-matricula.js';

export interface DepsTransferencia {
  verificador: VerificadorApresentacoes;
  emissorConfiavel: string;
  credenciais: RepositorioCredenciais;
  matriculas: RepositorioMatriculas;
  emissor: EmissorCredenciais;
  agora: () => Date;
  aoMatricular: () => Promise<void>;
  registrarErro: (erro: unknown) => void;
}

export type ResultadoConferencia =
  | {
      tipo: 'ok';
      avaliacao: Avaliacao;
      origem: MatriculaParaEmissao | null;
      turmas: Turma[];
      sugerida: string | null;
      escolaNome: string;
      escolaCod: string;
    }
  | { tipo: 'escola-inexistente' }
  | { tipo: 'pendente' }
  | { tipo: 'expirado' }
  | { tipo: 'verificador-indisponivel' };

export type ResultadoPedidoTransferencia =
  | { tipo: 'ok'; transactionId: string; qr: string }
  | { tipo: 'escola-inexistente' }
  | { tipo: 'verificador-indisponivel' };

export const criarPedidoTransferencia =
  (deps: Pick<DepsTransferencia, 'verificador'>) =>
  async (escola: string): Promise<ResultadoPedidoTransferencia> => {
    if (!escolaPorCodigo(escola)) return { tipo: 'escola-inexistente' };
    try {
      return { tipo: 'ok', ...(await deps.verificador.criarPedido(consultaDcql(MODELO_TRANSFERENCIA))) };
    } catch (erro) {
      if (erro instanceof VerificadorIndisponivel) return { tipo: 'verificador-indisponivel' };
      throw erro;
    }
  };

export const conferirTransferencia =
  (deps: DepsTransferencia) =>
  async (escola: string, transactionId: string): Promise<ResultadoConferencia> => {
    const destino = escolaPorCodigo(escola);
    if (!destino) return { tipo: 'escola-inexistente' };
    let resultado;
    try {
      resultado = await deps.verificador.resultado(transactionId);
    } catch (erro) {
      if (erro instanceof VerificadorIndisponivel) return { tipo: 'verificador-indisponivel' };
      throw erro;
    }
    if (resultado === 'pendente') return { tipo: 'pendente' };
    if (!resultado) return { tipo: 'expirado' };
    if (resultado.recusa) {
      // O verificador já decidiu: sem credencial para as regras, os campos saem vazios e não há origem.
      const campos = MODELO_TRANSFERENCIA.campos.map((c) => ({ rotulo: c.rotulo, valor: null }));
      const avaliacao: Avaliacao = { decisao: 'recusada', motivos: [resultado.recusa], campos };
      return { tipo: 'ok', avaliacao, origem: null, turmas: [], sugerida: null, escolaNome: destino.nome, escolaCod: destino.cod };
    }
    const avaliacao = avaliarApresentacao({
      modelo: MODELO_TRANSFERENCIA,
      resultado,
      emissorConfiavel: deps.emissorConfiavel,
      agora: deps.agora(),
    });
    const sujeito = resultado.credenciais[0]?.credencial['credentialSubject'] as Record<string, unknown> | undefined;
    const numero = sujeito?.['numeroMatricula'];
    const origem = typeof numero === 'string' ? await deps.credenciais.matriculaPorNumero(numero) : null;
    const { turmas, sugerida, ...final } = avaliarTransferencia({ avaliacao, origem, escolaDestino: destino.cod });
    return { tipo: 'ok', avaliacao: final, origem, turmas, sugerida, escolaNome: destino.nome, escolaCod: destino.cod };
  };

export type ResultadoConfirmacao =
  | {
      tipo: 'ok';
      matricula: MatriculaGravada;
      origem: { numero: string };
      revogacao: Revogacao;
    }
  | { tipo: 'recusada'; motivos: string[] }
  | { tipo: 'turma-invalida' }
  | Exclude<ResultadoConferencia, { tipo: 'ok' }>;

export const confirmarTransferencia =
  (deps: DepsTransferencia) =>
  async (escola: string, transactionId: string, turma: string): Promise<ResultadoConfirmacao> => {
    const c = await conferirTransferencia(deps)(escola, transactionId);
    if (c.tipo !== 'ok') return c;
    if (c.avaliacao.decisao !== 'aceita' || !c.origem) return { tipo: 'recusada', motivos: c.avaliacao.motivos };
    const escolhida = c.turmas.find((t) => t.cod === turma.trim().toUpperCase());
    if (!escolhida) return { tipo: 'turma-invalida' };

    const { origem } = c;
    // A carteira pode ter resgatado a oferta sem a api saber: atualiza antes de marcar as ofertas como substituídas.
    const consulta = { repo: deps.credenciais, emissor: deps.emissor, agora: deps.agora };
    await Promise.all(
      (await deps.credenciais.listarPorCpf(origem.cpf))
        .filter((e) => e.matriculaId === origem.id)
        .map((e) => atualizarRecebimento(consulta, e)),
    );
    const r = await deps.matriculas.transferir({
      origemId: origem.id,
      escola: c.escolaCod,
      turma: escolhida.cod,
      anoLetivo: origem.anoLetivo,
    });
    if (r.tipo === 'origem-inativa') return { tipo: 'recusada', motivos: ['A matrícula de origem não está ativa.'] };
    if (r.tipo === 'repetida') return { tipo: 'recusada', motivos: ['O aluno já tem matrícula nesta turma.'] };

    // Banco primeiro: se o Sunbird RC revogasse e o banco falhasse, o aluno não poderia mais apresentar a credencial.
    const revogacao = await revogarEscolarDaMatricula(consulta)(origem, `Transferência para ${c.escolaNome}`);
    await depoisDeMatricular(deps);
    return {
      tipo: 'ok',
      matricula: { numero: r.numero, escola: c.escolaCod, turma: escolhida.cod, anoLetivo: origem.anoLetivo },
      origem: { numero: origem.numero },
      revogacao,
    };
  };
