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
