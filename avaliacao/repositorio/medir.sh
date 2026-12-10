#!/usr/bin/env bash
# Mede SLOC (cloc), complexidade (lizard), alterações no Sunbird RC e histórico do repositório.
# Adaptado de Poc-Inji/avaliacao/repositorio/medir.sh. Uso: bash medir.sh  (gera tudo em resultados/)
set -euo pipefail
cd "$(dirname "$0")"
RAIZ=$(git rev-parse --show-toplevel)
SB=$(cd "$RAIZ/../sunbird-rc-core" && pwd)
R=$PWD/resultados; mkdir -p "$R"
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT

CLOC=$(command -v cloc || true)
[ -n "$CLOC" ] || CLOC=/c/Users/rendr_eetxetv/AppData/Local/Microsoft/WinGet/Packages/AlDanial.Cloc_Microsoft.Winget.Source_8wekyb3d8bbwe/cloc.exe

# --- listas de arquivos (caminhos relativos a cada raiz) ---
# POC: código de produção da api, da web e dos contratos (o mapeamento em componentes.csv é a lista)
tail -n +2 componentes.csv | cut -d, -f1 > "$T/poc.txt"
# Sunbird RC: src/ e prisma/ dos 4 serviços que a POC roda, sem testes (como na avaliação da POC Sunbird v1, A14)
# (arquivos listados do commit poc-local, não da árvore de trabalho)
for s in identity-service credential-schema credentials-service oid4vc-service; do
  git -C "$SB" ls-tree -r --name-only poc-local "services/$s/src" "services/$s/prisma" 2>/dev/null
done | grep -E '\.(ts|prisma)$' \
  | grep -v -e '\.spec\.ts$' -e '/test/' -e '/__tests__/' -e node_modules -e '/dist/' > "$T/sb.txt"

# --- SLOC: --skip-uniqueness para não descartar arquivos de conteúdo idêntico ---
(cd "$RAIZ/poc" && "$CLOC" --by-file --csv --skip-uniqueness --list-file="$T/poc.txt" --report-file="$T/cloc-poc.csv" >/dev/null)
(cd "$SB" && "$CLOC" --by-file --csv --skip-uniqueness --list-file="$T/sb.txt" --report-file="$T/cloc-sb.csv" >/dev/null)
node consolidar.mjs sloc "$T/cloc-poc.csv" "$T/cloc-sb.csv"

# --- complexidade (lizard só nos imperativos) ---
imperativos() { awk -F, -v c="$1" 'NR>1 && $1==c && $NF=="imperativo"{print $3}' "$R/sloc-por-arquivo.csv"; }
imperativos POC     | (cd "$RAIZ/poc" && xargs python -m lizard --csv > "$T/liz-poc.csv")
imperativos SUNBIRD | (cd "$SB"       && xargs python -m lizard --csv > "$T/liz-sb.csv")
node consolidar.mjs complexidade "$T/liz-poc.csv" "$T/liz-sb.csv"
node estatisticas.mjs --autoteste
node estatisticas.mjs > /dev/null

# --- alterações no Sunbird (diff contra o upstream + configuração de poc/infra) e histórico ---
node consolidar.mjs plataforma "$RAIZ" "$SB"
node consolidar.mjs historico
{ echo "cloc=$("$CLOC" --version)"; echo "lizard=$(python -m lizard --version)"; echo "node=$(node --version)"; echo "git=$(git --version)"; } > "$R/ferramentas.txt"
echo "Resultados em $R"
