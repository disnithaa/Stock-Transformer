"""Runtime configuration shared by training and artifact readers."""
import os
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
ARTIFACT_ROOT = Path(os.getenv("STOCK_ARTIFACT_ROOT") or BACKEND_DIR).resolve()
MODELS_DIR = ARTIFACT_ROOT / "models"
PRECOMPUTED_DIR = ARTIFACT_ROOT / "precomputed"


def cors_origins():
    return [origin.strip() for origin in os.getenv("STOCK_CORS_ORIGINS", "*").split(",")
            if origin.strip()]


TICKERS = {"INFY": "INFY.NS", "HUL": "HINDUNILVR.NS"}
REAL_DATA_SOURCE = "yfinance"
TRAIN_START, TRAIN_END = "2000-01-01", "2024-12-31"
TEST_START, TEST_END = "2025-01-01", "2026-06-30"
