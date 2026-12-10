import { describe, expect, it } from "vitest";
import { stringToHex } from "@meshsdk/core";

import { hasBundledBlueprint } from "./contract.js";
import { FairLaunch } from "./launch.js";
import { settingsRefFor } from "./settings.js";

// Pure derivation (no wallet, no network): the scripts and ids a launch commits to.
const bundled = hasBundledBlueprint();

function offline(feeLovelace = 5_000_000n): FairLaunch {
  const settings = settingsRefFor(
    { seedUtxo: { txHash: "00".repeat(32), outputIndex: 0 }, authKeyHash: "00".repeat(28), applyDelay: 0 },
    0,
  );
  return new FairLaunch({
    provider: undefined as never,
    wallet: undefined as never,
    network: "preprod",
    constants: {
      settings,
      feeAddress: "addr_test1qzcset0yz2ye49vpjfgx2k5gqrtq27kw9lv2zzqflujqmhkl7ah8z9tfyecm2cv9ymq6s4pfa6glrxqar9k3pwjn4uxs2qzyua",
      feeLovelace,
      minVestingMs: 1_200_000,
    },
  });
}

const params = {
  seed: { txHash: "11".repeat(32), outputIndex: 0 },
  tokenNameHex: stringToHex("FAIR"),
  totalSupply: 1_000_000n,
  teamAmount: 200_000n,
};

describe("FairLaunch scripts", () => {
  // F-PC2-A-03: the policy id depends on the CBOR encoding of the parameters.
  // Our encoder (Mesh applyParamsToScript) must give the same bytes as
  // `aiken blueprint apply` with cbor.serialise: the auditor's parameters
  // (tools/audit, fx.ak) applied with Aiken give 4d8c2455…114e.
  it.runIf(bundled)("same policy id as `aiken blueprint apply` (auditor's parameters)", async () => {
    const { applyParamsToScript, resolveScriptHash, mConStr0 } = await import("@meshsdk/core");
    const { findValidator, bundledBlueprint } = await import("./contract.js");
    const code = findValidator(bundledBlueprint!, "launch.mint");
    const applied = applyParamsToScript(code, [
      "06c43d6078f2528c332d0934e16b387e5d5495a52ddfbb27ce36f8a7",
      "11".repeat(28),
      "73657474696e6773",
      mConStr0([mConStr0(["fe".repeat(28)]), { alternative: 1, fields: [] }]),
      2_000_000,
      1_200_000,
      mConStr0(["aa".repeat(32), 0]),
      "46414952",
      1_000_000,
      200_000,
    ]);
    expect(resolveScriptHash(applied, "V3")).toBe("4d8c245510a6deaa58d645952a676e0bd950bbab35413f3d9515114e");
  });

  it.runIf(bundled)("control: derives a policy id and the vesting address", () => {
    const s = offline().getScripts(params);
    expect(s.policyId).toMatch(/^[0-9a-f]{56}$/);
    expect(s.vestingHash).toBe("06c43d6078f2528c332d0934e16b387e5d5495a52ddfbb27ce36f8a7");
    expect(s.vestingAddress.startsWith("addr_test1w")).toBe(true);
    expect(offline().getScripts(params).policyId).toBe(s.policyId); // deterministic
  });
  it.runIf(bundled)("another seed gives another policy (one-shot)", () => {
    const a = offline().getScripts(params).policyId;
    const b = offline().getScripts({ ...params, seed: { ...params.seed, outputIndex: 1 } }).policyId;
    expect(b).not.toBe(a);
  });
  it.runIf(bundled)("other protocol constants give another policy (verification)", () => {
    const a = offline().getScripts(params).policyId;
    const b = offline(0n).getScripts(params).policyId;
    expect(b).not.toBe(a);
  });
});
