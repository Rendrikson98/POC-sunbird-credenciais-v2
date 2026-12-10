import { readFileSync } from 'node:fs';
import { sql } from 'kysely';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { validarLinhaMatricula, type MatriculaValida } from '../../dominio/matricula.js';
import { validarLinhaNota, type NotaValida } from '../../dominio/nota.js';
import type { TipoPlanilha } from '../../portas/repositorio-matriculas.js';
import { importarPlanilha } from '../../aplicacao/importar-planilha.js';
import { lerCsv } from '../../dominio/planilha/ler-csv.js';
import { criarBanco } from './conexao.js';
import { RepositorioCredenciaisPostgres } from './repositorio-credenciais.js';
import { RepositorioMatriculasPostgres } from './repositorio-matriculas.js';

const url = process.env.DATABASE_URL ?? 'postgres://poc:poc@localhost:5437/gestao_escolar';

function planilhaExemplo(): MatriculaValida[] {
  const texto = readFileSync(new URL('../../../../../exemplos/01-matriculas.csv', import.meta.url), 'utf8');
  const lido = lerCsv(texto);
  if ('erro' in lido) throw new Error(lido.erro);
  return lido.linhas.map((l) => {
    const r = validarLinhaMatricula(l.valores);
    if (!r.ok) throw new Error(r.motivo);
    return r.dados;
  });
}

const lote = (total: number, rejeicoes: { linha: number; motivo: string }[] = []) => ({
  tipo: 'matricula' as const,
  arquivo: 'teste.csv',
  total,
  rejeicoes,
});

