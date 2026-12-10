# Relatório de avaliação: métricas do repositório e conformidade (POC Sunbird v2)

Mesma bateria, mesmo método e mesmo formato da POC Inji (`../Poc-Inji/avaliacao/RELATORIO.md`), que por sua vez seguiu a da POC Sunbird v1. Os números da POC Inji aparecem ao lado, para comparar; eles não foram recalculados. Change OpenSpec: `avaliacao-metricas-conformidade`. Decisões: `avaliacao/DECISOES.md`, citadas como `Vxx` (as `Sxx` são do orquestrador, em `openspec/decisoes.md`).

Diferença de partida (V02): o código do Sunbird RC não foi alterado nesta avaliação. A branch `poc-local` (commit `4639085f`) já trazia 11 arquivos de produção alterados em relação ao upstream (S02); nenhum arquivo novo foi mexido. Cada desvio do Sunbird é resultado, e não houve ajuste de configuração em `poc/infra/`.

## 1. Ambiente e versões

| Item | POC Sunbird v2 | POC Inji |
|---|---|---|
| SO | Windows 11 Pro 10.0.26300 | Windows 11 Pro 10.0.26300 |
| Docker | 29.9.3 | 29.9.3 |
| Node.js | v22.23.5 | v22.23.5 |
| Git | 2.40.0.windows.1 | 2.40.0.windows.1 |
| cloc | 2.12 | 2.12 |
| lizard | 1.26.1 (`python -m lizard`, Python 3.10.0) | 1.26.1 |
| k6 | v2.4.0 (smoke G1 e G3 de `poc/testes-carga/`) | v2.4.0 |
| Backend | `sunbird-rc-core` branch `poc-local`, `4639085f` (`v2.1.0-8-g4639085f`), base upstream `6bac77b7`; imagens `poc-sunbird/{identity,credential-schema,credential,oid4vc-service}:4639085f`; Vault 1.13.3; Postgres 16 | `inji-certify` `v1.0.0-rc.1` (`f82cf825`), `inji-verify` `v1.0.0-rc.1` (`9ae20515`) |
| walt.id | `waltid/wallet-api2:1.2.0` (`sha256:1a3fe551…`), `waltid/wallet-api:1.2.0` (`sha256:962abe80…`) | as mesmas tags |
| Verificador externo | `jsonld-streaming-parser` 5.0.2, `rdfjs-c14n` 3.1.4, `n3` 1.26.0, `@noble/curves` 2.4.0, `@noble/hashes` 2.4.0, `@scure/base` 2.4.0 | as mesmas |

Versões das ferramentas: `repositorio/resultados/ferramentas.txt`. Hashes dos resultados: `avaliacao/HASHES.txt`.

## 2. Métricas do repositório

Gerado por `avaliacao/repositorio/medir.sh` (cloc + lizard + git). Dados em `avaliacao/repositorio/resultados/`. Duas execuções deram CSVs iguais (`cmp` nos 7 arquivos); três contagens do cloc foram conferidas à mão (`cpf.ts` = 10, `zerar-dados.ts` = 2, `saude.ts` = 12 linhas de código, as mesmas da POC Inji, o que também confirma que esse trecho é idêntico).

**Conjuntos (V05, V06).** *POC*: `poc/apps/api/src`, `poc/apps/web/src` e `poc/packages/contratos/src`, 146 arquivos, sem testes. A classificação está em `componentes.csv`. *Sunbird reutilizado*: `src/` e `prisma/` dos 4 serviços que a POC roda (`identity-service`, `credential-schema`, `credentials-service`, `oid4vc-service`), 119 arquivos TypeScript e Prisma, sem testes, no commit `4639085f`.

### 2.1 SLOC por componente

Declarativo: JSON, CSS, HTML, `.prisma`. Imperativo: TypeScript e TSX.

