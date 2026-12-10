import { avaliarApresentacao, MODELOS, type Avaliacao } from '../dominio/apresentacao.js';
import { VerificadorIndisponivel, type VerificadorApresentacoes } from '../portas/verificador-apresentacoes.js';

export type ResultadoConclusao =
  | { tipo: 'ok'; avaliacao: Avaliacao }
  | { tipo: 'modelo-inexistente' }
  | { tipo: 'pendente' }
  | { tipo: 'expirado' }
  | { tipo: 'verificador-indisponivel' };

export interface DepsApresentacao {
  verificador: VerificadorApresentacoes;
  emissorConfiavel: string;
  agora: () => Date;
}

export const concluirApresentacao =
  (deps: DepsApresentacao) =>
  async (idModelo: string, transactionId: string): Promise<ResultadoConclusao> => {
    const modelo = MODELOS.find((m) => m.id === idModelo);
    if (!modelo) return { tipo: 'modelo-inexistente' };
    let resultado;
    try {
      resultado = await deps.verificador.resultado(transactionId);
    } catch (erro) {
      if (erro instanceof VerificadorIndisponivel) return { tipo: 'verificador-indisponivel' };
      throw erro;
    }
    if (resultado === 'pendente') return { tipo: 'pendente' };
    if (!resultado) return { tipo: 'expirado' };
    if (resultado.recusa) {
      // O verificador já decidiu: sem credencial para as regras, os campos saem vazios.
      const campos = modelo.campos.map((c) => ({ rotulo: c.rotulo, valor: null }));
      return { tipo: 'ok', avaliacao: { decisao: 'recusada', motivos: [resultado.recusa], campos } };
    }
    return {
      tipo: 'ok',
      avaliacao: avaliarApresentacao({
        modelo,
        resultado,
        emissorConfiavel: deps.emissorConfiavel,
        agora: deps.agora(),
      }),
    };
  };
