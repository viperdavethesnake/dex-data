# Collectors — Base

Chain ID: **8453**

## RPC Provider

**Alchemy** (locked — see DECISIONS.md).
- WebSocket: `wss://base-mainnet.g.alchemy.com/v2/<ALCHEMY_BASE_API_KEY>`
- HTTP: `https://base-mainnet.g.alchemy.com/v2/<ALCHEMY_BASE_API_KEY>`

## Key Token Addresses

| Token | Address | Notes |
|-------|---------|-------|
| WETH | `0x4200000000000000000000000000000000000006` | OVM precompile |
| USDC | `0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913` | Native USDC (Circle) — preferred |
| USDbC | `0xd9aAEc86B65D86f6A7B5B1b0c42FFA531710b6CA` | Bridged USDC — deprecated, awareness only |

## Factory Contracts (all verified on basescan.org, 2026-04-25)

| DEX | Contract name | Address | Deployer | Phase 7 status |
|-----|---------------|---------|----------|----------------|
| Aerodrome v1 | PoolFactory | `0x420DD381b31aEf6683db6B902084cB0FFECe40Da` | `0xe83f922c…` Aerodrome: Deployer | **Live** |
| Aerodrome Slipstream | CLFactory | `0x5e7BB104d84c7CB9B682AaC2F3d509f5F406809A` | `0x51ca29d9…` Aerodrome deployer | Deferred |
| Uniswap V3 | UniswapV3Factory | `0x33128a8fC17869897dcE68Ed026d694621f6FDfD` | `0x7AC7499f…` Uniswap deployer | **Live** |
| Uniswap V4 | PoolManager | `0x498581ff718922c3f8e6a244956af099b2652b2b` | `0x2179a608…` Uniswap deployer | Deferred |

## Event Topic0 Hashes

Computed via keccak256 (`@noble/hashes`). Uniswap V3 values cross-checked against canonical published values.

| DEX | Event | Canonical signature | topic0 |
|-----|-------|--------------------|----|
| Aerodrome v1 | PoolCreated | `PoolCreated(address,address,bool,address,uint256)` | `0x2128d88d14c80cb081c1252a5acff7a264671bf199ce226b53788fb26065005e` |
| Aerodrome v1 | Swap | `Swap(address,address,uint256,uint256,uint256,uint256)` | `0xb3e2773606abfd36b5bd91394b3a54d1398336c65005baf7bf7a05efeffaf75b` |
| Uniswap V3 | PoolCreated | `PoolCreated(address,address,uint24,int24,address)` | `0x783cca1c0412dd0d695e784568c96da2e9c22ff989357a2e8b1d9b2b4e6b7118` |
| Uniswap V3 | Swap | `Swap(address,address,int256,int256,uint160,uint128,int24)` | `0xc42079f94a6350d7e6235f29174924f928cc2ac818eb64fed8004e115fbcca67` |

## DEXes in Scope

## Event Types Per DEX

### Aerodrome
- **Pool creation** → maps to `launches`
  - Event: `PoolCreated(address token0, address token1, bool stable, address pool, uint)`
  - Factory emits on new pool deployment
- **Swap** → maps to `swaps`
  - Event: `Swap(address indexed sender, address indexed to, uint256 amount0In,
    uint256 amount1In, uint256 amount0Out, uint256 amount1Out)` (Uni V2-style)
- **LP add/remove** → maps to `wallet_actions`
  - Events: `Mint` and `Burn` on pool contracts

### Uniswap V3
- **Pool creation** → maps to `launches`
  - Event: `PoolCreated(address token0, address token1, uint24 fee,
    int24 tickSpacing, address pool)` on Factory
- **Swap** → maps to `swaps`
  - Event: `Swap(address sender, address recipient, int256 amount0, int256 amount1,
    uint160 sqrtPriceX96, uint128 liquidity, int24 tick)` on pool
  - Note: amounts are signed (negative = token out)
- **LP add/remove** → maps to `wallet_actions`
  - Events: `Mint` and `Burn` on pool contracts

### Uniswap V4
- **Pool initialization** → maps to `launches`
  - Event: `Initialize(PoolId id, Currency currency0, Currency currency1,
    uint24 fee, int24 tickSpacing, IHooks hooks, uint160 sqrtPriceX96, int24 tick)`
  - All events fire on the singleton PoolManager contract
- **Swap** → maps to `swaps`
  - Event: `Swap(PoolId indexed id, address sender, int128 amount0, int128 amount1,
    uint160 sqrtPriceX96, uint128 liquidity, int24 tick, uint24 fee)`
- **Hooks** — V4 hooks can fire arbitrary logic. Decided: ignore hook events
  for now unless they emit data relevant to the base swap record.

## RPC / Data Source Strategy

Primary candidates (not yet chosen):

| Provider    | Streaming method         | Notes                                         |
|-------------|--------------------------|-----------------------------------------------|
| Alchemy     | Webhooks + eth_subscribe | Strong Base support, parsed event indexing    |
| QuickNode   | Streams (Firehose)       | Multi-chain, good for event log streaming     |
| Self-hosted | eth_getLogs polling      | Simple but polling introduces latency         |
| Goldsky     | Subgraph / Mirror        | Declarative indexing, good for historical     |

**Decision deferred.** Alchemy or QuickNode are front-runners for EVM;
Goldsky is worth evaluating for historical backfill.

## Row Mapping Summary

| Source event           | Target table     | Notes                                         |
|------------------------|------------------|-----------------------------------------------|
| PoolCreated / Init     | `launches`       | One row per pool address                      |
| Swap log               | `swaps`          | direction derived from sign of amount0/amount1|
| Mint / Burn LP         | `wallet_actions` | LP provider actions                           |
| ERC-20 Transfer        | `wallet_actions` | Optional — wallet tracking only               |

## Base-Specific Notes

- Base uses ETH as the native gas token; WETH as the wrapped version
- Most pairs are token/WETH or token/USDC
- Aerodrome has both volatile and stable pool types (different AMM curve)
- Uniswap V4 is singleton-contract architecture — all pool events come from
  one address, differentiated by `PoolId`

## Open Questions

- **Q1.** Alchemy vs QuickNode vs self-hosted for Base? Rate limit and cost
  evaluation needed.
- **Q2.** How far back should historical backfill go? Base launched June 2023;
  Aerodrome launched August 2023.
- **Q3.** Uniswap V4 hooks: some pools will have non-standard behavior baked in.
  Do we flag hooked pools or filter them out of the training set?
- **Q4.** Aerodrome stable pools use a different swap curve (Solidly-style).
  Does that require a different price derivation formula? Store raw amounts
  and compute price in enrichment?
- **Q5.** ERC-20 Transfer events: useful for wallet tracking but extremely
  high volume. Include from day one or defer?
- **Q6.** Reorg handling on Base: Base has ~2s block times and occasional
  reorgs. How many confirmations before writing a swap row?
- **Q7.** Uniswap V4 `PoolId` is a `bytes32` hash. How do we map it back to
  human-readable token pair info efficiently?
