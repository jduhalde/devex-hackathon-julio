import {
  applyParamsToScript,
  BuiltTx,
  deserializeDatum,
  mConStr0,
  mint,
  NetworkInput,
  output,
  referenceInput,
  resolveScriptHash,
  spend,
  TxBuilder,
  TxWallet,
  UTxO,
  validity,
} from "@meshsdk/core";
import {
  addressToData,
  authorizationParts,
  claimRedeemer,
  requiredRemainder,
  vestingDatumToData,
  type VestingDatum,
} from "@contracts-library/meshjs";

import {
  findSettingsUtxo,
  findValidator,
  bundledBlueprint,
  type Blueprint,
  type ContractProvider,
  type SettingsRef,
} from "./contract.js";
import { chainTime } from "./settings.js";

// Fair token launch (spec/launch.md). Framework-agnostic: no Node-only imports,
// so the frontend can use it with a CIP-30 wallet as payer.

import { LANGUAGE_VERSION } from "./contract.js";

/** Lovelace sent with the vesting UTxO and its continuations. */
export const VESTING_MIN_LOVELACE = 2_000_000n;

/** Protocol constants (spec §4.2 #1–#6, without the vesting hash, which comes from the blueprint). */
export type ProtocolConstants = {
  settings: SettingsRef;
  /** bech32 address that receives the fee. */
  feeAddress: string;
  feeLovelace: bigint;
  minVestingMs: number;
};

/** Per-launch values (spec §4.2 #7–#10). */
export type LaunchParams = {
  seed: { txHash: string; outputIndex: number };
  /** Asset name, hex. */
  tokenNameHex: string;
  totalSupply: bigint;
  teamAmount: bigint;
};

export type LaunchScripts = {
  launchScript: string;
  policyId: string;
  unit: string;
  vestingScript: string;
  vestingHash: string;
  vestingAddress: string;
};

export type LaunchRequest = {
  tokenNameHex: string;
  totalSupply: bigint;
  teamAmount: bigint;
  /** Verification-key hash of the team (beneficiary and locker). */
  teamKeyHash: string;
  /** Vesting length in ms (>= minVestingMs). */
  vestingMs: number;
  /** Extra time after the end before the team may Cancel (spec: recovery > end). */
  recoveryAfterMs?: number;
  /** How long the launch tx stays valid; the vesting starts after it. */
  ttlMs?: number;
};

function blueprintOrThrow(bp: Blueprint | null): Blueprint {
  if (bp === null) {
    throw new Error("No blueprint was bundled: run the on-chain and off-chain `just build`.");
  }
  return bp;
}

/** Normalise a compiled script (no parameters) to the CBOR the builder takes. */
export function vestingScriptCbor(bp: Blueprint | null = bundledBlueprint): string {
  return applyParamsToScript(findValidator(blueprintOrThrow(bp), "vesting.spend"), []);
}

export function launchScriptCbor(
  vestingHash: string,
  c: ProtocolConstants,
  p: LaunchParams,
  bp: Blueprint | null = bundledBlueprint,
): string {
  return applyParamsToScript(findValidator(blueprintOrThrow(bp), "launch.mint"), [
    vestingHash,
    c.settings.policyId,
    c.settings.tokenName,
    addressToData(c.feeAddress),
    c.feeLovelace,
    c.minVestingMs,
    mConStr0([p.seed.txHash, p.seed.outputIndex]),
    p.tokenNameHex,
    p.totalSupply,
    p.teamAmount,
  ]);
}

