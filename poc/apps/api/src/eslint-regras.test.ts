import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

// Guarda a regra de camadas (lint) contra remoção silenciosa; ver design.md, decisão 6.
const raiz = fileURLToPath(new URL('../../..', import.meta.url));
const eslint = new ESLint({ cwd: raiz });

async function regras(codigo: string, arquivo: string): Promise<string[]> {
  const [r] = await eslint.lintText(codigo, { filePath: `${raiz}/${arquivo}` });
  return (r?.messages ?? []).map((m) => m.ruleId ?? 'erro-de-parse');
}

const imp = 'no-restricted-imports';

// A primeira chamada carrega o projeto TypeScript inteiro e passa de 5 s com a suíte em paralelo.
describe('regras de camada do ESLint', { timeout: 30_000 }, () => {
  it('dominio nao importa kysely', async () => {
    expect(
      await regras(
        `import { Kysely } from 'kysely';\nexport const k = Kysely;\n`,
        'apps/api/src/dominio/x.ts',
      ),
    ).toContain(imp);
  });

  it('aplicacao nao importa adaptador por caminho profundo', async () => {
    const codigo = `import { SondaPostgres } from '../../adaptadores/postgres/sonda-postgres.js';\nexport const s = SondaPostgres;\n`;
    expect(await regras(codigo, 'apps/api/src/aplicacao/sub/x.ts')).toContain(imp);
  });

  it('aplicacao pode importar portas', async () => {
    const codigo = `import type { SondaSaude } from '../portas/sonda-saude.js';\nexport type T = SondaSaude;\n`;
    expect(await regras(codigo, 'apps/api/src/aplicacao/x.ts')).toEqual([]);
  });

  it('feature nao importa pasta irma, mas importa api/ e componentes/', async () => {
    const ruim = `import { a } from '../outra/algo';\nexport const b = a;\n`;
    expect(await regras(ruim, 'apps/web/src/features/portal/x.ts')).toContain(imp);
    const bom = `import { c } from '../../api/cliente';\nimport { X } from '../../componentes/X';\nexport const d = [c, X];\n`;
    expect(await regras(bom, 'apps/web/src/features/portal/x.ts')).toEqual([]);
  });

  it('fetch na api so e permitido em adaptadores', async () => {
    const codigo = `export const f = () => fetch('/x');\n`;
    expect(await regras(codigo, 'apps/api/src/aplicacao/x.ts')).toContain('no-restricted-globals');
    expect(await regras(codigo, 'apps/api/src/adaptadores/sunbird/x.ts')).toEqual([]);
  });

  it('fetch so e permitido em web/src/api', async () => {
    const codigo = `export const f = () => fetch('/x');\n`;
    expect(await regras(codigo, 'apps/web/src/features/portal/x.tsx')).toContain(
      'no-restricted-globals',
    );
    expect(await regras(codigo, 'apps/web/src/api/cliente.ts')).toEqual([]);
  });
});
