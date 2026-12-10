# 0009. PDF e validação pública do Certificado de Conclusão

- Status: aceita
- Data: 10/12/2026

## Contexto

O Certificado de Conclusão precisa de um documento para imprimir e de uma forma de qualquer pessoa conferi-lo, pelo QR do PDF ou pelo arquivo da credencial. O Sunbird RC oferece as duas coisas no credentials-service (decisões S35 a S37 de `openspec/decisoes.md`):

- `GET /credentials/:id` com `Accept: application/pdf` renderiza um modelo Handlebars com wkhtmltopdf e embute o QR do cabeçalho `validationurl`, mas só para credencial que já existe, isto é, depois do resgate pela carteira (S22);
- o `validationurl` sempre recebe o id da credencial (`did:rcw:…`), nunca o id da emissão da api;
- `GET /credentials/:id/verify` e `POST /credentials/verify` conferem assinatura e situação; a revogação falha aberta quando a status list não responde (S32).

## Decisão

1. **PDF nativo do Sunbird, modelo no repositório (S35).** A api não desenha PDF: o adaptador `GeradorPdfSunbird` registra o modelo `certificado-conclusao.hbs.html` como template do schema do certificado (lista, cria se falta, atualiza se o texto mudou, uma vez por processo) e chama `GET /credentials/:id` com o `templateid` e o `validationurl`. O modelo só enxerga o `credentialSubject`, então o emissor é texto fixo.
2. **PDF só depois do resgate.** Certificado `ofertada` dá 409 "Certificado ainda não resgatado pela carteira."; revogado, substituído ou expirado dá 409 "Só certificado vigente tem PDF.". A POC Inji gera o PDF da oferta.
3. **O QR leva ao `credentialId` (S36).** `URL_VALIDACAO` (padrão `http://localhost:5174/validar`) mais `/{id}`. A página e `GET /validacao/:id` aceitam o `credentialId` e também o uuid da emissão.
4. **Validação por id pelo `verify` do Sunbird (S37).** Para certificado recebido, a api consulta `GET /credentials/:id/verify`: `valido` só com `ISSUED`, assinatura e revogação OK; revogado → `revogado`; assinatura inválida → `nao_reconhecido`; sem resposta ou credencial desconhecida → `indeterminado`. Certificado `ofertada`, expirado ou substituído é `nao_encontrado`. Mais forte que a leitura do bit da status list da POC Inji, que não confere assinatura.
5. **Validação pelo arquivo, com confirmação por id.** `POST /credentials/verify` mais as regras da api (emissor `did:web:emissor.sunbird.test`, tipo `CertificadoConclusao`). Se o `id` da credencial for de uma emissão nossa, a api confirma também por id e fica com o pior resultado, por causa da falha aberta da revogação (S32).
6. **Falha fechada e dados mínimos.** Qualquer dúvida é `indeterminado` ou `nao_reconhecido`, nunca `valido`. A rota pública devolve só nome, CPF mascarado (`***.001.553-**`), escola, município e estado, etapa e série, ano letivo e data de conclusão.

Alternativas descartadas:
- **`pdf-lib` na api**, como a POC Inji: esconderia a capacidade nativa do Sunbird.
- **Emitir também por `/credentials/issue`** para ter PDF antes do resgate: duplicaria a credencial e fugiria do fluxo OID4VCI comparado.
- **QR com o id da emissão:** o Sunbird não permite.
- **Abrir o `verify` no gateway:** a api já chama o credentials-service e aplica as regras de negócio.

## Consequências

- **Sem "emitido em" nem emissor dinâmico no PDF:** o modelo só vê o `credentialSubject`.
- **Revogação falha aberta:** com a status list indisponível, o `verify` do arquivo dá a credencial como não revogada; a confirmação por id cobre só credenciais emitidas por esta api.
- **Endereço do QR com o id codificado:** o Sunbird escreve `did%3Arcw%3A…`; a página e a rota decodificam.
- **QR com histórico grande:** o credentials-service gera o QR sempre; se `QR_TYPE=W3C_VC` estourar ("Error rendering QR"), basta remover `QR_TYPE` do compose. Com o aluno de maior histórico da planilha de exemplo, não estourou.
- **O modelo é código:** mudar o arquivo atualiza o template no próximo processo da api.
