#!/usr/bin/env bash
# F-PC2-A-03: los mismos 10 valores de parámetros, con otra codificación CBOR
# (listas de largo DEFINIDO en fee_address y seed), dan otro policy id y un
# script que se comporta igual. Correr después de run_all.sh (usa aplicado.json
# y ctx_launch.json). Uso (desde on-chain/): encoding_check.sh <dir scripts> [aiken]
set -euo pipefail
S="$1"; A="${2:-aiken}"
cp ../blueprint/plutus.json enc.json
for p in \
  581C06C43D6078F2528C332D0934E16B387E5D5495A52DDFBB27CE36F8A7 \
  581C11111111111111111111111111111111111111111111111111111111 \
  4873657474696E6773 \
  D87982D87981581CFEFEFEFEFEFEFEFEFEFEFEFEFEFEFEFEFEFEFEFEFEFEFEFEFEFEFEFED87A80 \
  1A001E8480 \
  1A00124F80 \
  D879825820AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA00 \
  4446414952 \
  1A000F4240 \
  1A00030D40
do
  "$A" blueprint apply -i enc.json -m launch -v launch -o enc_next.json "$p" >/dev/null 2>&1
  mv enc_next.json enc.json
done
python3 -I "$S/split_ctx.py" ctx_launch.json ok_control ctx_ok_control.json
echo "-- parámetros con listas de largo indefinido (cbor.serialise de Aiken):"
python3 -I ../tools/eval_compiled.py aplicado.json launch.launch.mint ctx_ok_control.json "$A" | head -2
echo "-- los mismos valores con listas de largo definido:"
python3 -I ../tools/eval_compiled.py enc.json launch.launch.mint ctx_ok_control.json "$A" | head -2
