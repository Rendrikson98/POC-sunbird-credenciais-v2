import { describe, expect, it } from 'vitest';
import type { AlunoDetalhado, ConsultaAlunos } from '../portas/consulta-alunos.js';
import { EmissorIndisponivel, type EmissorCredenciais } from '../portas/emissor-credenciais.js';
import type { Emissao, Recebimento, RepositorioCredenciais } from '../portas/repositorio-credenciais.js';
import { listarEmissoesDoAluno, obterEmissao } from './consultar-credenciais.js';

const AGORA = new Date('2026-12-02T12:00:00Z');
const CPF = '52998224725';
const emissao = (sobrescrever: Partial<Emissao> = {}): Emissao => ({
  id: 'e-1', tipo: 'escolar', matriculaId: 'm', numeroMatricula: 'M-1', cpf: CPF, situacao: 'ofertada',
  ofertaUri: 'openid-credential-offer://x', expiraEm: new Date('2026-12-03T12:00:00Z'), emitidaEm: AGORA,
  recebidaEm: null, revogadaEm: null, motivoRevogacao: null, credentialId: null, statusListUrl: null, statusListIndex: null, statusPurpose: null, dados: {}, desatualizada: false,
  ...sobrescrever,
});
const RECEBIMENTO: Recebimento = {
  credentialId: 'c-1', recebidaEm: new Date('2026-12-02T11:00:00Z'),
  statusListUrl: 'https://s/1', statusListIndex: 7, statusPurpose: 'revocation',
};

function montar(e: Emissao | null, recebimento: Recebimento | null | Error, revogarFalha = false) {
  const chamadas: string[] = [];
  const repo = {
    obter: async () => e,
    listarPorCpf: async () => (e ? [e] : []),
    marcarRecebida: async (id: string) => void chamadas.push(`recebida:${id}`),
    marcarExpirada: async (id: string) => void chamadas.push(`expirada:${id}`),
    marcarRevogada: async (id: string, r: { motivo: string }) => (chamadas.push(`revogada:${id}:${r.motivo}`), true),
  } as unknown as RepositorioCredenciais;
  const emissor: EmissorCredenciais = {
    criarOferta: async () => ({ ofertaUri: '' }),
    revogar: async () => {
      chamadas.push('revogar');
      if (revogarFalha) throw new EmissorIndisponivel('HTTP 500');
    },
    buscarRecebimento: async () => {
      chamadas.push('emissor');
      if (recebimento instanceof Error) throw recebimento;
      return recebimento;
    },
  };
  const consulta: ConsultaAlunos = {
    listar: async () => ({ itens: [], total: 0 }),
    detalhar: async (cpf) => (cpf === CPF ? ({ cpf } as AlunoDetalhado) : null),
  };
  return { deps: { repo, consulta, emissor, agora: () => AGORA }, chamadas };
}

