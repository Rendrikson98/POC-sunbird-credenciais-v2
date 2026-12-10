import { describe, expect, it } from 'vitest';
import type { RepositorioMatriculas, ResultadoMatricular } from '../portas/repositorio-matriculas.js';
import { matricular } from './matricular.js';

const NOVA = {
  escola: 'al-mcz-01',
  turma: 'ef5a-m',
  anoLetivo: 2026,
  cpf: '529.982.247-25',
  nome: ' Ana Souza ',
  dataNascimento: '04/03/2012',
};

function montar(r: ResultadoMatricular = { tipo: 'ok', numero: '2026-000001' }, gancho: () => Promise<void> = async () => {}) {
  const gravadas: unknown[] = [];
  let ganchos = 0;
  const erros: unknown[] = [];
  const repo = {
    matricularManual: async (n: unknown) => {
      gravadas.push(n);
      return r;
    },
  } as unknown as RepositorioMatriculas;
  const executar = matricular({
    repo,
    aoMatricular: async () => {
      ganchos++;
      await gancho();
    },
    registrarErro: (e) => erros.push(e),
  });
  return { executar, gravadas, erros, ganchos: () => ganchos };
}

describe('matricular', () => {
  it('grava normalizado e chama o gancho', async () => {
    const m = montar();
    expect(await m.executar(NOVA)).toEqual({
      tipo: 'ok',
      matricula: { numero: '2026-000001', escola: 'AL-MCZ-01', turma: 'EF5A-M', anoLetivo: 2026 },
    });
    expect(m.gravadas[0]).toEqual({
      cpf: '52998224725', nome: 'Ana Souza', nascimento: '2012-03-04', escola: 'AL-MCZ-01', turma: 'EF5A-M', anoLetivo: 2026,
    });
    expect(m.ganchos()).toBe(1);
  });

  it.each([
    [{ cpf: '111.111.111-11' }, 'CPF inválido.'],
    [{ dataNascimento: '31/02/2012' }, 'Data de nascimento inválida.'],
    [{ escola: 'XX-000-00' }, 'Escola fora do catálogo.'],
    [{ turma: 'EM1A-M' }, 'A turma não pertence à escola.'],
  ])('recusa %j sem gravar', async (campo, mensagem) => {
    const m = montar();
    expect(await m.executar({ ...NOVA, ...campo })).toEqual({ tipo: 'invalida', mensagem });
    expect(m.gravadas).toHaveLength(0);
    expect(m.ganchos()).toBe(0);
  });

  it('ativa no ano e repetida viram conflito sem gancho', async () => {
    const a = montar({ tipo: 'ativa-no-ano', ano: 2026 });
    expect(await a.executar(NOVA)).toEqual({
      tipo: 'conflito',
      mensagem: 'O aluno já tem matrícula ativa em 2026. Use a transferência.',
    });
    const r = montar({ tipo: 'repetida' });
    expect(await r.executar(NOVA)).toEqual({ tipo: 'conflito', mensagem: 'O aluno já tem matrícula nesta turma.' });
    expect(a.ganchos() + r.ganchos()).toBe(0);
  });

  it('erro do gancho vai para o log e não falha a matrícula', async () => {
    const m = montar(undefined, async () => {
      throw new Error('boom');
    });
    expect((await m.executar(NOVA)).tipo).toBe('ok');
    expect(m.erros).toHaveLength(1);
  });
});