| Conjunto | Componente | Declarativo | Imperativo | Total | % declarativo |
|---|---|---:|---:|---:|---:|
| POC | Emissão | 192 | 2.324 | 2.516 | 7,6% |
| POC | Carteira (de teste) | 39 | 529 | 568 | 6,9% |
| POC | Verificador | 72 | 931 | 1.003 | 7,2% |
| POC | Suporte do cenário¹ | 160 | 3.319 | 3.479 | 4,6% |
| **POC** | **Total** | **463** | **7.103** | **7.566** | **6,1%** |
| Sunbird | credential-schema | 46 | 1.797 | 1.843 | 2,5% |
| Sunbird | credentials-service | 43 | 3.403 | 3.446 | 1,2% |
| Sunbird | identity-service | 13 | 2.406 | 2.419 | 0,5% |
| Sunbird | oid4vc-service | 0 | 2.093 | 2.093 | 0,0% |
| **Sunbird** | **Total** | **102** | **9.699** | **9.801** | **1,0%** |

¹ Alunos, planilha, portal de serviços, autenticação, saúde, telas comuns e o desenho do QR.

**Ao lado, POC Inji:**

| Conjunto | POC Sunbird v2 | POC Inji |
|---|---:|---:|
| POC, total | 7.566 SLOC (6,1% declarativo) | 7.548 SLOC (5,7%) |
| POC, emissão | 2.516 | 2.498 |
| POC, carteira | 568 | 716 |
| POC, verificador | 1.003 | 948 |
| POC, suporte | 3.479 | 3.386 |
| Plataforma reutilizada | 9.801 SLOC, 4 serviços TypeScript (1,0% declarativo) | 16.832 SLOC, 5 módulos Java (0,0%) |

Leitura:
- O código próprio é praticamente do mesmo tamanho (7.566 contra 7.548, +0,2%), como esperado de duas POCs funcionalmente idênticas com a mesma arquitetura. A diferença está nos adaptadores: emissão e verificador ficaram um pouco maiores no Sunbird (+18 e +55), porque o Sunbird exige mais código de cola (esquema por tipo, busca por tags, conferência do emissor em `POST /credentials/search`, PDF por modelo Handlebars); a carteira ficou 148 menor, porque a carteira de teste do Sunbird não carrega o contexto Data Integrity do Inji (um JSON de cerca de 80 linhas).
- A plataforma reutilizada é 58% do tamanho da do Inji (9.801 contra 16.832 SLOC) e fala a mesma linguagem da POC (TypeScript). O Sunbird entrega, com esse código, o DID, o esquema, a emissão, a status list, o PDF e o verify; o Inji separa Certify e Verify, e o Verify tem um módulo de núcleo próprio (`verify-core`, 4.731 SLOC).

### 2.2 Complexidade ciclomática (por função)

| Conjunto | Componente | Funções | Mediana | p90 | Máximo | % CCN > 10 | % CCN > 20 |
|---|---|---:|---:|---:|---:|---:|---:|
| POC | Emissão | 222 | 1 | 6 | 16 | 2,70% | 0,00% |
| POC | Carteira | 78 | 1,5 | 6 | 14 | 1,28% | 0,00% |
| POC | Verificador | 86 | 2 | 7 | 18 | 4,65% | 0,00% |
| POC | Suporte do cenário | 316 | 1 | 6 | 16 | 1,90% | 0,00% |
| **POC** | **Total** | **702** | **1** | **6** | **18** | **2,42%** | **0,00%** |
| Sunbird | credential-schema | 59 | 1 | 5 | 26 | 3,39% | 1,69% |
| Sunbird | credentials-service | 106 | 2 | 6 | 19 | 5,66% | 0,00% |
| Sunbird | identity-service | 91 | 1 | 7 | 24 | 1,10% | 1,10% |
| Sunbird | oid4vc-service | 141 | 2 | 6 | 66 | 5,67% | 2,13% |
| **Sunbird** | **Total** | **397** | **2** | **7** | **66** | **4,28%** | **1,26%** |

