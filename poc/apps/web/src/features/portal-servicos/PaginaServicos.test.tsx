import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiForaDoAr, ErroDaApi } from '../../api/cliente';
import { PaginaServicos } from './PaginaServicos';

const falso = vi.hoisted(() => ({
  listarModelos: undefined as unknown as () => Promise<unknown>,
  concluirApresentacao: undefined as unknown as (m: string, t: string) => Promise<unknown>,
  criarPedido: undefined as unknown as (m: string) => Promise<unknown>,
}));
vi.mock('../../api/cliente', async (original) => ({
  ...(await original<typeof import('../../api/cliente')>()),
  listarModelos: () => falso.listarModelos(),
  concluirApresentacao: (m: string, t: string) => falso.concluirApresentacao(m, t),
  criarPedido: (m: string) => falso.criarPedido(m),
}));

const modelos = {
  modelos: [
    { id: 'biblioteca', nome: 'Biblioteca', descricao: 'Empréstimo de livros.', tipoCredencial: 'CredencialEscolar', campos: [{ rotulo: 'Nome', caminho: ['nomeCompleto'] }, { rotulo: 'Escola', caminho: ['escola'] }], dcqlQuery: { credentials: [] } },
    { id: 'transporte', nome: 'Transporte escolar', descricao: 'Passe do ônibus.', tipoCredencial: 'CredencialEscolar', campos: [{ rotulo: 'Turno', caminho: ['turno'] }], dcqlQuery: { credentials: [] } },
  ],
};

async function abrirBiblioteca() {
  const usuario = userEvent.setup();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <PaginaServicos intervaloMs={10} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  await usuario.click(await screen.findByRole('button', { name: 'Escolher Biblioteca' }));
  await usuario.click(await screen.findByRole('button', { name: 'Gerar QR' }));
  return usuario;
}

describe('PaginaServicos', () => {
  it('lista os modelos com os campos pedidos', async () => {
    falso.listarModelos = async () => modelos;
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <PaginaServicos intervaloMs={10} />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(await screen.findByRole('heading', { name: 'Biblioteca' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Transporte escolar' })).toBeInTheDocument();
    expect(screen.getByText('Campos pedidos: Nome, Escola')).toBeInTheDocument();
  });

  it('api fora do ar', async () => {
    falso.listarModelos = async () => {
      throw new ApiForaDoAr();
    };
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <PaginaServicos intervaloMs={10} />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(await screen.findByText('api fora do ar')).toBeInTheDocument();
  });

  beforeEach(() => {
    falso.listarModelos = async () => modelos;
    falso.criarPedido = async () => ({ transactionId: 't-1', qr: 'openid4vp://?client_id=x&request_uri=y' });
  });

  it('Gerar QR cria o pedido da api e desenha o QR enquanto a carteira não responde', async () => {
    const pedidos: string[] = [];
    falso.criarPedido = async (m) => {
      pedidos.push(m);
      return { transactionId: 't-1', qr: 'openid4vp://?client_id=x&request_uri=y' };
    };
    let consultas = 0;
    falso.concluirApresentacao = async () => {
      consultas++;
      return { estado: 'pendente' };
    };
    await abrirBiblioteca();
    expect(pedidos).toEqual(['biblioteca']);
    expect(await screen.findByRole('img', { name: 'QR do pedido' })).toBeInTheDocument();
    expect(screen.getByText('Aguardando a carteira…')).toBeInTheDocument();
    await waitFor(() => expect(consultas).toBeGreaterThanOrEqual(3)); // consulta de novo enquanto 202
  });

  it('acesso liberado mostra os campos depois do pendente', async () => {
    const respostas: unknown[] = [
      { estado: 'pendente' },
      { decisao: 'aceita', motivos: [], campos: [{ rotulo: 'Nome', valor: 'Ana Souza' }, { rotulo: 'Escola', valor: 'Escola A' }] },
    ];
    falso.concluirApresentacao = async (m, t) => {
      expect([m, t]).toEqual(['biblioteca', 't-1']);
      return respostas.length > 1 ? respostas.shift() : respostas[0];
    };
    await abrirBiblioteca();
    expect(await screen.findByRole('heading', { name: 'Acesso liberado' })).toBeInTheDocument();
    expect(screen.getByRole('rowheader', { name: 'Nome' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: 'Ana Souza' })).toBeInTheDocument();
  });

  it('acesso negado mostra os motivos', async () => {
    falso.concluirApresentacao = async () => ({ decisao: 'recusada', motivos: ['Credencial revogada pelo emissor.'], campos: [{ rotulo: 'Nome', valor: null }] });
    await abrirBiblioteca();
    expect(await screen.findByRole('heading', { name: 'Acesso negado' })).toBeInTheDocument();
    expect(screen.getByText('Credencial revogada pelo emissor.')).toBeInTheDocument();
  });

  it('502 mostra a mensagem e Novo pedido volta ao Gerar QR', async () => {
    falso.concluirApresentacao = async () => {
      throw new ErroDaApi('Verificador indisponível.');
    };
    const usuario = userEvent.setup();
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <PaginaServicos intervaloMs={10} />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    await usuario.click(await screen.findByRole('button', { name: 'Escolher Biblioteca' }));
    await usuario.click(await screen.findByRole('button', { name: 'Gerar QR' }));
    expect(await screen.findByText('Verificador indisponível.')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /Acesso/ })).not.toBeInTheDocument();
    await usuario.click(screen.getByRole('button', { name: 'Novo pedido' }));
    expect(await screen.findByRole('button', { name: 'Gerar QR' })).toBeInTheDocument();
  });

  it('pedido expirado oferece Gerar outro QR', async () => {
    falso.concluirApresentacao = async () => {
      throw new ErroDaApi('Pedido expirado.');
    };
    const usuario = userEvent.setup();
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <PaginaServicos intervaloMs={10} />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    await usuario.click(await screen.findByRole('button', { name: 'Escolher Biblioteca' }));
    await usuario.click(await screen.findByRole('button', { name: 'Gerar QR' }));
    expect(await screen.findByText(/Pedido expirado\./)).toBeInTheDocument();
    await usuario.click(screen.getByRole('button', { name: 'Gerar outro QR' }));
    expect(await screen.findByRole('button', { name: 'Gerar QR' })).toBeInTheDocument();
  });

  it('erro ao criar o pedido mostra a mensagem e oferece outro QR', async () => {
    falso.criarPedido = async () => {
      throw new ApiForaDoAr();
    };
    const usuario = userEvent.setup();
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <PaginaServicos intervaloMs={10} />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    await usuario.click(await screen.findByRole('button', { name: 'Escolher Biblioteca' }));
    await usuario.click(await screen.findByRole('button', { name: 'Gerar QR' }));
    expect(await screen.findByText(/api fora do ar/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Gerar outro QR' })).toBeInTheDocument();
  });
});
