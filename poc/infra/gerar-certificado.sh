#!/usr/bin/env bash
# Gera o certificado de teste de emissor.sunbird.test em infra/certs/ usando alpine/openssl
# em container (nao exige openssl no host). Se os arquivos ja existem, nao faz nada.
set -eu

DIR_SCRIPT="$(cd "$(dirname "$0")" && pwd)"
DIR_CERTS="$DIR_SCRIPT/certs"

if [ -f "$DIR_CERTS/cert.pem" ] && [ -f "$DIR_CERTS/key.pem" ]; then
  echo "Certificado ja existe em $DIR_CERTS (cert.pem e key.pem). Nada a fazer."
  exit 0
fi

mkdir -p "$DIR_CERTS"

# No Git Bash o caminho do volume precisa ser o caminho Windows, e o MSYS nao pode reescrever argumentos.
if command -v cygpath >/dev/null 2>&1; then
  DIR_MONTAGEM="$(cygpath -w "$DIR_CERTS")"
else
  DIR_MONTAGEM="$DIR_CERTS"
fi
export MSYS_NO_PATHCONV=1

docker run --rm -v "$DIR_MONTAGEM:/certs" alpine/openssl \
  req -x509 -newkey rsa:2048 -nodes -days 825 \
  -subj "/CN=emissor.sunbird.test" \
  -addext "subjectAltName=DNS:emissor.sunbird.test" \
  -keyout /certs/key.pem -out /certs/cert.pem

echo "Certificado gerado em $DIR_CERTS (cert.pem e key.pem)."
