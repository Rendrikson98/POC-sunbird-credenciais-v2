import { Kysely, PostgresDialect } from 'kysely';
import pg from 'pg';

export function criarPool(databaseUrl: string): pg.Pool {
  const pool = new pg.Pool({ connectionString: databaseUrl, connectionTimeoutMillis: 2000 });
  // Sem este ouvinte, uma conexão ociosa derrubada pelo banco (ex.: Postgres reiniciado) emite
  // 'error' sem tratamento e encerra a api. O pool descarta a conexão e abre outra na próxima consulta;
  // a indisponibilidade aparece em GET /saude pela sonda.
  pool.on('error', () => {});
  return pool;
}

export function criarBanco(databaseUrl: string): Kysely<unknown> {
  return new Kysely<unknown>({ dialect: new PostgresDialect({ pool: criarPool(databaseUrl) }) });
}
