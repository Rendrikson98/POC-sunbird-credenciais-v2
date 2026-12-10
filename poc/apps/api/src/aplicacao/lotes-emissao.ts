import { podeReprocessar, resultadoDoItem, type OrigemLote, type ResultadoItem } from '../dominio/lote-emissao.js';
import type { RepositorioCredenciais, TipoCredencial } from '../portas/repositorio-credenciais.js';
import type { Lote, RepositorioLotesEmissao } from '../portas/repositorio-lotes-emissao.js';
import type { ResultadoEmissao } from './emitir-credencial.js';

const CONCORRENCIA = 4;

export class ProcessadorLotes {
  private rodando: Promise<void> | null = null;
  private pendente = false;

  constructor(
    private readonly repo: RepositorioLotesEmissao,
    private readonly emitir: (tipo: TipoCredencial, numeroMatricula: string, origem: OrigemLote) => Promise<ResultadoEmissao>,
    private readonly agora: () => Date,
  ) {}

  /** Nunca roda dois laços: se já há um, marca trabalho novo. A promessa resolve quando o processador fica ocioso. */
  despertar(): Promise<void> {
    if (this.rodando) {
      this.pendente = true;
      return this.rodando;
    }
    return (this.rodando = this.laco());
  }

  private async laco(): Promise<void> {
    do {
      this.pendente = false;
      try {
        await this.drenar();
      } catch (erro) {
        console.error('Falha ao processar lotes de emissão.', erro);
      }
    } while (this.pendente);
    this.rodando = null; // no mesmo tick do teste de `pendente`: nenhum despertar se perde
  }

  private async drenar(): Promise<void> {
    for (;;) {
      const proximo = await this.repo.proximoNaFila();
      if (!proximo) return;
      const { lote, itens } = proximo;
      let indice = 0;
      const trabalhador = async () => {
        while (indice < itens.length) {
          const item = itens[indice++]!;
          let resultado: ResultadoItem;
          try {
            resultado = resultadoDoItem(await this.emitir(lote.tipo, item.numero, lote.origem));
          } catch (erro) {
            console.error(`Erro inesperado ao emitir a matrícula ${item.numero}.`, erro);
            resultado = { situacao: 'falha', mensagem: 'Erro inesperado.', emissaoId: null };
          }
          await this.repo.registrarItem(lote.id, item.matriculaId, resultado);
        }
      };
      await Promise.all(Array.from({ length: Math.min(CONCORRENCIA, itens.length) }, trabalhador));
      await this.repo.concluir(lote.id, this.agora());
    }
  }
}

export interface DepsLotes {
  repo: RepositorioLotesEmissao;
  credenciais: RepositorioCredenciais;
  processador: Pick<ProcessadorLotes, 'despertar'>;
  agora: () => Date;
}

export type ResultadoCriarLote = { tipo: 'nenhuma-elegivel' } | { tipo: 'nenhuma-desatualizada' } | { tipo: 'ok'; lote: Lote };

export const criarLote =
  ({ repo, credenciais, processador, agora }: DepsLotes) =>
  async (tipo: TipoCredencial, origem: OrigemLote): Promise<ResultadoCriarLote> => {
    const reemissao = origem === 'reemissao';
    const elegiveis = reemissao
      ? await credenciais.matriculasDesatualizadas(tipo, agora())
      : await credenciais.matriculasElegiveis(tipo, agora());
    if (elegiveis.length === 0) return { tipo: reemissao ? 'nenhuma-desatualizada' : 'nenhuma-elegivel' };
    const lote = await repo.criar(tipo, origem, elegiveis.map((e) => e.id));
    void processador.despertar(); // o processamento segue em segundo plano
    return { tipo: 'ok', lote };
  };

export type ResultadoReprocessar =
  | { tipo: 'inexistente' }
  | { tipo: 'recusada'; mensagem: string }
  | { tipo: 'ok'; lote: Lote };

export const reprocessar =
  ({ repo, processador }: DepsLotes) =>
  async (id: string): Promise<ResultadoReprocessar> => {
    const lote = await repo.obter(id);
    if (!lote) return { tipo: 'inexistente' };
    const mensagem = podeReprocessar(lote);
    if (mensagem) return { tipo: 'recusada', mensagem };
    await repo.reabrirFalhas(id);
    void processador.despertar();
    return { tipo: 'ok', lote: (await repo.obter(id)) ?? lote };
  };

/** No início da api: pendentes de lotes interrompidos viram falhas reprocessáveis. */
export const recuperarInterrompidos = ({ repo }: Pick<DepsLotes, 'repo'>) => repo.recuperarInterrompidos();
