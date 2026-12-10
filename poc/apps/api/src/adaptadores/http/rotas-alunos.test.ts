import { DetalheAluno, ErroResposta, PaginaAlunos } from '@poc/contratos';
import { describe, expect, it } from 'vitest';
import type { AlunoDetalhado, ConsultaAlunos, FiltroAlunos } from '../../portas/consulta-alunos.js';
import type { RepositorioMatriculas } from '../../portas/repositorio-matriculas.js';
import { criarServidor } from './servidor.js';

const ALUNO: AlunoDetalhado = {
  cpf: '52998224725',
  nome: 'Ana Júlia Souza',
  dataNascimento: '2010-05-01',
  matriculas: [
    {
      numero: 'M-1', escola: 'ESC-X', turma: 'TURMA-FORA-DO-CATALOGO', anoLetivo: 2026, situacao: 'ativa',
      frequencias: [], notas: [], conclusao: null,
    },
  ],
};

const porta = (sobrescrever: Partial<ConsultaAlunos> = {}): ConsultaAlunos => ({
  listar: async () => ({ itens: [], total: 0 }),
  detalhar: async (cpf) => (cpf === ALUNO.cpf ? ALUNO : null),
  ...sobrescrever,
});

const repositorioMatriculas = {} as RepositorioMatriculas; // estas rotas não gravam nem zeram

const servidor = (consulta = porta()) =>
  criarServidor({ sondas: [], repositorioMatriculas, consultaAlunos: consulta });

describe('rotas de alunos', () => {
  it('GET /alunos 200 com os padrões de paginação', async () => {
    let recebido: FiltroAlunos | undefined;
    const res = await servidor(
      porta({
        listar: async (f) => {
          recebido = f;
          return { itens: [], total: 0 };
        },
      }),
    ).inject({ method: 'GET', url: '/alunos' });
    expect(res.statusCode).toBe(200);
    expect(recebido).toMatchObject({ pagina: 1, tamanho: 50 });
    expect(PaginaAlunos.parse(res.json())).toMatchObject({ pagina: 1, tamanho: 50, total: 0 });
  });

  it('GET /alunos com busca por CPF formatado chega como cpfContem', async () => {
    let recebido: FiltroAlunos | undefined;
    const consulta = porta({
      listar: async (f) => {
        recebido = f;
        return { itens: [], total: 0 };
      },
    });
    await servidor(consulta).inject({ method: 'GET', url: '/alunos?busca=111.222.301' });
    expect(recebido).toMatchObject({ cpfContem: '111222301' });
    expect(recebido?.nomeContem).toBeUndefined();
  });

  it('GET /alunos 400 para tamanho acima do limite', async () => {
    const res = await servidor().inject({ method: 'GET', url: '/alunos?tamanho=500' });
    expect(res.statusCode).toBe(400);
    expect(ErroResposta.parse(res.json()).erro).toContain('tamanho');
  });

  it('GET /alunos 400 para situação inválida', async () => {
    const res = await servidor().inject({ method: 'GET', url: '/alunos?situacao=x' });
    expect(res.statusCode).toBe(400);
    expect(ErroResposta.parse(res.json()).erro).toContain('situacao');
  });

  it('GET /alunos/:cpf 400 com CPF inválido', async () => {
    const res = await servidor().inject({ method: 'GET', url: '/alunos/12345678900' });
    expect(res.statusCode).toBe(400);
    expect(ErroResposta.parse(res.json()).erro).toBe('CPF inválido.');
  });

  it('GET /alunos/:cpf 404 para CPF válido sem aluno', async () => {
    const res = await servidor().inject({ method: 'GET', url: '/alunos/11144477735' });
    expect(res.statusCode).toBe(404);
    expect(ErroResposta.parse(res.json()).erro).toBe('Aluno não encontrado.');
  });

  it('GET /alunos/:cpf 200 com CPF formatado e etapa null para turma fora do catálogo', async () => {
    const res = await servidor().inject({ method: 'GET', url: '/alunos/529.982.247-25' });
    expect(res.statusCode).toBe(200);
    const corpo = DetalheAluno.parse(res.json());
    expect(corpo.cpf).toBe('52998224725');
    expect(corpo.matriculas[0]?.etapa).toBeNull();
  });

  it('GET /alunos/:cpf 200 com nomes e código da etapa para turma do catálogo', async () => {
    const m = { ...ALUNO.matriculas[0]!, escola: 'AL-MCZ-01', turma: 'EF6A-M' };
    const res = await servidor(porta({ detalhar: async () => ({ ...ALUNO, matriculas: [m] }) })).inject({
      method: 'GET',
      url: `/alunos/${ALUNO.cpf}`,
    });
    expect(res.statusCode).toBe(200);
    expect(DetalheAluno.parse(res.json()).matriculas[0]).toMatchObject({ etapa: 'EF', escolaNome: 'Escola Municipal Jaraguá' });
  });
});
