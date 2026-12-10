import { describe, expect, it } from "vitest";
import { CANONICAL_PREPROD, isCanonical, parseProtocol } from "./canonical";

const json = JSON.stringify(CANONICAL_PREPROD);

describe("protocol constants", () => {
  it("control: the canonical JSON parses and is canonical", () => {
    expect(isCanonical(parseProtocol(json))).toBe(true);
  });
  it("another fee is a different instance", () => {
    expect(isCanonical(parseProtocol(json.replace('"5000000"', '"1"')))).toBe(false);
  });
  it("rejects a zero minimum vesting", () => {
    expect(() => parseProtocol(json.replace('"minVestingMs":1200000', '"minVestingMs":0'))).toThrow();
  });
  it("rejects a mainnet fee address", () => {
    expect(() => parseProtocol(json.replace("addr_test1qzc", "addr1qzc"))).toThrow();
  });
  it("rejects text that is not JSON", () => {
    expect(() => parseProtocol("{")).toThrow("no es JSON");
  });
});
