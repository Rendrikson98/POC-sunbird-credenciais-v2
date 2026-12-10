#!/usr/bin/env bash
# Emissor parado (design D7): verifica a amostra em 4 estados e gera a matriz. Adaptado da POC Inji.
# Uso: bash executar.sh [--parar-em N]   (--parar-em N: simula Ctrl+C ao entrar no estado N, para testar o trap)
# Só para e religa credential, identity e gateway do projeto poc-sunbird; bancos, Vault, oid4vc e api ficam no ar.
PARAR_EM=""; [ "$1" = "--parar-em" ] && PARAR_EM="$2"
AQUI="$(cd "$(dirname "$0")" && pwd)"
INFRA="$(cd "$AQUI/../../../poc/infra" && pwd)"
API="${API_URL:-http://127.0.0.1:4101}"
dc() { (cd "$INFRA" && docker compose -f docker-compose.yml "$@"); }

# DID pelo gateway (o nginx guarda o IP antigo dos serviços, S25) e api da POC
espera_saude() {
  for _ in $(seq 1 60); do
    curl -fs -m3 --cacert "$INFRA/certs/cert.pem" --resolve emissor.sunbird.test:8444:127.0.0.1 https://emissor.sunbird.test:8444/.well-known/did.json >/dev/null \
      && curl -fs -m3 "$API/saude" | grep -q '"estado":"ok"' && return 0
    sleep 5
  done
  echo "AVISO: DID/gateway ou api não responderam a tempo" >&2; return 1
}

LIMPO=0
limpar() {
  [ "$LIMPO" = 1 ] && return; LIMPO=1
  echo ">> limpeza: religando identity, credential e gateway"
  dc start identity credential gateway
  dc restart gateway
  espera_saude && echo ">> DID e /saude respondendo"
  echo ">> estado final:"; dc ps -a identity credential oid4vc-service gateway
}
trap limpar EXIT
trap 'limpar; exit 130' INT TERM

estado() {
  echo "=== estado $1 ==="
  [ "$PARAR_EM" = "$1" ] && { echo ">> simulando Ctrl+C no estado $1"; kill -INT $$; sleep 5; }
  (cd "$AQUI" && node verificar-estado.mjs "$1") || echo "ERRO no estado $1"
}

espera_saude || exit 1
(cd "$AQUI" && node verificar-estado.mjs snapshot) || exit 1
estado 1
dc stop credential; estado 2
dc stop identity gateway; estado 3
estado 4            # mesmos serviços parados; verificador externo usa o cache
(cd "$AQUI" && node matriz.mjs)