**Ao lado, POC Inji:** POC 692 funções, mediana 1, p90 6, máximo 17, 3,03% > 10, 0,00% > 20. Inji 745 funções, mediana 2, p90 9, máximo 39, 6,44% > 10, 0,54% > 20.

p90 pelo posto mais próximo (nearest-rank). Os máximos são `avaliarApresentacao` (`apps/api/src/dominio/apresentacao.ts`, CCN 18), na POC, e `Oid4vpService.submitResponse` (`oid4vc-service/src/oid4vp/oid4vp.service.ts`, CCN 66, 180 linhas de código), no Sunbird. A contagem à mão dos pontos de decisão de `submitResponse` (39 `if`, 3 `for`, 2 `catch`, 5 `&&`, 15 `||`, 4 ternários) dá ordem de grandeza igual à do lizard.

Leitura:
- A POC de cada lado tem complexidade parecida (máximo 18 contra 17, nenhuma função acima de 20). A `avaliarApresentacao` foi portada do Inji; a diferença de 1 ponto fica em ajustes do porte (S31, S34), sem investigação à parte.
- O Sunbird tem uma função de pico bem acima da do Inji (66 contra 39) e proporção maior de funções acima de 20 (1,26% contra 0,54%). O resto da distribuição é próximo (p90 7 contra 9; o Inji tem mais funções acima de 10: 6,44% contra 4,28%).

### 2.3 Arquivos do Sunbird RC modificados

**Código de produção do Sunbird alterado: 11 arquivos** (+171/−27), os da base da POC (S02), e **nenhum novo nesta atividade** (V02). A medição é o diff de `poc-local` (`4639085f`) contra a base do upstream (`6bac77b7`, merge-base com `origin/main`), em `resultados/sunbird-modificados.csv`, com a árvore do `sunbird-rc-core` limpa e só comandos de leitura:

| Classe | Arquivos | + | − |
|---|---:|---:|---:|
| Código de produção (`services/<os 4>/src/**/*.ts`) | 11 (10 modificados, 1 novo) | 171 | 27 |
| Testes (`*.spec.ts`) | 6 | 338 | 0 |
| Build e configuração (`.env.poc`, compose, scripts) | 5 | 85 | 0 |
| **Total** | **22** | **594** | **27** |

Os 11 arquivos de produção, por serviço: `credentials-service` (controller, service, `rendering.utils.service`, `status-list.service`, `revocation-list.helper`), `identity-service` (`jwt.service`, mais o novo `low-s.util`) e `oid4vc-service` (`main`, `oid4vci.service`, `pop.service`, `oid4vp.service`). Eles foram feitos antes e já estavam medidos na POC Sunbird v1: link de validação nos PDFs, status list funcional, assinatura ES256 com `s` baixo, compatibilidade OID4VCI 1.0 e pedido OID4VP não assinado.

**Configuração** (`poc/infra/`): todos os 10 arquivos são novos da POC (`resultados/sunbird-configuracao.csv`), porque as imagens são construídas dos serviços sem alteração (S14) e o `docker-compose.yml`, o gateway, o Vault e o init não existem no upstream desta forma. O que a POC muda em relação ao padrão do Sunbird está em `config-env.csv`:

| Serviço | Variável | POC | Padrão |
|---|---|---|---|
| identity | `WEB_DID_BASE_URL` | `https://emissor.sunbird.test` | `http://localhost:3332` |
| identity | `VAULT_TOKEN` | token fixo do `vault-init` | vazio |
| identity, credential | `NODE_EXTRA_CA_CERTS` | `/certs/cert.pem` | não definida |
| credential | `STATUS_LIST_ENABLED` | `true` | `false` |
| oid4vc | `PUBLIC_URL`, `INTERNAL_URL` | `https://emissor.sunbird.test` | `http://localhost:3400`, `http://oid4vc-service:3400` |
| oid4vc | `OFFER_TTL` | `86400` | `600` |
| oid4vc | `ISSUER_DID` | `did:web:emissor.sunbird.test` | vazio |

