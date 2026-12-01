"""Read and validate saved evaluation artifacts independently of HTTP."""
import json
from functools import lru_cache

from .settings import PRECOMPUTED_DIR, REAL_DATA_SOURCE, TEST_END, TEST_START, TICKERS, TRAIN_END, TRAIN_START

RESULT_MODEL = "Stock Transformer next-session log-return regression"


class ResultsUnavailable(ValueError):
    pass


@lru_cache(maxsize=8)
def _read_payload(path, identity):
    # Cache immutable text, while keeping
    # each caller's parsed payload independent.
    raw = path.read_bytes()
    try:
        return raw.decode("utf-8")
    except UnicodeDecodeError:
        return raw.decode("cp1252")


def load_results(ticker, directory=PRECOMPUTED_DIR):
    if ticker not in TICKERS:
        raise FileNotFoundError(ticker)
    path = directory / f"{ticker}.json"
    stat = path.stat()
    try:
        payload = json.loads(_read_payload(path, (stat.st_ino, stat.st_size, stat.st_mtime_ns, stat.st_ctime_ns)))
        if not isinstance(payload, dict):
            raise ValueError("Expected a JSON object")
        metadata = payload.get("evaluation_metadata", {})
        if not isinstance(metadata, dict):
            raise ValueError("Expected metadata object")
    except ValueError as exc:
        raise ResultsUnavailable(f"Saved {ticker} results could not be read.") from exc

    if payload.get("data_source") != REAL_DATA_SOURCE:
        raise ResultsUnavailable(
            f"Verified real-data evaluation for {ticker} is not available yet. Run the training pipeline to fetch Yahoo Finance data and regenerate results."
        )
    expected = dict(model=RESULT_MODEL, training_start=TRAIN_START, training_end=TRAIN_END,
                    test_start=TEST_START, test_end=TEST_END)
    last = metadata.get("last_test_session", "")
    if (any(metadata.get(key) != value for key, value in expected.items())
            or not isinstance(last, str) or last > TEST_END):
        raise ResultsUnavailable(
            f"Saved {ticker} results use an older model or date range. From backend/, run `python -m app.train` to regenerate the notebook-aligned real-data evaluation."
        )
    return payload
