# Aerodrome v1 — Base Collector

Volatile and stable constant-product pools. Highest new-token launch volume on Base.

## Contracts

| Role | Address | Basescan |
|------|---------|---------|
| PoolFactory | `0x420DD381b31aEf6683db6B902084cB0FFECe40Da` | Verified, deployer: `0xe83f922c…` (Aerodrome: Deployer) |

Source: https://github.com/aerodrome-finance/contracts

## Launch detection — PoolCreated

Emitted by the PoolFactory when a new pool is deployed.

**Canonical signature:** `PoolCreated(address,address,bool,address,uint256)`  
**topic0:** `0x2128d88d14c80cb081c1252a5acff7a264671bf199ce226b53788fb26065005e`

**Full ABI:**
```
PoolCreated(
  address indexed token0,
  address indexed token1,
  bool    indexed stable,
  address         pool,
  uint256         unnamed  // sequential pool index
)
```

- `token0` and `token1` are always sorted (token0 < token1 by address).
- `stable = true` → invariant is Solidly-style (`x³y + xy³ = k`); `stable = false` → Uniswap V2 (`xy = k`).
- Filter: only capture pools where `token0 == WETH || token1 == WETH || token0 == USDC || token1 == USDC`. All others are not in scope for launch tracking.

**Column mapping:**

| `launches` column | Source |
|-------------------|--------|
| `chain` | `'base'` |
| `dex` | `'aerodrome'` |
| `pool_address` | `pool` |
| `token_address` | whichever of token0/token1 is NOT WETH/USDC |
| `paired_asset` | `'ETH'` or `'USDC'` |
| `block_number` | from transaction receipt |
| `block_time` | from block timestamp |
| `tx_hash` | transaction hash |
| `decimals` | from ERC20 `decimals()` — wrap in try/catch, NULL on revert |
| `name`, `symbol` | from ERC20 `name()` / `symbol()` — wrap independently, NULL on revert |
| `total_supply` | from ERC20 `totalSupply()` — wrap, NULL on revert |
| `buy_tax_bps`, `sell_tax_bps` | NULL — no cheap on-chain read; see BACKLOG |
| `raw_event` | `{ blockNumber, transactionHash, log }` |

## Swap detection — Swap

Emitted on each pool contract. Subscribe per tracked pool address.

**Canonical signature:** `Swap(address,address,uint256,uint256,uint256,uint256)`  
**topic0:** `0xb3e2773606abfd36b5bd91394b3a54d1398336c65005baf7bf7a05efeffaf75b`

**Full ABI:**
```
Swap(
  address indexed sender,
  address indexed to,
  uint256 amount0In,
  uint256 amount1In,
  uint256 amount0Out,
  uint256 amount1Out
)
```

**Side determination:**
- Exactly one of `amount0In`/`amount1In` is nonzero (the input token).
- Exactly one of `amount0Out`/`amount1Out` is nonzero (the output token).
- If `amount0In > 0`: token0 is input → if token0 is the tracked token, side = `'sell'`; else side = `'buy'`.
- `paired_amount` = WETH or USDC amount (whichever leg is the paired asset).
- `token_amount` = the tracked token amount (in or out depending on side).

**Price for stable pools:** The stable AMM curve means spot price ≠ `amount_out / amount_in` for large swaps. Store raw amounts. Use virtual reserve reads or a separate price oracle for `price_usd` if needed. Mark stable pool prices as potentially less accurate in raw_event.

**Column mapping:**

| `swaps` column | Source |
|----------------|--------|
| `chain` | `'base'` |
| `dex` | `'aerodrome'` |
| `pool_address` | log address (the pool contract) |
| `token_address` | from pool tracker |
| `block_number` | from log |
| `block_time` | from block timestamp |
| `tx_hash` | from log |
| `event_index` | `logIndex` from log |
| `trader_address` | `to` (recipient) |
| `side` | derived from amounts |
| `token_amount` | amount of tracked token (in or out) |
| `paired_amount` | amount of paired asset (WETH in lamports, USDC in μUSDC) |
| `price_usd` | `(pairedAmountUsd) / (tokenAmount / 10^decimals)` |
| `volume_usd` | `pairedAmountUsd` |
| `pool_token_reserve_after` | NULL (not in event; requires slot read) |
| `pool_paired_reserve_after` | NULL |
| `raw_event` | full log |

## Pool tracking

Same token-address filtering pattern as Solana:
- On startup: load `token_address` set from `launches WHERE chain='base' AND dex='aerodrome'`.
- Subscribe to swap events on pools matching tracked tokens.
- Refresh every 60 seconds; log tracked-pool count on each refresh.

## Stable vs volatile pool note

Both stable and volatile pools emit the same Swap event. The `stable` flag is captured at launch time (from PoolCreated) and stored. The swap collector does NOT need to distinguish — raw amounts are correct for both. Price interpretation differs but that is an enrichment concern, not collection.

## Open questions

- Honeypot / tax detection: buy/sell tax not readable cheaply on-chain for Aerodrome pools — see BACKLOG.
- Reorg handling: Base has ~2s block times, occasional reorgs. Collection uses `latest` subscription; no reorg protection in Phase 7.
- Stable pool price accuracy: `price_usd` computed from swap amounts may be inaccurate for stable pools on large trades.
