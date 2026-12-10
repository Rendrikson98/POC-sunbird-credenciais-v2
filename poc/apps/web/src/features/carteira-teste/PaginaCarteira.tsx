import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ResumoCredencialCarteira } from '@poc/contratos';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ApiForaDoAr,
  apresentarDaCarteira,
  ErroDaApi,
  listarCarteira,
  obterCredencialCarteira,
  resgatarNaCarteira,
  RotaInexistente,
} from '../../api/cliente';
import { CHAVE_ULTIMO_PEDIDO, lerUltimoPedido } from '../../componentes/ultimo-pedido';
import estilos from './PaginaCarteira.module.css';

type Json = Record<string, unknown>;

const NOME_TIPO: Record<string, string> = {
  CredencialEscolar: 'Credencial Escolar',
  CertificadoConclusao: 'Certificado de Conclusão',
};
const nomeDoTipo = (tipos: unknown) =>
  (Array.isArray(tipos) ? tipos : []).filter((t) => t !== 'VerifiableCredential').map((t) => NOME_TIPO[t] ?? t).join(', ');

const ROTULOS: Record<string, string> = {
  nomeCompleto: 'Nome',
  cpf: 'CPF',
  dataNascimento: 'Data de nascimento',
  numeroMatricula: 'Matrícula',
  escola: 'Escola',
  municipio: 'Município',
  estado: 'Estado',
  etapa: 'Etapa',
  serie: 'Série',
  turma: 'Turma',
  turno: 'Turno',
  anoLetivo: 'Ano letivo',
  situacaoMatricula: 'Situação da matrícula',
  dataConclusao: 'Data de conclusão',
  historicoConsolidadoEm: 'Histórico consolidado em',
};
const OCULTOS = new Set(['id', 'historico', 'validoAte']);
const ORDEM = Object.keys(ROTULOS);
const posicao = (k: string) => (ORDEM.includes(k) ? ORDEM.indexOf(k) : ORDEM.length);

function valorBr(campo: string, v: unknown): string {
  const t = String(v);
  if (campo === 'cpf' && /^\d{11}$/.test(t)) return t.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4');
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return t.split('-').reverse().join('/');
  if (/^\d{4}-\d{2}-\d{2}T/.test(t)) return new Date(t).toLocaleString('pt-BR');
  return t;
}

const dataHora = (iso: unknown) => (typeof iso === 'string' ? new Date(iso).toLocaleString('pt-BR') : '—');
const mensagem = (erro: unknown) =>
  erro instanceof ErroDaApi ? erro.message : erro instanceof ApiForaDoAr ? 'api fora do ar' : 'resposta inesperada da api';

function Desligada() {
  return (
    <p role="alert">
      Carteira de teste desligada nesta api. Para ligar, use <code>CARTEIRA_TESTE=1</code> no <code>.env</code> e reinicie a api.
    </p>
  );
}

function Receber() {
  const cliente = useQueryClient();
  const [oferta, setOferta] = useState('');
  const resgate = useMutation({
    mutationFn: () => resgatarNaCarteira(oferta),
    onSuccess: () => {
      setOferta('');
      void cliente.invalidateQueries({ queryKey: ['carteira'] });
    },
  });
  return (
    <section aria-labelledby="titulo-receber" className={estilos.bloco}>
      <h2 id="titulo-receber">Receber</h2>
      <label>
        Link da oferta{' '}
        <input value={oferta} onChange={(e) => setOferta(e.target.value)} placeholder="openid-credential-offer://..." />
      </label>{' '}
      <button type="button" disabled={!oferta.trim() || resgate.isPending} onClick={() => resgate.mutate()}>
        {resgate.isPending ? 'Resgatando…' : 'Resgatar'}
      </button>
      {resgate.isError && <p role="alert">{mensagem(resgate.error)}</p>}
      {resgate.data && (
        <p role="status">
          Credencial recebida: {nomeDoTipo(resgate.data.credencial.type)} de{' '}
          {String((resgate.data.credencial.credentialSubject as Json | undefined)?.nomeCompleto ?? '—')}.
        </p>
      )}
    </section>
  );
}

