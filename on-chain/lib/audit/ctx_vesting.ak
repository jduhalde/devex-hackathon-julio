//// Auditoría PC2-A (Fable): contextos para el script COMPILADO de `vesting`
//// (wrapper de vesting/linear), gastando el output de vesting que acepta
//// `launch` (fx.vesting_out). Regla de una variable respecto de los `ok_`.
////
////   aiken check -m "audit/ctx_vesting" > ctx_vesting.json
////   python3 -I ../tools/eval_compiled.py ../blueprint/plutus.json launch.vesting.spend ctx_vesting.json

use aiken/builtin
use aiken/interval.{
  Finite, Interval, IntervalBound, NegativeInfinity, PositiveInfinity,
}
use audit/fx
use cardano/address.{Address, Inline, VerificationKey}
use cardano/assets
use cardano/script_context.{Minting, ScriptContext, Spending}
use cardano/transaction.{
  DatumHash, InlineDatum, Input, NoDatum, Output, OutputReference, Transaction,
}
use contracts_library/vesting/types.{VestingDatum}
use ctx_emit.{emit}

const u_ref =
  OutputReference {
    transaction_id: #"cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc",
    output_index: 0,
  }

const u2_ref =
  OutputReference {
    transaction_id: #"cdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcd",
    output_index: 0,
  }

const claim: Data = builtin.constr_data(0, [])

const cancel: Data = builtin.constr_data(1, [])

// mitad del calendario: vested = 100_000, remanente exigido = 100_000
const t_mid = 1_765_401_560_000

fn from(lower: Int) -> Interval {
  Interval {
    lower_bound: IntervalBound { bound_type: Finite(lower), is_inclusive: True },
    upper_bound: IntervalBound {
      bound_type: PositiveInfinity,
      is_inclusive: True,
    },
  }
}

fn u_input() -> Input {
  Input { output_reference: u_ref, output: fx.vesting_out() }
}

fn cont(qty: Int) -> Output {
  Output {
    ..fx.vesting_out(),
    value: assets.from_lovelace(2_000_000) |> assets.merge(fx.token(qty)),
  }
}

fn team_out(qty: Int) -> Output {
  Output {
    address: Address {
      payment_credential: VerificationKey(fx.team_pkh),
      stake_credential: None,
    },
    value: assets.from_lovelace(2_000_000) |> assets.merge(fx.token(qty)),
    datum: NoDatum,
    reference_script: None,
  }
}

fn tx(now: Int, outputs: List<Output>) -> Transaction {
  Transaction {
    ..transaction.placeholder,
    inputs: [u_input(), fx.key_input(fx.other_ref, 10_000_000)],
    outputs,
    fee: 300_000,
    validity_range: from(now),
    extra_signatories: [fx.team_pkh],
    id: #"eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee",
  }
}

fn s(label: String, t: Transaction, datum: Option<Data>, redeemer: Data) -> Bool {
  emit(
    label,
    ScriptContext {
      transaction: t,
      redeemer,
      info: Spending { output: u_ref, datum },
    },
  )
}

fn d() -> Option<Data> {
  let x: Data = fx.vdatum()
  Some(x)
}

