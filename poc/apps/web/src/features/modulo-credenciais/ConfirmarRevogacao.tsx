import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { revogarCredencial } from '../../api/cliente';
import { Erro } from './Erro';
import estilos from './ModuloCredenciais.module.css';

export function ConfirmarRevogacao({ id, cpf, aoFechar }: { id: string; cpf: string; aoFechar: () => void }) {
  const cliente = useQueryClient();
  const [motivo, setMotivo] = useState('');
  const revogar = useMutation({
    mutationFn: () => revogarCredencial(id, motivo.trim()),
    onSuccess: async () => {
      await Promise.all(
        [['aluno', cpf], ['credenciais', cpf], ['emissao', id], ['alunos']].map((queryKey) => cliente.invalidateQueries({ queryKey })),
      );
      aoFechar();
    },
  });

  return (
    <section className={estilos.matricula} aria-label="Revogar credencial">
      <h3>Revogar Credencial Escolar</h3>
      <p>A credencial deixa de valer na carteira do aluno e nos verificadores. Não é possível desfazer.</p>
      <p>
        <label>
          Motivo{' '}
          <input value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={200} required size={50} />
        </label>
      </p>
      {revogar.error && <Erro erro={revogar.error} />}
      <button disabled={!motivo.trim() || revogar.isPending} onClick={() => revogar.mutate()}>Revogar</button>{' '}
      <button onClick={aoFechar}>Cancelar</button>
    </section>
  );
}
