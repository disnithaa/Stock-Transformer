# Reproducing Stock Transformer experiments

Run from backend/ in a fresh Python environment compatible with requirements.txt. Install requirements-research.txt for the research CLI. The API and existing python -m app.train entry point retain their normal dependencies and behaviour.

    python -m pip install -r requirements-research.txt
    python -m app.experiment fit INFY --seed 0 --epochs 40 --lr 0.0003 --batch-size 32
    python -m app.experiment tune HUL --seed 0 --epochs 40 --trials 6
    mlflow ui
    python -m unittest discover -s tests -v

**Tracking.** The CLI uses MLflow's local default backend or MLFLOW_TRACKING_URI. Use the same backend for the UI. Manual logging captures the chronological split, exact source, development CSV, installed packages, seed, commit, device, architecture via source, per-epoch losses, best epoch, scaler parameters and restored weights. Autologging alone would omit the snapshot and target definition. The checkpoint is a research regressor. The serving pipeline additionally selects a direction policy. Research runs write exclusively to tracking artifacts and temporary output files.

**Replay.** Download the parent run's CSV with its exact ticker filename. Restore its commit, then overlay its logged source/app files in an isolated checkout if the working tree differed. Match Python, device and logged environment. Verify the CSV SHA-256 against the run. Rerun the same command with --snapshot PATH/INFY.csv or PATH/HUL.csv and the recorded seed and epochs. Replay a single child as fit with its learning rate and batch size. The point weights come from the epoch with minimum validation MSE. Identical seeds do not guarantee bitwise identity across hardware or PyTorch versions.

**Selection.** Optuna uses a bounded sequential seeded TPE study, varying only learning rate and batch size. Every child uses the same validation dates, input scaling fitted on the earlier 80%, training seed and epoch budget. The parent selection.json identifies the winning child. Development input stops at 2024-12-31 before features or next-session labels are generated. The objective measures normalized signed-return MSE, independent of the downstream direction rule. Repeated validation selection is exploratory. A nested rolling evaluation would give stronger generalisation evidence at higher cost. Do not select configurations using the published 2025–2026 holdout.

**Interpretation.** For each run, explain the first validation forecast relative to the last training window using 64-step midpoint integrated gradients on the raw regressor in evaluation mode. The attribution matrix uses window rows from oldest to newest and columns in logged feature order. Contributions and the completeness residual are in log-return units. Inspect the residual relative to the output difference and repeat with other training reference windows before interpreting correlated lag features. This explains a contrast between two inputs. In the shipped majority-class checkpoints, the fixed direction has no feature attribution. Captum provides a maintained integrated-gradients implementation and more integration rules, useful if attribution work expands. The current scalar differentiable model needs only PyTorch autograd. SHAP would add a background-distribution choice and potentially expensive evaluations of correlated windows. Grouped rolling-fold ablations answer a different question about validation performance after retraining.

**Artifact storage.** Defer DVC. Two tickers, two deployed checkpoints and small saved reports are already versioned in Git. MLflow keeps each research run paired with its exact snapshot and weights. DVC would add a remote, credentials and a second retrieval workflow. Reconsider when immutable market snapshots are shared across many studies, repository size grows materially, or collaborators need dataset checkout independently of an MLflow run.

## Walk-forward benchmark

Freeze one chronologically sorted adjusted-close CSV per ticker with columns Date and Close. Include the full history starting in 2000 when available. The provider's observed rows define sessions in this benchmark. Check the source against the exchange calendar before using it for a research claim. Missing market sessions cannot be identified from a close-only CSV.

    python -m app.walk_forward INFY INFY.csv infy-development.json --transformer
    python -m app.walk_forward HUL HUL.csv hul-development.json --transformer

Development scores 2016–2024. Each 63-session block fits on strictly earlier target dates. Ridge, AR(3) and logistic regression each fit their scaler on the fold's training slice. The Transformer uses its original architecture, seed and training defaults with an inner chronological 80/20 split. Point predictions use each target's available window, with parameters fixed within the block. Grouped feature exclusions refit Ridge on the exact same dates and scaling protocol. These are Ridge ablations. The benchmark includes rolling mean return, a majority rule, and zero log return, which is exactly previous-close persistence. Probability-free direction classifiers receive direction-only scores.

The JSON logs each target, training cutoff, prior close, realized return, regime and prediction. Residuals are actual minus predicted return. Regimes use origin-known volatility split at the training median. Paired 95% circular block intervals use ten-session blocks, 4,000 draws and a fixed seed. They are exploratory, unadjusted, and omitted for short samples or noncontiguous volatility strata. Positive close MAE differences favour the comparator. Direction deltas compare paired hits with the fold's majority policy.

### Original checkpoint and future comparison

The released application checkpoint and its original 369-session reports remain available at commit 62ca9c1. Preserve the original hashes when running the fresh comparison. The original fixed policy is inappropriate for pre-2025 development folds because its fitting period overlaps them.

The previously published 2025–June 2026 holdout informed this work. For prospective comparison, the CLI reserves targets from 30 November 2026 through 30 June 2027. After that period closes, supply a complete independently saved snapshot. Freeze this protocol before viewing the new outcomes. Expanding candidates may consume earlier realized labels in that period according to the predeclared 63-session refit schedule. Metric or hyperparameter selection on those outcomes would invalidate the comparison.

    python -m app.walk_forward INFY INFY.csv infy-fresh.json --mode fresh --transformer
    python -m app.walk_forward HUL HUL.csv hul-fresh.json --mode fresh --transformer

Fresh mode scores both original checkpoint variants, raw Transformer sign and the served sign policy, against candidates on identical dates, close anchors and realized targets. Its checkpoint hash check guards against accidentally replacing the original comparison.

### Why the original R² was high

Close forecasts anchor every prediction to the previous observed close. Across the holdout, the variation in price levels is much larger than daily forecast errors. Even a forecast of zero change achieved R² 0.981446 for INFY and 0.952571 for HUL, slightly above the original 0.981197 and 0.952565. The original direction policy used training-majority signs throughout, always up for INFY and always down for HUL. It got 46.61% and 52.57% raw accuracy with 50% balanced accuracy for both. Price-level fit largely reflects the anchor, while directional accuracy depends on the sign of the next daily move.
