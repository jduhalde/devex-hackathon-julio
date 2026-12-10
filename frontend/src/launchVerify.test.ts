import { describe, expect, it } from "vitest";
import { verifyFromChain } from "./launchVerify";

const policy = "ab".repeat(28);
const name = "46414952";
const datum = {
  beneficiary: { kind: "key", hash: "bb".repeat(28) },
  locker: { kind: "key", hash: "bb".repeat(28) },
  vesting: [{ policyId: policy, assetName: name, total: 200_000n }],
  startTime: 1,
  endTime: 2,
  recoveryTime: 3,
} as const;

function chain(over: Record<string, unknown> = {}) {
  const data: Record<string, unknown> = {
    [`assets/${policy}${name}`]: { quantity: "1000000" },
    [`assets/${policy}${name}/history`]: [{ tx_hash: "aa".repeat(32), action: "minted", amount: "1000000" }],
    [`txs/${"aa".repeat(32)}/utxos`]: {
      inputs: [
        { tx_hash: "cc".repeat(32), output_index: 0 },
        { tx_hash: "dd".repeat(32), output_index: 3 },
      ],
      outputs: [{ address: "addr_test1wvesting", amount: [{ unit: policy + name, quantity: "200000" }], inline_datum: "d8799fabcd" }],
    },
    ...over,
  };
  return { get: async (p: string) => { if (!(p in data)) throw new Error("404"); return data[p]; } };
}

// The canonical policy for seed dd#3 and supply 1_000_000 (stand-in for the script hash).
const recompute = (seed: { txHash: string; outputIndex: number }, total: bigint) =>
  seed.txHash === "dd".repeat(32) && seed.outputIndex === 3 && total === 1_000_000n ? policy : "00".repeat(28);

const LOCK = { vestingAddress: "addr_test1wvesting", datumCbor: "d8799fabcd" };

describe("verifyFromChain", () => {
  it("rejects a schedule that is not the one written at launch (G-PC34-A-02)", async () => {
    const r = await verifyFromChain(chain(), datum as any, recompute, { ...LOCK, datumCbor: "d8799fffff" });
    expect(r).toMatchObject({ verified: false, reason: "el calendario de este UTxO no es el que fijó el lanzamiento" });
  });
  it("rejects when the mint tx left no lock at the vesting address", async () => {
    const r = await verifyFromChain(chain(), datum as any, recompute, { ...LOCK, vestingAddress: "addr_test1wother" });
    expect(r.verified).toBe(false);
  });
  it("control: verifies with the seed found among the mint inputs", async () => {
    const r = await verifyFromChain(chain(), datum as any, recompute, LOCK);
    expect(r).toMatchObject({ verified: true, totalSupply: 1_000_000n, teamShare: 20 });
  });
  it("rejects when the policy does not match the canonical constants", async () => {
    const r = await verifyFromChain(chain(), datum as any, () => "00".repeat(28), LOCK);
    expect(r.verified).toBe(false);
  });
  it("rejects a token minted twice", async () => {
    const r = await verifyFromChain(
      chain({ [`assets/${policy}${name}/history`]: [
        { tx_hash: "aa".repeat(32), action: "minted", amount: "500000" },
        { tx_hash: "ee".repeat(32), action: "minted", amount: "500000" },
      ] }),
      datum as any,
      recompute,
      LOCK,
    );
    expect(r).toMatchObject({ verified: false, reason: "el token se acuñó 2 veces" });
  });
  it("rejects when supply differs from the single mint (e.g. burnt later)", async () => {
    const r = await verifyFromChain(chain({ [`assets/${policy}${name}`]: { quantity: "999999" } }), datum as any, recompute, LOCK);
    expect(r.verified).toBe(false);
  });
  it("ignores reference and collateral inputs as seed candidates", async () => {
    const r = await verifyFromChain(
      chain({ [`txs/${"aa".repeat(32)}/utxos`]: { inputs: [{ tx_hash: "dd".repeat(32), output_index: 3, reference: true }] } }),
      datum as any,
      recompute,
      LOCK,
    );
    expect(r.verified).toBe(false);
  });
});
