/**
 * DevGovernor — Interactive Governor Controls & Theoretical CFS Model UI
 */
import { postSetNice } from "./api.js";
import {
  CFS_WEIGHT_TABLE,
  DEV_CATEGORIES,
  GAUGE_CIRCUMFERENCE,
  escapeHtml
} from "./constants.js";
import { getCategoryBadge } from "./process-table.js";
import { state } from "./state.js";

const MATRIX_BEFORE_DATA = [
  { pid: 1105, name: "gcc",              category: "build_process",      nice: 0,  status: "Baseline (Nice 0)" },
  { pid: 1042, name: "code-server",      category: "development_tool",   nice: 0,  status: "Baseline (Nice 0)" },
  { pid: 1340, name: "node-worker",      category: "development_server", nice: 0,  status: "Baseline (Nice 0)" },
  { pid: 512,  name: "rsyslogd",         category: "background_process", nice: 0,  status: "Baseline (Nice 0)" },
  { pid: 840,  name: "tracker-miner-fs", category: "background_process", nice: 0,  status: "Baseline (Nice 0)" }
];

const MATRIX_AFTER_DATA = [
  { pid: 1105, name: "gcc",              category: "build_process",      nice: -2, status: "Policy Boost (Nice -2)" },
  { pid: 1042, name: "code-server",      category: "development_tool",   nice: -2, status: "Policy Boost (Nice -2)" },
  { pid: 1340, name: "node-worker",      category: "development_server", nice: 0,  status: "Policy Baseline (Nice 0)" },
  { pid: 512,  name: "rsyslogd",         category: "background_process", nice: 10, status: "Policy Throttle (Nice +10)" },
  { pid: 840,  name: "tracker-miner-fs", category: "background_process", nice: 10, status: "Policy Throttle (Nice +10)" }
];

let isSimRunning = false;

export function logToConsole(text) {
  const box = document.getElementById("sim-console");
  if (box) box.textContent = text;
}

export function prefillGovernor(pid, currentNice) {
  document.querySelectorAll(".tab-btn").forEach(b => b.classList.remove("active"));
  document.querySelectorAll(".tab-content").forEach(c => c.classList.remove("active"));
  document.querySelector('[data-tab="simulator-tab"]')?.classList.add("active");
  document.getElementById("simulator-tab")?.classList.add("active");

  document.getElementById("sim-pid").value = pid;
  document.getElementById("sim-target-nice").value = currentNice < 10 ? currentNice + 5 : 0;
  runSimInspect();
}

export function runSimInspect() {
  const pid = parseInt(document.getElementById("sim-pid").value, 10);
  if (!pid) return logToConsole("Error: Please specify a valid PID.");

  const p = state.processData?.processes?.find(x => x.pid === pid);
  const nice = p ? p.nice_value : 0;
  const weight = CFS_WEIGHT_TABLE[String(nice)] || 1024;

  logToConsole(
`=== DevGovernor Process Inspection ===
PID             : ${pid} (${p ? p.name : "active_task"})
Resident Memory : ${p ? p.memory_mb : "N/A"} MB
Current Nice    : ${nice}
CFS CPU Weight  : ${weight} (sched_prio_to_weight)
Scheduling Class: ${nice < 0 ? "HIGH PRIORITY (Accelerated CFS vruntime)" : (nice === 0 ? "STANDARD PRIORITY (Default Linux baseline)" : "LOW / BACKGROUND PRIORITY (Throttled)")}
Valid Nice Range: [-20 (highest priority) to +19 (lowest priority)]`
  );
}

