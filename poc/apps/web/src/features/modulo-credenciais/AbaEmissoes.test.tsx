import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PaginaModuloCredenciais } from './PaginaModuloCredenciais';

const lote = (o: object = {}) => ({
  id: '3f6c1c0e-6a0e-4c43-9a55-0d6a0a0f2a11', tipo: 'escolar', origem: 'manual', situacao: 'concluido',
  criadoEm: '2026-01-01T12:00:00.000Z', concluidoEm: '2026-01-01T12:01:00.000Z',
  total: 4, pendentes: 0, emitidas: 4, ignoradas: 0, falhas: 0, ...o,
});
const item = { cpf: '11122233344', nome: 'Júlia Souza', numeroMatricula: 'M1', situacao: 'falha', mensagem: 'Emissor indisponível.' };

type Rota = (init?: RequestInit) => Response;
function simular(rotas: Record<string, Rota>) {
  const f = vi.fn(async (url: string, init?: RequestInit) => {
    const rota = rotas[`${init?.method ?? 'GET'} ${url}`];
    if (!rota) throw new TypeError('Failed to fetch');
    return rota(init);
  });
  vi.stubGlobal('fetch', f);
  return f;
}
const chamadas = (f: ReturnType<typeof simular>, chave: string) =>
  f.mock.calls.filter(([u, i]) => `${i?.method ?? 'GET'} ${u}` === chave).length;

const ELEGIVEIS = 'GET /api/emissoes/elegiveis?tipo=escolar';
const ELEGIVEIS_CERT = 'GET /api/emissoes/elegiveis?tipo=certificado';
const DESAT = 'GET /api/emissoes/desatualizadas?tipo=escolar';
const base = (total = 3): Record<string, Rota> => ({
  [ELEGIVEIS]: () => Response.json({ tipo: 'escolar', total }),
  'GET /api/chaves-emissao': () => Response.json({ itens: [{ tipo: 'escolar', ligada: false }] }),
  [DESAT]: () => Response.json({ total: 0 }),
  [ELEGIVEIS_CERT]: () => Response.json({ tipo: 'certificado', total: 0 }),
});

