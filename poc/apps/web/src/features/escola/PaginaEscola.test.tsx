import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiForaDoAr, ErroDaApi } from '../../api/cliente';
import { PaginaEscola } from './PaginaEscola';

type F = (...a: never[]) => Promise<unknown>;
const falso = vi.hoisted(() => ({
  obterCatalogo: undefined as unknown as F,
  listarAlunos: undefined as unknown as F,
  matricularManual: undefined as unknown as F,
  criarPedidoTransferencia: undefined as unknown as F,
  conferirTransferencia: undefined as unknown as F,
  confirmarTransferencia: undefined as unknown as F,
  criarPedidoCertificado: undefined as unknown as F,
  conferirPorCertificado: undefined as unknown as F,
  confirmarPorCertificado: undefined as unknown as F,
}));
vi.mock('../../api/cliente', async (original) => ({
  ...(await original<typeof import('../../api/cliente')>()),
  obterCatalogo: (...a: never[]) => falso.obterCatalogo(...a),
  listarAlunos: (...a: never[]) => falso.listarAlunos(...a),
  matricularManual: (...a: never[]) => falso.matricularManual(...a),
  criarPedidoTransferencia: (...a: never[]) => falso.criarPedidoTransferencia(...a),
  conferirTransferencia: (...a: never[]) => falso.conferirTransferencia(...a),
  confirmarTransferencia: (...a: never[]) => falso.confirmarTransferencia(...a),
  criarPedidoCertificado: (...a: never[]) => falso.criarPedidoCertificado(...a),
  conferirPorCertificado: (...a: never[]) => falso.conferirPorCertificado(...a),
  confirmarPorCertificado: (...a: never[]) => falso.confirmarPorCertificado(...a),
}));

const catalogo = {
  estados: [],
  municipios: [],
  etapas: [],
  escolas: [{ cod: 'E1', nome: 'Escola Um', municipio: 'M', uf: 'AL', etapas: ['EF'] }],
  turmas: [
    { cod: 'T1', escola: 'E1', etapa: 'EF', serie: 6, serieNome: '6º ano', letra: 'A', turno: 'M', turnoNome: 'Manhã', nome: '6º ano A' },
    { cod: 'T2', escola: 'E1', etapa: 'EF', serie: 6, serieNome: '6º ano', letra: 'B', turno: 'T', turnoNome: 'Tarde', nome: '6º ano B' },
    { cod: 'T9', escola: 'E2', etapa: 'EF', serie: 6, serieNome: '6º ano', letra: 'A', turno: 'M', turnoNome: 'Manhã', nome: 'Outra escola' },
  ],
};
const lista = (itens: unknown[]) => ({ itens, total: itens.length, pagina: 1, tamanho: 50 });
const ana = {
  cpf: '12345678901', nome: 'Ana Souza', dataNascimento: '2012-01-01', credencialEscolar: null, credencialEscolarDesatualizada: false,
  matriculaAtual: { numero: 'M-1', escola: 'E1', escolaNome: 'Escola Um', turma: 'T1', turmaNome: '6º ano A', anoLetivo: 2026, situacao: 'ativa' },
};
const aceita = {
  decisao: 'aceita', motivos: [], campos: [{ rotulo: 'Nome', valor: 'Bia Lima' }],
  origem: { numero: 'M-9', escola: 'Escola Dois', turma: '5º ano A', anoLetivo: 2025 },
  turmas: [{ cod: 'T1', nome: '6º ano A', turno: 'M' }, { cod: 'T2', nome: '6º ano B', turno: 'T' }], sugerida: 'T2',
};
const aceitaCert = {
  ...aceita, origem: { numero: 'M-9', escola: 'Escola Dois', turma: '9º ano A', anoLetivo: 2025, etapa: 'Ensino Fundamental', serie: '9º ano' }, anoLetivo: 2026,
};

async function abrir() {
  const usuario = userEvent.setup();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <PaginaEscola intervaloMs={10} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  await screen.findByRole('option', { name: 'Escola Um' });
  await usuario.selectOptions(screen.getByRole('combobox', { name: 'Escola' }), 'E1');
  return usuario;
}

beforeEach(() => {
  falso.obterCatalogo = async () => catalogo;
  falso.listarAlunos = async () => lista([ana]);
  falso.criarPedidoTransferencia = async () => ({ transactionId: 't-1', qr: 'openid4vp://?client_id=x&request_uri=y' });
  falso.criarPedidoCertificado = async () => ({ transactionId: 't-1', qr: 'openid4vp://?client_id=x&request_uri=y' });
});

