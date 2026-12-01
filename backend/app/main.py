import logging

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from .company import get_company_profile
from .inference import predict_next_day
from .results import ResultsUnavailable, load_results
from .settings import TICKERS, cors_origins

logger = logging.getLogger(__name__)

app = FastAPI(title="Stock Transformer API", version="1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins(),
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health")
def health():
    return {"status": "ok"}


@app.get("/api/tickers")
def get_tickers():
    return {"tickers": list(TICKERS.keys())}


@app.get("/api/company/{ticker}")
def get_company(ticker: str):
    ticker = ticker.upper()
    if ticker not in TICKERS:
        raise HTTPException(status_code=404, detail=f"Unknown ticker {ticker}")
    try:
        return get_company_profile(ticker)
    except Exception:
        logger.exception("Company lookup failed for %s", ticker)
        raise HTTPException(
            status_code=503,
            detail=f"Company data for {ticker} is currently unavailable from Yahoo Finance.",
        )


@app.get("/api/results/{ticker}")
def get_results(ticker: str):
    ticker = ticker.upper()
    try:
        return load_results(ticker)
    except FileNotFoundError:
        raise HTTPException(status_code=404, detail=f"No precomputed results for {ticker}")
    except ResultsUnavailable as exc:
        logger.warning("Evaluation unavailable for %s", ticker, exc_info=True)
        raise HTTPException(status_code=503, detail=str(exc))
    except OSError:
        logger.exception("Cannot access evaluation for %s", ticker)
        raise HTTPException(status_code=503, detail=f"Saved {ticker} results could not be read.")


@app.get("/api/predict/{ticker}")
def get_prediction(ticker: str):
    ticker = ticker.upper()
    if ticker not in TICKERS:
        raise HTTPException(status_code=404, detail=f"Unknown ticker {ticker}")
    try:
        return predict_next_day(ticker)
    except FileNotFoundError as e:
        raise HTTPException(status_code=503, detail=str(e))
    except Exception:
        logger.exception("Prediction failed for %s", ticker)
        raise HTTPException(status_code=500, detail="Prediction failed.")
