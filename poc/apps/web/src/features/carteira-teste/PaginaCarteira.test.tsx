import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ErroDaApi, RotaInexistente } from '../../api/cliente';
import { guardarUltimoPedido } from '../../componentes/ultimo-pedido';
import { PaginaCarteira } from './PaginaCarteira';

const falso = vi.hoisted(() => ({
  listarCarteira: vi.fn(),
  obterCredencialCarteira: vi.fn(),
  resgatarNaCarteira: vi.fn(),
  apresentarDaCarteira: vi.fn(),
}));
vi.mock('../../api/cliente', async (original) => ({ ...(await original<typeof import('../../api/cliente')>()), ...falso }));

const RESUMO = {
  id: '11122230370-cd570a8d-f63f-4102-84e3-b07bfd43a2c8',
  tipos: ['VerifiableCredential', 'CredencialEscolar'],
  nome: 'Carla Beatriz Lima',
  cpf: '11122230370',
  numeroMatricula: '2026-000002',
  emissor: 'did:web:emissor.sunbird.test',
  recebidaEm: '2026-12-06T10:00:00.000Z',
};
const CERTIFICADO = {
  type: ['VerifiableCredential', 'CertificadoConclusao'],
  issuer: 'did:web:emissor.sunbird.test',
  issuanceDate: '2026-12-06T10:00:00Z',
  credentialStatus: { type: 'RevocationList2020Status', revocationListIndex: '114050' },
  credentialSubject: {
    nomeCompleto: 'Isabela',
    cpf: '11122230966',
    dataConclusao: '2025-12-12',
    historico: [{ anoLetivo: 2025, serie: '9º ano', escola: 'Escola Municipal Jaraguá', frequencia: '98.8', disciplinas: [{ disciplina: 'Matemática', nota: '8.3' }] }],
  },
};

function renderizar(caminho = '/carteira-teste') {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[caminho]}>
        <Routes>
          <Route path="/carteira-teste" element={<PaginaCarteira />} />
          <Route path="/carteira-teste/:id" element={<PaginaCarteira />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

afterEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
});

describe('carteira de teste', () => {
  it('desligada: mostra o aviso e nenhuma ação', async () => {
    falso.listarCarteira.mockRejectedValue(new RotaInexistente(404));
    renderizar();
    expect(await screen.findByText(/Carteira de teste desligada nesta api\./)).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('lista vazia', async () => {
    falso.listarCarteira.mockResolvedValue({ itens: [] });
    renderizar();
    expect(await screen.findByText('Nenhuma credencial guardada.')).toBeInTheDocument();
  });

  it('resgata e recarrega a lista; erro da api aparece', async () => {
    falso.listarCarteira.mockResolvedValueOnce({ itens: [] }).mockResolvedValue({ itens: [RESUMO] });
    falso.resgatarNaCarteira
      .mockRejectedValueOnce(new ErroDaApi('Link de oferta inválido.'))
      .mockResolvedValue({ id: RESUMO.id, credencial: { type: RESUMO.tipos, credentialSubject: { nomeCompleto: RESUMO.nome } } });
    renderizar();
    const u = userEvent.setup();
    await u.type(await screen.findByLabelText('Link da oferta'), 'openid4vp://x');
    await u.click(screen.getByRole('button', { name: 'Resgatar' }));
    expect(await screen.findByText('Link de oferta inválido.')).toBeInTheDocument();
    await u.click(screen.getByRole('button', { name: 'Resgatar' }));
    expect(await screen.findByText('Credencial recebida: Credencial Escolar de Carla Beatriz Lima.')).toBeInTheDocument();
    const linha = await screen.findByRole('row', { name: /Carla Beatriz Lima/ });
    expect(within(linha).getByText('2026-000002')).toBeInTheDocument();
  });

  it('apresenta com o último pedido já preenchido; tipo errado mostra a mensagem', async () => {
    guardarUltimoPedido('openid4vp://authorize?request_uri=r');
    falso.listarCarteira.mockResolvedValue({ itens: [RESUMO] });
    falso.apresentarDaCarteira
      .mockRejectedValueOnce(new ErroDaApi('A credencial escolhida não atende ao pedido.'))
      .mockResolvedValue({ enviada: true });
    renderizar();
    const u = userEvent.setup();
    expect(await screen.findByLabelText('Link do pedido')).toHaveValue('openid4vp://authorize?request_uri=r');
    await u.selectOptions(screen.getByLabelText('Credencial'), RESUMO.id);
    await u.click(screen.getByRole('button', { name: 'Apresentar' }));
    expect(await screen.findByText('A credencial escolhida não atende ao pedido.')).toBeInTheDocument();
    expect(falso.apresentarDaCarteira).toHaveBeenCalledWith('openid4vp://authorize?request_uri=r', RESUMO.id);
    await u.selectOptions(screen.getByLabelText('Credencial'), '');
    await u.click(screen.getByRole('button', { name: 'Apresentar' }));
    expect(await screen.findByText(/Apresentação enviada/)).toBeInTheDocument();
    expect(falso.apresentarDaCarteira).toHaveBeenLastCalledWith('openid4vp://authorize?request_uri=r', undefined);
  });

  it('último pedido com mais de 5 minutos não é sugerido', async () => {
    guardarUltimoPedido('openid4vp://velho', Date.now() - 6 * 60_000);
    falso.listarCarteira.mockResolvedValue({ itens: [] });
    renderizar();
    expect(await screen.findByLabelText('Link do pedido')).toHaveValue('');
  });

  it('detalhe do certificado: dados com rótulos, histórico em tabela, sem validade, JSON e download', async () => {
    falso.obterCredencialCarteira.mockResolvedValue(CERTIFICADO);
    const criarUrl = vi.fn(() => 'blob:x');
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: criarUrl, revokeObjectURL: vi.fn() }));
    renderizar(`/carteira-teste/${RESUMO.id}`);
    expect(await screen.findByRole('heading', { name: 'Certificado de Conclusão' })).toBeInTheDocument();
    expect(screen.getByText('Data de conclusão')).toBeInTheDocument();
    expect(screen.getByText('12/12/2025')).toBeInTheDocument();
    expect(screen.getByText('111.222.309-66')).toBeInTheDocument();
    expect(screen.getByText('Sem validade')).toBeInTheDocument();
    expect(screen.getByText('114050')).toBeInTheDocument();
    const linha = screen.getByRole('row', { name: /2025/ });
    expect(within(linha).getByText('98.8%')).toBeInTheDocument();
    expect(within(linha).getByText('Matemática: 8.3')).toBeInTheDocument();
    expect(screen.getByText('JSON completo')).toBeInTheDocument();
    const clicar = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    await userEvent.setup().click(screen.getByRole('button', { name: 'Baixar credencial' }));
    expect(clicar).toHaveBeenCalled();
    const blob = (criarUrl.mock.calls[0] as unknown as [Blob])[0];
    expect(JSON.parse(await blob.text())).toEqual(CERTIFICADO);
    vi.unstubAllGlobals();
  });
});
