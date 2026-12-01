# Model, dataset and evidence

## Dataset and target

`backend/app/data.py` maps INFY to `INFY.NS` and HUL to `HINDUNILVR.NS`. The forecasting path downloads adjusted daily closes from Yahoo Finance, strips timezone information, removes missing closes, sorts dates and deduplicates observations. The saved source spans 3 January 2000 through 30 June 2026. Company profile history uses unadjusted closes. Synthetic data is explicitly opt-in for development.

For target session *t*, the input ends at session *t−1*. The target is `log(close[t] / close[t−1])`. Reconstruct predicted close as `close[t−1] × exp(predicted_return)`. Binary direction uses a strictly positive return as up.

| Feature group | Columns | Definition |
| --- | --- | --- |
| Returns | `LogReturn`, `lag1_ret`, `lag2_ret` | Close-to-close log return and its first two observed-session lags |
| Rolling statistics | `vol20`, `mean_ret20` | Trailing 20-return standard deviation and mean |
| Momentum | `rsi14`, `rel_ma50` | 14-session RSI and relative distance from the trailing 50-close mean |
| Seasonality | `dow_sin`, `dow_cos` | Sine and cosine encoding of weekday with a five-day period |

The current RSI implementation substitutes 50 for an undefined denominator, including zero-loss windows. The pipeline assumes observed rows correspond to available sessions. Provider revisions or missing sessions require provenance and calendar checks before interpreting experimental results.

## Model architecture

```mermaid
flowchart TD
  input["20 sessions × 9 features"] --> embed["Linear 64-wide projection and sinusoidal position"]
  embed --> encoder["Two encoder layers, 4 heads, FFN 128"]
  encoder --> pool["Temporal mean pooling"]
  pool --> head["32-unit ReLU head and scalar log return"]
  head --> direction["Validation-selected direction policy"]
  direction --> close["Exponentiate return and apply prior close"]
```

PyTorch uses dropout 0.1. The published run uses AdamW, learning rate 0.0003, weight decay 0.001, cosine scheduling, batch size 32 and a 40-epoch budget. The chronological fit/validation split uses the first 80% of pre-2025 windows for scalers and Transformer fitting. Minimum validation loss determines the saved epoch. Direction selection compares the raw sign, training majority and a validation-selected classifier. The selected rule can replace the raw direction while retaining absolute Transformer magnitude.

## Published experiment results

The tracked checkpoints and output arrays reproduce the following holdout figures. Each ticker contributes 369 sessions.

| Quantity | INFY | HUL |
| --- | ---: | ---: |
| Forecast close RMSE | ₹24.9831 | ₹28.7475 |
| Persistence close RMSE | ₹24.8175 | ₹28.7455 |
| Forecast close R² | 0.981197 | 0.952565 |
| Persistence close R² | 0.981446 | 0.952571 |
| Selected rule | Always up | Always down |
| Direction hits | 172 | 194 |
| Raw Transformer sign accuracy | 46.61% | 47.43% |
| Fixed logistic direction comparator | 51.22% | 52.30% |
| Dropout percentile range coverage | 11/369 | 12/369 |

Earlier analysis used paired circular block resampling on saved rounded price arrays. At a 10-session block length, forecast minus persistence MAE had an exploratory 95% interval of ₹[0.0333, 0.2919] for INFY and ₹[−0.0902, 0.0529] for HUL. Those intervals describe an exposed historical period and have no multiplicity correction.

## Limits and comparison protocol

- Price-level R² can be high when next-session returns remain hard to forecast. Use persistence-relative price error and balanced directional accuracy alongside it.
- Dropout percentiles quantify model-draw variation. Empirical coverage near 3% makes them unsuitable as calibrated prediction intervals.
- The two-stock, single-holdout design provides limited evidence across issuers and regimes. The delayed close-only trading summary omits execution detail needed for a production backtest.
- Research candidates use pre-2025 development folds. The existing published holdout is exposed. The prospective protocol reserves 30 November 2026 to 30 June 2027 and requires a complete frozen snapshot after that period. No prospective result has yet been produced.
- Preserve checkpoint hashes and dated output arrays during reproduction. Live Yahoo data can change over time. Log the input checksum, dependency environment, seed, fold policy and staged artifacts. [Experiment replay](../backend/EXPERIMENTS.md)
