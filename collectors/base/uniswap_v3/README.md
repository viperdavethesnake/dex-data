# Uniswap V3 — Base Collector

Concentrated liquidity pools on Base. Standard Uniswap V3 deployment.

## Contracts

| Role | Address | Basescan |
|------|---------|---------|
| UniswapV3Factory | `0x33128a8fC17869897dcE68Ed026d694621f6FDfD` | Verified, deployer: `0x7AC7499f…` (Uniswap deployer) |

Source: https://docs.uniswap.org/contracts/v3/reference/deployments

## Launch detection — PoolCreated

**Canonical signature:** `PoolCreated(address,address,uint24,int24,address)`  
**topic0:** `0x783cca1c0412dd0d695e784568c96da2e9c22ff989357a2e8b1d9b2b4e6b7118`

**Full ABI:**
```
PoolCreated(
  address indexed token0,
  address indexed token1,
  uint24  indexed fee,           // fee tier in hundredths of a bip: 500=0.05%, 3000=0.3%, 10000=1%
  int24           tickSpacing,
  address         pool
)
```

- `token0` and `token1` are always sorted (token0 < token1 by address).
- Filter: only capture pools where `token0 == WETH || token1 == WETH || token0 == USDC || token1 == USDC`.
- Multiple fee tiers can exist for the same pair — each is a separate pool and a separate `launches` row.

**Column mapping:**

| `launches` column | Source |
|-------------------|--------|
| `chain` | `'base'` |
| `dex` | `'uniswap_v3'` |
| `pool_address` | `pool` |
| `token_address` | whichever of token0/token1 is NOT WETH/USDC |
| `paired_asset` | `'ETH'` or `'USDC'` |
| `block_number` | from transaction receipt |
| `block_time` | from block timestamp |
| `tx_hash` | transaction hash |
| `decimals` | ERC20 `decimals()` — wrap in try/catch, NULL on revert |
| `name`, `symbol` | ERC20 calls — wrapped independently, NULL on revert (guardrail f) |
| `total_supply` | ERC20 `totalSupply()` — wrapped, NULL on revert |
| `buy_tax_bps`, `sell_tax_bps` | NULL — see BACKLOG |
| `raw_event` | `{ blockNumber, transactionHash, log, fee, tickSpacing }` |

## Swap detection — Swap

**Canonical signature:** `Swap(address,address,int256,int256,uint160,uint128,int24)`  
**topic0:** `0xc42079f94a6350d7e6235f29174924f928cc2ac818eb64fed8004e115fbcca67`

**Full ABI:**
```
Swap(
  address indexed sender,
  address indexed recipient,
  int256          amount0,        // signed: negative = sent out of pool = user received
  int256          amount1,        // signed: negative = sent out of pool = user received
  uint160         sqrtPriceX96,   // sqrt(token1/token0) × 2^96, after swap
  uint128         liquidity,      // active liquidity after swap
  int24           tick            // current tick after swap
)
```

**Side determination (signed amounts):**
- `amount0 > 0`: token0 flowed INTO pool → token0 is input (user sold token0).
- `amount0 < 0`: token0 flowed OUT of pool → token0 is output (user bought token0).
- If tracked token is token0 and `amount0 < 0`: side = `'buy'`, token_amount = abs(amount0), paired_amount = abs(amount1).
- If tracked token is token0 and `amount0 > 0`: side = `'sell'`, token_amount = abs(amount0), paired_amount = abs(amount1).

**Price from sqrtPriceX96:**
`price_token1_per_token0 = (sqrtPriceX96 / 2^96)^2 × (10^decimals0 / 10^decimals1)`

Used to compute `price_usd` more accurately than swap amounts alone (avoids price impact on large trades).

**Column mapping:**

| `swaps` column | Source |
|----------------|--------|
| `chain` | `'base'` |
| `dex` | `'uniswap_v3'` |
| `pool_address` | log address (the pool contract) |
| `token_address` | from pool tracker |
| `block_number` | from log |
| `block_time` | from block timestamp |
| `tx_hash` | from log |
| `event_index` | `logIndex` |
| `trader_address` | `recipient` |
| `side` | derived from signed amounts |
| `token_amount` | `abs(amount0 or amount1)` for tracked token |
| `paired_amount` | `abs(amount1 or amount0)` for paired asset |
| `price_usd` | from sqrtPriceX96 × ETH/USD or USDC |
| `volume_usd` | `pairedAmountUsd` |
| `pool_token_reserve_after` | NULL |
| `pool_paired_reserve_after` | NULL |
| `raw_event` | full log including sqrtPriceX96 |

## Pool tracking

Same token-address pattern as Aerodrome v1 and Solana collectors.

## Open questions

- Multiple fee tiers: `launches` may have multiple rows for the same token (different fee tiers). Is this desired? Consider filtering to the most-liquid pool per token pair for ML features.
- Tick-based price: sqrtPriceX96 gives exact post-swap price; prefer this over amount-derived price.
