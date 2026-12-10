//// Fair token launch (spec/launch.md).
////
//// - `vesting`: spend validator for the team allocation. Compose layer over
////   contracts-library `vesting/linear`: it decodes datum and redeemer
////   explicitly and delegates every rule to the library.
//// - `launch`: one-shot minting policy. Mints the whole supply once, requires
////   the team allocation at `vesting`, a tagged protocol fee and an unpaused
////   protocol (contracts-library Settings, read as a reference input).

use aiken/builtin
use aiken/collection/dict
use aiken/collection/list
use aiken/primitive/bytearray
use aiken/interval.{Finite}
use cardano/address.{Address, Script, VerificationKey}
use cardano/assets.{AssetName, PolicyId}
use cardano/script_context.{ScriptContext}
use cardano/transaction.{InlineDatum, Output, OutputReference, Transaction}
use contracts_library/vesting/linear
use contracts_library/vesting/types.{
  Cancel, Claim, VestedAsset, VestingDatum, VestingRedeemer,
}
use protocol_settings
use helpers

// ------------------------------- VESTING --------------------------------------

validator vesting {
  spend(
    datum: Option<Data>,
    redeemer: Data,
    own_ref: OutputReference,
    self: Transaction,
  ) {
    // Explicit decoding (spec I7): a malformed datum or redeemer fails the
    // compiled script, not only the typed tests.
    expect Some(raw_datum) = datum
    expect d: VestingDatum = raw_datum
    expect r: VestingRedeemer = redeemer
    expect Some(own_input) =
      list.find(self.inputs, fn(i) { i.output_reference == own_ref })
    when r is {
      Claim -> linear.validate_claim(d, own_input.output, self)
      Cancel -> linear.validate_cancel(d, self)
    }
  }

  else(_) {
    fail
  }
}

// -------------------------------- LAUNCH --------------------------------------

/// Indices of the two outputs the policy checks. They are only hints: the
/// policy validates the outputs it finds there.
pub type LaunchRedeemer {
  vesting_ix: Int,
  fee_ix: Int,
}

validator launch(
  vesting_hash: ByteArray,
  settings_policy: PolicyId,
  settings_token_name: AssetName,
  fee_address: Address,
  fee_lovelace: Int,
  min_vesting_ms: Int,
  seed: OutputReference,
  token_name: AssetName,
  total_supply: Int,
  team_amount: Int,
) {
  mint(redeemer: Data, own_policy: PolicyId, self: Transaction) {
    expect r: LaunchRedeemer = redeemer
    let Transaction { inputs, outputs, mint, validity_range, .. } = self

    // L3 — amounts.
    expect 0 < team_amount && team_amount < total_supply

    // L1 — one-shot: the seed is spent.
    expect list.any(inputs, fn(i) { i.output_reference == seed })

    // L2 — exactly the whole supply of exactly this name, nothing else.
    expect [Pair(minted_name, minted_qty)] =
      mint |> assets.tokens(own_policy) |> dict.to_pairs()
    expect minted_name == token_name && minted_qty == total_supply

    // L4 — protocol not paused (Settings NFT identifies the reference input).
    let settings =
      protocol_settings.read(self, settings_policy, settings_token_name)
    expect !settings.pause_protocol

    // L5 — team allocation at the vesting script.
    expect Some(vesting_out) = list.at(outputs, r.vesting_ix)
    expect
      vesting_out.address == Address {
        payment_credential: Script(vesting_hash),
        stake_credential: None,
      }
    expect vesting_out.reference_script == None
    expect InlineDatum(raw_vd) = vesting_out.datum
    expect vd: VestingDatum = raw_vd
    // A real key hash (28 bytes), otherwise nobody can ever sign (F-PC1-A-02 b).
    expect VerificationKey(team_pkh) = vd.beneficiary
    expect bytearray.length(team_pkh) == 28
    expect vd.locker == vd.beneficiary
    expect
      vd.vesting == [
        VestedAsset { policy: own_policy, name: token_name, total: team_amount },
      ]
    // The vesting starts after the launch tx: compare with the finite UPPER
    // bound (the lower bound can be moved back by whoever builds the tx).
    expect Finite(upper) = validity_range.upper_bound.bound_type
    expect vd.start_time > upper
    // start < end even if min_vesting_ms <= 0 (G-PC1-A: otherwise the library
    // can neither Claim nor Cancel and the allocation is locked forever).
    expect vd.end_time > vd.start_time
    expect vd.end_time - vd.start_time >= min_vesting_ms
    expect vd.recovery_time > vd.end_time
    expect
      assets.quantity_of(vesting_out.value, own_policy, token_name) == team_amount
    // Clean lock (G-PC1-A-01): only ada and the vested token, as the library
    // requires of every continuation.
    expect
      list.all(
        assets.flatten(vesting_out.value),
        fn(entry) {
          let (p, n, _) = entry
          p == assets.ada_policy_id || p == own_policy && n == token_name
        },
      )

    // L6 — protocol fee, tagged with this policy id.
    expect Some(fee_out) = list.at(outputs, r.fee_ix)
    expect fee_out.address == fee_address
    expect assets.lovelace_of(fee_out.value) >= fee_lovelace
    // Only ada and no reference script (F-PC1-A-03).
    expect assets.without_lovelace(fee_out.value) == assets.zero
    expect fee_out.reference_script == None
    let tag: Data = own_policy
    fee_out.datum == InlineDatum(tag)
  }

  // L7 — no other purpose (no burn: the mint handler only accepts +total).
  else(_ctx: ScriptContext) {
    fail
  }
}

