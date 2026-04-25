# Notebooks

## Purpose

Ad-hoc data exploration once data collection is running. Notebooks are for
human-in-the-loop analysis: understanding distributions, spotting anomalies,
validating that collected data looks right, and exploring candidate features
before formalizing them.

**No notebooks exist yet.** Collection must be running and data must be
flowing before there is anything to explore.

## Intended Use Cases

- **Data quality checks** — do swap rows look correct? Any obvious gaps?
- **Distribution analysis** — what does the launch volume per DEX look like?
  Are certain hours more active?
- **Feature exploration** — scatter plots of candidate features vs. outcomes
- **Label calibration** — how often does `hit_2x` occur? Is the data set
  balanced enough to train on?
- **Anomaly investigation** — spikes in ingest rate, unusual wallet behavior

## Conventions (not yet enforced)

- Notebooks are numbered: `01_data_quality.ipynb`, `02_launch_distributions.ipynb`
- Outputs should be cleared before committing (or notebooks excluded from git
  via `.gitignore` if they contain sensitive query results)
- Long-running queries should be extracted into reusable scripts in `scripts/`
  once they stabilize

## Open Questions

- **Q1.** Notebook runtime: local Jupyter, JupyterHub, VS Code notebooks?
- **Q2.** Should notebook outputs be committed to git (for sharing) or stripped
  (to avoid leaking data / bloating history)?
- **Q3.** As notebooks mature into reusable analyses, what's the promotion
  path into `ml/features/` or `scripts/`?
