import { SaudeResposta } from '@poc/contratos';
import { describe, expect, it } from 'vitest';
import type { ConsultaAlunos } from '../../portas/consulta-alunos.js';
import type { RepositorioMatriculas } from '../../portas/repositorio-matriculas.js';
import { criarServidor } from './servidor.js';

const repositorioMatriculas = {} as RepositorioMatriculas; // /saude não toca o repositório
const consultaAlunos = {} as ConsultaAlunos;

describe('GET /saude', () => {
  it('200 e ok com sondas disponíveis', async () => {
    const app = criarServidor({
      sondas: [{ nome: 'banco', verificar: async () => {} }],
      repositorioMatriculas,
      consultaAlunos,
    });
    const res = await app.inject({ method: 'GET', url: '/saude' });
    expect(res.statusCode).toBe(200);
    expect(SaudeResposta.parse(res.json()).estado).toBe('ok');
  });

  it('200 e degradado quando a sonda falha', async () => {
    const app = criarServidor({
      sondas: [
        {
          nome: 'banco',
          verificar: async () => {
            throw new Error('ECONNREFUSED conexão recusada');
          },
        },
      ],
      repositorioMatriculas,
      consultaAlunos,
    });
    const res = await app.inject({ method: 'GET', url: '/saude' });
    expect(res.statusCode).toBe(200);
    const corpo = SaudeResposta.parse(res.json());
    expect(corpo.estado).toBe('degradado');
    expect(corpo.servicos[0]).toMatchObject({ nome: 'banco', disponivel: false });
  });
});