// --------------------------------- TESTS --------------------------------------
// Rule (spec, kit): every rejection test changes ONE variable with respect to a
// control that is itself a passing test.

const t_vesting_hash =
  #"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"

const t_team_pkh = #"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"

const t_other_pkh = #"cccccccccccccccccccccccccccccccccccccccccccccccccccccccc"

const t_fee_pkh = #"dddddddddddddddddddddddddddddddddddddddddddddddddddddddd"

const t_name = "FAIR"

const t_total = 1_000_000

const t_team = 200_000

const t_fee = 2_000_000

const t_min = 600_000

const t_start = 3_000

fn t_fee_address() -> Address {
  address.from_verification_key(t_fee_pkh)
}

fn t_vesting_address() -> Address {
  Address { payment_credential: Script(t_vesting_hash), stake_credential: None }
}

fn t_datum() -> VestingDatum {
  VestingDatum {
    beneficiary: VerificationKey(t_team_pkh),
    locker: VerificationKey(t_team_pkh),
    vesting: [
      VestedAsset { policy: helpers.test_policy_id, name: t_name, total: t_team },
    ],
    start_time: t_start,
    end_time: t_start + t_min,
    recovery_time: t_start + t_min + 1,
  }
}

fn t_vesting_out(d: VestingDatum, qty: Int) -> Output {
  Output {
    address: t_vesting_address(),
    value: assets.from_lovelace(2_000_000)
      |> assets.add(helpers.test_policy_id, t_name, qty),
    datum: InlineDatum(d),
    reference_script: None,
  }
}

fn t_fee_out(lovelace: Int, tag: Data) -> Output {
  Output {
    address: t_fee_address(),
    value: assets.from_lovelace(lovelace),
    datum: InlineDatum(tag),
    reference_script: None,
  }
}

fn t_policy_tag() -> Data {
  let tag: Data = helpers.test_policy_id
  tag
}

fn t_launch_tx() -> Transaction {
  Transaction {
    ..transaction.placeholder,
    inputs: [helpers.mock_input(helpers.mock_output_reference(0))],
    mint: assets.from_asset(helpers.test_policy_id, t_name, t_total),
    validity_range: interval.between(1_000, 2_000),
    outputs: [t_vesting_out(t_datum(), t_team), t_fee_out(t_fee, t_policy_tag())],
  }
    |> helpers.with_settings(False)
}

fn run_launch(tx: Transaction, team: Int) -> Bool {
  launch.mint(
    t_vesting_hash,
    helpers.test_settings_policy,
    helpers.test_settings_token_name,
    t_fee_address(),
    t_fee,
    t_min,
    helpers.mock_output_reference(0),
    t_name,
    t_total,
    team,
    LaunchRedeemer { vesting_ix: 0, fee_ix: 1 },
    helpers.test_policy_id,
    tx,
  )
}

fn with_outputs(tx: Transaction, v: Output, f: Output) -> Transaction {
  Transaction { ..tx, outputs: [v, f] }
}

