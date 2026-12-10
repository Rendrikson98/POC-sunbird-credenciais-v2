import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { listarAlunos, obterCatalogo } from '../../api/cliente';
import { Erro } from './Erro';
import estilos from './Escola.module.css';
import { MatriculaPorCertificado } from './MatriculaPorCertificado';
import { NovaMatricula } from './NovaMatricula';
import { Transferencia } from './Transferencia';

const cpfFormatado = (cpf: string) => cpf.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4');

export function PaginaEscola({ intervaloMs }: { intervaloMs?: number } = {}) {
  const [escola, setEscola] = useState('');
  const [acao, setAcao] = useState<'matricula' | 'transferencia' | 'certificado'>();
  const catalogo = useQuery({ queryKey: ['catalogo'], queryFn: obterCatalogo, staleTime: Infinity, retry: false });
  // shortcut: só a primeira página (50), sem paginação; paginar se a escola passar disso
  const matriculas = useQuery({
    queryKey: ['escola', 'matriculas', escola],
    queryFn: () => listarAlunos({ escola, situacao: 'ativa' }),
    enabled: !!escola,
    retry: false,
  });
  const turmas = catalogo.data?.turmas.filter((t) => t.escola === escola) ?? [];

  return (
    <main className={estilos.pagina}>
      <p><Link to="/">← Portal</Link></p>
      <h1>Escola</h1>
      {catalogo.error && <Erro erro={catalogo.error} />}
      <label>
        Escola{' '}
        <select
          value={escola}
          onChange={(e) => {
            setEscola(e.target.value);
            setAcao(undefined);
          }}
        >
          <option value="">Escolha a escola</option>
          {catalogo.data?.escolas.map((e) => (
            <option key={e.cod} value={e.cod}>{e.nome}</option>
          ))}
        </select>
      </label>

      {escola && (
        <>
          <p>
            <button type="button" onClick={() => setAcao('matricula')}>Nova matrícula</button>{' '}
            <button type="button" onClick={() => setAcao('transferencia')}>Matrícula por transferência</button>{' '}
            <button type="button" onClick={() => setAcao('certificado')}>Matrícula com certificado</button>
          </p>
          {acao === 'matricula' && <NovaMatricula key={escola} escola={escola} turmas={turmas} />}
          {acao === 'transferencia' && <Transferencia key={escola} escola={escola} turmas={turmas} intervaloMs={intervaloMs} />}
          {acao === 'certificado' && <MatriculaPorCertificado key={escola} escola={escola} turmas={turmas} intervaloMs={intervaloMs} />}

          <h2>Matrículas ativas</h2>
          {matriculas.error && <Erro erro={matriculas.error} />}
          {matriculas.isPending && !matriculas.error && <p role="status">Carregando…</p>}
          {matriculas.data?.itens.length === 0 && <p>Nenhuma matrícula ativa.</p>}
          {!!matriculas.data?.itens.length && (
            <table className={estilos.tabela}>
              <thead>
                <tr><th>Aluno</th><th>CPF</th><th>Número</th><th>Turma</th><th>Ano</th></tr>
              </thead>
              <tbody>
                {matriculas.data.itens.map((a) => (
                  <tr key={a.cpf}>
                    <td>{a.nome}</td>
                    <td>{cpfFormatado(a.cpf)}</td>
                    <td>{a.matriculaAtual?.numero}</td>
                    <td>{a.matriculaAtual?.turmaNome}</td>
                    <td>{a.matriculaAtual?.anoLetivo}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}
    </main>
  );
}
