import { podeConcluir } from '../dominio/conclusao.js';
import { chaveMatricula } from '../dominio/matricula.js';
import { colunasFaltando, lerCsv } from '../dominio/planilha/ler-csv.js';
import type { ResultadoLinha } from '../dominio/planilha/linha-base.js';
import { PLANILHAS } from '../dominio/planilha/tipos.js';
import type {
  ChaveMatricula,
  LoteGravado,
  Rejeicao,
  RegistrosLote,
  RepositorioMatriculas,
  TipoPlanilha,
} from '../portas/repositorio-matriculas.js';

export type ResultadoImportacao = { recusada: string; colunasFaltando?: string[] } | { lote: LoteGravado };

type Linhas = { numero: number; valores: Record<string, string> }[];

/** Valida as linhas; nos tipos de histórico exige matrícula existente (e que ela possa concluir, nos concluintes). */
async function triar<T extends ChaveMatricula>(
  repo: RepositorioMatriculas,
  tipo: TipoPlanilha,
  linhas: Linhas,
  validar: (v: Record<string, string>) => ResultadoLinha<T>,
): Promise<{ itens: T[]; rejeicoes: Rejeicao[] }> {
  const rejeicoes: Rejeicao[] = [];
  let validas: { numero: number; dados: T }[] = [];
  for (const { numero, valores } of linhas) {
    const r = validar(valores);
    if (r.ok) validas.push({ numero, dados: r.dados });
    else rejeicoes.push({ linha: numero, motivo: r.motivo });
  }
  if (tipo !== 'matricula') {
    const unicas = [...new Map(validas.map((v) => [chaveMatricula(v.dados), v.dados])).values()];
    const situacoes = await repo.situacoesDasMatriculas(unicas);
    validas = validas.filter(({ numero, dados }) => {
      const situacao = situacoes.get(chaveMatricula(dados));
      const motivo = !situacao
        ? `Nenhuma matrícula encontrada para CPF ${dados.cpf}, escola ${dados.escola} e turma ${dados.turma}. Envie antes a planilha de matrícula.`
        : tipo === 'concluintes' && !podeConcluir(situacao)
          ? `Matrícula ${situacao} não pode ser concluída.`
          : null;
      if (motivo) rejeicoes.push({ linha: numero, motivo });
      return !motivo;
    });
  }
  return { itens: validas.map((v) => v.dados), rejeicoes: rejeicoes.sort((a, b) => a.linha - b.linha) };
}

export async function importarPlanilha(
  repo: RepositorioMatriculas,
  entrada: { tipo: TipoPlanilha; arquivo: string; conteudo: string },
): Promise<ResultadoImportacao> {
  const { tipo } = entrada;
  const csv = lerCsv(entrada.conteudo);
  if ('erro' in csv) return { recusada: csv.erro };
  const faltando = colunasFaltando(PLANILHAS[tipo].colunas, csv.colunas);
  if (faltando.length) return { recusada: `Faltam colunas: ${faltando.join(', ')}.`, colunasFaltando: faltando };

  // O validar de PLANILHAS[tipo] é uma união; o switch o estreita por tipo.
  let registros: RegistrosLote;
  let rejeicoes: Rejeicao[];
  switch (tipo) {
    case 'matricula': {
      const t = await triar(repo, tipo, csv.linhas, PLANILHAS.matricula.validar);
      registros = { tipo, itens: t.itens };
      rejeicoes = t.rejeicoes;
      break;
    }
    case 'frequencia': {
      const t = await triar(repo, tipo, csv.linhas, PLANILHAS.frequencia.validar);
      registros = { tipo, itens: t.itens };
      rejeicoes = t.rejeicoes;
      break;
    }
    case 'notas': {
      const t = await triar(repo, tipo, csv.linhas, PLANILHAS.notas.validar);
      registros = { tipo, itens: t.itens };
      rejeicoes = t.rejeicoes;
      break;
    }
    case 'concluintes': {
      const t = await triar(repo, tipo, csv.linhas, PLANILHAS.concluintes.validar);
      registros = { tipo, itens: t.itens };
      rejeicoes = t.rejeicoes;
      break;
    }
  }
  const lote = await repo.gravarLote({ tipo, arquivo: entrada.arquivo, total: csv.linhas.length, rejeicoes }, registros);
  return { lote };
}
