"""Development-only Transformer experiments. Run from backend/."""
import argparse
import hashlib
import subprocess
import sys
import tempfile
from importlib.metadata import distributions
from pathlib import Path

import numpy as np
import pandas as pd
import torch

from .data import TICKERS, TRAIN_START, TRAIN_END, load_stock_data
from .evaluation import chronological_train_validation_indices, fit_minmax_scaler, apply_minmax_scaler
from .features import FEATURES, WINDOW, compute_features, make_sequences
from .train import DEVICE, fit_transformer


def development_data(frame):
    dates = pd.to_datetime(frame.Date)
    frame = frame.loc[dates.between(TRAIN_START, TRAIN_END)].copy()
    if frame.Date.duplicated().any() or not pd.to_datetime(frame.Date).is_monotonic_increasing:
        raise ValueError("Expected unique chronological dates")
    if not np.isfinite(frame.Close).all() or (frame.Close <= 0).any():
        raise ValueError("Expected finite positive closes")
    x, y, dates, _ = make_sequences(compute_features(frame, require_target=False))
    train, val = chronological_train_validation_indices(len(y))
    bounds = fit_minmax_scaler(x[train])
    mean, std = y[train].mean(), y[train].std()
    if std <= 0:
        raise ValueError("Constant training target")
    def tensor(values):
        return torch.as_tensor(values, dtype=torch.float32, device=DEVICE)
    return (tensor(apply_minmax_scaler(x, *bounds)), tensor((y - mean) / std),
            train, val, dates, bounds, mean, std)


def integrated_gradients(model, sample, reference, steps=64):
    """Midpoint approximation for a scalar regressor in evaluation mode."""
    delta = sample - reference
    points = torch.cat([reference + delta * ((i + 0.5) / steps) for i in range(steps)])
    points = points.detach().requires_grad_(True)
    gradients, = torch.autograd.grad(model(points).sum(), points)
    return delta * gradients.mean(dim=0)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=["fit", "tune"])
    parser.add_argument("ticker", choices=TICKERS)
    parser.add_argument("--snapshot", type=Path)
    parser.add_argument("--seed", type=int, default=0)
    parser.add_argument("--epochs", type=int, default=40)
    parser.add_argument("--trials", type=int, choices=range(1, 10), default=6)
    parser.add_argument("--lr", type=float, default=3e-4)
    parser.add_argument("--batch-size", type=int, default=32)
    args = parser.parse_args()
    if args.epochs < 1 or args.batch_size < 1 or not 0 < args.lr < 1:
        parser.error("Use positive epochs and batch size and a learning rate between zero and one")
    import mlflow
    mlflow.set_experiment("stock-transformer-development")
    with tempfile.TemporaryDirectory() as tmp, mlflow.start_run(run_name=f"{args.ticker}-{args.mode}"):
        root = Path(tmp)
        snap = root / f"{args.ticker}.csv"
        if args.snapshot:
            if args.snapshot.name != snap.name:
                parser.error(f"Expected snapshot named {snap.name}")
            snap.write_bytes(args.snapshot.read_bytes())
        else:
            frame = load_stock_data(args.ticker, end="2025-01-01")
            frame[["Date", "Close"]].to_csv(snap, index=False)
        frame = pd.read_csv(snap, parse_dates=["Date"], float_precision="round_trip")
        x, y, train, val, dates, bounds, mean, std = development_data(frame)
        mlflow.log_params(dict(ticker=args.ticker, mode=args.mode, seed=args.seed, epochs=args.epochs,
                               trial_budget=args.trials if args.mode == "tune" else 1,
                               device=DEVICE, python=sys.version, sha256=hashlib.sha256(snap.read_bytes()).hexdigest(),
                               train_end=str(dates[train[-1]]), validation_start=str(dates[val[0]]),
                               validation_end=str(dates[val[-1]]), features=",".join(FEATURES), window=WINDOW,
                               commit=subprocess.check_output(["git","rev-parse","HEAD"],text=True).strip()))
        mlflow.log_artifact(str(snap))
        for source in sorted(Path(__file__).parent.glob("*.py")):
            mlflow.log_artifact(str(source), artifact_path="source/app")
        mlflow.log_text("\n".join(sorted(f"{d.metadata['Name']}=={d.version}" for d in distributions())), "environment.txt")

        def fit(lr, batch):
            torch.manual_seed(args.seed)
            np.random.seed(args.seed)
            mlflow.log_params({"learning_rate":lr, "batch_size":batch})
            model, losses, scores, best = fit_transformer(x[train], y[train], x[val], y[val],
                                                          args.epochs, batch, lr, args.ticker)
            for i, (loss, score) in enumerate(zip(losses, scores)):
                mlflow.log_metrics({"train_mse":loss, "validation_mse":score}, step=i)
            mlflow.log_metrics({"best_validation_mse":scores[best], "selected_epoch":best+1})
            file = root / "transformer.pt"
            torch.save(dict(state_dict=model.state_dict(), features=FEATURES, x_min=bounds[0].tolist(),
                            x_max=bounds[1].tolist(), y_mean=float(mean), y_std=float(std)), file)
            mlflow.log_artifact(str(file))
            sample, reference = x[val[:1]], x[train[-1:]]
            attribution = integrated_gradients(model, sample, reference) * float(std)
            with torch.no_grad():
                difference = float((model(sample)-model(reference)).item() * std)
            mlflow.log_dict(dict(target_date=str(dates[val[0]]), reference_date=str(dates[train[-1]]),
                                 features=FEATURES, log_return_contributions=attribution[0].tolist(),
                                 completeness_error=difference-attribution.sum().item()), "attribution.json")
            return scores[best]

        if args.mode == "fit":
            fit(args.lr, args.batch_size)
        else:
            import optuna
            study = optuna.create_study(direction="minimize", sampler=optuna.samplers.TPESampler(seed=args.seed))
            def objective(trial):
                with mlflow.start_run(nested=True, run_name=f"trial-{trial.number}"):
                    return fit(trial.suggest_float("lr", 1e-4, 1e-3, log=True),
                               trial.suggest_categorical("batch_size", [16, 32, 64]))
            study.optimize(objective, n_trials=args.trials, n_jobs=1)
            mlflow.log_dict(dict(params=study.best_params, validation_mse=study.best_value,
                                 trial=study.best_trial.number), "selection.json")


if __name__ == "__main__":
    main()
