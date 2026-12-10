# 0001. Cenário de gestão escolar

- Status: aceita
- Data: 10/12/2026

## Contexto

A POC Inji reproduz o cenário `gestao-escolar` sobre o Inji Certify e o Inji Verify. O cenário tem lote, revogação automática e transferência de matrícula, que são os pontos que mais exercitam o emissor.

Para comparar as duas stacks em pé de igualdade, precisamos do mesmo cenário sobre o Sunbird RC. O Sunbird RC usado é `../sunbird-rc-core`, branch `poc-local`, commit `4639085f`: o upstream (`6bac77b7`) mais seis commits já medidos na POC Sunbird RC v1. O upstream não tem status list funcional, OID4VCI 1.0 final nem PDF com link de validação.

## Decisão

Reproduzir o cenário `gestao-escolar` da POC Inji sobre o Sunbird RC da branch `poc-local` (commit `4639085f`), sem alterar o Sunbird além dessa branch. Ajustes são feitos só por configuração, em `infra/`.

Qualquer alteração nova no Sunbird vira um ADR e um achado do comparativo. O código fora dos adaptadores Sunbird e da `infra/` é portado do commit da mesma atividade na POC Inji, e a ordem das atividades é a de `openspec/atividades.md`.

## Consequências

- Os testes de lote, revogação automática e transferência rodam sobre o Sunbird RC com a mesma lista de atividades da POC Inji, o que permite comparar atividade por atividade.
- As métricas de tamanho e complexidade comparam só os adaptadores Sunbird e a `infra/` com os equivalentes da POC Inji, porque o resto do código é o mesmo.
- A Credencial Escolar deixa de ser SD-JWT, como na POC Sunbird RC v1, e passa a `ldp_vc` (ver 0004), para ter o mesmo formato da POC Inji.
- Se o Sunbird RC não atender algo do cenário, o caso vira achado do comparativo, e não alteração de código do Sunbird.
