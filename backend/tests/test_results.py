import json
import tempfile
import unittest
from pathlib import Path

from app.results import RESULT_MODEL, ResultsUnavailable, load_results
from app.settings import TEST_END, TEST_START, TRAIN_END, TRAIN_START


class ResultsTests(unittest.TestCase):
    def test_legacy_encoding_cache_refresh_and_caller_isolation(self):
        with tempfile.TemporaryDirectory() as temp:
            directory = Path(temp)
            path = directory / "INFY.json"
            payload = {"data_source": "yfinance", "label": "old \u00b7",
                       "evaluation_metadata": dict(model=RESULT_MODEL, training_start=TRAIN_START,
                                                   training_end=TRAIN_END, test_start=TEST_START, test_end=TEST_END)}
            path.write_text(json.dumps(payload, ensure_ascii=False), encoding="cp1252")
            first = load_results("INFY", directory)
            self.assertEqual(first, payload)
            first["label"] = "mutation"
            self.assertEqual(load_results("INFY", directory), payload)
            payload["label"] = "replacement"
            path.write_text(json.dumps(payload), encoding="utf8")
            self.assertEqual(load_results("INFY", directory), payload)
            path.write_text("{", encoding="utf8")
            with self.assertRaises(ResultsUnavailable):
                load_results("INFY", directory)

    def test_unsupported_and_missing_tickers(self):
        with tempfile.TemporaryDirectory() as temp:
            for ticker in ("UNKNOWN", "INFY"):
                with self.assertRaises(FileNotFoundError):
                    load_results(ticker, Path(temp))
