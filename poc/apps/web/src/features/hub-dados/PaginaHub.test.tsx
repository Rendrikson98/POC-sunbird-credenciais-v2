import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PaginaHub } from './PaginaHub';

const lote = (o: object = {}) => ({
  id: '1', tipo: 'matricula', arquivo: 'm.csv', recebidoEm: '2026-01-01T12:00:00.000Z',
  total: 3, aceitas: 2, rejeitadas: 1, novas: 2, atualizadas: 0, rejeicoes: [], ...o,
});

const catalogo = {
  estados: [{ cod: 'AL', nome: 'Alagoas' }, { cod: 'PE', nome: 'Pernambuco' }],
  municipios: [
    { cod: 'AL-MCZ', nome: 'Maceió', uf: 'AL' },
    { cod: 'PE-REC', nome: 'Recife', uf: 'PE' },
    { cod: 'PE-OLI', nome: 'Olinda', uf: 'PE' },
  ],
  escolas: [
    { cod: 'AL-MCZ-01', nome: 'Escola Jaraguá', municipio: 'AL-MCZ', uf: 'AL', etapas: ['EF'] },
    { cod: 'PE-REC-01', nome: 'Escola Recife', municipio: 'PE-REC', uf: 'PE', etapas: ['EF'] },
    { cod: 'PE-OLI-01', nome: 'Escola Olinda', municipio: 'PE-OLI', uf: 'PE', etapas: ['EM'] },
  ],
  turmas: [
    { cod: 'EF6A-M', escola: 'AL-MCZ-01', etapa: 'EF', serie: 6, serieNome: '6º ano', letra: 'A', turno: 'M', turnoNome: 'Manhã', nome: '6º ano A' },
  ],
  etapas: [], turnos: [], disciplinas: { EF: [], EM: [] },
};

type Rota = () => Response | Promise<Response>;
function simular(rotas: Record<string, Rota>) {
  const f = vi.fn(async (url: string, init?: RequestInit) => {
    const rota = rotas[`${init?.method ?? 'GET'} ${url}`];
    if (!rota) throw new TypeError('Failed to fetch');
    return rota();
  });
  vi.stubGlobal('fetch', f);
  return f;
}
const chamadas = (f: ReturnType<typeof simular>, chave: string) =>
  f.mock.calls.filter(([u, i]) => `${i?.method ?? 'GET'} ${u}` === chave).length;

