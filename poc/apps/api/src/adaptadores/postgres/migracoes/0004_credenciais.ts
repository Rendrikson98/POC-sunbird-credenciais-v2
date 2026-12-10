import { sql, type Kysely } from 'kysely';

export async function up(bd: Kysely<unknown>): Promise<void> {
  await sql`create table credencial (
    id uuid primary key,
    matricula_id uuid not null references matricula (id) on delete cascade,
    tipo text not null check (tipo in ('escolar')),
    situacao text not null check (situacao in ('ofertada', 'recebida', 'expirada')),
    oferta_uri text not null,
    expira_em timestamptz not null,
    emitida_em timestamptz not null default now(),
    recebida_em timestamptz,
    credential_id text,
    status_list_url text,
    status_list_index int,
    status_purpose text,
    dados jsonb not null
  )`.execute(bd);
  await sql`create index credencial_matricula on credencial (matricula_id, tipo)`.execute(bd);
}

export async function down(bd: Kysely<unknown>): Promise<void> {
  await sql`drop table credencial`.execute(bd);
}