test ctx_claim() {
  let half = fx.team_amount / 2
  let mid = tx(t_mid, [cont(half), team_out(half)])
  let dur = fx.t_end - fx.t_start
  and {
    s(@"ok_claim_mid_exact", mid, d(), claim),
    s(
      @"ko_claim_mid_one_too_many",
      tx(t_mid, [cont(half - 1), team_out(half + 1)]),
      d(),
      claim,
    ),
    s(
      @"ko_claim_mid_no_continuation",
      tx(t_mid, [team_out(fx.team_amount)]),
      d(),
      claim,
    ),
    s(
      @"ko_claim_no_team_signature",
      Transaction { ..mid, extra_signatories: [fx.launcher_pkh] },
      d(),
      claim,
    ),
    s(
      @"ko_claim_no_lower_bound",
      Transaction {
        ..mid,
        validity_range: Interval {
          lower_bound: IntervalBound {
            bound_type: NegativeInfinity,
            is_inclusive: True,
          },
          upper_bound: IntervalBound {
            bound_type: PositiveInfinity,
            is_inclusive: True,
          },
        },
      },
      d(),
      claim,
    ),
    // antes de start: no se libera nada
    s(
      @"ok_claim_at_start_keep_all",
      tx(fx.t_start, [cont(fx.team_amount)]),
      d(),
      claim,
    ),
    s(
      @"ko_claim_at_start_take_1",
      tx(fx.t_start, [cont(fx.team_amount - 1), team_out(1)]),
      d(),
      claim,
    ),
    // límite de end
    s(
      @"ok_claim_at_end_take_all",
      tx(fx.t_end, [team_out(fx.team_amount)]),
      d(),
      claim,
    ),
    s(
      @"ko_claim_1ms_before_end_take_all",
      tx(fx.t_end - 1, [team_out(fx.team_amount)]),
      d(),
      claim,
    ),
    s(
      @"ok_claim_1ms_before_end_keep_1",
      tx(fx.t_end - 1, [cont(1), team_out(fx.team_amount - 1)]),
      d(),
      claim,
    ),
    // redondeo: 1 ms después de start no libera nada (200_000 * 1 / dur = 0)
    s(
      @"ko_claim_floor_1ms_take_1",
      tx(fx.t_start + 1, [cont(fx.team_amount - 1), team_out(1)]),
      d(),
      claim,
    ),
    s(
      @"ok_claim_floor_first_unit",
      tx(
        fx.t_start + dur / fx.team_amount,
        [cont(fx.team_amount - 1), team_out(1)],
      ),
      d(),
      claim,
    ),
  }
}

test ctx_continuation() {
  let half = fx.team_amount / 2
  let c_ok = cont(half)
  let stake = Some(Inline(VerificationKey(fx.team_pkh)))
  let earlier: Data = types_vd_start(fx.t_start - 1)
  and {
    s(
      @"ko_cont_stake_credential",
      tx(
        t_mid,
        [
          Output {
            ..c_ok,
            address: Address { ..fx.vesting_address, stake_credential: stake },
          },
          team_out(half),
        ],
      ),
      d(),
      claim,
    ),
    s(
      @"ko_cont_extra_token",
      tx(
        t_mid,
        [
          Output {
            ..c_ok,
            value: c_ok.value |> assets.add(fx.policy_b, "X", 1),
          },
          team_out(half),
        ],
      ),
      d(),
      claim,
    ),
    s(
      @"ko_cont_reference_script",
      tx(
        t_mid,
        [
          Output { ..c_ok, reference_script: Some(fx.settings_policy) },
          team_out(half),
        ],
      ),
      d(),
      claim,
    ),
    s(
      @"ko_cont_datum_earlier_start",
      tx(
        t_mid,
        [Output { ..c_ok, datum: InlineDatum(earlier) }, team_out(half)],
      ),
      d(),
      claim,
    ),
    s(
      @"ko_cont_datum_hash",
      tx(
        t_mid,
        [
          Output {
            ..c_ok,
            datum: DatumHash(
              #"dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd",
            ),
          },
          team_out(half),
        ],
      ),
      d(),
      claim,
    ),
    // un segundo output en la misma dirección y datum, con menos del remanente
    s(
      @"ko_cont_second_short",
      tx(t_mid, [c_ok, cont(1), team_out(half - 1)]),
      d(),
      claim,
    ),
  }
}

fn types_vd_start(start: Int) -> Data {
  let v = fx.vdatum()
  let x: Data = VestingDatum { ..v, start_time: start }
  x
}

// Dos inputs en `vesting` con el mismo datum (el segundo lo crea cualquiera).
test ctx_two_inputs() {
  let half = fx.team_amount / 2
  let u2 = Input { output_reference: u2_ref, output: cont(half) }
  let base = tx(t_mid, [cont(half), team_out(fx.team_amount)])
  and {
    s(
      @"ko_two_inputs_one_continuation",
      Transaction { ..base, inputs: [u_input(), u2] },
      d(),
      claim,
    ),
    s(
      @"ko_two_inputs_one_double_continuation",
      Transaction {
        ..base,
        inputs: [u_input(), u2],
        outputs: [cont(2 * half), team_out(half)],
      },
      d(),
      claim,
    ),
    s(
      @"ok_two_inputs_two_continuations",
      Transaction {
        ..base,
        inputs: [u_input(), u2],
        outputs: [cont(half), cont(half), team_out(half)],
      },
      d(),
      claim,
    ),
  }
}

