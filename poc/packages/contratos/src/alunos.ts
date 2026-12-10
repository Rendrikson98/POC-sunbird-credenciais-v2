import { SituacaoEmissao } from './credenciais.js';
import { z } from 'zod';

export const SituacaoMatricula = z.enum(['ativa', 'transferida', 'cancelada', 'concluida']);
export type SituacaoMatricula = z.infer<typeof SituacaoMatricula>;

export const FiltroAlunos = z.object({
  pagina: z.coerce.number().int().min(1).default(1),
  tamanho: z.coerce.number().int().min(1).max(100).default(50),
  busca: z.string().max(100).optional(),
  escola: z.string().max(100).optional(),
  situacao: SituacaoMatricula.optional(),
});
export type FiltroAlunos = z.infer<typeof FiltroAlunos>;

export const MatriculaAtual = z.object({
  numero: z.string(),
  escola: z.string(),
  escolaNome: z.string(),
  turma: z.string(),
  turmaNome: z.string(),
  anoLetivo: z.number(),
  situacao: SituacaoMatricula,
});
export type MatriculaAtual = z.infer<typeof MatriculaAtual>;

export const AlunoResumo = z.object({
  cpf: z.string(),
  nome: z.string(),
  dataNascimento: z.string(),
  matriculaAtual: MatriculaAtual.nullable(),
  credencialEscolar: SituacaoEmissao.nullable(),
  credencialEscolarDesatualizada: z.boolean(),
});
export type AlunoResumo = z.infer<typeof AlunoResumo>;

export const PaginaAlunos = z.object({
  itens: z.array(AlunoResumo),
  total: z.number().int().min(0),
  pagina: z.number().int().min(1),
  tamanho: z.number().int().min(1),
});
export type PaginaAlunos = z.infer<typeof PaginaAlunos>;

export const DetalheAluno = z.object({
  cpf: z.string(),
  nome: z.string(),
  dataNascimento: z.string(),
  matriculas: z.array(
    MatriculaAtual.extend({
      etapa: z.enum(['EF', 'EM']).nullable(),
      frequencias: z.array(
        z.object({ anoLetivo: z.number(), aulasDadas: z.number(), faltas: z.number(), percentual: z.number() }),
      ),
      notas: z.array(z.object({ anoLetivo: z.number(), disciplina: z.string(), nota: z.number() })),
      conclusao: z.object({ anoLetivo: z.number(), dataConclusao: z.string() }).nullable(),
    }),
  ),
});
export type DetalheAluno = z.infer<typeof DetalheAluno>;
