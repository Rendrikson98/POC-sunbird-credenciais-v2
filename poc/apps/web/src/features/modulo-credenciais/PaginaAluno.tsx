import type { TipoCredencial } from '@poc/contratos';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { emitirCredencial, listarCredenciaisDoAluno, obterAluno } from '../../api/cliente';
import { ConfirmarReemissao } from './ConfirmarReemissao';
import { ConfirmarRevogacao } from './ConfirmarRevogacao';
import { Erro } from './Erro';
import { ROTULO_SITUACAO, cpfFormatado, dataBr, numeroBr } from './formatar';
import estilos from './ModuloCredenciais.module.css';
import { PainelOferta } from './PainelOferta';
import { SecaoCredenciais } from './SecaoCredenciais';

export function PaginaAluno() {
  const { cpf = '' } = useParams();
  const state = useLocation().state as { lista?: string } | null;
  const { data, error, isPending } = useQuery({ queryKey: ['aluno', cpf], queryFn: () => obterAluno(cpf), retry: false });

  const cliente = useQueryClient();
  const [painel, setPainel] = useState<string | null>(null);
  const [revogando, setRevogando] = useState<string | null>(null);
  const [reemitindo, setReemitindo] = useState<string | null>(null);
  const credenciais = useQuery({ queryKey: ['credenciais', cpf], queryFn: () => listarCredenciaisDoAluno(cpf), retry: false });
  const emitir = useMutation({
    mutationFn: ({ numero, tipo }: { numero: string; tipo: TipoCredencial }) => emitirCredencial(numero, tipo),
    onSuccess: (e) => {
      void cliente.invalidateQueries({ queryKey: ['credenciais', cpf] });
      setPainel(e.id);
      setRevogando(null);
    },
  });
  const itens = credenciais.data?.itens ?? [];
  const vigente = (numero: string, tipo: TipoCredencial) => itens.some((e) => e.tipo === tipo && e.numeroMatricula === numero && e.situacao !== 'expirada' && e.situacao !== 'revogada');

  return (
    <main className={estilos.pagina}>
      <Link to={`/modulo-credenciais${state?.lista ?? ''}`}>← Voltar à lista</Link>
      {isPending && !error && <p>Carregando…</p>}
      {error && <Erro erro={error} />}
      {data && (
        <>
          <h1>{data.nome}</h1>
          <p>CPF {cpfFormatado(data.cpf)} · Nascimento {dataBr(data.dataNascimento)}</p>
          {data.matriculas.map((m) => (
              <section key={m.numero} className={estilos.matricula} aria-label={`Matrícula ${m.numero}`}>
                <h2>Matrícula {m.numero}</h2>
                <p>{m.escolaNome} · {m.turmaNome} · {m.anoLetivo} · {ROTULO_SITUACAO[m.situacao]}</p>
                <h3>Frequência</h3>
                {m.frequencias.length ? (
                  m.frequencias.map((f) => (
                    <p key={f.anoLetivo}>
                      {f.anoLetivo}: aulas dadas {f.aulasDadas} · faltas {f.faltas} · {numeroBr(f.percentual)}%
                    </p>
                  ))
                ) : (
                  <p>Ainda não recebida</p>
                )}
                <h3>Notas</h3>
                {m.notas.length ? (
                  <table className={estilos.tabela}>
                    <thead><tr><th>Disciplina</th><th>Nota</th></tr></thead>
                    <tbody>
                      {m.notas.map((n) => (
                        <tr key={`${n.anoLetivo}-${n.disciplina}`}><td>{n.disciplina}</td><td>{numeroBr(n.nota)}</td></tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <p>Ainda não recebidas</p>
                )}
                {m.conclusao && <p>Concluída em {dataBr(m.conclusao.dataConclusao)}</p>}
                {credenciais.data && (m.situacao === 'ativa' ? !vigente(m.numero, 'escolar') : m.situacao === 'concluida' && !!m.conclusao && !vigente(m.numero, 'certificado')) && (
                  <p>
                    <button disabled={emitir.isPending} onClick={() => { emitir.reset(); emitir.mutate({ numero: m.numero, tipo: m.situacao === 'ativa' ? 'escolar' : 'certificado' }); }}>
                      {m.situacao === 'ativa' ? 'Emitir Credencial Escolar' : 'Emitir Certificado de Conclusão'}
                    </button>
                    {emitir.error && emitir.variables?.numero === m.numero && <Erro erro={emitir.error} />}
                  </p>
                )}
              </section>
          ))}
          {credenciais.error && <Erro erro={credenciais.error} />}
          {credenciais.data && <SecaoCredenciais itens={itens} aoVerOferta={(id) => { setRevogando(null); setReemitindo(null); setPainel(id); }} aoRevogar={(id) => { setPainel(null); setReemitindo(null); setRevogando(id); }} aoReemitir={(id) => { setPainel(null); setRevogando(null); setReemitindo(id); }} />}
          {revogando && <ConfirmarRevogacao key={revogando} id={revogando} cpf={cpf} aoFechar={() => setRevogando(null)} />}
          {reemitindo && (
            <ConfirmarReemissao
              key={reemitindo}
              id={reemitindo}
              cpf={cpf}
              recebida={itens.find((e) => e.id === reemitindo)?.situacao === 'recebida'}
              aoFechar={() => setReemitindo(null)}
            />
          )}
          {painel && emitir.data?.id === painel && emitir.data.revogacao === 'pendente' && (
            <p role="alert">A Credencial Escolar da matrícula ainda precisa ser revogada pelo botão "Revogar".</p>
          )}
          {painel && <PainelOferta key={painel} id={painel} cpf={cpf} aoFechar={() => setPainel(null)} />}
        </>
      )}
    </main>
  );
}