export function runSimEvaluate() {
  const pid = parseInt(document.getElementById("sim-pid").value, 10);
  const targetNice = parseInt(document.getElementById("sim-target-nice").value, 10);

  if (!pid || Number.isNaN(targetNice)) return logToConsole("Error: Specify valid PID and Target Nice.");
  if (pid <= 1) return logToConsole("[REJECTED] PID <= 1 is protected (init/systemd).");
  if (targetNice < -20 || targetNice > 19) return logToConsole("[REJECTED] Nice value must be in range [-20, 19].");

  const p = state.processData?.processes?.find(x => x.pid === pid);
  const currentNice = p ? p.nice_value : 0;
  const oldWeight = CFS_WEIGHT_TABLE[String(currentNice)] || 1024;
  const newWeight = CFS_WEIGHT_TABLE[String(targetNice)] || 1024;
  const pctChange = (((newWeight - oldWeight) / oldWeight) * 100).toFixed(1);

  const privilege = targetNice < currentNice
    ? "SUPERUSER REQUIRED: Lowering nice below current priority requires CAP_SYS_NICE or sudo."
    : "STANDARD PRIVILEGE: Raising nice (deprioritizing) is permitted for unprivileged users on own tasks.";

  logToConsole(
`=== DevGovernor Priority Evaluation (Dry-Run) ===
PID              : ${pid} (${p ? p.name : "task"})
Current Nice     : ${currentNice} (Weight: ${oldWeight})
Proposed Nice    : ${targetNice} (Weight: ${newWeight})
CFS Weight Delta : ${Number(pctChange) >= 0 ? "+" : ""}${pctChange}% CPU timeslice allocation
Privilege Check  : ${privilege}
Recommendation   : ${targetNice < currentNice ? "BOOST PRIORITY" : (targetNice > currentNice ? "THROTTLE / BACKGROUND" : "NO CHANGE")}
DRY-RUN RESULT   : No modifications were applied to live operating system.`
  );
}

export async function runSimSetNice(onRefresh) {
  const pid = parseInt(document.getElementById("sim-pid").value, 10);
  const targetNice = parseInt(document.getElementById("sim-target-nice").value, 10);

  if (!pid || Number.isNaN(targetNice)) return logToConsole("Error: Specify valid PID and Target Nice.");
  if (pid <= 1) return logToConsole("[BLOCKED] Modification of PID <= 1 is permanently blocked.");
  if (targetNice < -20 || targetNice > 19) return logToConsole("[BLOCKED] Nice value out of range [-20, 19].");

  logToConsole(`[DevGovernor] Applying setpriority(PRIO_PROCESS, ${pid}, ${targetNice})...`);

  try {
    const result = await postSetNice(pid, targetNice);
    if (result.ok && result.data.success) {
      const modeLabel = result.data.mode === "live"
        ? "LIVE KERNEL SYSCALL"
        : "SIMULATED (NOT APPLIED TO KERNEL)";
      logToConsole(`SUCCESS [${modeLabel}]:
Result: Nice value target ${targetNice}.
Message: ${result.data.message}`);
      if (onRefresh) onRefresh();
    } else {
      logToConsole(`FAILED (HTTP ${result.status}): ${result.data.error || result.data.message}`);
    }
  } catch {
    logToConsole(`[SIMULATED — STATIC DEMO] Priority change simulated locally: PID ${pid} -> nice ${targetNice}. No OS process was modified.`);
  }
}

export function computeCfsModel(rows) {
  const enriched = rows.map(row => ({
    ...row,
    weight: CFS_WEIGHT_TABLE[String(row.nice)] ?? 1024
  }));
  const totalWeight = enriched.reduce((sum, r) => sum + r.weight, 0);
  enriched.forEach(r => {
    r.sharePct = totalWeight > 0 ? (r.weight / totalWeight) * 100 : 0;
  });

  const devWeight = enriched
    .filter(r => DEV_CATEGORIES.has(r.category))
    .reduce((sum, r) => sum + r.weight, 0);
  const bgWeight = totalWeight - devWeight;
  const devSharePct = totalWeight > 0 ? (devWeight / totalWeight) * 100 : 0;
  const bgSharePct = totalWeight > 0 ? (bgWeight / totalWeight) * 100 : 0;

  const gcc = enriched.find(r => r.name === "gcc") || enriched[0];
  const rsyslog = enriched.find(r => r.name === "rsyslogd") || enriched[enriched.length - 1];
  const gccToBgRatio = rsyslog.weight > 0 ? gcc.weight / rsyslog.weight : 1;

  return { rows: enriched, totalWeight, devWeight, bgWeight, devSharePct, bgSharePct, gcc, rsyslog, gccToBgRatio };
}

function setGaugeCircle(el, fraction, strokeColor) {
  if (!el) return;
  const clamped = Math.max(0, Math.min(1, fraction));
  el.setAttribute("stroke", strokeColor);
  el.style.strokeDashoffset = String((GAUGE_CIRCUMFERENCE * (1 - clamped)).toFixed(1));
}

