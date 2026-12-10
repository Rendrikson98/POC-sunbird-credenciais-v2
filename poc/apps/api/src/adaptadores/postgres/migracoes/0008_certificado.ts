import { sql, type Kysely } from 'kysely';

export async function up(bd: Kysely<unknown>): Promise<void> {
  await sql`alter table credencial drop constraint credencial_tipo_check`.execute(bd);
  await sql`alter table credencial add constraint credencial_tipo_check
    check (tipo in ('escolar', 'certificado'))`.execute(bd);
  await sql`alter table lote_emissao drop constraint lote_emissao_tipo_check`.execute(bd);
  await sql`alter table lote_emissao add constraint lote_emissao_tipo_check
    check (tipo in ('escolar', 'certificado'))`.execute(bd);
}

// Apaga o que usa o valor novo antes de restaurar os checks (os itens saem junto, em cascata).
export async function down(bd: Kysely<unknown>): Promise<void> {
  await sql`delete from lote_emissao where tipo = 'certificado'`.execute(bd);
  await sql`delete from credencial where tipo = 'certificado'`.execute(bd);
  await sql`alter table lote_emissao drop constraint lote_emissao_tipo_check`.execute(bd);
  await sql`alter table lote_emissao add constraint lote_emissao_tipo_check check (tipo in ('escolar'))`.execute(bd);
  await sql`alter table credencial drop constraint credencial_tipo_check`.execute(bd);
  await sql`alter table credencial add constraint credencial_tipo_check check (tipo in ('escolar'))`.execute(bd);
}
