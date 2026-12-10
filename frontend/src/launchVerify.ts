// Verify a launch from the chain alone (spec §7, F-PC1-A-01): a vesting UTxO is
// "verified" when its token's policy id equals the `launch` script applied to
// the CANONICAL protocol constants and to per-launch values read from the chain
// (seed = an input of the mint tx, supply = minted quantity, team amount and
// name = the datum). Nothing is taken from what the launcher says.
import type { VestingDatum } from "@contracts-library/meshjs";

export type ChainGet = { get: (path: string) => Promise<any> };

export type Verification =
  | { verified: true; mintTx: string; totalSupply: bigint; teamShare: number; seed: { txHash: string; outputIndex: number } }
  | { verified: false; reason: string };

/** `recompute(seed, totalSupply)` returns the policy id for those values with the canonical constants. */
export async function verifyFromChain(
  chain: ChainGet,
  datum: VestingDatum,
  recompute: (seed: { txHash: string; outputIndex: number }, totalSupply: bigint) => string,
  /** Provenance of the schedule (PC3, G-PC34-A-02): the vesting address and this UTxO's inline datum (CBOR). */
  lock: { vestingAddress: string; datumCbor: string },
): Promise<Verification> {
  if (datum.vesting.length !== 1) return { verified: false, reason: "el datum no tiene un solo activo" };
  const { policyId, assetName, total: teamAmount } = datum.vesting[0];
  const unit = policyId + assetName;
  let asset: any;
  let history: any[];
  try {
    asset = await chain.get(`assets/${unit}`);
    history = await chain.get(`assets/${unit}/history`);
  } catch {
    return { verified: false, reason: "el proveedor no conoce el token" };
  }
  const mints = (history ?? []).filter((h) => h.action === "minted");
  if (mints.length !== 1) return { verified: false, reason: `el token se acuñó ${mints.length} veces` };
  const totalSupply = BigInt(asset.quantity);
  if (BigInt(mints[0].amount) !== totalSupply) return { verified: false, reason: "el suministro no coincide con la acuñación" };
  const mintTx: string = mints[0].tx_hash;
  const utxos = await chain.get(`txs/${mintTx}/utxos`);
  // The schedule shown must be the one written by the mint tx: its output at the
  // vesting address holding this token carries exactly this datum (continuations
  // reproduce it verbatim, enforced by vesting/linear).
  const lockOut = (utxos.outputs ?? []).find(
    (o: any) => o.address === lock.vestingAddress && (o.amount ?? []).some((a: any) => a.unit === unit),
  );
  if (!lockOut) return { verified: false, reason: "la tx de acuñación no dejó un bloqueo en el contrato de vesting" };
  if ((lockOut.inline_datum ?? "").toLowerCase() !== lock.datumCbor.toLowerCase()) {
    return { verified: false, reason: "el calendario de este UTxO no es el que fijó el lanzamiento" };
  }
  for (const input of utxos.inputs ?? []) {
    if (input.reference || input.collateral) continue;
    const seed = { txHash: input.tx_hash, outputIndex: input.output_index };
    if (recompute(seed, totalSupply) === policyId) {
      return {
        verified: true,
        mintTx,
        totalSupply,
        teamShare: Number((teamAmount * 10000n) / totalSupply) / 100,
        seed,
      };
    }
  }
  return { verified: false, reason: "la política no es la del protocolo con estas constantes" };
}
