# Forecast and artifact audit

Read backend/app/{data,features,model,train,direction,inference,evaluation}.py alongside the real-data notebook. The second tracked notebook contains a synthetic experiment. If README, MODEL_AUDIT.md or a notebook conflicts with a served result, identify the commit, checkpoint and JSON used by the API.

**At origin t.** Use the latest 20 complete feature rows through adjusted close t. Verify that the label is log(C[t+1]/C[t]), target date is the next observed session and price anchor is C[t]. Rebuild features twice, once on a prefix ending at t and once with later rows appended. Compare the last 20 aligned rows element by element. Check gaps after dropping missing observations, especially whether the label timestamp still matches the saved date. Changing future closes must leave the prefix features unchanged.

Check all nine columns in order: current log return, lags 1 and 2, trailing 20-session standard deviation and mean, RSI-14, relative MA-50, weekday sine and cosine. Preserve warm-up history across fold boundaries. Audit RSI's zero-loss replacement and missing-data handling on monotone paths. Fit feature ranges and return standardisation inside each training fold. Treat Yahoo's adjusted history as a dated download that can be revised. Company-page unadjusted prices and current fundamentals require separate point-in-time alignment before any feature experiment.

**Read the saved evidence.** From the checkout root run the following read-only Python. Legacy files here contain Windows-1252 punctuation. Direction uses strictly positive returns for up.

```python
import json
from pathlib import Path

for path in sorted(Path("backend/precomputed").glob("*.json")):
    raw = path.read_bytes()
    try:
        data = json.loads(raw.decode("utf-8"))
    except UnicodeDecodeError:
        data = json.loads(raw.decode("cp1252"))
    dates = data["test_dates"]
    actual, predicted = data["actual_return"], data["predicted_return"]
    assert len(actual) == len(predicted) == len(dates)
    assert dates == sorted(set(dates))
    hits = sum((a > 0) == (p > 0) for a, p in zip(actual, predicted))
    print(path.stem, dates[0], dates[-1], len(dates),
          data["direction_model_name"], sum(p > 0 for p in predicted),
          round(100 * hits / len(dates), 2))
```

At 45272aa the 369 target dates span 2025-01-01 through 2026-06-30. INFY predicts 369 ups, HUL zero. The selected training-majority rule gives 46.61% and 52.57% accuracy respectively, both 50% balanced. Use this as a versioned comparison. Read metrics and evaluation.regression_models for previous-close and raw Transformer errors. Price arrays are rounded, so allow for rounding when recomputing errors. Run backend unittest discovery separately and record the actual outcome.

