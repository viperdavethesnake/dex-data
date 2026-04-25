# ML — Label Generation

## Purpose

Label generators read from `launch_outcomes` and produce binary or continuous
target columns for supervised learning. **No prediction target has been chosen.**
This README lists candidates only — final targets depend on EDA and business
goals that are not yet defined.

## Candidate Targets

### Binary classification targets

| Label                  | Definition                                              | Horizon  |
|------------------------|---------------------------------------------------------|----------|
| `hit_2x`               | Peak price ≥ 2× initial price within window            | 5min, 1h |
| `hit_5x`               | Peak price ≥ 5× initial price within window            | 5min, 1h |
| `hit_10x`              | Peak price ≥ 10× initial price within window           | 1h       |
| `ended_above_launch`   | Price at T+horizon > initial price                     | 5min, 1h |
| `rug_within_window`    | LP removal > 80% within the window                     | 5min, 1h |
| `survived`             | Token still has active swaps at T+horizon              | 1h       |
| `volume_above_median`  | Volume in window > median for cohort (same DEX, day)   | 5min, 1h |

### Regression targets

| Label                  | Definition                                              | Horizon  |
|------------------------|-------------------------------------------------------- |----------|
| `price_change_pct`     | (price_at_horizon / initial_price) - 1                 | 5min, 1h |
| `peak_multiplier`      | peak_price / initial_price                              | 5min, 1h |
| `log_volume_usd`       | log(total volume in window)                             | 5min, 1h |

### Ranking / ordinal targets (under consideration)

| Label                  | Definition                                              |
|------------------------|-------------------------------------------------------- |
| `percentile_rank`      | Where does this token rank vs. same-cohort launches?   |

## Label Generation Process

1. `launch_outcomes` is populated by a scheduled checkpoint job (not yet built)
2. A label generator reads from `launch_outcomes` and applies the chosen
   definition to produce a `labels` table (not yet designed)
3. Labels join with features on `(token_address, chain, horizon)` to produce
   training datasets

## Class Imbalance Notes

Meme token launches are highly skewed:
- Most tokens go to zero quickly (class imbalance for `hit_5x`, `hit_10x`)
- Rug pulls may be majority class on pump.fun (class imbalance for `rug`)
- Whichever target is chosen, sampling strategy (oversampling, class weights,
  stratified splits) will need careful design

## Open Questions

- **Q1.** Which target(s) are we actually training for? This is the most
  important open question in the entire project.
- **Q2.** Are we predicting at launch time (T0 features → T+horizon outcome)?
  Or mid-window (e.g., predict at T+1min what happens by T+5min)?
- **Q3.** Binary vs. regression: classification gives a probability score;
  regression gives a magnitude. Which is more useful for the intended use?
- **Q4.** Multi-target: train one model per target or a multi-output model?
- **Q5.** Cohort definition: should we train one model across all DEXes,
  or per-DEX models (pump.fun behavior differs significantly from Uniswap V3)?
- **Q6.** How do we define "initial price" for tokens where price discovery
  is nonlinear at launch (e.g., pump.fun bonding curve)?
- **Q7.** Survivorship bias in labels: tokens with zero swaps at T+horizon
  must not be silently excluded from the training set.

---

## Known Data Quality Issues

### CPMM (Raydium) swaps: trader_address is empty string

The Raydium CPMM `SwapEvent` does not emit the trader's wallet address. All
`swaps` rows where `dex = 'raydium'` on Solana will have `trader_address = ''`.

**Impact on labels:**
- `unique_buyer_count` in `launch_outcomes` will undercount for graduated
  pump.fun tokens (those trading on CPMM after bonding curve fills).
- Any feature derived from `swaps.trader_address` for CPMM rows will be
  missing — do not use trader identity features for CPMM swaps.
- Wallet-level features (deployer_hold_pct, deployer_prior_tokens) are
  unaffected because they come from `wallet_actions`, not raw swaps.

**Resolution:** Helius Geyser gRPC delivers account keys alongside log data,
which would allow trader address extraction without a per-swap `getTransaction`
call. See BACKLOG.md for the architectural note.

Until resolved: treat CPMM `unique_buyer_count` as a lower bound, not a true
count. Flag this field during feature engineering.
