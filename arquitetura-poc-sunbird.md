# Arquitetura da POC Sunbird v2 (gestão escolar)

Proposta de 10/12/2026. Gêmea funcional da [POC Inji](../Poc-Inji/arquitetura-poc-inji.md): mesmo cenário `gestao-escolar` ([funcionalidades](funcionalidades-poc-sunbird-rc.md)), mesma estrutura de código e mesmas atividades, trocando o Inji pelo Sunbird RC. As decisões tomadas sem consulta ficam em [openspec/decisoes.md](openspec/decisoes.md).

## Decisões

| Tema | Decisão | Motivo |
|---|---|---|
| Cenário | Gestão escolar | O mesmo da POC Inji, para comparar |
| Backend | Node + TypeScript | Igual à POC Inji |
| Telas | React 18 + TypeScript (Vite) | Igual à POC Inji (lá por causa do SDK do Inji Verify; aqui por paridade) |
| Sunbird RC | `../sunbird-rc-core`, branch `poc-local`, commit `4639085f` | Upstream sem status list funcional nem OID4VCI 1.0; os 6 commits já são achado da v1 |
| Credenciais | `ldp_vc` VCDM 1.1 com `Ed25519Signature2020`, revogáveis pela status list | A POC Inji emite VCDM 2.0; o oid4vc-service fixa o contexto v1 (S18). Suíte de assinatura diferente; sem SD-JWT |
| Carteira | Carteira de teste na api (atividade 13.2) | O Sunbird RC não fornece carteira; a POC Inji também testou sem celular |

## Visão geral

```mermaid
flowchart LR
  subgraph nosso[Código da POC]
    web[web: React<br/>hub · módulo de credenciais · escola · portal de serviços · validação]
    api[api: Node/TS<br/>domínio + casos de uso]
    db[(Postgres<br/>gestao_escolar)]
  end
  subgraph sunbird[Sunbird RC poc-local, sem alterar código]
    identity[identity-service<br/>did:web, assinatura]
    schema[credential-schema<br/>schemas e modelos]
    cred[credentials-service<br/>registro, status list, PDF, verify]
    oid4vc[oid4vc-service<br/>OID4VCI e OID4VP]
  end
  gw[gateway HTTPS<br/>did:web, contextos]
  cart[carteira de teste]
  web --> api --> db
  api -- credential-schema, template --> schema
  api -- offer, vp/request, vp/status --> oid4vc
  api -- credentials?tags, DELETE, verify, PDF --> cred
  cart -- OID4VCI / OID4VP --> gw --> oid4vc
  gw --> identity
  oid4vc --> cred --> identity
```

**Regras:**

- **O Sunbird RC não é alterado** além da `poc-local`. Ajustes só por configuração (`infra/`). Se algo exigir mudar o Sunbird, vira ADR e achado do comparativo.
- **Só a `api` fala com o Sunbird.** Diferente da POC Inji, não há SDK na tela: a api cria o pedido OID4VP e a tela desenha o QR.
- **Código comum portado da POC Inji.** Domínio, casos de uso, portas, repositórios, rotas, contratos e telas vêm do commit da mesma atividade na POC Inji. Só os adaptadores Sunbird e a `infra/` são próprios.

## Estrutura de pastas

Idêntica à da POC Inji, com os adaptadores trocados:

```
poc/
├── apps/api/src/
│   ├── dominio/  aplicacao/  portas/
│   ├── adaptadores/
│   │   ├── sunbird/       identity, credential-schema, credentials, oid4vc
│   │   ├── postgres/
│   │   └── http/
│   └── main.ts
├── apps/web/src/{features,componentes,api}/
├── packages/contratos/
├── infra/                 docker-compose (Postgres, Vault, serviços Sunbird, gateway), schemas, modelos, contextos
└── docs/adr/
```

As regras de dependência (lint com `no-restricted-imports`) são as mesmas da POC Inji.

## Fluxos sobre o Sunbird RC

| Fluxo | Caso de uso | Chamada ao Sunbird | Na POC Inji |
|---|---|---|---|
| Emitir oferta (E3, E10, E11) | `emitirCredencial`, `emitirLote` | `POST /oid4vc/offer` com tags da emissão | `POST /pre-authorized-data` |
| Acompanhar recebimento (E7) | `atualizarRecebimento` | `GET /credentials?tags=` | `POST /ledger-search` |
| Revogar (E8, E9, E12) | `revogarCredencial` | `DELETE /credentials/:id` (status list) | `POST /credentials/status` |
| Pedir apresentação (V1, V7, V8) | `criarPedido` | `POST /vp/request` (DCQL por tipo) | SDK React → `vp-request` |
| Receber resultado (V3, V7) | `concluirPedido` | `GET /vp/status/:id` + regras | `POST /v2/vp-results/{txn}` |
| PDF (D1–D6) | `gerarPdfCertificado` | `GET /credentials/:id` com `Accept: application/pdf` + `templateid` | pdf-lib na api |
| Validação pública (D5) | `validarCredencial` | `GET /credentials/:id/verify`, `POST /credentials/verify` | registro + status list; `vc-verification` |

## Riscos em aberto

1. **Sessões do oid4vc-service só em memória:** ofertas pendentes se perdem ao reiniciar (igual ao Certify).
2. **`did:web` do identity-service atrás do gateway:** `WEB_DID_BASE_URL` precisa apontar para o domínio HTTPS do gateway; a v1 usou `did:issuer`.
3. **Imagens locais:** são construídas de `../sunbird-rc-core`; o build deve conferir o commit fixado.
4. **Canonização JSON-LD (achado 8 da POC Inji):** conferir na atividade 10 se o defeito com `@list` e decimais aparece; decide a atividade 13.1.
