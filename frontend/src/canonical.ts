// The protocol instance this repo deployed on preprod (README "Deployed on
// preprod"). The page labels a launch "official" only against these constants
// (PC3, G-PC34-A-01); any other set is shown as a separate instance.
export type StoredProtocol = {
  deployment: { seedUtxo: { txHash: string; outputIndex: number }; authKeyHash: string; applyDelay: number };
  feeAddress: string;
  feeLovelace: string;
  minVestingMs: number;
};

export const CANONICAL_PREPROD: StoredProtocol = {
  deployment: {
    seedUtxo: { txHash: "344557ae2d9e6a118c42c90624380dfe820d20812d4d998fdc2051c336a42925", outputIndex: 1 },
    authKeyHash: "b10cade412899a95819250655a8800d6057ace2fd8a10809ff240dde",
    applyDelay: 0,
  },
  feeAddress:
    "addr_test1qzcset0yz2ye49vpjfgx2k5gqrtq27kw9lv2zzqflujqmhkl7ah8z9tfyecm2cv9ymq6s4pfa6glrxqar9k3pwjn4uxs2qzyua",
  feeLovelace: "5000000",
  minVestingMs: 1_200_000,
};

const HEX64 = /^[0-9a-f]{64}$/;
const HEX56 = /^[0-9a-f]{56}$/;

/** Parse and validate an imported protocol JSON; throws with a reason. */
export function parseProtocol(text: string): StoredProtocol {
  let p: any;
  try {
    p = JSON.parse(text);
  } catch {
    throw new Error("no es JSON");
  }
  const d = p?.deployment;
  if (!d || !HEX64.test(d.seedUtxo?.txHash ?? "") || !Number.isInteger(d.seedUtxo?.outputIndex) || d.seedUtxo.outputIndex < 0) {
    throw new Error("deployment.seedUtxo inválido");
  }
  if (!HEX56.test(d.authKeyHash ?? "")) throw new Error("deployment.authKeyHash inválido");
  if (!Number.isInteger(d.applyDelay) || d.applyDelay < 0) throw new Error("deployment.applyDelay inválido");
  if (typeof p.feeAddress !== "string" || !p.feeAddress.startsWith("addr_test1")) throw new Error("feeAddress no es de una red de prueba");
  if (typeof p.feeLovelace !== "string" || !/^[1-9][0-9]*$/.test(p.feeLovelace)) throw new Error("feeLovelace inválido");
  if (!Number.isInteger(p.minVestingMs) || p.minVestingMs <= 0) throw new Error("minVestingMs inválido");
  return {
    deployment: { seedUtxo: { txHash: d.seedUtxo.txHash, outputIndex: d.seedUtxo.outputIndex }, authKeyHash: d.authKeyHash, applyDelay: d.applyDelay },
    feeAddress: p.feeAddress,
    feeLovelace: p.feeLovelace,
    minVestingMs: p.minVestingMs,
  };
}

export function isCanonical(p: StoredProtocol): boolean {
  return JSON.stringify(parseProtocol(JSON.stringify(p))) === JSON.stringify(CANONICAL_PREPROD);
}
