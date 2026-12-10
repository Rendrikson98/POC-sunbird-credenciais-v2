import type { SondaSaude } from '../../portas/sonda-saude.js';
import { descreverErroRede } from '../http-cliente/erro-rede.js';

export class SondaHealth implements SondaSaude {
  constructor(
    readonly nome: string,
    private readonly urlBase: string,
    private readonly buscar: typeof fetch = fetch,
  ) {}

  async verificar(): Promise<void> {
    let resposta: Response;
    try {
      resposta = await this.buscar(`${this.urlBase}/health`, { signal: AbortSignal.timeout(3000) });
    } catch (erro) {
      throw new Error(descreverErroRede(erro));
    }
    if (resposta.status !== 200) throw new Error(`HTTP ${resposta.status}`);
  }
}
