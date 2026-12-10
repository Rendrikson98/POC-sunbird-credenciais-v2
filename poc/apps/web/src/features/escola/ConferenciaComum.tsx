import estilos from './Escola.module.css';

export function CamposDoAluno({ campos }: { campos: { rotulo: string; valor: string | number | null }[] }) {
  return (
    <table className={estilos.tabela}>
      <caption>Dados do aluno</caption>
      <tbody>
        {campos.map((f) => (
          <tr key={f.rotulo}><th scope="row">{f.rotulo}</th><td>{f.valor ?? '—'}</td></tr>
        ))}
      </tbody>
    </table>
  );
}

export function SeletorTurma({ turmas, sugerida, valor, aoMudar }: {
  turmas: { cod: string; nome: string }[];
  sugerida: string | null;
  valor: string;
  aoMudar: (cod: string) => void;
}) {
  return (
    <label className={estilos.campo}>
      Turma
      <select value={valor} onChange={(e) => aoMudar(e.target.value)} required>
        <option value="" disabled>Escolha</option>
        {turmas.map((t) => (
          <option key={t.cod} value={t.cod}>{t.nome}{t.cod === sugerida ? ' (sugerida)' : ''}</option>
        ))}
      </select>
    </label>
  );
}
