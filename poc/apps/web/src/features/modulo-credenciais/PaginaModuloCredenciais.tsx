import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AbaAlunos } from './AbaAlunos';
import { AbaEmissoes } from './AbaEmissoes';
import estilos from './ModuloCredenciais.module.css';

const abas = [{ id: 'alunos', nome: 'Alunos' }, { id: 'emissoes', nome: 'Emissões' }] as const;

export function PaginaModuloCredenciais() {
  const [aba, setAba] = useState<(typeof abas)[number]['id']>('alunos');
  return (
    <main className={estilos.pagina}>
      <Link to="/">← Voltar ao portal</Link>
      <h1>Módulo de credenciais</h1>
      <div role="tablist" aria-label="Seções do módulo" className={estilos.abas}>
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
        {aba === 'alunos' ? <AbaAlunos /> : <AbaEmissoes />}
      </div>
    </main>
  );
}