fn with_datum(d: VestingDatum) -> Transaction {
  t_launch_tx() |> with_outputs(t_vesting_out(d, t_team), t_fee_out(t_fee, t_policy_tag()))
}

test launch_control() {
  run_launch(t_launch_tx(), t_team)
}

// L1
test launch_without_seed_fails() fail {
  run_launch(
    Transaction {
      ..t_launch_tx(),
      inputs: [helpers.mock_input(helpers.mock_output_reference(1))],
    },
    t_team,
  )
}

// L2
test launch_mints_more_fails() fail {
  run_launch(
    Transaction {
      ..t_launch_tx(),
      mint: assets.from_asset(helpers.test_policy_id, t_name, t_total + 1),
    },
    t_team,
  )
}

test launch_mints_second_name_fails() fail {
  run_launch(
    Transaction {
      ..t_launch_tx(),
      mint: assets.from_asset(helpers.test_policy_id, t_name, t_total)
        |> assets.add(helpers.test_policy_id, "EXTRA", 1),
    },
    t_team,
  )
}

test launch_burn_fails() fail {
  run_launch(
    Transaction {
      ..t_launch_tx(),
      mint: assets.from_asset(helpers.test_policy_id, t_name, -1),
    },
    t_team,
  )
}

// L3 (changes the parameter; the outputs follow it so only L3 differs)
test launch_team_zero_fails() fail {
  let d =
    VestingDatum {
      ..t_datum(),
      vesting: [
        VestedAsset { policy: helpers.test_policy_id, name: t_name, total: 0 },
      ],
    }
  run_launch(
    t_launch_tx()
      |> with_outputs(t_vesting_out(d, 0), t_fee_out(t_fee, t_policy_tag())),
    0,
  )
}

test launch_team_all_supply_fails() fail {
  let d =
    VestingDatum {
      ..t_datum(),
      vesting: [
        VestedAsset { policy: helpers.test_policy_id, name: t_name, total: t_total },
      ],
    }
  run_launch(
    t_launch_tx()
      |> with_outputs(t_vesting_out(d, t_total), t_fee_out(t_fee, t_policy_tag())),
    t_total,
  )
}

// L4
test launch_when_paused_fails() fail {
  run_launch(t_launch_tx() |> helpers.with_settings(True), t_team)
}

test launch_without_settings_fails() fail {
  run_launch(Transaction { ..t_launch_tx(), reference_inputs: [] }, t_team)
}

// L5 — address, reference script, datum fields, time, quantity
test launch_vesting_with_stake_fails() fail {
  let v =
    Output {
      ..t_vesting_out(t_datum(), t_team),
      address: Address {
        payment_credential: Script(t_vesting_hash),
        stake_credential: Some(address.Inline(VerificationKey(t_other_pkh))),
      },
    }
  run_launch(
    t_launch_tx() |> with_outputs(v, t_fee_out(t_fee, t_policy_tag())),
    t_team,
  )
}

test launch_vesting_with_ref_script_fails() fail {
  let v =
    Output {
      ..t_vesting_out(t_datum(), t_team),
      reference_script: Some(t_vesting_hash),
    }
  run_launch(
    t_launch_tx() |> with_outputs(v, t_fee_out(t_fee, t_policy_tag())),
    t_team,
  )
}

test launch_beneficiary_script_fails() fail {
  run_launch(
    with_datum(
      VestingDatum {
        ..t_datum(),
        beneficiary: Script(t_team_pkh),
        locker: Script(t_team_pkh),
      },
    ),
    t_team,
  )
}

test launch_locker_differs_fails() fail {
  run_launch(
    with_datum(VestingDatum { ..t_datum(), locker: VerificationKey(t_other_pkh) }),
    t_team,
  )
}

test launch_datum_total_mismatch_fails() fail {
  run_launch(
    with_datum(
      VestingDatum {
        ..t_datum(),
        vesting: [
          VestedAsset {
            policy: helpers.test_policy_id,
            name: t_name,
            total: t_team - 1,
          },
        ],
      },
    ),
    t_team,
  )
}

test launch_start_at_upper_bound_fails() fail {
  run_launch(
    with_datum(
      VestingDatum {
        ..t_datum(),
        start_time: 2_000,
        end_time: 2_000 + t_min,
        recovery_time: 2_000 + t_min + 1,
      },
    ),
    t_team,
  )
}

