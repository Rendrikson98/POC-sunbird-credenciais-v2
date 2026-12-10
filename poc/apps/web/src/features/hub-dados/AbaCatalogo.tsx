import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { ApiForaDoAr, obterCatalogo } from '../../api/cliente';
import estilos from './Hub.module.css';

export function AbaCatalogo() {
  const [uf, setUf] = useState('');
  const { data, error, isPending } = useQuery({
    queryKey: ['catalogo'],
    queryFn: obterCatalogo,
    staleTime: Infinity,
    retry: false,
  });

  if (isPending) return <p>Carregando…</p>;
  if (error) {
    return (
      <p role="alert" className={estilos.erro}>
        {error instanceof ApiForaDoAr ? 'api fora do ar' : 'resposta inesperada da api'}
      </p>
    );
  }

  return (
    <>
      <label>
        UF{' '}
        <select value={uf} onChange={(e) => setUf(e.target.value)}>
          <option value="">Todas</option>
          {data.estados.map((e) => (
            <option key={e.cod} value={e.cod}>{e.cod}</option>
          ))}
        </select>
      </label>
      {data.estados
        .filter((e) => !uf || e.cod === uf)
        .map((e) => (
          <section key={e.cod} aria-labelledby={`uf-${e.cod}`}>
            <h2 id={`uf-${e.cod}`}>{e.nome} ({e.cod})</h2>
            {data.municipios
              .filter((m) => m.uf === e.cod)
              .map((m) => (
                <div key={m.cod}>
                  <h3>{m.nome}</h3>
                  {data.escolas
                    .filter((s) => s.municipio === m.cod)
                    .map((s) => (
                      <details key={s.cod} className={estilos.escola}>
                        <summary>{s.cod} · {s.nome} · {s.etapas.join(', ')}</summary>
                        <table className={estilos.tabela}>
                          <thead>
                            <tr><th>Turma</th><th>Série</th><th>Turno</th></tr>
                          </thead>
                          <tbody>
                            {data.turmas
                              .filter((t) => t.escola === s.cod)
                              .map((t) => (
                                <tr key={t.cod}><td>{t.cod}</td><td>{t.serieNome}</td><td>{t.turnoNome}</td></tr>
                              ))}
                          </tbody>
                        </table>
                      </details>
                    ))}
                </div>
              ))}
          </section>
        ))}
    </>
  );
}
