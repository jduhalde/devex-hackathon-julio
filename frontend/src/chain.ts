// Chain access for the frontend: provider from the user's key, a MeshJS 2
// TxBuilder for the configured network, and the wallet ↔ network checks (R-06).
import {
  BlockfrostProvider,
  KoiosProvider,
  output,
  TxBuilder,
  type Cip30WalletApi,
} from "@meshsdk/core";
import { addressToBech32, deserializeAddress, deserializeTxUnspentOutput } from "@meshsdk/core-cst";

import type { FrontendConfig } from "./config";

export type ChainProvider = BlockfrostProvider | KoiosProvider;

export function makeProvider(cfg: FrontendConfig): ChainProvider {
  if (cfg.provider === "blockfrost") return new BlockfrostProvider(cfg.key);
  // Koios: without a token the public tier is used. The typed constructor asks
  // for a token, but passing "" would send an empty "Authorization: Bearer".
  if (cfg.key) return new KoiosProvider(cfg.network, cfg.key);
  const Koios = KoiosProvider as unknown as new (network: string) => KoiosProvider;
  return new Koios(cfg.network);
}

export function makeBuilder(cfg: FrontendConfig, provider: ChainProvider): TxBuilder {
  return new TxBuilder({ network: cfg.network, provider });
}

/** Script address of an UNPARAMETERISED Plutus V3 validator on the configured network. */
export function scriptAddress(builder: TxBuilder, compiledCode: string): string {
  return builder.scriptAddress({ code: compiledCode, version: "V3" });
}

/** CIP-30 returns addresses in hex; show and use them in bech32. */
export function toBech32(address: string): string {
  return addressToBech32(deserializeAddress(address));
}

export type ProviderCheck = "ok" | "mismatch" | "empty" | "unverified";

export type WalletInfo = {
  networkId: number;
  changeAddress: string;
  utxoCount: number;
  /**
   * R-06, wallet vs provider network (preprod and preview share network id 0):
   * "ok"         at least one wallet UTxO is at the provider (a just-created,
   *              not yet indexed UTxO cannot fool it);
   * "mismatch"   the provider listed UTxOs for the address, none of them the wallet's;
   * "empty"      the wallet has no UTxOs, nothing to compare;
   * "unverified" the provider query failed: say so, do not guess a network.
   */
  providerCheck: ProviderCheck;
  /** Why the check is "unverified". */
  checkError?: string;
  /** Diagnostics shown on the page: UTxOs the provider listed for the address, and how many are the wallet's. */
  providerUtxoCount: number | null;
  commonUtxoCount: number;
};

type OutRef = { txHash: string; outputIndex: number };

/** Pure decision, unit-tested: compare the wallet's UTxO refs with the provider's. */
export function compareUtxoSets(wallet: OutRef[], provider: OutRef[] | Error): { check: ProviderCheck; error?: string } {
  if (wallet.length === 0) return { check: "empty" };
  if (provider instanceof Error) return { check: "unverified", error: provider.message };
  // An EMPTY answer is not proof of another network: MeshJS's KoiosProvider
  // (provider 1.9.2) returns [] on ANY error in fetchAddressUTxOs (DX #68).
  if (provider.length === 0) return { check: "unverified", error: "el proveedor no devolvió UTxOs para esta dirección" };
  const at = new Set(provider.map((u) => `${u.txHash}#${u.outputIndex}`));
  return { check: wallet.some((u) => at.has(`${u.txHash}#${u.outputIndex}`)) ? "ok" : "mismatch" };
}