**Ao lado, POC Inji:** zero arquivos de código do Inji alterados; só configuração (o `01-certify.sql` e o `02-verify.sql` modificados em 6+1 e 17+3 linhas, e arquivos novos de configuração). Aqui há 11 arquivos de produção alterados na plataforma, herdados da base. Contra a POC Sunbird v1, que terminou com 8 arquivos `.ts` (+117/−20) depois das correções, a v2 usa 11 (+171/−27) sem nenhuma correção nova.

### 2.4 Histórico de commits

| Métrica | POC Sunbird v2 | POC Inji |
|---|---|---|
| Primeiro commit | n/d | 2026-12-01 |
| Último commit | n/d | 2026-12-06 |
| Dias corridos | n/d | 5 |
| Dias com commit | 0 | 4 |
| Commits | 0 | 20 |
| Desenvolvedores distintos | 0 | 1 |

**Ressalva:** o repositório desta POC ainda não tem commits (branch `master` sem commit), então não há histórico. E, como na POC Inji, esses números **não medem o esforço de desenvolvimento**: os commits agrupam changes OpenSpec inteiras e não registram horas.

## 3. Verificação por biblioteca externa

**Verificador.** `avaliacao/conformidade/verificador-externo/verificar.mjs`, em JavaScript (Node 22). O Sunbird é TypeScript e não compartilha código com ele (usa `@digitalbazaar/*`, `jsonld` e derivadas). A auditoria `auditar-dependencias.mjs` passa (32 pacotes distintos, nenhum proibido), com a lista de D5.

Suítes verificadas: `Ed25519Signature2020`, tanto nas credenciais quanto na status list. Revogação: `RevocationList2020Status`, com o bit lido do `encodedList` (base64url de GZIP, sem prefixo, bit 0 mais à esquerda). O bit só vale se a assinatura da lista conferir. Os 7 testes de `verificar.test.mjs` passam: íntegra, revogada, as duas adulteradas, lista forjada (`lista_invalida`), DID ausente (`indisponivel`) e nenhum contexto buscado na rede.

**Amostra (`conformidade/emitir.ts`, V10):**
- seed de 200 + 200 alunos e lote de certificados (200/200, 0 falhas);
- resgate **sequencial** pela carteira de teste de 25 Credenciais Escolares e 25 Certificados de Conclusão, conferindo o tipo e o CPF de cada uma;
- 10 revogadas (5 de cada tipo) pela api da POC, conferindo o bit na lista publicada e o bit desligado nas outras 40;
- 2 adulteradas: `proofValue` alterado e `nomeCompleto` alterado.

DID e status list ficaram em snapshot (`dids/`, `listas/`), e os contextos são locais. Dados por item: `verificador-externo/amostra/resultado.csv`.

| Grupo | Total | Assinaturas aceitas (externo) | Revogadas | Revogadas detectadas (externo) | Verify do Sunbird concorda (`POST`) | Verify por id concorda (`GET`) |
|---|---:|---:|---:|---:|---:|---:|
| ldp_vc íntegras (`Ed25519Signature2020`) | 50 | 50 | 10 | 10 | 50 | 50 |
| ldp_vc adulteradas | 2 | 0 | — | — | 2 | 0 |
| recebida pela walt.id (cruzamento) | 0 | — | — | — | — | — |

**Ao lado, POC Inji:** 50 íntegras aceitas, 10 revogadas detectadas e 2 adulteradas rejeitadas, também com 0 divergências contra o Inji Verify. O resultado é o mesmo nas duas POCs: o verificador externo bate com a verdade nos 52 itens.

