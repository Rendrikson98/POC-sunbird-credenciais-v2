import type { Catalogo, ConferenciaCertificado } from '@poc/contratos';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { conferirPorCertificado, confirmarPorCertificado, criarPedidoCertificado } from '../../api/cliente';
import { PedidoPorQr } from '../../componentes/PedidoPorQr';
import { CamposDoAluno, SeletorTurma } from './ConferenciaComum';
import { Erro } from './Erro';
import estilos from './Escola.module.css';

export function MatriculaPorCertificado({ escola, turmas, intervaloMs }: { escola: string; turmas: Catalogo['turmas']; intervaloMs?: number }) {
  return (
    <PedidoPorQr<ConferenciaCertificado>
      intervaloMs={intervaloMs}
      criar={() => criarPedidoCertificado(escola)}
      consultar={(transactionId) => conferirPorCertificado({ escola, transactionId })}
      renderizar={(c, transactionId, novoPedido) => (
        <Conferencia escola={escola} turmas={turmas} c={c} transactionId={transactionId} novoPedido={novoPedido} />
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

function Conferencia({ escola, turmas, c, transactionId, novoPedido }: {
  escola: string;
  turmas: Catalogo['turmas'];
  c: ConferenciaCertificado;
  transactionId: string;
  novoPedido: () => void;
}) {
  const cliente = useQueryClient();
  const [turma, setTurma] = useState(c.sugerida ?? '');
  const confirmacao = useMutation({
    mutationFn: () => confirmarPorCertificado({ escola, transactionId, turma }),
    onSuccess: () => cliente.invalidateQueries({ queryKey: ['escola', 'matriculas'] }),
  });

  if (confirmacao.isSuccess) {
    const m = confirmacao.data;
    return (
      <section aria-label="Matrícula com certificado concluída">
        <p role="status">
          Matrícula {m.numero} criada na turma {turmas.find((t) => t.cod === m.turma)?.nome ?? m.turma} em {m.anoLetivo}.
        </p>
        <button type="button" onClick={novoPedido}>Novo pedido</button>
      </section>
    );
  }

  if (c.decisao === 'recusada')
    return (
      <section aria-labelledby="titulo-recusa-certificado">
        <h3 id="titulo-recusa-certificado" className={estilos.erro}>Matrícula recusada</h3>
        <ul aria-label="Motivos">
          {c.motivos.map((m) => <li key={m}>{m}</li>)}
        </ul>
        <button type="button" onClick={novoPedido}>Novo pedido</button>
      </section>
    );

  return (
    <form
      aria-label="Conferência da matrícula com certificado"
      onSubmit={(e) => {
        e.preventDefault();
        confirmacao.mutate();
      }}
    >
      <CamposDoAluno campos={c.campos} />
      {c.origem && <p>Série concluída: {c.origem.serie} do {c.origem.etapa} (matrícula {c.origem.numero}, {c.origem.escola}).</p>}
      {c.anoLetivo && <p>Ano letivo da nova matrícula: {c.anoLetivo}.</p>}
      <SeletorTurma turmas={c.turmas} sugerida={c.sugerida} valor={turma} aoMudar={setTurma} />
      <button type="submit" disabled={confirmacao.isPending}>Confirmar matrícula</button>{' '}
      <button type="button" onClick={novoPedido}>Novo pedido</button>
      {confirmacao.isError && <Erro erro={confirmacao.error} />}
    </form>
  );
}
