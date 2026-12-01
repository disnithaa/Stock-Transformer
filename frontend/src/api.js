const BASE_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";

async function get(path) {
  const res = await fetch(`${BASE_URL}${path}`);
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.detail || `Request failed: ${res.status}`);
  }
  return res.json();
}

const resultCache = new Map();
const RESULT_TTL_MS = 60_000;

function results(ticker, { refresh = false } = {}) {
  const cached = resultCache.get(ticker);
  if (cached && (cached.pending || (!refresh && cached.expires > Date.now()))) {
    return cached.promise;
  }
  const entry = { pending: true, expires: 0 };
  entry.promise = get(`/api/results/${ticker}`).then(data => {
    entry.pending = false;
    entry.expires = Date.now() + RESULT_TTL_MS;
    return data;
  }).catch(error => {
    if (resultCache.get(ticker) === entry) resultCache.delete(ticker);
    throw error;
  });
  resultCache.set(ticker, entry);
  return entry.promise;
}

export const api = {
  tickers: () => get("/api/tickers"),
  company: (ticker) => get(`/api/company/${ticker}`),
  results,
  predict: (ticker) => get(`/api/predict/${ticker}`),
};
