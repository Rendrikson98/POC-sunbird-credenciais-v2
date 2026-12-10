import { sql, type Kysely } from 'kysely';

export async function up(bd: Kysely<unknown>): Promise<void> {
  await sql`alter table credencial drop constraint credencial_situacao_check`.execute(bd);
  await sql`alter table credencial add constraint credencial_situacao_check
    check (situacao in ('ofertada', 'recebida', 'expirada', 'revogada'))`.execute(bd);
  await sql`alter table credencial add column revogada_em timestamptz, add column motivo_revogacao text`.execute(bd);
}

// Falha se houver linha 'revogada': de propósito, para não perder a revogação sem querer.
export async function down(bd: Kysely<unknown>): Promise<void> {
  await sql`alter table credencial drop column revogada_em, drop column motivo_revogacao`.execute(bd);
  await sql`alter table credencial drop constraint credencial_situacao_check`.execute(bd);
  await sql`alter table credencial add constraint credencial_situacao_check
    check (situacao in ('ofertada', 'recebida', 'expirada'))`.execute(bd);
}
