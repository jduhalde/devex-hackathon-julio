//// Auditoría PC2-A (Fable): composición y costo, contra el script COMPILADO.
//// Las etiquetas `..._A` se evalúan con el script del lanzamiento A
//// (aplicado.json) y las `..._B` con el del lanzamiento B (aplicado_b.json):
////
////   aiken check -m "audit/ctx_compose" > ctx_compose.json
////   (ver anexo A para separar por sufijo)

use aiken/builtin
use audit/fx
use cardano/assets
use cardano/script_context.{Minting, ScriptContext, Spending}
use cardano/transaction.{Input, NoDatum, Output, OutputReference, Transaction}
use ctx_emit.{emit}

fn m(label: String, policy: ByteArray, tx: Transaction, redeemer: Data) -> Bool {
  emit(
    label,
    ScriptContext { transaction: tx, redeemer, info: Minting(policy) },
  )
}

fn two_launch_tx(outputs: List<Output>) -> Transaction {
  Transaction {
    ..fx.base_tx(),
    inputs: [
      fx.key_input(fx.seed, 50_000_000),
      fx.key_input(fx.seed_b, 50_000_000),
      fx.key_input(fx.other_ref, 100_000_000),
    ],
    outputs,
    mint: fx.token(fx.total_supply)
      |> assets.merge(fx.token_of(fx.policy_b, fx.total_supply)),
  }
}

fn public_b() -> Output {
  Output {
    address: fx.launcher_address,
    value: assets.from_lovelace(2_000_000)
      |> assets.merge(
          fx.token_of(fx.policy_b, fx.total_supply - fx.team_amount),
        ),
    datum: NoDatum,
    reference_script: None,
  }
}

// Dos lanzamientos en una tx.
test ctx_two_launches() {
  let va = fx.vesting_out()
  let fa = fx.fee_out()
  let vb = fx.vesting_out_for(fx.policy_b)
  let fb = fx.fee_out_for(fx.policy_b, fx.fee_lovelace)
  // control: cada lanzamiento con sus dos outputs
  let honest = two_launch_tx([va, fa, vb, fb, fx.public_out(), public_b()])
  // una sola comisión (etiquetada A) para los dos
  let one_fee = two_launch_tx([va, fa, vb, fx.public_out(), public_b()])
  // una sola comisión, doble de grande, etiquetada A
  let one_big_fee = two_launch_tx(
    [
      va,
      fx.fee_out_for(fx.own_policy, 2 * fx.fee_lovelace),
      vb,
      fx.public_out(),
      public_b(),
    ],
  )
  // un solo output de vesting (el de A) para los dos
  let one_vesting = two_launch_tx([va, fa, fb, fx.public_out(), public_b()])
  // un output de vesting con los DOS tokens y el datum de B
  let merged_vesting = two_launch_tx(
    [
      Output { ..vb, value: vb.value |> assets.merge(fx.token(fx.team_amount)) },
      fa,
      fb,
      fx.public_out(),
      public_b(),
    ],
  )
  and {
    m(@"ok_two_honest_A", fx.own_policy, honest, fx.redeemer(0, 1)),
    m(@"ok_two_honest_B", fx.policy_b, honest, fx.redeemer(2, 3)),
    m(@"ok_two_one_fee_A", fx.own_policy, one_fee, fx.redeemer(0, 1)),
    m(@"ko_two_one_fee_B", fx.policy_b, one_fee, fx.redeemer(2, 1)),
    m(@"ok_two_one_big_fee_A", fx.own_policy, one_big_fee, fx.redeemer(0, 1)),
    m(@"ko_two_one_big_fee_B", fx.policy_b, one_big_fee, fx.redeemer(2, 1)),
    m(@"ok_two_one_vesting_A", fx.own_policy, one_vesting, fx.redeemer(0, 1)),
    m(@"ko_two_one_vesting_B", fx.policy_b, one_vesting, fx.redeemer(0, 2)),
    m(
      @"ko_two_merged_vesting_A",
      fx.own_policy,
      merged_vesting,
      fx.redeemer(0, 1),
    ),
    m(
      @"ko_two_merged_vesting_B",
      fx.policy_b,
      merged_vesting,
      fx.redeemer(0, 2),
    ),
  }
}

