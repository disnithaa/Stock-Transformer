import { TICKER_META } from "../tickerMeta";
import { COLAB_NOTEBOOK_URL } from "../links";
import { TimelineChart } from "./Charts";

export default function HomePage({ onSelectCompany, onOpenProject, onOpenEvaluation, results, status }) {
  return <div className="research-home">
    <header className="workspace-heading">
      <div><h1>Research overview</h1><p>One-session forecasts and company research for two NSE equities.</p></div>
      <button className="primary-button" onClick={onOpenEvaluation}>Open evaluation</button>
    </header>
    <div className="workspace-grid">
      <section className="workspace-chart" aria-labelledby="history-heading">
        <div className="workspace-section-head">
          <div><h2 id="history-heading">Historical adjusted close</h2>
            {results && <p>{TICKER_META[results.ticker]?.name || results.ticker} · INR · Saved research data</p>}</div>
          {results && <span className="workspace-symbol">{results.ticker}</span>}
        </div>
        {results?.history_dates?.length ? <>
          <TimelineChart dates={results.history_dates} closes={results.history_close} splitDate={results.train_test_split_date}/>
          <p className="workspace-chart-note">Sampled sessions from {results.history_dates[0]} to {results.history_dates.at(-1)}. Latest sampled close {results.history_close.at(-1)?.toLocaleString("en-IN")} INR.</p>
        </> : <div className="workspace-empty" role="status">
          <p>{status === "loading" ? "Loading historical prices…" : "Historical prices are unavailable."}</p>
          {status !== "loading" && <button className="text-button" onClick={onOpenEvaluation}>Open evaluation status</button>}
        </div>}
      </section>
      <section className="workspace-coverage" aria-labelledby="coverage-heading">
        <div className="workspace-section-head"><h2 id="coverage-heading">Coverage</h2><span className="workspace-symbol">NSE</span></div>
        {Object.entries(TICKER_META).map(([ticker, meta]) => <button key={ticker} className="coverage-row" onClick={() => onSelectCompany(ticker)}>
          <span className="workspace-symbol">{ticker}</span><span><strong>{meta.name}</strong><small>{meta.desc}</small></span><span className="coverage-action">Profile</span>
        </button>)}
        <div className="coverage-method">
          <h2>Research methodology</h2>
          <p>Review the model, evaluation protocol and experiment diagnostics.</p>
          <button className="text-button" onClick={onOpenProject}>View project work</button>
          <a href={COLAB_NOTEBOOK_URL} target="_blank" rel="noreferrer">Open Colab notebook</a>
        </div>
      </section>
    </div>
  </div>;
}
