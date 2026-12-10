# Decisões dos testes de carga da POC Sunbird

Estes testes repetem os da POC Inji (`../Poc-Inji/poc/testes-carga/`), que por sua vez vieram da primeira POC Sunbird (`poc-sunbird-rc/load-tests/`): mesmos cenários da gestão escolar, perfis, durações, taxas, limites, nomes de métricas e formato de resultado. As decisões D01 a D12 da suíte original e I01 a I08 da POC Inji valem aqui sem mudança, salvo o que está abaixo. O design completo está em `openspec/changes/testes-carga/design.md` (arquivado com a change). Referências "S" são de `openspec/decisoes.md`.

## O que vem igual da POC Inji

| Decisão | Onde está aqui |
|---|---|
| D04 perfis (`smoke`, `carga`, `pico`, `estresse`, `soak`) e chegada por taxa | `lib/perfis.js` (copiado) |
| D05 taxas: G1 4,3/s; G3 5/s; G4 2 validações/s + 1 PDF/s; G5 10/s; G2 lote de 5.000 e 20.000 | `lib/perfis.js` |
| D08 limites: erros < 1%; interativo p95 < 2 s (`carga`) e < 5 s (`pico`); validação < 1 s; PDF < 5 s; `estresse` sem limite | `lib/perfis.js` |
| D09 monitor de CPU e memória em CSV | `monitor/coletar.mjs` (filtra os containers do projeto `poc-sunbird` e a porta da api) |
| D10 resultados em `resultados/` (`.txt`, `.json`, `.log`, CSV) | `lib/resumo.js`, `executar.sh` (copiados) |
| D12 tudo numa máquina; os números comparam, não dimensionam | igual |
| Métricas `fluxo_<id>_ms` e `fluxo_<id>_ok`; fases do M1 e terços do M2 | `lib/fluxo.js`, `lib/fase.js` (copiados) |
| Seed, plano (blocos A, B, D, E) e as durações | `seed/seed.mjs`, `plano.sh` (copiados; só a porta da api muda) |

## C01. Quem chama o quê (equivale a D02 e I01)

- **Carteira:** chama o gateway HTTPS `emissor.sunbird.test`, como o celular. O k6 aponta o nome para `127.0.0.1:8444` (`options.hosts`) e aceita o certificado próprio (`insecureSkipTLSVerify`). O nginx entra na medida. Com `CAMINHO=direto`, a carteira chama o oid4vc-service em `127.0.0.1:3500`, sem o gateway.
- **Pedido de apresentação:** criado pela api (`POST /servicos/pedidos`, S30), porque o `POST /vp/request` do oid4vc não é publicado no gateway. No Inji o k6 criava a sessão direto no Verify, fora da api; aqui a criação do pedido (api e oid4vc) entra na medida do G3.
- **api da POC:** chamada em `127.0.0.1:<porta>`, sem o proxy `/api` do Vite.

## C02. A apresentação é uma JWT-VP assinada inteira no k6 (diferença de I02)

O oid4vc-service só aceita, para `ldp_vc`, apresentação JWT-VP (S29). Não há canonização JSON-LD no caminho do titular, então não existe o `prova.js` do Inji, nem digest ou modelo canônico preparado no seed.

- **No k6:** a cada iteração, a carteira lê o pedido em `GET <request_uri>` (gateway, JSON, pois o pedido não é assinado, S32), monta a JWT-VP (`iss` = `did:jwk` do titular, `aud` = `client_id`, `nonce`, `iat` e `vp` com a `ldp_vc` embutida), assina com ES256 (`crypto.subtle`) e posta `{state, vp_token}` em `response_uri`.
- **No seed:** `carteiras-g3.ts` só resgata as 50 ofertas reservadas com a carteira de teste e grava credencial, `did:jwk` e chave do titular. Antes de gravar, confere que o CPF da credencial é o do aluno da oferta.
- **Prova:** o smoke do G3 exige a decisão "aceita" sem motivos; a api recusa quando a assinatura do titular, o `nonce` ou o emissor não conferem.
- **Efeito na comparação:** o custo da assinatura do titular sai por inteiro no k6 (gerador de carga), nos dois lados; o do verificador (Verify no Inji, oid4vc no Sunbird) sai da medida de cada plataforma.

## C03. Ofertas de uso único (equivale a I03)

Cada código pre-authorized do oid4vc-service vale um resgate, como o do Certify. O seed emite uma oferta por aluno; o G1 usa a oferta de índice `G3_CARTEIRAS + iterationInTest`, sem repetir, e as 50 primeiras ficam para as carteiras do G3. Sem oferta, o G1 falha com "sem oferta disponível: semeie mais alunos" e conta `g1_sem_oferta`.