**Resultados:**
- O verificador externo bate com a verdade nos 52 itens, e o `POST /credentials/verify` do Sunbird também: 0 divergências (assinatura `proof` e revogação `revoked`).
- **A revogação é verificável por terceiros.** A status list `RevocationList2020` é publicada e assinada; as 10 revogadas aparecem pelo bit da lista, que o Sunbird atualiza na hora (V10; no Inji o job leva até 10 s).
- **Adulteração de claim detectada** nos dois verificadores. O contexto `@vocab` do Sunbird (S20) faz todo campo entrar na assinatura, então a troca do nome não passa, ao contrário do caso de 01/12 do Inji (um campo fora do contexto).
- **O `GET /credentials/:id/verify` não confere o arquivo.** Ele consulta o registro do banco pelo id; as duas adulteradas mantêm o `id` da credencial original, então o `GET` as dá como válidas (2 de 52 "divergentes" nessa coluna). Para um terceiro com só o arquivo, vale o `POST`. A api da POC já cobre isso: na validação por arquivo ela confere pelo `POST` e, se o id for de uma emissão nossa, confirma também por id e vale o pior resultado (S37, S39).

**Achado: a status list só é achada por convenção (V08).** O `credentialStatus` traz `revocationListCredential` com um `did:rcw`, não uma URL (S15). O `did:rcw` não resolve fora do identity-service; o terceiro precisa saber que a lista está em `https://<emissor>/credentials/status-list/<did:rcw>`, rota própria do credentials-service que o gateway publica. O `RevocationList2020` e o `StatusList` do W3C esperam uma URL no campo. Um verificador genérico não acharia a lista sem essa convenção; o verificador externo usa a rota e registra a ressalva. É o equivalente do B07 (contexto da lista) da POC Inji e do A46 da v1.

**Limitações:**
- **Uma só lista.** As 50 credenciais caem na mesma status list (`did:rcw:4d665081…`), como na POC Inji.
- **Snapshot.** O DID e a lista foram obtidos com o emissor no ar. A Seção 5 mostra o que acontece sem ele.

## 4. Interoperabilidade com a carteira walt.id

**Carteiras.** As mesmas das outras POCs, ambas na tag `1.2.0`: `wallet-api2` (v2, OID4VCI/OID4VP 1.0 final) e `wallet-api` (v1, legada). Elas rodaram em `conformidade/walt-id/docker-compose.yml`, no projeto `poc-sunbird-v2-waltid`, na rede `poc-sunbird`, alcançando `emissor.sunbird.test` pelo alias do gateway, nas portas 7106 (v2) e 7101 (v1). O certificado da POC entrou no truststore da JVM por `preparar.sh` (V12), sem mudar nada da POC. As imagens já estavam na máquina.

O fluxo é o pré-autorizado da Credencial Escolar (`ldp_vc`) com ofertas do seed (índices 100 e 101), conduzido pela API REST das carteiras (`walt-id/fluxo.mjs receber|apresentar`). O OID4VP usa um pedido criado pela api da POC (`POST /servicos/pedidos`, modelo `transporte`, `client_id` `redirect_uri:`), como a tela cria. Resultados em `walt-id/resultados/`.

**Matriz:**

| Linha | OID4VCI completou? | OID4VP completou? | Erro |
|---|---|---|---|
| v2 | Não | Não | Metadata, token e `POST /oid4vc/credential` deram 200 (o Sunbird entregou a `ldp_vc`), mas a carteira falhou no estágio `RESPONSE` ao processar a resposta, sem mensagem (HTTP 502 na carteira). No OID4VP: `Invalid query "meta" for this format. Credential format is set to "LDP_VC", but query meta is for "JWT_VC_JSON"` (`CredentialQuery.kt:91`) ao ler o pedido |
| v1 | Não | Não | O token sai, e o Sunbird recusa o pedido de credencial: `invalid_proof: proof header has both kid and jwk; OID4VCI 1.0 Appendix F.1 allows only one`. No OID4VP, o mesmo erro de DCQL da v2 |

