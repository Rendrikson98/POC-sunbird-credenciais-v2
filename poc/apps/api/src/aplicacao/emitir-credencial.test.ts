import { describe, expect, it } from 'vitest';
import type { AlunoDetalhado, ConsultaAlunos } from '../portas/consulta-alunos.js';
import { EmissorIndisponivel, type DadosEmissao, type EmissorCredenciais } from '../portas/emissor-credenciais.js';
import type {
  Emissao,
  MatriculaParaEmissao,
  NovaEmissao,
  RepositorioCredenciais,
} from '../portas/repositorio-credenciais.js';
import { emitirCredencial } from './emitir-credencial.js';

const AGORA = new Date('2026-12-02T12:00:00Z');
const MATRICULA: MatriculaParaEmissao = {
  id: 'mat-1', numero: 'M-1', cpf: '52998224725', escola: 'AL-MCZ-01', turma: 'EF6A-M', anoLetivo: 2026, situacao: 'ativa', dataConclusao: null,
};
const ALUNO: AlunoDetalhado = {
  cpf: '52998224725',
  nome: 'Ana Souza',
  dataNascimento: '2014-03-12',
  matriculas: [
    {
      numero: 'M-1', escola: 'AL-MCZ-01', turma: 'EF6A-M', anoLetivo: 2026, situacao: 'ativa',
      frequencias: [], notas: [{ anoLetivo: 2026, disciplina: 'Arte', nota: 9 }], conclusao: null,
    },
  ],
};

function montar(opcoes: { matricula?: MatriculaParaEmissao | null; vigente?: boolean; emissorFalha?: Error } = {}) {
  const { matricula = MATRICULA, vigente = false, emissorFalha } = opcoes;
  const registradas: NovaEmissao[] = [];
  const ofertas: { dados: DadosEmissao; validade: number }[] = [];
  const repo = {
    matriculaPorNumero: async () => matricula,
    vigenteDaMatricula: async () => vigente,
    registrar: async (n: NovaEmissao) => {
      registradas.push(n);
      return { ...n, numeroMatricula: 'M-1', cpf: ALUNO.cpf, situacao: 'ofertada', emitidaEm: AGORA, recebidaEm: null } as never;
    },
  } as unknown as RepositorioCredenciais;
  const emissor: EmissorCredenciais = {
    criarOferta: async (_tipo, dados, validade) => {
      if (emissorFalha) throw emissorFalha;
      ofertas.push({ dados, validade });
      return { ofertaUri: 'openid-credential-offer://?x=1' };
    },
    buscarRecebimento: async () => null,
    revogar: async () => {},
  };
  const consulta: ConsultaAlunos = { listar: async () => ({ itens: [], total: 0 }), detalhar: async () => ALUNO };
  const emitir = emitirCredencial({ repo, consulta, emissor, agora: () => AGORA });
  return { emitir, registradas, ofertas };
}

