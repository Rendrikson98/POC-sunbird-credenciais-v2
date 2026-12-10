# POC Sunbird RC: gestão escolar

Monorepo da POC que reproduz o cenário de gestão escolar sobre o Sunbird RC (branch `poc-local`). A visão geral e as decisões estão em [../arquitetura-poc-sunbird.md](../arquitetura-poc-sunbird.md); a ordem de entrega e o andamento estão em [../openspec/atividades.md](../openspec/atividades.md).

O código próprio fica em `apps/api` (Node/TypeScript) e `apps/web` (React/Vite). O Sunbird RC não é alterado, só configurado em `infra/`.

## Pré-requisitos

- Node 22 (versão em `.nvmrc`; `engines` exige `>=22`)
- Docker, para a stack de `infra/` (Postgres do domínio, banco do Sunbird, Vault, serviços Sunbird e gateway)
- O clone `sunbird-rc-core` na pasta ao lado de `poc-sunbird-v2`, na branch `poc-local`, no commit `4639085f`, com a árvore limpa. O build das imagens lê dele.
- No Windows, o Git Bash, para rodar os scripts `.sh` de `infra/`

Portas usadas, todas em `127.0.0.1`:

| Porta | Serviço |
|---|---|
| 4100 | api |
| 5174 | tela |
| 5437 | Postgres do domínio (`postgres-sunbird`) |
| 5438 | Postgres do Sunbird (`poc-sunbird-db`) |
| 8210 | Vault (`poc-sunbird-vault`) |
| 3532 | Sunbird identity |
| 3533 | Sunbird credential-schema |
| 3100 | Sunbird credential |
| 3500 | Sunbird oid4vc-service |
| 8444 | gateway HTTPS de `emissor.sunbird.test` (`https://emissor.sunbird.test:8444`) |

## Como subir

Na pasta `poc/`, nesta ordem:

```bash
npm install
cp .env.exemplo .env
bash infra/gerar-certificado.sh
bash infra/construir-imagens.sh
docker compose -f infra/docker-compose.yml up -d
npm run migrar -w @poc/api
npm run dev -w @poc/api     # terminal 1
npm run dev -w @poc/web     # terminal 2
```

No PowerShell, o `cp` vira `Copy-Item .env.exemplo .env`, e os scripts `.sh` rodam pelo Git Bash:

```powershell
& "C:\Program Files\Git\bin\bash.exe" infra/gerar-certificado.sh
& "C:\Program Files\Git\bin\bash.exe" infra/construir-imagens.sh
```

- `gerar-certificado.sh` cria `infra/certs/` (`cert.pem` e `key.pem`, ignorados pelo git), com o certificado de teste de `emissor.sunbird.test`. Se os arquivos já existem, não faz nada. Usa a imagem `alpine/openssl` pelo Docker, então não precisa de `openssl` no host. Rode antes do compose, porque o gateway monta esses arquivos.
- `construir-imagens.sh` confere que `../sunbird-rc-core` está no commit `4639085f` e com a árvore limpa. Se não estiver, para com a mensagem e não constrói. Depois constrói as quatro imagens (`poc-sunbird/identity`, `credential-schema`, `credential` e `oid4vc-service`, tag `4639085f`).
- **A primeira build é demorada** (vários minutos): o credentials-service baixa o wkhtmltopdf e o oid4vc-service instala as dependências sem lockfile. As seguintes usam o cache do Docker.
- `docker compose -f infra/docker-compose.yml up -d` sobe tudo. Na primeira vez, o `vault-init` inicializa o Vault e cria o DID do emissor pelo `sunbird-init`. Os serviços Sunbird levam alguns minutos até ficarem `healthy`. Acompanhe com `docker compose -f infra/docker-compose.yml ps`.
- `npm run migrar` aplica as migrações do banco da POC (`gestao_escolar`), então o Postgres do domínio precisa estar no ar.
- `VARREDURA_RECEBIMENTO_MS` (padrão 30000; 0 desliga), no `.env.exemplo`: de quanto em quanto tempo a api consulta o credentials-service para as ofertas pendentes e atualiza as que foram recebidas ou expiraram. Cada rodada começa depois da anterior terminar (ADR 0007).
- Depois de mudar `infra/docker-compose.yml`, recrie só os serviços afetados, sem `down -v`: `docker compose -f infra/docker-compose.yml up -d --force-recreate oid4vc-service identity credential`. Depois de recriar serviços do Sunbird, reinicie o gateway com `docker compose -f infra/docker-compose.yml restart gateway`, porque o nginx guarda o IP antigo e responde 502 até lá. Recriar o `oid4vc-service` perde as ofertas ainda não resgatadas (ficam em memória): emita a credencial de novo.
- Depois de reiniciar o computador, o Docker religa os serviços, mas o Vault volta selado e o `vault-init` não roda sozinho: rode `docker compose -f infra/docker-compose.yml up -d` (destrava o Vault e sobe o resto na ordem) e depois `docker compose -f infra/docker-compose.yml restart gateway`.

Depois abra http://localhost:5174.

## Hub de dados