test ctx_cancel() {
  let all = [team_out(fx.team_amount)]
  and {
    s(@"ok_cancel_after_recovery", tx(fx.t_recovery + 1, all), d(), cancel),
    s(@"ko_cancel_at_recovery", tx(fx.t_recovery, all), d(), cancel),
    s(@"ko_cancel_mid", tx(t_mid, all), d(), cancel),
    s(
      @"ko_cancel_no_team_signature",
      Transaction {
        ..tx(fx.t_recovery + 1, all),
        extra_signatories: [fx.launcher_pkh],
      },
      d(),
      cancel,
    ),
  }
}

fn c(ix: Int, fields: List<Data>) -> Data {
  builtin.constr_data(ix, fields)
}

// Decodificación explícita (I7) en el script compilado de `vesting`.
test ctx_decoding() {
  let half = fx.team_amount / 2
  let mid = tx(t_mid, [cont(half), team_out(half)])
  let team = c(0, [builtin.b_data(fx.team_pkh)])
  let asset = c(
    0,
    [
      builtin.b_data(fx.own_policy),
      builtin.b_data(fx.token_name),
      builtin.i_data(fx.team_amount),
    ],
  )
  let fields = [
    team,
    team,
    builtin.list_data([asset]),
    builtin.i_data(fx.t_start),
    builtin.i_data(fx.t_end),
    builtin.i_data(fx.t_recovery),
  ]
  // Para los datums malformados, el input y la continuación llevan ese mismo
  // datum (así lo único que cambia respecto del control es la forma).
  let with_datum = fn(raw: Data) {
    let o = Output { ..fx.vesting_out(), datum: InlineDatum(raw) }
    Transaction {
      ..mid,
      inputs: [
        Input { output_reference: u_ref, output: o },
        fx.key_input(fx.other_ref, 10_000_000),
      ],
      outputs: [
        Output {
          ..o,
          value: assets.from_lovelace(2_000_000) |> assets.merge(fx.token(half)),
        },
        team_out(half),
      ],
    }
  }
  let extra = c(0, list_concat(fields, [builtin.i_data(0)]))
  let tag1 = c(1, fields)
  let cred_extra = c(
    0,
    [
      c(0, [builtin.b_data(fx.team_pkh), builtin.i_data(0)]),
      team,
      builtin.list_data([asset]),
      builtin.i_data(fx.t_start),
      builtin.i_data(fx.t_end),
      builtin.i_data(fx.t_recovery),
    ],
  )
  let hash_input = Transaction {
    ..mid,
    inputs: [
      Input {
        output_reference: u_ref,
        output: Output {
          ..fx.vesting_out(),
          datum: DatumHash(
            #"dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd",
          ),
        },
      },
      fx.key_input(fx.other_ref, 10_000_000),
    ],
  }
  and {
    s(@"ok_dec_raw_datum", with_datum(c(0, fields)), Some(c(0, fields)), claim),
    s(@"ko_dec_datum_extra_field", with_datum(extra), Some(extra), claim),
    s(@"ko_dec_datum_tag1", with_datum(tag1), Some(tag1), claim),
    s(
      @"ko_dec_credential_extra_field",
      with_datum(cred_extra),
      Some(cred_extra),
      claim,
    ),
    s(@"ko_dec_datum_none", mid, None, claim),
    s(@"ko_dec_datum_hash_claim", hash_input, d(), claim),
    s(@"ko_dec_redeemer_tag2", mid, d(), c(2, [])),
    s(@"ko_dec_redeemer_claim_with_field", mid, d(), c(0, [builtin.i_data(0)])),
    s(@"ko_dec_redeemer_int", mid, d(), builtin.i_data(0)),
    s(@"ko_dec_redeemer_list", mid, d(), builtin.list_data([])),
  }
}

fn list_concat(xs: List<Data>, ys: List<Data>) -> List<Data> {
  when xs is {
    [] -> ys
    [x, ..rest] -> [x, ..list_concat(rest, ys)]
  }
}

