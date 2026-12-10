import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { SituacaoMatricula } from '@poc/contratos';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { listarAlunos, obterCatalogo } from '../../api/cliente';
import { Erro } from './Erro';
import { ROTULO_EMISSAO } from './SecaoCredenciais';
import { ROTULO_SITUACAO, cpfFormatado, dataBr } from './formatar';
import estilos from './ModuloCredenciais.module.css';

export function AbaAlunos() {
  const [params, setParams] = useSearchParams();
  const { search } = useLocation();
  const pagina = Math.max(1, Number(params.get('pagina')) || 1);
  const busca = params.get('busca') ?? '';
  const escola = params.get('escola') ?? '';
  const situacao = params.get('situacao') ?? '';
  const filtrando = !!(busca || escola || situacao);

  const alunos = useQuery({
    queryKey: ['alunos', { pagina, busca, escola, situacao }],
    queryFn: () => listarAlunos({ pagina, busca, escola, situacao }),
    placeholderData: keepPreviousData,
    retry: false,
  });
  const catalogo = useQuery({ queryKey: ['catalogo'], queryFn: obterCatalogo, staleTime: Infinity, retry: false });

  // qualquer mudança de busca ou filtro volta à página 1
  const alterar = (campo: string, valor: string) => {
    const novo = new URLSearchParams(params);
    if (valor) novo.set(campo, valor);
    else novo.delete(campo);
    novo.delete('pagina');
    setParams(novo);
  };
  const irParaPagina = (n: number) => {
    const novo = new URLSearchParams(params);
    novo.set('pagina', String(n));
    setParams(novo);
  };

  const dados = alunos.data;
  const totalPaginas = dados ? Math.max(1, Math.ceil(dados.total / dados.tamanho)) : 1;

  return (
    <>
      <div className={estilos.filtros}>
        <form
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
            alterar('busca', String(new FormData(e.currentTarget).get('busca') ?? '').trim());
          }}
        >
          <label>
            Buscar por nome ou CPF{' '}
            <input key={busca} name="busca" type="search" defaultValue={busca} maxLength={100} />
          </label>{' '}
          <button type="submit">Buscar</button>
        </form>
        <label>
          Escola{' '}
          <select value={escola} onChange={(e) => alterar('escola', e.target.value)}>
            <option value="">Todas</option>
            {catalogo.data?.escolas.map((e) => (
              <option key={e.cod} value={e.cod}>{e.nome}</option>
            ))}
          </select>
        </label>
        <label>
          Situação{' '}
          <select value={situacao} onChange={(e) => alterar('situacao', e.target.value)}>
            <option value="">Todas</option>
            {SituacaoMatricula.options.map((s) => (
              <option key={s} value={s}>{ROTULO_SITUACAO[s]}</option>
            ))}
          </select>
        </label>
      </div>

      {alunos.error && <Erro erro={alunos.error} />}
      {alunos.isPending && !alunos.error && <p>Carregando…</p>}
      <p aria-live="polite">{dados && `${dados.total} alunos`}</p>

      {dados?.itens.length === 0 && (
        <p>
          Nenhum aluno encontrado.{' '}
          {!filtrando && (
            <>
              Envie as planilhas pelo <Link to="/hub-dados">Hub de dados</Link>.
            </>
          )}
        </p>
      )}
      {!!dados?.itens.length && (
        <>
          <div className={estilos.rolagem}>
          <table className={estilos.tabela}>
            <thead>
              <tr><th>CPF</th><th>Nome</th><th>Nascimento</th><th>Escola</th><th>Turma</th><th>Ano</th><th>Situação</th><th>Credencial</th></tr>
            </thead>
            <tbody>
              {dados.itens.map((a) => (
                <tr key={a.cpf}>
                  <td className={estilos.semQuebra}>{cpfFormatado(a.cpf)}</td>
                  <td><Link to={`/modulo-credenciais/alunos/${a.cpf}`} state={{ lista: search }}>{a.nome}</Link></td>
                  <td>{dataBr(a.dataNascimento)}</td>
                  <td>{a.matriculaAtual?.escolaNome ?? '—'}</td>
                  <td>{a.matriculaAtual?.turmaNome ?? '—'}</td>
                  <td>{a.matriculaAtual?.anoLetivo ?? '—'}</td>
                  <td>{a.matriculaAtual ? ROTULO_SITUACAO[a.matriculaAtual.situacao] : '—'}</td>
                  <td>
                    {a.credencialEscolar ? ROTULO_EMISSAO[a.credencialEscolar] : '—'}
                    {a.credencialEscolarDesatualizada && <span className={estilos.selo}>Desatualizada</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
          <nav aria-label="Paginação" className={estilos.paginacao}>
            <button disabled={pagina <= 1} onClick={() => irParaPagina(pagina - 1)}>Anterior</button>
            <span>Página {pagina} de {totalPaginas}</span>
            <button disabled={pagina >= totalPaginas} onClick={() => irParaPagina(pagina + 1)}>Próxima</button>
          </nav>
        </>
      )}
    </>
  );
}
