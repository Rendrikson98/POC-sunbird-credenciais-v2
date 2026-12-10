#!/usr/bin/env bash
# Constroi as imagens do Sunbird RC a partir do commit fixado (decisao 5 da change infra-sunbird).
# Recusa se o sunbird-rc-core estiver em outro commit ou com alteracoes nao commitadas.
set -eu

DIR_SCRIPT="$(cd "$(dirname "$0")" && pwd)"
SUNBIRD_DIR="${SUNBIRD_DIR:-$DIR_SCRIPT/../../../sunbird-rc-core}"
COMMIT_ESPERADO="${COMMIT_ESPERADO:-4639085f432ddca05488e396328d2cbef3b64da8}"

if ! COMMIT_ATUAL="$(git -C "$SUNBIRD_DIR" rev-parse HEAD 2>/dev/null)"; then
  echo "ERRO: $SUNBIRD_DIR nao e um repositorio git (defina SUNBIRD_DIR)." >&2
  exit 1
fi

if [ "$COMMIT_ATUAL" != "$COMMIT_ESPERADO" ]; then
  echo "ERRO: sunbird-rc-core esta em $COMMIT_ATUAL, esperado $COMMIT_ESPERADO." >&2
  exit 1
fi

if [ -n "$(git -C "$SUNBIRD_DIR" status --porcelain)" ]; then
  echo "ERRO: $SUNBIRD_DIR tem alteracoes nao commitadas. Limpe a arvore antes de construir." >&2
  exit 1
fi

echo "sunbird-rc-core em $COMMIT_ATUAL, arvore limpa. Construindo imagens..."
docker compose -f "$DIR_SCRIPT/docker-compose.yml" build identity credential-schema credential oid4vc-service
