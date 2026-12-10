#!/usr/bin/env python3
"""Tabla de despliegue para el README (requisito: "validators deployed to the
Cardano preprod network, with the deployed script addresses and policy IDs
listed in the README"), con controles antes de publicarla.

Uso (desde la raíz del proyecto):
    python3 -I tools/deployment_report.py blueprint/plutus.json deployments/preprod.json
    # además, verificar contra preprod (lee BLOCKFROST_PROJECT_ID del entorno):
    BLOCKFROST_PROJECT_ID=$(grep ^BLOCKFROST_PROJECT_ID off-chain/.env.local | cut -d= -f2) \
      python3 -I tools/deployment_report.py blueprint/plutus.json deployments/preprod.json --verify

Registro de entrada (deployments/preprod.json), lo escribe el equipo al desplegar:
{
  "network": "preprod",
  "items": [
    {"label": "Escrow (spend)", "validator": "escrow.escrow", "kind": "address",
     "value": "addr_test1w…", "hash": "94e3…", "parameters": "ninguno",
     "tx": "<hash de la tx que lo usó o publicó, opcional>"},
    {"label": "Gift card (policy)", "validator": "giftcard.gift_card", "kind": "policy",
     "value": "<policy id>", "parameters": "token \\"X\\", seed <tx>#0", "tx": "…"}
  ]
}

Controles (si alguno falla, sale con código 1 y no imprime la tabla):
  - network == preprod (lo exige el reglamento);
  - el validador existe en el blueprint;
  - kind=address: bech32 de testnet (addr_test), credencial de pago de tipo
    script y su hash == "hash" del registro;
  - kind=policy: 56 hex y == "hash";
  - sin parámetros ("parameters": "ninguno"): "hash" == hash del blueprint
    (detecta desplegar un build distinto del commit final);
  - tx, si está: 64 hex.
Con --verify (una dirección addr_test NO distingue preview de preprod; esto sí):
  - cada item necesita "tx", y esa tx existe en PREPROD y está en un bloque;
  - kind=address: la tx tiene una salida a esa dirección;
  - kind=policy: la policy tiene activos acuñados en preprod.
Sin dependencias: Python 3.10+.
"""
import json
import os
import re
import sys
import urllib.error
import urllib.request

CHARSET = "qpzry9x8gf2tvdw0s3jn54khce6mua7l"
HEX56 = re.compile(r"^[0-9a-f]{56}$")
HEX64 = re.compile(r"^[0-9a-f]{64}$")
NO_PARAMS = {"ninguno", "none", "-", ""}
# CIP-19 header types whose PAYMENT part is a script hash.
SCRIPT_PAYMENT_TYPES = {0b0001, 0b0011, 0b0101, 0b0111}


def _polymod(values):
    gen = [0x3B6A57B2, 0x26508E6D, 0x1EA119FA, 0x3D4233DD, 0x2A1462B3]
    chk = 1
    for v in values:
        b = chk >> 25
        chk = (chk & 0x1FFFFFF) << 5 ^ v
        for i in range(5):
            chk ^= gen[i] if ((b >> i) & 1) else 0
    return chk


def bech32_decode(addr: str) -> tuple[str, bytes]:
    """BIP-173 decode without the 90-char limit (Cardano addresses are longer)."""
    if addr.lower() != addr or "1" not in addr:
        raise ValueError("no es bech32 en minúsculas")
    hrp, data = addr.rsplit("1", 1)
    if len(data) < 6 or any(c not in CHARSET for c in data):
        raise ValueError("caracteres inválidos")
    values = [CHARSET.index(c) for c in data]
    expanded = [ord(x) >> 5 for x in hrp] + [0] + [ord(x) & 31 for x in hrp]
    if _polymod(expanded + values) != 1:
        raise ValueError("checksum inválido")
    acc, bits, out = 0, 0, []
    for v in values[:-6]:
        acc = (acc << 5) | v
        bits += 5
        while bits >= 8:
            bits -= 8
            out.append((acc >> bits) & 0xFF)
    return hrp, bytes(out)


def script_payment_hash(addr: str) -> str:
    hrp, raw = bech32_decode(addr)
    if hrp != "addr_test":
        raise ValueError(f'prefijo "{hrp}": se esperaba addr_test (testnet)')
    header = raw[0]
    if header & 0x0F != 0:
        raise ValueError("network id distinto de 0 (no es testnet)")
    if header >> 4 not in SCRIPT_PAYMENT_TYPES:
        raise ValueError("la credencial de pago no es un script")
    return raw[1:29].hex()


