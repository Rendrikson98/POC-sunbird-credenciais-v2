import { describe, expect, it } from 'vitest';
import type { RepositorioCredenciais, MatriculaParaEmissao } from '../portas/repositorio-credenciais.js';
import type { RepositorioMatriculas, ResultadoMatricular } from '../portas/repositorio-matriculas.js';
import { VerificadorIndisponivel, type ResultadoVerificacao } from '../portas/verificador-apresentacoes.js';
import { conferirPorCertificado, confirmarPorCertificado } from './matricular-por-certificado.js';

const EMISSOR = 'did:web:emissor.sunbird.test';
const AGORA = new Date('2026-06-01T12:00:00Z');
const ORIGEM: MatriculaParaEmissao = {
  id: 'm-9', numero: '2025-000009', cpf: '52998224725', escola: 'AL-MCZ-01', turma: 'EF9A-M', anoLetivo: 2025, situacao: 'concluida', dataConclusao: '2025-12-12',
};
const SUJEITO = {
  nomeCompleto: 'Ana', cpf: ORIGEM.cpf, dataNascimento: '2010-03-12', numeroMatricula: ORIGEM.numero, escola: 'Escola Municipal Jaraguá',
  etapa: 'Ensino Fundamental', serie: '9º ano', turno: 'Manhã', anoLetivo: 2025, dataConclusao: '2025-12-12',
};
const resultado = (o: { revogada?: boolean } = {}): ResultadoVerificacao => ({
  credenciais: [
    {
      credencial: { issuer: EMISSOR, type: ['VerifiableCredential', 'CertificadoConclusao'], credentialSubject: SUJEITO },
      assinaturaValida: true,
      titularValido: true,
      validadeOk: true,
      revogacao: { valida: !o.revogada, erro: false },
    },
  ],
});

interface Opcoes {
  verifica?: () => Promise<ResultadoVerificacao | 'pendente' | null>;
  origem?: MatriculaParaEmissao | null;
  ativa?: boolean;
  manual?: ResultadoMatricular;
}
function montar(o: Opcoes = {}) {
  const eventos: string[] = [];
  const deps = {
    verificador: { criarPedido: async () => ({ transactionId: 't', qr: 'qr' }), resultado: o.verifica ?? (async () => resultado()) },
    emissorConfiavel: EMISSOR,
    agora: () => AGORA,
    credenciais: { matriculaPorNumero: async () => (o.origem === undefined ? ORIGEM : o.origem) } as unknown as RepositorioCredenciais,
    matriculas: {
      ativaNoAno: async (cpf: string, ano: number) => (eventos.push(`ativa?:${cpf}:${ano}`), o.ativa ?? false),
      matricularManual: async (p: unknown) => {
        eventos.push(`matricular:${JSON.stringify(p)}`);
        return o.manual ?? { tipo: 'ok', numero: '2026-000099' };
      },
    } as unknown as RepositorioMatriculas,
    emissor: {} as never,
    aoMatricular: async () => void eventos.push('gancho'),
    registrarErro: () => {},
  };
  return { deps, eventos };
}

