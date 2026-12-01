"""Research walk-forward evaluation on a frozen Date,Close CSV."""
import argparse
import hashlib
import json
from pathlib import Path

import numpy as np
import pandas as pd

from .features import FEATURES, compute_features, make_sequences

TRAIN_END = "2024-12-31"
FRESH_START = "2026-11-30"
ORIGINAL_SHA256 = {
    "INFY": "7f3ec9230071e78b7c95ea2a974d78efe2b35433d2d865a2070187e715e15518",
    "HUL": "b25b862a132b31721a0c77bf5cf9a0a862e92ba5aec54fff1915193dc1241023",
}
GROUPS = {
    "without_return_lags": ("LogReturn", "lag1_ret", "lag2_ret"),
    "without_rolling_momentum": ("mean_ret20", "rsi14", "rel_ma50"),
    "without_volatility": ("vol20",),
    "without_weekday": ("dow_sin", "dow_cos"),
}


def samples(frame):
    frame = frame.loc[:, ["Date", "Close"]].copy()
    frame["Date"] = pd.to_datetime(frame.Date, errors="raise")
    if frame.Date.isna().any() or frame.Date.duplicated().any() or not frame.Date.is_monotonic_increasing:
        raise ValueError("Expected unique ascending dates")
    if not np.isfinite(frame.Close).all() or (frame.Close <= 0).any():
        raise ValueError("Expected finite positive closes")
    x, y, dates, prior = make_sequences(compute_features(frame, require_target=False))
    if not len(y) or not np.isfinite(x).all() or not np.isfinite(y).all():
        raise ValueError("Insufficient or invalid feature history")
    actual = frame.set_index("Date").loc[dates, "Close"].to_numpy()
    np.testing.assert_allclose(y, np.log(actual / prior), atol=1e-12)
    return x, y, pd.DatetimeIndex(dates), prior


def folds(dates, start, end, block=63):
    if block < 1:
        raise ValueError("Block size must be positive")
    targets = np.flatnonzero((dates >= pd.Timestamp(start)) & (dates <= pd.Timestamp(end)))
    if not len(targets) or targets[0] < 252:
        raise ValueError("Need evaluation sessions and at least 252 earlier labeled windows")
    for i in range(0, len(targets), block):
        test = targets[i:i + block]
        yield np.arange(test[0]), test


def metrics(actual, predicted, prior):
    residual = actual - predicted
    close = prior * np.exp(actual)
    close_error = close - prior * np.exp(predicted)
    sst = np.sum((close - close.mean()) ** 2)
    up, pred_up = actual > 0, predicted > 0
    counts = [int(np.sum(up == label)) for label in (False, True)]
    recall = [float(np.mean(pred_up[up == label] == label)) if count else None
              for label, count in zip((False, True), counts)]
    return dict(return_mae=float(np.mean(abs(residual))), return_rmse=float(np.sqrt(np.mean(residual**2))),
                close_mae=float(np.mean(abs(close_error))), close_rmse=float(np.sqrt(np.mean(close_error**2))),
                price_r2=float(1 - np.sum(close_error**2) / sst) if sst else None,
                direction_accuracy=float(np.mean(up == pred_up)),
                balanced_accuracy=sum(recall)/2 if all(counts) else None,
                predicted_up=int(pred_up.sum()), actual_up=int(up.sum()), n=len(up),
                residual_mean=float(residual.mean()), residual_std=float(residual.std()),
                residual_lag1=float(np.corrcoef(residual[:-1], residual[1:])[0, 1])
                if len(residual) >= 4 and residual[:-1].std() and residual[1:].std() else None)


def paired_interval(delta, block=10):
    if len(delta) < 4 * block:
        return None
    rng = np.random.default_rng(42)
    starts = rng.integers(len(delta), size=(4000, int(np.ceil(len(delta)/block)), 1))
    indices = ((starts + np.arange(block)) % len(delta)).reshape(4000, -1)[:, :len(delta)]
    return np.quantile(delta[indices].mean(axis=1), [0.025, 0.975]).tolist()


