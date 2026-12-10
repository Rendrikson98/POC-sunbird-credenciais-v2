# POC Sunbird RC v2: gestão escolar

Gêmea funcional da [POC Inji](../Poc-Inji): o mesmo cenário de gestão escolar, a mesma arquitetura, código e lista de atividades, com o Sunbird RC (branch `poc-local` de `../sunbird-rc-core`) no lugar do Inji. Serve para comparar as duas stacks atividade por atividade.

## Onde está cada coisa

| O quê | Onde |
|---|---|
| Código da POC (api, telas, contratos, infra) | [poc/](poc/) |
| Arquitetura e decisões de alto nível | [arquitetura-poc-sunbird.md](arquitetura-poc-sunbird.md) |
| Requisitos do cenário (funcionalidades) | [funcionalidades-poc-sunbird-rc.md](funcionalidades-poc-sunbird-rc.md) |
| ADRs (decisões de código) | [poc/docs/adr/](poc/docs/adr/) |

## Como executar

Pré-requisitos: Node 22, Docker, o clone `sunbird-rc-core` na pasta ao lado desta (branch `poc-local`, commit `4639085f`, árvore limpa) e, no Windows, o Git Bash para os scripts `.sh`.

Na pasta `poc/`, nesta ordem:

```bash
npm install
cp .env.exemplo .env                              # PowerShell: Copy-Item .env.exemplo .env
bash infra/gerar-certificado.sh                   # certificado de teste de emissor.sunbird.test
bash infra/construir-imagens.sh                   # imagens do Sunbird RC a partir de ../sunbird-rc-core
docker compose -f infra/docker-compose.yml up -d  # espere os serviços ficarem healthy (ps)
npm run migrar -w @poc/api
npm run dev -w @poc/api                           # terminal 1: api em http://localhost:4100
npm run dev -w @poc/web                           # terminal 2: tela em http://localhost:5174
```

Para conferir: `npm run verificar` (lint, testes e build) e, com a stack no ar, `POC_TESTE_INTEGRACAO=1 npm run test -w @poc/api`.

Depois de reiniciar o computador, o Vault volta selado: rode `docker compose -f infra/docker-compose.yml up -d` e `docker compose -f infra/docker-compose.yml restart gateway`. Detalhes, problemas comuns e como zerar o ambiente estão em [poc/README.md](poc/README.md).

A avaliação de métricas e conformidade fica em [avaliacao/](avaliacao/) (relatório em [avaliacao/RELATORIO.md](avaliacao/RELATORIO.md)).

Sem celular, a página `/carteira-teste` resgata ofertas, apresenta credenciais a pedidos e mostra o que foi recebido (com `CARTEIRA_TESTE=1` na api, ligado no `.env.exemplo`). É ferramenta de teste local: guarda chaves privadas.

## Testes de carga

Os cenários de carga (k6) repetem os da POC Inji, com as mesmas taxas e limites, para comparar as duas plataformas. Como rodar: [poc/testes-carga/README.md](poc/testes-carga/README.md). Números lado a lado: [poc/testes-carga/RESULTADOS.md](poc/testes-carga/RESULTADOS.md). O seed zera o banco da POC. O roteiro de testes manuais está em [poc/docs/roteiro-testes-manuais.md](poc/docs/roteiro-testes-manuais.md).

## Portas

| Serviço | Porta |
|---|---|
| api | 4100 |
| tela | 5174 |
| Postgres do domínio (`postgres-sunbird`) | 5437 (só em `127.0.0.1`) |
| Postgres do Sunbird (`poc-sunbird-db`) | 5438 |
| Vault (`poc-sunbird-vault`) | 8210 |
| Sunbird identity | 3532 |
| Sunbird credential-schema | 3533 |
| Sunbird credential | 3100 |
| Sunbird oid4vc-service | 3500 |
| Gateway HTTPS de `emissor.sunbird.test` | 8444 (`https://emissor.sunbird.test:8444`) |

As portas foram escolhidas para não colidir com a POC Inji (api 4000, tela 5173, Postgres 5435, banco do Inji 5436, Certify 8190, Verify 8192, gateway 8443), então as duas podem rodar ao mesmo tempo.
