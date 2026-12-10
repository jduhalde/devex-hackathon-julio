import { describe, expect, it } from "vitest";
import { mConStr0, serializeData } from "@meshsdk/core";
import { vestingDatumToData, type VestingDatum } from "@contracts-library/meshjs";

import { parseVestingDatum } from "./launch.js";

const datum: VestingDatum = {
  beneficiary: { kind: "key", hash: "bb".repeat(28) },
  locker: { kind: "key", hash: "bb".repeat(28) },
  vesting: [{ policyId: "ab".repeat(28), assetName: "46414952", total: 200_000n }],
  startTime: 1_800_000_000_000,
  endTime: 1_800_000_600_000,
  recoveryTime: 1_800_000_660_000,
};

describe("parseVestingDatum", () => {
  it("control: round-trips the datum the launch tx writes", () => {
    expect(parseVestingDatum(serializeData(vestingDatumToData(datum)))).toEqual(datum);
  });
  it("rejects a datum with one extra field", () => {
    const d: any = vestingDatumToData(datum);
    const extra = mConStr0([...d.fields, 7]);
    expect(() => parseVestingDatum(serializeData(extra))).toThrow();
  });
  it("rejects another constructor", () => {
    const d: any = vestingDatumToData(datum);
    const other = { alternative: 1, fields: d.fields };
    expect(() => parseVestingDatum(serializeData(other as any))).toThrow();
  });
});

// F-PC34-A-01 (auditor's test, adapted): claim must never make the claimer deposit.
import { DEFAULT_PROTOCOL_PARAMETERS, DEFAULT_V1_COST_MODEL_LIST, DEFAULT_V2_COST_MODEL_LIST, DEFAULT_V3_COST_MODEL_LIST, type UTxO } from "@meshsdk/core";
import { hasBundledBlueprint } from "./contract.js";
import { FairLaunch } from "./launch.js";
import { settingsRefFor } from "./settings.js";

const MIN = 60_000;
const T0 = Date.UTC(2026, 11, 10, 15, 0, 0);
const NOW = T0 + 15 * MIN;
const TEAM_ADDR = "addr_test1qzcset0yz2ye49vpjfgx2k5gqrtq27kw9lv2zzqflujqmhkl7ah8z9tfyecm2cv9ymq6s4pfa6glrxqar9k3pwjn4uxs2qzyua";
const TEAM_KEY = "b10cade412899a95819250655a8800d6057ace2fd8a10809ff240dde";
const NAME = "46414952";

function scenario() {
  const utxos: UTxO[] = [];
  const provider: any = {
    get: async (path: string) => {
      if (path === "blocks/latest") return { time: NOW / 1000 };
      throw new Error(`404 ${path}`);
    },
    fetchProtocolParameters: async () => DEFAULT_PROTOCOL_PARAMETERS,
    fetchCostModels: async () => [DEFAULT_V1_COST_MODEL_LIST, DEFAULT_V2_COST_MODEL_LIST, DEFAULT_V3_COST_MODEL_LIST],
    fetchUTxOs: async (hash: string, index?: number) =>
      utxos.filter((u) => u.input.txHash === hash && (index === undefined || u.input.outputIndex === index)),
    fetchAddressUTxOs: async (address: string) => utxos.filter((u) => u.output.address === address),
  };
  const wallet = { getChangeAddress: async () => TEAM_ADDR, getUtxos: async () => utxos.filter((u) => u.output.address === TEAM_ADDR) };
  const fl = new FairLaunch({
    provider,
    network: "preprod",
    wallet: wallet as any,
    constants: {
      settings: settingsRefFor({ seedUtxo: { txHash: "00".repeat(32), outputIndex: 0 }, authKeyHash: "00".repeat(28), applyDelay: 0 }, 0),
      feeAddress: TEAM_ADDR,
      feeLovelace: 5_000_000n,
      minVestingMs: 20 * MIN,
    },
  });
  const s = fl.getScripts({ seed: { txHash: "11".repeat(32), outputIndex: 0 }, tokenNameHex: NAME, totalSupply: 1_000_000n, teamAmount: 200_000n });
  const d: VestingDatum = {
    beneficiary: { kind: "key", hash: TEAM_KEY },
    locker: { kind: "key", hash: TEAM_KEY },
    vesting: [{ policyId: s.policyId, assetName: NAME, total: 200_000n }],
    startTime: T0,
    endTime: T0 + 30 * MIN,
    recoveryTime: T0 + 31 * MIN,
  };
  const vest = (txHash: string, dd: VestingDatum, qty: number): UTxO => ({
    input: { txHash, outputIndex: 0 },
    output: { address: fl.vestingAddress, amount: [{ unit: "lovelace", quantity: "2000000" }, { unit: s.unit, quantity: String(qty) }], plutusData: serializeData(vestingDatumToData(dd)) },
  });
  utxos.push(
    { input: { txHash: "cc".repeat(32), outputIndex: 0 }, output: { address: TEAM_ADDR, amount: [{ unit: "lovelace", quantity: "50000000" }, { unit: s.unit, quantity: "800000" }] } },
    { input: { txHash: "cc".repeat(32), outputIndex: 1 }, output: { address: TEAM_ADDR, amount: [{ unit: "lovelace", quantity: "10000000" }] } },
  );
  const walletDelta = (built: any) => {
    const q = (v: Record<string, bigint>) => BigInt(v?.[s.unit] ?? 0);
    const at = (list: any[]) => list.filter((u) => u.address === TEAM_ADDR).reduce((n, u) => n + q(u.value), 0n);
    return at(built.outputs) - at(built.inputs);
  };
  const pick = async (txHash: string) => (await fl.listVesting()).find((r) => r.utxo.input.txHash === txHash)!;
  return { fl, utxos, d, vest, walletDelta, pick };
}

describe.runIf(hasBundledBlueprint())("claim never makes the team deposit (F-PC34-A-01)", () => {
  it("control: claiming the real lock half-way pays 100,000 to the team", async () => {
    const t = scenario();
    t.utxos.push(t.vest("aa".repeat(32), t.d, 200_000));
    const row = await t.pick("aa".repeat(32));
    expect(t.walletDelta(await t.fl.claim(row.utxo, row.datum))).toBe(100_000n);
  });
  it("refuses a UTxO that does not cover the remainder (same datum, 1 token)", async () => {
    const t = scenario();
    t.utxos.push(t.vest("bb".repeat(32), t.d, 1));
    const row = await t.pick("bb".repeat(32));
    await expect(t.fl.claim(row.utxo, row.datum)).rejects.toThrow("must stay locked");
  });
  it("listVesting skips a datum with an empty bundle (F-PC34-A-04)", async () => {
    const t = scenario();
    t.utxos.push(t.vest("ee".repeat(32), { ...t.d, vesting: [] }, 0));
    expect((await t.fl.listVesting()).length).toBe(0);
  });
});