Com a api e a tela no ar, abra http://localhost:5174/hub-dados (ou entre pelo portal, pela área Hub).

- **Aba Planilhas:** escolha o **Tipo da planilha** (Matrícula, Frequência, Notas ou Concluintes). A tela mostra as colunas esperadas do tipo escolhido.
- **Reenviar não duplica:** enviando o mesmo arquivo de novo, as 550 linhas aparecem como **atualizadas**, e o número de alunos e matrículas não muda.
- **Zerar dados:** apaga alunos, matrículas, frequências, notas, conclusões, envios, o registro local das credenciais emitidas e os lotes de emissão, e mantém o catálogo e as chaves de emissão automática. Pede confirmação e é recusado enquanto houver lote de emissão na fila ou em andamento. Zerar não apaga os dados do Sunbird RC nem a carteira: as credenciais já emitidas continuam lá.
- **Aba Catálogo:** lista UFs, municípios, escolas e turmas. Dá para filtrar por UF (por exemplo, PE).

### Roteiro das seis planilhas

Num banco zerado, envie os arquivos de `poc/exemplos/` nesta ordem, escolhendo o tipo de cada um. Nenhuma linha é rejeitada.

| Arquivo | Tipo | Aceitas | Novos | Atualizados |
|---|---|---|---|---|
| `01-matriculas.csv` | Matrícula | 550 | 550 | 0 |
| `02-frequencia.csv` | Frequência | 534 | 534 | 0 |
| `03-notas-parcial.csv` | Notas | 1225 | 1225 | 0 |
| `04-concluintes-2025.csv` | Concluintes | 19 | 19 | 0 |
| `05-notas-atualizacao.csv` | Notas | 190 | 142 | 48 |
| `06-concluintes-2026.csv` | Concluintes | 124 | 124 | 0 |

Ao final, ficam **143 matrículas concluídas** (19 de 2025 e 124 de 2026).

### Regras de envio

- Frequência, notas e concluintes exigem a matrícula enviada antes (mesmo CPF, escola e turma).
- O percentual de frequência precisa bater com (aulas − faltas) / aulas, com tolerância de 0,1.
- A nota vai de 0 a 10, e a disciplina precisa existir na etapa da turma.
- Nota reenviada substitui a anterior.
- Matrícula transferida ou cancelada não pode ser concluída.
- Reenviar a planilha de matrícula não desfaz conclusões.

API correspondente (a tela só consome estas rotas):

| Método e rota | Uso |
|---|---|
| `GET /catalogo` | UFs, municípios, escolas e turmas |
| `POST /planilhas` | envia uma planilha; corpo JSON `{ tipo, arquivo, conteudo }`, em que `tipo` aceita `matricula`, `frequencia`, `notas` ou `concluintes` |
| `GET /planilhas` | histórico de envios, do mais recente para o mais antigo |
| `POST /dados/zerar` | zera alunos, matrículas, frequências, notas, conclusões, envios, credenciais registradas e lotes de emissão, sem mexer no catálogo, nas chaves de emissão nem no Sunbird RC; sem corpo; o resumo traz `lotesEmissao`; 409 com "Há um lote de emissão em andamento." enquanto houver lote na fila ou em andamento |
| `GET /alunos` | lista paginada de alunos, em ordem de nome; parâmetros `pagina` (a partir de 1), `tamanho` (padrão 50, máximo 100), `busca` (nome sem acento ou CPF), `escola` e `situacao` (escola e situação valem para a matrícula mais recente); cada item traz `credencialEscolar`, com a situação registrada da Credencial Escolar da matrícula atual, e `credencialEscolarDesatualizada`, que diz se ela está desatualizada |
| `GET /alunos/:cpf` | detalhe do aluno, com todas as matrículas (da mais recente para a mais antiga), frequência, notas e conclusão; 400 com "CPF inválido." e 404 com "Aluno não encontrado." |
| `POST /credenciais` | emite a Credencial Escolar de uma matrícula; corpo JSON `{ "tipo": "escolar", "matricula": "<número>" }`; 201 com a emissão e a oferta (`openid-credential-offer://…`), 404 se a matrícula não existe, 409 se ela não está ativa ou já tem credencial vigente, 502 se o Sunbird RC falhar |
| `GET /credenciais/:id` | uma emissão, com a situação atualizada pelas tags no credentials-service, `revogadaEm` e `motivoRevogacao`; 404 com "Emissão não encontrada." |
| `GET /alunos/:cpf/credenciais` | as emissões do aluno, com `revogadaEm` e `motivoRevogacao`; 400 com "CPF inválido." e 404 com "Aluno não encontrado." |
| `POST /credenciais/:id/revogacao` | revoga uma Credencial Escolar recebida (`DELETE /credentials/<id>` no credentials-service); corpo JSON `{ "motivo": "..." }`, com até 200 caracteres; 200 com a emissão revogada, 400 se o motivo estiver vazio ou longo, 404 se a emissão não existe, 409 se ela não foi recebida ou já foi revogada, 502 se o emissor estiver indisponível (nada é gravado, e pode repetir) |
| `POST /credenciais/:id/reemissao` | reemite uma Credencial Escolar desatualizada de matrícula ativa: revoga a recebida ou substitui a oferta não resgatada, e cria nova emissão; 201 com a nova emissão, 404 com "Emissão não encontrada.", 409 com a mensagem da regra, 502 com "Emissor indisponível." |
| `GET /emissoes/elegiveis?tipo=escolar` | quantas matrículas o próximo lote incluiria; 200 com `{ tipo, total }` |
| `GET /emissoes/desatualizadas?tipo=escolar` | quantas matrículas ativas têm Credencial Escolar desatualizada; 200 com `{ total }` |
| `POST /lotes-emissao` | cria um lote com as matrículas elegíveis e o põe na fila; corpo JSON `{ "tipo": "escolar" }`; com `"reemissao": true`, o lote tem origem "Atualização" e leva as matrículas com credencial desatualizada; 202 com o lote, 409 com "Nenhuma matrícula elegível." (ou "Nenhuma credencial desatualizada." na reemissão) |
| `GET /lotes-emissao` | os 20 lotes mais recentes, com origem, situação e contagens |
| `GET /lotes-emissao/:id` | um lote com os itens não emitidos (aluno, matrícula, situação e mensagem); 404 com "Lote não encontrado." |
| `POST /lotes-emissao/:id/reprocessamento` | devolve à fila só os itens com falha; sem corpo; 202 com o lote, 404 se o lote não existe, 409 se ele ainda não terminou ou não tem falhas |
| `GET /chaves-emissao` | as chaves de emissão automática, por tipo |
| `PUT /chaves-emissao/:tipo` | liga ou desliga a emissão automática do tipo; corpo JSON `{ "ligada": true }` |
| `GET /servicos/modelos` | modelos do portal de serviços, cada um com os campos pedidos e a consulta DCQL; 200 com a lista |
| `POST /servicos/pedidos` | cria o pedido de apresentação do modelo; corpo JSON `{ "modelo": "biblioteca" }`; 201 com `{ transactionId, qr }`, 404 com "Modelo não encontrado.", 502 com "Verificador indisponível." |
| `POST /servicos/apresentacoes` | confere a apresentação do pedido com as regras do modelo; corpo JSON `{ "modelo": "biblioteca", "transactionId": "<id>" }`; 200 com `aceita` ou `recusada`, os motivos e os campos; 202 com `{ "estado": "pendente" }` enquanto a carteira não apresentou; 404 com "Modelo não encontrado." ou "Pedido expirado."; 502 com "Verificador indisponível." |

