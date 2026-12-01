import unittest
import numpy as np
import pandas as pd

from app.walk_forward import folds, metrics, paired_interval, samples


class WalkForwardTests(unittest.TestCase):
    def test_future_changes_preserve_earlier_features_and_labels(self):
        frame = pd.DataFrame({"Date": pd.bdate_range("2019-01-01", periods=500),
                              "Close": 100 + np.arange(500) / 10})
        x, y, dates, _ = samples(frame)
        train, test = next(folds(dates, dates[300], dates[-1]))
        changed = frame.copy()
        changed.loc[changed.Date >= dates[test[0]], "Close"] *= 2
        new_x, new_y, _, _ = samples(changed)
        np.testing.assert_array_equal(x[train], new_x[train])
        np.testing.assert_array_equal(y[train], new_y[train])
        np.testing.assert_array_equal(x[test[0]], new_x[test[0]])
        self.assertNotEqual(y[test[0]], new_y[test[0]])
        self.assertLess(dates[train[-1]], dates[test[0]])

    def test_persistence_and_paired_intervals(self):
        actual = np.tile([.01, -.01], 40)
        report = metrics(actual, np.zeros(80), np.linspace(100, 500, 80))
        self.assertGreater(report["price_r2"], .99)
        self.assertEqual(report["balanced_accuracy"], .5)
        self.assertEqual(paired_interval(np.zeros(80)), [0., 0.])
        self.assertIsNone(paired_interval(np.zeros(20)))
