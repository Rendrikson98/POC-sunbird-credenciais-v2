# 0002. Backend em Node + TypeScript

- Status: aceita
- Data: 10/12/2026

## Contexto

O backend da POC precisa emitir e revogar credenciais no Sunbird RC (identity, credential-schema, credentials-service e oid4vc-service), criar pedidos de apresentação OID4VP e concluí-los, e gravar os dados em Postgres (`gestao_escolar`).

A POC Inji, gêmea desta para comparação, já está em Node, e a equipe já a conhece. Os tipos do TypeScript tornam as camadas verificáveis.

## Decisão

Backend em Node com TypeScript, na pasta `poc/apps/api`, com rotas Fastify. A API tem quatro camadas:

- `dominio/`: entidades e regras puras, sem I/O.
- `aplicacao/`: casos de uso, que dependem só do domínio e das portas.
- `portas/`: interfaces como `EmissorCredenciais`, `Verificador` e os repositórios.
- `adaptadores/`: `sunbird/` (identity, credential-schema, credentials e oid4vc), `postgres` e `http`.

O `main.ts` faz a composição, ligando portas a adaptadores.

As regras de dependência são verificadas no lint com `no-restricted-imports`: `dominio/` não importa nada de fora dele, e `aplicacao/` nunca importa `adaptadores/`.

## Consequências

- Os casos de uso são testados com Vitest, sem Docker, usando portas falsas.
- Os adaptadores são testados contra os serviços Sunbird RC reais, com a stack de `infra/` no ar.
- Só a `api` fala com o Sunbird RC. Diferente da POC Inji, não há SDK de QR nas telas: a `api` cria o pedido OID4VP e a tela só desenha o QR (ver 0003).
- O Sunbird RC guarda o registro das credenciais emitidas e a status list. Os dados de domínio (alunos, escolas, turmas e matrículas) ficam no Postgres da `api`.
- Há mais arquivos que numa API simples, porque cada chamada ao Sunbird RC fica isolada em um adaptador.
