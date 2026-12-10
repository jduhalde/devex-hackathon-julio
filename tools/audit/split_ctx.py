#!/usr/bin/env python3
"""Deja en un JSON de `aiken check` solo las trazas cuya etiqueta termina con
un sufijo (para evaluar cada contexto con el script que corresponde).
Uso: split_ctx.py <entrada.json> <sufijo> <salida.json>"""
import json, sys
src, suffix, dst = sys.argv[1:4]
raw = open(src).read()
rep = json.JSONDecoder().raw_decode(raw[raw.find("{"):])[0]
for m in rep["modules"]:
    for t in m["tests"]:
        t["traces"] = [x for x in t.get("traces", []) if x.split(": ", 1)[0].endswith(suffix)]
json.dump(rep, open(dst, "w"))
