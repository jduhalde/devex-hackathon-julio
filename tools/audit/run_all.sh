#!/usr/bin/env bash
# Anexo A: reproduce toda la evidencia. Uso (desde on-chain/):
#   run_all.sh <dir de estos scripts> [aiken]
# Requiere: lib/audit/*.ak y lib/ctx_emit.ak (copia de tools/aiken/ctx_emit.ak),
# ../blueprint/plutus.json (canónico) y ../tools/eval_compiled.py.
set -uo pipefail
S="$1"; A="${2:-aiken}"; T=../tools/eval_compiled.py; BP=../blueprint/plutus.json
echo "== 1. parámetros aplicados al blueprint canónico"
"$S/apply_params.sh" "$BP" aplicado.json "$A" | head -1
"$S/apply_params.sh" "$BP" aplicado_b.json "$A" launch_params_b | head -1
for f in aplicado.json aplicado_b.json; do
  H=$(python3 -I -c 'import json,sys; print([v["hash"] for v in json.load(open(sys.argv[1]))["validators"] if v["title"]=="launch.launch.mint"][0])' $f)
  grep -q "$H" lib/audit/fx.ak || echo "AVISO: el hash $H ($f) no está en lib/audit/fx.ak: actualizar own_policy / policy_b"
done
echo "== 2. build con trazas (solo diagnóstico)"
"$A" build -t verbose -o plutus_traced.json >/dev/null 2>&1
"$S/apply_params.sh" plutus_traced.json aplicado_traced.json "$A" | head -1
"$S/apply_params.sh" plutus_traced.json aplicado_b_traced.json "$A" launch_params_b | head -1
echo "== 3. contextos"
for m in launch compose vesting; do "$A" check -m "audit/ctx_$m" > ctx_$m.json 2>/dev/null || echo "aiken check falló en ctx_$m"; done
for sfx in _A _B _V; do python3 -I "$S/split_ctx.py" ctx_compose.json $sfx ctx_compose$sfx.json; done
echo "== 4. veredictos del script CANÓNICO"
python3 -I $T aplicado.json   launch.launch.mint  ctx_launch.json    "$A" > v_launch.txt;    tail -1 v_launch.txt
python3 -I $T aplicado.json   launch.launch.mint  ctx_compose_A.json "$A" > v_compose_A.txt; tail -1 v_compose_A.txt
python3 -I $T aplicado_b.json launch.launch.mint  ctx_compose_B.json "$A" > v_compose_B.txt; tail -1 v_compose_B.txt
python3 -I $T $BP             launch.vesting.spend ctx_compose_V.json "$A" > v_compose_V.txt; tail -1 v_compose_V.txt
python3 -I $T $BP             launch.vesting.spend ctx_vesting.json   "$A" > v_vesting.txt;   tail -1 v_vesting.txt
echo "== 5. motivo de cada rechazo (build con trazas)"
python3 -I "$S/why.py" $T aplicado_traced.json   launch.launch.mint  ctx_launch.json    "$A" > w_launch.txt
python3 -I "$S/why.py" $T aplicado_traced.json   launch.launch.mint  ctx_compose_A.json "$A" > w_compose_A.txt
python3 -I "$S/why.py" $T aplicado_b_traced.json launch.launch.mint  ctx_compose_B.json "$A" > w_compose_B.txt
python3 -I "$S/why.py" $T plutus_traced.json     launch.vesting.spend ctx_compose_V.json "$A" > w_compose_V.txt
python3 -I "$S/why.py" $T plutus_traced.json     launch.vesting.spend ctx_vesting.json   "$A" > w_vesting.txt
echo "== 6. costo (script canónico)"
python3 -I "$S/budget.py" $T aplicado.json launch.launch.mint  ctx_compose.json ok_cost "$A" | tee b_launch.txt
python3 -I "$S/budget.py" $T $BP           launch.vesting.spend ctx_vesting.json ok_c   "$A" | tee b_vesting.txt
