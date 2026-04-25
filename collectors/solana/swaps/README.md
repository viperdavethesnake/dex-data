# Solana Swap Collector

Collects swap events from pump.fun (bonding curve trades) and Raydium CPMM (graduated tokens) into the `swaps` table.

## Programs subscribed

| DEX | Program ID | Type | Swap signal |
|-----|-----------|------|-------------|
| pump.fun | `6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P` | Anchor | `TradeEvent` (Anchor log) |
| Raydium CPMM | `CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C` | Anchor | `SwapEvent` (Anchor log) |

One independent WebSocket connection per program; each has its own reconnect/backoff state.

## Why CPMM, not AMM v4?

Pump.fun tokens **graduate to Raydium CPMM**, not AMM v4. AMM v4 is a native Rust program (no Anchor events); swap detection requires fetching the full transaction per notification. At AMM v4 volume that approach would exhaust Helius free-tier RPC credits for pools we don't track. AMM v4 is deferred to BACKLOG.

## Pool / token filtering

The tracker builds a `tokenAddress → { poolAddress, dex, decimals }` map from the `launches` table at startup and refreshes every 60 seconds. The map size is logged on each refresh.

- **pump.fun TradeEvent**: `event.mint` checked against the tracker.
- **CPMM SwapEvent**: `event.inputMint` and `event.outputMint` checked. Events where neither mint is tracked are dropped silently. No pool-id map is needed because `inputMint`/`outputMint` appear directly in the event.

## CPMM coverage gap (pre-existing graduated tokens)

The tracker is populated from `launches`, which only holds bonding curve addresses. CPMM pool addresses are NOT in `launches`. The collector therefore cannot track swaps for tokens that graduated before the collector started — only tokens in `launches` at refresh time (via their `token_address`) will be tracked. New graduations are picked up at the next 60-second refresh.

## Event layouts (Anchor Borsh)

### pump.fun TradeEvent
Source: pumpdotfun-sdk IDL, confirmed.
```
[0-7]   discriminator = sha256("event:TradeEvent")[0..8]
[8-39]  mint           (Pubkey, 32 bytes)
[40-47] solAmount      (u64 LE, lamports)
[48-55] tokenAmount    (u64 LE, raw token units)
[56]    isBuy          (bool)
[57-88] user           (Pubkey, 32 bytes)
[89-96] timestamp      (i64 LE, unix seconds)
[97-104] virtualSolReserves  (u64 LE)
[105-112] virtualTokenReserves (u64 LE)
[113-120] realSolReserves    (u64 LE)
[121-128] realTokenReserves  (u64 LE)
```

### Raydium CPMM SwapEvent
Source: raydium-cp-swap/programs/cp-swap/src/states/events.rs, confirmed.
```
[0-7]    discriminator = sha256("event:SwapEvent")[0..8]
[8-39]   pool_id             (Pubkey, 32 bytes)
[40-47]  input_vault_before  (u64 LE)
[48-55]  output_vault_before (u64 LE)
[56-63]  input_amount        (u64 LE)
[64-71]  output_amount       (u64 LE)
[72-79]  input_transfer_fee  (u64 LE)
[80-87]  output_transfer_fee (u64 LE)
[88]     base_input          (bool)
[89-120] input_mint          (Pubkey, 32 bytes)
[121-152] output_mint        (Pubkey, 32 bytes)
[153-160] trade_fee          (u64 LE)
[161-168] creator_fee        (u64 LE)
[169]    creator_fee_on_input (bool)
```

## Side determination

- **pump.fun**: `isBuy` from event — true = buy, false = sell (relative to tracked token).
- **CPMM**: if tracked token is `inputMint` → side='sell'; if tracked token is `outputMint` → side='buy'.

## Price / volume computation

| Paired mint | price_usd | volume_usd |
|-------------|-----------|------------|
| WSOL (`So11111111111111111111111111111112`) | `(pairedAmount/1e9) / (tokenAmount/10^decimals) × solUsd` | `(pairedAmount/1e9) × solUsd` |
| USDC (`EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v`) | `(pairedAmount/1e6) / (tokenAmount/10^decimals)` | `pairedAmount/1e6` |
| Other | null | null |

SOL/USD from `lib/sol_price.ts` (CoinGecko free tier, 30-second TTL, stale-value fallback).

## CPMM trader_address limitation

The CPMM `SwapEvent` does not emit the trader address. The `trader_address` column is stored as an empty string for CPMM swaps. See BACKLOG for the gRPC approach that would resolve this.

## Running

```bash
# Requires HELIUS_API_KEY and DATABASE_URL in .env
./scripts/run_collector.sh solana swaps
```

## Open questions

- Raydium AMM v4: deferred — see BACKLOG.md.
- Orca Whirlpool: deferred — see BACKLOG.md and ROADMAP.md.
- Meteora DLMM: deferred — event format uncertain, see BACKLOG.md.
- CPMM `trader_address`: empty string until gRPC is available.
