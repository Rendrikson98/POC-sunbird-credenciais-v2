import { randomUUID } from 'node:crypto';
import { sql, type Kysely } from 'kysely';
import type { OrigemLote, ResultadoItem } from '../../dominio/lote-emissao.js';
import type { TipoChave, TipoCredencial } from '../../portas/repositorio-credenciais.js';
import type {
  ChaveEmissao,
  ItemNaoEmitido,
  Lote,
  RepositorioLotesEmissao,
} from '../../portas/repositorio-lotes-emissao.js';

// Contagens calculadas na leitura: não há colunas de total para manter em dia.
const colunasLote = sql`l.id, l.tipo, l.origem, l.situacao, l.criado_em as "criadoEm",
  l.concluido_em as "concluidoEm",
  (select count(*) from item_lote_emissao i where i.lote_id = l.id)::int as total,
  (select count(*) from item_lote_emissao i where i.lote_id = l.id and i.situacao = 'pendente')::int as pendentes,
  (select count(*) from item_lote_emissao i where i.lote_id = l.id and i.situacao = 'emitida')::int as emitidas,
  (select count(*) from item_lote_emissao i where i.lote_id = l.id and i.situacao = 'ignorada')::int as ignoradas,
  (select count(*) from item_lote_emissao i where i.lote_id = l.id and i.situacao = 'falha')::int as falhas`;

export class RepositorioLotesEmissaoPostgres implements RepositorioLotesEmissao {
  constructor(private readonly bd: Kysely<unknown>) {}

  async criar(tipo: TipoCredencial, origem: OrigemLote, matriculaIds: string[]): Promise<Lote> {
    const id = randomUUID();
    await this.bd.transaction().execute(async (tx) => {
      await sql`insert into lote_emissao (id, tipo, origem, situacao)
        values (${id}, ${tipo}, ${origem}, 'na_fila')`.execute(tx);
      if (matriculaIds.length > 0) {
        await sql`insert into item_lote_emissao (lote_id, matricula_id, situacao)
          select ${id}, m, 'pendente' from unnest(${matriculaIds}::uuid[]) as m`.execute(tx);
      }
    });
    return (await this.obter(id))!;
  }

  async listar(limite: number): Promise<Lote[]> {
    const { rows } = await sql<Lote>`
      select ${colunasLote} from lote_emissao l
      order by l.criado_em desc, l.id limit ${limite}`.execute(this.bd);
    return rows;
  }

  async obter(id: string): Promise<Lote | null> {
    const { rows } = await sql<Lote>`
      select ${colunasLote} from lote_emissao l where l.id = ${id}`.execute(this.bd);
    return rows[0] ?? null;
  }

  async itensNaoEmitidos(id: string): Promise<ItemNaoEmitido[]> {
    const { rows } = await sql<ItemNaoEmitido>`
      select i.matricula_id as "matriculaId", m.numero as "numeroMatricula", m.cpf, a.nome,
             i.situacao, i.mensagem
      from item_lote_emissao i
      join matricula m on m.id = i.matricula_id
      join aluno a on a.cpf = m.cpf
      where i.lote_id = ${id} and i.situacao <> 'emitida'
      order by m.numero`.execute(this.bd);
    return rows;
  }

  async proximoNaFila() {
    const { rows } = await sql<{ id: string }>`
      update lote_emissao set situacao = 'em_andamento'
      where id = (select id from lote_emissao where situacao = 'na_fila'
                  order by criado_em, id limit 1 for update skip locked)
      returning id`.execute(this.bd);
    if (!rows[0]) return null;
    const lote = (await this.obter(rows[0].id))!;
    const { rows: itens } = await sql<{ matriculaId: string; numero: string }>`
      select i.matricula_id as "matriculaId", m.numero
      from item_lote_emissao i join matricula m on m.id = i.matricula_id
      where i.lote_id = ${lote.id} and i.situacao = 'pendente'
      order by m.numero`.execute(this.bd);
    return { lote, itens };
  }

  async registrarItem(loteId: string, matriculaId: string, r: ResultadoItem): Promise<void> {
    await sql`update item_lote_emissao
      set situacao = ${r.situacao}, mensagem = ${r.mensagem}, emissao_id = ${r.emissaoId}
      where lote_id = ${loteId} and matricula_id = ${matriculaId}`.execute(this.bd);
  }

  async concluir(id: string, agora: Date): Promise<void> {
    await sql`update lote_emissao set situacao = 'concluido', concluido_em = ${agora}
      where id = ${id}`.execute(this.bd);
  }

  async reabrirFalhas(id: string): Promise<number> {
    return this.bd.transaction().execute(async (tx) => {
      const { rows } = await sql`
        update item_lote_emissao set situacao = 'pendente', mensagem = null
        where lote_id = ${id} and situacao = 'falha'
          and exists (select 1 from lote_emissao where id = ${id} and situacao = 'concluido')
        returning matricula_id`.execute(tx);
      if (rows.length > 0) {
        await sql`update lote_emissao set situacao = 'na_fila', concluido_em = null
          where id = ${id}`.execute(tx);
      }
      return rows.length;
    });
  }

  async recuperarInterrompidos(): Promise<number> {
    return this.bd.transaction().execute(async (tx) => {
      await sql`update item_lote_emissao set situacao = 'falha', mensagem = 'Processamento interrompido.'
        where situacao = 'pendente'
          and lote_id in (select id from lote_emissao where situacao <> 'concluido')`.execute(tx);
      const { rows } = await sql`update lote_emissao set situacao = 'concluido', concluido_em = now()
        where situacao <> 'concluido' returning id`.execute(tx);
      return rows.length;
    });
  }

  async haLoteAtivo(): Promise<boolean> {
    const { rows } = await sql`select 1 from lote_emissao where situacao <> 'concluido' limit 1`.execute(this.bd);
    return rows.length > 0;
  }

  async chaves(): Promise<ChaveEmissao[]> {
    const { rows } = await sql<ChaveEmissao>`select tipo, ligada from chave_emissao order by tipo`.execute(this.bd);
    return rows;
  }

  async definirChave(tipo: TipoChave, ligada: boolean): Promise<void> {
    await sql`insert into chave_emissao (tipo, ligada) values (${tipo}, ${ligada})
      on conflict (tipo) do update set ligada = excluded.ligada`.execute(this.bd);
  }
}