async function abrir() {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  const u = userEvent.setup({ advanceTimers: vi.advanceTimersByTime.bind(vi) });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={['/modulo-credenciais']}>
        <PaginaModuloCredenciais />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  await u.click(screen.getByRole('tab', { name: 'Emissões' }));
  return u;
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('aba Emissões', () => {
  it('a aba Emissões vem depois de Alunos', async () => {
    simular({});
    await abrir();
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['Alunos', 'Emissões']);
  });

  it('a chave liga pelo PUT', async () => {
    let ligada = false;
    const f = simular({
      ...base(),
      'GET /api/chaves-emissao': () => Response.json({ itens: [{ tipo: 'escolar', ligada }] }),
      'PUT /api/chaves-emissao/escolar': (init) => {
        ligada = JSON.parse(init!.body as string).ligada;
        return Response.json({ tipo: 'escolar', ligada });
      },
      'GET /api/lotes-emissao': () => Response.json({ itens: [] }),
    });
    const u = await abrir();
    const chave = await screen.findByRole('switch', { name: 'Emissão automática da Credencial Escolar' });
    await waitFor(() => expect(chave).toBeEnabled());
    expect(chave).not.toBeChecked();
    await u.click(chave);
    await waitFor(() => expect(chave).toBeChecked());
    expect(chamadas(f, 'PUT /api/chaves-emissao/escolar')).toBe(1);
    expect(await screen.findByText('Nenhum lote de emissão ainda.')).toBeInTheDocument();
  });

  it('o botão mostra N e fica desabilitado com 0', async () => {
    simular({ ...base(0), 'GET /api/lotes-emissao': () => Response.json({ itens: [] }) });
    await abrir();
    expect(await screen.findByRole('button', { name: 'Emitir em lote (0)' })).toBeDisabled();
  });

  it('cria o lote e acompanha até concluir, depois recontagem das elegíveis e fim do polling', async () => {
    let situacao = 'em_andamento';
    const f = simular({
      ...base(3),
      'GET /api/lotes-emissao': () =>
        Response.json({
          itens: [
            situacao === 'concluido'
              ? lote({ origem: 'automatica' })
              : lote({ situacao, concluidoEm: null, pendentes: 2, emitidas: 2 }),
          ],
        }),
      'POST /api/lotes-emissao': () => Response.json(lote({ situacao: 'na_fila', pendentes: 4, emitidas: 0 }), { status: 202 }),
    });
    const u = await abrir();
    await u.click(await screen.findByRole('button', { name: 'Emitir em lote (3)' }));
    await waitFor(() => expect(screen.getAllByRole('row')).toHaveLength(2));
    const linha = screen.getAllByRole('row')[1]!;
    expect(within(linha).getByText('Em andamento')).toBeInTheDocument();
    expect(within(linha).getByText('Manual')).toBeInTheDocument();
    expect(within(linha).getByRole('progressbar')).toHaveAttribute('value', '2');
    const elegiveisAntes = chamadas(f, ELEGIVEIS);
    situacao = 'concluido';
    await act(() => vi.advanceTimersByTimeAsync(2100));
    await waitFor(() => expect(within(screen.getAllByRole('row')[1]!).getByText('Concluído')).toBeInTheDocument());
    expect(within(screen.getAllByRole('row')[1]!).getByText('Automática')).toBeInTheDocument();
    await waitFor(() => expect(chamadas(f, ELEGIVEIS)).toBeGreaterThan(elegiveisAntes));
    const depois = chamadas(f, 'GET /api/lotes-emissao');
    await act(() => vi.advanceTimersByTimeAsync(6000));
    expect(chamadas(f, 'GET /api/lotes-emissao')).toBe(depois);
  });

  it('lote sem falhas nem ignoradas não tem Ver detalhes', async () => {
    simular({ ...base(), 'GET /api/lotes-emissao': () => Response.json({ itens: [lote()] }) });
    await abrir();
    await screen.findByRole('progressbar');
    expect(screen.queryByRole('button', { name: 'Ver detalhes' })).not.toBeInTheDocument();
  });

  it('detalhes mostram os itens com link do aluno e Reprocessar falhas chama a api', async () => {
    const comFalha = lote({ emitidas: 3, falhas: 1 });
    const f = simular({
      ...base(),
      'GET /api/lotes-emissao': () => Response.json({ itens: [comFalha] }),
      [`GET /api/lotes-emissao/${comFalha.id}`]: () => Response.json({ ...comFalha, itens: [item] }),
      [`POST /api/lotes-emissao/${comFalha.id}/reprocessamento`]: () =>
        Response.json({ ...comFalha, situacao: 'na_fila', falhas: 0, pendentes: 1 }, { status: 202 }),
    });
    const u = await abrir();
    await u.click(await screen.findByRole('button', { name: 'Ver detalhes' }));
    const link = await screen.findByRole('link', { name: 'Júlia Souza' });
    expect(link).toHaveAttribute('href', '/modulo-credenciais/alunos/11122233344');
    expect(screen.getByText(/Falha · Emissor indisponível\./)).toBeInTheDocument();
    await u.click(screen.getByRole('button', { name: 'Reprocessar falhas' }));
    await waitFor(() => expect(chamadas(f, `POST /api/lotes-emissao/${comFalha.id}/reprocessamento`)).toBe(1));
    await waitFor(() => expect(chamadas(f, 'GET /api/lotes-emissao')).toBe(2));
  });

  it('lote ainda em andamento não oferece Reprocessar falhas', async () => {
    const l = lote({ situacao: 'em_andamento', concluidoEm: null, pendentes: 1, falhas: 1, emitidas: 2 });
    simular({
      ...base(),
      'GET /api/lotes-emissao': () => Response.json({ itens: [l] }),
      [`GET /api/lotes-emissao/${l.id}`]: () => Response.json({ ...l, itens: [item] }),
    });
    const u = await abrir();
    await u.click(await screen.findByRole('button', { name: 'Ver detalhes' }));
    await screen.findByRole('link', { name: 'Júlia Souza' });
    expect(screen.queryByRole('button', { name: 'Reprocessar falhas' })).not.toBeInTheDocument();
  });

  it('409 ao criar o lote aparece como alerta', async () => {
    simular({
      ...base(),
      'GET /api/lotes-emissao': () => Response.json({ itens: [] }),
      'POST /api/lotes-emissao': () => Response.json({ erro: 'Nenhuma matrícula elegível.' }, { status: 409 }),
    });
    const u = await abrir();
    await u.click(await screen.findByRole('button', { name: 'Emitir em lote (3)' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Nenhuma matrícula elegível.');
  });

  it('Atualizar em lote (N) cria o lote de reemissão, mostra origem Atualização e some com 0', async () => {
    let total = 2;
    const f = simular({
      ...base(),
      [DESAT]: () => Response.json({ total }),
      'GET /api/lotes-emissao': () => Response.json({ itens: [lote({ origem: 'reemissao' })] }),
      'POST /api/lotes-emissao': () => { total = 0; return Response.json(lote({ origem: 'reemissao' }), { status: 202 }); },
    });
    const u = await abrir();
    expect(await screen.findByText('Atualização')).toBeInTheDocument();
    await u.click(await screen.findByRole('button', { name: 'Atualizar em lote (2)' }));
    expect(JSON.parse(f.mock.calls.find(([, i]) => i?.method === 'POST')![1]!.body as string)).toEqual({ tipo: 'escolar', reemissao: true });
    await waitFor(() => expect(screen.queryByRole('button', { name: /Atualizar em lote/ })).not.toBeInTheDocument());
  });

  it('sem desatualizadas não há botão de atualizar', async () => {
    simular({ ...base(), 'GET /api/lotes-emissao': () => Response.json({ itens: [] }) });
    await abrir();
    await screen.findByRole('button', { name: 'Emitir em lote (3)' });
    expect(screen.queryByRole('button', { name: /Atualizar em lote/ })).not.toBeInTheDocument();
  });

  it('Emitir certificados em lote (N) cria o lote do tipo certificado e a lista mostra o tipo', async () => {
    const f = simular({
      ...base(),
      [ELEGIVEIS_CERT]: () => Response.json({ tipo: 'certificado', total: 124 }),
      'GET /api/lotes-emissao': () => Response.json({ itens: [lote({ tipo: 'certificado' }), lote({ id: '3f6c1c0e-6a0e-4c43-9a55-0d6a0a0f2a12' })] }),
      'POST /api/lotes-emissao': () => Response.json(lote({ tipo: 'certificado' }), { status: 202 }),
    });
    const u = await abrir();
    await u.click(await screen.findByRole('button', { name: 'Emitir certificados em lote (124)' }));
    const post = f.mock.calls.find(([, i]) => i?.method === 'POST')!;
    expect(JSON.parse(post[1]!.body as string)).toEqual({ tipo: 'certificado' });
    await waitFor(() => expect(screen.getAllByRole('row')).toHaveLength(3));
    expect(within(screen.getAllByRole('row')[1]!).getByText('Certificado de Conclusão')).toBeInTheDocument();
    expect(within(screen.getAllByRole('row')[2]!).getByText('Credencial Escolar')).toBeInTheDocument();
  });

  it('Emitir certificados em lote fica desabilitado com 0', async () => {
    simular({ ...base(), 'GET /api/lotes-emissao': () => Response.json({ itens: [] }) });
    await abrir();
    expect(await screen.findByRole('button', { name: 'Emitir certificados em lote (0)' })).toBeDisabled();
  });
});
