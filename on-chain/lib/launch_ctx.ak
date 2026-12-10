//// Contexts for tools/eval_compiled.py over the COMPILED `launch` policy with
//// its 10 parameters applied by the off-chain code (Mesh applyParamsToScript).
//// Parameters: vesting 06c43d60…, settings NFT (aa…, "settngs"), fee to key
//// dd… (no stake), fee 5 ADA, min 1_200_000 ms, seed 11…#0, "FAIR",
//// 1_000_000 total, 200_000 team. Policy id 9a80baac… (computed off-chain).
//// Each "ko_" changes ONE thing with respect to "ok_launch_control".

use aiken/builtin
use aiken/collection/list
use aiken/interval
use cardano/address.{Address, Script, VerificationKey}
use cardano/assets
use cardano/script_context.{Minting, ScriptContext}
use cardano/transaction.{
  InlineDatum, Input, NoDatum, Output, OutputReference, Transaction, placeholder,
}
use contracts_library/settings/types.{SettingsDatum} as settings_types
use contracts_library/vesting/types.{VestedAsset, VestingDatum}
use ctx_emit.{emit}
use protocol_settings.{ProtocolSettings}

const policy = #"9a80baacab432e2ee5129760a0c9d75cb7a657731e1f7474ddf95109"

const vesting_hash = #"06c43d6078f2528c332d0934e16b387e5d5495a52ddfbb27ce36f8a7"

const settings_policy = #"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"

const fee_pkh = #"dddddddddddddddddddddddddddddddddddddddddddddddddddddddd"

const team = #"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"

const name = "FAIR"

fn seed() -> OutputReference {
  OutputReference {
    transaction_id: #"1111111111111111111111111111111111111111111111111111111111111111",
    output_index: 0,
  }
}

fn datum(start: Int) -> VestingDatum {
  VestingDatum {
    beneficiary: VerificationKey(team),
    locker: VerificationKey(team),
    vesting: [VestedAsset { policy, name, total: 200_000 }],
    start_time: start,
    end_time: start + 1_200_000,
    recovery_time: start + 1_200_001,
  }
}

fn vesting_out(d: Data) -> Output {
  Output {
    address: Address { payment_credential: Script(vesting_hash), stake_credential: None },
    value: assets.from_lovelace(2_000_000) |> assets.add(policy, name, 200_000),
    datum: InlineDatum(d),
    reference_script: None,
  }
}

fn fee_out() -> Output {
  let tag: Data = policy
  Output {
    address: Address { payment_credential: VerificationKey(fee_pkh), stake_credential: None },
    value: assets.from_lovelace(5_000_000),
    datum: InlineDatum(tag),
    reference_script: None,
  }
}

fn settings_input(paused: Bool) -> Input {
  let current: Data = ProtocolSettings { pause_protocol: paused }
  Input {
    output_reference: OutputReference {
      transaction_id: #"2222222222222222222222222222222222222222222222222222222222222222",
      output_index: 0,
    },
    output: Output {
      address: address.from_script(settings_policy),
      value: assets.from_lovelace(2_000_000) |> assets.add(settings_policy, "settngs", 1),
      datum: InlineDatum(SettingsDatum { current, next: None, next_apply: None }),
      reference_script: None,
    },
  }
}

fn tx(v: Output, paused: Bool) -> Transaction {
  Transaction {
    ..placeholder,
    inputs: [
      Input {
        output_reference: seed(),
        output: Output {
          address: address.from_verification_key(team),
          value: assets.from_lovelace(100_000_000),
          datum: NoDatum,
          reference_script: None,
        },
      },
    ],
    reference_inputs: [settings_input(paused)],
    outputs: [v, fee_out()],
    mint: assets.from_asset(policy, name, 1_000_000),
    validity_range: interval.between(1_000, 2_000),
  }
}

fn ctx(t: Transaction, r: Data) -> ScriptContext {
  ScriptContext { transaction: t, redeemer: r, info: Minting(policy) }
}

test contexts() {
  let good: Data = datum(3_000)
  let red: Data = builtin.constr_data(0, [builtin.i_data(0), builtin.i_data(1)])
  // Redeemer with a third field (must not decode as LaunchRedeemer).
  let red_extra: Data =
    builtin.constr_data(0, [builtin.i_data(0), builtin.i_data(1), builtin.i_data(2)])
  // Redeemer index as bytes.
  let red_bytes: Data = builtin.constr_data(0, [builtin.b_data(#"00"), builtin.i_data(1)])
  // Vesting datum with an extra field.
  let fields = builtin.un_constr_data(good).2nd
  let extra_field: Data = builtin.i_data(7)
  let datum_extra: Data = builtin.constr_data(0, list.concat(fields, [extra_field]))
  and {
    emit(@"ok_launch_control", ctx(tx(vesting_out(good), False), red)),
    emit(@"ko_launch_paused", ctx(tx(vesting_out(good), True), red)),
    emit(@"ko_launch_redeemer_extra_field", ctx(tx(vesting_out(good), False), red_extra)),
    emit(@"ko_launch_redeemer_index_bytes", ctx(tx(vesting_out(good), False), red_bytes)),
    emit(@"ko_launch_vesting_datum_extra_field", ctx(tx(vesting_out(datum_extra), False), red)),
    emit(@"ko_launch_start_not_after_upper", ctx(tx(vesting_out(datum(2_000)), False), red)),
  }
}
