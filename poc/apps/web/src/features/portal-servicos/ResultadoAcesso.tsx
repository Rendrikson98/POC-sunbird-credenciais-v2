import type { ResultadoApresentacao } from '@poc/contratos';
import estilos from './PortalServicos.module.css';

interface Props {
  resultado?: ResultadoApresentacao;
  erro?: string;
  aoNovoPedido: () => void;
}

export function ResultadoAcesso({ resultado, erro, aoNovoPedido }: Props) {
  const liberado = resultado?.decisao === 'aceita';
  return (
    <section aria-labelledby="titulo-resultado">
      {resultado ? (
        <>
          <h3 id="titulo-resultado" className={liberado ? estilos.liberado : estilos.negado}>
            {liberado ? 'Acesso liberado' : 'Acesso negado'}
          </h3>
          {resultado.motivos.length > 0 && (
            <ul aria-label="Motivos">
              {resultado.motivos.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
          )}
          <table className={estilos.tabela}>
            <caption>Campos conferidos</caption>
            <thead>
              <tr>
                <th scope="col">Campo</th>
                <th scope="col">Valor</th>
              </tr>
            </thead>
            <tbody>
              {resultado.campos.map((c) => (
                <tr key={c.rotulo}>
                  <th scope="row">{c.rotulo}</th>
                  <td>{c.valor ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      ) : (
        <>
          <h3 id="titulo-resultado">Não foi possível conferir</h3>
          <p role="alert" className={estilos.negado}>{erro}</p>
        </>
      )}
      <button type="button" onClick={aoNovoPedido}>Novo pedido</button>
    </section>
  );
}
