export interface SondaSaude {
  nome: string;
  /** Lança erro se o serviço estiver indisponível. */
  verificar(): Promise<void>;
}
