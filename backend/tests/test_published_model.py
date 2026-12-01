import hashlib
import math
import unittest

from app.results import load_results
from app.settings import MODELS_DIR


class PublishedModelRegressionTests(unittest.TestCase):
    def test_checkpoint_hashes_match_published_baseline(self):
        hashes = {
            "INFY": "7f3ec9230071e78b7c95ea2a974d78efe2b35433d2d865a2070187e715e15518",
            "HUL": "b25b862a132b31721a0c77bf5cf9a0a862e92ba5aec54fff1915193dc1241023",
        }
        for ticker, expected in hashes.items():
            self.assertEqual(hashlib.sha256((MODELS_DIR / f"{ticker}.pt").read_bytes()).hexdigest(), expected)

    def test_dated_metrics_reconstruct_published_results(self):
        for ticker, expected_hits in (("INFY", 172), ("HUL", 194)):
            data = load_results(ticker)
            dates = data["test_dates"]
            self.assertEqual(dates, sorted(set(dates)))
            self.assertEqual((dates[0], dates[-1], len(dates)), ("2025-01-01", "2026-06-30", 369))
            actual, predicted = data["actual_return"], data["predicted_return"]
            self.assertEqual(len(actual), len(dates))
            self.assertEqual(len(predicted), len(dates))
            hits = sum((a > 0) == (p > 0) for a, p in zip(actual, predicted))
            self.assertEqual(hits, expected_hits)
            self.assertAlmostEqual(hits * 100 / len(dates), data["metrics"]["DA"])
            price_errors = [a - p for a, p in zip(data["actual_close"], data["pred_close"])]
            self.assertAlmostEqual(math.sqrt(sum(v*v for v in price_errors) / len(dates)),
                                   data["metrics"]["RMSE"], delta=0.01)
