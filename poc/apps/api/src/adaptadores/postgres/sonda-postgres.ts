import { sql, type Kysely } from 'kysely';
import type { SondaSaude } from '../../portas/sonda-saude.js';
import { sanitizarErro } from './sanitizar-erro.js';

export class SondaPostgres implements SondaSaude {
  readonly nome = 'banco';

  constructor(private readonly bd: Kysely<unknown>) {}

  async verificar(): Promise<void> {
    try {
      await sql`select 1`.execute(this.bd);
    } catch (erro) {
      throw new Error(sanitizarErro(erro));
    }
  }
}
