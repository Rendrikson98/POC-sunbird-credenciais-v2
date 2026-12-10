import type { ModeloPedido, ResultadoApresentacao } from '@poc/contratos';
import { concluirApresentacao, criarPedido } from '../../api/cliente';
import { PedidoPorQr as PedidoComum } from '../../componentes/PedidoPorQr';
import { ResultadoAcesso } from './ResultadoAcesso';

export function PedidoPorQr({ modelo, intervaloMs }: { modelo: ModeloPedido; intervaloMs?: number }) {
  return (
    <PedidoComum<ResultadoApresentacao>
      intervaloMs={intervaloMs}
      criar={() => criarPedido(modelo.id)}
      consultar={(id) => concluirApresentacao(modelo.id, id)}
      renderizar={(resultado, _id, novoPedido) => <ResultadoAcesso resultado={resultado} aoNovoPedido={novoPedido} />}
      renderizarErro={(erro, novoPedido) => <ResultadoAcesso erro={erro} aoNovoPedido={novoPedido} />}
    />
  );
}
