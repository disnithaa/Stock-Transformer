# Stock Transformer

Stock Transformer is a quantitative research workspace for two NSE equities, Infosys (INFY) and Hindustan Unilever (HUL). It forecasts the next session's adjusted close from a 20-session window, compares forecasts against simple baselines, and exposes the results in a React dashboard and FastAPI service.

## What the application provides

- **Companies** — Yahoo Finance profiles, quotes, historical prices, fundamentals and a dated holdout calendar.
- **Evaluation** — historical forecasts, price and direction benchmarks, and a live next-session estimate.
- **Model Lab** — training loss, returns, residuals, rolling accuracy, market regimes and local research artifact imports.
- **Research** — offline training, optional MLflow and Optuna, and a separate walk-forward benchmark.

## Published baseline

369 sessions per ticker, 1 January 2025 to 30 June 2026. Persistence uses the previous observed close.

| Metric | INFY | HUL |
| --- | ---: | ---: |
| Forecast / persistence close MAE | ₹17.6828 / ₹17.5206 | ₹21.4784 / ₹21.4952 |
| Forecast / persistence close R² | 0.981197 / 0.981446 | 0.952565 / 0.952571 |
| Direction accuracy | 46.61% | 52.57% |
| Balanced direction accuracy | 50.00% | 50.00% |

The deployed direction rules were constant throughout the holdout. The high price-level R² mostly reflects the previous-close anchor. The results support research comparisons for these two stocks and this period. [Model and evidence](docs/MODEL.md)

## Quick start

Use Node.js 24 and a Python 3.12 environment for the local commands below. The full dependency installation was unavailable in the latest sandbox and requires access to the configured package repositories.

```sh
cd backend
python -m venv .venv
# Activate the environment before installing packages.
python -m pip install -r requirements.txt
python -m uvicorn app.main:app --port 8000
```

From a second terminal at the repository root:

```sh
cd frontend
npm ci
npm run dev
```

The frontend targets `http://localhost:8000` by default. Open the URL Vite prints. The backend serves interactive API documentation at `http://localhost:8000/docs`. [Installation and deployment](docs/DEPLOYMENT.md)

## Documentation

| Topic | Guide |
| --- | --- |
| System context, runtime and training data flows, ADRs | [Architecture](backend/ARCHITECTURE.md) |
| Routes, fields, units and failure semantics | [API](docs/API.md) |
| Data, features, model, baseline results and limitations | [Model and evidence](docs/MODEL.md) |
| MLflow, Optuna, walk-forward and experiment replay | [Experiments](backend/EXPERIMENTS.md) |
| Local setup, runtime configuration and deployment | [Deployment](docs/DEPLOYMENT.md) |
| Tests, performance measurements and audit gaps | [Quality audit](docs/QUALITY.md) |
| Change and review workflow | [Contributing](CONTRIBUTING.md) |
| Project and third-party licensing status | [Licensing](LICENSING.md) |

The [earlier model audit](MODEL_AUDIT.md) describes historical variants. Use the saved baseline and versioned experiment reports for current comparisons.