def evaluate(frame, start, end, ticker, include_original=False, transformer=False):
    from sklearn.linear_model import Ridge, LinearRegression, LogisticRegression
    from sklearn.pipeline import make_pipeline
    from sklearn.preprocessing import StandardScaler

    x, y, dates, prior = samples(frame)
    latest = x[:, -1, :]
    volatility = latest[:, FEATURES.index("vol20")]
    rows = []
    for train, test in folds(dates, start, end):
        forecast = {"persistence_zero_return": np.zeros(len(test)),
                    "historical_mean": np.full(len(test), y[train].mean())}
        for name, model, columns in [
            ("ar3", LinearRegression(), [0, 1, 2]),
            ("ridge", Ridge(alpha=1), list(range(len(FEATURES)))),
            *[(f"ridge_{group}", Ridge(alpha=1), [i for i, f in enumerate(FEATURES) if f not in excluded])
              for group, excluded in GROUPS.items()],
        ]:
            values = latest[:, columns]
            forecast[name] = make_pipeline(StandardScaler(), model).fit(values[train], y[train]).predict(values[test])
        labels = y[train] > 0
        majority = labels.mean() >= .5
        forecast["majority_direction"] = np.full(len(test), majority)
        if labels.all() or not labels.any():
            forecast["logistic_direction"] = np.full(len(test), majority)
        else:
            forecast["logistic_direction"] = make_pipeline(StandardScaler(), LogisticRegression()).fit(
                latest[train], labels).predict(latest[test])
        if transformer:
            forecast["transformer_walk_forward"] = refit_transformer(x, y, train, test)
        threshold = np.median(volatility[train])
        for offset, idx in enumerate(test):
            rows.append(dict(date=dates[idx].strftime("%Y-%m-%d"), train_end=dates[train[-1]].strftime("%Y-%m-%d"),
                             regime="high_vol" if volatility[idx] > threshold else "low_vol",
                             actual=float(y[idx]), prior=float(prior[idx]),
                             predictions={name: float(pred[offset]) for name, pred in forecast.items()}))
    if include_original:
        if pd.Timestamp(start) <= pd.Timestamp(TRAIN_END):
            raise ValueError("The shipped checkpoint overlaps development dates")
        from .inference import MODELS_DIR, _cache, _load_checkpoint
        from .direction import classifier_input
        import torch

        path = Path(MODELS_DIR) / f"{ticker}.pt"
        if hashlib.sha256(path.read_bytes()).hexdigest() != ORIGINAL_SHA256[ticker]:
            raise ValueError("Restore the original checkpoint from commit 62ca9c1")
        _cache.pop(ticker, None)
        checkpoint = _load_checkpoint(ticker)
        indices = dates.get_indexer([pd.Timestamp(row["date"]) for row in rows])
        batch = x[indices]
        scaled = (batch - checkpoint["x_min"]) / (checkpoint["x_max"] - checkpoint["x_min"])
        with torch.no_grad():
            raw = checkpoint["model"].eval()(torch.tensor(scaled, dtype=torch.float32)).numpy()
        raw = raw * checkpoint["y_std"] + checkpoint["y_mean"]
        fixed = raw.copy()
        if checkpoint.get("direction_model") is not None:
            sign = checkpoint["direction_model"].predict(classifier_input(batch, checkpoint["direction_flatten"]))
            fixed = np.where(sign, 1, -1) * abs(raw)
        elif checkpoint.get("direction_constant") is not None:
            fixed = (1 if checkpoint["direction_constant"] else -1) * abs(raw)
        for row, value, signed in zip(rows, fixed, raw):
            row["predictions"].update(original_fixed=float(value), original_raw=float(signed))
    return rows


