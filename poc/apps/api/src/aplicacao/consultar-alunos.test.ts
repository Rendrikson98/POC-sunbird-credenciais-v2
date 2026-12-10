import { describe, expect, it } from 'vitest';
import type {
  AlunoDetalhado,
  ConsultaAlunos,
  FiltroAlunos,
  MatriculaResumo,
} from '../portas/consulta-alunos.js';
import { detalharAluno, listarAlunos } from './consultar-alunos.js';

const mat = (escola: string, turma: string): MatriculaResumo => ({
  numero: '2026-000001',
  escola,
  turma,
  anoLetivo: 2026,
  situacao: 'ativa',
});

function fake(detalhe: AlunoDetalhado | null = null) {
  const filtros: FiltroAlunos[] = [];
  const porta: ConsultaAlunos = {
    listar: async (f) => {
      filtros.push(f);
      return {
        itens: [
          { cpf: '11122230109', nome: 'Ana', dataNascimento: '2014-03-12', matriculaAtual: mat('AL-MCZ-01', 'EF6A-M'), credencialEscolar: null, credencialEscolarDesatualizada: false },
          { cpf: '22222222222', nome: 'Zé', dataNascimento: '2014-03-12', matriculaAtual: mat('XX-01', 'T9'), credencialEscolar: null, credencialEscolarDesatualizada: false },
          { cpf: '33333333333', nome: 'Sem', dataNascimento: '2014-03-12', matriculaAtual: null, credencialEscolar: null, credencialEscolarDesatualizada: false },
        ],
        total: 3,
      };
    },
    detalhar: async () => detalhe,
  };
  return { porta, filtros };
}

const base = { pagina: 2, tamanho: 10 };

describe('listarAlunos', () => {
  it('CPF formatado vira cpfContem só com dígitos', async () => {
    const { porta, filtros } = fake();
    await listarAlunos(porta, { ...base, busca: ' 111.222.301 ' });
    expect(filtros[0]).toMatchObject({ cpfContem: '111222301' });
    expect(filtros[0]).not.toHaveProperty('nomeContem');
  });

  it('nome acentuado vira nomeContem sem acento, mantendo espaços', async () => {
    const { porta, filtros } = fake();
    await listarAlunos(porta, { ...base, busca: 'Ana Júlia' });
    expect(filtros[0]).toMatchObject({ nomeContem: 'ana julia' });
    expect(filtros[0]).not.toHaveProperty('cpfContem');
  });

  it.each(['', '   ', undefined])('busca %j é ignorada', async (busca) => {
    const { porta, filtros } = fake();
    await listarAlunos(porta, { ...base, busca });
    expect(filtros[0]).not.toHaveProperty('cpfContem');
    expect(filtros[0]).not.toHaveProperty('nomeContem');
  });

  it('repassa escola, situação e paginação, e devolve página e tamanho', async () => {
    const { porta, filtros } = fake();
    const r = await listarAlunos(porta, { ...base, escola: 'AL-MCZ-01', situacao: 'concluida' });
    expect(filtros[0]).toMatchObject({ pagina: 2, tamanho: 10, escola: 'AL-MCZ-01', situacao: 'concluida' });
    expect(r).toMatchObject({ total: 3, pagina: 2, tamanho: 10 });
  });

  it('nomes vêm do catálogo; código desconhecido vira o próprio nome; sem matrícula fica null', async () => {
    const { porta } = fake();
    const { itens } = await listarAlunos(porta, base);
    expect(itens[0]!.matriculaAtual!.escolaNome).not.toBe('AL-MCZ-01');
    expect(itens[0]!.matriculaAtual!.turmaNome).not.toBe('EF6A-M');
    expect(itens[1]!.matriculaAtual).toMatchObject({ escolaNome: 'XX-01', turmaNome: 'T9' });
    expect(itens[2]!.matriculaAtual).toBeNull();
  });
});

describe('detalharAluno', () => {
  const detalhe: AlunoDetalhado = {
    cpf: '11122230109',
    nome: 'Ana',
    dataNascimento: '2014-03-12',
    matriculas: [{ ...mat('AL-MCZ-01', 'EF6A-M'), frequencias: [], notas: [], conclusao: null }],
  };

  it('CPF inválido', async () => {
    expect(await detalharAluno(fake().porta, '12345678900')).toEqual({ tipo: 'invalido' });
  });

  it('aluno inexistente', async () => {
    expect(await detalharAluno(fake(null).porta, '111.222.301-09')).toEqual({ tipo: 'inexistente' });
  });

  it('aluno ok, com ou sem pontuação, com nomes e etapa', async () => {
    for (const cpf of ['11122230109', '111.222.301-09']) {
      const r = await detalharAluno(fake(detalhe).porta, cpf);
      if (r.tipo !== 'ok') throw new Error('esperava ok');
      const m = r.aluno.matriculas[0]!;
      expect(m.escolaNome).not.toBe('AL-MCZ-01');
      expect(['EF', 'EM']).toContain(m.etapa);
    }
  });
});
