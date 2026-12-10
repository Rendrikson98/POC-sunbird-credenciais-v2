import { sql, type Kysely } from 'kysely';

export async function up(bd: Kysely<unknown>): Promise<void> {
  await sql`create table aluno (
    cpf char(11) primary key,
    nome text not null,
    data_nascimento date not null,
    criado_em timestamptz not null default now(),
    atualizado_em timestamptz not null default now()
  )`.execute(bd);
  await sql`create sequence matricula_numero_seq`.execute(bd);
  await sql`create table matricula (
    id uuid primary key default gen_random_uuid(),
    numero text not null unique,
    cpf char(11) not null references aluno (cpf),
    escola text not null,
    turma text not null,
    ano_letivo int not null,
    situacao text not null check (situacao in ('ativa', 'transferida', 'cancelada', 'concluida')),
    criada_em timestamptz not null default now(),
    atualizada_em timestamptz not null default now(),
    unique (cpf, escola, turma)
  )`.execute(bd);
  await sql`create table lote_importacao (
    id uuid primary key default gen_random_uuid(),
    tipo text not null,
    arquivo text not null,
    recebido_em timestamptz not null default now(),
    total int not null,
    aceitas int not null,
    rejeitadas int not null,
    novas int not null,
    atualizadas int not null,
    rejeicoes jsonb not null default '[]'
  )`.execute(bd);
}

export async function down(bd: Kysely<unknown>): Promise<void> {
  await sql`drop table lote_importacao`.execute(bd);
  await sql`drop table matricula`.execute(bd);
  await sql`drop table aluno`.execute(bd);
  await sql`drop sequence matricula_numero_seq`.execute(bd);
}
