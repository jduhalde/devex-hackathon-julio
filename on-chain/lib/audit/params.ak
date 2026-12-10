//// Emite el CBOR de cada parámetro de `launch`, en orden, para
//// `aiken blueprint apply` (anexo A).

use aiken/cbor
use aiken/primitive/bytearray
use audit/fx

fn p(label: String, d: Data) -> Bool {
  trace label: bytearray.to_hex(cbor.serialise(d))
  True
}

test launch_params() {
  and {
    p(@"p01_vesting_hash", fx.vesting_hash),
    p(@"p02_settings_policy", fx.settings_policy),
    p(@"p03_settings_token_name", fx.settings_token_name),
    p(@"p04_fee_address", fx.fee_address),
    p(@"p05_fee_lovelace", fx.fee_lovelace),
    p(@"p06_min_vesting_ms", fx.min_vesting_ms),
    p(@"p07_seed", fx.seed),
    p(@"p08_token_name", fx.token_name),
    p(@"p09_total_supply", fx.total_supply),
    p(@"p10_team_amount", fx.team_amount),
  }
}

test launch_params_b() {
  and {
    p(@"p01_vesting_hash", fx.vesting_hash),
    p(@"p02_settings_policy", fx.settings_policy),
    p(@"p03_settings_token_name", fx.settings_token_name),
    p(@"p04_fee_address", fx.fee_address),
    p(@"p05_fee_lovelace", fx.fee_lovelace),
    p(@"p06_min_vesting_ms", fx.min_vesting_ms),
    p(@"p07_seed", fx.seed_b),
    p(@"p08_token_name", fx.token_name),
    p(@"p09_total_supply", fx.total_supply),
    p(@"p10_team_amount", fx.team_amount),
  }
}