**Ajuste de configuração:** nenhum. O ajuste do gateway que a POC Inji precisou (metadata RFC 8414 na raiz, K1) não se aplica: o oid4vc-service não tem esse endpoint, e a v2 registrou 404 nesse caminho e caiu no `/.well-known/openid-configuration` do gateway (200), obtendo o token; a v1 também obteve o token (V13).

**Causas:**
- **v1, PoP com `kid` e `jwk`.** A v1 manda os dois no cabeçalho da prova; o OID4VCI 1.0, Apêndice F.1, só permite um. O Sunbird recusa com mensagem clara. É defeito da carteira (a v1 está deprecated), o mesmo da avaliação v1 (A25/A35).
- **v2, falha ao processar a resposta.** O credential endpoint do Sunbird devolveu 200 com `credentials: [{credential: {...}}]`, `credential` e `format` (campos legados mantidos). A resposta é válida pelo OID4VCI 1.0 e carrega uma `ldp_vc` VCDM 1.1 com `Ed25519Signature2020`. A walt.id v2 falha sem dar causa; a hipótese mais provável é a carteira não aceitar a `ldp_vc` 1.1 ou os campos legados, mas isso não foi confirmado (a causa fica como carteira, por exclusão). Diferente da POC Inji, o metadata do Sunbird omite `credential_signing_alg_values_supported` em `ldp_vc` (correção da base `poc-local`, A32 da v1), e a v2 por isso passa da etapa de metadata, onde o Inji parava.
- **OID4VP, DCQL.** O pedido da POC traz `format: ldp_vc` com `meta.type_values`, que é a forma do OID4VP 1.0 para `ldp_vc`. A walt.id (v1 e v2, com a mesma mensagem; na v1 o rastro cai em `id.walt.dcql.models.CredentialQuery`, linha 91) recusa o pedido com a classe de `meta` de `jwt_vc_json`. Mesmo corrigido, as carteiras não tinham credencial para apresentar.

**Cruzamento.** Nenhuma credencial chegou às carteiras, então não houve cruzamento com o verificador externo.

**Ao lado, POC Inji:** nenhuma das duas carteiras completou. A v2 recusou o metadata do Certify (`credential_signing_alg_values_supported` em `ldp_vc`, que o Sunbird v2 não anuncia); a v1 precisou do ajuste de gateway (K1) e falhou no pedido de credencial (`format` no pedido, draft 13); no OID4VP, o `request_uri` do Verify deu 406. O Sunbird v2 chega mais longe no OID4VCI (a v2 recebe a resposta 200 com a credencial, a v1 chega ao PoP), mas o resultado final é o mesmo: **nenhuma carteira walt.id completou o recebimento nem a apresentação de uma `ldp_vc`, em nenhuma das duas plataformas.** Na POC Sunbird v1, com SD-JWT e seis ajustes no backend, a v2 completou os dois fluxos.

## 5. Verificação com o emissor parado

**Procedimento.** `avaliacao/conformidade/emissor-parado/executar.sh` verifica os 52 itens da amostra em 4 estados:
1. tudo no ar;
2. `credential` parado (a status list e o verify caem; o DID continua no identity);
3. `credential`, `identity` e `gateway` parados;
4. os mesmos parados, com o DID e a status list em cache (snapshot tirado antes do estado 1).

Os bancos, o Vault, o `oid4vc-service`, o `credential-schema` e a api ficam no ar, porque o estado mede a falta do emissor (D7). Cada estado registra o `docker compose ps` real. Um `trap` religa os três serviços em qualquer saída, reinicia o gateway (S25) e espera o DID pelo gateway e o `/saude` da api. Isso foi testado interrompendo o script com SIGINT no estado 3: saída 130, os três serviços de volta, DID resolvendo e `/saude` ok (`resultados/sigint-estado-3.log`).