function Apresentar({ credenciais }: { credenciais: ResumoCredencialCarteira[] }) {
  const [pedido, setPedido] = useState(() => lerUltimoPedido() ?? '');
  const [escolhida, setEscolhida] = useState('');
  // QR gerado em outra aba (a tela do pedido fica aberta para mostrar o resultado)
  useEffect(() => {
    const aoMudar = (e: StorageEvent) => {
      const novo = e.key === CHAVE_ULTIMO_PEDIDO && lerUltimoPedido();
      if (novo) setPedido(novo);
    };
    window.addEventListener('storage', aoMudar);
    return () => window.removeEventListener('storage', aoMudar);
  }, []);
  const envio = useMutation({ mutationFn: () => apresentarDaCarteira(pedido, escolhida || undefined) });
  return (
    <section aria-labelledby="titulo-apresentar" className={estilos.bloco}>
      <h2 id="titulo-apresentar">Apresentar</h2>
      <label>
        Link do pedido <input value={pedido} onChange={(e) => setPedido(e.target.value)} placeholder="openid4vp://..." />
      </label>{' '}
      <label>
        Credencial{' '}
        <select value={escolhida} onChange={(e) => setEscolhida(e.target.value)}>
          <option value="">A mais recente do tipo pedido</option>
          {credenciais.map((c) => (
            <option key={c.id} value={c.id}>
              {nomeDoTipo(c.tipos)} · {c.nome ?? '—'} · {c.numeroMatricula ?? '—'}
            </option>
          ))}
        </select>
      </label>{' '}
      <button type="button" disabled={!pedido.trim() || envio.isPending} onClick={() => envio.mutate()}>
        {envio.isPending ? 'Apresentando…' : 'Apresentar'}
      </button>
      {envio.isError && <p role="alert">{mensagem(envio.error)}</p>}
      {envio.isSuccess && <p role="status">Apresentação enviada. Veja o resultado na tela do pedido.</p>}
    </section>
  );
}

