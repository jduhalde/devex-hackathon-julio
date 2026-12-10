#!/usr/bin/env bash
# Anexo A: aplica los 10 parámetros de `launch` al blueprint canónico del zip.
# Uso (desde on-chain/): apply_params.sh <blueprint.json> <salida.json> [aiken] [test]
# test: launch_params (por defecto) o launch_params_b (segundo lanzamiento).
set -euo pipefail
BP="$1"; OUT="$2"; AIKEN="${3:-aiken}"; TEST="${4:-launch_params}"
"$AIKEN" check -e -m "audit/params.{$TEST}" > params_out.json 2>/dev/null
mapfile -t PARAMS < <(python3 -I -c '
import json,sys
raw=open("params_out.json").read()
rep=json.JSONDecoder().raw_decode(raw[raw.find("{"):])[0]
tr=[t for m in rep["modules"] for x in m["tests"] for t in x.get("traces",[])]
for t in sorted(tr): print(t.split(": ",1)[1])
')
cp "$BP" step.json
for p in "${PARAMS[@]}"; do
  "$AIKEN" blueprint apply -i step.json -m launch -v launch -o step_next.json "$p" >/dev/null 2>&1
  mv step_next.json step.json
done
mv step.json "$OUT"
python3 -I -c '
import json,sys
b=json.load(open(sys.argv[1]))
for v in b["validators"]:
    if v["title"].startswith("launch."): print(v["title"], v["hash"], len(v["compiledCode"])//2, "bytes", "params pendientes:", len(v.get("parameters",[])))
' "$OUT"
