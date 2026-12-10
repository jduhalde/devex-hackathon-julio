import { describe, expect, it } from "vitest";

import { describeError, errorChain, errorHint } from "./errors";

class FakePlanError extends Error {
  constructor(public code: string, msg: string, public details?: unknown, cause?: unknown) {
    super(msg, { cause });
  }
}

describe("errorChain", () => {
  it("control: plain Error is one line", () => {
    expect(errorChain(new Error("boom"))).toEqual(["boom"]);
  });
  it("walks code, details and cause (ledger reason surfaces)", () => {
    const ledger = new Error('ConwayMempoolFailure "All inputs are spent"');
    const e = new FakePlanError("SUBMIT_FAILED", "submit failed", { reason: "refused", status: 400 }, ledger);
    const lines = errorChain(e);
    expect(lines[0]).toBe('[SUBMIT_FAILED] submit failed {"reason":"refused","status":400}');
    expect(lines[1]).toMatch(/All inputs are spent/);
  });
  it("stops on a cause cycle", () => {
    const a = new Error("a") as Error & { cause?: unknown };
    a.cause = a;
    expect(errorChain(a)).toEqual(["a"]);
  });
  it("string and bigint details", () => {
    expect(errorChain("texto")).toEqual(["texto"]);
    expect(errorChain(new FakePlanError("X", "m", { n: 5n }))[0]).toBe('[X] m {"n":"5"}');
  });
});

describe("errorHint", () => {
  it("control: unknown text gives no hint", () => {
    expect(errorHint(["algo raro"])).toBe("");
  });
  it("spent inputs", () => {
    expect(errorHint(["All inputs are spent"])).toMatch(/esperá ~1 minuto/);
  });
  it("wallet disconnected", () => {
    expect(errorHint(["Extension context invalidated."])).toMatch(/billetera/);
  });
  it("bad provider key", () => {
    expect(errorHint(['{"reason":"unauthorized","status":403}'])).toMatch(/clave de Blockfrost/);
  });
});

describe("describeError", () => {
  it("joins chain and hint", () => {
    const e = new Error("outer", { cause: new Error("All inputs are spent") });
    const t = describeError(e);
    expect(t).toMatch(/outer\n {2}← causa: All inputs are spent\n→ /);
  });
});
