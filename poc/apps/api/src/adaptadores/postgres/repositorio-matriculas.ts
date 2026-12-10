import { sql, type Kysely, type Transaction } from 'kysely';
import { chaveMatricula, type MatriculaValida, type Situacao } from '../../dominio/matricula.js';
import type {
  ChaveMatricula,
  LoteGravado,
  LoteNovo,
  NovaMatriculaManual,
  RegistrosLote,
  RepositorioMatriculas,
  ResultadoMatricular,
  ResultadoTransferir,
  ResumoZerar,
  TipoPlanilha,
} from '../../portas/repositorio-matriculas.js';

const BLOCO = 1000;

function blocos<T>(itens: T[]): T[][] {
  const saida: T[][] = [];
  for (let i = 0; i < itens.length; i += BLOCO) saida.push(itens.slice(i, i + BLOCO));
  return saida;
}

// Compartilhada com a matrícula manual; espera uma coluna `ano` no select.
const NUMERO_MATRICULA = sql`ano || '-' || lpad(nextval('matricula_numero_seq')::text, 6, '0')`;

class Reverter extends Error {}

/** Número da nova matrícula `ativa`, ou null se o aluno já tem matrícula nessa escola e turma. */
async function inserirAtiva(
  tx: Transaction<unknown>,
  m: { cpf: string; escola: string; turma: string; anoLetivo: number },
): Promise<string | null> {
  const { rows } = await sql<{ numero: string }>`
    insert into matricula (numero, cpf, escola, turma, ano_letivo, situacao)
    select ${NUMERO_MATRICULA}, cpf, escola, turma, ano, 'ativa'
    from (select ${m.cpf}::char(11) as cpf, ${m.escola}::text as escola, ${m.turma}::text as turma, ${m.anoLetivo}::int as ano) t
    on conflict (cpf, escola, turma) do nothing
    returning numero`.execute(tx);
  return rows[0]?.numero ?? null;
}

const chave = (m: { cpf: string; escola: string; turma: string }) =>
  `${m.cpf}|${m.escola}|${m.turma}`;

/** Fica a última ocorrência de cada chave (a ordem de inserção do Map não importa). */
function ultimaPor<T>(itens: T[], f: (i: T) => string): T[] {
  return [...new Map(itens.map((i) => [f(i), i])).values()];
}

interface LinhaLote {
  id: string;
  tipo: TipoPlanilha;
  arquivo: string;
  recebido_em: Date;
  total: number;
  aceitas: number;
  rejeitadas: number;
  novas: number;
  atualizadas: number;
  rejeicoes: LoteGravado['rejeicoes'];
}

const paraLote = (l: LinhaLote): LoteGravado => ({
  id: l.id,
  tipo: l.tipo,
  arquivo: l.arquivo,
  recebidoEm: l.recebido_em.toISOString(),
  total: l.total,
  aceitas: l.aceitas,
  rejeitadas: l.rejeitadas,
  novas: l.novas,
  atualizadas: l.atualizadas,
  rejeicoes: l.rejeicoes,
});

/** Devolve quantas matrículas eram novas. */
async function gravarMatriculas(
  tx: Transaction<unknown>,
  matriculas: MatriculaValida[],
): Promise<number> {
  const alunos = ultimaPor(matriculas, (m) => m.cpf);
  const unicas = ultimaPor(matriculas, chave);

  for (const b of blocos(alunos)) {
    await sql`
      insert into aluno (cpf, nome, data_nascimento)
      select * from unnest(${b.map((a) => a.cpf)}::char(11)[], ${b.map((a) => a.nome)}::text[], ${b.map((a) => a.nascimento)}::date[])
      on conflict (cpf) do update
        set nome = excluded.nome, data_nascimento = excluded.data_nascimento, atualizado_em = now()`.execute(
      tx,
    );
  }

  // chaves já existentes para os CPFs do lote
  const existentes = new Set<string>();
  for (const b of blocos(alunos)) {
    const { rows } = await sql<{ cpf: string; escola: string; turma: string }>`
      select cpf, escola, turma from matricula where cpf = any(${b.map((a) => a.cpf)}::char(11)[])`.execute(
      tx,
    );
    rows.forEach((r) => existentes.add(chave(r)));
  }
  const novas = unicas.filter((m) => !existentes.has(chave(m)));
  const antigas = unicas.filter((m) => existentes.has(chave(m)));

  for (const b of blocos(novas)) {
    await sql`
      insert into matricula (numero, cpf, escola, turma, ano_letivo, situacao)
      select ${NUMERO_MATRICULA}, cpf, escola, turma, ano, situacao
      from unnest(${b.map((m) => m.cpf)}::char(11)[], ${b.map((m) => m.escola)}::text[], ${b.map((m) => m.turma)}::text[],
                  ${b.map((m) => m.anoLetivo)}::int[], ${b.map((m) => m.situacao)}::text[])
        as t(cpf, escola, turma, ano, situacao)`.execute(tx);
  }
  for (const b of blocos(antigas)) {
    await sql`
      update matricula m set situacao = case when m.situacao = 'concluida' then m.situacao else t.situacao end, ano_letivo = t.ano, atualizada_em = now()
      from unnest(${b.map((x) => x.cpf)}::char(11)[], ${b.map((x) => x.escola)}::text[], ${b.map((x) => x.turma)}::text[],
                  ${b.map((x) => x.anoLetivo)}::int[], ${b.map((x) => x.situacao)}::text[])
        as t(cpf, escola, turma, ano, situacao)
      where m.cpf = t.cpf and m.escola = t.escola and m.turma = t.turma`.execute(tx);
  }

  return novas.length;
}

