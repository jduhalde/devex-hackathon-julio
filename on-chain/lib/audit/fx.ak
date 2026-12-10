//// Auditoría PC2-A (Fable): constantes y transacción base de lanzamiento.
//// No importa los validadores: sirve para emitir contextos contra el script
//// COMPILADO (tools/eval_compiled.py) y para los tests tipados.

use aiken/builtin
use aiken/interval.{Finite, Interval, IntervalBound}
use cardano/address.{Address, Script, VerificationKey}
use cardano/assets.{Assets}
use cardano/transaction.{
  InlineDatum, Input, NoDatum, Output, OutputReference, Transaction,
}
use contracts_library/settings/types.{SettingsDatum} as settings_types
use contracts_library/vesting/types.{VestedAsset, VestingDatum} as vesting_types
use protocol_settings.{ProtocolSettings}

// ---- parámetros de `launch` (en el orden de la spec §4.2) ----
pub const vesting_hash =
  #"06c43d6078f2528c332d0934e16b387e5d5495a52ddfbb27ce36f8a7"

pub const settings_policy =
  #"11111111111111111111111111111111111111111111111111111111"

pub const settings_token_name = "settings"

pub const fee_pkh = #"fefefefefefefefefefefefefefefefefefefefefefefefefefefefe"

pub const fee_address =
  Address {
    payment_credential: VerificationKey(fee_pkh),
    stake_credential: None,
  }

pub const fee_lovelace = 2_000_000

pub const min_vesting_ms = 1_200_000

pub const seed =
  OutputReference {
    transaction_id: #"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    output_index: 0,
  }

pub const token_name = "FAIR"

pub const total_supply = 1_000_000

pub const team_amount = 200_000

// ---- hash de `launch` con esos parámetros aplicados (ver anexo A) ----
pub const own_policy =
  #"4d8c245510a6deaa58d645952a676e0bd950bbab35413f3d9515114e"

// Segundo lanzamiento (mismas constantes, otro seed) para los tests de
// composición. Hash con parámetros aplicados: ver anexo A.
pub const seed_b =
  OutputReference {
    transaction_id: #"abababababababababababababababababababababababababababababababab",
    output_index: 1,
  }

pub const policy_b = #"85a6b30d4b21018263e78352cffd9e37b618ae9abf15db7cf52f3a04"

// ---- actores ----
pub const launcher_pkh =
  #"a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1"

pub const team_pkh = #"7e7e7e7e7e7e7e7e7e7e7e7e7e7e7e7e7e7e7e7e7e7e7e7e7e7e7e7e"

pub const launcher_address =
  Address {
    payment_credential: VerificationKey(launcher_pkh),
    stake_credential: None,
  }

pub const vesting_address =
  Address { payment_credential: Script(vesting_hash), stake_credential: None }

// ---- tiempos (ms) ----
pub const t_lower = 1_765_400_000_000

pub const t_upper = 1_765_400_600_000

pub const t_start = 1_765_400_660_000

pub const t_end = 1_765_402_460_000

pub const t_recovery = 1_765_402_460_001

pub fn range(lower: Int, upper: Int) -> Interval {
  Interval {
    lower_bound: IntervalBound { bound_type: Finite(lower), is_inclusive: True },
    upper_bound: IntervalBound {
      bound_type: Finite(upper),
      is_inclusive: False,
    },
  }
}

// ---- datum del vesting ----
pub fn vdatum_for(policy: ByteArray) -> VestingDatum {
  VestingDatum {
    beneficiary: VerificationKey(team_pkh),
    locker: VerificationKey(team_pkh),
    vesting: [VestedAsset { policy, name: token_name, total: team_amount }],
    start_time: t_start,
    end_time: t_end,
    recovery_time: t_recovery,
  }
}

pub fn vdatum() -> VestingDatum {
  vdatum_for(own_policy)
}

// ---- outputs ----
pub fn token_of(policy: ByteArray, qty: Int) -> Assets {
  assets.from_asset(policy, token_name, qty)
}

pub fn token(qty: Int) -> Assets {
  token_of(own_policy, qty)
}

pub fn vesting_out_with(datum: Data) -> Output {
  Output {
    address: vesting_address,
    value: assets.from_lovelace(2_000_000) |> assets.merge(token(team_amount)),
    datum: InlineDatum(datum),
    reference_script: None,
  }
}

