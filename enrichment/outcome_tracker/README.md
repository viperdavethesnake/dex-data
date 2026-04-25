# Outcome Tracker

Polls `launches` for due checkpoints and writes rows into `launch_outcomes`.

## Checkpoints

| Offset | Label |
|--------|-------|
| T+60s  | 1 minute |
| T+300s | 5 minutes |
| T+3600s | 1 hour |
| T+86400s | 24 hours |

`snapshot_time` is deterministic: `block_time + t_offset_seconds`. This means re-runs of the worker produce the same dedup key and the ON CONFLICT DO NOTHING insert is idempotent. `computed_at` records when the fetch actually ran, which diverges from `snapshot_time` when the worker falls behind.

## Data sources

| Field | Source |
|-------|--------|
| `price_usd` | Derived from bonding curve virtual reserves + CoinGecko SOL/USD price |
| `liquidity_usd` | `(realSolReserves / 1e9) × solPrice × 2` (both AMM sides) |
| `top10_holder_pct` | `getTokenLargestAccounts` (top 10 of 20 returned) |
| `lp_still_present` | Bonding curve account exists AND `complete = false` |
| `is_rugged` | `!lp_still_present` |

## Fields left NULL (TODO)

```typescript
// TODO: populate from swaps table once swap collector is running
cumulative_buys     = null
cumulative_sells    = null
cumulative_volume_usd = null
unique_buyer_count  = null
```

## is_rugged false positive: graduated tokens

When a pump.fun token graduates (bonding curve fills), the bonding curve account is closed and the LP migrates to Raydium. The outcome tracker sees `lp_still_present = false` and sets `is_rugged = true`. This is a false positive.

**Mitigation (future):** cross-reference `swaps` for Raydium activity after the `complete` flag was set, or check for a Raydium pool with matching mint.

## Bonding curve account layout

Offsets reverse-engineered from observed on-chain data, not from the verified upstream source. The layout assumed:

```
bytes  0- 7  Anchor discriminator
bytes  8-15  virtual_token_reserves  (u64 LE)
bytes 16-23  virtual_sol_reserves    (u64 LE)
bytes 24-31  real_token_reserves     (u64 LE)
bytes 32-39  real_sol_reserves       (u64 LE)
bytes 40-47  token_total_supply      (u64 LE)
byte  48     complete                (bool)
```

Sanity check: if `realSolReserves > 1000 SOL` (likely bad offset), `liquidityUsd` is set to null and the curve read is discarded.

## Running

```bash
# Requires HELIUS_API_KEY and DATABASE_URL in .env
./scripts/run_collector.sh enrichment outcomes
```

## Validation

```bash
./scripts/validate_outcomes.sh
```

Checks: launches with ≥1 outcome, counts by t_offset, oldest unprocessed due checkpoint, recent outcomes spot-check.

## Limitations

- No backfill of missed checkpoints beyond the BATCH_SIZE=50 per poll.
- SOL price fetched once per poll cycle (30s), shared across all concurrent snapshots in that cycle.
- CoinGecko free tier has rate limits; failures abort the entire poll cycle (SOL price is required for all price/liquidity calculations).
- Bonding curve layout not verified against upstream IDL — re-verify if price readings look wrong.
