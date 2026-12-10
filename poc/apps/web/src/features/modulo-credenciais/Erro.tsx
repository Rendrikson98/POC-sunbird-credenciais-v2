import { ApiForaDoAr, ErroDaApi } from '../../api/cliente';
import estilos from './ModuloCredenciais.module.css';

export function Erro({ erro }: { erro: unknown }) {
  if (erro instanceof ApiForaDoAr) return <p role="alert" className={estilos.erro}>api fora do ar</p>;
  if (erro instanceof ErroDaApi) return <p role="alert" className={estilos.erro}>{erro.message}</p>;
  return <p role="alert" className={estilos.erro}>resposta inesperada da api</p>;
}
