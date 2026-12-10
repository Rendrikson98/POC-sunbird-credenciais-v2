# Funcionalidades da POC Sunbird RC

Levantamento feito a partir do repositório `poc-sunbird-rc` (READMEs de `credential-ui/` e `gestao-escolar/`, `avaliacao/` e `load-tests/`). Serve de lista de requisitos para a POC com o Inji.

## Visão geral

São duas POCs (Node puro, sem build) sobre o backend `sunbird-rc-core` (branch `poc-local`, com alterações próprias):

| Serviço Sunbird RC | Porta | Papel |
|---|---|---|
| identity-service | 3332 | gera e resolve DIDs (emissor `did:issuer`, titular `did:rcw`), chaves no Vault |
| credential-schema | 3333 | cadastra schemas (JSON Schema) e modelos Handlebars |
| credentials-service | 3000 | emite, guarda, verifica, revoga e renderiza (HTML/PDF) credenciais |
| oid4vc-service | 3400 | OID4VCI (pre-authorized code) e OID4VP (pedido não assinado, DCQL) |

| POC | Porta | Cenário |
|---|---|---|
| `credential-ui/` | 5050 | Universidade DPI: secretaria, carteira, restaurante, estágio, diploma |
| `gestao-escolar/` | 5070 | Ensino básico: hub de dados, módulo de credenciais, escola, carteira, verificador |

## 1. Emissor

| # | Funcionalidade | Onde |
|---|---|---|
| E1 | Criar a identidade do emissor (DID) e reaproveitá-la nas próximas execuções | `universidade.js`, console `index.html` |
| E2 | Cadastrar schema da credencial (JSON Schema validado com AJV na emissão) | `CredencialAcademicaDPI`, `DiplomaDPI`, Credencial Escolar, Certificado de Conclusão |
| E3 | Emitir oferta OID4VCI (pre-authorized code) com QR e link; a credencial só é assinada quando a carteira resgata | Credencial Acadêmica, Credencial Escolar |
| E4 | Emitir direto no emissor, sem carteira (registro assinado que existe antes do resgate), e depois enviar uma cópia para a carteira amarrada à chave do aluno | Diploma DPI, Certificado de Conclusão |
| E5 | Dois formatos: `vc+sd-jwt` (revelação seletiva por campo) e `ldp_vc` (documento inteiro, com PDF) | — |
| E6 | Campo de validade próprio (`validoAte`) porque o oid4vc-service não define `exp` | Credencial Acadêmica |
| E7 | Listar as credenciais emitidas por aluno e ver quando a carteira aceitou a oferta | Secretaria, Módulo de Credenciais |
| E8 | Revogar credencial (soft-delete `status: REVOKED`); revogar o registro derruba as cópias na carteira | Secretaria, Módulo de Credenciais |
| E9 | Revogação automática por regra de negócio: emitir o certificado revoga a Credencial Escolar; transferência revoga a credencial da escola de origem | gestão escolar |
| E10 | Emissão em lote (até 531 credenciais em ~20 s), com falhas por aluno e reprocessamento | Módulo de Credenciais |
| E11 | Emissão automática ("chave" por tipo de credencial) quando os dados chegam | Módulo de Credenciais |
| E12 | Reemissão de credenciais desatualizadas (revoga e emite de novo, individual ou em lote) quando as notas mudam | Módulo de Credenciais |
| E13 | Ingestão de dados por planilhas CSV (matrícula, frequência, notas parciais, concluintes) com catálogo de UF/município/escola/turma | Hub de dados educacionais |
| E14 | Regras de domínio antes de emitir: operador certifica os dados, coeficiente calculado, diploma só para concluinte com registro | Secretaria |
| E15 | Resgate alternativo pela carteira informando CPF + data de nascimento | gestão escolar |

## 2. Documento visual (PDF) e validação pública

| # | Funcionalidade |
|---|---|
| D1 | Modelo Handlebars ligado ao schema (`POST /template`), atualizado quando o arquivo muda |
| D2 | Gerar HTML/PDF da credencial guardada (`GET /credentials/:id` com `Accept` + `templateid`), A4 paisagem (meta `pdf-orientation`, alteração no backend) |
| D3 | Pré-visualização do diploma no navegador com o mesmo modelo |
| D4 | QR comum impresso no PDF apontando para a página de validação (variáveis `validationUrl`, `validationQr`, alteração no backend) |
| D5 | Página pública de validação por id: confere tipo, emissor, assinatura e revogação; mostra válido / revogado / não reconhecido / não encontrado, CPF mascarado, falha fechada |
| D6 | Ver/Baixar PDF na secretaria e na carteira |

## 3. Carteira (titular)

Carteira web própria (`wallet.html`, `jornada/`), PWA instalável no celular via túnel HTTPS.