function renderPerformanceMatrix(data) {
  const tbody = document.getElementById("matrix-table-body");
  if (!tbody) return;

  tbody.innerHTML = data.map(row => {
    let niceClass = "nice-normal";
    if (row.nice < 0) niceClass = "nice-high";
    else if (row.nice > 0) niceClass = "nice-low";

    const isElevated = row.nice < 0;
    const isThrottled = row.nice > 0;
    const statusColor = isElevated ? "#34d399" : (isThrottled ? "#38bdf8" : "#fca5a5");

    return `
      <tr>
        <td class="mono"><strong>${row.pid}</strong></td>
        <td><strong>${escapeHtml(row.name)}</strong></td>
        <td>${getCategoryBadge(row.category)}</td>
        <td><span class="nice-pill ${niceClass}">${row.nice}</span></td>
        <td class="mono">${row.weight}</td>
        <td class="mono" style="font-weight: 700; color: ${isElevated ? "#34d399" : (isThrottled ? "#94a3b8" : "#fca5a5")}">${row.sharePct.toFixed(1)}%</td>
        <td><span style="font-size: 0.78rem; font-weight: 600; color: ${statusColor};">${escapeHtml(row.status)}</span></td>
      </tr>
    `;
  }).join("");
}

export function setPerformanceMode(mode) {
  state.currentPerfMode = mode;
  const isBefore = mode === "before";
  const model = computeCfsModel(isBefore ? MATRIX_BEFORE_DATA : MATRIX_AFTER_DATA);

  document.getElementById("perf-btn-before")?.classList.toggle("active", isBefore);
  document.getElementById("perf-btn-after")?.classList.toggle("active", !isBefore);

  const banner = document.getElementById("perf-status-banner");
  const header = document.getElementById("perf-status-header");
  const desc = document.getElementById("perf-status-desc");

  if (banner && header && desc) {
    if (isBefore) {
      banner.className = "perf-status-banner mode-before";
      header.innerHTML = '<span style="color: #f87171;">🔴 ACTIVE VIEW: BASELINE (ALL 5 RUNNABLE TASKS AT NICE 0)</span>';
      desc.textContent = `Standard Linux CFS with all 5 competing tasks at default nice 0 (weight 1024 each, total weight ${model.totalWeight}). Each task receives an equal 20.0% theoretical share (dev workloads: ${model.devSharePct.toFixed(1)}% across 3 tasks; background daemons: ${model.bgSharePct.toFixed(1)}% across 2 tasks).`;
    } else {
      banner.className = "perf-status-banner mode-after";
      header.innerHTML = '<span style="color: #34d399;">🟢 ACTIVE VIEW: AFTER module2_governor POLICY RULES</span>';
      desc.textContent = `Theoretical CFS shares under governor.c apply_policy(): build/dev tools at nice -2 (weight 1586), dev server at nice 0 (weight 1024), background daemons at nice +10 (weight 110). Total weight ${model.totalWeight}: dev share rises to ${model.devSharePct.toFixed(1)}% while background daemons drop to ${model.bgSharePct.toFixed(1)}%.`;
    }
  }

  const headerTitle = document.getElementById("gauges-header-title");
  const badgeMode = document.getElementById("gauges-badge-mode");
  const matrixLabel = document.getElementById("matrix-mode-label");

  if (headerTitle) {
    headerTitle.textContent = isBefore
      ? "📊 Theoretical CFS Allocation: Baseline State (All Nice 0)"
      : "📊 Theoretical CFS Allocation: After governor.c Policy Rules";
  }
  if (badgeMode) {
    badgeMode.textContent = isBefore ? "State 1: Baseline" : "State 2: Policy Model";
    badgeMode.className = isBefore ? "badge badge-error" : "badge badge-dev-srv";
  }
  if (matrixLabel) {
    matrixLabel.textContent = isBefore ? "State 1: Baseline" : "State 2: Policy Model";
    matrixLabel.style.color = isBefore ? "#fca5a5" : "#6ee7b7";
  }

  const cCpu = document.getElementById("gauge-circle-cpu");
  const valCpu = document.getElementById("perf-val-cpu");
  const deltaCpu = document.getElementById("perf-delta-cpu");
  const descCpu = document.getElementById("perf-desc-cpu");
  if (cCpu && valCpu && deltaCpu && descCpu) {
    setGaugeCircle(cCpu, model.devSharePct / 100, isBefore ? "#f59e0b" : "#10b981");
    valCpu.textContent = `${model.devSharePct.toFixed(1)}%`;
    valCpu.style.color = isBefore ? "#fcd34d" : "#6ee7b7";
    deltaCpu.textContent = isBefore
      ? `${model.devWeight} / ${model.totalWeight} (3 Tasks Equal)`
      : `${model.devWeight} / ${model.totalWeight} (+35.0 pp)`;
    deltaCpu.style.background = isBefore ? "rgba(245, 158, 11, 0.2)" : "rgba(16, 185, 129, 0.2)";
    deltaCpu.style.color = isBefore ? "#fcd34d" : "#6ee7b7";
    descCpu.textContent = "Combined theoretical share for gcc, code-server, and node-worker.";
  }

  const cRatio = document.getElementById("gauge-circle-latency");
  const valRatio = document.getElementById("perf-val-latency");
  const deltaRatio = document.getElementById("perf-delta-latency");
  const descRatio = document.getElementById("perf-desc-latency");
  if (cRatio && valRatio && deltaRatio && descRatio) {
    setGaugeCircle(cRatio, model.gccToBgRatio / 15, isBefore ? "#f59e0b" : "#10b981");
    valRatio.textContent = `${model.gccToBgRatio.toFixed(2)}\u00d7`;
    valRatio.style.color = isBefore ? "#fcd34d" : "#6ee7b7";
    deltaRatio.textContent = `${model.gcc.weight} / ${model.rsyslog.weight}${isBefore ? " (Parity)" : " (Favored)"}`;
    deltaRatio.style.background = isBefore ? "rgba(245, 158, 11, 0.2)" : "rgba(16, 185, 129, 0.2)";
    deltaRatio.style.color = isBefore ? "#fcd34d" : "#6ee7b7";
    descRatio.textContent = "Single gcc task weight divided by single rsyslogd task weight.";
  }

  const cBuild = document.getElementById("gauge-circle-build");
  const valBuild = document.getElementById("perf-val-build");
  const deltaBuild = document.getElementById("perf-delta-build");
  const descBuild = document.getElementById("perf-desc-build");
  if (cBuild && valBuild && deltaBuild && descBuild) {
    setGaugeCircle(cBuild, model.gcc.sharePct / 100, isBefore ? "#ef4444" : "#10b981");
    valBuild.textContent = `${model.gcc.sharePct.toFixed(1)}%`;
    valBuild.style.color = isBefore ? "#fca5a5" : "#6ee7b7";
    deltaBuild.textContent = `Weight ${model.gcc.weight} / ${model.totalWeight}`;
    deltaBuild.style.background = isBefore ? "rgba(239, 68, 68, 0.2)" : "rgba(16, 185, 129, 0.2)";
    deltaBuild.style.color = isBefore ? "#fca5a5" : "#6ee7b7";
    descBuild.textContent = isBefore
      ? "Equal 1/5 share for gcc when all 5 tasks run at nice 0."
      : "Boosted share for gcc (nice -2) under module2_governor policy.";
  }

  const cBg = document.getElementById("gauge-circle-bg");
  const valBg = document.getElementById("perf-val-bg");
  const deltaBg = document.getElementById("perf-delta-bg");
  const descBg = document.getElementById("perf-desc-bg");
  if (cBg && valBg && deltaBg && descBg) {
    setGaugeCircle(cBg, model.bgSharePct / 100, isBefore ? "#dc2626" : "#06b6d4");
    valBg.textContent = `${model.bgSharePct.toFixed(1)}%`;
    valBg.style.color = isBefore ? "#f87171" : "#38bdf8";
    deltaBg.textContent = isBefore
      ? `${model.bgWeight} / ${model.totalWeight} (2 Tasks Equal)`
      : `${model.bgWeight} / ${model.totalWeight} (-35.0 pp)`;
    deltaBg.style.background = isBefore ? "rgba(220, 38, 38, 0.2)" : "rgba(6, 182, 212, 0.2)";
    deltaBg.style.color = isBefore ? "#fca5a5" : "#38bdf8";
    descBg.textContent = isBefore
      ? "Combined theoretical share for rsyslogd and tracker-miner-fs."
      : "Background daemons yield CPU during contention without being killed.";
  }

  const segDev = document.getElementById("timeslice-seg-dev");
  const segBg = document.getElementById("timeslice-seg-bg");
  const badgeSplit = document.getElementById("timeslice-split-badge");
  const subtextSplit = document.getElementById("timeslice-subtext");

  if (segDev && segBg && badgeSplit && subtextSplit) {
    const devPct = model.devSharePct.toFixed(1);
    const bgPct = model.bgSharePct.toFixed(1);
    segDev.style.width = `${devPct}%`;
    segDev.innerHTML = `<span>Developer (${devPct}%)</span>`;
    segBg.style.width = `${bgPct}%`;
    segBg.innerHTML = model.bgSharePct >= 10 ? `<span>Background (${bgPct}%)</span>` : `<span>${bgPct}%</span>`;
    badgeSplit.textContent = `Dev: ${devPct}ms \u2022 Background: ${bgPct}ms`;
    subtextSplit.textContent = isBefore
      ? "With all 5 tasks at nice 0 (weight 1024), CFS splits the window evenly (20.0ms per task)."
      : "Exact theoretical split from governor.c policy weights (1586 / 1586 / 1024 / 110 / 110).";
  }

  renderPerformanceMatrix(model.rows);
}

