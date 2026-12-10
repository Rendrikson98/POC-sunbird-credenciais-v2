import type { Catalogo, ConferenciaTransferencia } from '@poc/contratos';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { conferirTransferencia, confirmarTransferencia, criarPedidoTransferencia } from '../../api/cliente';
import { PedidoPorQr } from '../../componentes/PedidoPorQr';
import { CamposDoAluno, SeletorTurma } from './ConferenciaComum';
import { Erro } from './Erro';
import estilos from './Escola.module.css';

export function Transferencia({ escola, turmas, intervaloMs }: { escola: string; turmas: Catalogo['turmas']; intervaloMs?: number }) {
  return (
    <PedidoPorQr<ConferenciaTransferencia>
      intervaloMs={intervaloMs}
      criar={() => criarPedidoTransferencia(escola)}
      consultar={(transactionId) => conferirTransferencia({ escola, transactionId })}
      renderizar={(c, transactionId, novoPedido) => (
        <Conferencia escola={escola} turmas={turmas} c={c} transactionId={transactionId} aoNovoPedido={novoPedido} />
      )}
      renderizarErro={(mensagem, novoPedido) => (
        <>
          <p role="alert" className={estilos.erro}>{mensagem}</p>
          <button type="button" onClick={novoPedido}>Novo pedido</button>
        </>
      )}
    />
  );
}

function Conferencia({
  escola,
  turmas,
  c,
  transactionId,
  aoNovoPedido,
}: {
  escola: string;
  turmas: Catalogo['turmas'];
  c: ConferenciaTransferencia;
  transactionId: string;
  aoNovoPedido: () => void;
}) {
  const cliente = useQueryClient();
  const [turma, setTurma] = useState(c.sugerida ?? '');
  const confirmacao = useMutation({
    mutationFn: () => confirmarTransferencia({ escola, transactionId, turma }),
    onSuccess: () => cliente.invalidateQueries({ queryKey: ['escola', 'matriculas'] }),
  });
  const novoPedido = aoNovoPedido;
  const nomeTurma = (cod: string) => turmas.find((t) => t.cod === cod)?.nome ?? cod;

  if (confirmacao.isSuccess) {
    const { matricula, revogacao } = confirmacao.data;
    return (
      <section aria-label="Transferência concluída">
        <p role="status">Matrícula {matricula.numero} criada na turma {nomeTurma(matricula.turma)}.</p>
        {revogacao === 'pendente' && (
          <p role="alert">
            A credencial da matrícula de origem ainda precisa ser revogada no{' '}
            <Link to="/modulo-credenciais">módulo de credenciais</Link>.
          </p>
        )}
        <button type="button" onClick={novoPedido}>Novo pedido</button>
      </section>
    );
  }

  if (c.decisao === 'recusada')
    return (
      <section aria-labelledby="titulo-recusa">
        <h3 id="titulo-recusa" className={estilos.erro}>Transferência recusada</h3>
        <ul aria-label="Motivos">
          {c.motivos.map((m) => <li key={m}>{m}</li>)}
        </ul>
        <button type="button" onClick={novoPedido}>Novo pedido</button>
      </section>
    );

  return (
    <form
      aria-label="Conferência da transferência"
      onSubmit={(e) => {
        e.preventDefault();
        confirmacao.mutate();
      }}
    >
      <CamposDoAluno campos={c.campos} />
      {c.origem && (
        <p>Matrícula de origem: {c.origem.numero}, {c.origem.escola}, turma {c.origem.turma}, {c.origem.anoLetivo}.</p>
      )}
      <SeletorTurma turmas={c.turmas} sugerida={c.sugerida} valor={turma} aoMudar={setTurma} />
      <button type="submit" disabled={confirmacao.isPending}>Confirmar matrícula</button>{' '}
      <button type="button" onClick={novoPedido}>Novo pedido</button>
      {confirmacao.isError && <Erro erro={confirmacao.error} />}
    </form>
  );
}