| # | Funcionalidade |
|---|---|
| W1 | Receber oferta OID4VCI por QR (câmera), link ou colando o texto |
| W2 | Gerar chave P-256 no navegador (Web Crypto) e provar posse (JWT proof) no resgate |
| W3 | Conferir assinatura do emissor e integridade das revelações ao receber; descartar se não conferir |
| W4 | Mostrar a credencial como cartão (carteirinha, diploma com visual próprio) e detalhes (histórico por período, JSON bruto) |
| W5 | Consultar revogação e validade ao abrir; carimbo "Revogada"/"Vencida" |
| W6 | Apresentar via OID4VP: tela de consentimento com o que vai, o que não vai e o que sempre vai junto; aluno pode desmarcar campos |
| W7 | Prova de posse amarrada ao pedido e ao verificador (nonce/audience) |
| W8 | Remover do aparelho (não revoga) |
| W9 | Aviso de verificador não identificado (pedido não assinado) |

## 4. Verificadores

| # | Funcionalidade | Cenário |
|---|---|---|
| V1 | Gerar pedido OID4VP com QR, escolhendo tipo e campos (DCQL), e aguardar resposta (polling) | verificador genérico, portal de serviços |
| V2 | Totem com QR renovado automaticamente, resultado LIBERADO/NEGADO e volta ao QR | restaurante |
| V3 | Regras de negócio sobre o resultado: emissor confiável (DID da universidade), não revogada, `validoAte`, situação ATIVA; falha fechada | restaurante |
| V4 | Preencher formulário com dados verificados (campos bloqueados com selo), alternativa manual com PDF | estágio TechNova |
| V5 | Reconsultar revogação depois (RH: "Consultar a universidade") | estágio |
| V6 | Recusar se faltar campo pedido | portal de serviços |
| V7 | Matrícula por transferência ou por certificado: pede a credencial, confere, preenche e sugere turma; muda a matrícula de origem para "transferida" | escola |
| V8 | Modelos de pedido prontos (biblioteca, transporte, transferência, comprovante de conclusão) | portal de serviços |
| V9 | Registro sem dados pessoais (contadores e últimos acessos) | restaurante |

## 5. Transversais

| # | Funcionalidade |
|---|---|
| T1 | Interface PT/EN em todas as páginas do cenário DPI |
| T2 | Uso no celular por túnel HTTPS (cloudflared/ngrok), com proxy reescrevendo URLs internas |
| T3 | Sem autenticação (`ENABLE_AUTH=false`); operador com login simulado |
| T4 | Paginação de alunos e emissões (550 a 20.000 alunos) |

## 6. Avaliação já feita sobre a POC Sunbird RC

Para o comparativo valer, a POC Inji deve ser avaliada com os mesmos critérios:

- **Métricas do repositório** (`avaliacao/repositorio`): SLOC por componente, complexidade ciclomática, arquivos do backend modificados (7 no Sunbird RC), histórico de commits.
- **Verificação independente** (`avaliacao/conformidade/verificador-externo`): `ldp_vc` e `vc+sd-jwt` verificados por biblioteca externa, incluindo revogadas e adulterada.
- **Interoperabilidade com carteiras externas**: walt.id (Wallet API v1/v2) e Credo, com e sem `did:web`.
- **Emissor parado**: o que continua verificável com os serviços do emissor fora do ar, com e sem status list.
- **Carga (k6)**: cenários G1–G5, U1–U4, M1–M2 com bases de 2.000 a 20.000 alunos, picos de CPU/memória e gargalos (`load-tests/RESULTADOS.md`).

## 7. Limitações e contornos da POC Sunbird RC

Pontos em que o Sunbird RC exigiu adaptação; são os critérios mais úteis no comparativo:

1. Status list quebrada (`@techsavvyash/bitstring`): revogação não ia na credencial; o verificador consultava o emissor por fora do OID4VP. Corrigido depois no backend.
2. Resposta do `/oid4vc/credential` fora do OID4VCI 1.0 final (corrigida no backend para interoperar com walt.id).
3. SD-JWT não renderiza PDF (guardado "envelopado"), por isso o diploma é `ldp_vc`.
4. Sem `exp` na oferta (validade em campo próprio).
5. JSON Schema sem `format` (AJV sem `ajv-formats`).
6. DID próprio (`did:issuer`) não resolvível por carteiras de mercado; interoperar exige `did:web`.
7. Pedido OID4VP não assinado: o verificador aparece como `localhost:3400`.
8. Carteira e verificador foram escritos do zero (o Sunbird RC não fornece carteira nem portal de verificação prontos).
9. Rotas sem autenticação (`/template`, `GET /credentials/:id`) e proxy expondo a API inteira.
