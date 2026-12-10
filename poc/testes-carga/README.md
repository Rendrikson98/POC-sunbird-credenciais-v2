# Testes de carga (k6) da POC Sunbird

Repetem os testes da gestão escolar da POC Inji, com os mesmos cenários, perfis, durações, taxas e limites, para comparar as duas plataformas. As decisões e as diferenças estão em [DECISOES.md](DECISOES.md); os números, em [RESULTADOS.md](RESULTADOS.md).

Rode tudo a partir desta pasta (`poc/testes-carga/`).

## Pré-requisitos

- k6 (v2.4 testado). No Windows: `C:\Program Files\k6\k6.exe`. O `executar.sh` também procura o k6 no `PATH`.
- Node 22, com `npm install` já feito em `poc/` (o seed das carteiras usa `tsx` e a carteira de teste da api).
- POC no ar:
  - containers do projeto compose `poc-sunbird`: identity, credential-schema, credential, oid4vc, Vault, gateway e os dois Postgres;
  - api em `127.0.0.1:4100`. Para a medida, rode a api sem o modo watch (`cd apps/api && npx tsx --env-file-if-exists=../../.env src/main.ts`). Se a 4100 já tiver outra api, suba a sua em outra porta com `API_PORTA=4101` e use `API_URL=http://127.0.0.1:4101` (e `API_PORTA=4101` para o monitor) nos comandos abaixo.
- `CARTEIRA_TESTE` é opcional: o seed das carteiras usa o adaptador direto, e os cenários não chamam as rotas `/carteira-teste`.

  A tela não é necessária.
- Bash (Git Bash no Windows) para `executar.sh` e `plano.sh`.

O seed **zera a base da POC** e desliga a emissão automática.

## Preparar os dados (seed)

```bash
node seed/seed.mjs --alunos 5000 --concluintes 5000   # base de carga (20000/20000 no pico)
npx tsx seed/carteiras-g3.ts                           # 50 carteiras do G3 (resgata as primeiras ofertas)
```

- **`seed.mjs`:**
  - gera as planilhas sintéticas (CPFs válidos com prefixo `9`) e envia pela api;
  - emite as ofertas da Credencial Escolar em lote;
  - grava `.dados/seed.json`.

  Use `--sem-escolar` para pular as ofertas (G2 e G5 não precisam delas).
- **`carteiras-g3.ts`:** resgata as 50 primeiras ofertas com a carteira de teste, confere que cada credencial é do aluno da oferta e grava `.dados/carteiras-g3.json` (credencial, `did:jwk` e chave do titular). A JWT-VP é assinada no k6 (DECISOES.md, C02).
- **Ofertas de uso único:** cada execução do G1 consome ofertas, então semeie de novo antes de repetir. G2 e G5 consomem os concluintes.

## Rodar um cenário

```bash
bash executar.sh g1 carga                 # monitor + k6 + log; devolve o código do k6 (99 = limite violado)
bash executar.sh g5 carga DURACAO=10m     # variáveis extras no formato VAR=valor
k6 run cenarios/g3.js                     # direto, perfil smoke
```

| Cenário | O que mede | Antes de rodar |
|---|---|---|
| `g1` | resgate da Credencial Escolar pela carteira, pelo gateway (confere o CPF da credencial) | seed + carteiras |
| `g2` | lote de Certificados de Conclusão até concluir | seed (concluintes) |
| `g3` | pedido do portal de serviços (Transporte escolar) criado pela api, apresentação JWT-VP e conclusão na api | seed + carteiras |
| `g4` | validação por id, validação pelo arquivo e PDF nativo do certificado | depois do `g2` |
| `g5` | leituras das telas do módulo de credenciais durante um lote | seed (concluintes) |
| `m1` | G3 `pico` com um lote de 5.000 ao mesmo tempo | seed + carteiras |
| `m2` | G1 + G3 juntos por 30 min (`soak`) | seed + carteiras |

**Variáveis:**
- `PERFIL`: `smoke` (padrão), `carga`, `pico`, `estresse` ou `soak`;
- `TAXA` ou `TAXA_<FLUXO>`, `DURACAO`, `SUBIDA` e `VUS_MAX`: ver `lib/perfis.js`;
- `G3_CARTEIRAS` (50) e `G4_CERTS` (50);
- `API_URL` (127.0.0.1:4100), `CAMINHO=gateway|direto`, `GATEWAY_HOST` (127.0.0.1:8444) e `OID4VC_URL` (127.0.0.1:3500, só no caminho direto): ver `lib/http.js`;
- `API_PORTA`: porta da api para o monitor (4100).

## Plano completo

```bash
PLANO_ENSAIO=1 bash plano.sh    # mostra os passos sem executar
bash plano.sh                   # blocos A, B, D e E (horas); bash plano.sh A só o bloco A
```

- **Blocos:**
  - A: base de 5.000; G1, G3, G2 e G4 em `carga`; G4 em `pico` e `estresse`; G3 em `estresse`;
  - B: G5 `carga`;
  - D: base de 20.000; G1, G3 e G2 em `pico`, G1 em `estresse` e G5 em `pico`;
  - E: M1 e M2.
- **Falhas:** uma execução que falha fica registrada em `resultados/plano-<data>.log` e o plano segue. Se um seed falha, as execuções que dependem dele são puladas.

## Resultados

Cada execução deixa em `resultados/` (fora do git) o log, o resumo `.txt` e `.json` e o CSV do monitor (`monitor-<cenario>-<perfil>-*.csv`). Os números consolidados vão para `RESULTADOS.md`, ao lado dos da POC Inji.

## Estrutura

- `lib/`:
  - `perfis.js`, `fluxo.js`, `resumo.js`, `jwt.js`, `fase.js` e `duracao-padrao.js`: copiados da POC Inji;
  - `http.js`: bases da api e do gateway `emissor.sunbird.test`;
  - `carteira.js`: OID4VCI e OID4VP (JWT-VP);
  - `verificador.js`: pedido do portal de serviços criado pela api;
  - `poc.js`: rotas da api.
- `cenarios/`: um arquivo por cenário.
- `seed/`: `seed.mjs` (com `seed.test.mjs`, rode com `node --test seed/seed.test.mjs`) e `carteiras-g3.ts`.
- `monitor/coletar.mjs`, `executar.sh` e `plano.sh`.
