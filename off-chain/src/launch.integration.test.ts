import { existsSync } from "node:fs";

import { config as loadDotenv } from "dotenv";
import { MeshWallet, YaciProvider, deserializeAddress, stringToHex } from "@meshsdk/core";
import type { BuiltTx } from "@meshsdk/core";
import { describe, expect, it } from "vitest";

import { hasBundledBlueprint } from "./contract.js";
import { FairLaunch } from "./launch.js";
import { chainTime, launchSettings, ProtocolSettings } from "./settings.js";
import { resolveNetwork, waitForTx, waitUntil } from "./node.js";

// End-to-end test of the fair launch against a local Yaci devnet (spec §8):
// Settings launched → a launch is rejected while paused → launch while live
// (mint + vesting + tagged fee) → a partial claim by the team → the final claim.
// Runs only when a devnet is up and the blueprint is bundled (like the
// template's test), so `just test` runs it from the devnet component.

for (const path of ["../.env", ".env.local", ".env"]) {
  if (existsSync(path)) loadDotenv({ path, override: false });
}
const indexerUrl = (process.env.INDEXER_URL ?? "").trim();
const adminUrl = (process.env.YACI_ADMIN_URL ?? "http://localhost:10000").trim();
const canRun = indexerUrl !== "" && hasBundledBlueprint();

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function signAndSubmit(built: BuiltTx): Promise<string> {
  await built.sign();
  await built.submit();
  return built.txHash;
}

async function poll<T>(fn: () => Promise<T>, ok: (v: T) => boolean, tries = 60, ms = 1000): Promise<T> {
  let last!: T;
  for (let i = 0; i < tries; i++) {
    last = await fn();
    if (ok(last)) return last;
    await wait(ms);
  }
  throw new Error("timed out waiting for the devnet to reach the expected state");
}

async function freshWallet(provider: YaciProvider) {
  const brewed = MeshWallet.brew();
  const words = Array.isArray(brewed) ? brewed : String(brewed).split(" ");
  const wallet = new MeshWallet({
    networkId: 0,
    fetcher: provider,
    submitter: provider,
    key: { type: "mnemonic", words },
  });
  await wallet.init();
  return { wallet, words, address: await wallet.getChangeAddress() };
}

