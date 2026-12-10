//// Contexts for tools/eval_compiled.py over the COMPILED `launch.vesting`
//// script (spec I7). Each "ko_" changes ONE thing with respect to its "ok_".

use aiken/builtin
use aiken/interval
use cardano/address.{Address, Script, VerificationKey}
use cardano/assets
use cardano/transaction.{
  InlineDatum, Input, Output, OutputReference, Transaction, placeholder,
}
use contracts_library/vesting/types.{Cancel, Claim, VestedAsset, VestingDatum}
use ctx_emit.{emit_spend}

const vesting_hash = #"06c43d6078f2528c332d0934e16b387e5d5495a52ddfbb27ce36f8a7"

const team = #"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"

const policy = #"5f3683e72e5708c9c8d9e3f97ec770381f059448830ea7e542e6cd10"

const start = 1_800_000_000_000

const dur = 600_000

fn own_ref() -> OutputReference {
  OutputReference {
    transaction_id: #"1111111111111111111111111111111111111111111111111111111111111111",
    output_index: 0,
  }
}

fn good() -> VestingDatum {
  VestingDatum {
    beneficiary: VerificationKey(team),
    locker: VerificationKey(team),
    vesting: [VestedAsset { policy, name: "FAIR", total: 200_000 }],
    start_time: start,
    end_time: start + dur,
    recovery_time: start + dur + 1,
  }
}

fn at_script(datum: Data, qty: Int) -> Output {
  Output {
    address: Address { payment_credential: Script(vesting_hash), stake_credential: None },
    value: assets.from_lovelace(2_000_000) |> assets.add(policy, "FAIR", qty),
    datum: InlineDatum(datum),
    reference_script: None,
  }
}

fn claim_tx(datum: Data, remainder: Int) -> Transaction {
  Transaction {
    ..placeholder,
    inputs: [Input { output_reference: own_ref(), output: at_script(datum, 200_000) }],
    outputs: [at_script(datum, remainder)],
    validity_range: interval.after(start + dur / 2),
    extra_signatories: [team],
  }
}

test contexts() {
  let d: Data = good()
  // Same fields + one extra (must not decode).
  let extra: Data =
    builtin.constr_data(
      0,
      [
        builtin.constr_data(0, [builtin.b_data(team)]),
        builtin.constr_data(0, [builtin.b_data(team)]),
        builtin.list_data([]),
        builtin.i_data(start),
        builtin.i_data(start + dur),
        builtin.i_data(start + dur + 1),
        builtin.i_data(0),
      ],
    )
  // Same fields, start_time as bytes (must not decode).
  let bytes_time: Data =
    builtin.constr_data(
      0,
      [
        builtin.constr_data(0, [builtin.b_data(team)]),
        builtin.constr_data(0, [builtin.b_data(team)]),
        builtin.list_data([]),
        builtin.b_data(#"00"),
        builtin.i_data(start + dur),
        builtin.i_data(start + dur + 1),
      ],
    )
  let claim: Data = Claim
  let cancel: Data = Cancel
  let bad_redeemer: Data = builtin.constr_data(0, [builtin.i_data(1)])
  and {
    emit_spend(@"ok_claim_control", claim_tx(d, 100_000), own_ref(), Some(d), claim),
    emit_spend(@"ko_claim_more_than_vested", claim_tx(d, 99_999), own_ref(), Some(d), claim),
    emit_spend(@"ko_claim_no_datum", claim_tx(d, 100_000), own_ref(), None, claim),
    emit_spend(@"ko_claim_datum_extra_field", claim_tx(extra, 100_000), own_ref(), Some(extra), claim),
    emit_spend(@"ko_claim_datum_time_as_bytes", claim_tx(bytes_time, 100_000), own_ref(), Some(bytes_time), claim),
    emit_spend(@"ko_claim_redeemer_with_field", claim_tx(d, 100_000), own_ref(), Some(d), bad_redeemer),
    emit_spend(@"ko_cancel_before_recovery", claim_tx(d, 100_000), own_ref(), Some(d), cancel),
  }
}
