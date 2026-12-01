# HTTP API

The default base URL is `http://localhost:8000`. Use `/docs` for interactive FastAPI documentation and `/openapi.json` for the schema. Ticker codes `INFY` and `HUL` are case-insensitive. The service returns JSON.

| GET route | Success | Failure |
| --- | --- | --- |
| `/api/health` | `{"status":"ok"}` for process liveness | Provider and model readiness are outside this check |
| `/api/tickers` | `{"tickers":["INFY","HUL"]}` | — |
| `/api/company/{ticker}` | Profile, `quote`, `valuation`, `annual_financials`, `history_dates`, `history_close`, source and fetch time | 404 unsupported ticker, 503 provider failure |
| `/api/results/{ticker}` | Saved dated holdout forecasts, metrics, split metadata, comparison models and diagnostics | 404 missing or unsupported ticker, 503 unreadable or rejected artifacts |
| `/api/predict/{ticker}` | Next-session point forecast and dropout percentiles | 404 unsupported ticker, 503 missing or rejected checkpoint, 500 other inference failures |

```sh
curl http://localhost:8000/api/health
curl http://localhost:8000/api/results/INFY
curl http://localhost:8000/api/predict/HUL
```

- **Results.** Index `test_dates`, `prior_close`, `actual_close`, `pred_close`, `actual_return`, and `predicted_return` together. Price values are INR, returns are decimal log returns, and `metrics.DA` is a percentage from 0 to 100. Date strings are ISO calendar dates. See `evaluation_metadata` for dates and forecast policy.
- **Prediction.** `as_of_date` identifies the observed input close. `predicted_return_pct` is 100 times the log return. For a simple percentage change use `100 × expm1(predicted_return_pct / 100)`. `ci80_low` and `ci80_high` are INR percentiles from dropout draws. Their legacy field names are preserved for compatibility.
- **Company.** Use `quote.as_of_date` for market freshness and each statement item's `period` for fiscal date. Missing provider values may be null. Company history and forecast history use different price adjustment conventions.
- **Errors.** Handle the HTTP status before reading the payload. Expected HTTP failures carry a string `detail`. Retry transient provider failures separately from saved-result requests. Forecast requests fetch observed prices and run inference, so allow more time than for saved evaluations.
