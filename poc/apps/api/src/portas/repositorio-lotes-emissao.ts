import type {
  OrigemLote,
  ResultadoItem,
  SituacaoItem,
  SituacaoLote,
} from '../dominio/lote-emissao.js';
import type { TipoChave, TipoCredencial } from './repositorio-credenciais.js';

export interface Lote {
  id: string;
  tipo: TipoCredencial;
  origem: OrigemLote;
  situacao: SituacaoLote;
  criadoEm: Date;
  concluidoEm: Date | null;
  total: number;
  pendentes: number;
  emitidas: number;
  ignoradas: number;
  falhas: number;
}

export interface ItemNaoEmitido {
  matriculaId: string;
  numeroMatricula: string;
  cpf: string;
  nome: string;
  situacao: SituacaoItem;
  mensagem: string | null;
}

export interface ChaveEmissao {
  tipo: TipoChave;
  ligada: boolean;
}

export interface RepositorioLotesEmissao {
  /** Lote 'na_fila' com um item 'pendente' por matrícula. */
  criar(tipo: TipoCredencial, origem: OrigemLote, matriculaIds: string[]): Promise<Lote>;
  /** Mais recentes primeiro. */
  listar(limite: number): Promise<Lote[]>;
  obter(id: string): Promise<Lote | null>;
  /** Tudo que não está 'emitida', por número de matrícula. */
  itensNaoEmitidos(id: string): Promise<ItemNaoEmitido[]>;
  /** Atômico: pega o lote 'na_fila' mais antigo, marca 'em_andamento' e devolve os itens pendentes. */
  proximoNaFila(): Promise<{
    lote: Lote;
    itens: { matriculaId: string; numero: string }[];
  } | null>;
  registrarItem(loteId: string, matriculaId: string, resultado: ResultadoItem): Promise<void>;
  concluir(id: string, agora: Date): Promise<void>;
  /** Só lote 'concluido': falhas viram pendentes e o lote volta a 'na_fila'. Devolve quantas falhas reabriu. */
  reabrirFalhas(id: string): Promise<number>;
  /** Pendentes de lotes ativos viram falha ("Processamento interrompido.") e os lotes concluem. Devolve quantos lotes. */
  recuperarInterrompidos(): Promise<number>;
  haLoteAtivo(): Promise<boolean>;
  chaves(): Promise<ChaveEmissao[]>;
  definirChave(tipo: TipoChave, ligada: boolean): Promise<void>;
}
