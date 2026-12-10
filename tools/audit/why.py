#!/usr/bin/env python3
"""Anexo B: para cada contexto, evalúa el build CON TRAZAS (mismo fuente, otro
hash) y muestra la última traza antes del fallo: dice QUÉ comprobación rechazó.
Sirve solo de diagnóstico; el veredicto es el del script canónico (sin trazas).

Uso (desde on-chain/):
    python3 -I why.py ../tools/eval_compiled.py <blueprint_con_trazas.json> <titulo> <ctx.json> [aiken]
"""
import importlib.util, json, os, re, subprocess, sys, tempfile

tool, bp_path, title, ctx_path = sys.argv[1:5]
aiken = sys.argv[5] if len(sys.argv) > 5 else "aiken"
spec = importlib.util.spec_from_file_location("eval_compiled", tool)
ec = importlib.util.module_from_spec(spec); spec.loader.exec_module(ec)
bp = json.load(open(bp_path))
v = [x for x in bp["validators"] if x["title"] == title][0]
script = os.path.join(tempfile.mkdtemp(), "script.cbor.hex")
open(script, "w").write(v["compiledCode"])
raw = open(ctx_path).read()
report = json.JSONDecoder().raw_decode(raw[raw.find("{"):])[0]
traces = [t for m in report["modules"] for x in m["tests"] for t in x.get("traces", [])]
for label, hexs in (t.split(": ", 1) for t in traces if ": " in t):
    data, _ = ec.cbor_to_uplc_data(bytes.fromhex(hexs))
    r = subprocess.run([aiken, "uplc", "eval", "--cbor", script, f"(con data ({data}))"], capture_output=True, text=True)
    if r.returncode == 0:
        print(f"{label:44} ACEPTA"); continue
    txt = r.stdout + r.stderr
    m = re.search(r"Logs\s*-+\s*(.*)", txt, re.S)
    last = " | ".join(x.strip() for x in m.group(1).strip().splitlines() if x.strip()) if m else "(sin traza) " + " ".join(txt.split())[:120]
    print(f"{label:44} RECHAZA · {last[:150]}")
