import { describe, expect, it } from 'vitest';
import { montarCredencialEscolar } from '../dominio/credencial-escolar.js';
import type { AlunoDetalhado, ConsultaAlunos } from '../portas/consulta-alunos.js';
import { EmissorIndisponivel, type EmissorCredenciais } from '../portas/emissor-credenciais.js';
import type { Emissao, MatriculaParaEmissao, RepositorioCredenciais } from '../portas/repositorio-credenciais.js';
import { marcarDesatualizadas, reemitirCredencial, reemitirDaMatricula } from './reemitir-credencial.js';

const AGORA = new Date('2026-12-02T12:00:00Z');
const CPF = '52998224725';
const MATRICULA: MatriculaParaEmissao = {
  id: 'mat-1', numero: 'M-1', cpf: CPF, escola: 'AL-MCZ-01', turma: 'EF6A-M', anoLetivo: 2026, situacao: 'ativa', dataConclusao: null,
};
const aluno = (nota: number): AlunoDetalhado => ({
  cpf: CPF, nome: 'Ana Souza', dataNascimento: '2014-03-12',
  matriculas: [{
    numero: 'M-1', escola: 'AL-MCZ-01', turma: 'EF6A-M', anoLetivo: 2026, situacao: 'ativa',
    frequencias: [], notas: [{ anoLetivo: 2026, disciplina: 'Arte', nota }], conclusao: null,
  }],
});
const historicoCom = (nota: number) =>
  montarCredencialEscolar({ aluno: aluno(nota), numeroMatricula: 'M-1', agora: AGORA, idEmissao: 'x' }).historico;
const emissao = (o: Partial<Emissao> = {}): Emissao => ({
  id: 'e-1', tipo: 'escolar', matriculaId: 'mat-1', numeroMatricula: 'M-1', cpf: CPF, situacao: 'recebida',
  ofertaUri: 'x', expiraEm: new Date('2026-12-03T12:00:00Z'), emitidaEm: AGORA, recebidaEm: AGORA,
  revogadaEm: null, motivoRevogacao: null, credentialId: 'c', statusListUrl: 'https://s/1', statusListIndex: 7,
  statusPurpose: 'revocation', dados: { historico: historicoCom(8) }, desatualizada: true, ...o,
});

interface Opcoes {
  emissao?: Emissao | null;
  matricula?: MatriculaParaEmissao | null;
  revogarFalha?: boolean;
  ofertaFalha?: boolean;
  corrida?: boolean; // marcarRevogada/marcarSubstituida perdem
  vigenteDesatualizada?: Emissao | null;
  vigentes?: Emissao[];
  jaVigente?: boolean;
}

function montar(o: Opcoes = {}) {
  const chamadas: string[] = [];
  const e = o.emissao === undefined ? emissao() : o.emissao;
  const repo = {
    obter: async () => e,
    matriculaPorNumero: async () => (o.matricula === undefined ? MATRICULA : o.matricula),
    marcarRevogada: async (_: string, r: { motivo: string }) => (chamadas.push(`revogada:${r.motivo}`), !o.corrida),
    marcarExpirada: async () => {},
    marcarSubstituida: async () => (chamadas.push('substituida'), !o.corrida),
    vigenteDaMatricula: async () => o.jaVigente ?? false,
    vigenteDesatualizadaDaMatricula: async () => o.vigenteDesatualizada ?? null,
    registrar: async (n: object) => (chamadas.push('registrar'), { ...n, situacao: 'ofertada', desatualizada: false } as Emissao),
    listarVigentes: async () => o.vigentes ?? [],
    marcarDesatualizadas: async (ids: string[]) => void chamadas.push(`marcar:${ids.join(',')}`),
  } as unknown as RepositorioCredenciais;
  const emissor: EmissorCredenciais = {
    criarOferta: async () => {
      chamadas.push('oferta');
      if (o.ofertaFalha) throw new EmissorIndisponivel('HTTP 500');
      return { ofertaUri: 'u' };
    },
    buscarRecebimento: async () => null,
    revogar: async () => {
      chamadas.push('revogar');
      if (o.revogarFalha) throw new EmissorIndisponivel('HTTP 500');
    },
  };
  const consulta: ConsultaAlunos = {
    listar: async () => ({ itens: [], total: 0 }),
    detalhar: async () => (chamadas.push('detalhar'), aluno(9)),
  };
  const deps = { repo, consulta, emissor, agora: () => AGORA };
  return { deps, chamadas };
}

