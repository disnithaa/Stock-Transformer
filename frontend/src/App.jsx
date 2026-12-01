import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { api } from "./api";
import { TICKER_META } from "./tickerMeta";
import { PredictedVsActualChart, UncertaintyChart, LossChart } from "./components/Charts";
import MonthlyTable from "./components/MonthlyTable";
import EvaluationDashboard from "./components/EvaluationDashboard";
import HomePage from "./components/HomePage";
import CompanyPage from "./components/CompanyPage";
import ProjectWorkPage from "./components/ProjectWorkPage";
import DailyTestPage from "./components/DailyTestPage";
import "./index.css";
import "./dashboard.css";
import "./workspace.css";

const ResearchCharts = lazy(() => import("./components/ResearchCharts"));

const money = (value) => Number.isFinite(value) ? `₹${Number(value).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : "—";
const dateFmt = (value) => value ? new Date(`${value}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "—";

export default function App() {
  const [tickers, setTickers] = useState(["INFY", "HUL"]);
  const [ticker, setTicker] = useState("INFY");
  const [page, setPage] = useState("home");
  const [results, setResults] = useState(null);
  const [status, setStatus] = useState("loading");
  const [resultsRefresh, setResultsRefresh] = useState(0);
  const [resultsError, setResultsError] = useState("");
  const [companyData, setCompanyData] = useState(null);
  const [companyStatus, setCompanyStatus] = useState("idle");
  const [companyError, setCompanyError] = useState("");
  const [companyRefresh, setCompanyRefresh] = useState(0);
  const [prediction, setPrediction] = useState({ status: "idle", data: null, error: "" });
  const [selectedTestDate, setSelectedTestDate] = useState("");
  const requestId = useRef(0);

  useEffect(() => { api.tickers().then((r) => setTickers(r.tickers)).catch(() => {}); }, []);
  useEffect(() => {
    let active = true;
    requestId.current += 1;
    api.results(ticker).then((data) => { if (active) { setResults(data); setStatus("done"); setResultsError(""); } })
      .catch((error) => { if (active) { setStatus("error"); setResultsError(error.message); } });
    return () => { active = false; };
  }, [ticker, resultsRefresh]);

  useEffect(() => {
    if (page !== "company") return undefined;
    let active = true;
    api.company(ticker).then((data) => {
      if (active) { setCompanyData(data); setCompanyStatus("done"); }
    }).catch((error) => {
      if (active) { setCompanyError(error.message); setCompanyStatus("error"); }
    });
    return () => { active = false; };
  }, [page, ticker, companyRefresh]);

  const meta = TICKER_META[ticker] || { name: ticker, symbol: ticker, desc: "NSE listed equity" };
  function selectTicker(nextTicker) {
    setTicker(nextTicker);
    setResults(null);
    setStatus("loading");
    setResultsError("");
    setPrediction({ status: "idle", data: null, error: "" });
  }
  function openCompany(nextTicker) {
    if (nextTicker !== ticker) selectTicker(nextTicker);
    setCompanyData(null);
    setCompanyStatus("loading");
    setCompanyError("");
    setCompanyRefresh((current) => current + 1);
    setPage("company");
  }
  function retryCompany() {
    setCompanyData(null);
    setCompanyStatus("loading");
    setCompanyError("");
    setCompanyRefresh((current) => current + 1);
  }
  function retryResults() {
    setStatus("loading");
    setResultsError("");
    setResultsRefresh(value => value + 1);
  }
  async function runPrediction() {
    const id = ++requestId.current;
    setPrediction({ status: "loading", data: null, error: "" });
    try { const data = await api.predict(ticker); if (id === requestId.current && data.ticker === ticker) setPrediction({ status: "done", data, error: "" }); }
    catch (e) { if (id === requestId.current) setPrediction({ status: "error", data: null, error: e.message }); }
  }

  const analytical = page === "overview" || page === "lab";
  const companyView = page === "company" || page === "test-day";
  const navButton = (label, active, action) => <button className={active ? "selected" : ""}
    aria-current={active ? "page" : undefined} onClick={action}>{label}</button>;

  return <div className="app-shell research-shell">
    <a className="skip-content" href="#workspace-main">Skip to content</a>
    <header className="workspace-bar">
      <button className="workspace-brand" onClick={() => setPage("home")}><span aria-hidden="true">ST</span>Stock Transformer</button>
      <div className="workspace-tools">
        {analytical && <><label className="workspace-ticker">Ticker
          <select value={ticker} onChange={e => selectTicker(e.target.value)}>
            {tickers.map(t => <option key={t}>{t}</option>)}
          </select></label>
          <span className={`status-pill ${status}`} role="status"><i aria-hidden="true"/>
            {status === "done" ? "Saved results" : status === "loading" ? "Loading" : "Results unavailable"}</span></>}
        <a className="github-link" href="https://github.com/disnithaa/Stock-Transformer" target="_blank" rel="noreferrer">GitHub</a>
      </div>
    </header>
    <nav className="workspace-nav" aria-label="Primary navigation">
      <div className="workspace-nav-group"><span>Research</span>
        {navButton("Overview", page === "home", () => setPage("home"))}
        {navButton("Evaluation", page === "overview", () => setPage("overview"))}
        {navButton("Model lab", page === "lab", () => setPage("lab"))}
        {navButton("Project work", page === "project", () => setPage("project"))}
      </div>
      <div className="workspace-nav-group"><span>Companies</span>
        {navButton("Infosys", companyView && ticker === "INFY", () => openCompany("INFY"))}
        {navButton("Hindustan Unilever", companyView && ticker === "HUL", () => openCompany("HUL"))}
      </div>
    </nav>
    <main className="page-content workspace-main" id="workspace-main" tabIndex={-1}>
      {page === "home" && <HomePage onSelectCompany={openCompany} onOpenProject={() => setPage("project")}
        onOpenEvaluation={() => setPage("overview")} results={results?.ticker === ticker ? results : null} status={status}/>}
      {page === "company" && <CompanyPage ticker={ticker} data={companyData} status={companyStatus} error={companyError} evaluationResults={results?.ticker === ticker ? results : null} evaluationStatus={status} evaluationError={resultsError} onRetryEvaluation={retryResults} onBack={() => setPage("home")} onRetry={retryCompany} onOpenTestDate={(date) => { setSelectedTestDate(date); setPage("test-day"); }}/>}
      {page === "test-day" && <DailyTestPage ticker={ticker} results={results?.ticker === ticker ? results : null} date={selectedTestDate} onBack={() => setPage("company")}/>}
      {page === "project" && <ProjectWorkPage onOpenDashboard={() => setPage("overview")} onOpenLab={() => setPage("lab")}/>}
      {(page === "overview" || page === "lab") && <>
      {status === "loading" && <div className="loading-state" role="status"><span className="spinner"/> Loading research results for {ticker}…</div>}
      {status === "error" && <div className="error-state" role="alert"><b>Couldn't load research results</b><p>{resultsError || "Check that the Stock Transformer API is available, then try again."}</p><button onClick={retryResults}>Retry</button></div>}
      {status === "done" && results && (page === "overview" ? <>
        <div className="page-heading"><div><div className="eyebrow">NSE · RESEARCH WORKSPACE</div><h1>{meta.name} <span>{ticker}</span></h1><p>{meta.desc} <span className="dot-sep">·</span> Evaluation period {dateFmt(results.evaluation_metadata?.evaluation_start || results.test_dates[0])} — {dateFmt(results.evaluation_metadata?.evaluation_end || results.test_dates.at(-1))}</p></div><div className="data-badge"><span className="badge-dot"/><div><b>{results.data_source === "yfinance" ? "Yahoo Finance data" : "Source not verified"}</b><small>{results.data_source === "yfinance" ? `Test ends ${dateFmt(results.evaluation_metadata?.evaluation_end || results.test_dates.at(-1))}` : "Precomputed evaluation"}</small></div></div></div>
        <div className="price-strip"><div><small>LAST TEST ACTUAL CLOSE</small><strong>{money(results.actual_close.at(-1))}</strong><span>{dateFmt(results.test_dates.at(-1))} · held-out session</span></div><div className="price-divider"/><div><small>OUT-OF-SAMPLE PERIOD</small><strong>{dateFmt(results.evaluation_metadata?.evaluation_start || results.test_dates[0])} <em>→</em> {dateFmt(results.evaluation_metadata?.evaluation_end || results.test_dates.at(-1))}</strong><span>{results.test_dates.length.toLocaleString()} trading sessions</span></div><div className="price-divider"/><div><small>MODEL STATUS</small><strong className="ready-text">Evaluation available</strong><span>Fixed pre-test model · rolling daily inputs</span></div></div>
        <div className="section-caption"><span>01</span> MODEL PERFORMANCE <i/></div>
        <div className="metrics-row">
          <Metric label="Mean absolute error" value={money(results.metrics.MAE)} detail="Price error · INR"/>
          <Metric label="Root mean squared error" value={money(results.metrics.RMSE)} detail="Price error · INR"/>
          <Metric label="Directional accuracy" value={`${results.metrics.DA.toFixed(1)}%`} detail={`${results.direction_model_name} · report test period`} tone="mint"/>
          <Metric label="R²" value={results.metrics.R2.toFixed(4)} detail="Out-of-sample fit"/>
        </div>
        <EvaluationDashboard evaluation={results.evaluation} metadata={results.evaluation_metadata} r2={results.metrics.R2}/>
        <section className="hero-chart-card"><div className="card-head"><div><div className="eyebrow">CHRONOLOGICAL TEST HOLDOUT</div><h2>Actual vs predicted close</h2><p>One-step forecasts with parameters fitted before the evaluation period.</p></div><div className="chart-legend"><span><i className="legend-actual"/>Actual</span><span><i className="legend-pred"/>Model prediction</span></div></div><div className="hero-chart"><PredictedVsActualChart dates={results.test_dates} actual={results.actual_close} predicted={results.pred_close}/></div><div className="chart-foot"><span>Daily close · INR</span><span>{dateFmt(results.test_dates[0])} — {dateFmt(results.test_dates.at(-1))}</span></div></section>
        <div className="lower-grid"><section className="panel prediction-card"><div className="panel-head"><div><div className="eyebrow">ON-DEMAND INFERENCE</div><h2>Next-session estimate</h2></div><span className="neutral-tag">Not a trading signal</span></div>
          {prediction.status === "idle" && <p className="muted-copy">Run the trained model against the latest available data. This request is separate from the cached evaluation.</p>}
          {prediction.status === "loading" && <p className="muted-copy"><span className="spinner small"/> Fetching data and running inference…</p>}
          {prediction.status === "error" && <p className="error-copy">{prediction.error}</p>}
          {prediction.status === "done" && prediction.data && <><div className="prediction-number">{money(prediction.data.predicted_next_close)}</div><div className={`prediction-change ${prediction.data.predicted_return_pct > 0 ? "positive" : prediction.data.predicted_return_pct < 0 ? "negative" : ""}`}>{prediction.data.predicted_return_pct > 0 ? "▲" : prediction.data.predicted_return_pct < 0 ? "▼" : "—"} {Math.abs(prediction.data.predicted_return_pct).toFixed(3)}% vs {money(prediction.data.last_close)}</div><div className="range-row"><span>Dropout P10–P90</span><b>{money(prediction.data.ci80_low)} — {money(prediction.data.ci80_high)}</b></div><div className="range-row"><span>Input data through</span><b>{dateFmt(prediction.data.as_of_date)}</b></div><p className="muted-copy">The model uses {prediction.data.direction_model_name} for direction and Transformer output for return magnitude. The dropout range is not calibrated.</p></>}
          <button className="primary-button" onClick={runPrediction} disabled={prediction.status === "loading"}>{prediction.status === "done" ? "Run again" : "Run next-session estimate"}</button></section>
          <section className="panel summary-card"><div className="eyebrow">MODEL SNAPSHOT</div><h2>Transformer + selected direction</h2><p className="muted-copy">The direction method is selected on a chronological validation slice. The Transformer estimates return magnitude; the selected direction supplies its sign.</p><div className="fact-list"><div><span>Input window</span><b>20 trading sessions</b></div><div><span>Input features</span><b>9 engineered features</b></div><div><span>Magnitude model</span><b>2-layer Transformer</b></div><div><span>Direction method</span><b>{results.direction_model_name}</b></div><div><span>Uncertainty method</span><b>Monte Carlo dropout</b></div><div><span>Best validation epoch</span><b>{results.best_epoch + 1} / {results.train_losses.length}</b></div></div><button className="text-button" onClick={() => setPage("lab")}>Explore model evaluation <span>↗</span></button></section></div>
        <footer className="disclaimer">For research and educational purposes only. Forecasts are model estimates, not investment advice. <span>·</span> Historical evaluation uses daily closing prices fetched from Yahoo Finance.</footer>
      </> : <ModelLab results={results} ticker={ticker}/>)}
      </>}
    </main>
  </div>;
}

function Metric({ label, value, detail, tone }) { return <div className="metric-card"><small>{label}</small><strong className={tone || ""}>{value}</strong><span>{detail}</span></div>; }

function ModelLab({ results, ticker }) {
  const features = ["Log return", "Lagged returns ×2", "20d volatility", "20d mean return", "RSI-14", "Deviation from MA-50", "Weekday encoding ×2"];
  return <><div className="page-heading lab-heading"><div><div className="eyebrow">RESEARCH / MODEL LAB</div><h1>Model evaluation <span>{ticker}</span></h1><p>Inspect the architecture, training behaviour, forecast errors, and uncertainty estimates.</p></div><div className="data-badge"><span className="badge-dot"/><div><b>Chronological holdout</b><small>{dateFmt(results.test_dates[0])} — {dateFmt(results.test_dates.at(-1))}</small></div></div></div>
    <div className="section-caption"><span>01</span> ARCHITECTURE <i/></div><section className="panel architecture"><div className="architecture-flow">{["Input features", "Linear embedding", "Positional encoding", "Transformer encoder", "Mean pooling", "Regression head", "Return magnitude"].map((step, i) => <div className="arch-step" key={step}><small>{String(i + 1).padStart(2, "0")}</small><b>{step}</b>{i < 6 && <span>→</span>}</div>)}</div><div className="direction-rail"><span>{results.direction_model_name}</span><b>×</b><span>Transformer magnitude</span><b>→</b><strong>Signed return forecast</strong></div><div className="feature-chips">{features.map((f) => <span key={f}>{f}</span>)}</div><div className="config-row"><div><small>Window length</small><b>20</b></div><div><small>Features</small><b>9</b></div><div><small>Embedding</small><b>64</b></div><div><small>Attention heads</small><b>4</b></div><div><small>Encoder layers</small><b>2</b></div><div><small>Output</small><b>Magnitude + sign</b></div></div></section>
    <div className="lab-grid"><LabPanel title="Training & validation loss" subtitle={`Chronological 80/20 split · selected epoch ${results.best_epoch + 1} of ${results.train_losses.length} · training cutoff 2024`}><LossChart trainLosses={results.train_losses} valLosses={results.val_losses} bestEpoch={results.best_epoch}/></LabPanel><LabPanel title="Actual vs predicted" subtitle="Fixed-parameter closing-price estimates · INR"><PredictedVsActualChart dates={results.test_dates} actual={results.actual_close} predicted={results.pred_close}/></LabPanel><LabPanel title="Uncertainty analysis" subtitle="10th–90th percentiles of dropout draws"><UncertaintyChart dates={results.test_dates} actual={results.actual_close} p10={results.mc_p10_close} p90={results.mc_p90_close}/><p className="chart-explain">Observed close coverage: {results.actual_close.filter((value, i) => value >= results.mc_p10_close[i] && value <= results.mc_p90_close[i]).length} / {results.actual_close.length} sessions. These percentiles show model variation and do not estimate predictive coverage.</p></LabPanel><LabPanel title="Residual distribution" subtitle="Actual close minus predicted close · INR"><ResidualChart results={results}/></LabPanel></div>
    <div className="section-caption"><span>02</span> ERROR ANALYSIS <i/></div><div className="metrics-row lab-metrics"><Metric label="MAE · price" value={money(results.metrics.MAE)} detail="Mean absolute error"/><Metric label="MSE · price²" value={Number(results.metrics.MSE).toLocaleString("en-IN", { maximumFractionDigits: 2 })} detail="Mean squared error"/><Metric label="RMSE · price" value={money(results.metrics.RMSE)} detail="Root mean squared error"/><Metric label="Directional accuracy" value={`${results.metrics.DA.toFixed(1)}%`} detail="Transformer predicted-return sign" tone="mint"/></div>
    <Suspense fallback={<p role="status">Loading research charts</p>}>
      <ResearchCharts key={results.ticker} results={results}/>
    </Suspense>
    <LabPanel title="Monthly evaluation" subtitle="Metrics recomputed within each calendar month"><MonthlyTable monthly={results.monthly}/></LabPanel><footer className="disclaimer">Evaluation metrics describe the supplied test period and do not imply future performance.</footer></>;
}
function LabPanel({ title, subtitle, children }) { return <section className="panel lab-panel"><div className="panel-head"><div><h2>{title}</h2><p>{subtitle}</p></div></div><div className="lab-chart">{children}</div></section>; }
function ResidualChart({ results }) { const residuals = results.actual_close.map((v, i) => v - results.pred_close[i]); const n = 28, lo = Math.min(...residuals), hi = Math.max(...residuals), width = (hi - lo) / n || 1; const bins = Array(n).fill(0); residuals.forEach((x) => bins[Math.min(n - 1, Math.floor((x - lo) / width))]++); const max = Math.max(...bins); return <div className="histogram" role="img" aria-label={`Distribution of ${residuals.length} price residuals`}><div className="hist-bars">{bins.map((v, i) => <div key={i} title={`${v} observations`} style={{ height: `${v / max * 100}%` }}/>)}</div><div className="hist-axis"><span>{money(lo)}</span><span>Residual · INR</span><span>{money(hi)}</span></div><p className="chart-explain">{residuals.length.toLocaleString()} residuals derived as actual close minus predicted close. Values below zero indicate overprediction.</p></div>; }
