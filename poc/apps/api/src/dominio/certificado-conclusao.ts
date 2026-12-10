import type { Avaliacao } from './apresentacao.js';
import { catalogo, contextoDaTurma, serieSeguinte, turmaDe, type Turma } from './catalogo.js';
import { montarHistorico, type AlunoParaCredencial, type EntradaHistorico } from './credencial-escolar.js';
import type { Situacao } from './matricula.js';

export interface DadosCertificadoConclusao {
  idEmissao: string;
  numeroMatricula: string;
  nomeCompleto: string;
  cpf: string;
  dataNascimento: string;
  escola: string;
  municipio: string;
  estado: string;
  etapa: string;
  serie: string;
  turma: string;
  turno: string;
  anoLetivo: number;
  dataConclusao: string;
  historico: EntradaHistorico[];
}

/** Sem validade: o certificado registra o que foi concluído. */
export function montarCertificadoConclusao(p: {
  aluno: AlunoParaCredencial;
  numeroMatricula: string;
  dataConclusao: string;
  idEmissao: string;
}): DadosCertificadoConclusao {
  const { aluno, numeroMatricula, dataConclusao, idEmissao } = p;
  const atual = aluno.matriculas.find((m) => m.numero === numeroMatricula);
  if (!atual) throw new Error(`Matrícula ${numeroMatricula} não pertence ao aluno.`);
  const ctx = contextoDaTurma(atual.escola, atual.turma);
  return {
    idEmissao,
    numeroMatricula,
    nomeCompleto: aluno.nome,
    cpf: aluno.cpf,
    dataNascimento: aluno.dataNascimento,
    escola: ctx?.escola ?? atual.escola,
    municipio: ctx?.municipio ?? '',
    estado: ctx?.estado ?? '',
    etapa: ctx?.etapa ?? '',
    serie: ctx?.serie ?? '',
    turma: ctx?.turma ?? atual.turma,
    turno: ctx?.turno ?? '',
    anoLetivo: atual.anoLetivo,
    dataConclusao,
    historico: montarHistorico(aluno),
  };
}

export function podeEmitirCertificado(situacao: Situacao, dataConclusao: string | null, temVigente: boolean): string | null {
  if (situacao !== 'concluida' || !dataConclusao) return 'Só matrícula concluída recebe o Certificado de Conclusão.';
  if (temVigente) return 'A matrícula já tem um Certificado de Conclusão vigente.';
  return null;
}

export interface OrigemCertificado {
  escola: string;
  turma: string;
  anoLetivo: number;
  situacao: Situacao;
}

export type AvaliacaoPorCertificado = Avaliacao & {
  turmas: Turma[];
  sugerida: string | null;
  /** Ano da nova matrícula: o da origem + 1. */
  anoLetivo: number | null;
};

/** Soma aos motivos da apresentação os da matrícula na série seguinte; a sugerida é a do mesmo turno ou, sem ela, a primeira. */
export function avaliarMatriculaPorCertificado(p: {
  avaliacao: Avaliacao;
  origem: OrigemCertificado | null;
  escolaDestino: string;
  /** O aluno já tem matrícula ativa no ano seguinte ao do certificado. */
  ativaNoAno: boolean;
}): AvaliacaoPorCertificado {
  const { avaliacao, origem, escolaDestino, ativaNoAno } = p;
  const motivos = [...avaliacao.motivos];
  let turmas: Turma[] = [];
  let sugerida: string | null = null;
  if (!origem) motivos.push('Matrícula do certificado não encontrada.');
  else {
    if (origem.situacao !== 'concluida') motivos.push('A matrícula do certificado não está concluída.');
    const t = turmaDe(origem.escola, origem.turma);
    const ctx = contextoDaTurma(origem.escola, origem.turma);
    if (!t || !ctx) motivos.push('Turma de origem fora do catálogo.');
    else {
      const seguinte = serieSeguinte(t.etapa, t.serie);
      if (!seguinte) motivos.push(`Não há série seguinte à ${ctx.serie} do ${ctx.etapa}.`);
      else {
        turmas = catalogo().turmas.filter(
          (x) => x.escola === escolaDestino && x.etapa === seguinte.etapa && x.serie === seguinte.serie,
        );
        if (turmas.length === 0) {
          const etapa = catalogo().etapas.find((e) => e.cod === seguinte.etapa)!;
          const serie = etapa.series.find((x) => x.numero === seguinte.serie)!;
          motivos.push(`A escola não oferece ${serie.nome} do ${etapa.nome}.`);
        } else sugerida = (turmas.find((x) => x.turno === t.turno) ?? turmas[0]!).cod;
      }
    }
    if (ativaNoAno) motivos.push(`O aluno já tem matrícula ativa em ${origem.anoLetivo + 1}.`);
  }
  return {
    decisao: motivos.length === 0 ? 'aceita' : 'recusada',
    motivos,
    campos: avaliacao.campos,
    turmas,
    sugerida,
    anoLetivo: origem ? origem.anoLetivo + 1 : null,
  };
}
