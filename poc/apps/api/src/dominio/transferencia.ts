import type { Avaliacao } from './apresentacao.js';
import { catalogo, contextoDaTurma, turmaDe, type Turma } from './catalogo.js';
import type { Situacao } from './matricula.js';

export interface OrigemTransferencia {
  escola: string;
  turma: string;
  situacao: Situacao;
}

export interface TurmasParaTransferencia {
  turmas: Turma[];
  sugerida: string | null;
  motivo: string | null;
}

/** Turmas do destino com a mesma etapa e série da origem; a sugerida é a do mesmo turno ou, sem ela, a primeira. */
export function turmasParaTransferencia(
  origem: { escola: string; turma: string },
  escolaDestino: string,
): TurmasParaTransferencia {
  const t = turmaDe(origem.escola, origem.turma);
  const ctx = contextoDaTurma(origem.escola, origem.turma);
  if (!t || !ctx) return { turmas: [], sugerida: null, motivo: 'Turma de origem fora do catálogo.' };
  const turmas = catalogo().turmas.filter(
    (x) => x.escola === escolaDestino && x.etapa === t.etapa && x.serie === t.serie,
  );
  if (turmas.length === 0) {
    return { turmas, sugerida: null, motivo: `A escola não oferece ${ctx.serie} do ${ctx.etapa}.` };
  }
  return { turmas, sugerida: (turmas.find((x) => x.turno === t.turno) ?? turmas[0]!).cod, motivo: null };
}

export function avaliarTransferencia(p: {
  avaliacao: Avaliacao;
  origem: OrigemTransferencia | null;
  escolaDestino: string;
}): Avaliacao & { turmas: Turma[]; sugerida: string | null } {
  const { avaliacao, origem, escolaDestino } = p;
  const motivos = [...avaliacao.motivos];
  let achadas: TurmasParaTransferencia = { turmas: [], sugerida: null, motivo: null };
  if (!origem) motivos.push('Matrícula de origem não encontrada.');
  else {
    if (origem.situacao !== 'ativa') motivos.push('A matrícula de origem não está ativa.');
    if (origem.escola === escolaDestino) motivos.push('O aluno já está matriculado nesta escola.');
    achadas = turmasParaTransferencia(origem, escolaDestino);
    if (achadas.motivo) motivos.push(achadas.motivo);
  }
  return {
    decisao: motivos.length === 0 ? 'aceita' : 'recusada',
    motivos,
    campos: avaliacao.campos,
    turmas: achadas.turmas,
    sugerida: achadas.sugerida,
  };
}