describe('emitirCredencial (escolar)', () => {
  it('ok: cria a oferta de 24 h e registra os dados enviados', async () => {
    const { emitir, registradas, ofertas } = montar();
    const r = await emitir('escolar', 'M-1');
    expect(r.tipo).toBe('ok');
    expect(ofertas[0]!.validade).toBe(86400);
    expect(registradas).toHaveLength(1);
    expect(registradas[0]).toMatchObject({
      matriculaId: 'mat-1',
      tipo: 'escolar',
      ofertaUri: 'openid-credential-offer://?x=1',
      expiraEm: new Date('2026-12-03T12:00:00Z'),
      dados: ofertas[0]!.dados,
    });
    expect(ofertas[0]!.dados).toMatchObject({ idEmissao: registradas[0]!.id, nomeCompleto: 'Ana Souza', anoLetivo: 2026 });
  });

  it('Emissor falha: nada é registrado', async () => {
    const { emitir, registradas } = montar({ emissorFalha: new EmissorIndisponivel('HTTP 500') });
    expect(await emitir('escolar', 'M-1')).toEqual({ tipo: 'emissor-indisponivel' });
    expect(registradas).toEqual([]);
  });

  it('erro inesperado do emissor não vira emissor-indisponivel', async () => {
    await expect(montar({ emissorFalha: new Error('bug') }).emitir('escolar', 'M-1')).rejects.toThrow('bug');
  });

  it('matrícula inexistente', async () => {
    expect(await montar({ matricula: null }).emitir('escolar', 'X')).toEqual({ tipo: 'matricula-inexistente' });
  });

  it('matrícula não ativa é recusada sem criar oferta', async () => {
    const { emitir, ofertas } = montar({ matricula: { ...MATRICULA, situacao: 'concluida' } });
    expect(await emitir('escolar', 'M-1')).toEqual({ tipo: 'recusada', mensagem: 'Só matrícula ativa recebe a Credencial Escolar.' });
    expect(ofertas).toEqual([]);
  });

  it('vigente é recusada sem criar oferta', async () => {
    const { emitir, ofertas } = montar({ vigente: true });
    expect(await emitir('escolar', 'M-1')).toEqual({ tipo: 'recusada', mensagem: 'A matrícula já tem uma Credencial Escolar vigente.' });
    expect(ofertas).toEqual([]);
  });
});