pub fn vesting_out() -> Output {
  vesting_out_with(vdatum())
}

pub fn vesting_out_for(policy: ByteArray) -> Output {
  Output {
    address: vesting_address,
    value: assets.from_lovelace(2_000_000)
      |> assets.merge(token_of(policy, team_amount)),
    datum: InlineDatum(vdatum_for(policy)),
    reference_script: None,
  }
}

pub fn fee_out_for(policy: ByteArray, lovelace: Int) -> Output {
  let tag: Data = policy
  Output {
    address: fee_address,
    value: assets.from_lovelace(lovelace),
    datum: InlineDatum(tag),
    reference_script: None,
  }
}

pub fn fee_out() -> Output {
  fee_out_for(own_policy, fee_lovelace)
}

pub fn public_out() -> Output {
  Output {
    address: launcher_address,
    value: assets.from_lovelace(2_000_000)
      |> assets.merge(token(total_supply - team_amount)),
    datum: NoDatum,
    reference_script: None,
  }
}

pub fn change_out() -> Output {
  Output {
    address: launcher_address,
    value: assets.from_lovelace(143_500_000),
    datum: NoDatum,
    reference_script: None,
  }
}

// ---- inputs ----
pub fn key_input(ref: OutputReference, lovelace: Int) -> Input {
  Input {
    output_reference: ref,
    output: Output {
      address: launcher_address,
      value: assets.from_lovelace(lovelace),
      datum: NoDatum,
      reference_script: None,
    },
  }
}

pub const other_ref =
  OutputReference {
    transaction_id: #"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
    output_index: 3,
  }

pub const settings_ref =
  OutputReference {
    transaction_id: #"5555555555555555555555555555555555555555555555555555555555555555",
    output_index: 0,
  }

pub fn settings_input_raw(value: Assets, datum: Data) -> Input {
  Input {
    output_reference: settings_ref,
    output: Output {
      address: Address {
        payment_credential: Script(settings_policy),
        stake_credential: None,
      },
      value,
      datum: InlineDatum(datum),
      reference_script: None,
    },
  }
}

pub fn settings_value() -> Assets {
  assets.from_lovelace(2_000_000)
    |> assets.add(settings_policy, settings_token_name, 1)
}

pub fn settings_input_current(current: Data) -> Input {
  settings_input_raw(
    settings_value(),
    SettingsDatum { current, next: None, next_apply: None },
  )
}

pub fn settings_input(paused: Bool) -> Input {
  let current: Data = ProtocolSettings { pause_protocol: paused }
  settings_input_current(current)
}

// ---- transacción base: 2 inputs, 1 reference input, 4 outputs ----
pub fn redeemer(vesting_ix: Int, fee_ix: Int) -> Data {
  // LaunchRedeemer { vesting_ix, fee_ix }
  builtin.constr_data(0, [builtin.i_data(vesting_ix), builtin.i_data(fee_ix)])
}

pub fn redeemer_ok() -> Data {
  redeemer(0, 1)
}

pub fn base_tx() -> Transaction {
  Transaction {
    ..transaction.placeholder,
    inputs: [key_input(seed, 50_000_000), key_input(other_ref, 100_000_000)],
    reference_inputs: [settings_input(False)],
    outputs: [vesting_out(), fee_out(), public_out(), change_out()],
    fee: 500_000,
    mint: token(total_supply),
    validity_range: range(t_lower, t_upper),
    extra_signatories: [launcher_pkh],
    id: #"cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc",
  }
}

pub fn with_outputs(outputs: List<Output>) -> Transaction {
  Transaction { ..base_tx(), outputs }
}

pub fn with_vesting(o: Output) -> Transaction {
  with_outputs([o, fee_out(), public_out(), change_out()])
}

pub fn with_vdatum(d: Data) -> Transaction {
  with_vesting(vesting_out_with(d))
}

pub fn with_fee(o: Output) -> Transaction {
  with_outputs([vesting_out(), o, public_out(), change_out()])
}

pub fn with_settings(i: Input) -> Transaction {
  Transaction { ..base_tx(), reference_inputs: [i] }
}