test launch_unbounded_upper_fails() fail {
  run_launch(
    Transaction { ..t_launch_tx(), validity_range: interval.after(1_000) },
    t_team,
  )
}

test launch_duration_too_short_fails() fail {
  run_launch(
    with_datum(
      VestingDatum {
        ..t_datum(),
        end_time: t_start + t_min - 1,
        recovery_time: t_start + t_min,
      },
    ),
    t_team,
  )
}

test launch_recovery_not_after_end_fails() fail {
  run_launch(
    with_datum(VestingDatum { ..t_datum(), recovery_time: t_start + t_min }),
    t_team,
  )
}

test launch_vesting_short_quantity_fails() fail {
  // The missing unit goes to the fee output so the mint total is unchanged.
  let f =
    Output {
      ..t_fee_out(t_fee, t_policy_tag()),
      value: assets.from_lovelace(t_fee)
        |> assets.add(helpers.test_policy_id, t_name, 1),
    }
  run_launch(
    t_launch_tx() |> with_outputs(t_vesting_out(t_datum(), t_team - 1), f),
    t_team,
  )
}

test launch_vesting_extra_token_fails() fail {
  let v =
    Output {
      ..t_vesting_out(t_datum(), t_team),
      value: t_vesting_out(t_datum(), t_team).value
        |> assets.add(t_other_pkh, "JUNK", 1),
    }
  run_launch(
    t_launch_tx() |> with_outputs(v, t_fee_out(t_fee, t_policy_tag())),
    t_team,
  )
}

fn run_launch_min(tx: Transaction, min: Int) -> Bool {
  launch.mint(
    t_vesting_hash,
    helpers.test_settings_policy,
    helpers.test_settings_token_name,
    t_fee_address(),
    t_fee,
    min,
    helpers.mock_output_reference(0),
    t_name,
    t_total,
    t_team,
    LaunchRedeemer { vesting_ix: 0, fee_ix: 1 },
    helpers.test_policy_id,
    tx,
  )
}

// Control for the min_vesting_ms = 0 case: a positive duration is accepted.
test launch_min_zero_control() {
  run_launch_min(t_launch_tx(), 0)
}

test launch_min_zero_empty_schedule_fails() fail {
  run_launch_min(
    with_datum(
      VestingDatum {
        ..t_datum(),
        end_time: t_start,
        recovery_time: t_start + 1,
      },
    ),
    0,
  )
}

