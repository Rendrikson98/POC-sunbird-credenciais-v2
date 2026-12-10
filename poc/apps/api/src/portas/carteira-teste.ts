export interface ResumoCarteira {
  id: string;
  tipos: string[];
  nome: string | null;
  cpf: string | null;
  numeroMatricula: string | null;
  emissor: string | null;
  recebidaEm: Date;
}

/** Carteira de teste: faz o papel da carteira do aluno no ambiente local (guarda chaves privadas). */
export interface CarteiraTeste {
  /** Da mais recente para a mais antiga, sem a chave privada. */
  listar(): Promise<ResumoCarteira[]>;
  /** Só a credencial assinada; null se o id não existe ou é inválido. */
  obter(id: string): Promise<Record<string, unknown> | null>;
  resgatar(oferta: string): Promise<{ id: string; credencial: Record<string, unknown> }>;
  /** Sem `credencial`, usa a mais recente do tipo pedido. */
  apresentar(pedido: string, credencial?: string): Promise<void>;
}

export type MotivoErroCarteira = 'link-invalido' | 'inexistente' | 'nao-atende' | 'nenhuma' | 'servico';

export class ErroCarteira extends Error {
  constructor(
    readonly motivo: MotivoErroCarteira,
    mensagem: string,
  ) {
    super(mensagem);
  }
}
