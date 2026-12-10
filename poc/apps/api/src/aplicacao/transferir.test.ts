import { describe, expect, it } from 'vitest';
import { EmissorIndisponivel, type EmissorCredenciais } from '../portas/emissor-credenciais.js';
import type { Emissao, MatriculaParaEmissao, Recebimento, RepositorioCredenciais } from '../portas/repositorio-credenciais.js';
import type { RepositorioMatriculas, ResultadoTransferir } from '../portas/repositorio-matriculas.js';
import { VerificadorIndisponivel, type ResultadoVerificacao } from '../portas/verificador-apresentacoes.js';
import { confirmarTransferencia, conferirTransferencia, criarPedidoTransferencia } from './transferir.js';

const EMISSOR = 'did:web:emissor.sunbird.test';
const AGORA = new Date('2026-06-01T12:00:00Z');
const ORIGEM: MatriculaParaEmissao = {
  id: 'm-origem', numero: '2026-000007', cpf: '52998224725', escola: 'AL-MCZ-01', turma: 'EF5B-T', anoLetivo: 2026, situacao: 'ativa', dataConclusao: null,
};
const SUJEITO = {
  nomeCompleto: 'Ana', cpf: ORIGEM.cpf, dataNascimento: '2012-03-04', numeroMatricula: ORIGEM.numero, escola: 'Escola Municipal Jaraguá',
  etapa: 'Ensino Fundamental', serie: '5º ano', turma: '5º ano B (tarde)', turno: 'Tarde', anoLetivo: 2026, situacaoMatricula: 'ATIVA',
};
const resultado = (o: { revogada?: boolean } = {}): ResultadoVerificacao => ({
  credenciais: [
    {
      credencial: {
        issuer: EMISSOR,
        type: ['VerifiableCredential', 'CredencialEscolar'],
        validUntil: '2026-12-31T23:59:59Z',
        credentialSubject: SUJEITO,
      },
      assinaturaValida: true,
      titularValido: true,
      validadeOk: true,
      revogacao: { valida: !o.revogada, erro: false },
    },
  ],
});
const emissao = (o: Partial<Emissao> = {}): Emissao => ({
  id: 'e-1', tipo: 'escolar', matriculaId: ORIGEM.id, numeroMatricula: ORIGEM.numero, cpf: ORIGEM.cpf, situacao: 'recebida',
  ofertaUri: 'x', expiraEm: AGORA, emitidaEm: AGORA, recebidaEm: AGORA, revogadaEm: null, motivoRevogacao: null, credentialId: 'c',
  statusListUrl: 'https://s/l', statusListIndex: 1, statusPurpose: 'revocation', dados: {}, desatualizada: false, ...o,
});

interface Opcoes {
  verifica?: () => Promise<ResultadoVerificacao | 'pendente' | null>;
  criaPedido?: (dcql: Record<string, unknown>) => Promise<{ transactionId: string; qr: string }>;
  origem?: MatriculaParaEmissao | null;
  emissoes?: Emissao[];
  emissorFalha?: boolean;
  ledger?: Recebimento | null;
  transferir?: ResultadoTransferir;
}
function montar(o: Opcoes = {}) {
  const eventos: string[] = [];
  const deps = {
    verificador: {
      resultado: o.verifica ?? (async () => resultado()),
      criarPedido: o.criaPedido ?? (async () => ({ transactionId: 'tx', qr: 'openid4vp://x' })),
    },
    emissorConfiavel: EMISSOR,
    agora: () => AGORA,
    credenciais: {
      matriculaPorNumero: async () => (o.origem === undefined ? ORIGEM : o.origem),
      listarPorCpf: async () => o.emissoes ?? [],
      obter: async () => (o.emissoes ?? [])[0] ?? null,
      marcarRecebida: async () => void eventos.push('recebida'),
      marcarSubstituida: async () => true,
      marcarRevogada: async (_: string, r: { motivo: string }) => {
        eventos.push(`revogada:${r.motivo}`);
        return true;
      },
    } as unknown as RepositorioCredenciais,
    matriculas: {
      transferir: async (p: unknown) => {
        eventos.push(`transferir:${JSON.stringify(p)}`);
        return o.transferir ?? { tipo: 'ok', numero: '2026-000099' };
      },
    } as unknown as RepositorioMatriculas,
    emissor: {
      buscarRecebimento: async () => o.ledger ?? null,
      revogar: async () => {
        eventos.push('emissor');
        if (o.emissorFalha) throw new EmissorIndisponivel('HTTP 500');
      },
    } as unknown as EmissorCredenciais,
    aoMatricular: async () => void eventos.push('gancho'),
    registrarErro: () => {},
  };
  return { deps, eventos };
}

