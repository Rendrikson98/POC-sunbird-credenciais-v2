import { CarteiraTesteArquivos } from './adaptadores/carteira-teste/carteira-teste.js';
import { emitirCredencial } from './aplicacao/emitir-credencial.js';
import { reemitirDaMatricula } from './aplicacao/reemitir-credencial.js';
import { ProcessadorLotes, recuperarInterrompidos } from './aplicacao/lotes-emissao.js';
import { varrerRecebimentos } from './aplicacao/varrer-recebimentos.js';
import { criarServidor } from './adaptadores/http/servidor.js';
import { criarBanco } from './adaptadores/postgres/conexao.js';
import { GeradorPdfSunbird } from './adaptadores/sunbird/gerador-pdf-sunbird.js';
import { EmissorSunbird } from './adaptadores/sunbird/emissor-sunbird.js';
import { SondaHealth } from './adaptadores/sunbird/sonda-health.js';
import { DID_EMISSOR, SondaIdentity } from './adaptadores/sunbird/sonda-identity.js';
import { VerificadorCredenciaisSunbird } from './adaptadores/sunbird/verificador-credenciais-sunbird.js';
import { VerificadorSunbird } from './adaptadores/sunbird/verificador-sunbird.js';
import { ConsultaAlunosPostgres } from './adaptadores/postgres/consulta-alunos.js';
import { RepositorioCredenciaisPostgres } from './adaptadores/postgres/repositorio-credenciais.js';
import { RepositorioLotesEmissaoPostgres } from './adaptadores/postgres/repositorio-lotes-emissao.js';
import { RepositorioMatriculasPostgres } from './adaptadores/postgres/repositorio-matriculas.js';
import { SondaPostgres } from './adaptadores/postgres/sonda-postgres.js';
import { lerConfig } from './config.js';

let config;
try {
  config = lerConfig();
} catch (erro) {
  console.error(erro instanceof Error ? erro.message : erro);
  process.exit(1);
}

const bd = criarBanco(config.DATABASE_URL);
const repoCredenciais = new RepositorioCredenciaisPostgres(bd);
const repoLotes = new RepositorioLotesEmissaoPostgres(bd);
const consultaAlunos = new ConsultaAlunosPostgres(bd);
const emissor = new EmissorSunbird({ schema: config.SCHEMA_URL, credential: config.CREDENTIAL_URL, oid4vc: config.OID4VC_URL });
const agora = () => new Date();
const depsEmissao = { repo: repoCredenciais, consulta: consultaAlunos, emissor, agora };
const processador = new ProcessadorLotes(
  repoLotes,
  (tipo, numero, origem) =>
    origem === 'reemissao' ? reemitirDaMatricula(depsEmissao)(numero) : emitirCredencial(depsEmissao)(tipo, numero),
  agora,
);
const carteiraTeste = config.CARTEIRA_TESTE ? new CarteiraTesteArquivos() : undefined;
const app = criarServidor({
  sondas: [
    new SondaPostgres(bd),
    new SondaIdentity(config.IDENTITY_URL),
    new SondaHealth('credential-schema', config.SCHEMA_URL),
    new SondaHealth('credential', config.CREDENTIAL_URL),
    new SondaHealth('oid4vc', config.OID4VC_URL),
  ],
  repositorioMatriculas: new RepositorioMatriculasPostgres(bd),
  consultaAlunos,
  credenciais: { repo: repoCredenciais, emissor, agora },
  lotes: { repo: repoLotes, credenciais: repoCredenciais, processador, agora },
  certificados: {
    gerador: new GeradorPdfSunbird(
      { schema: config.SCHEMA_URL, credential: config.CREDENTIAL_URL, urlValidacao: config.URL_VALIDACAO },
      () => emissor.garantirEsquema('certificado'),
    ),
    verificador: new VerificadorCredenciaisSunbird({ credential: config.CREDENTIAL_URL }),
    emissorConfiavel: DID_EMISSOR,
  },
  apresentacoes: { verificador: new VerificadorSunbird({ oid4vc: config.OID4VC_URL, credential: config.CREDENTIAL_URL, emissor: DID_EMISSOR }), emissorConfiavel: DID_EMISSOR, agora },
  carteiraTeste,
});

await recuperarInterrompidos({ repo: repoLotes });
void processador.despertar();

// setTimeout encadeado: a próxima rodada só começa depois do fim da anterior
const varrer = async () => {
  try {
    await varrerRecebimentos({ repo: repoCredenciais, emissor, agora });
  } catch (erro) {
    console.error('Falha na varredura do recebimento.', erro);
  }
  setTimeout(varrer, config.VARREDURA_RECEBIMENTO_MS);
};
if (config.VARREDURA_RECEBIMENTO_MS > 0) setTimeout(varrer, config.VARREDURA_RECEBIMENTO_MS);

await app.listen({ port: config.API_PORTA, host: '127.0.0.1' });
