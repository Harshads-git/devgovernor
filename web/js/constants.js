/**
 * DevGovernor — Shared Constants, CFS Weight Table & Formatting Helpers
 */

// Embedded fallback dataset (used only if both live API and ./data/*.sample.* fail)
export const EMBEDDED_SAMPLE_DATA = {
  schema_version: 1,
  timestamp: new Date().toISOString(),
  sampling_interval_seconds: 1.0,
  process_count: 8,
  processes: [
    { pid: 1105, ppid: 1042, name: "gcc", state: "R", cpu_percent: 88.2, memory_mb: 94.6, nice_value: 0, workload_category: "build_process" },
    { pid: 1250, ppid: 1000, name: "python3", state: "S", cpu_percent: 24.0, memory_mb: 120.5, nice_value: 0, workload_category: "development_server" },
    { pid: 1042, ppid: 1000, name: "code", state: "S", cpu_percent: 14.5, memory_mb: 182.4, nice_value: 0, workload_category: "development_tool" },
    { pid: 1340, ppid: 1000, name: "node", state: "S", cpu_percent: 8.5, memory_mb: 210.0, nice_value: 0, workload_category: "development_server" },
    { pid: 1106, ppid: 1042, name: "make", state: "S", cpu_percent: 2.1, memory_mb: 14.2, nice_value: 0, workload_category: "build_process" },
    { pid: 512,  ppid: 1,    name: "rsyslogd", state: "S", cpu_percent: 0.2, memory_mb: 8.9, nice_value: 5, workload_category: "background_process" },
    { pid: 1,    ppid: 0,    name: "systemd", state: "S", cpu_percent: 0.1, memory_mb: 12.8, nice_value: 0, workload_category: "background_process" },
    { pid: 450,  ppid: 1,    name: "cron", state: "S", cpu_percent: 0.0, memory_mb: 4.1, nice_value: 0, workload_category: "background_process" }
  ]
};

// Exact Linux Kernel sched_prio_to_weight[40] table (kernel/sched/core.c)
export const CFS_WEIGHT_TABLE = {
  "-20": 88761, "-19": 71755, "-18": 56483, "-17": 46273, "-16": 36291,
  "-15": 29154, "-14": 23254, "-13": 18705, "-12": 14949, "-11": 11916,
  "-10": 9548,  "-9": 7620,   "-8": 6100,   "-7": 4904,   "-6": 3906,
  "-5": 3121,   "-4": 2501,   "-3": 1991,   "-2": 1586,   "-1": 1277,
  "0": 1024,    "1": 820,     "2": 655,     "3": 526,     "4": 423,
  "5": 335,     "6": 272,     "7": 215,     "8": 172,     "9": 137,
  "10": 110,    "11": 87,     "12": 70,     "13": 56,     "14": 45,
  "15": 36,     "16": 29,     "17": 23,     "18": 18,     "19": 15
};

export const DEV_CATEGORIES = new Set([
  "build_process",
  "development_tool",
  "development_server"
]);

export const GAUGE_CIRCUMFERENCE = 302;

