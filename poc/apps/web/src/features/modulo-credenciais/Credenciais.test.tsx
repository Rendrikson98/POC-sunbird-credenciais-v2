import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PaginaAluno } from './PaginaAluno';

const base = { escola: 'AL-MCZ-01', escolaNome: 'Escola Jaraguá', turma: 'EF6A-M', turmaNome: '6º ano A', etapa: 'EF', frequencias: [], notas: [], conclusao: null };
const detalhe = {
  cpf: '11122233344', nome: 'Júlia Souza', dataNascimento: '2010-03-09',
  matriculas: [
    { ...base, numero: 'M1', anoLetivo: 2025, situacao: 'concluida' },
    { ...base, numero: 'M0', anoLetivo: 2024, situacao: 'ativa' },
  ],
};
const ID = '3f1c1b5e-6c1a-4a53-9a38-1d9f3c0a1b11';
const URI = 'openid-credential-offer://x?y=1';
const emissao = (situacao: string, extra = {}) => ({
  id: ID, tipo: 'escolar', numeroMatricula: 'M0', situacao,
  emitidaEm: '2026-01-01T10:00:00Z', expiraEm: '2026-01-01T10:15:00Z', recebidaEm: null, revogadaEm: null, motivoRevogacao: null, ofertaUri: URI, desatualizada: false, ...extra,
});

type Rotas = Record<string, () => Response>;
function simular(rotas: Rotas) {
  const f = vi.fn(async (url: string, init?: RequestInit) => {
    const r = rotas[`${init?.method ?? 'GET'} ${new URL(url, 'http://x').pathname}`];
    if (!r) throw new TypeError('Failed to fetch');
    return r();
  });
  vi.stubGlobal('fetch', f);
  return f;
}
const comDetalhe = (r: Rotas): Rotas => ({ 'GET /api/alunos/11122233344': () => Response.json(detalhe), ...r });
const lista = (...itens: object[]) => ({ 'GET /api/alunos/11122233344/credenciais': () => Response.json({ itens }) });

