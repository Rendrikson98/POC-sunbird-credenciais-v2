import { randomUUID } from 'node:crypto';
import { montarCertificadoConclusao, podeEmitirCertificado } from '../dominio/certificado-conclusao.js';
import { montarCredencialEscolar, podeEmitirEscolar } from '../dominio/credencial-escolar.js';
import type { ConsultaAlunos } from '../portas/consulta-alunos.js';
import { EmissorIndisponivel, type EmissorCredenciais } from '../portas/emissor-credenciais.js';
import type { Emissao, RepositorioCredenciais, Revogacao, TipoCredencial } from '../portas/repositorio-credenciais.js';
import { revogarEscolarDaMatricula } from './revogar-escolar-da-matricula.js';

const VALIDADE_OFERTA_SEGUNDOS = 24 * 60 * 60;

export interface DepsEmissao {
  repo: RepositorioCredenciais;
  consulta: ConsultaAlunos;
  emissor: EmissorCredenciais;
  agora: () => Date;
}

export type ResultadoEmissao =
  | { tipo: 'ok'; emissao: Emissao; revogacao?: Revogacao }
  | { tipo: 'matricula-inexistente' }
  | { tipo: 'recusada'; mensagem: string }
  | { tipo: 'emissor-indisponivel' };

export const MOTIVO_CERTIFICADO = 'Certificado de Conclusão emitido';

/** Para `certificado`, depois do registro revoga a Credencial Escolar da matrícula (E9) e devolve `revogacao`. */
export const emitirCredencial =
  (deps: DepsEmissao) =>
  async (tipo: TipoCredencial, numeroMatricula: string): Promise<ResultadoEmissao> => {
    const { repo, consulta, emissor, agora } = deps;
    const matricula = await repo.matriculaPorNumero(numeroMatricula);
    if (!matricula) return { tipo: 'matricula-inexistente' };
    const instante = agora();
    const vigente = await repo.vigenteDaMatricula(matricula.id, tipo, instante);
    const mensagem =
      tipo === 'escolar'
        ? podeEmitirEscolar(matricula.situacao, vigente)
        : podeEmitirCertificado(matricula.situacao, matricula.dataConclusao, vigente);
    if (mensagem) return { tipo: 'recusada', mensagem };

    const aluno = await consulta.detalhar(matricula.cpf);
    if (!aluno) throw new Error(`Aluno da matrícula ${numeroMatricula} não encontrado.`);
    const id = randomUUID();
    const dados =
      tipo === 'escolar'
        ? montarCredencialEscolar({ aluno, numeroMatricula, agora: instante, idEmissao: id })
        : montarCertificadoConclusao({ aluno, numeroMatricula, dataConclusao: matricula.dataConclusao!, idEmissao: id });

    // Emissor primeiro: se ele falhar, nada é gravado.
    let ofertaUri: string;
    try {
      ({ ofertaUri } = await emissor.criarOferta(tipo, dados, VALIDADE_OFERTA_SEGUNDOS));
    } catch (erro) {
      if (erro instanceof EmissorIndisponivel) return { tipo: 'emissor-indisponivel' };
      throw erro;
    }
    const emissao = await repo.registrar({
      id,
      tipo,
      matriculaId: matricula.id,
      ofertaUri,
      expiraEm: new Date(instante.getTime() + VALIDADE_OFERTA_SEGUNDOS * 1000),
      dados,
    });
    if (tipo === 'escolar') return { tipo: 'ok', emissao };
    return { tipo: 'ok', emissao, revogacao: await revogarEscolarDaMatricula(deps)(matricula, MOTIVO_CERTIFICADO) };
  };
