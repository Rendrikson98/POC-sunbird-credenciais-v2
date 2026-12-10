# Roteiro de testes manuais

Roteiro para conferir a POC de ponta a ponta pelas telas, com a carteira de teste no lugar do celular. Os casos seguem uma ordem: cada um usa os dados que os anteriores deixaram. Rodando tudo, leva cerca de 1 hora.

Marque `[x]` em cada caso que passar e anote o que divergir na coluna de observações do final.

## Preparação

- [ ] Ambiente no ar, como no [README da raiz](../../README.md) (projeto compose `poc-sunbird`, gateway `emissor.sunbird.test` na porta 8444):  containers, api (4100) e tela (5174).
- [ ] Portal em http://localhost:5174 com banco, identity, credential-schema, credential e oid4vc disponíveis no indicador de saúde.
- [ ] Carteira de teste em http://localhost:5174/carteira-teste, sem o aviso "Carteira de teste desligada nesta api." (precisa de `CARTEIRA_TESTE=1` no `.env`).
- [ ] Carteira de teste vazia: apague a pasta `poc/.carteira-teste/` (a página não apaga credenciais). O caso 6.8 precisa de uma carteira ainda sem Certificados de Conclusão.

### Alunos usados no roteiro

| Aluno | CPF | Escola e turma (2026) | Usado para |
|---|---|---|---|
| Ana Clara Ribeiro | 111.222.301-09 | Escola Municipal Jaraguá, 6º ano A (manhã) | credencial desatualizada e reemissão |
| Carla Beatriz Lima | 111.222.303-70 | Escola Estadual Agreste Verde, 1ª série A (manhã) | portal de serviços e transferência |
| Diego Alves Pereira | 111.222.304-51 | Escola Estadual Capibaribe, 1ª série B (noite) | revogação manual |
| Bryan Santos Rocha | 700.001.553-57 | Escola Municipal Jaraguá, 9º ano A (manhã), concluinte 2026 | certificado, PDF, validação e matrícula com certificado |

### Como apresentar com a carteira de teste

Os pedidos de apresentação (portal de serviços e escola) mostram um QR para o celular e, abaixo dele, o link do pedido com o botão "Copiar link". Sem celular:

1. Deixe a tela do pedido aberta e abra http://localhost:5174/carteira-teste em outra aba.
2. Em **Apresentar**, o campo "Link do pedido" já vem com o último pedido gerado neste navegador (vale 5 minutos). Se não vier, cole o link copiado.
3. Deixe "A mais recente do tipo pedido" ou escolha a credencial, e clique em "Apresentar".
4. Volte à aba do pedido: o resultado aparece lá.

