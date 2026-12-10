import { escolaPorCodigo, turmaDe } from '../dominio/catalogo.js';
import { cpfValido, normalizarCpf } from '../dominio/cpf.js';
import { anoLetivo, data } from '../dominio/planilha/valores.js';
import type { RepositorioMatriculas } from '../portas/repositorio-matriculas.js';

export interface DepsMatricular {
  repo: RepositorioMatriculas;
  aoMatricular: () => Promise<void>;
  registrarErro: (erro: unknown) => void;
}

export interface NovaMatricula {
  escola: string;
  turma: string;
  anoLetivo: number;
  cpf: string;
  nome: string;
  dataNascimento: string;
}

export interface MatriculaGravada {
  numero: string;
  escola: string;
  turma: string;
  anoLetivo: number;
}

export type ResultadoMatricular =
  | { tipo: 'ok'; matricula: MatriculaGravada }
  | { tipo: 'invalida'; mensagem: string }
  | { tipo: 'conflito'; mensagem: string };

/** O erro do gancho vai para o log e não desfaz a matrícula, como na importação. */
export async function depoisDeMatricular({ aoMatricular, registrarErro }: Pick<DepsMatricular, 'aoMatricular' | 'registrarErro'>) {
  try {
    await aoMatricular();
  } catch (erro) {
    registrarErro(erro);
  }
}

export const matricular =
  (deps: DepsMatricular) =>
  async (n: NovaMatricula): Promise<ResultadoMatricular> => {
    const cpf = normalizarCpf(n.cpf);
    if (!cpfValido(cpf)) return { tipo: 'invalida', mensagem: 'CPF inválido.' };
    const nascimento = data(n.dataNascimento.trim());
    if (!nascimento) return { tipo: 'invalida', mensagem: 'Data de nascimento inválida.' };
    const nome = n.nome.trim();
    if (!nome) return { tipo: 'invalida', mensagem: 'Nome obrigatório.' };
    if (anoLetivo(String(n.anoLetivo)) === null) return { tipo: 'invalida', mensagem: 'Ano letivo inválido.' };
    const escola = escolaPorCodigo(n.escola);
    if (!escola) return { tipo: 'invalida', mensagem: 'Escola fora do catálogo.' };
    const turma = turmaDe(escola.cod, n.turma);
    if (!turma) return { tipo: 'invalida', mensagem: 'A turma não pertence à escola.' };

    const r = await deps.repo.matricularManual({
      cpf,
      nome,
      nascimento,
      escola: escola.cod,
      turma: turma.cod,
      anoLetivo: n.anoLetivo,
    });
    if (r.tipo === 'ativa-no-ano') {
      return { tipo: 'conflito', mensagem: `O aluno já tem matrícula ativa em ${r.ano}. Use a transferência.` };
    }
    if (r.tipo === 'repetida') return { tipo: 'conflito', mensagem: 'O aluno já tem matrícula nesta turma.' };
    await depoisDeMatricular(deps);
    return { tipo: 'ok', matricula: { numero: r.numero, escola: escola.cod, turma: turma.cod, anoLetivo: n.anoLetivo } };
  };
