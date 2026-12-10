import { COLUNAS_MATRICULA, validarLinhaMatricula } from '../matricula.js';
import { COLUNAS_FREQUENCIA, validarLinhaFrequencia } from '../frequencia.js';
import { COLUNAS_NOTAS, validarLinhaNota } from '../nota.js';
import { COLUNAS_CONCLUINTES, validarLinhaConclusao } from '../conclusao.js';

export const PLANILHAS = {
  matricula: { nome: 'Matrícula', colunas: COLUNAS_MATRICULA, validar: validarLinhaMatricula },
  frequencia: { nome: 'Frequência', colunas: COLUNAS_FREQUENCIA, validar: validarLinhaFrequencia },
  notas: { nome: 'Notas', colunas: COLUNAS_NOTAS, validar: validarLinhaNota },
  concluintes: { nome: 'Concluintes', colunas: COLUNAS_CONCLUINTES, validar: validarLinhaConclusao },
} as const;

export type TipoPlanilha = keyof typeof PLANILHAS;