function renderizar(inicial = '/hub-dados') {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[inicial]}>
        <Routes>
          <Route path="/" element={<p>Roteiro da demonstração</p>} />
          <Route path="/hub-dados" element={<PaginaHub />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const csv = () => new File(['cpf\n1'], 'm.csv', { type: 'text/csv' });
const escolher = (u: ReturnType<typeof userEvent.setup>) => u.upload(screen.getByLabelText(/arquivo csv/i), csv());

afterEach(() => vi.unstubAllGlobals());

describe('Hub de dados', () => {
  it('abre na aba Planilhas e volta ao portal (o link do portal é testado em PaginaPortal)', async () => {
    simular({
      'GET /api/planilhas': () => Response.json([]),
    });
    const u = userEvent.setup();
    renderizar();
    expect(screen.getByRole('tab', { name: 'Planilhas' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tabpanel')).toBeInTheDocument();
    await u.click(screen.getByRole('link', { name: /voltar ao portal/i }));
    expect(screen.getByText('Roteiro da demonstração')).toBeInTheDocument();
  });

  it('sem arquivo o botão Enviar fica desabilitado', async () => {
    simular({ 'GET /api/planilhas': () => Response.json([]) });
    renderizar();
    expect(screen.getByRole('button', { name: 'Enviar' })).toBeDisabled();
    await screen.findByText('Nenhum envio ainda.');
  });

  it('envio aceito mostra o resumo, desabilita durante o envio e atualiza o histórico', async () => {
    let liberar!: () => void;
    const espera = new Promise<void>((r) => (liberar = r));
    let lotes: object[] = [];
    const f = simular({
      'GET /api/planilhas': () => Response.json(lotes),
      'POST /api/planilhas': async () => {
        await espera;
        lotes = [lote({ arquivo: 'm.csv' })];
        return Response.json(lote({ total: 550, aceitas: 550, rejeitadas: 0, novas: 550, atualizadas: 0 }), { status: 201 });
      },
    });
    const u = userEvent.setup();
    renderizar();
    await screen.findByText('Nenhum envio ainda.');
    await escolher(u);
    await u.click(screen.getByRole('button', { name: 'Enviar' }));
    expect(await screen.findByRole('button', { name: 'Enviando…' })).toBeDisabled();
    liberar();
    expect(await screen.findByText(/Aceitas: 550/)).toBeInTheDocument();
    expect(screen.getByText(/Novos: 550/)).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('Nenhum envio ainda.')).not.toBeInTheDocument());
    expect(chamadas(f, 'GET /api/planilhas')).toBe(2);
    expect(within(screen.getByRole('table')).getByText('m.csv')).toBeInTheDocument();
  });

  it('linha rejeitada aparece com número e motivo', async () => {
    simular({
      'GET /api/planilhas': () => Response.json([]),
      'POST /api/planilhas': () =>
        Response.json(lote({ rejeicoes: [{ linha: 3, motivo: 'CPF inválido: 123' }] }), { status: 201 }),
    });
    const u = userEvent.setup();
    renderizar();
    await escolher(u);
    await u.click(screen.getByRole('button', { name: 'Enviar' }));
    expect(await screen.findByText('Linha 3')).toBeInTheDocument();
    expect(screen.getByText('CPF inválido: 123')).toBeInTheDocument();
  });

  it('coluna faltando mostra o erro citando a coluna e nenhum resumo', async () => {
    simular({
      'GET /api/planilhas': () => Response.json([]),
      'POST /api/planilhas': () =>
        Response.json({ erro: 'Arquivo recusado', colunasFaltando: ['situacao'] }, { status: 422 }),
    });
    const u = userEvent.setup();
    renderizar();
    await escolher(u);
    await u.click(screen.getByRole('button', { name: 'Enviar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/situacao/);
    expect(screen.queryByText(/Aceitas:/)).not.toBeInTheDocument();
  });

  it('zerar cancelado não chama a api', async () => {
    const f = simular({ 'GET /api/planilhas': () => Response.json([]) });
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    const u = userEvent.setup();
    renderizar();
    await u.click(screen.getByRole('button', { name: 'Zerar dados' }));
    expect(window.confirm).toHaveBeenCalledWith(expect.stringMatching(/alunos.*matrículas.*frequências.*notas.*conclusões.*credenciais.*envios.*lotes de emissão.*catálogo.*chaves de emissão automática são mantidos.*continuam na carteira/));
    expect(chamadas(f, 'POST /api/dados/zerar')).toBe(0);
  });

  it('zerar confirmado mostra o resumo e esvazia o histórico', async () => {
    let lotes: object[] = [lote()];
    simular({
      'GET /api/planilhas': () => Response.json(lotes),
      'POST /api/dados/zerar': () => {
        lotes = [];
        return Response.json({ alunos: 550, matriculas: 550, frequencias: 540, notas: 3000, conclusoes: 20, credenciais: 4, lotes: 1, lotesEmissao: 3 });
      },
    });
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const u = userEvent.setup();
    renderizar();
    await screen.findByRole('table');
    await u.click(screen.getByRole('button', { name: 'Zerar dados' }));
    expect(
      await screen.findByText(/550 alunos, 550 matrículas, 540\s+frequências, 3000 notas, 20 conclusões, 4 credenciais, 1 envios, 3 lotes de emissão/),
    ).toBeInTheDocument();
    expect(await screen.findByText('Nenhum envio ainda.')).toBeInTheDocument();
  });

  it('zerar com lote de emissão em andamento mostra o 409 e não esvazia o histórico', async () => {
    simular({
      'GET /api/planilhas': () => Response.json([lote()]),
      'POST /api/dados/zerar': () => Response.json({ erro: 'Há um lote de emissão em andamento.' }, { status: 409 }),
    });
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const u = userEvent.setup();
    renderizar();
    await screen.findByRole('table');
    await u.click(screen.getByRole('button', { name: 'Zerar dados' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Há um lote de emissão em andamento.');
    expect(screen.queryByText(/Apagados:/)).not.toBeInTheDocument();
  });

  it('envio de notas manda tipo notas no corpo', async () => {
    const f = simular({
      'GET /api/planilhas': () => Response.json([]),
      'POST /api/planilhas': () => Response.json(lote({ tipo: 'notas' }), { status: 201 }),
    });
    const u = userEvent.setup();
    renderizar();
    await u.selectOptions(screen.getByLabelText('Tipo da planilha'), 'notas');
    await escolher(u);
    await u.click(screen.getByRole('button', { name: 'Enviar' }));
    await screen.findByText(/Aceitas: 2/);
    const post = f.mock.calls.find(([, i]) => i?.method === 'POST')!;
    expect(JSON.parse(post[1]!.body as string).tipo).toBe('notas');
  });

  it('o tipo padrão é Matrícula e Frequência mostra as colunas de frequência', async () => {
    simular({ 'GET /api/planilhas': () => Response.json([]) });
    const u = userEvent.setup();
    renderizar();
    const seletor = screen.getByLabelText('Tipo da planilha');
    expect(seletor).toHaveValue('matricula');
    expect(screen.getByText(/Colunas: cpf, nome, data_nascimento/)).toBeInTheDocument();
    await u.selectOptions(seletor, 'frequencia');
    expect(screen.getByText('Colunas: cpf, escola, turma, ano_letivo, aulas_dadas, faltas, percentual')).toBeInTheDocument();
  });

  it('o histórico mostra o tipo de cada lote', async () => {
    simular({
      'GET /api/planilhas': () =>
        Response.json([lote({ id: '2', tipo: 'notas', arquivo: 'n.csv' }), lote({ id: '1', tipo: 'matricula' })]),
    });
    renderizar();
    const linhas = within(await screen.findByRole('table')).getAllByRole('row');
    expect(within(linhas[0]!).getByText('Atualizados')).toBeInTheDocument();
    expect(within(linhas[1]!).getAllByRole('cell')[0]).toHaveTextContent('Notas');
    expect(within(linhas[2]!).getAllByRole('cell')[0]).toHaveTextContent('Matrícula');
  });

  it('trocar o tipo limpa o resumo do envio anterior', async () => {
    simular({
      'GET /api/planilhas': () => Response.json([]),
      'POST /api/planilhas': () => Response.json(lote(), { status: 201 }),
    });
    const u = userEvent.setup();
    renderizar();
    await escolher(u);
    await u.click(screen.getByRole('button', { name: 'Enviar' }));
    await screen.findByText(/Aceitas: 2/);
    await u.selectOptions(screen.getByLabelText('Tipo da planilha'), 'concluintes');
    expect(screen.queryByText(/Aceitas:/)).not.toBeInTheDocument();
  });

  it('api fora do ar nas planilhas', async () => {
    simular({});
    renderizar();
    expect(await screen.findByRole('alert')).toHaveTextContent('api fora do ar');
  });

  describe('aba Catálogo', () => {
    const abrir = async () => {
      simular({ 'GET /api/planilhas': () => Response.json([]), 'GET /api/catalogo': () => Response.json(catalogo) });
      const u = userEvent.setup();
      renderizar();
      await u.click(screen.getByRole('tab', { name: 'Catálogo' }));
      await screen.findByText('Escola Jaraguá', { exact: false });
      return u;
    };

    it('mostra as turmas da escola', async () => {
      const u = await abrir();
      await u.click(screen.getByText(/AL-MCZ-01/));
      const linha = screen.getByRole('cell', { name: 'EF6A-M' }).closest('tr')!;
      expect(within(linha).getByText('6º ano')).toBeInTheDocument();
      expect(within(linha).getByText('Manhã')).toBeInTheDocument();
    });

    it('filtra por UF', async () => {
      const u = await abrir();
      await u.selectOptions(screen.getByLabelText('UF'), 'PE');
      expect(screen.getByText(/Escola Recife/)).toBeInTheDocument();
      expect(screen.getByText(/Escola Olinda/)).toBeInTheDocument();
      expect(screen.queryByText(/Escola Jaraguá/)).not.toBeInTheDocument();
    });

    it('api fora do ar', async () => {
      simular({ 'GET /api/planilhas': () => Response.json([]) });
      const u = userEvent.setup();
      renderizar();
      await u.click(screen.getByRole('tab', { name: 'Catálogo' }));
      expect(await screen.findByText('api fora do ar')).toBeInTheDocument();
    });
  });
});
