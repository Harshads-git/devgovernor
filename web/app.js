/**
 * DevGovernor — Modern Web Analytics & Interactive Scheduling UI
 * Course: Operating Systems Lab (B.Tech IT)
 * Works both with live local Python server AND statically on GitHub Pages.
 */

// Embedded fallback sample dataset ensuring zero broken state on GitHub Pages
const EMBEDDED_SAMPLE_DATA = {
  "schema_version": 1,
  "timestamp": new Date().toISOString(),
  "sampling_interval_seconds": 1.0,
  "process_count": 8,
  "processes": [
    { "pid": 1105, "ppid": 1042, "name": "gcc", "state": "R", "cpu_percent": 88.2, "memory_mb": 94.6, "nice_value": 0, "workload_category": "build_process" },
    { "pid": 1250, "ppid": 1000, "name": "python3", "state": "S", "cpu_percent": 24.0, "memory_mb": 120.5, "nice_value": 0, "workload_category": "development_server" },
    { "pid": 1042, "ppid": 1000, "name": "code", "state": "S", "cpu_percent": 14.5, "memory_mb": 182.4, "nice_value": 0, "workload_category": "development_tool" },
    { "pid": 1340, "ppid": 1000, "name": "node", "state": "S", "cpu_percent": 8.5, "memory_mb": 210.0, "nice_value": 0, "workload_category": "development_server" },
    { "pid": 1106, "ppid": 1042, "name": "make", "state": "S", "cpu_percent": 2.1, "memory_mb": 14.2, "nice_value": 0, "workload_category": "build_process" },
    { "pid": 512,  "ppid": 1,    "name": "rsyslogd", "state": "S", "cpu_percent": 0.2, "memory_mb": 8.9, "nice_value": 5, "workload_category": "background_process" },
    { "pid": 1,    "ppid": 0,    "name": "systemd", "state": "S", "cpu_percent": 0.1, "memory_mb": 12.8, "nice_value": 0, "workload_category": "background_process" },
    { "pid": 450,  "ppid": 1,    "name": "cron", "state": "S", "cpu_percent": 0.0, "memory_mb": 4.1, "nice_value": 0, "workload_category": "background_process" }
  ]
};

// Linux Kernel CFS Sched Prio to Weight Table (Linux kernel source kernel/sched/core.c)
const CFS_WEIGHT_TABLE = {
  "-20": 88761, "-19": 71755, "-18": 56483, "-17": 46273, "-16": 36291,
  "-15": 29154, "-14": 23254, "-13": 18705, "-12": 14949, "-11": 11916,
  "-10": 9548,  "-9": 7620,   "-8": 6100,   "-7": 4904,   "-6": 3906,
  "-5": 3121,   "-4": 2501,   "-3": 1991,   "-2": 1586,   "-1": 1277,
  "0": 1024,    "1": 820,     "2": 655,     "3": 526,     "4": 423,
  "5": 335,     "6": 272,     "7": 215,     "8": 172,     "9": 137,
  "10": 110,    "11": 87,     "12": 70,     "13": 56,     "14": 45,
  "15": 36,     "16": 29,     "17": 23,     "18": 18,     "19": 15
};

