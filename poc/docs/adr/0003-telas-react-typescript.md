# 0003. Telas em React com TypeScript (Vite)

- Status: aceita
- Data: 10/12/2026

## Contexto

As telas da POC incluem o verificador, que pede apresentações por QR (cross-device e same-device, OID4VP). Nesta POC não há SDK de QR: a `api` cria o pedido OID4VP no `oid4vc-service` e a tela só desenha o QR com o que recebe.

Na POC Sunbird RC (v1), as páginas eram JavaScript puro. Aqui seguimos a POC Inji, que usa React 18 por causa do SDK do Inji Verify, para manter as telas com o mesmo código nas duas POCs.

## Decisão

Telas em React com TypeScript, com build pelo Vite, na pasta `poc/apps/web`, usando React 18 por paridade com a POC Inji.

As telas ficam em `src/features/`, uma pasta por tela: `hub-dados`, `modulo-credenciais`, `escola`, `portal-servicos` e `validacao`. Componentes visuais reutilizáveis ficam em `src/componentes/`, e o cliente HTTP da `api` fica em `src/api/`, que é o único lugar com `fetch`.

## Consequências

- A versão do React fica em 18 para manter a paridade com a POC Inji. Mudar essa versão é decisão que vale para as duas POCs.
- Uma tela não importa outra. O que for comum vai para `componentes/` ou `api/`, verificado no lint.
- Os contratos de dados (esquemas zod e tipos dos DTOs) ficam em `packages/contratos`, usados por `api` e `web`, para evitar divergência entre o backend e as telas.
- A regra de dados passa pela `api`: as telas não chamam o Sunbird RC. O QR é desenhado a partir do pedido que a `api` devolve.