export function runLiveBenchmarkSimulation() {
  document.querySelector('[data-tab="benchmark-tab"]')?.click();
  document.getElementById("perf-sim-anchor")?.scrollIntoView({ behavior: "smooth" });
  startSimulatedBenchmarkRun();
}

export function startSimulatedBenchmarkRun() {
  if (isSimRunning) return;
  isSimRunning = true;

  const btn = document.getElementById("btn-start-sim-test");
  const progressFill = document.getElementById("sim-progress-fill");
  const statusText = document.getElementById("sim-status-text");
  const percentText = document.getElementById("sim-percent-text");
  const logBox = document.getElementById("sim-log-box");

  if (btn) btn.disabled = true;

  const before = computeCfsModel(MATRIX_BEFORE_DATA);
  const after = computeCfsModel(MATRIX_AFTER_DATA);

  setPerformanceMode("before");
  if (logBox) logBox.textContent = "";

  const steps = [
    { p: 15, msg: "[Model Step 1] Loaded 5 runnable tasks at baseline nice 0 (weight 1024 each)." },
    { p: 30, msg: `[Model Step 2] Baseline total weight = ${before.totalWeight} (dev: ${before.devSharePct.toFixed(1)}%, bg: ${before.bgSharePct.toFixed(1)}%).` },
    { p: 45, msg: "[Model Step 3] Evaluating governor.c apply_policy() rules against each category..." },
    { p: 60, msg: "[Model Step 4] Rule match: build_process (gcc) & development_tool (code-server) -> nice -2 (weight 1586)." },
    { p: 75, msg: "[Model Step 5] Rule match: background_process (rsyslogd, tracker-miner-fs) -> nice +10 (weight 110)." },
    { p: 90, msg: `[Model Step 6] Policy total weight = ${after.totalWeight} (dev: ${after.devSharePct.toFixed(1)}%, bg: ${after.bgSharePct.toFixed(1)}%).` },
    { p: 100, msg: `[Done] Theoretical gcc:rsyslogd weight ratio = ${after.gccToBgRatio.toFixed(2)}x. (Run docs/testing.md for real timing.)` }
  ];

  let currentStep = 0;
  const interval = setInterval(() => {
    if (currentStep < steps.length) {
      const step = steps[currentStep];
      if (progressFill) progressFill.style.width = `${step.p}%`;
      if (percentText) percentText.textContent = `${step.p}% Completed`;
      if (statusText) statusText.textContent = `Status: Stepping through CFS model (${step.p}%)`;
      if (logBox) {
        logBox.textContent += step.msg + "\n";
        logBox.scrollTop = logBox.scrollHeight;
      }
      if (step.p >= 75) setPerformanceMode("after");
      currentStep++;
    } else {
      clearInterval(interval);
      isSimRunning = false;
      if (btn) btn.disabled = false;
      if (statusText) statusText.textContent = `Status: Policy Walkthrough Complete (gcc:rsyslogd = ${after.gccToBgRatio.toFixed(2)}x weight ratio)`;
    }
  }, 550);
}