(canRun ? describe : describe.skip)("Fair launch on a Yaci devnet", () => {
  it("launches with vesting + fee, rejects while paused, and vests linearly", async () => {
    const provider = new YaciProvider(indexerUrl, adminUrl);
    const admin = await freshWallet(provider); // Settings admin + launcher
    const team = await freshWallet(provider); // beneficiary
    const treasury = await freshWallet(provider); // fee receiver (never signs)

    // The faucet can fail transiently (busy UTxO): retry a few times.
    const topup = async (address: string, ada: string) => {
      for (let i = 1; ; i++) {
        try {
          await provider.addressTopup(address, ada);
          return;
        } catch (e) {
          if (i >= 5) throw e;
          await wait(3000 * i);
        }
      }
    };
    for (const w of [admin, team]) {
      await topup(w.address, "10");
      await topup(w.address, "10000");
    }
    await poll(() => provider.fetchAddressUTxOs(admin.address), (u) => u.length >= 2);
    await poll(() => provider.fetchAddressUTxOs(team.address), (u) => u.length >= 2);

    const network = await resolveNetwork(
      { network: "preview", networkId: 0, provider: { kind: "yaci", url: indexerUrl, adminUrl }, mnemonic: admin.words },
      provider,
    );

    // Settings (contracts-library, Use layer), unpaused.
    const settingsInput = { provider, wallet: admin.wallet, network };
    const s = await launchSettings({ ...settingsInput, applyDelay: 0 });
    await waitForTx(provider, await signAndSubmit(s.built));
    const settings = new ProtocolSettings({ ...settingsInput, deployment: s.deployment });
    const setPaused = async (paused: boolean) => {
      const p = await settings.proposePaused(paused);
      await waitForTx(provider, await signAndSubmit(p.built));
      await waitUntil(provider, p.applyAfter);
      await waitForTx(provider, await signAndSubmit(await settings.apply()));
      expect(await settings.read()).toEqual({ paused, pending: null });
    };

    const feeLovelace = 5_000_000n;
    const constants = {
      settings: settings.ref,
      feeAddress: treasury.address,
      feeLovelace,
      minVestingMs: 60_000,
    };
    const launcher = new FairLaunch({ provider, network, wallet: admin.wallet, constants });
    const teamKeyHash = deserializeAddress(team.address).pubKeyHash;
    const request = {
      tokenNameHex: stringToHex("FAIR"),
      totalSupply: 1_000_000n,
      teamAmount: 200_000n,
      teamKeyHash,
      vestingMs: 120_000,
      ttlMs: 60_000,
      recoveryAfterMs: 60_000,
    };

    // Paused: the launch policy rejects (script evaluation fails at build).
    await setPaused(true);
    await expect(launcher.launch(request)).rejects.toThrow();
    await setPaused(false);

    // Live: launch.
    const { built, scripts, datum } = await launcher.launch(request);
    await waitForTx(provider, await signAndSubmit(built));

    const outs = await provider.fetchUTxOs(built.txHash);
    const vestingOut = outs.find((u) => u.output.address === scripts.vestingAddress);
    expect(vestingOut, "vesting output").toBeDefined();
    expect(vestingOut!.output.amount.find((a) => a.unit === scripts.unit)?.quantity).toBe("200000");
    const feeOut = outs.find((u) => u.output.address === treasury.address);
    expect(BigInt(feeOut!.output.amount.find((a) => a.unit === "lovelace")!.quantity)).toBeGreaterThanOrEqual(feeLovelace);
    // The launcher holds the public allocation.
    const launcherTokens = (await provider.fetchAddressUTxOs(admin.address))
      .flatMap((u) => u.output.amount)
      .filter((a) => a.unit === scripts.unit)
      .reduce((n, a) => n + BigInt(a.quantity), 0n);
    expect(launcherTokens).toBe(800_000n);
    expect(datum.startTime).toBeGreaterThan((await chainTime(provider)) - 1);

    // Team claims half-way: part is paid, the rest stays at the script.
    const teamSide = new FairLaunch({ provider, network, wallet: team.wallet, constants });
    const listed = await teamSide.listVesting();
    const mine = listed.find((v) => v.utxo.input.txHash === built.txHash);
    expect(mine).toBeDefined();
    await waitUntil(provider, datum.startTime + 60_000 + 5_000);
    const claim1 = await teamSide.claim(mine!.utxo, mine!.datum);
    await waitForTx(provider, await signAndSubmit(claim1));
    const after1 = (await teamSide.listVesting()).find((v) => v.utxo.input.txHash === claim1.txHash);
    expect(after1, "continuation with the remainder").toBeDefined();
    const left = BigInt(after1!.utxo.output.amount.find((a) => a.unit === scripts.unit)!.quantity);
    expect(left).toBeGreaterThan(0n);
    expect(left).toBeLessThan(200_000n);

    // Someone other than the team cannot claim (the key guard is the team's).
    const stranger = new FairLaunch({ provider, network, wallet: admin.wallet, constants });
    // Building works (the guard only names the team key); the ledger refuses the
    // tx without the team's signature, so sign + submit must fail.
    const strangerClaim = await stranger.claim(after1!.utxo, after1!.datum);
    await expect(signAndSubmit(strangerClaim)).rejects.toThrow();

    // After the end: the team claims the rest; nothing stays locked.
    await waitUntil(provider, datum.endTime + 5_000);
    const claim2 = await teamSide.claim(after1!.utxo, after1!.datum);
    await waitForTx(provider, await signAndSubmit(claim2));
    const leftover = (await teamSide.listVesting()).filter((v) => v.datum.vesting[0].policyId === scripts.policyId);
    expect(leftover).toHaveLength(0);
  }, 900_000);
});
