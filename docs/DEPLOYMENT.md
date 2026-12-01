# Installation and deployment

## Local installation

Create and activate a virtual environment in `backend/`. On Windows PowerShell use ` .\.venv\Scripts\Activate.ps1 `. On bash use `source .venv/bin/activate`.

```sh
python -m pip install -r requirements.txt
python -m uvicorn app.main:app --port 8000
```

In `frontend/` run `npm ci` and `npm run dev`. Set `VITE_API_URL` before build or dev startup if the backend differs from `http://localhost:8000`. The browser receives that URL as public configuration.

## Backend deployment

On Render, use `backend/` as the service root. The supplied `backend/render.yaml` records the build and start commands and Python version. If using a root-level Blueprint, declare the backend root in that Blueprint or configure the service manually. The start command is `uvicorn app.main:app --host 0.0.0.0 --port $PORT`.

| Setting | Default | Use |
| --- | --- | --- |
| `STOCK_ARTIFACT_ROOT` | Backend directory | Directory containing both `models/` and `precomputed/` |
| `STOCK_CORS_ORIGINS` | `*` | Comma-separated frontend origins, e.g. the HTTPS Vercel URL |

Deploy the checked-in checkpoint/report pair or stage and verify a new pair before promotion. Restart workers when checkpoints change because their models are cached in process. See the artifact and cache ADRs. [Architecture](../backend/ARCHITECTURE.md) · [Render FastAPI guide](https://render.com/docs/deploy-fastapi)

## Frontend deployment

Use `frontend/` as the Vercel project root, run `npm run build` and publish `dist/`. Set `VITE_API_URL` to the deployed HTTPS backend and rebuild when it changes. The checked-in `frontend/vercel.json` contains the SPA rewrite.

Smoke-test `/api/health`, both saved results, evaluation navigation and a company page. Verify live company and prediction behavior separately because they depend on Yahoo Finance access. Use only project-trusted serialized checkpoints and review dependency scan results before release.
