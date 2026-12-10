// Fair-launch panel (spec/launch.md). Uses the off-chain package (ADR-005): the
// same builders the devnet e2e runs, with the CIP-30 wallet as payer.
import { useEffect, useMemo, useState } from "react";
import { deserializeAddress, stringToHex, type BuiltTx, type Cip30WalletApi, type UTxO } from "@meshsdk/core";
import { vestedQuantity, type VestingDatum } from "@contracts-library/meshjs";
import {
  FairLaunch,
  launchSettings,
  ProtocolSettings,
  type ProtocolConstants,
} from "devex-hackathon-julio-off-chain";

import type { ChainProvider } from "./chain";
import { toBech32, withProviderCheckedUtxos } from "./chain";
import { explorerTx, type NetworkName } from "./config";
import { describeError } from "./errors";
import { verifyFromChain, type Verification } from "./launchVerify";
import { CANONICAL_PREPROD, isCanonical, parseProtocol, type StoredProtocol } from "./canonical";
import { enableWallet } from "./wallet";

const PROTOCOL_KEY = "fairlaunch-protocol-v1";

function loadProtocol(): StoredProtocol | null {
  try {
    const raw = localStorage.getItem(PROTOCOL_KEY);
    return raw ? parseProtocol(raw) : null;
  } catch {
    return null;
  }
}

function saveProtocol(p: StoredProtocol | null) {
  try {
    if (p) localStorage.setItem(PROTOCOL_KEY, JSON.stringify(p));
    else localStorage.removeItem(PROTOCOL_KEY);
  } catch {
    /* storage unavailable */
  }
}

const box: React.CSSProperties = { border: "1px solid #ccc", borderRadius: 8, padding: 16, margin: "16px 0" };
const warn: React.CSSProperties = { color: "#a40000" };
const mono: React.CSSProperties = { fontFamily: "monospace", wordBreak: "break-all" };
const ok: React.CSSProperties = { color: "#006400" };

type Row = { utxo: UTxO; datum: VestingDatum; check: Verification | null };

