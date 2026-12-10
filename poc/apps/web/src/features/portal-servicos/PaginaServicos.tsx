import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ApiForaDoAr, listarModelos } from '../../api/cliente';
import { PedidoPorQr } from './PedidoPorQr';
import estilos from './PortalServicos.module.css';

export function PaginaServicos({ intervaloMs }: { intervaloMs?: number } = {}) {
  const { data, error, isPending } = useQuery({ queryKey: ['servicos', 'modelos'], queryFn: listarModelos, retry: false });
  const [escolhido, setEscolhido] = useState<string>();
  const modelo = data?.modelos.find((m) => m.id === escolhido);

  return (
    <main className={estilos.pagina}>
      <p><Link to="/">← Portal</Link></p>
      <h1>Portal de serviços</h1>
      {isPending && <p role="status">Carregando…</p>}
      {error && (
        <p role="alert" className={estilos.negado}>
          {error instanceof ApiForaDoAr ? 'api fora do ar' : 'resposta inesperada da api'}
        </p>
      )}
      {data && (
        <ul className={estilos.cartoes} aria-label="Modelos de pedido">
          {data.modelos.map((m) => (
            <li key={m.id} className={estilos.cartao} aria-current={m.id === escolhido || undefined}>
              <h2>{m.nome}</h2>
              <p>{m.descricao}</p>
              <p>Campos pedidos: {m.campos.map((c) => c.rotulo).join(', ')}</p>
              <button type="button" onClick={() => setEscolhido(m.id)} aria-label={`Escolher ${m.nome}`}>Escolher</button>
            </li>
          ))}
        </ul>
      )}
      {modelo && (
        <section aria-labelledby="titulo-pedido">
          <h2 id="titulo-pedido">Pedido: {modelo.nome}</h2>
          <PedidoPorQr key={modelo.id} modelo={modelo} intervaloMs={intervaloMs} />
        </section>
      )}
    </main>
  );
}
