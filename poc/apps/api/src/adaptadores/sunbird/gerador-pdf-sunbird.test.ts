import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { EmissorIndisponivel } from '../../portas/emissor-credenciais.js';
import { GeradorPdfSunbird } from './gerador-pdf-sunbird.js';

const MODELO = readFileSync(new URL('./modelos/certificado-conclusao.hbs.html', import.meta.url), 'utf8');
const urls = { schema: 'http://s:3533', credential: 'http://c:3100', urlValidacao: 'http://localhost:5174/validar' };
const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status });
const pdf = () => new Response(Buffer.from('%PDF-1.4 falso'), { status: 200 });

function fake(templates: unknown[], extra?: (url: string, init: RequestInit) => Response | undefined) {
  const chamadas: { url: string; method: string; headers: Record<string, string>; corpo?: Record<string, unknown> }[] = [];
  const buscar = (async (url: string, init: RequestInit) => {
    chamadas.push({ url, method: init.method!, headers: init.headers as Record<string, string>, corpo: init.body ? JSON.parse(init.body as string) : undefined });
    const e = extra?.(url, init);
    if (e) return e;
    if (url.startsWith('http://s:3533/template?')) return json(templates);
    if (url === 'http://s:3533/template') return json({ template: { templateId: 'tpl-novo' }, warnings: [] });
    if (url.startsWith('http://s:3533/template/')) return json({ templateId: 'tpl-1' });
    return pdf();
  }) as unknown as typeof fetch;
  return { chamadas, g: new GeradorPdfSunbird(urls, async () => 'schema-1', buscar) };
}

describe('GeradorPdfSunbird', () => {
  it('cria o template quando o schema não tem e gera o PDF com o endereço de validação', async () => {
    const { g, chamadas } = fake([]);
    const bytes = await g.gerarCertificado('did:rcw:1');
    expect(Buffer.from(bytes).toString()).toContain('%PDF');
    expect(chamadas.map((c) => `${c.method} ${c.url}`)).toEqual([
      'GET http://s:3533/template?schemaId=schema-1',
      'POST http://s:3533/template',
      'GET http://c:3100/credentials/did%3Arcw%3A1',
    ]);
    expect(chamadas[1]!.corpo).toMatchObject({ schemaId: 'schema-1', type: 'Handlebar', template: MODELO });
    expect(chamadas[2]!.headers).toMatchObject({ accept: 'application/pdf', templateid: 'tpl-novo', validationurl: 'http://localhost:5174/validar/{id}' });
  });

  it('reaproveita o template igual e só o garante uma vez por processo', async () => {
    const { g, chamadas } = fake([{ templateId: 'tpl-1', template: MODELO }]);
    await g.gerarCertificado('a');
    await g.gerarCertificado('b');
    expect(chamadas.filter((c) => c.method !== 'GET' || c.url.includes('/template'))).toHaveLength(1);
    expect(chamadas.at(-1)!.headers['templateid']).toBe('tpl-1');
  });

  it('atualiza com PUT quando o texto do modelo mudou', async () => {
    const { g, chamadas } = fake([{ templateId: 'tpl-1', template: '<html>antigo</html>' }]);
    await g.gerarCertificado('a');
    const put = chamadas.find((c) => c.method === 'PUT')!;
    expect(put.url).toBe('http://s:3533/template/tpl-1');
    expect(put.corpo).toMatchObject({ template: MODELO });
    expect(chamadas.at(-1)!.headers['templateid']).toBe('tpl-1');
  });

  it('falha de rede, HTTP de falha e resposta que não é PDF viram EmissorIndisponivel', async () => {
    for (const extra of [
      () => {
        throw new Error('ECONNREFUSED');
      },
      (url: string) => (url.includes('/credentials/') ? json({}, 500) : undefined),
      (url: string) => (url.includes('/credentials/') ? json({ erro: 'x' }) : undefined),
    ]) {
      const { g } = fake([{ templateId: 'tpl-1', template: MODELO }], extra);
      await expect(g.gerarCertificado('a')).rejects.toBeInstanceOf(EmissorIndisponivel);
    }
  });

  it('falha ao garantir o template não fica guardada: a próxima chamada tenta de novo', async () => {
    let falhar = true;
    const { g } = fake([{ templateId: 'tpl-1', template: MODELO }], (url) => (falhar && url.includes('/template?') ? json({}, 500) : undefined));
    await expect(g.gerarCertificado('a')).rejects.toBeInstanceOf(EmissorIndisponivel);
    falhar = false;
    expect((await g.gerarCertificado('a')).length).toBeGreaterThan(0);
  });
});
