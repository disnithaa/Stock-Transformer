import unittest
from unittest.mock import patch

import numpy as np
import pandas as pd
import torch

from app.experiment import development_data, integrated_gradients
from app.inference import predict_next_day
from app.train import fit_transformer


class DevelopmentTests(unittest.TestCase):
    def setUp(self):
        i = np.arange(180)
        self.frame = pd.DataFrame({"Date": pd.bdate_range(end="2025-01-10", periods=len(i)),
                                   "Close": 100 + i / 10 + np.sin(i)})

    def test_holdout_and_scaler_isolation(self):
        x, y, tr, va, dates, bounds, *_ = development_data(self.frame)
        changed = self.frame.copy()
        changed.loc[changed.Date >= dates[va[0]], "Close"] *= 3
        x2, y2, *_ = development_data(changed)
        torch.testing.assert_close(x[tr], x2[tr])
        torch.testing.assert_close(y[tr], y2[tr])
        self.assertLess(dates[tr[-1]], dates[va[0]])
        self.assertLess(pd.Timestamp(dates[-1]), pd.Timestamp("2025-01-01"))
        self.assertEqual(len(bounds[0]), 9)

    def test_bad_price_rejected(self):
        self.frame.loc[0, "Close"] = 0
        with self.assertRaises(ValueError):
            development_data(self.frame)

    def test_training_and_live_forward(self):
        x, y, tr, va, _, bounds, mean, std = development_data(self.frame)
        model, _, scores, best = fit_transformer(x[tr[:8]], y[tr[:8]], x[va[:2]], y[va[:2]],
                                                  1, 8, 0.0003, "test")
        self.assertTrue(np.isfinite(scores[best]))
        model.cpu()
        checkpoint = dict(model=model, x_min=bounds[0], x_max=bounds[1], y_mean=mean,
                          y_std=std, direction_constant=0)
        with patch("app.inference._load_checkpoint", return_value=checkpoint), patch(
                "app.inference.load_stock_data", return_value=self.frame):
            result = predict_next_day("HUL", mc_passes=2)
        self.assertLessEqual(result["predicted_next_close"], result["last_close"])
        self.assertEqual(result["as_of_date"], "2025-01-10")

    def test_attributions_sum_for_linear_model(self):
        model = torch.nn.Sequential(torch.nn.Flatten(), torch.nn.Linear(6, 1)).eval()
        x = torch.ones(1, 2, 3)
        ref = torch.zeros_like(x)
        values = integrated_gradients(model, x, ref)
        torch.testing.assert_close(values.sum(), (model(x) - model(ref)).squeeze())