describe('obterEmissao / atualizarRecebimento', () => {
  it('emissor com a credencial: marca recebida', async () => {
    const { deps, chamadas } = montar(emissao(), RECEBIMENTO);
    const r = await obterEmissao(deps, 'e-1');
    expect(r).toMatchObject({ situacao: 'recebida', recebidaEm: RECEBIMENTO.recebidaEm, statusListIndex: 7 });
    expect(chamadas).toEqual(['emissor', 'recebida:e-1']);
  });

  it('o emissor é consultado pelo tipo da emissão (certificado como a escolar)', async () => {
    const tipos: string[] = [];
    const { deps } = montar(emissao({ tipo: 'certificado' }), RECEBIMENTO);
    deps.emissor.buscarRecebimento = async (tipo) => (tipos.push(tipo), RECEBIMENTO);
    expect((await obterEmissao(deps, 'e-1'))?.situacao).toBe('recebida');
    expect(tipos).toEqual(['certificado']);
  });

  it('emissor vazio com oferta expirada: marca expirada', async () => {
    const { deps, chamadas } = montar(emissao({ expiraEm: new Date('2026-12-02T11:59:59Z') }), null);
    expect((await obterEmissao(deps, 'e-1'))?.situacao).toBe('expirada');
    expect(chamadas).toEqual(['emissor', 'expirada:e-1']);
  });

  it('emissor vazio no prazo: nada muda', async () => {
    const { deps, chamadas } = montar(emissao(), null);
    expect((await obterEmissao(deps, 'e-1'))?.situacao).toBe('ofertada');
    expect(chamadas).toEqual(['emissor']);
  });

  it('erro do emissor: sai como estava, mesmo expirada', async () => {
    const { deps, chamadas } = montar(
      emissao({ expiraEm: new Date('2026-12-01T00:00:00Z') }),
      new EmissorIndisponivel('HTTP 500'),
    );
    expect((await obterEmissao(deps, 'e-1'))?.situacao).toBe('ofertada');
    expect(chamadas).toEqual(['emissor']);
  });

  it('emissão que não é ofertada não consulta o emissor', async () => {
    const { deps, chamadas } = montar(emissao({ situacao: 'recebida' }), null);
    expect((await obterEmissao(deps, 'e-1'))?.situacao).toBe('recebida');
    expect(chamadas).toEqual([]);
  });

  it('substituída resgatada: revoga no Sunbird RC e fica revogada com o motivo', async () => {
    const { deps, chamadas } = montar(emissao({ situacao: 'substituida' }), RECEBIMENTO);
    expect(await obterEmissao(deps, 'e-1')).toMatchObject({
      situacao: 'revogada', motivoRevogacao: 'Substituída por emissão com dados atualizados.', statusListIndex: 7,
    });
    expect(chamadas).toEqual([
      'emissor', 'revogar', 'recebida:e-1', 'revogada:e-1:Substituída por emissão com dados atualizados.',
    ]);
  });

  it('substituída resgatada com o emissor fora na revogação: continua substituída, nada gravado', async () => {
    const { deps, chamadas } = montar(emissao({ situacao: 'substituida' }), RECEBIMENTO, true);
    expect((await obterEmissao(deps, 'e-1'))?.situacao).toBe('substituida');
    expect(chamadas).toEqual(['emissor', 'revogar']);
  });

  it('substituída não resgatada: continua substituída; vencida nem consulta o emissor', async () => {
    const a = montar(emissao({ situacao: 'substituida' }), null);
    expect((await obterEmissao(a.deps, 'e-1'))?.situacao).toBe('substituida');
    expect(a.chamadas).toEqual(['emissor']);
    const b = montar(emissao({ situacao: 'substituida', expiraEm: new Date('2026-12-01T00:00:00Z') }), RECEBIMENTO);
    expect((await obterEmissao(b.deps, 'e-1'))?.situacao).toBe('substituida');
    expect(b.chamadas).toEqual([]);
  });

  it('id inexistente: null', async () => {
    expect(await obterEmissao(montar(null, null).deps, 'x')).toBeNull();
  });
});

describe('listarEmissoesDoAluno', () => {
  it('CPF inválido, aluno inexistente e lista com atualização', async () => {
    const { deps } = montar(emissao(), RECEBIMENTO);
    expect(await listarEmissoesDoAluno(deps, '123')).toEqual({ tipo: 'invalido' });
    expect(await listarEmissoesDoAluno(deps, '111.444.777-35')).toEqual({ tipo: 'inexistente' });
    const r = await listarEmissoesDoAluno(deps, '529.982.247-25');
    expect(r).toMatchObject({ tipo: 'ok', emissoes: [{ situacao: 'recebida' }] });
  });

  it('aluno sem emissões: lista vazia', async () => {
    expect(await listarEmissoesDoAluno(montar(null, null).deps, CPF)).toEqual({ tipo: 'ok', emissoes: [] });
  });
});
