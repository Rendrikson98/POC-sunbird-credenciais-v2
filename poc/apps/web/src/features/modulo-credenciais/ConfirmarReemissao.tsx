import { useMutation, useQueryClient } from '@tanstack/react-query';
import { reemitirCredencial } from '../../api/cliente';
import { Erro } from './Erro';
import estilos from './ModuloCredenciais.module.css';

export function ConfirmarReemissao({ id, cpf, recebida, aoFechar }: { id: string; cpf: string; recebida: boolean; aoFechar: () => void }) {
  const cliente = useQueryClient();
  const reemitir = useMutation({
    mutationFn: () => reemitirCredencial(id),
    onSuccess: async () => {
      await Promise.all(
        [['aluno', cpf], ['credenciais', cpf], ['emissao', id], ['alunos'], ['desatualizadas']].map((queryKey) =>
          cliente.invalidateQueries({ queryKey }),
        ),
      );
      aoFechar();
    },
  });

  return (
    <section className={estilos.matricula} aria-label="Reemitir credencial">
      <h3>Reemitir Credencial Escolar</h3>
      <p>
        {recebida
          ? 'A credencial na carteira será revogada e uma nova oferta será criada com os dados atuais.'
          : 'A oferta atual deixará de valer e uma nova será criada com os dados atuais.'}
      </p>
      {reemitir.error && <Erro erro={reemitir.error} />}
      <button disabled={reemitir.isPending} onClick={() => reemitir.mutate()}>Reemitir</button>{' '}
      <button onClick={aoFechar}>Cancelar</button>
    </section>
  );
}
