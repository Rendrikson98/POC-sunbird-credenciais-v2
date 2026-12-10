import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PaginaValidacao } from './PaginaValidacao';

const ID = '3f1c1b5e-6c1a-4a53-9a38-1d9f3c0a1b11';
const dados = {
  nomeCompleto: 'Júlia Souza', cpf: '***.222.333-**', escola: 'Escola Jaraguá', municipio: 'Maceió', estado: 'AL',
  etapa: 'EF', serie: '9º ano', anoLetivo: 2025, dataConclusao: '2025-12-15',
};

function simular(resposta: () => Response) {
  const f = vi.fn(async () => resposta());
  vi.stubGlobal('fetch', f);
  return f;
}
function renderizar(caminho: string) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[caminho]}>
        <Routes>
          <Route path="/validar" element={<PaginaValidacao />} />
          <Route path="/validar/:id" element={<PaginaValidacao />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
const enviar = async (conteudo: string) => {
  const u = userEvent.setup();
  await u.upload(screen.getByLabelText(/Arquivo da credencial/), new File([conteudo], 'c.json', { type: 'application/json' }));
  await u.click(screen.getByRole('button', { name: 'Validar' }));
};

afterEach(() => vi.unstubAllGlobals());

describe('validação por id', () => {
  it('válido mostra selo, dados com CPF mascarado, emissor e datas dd/mm/aaaa, sem links', async () => {
    simular(() => Response.json({ situacao: 'valido', tipo: 'certificado', emissor: 'Secretaria de Educação', emitidoEm: '2026-01-05T10:00:00Z', dados }));
    renderizar(`/validar/${ID}`);
    expect(await screen.findByText('Certificado válido')).toBeInTheDocument();
    expect(screen.getByText('***.222.333-**')).toBeInTheDocument();
    expect(screen.getByText('Júlia Souza')).toBeInTheDocument();
    expect(screen.getByText('15/12/2025')).toBeInTheDocument();
    expect(screen.getByText(/Secretaria de Educação · emitido em 05\/01\/2026/)).toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('o id do QR é o credentialId did:rcw e vai codificado para a api', async () => {
    const f = simular(() => Response.json({ situacao: 'valido', dados }));
    renderizar('/validar/did:rcw:abc-123');
    expect(await screen.findByText('Certificado válido')).toBeInTheDocument();
    expect(String((f.mock.calls as unknown[][])[0]?.[0])).toContain('/validacao/did%3Arcw%3Aabc-123');
  });

  it('revogado mostra a data', async () => {
    simular(() => Response.json({ situacao: 'revogado', revogadaEm: '2026-02-03T10:00:00Z', dados }));
    renderizar(`/validar/${ID}`);
    expect(await screen.findByText('Certificado revogado em 03/02/2026')).toBeInTheDocument();
  });

  it('não encontrado', async () => {
    simular(() => Response.json({ situacao: 'nao_encontrado' }));
    renderizar(`/validar/${ID}`);
    expect(await screen.findByText('Certificado não encontrado')).toBeInTheDocument();
  });

  it('indeterminado e api fora do ar', async () => {
    simular(() => Response.json({ situacao: 'indeterminado' }));
    renderizar(`/validar/${ID}`);
    expect(await screen.findByText('Não foi possível confirmar a situação do certificado.')).toBeInTheDocument();
  });

  it('api fora do ar', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }));
    renderizar(`/validar/${ID}`);
    expect(await screen.findByText('Não foi possível confirmar a situação do certificado.')).toBeInTheDocument();
  });
});

describe('validação pelo arquivo', () => {
  it('não reconhecido', async () => {
    const f = simular(() => Response.json({ situacao: 'nao_reconhecido' }));
    renderizar('/validar');
    await enviar('{"a":1}');
    expect(await screen.findByText('Certificado não reconhecido')).toBeInTheDocument();
    expect(JSON.parse((f.mock.calls[0] as unknown as [string, RequestInit])[1].body as string)).toEqual({ credencial: { a: 1 } });
  });

  it('arquivo que não é JSON não chama a api', async () => {
    const f = simular(() => Response.json({ situacao: 'valido' }));
    renderizar('/validar');
    await enviar('isto não é json');
    expect(await screen.findByRole('alert')).toHaveTextContent('O arquivo não é uma credencial.');
    expect(f).not.toHaveBeenCalled();
  });

  it('502 mostra que não foi possível confirmar', async () => {
    simular(() => Response.json({ erro: 'Verificador indisponível.' }, { status: 502 }));
    renderizar('/validar');
    await enviar('{"a":1}');
    expect(await screen.findByText('Não foi possível confirmar a situação do certificado.')).toBeInTheDocument();
  });
});