**Fontes:** o verificador externo busca o DID (identity) e a lista (credentials) pelo gateway ao vivo nos estados 1 a 3, e usa o cache no 4. O verify do Sunbird é chamado direto no credentials-service (`:3100`, V14), o mesmo que a api usa. Configuração única: `STATUS_LIST_ENABLED=true`.

`ok` quer dizer que o resultado bate com a verdade da amostra. A revogação das 2 adulteradas não conta (`n/a`).

| Estado | Containers | Assinatura (externa) | Revogação (externa) | Verify do Sunbird: assinatura | Verify do Sunbird: revogação |
|---|---|---|---|---|---|
| 1 tudo no ar | credential, identity, gateway e oid4vc `running` | ok 52 | ok 50 | ok 52 | ok 50 |
| 2 credential parado | credential `exited` | **ok 52** (DID pelo identity) | indisponível 50 (status list: timeout no gateway) | indisponível 52 (`ECONNREFUSED`) | indisponível 52 |
| 3 credential + identity + gateway parados | os três `exited` | indisponível 52 (DID: `ECONNREFUSED`) | indisponível 52 | indisponível 52 | indisponível 52 |
| 4 parados + cache | os três `exited` | **ok 52** | **ok 50** | indisponível 52 | indisponível 52 |

A matriz completa, com contagens e motivos, está em `emissor-parado/resultados/matriz.md`, e os resultados por item em `estado-{1..4}.json`.

**Ao lado, POC Inji:**

| Estado | POC Inji (certify, gateway) | POC Sunbird v2 (credential, identity, gateway) |
|---|---|---|
| 1 | tudo ok (externo e Inji Verify) | tudo ok (externo e verify do Sunbird) |
| 2 | externo: assinatura e revogação indisponíveis; Verify recusa 50 íntegras (sem DID) | externo: **assinatura ok**, revogação indisponível; verify indisponível |
| 3 | tudo indisponível; Verify recusa | tudo indisponível |
| 4 | externo ok 52 e ok 50; Verify recusa | externo ok 52 e ok 50; verify indisponível |

**Leitura dos resultados:**
- **A dependência do emissor é em dois degraus no Sunbird, em um só no Inji.** O `did:web:emissor.sunbird.test` é servido pelo identity-service, e a status list e o verify, pelo credentials-service. Com o `credential` parado (estado 2), a assinatura continua verificável por quem tem o DID; só a revogação cai. No Inji, parar o Certify derrubava DID e lista juntos (estado 2 sem nada verificável). Para a verificação offline de assinatura, o desenho do Sunbird degrada melhor.
- **O verify do Sunbird não tem cache e cai com o `credential`.** Ele é o próprio credentials-service; parado, não há resposta (`ECONNREFUSED`), nem de assinatura nem de revogação. Também não tem papel de verificador "offline". No Inji, o Verify estava no ar nos estados 2 a 4 e recusava as íntegras (falha fechada); aqui o serviço some, e o chamador (a api da POC) recebe "indisponível" (S33 trata o caso).
- **Com cache, a verificação independe do emissor.** No estado 4, o verificador externo acerta os 52 itens, revogação inclusive, nas duas POCs. O frescor da revogação fica limitado à data do cache.
- **O gateway em pé não basta.** No estado 2, o gateway respondeu ao `did.json`, mas a lista ficou sem resposta (timeout de 3 s do verificador, porque o upstream parado não tem IP).

## 6. Achados de conformidade

**Corrigidos na configuração da POC:** nenhum (V02, V13).

**Documentados e não corrigidos:**

