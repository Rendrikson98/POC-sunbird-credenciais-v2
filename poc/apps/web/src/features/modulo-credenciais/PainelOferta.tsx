import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { obterEmissao } from '../../api/cliente';
import { Qr } from '../../componentes/Qr';
import { Erro } from './Erro';
import { dataHoraBr } from './formatar';
import estilos from './ModuloCredenciais.module.css';

export function PainelOferta({ id, cpf, aoFechar }: { id: string; cpf: string; aoFechar: () => void }) {
  const cliente = useQueryClient();
  const [copiado, setCopiado] = useState(false);
  const { data, error } = useQuery({
    queryKey: ['emissao', id],
    queryFn: () => obterEmissao(id),
    retry: false,
    refetchInterval: (q) => (q.state.data?.situacao === 'ofertada' ? 5000 : false),
  });
  const situacao = data?.situacao;
  useEffect(() => {
    if (situacao && situacao !== 'ofertada') void cliente.invalidateQueries({ queryKey: ['credenciais', cpf] });
  }, [situacao, cliente, cpf]);

  const copiar = async () => {
    if (!data?.ofertaUri) return;
    await navigator.clipboard.writeText(data.ofertaUri);
    setCopiado(true);
  };

  return (
    <section className={estilos.matricula} aria-label="Oferta da credencial">
      <h3>Oferta {data?.tipo === 'certificado' ? 'do Certificado de Conclusão' : 'da Credencial Escolar'}</h3>
      {error && <Erro erro={error} />}
      {data?.situacao === 'ofertada' && data.ofertaUri && (
        <>
          <Qr texto={data.ofertaUri} />
          <p>
            <input readOnly aria-label="Link da oferta" value={data.ofertaUri} size={50} />{' '}
            <button onClick={() => void copiar()}>{copiado ? 'Link copiado' : 'Copiar link'}</button>
          </p>
          <p>Válida até {dataHoraBr(data.expiraEm)}</p>
        </>
      )}
      {data?.situacao === 'recebida' && data.recebidaEm && <p>Recebida pela carteira em {dataHoraBr(data.recebidaEm)}</p>}
      {data?.situacao === 'expirada' && <p>Oferta expirada</p>}
      <button onClick={aoFechar}>Fechar</button>
    </section>
  );
}
