# 0008. Verificação de apresentações da Credencial Escolar

- Status: aceita
- Data: 10/12/2026

## Contexto

O portal de serviços (`/servicos`) confere a Credencial Escolar que o aluno apresenta pela carteira, antes de liberar a biblioteca ou o transporte escolar. O verificador é o do próprio oid4vc-service do Sunbird RC (`/vp/request`, `/vp/request-object`, `/vp/response`, `/vp/status`).

Quatro fatos do Sunbird moldam a solução (decisões S29 a S32 de `openspec/decisoes.md`):

- para `ldp_vc`, o oid4vc só aceita apresentação em JWT-VP; o ramo `ldp_vp` como objeto falha sempre;
- não há SDK de verificação para a tela, e o gateway fecha `POST /vp/request` e `/vp/status`;
- `/vp/status` devolve só os campos pedidos na DCQL, sem emissor, tipo nem validade, e o Sunbird aceita qualquer emissor cujo DID resolva;
- a revogação falha aberta: status list indisponível conta como não revogada.

## Decisão

1. **A carteira apresenta JWT-VP ES256 (S29).** A carteira de teste monta `{ iss: did:jwk, aud: client_id, nonce, vp }`, com a `ldp_vc` inteira embutida, assinada pela chave do titular (`kid` = `<did:jwk>#0`) e enviada em JSON a `/vp/response`.

2. **A api cria o pedido; a tela desenha o QR e consulta (S30).** `POST /servicos/pedidos { modelo }` cria o pedido não assinado no oid4vc (`POST /vp/request`, pela porta local) e devolve `{ transactionId, qr }`. A tela desenha o QR com `qrcode-generator` e consulta `POST /servicos/apresentacoes` até sair do 202 `{ estado: 'pendente' }`. O pedido é de uso único e vale 5 minutos (`VP_TXN_TTL` padrão, em memória); o 404 do status vira "Pedido expirado.".

3. **A DCQL pede mais campos e a api confirma o emissor (S31).** Além dos campos do modelo, a DCQL pede `numeroMatricula`, `situacaoMatricula` e `validoAte`. A api busca a credencial em `POST /credentials/search` (`issuer.id` = `did:web:emissor.sunbird.test`, `subject.id` = `holderDid`) com o mesmo `numeroMatricula`; a credencial achada alimenta as regras do domínio. Sem achar, "Emissor não reconhecido.". A validade vem de `credentialSubject.validoAte`, porque o Sunbird não grava `validUntil`.

4. **Revogação que falha aberta é aceita (S32).** O cenário "status list fora do ar recusa", da POC Inji, não é reproduzível. Credencial revogada de verdade é recusada (`embedded VC revoked`).

5. **A decisão fica na api.** As regras de negócio (emissor, tipo, revogação, validade, situação, campos) estão em `dominio/apresentacao.ts`, uma função pura, e valem para o modelo que a api define, não para o que a tela pediria.

Alternativas descartadas:
- **Abrir `/vp/request` no gateway** para a tela chamar direto: tiraria da api o controle da DCQL.
- **Confiar só no `verified` do Sunbird:** não conhece o emissor, a validade nem a situação da matrícula.
- **Consultar a status list pela api** para recusar quando ela cair: duplicaria a verificação do oid4vc.
- **Corrigir o ramo `ldp_vp`** do oid4vc-service: mudaria o Sunbird, e a POC o usa como está.

## Consequências

- **Pedido em memória:** reiniciar o oid4vc-service apaga os pedidos pendentes (a tela vê "Pedido expirado.").
- **Revogação falha aberta:** com a status list fora do ar, uma credencial revogada passa na verificação do Sunbird.
- **Pedido não assinado:** o `client_id` é `redirect_uri:https://emissor.sunbird.test/vp/response`, e a carteira não identifica o verificador. O teste em celular real fica para a atividade 14.
- **A busca depende do emissor gravado:** o `issuer` das credenciais emitidas é `did:web:emissor.sunbird.test`; mudar o DID exige mudar a busca.
- **Diferença para a POC Inji:** lá a apresentação é `ldp_vp` com Data Integrity, o SDK do Inji Verify desenha o QR e a lista de revogação indisponível recusa.
