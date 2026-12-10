// Verificação de uma credencial pelo credentials-service do Sunbird RC, o mesmo que a api da POC usa na validação pública (S37):
//  - por arquivo: POST /credentials/verify (só a credencial; confere a prova e consulta a lista);
//  - por id: GET /credentials/:id/verify (confere o registro do banco, a assinatura e a situação).
// Normaliza a resposta (checks[0].proof/revoked) para as dimensões da avaliação.
import { CREDENTIAL, http } from './rede.mjs';

function normalizar(r) {
  const c = r.corpo?.checks?.[0];
  if (r.status < 200 || r.status >= 300 || typeof r.corpo !== 'object' || !c) return { assinatura: 'indisponivel', revogacao: 'indisponivel', http: r.status || r.erro, bruto: r.corpo ?? r.erro };
  const revogada = r.corpo.status === 'REVOKED' || c.revoked === 'NOK';
  return {
    assinatura: c.proof === 'OK' ? 'valida' : c.proof === 'NOK' ? 'invalida' : 'indisponivel',
    revogacao: revogada ? 'revogada' : c.revoked === 'OK' ? 'nao_revogada' : 'sem_status',
    http: r.status, bruto: r.corpo,
  };
}

/** POST /credentials/verify com a credencial inteira (o caso de um terceiro que só tem o arquivo). */
export async function verificarNoSunbird(cred) {
  return normalizar(await http(`${CREDENTIAL}/credentials/verify`, { metodo: 'POST', corpo: { verifiableCredential: cred }, timeoutMs: 20_000 }));
}

/** GET /credentials/:id/verify (id did:rcw). Só vale para credencial que o credentials-service conhece. */
export async function verificarPorId(id) {
  return normalizar(await http(`${CREDENTIAL}/credentials/${encodeURIComponent(id)}/verify`, { timeoutMs: 20_000 }));
}
