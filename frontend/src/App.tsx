import { useMemo, useState } from "react";
import type { Cip30WalletApi } from "@meshsdk/core";

import { loadBlueprint, summarize } from "./blueprint";
import { inspectWallet, makeBuilder, makeProvider, scriptAddress, sendToSelf, toBech32, type WalletInfo } from "./chain";
import { explorerTx, extractBlockfrostKey, readConfig } from "./config";
import { describeError } from "./errors";
import { enableWallet, listWallets } from "./wallet";
import { LaunchPanel } from "./LaunchPanel";

const SESSION_KEY = "provider-key";

function readSessionKey(): string | null {
  try {
    return sessionStorage.getItem(SESSION_KEY);
  } catch {
    return null;
  }
}

const box: React.CSSProperties = { border: "1px solid #ccc", borderRadius: 8, padding: 16, margin: "16px 0" };
const warn: React.CSSProperties = { color: "#a40000" };
const mono: React.CSSProperties = { fontFamily: "monospace", wordBreak: "break-all" };

export function App() {
  const [sessionKey, setSessionKey] = useState<string | null>(readSessionKey());
  const [keyInput, setKeyInput] = useState("");
  const { config, problems } = useMemo(() => readConfig(import.meta.env, sessionKey), [sessionKey]);
  const ready = config.provider === "koios" || config.key !== "";
  const provider = useMemo(() => (ready ? makeProvider(config) : null), [config, ready]);
  const builder = useMemo(() => (provider ? makeBuilder(config, provider) : null), [config, provider]);

  const blueprint = useMemo(loadBlueprint, []);
  const rows = useMemo(() => (blueprint ? summarize(blueprint) : []), [blueprint]);

  const [api, setApi] = useState<Cip30WalletApi | null>(null);
  const [walletKey, setWalletKey] = useState<string | null>(null);
  const [info, setInfo] = useState<WalletInfo | null>(null);
  const [status, setStatus] = useState<string>("");
  const [txHash, setTxHash] = useState<string>("");
  const [readAt, setReadAt] = useState<string>("");
  const wallets = listWallets();

  const stamp = () => setReadAt(new Date().toLocaleTimeString());

  const saveKey = () => {
    // Keep only the project id if the pasted text carries more (08/12 lesson).
    const raw = keyInput.trim();
    const k = config.provider === "blockfrost" && !raw.startsWith("https://") ? extractBlockfrostKey(raw, config.network).key : raw;
    try {
      sessionStorage.setItem(SESSION_KEY, k);
    } catch {
      /* storage unavailable: keep it in memory only */
    }
    setSessionKey(k);
    setKeyInput("");
  };

  const connect = async (key: string) => {
    setStatus("Conectando…");
    try {
      const a = await enableWallet(key);
      setApi(a);
      setWalletKey(key);
      setInfo(provider ? await inspectWallet(a, provider) : null);
      stamp();
      setStatus("");
    } catch (e) {
      setStatus(`Error al conectar: ${describeError(e)}`);
    }
  };

  // Re-read the wallet (asking it again, in case the extension was reloaded).
  const refresh = async () => {
    if (!walletKey || !provider) return;
    setStatus("Leyendo la billetera…");
    try {
      const a = await enableWallet(walletKey);
      setApi(a);
      setInfo(await inspectWallet(a, provider));
      stamp();
      setStatus("");
    } catch (e) {
      setApi(null);
      setInfo(null);
      setStatus(`No se pudo leer la billetera: ${describeError(e)}`);
    }
  };

  const smokeTest = async () => {
    if (!api || !builder || !info || !walletKey) return;
    setStatus("Armando la transacción…");
    setTxHash("");
    try {
      // R-04: ask the wallet again right before building (an extension that was
      // reloaded invalidates the old API object: "Extension context invalidated"),
      // and re-read the address from it instead of trusting the one shown.
      const fresh = await enableWallet(walletKey);
      setApi(fresh);
      const address = toBech32(await fresh.getChangeAddress());
      if (address !== info.changeAddress) {
        setInfo(provider ? await inspectWallet(fresh, provider) : null);
        setStatus("La billetera cambió de cuenta: revisá los datos y volvé a apretar el botón.");
        return;
      }
      const result = await sendToSelf(builder, fresh, address, 2_000_000n, (hash) => {
        setTxHash(hash);
        setStatus("Enviada; esperando confirmación en un bloque (hasta 3 min)…");
      });
      setStatus(
        `Confirmada en el bloque ${result.blockHeight ?? "?"} (slot ${result.slot ?? "?"}). Si la próxima transacción falla con "inputs spent", esperá ~1 minuto a que la billetera se ponga al día.`,
      );
      if (provider) {
        setInfo(await inspectWallet(fresh, provider));
        stamp();
      }
    } catch (e) {
      setStatus(`Error: ${describeError(e)}`);
    }
  };

  const walletOk = info !== null && info.networkId === 0 && info.providerCheck !== "mismatch";

  return (
    <main style={{ maxWidth: 960, margin: "0 auto", padding: 24, fontFamily: "system-ui, sans-serif" }}>
      <h1>dApp — {config.network}</h1>

      <section style={box}>
        <h2>Proveedor</h2>
        <p>
          {config.provider} · red {config.network} · clave:{" "}
          {config.keySource === "env" ? "de frontend/.env.local" : config.keySource === "session" ? "de esta sesión" : "sin clave"}
        </p>
        {problems.map((p) => (
          <p key={p} style={warn}>{p}</p>
        ))}
        {config.provider === "koios" && (
          <p style={warn}>
            Koios (preprod) no funciona desde el navegador: su respuesta no trae el encabezado CORS
            Access-Control-Allow-Origin (verificado el 07/12/2026). Usá Blockfrost en el frontend.
          </p>
        )}
        {config.keySource !== "env" && (
          <p>
            <input
              type="password"
              placeholder={config.provider === "blockfrost" ? `project id de Blockfrost (${config.network}…) o URL https compatible (Demeter)` : "token de Koios (opcional)"}
              value={keyInput}
              onChange={(e) => setKeyInput(e.target.value)}
              style={{ width: 380 }}
            />{" "}
            <button onClick={saveKey} disabled={!keyInput.trim()}>Usar esta clave</button>
            <br />
            <small>Se guarda solo en esta pestaña del navegador (sessionStorage); no se envía a ningún servidor nuestro.</small>
          </p>
        )}
      </section>

      <section style={box}>
        <h2>Billetera</h2>
        {wallets.length === 0 && <p style={warn}>No se encontró ninguna billetera CIP-30 (instalá Lace o Eternl).</p>}
        {wallets.map((w) => (
          <button key={w.key} onClick={() => connect(w.key)} disabled={!provider} style={{ marginRight: 8 }}>
            {w.icon && <img src={w.icon} alt="" width={16} height={16} />} {w.name}
          </button>
        ))}
        {wallets.length > 0 && !info && (
          <p style={warn}>
            {provider ? "Billetera no conectada: apretá el botón de tu billetera (Lace) y aceptá en la ventana que abre." : "Primero cargá la clave del proveedor (arriba); después conectá la billetera."}
          </p>
        )}
        {info && (
          <div>
            <p>
              <button onClick={refresh}>Actualizar</button>{" "}
              <small>{readAt ? `leído a las ${readAt}` : ""}</small>
            </p>
            <p>Dirección: <span style={mono}>{info.changeAddress}</span></p>
            <p>
              UTxOs: {info.utxoCount}{" "}
              <small>
                (control de red: el proveedor lista {info.providerUtxoCount ?? "—"} para esta dirección; en común con la billetera: {info.commonUtxoCount})
              </small>
            </p>
            {info.networkId !== 0 && <p style={warn}>La billetera está en mainnet: cambiala a {config.network}.</p>}
            {info.providerCheck === "mismatch" && (
              <p style={warn}>Los UTxOs de la billetera no existen en {config.network} según el proveedor: la billetera está en otra red de prueba (por ejemplo, preview).</p>
            )}
            {info.providerCheck === "empty" && <p>La billetera no tiene fondos: pedí tADA en el faucet de {config.network}.</p>}
            {info.providerCheck === "unverified" && (
              <p style={{ color: "#8a5a00" }}>No se pudo verificar la red con el proveedor ({info.checkError}). Comprobá en Lace que esté en {config.network} antes de firmar.</p>
            )}
          </div>
        )}
      </section>

      <LaunchPanel
        provider={provider}
        network={config.network}
        walletKey={walletKey}
        changeAddress={info?.changeAddress ?? null}
        walletOk={walletOk}
      />

      <section style={box}>
        <h2>Contratos (blueprint)</h2>
        {!blueprint && <p style={warn}>No hay blueprint: corré <code>just build</code> en la raíz del proyecto.</p>}
        {rows.length > 0 && (
          <table style={{ borderCollapse: "collapse", width: "100%" }}>
            <thead>
              <tr><th align="left">Validador</th><th align="left">Propósitos</th><th align="left">Hash / policy ID</th><th align="left">Dirección ({config.network})</th></tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.name}>
                  <td>{r.name}</td>
                  <td>{r.purposes.join(", ")}</td>
                  <td style={mono}>{r.parameters > 0 ? `con ${r.parameters} parámetro(s): depende de la instancia` : r.hash}</td>
                  <td style={mono}>
                    {r.parameters > 0 || !r.purposes.includes("spend") || !builder ? "—" : scriptAddress(builder, r.compiledCode)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section style={box}>
        <h2>Prueba de punta a punta</h2>
        <p>Se envía 2 tADA a sí misma: comprueba armar, firmar con la billetera y enviar, sin scripts.</p>
        <button onClick={smokeTest} disabled={!walletOk || !builder}>Enviar transacción de prueba</button>
        {status && <p style={{ whiteSpace: "pre-wrap" }}>{status}</p>}
        {txHash && (
          <p>
            Tx: <a href={explorerTx(config.network, txHash)} target="_blank" rel="noreferrer" style={mono}>{txHash}</a>
          </p>
        )}
      </section>
    </main>
  );
}
