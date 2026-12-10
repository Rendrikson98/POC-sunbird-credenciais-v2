# 0006. Credencial Escolar no Sunbird RC

- Status: aceita
- Data: 10/12/2026

## Contexto

A POC emite a Credencial Escolar de uma matrícula ativa pelo fluxo OID4VCI pre-authorized, com o histórico do aluno. A POC Inji faz o mesmo com o Certify. Este ADR registra o que o Sunbird RC impôs ao desenho, a partir do código do Sunbird no commit `4639085f` e dos achados do comparativo entre as duas POCs (decisões S18 a S26 em `openspec/decisoes.md`).

Pontos do Sunbird que mudaram o desenho:
- o oid4vc-service fixa `credentials/v1` no `@context` da credencial emitida por oferta, e a credencial sai em VCDM 1.1 (S18);
- o contexto citado usa `INTERNAL_URL`, cujo padrão aponta para um endereço que só existe dentro do Docker (S19);
- o Sunbird não tem ledger: a credencial só existe no credentials-service depois do resgate (S22);
- o credential-schema não tem unicidade por nome, e o `PUT` cria uma versão sem `oid4vciConfig` (S23);
- claims inválidas só são recusadas no resgate, com o código já consumido (S24);
- recriar um serviço atrás do gateway deixa o nginx com o IP antigo (S25);
- o `undici` não está instalado na api (S26).

## Decisão

1. **Credencial em VCDM 1.1 pelo oid4vc-service (S18).** As credenciais emitidas por oferta saem como `ldp_vc` em VCDM 1.1, com `issuanceDate`, e não há configuração para mudar isso. Emitir direto pelo `/credentials/issue` em VCDM 2.0 foi descartado, porque perderia o fluxo OID4VCI que a POC compara. Alterar o oid4vc-service também foi descartado.

2. **`INTERNAL_URL` público (S19).** O compose define `INTERNAL_URL=https://emissor.sunbird.test`, o mesmo endereço dos metadados. O identity e o credentials confiam no certificado de teste por `NODE_EXTRA_CA_CERTS=/certs/cert.pem`. Credencial e metadados citam a mesma URL.

3. **Contexto só com `@vocab` (S20).** O contexto gerado pelo Sunbird é `https://emissor.sunbird.test/vocab#`, sem definição campo a campo. Com `@vocab`, todo campo entra na assinatura, então um campo fora do contexto não é ignorado em silêncio. Não há `@context` próprio nem arquivo em `infra/`.

4. **Oferta de 24 h sem validade na credencial (S21).** `OFFER_TTL=86400`, a mesma validade da POC Inji. A credencial não tem `validUntil` nem `expirationDate`; o fim do ano letivo fica só no campo `validoAte`, conferido pelas regras do verificador.

5. **Recebimento por tags (S22).** A oferta leva a tag `ge-em-<idEmissao>`, e o `idEmissao` sai das claims, como o atributo indexado da POC Inji. A situação é lida por `GET /credentials?tags=…`: lista vazia significa não recebida; uma credencial, recebida; mais de uma (resgate repetido), usa a primeira e registra o fato. Guardar o pre-authorized code e consultar o oid4vc foi descartado, porque o oid4vc não expõe o estado da oferta.

6. **Schema garantido por hash, nunca por `PUT` (S23).** A api procura o schema em `oid4vci-configs` pelo nome, pelo autor e pela tag `def-<hash>` da definição, e faz `POST` se não achar. Isso roda uma vez por processo; uma falha é tentada de novo na emissão seguinte. Mudar a definição gera um schema novo, com outro id.

7. **Claims validadas por teste com Ajv (S24).** O JSON Schema fica no adaptador. Um teste de unidade valida, com Ajv 2019 (dependência de desenvolvimento), as claims montadas pelo domínio para os alunos do exemplo. Validar a cada oferta foi descartado: seria uma dependência de produção para um erro que o teste já pega.

8. **Gateway reiniciado depois de recriar serviços (S25).** Depois de recriar serviços do Sunbird, roda-se `docker compose -f infra/docker-compose.yml restart gateway`. Não há `resolver` dinâmico no nginx; reescrever os `proxy_pass` com variáveis foi descartado.

9. **Carteira de teste sem `undici` (S26).** `apps/api/scripts/carteira-teste.ts` usa `node:https`, com `Host` e SNI `emissor.sunbird.test` em `127.0.0.1:8444` e a CA `infra/certs/cert.pem`. `ajv` e `ajv-formats` ficam como devDependencies.

10. **Segundo schema para o Certificado de Conclusão (S34).** `CertificadoConclusao` é outro schema no credential-schema, garantido como o da Credencial Escolar (nome, autor e tag do hash; nunca `PUT`), com teste Ajv próprio. Sem `@context` próprio (S20): o `@vocab` do Sunbird cobre o tipo e `dataConclusao`. O `EmissorSunbird` guarda uma promessa de garantia por tipo, e o verificador filtra a credencial também pelo tipo.

## Consequências

- **Credencial sem validade própria.** A expiração da oferta vale só para o resgate. Quem verifica a credencial precisa olhar `validoAte`, e o verificador do Sunbird nunca a dá como vencida.
- **Recebimento lido sob demanda.** A tela consulta a situação a cada 5 s com o painel aberto. Uma oferta que ninguém está olhando só muda de situação na próxima leitura; a varredura periódica está descrita na ADR 0007.
- **Ofertas pendentes se perdem ao recriar o oid4vc-service.** As ofertas ficam em memória (`SESSION_STORE: memory`). Quem perdeu a oferta emite de novo.
- **Mudança de definição cria schema novo.** As credenciais já emitidas continuam resolvendo o schema antigo, pelo id que usaram.
- **Contexto e schema vêm do próprio Sunbird.** A POC não publica `@context` próprio; a diferença para a POC Inji, que publica, fica registrada aqui para o comparativo.
- **Celular real fica para a atividade 14.** Sem domínio HTTPS público, a carteira de teste (`npm run resgatar -w @poc/api -- "<link>"`) é o substituto.
