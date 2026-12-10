import type { TipoPlanilha } from '@poc/contratos';

// a web não importa o domínio da api: as colunas são repetidas aqui só para exibição
export const TIPOS_PLANILHA: Record<TipoPlanilha, { rotulo: string; colunas: string[] }> = {
  matricula: {
    rotulo: 'Matrícula',
    colunas: ['cpf', 'nome', 'data_nascimento', 'escola', 'turma', 'ano_letivo', 'situacao'],
  },
  frequencia: {
    rotulo: 'Frequência',
    colunas: ['cpf', 'escola', 'turma', 'ano_letivo', 'aulas_dadas', 'faltas', 'percentual'],
  },
  notas: {
    rotulo: 'Notas',
    colunas: ['cpf', 'escola', 'turma', 'ano_letivo', 'disciplina', 'nota'],
  },
  concluintes: {
    rotulo: 'Concluintes',
    colunas: ['cpf', 'escola', 'turma', 'ano_letivo', 'data_conclusao'],
  },
};
