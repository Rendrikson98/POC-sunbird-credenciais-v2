# 0007. Processamento em segundo plano na api

- Status: aceita
- Data: 10/12/2026

## Contexto

A emissão em lote da Credencial Escolar cria uma oferta no Sunbird RC por matrícula: a api chama o oid4vc-service, que monta a oferta. Para as 531 matrículas ativas do exemplo, a secretaria não pode esperar a resposta de uma requisição HTTP. O recebimento também muda sozinho: uma oferta vira "recebida" quando a carteira resgata, sem ninguém abrir a página do aluno.

A ADR 0006 deixou a varredura periódica para esta atividade. Até aqui, a situação só mudava quando a tela ou a api lia a emissão.

## Decisão

1. **A fila fica no banco.** Cada lote é uma linha em `lote_emissao`, e cada matrícula do lote é uma linha em `item_lote_emissao`. A situação de lote e item está no banco, então a tela lê o andamento de qualquer lugar.

2. **O processamento roda dentro do processo da api.** Um processador processa um lote por vez, em ordem de criação. Dentro do lote, até 4 emissões rodam ao mesmo tempo. Cada item chama a emissão individual (`emitirCredencialEscolar`), a mesma usada pelo botão de cada aluno.

3. **Recuperação ao iniciar.** Ao subir, a api marca como `falha` ("Processamento interrompido.") os itens pendentes de lotes que não terminaram, e conclui esses lotes. Assim, reprocessar as falhas retoma o trabalho.

4. **Varredura do recebimento com `setTimeout` encadeado.** A cada `VARREDURA_RECEBIMENTO_MS` (padrão 30000; 0 desliga), a api consulta o credentials-service por tags para cada emissão `ofertada` (a mesma leitura da ADR 0006, decisão 5) e atualiza para `recebida` ou `expirada`. A próxima rodada só é agendada depois que a atual termina, então as rodadas nunca se sobrepõem. Não usamos `setInterval`, que empilharia rodadas se uma demorasse mais que o intervalo.

Alternativas descartadas:
- **Fila externa** (Redis com BullMQ, por exemplo): mais uma peça de infraestrutura para rodar e manter, sem ganho para uma POC com uma instância.
- **Processo separado de worker**: exige compartilhar configuração, dependências e a conexão com o Sunbird RC entre dois processos, pelo mesmo motivo.

## Consequências

- **Uma instância da api.** Dois processos rodariam o mesmo lote duas vezes. A POC assume uma instância só.
- **Parar a api interrompe o lote.** Os itens não emitidos viram `falha` na próxima subida. O reprocessamento os emite de novo, e as matrículas já emitidas não são tocadas.
- **Varredura em sequência.** Cada oferta consultada custa uma chamada local ao credentials-service. Com 407 ofertas pendentes, uma rodada levou ~1,3 s, medido na POC. Para milhares de ofertas, a rodada ficaria longa; nesse caso, a varredura precisaria de lotes ou de paralelismo.
- **Ofertas pendentes se perdem ao reiniciar o oid4vc-service.** As ofertas ficam em memória (`SESSION_STORE: memory`), e o lote não as refaz: a matrícula já marcada como emitida precisa de emissão nova, pela tela do aluno.
- **Sem garantia entre reinícios.** Não há retentativa automática. Quem precisa de uma falha de novo usa "Reprocessar falhas" na tela.
