import type { Situacao } from '../dominio/matricula.js';
import type { SituacaoEmissao } from './repositorio-credenciais.js';

export type { Situacao };

/** Leitura dos alunos; a escrita fica em RepositorioMatriculas. Códigos de escola/turma, sem nomes. */
export interface FiltroAlunos {
  pagina: number; // a partir de 1
  tamanho: number;
  /** Só dígitos: o CPF contém estes dígitos. */
  cpfContem?: string;
  /** Já sem acento e em minúsculas: o nome contém o texto. */
  nomeContem?: string;
  /** Vale para a matrícula atual. */
  escola?: string;
  /** Vale para a matrícula atual. */
  situacao?: Situacao;
}

export interface MatriculaResumo {
  numero: string;
  escola: string;
  turma: string;
  anoLetivo: number;
  situacao: Situacao;
}

export interface AlunoResumo {
  cpf: string;
  nome: string;
  dataNascimento: string; // yyyy-mm-dd
  matriculaAtual: MatriculaResumo | null;
  credencialEscolar: SituacaoEmissao | null;
  credencialEscolarDesatualizada: boolean;
}

export interface HistoricoMatricula extends MatriculaResumo {
  frequencias: { anoLetivo: number; aulasDadas: number; faltas: number; percentual: number }[];
  notas: { anoLetivo: number; disciplina: string; nota: number }[];
  conclusao: { anoLetivo: number; dataConclusao: string } | null;
}

export interface AlunoDetalhado {
  cpf: string;
  nome: string;
  dataNascimento: string;
  matriculas: HistoricoMatricula[];
}

export interface ConsultaAlunos {
  /** Ordem de nome, depois CPF. total = alunos que atendem ao filtro, mesmo com a página vazia. */
  listar(f: FiltroAlunos): Promise<{ itens: AlunoResumo[]; total: number }>;
  /** cpf com 11 dígitos. Matrículas da mais recente para a mais antiga. */
  detalhar(cpf: string): Promise<AlunoDetalhado | null>;
}