export async function inspectWallet(api: Cip30WalletApi, provider: ChainProvider): Promise<WalletInfo> {
  const networkId = await api.getNetworkId();
  const changeAddress = toBech32(await api.getChangeAddress());
  const utxosCbor = (await api.getUtxos()) ?? [];
  const walletRefs: OutRef[] = utxosCbor.map((cbor) => {
    const input = deserializeTxUnspentOutput(cbor).input();
    return { txHash: input.transactionId().toString(), outputIndex: Number(input.index()) };
  });
  let providerRefs: OutRef[] | Error = [];
  if (walletRefs.length > 0) {
    try {
      providerRefs = (await provider.fetchAddressUTxOs(changeAddress)).map((u) => u.input);
    } catch (e) {
      providerRefs = e instanceof Error ? e : new Error(String(e));
    }
  }
  const { check, error } = compareUtxoSets(walletRefs, providerRefs);
  if (providerRefs instanceof Error) console.error("[R-06] provider query failed:", providerRefs);
  const providerUtxoCount = providerRefs instanceof Error ? null : providerRefs.length;
  const keys = new Set(providerRefs instanceof Error ? [] : providerRefs.map((u) => `${u.txHash}#${u.outputIndex}`));
  const commonUtxoCount = walletRefs.filter((u) => keys.has(`${u.txHash}#${u.outputIndex}`)).length;
  console.info("[R-06]", { wallet: walletRefs, provider: providerRefs, check });
  return {
    networkId,
    changeAddress,
    utxoCount: utxosCbor.length,
    providerCheck: check,
    checkError: error,
    providerUtxoCount,
    commonUtxoCount,
  };
}

/**
 * Smoke test of the whole pipeline (build → wallet signs → submit) without any
 * script: pay `lovelace` to the wallet's own change address.
 */
export async function sendToSelf(
  builder: TxBuilder,
  api: Cip30WalletApi,
  changeAddress: string,
  lovelace: bigint,
  onSubmitted: (txHash: string) => void,
): Promise<{ txHash: string; blockHeight?: number; slot?: number }> {
  const built = await builder.build([output({ address: changeAddress, value: { lovelace } })], { payer: api });
  await built.sign();
  await built.submit();
  onSubmitted(built.txHash);
  // Submitted is not confirmed: wait until the provider sees it in a block.
  const inclusion = await built.awaitInclusion({ timeoutMs: 180_000 });
  return { txHash: built.txHash, blockHeight: inclusion.blockHeight, slot: inclusion.slot };
}

/**
 * Pure, unit-tested: keep only the wallet UTxOs (CIP-30 CBOR) that the provider
 * still lists. Lace can list UTxOs that a previous tx already spent for minutes
 * (10/12: BadInputsUTxO twice). If the provider gives nothing to compare with,
 * or nothing would remain, keep the wallet's list as it is.
 */
export function keepProviderKnown(walletCbor: string[], refOf: (cbor: string) => string, providerRefs: OutRef[] | Error): string[] {
  if (providerRefs instanceof Error || providerRefs.length === 0) return walletCbor;
  const known = new Set(providerRefs.map((u) => `${u.txHash}#${u.outputIndex}`));
  const kept = walletCbor.filter((c) => known.has(refOf(c)));
  return kept.length > 0 ? kept : walletCbor;
}

/** A CIP-30 api whose getUtxos only returns UTxOs the provider still lists. */
export function withProviderCheckedUtxos(api: Cip30WalletApi, provider: ChainProvider, changeAddress: string): Cip30WalletApi {
  const refOf = (cbor: string) => {
    const input = deserializeTxUnspentOutput(cbor).input();
    return `${input.transactionId().toString()}#${Number(input.index())}`;
  };
  const getUtxos = async (...args: unknown[]) => {
    const all = ((await (api.getUtxos as (...a: unknown[]) => Promise<string[] | undefined>)(...args)) ?? []) as string[];
    let providerRefs: OutRef[] | Error;
    try {
      providerRefs = (await provider.fetchAddressUTxOs(changeAddress)).map((u) => u.input);
    } catch (e) {
      providerRefs = e instanceof Error ? e : new Error(String(e));
    }
    const kept = keepProviderKnown(all, refOf, providerRefs);
    if (kept.length !== all.length) console.info(`[wallet] ${all.length - kept.length} UTxO(s) listed by the wallet but already spent: not used`);
    return kept;
  };
  return new Proxy(api, {
    get(target, prop) {
      if (prop === "getUtxos") return getUtxos;
      const v = (target as unknown as Record<string | symbol, unknown>)[prop];
      return typeof v === "function" ? (v as (...a: unknown[]) => unknown).bind(target) : v;
    },
  });
}
