import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const infraApi = ['fastify', 'fastify-*', 'kysely', 'kysely/*', 'pg'];

const proibe = (grupos) => ({
  'no-restricted-imports': ['error', { patterns: grupos }],
});

const grupo = (group, message) => ({ group, message });

export default tseslint.config(
  // scripts k6 (globais e módulos próprios do k6) e dados gerados dos testes de carga
  { ignores: ['**/dist/**', '**/node_modules/**', 'testes-carga/cenarios/**', 'testes-carga/lib/**', 'testes-carga/.dados/**', 'testes-carga/resultados/**'] },
  js.configs.recommended,
  tseslint.configs.recommended,
  { languageOptions: { globals: { ...globals.node } } },

  {
    files: ['apps/api/src/dominio/**'],
    rules: proibe([
      grupo(
        ['**/aplicacao/**', '**/portas/**', '**/adaptadores/**'],
        'dominio nao pode depender de aplicacao, portas nem adaptadores; ele e a camada mais interna.',
      ),
      grupo(infraApi, 'dominio nao pode depender de framework ou driver (fastify, kysely, pg).'),
    ]),
  },
  {
    files: ['apps/api/src/aplicacao/**'],
    rules: proibe([
      grupo(
        ['**/adaptadores/**'],
        'aplicacao nao pode depender de adaptadores; use uma porta (portas/).',
      ),
      grupo(infraApi, 'aplicacao nao pode depender de framework ou driver; use uma porta.'),
    ]),
  },
  {
    files: ['apps/api/src/portas/**'],
    rules: proibe([
      grupo(
        ['**/aplicacao/**', '**/adaptadores/**'],
        'portas so declaram contratos; nao podem depender de aplicacao nem de adaptadores.',
      ),
    ]),
  },

  {
    files: ['apps/api/src/**/*.ts'],
    ignores: ['apps/api/src/adaptadores/**', '**/*.test.ts'],
    rules: {
      'no-restricted-globals': [
        'error',
        {
          name: 'fetch',
          message: 'Dominio e aplicacao nao fazem I/O; use uma porta (portas/) implementada em adaptadores/.',
        },
      ],
    },
  },
  {
    files: ['apps/web/src/**/*.{ts,tsx}'],
    languageOptions: { globals: { ...globals.browser } },
  },
  {
    files: ['apps/web/src/**/*.{ts,tsx}'],
    ignores: ['apps/web/src/api/**', '**/*.test.{ts,tsx}'],
    rules: {
      'no-restricted-globals': [
        'error',
        { name: 'fetch', message: 'Chamadas HTTP ficam em src/api/; use o cliente de la.' },
      ],
    },
  },
  {
    files: ['apps/web/src/**/*.{ts,tsx}'],
    ...reactHooks.configs.flat.recommended,
  },
  {
    files: ['apps/web/src/features/**'],
    rules: proibe([
      grupo(
        // `../[a-zA-Z0-9_]*` pega subir um nivel e entrar em irmao (outra feature); `../../api` e `../../componentes` seguem livres.
        ['../[a-zA-Z0-9_]*', '**/features/**'],
        'uma feature nao pode importar outra feature nem subir para a pasta irma; use api/ ou componentes/.',
      ),
    ]),
  },

  prettier,
);