export function LaunchPanel(props: {
  provider: ChainProvider | null;
  network: NetworkName;
  walletKey: string | null;
  changeAddress: string | null;
  walletOk: boolean;
}) {
  const { provider, network, walletKey, changeAddress, walletOk } = props;
  // Default: the instance this repo deployed (README), so a fresh browser shows it.
  const [protocol, setProtocol] = useState<StoredProtocol | null>(
    loadProtocol() ?? (props.network === "preprod" ? CANONICAL_PREPROD : null),
  );
  const official = protocol !== null && props.network === "preprod" && isCanonical(protocol);
  const [importText, setImportText] = useState("");
  const [paused, setPaused] = useState<string>("—");
  const [status, setStatus] = useState("");
  const [txHash, setTxHash] = useState("");
  const [rows, setRows] = useState<Row[]>([]);
  const [now, setNow] = useState(Date.now());
  const [readAt, setReadAt] = useState("");

  // Launch form
  const [name, setName] = useState("FAIR");
  const [supply, setSupply] = useState("1000000");
  const [team, setTeam] = useState("200000");
  const [teamAddr, setTeamAddr] = useState("");
  const [minutes, setMinutes] = useState("30");

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 5_000);
    return () => clearInterval(t);
  }, []);

  const constants: ProtocolConstants | null = useMemo(() => {
    if (!protocol || !provider) return null;
    const settings = new ProtocolSettings({ provider, network, wallet: {} as any, deployment: protocol.deployment });
    return {
      settings: settings.ref,
      feeAddress: protocol.feeAddress,
      feeLovelace: BigInt(protocol.feeLovelace),
      minVestingMs: protocol.minVestingMs,
    };
  }, [protocol, provider, network]);

  /** R-04: ask the wallet again before every tx and check it is the account shown. */
  const freshWallet = async (): Promise<Cip30WalletApi> => {
    if (!walletKey || !changeAddress) throw new Error("Conectá la billetera.");
    const api = await enableWallet(walletKey);
    const addr = toBech32(await api.getChangeAddress());
    if (addr !== changeAddress) throw new Error("La billetera cambió de cuenta: apretá \"Actualizar\" arriba y revisá.");
    return provider ? withProviderCheckedUtxos(api, provider, changeAddress) : api;
  };

  const run = async (label: string, build: (api: Cip30WalletApi) => Promise<BuiltTx>, after?: (b: BuiltTx) => void) => {
    setStatus(`${label}: armando…`);
    setTxHash("");
    try {
      const api = await freshWallet();
      const built = await build(api);
      setStatus(`${label}: firmá en la billetera…`);
      await built.sign();
      await built.submit();
      setTxHash(built.txHash);
      after?.(built);
      setStatus(`${label}: enviada; esperando confirmación (hasta 3 min)…`);
      await built.awaitInclusion();
      setStatus(`${label}: confirmada. Si la próxima falla con "inputs spent", esperá ~1 minuto.`);
      // The provider may index the new UTxOs a little after the block (DX-6): read now and again later.
      await refresh();
      setTimeout(() => void refresh(), 20_000);
      setTimeout(() => void refresh(), 45_000);
    } catch (e) {
      // The tx CBOR inside Mesh's error details says nothing to the user (12:37).
      setStatus(`${label}: ${describeError(e).replace(/"tx":"([0-9a-f]{12})[0-9a-f]+"/g, '"tx":"$1…"')}`);
    }
  };

  let created: StoredProtocol | null = null;
  const createProtocol = () =>
    run(
      "Crear protocolo (Settings)",
      async (api) => {
        const r = await launchSettings({ provider: provider!, network, wallet: api, applyDelay: 0 });
        created = {
          deployment: r.deployment,
          feeAddress: changeAddress!,
          feeLovelace: "5000000",
          minVestingMs: 20 * 60_000,
        };
        return r.built;
      },
      // Only once the ledger accepted it (PC3, G-PC34-A-04).
      () => {
        if (created) {
          saveProtocol(created);
          setProtocol(created);
        }
      },
    );

  // Settings changes take two txs: Propose, then Apply once the proposal's
  // validity window has closed (next_apply; about 3 min with applyDelay 0).
  const [pendingAt, setPendingAt] = useState<number | null>(null);
  const setPause = async (value: boolean) => {
    if (!protocol || !provider) return;
    let applyAfter = 0;
    await run(
      value ? "Pausar (propuesta)" : "Reanudar (propuesta)",
      async (api) => {
        const s = new ProtocolSettings({ provider, network, wallet: api, deployment: protocol.deployment });
        const r = await s.proposePaused(value);
        applyAfter = r.applyAfter;
        return r.built;
      },
      // Only once the ledger accepted it (12:40: a rejected propose left the page "pending").
      () => setPendingAt(applyAfter),
    );
  };
  const applyPending = () =>
    run("Aplicar el cambio", async (api) => {
      const s = new ProtocolSettings({ provider: provider!, network, wallet: api, deployment: protocol!.deployment });
      return s.apply();
    }, () => setPendingAt(null));

  const doLaunch = () =>
    run("Lanzar token", async (api) => {
      const fl = new FairLaunch({ provider: provider!, network, wallet: api, constants: constants! });
      const teamKeyHash = deserializeAddress(teamAddr.trim() || changeAddress!).pubKeyHash;
      if (!teamKeyHash) throw new Error("La dirección del equipo no es de una clave.");
      const r = await fl.launch({
        tokenNameHex: stringToHex(name.trim()),
        totalSupply: BigInt(supply),
        teamAmount: BigInt(team),
        teamKeyHash,
        vestingMs: Number(minutes) * 60_000,
      });
      return r.built;
    });

  const claim = (row: Row) =>
    run("Cobrar lo liberado", async (api) => {
      const fl = new FairLaunch({ provider: provider!, network, wallet: api, constants: constants! });
      return fl.claim(row.utxo, row.datum);
    });

  const refresh = async () => {
    if (!provider || !constants || !protocol) return;
    try {
      const s = new ProtocolSettings({ provider, network, wallet: {} as any, deployment: protocol.deployment });
      const st = await s.read();
      setPaused(st.paused ? "PAUSADO" : "activo");
      setPendingAt(st.pending ? st.pending.applyAfter : null);
      setReadAt(new Date().toLocaleTimeString());
    } catch (e) {
      setPaused(`no se pudo leer (${describeError(e)})`);
    }
    try {
      const fl = new FairLaunch({ provider, network, wallet: {} as any, constants });
      const list = await fl.listVesting();
      const checked: Row[] = [];
      for (const v of list) {
        const a = v.datum.vesting[0];
        const check = await verifyFromChain(
          provider as any,
          v.datum,
          (seed, totalSupply) => fl.getScripts({ seed, tokenNameHex: a.assetName, totalSupply, teamAmount: a.total }).policyId,
          { vestingAddress: fl.vestingAddress, datumCbor: v.utxo.output.plutusData ?? "" },
        ).catch((e) => ({ verified: false as const, reason: describeError(e) }));
        checked.push({ ...v, check });
      }
      setRows(checked);
    } catch (e) {
      setStatus(`No se pudieron leer los vestings: ${describeError(e)}`);
    }
  };

  useEffect(() => {
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [constants]);

  const myKey = changeAddress ? deserializeAddress(changeAddress).pubKeyHash : "";
  const busy = status.endsWith("…");
  const canAct = walletOk && !!provider && !busy;

  return (
    <section style={box}>
      <h2>Lanzamiento justo (fair launch)</h2>
      <p>
        Una sola transacción acuña todo el suministro (nunca más), deja la porción del equipo en vesting lineal
        (contracts-library <code>vesting/linear</code>) que empieza después del lanzamiento, y paga la comisión del protocolo.
      </p>

      <h3>Protocolo</h3>
      {!protocol && (
        <div>
          <p>No hay un protocolo cargado en este navegador.</p>
          <button onClick={createProtocol} disabled={!canAct}>Crear protocolo (Settings; la comisión va a esta billetera)</button>
          <p>
            o importar uno existente (JSON público):{" "}
            <input value={importText} onChange={(e) => setImportText(e.target.value)} style={{ width: 380 }} />{" "}
            <button
              onClick={() => {
                try {
                  const p = parseProtocol(importText);
                  saveProtocol(p);
                  setProtocol(p);
                } catch (e) {
                  setStatus(`Constantes inválidas: ${describeError(e)}`);
                }
              }}
            >Importar</button>
          </p>
        </div>
      )}
      {protocol && constants && (
        <div>
          <p>
            {official ? (
              <span style={ok}>Protocolo oficial de este repositorio (preprod).</span>
            ) : (
              <span style={warn}>Instancia propia, no es el protocolo oficial: sus lanzamientos no se marcan como oficiales.</span>
            )}{" "}
            {!official && props.network === "preprod" && (
              <button onClick={() => { saveProtocol(null); setProtocol(CANONICAL_PREPROD); }}>Usar el protocolo oficial</button>
            )}
          </p>
          <p>Estado: <b>{paused}</b> · comisión {Number(protocol.feeLovelace) / 1e6} tADA · vesting mínimo {protocol.minVestingMs / 60_000} min</p>
          <p><small>Settings NFT: <span style={mono}>{constants.settings.policyId}</span></small></p>
          <p><small>Constantes (públicas, para importar en otro navegador): <span style={mono}>{JSON.stringify(protocol)}</span></small></p>
          <button onClick={() => setPause(true)} disabled={!canAct || pendingAt !== null}>Pausar lanzamientos</button>{" "}
          <button onClick={() => setPause(false)} disabled={!canAct || pendingAt !== null}>Reanudar</button>{" "}
          {pendingAt !== null && (
            <button onClick={applyPending} disabled={!canAct || now < pendingAt + 20_000}>
              Aplicar cambio pendiente {now < pendingAt + 20_000 ? `(desde las ${new Date(pendingAt + 20_000).toLocaleTimeString()})` : ""}
            </button>
          )}{" "}
          <button onClick={() => { setReadAt("leyendo…"); void refresh(); }} disabled={!provider}>Actualizar</button>{" "}
          <small>{readAt && (readAt.endsWith("…") ? readAt : `leído de la cadena a las ${readAt}`)}</small>
        </div>
      )}

      {protocol && constants && (
        <>
          <h3>Lanzar un token</h3>
          <p>
            Nombre <input value={name} onChange={(e) => setName(e.target.value)} size={10} /> · suministro{" "}
            <input value={supply} onChange={(e) => setSupply(e.target.value)} size={10} /> · equipo{" "}
            <input value={team} onChange={(e) => setTeam(e.target.value)} size={10} /> · duración (min){" "}
            <input value={minutes} onChange={(e) => setMinutes(e.target.value)} size={4} />
          </p>
          <p>
            Dirección del equipo (vacío = esta billetera):{" "}
            <input value={teamAddr} onChange={(e) => setTeamAddr(e.target.value)} style={{ width: 420 }} />
          </p>
          <button onClick={doLaunch} disabled={!canAct}>Lanzar</button>

          <h3>Vestings en el contrato</h3>
          {rows.length === 0 && <p>No hay UTxOs de vesting.</p>}
          {rows.map((r) => {
            const a = r.datum.vesting[0];
            const locked = BigInt(r.utxo.output.amount.find((x) => x.unit === a.policyId + a.assetName)?.quantity ?? "0");
            const vested = vestedQuantity(a.total, r.datum.startTime, r.datum.endTime, now);
            const mine = r.datum.beneficiary.kind === "key" && r.datum.beneficiary.hash === myKey;
            // Claim only the verified lock, and only if it holds what must stay locked
            // (F-PC34-A-01: otherwise the continuation would be paid from the wallet).
            const mustStay = a.total - vested;
            const claimable = r.check?.verified === true && locked > 0n && locked >= mustStay;
            return (
              <div key={r.utxo.input.txHash + r.utxo.input.outputIndex} style={{ borderTop: "1px solid #eee", padding: "8px 0" }}>
                {r.check?.verified && locked === 0n ? (
                  <p style={warn}>✘ Este UTxO no tiene tokens del lanzamiento: no es el bloqueo del equipo (cualquiera puede crear uno con el mismo datum).</p>
                ) : r.check?.verified ? (
                  <p style={ok}>
                    ✔ Verificado on-chain{official ? " (protocolo oficial)" : " contra una instancia propia, no la oficial"}: suministro {r.check.totalSupply.toString()} (fijo), equipo {r.check.teamShare}% en vesting con este calendario.
                    Acuñado en <a href={explorerTx(network, r.check.mintTx)} target="_blank" rel="noreferrer">{r.check.mintTx.slice(0, 16)}…</a>
                  </p>
                ) : (
                  <p style={warn}>✘ No verificado: {r.check?.reason ?? "—"}. No lo tomes como un lanzamiento del protocolo.</p>
                )}
                <p>
                  Token <span style={mono}>{a.policyId.slice(0, 16)}…{Buffer.from(a.assetName, "hex").toString()}</span> · total del equipo{" "}
                  {a.total.toString()} · bloqueado ahora {locked.toString()} · cobrable ahora ≈{(vested - (a.total - locked) > 0n ? vested - (a.total - locked) : 0n).toString()}{" "}
                  <small>(según el reloj de esta computadora; la tx usa la hora de la cadena)</small>
                </p>
                <p>
                  Calendario: {new Date(r.datum.startTime).toLocaleString()} → {new Date(r.datum.endTime).toLocaleString()}
                </p>
                <button onClick={() => claim(r)} disabled={!canAct || !mine || now <= r.datum.startTime || !claimable}>
                  Cobrar lo liberado {mine ? "" : "(solo el equipo)"}
                </button>
              </div>
            );
          })}
        </>
      )}

      {status && <p style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{status}</p>}
      {txHash && (
        <p>
          Tx: <a href={explorerTx(network, txHash)} target="_blank" rel="noreferrer" style={mono}>{txHash}</a>
        </p>
      )}
    </section>
  );
}