// Lanzamiento + Claim de un UTxO pre-creado en `vesting` con el MISMO datum
// (cualquiera puede crearlo antes: el policy id es calculable). El output de
// vesting del lanzamiento sirve también de continuación del Claim.
pub const pre_ref =
  OutputReference {
    transaction_id: #"0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e",
    output_index: 0,
  }

pub fn pre_created() -> Input {
  Input {
    output_reference: pre_ref,
    output: Output {
      ..fx.vesting_out(),
      value: assets.from_lovelace(2_000_000),
    },
  }
}

pub fn launch_plus_claim_tx() -> Transaction {
  Transaction {
    ..fx.base_tx(),
    inputs: [
      pre_created(),
      fx.key_input(fx.seed, 50_000_000),
      fx.key_input(fx.other_ref, 100_000_000),
    ],
    extra_signatories: [fx.launcher_pkh, fx.team_pkh],
  }
}

test ctx_launch_plus_claim() {
  let tx = launch_plus_claim_tx()
  let d: Data = fx.vdatum()
  let claim = builtin.constr_data(0, [])
  and {
    m(@"info_precreated_launch_A", fx.own_policy, tx, fx.redeemer_ok()),
    emit(
      @"info_precreated_claim_V",
      ScriptContext {
        transaction: tx,
        redeemer: claim,
        info: Spending { output: pre_ref, datum: Some(d) },
      },
    ),
  }
}

// ---- costo: tx típica y tx grande ----

fn dust_output(n: Int) -> Output {
  Output {
    address: fx.launcher_address,
    value: assets.from_lovelace(1_500_000 + n)
      |> assets.add(fx.policy_b, "a", 1)
      |> assets.add(fx.policy_b, "b", 2)
      |> assets.add(fx.settings_policy, "c", 3),
    datum: NoDatum,
    reference_script: None,
  }
}

fn dust_input(n: Int) -> Input {
  Input {
    output_reference: OutputReference {
      transaction_id: #"0101010101010101010101010101010101010101010101010101010101010101",
      output_index: n,
    },
    output: dust_output(n),
  }
}

fn repeat_inputs(n: Int, acc: List<Input>) -> List<Input> {
  if n == 0 {
    acc
  } else {
    repeat_inputs(n - 1, [dust_input(n), ..acc])
  }
}

fn repeat_outputs(n: Int, acc: List<Output>) -> List<Output> {
  if n == 0 {
    acc
  } else {
    repeat_outputs(n - 1, [dust_output(n), ..acc])
  }
}

fn big_tx(n_in: Int, n_ref: Int, n_out: Int) -> Transaction {
  Transaction {
    ..fx.base_tx(),
    // el seed al final de los inputs, el Settings al final de las referencias,
    // vesting y comisión al final de los outputs: peor caso de recorrido.
    inputs: repeat_inputs(n_in, [fx.key_input(fx.seed, 50_000_000)]),
    reference_inputs: repeat_inputs(n_ref, [fx.settings_input(False)]),
    outputs: repeat_outputs(n_out, [fx.vesting_out(), fx.fee_out()]),
  }
}

test ctx_cost() {
  and {
    m(
      @"ok_cost_typical_2in_1ref_4out",
      fx.own_policy,
      fx.base_tx(),
      fx.redeemer_ok(),
    ),
    m(
      @"ok_cost_10in_2ref_10out",
      fx.own_policy,
      big_tx(10, 2, 10),
      fx.redeemer(10, 11),
    ),
    m(
      @"ok_cost_40in_5ref_40out",
      fx.own_policy,
      big_tx(40, 5, 40),
      fx.redeemer(40, 41),
    ),
    m(
      @"ok_cost_100in_10ref_100out",
      fx.own_policy,
      big_tx(100, 10, 100),
      fx.redeemer(100, 101),
    ),
  }
}
