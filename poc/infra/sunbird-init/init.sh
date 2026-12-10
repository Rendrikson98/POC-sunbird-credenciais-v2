#!/bin/sh
# Cria o DID do emissor se faltar. Idempotente.
DID=did:web:emissor.sunbird.test
I=http://identity:3332
i=0
until curl -sf "$I/health" >/dev/null; do
  i=$((i+1)); [ "$i" -gt 60 ] && { echo "identity nao saudavel"; exit 1; }
  sleep 2
done
if curl -sf "$I/did/resolve/$DID" | grep -q "\"id\":\"$DID\""; then
  echo "DID ja existe"; exit 0
fi
curl -sf -X POST "$I/did/generate" -H 'Content-Type: application/json' \
  -d "{\"content\":[{\"method\":\"web\",\"id\":\"$DID\",\"alsoKnownAs\":[],\"services\":[]}]}" >/dev/null || { echo "falha ao gerar DID"; exit 1; }
curl -sf "$I/did/resolve/$DID" | grep -q "\"id\":\"$DID\"" || { echo "DID nao resolve apos gerar"; exit 1; }
echo "DID criado"
