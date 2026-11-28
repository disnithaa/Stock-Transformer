---
name: quantitative-ml
description: Use for Stock Transformer INFY and HUL forecasting research, Transformer design, feature timing and leakage audits, financial econometrics, walk-forward tuning, significance tests, explainability, backtests and reproducible experiment comparisons.
---

# Quantitative ML for Stock Transformer

1. Resolve the checkout with `git rev-parse --show-toplevel`. Record branch, HEAD and changed files. The enclosing Stock directory can contain identically named checkpoints with different predictions. Resolve all evidence relative to the selected checkout.
2. Establish the question, ticker, forecast origin, target date, return convention, metric and comparison model before analysis. Start with the read-only procedure in [Forecast and artifact audit](references/forecast.md).
3. For features, architectures, walk-forward optimisation or econometric inference, apply [Experiment design](references/experiments.md). For explanations, backtests or a results write-up, use [Interpreting forecasts](references/interpretation.md).
4. Trace any dashboard claim through the React component, API response, per-ticker JSON and producing function. Distinguish saved results, independently recomputed results and prospective designs. Record skipped checks and why. Training writes into the active models and precomputed directories. Run comparisons in an isolated experiment checkout with its own outputs.

