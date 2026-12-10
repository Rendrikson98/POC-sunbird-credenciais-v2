import { validarBase, type ResultadoLinha } from './planilha/linha-base.js';
import { arredondar1, numero } from './planilha/valores.js';

export const COLUNAS_FREQUENCIA = ['cpf', 'escola', 'turma', 'ano_letivo', 'aulas_dadas', 'faltas', 'percentual'] as const;

export interface FrequenciaValida {
  cpf: string;
  escola: string;
  turma: string;
  anoLetivo: number;
  aulas: number;
  faltas: number;
  percentual: number;
}

export function validarLinhaFrequencia(v: Record<string, string>): ResultadoLinha<FrequenciaValida> {
  const base = validarBase(v, COLUNAS_FREQUENCIA);
  if (!base.ok) return base;
  const { cpf, escola, turma, anoLetivo } = base.dados;
  const aulasBruto = v.aulas_dadas ?? '';
  const faltasBruto = v.faltas ?? '';
  const percBruto = v.percentual ?? '';

  const aulas = numero(aulasBruto);
  if (aulas === null || !Number.isInteger(aulas) || aulas <= 0) {
    return { ok: false, motivo: `Aulas dadas inválidas: "${aulasBruto}" (use um inteiro maior que zero).` };
  }
  const faltas = numero(faltasBruto);
  if (faltas === null || !Number.isInteger(faltas) || faltas < 0 || faltas > aulas) {
    return { ok: false, motivo: `Faltas inválidas: "${faltasBruto}" (use um inteiro de 0 até ${aulas}, o total de aulas dadas).` };
  }
  const perc = numero(percBruto);
  if (perc === null || perc < 0 || perc > 100) {
    return { ok: false, motivo: `Percentual inválido: "${percBruto}" (use um número de 0 a 100).` };
  }
  const esperado = arredondar1(((aulas - faltas) / aulas) * 100);
  if (Math.abs(perc - esperado) > 0.1 + 1e-9) {
    return {
      ok: false,
      motivo: `Percentual "${percBruto}" não confere com ${aulas} aulas e ${faltas} faltas (esperado ${String(esperado).replace('.', ',')}).`,
    };
  }
  return { ok: true, dados: { cpf, escola, turma, anoLetivo, aulas, faltas, percentual: arredondar1(perc) } };
}