## Portal de serviços

Com a api e a tela no ar, abra http://localhost:5174/servicos (ou entre pelo portal, pela área Portal de serviços). A tela confere a Credencial Escolar que o aluno apresenta pela carteira.

- **Modelos:**
  - **Biblioteca:** nome, escola, ano letivo e situação da matrícula;
  - **Transporte escolar:** nome, data de nascimento, escola, município, turma e turno.
- **Pedido:** escolha o modelo e clique em "Gerar QR". A api cria o pedido no verificador do Sunbird RC, e a tela desenha o QR e consulta o resultado a cada poucos segundos. O pedido vale 5 minutos; depois disso a tela mostra "Pedido expirado." e oferece "Gerar outro QR".
- **Resultado:**
  - "Acesso liberado", com os campos conferidos;
  - "Acesso negado", com os motivos, por exemplo "Credencial revogada pelo emissor.", "Credencial fora da validade." ou "Matrícula não está ativa.".
- A regra fica na api, em `apps/api/src/dominio/apresentacao.ts`. Nada é gravado.
- **Diferenças em relação à POC Inji:** a apresentação é JWT-VP (o oid4vc não aceita `ldp_vp`); a api cria o pedido e a tela desenha o QR, sem SDK; e a revogação falha aberta, então "status list fora do ar" não recusa. Detalhes na [ADR 0008](docs/adr/0008-verificacao-de-apresentacoes.md).
- O modelo de transferência é só da escola (seção [Escola](#escola)); o de comprovante de conclusão entra com a atividade 12.

### Testar sem celular

1. Emita a Credencial Escolar de uma matrícula pela página do aluno e copie o link da oferta.
2. Em `/carteira-teste`, cole o link em "Link da oferta" e clique em "Resgatar". O resgate grava a chave e a credencial em `poc/.carteira-teste/`, fora do git.
3. Na tela `/servicos`, escolha o modelo e clique em "Gerar QR". Abaixo do QR aparecem o link `openid4vp://...` do pedido e o botão "Copiar link". Sem a tela, crie o pedido (`POST /servicos/pedidos`) e use o `qr` da resposta.
4. Na carteira de teste (em outra aba), o campo "Link do pedido" já vem preenchido com o último pedido (até 5 minutos); clique em "Apresentar". A tela do pedido mostra o resultado. Se o Sunbird recusar a apresentação (credencial revogada, por exemplo), a decisão `recusada` aparece no resultado.

Pela linha de comando, `npm run resgatar -w @poc/api -- "<link da oferta>"` e `npm run apresentar -w @poc/api -- "<openid4vp://...>"` fazem o mesmo.

**Carteira de teste na api:** com `CARTEIRA_TESTE=1` (ligado no `.env.exemplo`), a api registra `GET /carteira-teste/credenciais`, `GET /carteira-teste/credenciais/:id` (só a credencial, sem a chave), `POST /carteira-teste/resgates` (`{ oferta }`) e `POST /carteira-teste/apresentacoes` (`{ pedido, credencial? }`; sem credencial, usa a mais recente do tipo pedido). Erros: 400 para link inválido, 409 com "A credencial escolhida não atende ao pedido." ou "Nenhuma credencial guardada atende ao pedido.", 502 com a mensagem do oid4vc-service. Desligada, as rotas não existem (404) e a página avisa. **São só para o ambiente local:** guardam e usam chaves privadas. Na página, "Ver" abre a credencial com o histórico em tabela e "Baixar credencial" grava o `.json` para a validação pública.

## Escola

Com a api e a tela no ar, abra http://localhost:5174/escola (ou entre pelo portal, pela área Escola) e escolha a escola que está operando. A tela lista as matrículas ativas dela e matricula de três formas:
- **Nova matrícula:** CPF, nome, data de nascimento, turma da escola e ano letivo. A api recusa aluno que já tem matrícula ativa no mesmo ano e indica a transferência.
- **Matrícula por transferência:** a escola pede a Credencial Escolar pela carteira, com o mesmo QR do portal de serviços (a api cria o pedido, a tela desenha e consulta), e a api a confere com as regras do portal. Também exige que a matrícula de origem esteja ativa, seja de outra escola e que a escola ofereça a mesma série. A tela sugere a turma do mesmo turno.
  - Ao confirmar, a api cria a matrícula no destino, muda a origem para "transferida" e revoga no Sunbird RC a credencial da origem, com o motivo "Transferência para <escola>".
  - Se a revogação falhar, a transferência fica gravada e a tela avisa que ela ficou pendente: revogue pelo módulo de credenciais.
  - Com a chave de emissão automática ligada, a nova matrícula entra num lote automático.
- **Matrícula com certificado:** a escola pede o Certificado de Conclusão pela carteira, com o mesmo QR. A api confere a assinatura, o emissor, o tipo (`CertificadoConclusao`, e não a Credencial Escolar de mesmo número de matrícula) e a revogação, e exige que a matrícula do certificado esteja concluída, que haja série seguinte (o 9º ano do Ensino Fundamental vai para a 1ª série do Ensino Médio; a 3ª série do Ensino Médio não tem seguinte), que a escola a ofereça e que o aluno não tenha matrícula ativa no ano seguinte.
  - A tela mostra a série concluída, o ano letivo da nova matrícula (o do certificado + 1) e sugere a turma do mesmo turno.
  - Ao confirmar, a api cria a matrícula ativa. A matrícula concluída e o certificado não mudam.
  - O roteiro sem celular é o de [Transferir sem celular](#transferir-sem-celular), com o certificado resgatado e o botão "Matrícula com certificado".

| Rota | Uso |
| --- | --- |
| `POST /escola/matriculas` | matrícula manual; 201, 400 ou 409 |
| `GET /escola/transferencias/modelo` | modelo "Transferência" com a consulta DCQL |
| `POST /escola/transferencias/pedido` | `{ "escola": "<cod>" }`; 201 com `transactionId` e `qr` |
| `POST /escola/transferencias/conferencia` | `{ "escola", "transactionId" }`; 200 com a decisão, a origem, as turmas e a sugerida; 202 `pendente`; 404 "Pedido expirado." |
| `GET /escola/certificados/modelo` | modelo "Matrícula com certificado" com a consulta DCQL (sem `situacaoMatricula` e `validoAte`) |
| `POST /escola/certificados/pedido` | como o pedido da transferência |
| `POST /escola/certificados/conferencia` | como a da transferência, com `anoLetivo` da nova matrícula e a série concluída na origem |
| `POST /escola/certificados` | `{ "escola", "transactionId", "turma" }`; 201 com a matrícula; 409 se recusada |
| `POST /escola/transferencias` | `{ "escola", "transactionId", "turma" }`; 201 com `revogacao` (`revogada`, `pendente` ou `nenhuma`); 409 se recusada |

### Transferir sem celular

1. Emita e resgate a Credencial Escolar de um aluno, como em [Testar sem celular](#testar-sem-celular).
2. Na tela `/escola`, escolha outra escola que ofereça a série do aluno, clique em "Matrícula por transferência" e em "Gerar QR". Sem a tela, crie o pedido com `POST /escola/transferencias/pedido` e use o `qr` da resposta.
3. Apresente pela página `/carteira-teste` (o link do pedido já vem preenchido) ou com `npm run apresentar -w @poc/api -- "<openid4vp://...>"`. A tela mostra a conferência; confirme a turma. Pelo terminal, repita `POST /escola/transferencias/conferencia` até sair o 200 e confirme com `POST /escola/transferencias`.
4. Apresentar a mesma credencial a um novo pedido mostra "Transferência recusada": a credencial foi revogada, e o Sunbird RC já recusa na hora (`embedded VC revoked`).

> **Atenção:** o pedido vale 5 minutos e fica na memória do oid4vc-service: reiniciá-lo apaga os pedidos pendentes. A conferência e a confirmação leem o mesmo resultado, sem refazer a verificação. A revogação do Sunbird falha aberta (status list fora do ar não recusa), então esse cenário do Inji não se reproduz aqui.

## Módulo de credenciais

Com a api e a tela no ar, abra http://localhost:5174/modulo-credenciais (ou entre pelo portal, pela área Módulo de credenciais). A tela tem duas abas: Alunos e Emissões.

- **Lista vazia até o envio das planilhas:** com o banco zerado, a aba mostra "Nenhum aluno encontrado." e indica o Hub de dados. Envie as planilhas pelo Hub antes de usar a aba.
- **Busca:** por nome, sem acento e sem diferença entre maiúsculas e minúsculas, ou por CPF, com ou sem pontuação.
- **Filtros:** escola (do catálogo) e situação. Os dois valem para a matrícula mais recente de cada aluno.
- **Paginação:** 50 alunos por página, com o total de alunos encontrados. Mudar a busca ou um filtro volta à página 1.
- **Endereço:** página, busca e filtros ficam na URL. Recarregar a tela ou voltar do detalhe mantém a mesma lista.
- **Detalhe:** clique no nome do aluno para abrir `/modulo-credenciais/alunos/:cpf`. Ele mostra os dados do aluno e uma seção por matrícula, com frequência, notas por disciplina e data de conclusão, quando houver. Dados ainda não recebidos aparecem como "Ainda não recebida(s)".

### Emitir a Credencial Escolar

- Na página do aluno, cada matrícula ativa sem credencial vigente mostra o botão "Emitir Credencial Escolar".
- Ao emitir, abre o painel de compartilhar, com o QR da oferta, o link (botão "Copiar link") e a validade da oferta, que é de 24 horas.
- A situação é atualizada a cada 5 segundos até aparecer "Recebida pela carteira", com a data.
- A seção "Credenciais" da página do aluno lista as emissões, com tipo, matrícula, situação, emitida em e recebida em.

### Emitir o Certificado de Conclusão

- Na página do aluno, a matrícula concluída, com data de conclusão (planilha de concluintes) e sem certificado vigente, mostra o botão "Emitir Certificado de Conclusão". A oferta abre no mesmo painel da Credencial Escolar.
- O certificado não tem validade (sem `validoAte`): registra o que foi concluído. É um segundo schema, `CertificadoConclusao`, no credential-schema, sem `@context` próprio (S20).
- **Revogação automática:** ao emitir o certificado, a api revoga a Credencial Escolar recebida da mesma matrícula com o motivo "Certificado de Conclusão emitido". Ofertas escolares dela ainda não resgatadas ficam "Substituída". Credenciais de outras matrículas não mudam.
- Se o Sunbird RC falhar nessa revogação, o certificado continua emitido e a tela avisa: revogue a Credencial Escolar pelo botão "Revogar".
- O Sunbird RC só assina quando a carteira resgata. Até lá, o registro do certificado é a emissão gravada na api, com os dados certificados.

### PDF e validação pública do certificado

- **PDF:** na seção "Credenciais", certificado "Recebida" mostra "Ver PDF" e "Baixar PDF" (`GET /api/credenciais/:id/pdf`, `?download=1` baixa como `certificado-<matrícula>.pdf`). O PDF é gerado pelo credentials-service do Sunbird RC (modelo Handlebars `apps/api/src/adaptadores/sunbird/modelos/certificado-conclusao.hbs.html`, wkhtmltopdf): A4 paisagem com os dados, o histórico e um QR para a página de validação. A api registra o modelo como template do schema do certificado e o atualiza se o arquivo mudar.
  - Certificado ainda "Aguardando a carteira" dá 409 "Certificado ainda não resgatado pela carteira." (a credencial só existe no Sunbird depois do resgate, S35); revogado, substituído ou com oferta expirada dá 409 "Só certificado vigente tem PDF."; Credencial Escolar dá 404.
- **Página de validação:** http://localhost:5174/validar, pública, sem login.
  - **Pelo QR (`/validar/<id>`):** o id é o `credentialId` (`did:rcw:…`, que o Sunbird põe no QR, S36); o uuid da emissão também vale. A api consulta `GET /credentials/:id/verify` do credentials-service (assinatura e situação), a mesma consulta que o Sunbird faz.
  - **Pelo arquivo:** envie o JSON da credencial; a api manda a `POST /credentials/verify`, confere emissor (`did:web:emissor.sunbird.test`) e tipo (`CertificadoConclusao`) e, se a credencial for de uma emissão da api, confirma também por id (a revogação do Sunbird falha aberta, S32).
  - Resultados: "Certificado válido", "Certificado revogado", "Certificado não encontrado" (id desconhecido ou oferta ainda não resgatada), "Certificado não reconhecido" (adulterado, outro emissor ou outro tipo, sem dados) e "Não foi possível confirmar a situação do certificado." (credentials-service fora do ar). Os dados mostrados são só os públicos, com o CPF mascarado (`***.001.553-**`).
- **`URL_VALIDACAO`** (`.env`, padrão `http://localhost:5174/validar`) é o endereço do QR; entra no PDF pelo cabeçalho `validationurl`.
- **Exportar a credencial da carteira de teste:** `npm run exportar -w @poc/api -- [arquivo]` grava `<arquivo>.credencial.json` só com a credencial, sem a chave privada (sem argumento, usa a carteira mais recente de `.carteira-teste/`). Esse é o arquivo a enviar na página.
- Se o PDF falhar com "Error rendering QR" para históricos grandes, remova `QR_TYPE` do serviço `credential` em `infra/docker-compose.yml`, recrie só o `credential` e reinicie o gateway (S36).

A decisão está no [ADR 0009](docs/adr/0009-pdf-e-validacao-publica.md).

### Revogar a Credencial Escolar

- Na página do aluno, uma credencial com situação "Recebida" mostra o botão "Revogar".
- Ao clicar, informe o motivo (até 200 caracteres) e confirme.
- A situação passa para "Revogada", com a data e o motivo. A matrícula ativa pode receber uma nova Credencial Escolar.
- Não é possível desfazer a revogação pela tela.
- Só credencial recebida pela carteira pode ser revogada. Oferta não resgatada não tem o que revogar.

O Sunbird RC atualiza a lista de status na hora, sem job agendado: a verificação (`POST /credentials/verify` do credentials-service) já mostra `revoked: NOK` logo depois de revogar. Diferente da POC Inji, não há configuração nem serviço a recriar.

### Reemitir a Credencial Escolar desatualizada

- **Marcação:** ao aceitar uma planilha de frequência ou de notas, a api marca como **Desatualizada** as Credenciais Escolares vigentes cujo histórico (notas e frequência) mudou. O selo aparece na página do aluno e na coluna Credencial da aba Alunos. Com os exemplos, `05-notas-atualizacao.csv` marca as credenciais de 68 alunos.
- **Reemitir:** na página do aluno, o botão "Reemitir" (com confirmação) faz a nova emissão com os dados atuais:
  - credencial **recebida** pela carteira: é revogada no Sunbird RC (`DELETE` pelo `credentialId`) com o motivo "Reemitida com dados atualizados.", e uma nova oferta é criada;
  - oferta **ainda não resgatada**: a antiga fica "Substituída", e uma nova oferta é criada.
- **Oferta substituída resgatada:** o oid4vc-service não cancela uma oferta já criada. Se a carteira ainda resgatar a oferta antiga, a varredura do recebimento a revoga sozinha, com o motivo "Substituída por emissão com dados atualizados.".
- A reemissão é decisão da secretaria: a emissão automática não reemite quando chegam notas.

### Emissões em lote

Na aba Emissões do módulo de credenciais:

- **Emissão automática da Credencial Escolar:** a chave fica na própria aba. Quando ligada, cada planilha de matrícula aceita cria um lote "Automática" com as matrículas elegíveis. Só a planilha de matrícula dispara o lote. Zerar os dados não mexe na chave.
- **Emitir em lote (N):** cria um lote com as matrículas ativas sem Credencial Escolar vigente. N é a quantidade delas. Com N igual a 0, o botão fica desabilitado.
- **Andamento:** cada lote mostra a situação (na fila, em andamento ou concluído), a barra de progresso e as contagens de emitidas, ignoradas, falhas e pendentes. Enquanto houver lote na fila ou em andamento, a lista se atualiza sozinha.
- **Falhas e ignoradas:** em um lote com itens não emitidos, "Ver detalhes" mostra cada aluno, com a matrícula, a situação e a mensagem. Ignorada quer dizer que a regra recusou a emissão, por exemplo porque a matrícula deixou de ser ativa. Falha quer dizer que o emissor não respondeu ou houve erro inesperado.
- **Reprocessar falhas:** com o lote concluído e com falhas, o botão devolve só essas falhas à fila.
- **Emitir certificados em lote (N):** cria um lote com as matrículas concluídas sem certificado vigente, com a mesma revogação automática por aluno. Uma revogação pendente não vira falha do item. Com `06-concluintes-2026.csv`, N é 124. A chave automática e a reemissão valem só para a Credencial Escolar.
- **Atualizar em lote (N):** aparece quando há credenciais desatualizadas. Cria um lote de origem "Atualização" com as matrículas delas, e as falhas são reprocessadas como nos outros lotes.
- O lote não envia nada aos alunos. Cada oferta continua sendo compartilhada pela página do aluno, como na emissão individual.

### Simular a carteira

Sem celular, a carteira de teste resgata a oferta como uma carteira faria, pelo gateway (`https://emissor.sunbird.test`, porta local 8444): pela página `/carteira-teste` ou por `npm run resgatar -w @poc/api -- "<link da oferta>"`. O celular real fica para a atividade 14, que exige domínio HTTPS público.

Depois do resgate, a situação na tela passa para "Recebida pela carteira".

## CPFs do roteiro

Os 14 alunos do roteiro da POC Sunbird RC tinham CPFs sem dígitos verificadores válidos. Na planilha de exemplo, cada um foi trocado por um CPF válido. Os nomes não mudaram.

| Antigo | Novo | Aluno |
|---|---|---|
| 11122233301 | 11122230109 | Ana Clara Ribeiro |
| 11122233302 | 11122230290 | Bruno Henrique Santos |
| 11122233303 | 11122230370 | Carla Beatriz Lima |
| 11122233304 | 11122230451 | Diego Alves Pereira |
| 11122233305 | 11122230532 | Elisa Moura Cardoso |
| 11122233306 | 11122230613 | Felipe Augusto Rocha |
| 11122233307 | 11122230702 | Gabriela Nunes Teixeira |
| 11122233308 | 11122230885 | Heitor Martins Costa |
| 11122233309 | 11122230966 | Isabela Ferreira Gomes |
| 11122233310 | 11122231008 | João Pedro Barbosa |
| 11122233311 | 11122231180 | Karina Silveira Duarte |
| 11122233312 | 11122231261 | Lucas Araújo Freitas |
| 11122233313 | 11122231342 | Mateus Oliveira Prado |
| 11122233314 | 11122231423 | Natália Cristina Vieira |

Se a planilha de exemplo for usada no roteiro antigo, os CPFs antigos não existem mais no CSV.

## Como verificar

Conferir se o ambiente Sunbird está no ar (a partir de qualquer terminal):

```bash
curl -s http://localhost:3532/health        # identity
curl -s http://localhost:3533/health        # credential-schema
curl -s http://localhost:3100/health        # credential
curl -s http://localhost:3500/health        # oid4vc-service
curl -s http://localhost:3532/did/resolve/did:web:emissor.sunbird.test
```

A última resposta tem `id` igual a `did:web:emissor.sunbird.test` e um `verificationMethod`.

Pelo gateway HTTPS, `--resolve` faz o nome apontar para `127.0.0.1` sem editar o arquivo `hosts`, e `-k` aceita o certificado de teste:

```bash
curl -sk --resolve emissor.sunbird.test:8444:127.0.0.1 https://emissor.sunbird.test:8444/.well-known/did.json
```

Lint, testes e build de todos os workspaces:

```bash
npm run verificar
```

Testes de integração da api. Eles exigem o Postgres no ar:

```bash
POC_TESTE_INTEGRACAO=1 npm run test -w @poc/api
```

No PowerShell: `$env:POC_TESTE_INTEGRACAO = '1'; npm run test -w @poc/api`.

O único teste de integração (`apps/api/src/adaptadores/postgres/sonda-postgres.integracao.test.ts`) lê a variável `DATABASE_URL`. Se ela não estiver definida, usa `postgres://poc:poc@localhost:5437/gestao_escolar`, que é o mesmo valor do `.env.exemplo`. O Vitest não carrega o `.env` sozinho, então, para outra URL, exporte `DATABASE_URL` no shell. Sem `POC_TESTE_INTEGRACAO=1`, o teste é pulado.

> **Aviso:** os testes de integração zeram o banco da POC (alunos, matrículas, frequências, notas, conclusões e envios). Depois de rodá-los, reenvie as planilhas de `poc/exemplos/` pelo Hub de dados, na ordem do roteiro.

## Testes de carga

Os testes de carga ficam em [testes-carga/](testes-carga/README.md). Eles usam o k6 e repetem os cenários, as durações, as taxas e os limites da POC Inji, para comparar as duas plataformas:
- resgate;
- lote de certificados;
- verificação no portal de serviços;
- validação pública e PDF;
- leituras durante um lote;
- dois cenários mistos.

Exigem a POC no ar e o k6 instalado.

```bash
cd testes-carga
node seed/seed.mjs --alunos 5000 --concluintes 5000 && npx tsx seed/carteiras-g3.ts
bash executar.sh g1 carga
```

> **Aviso:** o seed zera o banco da POC e desliga a emissão automática.

As decisões estão em `testes-carga/DECISOES.md` e os números, ao lado dos da POC Inji, em `testes-carga/RESULTADOS.md`.

## Zerar o ambiente

**Não use `docker compose down -v`:** ele apaga também o volume `postgres-sunbird-dados`, que é o domínio da POC, e os volumes de chave do Vault.

Para recriar só o ambiente Sunbird, sem tocar no domínio:

```bash
docker compose -f infra/docker-compose.yml rm -sf vault vault-init identity credential-schema credential sunbird-init oid4vc-service gateway sunbird-db
docker volume rm poc-sunbird-db poc-sunbird-vault-dados poc-sunbird-vault-chaves
docker compose -f infra/docker-compose.yml up -d
```

Atenção:
- Isso gera **novas chaves do emissor**. O `did:web:emissor.sunbird.test` continua o mesmo, mas as credenciais emitidas antes deixam de verificar.
- Os três volumes (`poc-sunbird-db`, `poc-sunbird-vault-dados` e `poc-sunbird-vault-chaves`) só devem ser removidos **juntos**: o banco guarda os registros de DID e as chaves públicas, e o Vault guarda as privadas. Remover só um deles deixa o identity inconsistente.

## Problemas comuns

| Sintoma | Causa provável | O que fazer |
|---|---|---|
| `identity` fica `unhealthy` e o `/health` dá erro de Vault | O Vault reiniciou e voltou selado. O `vault-init` roda só na subida do compose, não a cada reinício do Vault | `docker compose -f infra/docker-compose.yml up vault-init` (é idempotente: destrava o Vault). Depois, se o identity continuar `unhealthy`, `docker compose -f infra/docker-compose.yml restart identity`. Conferir com `curl -s -o /dev/null -w "%{http_code}\n" http://localhost:8210/v1/sys/health` (200 destravado, 503 selado) |
| `vault-init` termina com "vault nao respondeu" | O Vault não subiu | `docker compose -f infra/docker-compose.yml logs vault` |
| `bind: address already in use` ou porta ocupada ao subir | Outro programa usa uma das portas da tabela | Em PowerShell, `netstat -ano \| findstr :5438` mostra o processo. Pare-o ou troque a porta no compose e no `.env` |
| `construir-imagens.sh` recusa: "esperado 4639085f..." | O `sunbird-rc-core` está em outro commit | Confira com `git -C ../../sunbird-rc-core rev-parse HEAD` e volte ao commit `4639085f` |
| `construir-imagens.sh` recusa: "tem alteracoes nao commitadas" | Há arquivos alterados ou não rastreados no clone | Veja `git -C ../../sunbird-rc-core status`, salve ou descarte as alterações e rode de novo |
| Build do `oid4vc-service` falha ao instalar dependências | O serviço não tem lockfile, então o `npm install` pega versões novas | Achado registrado no ADR 0005; não há lockfile para fixar as versões |
| `curl` para `emissor.sunbird.test` dá erro de certificado | Falta `-k`, porque o certificado é de teste | Use `curl -sk --resolve ...` como acima |
| Credenciais emitidas antes do reset não verificam | O reset gerou novas chaves do emissor | Esperado. Emita de novo |
| `npm run migrar` não conecta | O Postgres do domínio não está no ar | `docker compose -f infra/docker-compose.yml up -d postgres-poc` e conferir `ps` |

## Estrutura

```
poc/
├── apps/
│   ├── api/src/
│   │   ├── dominio/       entidades e regras puras, sem I/O
│   │   ├── aplicacao/     casos de uso
│   │   ├── portas/        interfaces (contratos)
│   │   ├── adaptadores/   postgres/ e http/ (Fastify)
│   │   └── main.ts        composição: liga portas a adaptadores
│   └── web/src/
│       ├── features/      uma pasta por tela
│       ├── componentes/   componentes visuais reutilizáveis
│       └── api/           cliente HTTP da api (único lugar com fetch)
├── packages/contratos/    esquemas zod e tipos compartilhados por api e web
├── infra/                 docker-compose.yml, Vault, gateway, bancos e scripts do Sunbird
├── testes-carga/          testes de carga k6 (fora dos workspaces npm)
└── docs/adr/              decisões de arquitetura
```

### Regras de camada

O ESLint (`eslint.config.js`, rodado por `npm run lint`) impede estas dependências com `no-restricted-imports`:

| Onde | Pode depender de | Não pode depender de |
|---|---|---|
| `api/src/dominio/` | nada fora dele | aplicacao, portas, adaptadores, fastify, kysely, pg |
| `api/src/aplicacao/` | dominio, portas | adaptadores, fastify, kysely, pg |
| `api/src/portas/` | só contratos | aplicacao, adaptadores |
| `web/src/features/x/` | api/, componentes/ | outra feature (`features/y`, `../y`) |

Na web, `fetch` também é proibido fora de `src/api/` (e dos testes).

## Decisões

Cada decisão está em um ADR, em `docs/adr/`:

- [0001: Cenário de gestão escolar](docs/adr/0001-cenario-gestao-escolar.md)
- [0002: Backend em Node + TypeScript](docs/adr/0002-backend-node-typescript.md)
- [0003: Telas em React com TypeScript (Vite)](docs/adr/0003-telas-react-typescript.md)
- [0004: Credenciais ldp_vc e carteira](docs/adr/0004-credenciais-ldp-vc-e-carteira.md)
- [0005: Ambiente Sunbird próprio da POC](docs/adr/0005-ambiente-sunbird-proprio.md)
- [0006: Credencial Escolar no Sunbird RC](docs/adr/0006-credencial-escolar-no-sunbird.md)
- [0007: Processamento em segundo plano na api](docs/adr/0007-processamento-em-segundo-plano-na-api.md)
- [0008: Verificação de apresentações](docs/adr/0008-verificacao-de-apresentacoes.md)
- [0009: PDF e validação pública do Certificado de Conclusão](docs/adr/0009-pdf-e-validacao-publica.md)
