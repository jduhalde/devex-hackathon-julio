#!/usr/bin/env python3
"""Anexo B: costo de ejecución del script COMPILADO para los contextos cuya
etiqueta empieza con un prefijo dado. Reutiliza el decodificador CBOR de
tools/eval_compiled.py (se pasa su ruta), sin modificarlo.

Uso (desde on-chain/):
    python3 -I budget.py ../tools/eval_compiled.py <blueprint.json> <titulo> <ctx.json> <prefijo> [aiken]
"""
import importlib.util, json, os, subprocess, sys, tempfile

tool, bp_path, title, ctx_path, prefix = sys.argv[1:6]
aiken = sys.argv[6] if len(sys.argv) > 6 else "aiken"
spec = importlib.util.spec_from_file_location("eval_compiled", tool)
ec = importlib.util.module_from_spec(spec); spec.loader.exec_module(ec)

bp = json.load(open(bp_path))
v = [x for x in bp["validators"] if x["title"] == title][0]
script = os.path.join(tempfile.mkdtemp(), "script.cbor.hex")
open(script, "w").write(v["compiledCode"])
raw = open(ctx_path).read()
report = json.JSONDecoder().raw_decode(raw[raw.find("{"):])[0]
traces = [t for m in report["modules"] for x in m["tests"] for t in x.get("traces", [])]
MAX_MEM, MAX_CPU = 14_000_000, 10_000_000_000
print(f"script {title} hash {v['hash']} ({len(v['compiledCode'])//2} bytes)")
for label, hexs in (t.split(": ", 1) for t in traces if ": " in t):
    if not label.startswith(prefix):
        continue
    data, _ = ec.cbor_to_uplc_data(bytes.fromhex(hexs))
    r = subprocess.run([aiken, "uplc", "eval", "--cbor", script, f"(con data ({data}))"], capture_output=True, text=True)
    if r.returncode != 0:
        print(f"{label:44} RECHAZA"); continue
    out = json.loads(r.stdout)
    mem, cpu = out["mem"], out["cpu"]
    print(f"{label:44} mem {mem:>9,} ({100*mem/MAX_MEM:5.2f}%)  cpu {cpu:>13,} ({100*cpu/MAX_CPU:5.2f}%)  ctx {len(hexs)//2} bytes")
