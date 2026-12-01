import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient

from app.main import app


class ApiTests(unittest.TestCase):
    def setUp(self):
        self.client = self.enterContext(TestClient(app))

    def test_health_and_tickers(self):
        self.assertEqual(self.client.get("/api/health").json(), {"status": "ok"})
        self.assertEqual(self.client.get("/api/tickers").json(), {"tickers": ["INFY", "HUL"]})

    def test_results_load_real_artifacts(self):
        for ticker in ("infy", "hul"):
            response = self.client.get(f"/api/results/{ticker}")
            self.assertEqual(response.status_code, 200)
            payload = response.json()
            self.assertEqual(payload["ticker"], ticker.upper())
            self.assertEqual(len(payload["test_dates"]), 369)
            self.assertEqual(len(payload["pred_close"]), 369)

    def test_invalid_tickers_stop_before_services(self):
        with patch("app.main.get_company_profile") as company, patch("app.main.predict_next_day") as predict:
            for endpoint in ("company", "results", "predict"):
                self.assertEqual(self.client.get(f"/api/{endpoint}/UNKNOWN").status_code, 404)
            company.assert_not_called()
            predict.assert_not_called()

    def test_sanitized_errors_and_cached_result_failure(self):
        cases = [
            ("company", "get_company_profile", RuntimeError("internal sentinel"), 503),
            ("predict", "predict_next_day", RuntimeError("internal sentinel"), 500),
            ("results", "load_results", PermissionError("internal sentinel"), 503),
        ]
        for endpoint, service, failure, status in cases:
            with self.subTest(endpoint=endpoint), patch(f"app.main.{service}", side_effect=failure):
                response = self.client.get(f"/api/{endpoint}/INFY")
                self.assertEqual(response.status_code, status)
                self.assertNotIn("internal sentinel", response.json()["detail"])
