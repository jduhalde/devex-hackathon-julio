// CIP-30 browser wallets (Lace, Eternl, ...). MeshJS 2's TxBuilder takes the
// CIP-30 API object directly as the payer, so no wallet wrapper is needed.
import type { Cip30WalletApi } from "@meshsdk/core";

export type InstalledWallet = { key: string; name: string; icon: string; apiVersion: string };

type Cip30Entry = {
  name?: string;
  icon?: string;
  apiVersion?: string;
  enable?: () => Promise<Cip30WalletApi>;
};

function cardanoNamespace(): Record<string, Cip30Entry> {
  const w = window as unknown as { cardano?: Record<string, Cip30Entry> };
  return w.cardano ?? {};
}

export function listWallets(): InstalledWallet[] {
  return Object.entries(cardanoNamespace())
    .filter(([, e]) => e && typeof e.enable === "function" && typeof e.name === "string")
    .map(([key, e]) => ({ key, name: e.name ?? key, icon: e.icon ?? "", apiVersion: e.apiVersion ?? "?" }));
}

export async function enableWallet(key: string): Promise<Cip30WalletApi> {
  const entry = cardanoNamespace()[key];
  if (!entry?.enable) throw new Error(`La billetera "${key}" no está instalada.`);
  return entry.enable();
}