describe('criarPedidoTransferencia', () => {
  it('cria o pedido com a consulta do modelo de transferência', async () => {
    let dcql: { credentials: { claims: unknown[] }[] } | undefined;
    const { deps } = montar({ criaPedido: async (d) => ((dcql = d as unknown as typeof dcql), { transactionId: 'tx', qr: 'openid4vp://x' }) });
    expect(await criarPedidoTransferencia(deps)('AL-ARA-02')).toEqual({ tipo: 'ok', transactionId: 'tx', qr: 'openid4vp://x' });
    expect(dcql?.credentials[0]?.claims.length).toBeGreaterThanOrEqual(11);
  });

  it('escola fora do catálogo e verificador fora do ar', async () => {
    expect(await criarPedidoTransferencia(montar().deps)('XX')).toEqual({ tipo: 'escola-inexistente' });
    const fora = montar({
      criaPedido: async () => {
        throw new VerificadorIndisponivel('x');
      },
    });
    expect(await criarPedidoTransferencia(fora.deps)('AL-ARA-02')).toEqual({ tipo: 'verificador-indisponivel' });
  });
});

describe('conferirTransferencia', () => {
  it('recusa do verificador (ex.: revogada de verdade): campos vazios, sem origem', async () => {
    const { deps } = montar({ verifica: async () => ({ credenciais: [], recusa: 'Credencial revogada pelo emissor.' }) });
    const r = await conferirTransferencia(deps)('AL-ARA-02', 't');
    expect(r).toMatchObject({ tipo: 'ok', origem: null, turmas: [], sugerida: null, avaliacao: { decisao: 'recusada', motivos: ['Credencial revogada pelo emissor.'] } });
  });

  it('aceita, com a origem, as turmas e a sugerida, sem gravar', async () => {
    const { deps, eventos } = montar();
    const r = await conferirTransferencia(deps)('al-ara-02', 't');
    expect(r).toMatchObject({ tipo: 'ok', avaliacao: { decisao: 'aceita', motivos: [] }, origem: ORIGEM, sugerida: 'EF5B-T' });
    expect(r.tipo === 'ok' && r.turmas.map((t) => t.cod)).toEqual(['EF5A-M', 'EF5B-T']);
    expect(eventos).toEqual([]);
  });

  it('recusa credencial revogada e mesma escola', async () => {
    const { deps } = montar({ verifica: async () => resultado({ revogada: true }) });
    const r = await conferirTransferencia(deps)('AL-MCZ-01', 't');
    expect(r.tipo === 'ok' && r.avaliacao.motivos).toEqual([
      'Credencial revogada pelo emissor.',
      'O aluno já está matriculado nesta escola.',
    ]);
  });

  it('origem inexistente e inativa', async () => {
    const a = await conferirTransferencia(montar({ origem: null }).deps)('AL-ARA-02', 't');
    expect(a.tipo === 'ok' && a.avaliacao.motivos).toEqual(['Matrícula de origem não encontrada.']);
    const b = await conferirTransferencia(montar({ origem: { ...ORIGEM, situacao: 'transferida' } }).deps)('AL-ARA-02', 't');
    expect(b.tipo === 'ok' && b.avaliacao.motivos).toEqual(['A matrícula de origem não está ativa.']);
  });

  it('escola fora do catálogo, transação desconhecida e verificador fora', async () => {
    expect(await conferirTransferencia(montar().deps)('XX', 't')).toEqual({ tipo: 'escola-inexistente' });
    expect(await conferirTransferencia(montar({ verifica: async () => null }).deps)('AL-ARA-02', 't')).toEqual({ tipo: 'expirado' });
    expect(await conferirTransferencia(montar({ verifica: async () => 'pendente' }).deps)('AL-ARA-02', 't')).toEqual({ tipo: 'pendente' });
    const fora = montar({
      verifica: async () => {
        throw new VerificadorIndisponivel('x');
      },
    });
    expect(await conferirTransferencia(fora.deps)('AL-ARA-02', 't')).toEqual({ tipo: 'verificador-indisponivel' });
  });
});