- **Consumo aproximado:** G1 `carga` ~1.400 ofertas; `pico` ~4.300; `estresse` ~16.000; M2 ~4.000. O `plano.sh` semeia de novo antes de cada uso grande.
- **Validade:** 24 h (`OFFER_TTL`, S21), a mesma da oferta que a api mostra. Não houve o problema de 60 s do Certify (I07 da POC Inji), e o limite de 20.000 entradas no cache do Certify não tem par aqui (ver RESULTADOS.md, achados).

## C04. O G1 mede só o resgate e confere o dono da credencial (equivale a I04)

- **O que é medido:** oferta → metadados → token → nonce → credencial com prova ES256. Sucesso só se a credencial for `CredencialEscolar` **do CPF da oferta**.
- **Credencial de outro aluno:** conta em `g1_credencial_trocada`, separada dos demais erros. É a conferência do achado 7 da POC Inji (o Certify entregou a credencial de outro aluno sob concorrência). O G4 e o seed do G3 fazem a mesma conferência nos seus resgates.
- **Recebimento:** fora do fluxo. O `teardown` conta, numa amostra de 20, quantos a api já vê como recebidos. A varredura (a cada 30 s) é, no Sunbird, uma busca por tags no credentials-service para cada oferta pendente (S22); aparece no monitor como carga de fundo.

## C05. G2, G4 e G5 pela api da POC (equivale a I05)

- **G2:** `POST /lotes-emissao` (certificado) e polling de `GET /lotes-emissao/:id` a cada 1 s até `concluido`. O código do lote é o mesmo do Inji (4 trabalhadores, `CONCORRENCIA = 4`); o que muda é o trabalho por certificado: criar a oferta no oid4vc-service (`POST /oid4vc/offer`) e gravar no Postgres.
- **G4:** o `setup()` resgata 50 certificados com a carteira do k6; o resgate é obrigatório, porque no Sunbird o PDF e a validação só existem depois dele (S22, S35). Os fluxos são:
  - `g4_validacao`: `GET /validacao/:id` (`GET /credentials/:id/verify` do Sunbird, S37);
  - `g4_arquivo`: `POST /validacao/arquivo` (`POST /credentials/verify`, mais a confirmação por id);
  - `g4_pdf`: `GET /credentials/:id` do credentials-service com `Accept: application/pdf` (wkhtmltopdf), via `GET /credenciais/:id/pdf`. A POC Sunbird anterior já apontava o PDF como gargalo.
- **G5:** metade das iterações imita a aba Alunos (lista e detalhe do aluno com as credenciais); a outra metade, a aba Emissões (lotes, chaves e elegíveis).

## C06. M1 e M2 sem a Universidade DPI (equivale a I06)

- **M1:** G3 em `pico` com o lote de 5.000 certificados. A fase "lote" vale 3 min (`LOTE_MIN`).
- **M2:** G1 + G3 no perfil `soak`, 30 min.

## C07. Correções do Certify não se aplicam (I07)

A validade de 60 s do código e o limite de 20.000 ofertas no cache são do Certify. O oid4vc-service guarda a oferta por `OFFER_TTL` (24 h) e este arquivo não muda nada em `infra/`. Se o oid4vc reiniciar, as ofertas pendentes somem (a verificar nos achados do RESULTADOS.md); por isso seed e execução ficam no mesmo dia.

## C08. Ambiente

- **api:** a POC Inji mediu com `npm run dev` (tsx watch), porta 4000. Aqui a api roda com `tsx` sem o modo watch, porque a POC não tem build de produção (o `build` só confere os tipos). A porta é a 4100; se ela estiver ocupada por outra api (o `tsx watch` de desenvolvimento), a medida roda em outra porta (`API_PORTA` e `API_URL`), e o `RESULTADOS.md` diz qual foi. O processo de desenvolvimento, ocioso, também faz a varredura do recebimento no mesmo banco.
- **Emissão automática:** desligada pelo seed.
- **Carteira de teste:** pode ficar ligada; os cenários não a usam.
- **Seed e execução no mesmo dia:** as ofertas vivem no oid4vc-service e somem se ele reiniciar.
- **Docker:** só o projeto `poc-sunbird`, sem `down -v`. A stack `poc-inji` fica ligada e ociosa (e fora do monitor). Se um serviço cair sob carga, reinicia-se só ele e depois `docker compose restart gateway` (S25), e o fato é registrado.
