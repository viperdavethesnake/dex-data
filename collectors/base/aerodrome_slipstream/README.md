# Aerodrome Slipstream — Base Collector

**Status: Addresses captured. Parser implementation deferred per Phase 7 phasing.**

Concentrated liquidity fork of Uniswap V3, with Aerodrome voting/emissions integration.
Ship after Aerodrome v1 + Uniswap V3 are validated with live data.

## Contracts

| Role | Address | Basescan |
|------|---------|---------|
| CLFactory | `0x5e7BB104d84c7CB9B682AaC2F3d509f5F406809A` | Verified, deployer: `0x51ca29d9…` (Aerodrome deployer) |

Source: https://github.com/aerodrome-finance/contracts

## Events (not yet implemented)

Slipstream is a Uniswap V3 fork — event signatures are expected to match V3 exactly:
- `PoolCreated` — same signature and topic0 as Uniswap V3
- `Swap` — same signature and topic0 as Uniswap V3

**Verify before implementing:** confirm that CLFactory PoolCreated and pool Swap events
match Uniswap V3 ABIs exactly before reusing the V3 parsers. A single `eth_getLogs`
call on a known Slipstream pool can confirm.

## Implementation notes (when this ships)

- The parser and subscription code will be nearly identical to `uniswap_v3/`.
- Main difference: factory address and possibly a `tickSpacing` that allows negative values (Slipstream supports wider ranges than V3).
- Aerodrome emissions (gauge votes) are separate contracts — not in scope for swap collection.
