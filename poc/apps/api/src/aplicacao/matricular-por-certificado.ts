import { MODELO_CERTIFICADO, avaliarApresentacao, consultaDcql, type Avaliacao } from '../dominio/apresentacao.js';
import { escolaPorCodigo, type Turma } from '../dominio/catalogo.js';
import { avaliarMatriculaPorCertificado, type AvaliacaoPorCertificado } from '../dominio/certificado-conclusao.js';
import { normalizarCpf } from '../dominio/cpf.js';
import type { MatriculaParaEmissao } from '../portas/repositorio-credenciais.js';
import { VerificadorIndisponivel } from '../portas/verificador-apresentacoes.js';
import { depoisDeMatricular, type MatriculaGravada } from './matricular.js';
import type { DepsTransferencia } from './transferir.js';

export type DepsMatriculaPorCertificado = DepsTransferencia;

interface Titular {
  cpf: string;
  nome: string;
  nascimento: string;
}

export type ResultadoConferenciaCertificado =
  | {
      tipo: 'ok';
      avaliacao: Omit<AvaliacaoPorCertificado, 'turmas' | 'sugerida' | 'anoLetivo'>;
      origem: MatriculaParaEmissao | null;
      titular: Titular | null;
      anoLetivo: number | null;
      turmas: Turma[];
      sugerida: string | null;
      escolaCod: string;
    }
  | { tipo: 'escola-inexistente' }
  | { tipo: 'pendente' }
  | { tipo: 'expirado' }
  | { tipo: 'verificador-indisponivel' };

export type ResultadoPedidoCertificado =
  | { tipo: 'ok'; transactionId: string; qr: string }
  | { tipo: 'escola-inexistente' }
  | { tipo: 'verificador-indisponivel' };

export const criarPedidoCertificado =
  (deps: Pick<DepsMatriculaPorCertificado, 'verificador'>) =>
  async (escola: string): Promise<ResultadoPedidoCertificado> => {
    if (!escolaPorCodigo(escola)) return { tipo: 'escola-inexistente' };
    try {
      return { tipo: 'ok', ...(await deps.verificador.criarPedido(consultaDcql(MODELO_CERTIFICADO))) };
    } catch (erro) {
      if (erro instanceof VerificadorIndisponivel) return { tipo: 'verificador-indisponivel' };
      throw erro;
    }
  };

export const conferirPorCertificado =
  (deps: DepsMatriculaPorCertificado) =>
  async (escola: string, transactionId: string): Promise<ResultadoConferenciaCertificado> => {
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
      const campos = MODELO_CERTIFICADO.campos.map((c) => ({ rotulo: c.rotulo, valor: null }));
      const recusada: Avaliacao = { decisao: 'recusada', motivos: [resultado.recusa], campos };
      return { tipo: 'ok', avaliacao: recusada, origem: null, titular: null, anoLetivo: null, turmas: [], sugerida: null, escolaCod: destino.cod };
    }
    const avaliacao = avaliarApresentacao({
      modelo: MODELO_CERTIFICADO,
      resultado,
      emissorConfiavel: deps.emissorConfiavel,
      agora: deps.agora(),
    });
    const sujeito = resultado.credenciais[0]?.credencial['credentialSubject'] as Record<string, unknown> | undefined;
    const texto = (campo: string) => (typeof sujeito?.[campo] === 'string' ? (sujeito[campo] as string) : null);
    const numero = texto('numeroMatricula');
    const origem = numero ? await deps.credenciais.matriculaPorNumero(numero) : null;
    const cpf = texto('cpf') && normalizarCpf(texto('cpf')!);
    const nome = texto('nomeCompleto');
    const nascimento = texto('dataNascimento');
    const titular = cpf && nome && nascimento ? { cpf, nome, nascimento } : null;
    const ativaNoAno = origem && cpf ? await deps.matriculas.ativaNoAno(cpf, origem.anoLetivo + 1) : false;
    const { turmas, sugerida, anoLetivo, ...final } = avaliarMatriculaPorCertificado({
      avaliacao,
      origem,
      escolaDestino: destino.cod,
      ativaNoAno,
    });
    return { tipo: 'ok', avaliacao: final, origem, titular, anoLetivo, turmas, sugerida, escolaCod: destino.cod };
  };

export type ResultadoConfirmacaoCertificado =
  | { tipo: 'ok'; matricula: MatriculaGravada }
  | { tipo: 'recusada'; motivos: string[] }
  | { tipo: 'turma-invalida' }
  | Exclude<ResultadoConferenciaCertificado, { tipo: 'ok' }>;

/** Confere de novo pelo verificador e grava a matrícula ativa na série seguinte; o certificado e a matrícula de origem não mudam. */
export const confirmarPorCertificado =
  (deps: DepsMatriculaPorCertificado) =>
  async (escola: string, transactionId: string, turma: string): Promise<ResultadoConfirmacaoCertificado> => {
    const c = await conferirPorCertificado(deps)(escola, transactionId);
    if (c.tipo !== 'ok') return c;
    if (c.avaliacao.decisao !== 'aceita' || !c.titular || c.anoLetivo === null) {
      return { tipo: 'recusada', motivos: c.avaliacao.motivos };
    }
    const escolhida = c.turmas.find((t) => t.cod === turma.trim().toUpperCase());
    if (!escolhida) return { tipo: 'turma-invalida' };

    const r = await deps.matriculas.matricularManual({
      cpf: c.titular.cpf,
      nome: c.titular.nome,
      nascimento: c.titular.nascimento,
      escola: c.escolaCod,
      turma: escolhida.cod,
      anoLetivo: c.anoLetivo,
    });
    if (r.tipo === 'ativa-no-ano') return { tipo: 'recusada', motivos: [`O aluno já tem matrícula ativa em ${r.ano}.`] };
    if (r.tipo === 'repetida') return { tipo: 'recusada', motivos: ['O aluno já tem matrícula nesta turma.'] };
    await depoisDeMatricular(deps);
    return {
      tipo: 'ok',
      matricula: { numero: r.numero, escola: c.escolaCod, turma: escolhida.cod, anoLetivo: c.anoLetivo },
    };
  };
