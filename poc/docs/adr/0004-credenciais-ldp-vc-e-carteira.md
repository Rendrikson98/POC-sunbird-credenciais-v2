# 0004. Credenciais ldp_vc e carteira

- Status: aceita
- Data: 10/12/2026

## Contexto

Na POC Inji, as duas credenciais são `ldp_vc`, porque SD-JWT não é revogável no Inji Certify. Para manter a paridade, o Sunbird RC também emite `ldp_vc`, mas em VCDM 1.1: o credentials-service aceita 2.0, porém o oid4vc-service fixa o contexto `credentials/v1` na emissão por oferta (decisão S18), com assinatura `Ed25519Signature2020`, e revoga pela status list (`DELETE /credentials/:id`).

O Sunbird RC não fornece carteira. Na POC Inji, a carteira de mercado (Inji Mobile) não foi testada com celular, e a atividade de ponta a ponta com celular não foi feita. Aqui também não haverá carteira de mercado.

## Decisão

- A Credencial Escolar e o Certificado de Conclusão são `ldp_vc` em VCDM 1.1, com `Ed25519Signature2020`, revogáveis pela status list.
- Sem SD-JWT e sem revelação seletiva (E5, W6), como na POC Inji.
- Sem carteira de mercado. A carteira de teste é um serviço da `api` (atividade 13.2): resgata, apresenta e lista credenciais pelo OID4VCI e OID4VP do `oid4vc-service`, e a tela tem a página Carteira de teste e o "Copiar link" dos pedidos.
- A atividade 14 (ponta a ponta com celular) fica fora, como na POC Inji.

## Consequências

- **Sem revelação seletiva.** O aluno não escolhe campos da credencial. Os pedidos OID4VP são feitos por tipo (DCQL por tipo), como na POC Inji.
- **Exige `@context` próprio** em cada credencial JSON-LD. Os contextos ficam em `infra/` e são servidos pelo gateway HTTPS, porque o emissor usa `did:web`.
- **Suíte de assinatura diferente.** A POC Inji assina com `DataIntegrityProof` (`eddsa-rdfc-2022`); o Sunbird RC, com `Ed25519Signature2020`. É achado do comparativo, não defeito a corrigir. O mesmo vale para o modelo de dados: VCDM 1.1 aqui, 2.0 na POC Inji (decisão S18, que revoga a S10).
- **HTTPS para teste em outro dispositivo.** Emissor, `did:web`, contextos e `response_uri` precisam de endereço HTTPS. O gateway da atividade 2 serve esses endereços.
- **Compatibilidade com carteiras de terceiros** (walt.id e verificador externo) fica para a atividade 16, como na POC Inji. A carteira de teste não prova interoperabilidade com carteiras reais.