test launch_beneficiary_short_hash_fails() fail {
  run_launch(
    with_datum(
      VestingDatum {
        ..t_datum(),
        beneficiary: VerificationKey(#""),
        locker: VerificationKey(#""),
      },
    ),
    t_team,
  )
}

test launch_fee_with_token_fails() fail {
  let f =
    Output {
      ..t_fee_out(t_fee, t_policy_tag()),
      value: assets.from_lovelace(t_fee) |> assets.add(t_other_pkh, "spam", 1),
    }
  run_launch(
    t_launch_tx() |> with_outputs(t_vesting_out(t_datum(), t_team), f),
    t_team,
  )
}

test launch_fee_with_ref_script_fails() fail {
  let f =
    Output { ..t_fee_out(t_fee, t_policy_tag()), reference_script: Some(t_other_pkh) }
  run_launch(
    t_launch_tx() |> with_outputs(t_vesting_out(t_datum(), t_team), f),
    t_team,
  )
}

// F-PC34-A-08 (auditor): one variable — only the quantity at the vesting output;
// the fee output stays clean, so the failure is the quantity rule, not L6.
test launch_vesting_short_quantity_only_fails() fail {
  run_launch(
    t_launch_tx()
      |> with_outputs(
          t_vesting_out(t_datum(), t_team - 1),
          t_fee_out(t_fee, t_policy_tag()),
        ),
    t_team,
  )
}

// L6 — fee
test launch_fee_wrong_address_fails() fail {
  let f =
    Output {
      ..t_fee_out(t_fee, t_policy_tag()),
      address: address.from_verification_key(t_other_pkh),
    }
  run_launch(
    t_launch_tx() |> with_outputs(t_vesting_out(t_datum(), t_team), f),
    t_team,
  )
}

test launch_fee_short_fails() fail {
  run_launch(
    t_launch_tx()
      |> with_outputs(
          t_vesting_out(t_datum(), t_team),
          t_fee_out(t_fee - 1, t_policy_tag()),
        ),
    t_team,
  )
}

test launch_fee_wrong_tag_fails() fail {
  let other: Data = #"00"
  run_launch(
    t_launch_tx()
      |> with_outputs(t_vesting_out(t_datum(), t_team), t_fee_out(t_fee, other)),
    t_team,
  )
}

// Redeemer indices are checked, not trusted.
test launch_swapped_indices_fails() fail {
  run_launch(
    t_launch_tx()
      |> with_outputs(
          t_fee_out(t_fee, t_policy_tag()),
          t_vesting_out(t_datum(), t_team),
        ),
    t_team,
  )
}

// ---- vesting wrapper (Compose over contracts-library vesting/linear) ----

fn t_vesting_input(d: VestingDatum) -> transaction.Input {
  transaction.Input {
    output_reference: helpers.mock_output_reference(5),
    output: t_vesting_out(d, t_team),
  }
}

// Half-way through the schedule: 100_000 vested, 100_000 must stay.
fn t_claim_tx(remainder: Int, now: Int, signers: List<ByteArray>) -> Transaction {
  Transaction {
    ..transaction.placeholder,
    inputs: [t_vesting_input(t_datum())],
    outputs: [t_vesting_out(t_datum(), remainder)],
    validity_range: interval.after(now),
    extra_signatories: signers,
  }
}

fn run_vesting(datum: Option<Data>, redeemer: Data, tx: Transaction) -> Bool {
  vesting.spend(datum, redeemer, helpers.mock_output_reference(5), tx)
}

fn t_some_datum() -> Option<Data> {
  let d: Data = t_datum()
  Some(d)
}

fn t_claim() -> Data {
  let r: Data = Claim
  r
}

fn t_cancel() -> Data {
  let r: Data = Cancel
  r
}

const t_half = t_start + t_min / 2

test claim_control() {
  run_vesting(t_some_datum(), t_claim(), t_claim_tx(100_000, t_half, [t_team_pkh]))
}

test claim_more_than_vested_fails() fail {
  run_vesting(t_some_datum(), t_claim(), t_claim_tx(99_999, t_half, [t_team_pkh]))
}

test claim_without_team_signature_fails() fail {
  run_vesting(t_some_datum(), t_claim(), t_claim_tx(100_000, t_half, [t_other_pkh]))
}

test claim_at_start_fails() fail {
  // At start_time nothing is vested: keeping half is not enough.
  run_vesting(t_some_datum(), t_claim(), t_claim_tx(100_000, t_start, [t_team_pkh]))
}

test claim_no_datum_fails() fail {
  run_vesting(None, t_claim(), t_claim_tx(100_000, t_half, [t_team_pkh]))
}

test claim_malformed_datum_fails() fail {
  // Same fields plus one extra: must not decode as VestingDatum.
  let bad: Data =
    builtin.constr_data(
      0,
      [
        builtin.constr_data(0, [builtin.b_data(t_team_pkh)]),
        builtin.constr_data(0, [builtin.b_data(t_team_pkh)]),
        builtin.list_data([]),
        builtin.i_data(t_start),
        builtin.i_data(t_start + t_min),
        builtin.i_data(t_start + t_min + 1),
        builtin.i_data(0),
      ],
    )
  run_vesting(Some(bad), t_claim(), t_claim_tx(100_000, t_half, [t_team_pkh]))
}

test claim_unknown_redeemer_fails() fail {
  let r: Data = builtin.constr_data(2, [])
  run_vesting(t_some_datum(), r, t_claim_tx(100_000, t_half, [t_team_pkh]))
}

fn t_cancel_tx(now: Int) -> Transaction {
  Transaction {
    ..transaction.placeholder,
    inputs: [t_vesting_input(t_datum())],
    validity_range: interval.after(now),
    extra_signatories: [t_team_pkh],
  }
}

test cancel_control() {
  run_vesting(t_some_datum(), t_cancel(), t_cancel_tx(t_start + t_min + 2))
}

test cancel_at_recovery_time_fails() fail {
  run_vesting(t_some_datum(), t_cancel(), t_cancel_tx(t_start + t_min + 1))
}
