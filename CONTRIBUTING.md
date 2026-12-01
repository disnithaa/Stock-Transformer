# Contributing to Stock Transformer

1. Describe the change and its impact on the API, research claims and existing forecasts.
2. Use a focused branch. Preserve the published artifacts unless updating them is explicitly part of the change.
3. Run backend tests from `backend/` with `python -m unittest discover -s tests -v`. Install `httpx` for FastAPI integration tests. Run frontend lint, build and the browser suite using the commands in the quality guide.
4. Add a fixture or regression case for changed behavior. Use recorded data or deterministic synthetic fixtures in automated tests. Keep provider access out of CI test prerequisites.
5. For an ML change, record training and evaluation cutoffs, data checksum, hyperparameters, software environment, matched baselines, and dated predictions. Report adverse and null results alongside positive results.
6. Update documentation for changed public contracts, model assumptions, configuration and deployment. Keep generated run stores, local notebooks, credentials and temporary logs out of the change.

In the review description, include exact commands and results, limits on what was tested, and any expected differences from the published baseline. [Quality and test commands](docs/QUALITY.md) · [Experiment replay](backend/EXPERIMENTS.md) · [Licensing status](LICENSING.md)
