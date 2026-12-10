# Resultados dos testes de carga (k6): POC Sunbird × POC Inji

Consolidação das execuções válidas de 10/12/2026, com a coluna da POC Inji ao lado.
- **Fontes:**
  - Sunbird: resumos `resultados/*.txt` e `.json` desta pasta (fora do git) e os CSV do monitor;
  - Inji: `Poc-Inji/poc/testes-carga/RESULTADOS.md`, de 06/12/2026.

  Nada foi recalculado.
- **Método:** decisões e diferenças entre as POCs em [DECISOES.md](DECISOES.md); como rodar em [README.md](README.md).

## Ambiente

- **Máquina:** a mesma das execuções da POC Inji (notebook Windows 11, 8 núcleos lógicos, 16 GB).
- **O que rodou junto:**
  - o k6;
  - a api da POC Sunbird com `tsx` **sem watch**, na **porta 4101**: a 4100 estava ocupada por um `tsx watch` de desenvolvimento, ocioso, que continuou fazendo a sua varredura do recebimento no mesmo banco (DECISOES.md, C08);
  - os containers do projeto `poc-sunbird`: identity, credential-schema, credential, oid4vc, Vault, gateway, `poc-sunbird-db` (Postgres do Sunbird) e `postgres-sunbird` (domínio da POC);
  - a stack `poc-inji` ligada e ociosa, fora do monitor.

  Nenhum serviço tem ajuste de desempenho. Os números servem para comparar e achar gargalos, não para dimensionar produção (D12).
- **Interrupção:** o computador reiniciou durante o bloco A, no `g3 estresse`. A execução interrompida foi descartada, e o `g3 estresse` e os blocos B, D e E rodaram depois, com a stack Sunbird restaurada (S40). G1, G3, G2 e G4 em `carga`, G4 `pico` e G4 `estresse` são de antes do reinício. Nenhum serviço Sunbird caiu por causa da carga.
- **Versões e modelo:** k6 v2.4.0; chegada por taxa (D04); limites de D08; durações iguais às da POC Inji (`plano.sh`).
- **Legenda:**
  - **p95** em ms do fluxo inteiro (`fluxo_*_ms`);
  - **sucesso** = `fluxo_*_ok`; **falha HTTP** = `http_req_failed`;
  - ✓ aprovado, ✗ reprovado, "n/a" = estresse sem limite.
- **Comparação entre os fluxos das POCs (DECISOES.md):**
  - o G3 do Sunbird cria o pedido pela api (dentro da medida) e apresenta JWT-VP; o do Inji cria a sessão direto no Verify e apresenta `ldp_vp` com Data Integrity;
  - o G4 do Sunbird só valida e gera PDF depois do resgate; o PDF é nativo (wkhtmltopdf);
  - o G1 e o G2 têm o mesmo fluxo nos dois lados, mas outro emissor.

## Bloco A: base com 5.000 alunos e 5.000 concluintes

| Cenário / perfil | Taxa alvo | Sunbird: req. | Sunbird: p95 (ms) | Sunbird: sucesso / falha HTTP | Sunbird | Inji: p95 (ms) | Inji: sucesso / falha HTTP | Inji |
|---|---|---:|---:|---|:--:|---:|---|:--:|
| G1 resgate / carga | 4,3/s | 7.115 | 132 | 100,00% / 0,00% | ✓ | 148 | 100,00% / 0,00% | ✓ |
| G3 verificação / carga | 5/s | 6.596 | 62 | 100,00% / 0,00% | ✓ | 315 | 100,00% / 0,00% | ✓ |
| G2 lote de certificados / carga | lote de 5.000 | 44 | lote: 44,9 s | 100,00% / 0,00% | ✓ | lote: 38,0 s | 100,00% / 0,00% | ✓ |
| G4 validação por id / carga | 2/s | 1.951 (os 3 fluxos) | 279 | 100,00% / 0,00% | ✓ | 35 | 100,00% | ✓ |
| G4 validação pelo arquivo / carga | 2/s | (acima) | 315 | 100,00% | ✓ | 228 | 100,00% | ✓ |
| G4 PDF / carga | 1/s | (acima) | 655 | 100,00% | ✓ | 33 | 100,00% | ✓ |
| G4 / pico | 5 val/s + 3 PDF/s | 4.444 | val 684; arquivo 1.166; PDF 1.019 | 99,94% / 100% / 100%; falha HTTP 0,00% | ✗ arquivo > 1 s | val 38; arquivo 254; PDF 39 | 100,00% / 0,00% | ✓ |
| G4 / estresse | até 20 val/s + 10 PDF/s | 14.378 | val 10.018; arquivo 12.262; PDF 30.018 | 54,04% / 59,52% / 62,49%; falha HTTP 22,29% | n/a | val 70; arquivo 584; PDF 60 | 100,00% / 0,00% | n/a |
| G3 verificação / estresse | até 50/s | 57.952 | 6.704 | 99,47% / 0,13% | n/a | 38.313 | 94,89% / 1,02% | n/a |

