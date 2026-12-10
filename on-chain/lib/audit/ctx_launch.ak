//// Auditoría PC2-A (Fable): contextos para el script COMPILADO de `launch`
//// con parámetros aplicados (anexo A). Cada `ko_` cambia UNA cosa respecto de
//// `ok_control` (regla de una variable); los `ok_` vecinos son controles.
////
////   aiken check -m "audit/ctx_launch" > ctx_launch.json
////   python3 -I ../tools/eval_compiled.py aplicado.json launch.launch.mint ctx_launch.json

use aiken/builtin
use aiken/interval.{Finite, Interval, IntervalBound, PositiveInfinity}
use audit/fx
use cardano/address.{Address, Inline, Script, VerificationKey}
use cardano/assets
use cardano/script_context.{Minting, ScriptContext, Spending, Withdrawing}
use cardano/transaction.{DatumHash, InlineDatum, NoDatum, Output, Transaction}
use contracts_library/settings/types.{SettingsDatum}
use ctx_emit.{emit}

fn m(label: String, tx: Transaction, redeemer: Data) -> Bool {
  emit(
    label,
    ScriptContext { transaction: tx, redeemer, info: Minting(fx.own_policy) },
  )
}

fn c(ix: Int, fields: List<Data>) -> Data {
  builtin.constr_data(ix, fields)
}

fn i(n: Int) -> Data {
  builtin.i_data(n)
}

fn b(x: ByteArray) -> Data {
  builtin.b_data(x)
}

fn cred(tag: Int, hash: ByteArray) -> Data {
  c(tag, [b(hash)])
}

fn asset(policy: ByteArray, name: ByteArray, total: Int) -> Data {
  c(0, [b(policy), b(name), i(total)])
}

/// Datum crudo del vesting, campo por campo.
fn vd(
  beneficiary: Data,
  locker: Data,
  vesting: List<Data>,
  start: Int,
  end: Int,
  recovery: Int,
) -> Data {
  c(
    0,
    [
      beneficiary,
      locker,
      builtin.list_data(vesting),
      i(start),
      i(end),
      i(recovery),
    ],
  )
}

fn team() -> Data {
  cred(0, fx.team_pkh)
}

fn asset_ok() -> Data {
  asset(fx.own_policy, fx.token_name, fx.team_amount)
}

fn vd_times(start: Int, end: Int, recovery: Int) -> Data {
  vd(team(), team(), [asset_ok()], start, end, recovery)
}

fn vd_cred(x: Data) -> Data {
  vd(x, x, [asset_ok()], fx.t_start, fx.t_end, fx.t_recovery)
}

fn vd_assets(xs: List<Data>) -> Data {
  vd(team(), team(), xs, fx.t_start, fx.t_end, fx.t_recovery)
}

fn fields_ok() -> List<Data> {
  [
    team(),
    team(),
    builtin.list_data([asset_ok()]),
    i(fx.t_start),
    i(fx.t_end),
    i(fx.t_recovery),
  ]
}

// ------------------------------ control ---------------------------------

test ctx_control() {
  // El datum crudo armado a mano es idéntico al tipado del fixture.
  let typed: Data = fx.vdatum()
  expect typed == vd_times(fx.t_start, fx.t_end, fx.t_recovery)
  and {
    m(@"ok_control", fx.base_tx(), fx.redeemer_ok()),
    m(
      @"ok_control_raw_datum",
      fx.with_vdatum(c(0, fields_ok())),
      fx.redeemer_ok(),
    ),
    m(
      @"ok_control_swapped_ix",
      fx.with_outputs(
        [fx.fee_out(), fx.vesting_out(), fx.public_out(), fx.change_out()],
      ),
      fx.redeemer(1, 0),
    ),
  }
}

// ------------------------------ redeemer --------------------------------

