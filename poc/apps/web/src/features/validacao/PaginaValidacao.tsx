import { useMutation, useQuery } from '@tanstack/react-query';
import type { ResultadoValidacao } from '@poc/contratos';
import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { validarArquivo, validarPorId } from '../../api/cliente';
// mesma conversão de modulo-credenciais/formatar; feature não importa feature
const dataBr = (iso: string) => iso.slice(0, 10).split('-').reverse().join('/');
// Instantes (emissão, revogação) no dia local; datas puras (conclusão) como vieram.
const diaBr = (iso: string) => new Date(iso).toLocaleDateString('pt-BR');
import estilos from './PaginaValidacao.module.css';

const INDETERMINADO = 'Não foi possível confirmar a situação do certificado.';

function Selo({ resultado }: { resultado: ResultadoValidacao }) {
  const { situacao, dados } = resultado;
  const [texto, classe] = {
    valido: ['Certificado válido', estilos.valido],
    revogado: [`Certificado revogado${resultado.revogadaEm ? ` em ${diaBr(resultado.revogadaEm)}` : ''}`, estilos.revogado],
    nao_encontrado: ['Certificado não encontrado', estilos.alerta],
    nao_reconhecido: ['Certificado não reconhecido', estilos.alerta],
    indeterminado: [INDETERMINADO, estilos.alerta],
  }[situacao];
  return (
    <section aria-label="Resultado da validação">
      <p role="status" className={`${estilos.selo} ${classe}`}>{texto}</p>
      {resultado.emissor && <p>Emissor: {resultado.emissor}{resultado.emitidoEm && <> · emitido em {diaBr(resultado.emitidoEm)}</>}</p>}
      {dados && (
        <dl>
          <dt>Nome</dt><dd>{dados.nomeCompleto}</dd>
          <dt>CPF</dt><dd>{dados.cpf}</dd>
          <dt>Escola</dt><dd>{dados.escola} ({dados.municipio}/{dados.estado})</dd>
          <dt>Série concluída</dt><dd>{dados.serie} · {dados.etapa}</dd>
          <dt>Ano letivo</dt><dd>{dados.anoLetivo}</dd>
          <dt>Data de conclusão</dt><dd>{dataBr(dados.dataConclusao)}</dd>
        </dl>
      )}
    </section>
  );
}

const indeterminado: ResultadoValidacao = { situacao: 'indeterminado' };

function PorId({ id }: { id: string }) {
  const consulta = useQuery({ queryKey: ['validacao', id], queryFn: () => validarPorId(id), retry: false });
  if (consulta.isPending) return <p>Validando…</p>;
  return <Selo resultado={consulta.data ?? indeterminado} />;
}

function PorArquivo() {
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [naoCredencial, setNaoCredencial] = useState(false);
  const envio = useMutation({
    mutationFn: async (f: File) => {
      let credencial: unknown;
      try {
        credencial = JSON.parse(await f.text());
      } catch {
        credencial = null;
      }
      if (typeof credencial !== 'object' || credencial === null || Array.isArray(credencial)) return null;
      return validarArquivo(credencial as Record<string, unknown>).catch(() => indeterminado);
    },
    onMutate: () => setNaoCredencial(false),
    onSuccess: (r) => setNaoCredencial(r === null),
  });
  return (
    <>
      <label>
        Arquivo da credencial (.json){' '}
        <input type="file" accept=".json,application/json" onChange={(e) => setArquivo(e.target.files?.[0] ?? null)} />
      </label>{' '}
      <button disabled={!arquivo || envio.isPending} onClick={() => arquivo && envio.mutate(arquivo)}>Validar</button>
      {naoCredencial && <p role="alert">O arquivo não é uma credencial.</p>}
      {envio.data && <Selo resultado={envio.data} />}
    </>
  );
}

export function PaginaValidacao() {
  const { id } = useParams();
  return (
    <main className={estilos.pagina}>
      <h1>Validação de certificado</h1>
      {id ? <PorId id={id} /> : <PorArquivo />}
    </main>
  );
}