Detalhes do Sunbird:

- **G1 carga:**
  - 1.419 resgates (3,94/s contando a subida), média de 94 ms, p99 de 159 ms, máximo de 224 ms;
  - `g1_credencial_trocada` = 0: cada carteira recebeu a credencial do próprio aluno;
  - os 20 resgates da amostra já constavam como recebidos ao fim do teste.
- **G3 carga:** 1.649 apresentações, média de 44 ms, p99 de 84 ms, nenhuma recusa. É cerca de 5 vezes mais rápido que o Inji (JWT-VP ES256 contra Data Integrity com JSON-LD). Dentro dessa medida entra a criação do pedido pela api.
- **G2 carga:** 5.000 certificados em 44,9 s, **6.687 certificados/min** (111/s), 0 falhas; extrapolação linear para 730 mil: 1,8 h com os 4 trabalhadores. Inji: 7.887/min.
- **G4 carga:** o PDF nativo (wkhtmltopdf) é o fluxo mais lento, com média de 546 ms e p95 de 655 ms (Inji: 33 ms, desenhado na api com `pdf-lib`). A validação por id é ~8 vezes mais lenta que a do Inji, porque confere assinatura e situação no credentials-service.
- **G4 pico:** a validação pelo arquivo passou de 1 s (p95 de 1.166 ms), com o credentials-service em 188% de CPU.
- **G4 estresse:** a 20 validações/s + 10 PDF/s o credentials-service chegou a 220% de CPU e 455 MB, e 22% das requisições falharam. A validação por id devolveu `indeterminado` (falha fechada, nunca `valido`).
- **G3 estresse:**
  - vazão de ~24 apresentações/s, com 509 iterações descartadas por falta de VU;
  - p95 de 6,7 s e 99,47% de sucesso, contra 38 s e 94,89% do Inji (que saturou em ~14/s);
  - credentials-service em 167% de CPU e 527 MB. O oid4vc recusou algumas apresentações com HTTP 403 `embedded VC signature invalid` mesmo com a credencial íntegra (achado 4).
- **Seed de 5.000 + 5.000:** 58 s a 67 s, incluindo as 5.000 ofertas (Inji: 56 s). Mais 50 resgates para as carteiras do G3.

## Bloco B: G5 (operadores navegando durante o lote)

| Cenário / perfil | Taxa alvo | Sunbird | Inji |
|---|---|:--:|:--:|
| G5 leituras / carga (`DURACAO=10m`) | 10/s durante lote de 5.000 | ✓ p95 207 ms, 100,00%, falha HTTP 0,00%; lote terminou em 55 s | ✓ p95 177 ms, 100,00%; lote em 52 s |

## Bloco D: base com 20.000 alunos e 20.000 concluintes

| Cenário / perfil | Taxa alvo | Sunbird | Inji |
|---|---|:--:|:--:|
| G1 resgate / pico | 13/s | ✓ p95 205 ms; 100,00%; 4.094 resgates; 0 credenciais trocadas | ✓ p95 254 ms; 99,95% (2 credenciais de outro aluno) |
| G3 verificação / pico | 15/s | ✓ p95 90 ms; 100,00% | ✗ p95 5.953 ms |
| G2 lote de certificados / pico | lote de 20.000 | ✓ 20.000 em 210,5 s (5.702/min), 0 falhas | ✓ 20.000 em 168,6 s (7.119/min) |
| G1 resgate / estresse (base 20.000) | até 45/s | n/a: p95 60.059 ms; 58,03% de sucesso; falha HTTP 8,11%; 7.993 iterações descartadas; 0 credenciais trocadas | n/a: p95 3.088 ms; 39,40% (346 credenciais trocadas) |
| G5 leituras / pico (`DURACAO=40m`) | 30/s durante lote de 20.000 | ✗ p95 6.234 ms; 9,19% de sucesso; falha HTTP 66,39%; lote parou em 511 emitidos (achado 3) | ✗ p95 6.278 ms; 11,86%; lote parou em 715 |

Detalhes do Sunbird:

- **G1 estresse:** a 45 resgates/s o gargalo é a emissão no credentials-service (331% de CPU, 459 MB) e no oid4vc (175%). As falhas são `request timeout` em `/oid4vc/credential` (60 s). Vazão de ~8 resgates/s. Em nenhuma das 5.282 iterações a credencial veio de outro aluno.
- **G5 pico:** as leituras a 30/s sobre 40.000 alunos esgotaram o pool de conexões da api com o `postgres-sunbird`, que chegou a 935% de CPU (HTTP 500 "timeout exceeded when trying to connect"). O lote parou em 511 de 20.000. Depois do teste ele ficou `em_andamento` e só saiu disso ao reiniciar a api, que marcou os 19.489 restantes como falhas (achado 3). É o mesmo comportamento do Inji, porque o código da api é o mesmo.

## Bloco E: carga mista

| Cenário | Sunbird | Inji |
|---|:--:|---|
| M1 (G3 pico + lote de 5.000) | ✓ G3 p95 169 ms (durante o lote 231; depois 108); lote em 79,8 s | ✓ G3 p95 1.485 ms (durante o lote 2.361; depois 814); lote em 82,0 s |
| M2 soak (G1 + G3), 30 min | ✓ sem deriva (G1 0,98x; G3 0,99x); G1 p95 170 ms; G3 p95 119 ms; 100,00%; falha HTTP 0,00% | ✓ sem deriva (G1 1,07x; G3 1,06x); 100,00% |

## Recursos (pico de CPU e memória por execução, Sunbird)

CPU em % de um núcleo (100 = 1 núcleo); memória é o máximo observado. `PG Sunbird` = `poc-sunbird-db`; `PG POC` = `postgres-sunbird`.

| Execução | oid4vc | credential | identity | schema | Vault | gateway | PG Sunbird | PG POC | api (Node) |
|---|---|---|---|---|---|---|---|---|---|
| G1 carga | 23% / 116 MB | 112% / 150 MB | 41% / 151 MB | 6% / 80 MB | 6% / 130 MB | 4% / 17 MB | 60% / 98 MB | 34% / 86 MB | 29% / 221 MB |
| G3 carga | 57% / 117 MB | 102% / 157 MB | 14% / 109 MB | 1% / 80 MB | 1% / 131 MB | 3% / 18 MB | 65% / 95 MB | 24% / 66 MB | 29% / 137 MB |
| G2 carga | 62% / 123 MB | 77% / 124 MB | 0% / 109 MB | 56% / 93 MB | 1% / 123 MB | 0% / 16 MB | 79% / 94 MB | 97% / 95 MB | 68% / 235 MB |
| G4 carga | 7% / 123 MB | 149% / 175 MB | 38% / 142 MB | 7% / 93 MB | 4% / 133 MB | 4% / 17 MB | 62% / 94 MB | 11% / 80 MB | 24% / 152 MB |
| G4 pico | 11% / 101 MB | 188% / 273 MB | 41% / 140 MB | 7% / 81 MB | 3% / 135 MB | 8% / 22 MB | 60% / 98 MB | 17% / 80 MB | 22% / 150 MB |
| G4 estresse | 9% / 103 MB | 220% / 455 MB | 21% / 140 MB | 8% / 85 MB | 2% / 136 MB | 12% / 30 MB | 61% / 110 MB | 21% / 85 MB | 25% / 168 MB |
| G3 estresse | 75% / 276 MB | 167% / 527 MB | 45% / 147 MB | 21% / 75 MB | 6% / 114 MB | 36% / 58 MB | 41% / 89 MB | 21% / 48 MB | 31% / 204 MB |
| G5 carga | 61% / 245 MB | 55% / 495 MB | 13% / 147 MB | 58% / 89 MB | 3% / 116 MB | 0% / 50 MB | 45% / 92 MB | 232% / 82 MB | 64% / 250 MB |
| M1 pico | 168% / 434 MB | 154% / 378 MB | 25% / 155 MB | 50% / 89 MB | 7% / 196 MB | 21% / 50 MB | 111% / 147 MB | 88% / 234 MB | 54% / 215 MB |
| M2 soak | 157% / 410 MB | 84% / 226 MB | 50% / 167 MB | 11% / 82 MB | 11% / 236 MB | 6% / 48 MB | 97% / 186 MB | 31% / 210 MB | 21% / 152 MB |
| G1 pico (D) | 107% / 254 MB | 119% / 189 MB | 90% / 278 MB | 9% / 93 MB | 15% / 156 MB | 15% / 52 MB | 60% / 113 MB | 12% / 118 MB | 26% / 375 MB |
| G3 pico (D) | 55% / 257 MB | 107% / 307 MB | 26% / 154 MB | 8% / 92 MB | 2% / 157 MB | 12% / 51 MB | 84% / 115 MB | 67% / 133 MB | 33% / 163 MB |
| G2 pico (D) | 116% / 351 MB | 38% / 159 MB | 4% / 152 MB | 53% / 104 MB | 3% / 147 MB | 0% / 48 MB | 75% / 115 MB | 173% / 206 MB | 69% / 350 MB |
| G1 estresse (D) | 175% / 406 MB | 331% / 459 MB | 130% / 366 MB | 19% / 92 MB | 21% / 197 MB | 19% / 54 MB | 91% / 136 MB | 68% / 166 MB | 23% / 457 MB |
| G5 pico (D) | 68% / 387 MB | 42% / 177 MB | 35% / 156 MB | 24% / 90 MB | 11% / 204 MB | 0% / 46 MB | 81% / 148 MB | 935% / 365 MB | 55% / 198 MB |

