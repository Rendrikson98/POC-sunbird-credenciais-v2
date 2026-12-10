import type { Catalogo, MatriculaCriada } from '@poc/contratos';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { matricularManual } from '../../api/cliente';
import { Erro } from './Erro';
import estilos from './Escola.module.css';

export function NovaMatricula({ escola, turmas }: { escola: string; turmas: Catalogo['turmas'] }) {
  const cliente = useQueryClient();
  const salvar = useMutation<MatriculaCriada, unknown, FormData>({
    mutationFn: (f) =>
      matricularManual({
        escola,
        turma: String(f.get('turma')),
        anoLetivo: Number(f.get('ano')),
        cpf: String(f.get('cpf')).trim(),
        nome: String(f.get('nome')).trim(),
        dataNascimento: String(f.get('nascimento')),
      }),
    onSuccess: () => cliente.invalidateQueries({ queryKey: ['escola', 'matriculas'] }),
  });

  return (
    <form
      aria-label="Nova matrícula"
      onSubmit={(e) => {
        e.preventDefault();
        salvar.mutate(new FormData(e.currentTarget));
      }}
    >
      <label className={estilos.campo}>CPF <input name="cpf" required inputMode="numeric" /></label>
      <label className={estilos.campo}>Nome <input name="nome" required /></label>
      <label className={estilos.campo}>Data de nascimento <input name="nascimento" type="date" required /></label>
      <label className={estilos.campo}>
        Turma
        <select name="turma" required defaultValue="">
          <option value="" disabled>Escolha</option>
          {turmas.map((t) => (
            <option key={t.cod} value={t.cod}>{t.nome}</option>
          ))}
        </select>
      </label>
      <label className={estilos.campo}>
        Ano letivo <input name="ano" type="number" required defaultValue={new Date().getFullYear()} />
      </label>
      <button type="submit" disabled={salvar.isPending}>Salvar matrícula</button>
      {salvar.isError && <Erro erro={salvar.error} />}
      {salvar.isSuccess && <p role="status">Matrícula {salvar.data.numero} criada.</p>}
    </form>
  );
}