// Friendly Application Name Catalog
const APP_NAME_MAP = {
  // Developer Tools & Code Editors
  "code": "Visual Studio Code",
  "vscode": "Visual Studio Code",
  "cursor": "Cursor AI Code Editor",
  "nvim": "Neovim Text Editor",
  "vim": "Vim Text Editor",
  "emacs": "GNU Emacs Editor",
  "nano": "GNU Nano Terminal Editor",
  "bash": "GNU Bourne-Again Shell (Bash)",
  "zsh": "Z Shell (Zsh)",
  "fish": "Friendly Interactive Shell (Fish)",
  "sh": "POSIX Shell",
  "tmux": "Tmux Terminal Multiplexer",
  "screen": "GNU Screen Window Manager",
  "git": "Git Version Control System",
  "gdb": "GNU Project Debugger (GDB)",
  "valgrind": "Valgrind Memory Profiler",
  "strace": "System Call Diagnostic Tracer",
  "htop": "Htop Interactive Process Viewer",
  "top": "Top Process Monitor",

  // Build Systems & Compilers
  "gcc": "GNU C Compiler (GCC)",
  "g++": "GNU C++ Compiler (G++)",
  "clang": "LLVM Clang C Compiler",
  "clang++": "LLVM Clang C++ Compiler",
  "cc1": "GCC C Compiler Core",
  "cc1plus": "GCC C++ Compiler Core",
  "as": "GNU Assembler (gas)",
  "ld": "GNU Binary Linker (ld)",
  "make": "GNU Make Build System",
  "cmake": "CMake Meta-Build System",
  "ninja": "Ninja High-Speed Build Engine",
  "rustc": "Rust Language Compiler",
  "cargo": "Rust Cargo Package Manager",
  "mvn": "Apache Maven Java Build Tool",
  "gradle": "Gradle Build System",
  "javac": "Java Standard Compiler",
  "tsc": "TypeScript Compiler",

  // Development Servers & Runtimes
  "node": "Node.js JavaScript Runtime",
  "python": "Python 3 Runtime",
  "python3": "Python 3 Runtime",
  "uvicorn": "Uvicorn ASGI Web Server",
  "gunicorn": "Gunicorn WSGI Web Server",
  "flask": "Flask Web Application",
  "django": "Django Web Framework",
  "ruby": "Ruby Programming Runtime",
  "rails": "Ruby on Rails Server",
  "java": "Java Virtual Machine (JVM)",
  "go": "Go Programming Language Toolchain",
  "vite": "Vite Frontend Dev Server",
  "webpack": "Webpack Asset Bundler",
  "docker": "Docker Container Engine",
  "dockerd": "Docker Daemon",
  "containerd": "Containerd Container Runtime",

  // System & Linux Background Daemons
  "systemd": "Systemd Linux Init Manager",
  "init": "Linux Init Process",
  "systemd-journal": "Systemd Journal Logging Daemon",
  "systemd-udevd": "Kernel Device Event Manager (udev)",
  "systemd-resolve": "Systemd Network DNS Resolver",
  "systemd-timesyn": "Network Time Sync Daemon (timesyncd)",
  "systemd-logind": "Systemd User Login Manager",
  "cron": "Cron Scheduled Job Daemon",
  "dbus-daemon": "D-Bus System Message Broker",
  "rsyslogd": "Rsyslog System Logger",
  "sshd": "OpenSSH Secure Shell Daemon",
  "snapd": "Snap Package Manager Daemon",
  "pulseaudio": "PulseAudio Sound Server",
  "pipewire": "PipeWire Multimedia Router",
  "sleep": "POSIX Sleep Delay Utility",
  "openclaw-gatewa": "OpenClaw Gateway Service",
  "wslservice": "Windows Subsystem for Linux (WSL)",
  "agetty": "Linux TTY Terminal Login",
  "unattended-upgr": "Ubuntu Automatic Security Upgrades",

  // VS Code in WSL (binaries: code, code-server, vscode-server, MainThread, copilot)
  "code": "Visual Studio Code",
  "vscode": "Visual Studio Code",
  "code-server": "Visual Studio Code (WSL Remote Server)",
  "vscode-server": "Visual Studio Code (WSL Remote Server)",
  "code-ext-host": "Visual Studio Code (Extension Host)",
  "code-filewatch": "Visual Studio Code (File Watcher)",
  "code-agent": "Visual Studio Code (Agent Host)",
  "mainthread": "Visual Studio Code (Remote Server)",
  "copilot-runtime": "GitHub Copilot (AI Runtime)",
  "copilot-agent": "GitHub Copilot Agent"
};

function getFriendlyAppName(rawName, category) {
  if (!rawName) return "Unknown Application";
  const lower = rawName.toLowerCase().trim();

  if (APP_NAME_MAP[lower]) return APP_NAME_MAP[lower];

  // Specific VS Code and AI dev tools pattern matchers
  if (lower === "code" || lower === "vscode") {
    return "Visual Studio Code";
  }
  if (lower.includes("code-server") || lower.includes("vscode-server") || lower === "mainthread") {
    return "Visual Studio Code (WSL Remote Server)";
  }
  if (lower.includes("code-ext") || lower.includes("extensionhost")) {
    return "Visual Studio Code (Extension Host)";
  }
  if (lower.includes("code-filewatch") || lower.includes("filewatcher")) {
    return "Visual Studio Code (File Watcher)";
  }
  if (lower.includes("code-agent") || lower.includes("agenthost")) {
    return "Visual Studio Code (Agent Host)";
  }
  if (lower.includes("copilot")) {
    return "GitHub Copilot (AI Runtime)";
  }

  // Heuristic pattern matchers
  if (lower.startsWith("python")) return `Python Application (${rawName})`;
  if (lower.startsWith("node")) return `Node.js Service (${rawName})`;
  if (lower.startsWith("systemd-")) return `Systemd ${rawName.replace("systemd-", "").toUpperCase()} Service`;
  if (lower.startsWith("(udev-")) return "Kernel Udev Device Worker";
  if (lower.includes("gcc") || lower.includes("clang")) return `C/C++ Compiler (${rawName})`;
  if (lower.includes("make") || lower.includes("ninja")) return `Build Tool (${rawName})`;

  // Capitalize fallback
  return rawName.charAt(0).toUpperCase() + rawName.slice(1) + " Process";
}


