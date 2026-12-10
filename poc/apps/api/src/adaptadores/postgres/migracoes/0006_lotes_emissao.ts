import { sql, type Kysely } from 'kysely';

export async function up(bd: Kysely<unknown>): Promise<void> {
  await sql`create table lote_emissao (
    id uuid primary key,
    tipo text not null check (tipo in ('escolar')),
    origem text not null check (origem in ('manual', 'automatica')),
    situacao text not null check (situacao in ('na_fila', 'em_andamento', 'concluido')),
    criado_em timestamptz not null default now(),
    concluido_em timestamptz
  )`.execute(bd);
  await sql`create table item_lote_emissao (
    lote_id uuid not null references lote_emissao (id) on delete cascade,
    matricula_id uuid not null references matricula (id) on delete cascade,
    situacao text not null check (situacao in ('pendente', 'emitida', 'ignorada', 'falha')),
    mensagem text,
    emissao_id uuid references credencial (id) on delete set null,
    primary key (lote_id, matricula_id)
  )`.execute(bd);
  await sql`create table chave_emissao (
    tipo text primary key check (tipo in ('escolar')),
    ligada boolean not null
  )`.execute(bd);
  await sql`insert into chave_emissao values ('escolar', false)`.execute(bd);
}

export async function down(bd: Kysely<unknown>): Promise<void> {
  await sql`drop table chave_emissao`.execute(bd);
  await sql`drop table item_lote_emissao`.execute(bd);
  await sql`drop table lote_emissao`.execute(bd);
}