describe('emitirCredencial (certificado)', () => {
  const CONCLUIDA: MatriculaParaEmissao = { ...MATRICULA, id: 'mat-9', numero: 'M-9', anoLetivo: 2025, situacao: 'concluida', dataConclusao: '2025-12-12' };
  const ALUNO_9: AlunoDetalhado = {
    ...ALUNO,
    matriculas: [
      {
        numero: 'M-9', escola: 'AL-MCZ-01', turma: 'EF9A-M', anoLetivo: 2025, situacao: 'concluida',
        frequencias: [], notas: [{ anoLetivo: 2025, disciplina: 'Arte', nota: 9 }], conclusao: { anoLetivo: 2025, dataConclusao: '2025-12-12' },
      },
    ],
  };
  const escolar = (o: Partial<Emissao> = {}): Emissao =>
    ({
      id: 'esc-1', tipo: 'escolar', matriculaId: 'mat-9', numeroMatricula: 'M-9', cpf: ALUNO.cpf, situacao: 'recebida',
      expiraEm: AGORA, credentialId: 'did:rcw:esc', statusListUrl: 'https://s/l', statusListIndex: 1, statusPurpose: 'revocation', ...o,
    }) as Emissao;

  function montarCert(o: { matricula?: MatriculaParaEmissao; vigente?: boolean; emissoes?: Emissao[]; revogaFalha?: boolean; ofertaFalha?: boolean } = {}) {
    const { matricula = CONCLUIDA, vigente = false, emissoes = [], revogaFalha = false, ofertaFalha = false } = o;
    const registradas: NovaEmissao[] = [];
    const eventos: string[] = [];
    const ofertas: { tipo: string; dados: DadosEmissao }[] = [];
    const repo = {
      matriculaPorNumero: async () => matricula,
      vigenteDaMatricula: async (_id: string, tipo: string) => (eventos.push(`vigente:${tipo}`), vigente),
      registrar: async (n: NovaEmissao) => (registradas.push(n), eventos.push('registrar'), { ...n, situacao: 'ofertada' } as never),
      listarPorCpf: async () => [...emissoes, ...registradas.map((n) => ({ ...n, tipo: n.tipo, situacao: 'ofertada' }) as unknown as Emissao)],
      obter: async (id: string) => emissoes.find((e) => e.id === id) ?? null,
      marcarSubstituida: async (id: string) => (eventos.push(`substituida:${id}`), true),
      marcarRevogada: async (id: string, r: { motivo: string }) => (eventos.push(`revogada:${id}:${r.motivo}`), true),
    } as unknown as RepositorioCredenciais;
    const emissor: EmissorCredenciais = {
      criarOferta: async (tipo, dados) => {
        if (ofertaFalha) throw new EmissorIndisponivel('HTTP 500');
        return (ofertas.push({ tipo, dados }), eventos.push('oferta'), { ofertaUri: 'openid-credential-offer://?x=1' });
      },
      buscarRecebimento: async () => null,
      revogar: async () => {
        eventos.push('revogar');
        if (revogaFalha) throw new EmissorIndisponivel('HTTP 500');
      },
    };
    const consulta: ConsultaAlunos = { listar: async () => ({ itens: [], total: 0 }), detalhar: async () => ALUNO_9 };
    return { emitir: emitirCredencial({ repo, consulta, emissor, agora: () => AGORA }), registradas, eventos, ofertas };
  }

  it('emite com os dados do certificado e revoga a Credencial Escolar recebida depois do registro', async () => {
    const { emitir, registradas, eventos, ofertas } = montarCert({ emissoes: [escolar()] });
    const r = await emitir('certificado', 'M-9');
    expect(r).toMatchObject({ tipo: 'ok', revogacao: 'revogada' });
    expect(ofertas[0]).toMatchObject({ tipo: 'certificado', dados: { dataConclusao: '2025-12-12', idEmissao: registradas[0]!.id } });
    expect(registradas[0]).toMatchObject({ tipo: 'certificado', matriculaId: 'mat-9' });
    expect(eventos).toEqual(['vigente:certificado', 'oferta', 'registrar', 'revogar', 'revogada:esc-1:Certificado de Conclusão emitido']);
  });

  it('oferta escolar no prazo vira substituída e nada a revogar dá nenhuma', async () => {
    const { emitir, eventos } = montarCert({ emissoes: [escolar({ id: 'esc-2', situacao: 'ofertada' }), escolar({ id: 'esc-3', situacao: 'revogada' })] });
    expect(await emitir('certificado', 'M-9')).toMatchObject({ tipo: 'ok', revogacao: 'nenhuma' });
    expect(eventos).toContain('substituida:esc-2');
    expect(eventos).not.toContain('revogar');
  });

  it('credentials-service falha na revogação: o certificado fica emitido e a resposta traz pendente', async () => {
    const { emitir, registradas, eventos } = montarCert({ emissoes: [escolar()], revogaFalha: true });
    expect(await emitir('certificado', 'M-9')).toMatchObject({ tipo: 'ok', revogacao: 'pendente' });
    expect(registradas).toHaveLength(1);
    expect(eventos.some((e) => e.startsWith('revogada:'))).toBe(false);
  });

  it('credencial de outra matrícula do aluno fica como está', async () => {
    const { emitir, eventos } = montarCert({ emissoes: [escolar({ id: 'outra', matriculaId: 'mat-1' })] });
    expect(await emitir('certificado', 'M-9')).toMatchObject({ revogacao: 'nenhuma' });
    expect(eventos).not.toContain('revogar');
  });

  it('recusa matrícula não concluída, sem data de conclusão e com certificado vigente, sem criar oferta', async () => {
    const ativa = montarCert({ matricula: { ...CONCLUIDA, situacao: 'ativa' } });
    expect(await ativa.emitir('certificado', 'M-9')).toEqual({ tipo: 'recusada', mensagem: 'Só matrícula concluída recebe o Certificado de Conclusão.' });
    const semData = montarCert({ matricula: { ...CONCLUIDA, dataConclusao: null } });
    expect(await semData.emitir('certificado', 'M-9')).toMatchObject({ tipo: 'recusada' });
    const vigente = montarCert({ vigente: true });
    expect(await vigente.emitir('certificado', 'M-9')).toEqual({ tipo: 'recusada', mensagem: 'A matrícula já tem um Certificado de Conclusão vigente.' });
    expect([ativa, semData, vigente].flatMap((m) => m.ofertas)).toEqual([]);
  });

  it('oid4vc fora do ar na oferta: nada é registrado nem revogado', async () => {
    const { emitir, registradas, eventos } = montarCert({ emissoes: [escolar()], ofertaFalha: true });
    expect(await emitir('certificado', 'M-9')).toEqual({ tipo: 'emissor-indisponivel' });
    expect(registradas).toEqual([]);
    expect(eventos).not.toContain('revogar');
  });
});
