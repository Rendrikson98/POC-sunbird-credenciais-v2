#!/bin/sh
# Roda a cada subida: inicializa, destrava e prepara o Vault. Idempotente.
# shortcut: chave de unseal e root token em volume local sem protecao; aceitavel so na POC.
export VAULT_ADDR=http://vault:8200
CHAVES=/vault-chaves/init.json
TOKEN_IDENTITY=poc-sunbird-identity

# vault status: 0 destravado, 2 selado, 1 sem resposta
i=0
while true; do
  vault status >/dev/null 2>&1; rc=$?
  [ "$rc" = 0 ] || [ "$rc" = 2 ] && break
  i=$((i+1)); [ "$i" -gt 60 ] && { echo "vault nao respondeu"; exit 1; }
  sleep 2
done

if vault status -format=json | grep -q '"initialized": *false'; then
  echo "inicializando vault"
  vault operator init -key-shares=1 -key-threshold=1 -format=json > "$CHAVES.tmp" || exit 1
  mv "$CHAVES.tmp" "$CHAVES"
fi
[ -s "$CHAVES" ] || { echo "vault inicializado mas sem $CHAVES"; exit 1; }

CHAVE=$(grep -A1 '"unseal_keys_b64"' "$CHAVES" | tail -1 | sed 's/.*"\([^"]*\)".*/\1/')
ROOT=$(grep '"root_token"' "$CHAVES" | sed 's/.*: *"\([^"]*\)".*/\1/')

if vault status -format=json | grep -q '"sealed": *true'; then
  echo "destravando vault"
  vault operator unseal "$CHAVE" >/dev/null || exit 1
fi

export VAULT_TOKEN="$ROOT"
vault secrets list | grep -q '^kv/' || vault secrets enable -path=kv kv-v2 || exit 1
vault token lookup "$TOKEN_IDENTITY" >/dev/null 2>&1 || \
  vault token create -id="$TOKEN_IDENTITY" -policy=root -orphan -ttl=0 >/dev/null || exit 1
echo "vault pronto"