describe('PaginaEscola', () => {
  it('lista as matrículas ativas da escola escolhida', async () => {
    const chamadas: unknown[] = [];
    falso.listarAlunos = async (...a) => (chamadas.push(a[0]), lista([ana]));
    await abrir();
    const linha = (await screen.findByRole('cell', { name: 'Ana Souza' })).closest('tr')!;
    expect(within(linha).getByText('123.456.789-01')).toBeInTheDocument();
    expect(within(linha).getByText('M-1')).toBeInTheDocument();
    expect(chamadas[0]).toEqual({ escola: 'E1', situacao: 'ativa' });
  });

  it('api fora do ar', async () => {
    falso.listarAlunos = async () => {
      throw new ApiForaDoAr();
    };
    await abrir();
    expect(await screen.findByText('api fora do ar')).toBeInTheDocument();
  });

  it('cria a matrícula, mostra o número e mantém o formulário quando a api recusa', async () => {
    const enviados: unknown[] = [];
    falso.matricularManual = async (...a) => {
      enviados.push(a[0]);
      if (enviados.length === 1) throw new ErroDaApi('O aluno já tem matrícula ativa em 2026. Use a transferência.');
      return { numero: 'M-77', escola: 'E1', turma: 'T1', anoLetivo: 2026, situacao: 'ativa' };
    };
    const usuario = await abrir();
    await usuario.click(await screen.findByRole('button', { name: 'Nova matrícula' }));
    expect(screen.queryByRole('option', { name: 'Outra escola' })).not.toBeInTheDocument();
    await usuario.type(screen.getByLabelText('CPF'), '98765432100');
    await usuario.type(screen.getByLabelText('Nome'), 'Caio Dias');
    await usuario.type(screen.getByLabelText('Data de nascimento'), '2012-05-06');
    await usuario.selectOptions(screen.getByLabelText('Turma'), 'T1');
    await usuario.click(screen.getByRole('button', { name: 'Salvar matrícula' }));
    expect(await screen.findByText('O aluno já tem matrícula ativa em 2026. Use a transferência.')).toBeInTheDocument();
    expect(screen.getByLabelText('Nome')).toHaveValue('Caio Dias');
    await usuario.click(screen.getByRole('button', { name: 'Salvar matrícula' }));
    expect(await screen.findByText('Matrícula M-77 criada.')).toBeInTheDocument();
    expect(enviados[1]).toMatchObject({ escola: 'E1', turma: 'T1', cpf: '98765432100', anoLetivo: new Date().getFullYear() });
  });

  async function receber() {
    const usuario = await abrir();
    await usuario.click(await screen.findByRole('button', { name: 'Matrícula por transferência' }));
    await usuario.click(await screen.findByRole('button', { name: 'Gerar QR' }));
    return usuario;
  }

  it('mostra o QR e espera a carteira até a conferência sair de pendente', async () => {
    const respostas: unknown[] = [{ estado: 'pendente' }, { estado: 'pendente' }, aceita];
    const corpos: unknown[] = [];
    falso.conferirTransferencia = async (...a) => (corpos.push(a[0]), respostas.shift());
    await receber();
    expect(screen.getByRole('img', { name: 'QR do pedido' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Aguardando a carteira');
    expect(await screen.findByLabelText('Turma')).toHaveValue('T2');
    expect(corpos[0]).toEqual({ escola: 'E1', transactionId: 't-1' });
    expect(corpos).toHaveLength(3);
  });

  it('pedido expirado oferece outro QR', async () => {
    falso.conferirTransferencia = async () => {
      throw new ErroDaApi('Pedido expirado.');
    };
    const usuario = await receber();
    expect(await screen.findByText('Pedido expirado.')).toBeInTheDocument();
    await usuario.click(screen.getByRole('button', { name: 'Gerar outro QR' }));
    expect(screen.getByRole('button', { name: 'Gerar QR' })).toBeInTheDocument();
  });

  it('conferência aceita traz a turma sugerida marcada', async () => {
    falso.conferirTransferencia = async () => aceita;
    await receber();
    expect(await screen.findByLabelText('Turma')).toHaveValue('T2');
    expect(screen.getByText(/M-9/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Confirmar matrícula' })).toBeInTheDocument();
  });

  it('conferência recusada mostra os motivos', async () => {
    falso.conferirTransferencia = async () => ({ ...aceita, decisao: 'recusada', motivos: ['Credencial revogada pelo emissor.'], origem: null, turmas: [], sugerida: null });
    const usuario = await receber();
    expect(await screen.findByRole('heading', { name: 'Transferência recusada' })).toBeInTheDocument();
    expect(screen.getByText('Credencial revogada pelo emissor.')).toBeInTheDocument();
    await usuario.click(screen.getByRole('button', { name: 'Novo pedido' }));
    expect(screen.getByRole('button', { name: 'Gerar QR' })).toBeInTheDocument();
  });

  it('confirmação com revogação pendente avisa; recusa da api vira mensagem', async () => {
    falso.conferirTransferencia = async () => aceita;
    let n = 0;
    falso.confirmarTransferencia = async (...a) => {
      expect(a[0]).toEqual({ escola: 'E1', transactionId: 't-1', turma: 'T2' });
      if (++n === 1) throw new ErroDaApi('Verificador indisponível.');
      return { matricula: { numero: 'M-80', escola: 'E1', turma: 'T2', anoLetivo: 2026, situacao: 'ativa' }, origem: { numero: 'M-9', situacao: 'transferida' }, revogacao: 'pendente' };
    };
    const usuario = await receber();
    await usuario.click(await screen.findByRole('button', { name: 'Confirmar matrícula' }));
    expect(await screen.findByText('Verificador indisponível.')).toBeInTheDocument();
    await usuario.click(screen.getByRole('button', { name: 'Confirmar matrícula' }));
    expect(await screen.findByText(/Matrícula M-80 criada/)).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('ainda precisa ser revogada no módulo de credenciais');
  });

  describe('matrícula com certificado', () => {
    async function receberCert() {
      const usuario = await abrir();
      await usuario.click(await screen.findByRole('button', { name: 'Matrícula com certificado' }));
      await usuario.click(await screen.findByRole('button', { name: 'Gerar QR' }));
      return usuario;
    }

    it('aceita: série concluída, ano letivo e turma sugerida marcada; confirma e mostra o número', async () => {
      falso.conferirPorCertificado = async () => aceitaCert;
      falso.confirmarPorCertificado = async (...a) => {
        expect(a[0]).toEqual({ escola: 'E1', transactionId: 't-1', turma: 'T2' });
        return { numero: 'M-90', escola: 'E1', turma: 'T2', anoLetivo: 2026, situacao: 'ativa' };
      };
      const usuario = await receberCert();
      expect(await screen.findByLabelText('Turma')).toHaveValue('T2');
      expect(screen.getByText(/9º ano do Ensino Fundamental/)).toBeInTheDocument();
      expect(screen.getByText(/Ano letivo da nova matrícula: 2026/)).toBeInTheDocument();
      await usuario.click(screen.getByRole('button', { name: 'Confirmar matrícula' }));
      expect(await screen.findByText(/Matrícula M-90 criada/)).toBeInTheDocument();
    });

    it('recusada mostra os motivos e Novo pedido volta ao QR; recusa da api vira mensagem', async () => {
      falso.conferirPorCertificado = async () => ({ ...aceitaCert, decisao: 'recusada', motivos: ['Credencial revogada pelo emissor.'], origem: null, anoLetivo: null, turmas: [], sugerida: null });
      const usuario = await receberCert();
      expect(await screen.findByRole('heading', { name: 'Matrícula recusada' })).toBeInTheDocument();
      expect(screen.getByText('Credencial revogada pelo emissor.')).toBeInTheDocument();
      await usuario.click(screen.getByRole('button', { name: 'Novo pedido' }));
      expect(screen.getByRole('button', { name: 'Gerar QR' })).toBeInTheDocument();
    });

    it('erro da api na confirmação aparece como mensagem', async () => {
      falso.conferirPorCertificado = async () => aceitaCert;
      falso.confirmarPorCertificado = async () => { throw new ErroDaApi('Aluno já matriculado.'); };
      const usuario = await receberCert();
      await usuario.click(await screen.findByRole('button', { name: 'Confirmar matrícula' }));
      expect(await screen.findByText('Aluno já matriculado.')).toBeInTheDocument();
    });
  });
});
