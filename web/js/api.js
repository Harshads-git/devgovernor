/**
 * DevGovernor — API Client & Static Fallback Loader
 * Works both against the local Python server and statically on GitHub Pages.
 */
import { EMBEDDED_SAMPLE_DATA } from "./constants.js";
import { state } from "./state.js";

export async function fetchProcesses() {
  // 1. Live local API
  try {
    const res = await fetch("/api/processes");
    if (res.ok) {
      return await res.json();
    }
  } catch {
    // Static host (e.g. GitHub Pages) — fall through to ./data/
  }

  // 2. Deployed sample file inside web/data/
  try {
    const res = await fetch("./data/processes.sample.json");
    if (res.ok) {
      const data = await res.json();
      data._source = "sample";
      return data;
    }
  } catch {
    // Final embedded fallback
  }

  return { ...EMBEDDED_SAMPLE_DATA, _source: "sample" };
}

export async function fetchActions() {
  // 1. Live local API
  try {
    const res = await fetch("/api/actions");
    if (res.ok) {
      const json = await res.json();
      return Array.isArray(json.actions) ? json.actions : [];
    }
  } catch {
    // Static host fallback
  }

  // 2. Deployed sample JSONL inside web/data/
  try {
    const res = await fetch("./data/actions.sample.jsonl");
    if (res.ok) {
      const text = await res.text();
      return text
        .split("\n")
        .map(line => line.trim())
        .filter(Boolean)
        .map(line => {
          try {
            return JSON.parse(line);
          } catch {
            return null;
          }
        })
        .filter(Boolean);
    }
  } catch {
    // No actions available
  }

  return [];
}

export async function ensureCsrfToken() {
  if (state.csrfToken) return state.csrfToken;
  const res = await fetch("/api/status");
  if (!res.ok) return null;
  const status = await res.json();
  if (status && status.csrf_token) {
    state.csrfToken = status.csrf_token;
  }
  return state.csrfToken;
}

export async function postSetNice(pid, targetNice) {
  const token = await ensureCsrfToken();
  const headers = { "Content-Type": "application/json" };
  if (token) headers["X-CSRF-Token"] = token;

  const res = await fetch("/api/set-nice", {
    method: "POST",
    headers,
    body: JSON.stringify({ pid, nice: targetNice })
  });
  const json = await res.json();
  if (res.status === 403) {
    state.csrfToken = null;
  }
  return { ok: res.ok, status: res.status, data: json };
}

export function connectEventStream(onSnapshot, onFallback) {
  if (typeof EventSource === "undefined") {
    if (onFallback) onFallback();
    return null;
  }

  const es = new EventSource("/api/stream");
  es.addEventListener("snapshot", event => {
    try {
      const payload = JSON.parse(event.data);
      state.sseConnected = true;
      if (onSnapshot) onSnapshot(payload);
    } catch {
      // Ignore malformed frame
    }
  });
  es.onerror = () => {
    state.sseConnected = false;
    es.close();
    if (state.eventSource === es) state.eventSource = null;
    if (onFallback) onFallback();
  };
  state.eventSource = es;
  return es;
}

export function closeEventStream() {
  if (state.eventSource) {
    state.eventSource.close();
    state.eventSource = null;
  }
  state.sseConnected = false;
}
