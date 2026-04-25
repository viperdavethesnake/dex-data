# Uniswap V4 — Base Collector

**Status: Addresses captured. Parser implementation deferred per Phase 7 phasing.**

Singleton architecture: all pools are managed by one PoolManager contract. Pool identity
is a `bytes32 PoolId` (keccak256 hash of the PoolKey struct). Ship after v1 + V3 validated.

## Contracts

| Role | Address | Basescan |
|------|---------|---------|
| PoolManager | `0x498581ff718922c3f8e6a244956af099b2652b2b` | Verified, deployer: `0x2179a608…` (Uniswap deployer) |

Source: https://docs.uniswap.org/contracts/v4/deployments

## Events (not yet implemented)

**Initialize (pool creation):**
```
Initialize(
  PoolId indexed id,          // bytes32
  Currency currency0,         // address (token0)
  Currency currency1,         // address (token1)
  uint24 fee,
  int24 tickSpacing,
  IHooks hooks,               // hook contract address — capture, do NOT interpret
  uint160 sqrtPriceX96,
  int24 tick
)
```

**Swap:**
```
Swap(
  PoolId indexed id,
  address indexed sender,
  int128 amount0,
  int128 amount1,
  uint160 sqrtPriceX96,
  uint128 liquidity,
  int24 tick,
  uint24 fee
)
```

## Hook address — BACKLOG

The `hooks` field in `Initialize` is a contract address that can implement arbitrary
pre/post-swap logic. Hooks can:
- Modify effective fees
- Gate access (whitelist/blacklist)
- Add oracle functionality
- Implement dynamic fee schedules

**Decision (locked):** Capture `hooks` address in `launches.raw_event`. Do NOT attempt
to interpret hook behavior in Phase 7. See BACKLOG.md for the hook interpretation item.

Pools with non-null hooks should be flagged in the ML feature set — their behavior
may differ from standard AMM dynamics.

## PoolId mapping

V4 uses `bytes32 PoolId` as pool identity. To map a PoolId to token pair info:
`PoolId = keccak256(abi.encode(token0, token1, fee, tickSpacing, hooks))`

The token pair is NOT directly readable from the Swap event — the pool tracker must
maintain a `poolId → { token0, token1, fee, tickSpacing, hooks }` map populated
from Initialize events.

## Implementation notes (when this ships)

- Subscribe to PoolManager address (one contract for all pools).
- Filter Initialize events for WETH/USDC-paired pools only.
- For Swap: check if poolId is in tracked set before decoding.
- Amounts are `int128` (not `int256` like V3) — decode accordingly.
