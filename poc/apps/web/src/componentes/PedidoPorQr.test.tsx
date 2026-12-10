import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PedidoPorQr } from './PedidoPorQr';
import { lerUltimoPedido } from './ultimo-pedido';

const LINK = 'openid4vp://?client_id=x&request_uri=' + encodeURIComponent('https://emissor.sunbird.test/vp/request-object/t1');

afterEach(() => localStorage.clear());

describe('PedidoPorQr', () => {
  it('mostra o link do pedido, copia e guarda como último pedido', async () => {
    const u = userEvent.setup();
    const copiar = vi.spyOn(navigator.clipboard, 'writeText');
    render(
      <QueryClientProvider client={new QueryClient()}>
        <PedidoPorQr
          criar={async () => ({ transactionId: 't1', qr: LINK })}
          consultar={async () => ({ estado: 'pendente' as const })}
          renderizar={() => <p>pronto</p>}
        />
      </QueryClientProvider>,
    );
    await u.click(screen.getByRole('button', { name: 'Gerar QR' }));
    expect(await screen.findByLabelText('Link do pedido')).toHaveTextContent(LINK);
    expect(lerUltimoPedido()).toBe(LINK);

    await u.click(screen.getByRole('button', { name: 'Copiar link' }));
    expect(copiar).toHaveBeenCalledWith(LINK);
    expect(await screen.findByRole('button', { name: 'Copiado' })).toBeInTheDocument();
  });
});
