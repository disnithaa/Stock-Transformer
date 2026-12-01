import { useId, useState } from "react";
import {
  Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ReferenceLine,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";

const colors = ["#62d7b0", "#a5b4fc", "#f2be68"];
const numeric = (value) => Number.isFinite(value) ? Number(value.toFixed(4)).toLocaleString("en-IN") : "—";

function Plot({ title, note, rows, series, unit, domain = ["auto", "auto"], bars = false, zero = false }) {
  const id = useId();
  const Chart = bars ? BarChart : LineChart;
  return <section className="panel analytics-panel" aria-labelledby={id}>
    <h2 id={id}>{title}</h2>
    <p className="chart-explain">{note}</p>
    <ResponsiveContainer width="100%" height={245} minWidth={0}>
      <Chart data={rows} accessibilityLayer margin={{ top: 8, right: 14, bottom: 4 }}>
        <CartesianGrid vertical={false} stroke="#33404e"/>
        <XAxis dataKey="label" minTickGap={28} tick={{ fill: "#b5c3d4", fontSize: 10 }}/>
        <YAxis domain={domain} width={62} tick={{ fill: "#b5c3d4", fontSize: 10 }} tickFormatter={numeric}/>
        <Tooltip contentStyle={{ background: "#19222d", border: "1px solid #64758c" }}
          labelStyle={{ color: "#fff" }} itemStyle={{ color: "#fff" }}
          formatter={(value, name) => [`${numeric(value)} ${unit}`, name]}/>
        <Legend/>
        {zero && <ReferenceLine y={0} stroke="#9ba9ba" strokeDasharray="3 3"/>}
        {series.map(([key, name], i) => bars
          ? <Bar key={key} dataKey={key} name={name} fill={colors[i]} isAnimationActive={false}/>
          : <Line key={key} dataKey={key} name={name} stroke={colors[i]} strokeWidth={2}
              strokeDasharray={i ? "6 4" : undefined} dot={false} isAnimationActive={false}/>)}
      </Chart>
    </ResponsiveContainer>
    <details><summary>View chart data</summary>
      <div className="table-scroll" tabIndex={0} role="region" aria-label={`${title} data`}>
        <table className="data-table"><caption>{title}{unit && ` (${unit})`}</caption><thead><tr>
          <th scope="col">Date or category</th>{series.map(([key, name]) => <th key={key} scope="col">{name}</th>)}
        </tr></thead><tbody>{rows.map((row, i) => <tr key={i}><th scope="row">{row.label}</th>
          {series.map(([key]) => <td key={key}>{numeric(row[key])}</td>)}
        </tr>)}</tbody></table>
      </div>
    </details>
  </section>;
}

function residualBins(rows) {
  const errors = rows.filter(r => Number.isFinite(r.close) && Number.isFinite(r.forecast)).map(r => r.close - r.forecast);
  if (!errors.length) return [];
  const width = Math.max(1, Math.ceil(Math.max(...errors.map(Math.abs)) / 10));
  const counts = Array(20).fill(0);
  for (const error of errors) counts[Math.min(19, Math.floor(error / width) + 10)]++;
  return counts.map((count, i) => ({ label: `${(i-10)*width} to ${(i-9)*width}`, count }));
}

export default function ResearchCharts({ results }) {
  const [span, setSpan] = useState("all");
  const [window, setWindow] = useState(40);
  const [regime, setRegime] = useState("all");
  const [research, setResearch] = useState(null);
  const [importance, setImportance] = useState(null);
  const [message, setMessage] = useState("");

  async function importResearch(event) {
    const file = event.target.files[0];
    event.target.value = "";
    if (!file) return;
    try {
      if (file.size > 20_000_000) throw new Error();
      const data = JSON.parse(await file.text());
      if (data.ticker === results.ticker && data.metrics && Array.isArray(data.rows)
          && typeof data.start === "string" && typeof data.end === "string") {
        const rows = Object.entries(data.metrics).flatMap(([label, score]) =>
          Number.isFinite(score?.return_mae) && score.return_mae >= 0 ? [{ label, mae: score.return_mae }] : []);
        if (rows.length) {
          setResearch({ rows, note: `${file.name} · ${data.start} to ${data.end} · ${data.rows.length} targets` });
          setMessage("Experiment comparison loaded.");
          return;
        }
      }
      const names = data.features;
      const matrix = data.log_return_contributions;
      if (typeof data.target_date === "string" && typeof data.reference_date === "string"
          && Number.isFinite(data.completeness_error) && Array.isArray(names) && names.length === 9
          && names.every(n => typeof n === "string") && Array.isArray(matrix) && matrix.length === 20
          && matrix.every(row => Array.isArray(row) && row.length === 9 && row.every(Number.isFinite))) {
        setImportance({ rows: names.map((label, i) => ({
          label, attribution: 10000 * matrix.reduce((sum, row) => sum + row[i], 0),
        })), note: `${file.name} · target ${data.target_date} · reference ${data.reference_date} · completeness residual ${numeric(data.completeness_error * 10000)} bp` });
        setMessage("Local attribution loaded. Confirm its ticker in the originating MLflow run.");
        return;
      }
      throw new Error();
    } catch {
      setMessage("Choose a walk-forward report for this ticker or an MLflow attribution.json.");
    }
  }
  const all = results.test_dates.map((label, i) => {
    const actual = results.actual_return?.[i];
    const prediction = results.predicted_return?.[i];
    return { label, close: results.actual_close[i], forecast: results.pred_close[i],
      prior: results.prior_close?.[i], actual, prediction };
  });
  const recent = span === "all" ? all : all.slice(-Number(span));
  const returns = recent.filter(r => Number.isFinite(r.actual) && Number.isFinite(r.prediction));
  const rolling = all.flatMap((r, i) => {
    if (i < window - 1) return [];
    const sample = all.slice(i + 1 - window, i + 1);
    if (sample.some(row => !Number.isFinite(row.actual) || !Number.isFinite(row.prediction))) return [];
    return [{ label: r.label, score: 100 * sample.filter(row => (row.actual > 0) === (row.prediction > 0)).length / window,
      alwaysUp: 100 * sample.filter(row => row.actual > 0).length / window }];
  }).filter(r => r.label >= recent[0]?.label);
  const evaluation = results.evaluation;
  const direction = (evaluation?.direction_models ?? []).map((row, i) => ({
    label: String(i + 1), name: row.model, accuracy: row.accuracy, balanced: row.balanced_accuracy,
  }));
  const regression = (evaluation?.regression_models ?? []).map((row, i) => ({
    label: String(i + 1), name: row.model, mae: row.mae, rmse: row.rmse,
  }));
  const regimeRows = all.flatMap((row, i) => {
    if (i < 20) return [];
    const previous = all.slice(i - 20, i).map(r => r.actual);
    if (previous.some(v => !Number.isFinite(v))) return [];
    return [{ ...row, vol: Math.sqrt(previous.reduce((sum, v) => sum + v*v, 0) / 20) }];
  }).filter(r => Number.isFinite(r.prior) && Number.isFinite(r.forecast));
  const strata = [0.01, 0.02].map((v, i) => ({ label: i ? "1–2%" : "<1%", rows: regimeRows.filter(r => r.vol < v && (!i || r.vol >= .01)) }));
  strata.push({ label: "≥2%", rows: regimeRows.filter(r => r.vol >= .02) });
  const partitions = strata.filter(s => s.rows.length && (regime === "all" || s.label === regime)).map(s => ({
    label: `${s.label} (n=${s.rows.length})`,
    model: s.rows.reduce((sum, r) => sum + Math.abs(r.close-r.forecast), 0) / s.rows.length,
    persistence: s.rows.reduce((sum, r) => sum + Math.abs(r.close-r.prior), 0) / s.rows.length,
  }));
  const mapping = (items) => items.map(r => `${r.label}. ${r.name}`).join(" · ");
  const history = (results.history_dates ?? []).map((label, i) => ({ label, close: results.history_close?.[i] }))
    .filter(r => Number.isFinite(r.close));
  return <div className="analytics-dashboard">
    <div className="analytics-controls">
      <label>Test sessions <select value={span} onChange={e => setSpan(e.target.value)}>
        <option value="all">Full holdout</option><option value="120">Latest 120</option><option value="60">Latest 60</option>
      </select></label>
      <label>Direction window <select value={window} onChange={e => setWindow(Number(e.target.value))}>
        <option value={20}>20 sessions</option><option value={40}>40 sessions</option><option value={60}>60 sessions</option>
      </select></label>
    </div>
    <div className="analytics-grid">
      {!!history.length && <Plot title="Historical adjusted closes" note="Yahoo Finance history as sampled in the saved research report. Each point is an observed close."
        rows={history} unit="INR" series={[["close", "Adjusted close"]]}/>}
      <Plot title="Closing prices" note="One-session forecasts in INR on the selected holdout dates." rows={recent}
        unit="INR" series={[["close", "Actual"], ["forecast", "Forecast"], ["prior", "Previous-close baseline"]]}/>
      {!!returns.length && <Plot title="Actual and forecast returns" note="Log return as a percentage. Zero is the previous-close baseline."
        rows={returns.map(r => ({ label:r.label, actual:100*r.actual, predicted:100*r.prediction }))}
        unit="%" zero series={[["actual", "Actual"], ["predicted", "Forecast"]]}/>}
      {!!rolling.length && <Plot title="Rolling directional accuracy" note={`Share of correct signs over the last ${window} sessions. Zero belongs to the nonpositive class.`}
        rows={rolling} domain={[0,100]} unit="%" series={[["score","Selected forecast"],["alwaysUp","Always up"]]}/>}
      <Plot title="Close residual distribution" note="Actual minus forecast in INR. Negative values mean overprediction."
        rows={residualBins(recent)} bars domain={[0,"auto"]} unit="sessions" series={[["count","Observations"]]}/>
      {!!regression.length && <Plot title="Price-error benchmarks" note={`Full holdout · ${mapping(regression)}`}
        rows={regression} bars domain={[0,"auto"]} unit="INR" series={[["mae","MAE"],["rmse","RMSE"]]}/>}
      {!!direction.length && <Plot title="Direction benchmarks" note={`Full holdout · ${mapping(direction)}`}
        rows={direction} bars domain={[0,100]} unit="%" series={[["accuracy","Accuracy"],["balanced","Balanced accuracy"]]}/>}
      {!!partitions.length && <div><label className="analytics-regime">Volatility regime <select value={regime} onChange={e => setRegime(e.target.value)}>
        <option value="all">All regimes</option>{strata.filter(s => s.rows.length).map(s => <option key={s.label}>{s.label}</option>)}
      </select></label><Plot title="Close error by market regime" note="Full holdout. Regimes use trailing 20-session realized RMS log returns before the forecast target. Sample sizes are shown."
        rows={partitions} bars domain={[0,"auto"]} unit="INR" series={[["model","Forecast MAE"],["persistence","Previous-close MAE"]]}/></div>}
    </div>
    <section className="panel analytics-panel">
      <h2>Research artifacts</h2>
      <p>Import a walk-forward report for experiment comparisons or an MLflow attribution.json for one forecast. Files are read in this browser.</p>
      <label>Research JSON <input type="file" accept=".json,application/json" onChange={importResearch}/></label>
      <p role="status">{message}</p>
      {research && <Plot title="Experiment return errors" note={research.note}
        rows={research.rows} unit="log return" domain={[0,"auto"]} bars series={[["mae","Return MAE"]]}/>}
      {importance && <Plot title="Local feature contributions" note={`${importance.note}. Signed integrated gradients summed across the input window for the raw Transformer output.`}
        rows={importance.rows} unit="bp of log return" zero bars
        domain={[(min) => Math.min(0,min), (max) => Math.max(0,max)]} series={[["attribution","Contribution"]]}/>}
      <p className="chart-explain">The saved strategy summary is a delayed close-only diagnostic. A drawdown curve requires a dated execution ledger with documented fills and costs.</p>
    </section>
  </div>;
}
