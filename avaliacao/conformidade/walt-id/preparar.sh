#!/usr/bin/env bash
# Gera .tls/cacerts: o truststore padrão da JVM da imagem walt.id mais o certificado autoassinado do gateway da POC
# (emissor.sunbird.test). Assim as carteiras confiam no emissor sem desligar a checagem de TLS.
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p .tls
cp ../../../poc/infra/certs/cert.pem .tls/poc.pem
MSYS_NO_PATHCONV=1 docker run --rm -v "$(pwd -W 2>/dev/null || pwd)/.tls:/tls" --entrypoint sh waltid/wallet-api2:1.2.0 -c \
  'cp /opt/java/openjdk/lib/security/cacerts /tls/cacerts && keytool -importcert -noprompt -alias poc-sunbird-gateway -file /tls/poc.pem -keystore /tls/cacerts -storepass changeit'
echo "truststore em $(pwd)/.tls/cacerts"
