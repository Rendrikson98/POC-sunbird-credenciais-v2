import { Migrator } from 'kysely/migration';
import * as m0001 from './migracoes/0001_poc_meta.js';
import * as m0002 from './migracoes/0002_matriculas.js';
import * as m0003 from './migracoes/0003_historico.js';
import * as m0004 from './migracoes/0004_credenciais.js';
import * as m0005 from './migracoes/0005_revogacao.js';
import * as m0006 from './migracoes/0006_lotes_emissao.js';
import * as m0007 from './migracoes/0007_reemissao.js';
import * as m0008 from './migracoes/0008_certificado.js';
import { criarBanco } from './conexao.js';
import { lerConfig } from '../../config.js';

const bd = criarBanco(lerConfig().DATABASE_URL);
// provedor estático: nova migração = novo import aqui
const migrador = new Migrator({
  db: bd,
  provider: {
    getMigrations: async () => ({
      '0001_poc_meta': m0001,
      '0002_matriculas': m0002,
      '0003_historico': m0003,
      '0004_credenciais': m0004,
      '0005_revogacao': m0005,
      '0006_lotes_emissao': m0006,
      '0007_reemissao': m0007,
      '0008_certificado': m0008,
    }),
  },
});

const { error, results } = await migrador.migrateToLatest();
results?.forEach((r) => console.log(`${r.status}: ${r.migrationName}`));
await bd.destroy();
if (error) {
  console.error('Falha na migração:', error instanceof Error ? error.message : 'erro');
  process.exit(1);
}
