# pump.fun Collector

Subscribes to pump.fun program logs via Helius WebSocket and inserts new token launches into the `launches` table.

## Program

| Item | Value |
|------|-------|
| Program ID | `6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P` |
| Event | `CreateEvent` |
| Anchor discriminator | `sha256("event:CreateEvent")[0..8]` |
| RPC provider | Helius (`wss://mainnet.helius-rpc.com/?api-key=<KEY>`) |

## Event format

Anchor emits `CreateEvent` as a `Program data: <base64>` log line. The base64 payload decodes to:

```
[8 bytes discriminator]
[u32 LE length][name bytes]
[u32 LE length][symbol bytes]
[u32 LE length][uri bytes]
[32 bytes mint pubkey]
[32 bytes bondingCurve pubkey]
[32 bytes user pubkey]
```

## Column mapping

| Column | Source |
|--------|--------|
| `pool_address` | `bondingCurve` (the pump.fun AMM) |
| `token_address` | `mint` |
| `paired_asset` | hardcoded `'SOL'` |
| `name`, `symbol` | from event |
| `decimals`, `total_supply` | from `getMint()` on the mint account |
| `initial_token_in_pool` | `= total_supply` (all tokens start in bonding curve) |
| `initial_paired_in_pool` | `'0'` (no real SOL at creation, only virtual 30 SOL reserve) |
| `mint_authority`, `freeze_authority` | from `getMint()` — typically null after creation |
| `has_transfer_hook` | `false` — standard Token program, not Token-2022 |
| `deployer_address` | `user` from event |
| `raw_event` | `{ slot, signature, logs }` |

## Fields left NULL at launch time (enriched asynchronously)

- `initial_liquidity_usd`
- `deployer_age_days`, `deployer_prior_tokens`
- `top10_holder_pct`, `deployer_hold_pct`
- `lp_locked`, `lp_burned`, `lp_lock_duration_seconds`, `lp_locker_contract`

## Running

```bash
# Requires HELIUS_API_KEY in .env
./scripts/run_collector.sh solana pumpfun
```

## Limitations

- Reconnects on WebSocket close with exponential backoff (1s → 30s).
- Does not backfill missed events across disconnections.
- `getBlockTime(slot)` may return null for very recent slots — falls back to wall-clock time.
- Enrichment fields are all NULL; a separate enrichment pass is needed.

## Open questions

- Should missed-event gaps be tracked and backfilled via RPC?
- Enrichment worker design: polling `launches WHERE deployer_age_days IS NULL` vs. a queue.
