# ML — Training Pipeline

## Status

**Placeholder only.** No model has been chosen, no framework has been picked,
and no training runs will happen until:
1. Data collection is stable (collectors running, swaps flowing)
2. A prediction target is defined (`ml/labels/README.md`)
3. Feature engineering is designed (`ml/features/README.md`)

## What Will Live Here

Once the above prerequisites are met, this directory will contain:

- **Dataset builder** — joins feature tables with label tables, applies
  train/val/test splits (time-based, not random — avoids temporal leakage)
- **Training scripts** — model training runs, one per candidate model type
- **Evaluation scripts** — metric computation, confusion matrices, calibration
  curves, baseline comparisons
- **Model artifacts** — serialized model files (not checked into git;
  stored in a model registry or artifact store TBD)
- **Experiment tracking config** — integration with an experiment tracker
  (MLflow, W&B, Neptune — not yet chosen)

## Candidate Model Families

Not chosen. Listed for future reference only:

| Family                   | Notes                                                 |
|--------------------------|-------------------------------------------------------|
| Gradient boosting        | XGBoost, LightGBM — strong on tabular; interpretable |
| Logistic regression      | Useful baseline; interpretable                        |
| Neural network (MLP)     | Tabular NN if feature count is high                  |
| LSTM / transformer       | If modeling swap sequences as time series             |
| Ensemble                 | Stacking multiple model families                      |

## Train/Val/Test Split Strategy (draft)

- **Time-based splits only** — no random shuffling across time
- Training: earliest N months of data
- Validation: next M weeks (hyperparameter tuning)
- Test: most recent K weeks (held out until final evaluation)
- Rationale: random splits leak future information in a time-series problem

## Open Questions

- **Q1.** Framework: scikit-learn, PyTorch, XGBoost standalone, JAX?
  (Blocked on language choice and target definition.)
- **Q2.** Experiment tracking: MLflow (self-hosted), W&B, or none for v1?
- **Q3.** Compute: local GPU, cloud spot instances, or CPU-only to start?
- **Q4.** Model registry: where do trained model artifacts live?
- **Q5.** Retraining cadence: once a week? Triggered by data drift?
- **Q6.** Inference serving: batch scoring only (write predictions to DB)
  or real-time API? (Likely batch-only for v1, but should not be
  architecturally foreclosed.)
- **Q7.** How do we measure model decay over time as on-chain behavior evolves?
