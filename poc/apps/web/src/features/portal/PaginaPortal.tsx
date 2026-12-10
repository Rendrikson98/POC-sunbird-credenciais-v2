import { Link } from 'react-router-dom';
import { IndicadorSaude } from '../../componentes/IndicadorSaude';
import { areas } from './areas';
import estilos from './PaginaPortal.module.css';

export function PaginaPortal() {
  return (
    <main className={estilos.pagina}>
      <h1>POC Sunbird RC · Gestão escolar</h1>
      <section aria-labelledby="titulo-roteiro">
        <h2 id="titulo-roteiro">Roteiro da demonstração</h2>
        <ol className={estilos.roteiro}>
          {areas.map((area) => (
            <li key={area.id} className={estilos.area} aria-disabled={!area.disponivel || undefined}>
              {area.disponivel ? (
                <Link to={area.rota}>{area.nome}</Link>
              ) : (
                <>
                  <span className={estilos.nome}>{area.nome}</span>
                  <span className={estilos.embreve}>em breve</span>
                </>
              )}
              <p className={estilos.descricao}>{area.descricao}</p>
            </li>
          ))}
        </ol>
      </section>
      <IndicadorSaude />
    </main>
  );
}
