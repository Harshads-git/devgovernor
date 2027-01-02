/**
 * DevGovernor — Metrics, Process Table, Parent/Child Tree & Action History
 */
import { escapeHtml, getFriendlyAppName } from "./constants.js";
import { state } from "./state.js";

const PROCESS_STATE_META = {
  R: { label: "Running", cls: "badge-dev-srv", title: "Running or runnable on CPU runqueue" },
  S: { label: "Sleep", cls: "badge-bg", title: "Interruptible sleep (waiting for event/I/O)" },
  D: { label: "Disk Sleep", cls: "badge-build", title: "Uninterruptible sleep (usually disk I/O)" },
  Z: { label: "Zombie", cls: "badge-error", title: "Terminated; waiting for parent waitpid()" },
  T: { label: "Stopped", cls: "badge-sys", title: "Stopped by job-control signal" },
  t: { label: "Traced", cls: "badge-sys", title: "Stopped by debugger (ptrace)" },
  I: { label: "Idle", cls: "badge-bg", title: "Idle kernel thread" }
};

export function getStateBadge(rawState) {
  const code = String(rawState || "?").charAt(0);
  const meta = PROCESS_STATE_META[code] || {
    label: escapeHtml(code),
    cls: "badge-sys",
    title: `State: ${escapeHtml(rawState || "unknown")}`
  };
  return `<span class="badge ${meta.cls}" title="${meta.title}">${meta.label}</span>`;
}

export function getCategoryBadge(cat) {
  switch (cat) {
    case "development_tool": return '<span class="badge badge-dev-tool">DEV-TOOL</span>';
    case "development_server": return '<span class="badge badge-dev-srv">DEV-SERVER</span>';
    case "build_process": return '<span class="badge badge-build">BUILD</span>';
    case "background_process": return '<span class="badge badge-bg">BACKGROUND</span>';
    default: return '<span class="badge badge-sys">SYSTEM/OTHER</span>';
  }
}

export function updateStatusBadge() {
  const badge = document.getElementById("status-indicator");
  if (!badge) return;
  const isLive = state.processData && state.processData._source === "live";
  const label = isLive
    ? (state.sseConnected ? "Live Linux /proc (SSE)" : "Live Linux /proc Sync")
    : "Sample Demo Snapshot";
  badge.innerHTML = `
    <span class="status-dot" style="background-color: ${isLive ? "#10b981" : "#06b6d4"};"></span>
    <span>${label}</span>
  `;
}

export function renderMetrics() {
  if (!state.processData || !state.processData.processes) return;
  const procs = state.processData.processes;

  let totalRss = 0;
  let devWorkloads = 0;
  let elevatedPriority = 0;

  procs.forEach(p => {
    if (p.memory_mb) totalRss += p.memory_mb;
    if (["development_tool", "development_server", "build_process"].includes(p.workload_category)) {
      devWorkloads++;
    }
    if (p.nice_value < 0) elevatedPriority++;
  });

  const elPids = document.getElementById("metric-pids");
  const elRss = document.getElementById("metric-rss");
  const elDev = document.getElementById("metric-dev");
  const elPrio = document.getElementById("metric-prio");

  if (elPids) elPids.textContent = procs.length;
  if (elRss) elRss.textContent = `${totalRss.toFixed(1)} MB`;
  if (elDev) elDev.textContent = `${devWorkloads} / ${procs.length}`;
  if (elPrio) elPrio.textContent = elevatedPriority;
}

export function toggleChildDropdown(pid) {
  if (state.expandedParentPids.has(pid)) {
    state.expandedParentPids.delete(pid);
  } else {
    state.expandedParentPids.add(pid);
  }
  renderProcessTable();
}

export function toggleAllChildDropdowns() {
  const btn = document.getElementById("toggle-all-children-btn");
  if (!state.processData || !state.processData.processes) return;

  const parentPidsWithChildren = new Set();
  state.processData.processes.forEach(p => {
    if (p.ppid && p.ppid > 0) parentPidsWithChildren.add(p.ppid);
  });

  if (state.expandedParentPids.size >= parentPidsWithChildren.size && parentPidsWithChildren.size > 0) {
    state.expandedParentPids.clear();
    if (btn) btn.textContent = "▾ Expand All Children";
  } else {
    state.expandedParentPids = new Set(parentPidsWithChildren);
    if (btn) btn.textContent = "▴ Collapse All Children";
  }
  renderProcessTable();
}

