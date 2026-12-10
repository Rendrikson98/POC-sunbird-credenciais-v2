import type { SondaSaude } from '../../portas/sonda-saude.js';
import { descreverErroRede } from '../http-cliente/erro-rede.js';

export const DID_EMISSOR = 'did:web:emissor.sunbird.test';

// O Identity resolve o DID do emissor; a saúde confere que ele foi registrado.
export class SondaIdentity implements SondaSaude {
  readonly nome = 'identity';

  constructor(
    private readonly urlBase: string,
    private readonly buscar: typeof fetch = fetch,
  ) {}

  async verificar(): Promise<void> {
    let resposta: Response;
    try {
      resposta = await this.buscar(`${this.urlBase}/did/resolve/${DID_EMISSOR}`, {
        signal: AbortSignal.timeout(3000),
      });
    } catch (erro) {
      throw new Error(descreverErroRede(erro));
    }
    if (resposta.status === 404) throw new Error('DID do emissor ausente');
    if (resposta.status !== 200) throw new Error(`HTTP ${resposta.status}`);
    let doc: { id?: unknown } | null;
    try {
      doc = (await resposta.json()) as typeof doc;
    } catch {
      throw new Error('DID ilegível');
    }
    if (doc?.id !== DID_EMISSOR) throw new Error('DID do emissor ausente');
  }
}