/** Decode a VestingDatum from an inline datum (CBOR hex). Throws if malformed. */
export function parseVestingDatum(cbor: string): VestingDatum {
  // Mesh 2 decodes constructor indices and ints as bigint (0n), not number.
  const d = deserializeDatum(cbor);
  const f = d.fields;
  if (BigInt(d.constructor ?? -1) !== 0n || !Array.isArray(f) || f.length !== 6) throw new Error("not a VestingDatum");
  const cred = (c: any) => {
    const k = BigInt(c.constructor ?? -1);
    if ((k !== 0n && k !== 1n) || c.fields?.length !== 1 || typeof c.fields[0].bytes !== "string") {
      throw new Error("bad credential");
    }
    return { kind: k === 0n ? "key" : "script", hash: c.fields[0].bytes } as const;
  };
  const int = (x: any) => {
    if (x.int === undefined) throw new Error("bad int");
    return BigInt(x.int);
  };
  return {
    beneficiary: cred(f[0]),
    locker: cred(f[1]),
    vesting: f[2].list.map((a: any) => {
      if (BigInt(a.constructor ?? -1) !== 0n || a.fields?.length !== 3) throw new Error("bad asset");
      return {
      policyId: a.fields[0].bytes,
      assetName: a.fields[1].bytes,
      total: int(a.fields[2]),
      };
    }),
    startTime: Number(int(f[3])),
    endTime: Number(int(f[4])),
    recoveryTime: Number(int(f[5])),
  };
}

export type FairLaunchInput = {
  provider: ContractProvider;
  network: NetworkInput;
  /** A MeshWallet or a CIP-30 api: pays, gets the change, signs. */
  wallet: TxWallet;
  constants: ProtocolConstants;
};

export class FairLaunch {
  private readonly provider: ContractProvider;
  private readonly wallet: TxWallet;
  private readonly constants: ProtocolConstants;
  private readonly builder: TxBuilder;
  readonly vestingScript: string;
  readonly vestingHash: string;
  readonly vestingAddress: string;

  constructor(input: FairLaunchInput) {
    this.provider = input.provider;
    this.wallet = input.wallet;
    this.constants = input.constants;
    this.builder = new TxBuilder({ network: input.network, provider: input.provider });
    this.vestingScript = vestingScriptCbor();
    this.vestingHash = resolveScriptHash(this.vestingScript, LANGUAGE_VERSION);
    this.vestingAddress = this.builder.scriptAddress({
      code: this.vestingScript,
      version: LANGUAGE_VERSION,
    });
  }

  /** Pure: scripts and identifiers of a launch (used by the frontend to verify one). */
  getScripts(p: LaunchParams): LaunchScripts {
    const launchScript = launchScriptCbor(this.vestingHash, this.constants, p);
    const policyId = resolveScriptHash(launchScript, LANGUAGE_VERSION);
    return {
      launchScript,
      policyId,
      unit: policyId + p.tokenNameHex,
      vestingScript: this.vestingScript,
      vestingHash: this.vestingHash,
      vestingAddress: this.vestingAddress,
    };
  }

  /**
   * Build the launch tx (unsigned): mint the whole supply, lock the team
   * allocation at the vesting script, pay the tagged fee, read Settings.
   */
  async launch(req: LaunchRequest): Promise<{ built: BuiltTx; params: LaunchParams; scripts: LaunchScripts; datum: VestingDatum }> {
    if (!(req.teamAmount > 0n && req.teamAmount < req.totalSupply)) {
      throw new Error("teamAmount must be > 0 and < totalSupply");
    }
    if (req.vestingMs < this.constants.minVestingMs || req.vestingMs <= 0) {
      throw new Error(`vesting must last at least ${this.constants.minVestingMs} ms`);
    }
    const settingsUtxo = await findSettingsUtxo(this.provider, this.constants.settings);
    if (settingsUtxo === undefined) throw new Error("Settings UTxO not found: launch Settings first.");

    const { utxos } = await this.builder.readPayer(this.wallet);
    const seed = utxos[0];
    if (seed === undefined) throw new Error("No UTxOs found in wallet");
    const params: LaunchParams = {
      seed: { txHash: seed.txHash, outputIndex: seed.outputIndex },
      tokenNameHex: req.tokenNameHex,
      totalSupply: req.totalSupply,
      teamAmount: req.teamAmount,
    };
    const scripts = this.getScripts(params);

    // The vesting starts after the tx's upper bound (spec L5).
    const now = await chainTime(this.provider);
    const until = now + (req.ttlMs ?? 600_000);
    const startTime = until + 60_000;
    const endTime = startTime + req.vestingMs;
    const datum: VestingDatum = {
      beneficiary: { kind: "key", hash: req.teamKeyHash },
      locker: { kind: "key", hash: req.teamKeyHash },
      vesting: [{ policyId: scripts.policyId, assetName: req.tokenNameHex, total: req.teamAmount }],
      startTime,
      endTime,
      recoveryTime: endTime + (req.recoveryAfterMs ?? 60_000),
    };

    const built = await this.builder.build(
      [
        spend.pubKey({ utxo: seed, label: "seed" }),
        mint.plutus({
          script: { code: scripts.launchScript, version: LANGUAGE_VERSION },
          redeemer: { data: (tx) => mConStr0([tx.output("vesting"), tx.output("fee")]) },
          assets: { [req.tokenNameHex]: req.totalSupply },
        }),
        referenceInput({ utxo: settingsUtxo, label: "settings" }),
        output({
          address: scripts.vestingAddress,
          value: { lovelace: VESTING_MIN_LOVELACE, [scripts.unit]: req.teamAmount },
          datum: { type: "inline", data: vestingDatumToData(datum) },
          label: "vesting",
        }),
        output({
          address: this.constants.feeAddress,
          value: { lovelace: this.constants.feeLovelace },
          datum: { type: "inline", data: scripts.policyId },
          label: "fee",
        }),
        validity({ until }),
      ],
      { payer: this.wallet },
    );
    return { built, params, scripts, datum };
  }

