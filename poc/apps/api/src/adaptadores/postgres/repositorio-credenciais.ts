import { sql, type Kysely } from 'kysely';
import type {
  Emissao,
  MatriculaParaEmissao,
  NovaEmissao,
  Recebimento,
  RepositorioCredenciais,
  TipoCredencial,
} from '../../portas/repositorio-credenciais.js';

interface Linha {
  id: string;
  tipo: TipoCredencial;
  matricula_id: string;
  numero: string;
  cpf: string;
  situacao: Emissao['situacao'];
  oferta_uri: string;
  expira_em: Date;
  emitida_em: Date;
  recebida_em: Date | null;
  revogada_em: Date | null;
  motivo_revogacao: string | null;
  credential_id: string | null;
  status_list_url: string | null;
  status_list_index: number | null;
  status_purpose: string | null;
  dados: unknown;
  desatualizada: boolean;
}

const paraEmissao = (l: Linha): Emissao => ({
  id: l.id,
  tipo: l.tipo,
  matriculaId: l.matricula_id,
  numeroMatricula: l.numero,
  cpf: l.cpf,
  situacao: l.situacao,
  ofertaUri: l.oferta_uri,
  expiraEm: l.expira_em,
  emitidaEm: l.emitida_em,
  recebidaEm: l.recebida_em,
  revogadaEm: l.revogada_em,
  motivoRevogacao: l.motivo_revogacao,
  credentialId: l.credential_id,
  statusListUrl: l.status_list_url,
  statusListIndex: l.status_list_index,
  statusPurpose: l.status_purpose,
  dados: l.dados,
  desatualizada: l.desatualizada,
});

export class RepositorioCredenciaisPostgres implements RepositorioCredenciais {
  constructor(private readonly bd: Kysely<unknown>) {}

  async matriculaPorNumero(numero: string): Promise<MatriculaParaEmissao | null> {
    const { rows } = await sql<MatriculaParaEmissao>`
      select m.id, m.numero, m.cpf, m.escola, m.turma, m.ano_letivo as "anoLetivo", m.situacao,
        (select to_char(c.data_conclusao, 'YYYY-MM-DD') from conclusao c
          where c.matricula_id = m.id and c.ano_letivo = m.ano_letivo) as "dataConclusao"
      from matricula m where m.numero = ${numero}`.execute(this.bd);
    return rows[0] ?? null;
  }

  async registrar(n: NovaEmissao): Promise<Emissao> {
    await sql`
      insert into credencial (id, matricula_id, tipo, situacao, oferta_uri, expira_em, dados)
      values (${n.id}, ${n.matriculaId}, ${n.tipo}, 'ofertada', ${n.ofertaUri}, ${n.expiraEm},
              ${JSON.stringify(n.dados)}::jsonb)`.execute(this.bd);
    return (await this.obter(n.id))!;
  }

  async obter(id: string): Promise<Emissao | null> {
    const { rows } = await sql<Linha>`
      select c.*, m.numero, m.cpf from credencial c join matricula m on m.id = c.matricula_id
      where c.id = ${id}`.execute(this.bd);
    return rows[0] ? paraEmissao(rows[0]) : null;
  }

  async obterPorCredentialId(credentialId: string): Promise<Emissao | null> {
    const { rows } = await sql<Linha>`
      select c.*, m.numero, m.cpf from credencial c join matricula m on m.id = c.matricula_id
      where c.credential_id = ${credentialId} order by c.emitida_em desc limit 1`.execute(this.bd);
    return rows[0] ? paraEmissao(rows[0]) : null;
  }

  async listarPorCpf(cpf: string): Promise<Emissao[]> {
    const { rows } = await sql<Linha>`
      select c.*, m.numero, m.cpf from credencial c join matricula m on m.id = c.matricula_id
      where m.cpf = ${cpf} order by c.emitida_em desc, c.id`.execute(this.bd);
    return rows.map(paraEmissao);
  }

  async vigenteDaMatricula(
    matriculaId: string,
    tipo: TipoCredencial,
    agora: Date,
  ): Promise<boolean> {
    const { rows } = await sql`
      select 1 from credencial
      where matricula_id = ${matriculaId} and tipo = ${tipo}
        and (situacao = 'recebida' or (situacao = 'ofertada' and expira_em >= ${agora}))
      limit 1`.execute(this.bd);
    return rows.length > 0;
  }

