import { afterAll, describe, expect, it } from 'vitest';
import { criarBanco } from './conexao.js';
import { SondaPostgres } from './sonda-postgres.js';

const url = process.env.DATABASE_URL ?? 'postgres://poc:poc@localhost:5437/gestao_escolar';

describe.skipIf(process.env.POC_TESTE_INTEGRACAO !== '1')('SondaPostgres (integração)', () => {
  const bd = criarBanco(url);
  const ruim = criarBanco('postgres://poc:errada@localhost:5437/gestao_escolar');
  afterAll(async () => {
    await bd.destroy();
    await ruim.destroy();
  });

  it('resolve com o banco no ar', async () => {
    await expect(new SondaPostgres(bd).verificar()).resolves.toBeUndefined();
  });

  it('com senha errada, erro sanitizado sem a senha', async () => {
    const erro = await new SondaPostgres(ruim).verificar().catch((e: Error) => e);
    expect(erro).toBeInstanceOf(Error);
    expect((erro as Error).message).toBe('28P01 falha de autenticação');
  });
});