function Lista({ credenciais }: { credenciais: ResumoCredencialCarteira[] }) {
  return (
    <section aria-labelledby="titulo-lista" className={estilos.bloco}>
      <h2 id="titulo-lista">Minhas credenciais</h2>
      {credenciais.length === 0 ? (
        <p>Nenhuma credencial guardada.</p>
      ) : (
        <table className={estilos.tabela}>
          <thead>
            <tr><th>Tipo</th><th>Nome</th><th>Matrícula</th><th>Recebida em</th><th></th></tr>
          </thead>
          <tbody>
            {credenciais.map((c) => (
              <tr key={c.id}>
                <td>{nomeDoTipo(c.tipos)}</td>
                <td>{c.nome ?? '—'}</td>
                <td>{c.numeroMatricula ?? '—'}</td>
                <td>{dataHora(c.recebidaEm)}</td>
                <td><Link to={`/carteira-teste/${c.id}`}>Ver</Link></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

type Ano = { anoLetivo?: unknown; serie?: unknown; escola?: unknown; frequencia?: unknown; disciplinas?: { disciplina?: unknown; nota?: unknown }[] };

function baixar(credencial: Json) {
  const s = (credencial.credentialSubject ?? {}) as Json;
  const tipo = (credencial.type as string[] | undefined)?.find((t) => t !== 'VerifiableCredential') ?? 'credencial';
  const url = URL.createObjectURL(new Blob([JSON.stringify(credencial, null, 2)], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `${String(s.cpf ?? 'sem-cpf')}-${tipo}.credencial.json`;
  a.click();
  URL.revokeObjectURL(url);
}

function Detalhe({ id }: { id: string }) {
  const consulta = useQuery({ queryKey: ['carteira', id], queryFn: () => obterCredencialCarteira(id), retry: false });
  if (consulta.isPending) return <p role="status">Carregando…</p>;
  if (consulta.error instanceof RotaInexistente) return <Desligada />;
  if (consulta.isError) return <p role="alert">{mensagem(consulta.error)}</p>;
  const c = consulta.data;
  const s = (c.credentialSubject ?? {}) as Json;
  const historico = (Array.isArray(s.historico) ? s.historico : []) as Ano[];
  const status = c.credentialStatus as Json | undefined;
  // VCDM 1.1 do oid4vc não tem validUntil: o fim da validade da Credencial Escolar está no credentialSubject (S21)
  const validade = c.validUntil ?? s.validoAte;
  const emissor = typeof c.issuer === 'string' ? c.issuer : (c.issuer as Json | undefined)?.id;
  return (
    <section aria-labelledby="titulo-detalhe">
      <h2 id="titulo-detalhe">{nomeDoTipo(c.type)}</h2>
      <button type="button" onClick={() => baixar(c)}>Baixar credencial</button>
      <h3>Aluno e matrícula</h3>
      <dl className={estilos.dados}>
        {Object.entries(s)
          .filter(([k]) => !OCULTOS.has(k))
          .sort(([a], [b]) => posicao(a) - posicao(b))
          .map(([k, v]) => (
            <div key={k}>
              <dt>{ROTULOS[k] ?? k}</dt>
              <dd>{valorBr(k, v)}</dd>
            </div>
          ))}
      </dl>
      <h3>Histórico</h3>
      {historico.length === 0 ? (
        <p>Sem histórico.</p>
      ) : (
        <table className={estilos.tabela}>
          <thead>
            <tr><th>Ano</th><th>Série</th><th>Escola</th><th>Frequência</th><th>Disciplinas e notas</th></tr>
          </thead>
          <tbody>
            {historico.map((a, i) => (
              <tr key={i}>
                <td>{String(a.anoLetivo ?? '—')}</td>
                <td>{String(a.serie ?? '—')}</td>
                <td>{String(a.escola ?? '—')}</td>
                <td>{a.frequencia === undefined ? '—' : `${String(a.frequencia)}%`}</td>
                <td>{(a.disciplinas ?? []).map((d) => `${String(d.disciplina)}: ${String(d.nota)}`).join(' · ') || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <h3>Emissão</h3>
      <dl className={estilos.dados}>
        <div><dt>Emissor</dt><dd>{String(emissor ?? '—')}</dd></div>
        <div><dt>Emitida em</dt><dd>{dataHora(c.validFrom ?? c.issuanceDate)}</dd></div>
        <div><dt>Válida até</dt><dd>{validade ? valorBr('validoAte', validade) : 'Sem validade'}</dd></div>
        <div><dt>Posição na lista de revogação</dt><dd>{String(status?.revocationListIndex ?? status?.statusListIndex ?? '—')}</dd></div>
      </dl>
      <details>
        <summary>JSON completo</summary>
        <pre className={estilos.json}>{JSON.stringify(c, null, 2)}</pre>
      </details>
    </section>
  );
}

export function PaginaCarteira() {
  const { id } = useParams();
  const lista = useQuery({ queryKey: ['carteira'], queryFn: listarCarteira, retry: false, enabled: !id });
  return (
    <main className={estilos.pagina}>
      <p>{id ? <Link to="/carteira-teste">← Carteira de teste</Link> : <Link to="/">← Portal</Link>}</p>
      <h1>Carteira de teste</h1>
      {id ? (
        <Detalhe id={id} />
      ) : lista.isPending ? (
        <p role="status">Carregando…</p>
      ) : lista.error instanceof RotaInexistente ? (
        <Desligada />
      ) : lista.isError ? (
        <p role="alert">{mensagem(lista.error)}</p>
      ) : (
        <>
          <p>Faz o papel da carteira do aluno sem celular. Só para o ambiente local.</p>
          <Receber />
          <Apresentar credenciais={lista.data.itens} />
          <Lista credenciais={lista.data.itens} />
        </>
      )}
    </main>
  );
}
