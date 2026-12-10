import { useQuery } from '@tanstack/react-query';
import { ApiForaDoAr, obterSaude } from '../api/cliente';
import estilos from './IndicadorSaude.module.css';
import { rotuloServico } from './rotulos-servicos';

export function IndicadorSaude() {
  const { data, error, isPending } = useQuery({
    queryKey: ['saude'],
    queryFn: obterSaude,
    refetchInterval: 10_000,
    retry: false,
  });

  return (
    <section className={estilos.indicador} aria-live="polite" aria-labelledby="titulo-saude">
      <h2 id="titulo-saude">Estado dos serviços</h2>
      {isPending && <p>Consultando…</p>}
      {error instanceof ApiForaDoAr && <p className={estilos.erro}>api fora do ar</p>}
      {error && !(error instanceof ApiForaDoAr) && (
        <p className={estilos.erro}>resposta inesperada da api</p>
      )}
      {data && !error && (
        <>
          <p>
            Estado geral: <strong>{data.estado}</strong>
          </p>
          <ul className={estilos.lista}>
            {data.servicos.map((s) => (
              <li key={s.nome}>
                <span className={s.disponivel ? estilos.ok : estilos.erro}>
                  {s.disponivel ? '✔ disponível' : '✖ indisponível'}
                </span>{' '}
                {rotuloServico(s.nome)}
                {s.detalhe && <span className={estilos.detalhe}> ({s.detalhe})</span>}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
