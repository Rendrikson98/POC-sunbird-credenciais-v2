import type { EmissaoCredencial } from '@poc/contratos';
import { urlPdf } from '../../api/cliente';
import { dataHoraBr } from './formatar';
import estilos from './ModuloCredenciais.module.css';

export const ROTULO_TIPO: Record<EmissaoCredencial['tipo'], string> = { escolar: 'Credencial Escolar', certificado: 'Certificado de Conclusão' };

export const ROTULO_EMISSAO: Record<EmissaoCredencial['situacao'], string> = {
  ofertada: 'Aguardando a carteira',
  recebida: 'Recebida',
  expirada: 'Oferta expirada',
  revogada: 'Revogada',
  substituida: 'Substituída',
};

// vigente: recebida, ou ofertada (a api já devolve 'expirada' após o prazo)
const vigente = (e: EmissaoCredencial) => e.situacao === 'recebida' || e.situacao === 'ofertada';

export function SecaoCredenciais({ itens, aoVerOferta, aoRevogar, aoReemitir }: { itens: EmissaoCredencial[]; aoVerOferta: (id: string) => void; aoRevogar: (id: string) => void; aoReemitir: (id: string) => void }) {
  return (
    <section aria-labelledby="titulo-credenciais">
      <h2 id="titulo-credenciais">Credenciais</h2>
      {itens.length === 0 ? (
        <p>Nenhuma credencial emitida.</p>
      ) : (
        <div className={estilos.rolagem}>
          <table className={estilos.tabela}>
            <thead>
              <tr><th>Tipo</th><th>Matrícula</th><th>Situação</th><th>Emitida em</th><th>Recebida em</th><th></th></tr>
            </thead>
            <tbody>
              {itens.map((e) => (
                <tr key={e.id}>
                  <td>{ROTULO_TIPO[e.tipo]}</td>
                  <td>{e.numeroMatricula}</td>
                  <td>
                    <span>{ROTULO_EMISSAO[e.situacao]}</span>
                    {e.desatualizada && vigente(e) && <span className={estilos.selo}>Desatualizada</span>}
                    {e.situacao === 'revogada' && e.revogadaEm && <small> em {dataHoraBr(e.revogadaEm)} · {e.motivoRevogacao}</small>}
                  </td>
                  <td>{dataHoraBr(e.emitidaEm)}</td>
                  <td>{e.recebidaEm ? dataHoraBr(e.recebidaEm) : '—'}</td>
                  <td>
                    {e.situacao === 'ofertada' && <button onClick={() => aoVerOferta(e.id)}>Ver oferta</button>}
                    {e.situacao === 'recebida' && <button onClick={() => aoRevogar(e.id)}>Revogar</button>}
                    {e.tipo === 'certificado' && e.situacao === 'recebida' && (
                      <>
                        <a href={urlPdf(e.id)} target="_blank" rel="noreferrer">Ver PDF</a>{' '}
                        <a href={urlPdf(e.id, true)}>Baixar PDF</a>{' '}
                      </>
                    )}
                    {e.desatualizada && vigente(e) && <button onClick={() => aoReemitir(e.id)}>Reemitir</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
