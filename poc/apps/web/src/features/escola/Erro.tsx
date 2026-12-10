import { ApiForaDoAr, ErroDaApi } from '../../api/cliente';
import estilos from './Escola.module.css';

export function Erro({ erro }: { erro: unknown }) {
  const texto = erro instanceof ApiForaDoAr ? 'api fora do ar' : erro instanceof ErroDaApi ? erro.message : 'resposta inesperada da api';
  return <p role="alert" className={estilos.erro}>{texto}</p>;
}