export function renderProcessTable() {
  if (!state.processData || !state.processData.processes) return;
  const tbody = document.getElementById("process-table-body");
  if (!tbody) return;

  const searchTerm = (document.getElementById("search-input")?.value || "").toLowerCase().trim();
  const filterCat = document.getElementById("filter-category")?.value || "";

  const processMap = new Map();
  const childrenMap = new Map();

  state.processData.processes.forEach(p => {
    p.app_name = getFriendlyAppName(p.name);
    processMap.set(p.pid, p);
    if (!childrenMap.has(p.ppid)) childrenMap.set(p.ppid, []);
    childrenMap.get(p.ppid).push(p);
  });

  const list = state.processData.processes.filter(p => {
    const matchSearch =
      String(p.pid).includes(searchTerm) ||
      String(p.ppid).includes(searchTerm) ||
      String(p.name || "").toLowerCase().includes(searchTerm) ||
      p.app_name.toLowerCase().includes(searchTerm);
    const matchCat = !filterCat || p.workload_category === filterCat;
    return matchSearch && matchCat;
  });

  list.sort((a, b) => {
    let va = a[state.sortColumn];
    let vb = b[state.sortColumn];
    if (va === null || va === undefined) va = -9999;
    if (vb === null || vb === undefined) vb = -9999;
    if (typeof va === "string") {
      return state.sortAscending ? va.localeCompare(vb) : vb.localeCompare(va);
    }
    return state.sortAscending ? va - vb : vb - va;
  });

  if (list.length === 0) {
    tbody.innerHTML = '<tr><td colspan="10" style="text-align: center; padding: 2rem; color: var(--text-dim);">No processes match your search/filter criteria.</td></tr>';
    return;
  }

  let html = "";
  list.forEach(p => {
    const cpu = p.cpu_percent !== null && p.cpu_percent !== undefined ? p.cpu_percent : 0;
    const cpuClamped = Math.min(cpu, 100);
    const gaugeClass = cpu > 60 ? "gauge-high" : (cpu > 20 ? "gauge-mid" : "gauge-low");
    const overflow = cpu > 100 ? "+" : "";

    let niceClass = "nice-normal";
    if (p.nice_value < 0) niceClass = "nice-high";
    else if (p.nice_value > 0) niceClass = "nice-low";

    const children = childrenMap.get(p.pid) || [];
    const hasChildren = children.length > 0;
    const isExpanded = state.expandedParentPids.has(p.pid);

    const parentObj = processMap.get(p.ppid);
    const parentLabel = p.ppid === 0 ? "Kernel / Init" : (parentObj ? parentObj.name : "Parent");
    const safePid = Number(p.pid);
    const safeNice = Number(p.nice_value);

    html += `
      <tr class="${isExpanded ? "parent-row-open" : ""}">
        <td class="mono"><strong>${safePid}</strong></td>
        <td class="mono">
          <span style="color: var(--accent-cyan); font-weight: 600;">PID ${Number(p.ppid)}</span>
          <span style="font-size: 0.72rem; color: var(--text-dim); display: block;">${escapeHtml(parentLabel)}</span>
        </td>
        <td>
          <div class="app-name-container">
            <span class="app-name-title">${escapeHtml(p.app_name)}</span>
            <span class="app-name-bin">proc: ${escapeHtml(p.name)}</span>
          </div>
        </td>
        <td>${getCategoryBadge(p.workload_category)}</td>
        <td>${getStateBadge(p.state)}</td>
        <td><span class="nice-pill ${niceClass}">${safeNice}</span></td>
        <td>
          <div class="gauge-container">
            <div class="gauge-bar-bg">
              <div class="gauge-bar-fill ${gaugeClass}" style="width: ${cpuClamped}%;"></div>
            </div>
            <span class="mono" style="font-weight: 600; font-size: 0.85rem; min-width: 50px;">
              ${p.cpu_percent !== null && p.cpu_percent !== undefined ? `${cpu.toFixed(1)}%${overflow}` : "N/A"}
            </span>
          </div>
        </td>
        <td class="mono">${p.memory_mb !== null && p.memory_mb !== undefined ? `${p.memory_mb.toFixed(1)} MB` : "N/A"}</td>
        <td>
          ${hasChildren ? `
            <button type="button" class="child-dropdown-btn ${isExpanded ? "active" : ""}" data-action="toggle-children" data-pid="${safePid}">
              <span>${isExpanded ? "▴ Hide" : "▾ Show"} (${children.length})</span>
            </button>
          ` : '<span style="color: var(--text-dim); font-size: 0.78rem;">No child tasks</span>'}
        </td>
        <td>
          <button type="button" class="btn" style="padding: 0.2rem 0.6rem; font-size: 0.75rem;" data-action="govern" data-pid="${safePid}" data-nice="${safeNice}">Govern</button>
        </td>
      </tr>
    `;

    if (isExpanded && hasChildren) {
      html += `
        <tr class="child-table-row">
          <td colspan="10">
            <div class="child-drawer">
              <div class="child-drawer-header">
                <span><strong>↳ Child Processes of PID ${safePid} (${escapeHtml(p.app_name)}):</strong> ${children.length} spawned child task(s)</span>
                <span class="mono" style="font-size: 0.75rem; color: var(--accent-cyan);">Parent PPID: ${safePid}</span>
              </div>
              <table class="child-subtable">
                <thead>
                  <tr>
                    <th>Child PID</th>
                    <th>Application (Child Name)</th>
                    <th>Category</th>
                    <th>State</th>
                    <th>Nice</th>
                    <th>CPU % Utilization</th>
                    <th>Physical RAM</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  ${children.map(child => {
                    const cCpu = child.cpu_percent !== null && child.cpu_percent !== undefined ? child.cpu_percent : 0;
                    const cCpuClamped = Math.min(cCpu, 100);
                    const cGaugeClass = cCpu > 60 ? "gauge-high" : (cCpu > 20 ? "gauge-mid" : "gauge-low");
                    let cNiceClass = "nice-normal";
                    if (child.nice_value < 0) cNiceClass = "nice-high";
                    else if (child.nice_value > 0) cNiceClass = "nice-low";

                    return `
                      <tr>
                        <td class="mono"><strong>${Number(child.pid)}</strong></td>
                        <td>
                          <div style="display: flex; flex-direction: column;">
                            <span style="font-weight: 600; color: #fff;">${escapeHtml(child.app_name)}</span>
                            <span class="mono" style="font-size: 0.72rem; color: var(--text-dim);">proc: ${escapeHtml(child.name)}</span>
                          </div>
                        </td>
                        <td>${getCategoryBadge(child.workload_category)}</td>
                        <td>${getStateBadge(child.state)}</td>
                        <td><span class="nice-pill ${cNiceClass}">${Number(child.nice_value)}</span></td>
                        <td>
                          <div class="gauge-container" style="min-width: 130px;">
                            <div class="gauge-bar-bg"><div class="gauge-bar-fill ${cGaugeClass}" style="width: ${cCpuClamped}%;"></div></div>
                            <span class="mono" style="font-size: 0.78rem;">${child.cpu_percent !== null && child.cpu_percent !== undefined ? `${cCpu.toFixed(1)}%` : "N/A"}</span>
                          </div>
                        </td>
                        <td class="mono">${child.memory_mb !== null && child.memory_mb !== undefined ? `${child.memory_mb.toFixed(1)} MB` : "N/A"}</td>
                        <td>
                          <button type="button" class="btn" style="padding: 0.15rem 0.5rem; font-size: 0.72rem;" data-action="govern" data-pid="${Number(child.pid)}" data-nice="${Number(child.nice_value)}">Govern</button>
                        </td>
                      </tr>
                    `;
                  }).join("")}
                </tbody>
              </table>
            </div>
          </td>
        </tr>
      `;
    }
  });

  tbody.innerHTML = html;
}

