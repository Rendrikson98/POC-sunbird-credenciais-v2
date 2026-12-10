import type { AlunoResumo } from '@poc/contratos';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PaginaAluno } from './PaginaAluno';
import { PaginaModuloCredenciais } from './PaginaModuloCredenciais';

const matricula = { numero: 'M1', escola: 'AL-MCZ-01', escolaNome: 'Escola Jaraguá', turma: 'EF6A-M', turmaNome: '6º ano A', anoLetivo: 2025, situacao: 'concluida' as const };
const aluno = (n: number): AlunoResumo => ({ cpf: `1112223${String(n).padStart(4, '0')}`.slice(0, 11), nome: `Aluno ${n}`, dataNascimento: '2010-03-09', matriculaAtual: matricula, credencialEscolar: null, credencialEscolarDesatualizada: false });
const pagina = (total: number, numero = 1, itens = [aluno(1), aluno(2)]) => ({ itens, total, pagina: numero, tamanho: 50 });

const catalogo = {
  estados: [], municipios: [], etapas: [], turnos: [], disciplinas: { EF: [], EM: [] }, turmas: [],
  escolas: [{ cod: 'AL-MCZ-01', nome: 'Escola Jaraguá', municipio: 'AL-MCZ', uf: 'AL', etapas: ['EF'] }],
};

const detalhe = {
  cpf: '11122233344', nome: 'Júlia Souza', dataNascimento: '2010-03-09',
  matriculas: [
    { ...matricula, etapa: 'EF', frequencias: [{ anoLetivo: 2025, aulasDadas: 800, faltas: 40, percentual: 95 }],
      notas: [{ anoLetivo: 2025, disciplina: 'Matemática', nota: 8.5 }], conclusao: { anoLetivo: 2025, dataConclusao: '2025-12-15' } },
    { ...matricula, numero: 'M0', anoLetivo: 2024, situacao: 'ativa', etapa: 'EF', frequencias: [], notas: [], conclusao: null },
  ],
};

type Resposta = (url: URL) => Response;
function simular(lista: Resposta, extra: Record<string, () => Response> = {}) {
  const f = vi.fn(async (url: string) => {
    const u = new URL(url, 'http://x');
    if (u.pathname === '/api/alunos') return lista(u);
    if (u.pathname === '/api/catalogo') return Response.json(catalogo);
    const r = extra[u.pathname];
    if (!r) throw new TypeError('Failed to fetch');
    return r();
  });
  vi.stubGlobal('fetch', f);
  return f;
}
const ultimaLista = (f: ReturnType<typeof simular>) => {
  const urls = f.mock.calls.map(([u]) => new URL(u, 'http://x')).filter((u) => u.pathname === '/api/alunos');
  return urls[urls.length - 1]!.searchParams;
};