def refit_transformer(x, y, train, test):
    import torch
    from .evaluation import fit_minmax_scaler, apply_minmax_scaler, chronological_train_validation_indices
    from .train import fit_transformer, DEVICE

    fit, validation = (train[idx] for idx in chronological_train_validation_indices(len(train)))
    bounds = fit_minmax_scaler(x[fit])
    mean, std = y[fit].mean(), y[fit].std()
    if not std:
        raise ValueError("Constant training return")
    def features(indices):
        return torch.tensor(apply_minmax_scaler(x[indices], *bounds), dtype=torch.float32, device=DEVICE)
    def targets(indices):
        return torch.tensor((y[indices] - mean) / std, dtype=torch.float32, device=DEVICE)
    torch.manual_seed(0)
    model, *_ = fit_transformer(features(fit), targets(fit), features(validation), targets(validation),
                                40, 32, 0.0003, "walk-forward")
    with torch.no_grad():
        return model(features(test)).cpu().numpy() * std + mean


def summarize(rows, intervals=True):
    y = np.array([row["actual"] for row in rows])
    prior = np.array([row["prior"] for row in rows])
    majority = np.array([row["predictions"]["majority_direction"] > 0 for row in rows])
    reference = np.array([row["predictions"].get("original_fixed", 0) for row in rows])
    report = {}
    for name in rows[0]["predictions"]:
        pred = np.array([row["predictions"][name] for row in rows])
        hit_delta = ((pred > 0) == (y > 0)).astype(float) - (majority == (y > 0))
        score = {"direction_delta_vs_majority": float(hit_delta.mean()),
                 "direction_delta_ci95": paired_interval(hit_delta) if intervals else None}
        if name not in ("majority_direction", "logistic_direction"):
            score.update(metrics(y, pred, prior))
            baselines = {"persistence": np.zeros(len(y))}
            if "original_fixed" in rows[0]["predictions"]:
                baselines["original_fixed"] = reference
            for label, baseline in baselines.items():
                delta = prior * (abs(np.exp(y)-np.exp(pred)) - abs(np.exp(y)-np.exp(baseline)))
                score[f"close_mae_delta_vs_{label}"] = float(delta.mean())
                score[f"close_mae_delta_ci95_vs_{label}"] = paired_interval(delta) if intervals else None
        else:
            score.update({k:v for k,v in metrics(y, pred, prior).items()
                          if k in ("direction_accuracy", "balanced_accuracy", "actual_up", "predicted_up", "n")})
        report[name] = score
    return report


def main():
    from .data import TICKERS

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("ticker", choices=TICKERS)
    parser.add_argument("snapshot", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--mode", choices=["development", "fresh"], default="development")
    parser.add_argument("--transformer", action="store_true")
    args = parser.parse_args()
    raw = args.snapshot.read_bytes()
    frame = pd.read_csv(args.snapshot, parse_dates=["Date"], float_precision="round_trip")
    if args.mode == "development":
        start, end = "2016-01-01", TRAIN_END
        frame = frame.loc[frame.Date <= end]
    else:
        start, end = FRESH_START, "2027-06-30"
        if frame.Date.max() < pd.Timestamp(end) or pd.Timestamp.today().normalize() <= pd.Timestamp(end):
            parser.error("Fresh evaluation opens after 2027-06-30 with a complete snapshot")
        frame = frame.loc[frame.Date <= end]
    rows = evaluate(frame, start, end, args.ticker, args.mode == "fresh", args.transformer)
    strata = {label: [r for r in rows if r["regime"] == label] for label in ("low_vol", "high_vol")}
    result = dict(ticker=args.ticker, mode=args.mode, start=start, end=end,
                  snapshot_sha256=hashlib.sha256(raw).hexdigest(),
                  metrics=summarize(rows), regimes={k: summarize(v, intervals=False) for k, v in strata.items() if v},
                  rows=rows)
    with args.output.open("x", encoding="utf8") as output:
        json.dump(result, output, indent=2, allow_nan=False)


if __name__ == "__main__":
    main()
