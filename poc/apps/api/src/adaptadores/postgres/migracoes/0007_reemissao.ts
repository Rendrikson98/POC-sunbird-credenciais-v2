import { sql, type Kysely } from 'kysely';

export async function up(bd: Kysely<unknown>): Promise<void> {
  await sql`alter table credencial add column desatualizada boolean not null default false`.execute(bd);
  await sql`alter table credencial drop constraint credencial_situacao_check`.execute(bd);
  await sql`alter table credencial add constraint credencial_situacao_check
    check (situacao in ('ofertada', 'recebida', 'expirada', 'revogada', 'substituida'))`.execute(bd);
  await sql`alter table lote_emissao drop constraint lote_emissao_origem_check`.execute(bd);
  await sql`alter table lote_emissao add constraint lote_emissao_origem_check
    check (origem in ('manual', 'automatica', 'reemissao'))`.execute(bd);
}

// Apaga o que usa os valores novos antes de restaurar os checks.
export async function down(bd: Kysely<unknown>): Promise<void> {
  await sql`delete from lote_emissao where origem = 'reemissao'`.execute(bd);
  await sql`alter table lote_emissao drop constraint lote_emissao_origem_check`.execute(bd);
  await sql`alter table lote_emissao add constraint lote_emissao_origem_check
    check (origem in ('manual', 'automatica'))`.execute(bd);
  await sql`delete from credencial where situacao = 'substituida'`.execute(bd);
  await sql`alter table credencial drop constraint credencial_situacao_check`.execute(bd);
  await sql`alter table credencial add constraint credencial_situacao_check
    check (situacao in ('ofertada', 'recebida', 'expirada', 'revogada'))`.execute(bd);
  await sql`alter table credencial drop column desatualizada`.execute(bd);
}