function renderizar(inicial = '/modulo-credenciais') {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[inicial]}>
        <Routes>
          <Route path="/" element={<p>Roteiro da demonstração</p>} />
          <Route path="/hub-dados" element={<p>Hub aberto</p>} />
          <Route path="/modulo-credenciais" element={<PaginaModuloCredenciais />} />
          <Route path="/modulo-credenciais/alunos/:cpf" element={<PaginaAluno />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

afterEach(() => vi.unstubAllGlobals());

describe('coluna Credencial', () => {
  it('mostra o rótulo da emissão ou —', async () => {
    simular(() => Response.json(pagina(2, 1, [{ ...aluno(1), credencialEscolar: 'revogada' }, aluno(2)])));
    renderizar();
    const linhas = await screen.findAllByRole('row');
    expect(screen.getByRole('columnheader', { name: 'Credencial' })).toBeInTheDocument();
    expect(within(linhas[1]!).getAllByRole('cell').at(-1)).toHaveTextContent('Revogada');
    expect(within(linhas[2]!).getAllByRole('cell').at(-1)).toHaveTextContent('—');
  });
});

describe('selo Desatualizada', () => {
  it('aparece ao lado da situação da credencial', async () => {
    simular(() => Response.json(pagina(2, 1, [{ ...aluno(1), credencialEscolar: 'recebida', credencialEscolarDesatualizada: true }, aluno(2)])));
    renderizar();
    const linhas = await screen.findAllByRole('row');
    expect(within(linhas[1]!).getByText('Desatualizada')).toBeInTheDocument();
    expect(within(linhas[2]!).queryByText('Desatualizada')).not.toBeInTheDocument();
  });
});

describe('aba Alunos', () => {
  it('lista inicial com total, página 1 de 11 e colunas formatadas', async () => {
    simular(() => Response.json(pagina(550)));
    renderizar();
    expect(screen.getByRole('heading', { name: 'Módulo de credenciais' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Alunos' })).toHaveAttribute('aria-selected', 'true');
    expect(await screen.findByText('550 alunos')).toBeInTheDocument();
    expect(screen.getByText('Página 1 de 11')).toBeInTheDocument();
    const linha = screen.getByRole('link', { name: 'Aluno 1' }).closest('tr')!;
    expect(within(linha).getByText('111.222.300-01')).toBeInTheDocument();
    expect(within(linha).getByText('09/03/2010')).toBeInTheDocument();
    expect(within(linha).getByText('Escola Jaraguá')).toBeInTheDocument();
    expect(within(linha).getByText('6º ano A')).toBeInTheDocument();
  });

  it('buscar grava no endereço e volta à página 1', async () => {
    const f = simular((u) => Response.json(pagina(550, Number(u.searchParams.get('pagina')))));
    const u = userEvent.setup();
    renderizar('/modulo-credenciais?pagina=3&situacao=concluida');
    await screen.findByText('Página 3 de 11');
    await u.type(screen.getByLabelText('Buscar por nome ou CPF'), 'julia{Enter}');
    await screen.findByText('Página 1 de 11');
    const q = ultimaLista(f);
    expect(q.get('busca')).toBe('julia');
    expect(q.get('pagina')).toBe('1');
    expect(q.get('situacao')).toBe('concluida');
  });

  it('filtros de escola e situação valem na hora e voltam à página 1', async () => {
    const f = simular((u) => Response.json(pagina(550, Number(u.searchParams.get('pagina')))));
    const u = userEvent.setup();
    renderizar('/modulo-credenciais?pagina=2');
    await screen.findByText('Página 2 de 11');
    await u.selectOptions(await screen.findByRole('option', { name: 'Escola Jaraguá' }).then(() => screen.getByLabelText('Escola')), 'AL-MCZ-01');
    await screen.findByText('Página 1 de 11');
    expect(ultimaLista(f).get('escola')).toBe('AL-MCZ-01');
    await u.selectOptions(screen.getByLabelText('Situação'), 'concluida');
    expect(ultimaLista(f).get('situacao')).toBe('concluida');
  });

  it('botões de página ficam desabilitados nas pontas', async () => {
    simular((u) => Response.json(pagina(550, Number(u.searchParams.get('pagina')))));
    const u = userEvent.setup();
    renderizar();
    await screen.findByText('Página 1 de 11');
    expect(screen.getByRole('button', { name: 'Anterior' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Próxima' })).toBeEnabled();
    await u.click(screen.getByRole('button', { name: 'Próxima' }));
    await screen.findByText('Página 2 de 11');
    expect(screen.getByRole('button', { name: 'Anterior' })).toBeEnabled();
  });

  it('na última página, Próxima fica desabilitado', async () => {
    simular((u) => Response.json(pagina(550, Number(u.searchParams.get('pagina')))));
    renderizar('/modulo-credenciais?pagina=11');
    await screen.findByText('Página 11 de 11');
    expect(screen.getByRole('button', { name: 'Próxima' })).toBeDisabled();
  });

  it('voltar do detalhe mantém a página e o filtro', async () => {
    const f = simular(
      (u) => Response.json(pagina(550, Number(u.searchParams.get('pagina')), [{ ...aluno(1), cpf: '11122233344', nome: 'Júlia Souza' }])),
      { '/api/alunos/11122233344': () => Response.json(detalhe) },
    );
    const u = userEvent.setup();
    renderizar('/modulo-credenciais?pagina=3&situacao=concluida');
    await u.click(await screen.findByRole('link', { name: 'Júlia Souza' }));
    expect(await screen.findByRole('heading', { name: 'Júlia Souza' })).toBeInTheDocument();
    await u.click(screen.getByRole('link', { name: '← Voltar à lista' }));
    expect(await screen.findByText('Página 3 de 11')).toBeInTheDocument();
    expect(screen.getByLabelText('Situação')).toHaveValue('concluida');
    expect(ultimaLista(f).get('pagina')).toBe('3');
  });

  it('lista vazia sem filtros indica o Hub de dados', async () => {
    simular(() => Response.json(pagina(0, 1, [])));
    const u = userEvent.setup();
    renderizar();
    expect(await screen.findByText(/Nenhum aluno encontrado\./)).toBeInTheDocument();
    await u.click(screen.getByRole('link', { name: 'Hub de dados' }));
    expect(screen.getByText('Hub aberto')).toBeInTheDocument();
  });

  it('busca sem resultado mostra a mensagem sem indicar o Hub', async () => {
    simular(() => Response.json(pagina(0, 1, [])));
    renderizar('/modulo-credenciais?busca=zzz');
    expect(await screen.findByText(/Nenhum aluno encontrado\./)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Hub de dados' })).not.toBeInTheDocument();
  });

  it('api fora do ar', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }));
    renderizar();
    expect(await screen.findByRole('alert')).toHaveTextContent('api fora do ar');
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('volta ao portal', async () => {
    simular(() => Response.json(pagina(0, 1, [])));
    const u = userEvent.setup();
    renderizar();
    await u.click(screen.getByRole('link', { name: /voltar ao portal/i }));
    expect(screen.getByText('Roteiro da demonstração')).toBeInTheDocument();
  });
});

describe('detalhe do aluno', () => {
  it('mostra o histórico: frequência, notas e conclusão; dados faltando aparecem como não recebidos', async () => {
    simular(() => Response.json(pagina(0)), { '/api/alunos/11122233344': () => Response.json(detalhe) });
    renderizar('/modulo-credenciais/alunos/11122233344');
    expect(await screen.findByRole('heading', { name: 'Júlia Souza' })).toBeInTheDocument();
    expect(screen.getByText(/111\.222\.333-44/)).toBeInTheDocument();
    const concluida = screen.getByRole('region', { name: 'Matrícula M1' });
    expect(within(concluida).getByText('2025: aulas dadas 800 · faltas 40 · 95%')).toBeInTheDocument();
    expect(within(concluida).getByRole('cell', { name: 'Matemática' })).toBeInTheDocument();
    expect(within(concluida).getByText('Concluída em 15/12/2025')).toBeInTheDocument();
    const ativa = screen.getByRole('region', { name: 'Matrícula M0' });
    expect(within(ativa).getByText('Ainda não recebida')).toBeInTheDocument();
    expect(within(ativa).getByText('Ainda não recebidas')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '← Voltar à lista' })).toHaveAttribute('href', '/modulo-credenciais');
  });

  it('aluno inexistente mostra a mensagem e o link de volta', async () => {
    simular(() => Response.json(pagina(0)), {
      '/api/alunos/00000000000': () => Response.json({ erro: 'Aluno não encontrado.' }, { status: 404 }),
    });
    renderizar('/modulo-credenciais/alunos/00000000000');
    expect(await screen.findByRole('alert')).toHaveTextContent('Aluno não encontrado.');
    expect(screen.getByRole('link', { name: '← Voltar à lista' })).toBeInTheDocument();
  });
});