describe('confirmarTransferencia', () => {
  it('revogada: grava antes de revogar, com o motivo, e chama o gancho', async () => {
    const { deps, eventos } = montar({ emissoes: [emissao()] });
    const r = await confirmarTransferencia(deps)('AL-ARA-02', 't', 'ef5b-t');
    expect(r).toEqual({
      tipo: 'ok',
      matricula: { numero: '2026-000099', escola: 'AL-ARA-02', turma: 'EF5B-T', anoLetivo: 2026 },
      origem: { numero: ORIGEM.numero },
      revogacao: 'revogada',
    });
    expect(eventos).toEqual([
      'transferir:{"origemId":"m-origem","escola":"AL-ARA-02","turma":"EF5B-T","anoLetivo":2026}',
      'emissor',
      'revogada:Transferência para Escola Municipal Rio Coruripe',
      'gancho',
    ]);
  });

  it('Emissor fora do ar: revogação pendente, e a transferência fica gravada', async () => {
    const { deps, eventos } = montar({ emissoes: [emissao()], emissorFalha: true });
    const r = await confirmarTransferencia(deps)('AL-ARA-02', 't', 'EF5A-M');
    expect(r).toMatchObject({ tipo: 'ok', revogacao: 'pendente' });
    expect(eventos).toContain('gancho');
  });

  it('oferta já resgatada pela carteira vira recebida e é revogada', async () => {
    const ledger = { credentialId: 'c', recebidaEm: AGORA, statusListUrl: 'https://s/l', statusListIndex: 1, statusPurpose: 'revocation' };
    const { deps, eventos } = montar({ emissoes: [emissao({ situacao: 'ofertada', statusListUrl: null })], ledger });
    expect(await confirmarTransferencia(deps)('AL-ARA-02', 't', 'EF5B-T')).toMatchObject({ tipo: 'ok', revogacao: 'revogada' });
    expect(eventos.slice(0, 2).map((e) => e.split(':')[0])).toEqual(['recebida', 'transferir']);
  });

  it('sem credencial recebida: nenhuma', async () => {
    const { deps } = montar({ emissoes: [emissao({ situacao: 'ofertada' }), emissao({ situacao: 'revogada' })] });
    expect(await confirmarTransferencia(deps)('AL-ARA-02', 't', 'EF5B-T')).toMatchObject({ tipo: 'ok', revogacao: 'nenhuma' });
  });

  it('recusada ou turma fora da lista: nada é gravado', async () => {
    const a = montar({ origem: { ...ORIGEM, situacao: 'transferida' } });
    expect(await confirmarTransferencia(a.deps)('AL-ARA-02', 't', 'EF5B-T')).toEqual({
      tipo: 'recusada',
      motivos: ['A matrícula de origem não está ativa.'],
    });
    const b = montar();
    expect(await confirmarTransferencia(b.deps)('AL-ARA-02', 't', 'EM1A-M')).toEqual({ tipo: 'turma-invalida' });
    expect(a.eventos.concat(b.eventos)).toEqual([]);
  });

  it('segunda confirmação (origem já inativa no banco na corrida) é recusada sem revogar', async () => {
    const { deps, eventos } = montar({ transferir: { tipo: 'origem-inativa' }, emissoes: [emissao()] });
    expect(await confirmarTransferencia(deps)('AL-ARA-02', 't', 'EF5B-T')).toEqual({
      tipo: 'recusada',
      motivos: ['A matrícula de origem não está ativa.'],
    });
    expect(eventos.filter((e) => !e.startsWith('transferir'))).toEqual([]);
  });

  it('apresentação pendente ou expirada: nada é gravado', async () => {
    const a = montar({ verifica: async () => 'pendente' });
    expect(await confirmarTransferencia(a.deps)('AL-ARA-02', 't', 'EF5B-T')).toEqual({ tipo: 'pendente' });
    const b = montar({ verifica: async () => null });
    expect(await confirmarTransferencia(b.deps)('AL-ARA-02', 't', 'EF5B-T')).toEqual({ tipo: 'expirado' });
    expect(a.eventos.concat(b.eventos)).toEqual([]);
  });

  it('verificador fora do ar: nada é gravado', async () => {
    const { deps, eventos } = montar({
      verifica: async () => {
        throw new VerificadorIndisponivel('x');
      },
    });
    expect(await confirmarTransferencia(deps)('AL-ARA-02', 't', 'EF5B-T')).toEqual({ tipo: 'verificador-indisponivel' });
    expect(eventos).toEqual([]);
  });
});