export function renderActionHistory() {
  const container = document.getElementById("history-feed-container");
  if (!container) return;

  if (!state.actionsData || state.actionsData.length === 0) {
    container.innerHTML = `
      <div class="history-card" style="justify-content: center; color: var(--text-dim);">
        <span>No governor actions recorded yet. Use the Governor Simulator tab to evaluate or adjust process priorities.</span>
      </div>
    `;
    return;
  }

  container.innerHTML = [...state.actionsData].reverse().slice(0, 15).map(act => {
    const isSuccess = ["success", "recommendation"].includes(act.status);
    const statusColor = isSuccess ? "#34d399" : "#f43f5e";
    const statusBadge = `<span class="badge" style="color: ${statusColor}; border: 1px solid ${statusColor};">${escapeHtml((act.action_type || "action").toUpperCase())}</span>`;

    return `
      <div class="history-card">
        <div>
          <div style="display: flex; align-items: center; gap: 0.6rem; margin-bottom: 0.25rem;">
            ${statusBadge}
            <strong>PID ${Number(act.pid)} (${escapeHtml(act.process_name || "process")})</strong>
            <span class="mono" style="font-size: 0.8rem; color: var(--text-dim);">${escapeHtml(act.timestamp || "")}</span>
          </div>
          <div style="font-size: 0.85rem; color: var(--text-muted);">${escapeHtml(act.message || "")}</div>
        </div>
        <div style="text-align: right; min-width: 140px;">
          <span class="nice-pill nice-normal">Nice: ${escapeHtml(act.previous_nice ?? "N/A")} &rarr; ${escapeHtml(act.resulting_nice ?? act.requested_nice ?? "N/A")}</span>
        </div>
      </div>
    `;
  }).join("");
}
