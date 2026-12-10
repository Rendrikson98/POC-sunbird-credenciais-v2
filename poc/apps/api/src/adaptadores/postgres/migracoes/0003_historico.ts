import { sql, type Kysely } from 'kysely';

export async function up(bd: Kysely<unknown>): Promise<void> {
  await sql`create table frequencia (
    matricula_id uuid not null references matricula (id) on delete cascade,
    ano_letivo int not null,
    aulas_dadas int not null,
    faltas int not null,
    percentual numeric(4,1) not null,
    atualizada_em timestamptz not null default now(),
    primary key (matricula_id, ano_letivo)
  )`.execute(bd);
  await sql`create table nota (
    matricula_id uuid not null references matricula (id) on delete cascade,
    ano_letivo int not null,
    disciplina text not null,
    nota numeric(3,1) not null check (nota between 0 and 10),
    atualizada_em timestamptz not null default now(),
    primary key (matricula_id, ano_letivo, disciplina)
  )`.execute(bd);
  await sql`create table conclusao (
    matricula_id uuid not null references matricula (id) on delete cascade,
    ano_letivo int not null,
    data_conclusao date not null,
    registrada_em timestamptz not null default now(),
    primary key (matricula_id, ano_letivo)
  )`.execute(bd);
  await sql`alter table lote_importacao add constraint lote_importacao_tipo_check
    check (tipo in ('matricula', 'frequencia', 'notas', 'concluintes'))`.execute(bd);
}

export async function down(bd: Kysely<unknown>): Promise<void> {
  await sql`alter table lote_importacao drop constraint lote_importacao_tipo_check`.execute(bd);
  await sql`drop table conclusao`.execute(bd);
  await sql`drop table nota`.execute(bd);
  await sql`drop table frequencia`.execute(bd);
}