function renderizar() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={['/modulo-credenciais/alunos/11122233344']}>
        <Routes><Route path="/modulo-credenciais/alunos/:cpf" element={<PaginaAluno />} /></Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('credenciais do aluno', () => {
  it('sem emissões: texto vazio e botão só na matrícula ativa', async () => {
    simular(comDetalhe(lista()));
    renderizar();
    expect(await screen.findByText('Nenhuma credencial emitida.')).toBeInTheDocument();
    const botao = screen.getByRole('button', { name: 'Emitir Credencial Escolar' });
    expect(screen.getAllByRole('button', { name: 'Emitir Credencial Escolar' })).toHaveLength(1);
    expect(screen.getByRole('region', { name: 'Matrícula M0' })).toContainElement(botao);
  });

  it('com emissão vigente: sem botão, tabela com situação e Ver oferta', async () => {
    simular(comDetalhe(lista(emissao('ofertada'))));
    renderizar();
    expect(await screen.findByText('Aguardando a carteira')).toBeInTheDocument();
    expect(screen.getByText('Credencial Escolar')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Emitir Credencial Escolar' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ver oferta' })).toBeInTheDocument();
  });

  it('emissão expirada libera o botão', async () => {
    simular(comDetalhe(lista(emissao('expirada'))));
    renderizar();
    expect(await screen.findByText('Oferta expirada')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Emitir Credencial Escolar' })).toBeInTheDocument();
  });

  it('emitir abre o painel com QR e link; copiar link usa a área de transferência', async () => {
    let emitida = false;
    const f = simular(comDetalhe({
      'GET /api/alunos/11122233344/credenciais': () => Response.json({ itens: emitida ? [emissao('ofertada')] : [] }),
      'POST /api/credenciais': () => { emitida = true; return Response.json(emissao('ofertada'), { status: 201 }); },
      [`GET /api/credenciais/${ID}`]: () => Response.json(emissao('ofertada')),
    }));
    const u = userEvent.setup();
    const escrever = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText: escrever } });
    renderizar();
    await u.click(await screen.findByRole('button', { name: 'Emitir Credencial Escolar' }));
    expect(await screen.findByRole('img', { name: 'QR da oferta' })).toBeInTheDocument();
    expect(screen.getByLabelText('Link da oferta')).toHaveValue(URI);
    expect(screen.getByText(/Válida até \d{2}\/\d{2}\/\d{4} \d{2}:\d{2}/)).toBeInTheDocument();
    const post = f.mock.calls.find(([, i]) => i?.method === 'POST')!;
    expect(JSON.parse(post[1]!.body as string)).toEqual({ tipo: 'escolar', matricula: 'M0' });
    await u.click(screen.getByRole('button', { name: 'Copiar link' }));
    expect(escrever).toHaveBeenCalledWith(URI);
    expect(await screen.findByRole('button', { name: 'Link copiado' })).toBeInTheDocument();
    await u.click(screen.getByRole('button', { name: 'Fechar' }));
    expect(screen.queryByRole('img', { name: 'QR da oferta' })).not.toBeInTheDocument();
  });

  it('consulta a cada 5 s até a carteira receber', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let recebida = false;
    simular(comDetalhe({
      ...lista(emissao('ofertada')),
      [`GET /api/credenciais/${ID}`]: () => Response.json(recebida ? emissao('recebida', { recebidaEm: '2026-01-01T10:05:00Z' }) : emissao('ofertada')),
    }));
    const u = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderizar();
    await u.click(await screen.findByRole('button', { name: 'Ver oferta' }));
    expect(await screen.findByRole('img', { name: 'QR da oferta' })).toBeInTheDocument();
    recebida = true;
    await vi.advanceTimersByTimeAsync(5100);
    expect(await screen.findByText(/Recebida pela carteira em \d{2}\/\d{2}\/\d{4} \d{2}:\d{2}/)).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: 'QR da oferta' })).not.toBeInTheDocument();
  });

  it('erro 409 mostra a mensagem da api', async () => {
    simular(comDetalhe({
      ...lista(),
      'POST /api/credenciais': () => Response.json({ erro: 'Já existe uma oferta vigente.' }, { status: 409 }),
    }));
    const u = userEvent.setup();
    renderizar();
    await u.click(await screen.findByRole('button', { name: 'Emitir Credencial Escolar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Já existe uma oferta vigente.');
  });

  it('502 do emissor mostra a mensagem da api, não "api fora do ar"', async () => {
    simular(comDetalhe({
      ...lista(),
      'POST /api/credenciais': () => Response.json({ erro: 'Emissor indisponível.' }, { status: 502 }),
    }));
    const u = userEvent.setup();
    renderizar();
    await u.click(await screen.findByRole('button', { name: 'Emitir Credencial Escolar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Emissor indisponível.');
  });

  describe('revogação', () => {
    const REV = `POST /api/credenciais/${ID}/revogacao`;
    const revogada = emissao('revogada', { recebidaEm: '2026-01-01T10:05:00Z', revogadaEm: '2026-01-02T09:30:00Z', motivoRevogacao: 'Emitida por engano' });

    it('Revogar só aparece em recebida', async () => {
      simular(comDetalhe(lista(emissao('ofertada'))));
      renderizar();
      await screen.findByText('Aguardando a carteira');
      expect(screen.queryByRole('button', { name: 'Revogar' })).not.toBeInTheDocument();
    });

    it('cancelar fecha sem chamar a api', async () => {
      const f = simular(comDetalhe(lista(emissao('recebida'))));
      const u = userEvent.setup();
      renderizar();
      await u.click(await screen.findByRole('button', { name: 'Revogar' }));
      expect(screen.getByRole('region', { name: 'Revogar credencial' })).toBeInTheDocument();
      await u.click(screen.getByRole('button', { name: 'Cancelar' }));
      expect(screen.queryByRole('region', { name: 'Revogar credencial' })).not.toBeInTheDocument();
      expect(f.mock.calls.some(([, i]) => i?.method === 'POST')).toBe(false);
    });

    it('confirmar desabilitado com motivo vazio', async () => {
      simular(comDetalhe(lista(emissao('recebida'))));
      const u = userEvent.setup();
      renderizar();
      await u.click(await screen.findByRole('button', { name: 'Revogar' }));
      const painel = within(screen.getByRole('region', { name: 'Revogar credencial' }));
      expect(painel.getByRole('button', { name: 'Revogar' })).toBeDisabled();
      await u.type(painel.getByLabelText('Motivo'), '   ');
      expect(painel.getByRole('button', { name: 'Revogar' })).toBeDisabled();
    });

    it('confirmar envia o motivo, mostra Revogada com data e motivo e libera emitir', async () => {
      let feita = false;
      const f = simular(comDetalhe({
        'GET /api/alunos/11122233344/credenciais': () => Response.json({ itens: [feita ? revogada : emissao('recebida', { recebidaEm: '2026-01-01T10:05:00Z' })] }),
        [REV]: () => { feita = true; return Response.json(revogada); },
      }));
      const u = userEvent.setup();
      renderizar();
      expect(screen.queryByRole('button', { name: 'Emitir Credencial Escolar' })).not.toBeInTheDocument();
      await u.click(await screen.findByRole('button', { name: 'Revogar' }));
      const painel = within(screen.getByRole('region', { name: 'Revogar credencial' }));
      await u.type(painel.getByLabelText('Motivo'), 'Emitida por engano');
      await u.click(painel.getByRole('button', { name: 'Revogar' }));
      expect(await screen.findByText('Revogada')).toBeInTheDocument();
      expect(screen.getByText(/em 02\/01\/2026 \d{2}:\d{2} · Emitida por engano/)).toBeInTheDocument();
      expect(screen.queryByRole('region', { name: 'Revogar credencial' })).not.toBeInTheDocument();
      const post = f.mock.calls.find(([, i]) => i?.method === 'POST')!;
      expect(JSON.parse(post[1]!.body as string)).toEqual({ motivo: 'Emitida por engano' });
      expect(screen.getByRole('button', { name: 'Emitir Credencial Escolar' })).toBeInTheDocument();
    });

    it('409 mostra a mensagem e mantém a confirmação aberta', async () => {
      simular(comDetalhe({
        ...lista(emissao('recebida')),
        [REV]: () => Response.json({ erro: 'Credencial já revogada.' }, { status: 409 }),
      }));
      const u = userEvent.setup();
      renderizar();
      await u.click(await screen.findByRole('button', { name: 'Revogar' }));
      await u.type(screen.getByLabelText('Motivo'), 'x');
      await u.click(within(screen.getByRole('region', { name: 'Revogar credencial' })).getByRole('button', { name: 'Revogar' }));
      expect(await screen.findByRole('alert')).toHaveTextContent('Credencial já revogada.');
      expect(screen.getByRole('region', { name: 'Revogar credencial' })).toBeInTheDocument();
    });
  });

  describe('reemissão', () => {
    const REE = `POST /api/credenciais/${ID}/reemissao`;
    const recebida = emissao('recebida', { recebidaEm: '2026-01-01T10:05:00Z', desatualizada: true });

    it('Substituída tem rótulo próprio e sem ações', async () => {
      simular(comDetalhe(lista(emissao('substituida'))));
      renderizar();
      expect(await screen.findByText('Substituída')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Reemitir' })).not.toBeInTheDocument();
    });

    it('selo e Reemitir na vigente desatualizada; confirmar reemite e atualiza a lista', async () => {
      let feita = false;
      const nova = emissao('ofertada', { id: '4a1c1b5e-6c1a-4a53-9a38-1d9f3c0a1b22' });
      const f = simular(comDetalhe({
        'GET /api/alunos/11122233344/credenciais': () => Response.json({ itens: feita ? [nova, emissao('revogada')] : [recebida] }),
        [REE]: () => { feita = true; return Response.json(nova, { status: 201 }); },
      }));
      renderizar();
      const u = userEvent.setup();
      expect(await screen.findByText('Desatualizada')).toBeInTheDocument();
      await u.click(screen.getByRole('button', { name: 'Reemitir' }));
      const painel = within(screen.getByRole('region', { name: 'Reemitir credencial' }));
      expect(painel.getByText('A credencial na carteira será revogada e uma nova oferta será criada com os dados atuais.')).toBeInTheDocument();
      await u.click(painel.getByRole('button', { name: 'Reemitir' }));
      expect(await screen.findByText('Aguardando a carteira')).toBeInTheDocument();
      expect(screen.queryByText('Desatualizada')).not.toBeInTheDocument();
      expect(screen.queryByRole('region', { name: 'Reemitir credencial' })).not.toBeInTheDocument();
      expect(f.mock.calls.filter(([, i]) => i?.method === 'POST')).toHaveLength(1);
    });

    it('oferta desatualizada usa o texto de oferta', async () => {
      simular(comDetalhe(lista(emissao('ofertada', { desatualizada: true }))));
      renderizar();
      await userEvent.setup().click(await screen.findByRole('button', { name: 'Reemitir' }));
      expect(screen.getByText('A oferta atual deixará de valer e uma nova será criada com os dados atuais.')).toBeInTheDocument();
    });

    it('502 mostra Emissor indisponível. e mantém a confirmação', async () => {
      simular(comDetalhe({ ...lista(recebida), [REE]: () => Response.json({ erro: 'Emissor indisponível.' }, { status: 502 }) }));
      renderizar();
      const u = userEvent.setup();
      await u.click(await screen.findByRole('button', { name: 'Reemitir' }));
      await u.click(within(screen.getByRole('region', { name: 'Reemitir credencial' })).getByRole('button', { name: 'Reemitir' }));
      expect(await screen.findByRole('alert')).toHaveTextContent('Emissor indisponível.');
      expect(screen.getByRole('region', { name: 'Reemitir credencial' })).toBeInTheDocument();
    });
  });

  describe('certificado', () => {
    const concluida = { ...detalhe, matriculas: [{ ...base, numero: 'M1', anoLetivo: 2025, situacao: 'concluida', conclusao: { anoLetivo: 2025, dataConclusao: '2025-12-10' } }] };
    const CERT = '4f1c1b5e-6c1a-4a53-9a38-1d9f3c0a1b22';
    const cert = (extra = {}) => emissao('ofertada', { id: CERT, tipo: 'certificado', numeroMatricula: 'M1', ...extra });
    const rotas = (itens: () => object[], revogacao: string): Rotas => ({
      'GET /api/alunos/11122233344': () => Response.json(concluida),
      'GET /api/alunos/11122233344/credenciais': () => Response.json({ itens: itens() }),
      'POST /api/credenciais': () => Response.json({ ...cert(), revogacao }, { status: 201 }),
      [`GET /api/credenciais/${CERT}`]: () => Response.json(cert()),
    });

    it('botão só na concluída com data de conclusão, e some com certificado vigente', async () => {
      simular(comDetalhe(lista()));
      renderizar();
      await screen.findByText('Nenhuma credencial emitida.');
      expect(screen.queryByRole('button', { name: 'Emitir Certificado de Conclusão' })).not.toBeInTheDocument();
      vi.unstubAllGlobals();
      simular(rotas(() => [cert()], 'nenhuma'));
      renderizar();
      expect(await screen.findAllByText('Certificado de Conclusão')).not.toHaveLength(0);
      expect(screen.queryByRole('button', { name: 'Emitir Certificado de Conclusão' })).not.toBeInTheDocument();
    });

    it('emitir mostra a oferta, a Credencial Escolar revogada e o tipo de cada emissão', async () => {
      let emitido = false;
      const escolar = () => emissao('recebida', { numeroMatricula: 'M1', recebidaEm: '2026-01-01T10:05:00Z' });
      const revogada = emissao('revogada', { numeroMatricula: 'M1', revogadaEm: '2026-01-02T10:00:00Z', motivoRevogacao: 'Certificado de Conclusão emitido' });
      const f = simular({
        ...rotas(() => (emitido ? [revogada, cert()] : [escolar()]), 'revogada'),
        'POST /api/credenciais': () => { emitido = true; return Response.json({ ...cert(), revogacao: 'revogada' }, { status: 201 }); },
      });
      const u = userEvent.setup();
      renderizar();
      await u.click(await screen.findByRole('button', { name: 'Emitir Certificado de Conclusão' }));
      expect(await screen.findByRole('heading', { name: 'Oferta do Certificado de Conclusão' })).toBeInTheDocument();
      expect(JSON.parse(f.mock.calls.find(([, i]) => i?.method === 'POST')![1]!.body as string)).toEqual({ tipo: 'certificado', matricula: 'M1' });
      expect(await screen.findByText('Revogada')).toBeInTheDocument();
      expect(screen.getByText(/Certificado de Conclusão emitido/)).toBeInTheDocument();
      expect(screen.getAllByText('Certificado de Conclusão').length).toBeGreaterThan(0);
      expect(screen.getByText('Credencial Escolar')).toBeInTheDocument();
      expect(screen.queryByText(/ainda precisa ser revogada/)).not.toBeInTheDocument();
    });

    it('revogação pendente avisa para usar Revogar', async () => {
      let emitido = false;
      simular({
        ...rotas(() => (emitido ? [emissao('recebida', { numeroMatricula: 'M1' }), cert()] : []), 'pendente'),
        'POST /api/credenciais': () => { emitido = true; return Response.json({ ...cert(), revogacao: 'pendente' }, { status: 201 }); },
      });
      const u = userEvent.setup();
      renderizar();
      await u.click(await screen.findByRole('button', { name: 'Emitir Certificado de Conclusão' }));
      expect(await screen.findByText(/ainda precisa ser revogada pelo botão "Revogar"/)).toBeInTheDocument();
    });
  });
});

describe('PDF do certificado', () => {
  it('só o certificado recebido tem Ver PDF e Baixar PDF', async () => {
    simular(comDetalhe(lista(
      emissao('recebida', { tipo: 'certificado' }),
      emissao('revogada', { tipo: 'certificado', id: '4f1c1b5e-6c1a-4a53-9a38-1d9f3c0a1b11' }),
      emissao('ofertada', { id: '5f1c1b5e-6c1a-4a53-9a38-1d9f3c0a1b11' }),
      emissao('ofertada', { tipo: 'certificado', id: '6f1c1b5e-6c1a-4a53-9a38-1d9f3c0a1b11' }),
    )));
    renderizar();
    const ver = await screen.findAllByRole('link', { name: 'Ver PDF' });
    expect(ver).toHaveLength(1);
    expect(ver[0]).toHaveAttribute('href', `/api/credenciais/${ID}/pdf`);
    expect(ver[0]).toHaveAttribute('target', '_blank');
    expect(screen.getByRole('link', { name: 'Baixar PDF' })).toHaveAttribute('href', `/api/credenciais/${ID}/pdf?download=1`);
  });
});
