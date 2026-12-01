# Stock Transformer architecture

## Runtime and ownership

```mermaid
flowchart TD
    UI["React dashboard"] --> API["FastAPI routes"]
    API --> Results["Saved-results reader"]
    API --> Company["Company profile"]
    API --> Inference["Inference service"]
    Results --> JSON["Evaluation JSON"]
    Company --> Yahoo["Yahoo Finance"]
    Inference --> Yahoo
    Inference --> Checkpoints["Local checkpoints"]
    Inference --> Features["Shared feature code"]
```

```mermaid
flowchart TD
    Raw["Adjusted closes or frozen snapshot"] --> Features["Causal features and dated windows"]
    Features --> Split["Chronological split"]
    Split --> Fit["Fit training scalers and Transformer"]
    Fit --> Score["Score dated predictions and baselines"]
    Score --> Published["Original training command writes serving artifacts"]
    Score --> Research["Research commands write experiment outputs"]
    Research --> Runs["MLflow artifacts or benchmark JSON"]
```

```mermaid
sequenceDiagram
    participant UI as Dashboard
    participant API as FastAPI
    participant ML as Inference
    participant Y as Yahoo Finance
    UI->>API: GET /api/predict/{ticker}
    API->>ML: Request forecast
    ML->>ML: Read or reuse ticker checkpoint
    ML->>Y: Fetch observed prices
    Y-->>ML: Historical closes
    ML->>ML: Build and scale latest window
    ML->>ML: Point and dropout passes under ticker lock
    ML-->>API: Forecast and as-of date
    API-->>UI: Existing JSON contract
```

## Review

| Boundary | Responsibility | Trade-off |
| --- | --- | --- |
| API | Handle HTTP paths, status mapping, CORS and operational logging. Delegate results, company data and forecasts to plain Python functions. | Thin routes reduce coupling to FastAPI. Introducing generic repositories or service interfaces would add indirection for the current single storage format. |
| ML pipeline | Share features and model code between offline fitting and inference. Use separate research entry points for tracking, tuning and walk-forward evaluation. | Training and serving release independently at the artifact boundary. Configuration embedded in checkpoints and artifact validation must stay aligned. |
| Deployment | Serve a static Vite build and a single Python backend. | Two independently deployable components fit the workloads. A model-serving microservice would introduce interservice failures and operating cost for two tickers. |
| Testing | Verify artifact behavior independently of HTTP and numerical packages. Use existing ML tests for forecasting logic. | Contract tests against a running FastAPI service and load tests still require the full runtime. |

## ADR 001 · Keep a modular backend

**Decision.** Treat routes as transport adapters and use functions for domain operations. Extract result loading and validation into an HTTP-independent module. Keep company ingestion and inference in their own modules.

**Alternatives.** Retaining file handling in routes couples validation to HTTP. A repository interface and dependency-injection container would help if several interchangeable backends existed. Plain functions fit the current use case.

**Concepts.** Single responsibility, dependency direction and testability. Transport depends on artifact reading. Artifact reading can be tested without FastAPI or model libraries.

## ADR 002 · Use process-local caches with explicit boundaries

**Decision.** Cache the decoded results text using a bounded file-identity key. Parse per call for caller isolation. Cache loaded checkpoints per worker and serialize model-mode changes per ticker. Release the ticker lock before upstream market data fetches and restore evaluation mode after Monte Carlo sampling.

**Alternatives.** Reading results from disk on every request is simpler but repeats decoding. Sharing mutable parsed objects saves parsing at the cost of isolation. A distributed cache adds invalidation and operations. Parallel inference using independent model copies could improve same-ticker throughput at higher memory cost.

**Consequences.** The current lock serializes same-ticker forward passes inside a worker. Separate tickers can proceed independently. Worker count multiplies checkpoint memory. Restart serving workers after updating weights. Live quotes and forecasts keep their current fetch behavior and do not acquire cache staleness. For heavier traffic, measure upstream and model time before introducing TTL caching, throttling or batching.

## ADR 003 · Centralize deployment configuration

**Decision.** Training, result lookup and inference share STOCK_ARTIFACT_ROOT. The default is backend/ with the existing models/ and precomputed/ layout. Set the variable before process startup. Use STOCK_CORS_ORIGINS as a comma-separated origin list, defaulting to the existing wildcard. Set VITE_API_URL when building against a nonlocal API.

**Alternatives.** Repeating settings in individual modules invites drift. A settings framework is unnecessary for two optional runtime variables. The supported ticker map and research date boundaries are versioned code so deployments do not silently change evaluation definitions.

**Consequences.** All five routes retain their paths and successful response contracts. Known missing or rejected results retain their status responses. Malformed or inaccessible data returns 503, and unexpected provider errors use a stable client message with server-side exception logging. Wildcard CORS remains a deployment choice and does not control request volume.

## ADR 004 · Publish file artifacts and isolate research dependencies

**Decision.** Keep checkpoints and evaluation JSON as the deployment interface. Readers accept UTF-8 and legacy Windows-1252. Writers use UTF-8 for new reports. The backend uses requirements.txt. Optional research tools live in requirements-research.txt, with reproduction instructions in EXPERIMENTS.md. Frontend dependencies remain managed by npm and its lockfile.

**Alternatives.** A model registry or database could support many simultaneously served versions and deployment rollbacks. Git-tracked artifacts and offline experiment records cover today's use case with fewer operational dependencies.

**Consequences.** Produce artifacts in a staging directory, verify the pair and deploy it together. A directory swap or release deployment is preferable to training over a running server's files. Separate writer operations do not guarantee atomic publication of the checkpoint/report pair. Checkpoints must come from trusted project builds because the existing loader supports serialized classifier objects. The installed dependency set and cross-platform backend build require independent verification.

## Verification

The artifact reader tests cover replacement invalidation, caller isolation, legacy encoding, malformed files and missing or unsupported tickers. Existing endpoint consumers still use the original URL and payload fields. Full serving and concurrent inference integration depend on installing the pinned numerical and API packages.