| # | Achado | Efeito |
|---|---|---|
| N1 | O `credentialStatus` aponta para um `did:rcw`, não uma URL (S15); a lista só se acha pela rota `/credentials/status-list/<id>` | Um verificador genérico não acha a lista; só quem conhece a convenção do Sunbird (Seção 3) |
| N2 | As credenciais saem em VCDM 1.1 (`issuanceDate`) por OID4VCI, sem opção para 2.0 (S18) | Não bate com o formato da POC Inji (VCDM 2.0); carteiras 1.1 funcionam |
| N3 | O `GET /credentials/:id/verify` confere o registro, não o arquivo | Uma credencial adulterada com o `id` de uma verdadeira é dada como válida por esse endpoint; o `POST /credentials/verify` rejeita |
| N4 | O `identity` serve o DID e o `credential` serve lista e verify | Dois pontos de falha; mas o DID sobrevive à queda do `credential` (Seção 5) |
| N5 | O verify do Sunbird não resiste à queda do credentials-service e não tem cache | Sem emissor, não há verificação pelo Sunbird; só o verificador externo com cache |
| N6 | A revogação falha aberta na api quando a lista está indisponível (S32) | O cenário "lista fora do ar → recusa" da POC Inji não é reproduzível; a API usa o `verify` por id como segunda checagem (S37) |
| N7 | O contexto da credencial é só `@vocab` (S20) | Todo campo entra na assinatura, o que evita o defeito do Inji (campo fora do contexto ignorado); mas não há tipos nem validação por campo |
| N8 | O `PUT` de schema cria versão sem `oid4vciConfig` (S23) | A POC garante o schema por tag e nunca atualiza |

**Defeitos de terceiros (walt.id 1.2.0):**
- v1: o PoP traz `kid` e `jwk` (F.1 do OID4VCI 1.0 permite só um).
- v1 e v2: o DCQL com `format: ldp_vc` e `meta.type_values` é lido com a classe de `jwt_vc_json` e recusado (`CredentialQuery.kt:91`).
- v2: falha sem mensagem no estágio `RESPONSE` ao receber a `ldp_vc` do Sunbird.

**Achados dos testes de carga, confirmados aqui:** a troca de credencial sob concorrência (achado 7) foi evitada na amostra com resgate sequencial e conferência do CPF.

**Ao lado, POC Inji:** 1 correção de configuração (K1, metadata do AS) e 6 achados documentados (N1–N6: lista assinada com contexto não declarado, DID servido pelo Certify, Verify sem cache de DID, Certify recusa campos do draft 13, `request_uri` do Verify só com `application/oauth-authz-req+jwt`, `credential_signing_alg_values_supported` em `ldp_vc`). O tipo de defeito na lista (B07 do Inji) tem equivalente no `did:rcw` do Sunbird (N1 aqui).

## 7. Limitações

- **Esforço real.** Não é mensurável pelo histórico (Seção 2.4); aqui o repositório nem tem commits.
- **Formato.** Só `ldp_vc` VCDM 1.1 com `Ed25519Signature2020` (S03, S18). SD-JWT e `mso_mdoc` ficaram fora.
- **walt.id.** Nenhuma credencial chegou às carteiras, então a apresentação por carteira de terceiros ficou sem teste ponta a ponta. A causa da falha da v2 na resposta não foi identificada. A v1 está deprecated.
- **Amostra.** É pequena (50 + 2) e usa uma só status list. Foi resgatada em sequência por causa do achado 7, então não diz nada sobre a concorrência.
- **Smoke de regressão.** O G1 e o G3 rodaram com uma base nova (100 + 20 alunos, 50 carteiras), porque a amostra já tinha consumido as ofertas da base anterior (V16). Os dois passaram, sem threshold violado (`conformidade/regressao/`).
- **Snapshot.** O verificador externo depende do snapshot do DID e da lista, obtidos com o emissor no ar, e do conhecimento da rota da lista (N1).
- **Estado 3.** Para e religa o `gateway`, o `identity` e o `credential` juntos; não isola a queda só do `identity` (V11).
- **Ambiente.** Tudo rodou numa única máquina local (Docker Desktop no Windows). O desempenho está em `poc/testes-carga/RESULTADOS.md`.
