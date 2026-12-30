/**
 * DevGovernor — Web Dashboard Entrypoint (ES Module)
 */
import { fetchActions, fetchProcesses } from "./api.js";
import { EMBEDDED_SAMPLE_DATA } from "./constants.js";
import {
  prefillGovernor,
  runLiveBenchmarkSimulation,
  runSimEvaluate,
  runSimInspect,
  runSimSetNice,
  setPerformanceMode,
  startSimulatedBenchmarkRun
} from "./governor-ui.js";
import {
  renderActionHistory,
  renderMetrics,
  renderProcessTable,
  toggleAllChildDropdowns,
  toggleChildDropdown,
  updateStatusBadge
} from "./process-table.js";
import { state } from "./state.js";

async function fetchData() {
  try {
    state.processData = await fetchProcesses();
    state.actionsData = await fetchActions();
    renderMetrics();
    renderProcessTable();
    renderActionHistory();
    updateStatusBadge();
  } catch (err) {
    console.warn("Using embedded fallback dataset:", err);
    state.processData = { ...EMBEDDED_SAMPLE_DATA, _source: "sample" };
    renderMetrics();
    renderProcessTable();
    updateStatusBadge();
  }
}

function startAutoRefresh() {
  clearInterval(state.autoRefreshTimer);
  state.autoRefreshTimer = setInterval(() => {
    if (!document.hidden && state.isAutoRefresh) {
      fetchData();
    }
  }, 2000);
}

// Tab switching
document.querySelectorAll(".tab-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".tab-btn").forEach(b => b.classList.remove("active"));
    document.querySelectorAll(".tab-content").forEach(c => c.classList.remove("active"));
    btn.classList.add("active");
    document.getElementById(btn.dataset.tab)?.classList.add("active");
  });
});

// Smooth-scroll sub-navigation pills
document.querySelectorAll(".arch-nav-pill").forEach(pill => {
  pill.addEventListener("click", e => {
    e.preventDefault();
    const container = pill.closest(".arch-nav-pills");
    container?.querySelectorAll(".arch-nav-pill").forEach(p => p.classList.remove("active"));
    pill.classList.add("active");
    const targetId = pill.getAttribute("href")?.substring(1);
    document.getElementById(targetId)?.scrollIntoView({ behavior: "smooth", block: "start" });
  });
});

// Live Sync toggle
const autoRefreshBtn = document.getElementById("toggle-refresh");
if (autoRefreshBtn) {
  autoRefreshBtn.addEventListener("click", () => {
    state.isAutoRefresh = !state.isAutoRefresh;
    autoRefreshBtn.textContent = state.isAutoRefresh ? "Pause Live Sync" : "Resume Live Sync";
    autoRefreshBtn.classList.toggle("btn-primary", state.isAutoRefresh);
    if (state.isAutoRefresh) {
      fetchData();
      startAutoRefresh();
    } else {
      clearInterval(state.autoRefreshTimer);
    }
  });
}

// Delegated table clicks (no inline onclick handlers needed)
document.getElementById("process-table-body")?.addEventListener("click", e => {
  const btn = e.target.closest("button[data-action]");
  if (!btn) return;
  const pid = Number(btn.dataset.pid);
  if (btn.dataset.action === "toggle-children") {
    toggleChildDropdown(pid);
  } else if (btn.dataset.action === "govern") {
    prefillGovernor(pid, Number(btn.dataset.nice));
  }
});

// Toolbar & control buttons
document.getElementById("toggle-all-children-btn")?.addEventListener("click", toggleAllChildDropdowns);
document.getElementById("btn-sim-inspect")?.addEventListener("click", runSimInspect);
document.getElementById("btn-sim-evaluate")?.addEventListener("click", runSimEvaluate);
document.getElementById("btn-sim-apply")?.addEventListener("click", () => runSimSetNice(fetchData));
document.getElementById("perf-btn-before")?.addEventListener("click", () => setPerformanceMode("before"));
document.getElementById("perf-btn-after")?.addEventListener("click", () => setPerformanceMode("after"));
document.getElementById("perf-btn-run")?.addEventListener("click", runLiveBenchmarkSimulation);
document.getElementById("btn-start-sim-test")?.addEventListener("click", startSimulatedBenchmarkRun);

// Table sorting
document.querySelectorAll("thead th[data-sort]").forEach(th => {
  th.addEventListener("click", () => {
    const col = th.dataset.sort;
    if (state.sortColumn === col) {
      state.sortAscending = !state.sortAscending;
    } else {
      state.sortColumn = col;
      state.sortAscending = false;
    }
    renderProcessTable();
  });
});

// Search & category filter
document.getElementById("search-input")?.addEventListener("input", renderProcessTable);
document.getElementById("filter-category")?.addEventListener("change", renderProcessTable);

// Initialize immediately when tab becomes visible again
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && state.isAutoRefresh) {
    fetchData();
  }
});

setPerformanceMode("before");
fetchData();
startAutoRefresh();