  async matriculasElegiveis(
    tipo: TipoCredencial,
    agora: Date,
  ): Promise<{ id: string; numero: string }[]> {
    const { rows } = await sql<{ id: string; numero: string }>`
      select m.id, m.numero from matricula m
      where ${
        tipo === 'certificado'
          ? sql`m.situacao = 'concluida'
            and exists (select 1 from conclusao k where k.matricula_id = m.id and k.ano_letivo = m.ano_letivo)`
          : sql`m.situacao = 'ativa'`
      }
        and not exists (
          select 1 from credencial c
          where c.matricula_id = m.id and c.tipo = ${tipo}
            and (c.situacao = 'recebida' or (c.situacao = 'ofertada' and c.expira_em >= ${agora})))
      order by m.numero`.execute(this.bd);
    return rows;
  }

  async listarOfertadas(): Promise<Emissao[]> {
    const { rows } = await sql<Linha>`
      select c.*, m.numero, m.cpf from credencial c join matricula m on m.id = c.matricula_id
      where c.situacao = 'ofertada' or (c.situacao = 'substituida' and c.expira_em >= now())
      order by c.emitida_em, c.id`.execute(this.bd);
    return rows.map(paraEmissao);
  }

  async listarVigentes(tipo: TipoCredencial, agora: Date): Promise<Emissao[]> {
    const { rows } = await sql<Linha>`
      select c.*, m.numero, m.cpf from credencial c join matricula m on m.id = c.matricula_id
      where c.tipo = ${tipo} and not c.desatualizada
        and (c.situacao = 'recebida' or (c.situacao = 'ofertada' and c.expira_em >= ${agora}))
      order by c.emitida_em, c.id`.execute(this.bd);
    return rows.map(paraEmissao);
  }

  async marcarDesatualizadas(ids: string[]): Promise<void> {
    if (!ids.length) return;
    await sql`update credencial set desatualizada = true
      where id = any(${sql.val(ids)}::uuid[])`.execute(this.bd);
  }

  async marcarSubstituida(id: string): Promise<boolean> {
    const { rows } = await sql`
      update credencial set situacao = 'substituida'
      where id = ${id} and situacao = 'ofertada' returning id`.execute(this.bd);
    return rows.length > 0;
  }

  async vigenteDesatualizadaDaMatricula(
    matriculaId: string,
    tipo: TipoCredencial,
    agora: Date,
  ): Promise<Emissao | null> {
    const { rows } = await sql<Linha>`
      select c.*, m.numero, m.cpf from credencial c join matricula m on m.id = c.matricula_id
      where c.matricula_id = ${matriculaId} and c.tipo = ${tipo} and c.desatualizada
        and (c.situacao = 'recebida' or (c.situacao = 'ofertada' and c.expira_em >= ${agora}))
      order by c.emitida_em desc limit 1`.execute(this.bd);
    return rows[0] ? paraEmissao(rows[0]) : null;
  }

  async matriculasDesatualizadas(
    tipo: TipoCredencial,
    agora: Date,
  ): Promise<{ id: string; numero: string }[]> {
    const { rows } = await sql<{ id: string; numero: string }>`
      select m.id, m.numero from matricula m
      where m.situacao = 'ativa'
        and exists (
          select 1 from credencial c
          where c.matricula_id = m.id and c.tipo = ${tipo} and c.desatualizada
            and (c.situacao = 'recebida' or (c.situacao = 'ofertada' and c.expira_em >= ${agora})))
      order by m.numero`.execute(this.bd);
    return rows;
  }

  async marcarRecebida(id: string, r: Recebimento): Promise<void> {
    await sql`
      update credencial set situacao = 'recebida', recebida_em = ${r.recebidaEm},
        credential_id = ${r.credentialId}, status_list_url = ${r.statusListUrl},
        status_list_index = ${r.statusListIndex}, status_purpose = ${r.statusPurpose}
      where id = ${id} and situacao in ('ofertada', 'substituida')`.execute(this.bd);
  }

  async marcarExpirada(id: string): Promise<void> {
    await sql`update credencial set situacao = 'expirada' where id = ${id}`.execute(this.bd);
  }

  async marcarRevogada(id: string, r: { revogadaEm: Date; motivo: string }): Promise<boolean> {
    const { rows } = await sql`
      update credencial set situacao = 'revogada', revogada_em = ${r.revogadaEm},
        motivo_revogacao = ${r.motivo}
      where id = ${id} and situacao in ('recebida', 'substituida') returning id`.execute(this.bd);
    return rows.length > 0;
  }
}