Na POC Inji, Certify e Verify (Java) ficaram em ~0,8 a 1,4 GB (Certify) e 1,4 a 3,3 GB (Verify). Aqui o maior container foi o credentials-service, com 527 MB, e nenhum serviço passou de 0,5 GB.

## Achados

1. **O desempenho no caminho comum é melhor que o do Inji, e cai de lado diferente no extremo.** G1, G3, M1 e M2 passam folgados: o G3 é de 5 a 60 vezes mais rápido (p95 de 62 ms em `carga`; de 90 ms em `pico`, onde o Inji passou do limite). Memória: sem JVM, nenhum container passou de 0,5 GB.
2. **O credentials-service é o gargalo do Sunbird**, onde o Inji tem o Verify:
   - ele vai a 112% de CPU só pela varredura do recebimento no G1 (uma busca por tags por oferta pendente, a cada 30 s), a 188% a 220% no G4 e a 331% no G1 `estresse`;
   - no G4, o PDF nativo (wkhtmltopdf) é o fluxo mais lento em `carga` (p95 de 655 ms contra 33 ms do Inji), e a validação pelo arquivo reprova o limite de 1 s já em `pico` (1.166 ms);
   - no `estresse` do G4, a validação por id responde `indeterminado` (falha fechada) e 22% das requisições falham, enquanto o Inji passou a mesma carga sem falhas.
3. **Lote para quando o banco da api se esgota (igual ao Inji):** no G5 `pico`, as leituras sobre 40.000 alunos esgotaram o pool da api (`postgres-sunbird` a 935% de CPU), o lote de certificados parou em 511 de 20.000 e ficou `em_andamento` sem erro visível. Reiniciar a api o concluiu marcando 19.489 como falha. É defeito do código comum da api (herdado do Inji), não do Sunbird.
4. **Recusas falsas sob estresse no oid4vc:** no G3 `estresse`, algumas apresentações de credenciais íntegras receberam HTTP 403 `embedded VC signature invalid` (as checagens de titular, nonce e audiência estavam OK). A verificação da assinatura da credencial falha quando o credentials-service e o identity estão saturados, e o resultado é falso negativo, não aceite indevido.
5. **Credencial de outro aluno: não aconteceu.** Foram conferidos o CPF de todo resgate do G1 (`g1_credencial_trocada` = 0 em `carga`, `pico`, `estresse` e M2, até 45 resgates/s tentados e ~8/s completados), das 50 carteiras do G3 em cada seed e dos 50 resgates do G4. Diferente do Certify do Inji (14 em ~1.200 a 20/s), o oid4vc-service não trocou nenhuma credencial.
6. **Sem deriva no soak:** em 30 min de G1 + G3 o p95 do último terço ficou em 0,98x (G1) e 0,99x (G3) do primeiro.
7. **Sem perda de ofertas:** os seeds de 20.000 feitos sobre as ofertas dos seeds anteriores não perderam nenhuma (o G1 `pico` e `estresse` não registraram `sem oferta` nem oferta não encontrada), ao contrário do cache de 20.000 do Certify no Inji (achado 5 de lá).
8. **Uma só falha de lote:** o G5 `pico` teve 1 falha de emissão (de 511) antes de o banco esgotar; fora isso, G2 em `carga`, `pico` e M1 emitiram 100% dos certificados.
9. **Lote ~15% mais lento que o do Inji:** 6.687 contra 7.887 cert/min (5.000) e 5.702 contra 7.119 (20.000), com o mesmo código e 4 trabalhadores: o custo extra é a chamada ao oid4vc (`POST /oid4vc/offer`) por certificado.

## A rodar

Nada. Todos os blocos (A, B, D e E) rodaram; o `g3 estresse` foi refeito depois do reinício.