def check(blueprint: dict, record: dict) -> list[str]:
    problems = []
    if record.get("network") != "preprod":
        problems.append(f'network = {record.get("network")!r}: el reglamento exige preprod')
    hashes = {}
    for v in blueprint.get("validators", []):
        hashes[".".join(v["title"].split(".")[:-1])] = v.get("hash", "")
    items = record.get("items", [])
    if not items:
        problems.append("el registro no tiene items")
    for i, it in enumerate(items):
        tag = f'item {i} ({it.get("label", "?")})'
        name = it.get("validator", "")
        if name not in hashes:
            problems.append(f"{tag}: el validador {name!r} no está en el blueprint ({', '.join(sorted(hashes))})")
            continue
        declared = it.get("hash", "").lower()
        if not HEX56.match(declared):
            problems.append(f"{tag}: hash {declared!r} no tiene 56 hex")
            continue
        kind, value = it.get("kind"), it.get("value", "")
        if kind == "address":
            try:
                got = script_payment_hash(value)
                if got != declared:
                    problems.append(f"{tag}: la dirección corresponde al hash {got}, no a {declared}")
            except ValueError as e:
                problems.append(f"{tag}: dirección inválida: {e}")
        elif kind == "policy":
            if value.lower() != declared:
                problems.append(f"{tag}: policy {value!r} != hash {declared}")
        else:
            problems.append(f"{tag}: kind {kind!r} (address | policy)")
        if str(it.get("parameters", "")).strip().lower() in NO_PARAMS and declared != hashes[name]:
            problems.append(f"{tag}: sin parámetros, pero el hash desplegado {declared} != el del blueprint {hashes[name]} (¿build distinto del commit final?)")
        tx = it.get("tx", "")
        if tx and not HEX64.match(tx.lower()):
            problems.append(f"{tag}: tx {tx!r} no tiene 64 hex")
    return problems


BLOCKFROST_PREPROD = "https://cardano-preprod.blockfrost.io/api/v0"


def blockfrost_get(project_id: str):
    """Returns get(path) -> (status, json|None). Injectable for tests."""
    def get(path: str):
        req = urllib.request.Request(BLOCKFROST_PREPROD + path, headers={"project_id": project_id})
        try:
            with urllib.request.urlopen(req, timeout=20) as r:
                return r.status, json.loads(r.read() or b"null")
        except urllib.error.HTTPError as e:
            return e.code, None
    return get


def verify_onchain(record: dict, get) -> list[str]:
    problems = []
    for i, it in enumerate(record.get("items", [])):
        tag = f'item {i} ({it.get("label", "?")})'
        tx = it.get("tx", "")
        if not tx:
            problems.append(f"{tag}: --verify necesita el hash de una tx en preprod")
            continue
        status, info = get(f"/txs/{tx}")
        if status != 200 or not info or not info.get("block"):
            problems.append(f"{tag}: la tx {tx[:12]}… no está confirmada en PREPROD (HTTP {status})")
            continue
        if it.get("kind") == "address":
            status, utxos = get(f"/txs/{tx}/utxos")
            outs = [o.get("address") for o in (utxos or {}).get("outputs", [])] if status == 200 else []
            if it.get("value") not in outs:
                problems.append(f"{tag}: la tx {tx[:12]}… no tiene una salida a {it.get('value', '')[:20]}…")
        elif it.get("kind") == "policy":
            status, assets = get(f"/assets/policy/{it.get('value', '')}")
            if status != 200 or not assets:
                problems.append(f"{tag}: la policy no tiene activos en PREPROD (HTTP {status})")
    return problems


def table(record: dict) -> str:
    rows = [
        "| Componente | Validador | Tipo | Dirección / policy ID (preprod) | Parámetros | Tx |",
        "|---|---|---|---|---|---|",
    ]
    for it in record["items"]:
        value = it["value"]
        link = (
            f"[`{value}`](https://preprod.cardanoscan.io/address/{value})"
            if it["kind"] == "address"
            else f"[`{value}`](https://preprod.cardanoscan.io/tokenPolicy/{value})"
        )
        tx = it.get("tx", "")
        tx_cell = f"[{tx[:10]}…](https://preprod.cardanoscan.io/transaction/{tx})" if tx else "—"
        kind = "script (spend)" if it["kind"] == "address" else "policy (mint)"
        rows.append(f'| {it["label"]} | `{it["validator"]}` | {kind} | {link} | {it.get("parameters", "")} | {tx_cell} |')
    return "\n".join(rows)


def extract_key(raw: str) -> str:
    """First preprod project id ("preprod" + 32 letters/digits) in the text.

    On 08/12 the key was pasted with its label and six times (234 chars) and
    Blockfrost answered 403. Returns the stripped text when no id is found, so
    the caller's check reports it. The key is never printed.
    """
    m = re.search(r"preprod[A-Za-z0-9]{32}", raw)
    return m.group(0) if m else raw.strip()


def main() -> int:
    args = [a for a in sys.argv[1:] if a != "--verify"]
    verify = "--verify" in sys.argv[1:]
    if len(args) != 2:
        print(__doc__)
        return 2
    with open(args[0]) as f:
        blueprint = json.load(f)
    with open(args[1]) as f:
        record = json.load(f)
    problems = check(blueprint, record)
    if verify and not problems:
        key = extract_key(os.environ.get("BLOCKFROST_PROJECT_ID", ""))
        if not key.startswith("preprod"):
            problems.append("--verify: falta BLOCKFROST_PROJECT_ID de preprod en el entorno")
        else:
            problems += verify_onchain(record, blockfrost_get(key))
    if problems:
        print("NO se genera la tabla:")
        for p in problems:
            print(" -", p)
        return 1
    print(table(record))
    return 0


if __name__ == "__main__":
    sys.exit(main())