describe('marcarDesatualizadas', () => {
  it('marca só as mudadas e consulta o aluno uma vez por CPF', async () => {
    const vigentes = [
      emissao({ id: 'a', dados: { historico: historicoCom(8) } }), // nota mudou
      emissao({ id: 'b', dados: { historico: historicoCom(9) } }), // igual
    ];
    const { deps, chamadas } = montar({ vigentes });
    await marcarDesatualizadas(deps)();
    expect(chamadas).toEqual(['detalhar', 'marcar:a']);
  });

  it('sem mudanças não chama marcarDesatualizadas', async () => {
    const { deps, chamadas } = montar({ vigentes: [emissao({ dados: { historico: historicoCom(9) } })] });
    await marcarDesatualizadas(deps)();
    expect(chamadas).toEqual(['detalhar']);
  });
});

describe('reemitirCredencial', () => {
  it('recebida: revoga no Sunbird RC, grava o motivo e emite a nova', async () => {
    const { deps, chamadas } = montar();
    expect(await reemitirCredencial(deps)('e-1')).toMatchObject({ tipo: 'ok', emissao: { situacao: 'ofertada' } });
    expect(chamadas).toEqual(['revogar', 'revogada:Reemitida com dados atualizados.', 'detalhar', 'oferta', 'registrar']);
  });

  it('ofertada: marca substituída e emite a nova, sem revogar', async () => {
    const { deps, chamadas } = montar({ emissao: emissao({ situacao: 'ofertada' }) });
    expect((await reemitirCredencial(deps)('e-1')).tipo).toBe('ok');
    expect(chamadas).toEqual(['substituida', 'detalhar', 'oferta', 'registrar']);
  });

  const VIGENTE = 'Só credencial vigente e desatualizada pode ser reemitida.';
  it.each([
    ['em dia', { emissao: emissao({ desatualizada: false }) }, VIGENTE],
    ['expirada', { emissao: emissao({ situacao: 'expirada' }) }, VIGENTE],
    ['oferta vencida', { emissao: emissao({ situacao: 'ofertada', expiraEm: new Date('2026-12-01T00:00:00Z') }) }, VIGENTE],
    ['matrícula não ativa', { matricula: { ...MATRICULA, situacao: 'transferida' } as MatriculaParaEmissao }, 'Só matrícula ativa recebe a Credencial Escolar.'],
  ] as [string, Opcoes, string][])('recusa (%s) sem chamar o emissor', async (_, o, mensagem) => {
    const { deps, chamadas } = montar(o);
    expect(await reemitirCredencial(deps)('e-1')).toEqual({ tipo: 'recusada', mensagem });
    expect(chamadas.filter((c) => ['revogar', 'oferta', 'registrar'].includes(c))).toEqual([]);
  });

  it('emissão inexistente', async () => {
    expect(await reemitirCredencial(montar({ emissao: null }).deps)('x')).toEqual({ tipo: 'inexistente' });
  });

  it('emissor fora na revogação: nada muda', async () => {
    const { deps, chamadas } = montar({ revogarFalha: true });
    expect(await reemitirCredencial(deps)('e-1')).toEqual({ tipo: 'emissor-indisponivel' });
    expect(chamadas).toEqual(['revogar']);
  });

  it('emissor fora na emissão: a antiga já está revogada', async () => {
    const { deps, chamadas } = montar({ ofertaFalha: true });
    expect(await reemitirCredencial(deps)('e-1')).toEqual({ tipo: 'emissor-indisponivel' });
    expect(chamadas).toEqual(['revogar', 'revogada:Reemitida com dados atualizados.', 'detalhar', 'oferta']);
  });

  it.each(['recebida', 'ofertada'] as const)('perdeu a corrida (%s): recusada e nada emitido', async (situacao) => {
    const { deps, chamadas } = montar({ emissao: emissao({ situacao }), corrida: true });
    expect(await reemitirCredencial(deps)('e-1')).toEqual({ tipo: 'recusada', mensagem: VIGENTE });
    expect(chamadas).not.toContain('oferta');
  });
});

describe('reemitirDaMatricula', () => {
  it('com vigente desatualizada: reemite', async () => {
    const { deps, chamadas } = montar({ vigenteDesatualizada: emissao() });
    expect((await reemitirDaMatricula(deps)('M-1')).tipo).toBe('ok');
    expect(chamadas[0]).toBe('revogar');
  });

  it('sem vigente: emite uma nova', async () => {
    const { deps, chamadas } = montar();
    expect((await reemitirDaMatricula(deps)('M-1')).tipo).toBe('ok');
    expect(chamadas).toEqual(['detalhar', 'oferta', 'registrar']);
  });

  it('com vigente em dia: recusada pela emissão comum', async () => {
    const { deps } = montar({ jaVigente: true });
    expect(await reemitirDaMatricula(deps)('M-1')).toEqual({
      tipo: 'recusada', mensagem: 'A matrícula já tem uma Credencial Escolar vigente.',
    });
  });

  it('matrícula inexistente', async () => {
    expect(await reemitirDaMatricula(montar({ matricula: null }).deps)('M-9')).toEqual({ tipo: 'matricula-inexistente' });
  });
});
