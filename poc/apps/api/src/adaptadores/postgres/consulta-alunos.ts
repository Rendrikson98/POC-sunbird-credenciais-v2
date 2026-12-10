import { sql, type Kysely, type RawBuilder } from 'kysely';
import { situacaoAtual } from '../../dominio/credencial-escolar.js';
import type { Situacao } from '../../dominio/matricula.js';
import type {
  AlunoDetalhado,
  AlunoResumo,
  ConsultaAlunos,
  FiltroAlunos,
  HistoricoMatricula,
} from '../../portas/consulta-alunos.js';
import type { SituacaoEmissao } from '../../portas/repositorio-credenciais.js';

const escaparLike = (t: string) => t.replace(/[\\%_]/g, '\\$&');

interface LinhaLista {
  cpf: string;
  nome: string;
  data_nascimento: string;
  numero: string | null;
  escola: string | null;
  turma: string | null;
  ano_letivo: number | null;
  situacao: Situacao | null;
  cred_situacao: SituacaoEmissao | null;
  cred_expira_em: Date | null;
  cred_desatualizada: boolean | null;
  total: string; // count(*) é bigint: o pg devolve texto
}

export class ConsultaAlunosPostgres implements ConsultaAlunos {
  constructor(
    private readonly bd: Kysely<unknown>,
    private readonly agora: () => Date = () => new Date(),
  ) {}

  async listar(f: FiltroAlunos): Promise<{ itens: AlunoResumo[]; total: number }> {
    const condicoes: RawBuilder<unknown>[] = [];
    if (f.cpfContem) condicoes.push(sql`position(${f.cpfContem} in a.cpf) > 0`);
    if (f.nomeContem)
      // shortcut: busca por nome faz varredura sequencial (ok até ~20.000 alunos); trocar por pg_trgm + unaccent se a lista crescer muito.
      condicoes.push(
        sql`translate(lower(a.nome), 'áàâãäéèêëíìîïóòôõöúùûüçñ', 'aaaaaeeeeiiiiooooouuuucn') like ${'%' + escaparLike(f.nomeContem) + '%'} escape '\\'`,
      );
    if (f.escola) condicoes.push(sql`m.escola = ${f.escola}`);
    if (f.situacao) condicoes.push(sql`m.situacao = ${f.situacao}`);
    const onde = condicoes.length ? sql`where ${sql.join(condicoes, sql` and `)}` : sql``;
    const base = sql`
      select a.cpf, a.nome, to_char(a.data_nascimento, 'YYYY-MM-DD') as data_nascimento,
             m.numero, m.escola, m.turma, m.ano_letivo, m.situacao,
             c.situacao as cred_situacao, c.expira_em as cred_expira_em,
             c.desatualizada as cred_desatualizada
      from aluno a
      left join lateral (
        select * from matricula m where m.cpf = a.cpf
        order by m.ano_letivo desc, m.criada_em desc limit 1
      ) m on true
      left join lateral (
        select c.situacao, c.expira_em, c.desatualizada from credencial c
        where c.matricula_id = m.id and c.tipo = 'escolar'
        order by c.emitida_em desc limit 1
      ) c on true
      ${onde}`;
    const { rows } = await sql<LinhaLista>`
      with base as (${base})
      select *, count(*) over () as total from base
      order by nome, cpf
      limit ${f.tamanho} offset ${(f.pagina - 1) * f.tamanho}`.execute(this.bd);

    let total = rows[0] ? Number(rows[0].total) : 0;
    if (!rows.length && f.pagina > 1) {
      // Página além do fim: sem linhas não há count(*) over (); só aqui paga a contagem à parte.
      const r = await sql<{ n: string }>`with base as (${base}) select count(*) as n from base`.execute(
        this.bd,
      );
      total = Number(r.rows[0]!.n);
    }
    const agora = this.agora();
    return {
      total,
      itens: rows.map((r) => ({
        cpf: r.cpf,
        nome: r.nome,
        dataNascimento: r.data_nascimento,
        matriculaAtual: r.numero
          ? {
              numero: r.numero,
              escola: r.escola!,
              turma: r.turma!,
              anoLetivo: r.ano_letivo!,
              situacao: r.situacao!,
            }
          : null,
        credencialEscolar: r.cred_situacao
          ? situacaoAtual({ situacao: r.cred_situacao, expiraEm: r.cred_expira_em! }, agora)
          : null,
        credencialEscolarDesatualizada: r.cred_desatualizada ?? false,
      })),
    };
  }

  async detalhar(cpf: string): Promise<AlunoDetalhado | null> {
    const aluno = (
      await sql<{ cpf: string; nome: string; data_nascimento: string }>`
        select cpf, nome, to_char(data_nascimento, 'YYYY-MM-DD') as data_nascimento
        from aluno where cpf = ${cpf}`.execute(this.bd)
    ).rows[0];
    if (!aluno) return null;

    const mats = (
      await sql<{
        id: string;
        numero: string;
        escola: string;
        turma: string;
        ano_letivo: number;
        situacao: Situacao;
      }>`select id, numero, escola, turma, ano_letivo, situacao from matricula
         where cpf = ${cpf} order by ano_letivo desc, criada_em desc`.execute(this.bd)
    ).rows;
    const historico = new Map<string, HistoricoMatricula>(
      mats.map((m) => [
        m.id,
        {
          numero: m.numero,
          escola: m.escola,
          turma: m.turma,
          anoLetivo: m.ano_letivo,
          situacao: m.situacao,
          frequencias: [],
          notas: [],
          conclusao: null,
        },
      ]),
    );

    if (mats.length) {
      const ids = sql`any(${sql.val(mats.map((m) => m.id))}::uuid[])`;
      const [freq, notas, conc] = await Promise.all([
        sql<{ matricula_id: string; ano_letivo: number; aulas_dadas: number; faltas: number; percentual: number }>`
          select matricula_id, ano_letivo, aulas_dadas, faltas, percentual::float8 as percentual
          from frequencia where matricula_id = ${ids} order by ano_letivo`.execute(this.bd),
        sql<{ matricula_id: string; ano_letivo: number; disciplina: string; nota: number }>`
          select matricula_id, ano_letivo, disciplina, nota::float8 as nota
          from nota where matricula_id = ${ids} order by ano_letivo, disciplina`.execute(this.bd),
        sql<{ matricula_id: string; ano_letivo: number; data_conclusao: string }>`
          select matricula_id, ano_letivo, to_char(data_conclusao, 'YYYY-MM-DD') as data_conclusao
          from conclusao where matricula_id = ${ids} order by ano_letivo desc`.execute(this.bd),
      ]);
      for (const r of freq.rows)
        historico.get(r.matricula_id)!.frequencias.push({
          anoLetivo: r.ano_letivo,
          aulasDadas: r.aulas_dadas,
          faltas: r.faltas,
          percentual: r.percentual,
        });
      for (const r of notas.rows)
        historico.get(r.matricula_id)!.notas.push({
          anoLetivo: r.ano_letivo,
          disciplina: r.disciplina,
          nota: r.nota,
        });
      for (const r of conc.rows)
        historico.get(r.matricula_id)!.conclusao ??= {
          anoLetivo: r.ano_letivo,
          dataConclusao: r.data_conclusao,
        };
    }

    return {
      cpf: aluno.cpf,
      nome: aluno.nome,
      dataNascimento: aluno.data_nascimento,
      matriculas: [...historico.values()],
    };
  }
}