Os comandos `npm run resgatar`, `apresentar` e `exportar` continuam funcionando como alternativa (veja o [README da raiz](../../README.md#carteira-de-teste-sem-celular)).

---

## 1. Portal

- [x] **1.1 Áreas.** Abra http://localhost:5174. **Esperado:** seis áreas disponíveis: Hub de dados, Módulo de credenciais, Escola, Portal de serviços, Validação pública e Carteira de teste. Cada uma abre a sua tela.
- [x] **1.2 Saúde.** Pare o oid4vc (`docker compose -f infra/docker-compose.yml stop oid4vc-service`) e recarregue o portal. **Esperado:** o oid4vc aparece indisponível. Suba de novo (`docker compose -f infra/docker-compose.yml start oid4vc-service`, depois `restart gateway` por causa do IP novo, S25) e confira que volta.

## 2. Hub de dados

- [x] **2.1 Zerar.** Em http://localhost:5174/hub-dados, clique em "Zerar dados" e confirme. **Esperado:** resumo do que foi apagado; o catálogo continua na aba Catálogo.
- [x] **2.2 Envio fora de ordem.** Envie `02-frequencia.csv` como Frequência com o banco zerado. **Esperado:** as linhas são rejeitadas, porque a matrícula ainda não existe.
- [x] **2.3 Quatro primeiras planilhas.** Envie, escolhendo o tipo de cada uma:

  | Arquivo | Tipo | Aceitas | Novos | Atualizados |
  |---|---|---|---|---|
  | `01-matriculas.csv` | Matrícula | 550 | 550 | 0 |
  | `02-frequencia.csv` | Frequência | 534 | 534 | 0 |
  | `03-notas-parcial.csv` | Notas | 1225 | 1225 | 0 |
  | `04-concluintes-2025.csv` | Concluintes | 19 | 19 | 0 |

  **Esperado:** os números da tabela, sem rejeitadas.
- [x] **2.4 Reenvio não duplica.** Envie `01-matriculas.csv` de novo. **Esperado:** 550 atualizadas, 0 novas.
- [x] **2.5 Catálogo.** Na aba Catálogo, filtre por UF PE. **Esperado:** só municípios, escolas e turmas de PE.

`05` e `06` ficam para os casos 4 e 7.

## 3. Módulo de credenciais: alunos

- [x] **3.1 Busca por nome.** Em http://localhost:5174/modulo-credenciais, busque `ana clara` (sem acento e em minúsculas). **Esperado:** Ana Clara Ribeiro na lista.
- [x] **3.2 Busca por CPF.** Busque `111.222.303-70` e depois `11122230370`. **Esperado:** Carla Beatriz Lima nas duas buscas.
- [x] **3.3 Filtros e URL.** Filtre por escola e situação, vá para a página 2 e recarregue (F5). **Esperado:** a mesma página, busca e filtros continuam.
- [x] **3.4 Detalhe.** Clique em Ana Clara Ribeiro. **Esperado:** dados do aluno e a matrícula de 2026, com frequência e notas.

## 4. Credencial Escolar: emissão, resgate e reemissão

- [x] **4.1 Emitir.** Na página de Ana Clara Ribeiro, clique em "Emitir Credencial Escolar". **Esperado:** painel com o QR, o link e a validade de 24 horas.
- [x] **4.2 Resgatar.** Clique em "Copiar link". Na Carteira de teste, cole em "Link da oferta" e clique em "Resgatar".

  **Esperado:** a credencial aparece no topo de "Minhas credenciais"; clicando em "Ver", aparecem os dados, o histórico em tabela e a posição na lista de revogação. Em até 30 segundos (varredura do recebimento) a tela mostra "Recebida pela carteira", com a data.
- [ ] **4.3 Sem duplicar.** **Esperado:** a matrícula não mostra mais o botão "Emitir Credencial Escolar".
- [ ] **4.4 Desatualizar.** No Hub, envie `05-notas-atualizacao.csv` como Notas. **Esperado:** 190 aceitas (142 novas, 48 atualizadas). Na página de Ana Clara, a credencial aparece como **Desatualizada**; o selo também aparece na coluna Credencial da lista de alunos.
- [ ] **4.5 Reemitir.** Clique em "Reemitir" e confirme. **Esperado:** a credencial antiga fica "Revogada" com o motivo "Reemitida com dados atualizados.", e uma nova oferta aparece. Resgate-a como em 4.2 e confira "Recebida pela carteira".
- [ ] **4.6 Links errados na carteira.** Na Carteira de teste, cole em "Link da oferta" um texto qualquer (ou um link `openid4vp://`) e clique em "Resgatar". **Esperado:** "Link de oferta inválido.". Depois cole de novo o link da oferta já resgatada em 4.5. **Esperado:** mensagem de recusa do emissor (oid4vc), e nenhuma credencial nova na lista.

## 5. Revogação manual

- [ ] **5.1 Emitir e resgatar.** Faça 4.1 e 4.2 com Diego Alves Pereira.
- [ ] **5.2 Motivo obrigatório.** Clique em "Revogar" e tente confirmar sem motivo. **Esperado:** a tela não deixa.
- [ ] **5.3 Revogar.** Informe um motivo (por exemplo "Teste de revogação") e confirme. **Esperado:** "Revogada", com a data e o motivo. O botão "Emitir Credencial Escolar" volta para a matrícula ativa.

## 6. Portal de serviços e transferência

- [ ] **6.1 Credencial da Carla.** Faça 4.1 e 4.2 com Carla Beatriz Lima.
- [ ] **6.2 Acesso liberado.** Em http://localhost:5174/servicos, escolha **Biblioteca** e clique em "Gerar QR". **Esperado:** abaixo do QR aparecem o link `openid4vp://...` e o botão "Copiar link" (ao clicar, vira "Copiado"). Apresente ([como apresentar](#como-apresentar-com-a-carteira-de-teste)), com o campo "Link do pedido" já preenchido. **Esperado:** a carteira diz "Apresentação enviada.", e o portal mostra "Acesso liberado", com nome, escola, ano letivo e situação.
- [ ] **6.3 Outro modelo.** Repita com **Transporte escolar**. **Esperado:** "Acesso liberado", agora com nascimento, município, turma e turno.
- [ ] **6.4 Transferir.** Em http://localhost:5174/escola, escolha a **Escola Estadual Pajuçara**, clique em "Matrícula por transferência" e em "Gerar QR", e apresente. **Esperado:** a conferência mostra a Carla e sugere a 1ª série A (manhã). Confirme. **Esperado:** a matrícula aparece na lista da Pajuçara; no módulo de credenciais, a matrícula de origem fica "transferida", e a credencial fica "Revogada" com o motivo "Transferência para Escola Estadual Pajuçara".
- [ ] **6.5 Credencial revogada recusada.** Repita 6.2 com a mesma credencial (a revogação do Sunbird vale na hora, S27). **Esperado:** "Acesso negado", com "Credencial revogada pelo emissor.".
- [ ] **6.6 Transferência repetida.** Repita 6.4 com a mesma credencial. **Esperado:** "Transferência recusada".
- [ ] **6.7 Nova matrícula.** Na escola, clique em "Nova matrícula" e cadastre um aluno com CPF válido que não existe (por exemplo `529.982.247-25`), turma da escola e ano letivo 2026. **Esperado:** a matrícula aparece na lista. Repetir o mesmo CPF no mesmo ano é recusado, indicando a transferência.
- [ ] **6.8 Nenhuma credencial do tipo.** Na escola, escolha a **Escola Estadual Pajuçara**, clique em "Matrícula com certificado" e em "Gerar QR". Na carteira, que ainda só tem Credenciais Escolares, apresente com "A mais recente do tipo pedido". **Esperado:** "Nenhuma credencial guardada atende ao pedido.", e a tela da escola continua esperando.

## 7. Certificado de Conclusão

- [ ] **7.1 Concluintes.** No Hub, envie `06-concluintes-2026.csv` como Concluintes. **Esperado:** 124 aceitas.
- [ ] **7.2 Escolar do Bryan.** Faça 4.1 e 4.2 com Bryan Santos Rocha (a credencial precisa estar recebida para o caso seguinte).
- [ ] **7.3 Emitir o certificado.** Na página do Bryan, clique em "Emitir Certificado de Conclusão". **Esperado:** painel com a oferta; a Credencial Escolar da mesma matrícula fica "Revogada" com o motivo "Certificado de Conclusão emitido".
- [ ] **7.4 Resgatar.** Resgate a oferta do certificado como em 4.2. **Esperado:** "Recebida pela carteira".
- [ ] **7.5 Ver o certificado.** Na carteira, clique em "Ver" no Certificado de Conclusão. **Esperado:** dados com rótulos (CPF `700.001.553-57`, data de conclusão em dd/mm/aaaa), histórico em tabela, "Sem validade" e o JSON completo no bloco que abre e fecha.
- [ ] **7.6 Credencial do tipo errado.** No portal de serviços, gere o QR da **Biblioteca**. Na carteira, escolha o Certificado de Conclusão do Bryan e clique em "Apresentar". **Esperado:** "A credencial escolhida não atende ao pedido.", e o portal continua esperando.
- [ ] **7.7 Matrícula com certificado.** Na escola, escolha a **Escola Estadual Pajuçara**, clique em "Matrícula com certificado" e em "Gerar QR", e apresente. **Esperado:** a tela mostra a série concluída (9º ano), o ano letivo 2027 e sugere a 1ª série A (manhã). Confirme. **Esperado:** matrícula ativa de 2027 criada; a matrícula concluída e o certificado não mudam.

## 8. PDF e validação pública

- [ ] **8.1 Ver PDF.** Na página do Bryan, no certificado, clique em "Ver PDF". **Esperado:** abre em outra aba um A4 paisagem com nome, CPF formatado, nascimento, conclusão, histórico, emissor (texto fixo do modelo, sem "emitido em", S35) e um QR com o endereço `http://localhost:5174/validar/<id>`, em que o id é o `credentialId` (`did:rcw:…`, S36). O PDF é do Sunbird (wkhtmltopdf) e só existe depois do resgate: antes dele, "Ver PDF" não aparece (e a api responde 409).
- [ ] **8.2 Baixar PDF.** Clique em "Baixar PDF". **Esperado:** baixa `certificado-2026-000093.pdf`.
- [ ] **8.3 Validar pelo QR.** Abra o endereço impresso no PDF (ou leia o QR com o celular na mesma rede, se a porta estiver acessível). **Esperado:** "Certificado válido", com nome, escola, série, ano e data de conclusão, e o CPF mascarado `***.001.553-**`. Nascimento e notas não aparecem.
- [ ] **8.4 Id inexistente.** Abra http://localhost:5174/validar/00000000-0000-0000-0000-000000000000. **Esperado:** "Certificado não encontrado", sem dados.
- [ ] **8.5 Baixar a credencial.** Na Carteira de teste, abra o Certificado de Conclusão do Bryan e clique em "Baixar credencial". **Esperado:** a página mostra a data de conclusão e "Sem validade", e baixa `70000155357-CertificadoConclusao.credencial.json`, sem chave privada.
- [ ] **8.6 Validar pelo arquivo.** Em http://localhost:5174/validar, envie o arquivo baixado. **Esperado:** "Certificado válido".
- [ ] **8.7 Arquivo adulterado.** Copie o arquivo, troque o `nomeCompleto` num editor e envie a cópia. **Esperado:** "Certificado não reconhecido", sem dados.
- [ ] **8.8 Arquivo inválido.** Envie um arquivo de texto qualquer. **Esperado:** "O arquivo não é uma credencial.", sem chamar a api.
- [ ] **8.9 Revogar o certificado.** Na página do Bryan, clique em "Revogar" no certificado, informe um motivo e confirme. **Esperado:** "Ver PDF" e "Baixar PDF" somem; o endereço do QR mostra "Certificado revogado em <data>"; o arquivo baixado mostra "Certificado revogado".
- [ ] **8.10 Verificador fora do ar.** Pare o credentials-service (`docker compose -f infra/docker-compose.yml stop credential`), envie o arquivo baixado e depois suba de novo (`start credential`, depois `restart gateway`). **Esperado:** "Não foi possível confirmar a situação do certificado.", nunca "válido".

## 9. Emissão em lote

- [ ] **9.1 Lote de certificados.** Na aba Emissões, clique em "Emitir certificados em lote (N)". **Esperado:** N é 143 (as 19 conclusões de 2025 e as 124 de 2026; o Bryan volta a contar porque o certificado dele foi revogado em 8.9). O lote passa de "na fila" a "concluído", com a barra de progresso.
- [ ] **9.2 Lote escolar.** Clique em "Emitir em lote (N)". **Esperado:** lote concluído com N emitidas; o botão fica com N igual a 0 e desabilitado.
- [ ] **9.3 Detalhes.** Num lote com ignoradas ou falhas, clique em "Ver detalhes". **Esperado:** aluno, matrícula, situação e mensagem de cada item.
- [ ] **9.4 Emissão automática.** Ligue a chave "Emissão automática" e cadastre uma nova matrícula pela escola (como em 6.7, com outro CPF válido, por exemplo `153.509.460-56`). **Esperado:** aparece um lote de origem "Automática" com essa matrícula. Desligue a chave no fim.

## 10. Encerramento

- [ ] **10.1 Zerar.** No Hub, "Zerar dados". **Esperado:** recusado enquanto houver lote em andamento; aceito depois.
- [ ] **10.2 Carteira desligada.** Troque para `CARTEIRA_TESTE=0` no `poc/.env` e reinicie a api. **Esperado:** http://localhost:5174/carteira-teste mostra "Carteira de teste desligada nesta api.", sem campos nem botões. Volte para `CARTEIRA_TESTE=1` e reinicie.
- [ ] **10.3 Testes automatizados.** Em `poc/`, `npm run verificar` passa.

## Observações

| Caso | O que aconteceu | Data |
|---|---|---|
| | | |