// Decodificación estricta también en la rama que no usa todos los campos
// (Cancel no lee `vesting`), y propósitos distintos de spend.
test ctx_decoding_cancel_and_purpose() {
  let all = [team_out(fx.team_amount)]
  let team = c(0, [builtin.b_data(fx.team_pkh)])
  let bad_asset = c(
    0,
    [
      builtin.b_data(fx.own_policy),
      builtin.b_data(fx.token_name),
      builtin.i_data(fx.team_amount),
      builtin.i_data(0),
    ],
  )
  let bad = c(
    0,
    [
      team,
      team,
      builtin.list_data([bad_asset]),
      builtin.i_data(fx.t_start),
      builtin.i_data(fx.t_end),
      builtin.i_data(fx.t_recovery),
    ],
  )
  let after = tx(fx.t_recovery + 1, all)
  let bad_tx = Transaction {
    ..after,
    inputs: [
      Input {
        output_reference: u_ref,
        output: Output { ..fx.vesting_out(), datum: InlineDatum(bad) },
      },
      fx.key_input(fx.other_ref, 10_000_000),
    ],
  }
  let hash_tx = Transaction {
    ..after,
    inputs: [
      Input {
        output_reference: u_ref,
        output: Output {
          ..fx.vesting_out(),
          datum: DatumHash(
            #"dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd",
          ),
        },
      },
      fx.key_input(fx.other_ref, 10_000_000),
    ],
  }
  and {
    s(@"ko_dec_cancel_asset_extra_field", bad_tx, Some(bad), cancel),
    // datum por hash: no se puede reclamar (ko_dec_datum_hash_claim) pero sí
    // recuperar con Cancel después de recovery_time.
    s(@"info_dec_cancel_datum_hash_after_recovery", hash_tx, d(), cancel),
    emit(
      @"ko_purpose_mint",
      ScriptContext {
        transaction: after,
        redeemer: claim,
        info: Minting(fx.vesting_hash),
      },
    ),
  }
}

// F-PC2-A-01: UTxO ajeno ("polvo") en `vesting` con el MISMO datum del equipo y
// sin tokens. Cualquiera puede crearlo. Control: ok_claim_mid_exact (misma tx
// sin el polvo como input).
const x_ref =
  OutputReference {
    transaction_id: #"d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0",
    output_index: 7,
  }

fn dust() -> Input {
  Input {
    output_reference: x_ref,
    output: Output {
      ..fx.vesting_out(),
      value: assets.from_lovelace(2_000_000),
    },
  }
}

fn s_at(
  label: String,
  ref: OutputReference,
  t: Transaction,
  redeemer: Data,
) -> Bool {
  emit(
    label,
    ScriptContext {
      transaction: t,
      redeemer,
      info: Spending { output: ref, datum: d() },
    },
  )
}

test ctx_dust_same_datum() {
  let half = fx.team_amount / 2
  let mid = tx(t_mid, [cont(half), team_out(half)])
  let with_dust = Transaction {
    ..mid,
    inputs: [u_input(), dust(), fx.key_input(fx.other_ref, 10_000_000)],
  }
  let dust_alone = Transaction {
    ..mid,
    inputs: [dust(), fx.key_input(fx.other_ref, 10_000_000)],
    outputs: [team_out(0)],
  }
  let at_end = Transaction {
    ..tx(fx.t_end, [team_out(fx.team_amount)]),
    inputs: [u_input(), dust(), fx.key_input(fx.other_ref, 10_000_000)],
  }
  and {
    // el Claim del equipo deja de validar si el polvo entra como input
    s_at(@"ko_dust_spent_with_real_utxo", u_ref, with_dust, claim),
    s_at(@"ko_dust_spent_with_real_utxo_dust_side", x_ref, with_dust, claim),
    // el polvo tampoco se puede barrer solo antes de end
    s_at(@"ko_dust_alone_before_end", x_ref, dust_alone, claim),
    // a partir de end no hace falta continuación: todo se puede barrer
    s_at(@"ok_dust_swept_at_end", u_ref, at_end, claim),
    s_at(@"ok_dust_swept_at_end_dust_side", x_ref, at_end, claim),
  }
}
