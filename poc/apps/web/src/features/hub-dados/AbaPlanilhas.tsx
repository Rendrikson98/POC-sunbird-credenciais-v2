import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ApiForaDoAr, ErroDaApi, enviarPlanilha, listarLotes, zerarDados } from '../../api/cliente';
import type { TipoPlanilha } from '@poc/contratos';
import estilos from './Hub.module.css';
import { TIPOS_PLANILHA } from './tipos-planilha';

const AVISO_ZERAR =
  'Os alunos, as matrículas, as frequências, as notas, as conclusões, o registro das credenciais e os envios e os lotes de emissão serão apagados. O catálogo e as chaves de emissão automática são mantidos e as credenciais já recebidas continuam na carteira. Deseja continuar?';

function Erro({ erro }: { erro: unknown }) {
  if (erro instanceof ApiForaDoAr) return <p role="alert" className={estilos.erro}>api fora do ar</p>;
  if (erro instanceof ErroDaApi) {
    return (
      <p role="alert" className={estilos.erro}>
        {erro.message}
        {erro.colunasFaltando?.some((c) => !erro.message.includes(c)) &&
          ` Colunas que faltam: ${erro.colunasFaltando.join(', ')}.`}
      </p>
    );
  }
  return <p role="alert" className={estilos.erro}>resposta inesperada da api</p>;
}

export function AbaPlanilhas() {
  const cliente = useQueryClient();
  const [arquivo, setArquivo] = useState<File | null>(null);
  const lotes = useQuery({ queryKey: ['lotes'], queryFn: listarLotes, retry: false });
  const atualizar = () => cliente.invalidateQueries({ queryKey: ['lotes'] });
  const [tipo, setTipo] = useState<TipoPlanilha>('matricula');
  const envio = useMutation({
    mutationFn: (a: File) => enviarPlanilha(a, tipo),
    onSuccess: atualizar,
  });
  const zerar = useMutation({ mutationFn: zerarDados, onSuccess: atualizar });

  const aoZerar = () => {
    if (window.confirm(AVISO_ZERAR)) zerar.mutate();
  };
  const resumo = envio.data;

  return (
    <>
      <section aria-labelledby="titulo-envio">
        <h2 id="titulo-envio">Enviar planilha</h2>
        <p>
          <label>
            Tipo da planilha{' '}
            <select
              value={tipo}
              onChange={(e) => {
                setTipo(e.target.value as TipoPlanilha);
                envio.reset();
              }}
            >
              {Object.entries(TIPOS_PLANILHA).map(([valor, t]) => (
                <option key={valor} value={valor}>{t.rotulo}</option>
              ))}
            </select>
          </label>
        </p>
        <p>Colunas: {TIPOS_PLANILHA[tipo].colunas.join(', ')}</p>
        <label>
          Arquivo CSV{' '}
          <input type="file" accept=".csv" onChange={(e) => setArquivo(e.target.files?.[0] ?? null)} />
        </label>{' '}
        <button disabled={!arquivo || envio.isPending} onClick={() => arquivo && envio.mutate(arquivo)}>
          {envio.isPending ? 'Enviando…' : 'Enviar'}
        </button>
        {envio.error && <Erro erro={envio.error} />}
        {resumo && !envio.error && (
          <div aria-live="polite">
            <p>
              Total: {resumo.total} · Aceitas: {resumo.aceitas} · Rejeitadas: {resumo.rejeitadas} · Novos:{' '}
              {resumo.novas} · Atualizados: {resumo.atualizadas}
            </p>
            {resumo.rejeicoes.length > 0 && (
              <table className={estilos.tabela}>
                <thead>
                  <tr><th>Linha</th><th>Motivo</th></tr>
                </thead>
                <tbody>
                  {resumo.rejeicoes.map((r) => (
                    <tr key={r.linha}><td>Linha {r.linha}</td><td>{r.motivo}</td></tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </section>

      <section aria-labelledby="titulo-historico">
        <h2 id="titulo-historico">Envios anteriores</h2>
        {lotes.error && <Erro erro={lotes.error} />}
        {lotes.data?.length === 0 && <p>Nenhum envio ainda.</p>}
        {!!lotes.data?.length && (
          <table className={estilos.tabela}>
            <thead>
              <tr><th>Tipo</th><th>Arquivo</th><th>Data</th><th>Aceitas</th><th>Rejeitadas</th><th>Novos</th><th>Atualizados</th></tr>
            </thead>
            <tbody>
              {lotes.data.map((l) => (
                <tr key={l.id}>
                  <td>{TIPOS_PLANILHA[l.tipo].rotulo}</td>
                  <td>{l.arquivo}</td>
                  <td>{new Date(l.recebidoEm).toLocaleString('pt-BR')}</td>
                  <td>{l.aceitas}</td><td>{l.rejeitadas}</td><td>{l.novas}</td><td>{l.atualizadas}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section aria-labelledby="titulo-zerar">
        <h2 id="titulo-zerar">Recomeçar</h2>
        <button onClick={aoZerar} disabled={zerar.isPending}>Zerar dados</button>
        {zerar.error && <Erro erro={zerar.error} />}
        {zerar.data && !zerar.error && (
          <p aria-live="polite">
            Apagados: {zerar.data.alunos} alunos, {zerar.data.matriculas} matrículas, {zerar.data.frequencias}{' '}
            frequências, {zerar.data.notas} notas, {zerar.data.conclusoes} conclusões, {zerar.data.credenciais} credenciais, {zerar.data.lotes} envios, {zerar.data.lotesEmissao} lotes de emissão.
          </p>
        )}
      </section>
    </>
  );
}
