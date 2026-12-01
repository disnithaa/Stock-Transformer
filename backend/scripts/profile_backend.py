"""Run from backend with python -m scripts.profile_backend."""
import json
from statistics import median
from time import perf_counter
import tracemalloc


def profile(fn, count):
    times = []
    for _ in range(count):
        start = perf_counter()
        fn()
        times.append((perf_counter() - start) * 1000)
    ordered = sorted(times)
    return {"median_ms": median(times), "p95_ms": ordered[int(.95 * (count - 1))]}


def main():
    from app.results import load_results

    timings = profile(lambda: load_results("INFY"), 100)
    tracemalloc.start()
    load_results("INFY")
    _, peak = tracemalloc.get_traced_memory()
    tracemalloc.stop()
    print(json.dumps({"artifact_reader": timings, "artifact_parse_peak_python_bytes": peak}))
    try:
        import numpy as np
        import pandas as pd
        from unittest.mock import patch
        from fastapi.testclient import TestClient
        from app.main import app
        from app.inference import predict_next_day
    except ModuleNotFoundError as error:
        print(f"HTTP/inference profiling blocked by missing package: {error.name}")
        return

    with TestClient(app) as client:
        def results():
            assert client.get("/api/results/INFY").status_code == 200
        print(json.dumps({"in_process_http_results": profile(results, 50)}))

    dates = pd.bdate_range("2023-01-01", periods=120)
    index = np.arange(len(dates))
    frame = pd.DataFrame({"Date": dates, "Close": 100 + index / 10 + np.sin(index)})
    with patch("app.inference.load_stock_data", return_value=frame):
        cold = profile(lambda: predict_next_day("INFY"), 1)
        warm = profile(lambda: predict_next_day("INFY"), 10)
    print(json.dumps({"fixture_inference_cold": cold, "fixture_inference_warm": warm}))


if __name__ == "__main__":
    main()
