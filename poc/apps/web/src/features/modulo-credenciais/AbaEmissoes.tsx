import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { LoteEmissao } from '@poc/contratos';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  contarDesatualizadas, contarElegiveis, criarLote, definirChave, listarChaves, listarLotesEmissao, obterLote, reprocessarLote,
} from '../../api/cliente';
import { ROTULO_TIPO } from './SecaoCredenciais';
import { Erro } from './Erro';
import { cpfFormatado, dataHoraBr } from './formatar';
import estilos from './ModuloCredenciais.module.css';

const ORIGEM = { manual: 'Manual', automatica: 'Automática', reemissao: 'Atualização' };
const SITUACAO = { na_fila: 'Na fila', em_andamento: 'Em andamento', concluido: 'Concluído' };
const SITUACAO_ITEM = { pendente: 'Pendente', ignorada: 'Ignorada', falha: 'Falha' };
const ativo = (l: LoteEmissao) => l.situacao !== 'concluido';

function Detalhe({ lote }: { lote: LoteEmissao }) {
  const cliente = useQueryClient();
  const detalhe = useQuery({
    queryKey: ['lote-emissao', lote.id, lote.situacao],
    queryFn: () => obterLote(lote.id),
    retry: false,
  });
  const reprocessar = useMutation({
    mutationFn: () => reprocessarLote(lote.id),
    onSuccess: () => cliente.invalidateQueries({ queryKey: ['lotes-emissao'] }),
  });
  return (
    <div>
      {detalhe.error && <Erro erro={detalhe.error} />}
      {detalhe.isPending && !detalhe.error && <p>Carregando…</p>}
      {detalhe.data && (
        <ul aria-label="Itens do lote">
          {detalhe.data.itens.map((i) => (
            <li key={i.numeroMatricula}>
              <Link to={`/modulo-credenciais/alunos/${i.cpf}`}>{i.nome}</Link> ({cpfFormatado(i.cpf)}) · matrícula{' '}
              {i.numeroMatricula} · {SITUACAO_ITEM[i.situacao]}
              {i.mensagem && ` · ${i.mensagem}`}
            </li>
          ))}
        </ul>
      )}
      {lote.situacao === 'concluido' && lote.falhas > 0 && (
        <button disabled={reprocessar.isPending} onClick={() => reprocessar.mutate()}>Reprocessar falhas</button>
      )}
      {reprocessar.error && <Erro erro={reprocessar.error} />}
    </div>
  );
}

export function AbaEmissoes() {
  const cliente = useQueryClient();
  const [aberto, setAberto] = useState<string | null>(null);
  const chaves = useQuery({ queryKey: ['chaves'], queryFn: listarChaves, retry: false });
  const elegiveis = useQuery({ queryKey: ['elegiveis'], queryFn: () => contarElegiveis(), retry: false });
  const elegiveisCert = useQuery({ queryKey: ['elegiveis', 'certificado'], queryFn: () => contarElegiveis('certificado'), retry: false });
  const desatualizadas = useQuery({ queryKey: ['desatualizadas'], queryFn: contarDesatualizadas, retry: false });
  const lotes = useQuery({
    queryKey: ['lotes-emissao'],
    queryFn: listarLotesEmissao,
    retry: false,
    refetchInterval: (q) => (q.state.data?.itens.some(ativo) ? 2000 : false),
  });
  const chave = useMutation({
    mutationFn: definirChave,
    onSuccess: () => cliente.invalidateQueries({ queryKey: ['chaves'] }),
  });
  const lote = useMutation({
    mutationFn: criarLote,
    onSuccess: () =>
      Promise.all(['lotes-emissao', 'elegiveis', 'desatualizadas'].map((k) => cliente.invalidateQueries({ queryKey: [k] }))),
  });

  // quando o último lote ativo termina, as elegíveis e os alunos mudaram
  const haAtivos = lotes.data?.itens.some(ativo);
  const eraAtivo = useRef(false);
  useEffect(() => {
    if (haAtivos === undefined) return;
    if (eraAtivo.current && !haAtivos) {
      void cliente.invalidateQueries({ queryKey: ['elegiveis'] });
      void cliente.invalidateQueries({ queryKey: ['desatualizadas'] });
      void cliente.invalidateQueries({ queryKey: ['alunos'] });
    }
    eraAtivo.current = haAtivos;
  }, [haAtivos, cliente]);

  const ligada = chaves.data?.itens.find((c) => c.tipo === 'escolar')?.ligada ?? false;
  const n = elegiveis.data?.total ?? 0;
  const nCert = elegiveisCert.data?.total ?? 0;
  const nDesatualizadas = desatualizadas.data?.total ?? 0;

  return (
    <>
      <div className={estilos.acoes}>
        <label>
          <input
            type="checkbox"
            role="switch"
            checked={ligada}
            disabled={!chaves.data || chave.isPending}
            onChange={(e) => chave.mutate(e.target.checked)}
          />{' '}
          Emissão automática da Credencial Escolar
        </label>
        <button disabled={n === 0 || lote.isPending} onClick={() => lote.mutate({})}>Emitir em lote ({n})</button>
        <button disabled={nCert === 0 || lote.isPending} onClick={() => lote.mutate({ tipo: 'certificado' })}>
          Emitir certificados em lote ({nCert})
        </button>
        {nDesatualizadas > 0 && (
          <button disabled={lote.isPending} onClick={() => lote.mutate({ reemissao: true })}>
            Atualizar em lote ({nDesatualizadas})
          </button>
        )}
      </div>
      {[chaves.error, elegiveis.error, elegiveisCert.error, desatualizadas.error, chave.error, lote.error, lotes.error].map(
        (e, i) => e && <Erro key={i} erro={e} />,
      )}

      {lotes.data?.itens.length === 0 && <p>Nenhum lote de emissão ainda.</p>}
      {!!lotes.data?.itens.length && (
        <div className={estilos.rolagem}>
          <table className={estilos.tabela}>
            <thead>
              <tr>
                <th>Tipo</th><th>Origem</th><th>Situação</th><th>Criado em</th><th>Progresso</th><th>Emitidas</th>
                <th>Ignoradas</th><th>Falhas</th><th>Pendentes</th><th>Detalhes</th>
              </tr>
            </thead>
            <tbody>
              {lotes.data.itens.map((l) => (
                <tr key={l.id}>
                  <td>{ROTULO_TIPO[l.tipo]}</td>
                  <td>{ORIGEM[l.origem]}</td>
                  <td>{SITUACAO[l.situacao]}</td>
                  <td className={estilos.semQuebra}>{dataHoraBr(l.criadoEm)}</td>
                  <td>
                    <progress
                      aria-label={`Progresso do lote de ${dataHoraBr(l.criadoEm)}`}
                      value={l.total - l.pendentes}
                      max={l.total}
                    />
                  </td>
                  <td>{l.emitidas}</td><td>{l.ignoradas}</td><td>{l.falhas}</td><td>{l.pendentes}</td>
                  <td>
                    {(l.falhas > 0 || l.ignoradas > 0) && (
                      <button aria-expanded={aberto === l.id} onClick={() => setAberto(aberto === l.id ? null : l.id)}>
                        Ver detalhes
                      </button>
                    )}
                    {aberto === l.id && <Detalhe lote={l} />}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
