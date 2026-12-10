import { describe, expect, it } from "vitest";

import { explorerTx, extractBlockfrostKey, readConfig } from "./config";

// Well-formed fake project id: "preprod" + 32 letters/digits (39 chars).
const K = "preprod" + "a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6";

describe("readConfig", () => {
  it("control: preprod + blockfrost key from env", () => {
    const r = readConfig({ VITE_NETWORK: "preprod", VITE_PROVIDER: "blockfrost", VITE_BLOCKFROST_PROJECT_ID: K });
    expect(r.problems).toEqual([]);
    expect(r.config).toEqual({ network: "preprod", provider: "blockfrost", key: K, keySource: "env" });
  });
  it("defaults to preprod + blockfrost", () => {
    const r = readConfig({}, "preprodX");
    expect(r.config.network).toBe("preprod");
    expect(r.config.provider).toBe("blockfrost");
    expect(r.config.keySource).toBe("session");
  });
  it("missing blockfrost key is a problem", () => {
    expect(readConfig({}).problems.join()).toMatch(/Falta la clave/);
  });
  it("blockfrost key of another network is a problem (R-06)", () => {
    expect(readConfig({ VITE_BLOCKFROST_PROJECT_ID: "previewABC" }).problems.join()).toMatch(/no es de preprod/);
  });
  it("mainnet is refused", () => {
    const r = readConfig({ VITE_NETWORK: "mainnet", VITE_BLOCKFROST_PROJECT_ID: K });
    expect(r.config.network).toBe("preprod");
    expect(r.problems.join()).toMatch(/no es válida/);
  });
  it("koios without token is allowed (public tier)", () => {
    const r = readConfig({ VITE_PROVIDER: "koios" });
    expect(r.problems).toEqual([]);
    expect(r.config.key).toBe("");
  });
  it("env key wins over session key", () => {
    expect(readConfig({ VITE_BLOCKFROST_PROJECT_ID: "preprodENV" }, "preprodSES").config.key).toBe("preprodENV");
  });
  it("explorer link", () => {
    expect(explorerTx("preprod", "ab")).toBe("https://preprod.cardanoscan.io/transaction/ab");
  });
});

describe("extractBlockfrostKey (08/12: key pasted with label and 6 times)", () => {
  it("control: a clean id is kept as is", () => {
    expect(extractBlockfrostKey(K, "preprod")).toEqual({ key: K, cleaned: false });
  });
  it("label and repetitions are cut to the first id", () => {
    const pasted = `BLOCKFROST_PROJECT_ID=${K}${K}${K}${K}${K}${K}`;
    expect(pasted.length).toBe(22 + 6 * 39);
    expect(extractBlockfrostKey(pasted, "preprod")).toEqual({ key: K, cleaned: true });
  });
  it("no id of that network: input returned trimmed", () => {
    expect(extractBlockfrostKey("  previewXYZ ", "preprod")).toEqual({ key: "previewXYZ", cleaned: false });
  });
  it("readConfig uses the extracted id and says so", () => {
    const r = readConfig({}, `clave: ${K}${K}`);
    expect(r.config.key).toBe(K);
    expect(r.problems.join()).toMatch(/se usa el project id/);
  });
  it("short key is reported with its length", () => {
    expect(readConfig({}, "preprodABC").problems.join()).toMatch(/tiene 10 caracteres/);
  });
});

describe("Blockfrost-compatible URL (Demeter)", () => {
  it("accepts an https URL that names the network", () => {
    const r = readConfig({}, "https://example-key.cardano-preprod-v0.blockfrost-m1.demeter.run");
    expect(r.config.key).toBe("https://example-key.cardano-preprod-v0.blockfrost-m1.demeter.run");
    expect(r.problems).toEqual([]);
  });
  it("warns when the URL does not name the network", () => {
    const r = readConfig({}, "https://example.com/api/v0");
    expect(r.problems.length).toBe(1);
  });
});
