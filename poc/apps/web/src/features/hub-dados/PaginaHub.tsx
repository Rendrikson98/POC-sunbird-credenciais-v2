import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AbaCatalogo } from './AbaCatalogo';
import { AbaPlanilhas } from './AbaPlanilhas';
import estilos from './PaginaHub.module.css';

const abas = [
  { id: 'planilhas', nome: 'Planilhas' },
  { id: 'catalogo', nome: 'Catálogo' },
] as const;

export function PaginaHub() {
  const [aba, setAba] = useState<(typeof abas)[number]['id']>('planilhas');
  return (
    <main className={estilos.pagina}>
      <Link to="/">← Voltar ao portal</Link>
      <h1>Hub de dados</h1>
      <div role="tablist" aria-label="Seções do Hub" className={estilos.abas}>
        {abas.map((a) => (
          <button
            key={a.id}
            role="tab"
            id={`aba-${a.id}`}
            aria-selected={aba === a.id}
            aria-controls={`painel-${a.id}`}
            className={estilos.aba}
            onClick={() => setAba(a.id)}
          >
            {a.nome}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`painel-${aba}`} aria-labelledby={`aba-${aba}`}>
        {aba === 'planilhas' ? <AbaPlanilhas /> : <AbaCatalogo />}
      </div>
    </main>
  );
}