type Historico = Exclude<RegistrosLote, { tipo: 'matricula' }>;

/** Grava frequência, notas ou conclusões; devolve quantas linhas eram novas (xmax = 0). Concluintes também concluem a matrícula. */
async function gravarHistorico(tx: Transaction<unknown>, r: Historico): Promise<number> {
  let novas = 0;
  const contar = (rows: { inserida: boolean }[]) =>
    (novas += rows.filter((x) => x.inserida).length);
  switch (r.tipo) {
    case 'frequencia':
      for (const b of blocos(ultimaPor(r.itens, (i) => `${chave(i)}|${i.anoLetivo}`))) {
        contar(
          (
            await sql<{ inserida: boolean }>`
              insert into frequencia (matricula_id, ano_letivo, aulas_dadas, faltas, percentual)
              select m.id, t.ano, t.aulas, t.faltas, t.perc
              from unnest(${b.map((x) => x.cpf)}::char(11)[], ${b.map((x) => x.escola)}::text[], ${b.map((x) => x.turma)}::text[],
                          ${b.map((x) => x.anoLetivo)}::int[], ${b.map((x) => x.aulas)}::int[], ${b.map((x) => x.faltas)}::int[],
                          ${b.map((x) => x.percentual)}::numeric[])
                as t(cpf, escola, turma, ano, aulas, faltas, perc)
              join matricula m on m.cpf = t.cpf and m.escola = t.escola and m.turma = t.turma
              on conflict (matricula_id, ano_letivo) do update
                set aulas_dadas = excluded.aulas_dadas, faltas = excluded.faltas, percentual = excluded.percentual, atualizada_em = now()
              returning (xmax = 0) as inserida`.execute(tx)
          ).rows,
        );
      }
      break;
    case 'notas':
      for (const b of blocos(
        ultimaPor(r.itens, (i) => `${chave(i)}|${i.anoLetivo}|${i.disciplina}`),
      )) {
        contar(
          (
            await sql<{ inserida: boolean }>`
              insert into nota (matricula_id, ano_letivo, disciplina, nota)
              select m.id, t.ano, t.disciplina, t.nota
              from unnest(${b.map((x) => x.cpf)}::char(11)[], ${b.map((x) => x.escola)}::text[], ${b.map((x) => x.turma)}::text[],
                          ${b.map((x) => x.anoLetivo)}::int[], ${b.map((x) => x.disciplina)}::text[], ${b.map((x) => x.nota)}::numeric[])
                as t(cpf, escola, turma, ano, disciplina, nota)
              join matricula m on m.cpf = t.cpf and m.escola = t.escola and m.turma = t.turma
              on conflict (matricula_id, ano_letivo, disciplina) do update
                set nota = excluded.nota, atualizada_em = now()
              returning (xmax = 0) as inserida`.execute(tx)
          ).rows,
        );
      }
      break;
    case 'concluintes':
      for (const b of blocos(ultimaPor(r.itens, (i) => `${chave(i)}|${i.anoLetivo}`))) {
        const cpfs = b.map((x) => x.cpf);
        const escolas = b.map((x) => x.escola);
        const turmas = b.map((x) => x.turma);
        contar(
          (
            await sql<{ inserida: boolean }>`
              insert into conclusao (matricula_id, ano_letivo, data_conclusao)
              select m.id, t.ano, t.dt
              from unnest(${cpfs}::char(11)[], ${escolas}::text[], ${turmas}::text[], ${b.map((x) => x.anoLetivo)}::int[],
                          ${b.map((x) => x.dataConclusao)}::date[])
                as t(cpf, escola, turma, ano, dt)
              join matricula m on m.cpf = t.cpf and m.escola = t.escola and m.turma = t.turma
              on conflict (matricula_id, ano_letivo) do update set data_conclusao = excluded.data_conclusao
              returning (xmax = 0) as inserida`.execute(tx)
          ).rows,
        );
        await sql`
          update matricula m set situacao = 'concluida', atualizada_em = now()
          from unnest(${cpfs}::char(11)[], ${escolas}::text[], ${turmas}::text[]) as t(cpf, escola, turma)
          where m.cpf = t.cpf and m.escola = t.escola and m.turma = t.turma`.execute(tx);
      }
      break;
  }
  return novas;
}

export class RepositorioMatriculasPostgres implements RepositorioMatriculas {
  constructor(private readonly bd: Kysely<unknown>) {}

