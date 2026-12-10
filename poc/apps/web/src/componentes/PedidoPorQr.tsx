import { useMutation, useQuery } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { ApiForaDoAr, ErroDaApi } from '../api/cliente';
import { Qr } from './Qr';
import estilos from './PedidoPorQr.module.css';
import { guardarUltimoPedido } from './ultimo-pedido';

export const mensagemDoErro = (e: unknown) =>
  e instanceof ApiForaDoAr ? 'api fora do ar' : e instanceof ErroDaApi ? e.message : 'resposta inesperada da api';

function LinkDoPedido({ link }: { link: string }) {
  const [copiado, setCopiado] = useState(false);
  return (
    <p className={estilos.link}>
      <code aria-label="Link do pedido">{link}</code>
      <button type="button" onClick={() => navigator.clipboard.writeText(link).then(() => setCopiado(true), () => setCopiado(false))}>
        {copiado ? 'Copiado' : 'Copiar link'}
      </button>
    </p>
  );
}

interface Props<R> {
  /** Pede o pedido à api (`{ transactionId, qr }`). */
  criar: () => Promise<{ transactionId: string; qr: string }>;
  /** Consulta o resultado; a api responde 202 `{ estado: 'pendente' }` enquanto a carteira não respondeu. */
  consultar: (transactionId: string) => Promise<R | { estado: 'pendente' }>;
  renderizar: (resultado: R, transactionId: string, novoPedido: () => void) => ReactNode;
  /** Erro da consulta que não é "Pedido expirado."; sem isto, também oferece outro QR. */
  renderizarErro?: (mensagem: string, novoPedido: () => void) => ReactNode;
  intervaloMs?: number;
}

/** Gerar QR, desenhar, consultar até a carteira responder. Compartilhado pelo portal de serviços e pela escola. */
export function PedidoPorQr<R extends object>({ criar, consultar, renderizar, renderizarErro, intervaloMs = 3000 }: Props<R>) {
  const [pedido, setPedido] = useState<{ transactionId: string; qr: string }>();
  const criando = useMutation({ mutationFn: criar,
    onSuccess: (p) => {
      guardarUltimoPedido(p.qr);
      setPedido(p);
    },
  });
  const consulta = useQuery({
    queryKey: ['pedido-por-qr', pedido?.transactionId],
    queryFn: () => consultar(pedido!.transactionId),
    enabled: !!pedido,
    retry: false,
    gcTime: 0,
    // consulta de novo só enquanto a api responder 202 (pendente)
    refetchInterval: (q) => (q.state.data && 'estado' in q.state.data ? intervaloMs : false),
  });
  const novoPedido = () => {
    setPedido(undefined);
    criando.reset();
  };

  if (pedido && consulta.data && !('estado' in consulta.data)) return renderizar(consulta.data as R, pedido.transactionId, novoPedido);

  const erro = consulta.error ?? criando.error;
  if (erro) {
    // pedido expirado e falha ao criar o pedido oferecem outro QR; as demais falhas ficam a cargo de quem usa
    const expirado = erro instanceof ErroDaApi && erro.message === 'Pedido expirado.';
    if (renderizarErro && !expirado && !criando.error) return renderizarErro(mensagemDoErro(erro), novoPedido);
    return (
      <p role="alert" className={estilos.aviso}>
        {mensagemDoErro(erro)} <button type="button" onClick={novoPedido}>Gerar outro QR</button>
      </p>
    );
  }

  if (!pedido) return <button type="button" disabled={criando.isPending} onClick={() => criando.mutate()}>Gerar QR</button>;
  return (
    <div>
      <Qr texto={pedido.qr} rotulo="QR do pedido" />
      <LinkDoPedido link={pedido.qr} />
      <p role="status">Aguardando a carteira…</p>
    </div>
  );
}