describe.skipIf(process.env.POC_TESTE_INTEGRACAO !== '1')(
  'RepositorioMatriculasPostgres (integração)',
  () => {
    const bd = criarBanco(url);
    const repo = new RepositorioMatriculasPostgres(bd);
    const contar = async (
      tabela: 'aluno' | 'matricula' | 'lote_importacao' | 'frequencia' | 'nota' | 'conclusao',
    ) =>
      (await sql<{ n: number }>`select count(*)::int as n from ${sql.table(tabela)}`.execute(bd))
        .rows[0]!.n;

    beforeEach(async () => {
      await repo.zerar();
    });
    afterAll(async () => {
      await bd.destroy();
    });

    it('planilha de exemplo grava 550 alunos e 550 matrículas', async () => {
      const mat = planilhaExemplo();
      const t0 = performance.now();
      const r = await repo.gravarLote(lote(mat.length), { tipo: 'matricula', itens: mat });
      console.log(`gravarLote 550 linhas: ${Math.round(performance.now() - t0)} ms`);
      expect(r).toMatchObject({
        total: 550,
        aceitas: 550,
        rejeitadas: 0,
        novas: 550,
        atualizadas: 0,
        tipo: 'matricula',
      });
      expect(new Date(r.recebidoEm).toISOString()).toBe(r.recebidoEm);
      expect(await contar('aluno')).toBe(550);
      expect(await contar('matricula')).toBe(550);
      const { rows } = await sql<{ numero: string }>`select numero from matricula`.execute(bd);
      expect(new Set(rows.map((x) => x.numero.slice(5))).size).toBe(550); // sequência única, ano na frente
      expect(rows.every((x) => /^\d{4}-\d{6}$/.test(x.numero))).toBe(true);
    });

    it('reenvio não duplica e conta 550 atualizadas', async () => {
      const mat = planilhaExemplo();
      await repo.gravarLote(lote(550), { tipo: 'matricula', itens: mat });
      const r = await repo.gravarLote(lote(550), { tipo: 'matricula', itens: mat });
      expect(r).toMatchObject({ novas: 0, atualizadas: 550 });
      expect(await contar('aluno')).toBe(550);
      expect(await contar('matricula')).toBe(550);
    });

    it('mesmo CPF em outra turma gera duas matrículas e um aluno', async () => {
      const a = planilhaExemplo()[0]!;
      const r = await repo.gravarLote(lote(2), {
        tipo: 'matricula',
        itens: [a, { ...a, turma: 'EF7A-M' }],
      });
      expect(r).toMatchObject({ novas: 2, atualizadas: 0 });
      expect(await contar('aluno')).toBe(1);
      expect(await contar('matricula')).toBe(2);
    });

    it('linha repetida no arquivo conta 1 nova e 1 atualizada, valendo a última', async () => {
      const a = planilhaExemplo()[0]!;
      const r = await repo.gravarLote(lote(2), {
        tipo: 'matricula',
        itens: [a, { ...a, situacao: 'cancelada' }],
      });
      expect(r).toMatchObject({ aceitas: 2, novas: 1, atualizadas: 1 });
      expect(await contar('matricula')).toBe(1);
      const { rows } = await sql<{ situacao: string }>`select situacao from matricula`.execute(bd);
      expect(rows[0]!.situacao).toBe('cancelada');
    });

    it('zerar devolve as contagens e a reimportação recomeça em 000001', async () => {
      const mat = planilhaExemplo();
      await repo.gravarLote(lote(550), { tipo: 'matricula', itens: mat });
      expect(await repo.zerar()).toEqual({
        alunos: 550,
        matriculas: 550,
        lotes: 1,
        lotesEmissao: 0,
        frequencias: 0,
        notas: 0,
        conclusoes: 0, credenciais: 0,
      });
      expect(await contar('matricula')).toBe(0);
      await repo.gravarLote(lote(1), { tipo: 'matricula', itens: [mat[0]!] });
      const { rows } = await sql<{ numero: string }>`select numero from matricula`.execute(bd);
      expect(rows[0]!.numero).toMatch(/-000001$/);
    });

    it('atomicidade: rejeição com \u0000 faz o lote falhar e nada fica gravado', async () => {
      await expect(
        repo.gravarLote(lote(551, [{ linha: 2, motivo: 'x\u0000y' }]), {
          tipo: 'matricula',
          itens: planilhaExemplo(),
        }),
      ).rejects.toThrow();
      expect(await contar('aluno')).toBe(0);
      expect(await contar('matricula')).toBe(0);
      expect(await contar('lote_importacao')).toBe(0);
    });

    it('listarLotes em ordem decrescente de recebimento, com rejeições', async () => {
      const [a, b] = planilhaExemplo();
      await repo.gravarLote(
        { ...lote(1), arquivo: 'primeiro.csv' },
        { tipo: 'matricula', itens: [a!] },
      );
      await repo.gravarLote(
        { ...lote(2, [{ linha: 3, motivo: 'ruim' }]), arquivo: 'segundo.csv' },
        { tipo: 'matricula', itens: [b!] },
      );
      const lotes = await repo.listarLotes();
      expect(lotes.map((l) => l.arquivo)).toEqual(['segundo.csv', 'primeiro.csv']);
      expect(lotes[0]!.rejeicoes).toEqual([{ linha: 3, motivo: 'ruim' }]);
    });

    const enviar = (arquivo: string, tipo: TipoPlanilha) =>
      importarPlanilha(repo, {
        tipo,
        arquivo,
        conteudo: readFileSync(
          new URL(`../../../../../exemplos/${arquivo}`, import.meta.url),
          'utf8',
        ),
      });
    const enviarOk = async (arquivo: string, tipo: TipoPlanilha) => {
      const r = await enviar(arquivo, tipo);
      if (!('lote' in r)) throw new Error(r.recusada);
      return r.lote;
    };
    const concluidas = async () =>
      (
        await sql<{
          n: number;
        }>`select count(*)::int as n from matricula where situacao = 'concluida'`.execute(bd)
      ).rows[0]!.n;

    async function roteiro() {
      const t0 = performance.now();
      const lotes = {
        m: await enviarOk('01-matriculas.csv', 'matricula'),
        f: await enviarOk('02-frequencia.csv', 'frequencia'),
        p: await enviarOk('03-notas-parcial.csv', 'notas'),
        c25: await enviarOk('04-concluintes-2025.csv', 'concluintes'),
        a: await enviarOk('05-notas-atualizacao.csv', 'notas'),
        c26: await enviarOk('06-concluintes-2026.csv', 'concluintes'),
      };
      return { lotes, ms: Math.round(performance.now() - t0) };
    }

    it('roteiro das seis planilhas sem rejeição', async () => {
      const { lotes, ms } = await roteiro();
      console.log(`roteiro completo: ${ms} ms`);
      console.log(
        JSON.stringify(
          Object.entries(lotes).map(([k, l]) => [
            k,
            l.aceitas,
            l.novas,
            l.atualizadas,
            l.rejeitadas,
          ]),
        ),
      );
      for (const l of Object.values(lotes)) expect(l.rejeitadas).toBe(0);
      expect(await contar('frequencia')).toBe(534);
      expect(lotes.a).toMatchObject({ aceitas: 190, novas: 142, atualizadas: 48 });
      expect(await concluidas()).toBe(143);
      expect(await contar('conclusao')).toBe(143);
    });

    it('reenvio da matrícula depois dos concluintes de 2025 mantém as 19 concluídas', async () => {
      await enviarOk('01-matriculas.csv', 'matricula');
      await enviarOk('04-concluintes-2025.csv', 'concluintes');
      expect(await concluidas()).toBe(19);
      const r = await enviarOk('01-matriculas.csv', 'matricula');
      expect(r).toMatchObject({ novas: 0, atualizadas: 550 });
      expect(await concluidas()).toBe(19);
    });

    it('nota repetida no mesmo arquivo conta como atualizada', async () => {
      await enviarOk('01-matriculas.csv', 'matricula');
      const { itens } = lerNotas();
      const n = itens[0]!;
      const r = await repo.gravarLote(
        { ...lote0('notas'), total: 2 },
        { tipo: 'notas', itens: [n, { ...n, nota: 3 }] },
      );
      expect(r).toMatchObject({ aceitas: 2, novas: 1, atualizadas: 1 });
      const { rows } = await sql<{ nota: string }>`select nota from nota`.execute(bd);
      expect(rows).toEqual([{ nota: '3.0' }]);
    });

    it('zerar devolve as seis contagens e não sobra histórico', async () => {
      await roteiro();
      const r = await repo.zerar();
      expect(r).toMatchObject({
        alunos: 550,
        matriculas: 550,
        lotes: 6,
        lotesEmissao: 0,
        frequencias: 534,
        conclusoes: 143, credenciais: 0,
      });
      expect(r).toMatchObject({ notas: expect.any(Number) });
      expect((r as { notas: number }).notas).toBeGreaterThan(0);
      for (const t of ['frequencia', 'nota', 'conclusao'] as const) expect(await contar(t)).toBe(0);
    });

    describe('matrícula na escola', () => {
      const manual = {
        cpf: '52998224725',
        nome: 'Ana Souza',
        nascimento: '2012-03-04',
        escola: 'AL-MCZ-01',
        turma: 'EF5A-M',
        anoLetivo: 2026,
      };
      const situacoes = async () =>
        (await sql<{ numero: string; escola: string; situacao: string }>`select numero, escola, situacao from matricula order by numero`.execute(bd)).rows;

      it('manual nova cria aluno e matrícula ativa; mantém nome e nascimento já gravados', async () => {
        const r = await repo.matricularManual(manual);
        expect(r).toMatchObject({ tipo: 'ok', numero: expect.stringMatching(/^2026-\d{6}$/) });
        const outra = await repo.matricularManual({ ...manual, nome: 'Outro', nascimento: '2000-01-01', escola: 'AL-ARA-02', anoLetivo: 2025 });
        expect(outra.tipo).toBe('ok');
        const { rows } = await sql<{ nome: string; data_nascimento: Date }>`select nome, data_nascimento from aluno`.execute(bd);
        expect(rows).toHaveLength(1);
        expect(rows[0]!.nome).toBe('Ana Souza');
      });

      it('manual recusa ativa no ano e repetida', async () => {
        await repo.matricularManual(manual);
        expect(await repo.matricularManual({ ...manual, escola: 'AL-ARA-02' })).toEqual({ tipo: 'ativa-no-ano', ano: 2026 });
        await sql`update matricula set situacao = 'cancelada'`.execute(bd);
        expect(await repo.matricularManual(manual)).toEqual({ tipo: 'repetida' });
        expect(await contar('matricula')).toBe(1);
      });

      it('transferência move a ativa, cria a nova e substitui a oferta; a segunda é recusada', async () => {
        await repo.matricularManual(manual);
        const { rows } = await sql<{ id: string }>`select id from matricula`.execute(bd);
        const origemId = rows[0]!.id;
        const credenciais = new RepositorioCredenciaisPostgres(bd);
        const oferta = await credenciais.registrar({
          id: crypto.randomUUID(),
          tipo: 'escolar',
          matriculaId: origemId,
          ofertaUri: 'openid-credential-offer://x',
          expiraEm: new Date(Date.now() + 3_600_000),
          dados: {},
        });
        const destino = { origemId, escola: 'AL-ARA-02', turma: 'EF5B-T', anoLetivo: 2026 };
        const r = await repo.transferir(destino);
        expect(r).toMatchObject({ tipo: 'ok', numero: expect.stringMatching(/^2026-\d{6}$/) });
        expect((await situacoes()).map((m) => [m.escola, m.situacao])).toEqual([
          ['AL-MCZ-01', 'transferida'],
          ['AL-ARA-02', 'ativa'],
        ]);
        expect((await credenciais.obter(oferta.id))!.situacao).toBe('substituida');
        expect(await repo.transferir(destino)).toEqual({ tipo: 'origem-inativa' });
        expect(await contar('matricula')).toBe(2);
      });

      it('transferência para turma onde o aluno já tem matrícula desfaz tudo', async () => {
        await repo.matricularManual(manual);
        await repo.matricularManual({ ...manual, escola: 'AL-ARA-02', turma: 'EF5B-T', anoLetivo: 2025 });
        await sql`update matricula set situacao = 'cancelada' where escola = 'AL-ARA-02'`.execute(bd);
        const { rows } = await sql<{ id: string }>`select id from matricula where escola = 'AL-MCZ-01'`.execute(bd);
        const r = await repo.transferir({ origemId: rows[0]!.id, escola: 'AL-ARA-02', turma: 'EF5B-T', anoLetivo: 2026 });
        expect(r).toEqual({ tipo: 'repetida' });
        expect((await situacoes()).find((m) => m.escola === 'AL-MCZ-01')!.situacao).toBe('ativa');
      });
    });

    it('atomicidade dos concluintes: falha no lote e a matrícula continua ativa', async () => {
      const [a] = planilhaExemplo().filter((m) => m.situacao === 'ativa');
      await repo.gravarLote(lote0('matricula'), { tipo: 'matricula', itens: [a!] });
      const conclusao = {
        cpf: a!.cpf,
        escola: a!.escola,
        turma: a!.turma,
        anoLetivo: a!.anoLetivo,
        dataConclusao: '2025-12-19',
      };
      await expect(
        repo.gravarLote(
          { ...lote0('concluintes'), total: 2, rejeicoes: [{ linha: 3, motivo: 'x\u0000y' }] },
          { tipo: 'concluintes', itens: [conclusao] },
        ),
      ).rejects.toThrow();
      const { rows } = await sql<{ situacao: string }>`select situacao from matricula`.execute(bd);
      expect(rows[0]!.situacao).toBe('ativa');
      expect(await contar('conclusao')).toBe(0);
    });
  },
);

function lote0(tipo: TipoPlanilha) {
  return { tipo, arquivo: 'teste.csv', total: 1, rejeicoes: [] };
}

function lerNotas(): { itens: NotaValida[] } {
  const lido = lerCsv(
    readFileSync(new URL('../../../../../exemplos/03-notas-parcial.csv', import.meta.url), 'utf8'),
  );
  if ('erro' in lido) throw new Error(lido.erro);
  return {
    itens: lido.linhas.map((l) => {
      const r = validarLinhaNota(l.valores);
      if (!r.ok) throw new Error(r.motivo);
      return r.dados;
    }),
  };
}
