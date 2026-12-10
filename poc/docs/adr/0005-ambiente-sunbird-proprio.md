# 0005. Ambiente Sunbird próprio da POC

- Status: aceita
- Data: 10/12/2026

## Contexto

A POC precisa de um emissor Sunbird RC que sirva ao fluxo completo: credencial pre-authorized, `did:web` estável, HTTPS com domínio próprio e status list para revogação. Na v1 da POC Sunbird, o ambiente dependia de passos manuais: o Vault subia em modo dev, o DID era criado à mão e o `enable-v2.sh` tinha de rodar depois de cada reinício. Esses passos ficavam fora do compose e não eram repetíveis.

A POC Inji resolveu o mesmo problema com um compose próprio e um gateway HTTPS (ADR 0005 da POC Inji). A paridade entre as duas POCs exige o mesmo nível de automação, mas sem alterar o Sunbird RC, que está em `../sunbird-rc-core` no commit `4639085f`.

Os fatos levantados no código do Sunbird que definem o ambiente:
- identity, credential-schema e credentials usam Prisma e exigem um banco próprio já criado na partida;
- o identity guarda as chaves privadas no Vault, e os outros serviços dependem dele em cascata;
- `POST /did/generate` aceita um `id` literal (`did:web:emissor.sunbird.test`);
- o oid4vc-service usa `ISSUER_DID` como padrão; sem ele, gera um `did:rcw` novo a cada partida;
- `ENABLE_AUTH` ausente equivale a ligada;
- `WEB_DID_BASE_URL` precisa começar com `https://`.

## Decisão

1. **Compose próprio, com imagens construídas do commit fixado.** `poc/infra/docker-compose.yml` sobe o banco do Sunbird (`sunbird-db`, porta 5438), o Vault (8210), os serviços identity (3532), credential-schema (3533), credential (3100) e oid4vc-service (3500), e o gateway (8444). As imagens são `poc-sunbird/<serviço>:4639085f`, construídas por `infra/construir-imagens.sh`, que recusa o build se o `sunbird-rc-core` estiver em outro commit ou com a árvore suja. A tag `:local` da v1 não é reutilizada, porque não há garantia de qual commit ela contém.

2. **Vault com armazenamento em arquivo, init automático e token fixo (só POC).** O Vault roda `hashicorp/vault:1.13.3` com armazenamento em arquivo (`infra/vault/vault.hcl`). O `vault-init` roda a cada subida e é idempotente: inicializa o Vault na primeira vez, guarda a chave de unseal e o root token no volume `poc-sunbird-vault-chaves`, destrava o Vault quando ele está selado e cria um token órfão de id fixo `poc-sunbird-identity`, com policy `root` e sem expiração. O compose passa esse id ao identity, e assim o token não muda entre inicializações.
   - `shortcut: chave de unseal e root token em volume local, sem protecao; aceitavel so na POC, nunca em ambiente real.`

3. **DID do emissor criado por um init container.** O `sunbird-init` espera o identity ficar saudável e, se `GET /did/resolve/did:web:emissor.sunbird.test` não devolver o documento, chama `POST /did/generate` com esse `id`. Ele roda em toda subida e não faz nada quando o DID já existe. A criação do DID não fica no domínio: a api só consulta o DID (sonda de saúde).

4. **Gateway HTTPS com rotas administrativas fechadas.** O nginx (`infra/gateway/nginx.conf`) publica em `https://emissor.sunbird.test:8444` o `did:web` raiz (`/.well-known/did.json`), os metadados OID4VCI, as rotas da carteira (token, nonce, credential, deferred, notification, offer por GET, request-object e response) e os documentos públicos (contextos, `vct`, templates e status list por GET). Rotas administrativas (`POST /oid4vc/offer`, `/vp/request`, `/vp/status/`) respondem 403, e qualquer outra rota responde 404. Quem emite, consulta ou revoga credenciais é a api, pela rede interna do compose ou pela porta de cada serviço no host.

5. **Domínio próprio para o emissor.** O domínio é `emissor.sunbird.test` (S11). O certificado de teste é gerado por `infra/gerar-certificado.sh`, com o CN e o SAN do domínio.

## Consequências

- **Um comando sobe o ambiente.** Depois do build inicial, `docker compose -f infra/docker-compose.yml up -d` sobe o Vault, o DID e os serviços sem passo manual. O README documenta o reset do ambiente Sunbird sem `down -v`.
- **Chaves do emissor só se perdem com reset explícito.** O Vault e o banco do Sunbird são volumes separados do domínio. Reiniciar a máquina ou os containers mantém o DID e as chaves. Removê-los gera novas chaves, e credenciais emitidas antes deixam de verificar.
- **Primeira build demorada.** O credentials-service baixa o wkhtmltopdf, então o primeiro build leva vários minutos.
- **Vault fica selado depois de reiniciar o próprio Vault.** O `vault-init` não roda sozinho nesse caso; o README tem o comando para destravar.
- **O gateway expõe só o necessário.** Carteira e verificador usam o que está publicado; a api usa as portas do host, sem passar pelo gateway, como na POC Inji.
- **Achado: o oid4vc-service não tem lockfile.** O build instala as dependências sem versões fixadas, então o resultado depende da rede e pode mudar com o tempo. Se o build quebrar, a alternativa é a tag `:local` da v1, como registrado em `openspec/decisoes.md`.
- **Achado: `revocationListCredential` é um `did:rcw`, não uma URL (S15).** A status list só é lida pela rota própria `GET /credentials/status-list/:id`, que o gateway publica. O efeito em verificadores externos será medido na atividade 16. O Sunbird não é alterado para corrigir isso.
- **Root token em volume local.** Aceitável só na POC; se o ambiente for usado fora dela, o Vault precisa de auto-unseal e de tokens com escopo.