  /** The vesting UTxOs (inline datum that decodes) at the vesting address, with their datum. */
  async listVesting(): Promise<{ utxo: UTxO; datum: VestingDatum }[]> {
    const utxos = await this.provider.fetchAddressUTxOs(this.vestingAddress);
    const out: { utxo: UTxO; datum: VestingDatum }[] = [];
    for (const utxo of utxos) {
      if (!utxo.output.plutusData) continue;
      try {
        const datum = parseVestingDatum(utxo.output.plutusData);
        // Our launches lock exactly one asset; anything else is someone else's UTxO
        // (F-PC34-A-04: an empty bundle crashed the page).
        if (datum.vesting.length !== 1) continue;
        out.push({ utxo, datum });
      } catch {
        // Someone else's UTxO with another datum: not ours to show (R11).
      }
    }
    return out;
  }

  /**
   * Build a Claim (unsigned): the team takes what has vested by `validFrom`
   * (default: chain time) and the remainder goes back to the script.
   */
  async claim(vestingUtxo: UTxO, datum: VestingDatum, validFrom?: number): Promise<BuiltTx> {
    const from = validFrom ?? (await chainTime(this.provider));
    const remainder = requiredRemainder(datum, from);
    // F-PC34-A-01: a UTxO that holds less than what must stay locked would make the
    // continuation be paid from the CLAIMER's wallet (a deposit, not a claim). Refuse.
    for (const a of remainder) {
      const held = BigInt(
        vestingUtxo.output.amount.find((x) => x.unit === a.policyId + a.assetName)?.quantity ?? "0",
      );
      if (held < a.total) {
        throw new Error(
          `This vesting UTxO holds ${held} but ${a.total} must stay locked: claiming it would lock tokens from your wallet. Not built.`,
        );
      }
    }
    const value: Record<string, bigint> = { lovelace: VESTING_MIN_LOVELACE };
    for (const a of remainder) value[a.policyId + a.assetName] = a.total;
    return this.builder.build(
      [
        spend.plutus({
          utxo: vestingUtxo,
          script: { code: this.vestingScript, version: LANGUAGE_VERSION },
          redeemer: { data: claimRedeemer() },
          label: "vesting",
        }),
        remainder.length > 0 &&
          output({
            address: vestingUtxo.output.address,
            value,
            datum: { type: "inline", data: vestingDatumToData(datum) },
            label: "remainder",
          }),
        authorizationParts(datum.beneficiary, undefined),
        validity({ from }),
      ],
      { payer: this.wallet },
    );
  }
}
