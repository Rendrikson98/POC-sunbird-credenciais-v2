import { sql, type Kysely } from 'kysely';

export async function up(bd: Kysely<unknown>): Promise<void> {
  await sql`create table _poc_meta (chave text primary key, valor text not null)`.execute(bd);
}

export async function down(bd: Kysely<unknown>): Promise<void> {
  await sql`drop table _poc_meta`.execute(bd);
}
