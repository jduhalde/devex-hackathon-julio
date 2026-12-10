// Frontend configuration: which network and which chain provider, with the
// provider key supplied by whoever runs the app (submission rule: "accepts an
// externally provided preprod provider key"). Pure functions: unit-tested.

export type NetworkName = "preprod" | "preview";
export type ProviderKind = "blockfrost" | "koios";

export type FrontendConfig = {
  network: NetworkName;
  provider: ProviderKind;
  /** Blockfrost project id, a Blockfrost-compatible https URL, or Koios token ("" = Koios public tier). */
  key: string;
  /** Where the key came from, to tell the user. */
  keySource: "env" | "session" | "none";
};

export type ConfigResult = { config: FrontendConfig; problems: string[] };

export type EnvLike = Record<string, string | undefined>;

const NETWORKS: readonly NetworkName[] = ["preprod", "preview"];
const PROVIDERS: readonly ProviderKind[] = ["blockfrost", "koios"];

/**
 * A Blockfrost project id is its network name plus 32 letters/digits. Pasted
 * text often carries more (a label, the key pasted twice: 234 chars on 08/12),
 * so take the first well-formed id for the network. Returns the trimmed input
 * when none is found, so the caller's checks report it.
 */
export function extractBlockfrostKey(raw: string, network: NetworkName): { key: string; cleaned: boolean } {
  const t = raw.trim();
  const m = t.match(new RegExp(`${network}[A-Za-z0-9]{32}`));
  if (!m) return { key: t, cleaned: false };
  return { key: m[0], cleaned: m[0] !== t };
}

/**
 * Read the configuration from Vite env vars (frontend/.env.local) and, as a
 * fallback for the key, from a key the user typed in this browser session.
 * Mainnet is refused on purpose: this kit is for testnets.
 */
export function readConfig(env: EnvLike, sessionKey?: string | null): ConfigResult {
  const problems: string[] = [];
  const rawNetwork = (env.VITE_NETWORK ?? "preprod").trim() || "preprod";
  const rawProvider = (env.VITE_PROVIDER ?? "blockfrost").trim() || "blockfrost";

  let network: NetworkName = "preprod";
  if ((NETWORKS as readonly string[]).includes(rawNetwork)) network = rawNetwork as NetworkName;
  else problems.push(`VITE_NETWORK="${rawNetwork}" no es válida (preprod | preview); se usa preprod.`);

  let provider: ProviderKind = "blockfrost";
  if ((PROVIDERS as readonly string[]).includes(rawProvider)) provider = rawProvider as ProviderKind;
  else problems.push(`VITE_PROVIDER="${rawProvider}" no es válido (blockfrost | koios); se usa blockfrost.`);

  const envKey = (provider === "blockfrost" ? env.VITE_BLOCKFROST_PROJECT_ID : env.VITE_KOIOS_TOKEN) ?? "";
  const session = (sessionKey ?? "").trim();
  let key = envKey.trim();
  let keySource: FrontendConfig["keySource"] = key ? "env" : "none";
  if (!key && session) {
    key = session;
    keySource = "session";
  }

  // A Blockfrost-COMPATIBLE endpoint given as a URL (e.g. Demeter, which IOG points to
  // since Blockfrost stopped accepting new accounts on 2026-12-01): its access key is in
  // the URL itself. The wallet/provider network check (R-06) still runs on it.
  if (provider === "blockfrost" && /^https:\/\//.test(key)) {
    if (!key.toLowerCase().includes(network)) {
      problems.push(`La URL del proveedor no menciona "${network}": revisá que sea de ${network}.`);
    }
    return { config: { network, provider, key, keySource }, problems };
  }
  if (provider === "blockfrost") {
    const ex = extractBlockfrostKey(key, network);
    if (ex.cleaned) {
      problems.push(`Aviso: el texto de la clave tenía ${key.length} caracteres; se usa el project id que contiene (${ex.key.length}).`);
      key = ex.key;
    }
    if (!key) problems.push("Falta la clave de Blockfrost: cargala en frontend/.env.local o en el campo de abajo.");
    else if (!key.startsWith(network)) {
      // Blockfrost project ids start with their network name ("preprod…").
      problems.push(`La clave de Blockfrost no es de ${network} (empieza con "${key.slice(0, 7)}…"): la billetera y el proveedor estarían en redes distintas.`);
    } else if (key.length !== network.length + 32) {
      problems.push(`La clave de Blockfrost tiene ${key.length} caracteres; un project id de ${network} tiene ${network.length + 32}.`);
    }
  }
  return { config: { network, provider, key, keySource }, problems };
}

/** Explorer link for a transaction on the configured network. */
export function explorerTx(network: NetworkName, txHash: string): string {
  return `https://${network}.cardanoscan.io/transaction/${txHash}`;
}
