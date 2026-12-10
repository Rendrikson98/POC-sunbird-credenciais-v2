import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { resgatarOferta } from '../carteira-teste/carteira-teste.js';
import type { DadosCertificadoConclusao } from '../../dominio/certificado-conclusao.js';
import type { DadosCredencialEscolar } from '../../dominio/credencial-escolar.js';
import { EmissorSunbird } from './emissor-sunbird.js';

const urls = {
  schema: process.env.SCHEMA_URL ?? 'http://localhost:3533',
  credential: process.env.CREDENTIAL_URL ?? 'http://localhost:3100',
  oid4vc: process.env.OID4VC_URL ?? 'http://localhost:3500',
};

describe.skipIf(process.env.POC_TESTE_INTEGRACAO !== '1')('EmissorSunbird (integração)', () => {
  it('oferta, resgate pela carteira de teste e recebimento por tag', async () => {
    const dados: DadosCredencialEscolar = {
      idEmissao: randomUUID(),
      numeroMatricula: `T-${Date.now()}`,
      nomeCompleto: 'José "Zé" D\'Ávila',
      cpf: '52998224725',
      dataNascimento: '2012-03-04',
      escola: 'Escola Municipal Teste',
      municipio: 'Maceió',
      estado: 'AL',
      etapa: 'Ensino Fundamental',
      serie: '6º ano',
      turma: '6A',
      turno: 'Manhã',
      anoLetivo: 2026,
      situacaoMatricula: 'ATIVA',
      validoAte: '2026-12-31T23:59:59Z',
      historicoConsolidadoEm: '2026-12-02T10:00:00Z',
      historico: [
        { anoLetivo: 2025, etapa: 'Ensino Fundamental', serie: '5º ano', escola: 'Escola Municipal Teste', frequencia: 91.5, disciplinas: [{ disciplina: 'Matemática', nota: 8.5 }] },
        { anoLetivo: 2026, etapa: 'Ensino Fundamental', serie: '6º ano', escola: 'Escola Municipal Teste', disciplinas: [{ disciplina: 'Português', nota: 7 }] },
      ],
    };
    const emissor = new EmissorSunbird(urls);
    const { ofertaUri } = await emissor.criarOferta('escolar', dados);
    expect(ofertaUri).toMatch(/^openid-credential-offer:\/\//);
    expect(await emissor.buscarRecebimento('escolar', dados.idEmissao)).toBeNull();

    const c = await resgatarOferta(ofertaUri);
    expect(c.type).toContain('CredencialEscolar');
    const sujeito = c.credentialSubject as { nomeCompleto: string; anoLetivo: number; historico: unknown[]; validoAte: string };
    expect(sujeito.nomeCompleto).toBe(dados.nomeCompleto);
    expect(sujeito.validoAte).toBe(dados.validoAte);
    expect(sujeito.historico).toHaveLength(2);
    expect(c.credentialStatus).toBeTruthy();

    const r = await emissor.buscarRecebimento('escolar', dados.idEmissao);
    expect(r?.credentialId).toBe(c.id);
    expect(r?.statusListIndex).toEqual(expect.any(Number));
    expect(r?.statusListUrl).toBe((c.credentialStatus as { revocationListCredential: string }).revocationListCredential);
  }, 60_000);

  it('certificado: oferta, resgate com nota decimal, sem situação nem validade', async () => {
    const dados: DadosCertificadoConclusao = {
      idEmissao: randomUUID(),
      numeroMatricula: `T-${Date.now()}`,
      nomeCompleto: 'José Zé Dávila',
      cpf: '52998224725',
      dataNascimento: '2010-03-04',
      escola: 'Escola Municipal Teste',
      municipio: 'Maceió',
      estado: 'AL',
      etapa: 'Ensino Fundamental',
      serie: '9º ano',
      turma: '9A',
      turno: 'Manhã',
      anoLetivo: 2025,
      dataConclusao: '2025-12-12',
      historico: [
        { anoLetivo: 2025, etapa: 'Ensino Fundamental', serie: '9º ano', escola: 'Escola Municipal Teste', frequencia: 91.5, disciplinas: [{ disciplina: 'Matemática', nota: 8.5 }] },
      ],
    };
    const emissor = new EmissorSunbird(urls);
    const { ofertaUri } = await emissor.criarOferta('certificado', dados);
    expect(await emissor.buscarRecebimento('certificado', dados.idEmissao)).toBeNull();

    const c = await resgatarOferta(ofertaUri);
    expect(c.type).toContain('CertificadoConclusao');
    const sujeito = c.credentialSubject as Record<string, unknown>;
    expect(sujeito.dataConclusao).toBe('2025-12-12');
    expect(sujeito).not.toHaveProperty('validoAte');
    expect(sujeito).not.toHaveProperty('situacaoMatricula');
    expect((sujeito.historico as { disciplinas: { nota: number }[] }[])[0]!.disciplinas[0]!.nota).toBe(8.5);
    expect(c.credentialStatus).toBeTruthy();
    expect((await emissor.buscarRecebimento('certificado', dados.idEmissao))?.credentialId).toBe(c.id);
  }, 60_000);
});
