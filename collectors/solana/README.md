# Collectors — Solana

## DEXes in Scope

| DEX       | Subdirectory  | Program ID (mainnet)                             |
|-----------|---------------|--------------------------------------------------|
| pump.fun  | `pumpfun/`    | `6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P`   |
| Raydium   | `raydium/`    | AMM: `675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8` |
| Orca      | `orca/`       | Whirlpool: `whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc` |
| Meteora   | `meteora/`    | DLMM: `LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo` |

## Event Types Per DEX

### pump.fun
- **Token creation** → maps to `launches`
  - Event: `Create` instruction on the pump.fun program
  - Key fields: mint address, creator, name, symbol, uri, bonding curve address
- **Swap (buy/sell on bonding curve)** → maps to `swaps`
  - Events: `Buy` and `Sell` instructions
  - Key fields: mint, user, sol_amount, token_amount, virtual reserves
- **Migration to Raydium** → status update on `launches`
  - Event: when bonding curve completes and token migrates to Raydium AMM

### Raydium
- **Pool creation** → maps to `launches` (for tokens not already in launches)
  - Applies to AMM V4 and CLMM pools
- **Swap** → maps to `swaps`
  - AMM V4: `SwapBaseIn` / `SwapBaseOut` instructions
  - CLMM: `Swap` instruction

### Orca (Whirlpool)
- **Pool initialization** → maps to `launches`
  - `InitializePool` instruction
- **Swap** → maps to `swaps`
  - `Swap` and `TwoHopSwap` instructions on Whirlpool program

### Meteora (DLMM)
- **LB pair creation** → maps to `launches`
  - `InitializeLbPair` instruction
- **Swap** → maps to `swaps`
  - `Swap` instruction on DLMM program

## RPC / Data Source Strategy

Primary candidates (not yet chosen):

| Provider    | Streaming method             | Notes                                        |
|-------------|------------------------------|----------------------------------------------|
| Helius      | gRPC (Geyser) + webhooks     | Richest Solana-native API, parsed logs       |
| QuickNode   | Streams (Geyser-based)       | Multi-chain, good SLA                        |
| Self-hosted | Geyser plugin on RPC node    | Lowest latency, highest operational cost     |
| Shyft       | Transaction webhooks         | Lighter option, less control                 |

**Decision deferred.** Helius is the front-runner for Solana given native
program parsing, but cost and rate limits need evaluation.

## Row Mapping Summary

| Source event         | Target table     | Notes                                       |
|----------------------|------------------|---------------------------------------------|
| Token creation       | `launches`       | One row per mint address                    |
| Bonding curve swap   | `swaps`          | direction = buy or sell                     |
| AMM/CLMM swap        | `swaps`          | direction derived from token in/out         |
| Pool migration       | `launches`       | Update or second row? (open Q)              |
| LP add/remove        | `wallet_actions` | Separate from swap events                   |

## Open Questions

- **Q1.** Helius vs QuickNode vs self-hosted Geyser? (Cost, latency, reliability tradeoffs.)
- **Q2.** pump.fun bonding curve phase: model as a separate DEX row in `launches`
  or a status column that transitions (bonding_curve → raydium)?
- **Q3.** Raydium has both AMM V4 and CLMM pools. Do they get the same collector
  or separate submodules?
- **Q4.** Orca `TwoHopSwap` crosses two pools. Does it produce one `swaps` row
  or two? What token_address is recorded?
- **Q5.** How do we handle reorgs / slot rollbacks on Solana? Idempotency
  strategy for the ingest layer?
- **Q6.** Solana transaction finality: confirmed vs finalized. Which commitment
  level do we use for ingest?
- **Q7.** Rate limits: how many concurrent WebSocket subscriptions or gRPC
  streams are needed to cover all four DEX programs simultaneously?
