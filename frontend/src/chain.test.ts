import { describe, expect, it } from "vitest";

import { toBech32 } from "./chain";

// Preprod address of the V-1 escrow v2 (checkpoint), and its hex form.
const BECH32 = "addr_test1wpf35dfeknl82utpqrqsgkn4e7w28xhsvn393r06c5p0cksmey7jr";

describe("toBech32", () => {
  it("bech32 stays bech32", () => {
    expect(toBech32(BECH32)).toBe(BECH32);
  });
  it("hex (as CIP-30 returns it) becomes the same bech32", async () => {
    const { deserializeAddress } = await import("@meshsdk/core-cst");
    const hex = deserializeAddress(BECH32).toBytes();
    expect(toBech32(hex)).toBe(BECH32);
  });
});

import { scriptHashToBech32 } from "@meshsdk/core-cst";

import { makeBuilder, scriptAddress } from "./chain";
import escrowBlueprint from "./__fixtures__escrow_plutus.json";

describe("scriptAddress", () => {
  it("matches the enterprise address computed independently from the blueprint hash", () => {
    const v = escrowBlueprint.validators.find((x) => x.title === "escrow.escrow.spend")!;
    expect(v.hash).toBe("94e352131fe045628ae4368c9957be04299e75d70db420661af9b5af");
    const builder = makeBuilder({ network: "preprod", provider: "koios", key: "", keySource: "none" }, undefined as never);
    expect(scriptAddress(builder, v.compiledCode)).toBe(scriptHashToBech32(v.hash, undefined, 0));
  });
});

import { compareUtxoSets, keepProviderKnown } from "./chain";

describe("compareUtxoSets (R-06)", () => {
  const a = { txHash: "aa", outputIndex: 0 };
  const b = { txHash: "bb", outputIndex: 1 };
  it("control: a wallet UTxO is at the provider", () => {
    expect(compareUtxoSets([a, b], [b]).check).toBe("ok");
  });
  it("a just-created UTxO the provider has not indexed does not cause a false mismatch", () => {
    expect(compareUtxoSets([a, b], [a]).check).toBe("ok");
  });
  it("provider listed other UTxOs, none of the wallet's: mismatch", () => {
    expect(compareUtxoSets([a], [b]).check).toBe("mismatch");
  });
  it("provider returned nothing: unverified (Koios in Mesh returns [] on errors, DX #68)", () => {
    expect(compareUtxoSets([a, b], []).check).toBe("unverified");
  });
  it("provider failed: unverified, not mismatch", () => {
    expect(compareUtxoSets([a], new Error("boom"))).toEqual({ check: "unverified", error: "boom" });
  });
  it("empty wallet", () => {
    expect(compareUtxoSets([], []).check).toBe("empty");
  });
});

describe("keepProviderKnown (stale wallet UTxOs, 10/12)", () => {
  const refOf = (c: string) => c; // test stand-in: the "CBOR" is the ref itself
  const prov = [{ txHash: "a", outputIndex: 0 }, { txHash: "b", outputIndex: 1 }];
  it("control: all known → all kept", () => {
    expect(keepProviderKnown(["a#0", "b#1"], refOf, prov)).toEqual(["a#0", "b#1"]);
  });
  it("drops a UTxO the provider no longer lists", () => {
    expect(keepProviderKnown(["a#0", "b#1", "x#9"], refOf, prov)).toEqual(["a#0", "b#1"]);
  });
  it("keeps the wallet list if the provider failed", () => {
    expect(keepProviderKnown(["x#9"], refOf, new Error("403"))).toEqual(["x#9"]);
  });
  it("keeps the wallet list if nothing would remain (provider lagging)", () => {
    expect(keepProviderKnown(["x#9"], refOf, prov)).toEqual(["x#9"]);
  });
});