test ctx_redeemer() {
  let tx = fx.base_tx()
  and {
    m(@"ko_rdm_extra_field", tx, c(0, [i(0), i(1), i(7)])),
    m(@"ko_rdm_tag1", tx, c(1, [i(0), i(1)])),
    m(@"ko_rdm_one_field", tx, c(0, [i(0)])),
    m(@"ko_rdm_no_fields", tx, c(0, [])),
    m(@"ko_rdm_list", tx, builtin.list_data([i(0), i(1)])),
    m(@"ko_rdm_int", tx, i(0)),
    m(@"ko_rdm_bytes_vesting_ix", tx, c(0, [b(#"00"), i(1)])),
    m(@"ko_rdm_bytes_fee_ix", tx, c(0, [i(0), b(#"01")])),
    m(@"ko_rdm_negative_ix", tx, fx.redeemer(-1, 1)),
    m(@"ko_rdm_same_ix_vesting", tx, fx.redeemer(0, 0)),
    m(@"ko_rdm_same_ix_fee", tx, fx.redeemer(1, 1)),
    m(@"ko_rdm_out_of_range", tx, fx.redeemer(0, 4)),
    m(@"ko_rdm_swapped", tx, fx.redeemer(1, 0)),
  }
}

// --------------------------- datum del vesting ---------------------------

test ctx_datum_shape() {
  let r = fx.redeemer_ok()
  let pkh27 = #"7e7e7e7e7e7e7e7e7e7e7e7e7e7e7e7e7e7e7e7e7e7e7e7e7e7e7e"
  let pkh29 = #"7e7e7e7e7e7e7e7e7e7e7e7e7e7e7e7e7e7e7e7e7e7e7e7e7e7e7e7e7e"
  expect Some(five) = fields_ok() |> take_n(5)
  and {
    m(
      @"ko_vd_extra_field",
      fx.with_vdatum(c(0, concat(fields_ok(), [i(0)]))),
      r,
    ),
    m(@"ko_vd_tag1", fx.with_vdatum(c(1, fields_ok())), r),
    m(@"ko_vd_five_fields", fx.with_vdatum(c(0, five)), r),
    m(@"ko_vd_as_list", fx.with_vdatum(builtin.list_data(fields_ok())), r),
    m(
      @"ko_vd_beneficiary_script",
      fx.with_vdatum(vd_cred(cred(1, fx.team_pkh))),
      r,
    ),
    m(
      @"ko_vd_beneficiary_tag2",
      fx.with_vdatum(vd_cred(cred(2, fx.team_pkh))),
      r,
    ),
    m(@"ko_vd_beneficiary_27_bytes", fx.with_vdatum(vd_cred(cred(0, pkh27))), r),
    m(@"ko_vd_beneficiary_29_bytes", fx.with_vdatum(vd_cred(cred(0, pkh29))), r),
    m(@"ko_vd_beneficiary_empty", fx.with_vdatum(vd_cred(cred(0, #""))), r),
    m(
      @"ko_vd_credential_extra_field",
      fx.with_vdatum(vd_cred(c(0, [b(fx.team_pkh), i(0)]))),
      r,
    ),
    m(@"ko_vd_credential_int_hash", fx.with_vdatum(vd_cred(c(0, [i(1)]))), r),
    m(
      @"ko_vd_locker_other_key",
      fx.with_vdatum(
        vd(
          team(),
          cred(0, fx.launcher_pkh),
          [asset_ok()],
          fx.t_start,
          fx.t_end,
          fx.t_recovery,
        ),
      ),
      r,
    ),
    m(
      @"ko_vd_locker_script_same_hash",
      fx.with_vdatum(
        vd(
          team(),
          cred(1, fx.team_pkh),
          [asset_ok()],
          fx.t_start,
          fx.t_end,
          fx.t_recovery,
        ),
      ),
      r,
    ),
    m(@"ko_vd_vesting_empty", fx.with_vdatum(vd_assets([])), r),
    m(
      @"ko_vd_vesting_twice",
      fx.with_vdatum(vd_assets([asset_ok(), asset_ok()])),
      r,
    ),
    m(
      @"ko_vd_vesting_extra_asset",
      fx.with_vdatum(vd_assets([asset_ok(), asset(#"", #"", 1)])),
      r,
    ),
    m(
      @"ko_vd_asset_other_policy",
      fx.with_vdatum(
        vd_assets([asset(fx.policy_b, fx.token_name, fx.team_amount)]),
      ),
      r,
    ),
    m(
      @"ko_vd_asset_other_name",
      fx.with_vdatum(vd_assets([asset(fx.own_policy, "FAKE", fx.team_amount)])),
      r,
    ),
    m(
      @"ko_vd_asset_total_minus_1",
      fx.with_vdatum(
        vd_assets([asset(fx.own_policy, fx.token_name, fx.team_amount - 1)]),
      ),
      r,
    ),
    m(
      @"ko_vd_asset_total_plus_1",
      fx.with_vdatum(
        vd_assets([asset(fx.own_policy, fx.token_name, fx.team_amount + 1)]),
      ),
      r,
    ),
    m(
      @"ko_vd_asset_extra_field",
      fx.with_vdatum(
        vd_assets(
          [c(0, [b(fx.own_policy), b(fx.token_name), i(fx.team_amount), i(0)])],
        ),
      ),
      r,
    ),
    m(
      @"ko_vd_start_as_bytes",
      fx.with_vdatum(
        c(
          0,
          [
            team(),
            team(),
            builtin.list_data([asset_ok()]),
            b(#"ffffffffffffffffff"),
            i(fx.t_end),
            i(fx.t_recovery),
          ],
        ),
      ),
      r,
    ),
    m(
      @"ko_vd_vesting_as_map",
      fx.with_vdatum(
        c(
          0,
          [
            team(),
            team(),
            builtin.map_data([]),
            i(fx.t_start),
            i(fx.t_end),
            i(fx.t_recovery),
          ],
        ),
      ),
      r,
    ),
    m(
      @"ko_vd_asset_policy_as_int",
      fx.with_vdatum(
        vd_assets([c(0, [i(1), b(fx.token_name), i(fx.team_amount)])]),
      ),
      r,
    ),
    m(
      @"ko_vd_asset_total_as_bytes",
      fx.with_vdatum(
        vd_assets([c(0, [b(fx.own_policy), b(fx.token_name), b(#"030d40")])]),
      ),
      r,
    ),
    m(
      @"ko_vd_recovery_as_bytes",
      fx.with_vdatum(
        c(
          0,
          [
            team(),
            team(),
            builtin.list_data([asset_ok()]),
            i(fx.t_start),
            i(fx.t_end),
            b(#"ffffffffffffffffff"),
          ],
        ),
      ),
      r,
    ),
    m(
      @"ko_vd_datum_hash",
      fx.with_vesting(
        Output {
          ..fx.vesting_out(),
          datum: DatumHash(
            #"dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd",
          ),
        },
      ),
      r,
    ),
    m(
      @"ko_vd_no_datum",
      fx.with_vesting(Output { ..fx.vesting_out(), datum: NoDatum }),
      r,
    ),
  }
}

fn concat(xs: List<Data>, ys: List<Data>) -> List<Data> {
  when xs is {
    [] -> ys
    [x, ..rest] -> [x, ..concat(rest, ys)]
  }
}

fn take_n(xs: List<Data>, n: Int) -> Option<List<Data>> {
  if n == 0 {
    Some([])
  } else {
    when xs is {
      [] -> None
      [x, ..rest] ->
        when take_n(rest, n - 1) is {
          Some(t) -> Some([x, ..t])
          None -> None
        }
    }
  }
}

// ------------------------------- tiempo ----------------------------------

test ctx_time() {
  let r = fx.redeemer_ok()
  let up = fx.t_upper
  let min = fx.min_vesting_ms
  let tx_inf = Transaction {
    ..fx.base_tx(),
    validity_range: Interval {
      lower_bound: IntervalBound {
        bound_type: Finite(fx.t_lower),
        is_inclusive: True,
      },
      upper_bound: IntervalBound {
        bound_type: PositiveInfinity,
        is_inclusive: True,
      },
    },
  }
  let tx_incl = Transaction {
    ..fx.with_vdatum(vd_times(up + 1, up + 1 + min, up + 2 + min)),
    validity_range: Interval {
      lower_bound: IntervalBound {
        bound_type: Finite(fx.t_lower),
        is_inclusive: True,
      },
      upper_bound: IntervalBound { bound_type: Finite(up), is_inclusive: True },
    },
  }
  and {
    // start: límite exacto
    m(
      @"ok_time_start_upper_plus_1",
      fx.with_vdatum(vd_times(up + 1, up + 1 + min, up + 2 + min)),
      r,
    ),
    m(
      @"ko_time_start_eq_upper",
      fx.with_vdatum(vd_times(up, up + min, up + 1 + min)),
      r,
    ),
    m(
      @"ko_time_start_before_upper",
      fx.with_vdatum(vd_times(up - 1, up - 1 + min, up + min)),
      r,
    ),
    // duración: límite exacto
    m(
      @"ok_time_duration_eq_min",
      fx.with_vdatum(vd_times(up + 1, up + 1 + min, up + 2 + min)),
      r,
    ),
    m(
      @"ko_time_duration_min_minus_1",
      fx.with_vdatum(vd_times(up + 1, up + min, up + 2 + min)),
      r,
    ),
    m(
      @"ko_time_end_eq_start",
      fx.with_vdatum(vd_times(up + 1, up + 1, up + 2 + min)),
      r,
    ),
    // recovery: límite exacto
    m(
      @"ko_time_recovery_eq_end",
      fx.with_vdatum(vd_times(up + 1, up + 1 + min, up + 1 + min)),
      r,
    ),
    // rango de validez
    m(@"ko_time_upper_infinite", tx_inf, r),
    m(@"ok_time_upper_inclusive", tx_incl, r),
    // sin tope superior on-chain para start (spec §7): se acepta
    m(
      @"ok_time_start_year_5000",
      fx.with_vdatum(
        vd_times(
          95_617_584_000_000,
          95_617_584_000_000 + min,
          95_617_584_000_001 + min,
        ),
      ),
      r,
    ),
  }
}

// --------------------------- L1, L2, L5, L6 ------------------------------

test ctx_rules() {
  let r = fx.redeemer_ok()
  let base = fx.base_tx()
  let other_token = assets.from_asset(fx.policy_b, "X", 1)
  let script_ref = Some(
    #"99999999999999999999999999999999999999999999999999999999",
  )
  let stake = Some(Inline(VerificationKey(fx.launcher_pkh)))
  let hash_datum = DatumHash(
    #"dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd",
  )
  let v = fx.vesting_out()
  let f = fx.fee_out()
  and {
    // L1
    m(
      @"ko_L1_seed_not_spent",
      Transaction { ..base, inputs: [fx.key_input(fx.other_ref, 150_000_000)] },
      r,
    ),
    m(
      @"ko_L1_seed_only_referenced",
      Transaction {
        ..base,
        inputs: [fx.key_input(fx.other_ref, 150_000_000)],
        reference_inputs: [
          fx.settings_input(False),
          fx.key_input(fx.seed, 50_000_000),
        ],
      },
      r,
    ),
    // L2
    m(
      @"ko_L2_mint_plus_1",
      Transaction { ..base, mint: fx.token(fx.total_supply + 1) },
      r,
    ),
    m(
      @"ko_L2_mint_minus_1",
      Transaction { ..base, mint: fx.token(fx.total_supply - 1) },
      r,
    ),
    m(
      @"ko_L2_second_name",
      Transaction {
        ..base,
        mint: fx.token(fx.total_supply) |> assets.add(fx.own_policy, "FAKE", 1),
      },
      r,
    ),
    m(
      @"ko_L2_other_name_only",
      Transaction {
        ..base,
        mint: assets.from_asset(fx.own_policy, "FAKE", fx.total_supply),
      },
      r,
    ),
    m(
      @"ok_L2_other_policy_minted_too",
      Transaction {
        ..base,
        mint: fx.token(fx.total_supply) |> assets.merge(other_token),
      },
      r,
    ),
    // L5 dirección
    m(
      @"ko_L5_stake_credential",
      fx.with_vesting(
        Output {
          ..v,
          address: Address { ..fx.vesting_address, stake_credential: stake },
        },
      ),
      r,
    ),
    m(
      @"ko_L5_other_script",
      fx.with_vesting(
        Output {
          ..v,
          address: Address {
            payment_credential: Script(fx.settings_policy),
            stake_credential: None,
          },
        },
      ),
      r,
    ),
    m(
      @"ko_L5_key_with_vesting_hash",
      fx.with_vesting(
        Output {
          ..v,
          address: Address {
            payment_credential: VerificationKey(fx.vesting_hash),
            stake_credential: None,
          },
        },
      ),
      r,
    ),
    // L5 valor
    m(
      @"ko_L5_amount_minus_1",
      fx.with_vesting(
        Output {
          ..v,
          value: assets.from_lovelace(2_000_000)
            |> assets.merge(fx.token(fx.team_amount - 1)),
        },
      ),
      r,
    ),
    m(
      @"ko_L5_amount_plus_1",
      fx.with_vesting(
        Output {
          ..v,
          value: assets.from_lovelace(2_000_000)
            |> assets.merge(fx.token(fx.team_amount + 1)),
        },
      ),
      r,
    ),
    m(
      @"ko_L5_extra_token",
      fx.with_vesting(
        Output { ..v, value: v.value |> assets.merge(other_token) },
      ),
      r,
    ),
    m(
      @"ko_L5_reference_script",
      fx.with_vesting(Output { ..v, reference_script: script_ref }),
      r,
    ),
    // L6
    m(
      @"ko_L6_other_address",
      fx.with_fee(Output { ..f, address: fx.launcher_address }),
      r,
    ),
    m(
      @"ko_L6_stake_credential_added",
      fx.with_fee(
        Output {
          ..f,
          address: Address { ..fx.fee_address, stake_credential: stake },
        },
      ),
      r,
    ),
    m(
      @"ko_L6_lovelace_minus_1",
      fx.with_fee(
        Output { ..f, value: assets.from_lovelace(fx.fee_lovelace - 1) },
      ),
      r,
    ),
    m(
      @"ok_L6_lovelace_plus_1",
      fx.with_fee(
        Output { ..f, value: assets.from_lovelace(fx.fee_lovelace + 1) },
      ),
      r,
    ),
    m(
      @"ko_L6_with_token",
      fx.with_fee(Output { ..f, value: f.value |> assets.merge(other_token) }),
      r,
    ),
    m(
      @"ko_L6_reference_script",
      fx.with_fee(Output { ..f, reference_script: script_ref }),
      r,
    ),
    m(@"ko_L6_datum_hash", fx.with_fee(Output { ..f, datum: hash_datum }), r),
    m(@"ko_L6_no_datum", fx.with_fee(Output { ..f, datum: NoDatum }), r),
    m(
      @"ko_L6_tag_other_policy",
      fx.with_fee(fx.fee_out_for(fx.policy_b, fx.fee_lovelace)),
      r,
    ),
    m(
      @"ko_L6_tag_wrapped",
      fx.with_fee(Output { ..f, datum: InlineDatum(c(0, [b(fx.own_policy)])) }),
      r,
    ),
  }
}

// ------------------------------ L4 Settings ------------------------------

test ctx_settings() {
  let r = fx.redeemer_ok()
  let base = fx.base_tx()
  let f = c(0, [])
  let t = c(1, [])
  let ps = fn(x: Data) { c(0, [x]) }
  let pending: Data = SettingsDatum {
    current: ps(f),
    next: Some(ps(t)),
    next_apply: Some(fx.t_lower - 1),
  }
  let fake_policy = #"22222222222222222222222222222222222222222222222222222222"
  let fake_unpaused = fx.settings_input_raw(
    assets.from_lovelace(2_000_000)
      |> assets.add(fake_policy, fx.settings_token_name, 1),
    SettingsDatum { current: ps(f), next: None, next_apply: None },
  )
  let at_key_address = transaction.Input {
    ..fx.settings_input(False),
    output: Output {
      ..fx.settings_input(False).output,
      address: fx.launcher_address,
    },
  }
  and {
    m(@"ko_L4_paused", fx.with_settings(fx.settings_input(True)), r),
    m(
      @"ko_L4_no_reference_input",
      Transaction { ..base, reference_inputs: [] },
      r,
    ),
    m(
      @"ko_L4_settings_spent_not_referenced",
      Transaction {
        ..base,
        inputs: [fx.key_input(fx.seed, 50_000_000), fx.settings_input(False)],
        reference_inputs: [],
      },
      r,
    ),
    m(
      @"ko_L4_fake_nft_unpaused_plus_real_paused",
      Transaction {
        ..base,
        reference_inputs: [fake_unpaused, fx.settings_input(True)],
      },
      r,
    ),
    m(
      @"ko_L4_only_fake_nft",
      Transaction { ..base, reference_inputs: [fake_unpaused] },
      r,
    ),
    // `current` con forma inesperada
    m(
      @"ko_L4_bool_tag2",
      fx.with_settings(fx.settings_input_current(ps(c(2, [])))),
      r,
    ),
    m(
      @"ko_L4_true_with_field",
      fx.with_settings(fx.settings_input_current(ps(c(1, [i(1)])))),
      r,
    ),
    m(
      @"ko_L4_false_with_field",
      fx.with_settings(fx.settings_input_current(ps(c(0, [i(1)])))),
      r,
    ),
    m(
      @"ko_L4_current_int_field",
      fx.with_settings(fx.settings_input_current(ps(i(0)))),
      r,
    ),
    m(
      @"ko_L4_current_two_fields",
      fx.with_settings(fx.settings_input_current(c(0, [f, i(1)]))),
      r,
    ),
    m(
      @"ko_L4_current_tag1",
      fx.with_settings(fx.settings_input_current(c(1, [f]))),
      r,
    ),
    m(
      @"ko_L4_current_bare_bool",
      fx.with_settings(fx.settings_input_current(f)),
      r,
    ),
    // SettingsDatum
    m(
      @"ko_L4_settings_datum_extra_field",
      fx.with_settings(
        fx.settings_input_raw(
          fx.settings_value(),
          c(0, [ps(f), c(1, []), c(1, []), i(0)]),
        ),
      ),
      r,
    ),
    m(
      @"ok_L4_pending_pause_not_applied",
      fx.with_settings(fx.settings_input_raw(fx.settings_value(), pending)),
      r,
    ),
    // valor del UTxO del Settings (has_nft_strict)
    m(
      @"ko_L4_settings_utxo_extra_token",
      fx.with_settings(
        fx.settings_input_raw(
          fx.settings_value() |> assets.add(fake_policy, "dust", 1),
          SettingsDatum { current: ps(f), next: None, next_apply: None },
        ),
      ),
      r,
    ),
    m(
      @"ko_L4_settings_nft_quantity_2",
      fx.with_settings(
        fx.settings_input_raw(
          assets.from_lovelace(2_000_000)
            |> assets.add(fx.settings_policy, fx.settings_token_name, 2),
          SettingsDatum { current: ps(f), next: None, next_apply: None },
        ),
      ),
      r,
    ),
    // dirección no verificada por el lector (documentado en la biblioteca)
    m(@"info_L4_nft_at_key_address", fx.with_settings(at_key_address), r),
  }
}

// ------------------------------ L7 propósitos ----------------------------

test ctx_purpose() {
  let tx = fx.base_tx()
  let r = fx.redeemer_ok()
  and {
    emit(
      @"ko_L7_spend_purpose",
      ScriptContext {
        transaction: tx,
        redeemer: r,
        info: Spending { output: fx.seed, datum: None },
      },
    ),
    emit(
      @"ko_L7_withdraw_purpose",
      ScriptContext {
        transaction: tx,
        redeemer: r,
        info: Withdrawing(Script(fx.own_policy)),
      },
    ),
  }
}