describe('conferirPorCertificado', () => {
  it('aceita: ano 2026, turmas da 1ª série do Médio e a da manhã sugerida, sem gravar', async () => {
    const { deps, eventos } = montar();
    const r = await conferirPorCertificado(deps)('al-mcz-03', 't');
    expect(r).toMatchObject({ tipo: 'ok', avaliacao: { decisao: 'aceita', motivos: [] }, origem: ORIGEM, anoLetivo: 2026, sugerida: 'EM1A-M' });
    expect(r.tipo === 'ok' && r.turmas.map((t) => t.cod)).toEqual(['EM1A-M', 'EM1B-N', 'EM1C-I']);
    expect(eventos).toEqual(['ativa?:52998224725:2026']);
  });

  it('recusa certificado revogado, escola sem a série e matrícula ativa no ano seguinte', async () => {
    const a = await conferirPorCertificado(montar({ verifica: async () => resultado({ revogada: true }) }).deps)('AL-MCZ-03', 't');
    expect(a.tipo === 'ok' && a.avaliacao.motivos).toEqual(['Credencial revogada pelo emissor.']);
    const b = await conferirPorCertificado(montar().deps)('AL-MCZ-01', 't');
    expect(b.tipo === 'ok' && b.avaliacao.motivos).toEqual(['A escola não oferece 1ª série do Ensino Médio.']);
    const c = await conferirPorCertificado(montar({ ativa: true }).deps)('AL-MCZ-03', 't');
    expect(c.tipo === 'ok' && c.avaliacao.motivos).toEqual(['O aluno já tem matrícula ativa em 2026.']);
  });

  it('matrícula do certificado inexistente ou não concluída', async () => {
    const a = await conferirPorCertificado(montar({ origem: null }).deps)('AL-MCZ-03', 't');
    expect(a.tipo === 'ok' && a.avaliacao.motivos).toEqual(['Matrícula do certificado não encontrada.']);
    const b = await conferirPorCertificado(montar({ origem: { ...ORIGEM, situacao: 'ativa' } }).deps)('AL-MCZ-03', 't');
    expect(b.tipo === 'ok' && b.avaliacao.motivos).toEqual(['A matrícula do certificado não está concluída.']);
  });

  it('escola fora do catálogo, transação desconhecida e verificador fora', async () => {
    expect(await conferirPorCertificado(montar().deps)('XX', 't')).toEqual({ tipo: 'escola-inexistente' });
    expect(await conferirPorCertificado(montar({ verifica: async () => null }).deps)('AL-MCZ-03', 't')).toEqual({ tipo: 'expirado' });
    expect(await conferirPorCertificado(montar({ verifica: async () => 'pendente' }).deps)('AL-MCZ-03', 't')).toEqual({ tipo: 'pendente' });
    const recusa = await conferirPorCertificado(montar({ verifica: async () => ({ credenciais: [], recusa: 'Credencial revogada pelo emissor.' }) }).deps)('AL-MCZ-03', 't');
    expect(recusa.tipo === 'ok' && recusa.avaliacao).toMatchObject({ decisao: 'recusada', motivos: ['Credencial revogada pelo emissor.'] });
    const fora = montar({ verifica: async () => { throw new VerificadorIndisponivel('x'); } });
    expect(await conferirPorCertificado(fora.deps)('AL-MCZ-03', 't')).toEqual({ tipo: 'verificador-indisponivel' });
  });
});

describe('confirmarPorCertificado', () => {
  it('grava a matrícula no ano seguinte com os dados do certificado e chama o gancho', async () => {
    const { deps, eventos } = montar();
    const r = await confirmarPorCertificado(deps)('AL-MCZ-03', 't', 'em1a-m');
    expect(r).toEqual({ tipo: 'ok', matricula: { numero: '2026-000099', escola: 'AL-MCZ-03', turma: 'EM1A-M', anoLetivo: 2026 } });
    expect(eventos.at(-2)).toBe(
      'matricular:{"cpf":"52998224725","nome":"Ana","nascimento":"2010-03-12","escola":"AL-MCZ-03","turma":"EM1A-M","anoLetivo":2026}',
    );
    expect(eventos.at(-1)).toBe('gancho');
  });

  it('confirmação repetida: o aluno já tem matrícula ativa, e nada é gravado', async () => {
    const { deps, eventos } = montar({ ativa: true });
    expect(await confirmarPorCertificado(deps)('AL-MCZ-03', 't', 'EM1A-M')).toEqual({
      tipo: 'recusada',
      motivos: ['O aluno já tem matrícula ativa em 2026.'],
    });
    expect(eventos.some((e) => e.startsWith('matricular') || e === 'gancho')).toBe(false);
  });

  it('corrida: o banco acusa matrícula ativa depois da conferência', async () => {
    const { deps, eventos } = montar({ manual: { tipo: 'ativa-no-ano', ano: 2026 } });
    expect(await confirmarPorCertificado(deps)('AL-MCZ-03', 't', 'EM1A-M')).toEqual({
      tipo: 'recusada',
      motivos: ['O aluno já tem matrícula ativa em 2026.'],
    });
    expect(eventos).not.toContain('gancho');
  });

  it('turma fora da lista e certificado recusado não gravam', async () => {
    const a = montar();
    expect(await confirmarPorCertificado(a.deps)('AL-MCZ-03', 't', 'EF9A-M')).toEqual({ tipo: 'turma-invalida' });
    const b = montar({ verifica: async () => resultado({ revogada: true }) });
    expect(await confirmarPorCertificado(b.deps)('AL-MCZ-03', 't', 'EM1A-M')).toEqual({
      tipo: 'recusada',
      motivos: ['Credencial revogada pelo emissor.'],
    });
    expect(a.eventos.concat(b.eventos).filter((e) => e.startsWith('matricular'))).toEqual([]);
  });

  it('verificador fora do ar: nada é gravado', async () => {
    const { deps, eventos } = montar({ verifica: async () => { throw new VerificadorIndisponivel('x'); } });
    expect(await confirmarPorCertificado(deps)('AL-MCZ-03', 't', 'EM1A-M')).toEqual({ tipo: 'verificador-indisponivel' });
    expect(eventos).toEqual([]);
  });
});