  async gravarLote(lote: LoteNovo, registros: RegistrosLote): Promise<LoteGravado> {
    return this.bd.transaction().execute(async (tx) => {
      const aceitas = registros.itens.length;
      const novas =
        registros.tipo === 'matricula'
          ? await gravarMatriculas(tx, registros.itens)
          : await gravarHistorico(tx, registros);
      const { rows } = await sql<LinhaLote>`
        insert into lote_importacao (tipo, arquivo, total, aceitas, rejeitadas, novas, atualizadas, rejeicoes)
        values (${lote.tipo}, ${lote.arquivo}, ${lote.total}, ${aceitas}, ${lote.rejeicoes.length},
                ${novas}, ${aceitas - novas}, ${JSON.stringify(lote.rejeicoes)}::jsonb)
        returning *`.execute(tx);
      return paraLote(rows[0]!);
    });
  }

  async ativaNoAno(cpf: string, anoLetivo: number): Promise<boolean> {
    const { rows } = await sql`
      select 1 from matricula where cpf = ${cpf} and ano_letivo = ${anoLetivo} and situacao = 'ativa' limit 1`.execute(this.bd);
    return rows.length > 0;
  }

  async matricularManual(n: NovaMatriculaManual): Promise<ResultadoMatricular> {
    return this.bd.transaction().execute(async (tx) => {
      await sql`
        insert into aluno (cpf, nome, data_nascimento) values (${n.cpf}, ${n.nome}, ${n.nascimento}::date)
        on conflict (cpf) do nothing`.execute(tx);
      const ativa = await sql`
        select 1 from matricula where cpf = ${n.cpf} and ano_letivo = ${n.anoLetivo} and situacao = 'ativa' limit 1`.execute(tx);
      if (ativa.rows.length > 0) return { tipo: 'ativa-no-ano', ano: n.anoLetivo };
      const numero = await inserirAtiva(tx, n);
      return numero ? { tipo: 'ok', numero } : { tipo: 'repetida' };
    });
  }

  async transferir(p: {
    origemId: string;
    escola: string;
    turma: string;
    anoLetivo: number;
  }): Promise<ResultadoTransferir> {
    try {
      return await this.bd.transaction().execute(async (tx) => {
        const origem = await sql<{ cpf: string }>`
          update matricula set situacao = 'transferida', atualizada_em = now()
          where id = ${p.origemId} and situacao = 'ativa' returning cpf`.execute(tx);
        if (!origem.rows[0]) return { tipo: 'origem-inativa' } as const;
        const numero = await inserirAtiva(tx, { ...p, cpf: origem.rows[0].cpf });
        if (!numero) throw new Reverter();
        await sql`
          update credencial set situacao = 'substituida'
          where matricula_id = ${p.origemId} and situacao = 'ofertada' and expira_em >= now()`.execute(tx);
        return { tipo: 'ok', numero } as const;
      });
    } catch (erro) {
      if (erro instanceof Reverter) return { tipo: 'repetida' };
      throw erro;
    }
  }

  async situacoesDasMatriculas(chaves: ChaveMatricula[]): Promise<Map<string, Situacao>> {
    const pedidas = new Set(chaves.map(chaveMatricula));
    const saida = new Map<string, Situacao>();
    for (const b of blocos([...new Set(chaves.map((c) => c.cpf))])) {
      const { rows } = await sql<ChaveMatricula & { situacao: Situacao }>`
        select cpf, escola, turma, situacao from matricula where cpf = any(${b}::char(11)[])`.execute(
        this.bd,
      );
      for (const r of rows)
        if (pedidas.has(chaveMatricula(r))) saida.set(chaveMatricula(r), r.situacao);
    }
    return saida;
  }

  async listarLotes(): Promise<LoteGravado[]> {
    const { rows } =
      await sql<LinhaLote>`select * from lote_importacao order by recebido_em desc, id`.execute(
        this.bd,
      );
    return rows.map(paraLote);
  }

  async zerar(): Promise<ResumoZerar | { recusado: string }> {
    return this.bd.transaction().execute(async (tx) => {
      const ativo = await sql`select 1 from lote_emissao where situacao <> 'concluido' limit 1`.execute(tx);
      if (ativo.rows.length > 0) return { recusado: 'Há um lote de emissão em andamento.' };
      const { rows } = await sql<ResumoZerar>`
        select (select count(*) from aluno)::int as alunos,
               (select count(*) from matricula)::int as matriculas,
               (select count(*) from lote_importacao)::int as lotes,
               (select count(*) from frequencia)::int as frequencias,
               (select count(*) from nota)::int as notas,
               (select count(*) from conclusao)::int as conclusoes,
               (select count(*) from credencial)::int as credenciais,
               (select count(*) from lote_emissao)::int as "lotesEmissao"`.execute(tx);
      await sql`truncate item_lote_emissao, lote_emissao, credencial, lote_importacao, conclusao, nota, frequencia, matricula, aluno`.execute(
        tx,
      );
      await sql`alter sequence matricula_numero_seq restart`.execute(tx);
      return rows[0]!;
    });
  }
}
