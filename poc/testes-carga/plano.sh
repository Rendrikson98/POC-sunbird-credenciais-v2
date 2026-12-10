#!/usr/bin/env bash
# plano.sh — executa o plano (DECISOES.md) sem supervisão, blocos A, B, D e E, uma execução por vez.
# Copiado da POC Inji, sem bloco C (Universidade DPI, que não existe nas duas POCs atuais).
#   bash plano.sh            todos os blocos        bash plano.sh A D     só A e D (sempre na ordem A→E)
#   PLANO_ENSAIO=1 bash plano.sh [blocos]   imprime os passos sem executar nada
#   PAUSA=30   segundos entre execuções (padrão 30)      G5_PICO_DURACAO=40m   patamar do G5 pico (cobrir o lote de 20.000)
# Log: resultados/plano-<ts>.log (início/fim/código/duração de cada seed e execução).
# Uma execução que falha (código != 0, inclusive threshold violado = 99) é registrada e o plano continua.
# Se um seed falha, as execuções que dependem dele são puladas (PULADO) até o próximo seed.
cd "$(dirname "$0")" || exit 2
ENSAIO=${PLANO_ENSAIO:-0}; PAUSA=${PAUSA:-30}; G5_PICO_DURACAO=${G5_PICO_DURACAO:-40m}
BLOCOS=${*:-A B D E}; BLOCOS=$(echo "$BLOCOS" | tr 'a-e' 'A-E')
for b in $BLOCOS; do case "$b" in A|B|D|E) ;; *) echo "bloco inválido: $b (use A, B, D ou E)" >&2; exit 2;; esac; done
mkdir -p resultados
LOG="resultados/plano-$(date +%Y-%m-%dT%H-%M-%S).log"
[ "$ENSAIO" = 1 ] && LOG=/dev/null
msg() { echo "[$(date '+%F %T')] $*" | tee -a "$LOG"; }

SEED_OK=1; N_OK=0; FALHAS=()
semear() { # semear <descricao> <comando node...>
  local desc=$1; shift
  if [ "$ENSAIO" = 1 ]; then echo "  SEED  $desc: $*"; return; fi
  msg "SEED INICIO $desc: $*"
  local t0=$(date +%s) out; out=$(mktemp)
  eval "$*" >"$out" 2>&1; local rc=$?
  msg "SEED FIM $desc codigo=$rc duracao=$(( $(date +%s) - t0 ))s"
  [ $rc -ne 0 ] && { tail -n 5 "$out" | while IFS= read -r l; do msg "  seed: $l"; done; SEED_OK=0; FALHAS+=("seed $desc"); } || SEED_OK=1
  rm -f "$out"
}
rodar() { # rodar <cenario> <perfil> [VAR=valor ...]
  local nome="$1 $2 ${*:3}"
  if [ "$ENSAIO" = 1 ]; then echo "  RODAR $nome  (pausa ${PAUSA}s)"; return; fi
  if [ $SEED_OK -ne 1 ]; then msg "PULADO $nome (seed anterior falhou)"; FALHAS+=("$nome (pulado)"); return; fi
  msg "EXEC INICIO $nome"
  local t0=$(date +%s) out; out=$(mktemp)
  bash executar.sh "$@" >"$out" 2>&1; local rc=$?
  msg "EXEC FIM $nome codigo=$rc duracao=$(( $(date +%s) - t0 ))s ($(tail -n 1 "$out"))"
  [ $rc -eq 0 ] && N_OK=$((N_OK+1)) || FALHAS+=("$nome codigo=$rc")
  rm -f "$out"
  sleep "$PAUSA"
}

# Seed = base pela api + carteiras do G3 (resgata as 50 primeiras ofertas). Cada execução do G1 consome ofertas
# (uso único no oid4vc, DECISOES.md): G1 carga ~1.400, pico ~4.300, estresse ~16.000, M2 ~4.000.
SEED5="bash -c 'node seed/seed.mjs --alunos 5000 --concluintes 5000 && npx tsx seed/carteiras-g3.ts'"
SEED20="bash -c 'node seed/seed.mjs --alunos 20000 --concluintes 20000 && npx tsx seed/carteiras-g3.ts'"

bloco_A() { semear "5.000/5.000" $SEED5
  rodar g1 carga; rodar g3 carga; rodar g2 carga   # G2 consome os concluintes
  rodar g4 carga; rodar g4 pico; rodar g4 estresse # G4 depois do G2 (resgata os certificados emitidos)
  rodar g3 estresse; }
bloco_B() { semear "5.000/5.000 (G5 consome os concluintes)" $SEED5
  rodar g5 carga DURACAO=10m; }
bloco_D() { semear "20.000/20.000" $SEED20
  rodar g1 pico; rodar g3 pico; rodar g2 pico      # G2 pico consome os concluintes
  semear "20.000/20.000 (ofertas para o G1 estresse)" $SEED20
  rodar g1 estresse
  semear "20.000/20.000 (para o G5)" $SEED20
  rodar g5 pico DURACAO="$G5_PICO_DURACAO"; }
bloco_E() { semear "5.000/5.000" $SEED5
  rodar m1 pico LOTE=5000                          # DURACAO padrão do M1 = 10m (lib/duracao-padrao.js)
  rodar m2 soak; }

T0=$(date +%s)
msg "PLANO INICIO blocos: $BLOCOS (pausa ${PAUSA}s)"
for b in A B D E; do
  case " $BLOCOS " in *" $b "*) ;; *) continue;; esac
  [ "$ENSAIO" = 1 ] && echo "BLOCO $b" || msg "BLOCO $b INICIO"
  bt=$(date +%s); "bloco_$b"
  [ "$ENSAIO" = 1 ] || msg "BLOCO $b FIM duracao=$(( ($(date +%s) - bt) / 60 )) min"
done
[ "$ENSAIO" = 1 ] && exit 0
msg "PLANO FIM duracao=$(( ($(date +%s) - T0) / 60 )) min; execucoes ok: $N_OK; problemas: ${#FALHAS[@]}"
for f in "${FALHAS[@]}"; do msg "  PROBLEMA: $f"; done
[ ${#FALHAS[@]} -eq 0 ]