export const APP_NAME_MAP = {
  // Developer Tools & Editors
  code: "Visual Studio Code",
  vscode: "Visual Studio Code",
  "code-server": "Visual Studio Code (WSL Remote Server)",
  "vscode-server": "Visual Studio Code (WSL Remote Server)",
  "code-ext-host": "Visual Studio Code (Extension Host)",
  "code-filewatch": "Visual Studio Code (File Watcher)",
  "code-agent": "Visual Studio Code (Agent Host)",
  "copilot-runtime": "GitHub Copilot (AI Runtime)",
  "copilot-agent": "GitHub Copilot Agent",
  cursor: "Cursor AI Code Editor",
  "cursor-server": "Cursor AI (WSL Remote Server)",
  nvim: "Neovim Text Editor",
  vim: "Vim Text Editor",
  emacs: "GNU Emacs Editor",
  nano: "GNU Nano Terminal Editor",
  bash: "GNU Bourne-Again Shell (Bash)",
  zsh: "Z Shell (Zsh)",
  fish: "Friendly Interactive Shell (Fish)",
  sh: "POSIX Shell",
  tmux: "Tmux Terminal Multiplexer",
  screen: "GNU Screen Window Manager",
  git: "Git Version Control System",
  gdb: "GNU Project Debugger (GDB)",
  valgrind: "Valgrind Memory Profiler",
  strace: "System Call Diagnostic Tracer",
  htop: "Htop Interactive Process Viewer",
  top: "Top Process Monitor",
  clangd: "Clangd Language Server",

  // Build Systems & Compilers
  gcc: "GNU C Compiler (GCC)",
  "g++": "GNU C++ Compiler (G++)",
  clang: "LLVM Clang C Compiler",
  "clang++": "LLVM Clang C++ Compiler",
  cc1: "GCC C Compiler Core",
  cc1plus: "GCC C++ Compiler Core",
  as: "GNU Assembler (gas)",
  ld: "GNU Binary Linker (ld)",
  make: "GNU Make Build System",
  cmake: "CMake Meta-Build System",
  ninja: "Ninja High-Speed Build Engine",
  rustc: "Rust Language Compiler",
  cargo: "Rust Cargo Package Manager",
  mvn: "Apache Maven Java Build Tool",
  gradle: "Gradle Build System",
  javac: "Java Standard Compiler",
  tsc: "TypeScript Compiler",

  // Dev Servers & Runtimes
  node: "Node.js JavaScript Runtime",
  python: "Python 3 Runtime",
  python3: "Python 3 Runtime",
  uvicorn: "Uvicorn ASGI Web Server",
  gunicorn: "Gunicorn WSGI Web Server",
  flask: "Flask Web Application",
  django: "Django Web Framework",
  ruby: "Ruby Programming Runtime",
  rails: "Ruby on Rails Server",
  java: "Java Virtual Machine (JVM)",
  go: "Go Programming Language Toolchain",
  vite: "Vite Frontend Dev Server",
  webpack: "Webpack Asset Bundler",
  docker: "Docker Container Engine",
  dockerd: "Docker Daemon",
  containerd: "Containerd Container Runtime",

  // System & Background Daemons
  systemd: "Systemd Linux Init Manager",
  init: "Linux Init Process",
  "systemd-journal": "Systemd Journal Logging Daemon",
  "systemd-udevd": "Kernel Device Event Manager (udev)",
  "systemd-resolve": "Systemd Network DNS Resolver",
  "systemd-timesyn": "Network Time Sync Daemon (timesyncd)",
  "systemd-logind": "Systemd User Login Manager",
  cron: "Cron Scheduled Job Daemon",
  "dbus-daemon": "D-Bus System Message Broker",
  rsyslogd: "Rsyslog System Logger",
  sshd: "OpenSSH Secure Shell Daemon",
  snapd: "Snap Package Manager Daemon",
  pulseaudio: "PulseAudio Sound Server",
  pipewire: "PipeWire Multimedia Router",
  sleep: "POSIX Sleep Delay Utility",
  wslservice: "Windows Subsystem for Linux (WSL)",
  agetty: "Linux TTY Terminal Login",
  "unattended-upgr": "Ubuntu Automatic Security Upgrades",

  // Generic thread names (real VS Code processes are disambiguated by monitor.c via cmdline)
  mainthread: "Runtime Main Thread (MainThread)"
};

export function getFriendlyAppName(rawName) {
  if (!rawName) return "Unknown Application";
  const lower = rawName.toLowerCase().trim();

  if (APP_NAME_MAP[lower]) return APP_NAME_MAP[lower];

  if (lower.startsWith("code-ext") || lower.includes("extensionhost")) {
    return "Visual Studio Code (Extension Host)";
  }
  if (lower.startsWith("code-filewatch") || lower.includes("filewatcher")) {
    return "Visual Studio Code (File Watcher)";
  }
  if (lower.startsWith("code-agent") || lower.includes("agenthost")) {
    return "Visual Studio Code (Agent Host)";
  }
  if (lower.startsWith("code-server") || lower.startsWith("vscode-server")) {
    return "Visual Studio Code (WSL Remote Server)";
  }
  if (lower.startsWith("copilot")) {
    return "GitHub Copilot (AI Runtime)";
  }
  if (lower.startsWith("python")) return `Python Application (${rawName})`;
  if (lower.startsWith("node")) return `Node.js Service (${rawName})`;
  if (lower.startsWith("systemd-")) return `Systemd ${rawName.replace("systemd-", "").toUpperCase()} Service`;
  if (lower.startsWith("(udev-")) return "Kernel Udev Device Worker";
  if (lower.startsWith("gcc") || lower.startsWith("clang")) return `C/C++ Compiler (${rawName})`;
  if (lower.startsWith("make") || lower.startsWith("ninja")) return `Build Tool (${rawName})`;

  return rawName.charAt(0).toUpperCase() + rawName.slice(1) + " Process";
}

export function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
