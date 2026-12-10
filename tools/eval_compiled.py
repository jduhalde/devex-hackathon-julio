#!/usr/bin/env python3
"""Evalúa el script COMPILADO del blueprint (el que se despliega) contra
ScriptContext armados a mano, y verifica lo esperado por cada uno.

Por qué: un test de Aiken que llama al handler con el datum ya tipado no prueba
la decodificación que hace el script desplegado (hallazgo F-PC2-A-02 de Fable:
el escrow aceptaba datums malformados aunque los tests de I8 pasaban).

Uso (desde on-chain/):
    aiken check -m "<modulo_ctx>.{..}" > ctx_out.json    # emite los contextos como trazas
    aiken build                                           # plutus.json del commit actual
    python3 -I ../tools/eval_compiled.py plutus.json <titulo.del.validador> ctx_out.json [aiken]

Convención de etiquetas (ver tools/aiken/ctx_emit.ak):
    ok_<nombre>   el script debe ACEPTAR
    ko_<nombre>   el script debe RECHAZAR
    info_<nombre> se informa, no se verifica
Sale con 1 si alguna etiqueta no se cumple o si no hay contextos.

Para un validador con parámetros: aplicarlos antes con
`aiken blueprint apply -v <validador> <param cbor hex> -o aplicado.json` y pasar
aplicado.json. Basado en el anexo C de la auditoría de Fable (PC2, 07/12).
"""
import json
import os
import subprocess
import sys
import tempfile


def cbor_to_uplc_data(b: bytes, i: int = 0):
    """Minimal CBOR → UPLC data text (constr, map, list, int, bytes, bignum)."""
    ib = b[i]
    mt, ai = ib >> 5, ib & 31
    i += 1

    def arg(i):
        if ai < 24:
            return ai, i
        n = {24: 1, 25: 2, 26: 4, 27: 8}[ai]
        return int.from_bytes(b[i:i + n], "big"), i + n

    if mt == 0:
        v, i = arg(i)
        return f"I {v}", i
    if mt == 1:
        v, i = arg(i)
        return f"I {-1 - v}", i
    if mt == 2:
        if ai == 31:
            out = b""
            while b[i] != 0xFF:
                ln, j = (b[i] & 31, i + 1) if (b[i] & 31) < 24 else (b[i + 1], i + 2)
                out += b[j:j + ln]
                i = j + ln
            return f"B #{out.hex()}", i + 1
        ln, i = arg(i)
        return f"B #{b[i:i + ln].hex()}", i + ln
    if mt == 4:
        items = []
        if ai == 31:
            while b[i] != 0xFF:
                x, i = cbor_to_uplc_data(b, i)
                items.append(x)
            i += 1
        else:
            n, i = arg(i)
            for _ in range(n):
                x, i = cbor_to_uplc_data(b, i)
                items.append(x)
        return "List [" + ", ".join(items) + "]", i
    if mt == 5:
        if ai == 31:
            raise ValueError("indefinite map not supported")
        n, i = arg(i)
        items = []
        for _ in range(n):
            k, i = cbor_to_uplc_data(b, i)
            v, i = cbor_to_uplc_data(b, i)
            items.append(f"({k}, {v})")
        return "Map [" + ", ".join(items) + "]", i
    if mt == 6:
        tag, i = arg(i)
        if tag in (2, 3):
            x, i = cbor_to_uplc_data(b, i)
            n = int(x[3:], 16) if len(x) > 3 else 0
            return f"I {n if tag == 2 else -1 - n}", i
        if 121 <= tag <= 127:
            ix = tag - 121
        elif 1280 <= tag <= 1400:
            ix = tag - 1280 + 7
        elif tag == 102:
            x, i = cbor_to_uplc_data(b, i)  # [ix, fields]
            raise ValueError("general constr tag 102 not supported")
        else:
            raise ValueError(f"unsupported CBOR tag {tag}")
        x, i = cbor_to_uplc_data(b, i)
        return f"Constr {ix} {x[5:]}", i
    raise ValueError(f"unsupported CBOR major type in {hex(ib)}")


def main() -> int:
    if len(sys.argv) < 4:
        print(__doc__)
        return 2
    bp_path, title, ctx_path = sys.argv[1:4]
    aiken = sys.argv[4] if len(sys.argv) > 4 else "aiken"
    bp = json.load(open(bp_path))
    match = [v for v in bp["validators"] if v["title"] == title]
    if not match:
        print(f"{title} no está en {bp_path}: {[v['title'] for v in bp['validators']]}")
        return 2
    v = match[0]
    print(f"script {title} hash {v['hash']}")
    script = os.path.join(tempfile.mkdtemp(), "script.cbor.hex")
    open(script, "w").write(v["compiledCode"])

    raw = open(ctx_path).read()
    report = json.JSONDecoder().raw_decode(raw[raw.find("{"):])[0]
    traces = [t for m in report["modules"] for t in m["tests"] for t in t.get("traces", [])]
    contexts = [t.split(": ", 1) for t in traces if ": " in t]
    if not contexts:
        print("No hay contextos en las trazas (¿corriste `aiken check -m ...`?).")
        return 1
    failures = 0
    for label, hexs in contexts:
        data, end = cbor_to_uplc_data(bytes.fromhex(hexs))
        assert end == len(hexs) // 2, f"{label}: CBOR con bytes de sobra"
        r = subprocess.run([aiken, "uplc", "eval", "--cbor", script, f"(con data ({data}))"], capture_output=True, text=True)
        out = r.stdout + r.stderr
        accepted = r.returncode == 0
        # A rejection is only an evaluation failure of the script; anything else
        # (bad CBOR, wrong arguments, missing binary) is INFRA and never counts as
        # an expected "ko" (PC2 GPT, 10/12).
        # The UPLC machine ran and failed (it reports its costs), or a builtin failed
        # while deserialising data: that is the script rejecting.
        script_failure = "Costs" in out or "failed to deserialise" in out
        infra = not accepted and not script_failure
        verdict = "ACEPTA " if accepted else "INFRA  " if infra else "RECHAZA"
        expected = "ok" if label.startswith("ok_") else "ko" if label.startswith("ko_") else "info"
        good = not infra and (expected == "info" or (expected == "ok") == accepted)
        failures += 0 if good else 1
        mark = "  " if good else "✗ "
        if accepted:
            try:
                res = json.loads(r.stdout)
                detail = f" · cpu {res.get('cpu')} · mem {res.get('mem')}"
            except ValueError:
                detail = ""
        else:
            detail = " · " + " ".join(out.split())[:90]
        print(f"{mark}{label:40} {verdict} (esperado: {expected}){detail}")
    print(f"\n{len(contexts)} contextos, {failures} no cumplen lo esperado.")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
