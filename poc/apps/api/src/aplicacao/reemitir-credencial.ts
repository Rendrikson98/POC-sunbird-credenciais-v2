import { historicoMudou, montarCredencialEscolar, podeReemitir } from '../dominio/credencial-escolar.js';
import { EmissorIndisponivel } from '../portas/emissor-credenciais.js';
import type { Emissao } from '../portas/repositorio-credenciais.js';
import { atualizarRecebimento } from './consultar-credenciais.js';
import { emitirCredencial, type DepsEmissao, type ResultadoEmissao } from './emitir-credencial.js';

export type DepsReemissao = DepsEmissao;

const MOTIVO = 'Reemitida com dados atualizados.';

export type ResultadoReemissao =
  | { tipo: 'ok'; emissao: Emissao }
  | { tipo: 'inexistente' }
  | { tipo: 'recusada'; mensagem: string }
  | { tipo: 'emissor-indisponivel' };

/** Remonta o histórico das vigentes com os dados de hoje e marca as que mudaram. */
export const marcarDesatualizadas =
  ({ repo, consulta, agora }: DepsReemissao) =>
  async (): Promise<void> => {
    const porCpf = new Map<string, Emissao[]>();
    for (const e of await repo.listarVigentes('escolar', agora())) porCpf.set(e.cpf, [...(porCpf.get(e.cpf) ?? []), e]);
    const mudadas: string[] = [];
    for (const [cpf, emissoes] of porCpf) {
      const aluno = await consulta.detalhar(cpf);
      if (!aluno) continue;
      for (const e of emissoes) {
        const { historico } = montarCredencialEscolar({
          aluno, numeroMatricula: e.numeroMatricula, agora: agora(), idEmissao: e.id,
        });
        const emitido = (e.dados as { historico?: unknown } | null)?.historico;
        if (historicoMudou(emitido, historico)) mudadas.push(e.id);
      }
    }
    if (mudadas.length > 0) await repo.marcarDesatualizadas(mudadas);
  };

const doResultadoEmissao = (r: ResultadoEmissao): ResultadoReemissao =>
  r.tipo === 'matricula-inexistente' ? { tipo: 'inexistente' } : r;

export const reemitirCredencial =
  (deps: DepsReemissao) =>
  async (id: string): Promise<ResultadoReemissao> => {
    const { repo, emissor, agora } = deps;
    const lida = await repo.obter(id);
    if (!lida) return { tipo: 'inexistente' };
    // Uma oferta resgatada sem a tela saber passa a recebida antes da regra.
    const e = await atualizarRecebimento(deps, lida);
    const matricula = await repo.matriculaPorNumero(e.numeroMatricula);
    if (!matricula) return { tipo: 'inexistente' };
    const recusa = podeReemitir(e, matricula.situacao, agora());
    if (recusa) return { tipo: 'recusada', mensagem: recusa };
    // Quem perdeu a corrida para outra revogação/substituição recebe a mesma recusa.
    const perdeu: ResultadoReemissao = { tipo: 'recusada', mensagem: podeReemitir({ ...e, desatualizada: false }, matricula.situacao, agora())! };

    if (e.situacao === 'recebida') {
      if (e.credentialId === null) {
        return { tipo: 'recusada', mensagem: 'A credencial recebida não tem referência de revogação.' };
      }
      try {
        await emissor.revogar({
          credentialId: e.credentialId,
          statusListUrl: e.statusListUrl,
          statusListIndex: e.statusListIndex,
          statusPurpose: e.statusPurpose,
        });
      } catch (erro) {
        if (erro instanceof EmissorIndisponivel) return { tipo: 'emissor-indisponivel' };
        throw erro;
      }
      if (!(await repo.marcarRevogada(id, { revogadaEm: agora(), motivo: MOTIVO }))) return perdeu;
    } else if (!(await repo.marcarSubstituida(id))) {
      return perdeu;
    }
    return doResultadoEmissao(await emitirCredencial(deps)('escolar', e.numeroMatricula));
  };

/** Item do lote de reemissão: reemite a desatualizada; senão cai na emissão comum (recusa se já está em dia). */
export const reemitirDaMatricula =
  (deps: DepsReemissao) =>
  async (numero: string): Promise<ResultadoEmissao> => {
    const matricula = await deps.repo.matriculaPorNumero(numero);
    if (!matricula) return { tipo: 'matricula-inexistente' };
    const vigente = await deps.repo.vigenteDesatualizadaDaMatricula(matricula.id, 'escolar', deps.agora());
    if (!vigente) return emitirCredencial(deps)('escolar', numero);
    const r = await reemitirCredencial(deps)(vigente.id);
    return r.tipo === 'inexistente' ? { tipo: 'matricula-inexistente' } : r;
  };