let currentProcessData = null;
let currentActionsData = [];
let csrfToken = null;
let sortColumn = "cpu_percent";
let sortAscending = false;
let autoRefreshTimer = null;
let isAutoRefresh = true;
let expandedParentPids = new Set();


// Tab Switching
document.querySelectorAll(".tab-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".tab-btn").forEach(b => b.classList.remove("active"));
    document.querySelectorAll(".tab-content").forEach(c => c.classList.remove("active"));
    btn.classList.add("active");
    const target = document.getElementById(btn.dataset.tab);
    if (target) target.classList.add("active");
  });
});

// Architecture Sub-navigation smooth scroll
document.querySelectorAll(".arch-nav-pill").forEach(pill => {
  pill.addEventListener("click", (e) => {
    e.preventDefault();
    document.querySelectorAll(".arch-nav-pill").forEach(p => p.classList.remove("active"));
    pill.classList.add("active");
    const targetId = pill.getAttribute("href")?.substring(1);
    const targetEl = document.getElementById(targetId);
    if (targetEl) {
      targetEl.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  });
});

// Auto-Refresh Button Toggle
const autoRefreshBtn = document.getElementById("toggle-refresh");
if (autoRefreshBtn) {
  autoRefreshBtn.addEventListener("click", () => {
    isAutoRefresh = !isAutoRefresh;
    autoRefreshBtn.textContent = isAutoRefresh ? "Pause Live Sync" : "Resume Live Sync";
    autoRefreshBtn.classList.toggle("btn-primary", isAutoRefresh);
    if (isAutoRefresh) {
      fetchData();
      startAutoRefresh();
    } else {
      clearInterval(autoRefreshTimer);
    }
  });
}

// Fetch process & action data
async function fetchData() {
  try {
    // 1. Try Live Process API or local file
    let procRes = null;
    try {
      procRes = await fetch("/api/processes");
    } catch (e) {
      procRes = await fetch("../data/processes.sample.json");
    }

    if (procRes && procRes.ok) {
      currentProcessData = await procRes.json();
    } else {
      currentProcessData = EMBEDDED_SAMPLE_DATA;
    }

    // 2. Try Actions API or local actions
    try {
      const actRes = await fetch("/api/actions");
      if (actRes.ok) {
        const json = await actRes.json();
        currentActionsData = json.actions || [];
      }
    } catch (e) {
      // Fallback
      currentActionsData = [];
    }

    renderMetrics();
    renderProcessTable();
    renderActionHistory();
    updateStatusBadge();
  } catch (err) {
    console.warn("Using embedded fallback dataset:", err);
    currentProcessData = EMBEDDED_SAMPLE_DATA;
    renderMetrics();
    renderProcessTable();
  }
}

function updateStatusBadge() {
  const badge = document.getElementById("status-indicator");
  if (!badge) return;
  const isLive = currentProcessData && currentProcessData._source === "live";
  badge.innerHTML = `
    <span class="status-dot" style="background-color: ${isLive ? '#10b981' : '#06b6d4'};"></span>
    <span>${isLive ? 'Live Linux /proc Sync' : 'Simulated Sample Data'}</span>
  `;
}

// Render Summary Metrics Cards
function renderMetrics() {
  if (!currentProcessData || !currentProcessData.processes) return;
  const procs = currentProcessData.processes;

  let totalRss = 0;
  let runningCount = 0;
  let devWorkloads = 0;
  let elevatedPriority = 0;

  procs.forEach(p => {
    if (p.memory_mb) totalRss += p.memory_mb;
    if (p.state === "R") runningCount++;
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

// Child Process Dropdown Management
function toggleChildDropdown(pid) {
  if (expandedParentPids.has(pid)) {
    expandedParentPids.delete(pid);
  } else {
    expandedParentPids.add(pid);
  }
  renderProcessTable();
}

function toggleAllChildDropdowns() {
  const btn = document.getElementById("toggle-all-children-btn");
  if (!currentProcessData || !currentProcessData.processes) return;

  const parentPidsWithChildren = new Set();
  currentProcessData.processes.forEach(p => {
    if (p.ppid && p.ppid > 0) parentPidsWithChildren.add(p.ppid);
  });

  if (expandedParentPids.size >= parentPidsWithChildren.size && parentPidsWithChildren.size > 0) {
    expandedParentPids.clear();
    if (btn) btn.textContent = "▾ Expand All Children";
  } else {
    expandedParentPids = new Set(parentPidsWithChildren);
    if (btn) btn.textContent = "▴ Collapse All Children";
  }
  renderProcessTable();
}

window.toggleChildDropdown = toggleChildDropdown;
window.toggleAllChildDropdowns = toggleAllChildDropdowns;

// Render Active Process Table with App Names and Parent/Child Dropdowns
function renderProcessTable() {
  if (!currentProcessData || !currentProcessData.processes) return;
  const tbody = document.getElementById("process-table-body");
  if (!tbody) return;

  const searchTerm = (document.getElementById("search-input")?.value || "").toLowerCase().trim();
  const filterCat = document.getElementById("filter-category")?.value || "";

  // 1. Build Process Map and Child Process Map
  const processMap = new Map();
  const childrenMap = new Map();

  currentProcessData.processes.forEach(p => {
    p.app_name = getFriendlyAppName(p.name, p.workload_category);
    processMap.set(p.pid, p);
    if (!childrenMap.has(p.ppid)) childrenMap.set(p.ppid, []);
    childrenMap.get(p.ppid).push(p);
  });

  // 2. Filter processes
  let list = currentProcessData.processes.filter(p => {
    const matchSearch = String(p.pid).includes(searchTerm) ||
                        String(p.ppid).includes(searchTerm) ||
                        p.name.toLowerCase().includes(searchTerm) ||
                        p.app_name.toLowerCase().includes(searchTerm);
    const matchCat = !filterCat || p.workload_category === filterCat;
    return matchSearch && matchCat;
  });

  // 3. Sorting
  list.sort((a, b) => {
    let va = a[sortColumn];
    let vb = b[sortColumn];
    if (va === null || va === undefined) va = -9999;
    if (vb === null || vb === undefined) vb = -9999;
    if (typeof va === "string") return sortAscending ? va.localeCompare(vb) : vb.localeCompare(va);
    return sortAscending ? va - vb : vb - va;
  });

  if (list.length === 0) {
    tbody.innerHTML = `<tr><td colspan="10" style="text-align: center; padding: 2rem; color: var(--text-dim);">No processes match your search/filter criteria.</td></tr>`;
    return;
  }

  // 4. Render Rows with Child Dropdowns
  let html = "";
  list.forEach(p => {
    const cpu = p.cpu_percent !== null ? p.cpu_percent : 0;
    const cpuClamped = Math.min(cpu, 100);
    const gaugeClass = cpu > 60 ? "gauge-high" : (cpu > 20 ? "gauge-mid" : "gauge-low");
    const overflow = cpu > 100 ? "+" : "";

    let niceClass = "nice-normal";
    if (p.nice_value < 0) niceClass = "nice-high";
    else if (p.nice_value > 0) niceClass = "nice-low";

    const catBadge = getCategoryBadge(p.workload_category);
    const children = childrenMap.get(p.pid) || [];
    const hasChildren = children.length > 0;
    const isExpanded = expandedParentPids.has(p.pid);

    // Parent details lookup
    const parentObj = processMap.get(p.ppid);
    const parentLabel = p.ppid === 0 ? "Kernel / Init" : (parentObj ? parentObj.name : "Parent");

    html += `
      <tr class="${isExpanded ? 'parent-row-open' : ''}">
        <td class="mono"><strong>${p.pid}</strong></td>
        <td class="mono">
          <span style="color: var(--accent-cyan); font-weight: 600;">PID ${p.ppid}</span>
          <span style="font-size: 0.72rem; color: var(--text-dim); display: block;">${escapeHtml(parentLabel)}</span>
        </td>
        <td>
          <div class="app-name-container">
            <span class="app-name-title">${escapeHtml(p.app_name)}</span>
            <span class="app-name-bin">proc: ${escapeHtml(p.name)}</span>
          </div>
        </td>
        <td>${catBadge}</td>
        <td>
          <span class="badge ${p.state === 'R' ? 'badge-dev-srv' : 'badge-bg'}">${p.state === 'R' ? 'Running' : 'Sleep'}</span>
        </td>
        <td>
          <span class="nice-pill ${niceClass}">${p.nice_value}</span>
        </td>
        <td>
          <div class="gauge-container">
            <div class="gauge-bar-bg">
              <div class="gauge-bar-fill ${gaugeClass}" style="width: ${cpuClamped}%;"></div>
            </div>
            <span class="mono" style="font-weight: 600; font-size: 0.85rem; min-width: 50px;">
              ${p.cpu_percent !== null ? `${cpu.toFixed(1)}%${overflow}` : 'N/A'}
            </span>
          </div>
        </td>
        <td class="mono">${p.memory_mb !== null ? `${p.memory_mb.toFixed(1)} MB` : 'N/A'}</td>
        <td>
          ${hasChildren ? `
            <button class="child-dropdown-btn ${isExpanded ? 'active' : ''}" onclick="toggleChildDropdown(${p.pid})">
              <span>${isExpanded ? '▴ Hide' : '▾ Show'} (${children.length})</span>
            </button>
          ` : `<span style="color: var(--text-dim); font-size: 0.78rem;">No child tasks</span>`}
        </td>
        <td>
          <button class="btn" style="padding: 0.2rem 0.6rem; font-size: 0.75rem;" onclick="prefillGovernor(${p.pid}, ${p.nice_value})">Govern</button>
        </td>
      </tr>
    `;

    // Dropdown Drawer Row if expanded
    if (isExpanded && hasChildren) {
      html += `
        <tr class="child-table-row">
          <td colspan="10">
            <div class="child-drawer">
              <div class="child-drawer-header">
                <span><strong>↳ Child Processes of PID ${p.pid} (${escapeHtml(p.app_name)}):</strong> ${children.length} spawned child task(s)</span>
                <span class="mono" style="font-size: 0.75rem; color: var(--accent-cyan);">Parent PPID: ${p.pid}</span>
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
                    const cCpu = child.cpu_percent !== null ? child.cpu_percent : 0;
                    const cCpuClamped = Math.min(cCpu, 100);
                    const cGaugeClass = cCpu > 60 ? "gauge-high" : (cCpu > 20 ? "gauge-mid" : "gauge-low");
                    let cNiceClass = "nice-normal";
                    if (child.nice_value < 0) cNiceClass = "nice-high";
                    else if (child.nice_value > 0) cNiceClass = "nice-low";

                    return `
                      <tr>
                        <td class="mono"><strong>${child.pid}</strong></td>
                        <td>
                          <div style="display: flex; flex-direction: column;">
                            <span style="font-weight: 600; color: #fff;">${escapeHtml(child.app_name)}</span>
                            <span class="mono" style="font-size: 0.72rem; color: var(--text-dim);">proc: ${escapeHtml(child.name)}</span>
                          </div>
                        </td>
                        <td>${getCategoryBadge(child.workload_category)}</td>
                        <td><span class="badge ${child.state === 'R' ? 'badge-dev-srv' : 'badge-bg'}">${child.state === 'R' ? 'Running' : 'Sleep'}</span></td>
                        <td><span class="nice-pill ${cNiceClass}">${child.nice_value}</span></td>
                        <td>
                          <div class="gauge-container" style="min-width: 130px;">
                            <div class="gauge-bar-bg"><div class="gauge-bar-fill ${cGaugeClass}" style="width: ${cCpuClamped}%;"></div></div>
                            <span class="mono" style="font-size: 0.78rem;">${child.cpu_percent !== null ? `${cCpu.toFixed(1)}%` : 'N/A'}</span>
                          </div>
                        </td>
                        <td class="mono">${child.memory_mb !== null ? `${child.memory_mb.toFixed(1)} MB` : 'N/A'}</td>
                        <td>
                          <button class="btn" style="padding: 0.15rem 0.5rem; font-size: 0.72rem;" onclick="prefillGovernor(${child.pid}, ${child.nice_value})">Govern</button>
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


function getCategoryBadge(cat) {
  switch (cat) {
    case "development_tool": return '<span class="badge badge-dev-tool">DEV-TOOL</span>';
    case "development_server": return '<span class="badge badge-dev-srv">DEV-SERVER</span>';
    case "build_process": return '<span class="badge badge-build">BUILD</span>';
    case "background_process": return '<span class="badge badge-bg">BACKGROUND</span>';
    default: return '<span class="badge badge-sys">SYSTEM/OTHER</span>';
  }
}

// Action History Audit
function renderActionHistory() {
  const container = document.getElementById("history-feed-container");
  if (!container) return;

  if (!currentActionsData || currentActionsData.length === 0) {
    container.innerHTML = `
      <div class="history-card" style="justify-content: center; color: var(--text-dim);">
        <span>No governor actions recorded yet. Use the Governor Simulator tab to evaluate or adjust process priorities.</span>
      </div>
    `;
    return;
  }

  container.innerHTML = [...currentActionsData].reverse().slice(0, 15).map(act => {
    const isSuccess = ["success", "recommendation"].includes(act.status);
    const statusColor = isSuccess ? "#34d399" : "#f43f5e";
    const statusBadge = `<span class="badge" style="color: ${statusColor}; border: 1px solid ${statusColor};">${(act.action_type || 'action').toUpperCase()}</span>`;

    return `
      <div class="history-card">
        <div>
          <div style="display: flex; align-items: center; gap: 0.6rem; margin-bottom: 0.25rem;">
            ${statusBadge}
            <strong>PID ${act.pid} (${escapeHtml(act.process_name || 'process')})</strong>
            <span class="mono" style="font-size: 0.8rem; color: var(--text-dim);">${act.timestamp || ''}</span>
          </div>
          <div style="font-size: 0.85rem; color: var(--text-muted);">${escapeHtml(act.message || '')}</div>
        </div>
        <div style="text-align: right; min-width: 140px;">
          <span class="nice-pill nice-normal">Nice: ${act.previous_nice ?? 'N/A'} &rarr; ${act.resulting_nice ?? act.requested_nice ?? 'N/A'}</span>
        </div>
      </div>
    `;
  }).join("");
}

// Prefill Simulator from Table
window.prefillGovernor = function(pid, currentNice) {
  document.querySelectorAll(".tab-btn").forEach(b => b.classList.remove("active"));
  document.querySelectorAll(".tab-content").forEach(c => c.classList.remove("active"));
  document.querySelector('[data-tab="simulator-tab"]').classList.add("active");
  document.getElementById("simulator-tab").classList.add("active");

  document.getElementById("sim-pid").value = pid;
  document.getElementById("sim-target-nice").value = currentNice < 10 ? currentNice + 5 : 0;
  runSimInspect();
};

// Interactive Governor Simulator Functions
window.runSimInspect = function() {
  const pid = parseInt(document.getElementById("sim-pid").value);
  const consoleBox = document.getElementById("sim-console");
  if (!pid) return logToConsole("Error: Please specify a valid PID.");

  const p = currentProcessData?.processes?.find(x => x.pid === pid);
  const nice = p ? p.nice_value : 0;
  const weight = CFS_WEIGHT_TABLE[String(nice)] || 1024;

  logToConsole(
`=== DevGovernor Process Inspection ===
PID             : ${pid} (${p ? p.name : 'active_task'})
Resident Memory : ${p ? p.memory_mb : 'N/A'} MB
Current Nice    : ${nice}
CFS CPU Weight  : ${weight} (sched_prio_to_weight)
Scheduling Class: ${nice < 0 ? 'HIGH PRIORITY (Accelerated CFS vruntime)' : (nice === 0 ? 'STANDARD PRIORITY (Default Linux baseline)' : 'LOW / BACKGROUND PRIORITY (Throttled)')}
Valid Nice Range: [-20 (highest priority) to +19 (lowest priority)]`
  );
};

window.runSimEvaluate = function() {
  const pid = parseInt(document.getElementById("sim-pid").value);
  const targetNice = parseInt(document.getElementById("sim-target-nice").value);

  if (!pid || isNaN(targetNice)) return logToConsole("Error: Specify valid PID and Target Nice.");
  if (pid <= 1) return logToConsole("[REJECTED] PID <= 1 is protected (init/systemd).");
  if (targetNice < -20 || targetNice > 19) return logToConsole("[REJECTED] Nice value must be in range [-20, 19].");

  const p = currentProcessData?.processes?.find(x => x.pid === pid);
  const currentNice = p ? p.nice_value : 0;
  const oldWeight = CFS_WEIGHT_TABLE[String(currentNice)] || 1024;
  const newWeight = CFS_WEIGHT_TABLE[String(targetNice)] || 1024;
  const pctChange = ((newWeight - oldWeight) / oldWeight * 100).toFixed(1);

  const privilege = targetNice < currentNice
    ? "SUPERUSER REQUIRED: Lowering nice below current priority requires CAP_SYS_NICE or sudo."
    : "STANDARD PRIVILEGE: Raising nice (deprioritizing) is permitted for unprivileged users on own tasks.";

  logToConsole(
`=== DevGovernor Priority Evaluation (Dry-Run) ===
PID              : ${pid} (${p ? p.name : 'task'})
Current Nice     : ${currentNice} (Weight: ${oldWeight})
Proposed Nice    : ${targetNice} (Weight: ${newWeight})
CFS Weight Delta : ${pctChange >= 0 ? '+' : ''}${pctChange}% CPU timeslice allocation
Privilege Check  : ${privilege}
Recommendation   : ${targetNice < currentNice ? 'BOOST PRIORITY' : (targetNice > currentNice ? 'THROTTLE / BACKGROUND' : 'NO CHANGE')}
DRY-RUN RESULT   : No modifications were applied to live operating system.`
  );
};

async function ensureCsrfToken() {
  if (csrfToken) return csrfToken;
  const res = await fetch("/api/status");
  if (!res.ok) return null;
  const status = await res.json();
  if (status && status.csrf_token) {
    csrfToken = status.csrf_token;
  }
  return csrfToken;
}

window.runSimSetNice = async function() {
  const pid = parseInt(document.getElementById("sim-pid").value);
  const targetNice = parseInt(document.getElementById("sim-target-nice").value);

  if (!pid || isNaN(targetNice)) return logToConsole("Error: Specify valid PID and Target Nice.");
  if (pid <= 1) return logToConsole("[BLOCKED] Modification of PID <= 1 is permanently blocked.");
  if (targetNice < -20 || targetNice > 19) return logToConsole("[BLOCKED] Nice value out of range [-20, 19].");

  logToConsole(`[DevGovernor] Applying setpriority(PRIO_PROCESS, ${pid}, ${targetNice})...`);

  try {
    const token = await ensureCsrfToken();
    const headers = { "Content-Type": "application/json" };
    if (token) headers["X-CSRF-Token"] = token;

    const res = await fetch("/api/set-nice", {
      method: "POST",
      headers,
      body: JSON.stringify({ pid, nice: targetNice })
    });

    const json = await res.json();
    if (res.ok && json.success) {
      const modeLabel = json.mode === "live"
        ? "LIVE KERNEL SYSCALL"
        : "SIMULATED (NOT APPLIED TO KERNEL)";
      logToConsole(`SUCCESS [${modeLabel}]:
Result: Nice value target ${targetNice}.
Message: ${json.message}`);
      fetchData();
    } else {
      if (res.status === 403) csrfToken = null;
      logToConsole(`FAILED (HTTP ${res.status}): ${json.error || json.message}`);
    }
  } catch (err) {
    // Client-side static fallback (e.g., GitHub Pages)
    logToConsole(`[SIMULATED — STATIC DEMO] Priority change simulated locally: PID ${pid} -> nice ${targetNice}. No OS process was modified.`);
  }
};

function logToConsole(text) {
  const box = document.getElementById("sim-console");
  if (box) {
    box.textContent = text;
  }
}

function escapeHtml(str) {
  return String(str).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

// Table Sorting Event Handlers
document.querySelectorAll("thead th[data-sort]").forEach(th => {
  th.addEventListener("click", () => {
    const col = th.dataset.sort;
    if (sortColumn === col) {
      sortAscending = !sortAscending;
    } else {
      sortColumn = col;
      sortAscending = false;
    }
    renderProcessTable();
  });
});

// Search & Filter Listeners
document.getElementById("search-input")?.addEventListener("input", renderProcessTable);
document.getElementById("filter-category")?.addEventListener("change", renderProcessTable);

// Start Periodic Auto-Refresh
function startAutoRefresh() {
  clearInterval(autoRefreshTimer);
  autoRefreshTimer = setInterval(fetchData, 2000);
}

// ==========================================================================
// Theoretical CFS Scheduling Model (Derived from kernel sched_prio_to_weight)
// Matches module2_governor/governor.c apply_policy() rules.
// NOTE: This models exact weight proportions for 5 continuously runnable
// tasks — NOT measured wall-clock build times or keystroke latencies.
// ==========================================================================
let currentPerfMode = "before";
const GAUGE_CIRCUMFERENCE = 302;
const DEV_CATEGORIES = new Set(["build_process", "development_tool", "development_server"]);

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

function computeCfsModel(rows) {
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

  return {
    rows: enriched,
    totalWeight,
    devWeight,
    bgWeight,
    devSharePct,
    bgSharePct,
    gcc,
    rsyslog,
    gccToBgRatio
  };
}

function setGaugeCircle(el, fraction, strokeColor) {
  if (!el) return;
  const clamped = Math.max(0, Math.min(1, fraction));
  el.setAttribute("stroke", strokeColor);
  el.style.strokeDashoffset = String((GAUGE_CIRCUMFERENCE * (1 - clamped)).toFixed(1));
}

function setPerformanceMode(mode) {
  currentPerfMode = mode;
  const isBefore = mode === "before";
  const model = computeCfsModel(isBefore ? MATRIX_BEFORE_DATA : MATRIX_AFTER_DATA);

  // Toggle button active classes
  const btnBefore = document.getElementById("perf-btn-before");
  const btnAfter = document.getElementById("perf-btn-after");
  if (btnBefore) btnBefore.classList.toggle("active", isBefore);
  if (btnAfter) btnAfter.classList.toggle("active", !isBefore);

  // Status banner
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

  // Header Title & Badge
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

  // 1. Gauge: Dev Workload Share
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

  // 2. Gauge: Single gcc vs rsyslogd Weight Ratio (scale up to 15x)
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

  // 3. Gauge: Single gcc Task Share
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

  // 4. Gauge: Background Daemon Share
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

  // Timeslice bar (exact W_i / sum(W) across a 100ms window)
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

  // Render Table
  renderPerformanceMatrix(model.rows);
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
        <td class="mono" style="font-weight: 700; color: ${isElevated ? '#34d399' : (isThrottled ? '#94a3b8' : '#fca5a5')}">${row.sharePct.toFixed(1)}%</td>
        <td><span style="font-size: 0.78rem; font-weight: 600; color: ${statusColor};">${escapeHtml(row.status)}</span></td>
      </tr>
    `;
  }).join("");
}

// Client-side CFS Policy Transition Walkthrough (NOT a live compiler benchmark)
function runLiveBenchmarkSimulation() {
  const tabBtn = document.querySelector('[data-tab="benchmark-tab"]');
  if (tabBtn) tabBtn.click();
  const el = document.getElementById("perf-sim-anchor");
  if (el) el.scrollIntoView({ behavior: "smooth" });
  startSimulatedBenchmarkRun();
}

let isSimRunning = false;
function startSimulatedBenchmarkRun() {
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
    { p: 100, msg: `[Done] Theoretical gcc:rsyslogd weight ratio = ${after.gccToBgRatio.toFixed(2)}x. (Run bench/ or docs/testing.md for real timing.)` }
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

      if (step.p >= 75) {
        setPerformanceMode("after");
      }

      currentStep++;
    } else {
      clearInterval(interval);
      isSimRunning = false;
      if (btn) btn.disabled = false;
      if (statusText) statusText.textContent = `Status: Policy Walkthrough Complete (gcc:rsyslogd = ${after.gccToBgRatio.toFixed(2)}x weight ratio)`;
    }
  }, 550);
}

window.setPerformanceMode = setPerformanceMode;
window.runLiveBenchmarkSimulation = runLiveBenchmarkSimulation;
window.startSimulatedBenchmarkRun = startSimulatedBenchmarkRun;

// Initialize performance mode to 'before'
setPerformanceMode("before");

// Initialization
fetchData();
startAutoRefresh();
