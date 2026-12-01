# Quality audit

## Executed verification

- Playwright passed three tests using the production build, real saved result fixtures and simulated upstream failures. Coverage included desktop and 390/320 px layouts, six primary destinations, keyboard skip navigation, calendar drill-down, rolling-window selection, results retry and prediction error display.
- Nine Python tests passed across alignment, saved-result storage, temporal isolation and published model artifact regressions. Both checkpoint SHA-256 hashes and both directional hit counts match the published baseline.
- Full Python discovery was attempted. Four test modules failed to import in the available runtime because FastAPI, SciPy, scikit-learn and PyTorch were absent. The new FastAPI integration tests and existing live-forward fixture tests still require that environment.
- Frontend lint, production build, and installed npm dependency-tree inspection passed. `pip check` reported no broken installed requirements in the minimal interpreter, which lacks the project stack. The npm advisory check could not reach the registry and pip-audit was unavailable. Vulnerability status remains unknown.

## Measured performance

Single comparison runs in headless Chromium at 1440 px with intercepted HTTP against the same saved artifacts. Chart rendering is included. Timings and heap are local observations with run-to-run noise.

| Overview to Project Work journey | Before | After |
| --- | ---: | ---: |
| Results requests across both pages | 3 | 2 |
| Overview ready | 400.5 ms | 413.4 ms |
| Project Work ready after navigation | 154.8 ms | 135.8 ms |
| Browser JS heap at Project Work | 10,342,992 bytes | 10,277,900 bytes |
| DOM nodes | 2,120 | 2,120 |
| Cumulative layout time | 142.5 ms | 147.7 ms |
| Cumulative script time | 198.1 ms | 200.7 ms |

The deterministic gain is one fewer result request. The client reuses pending requests and successful saved evaluations for 60 seconds. Failed promises are evicted, and live company and prediction requests retain their independent behavior. A live provider failure now leaves saved calendar analysis available. The main bundle remains about 637 kB minified and triggers the Vite chunk warning.

Warm artifact reads measured a median of 2.43 ms and p95 of 3.43 ms over 100 calls. The separately instrumented Python parse peaked at 286,628 bytes. This measures the artifact service without HTTP. Actual API latency, inference wall time, concurrent worker behavior, and provider latency were unmeasurable in this environment. The profiling script exercises HTTP in process and cold/warm checkpoint inference with a deterministic provider fixture when full dependencies are installed.

## Commands

From `backend/`:

```sh
python -m pip install -r requirements.txt httpx pip-audit
python -m unittest discover -s tests -v
python -m scripts.profile_backend
python -m pip check
python -m pip_audit -r requirements.txt
```

From `frontend/`:

```sh
npm ci
npm run lint
npm run build
npm install --no-save --package-lock=false playwright@1.62.1
npx playwright install chromium
node --test tests/dashboard.test.mjs
npm audit --audit-level=high
```

Set `ST_ENFORCE_REQUEST_BUDGET=1` to require two result requests in the profiled journey. Use `ST_TEST_DIST` to select a different production build. The CI workflow configures these checks on pushes and pull requests. Its hosted run has not been executed from this workspace.
