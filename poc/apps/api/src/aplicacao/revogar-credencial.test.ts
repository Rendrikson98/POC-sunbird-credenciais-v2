import { describe, expect, it } from 'vitest';
import { EmissorIndisponivel, type EmissorCredenciais } from '../portas/emissor-credenciais.js';
import type { Emissao, Recebimento, RepositorioCredenciais } from '../portas/repositorio-credenciais.js';
import { revogarCredencial } from './revogar-credencial.js';

const AGORA = new Date('2026-12-02T12:00:00Z');
const emissao = (o: Partial<Emissao> = {}): Emissao => ({
  id: 'e-1', tipo: 'escolar', matriculaId: 'm', numeroMatricula: 'M-1', cpf: '52998224725', situacao: 'recebida',
  ofertaUri: 'x', expiraEm: new Date('2026-12-03T12:00:00Z'), emitidaEm: AGORA, recebidaEm: AGORA,
  revogadaEm: null, motivoRevogacao: null, credentialId: 'c', statusListUrl: 'https://s/lista-1', statusListIndex: 7,
  statusPurpose: 'revocation', dados: {}, desatualizada: false, ...o,
});
const RECEBIMENTO: Recebimento = {
  credentialId: 'c', recebidaEm: AGORA, statusListUrl: 'https://s/lista-1', statusListIndex: 7, statusPurpose: 'revocation',
};

function montar(e: Emissao | null, o: { emissorFalha?: boolean; marcar?: boolean; ledger?: Recebimento | null } = {}) {
  const chamadas: string[] = [];
  const repo = {
    obter: async () => e,
    marcarRecebida: async () => void chamadas.push('recebida'),
    marcarExpirada: async () => void chamadas.push('expirada'),
    marcarRevogada: async (_: string, r: { motivo: string }) => {
      chamadas.push(`revogada:${r.motivo}`);
      return o.marcar ?? true;
    },
  } as unknown as RepositorioCredenciais;
  const emissor = {
    buscarRecebimento: async () => o.ledger ?? null,
    revogar: async (r: { credentialId: string; statusListIndex: number | null }) => {
      chamadas.push(`emissor:${r.credentialId}:${r.statusListIndex}`);
      if (o.emissorFalha) throw new EmissorIndisponivel('HTTP 500');
    },
  } as unknown as EmissorCredenciais;
  return { revogar: revogarCredencial({ repo, emissor, agora: () => AGORA }), chamadas };
}

describe('revogarCredencial', () => {
  it('revoga uma recebida: emissor antes do banco, motivo sem espaços', async () => {
    const { revogar, chamadas } = montar(emissao());
    const r = await revogar('e-1', '  Aluno transferido ');
    expect(r).toMatchObject({ tipo: 'ok', emissao: { situacao: 'revogada', revogadaEm: AGORA, motivoRevogacao: 'Aluno transferido' } });
    expect(chamadas).toEqual(['emissor:c:7', 'revogada:Aluno transferido']);
  });

  it('oferta resgatada é revogada depois de atualizar o recebimento', async () => {
    const { revogar, chamadas } = montar(
      emissao({ situacao: 'ofertada', recebidaEm: null, statusListUrl: null, statusListIndex: null, statusPurpose: null, credentialId: null }),
      { ledger: RECEBIMENTO },
    );
    expect((await revogar('e-1', 'm')).tipo).toBe('ok');
    expect(chamadas).toEqual(['recebida', 'emissor:c:7', 'revogada:m']);
  });

  it.each(['ofertada', 'expirada'] as const)('%s: recusada sem chamar o emissor', async (situacao) => {
    const { revogar, chamadas } = montar(emissao({ situacao }));
    expect(await revogar('e-1', 'm')).toEqual({
      tipo: 'recusada',
      mensagem: 'Só credencial recebida pela carteira pode ser revogada.',
    });
    expect(chamadas.filter((c) => c.startsWith('emissor'))).toEqual([]);
  });

  it('já revogada: recusada', async () => {
    const { revogar } = montar(emissao({ situacao: 'revogada' }));
    expect(await revogar('e-1', 'm')).toEqual({ tipo: 'recusada', mensagem: 'A credencial já está revogada.' });
  });

  it('motivo inválido e emissão inexistente', async () => {
    expect(await montar(emissao()).revogar('e-1', '   ')).toEqual({ tipo: 'motivo-invalido' });
    expect(await montar(emissao()).revogar('e-1', 'x'.repeat(201))).toEqual({ tipo: 'motivo-invalido' });
    expect(await montar(null).revogar('e-1', 'm')).toEqual({ tipo: 'inexistente' });
  });

  it('sem credentialId: recusada', async () => {
    const { revogar } = montar(emissao({ credentialId: null }));
    expect(await revogar('e-1', 'm')).toEqual({
      tipo: 'recusada',
      mensagem: 'A credencial recebida não tem referência de revogação.',
    });
  });

  it('emissor fora: nada gravado', async () => {
    const { revogar, chamadas } = montar(emissao(), { emissorFalha: true });
    expect(await revogar('e-1', 'm')).toEqual({ tipo: 'emissor-indisponivel' });
    expect(chamadas.filter((c) => c.startsWith('revogada'))).toEqual([]);
  });

  it('marcarRevogada falso: recusada como já revogada', async () => {
    const { revogar } = montar(emissao(), { marcar: false });
    expect(await revogar('e-1', 'm')).toEqual({ tipo: 'recusada', mensagem: 'A credencial já está revogada.' });
  });
});
