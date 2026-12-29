/**
 * ============================================================================
 * DevGovernor — Linux Process Monitor (Module 1)
 * ============================================================================
 * Student 1: Process Monitoring and Workload Intelligence
 *
 * Course: Operating Systems Lab (B.Tech IT)
 *
 * Purpose:
 *   Scans Linux /proc pseudo-filesystem to collect live process metrics:
 *     - PID & PPID
 *     - Process Name & State
 *     - Nice value (Scheduling priority)
 *     - Memory Resident Set Size (VmRSS in MB)
 *     - CPU utilization percentage (via two-point sampling of utime + stime)
 *     - Transparent workload category classification
 *   Exports valid JSON conforming to shared/schema.json.
 *
 * Key OS Concepts Demonstrated:
 *   1. /proc pseudo-filesystem: Virtual kernel interface presenting process state.
 *   2. Process Control Block (PCB) attributes: PID, PPID, execution states (R, S, D, Z).
 *   3. Scheduling Priorities: Linux nice values (-20 to 19).
 *   4. Memory Management: Virtual memory vs. Resident Set Size (RSS).
 *   5. CPU Time Accounting: User time (utime) and Kernel/System time (stime) in clock ticks.
 *   6. Robust Error Handling: Ephemeral process handling (processes terminating during scan).
 * ============================================================================
 */

#define _GNU_SOURCE
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <dirent.h>
#include <ctype.h>
#include <unistd.h>
#include <errno.h>
#include <time.h>
#include <sys/resource.h>
#include <sys/stat.h>
#include <signal.h>
#include <stdint.h>
#include <limits.h>

#include "proc_util.h"
#include "json_util.h"

#define INITIAL_PROC_CAPACITY 256
#define MAX_PROC_HARD_LIMIT (1 << 20) /* Safety cap against runaway allocation */
#define MAX_NAME_LEN DEVGOV_MAX_NAME_LEN
#define MAX_PATH_LEN DEVGOV_MAX_PATH_LEN
#define DEFAULT_INTERVAL_SEC 1
#define DEFAULT_SAMPLE_DELAY_MS 200

/* Global termination flag for graceful shutdown on SIGINT / SIGTERM */
static volatile sig_atomic_t keep_running = 1;

static void handle_signal(int sig) {
    (void)sig;
    keep_running = 0;
}

static int install_signal_handlers(void) {
    struct sigaction sa;
    memset(&sa, 0, sizeof(sa));
    sa.sa_handler = handle_signal;
    sigemptyset(&sa.sa_mask);
    sa.sa_flags = 0; /* Do not set SA_RESTART so sleep() exits promptly on signal */

    if (sigaction(SIGINT, &sa, NULL) != 0) return -1;
    if (sigaction(SIGTERM, &sa, NULL) != 0) return -1;
    return 0;
}

/* Data structure representing a single process snapshot */
typedef struct {
    int pid;
    int ppid;
    char name[MAX_NAME_LEN];
    char state[16];
    int nice_value;
    double memory_mb;
    int memory_available;     /* 1 if RSS was readable, 0 otherwise */
    double pss_mb;
    int pss_available;        /* 1 if smaps_rollup Pss was read (--with-pss) */
    unsigned long utime;      /* user mode CPU ticks (stat field 14) */
    unsigned long stime;      /* kernel mode CPU ticks (stat field 15) */
    long num_threads;         /* thread count (stat field 20) */
    int threads_available;    /* 1 if num_threads was readable */
    unsigned long long starttime; /* boot-relative start ticks (stat field 22) */
    int starttime_available;  /* 1 if starttime was readable (PID reuse guard) */
    unsigned long long vol_ctxt_switches;
    unsigned long long nonvol_ctxt_switches;
    int vol_ctxt_available;
    int nonvol_ctxt_available;
    char cgroup[DEVGOV_MAX_CGROUP_LEN];
    int cgroup_available;
    DevGovProcIo io;
    double cpu_percent;
    int cpu_available;        /* 1 if CPU delta was calculated, 0 otherwise */
    char workload_category[32];
} ProcessInfo;

/* Growable list of ProcessInfo entries (avoids fixed 4096-process truncation) */
typedef struct {
    ProcessInfo *items;
    size_t count;
    size_t capacity;
} ProcessList;

static int proc_list_init(ProcessList *list, size_t initial_cap) {
    list->items = calloc(initial_cap, sizeof(ProcessInfo));
    if (!list->items) {
        list->count = 0;
        list->capacity = 0;
        return -1;
    }
    list->count = 0;
    list->capacity = initial_cap;
    return 0;
}

static void proc_list_free(ProcessList *list) {
    free(list->items);
    list->items = NULL;
    list->count = 0;
    list->capacity = 0;
}

static ProcessInfo *proc_list_push_slot(ProcessList *list) {
    if (list->count >= list->capacity) {
        if (list->capacity >= MAX_PROC_HARD_LIMIT) {
            return NULL;
        }
        size_t new_cap = list->capacity > 0 ? list->capacity * 2 : INITIAL_PROC_CAPACITY;
        if (new_cap > MAX_PROC_HARD_LIMIT) {
            new_cap = MAX_PROC_HARD_LIMIT;
        }
        if (new_cap > SIZE_MAX / sizeof(ProcessInfo)) {
            return NULL;
        }
        ProcessInfo *grown = realloc(list->items, new_cap * sizeof(ProcessInfo));
        if (!grown) {
            return NULL;
        }
        list->items = grown;
        list->capacity = new_cap;
    }
    ProcessInfo *slot = &list->items[list->count];
    memset(slot, 0, sizeof(ProcessInfo));
    return slot;
}

static int matches_exact_list(const char *lower, const char *const *names) {
    for (int i = 0; names[i] != NULL; i++) {
        if (strcmp(lower, names[i]) == 0) return 1;
    }
    return 0;
}

/* Match exact name or versioned/delimited variant (e.g. gcc-13, python3.12, code-server)
 * without triggering false substring collisions like "as" in "bash" or "ld" in "journald". */
static int matches_prefix_list(const char *lower, const char *const *prefixes) {
    for (int i = 0; prefixes[i] != NULL; i++) {
        size_t len = strlen(prefixes[i]);
        if (strncmp(lower, prefixes[i], len) == 0) {
            unsigned char next = (unsigned char)lower[len];
            if (next == '\0' || next == '-' || next == '.' || next == '_' ||
                next == '+' || isdigit(next)) {
                return 1;
            }
        }
    }
    return 0;
}

/* Heuristic Workload Classifier
 * Uses exact-token and versioned-prefix matching instead of raw strstr() to avoid
 * substring collisions (e.g. "as" matching "bash", "ld" matching "systemd-journald",
 * "go" matching "google-chrome", or "code" matching "codec").
 * Note: This is a transparent heuristic classification, not a kernel-level guarantee.
 */
static void classify_workload(const char *name, char *category_out, size_t out_len) {
    if (!name || name[0] == '\0') {
        snprintf(category_out, out_len, "system_or_unknown");
        return;
    }

    char lower[MAX_NAME_LEN];
    size_t i = 0;
    for (; name[i] && i < sizeof(lower) - 1; i++) {
        lower[i] = (char)tolower((unsigned char)name[i]);
    }
    lower[i] = '\0';

    /* 1. Build Processes (compilers, linkers, assemblers, build runners) */
    static const char *const build_exact[] = {
        "as", "ld", "ar", "nm", "ranlib", "objdump", "strip",
        "cc", "c++", "cc1", "cc1plus", "collect2", "cpp",
        "make", "gmake", "cmake", "ninja", "meson", "bazel",
        "gradle", "mvn", "rustc", "javac", "tsc", "esbuild",
        "cargo", "lld", "gold", NULL
    };
    static const char *const build_prefixes[] = {
        "gcc", "g++", "clang", "ld", "make", "cmake", "ninja",
        "rustc", "cargo", "cc1", NULL
    };
    /* Note: clangd is an interactive language server, not a build job */
    if (strcmp(lower, "clangd") != 0 &&
        (matches_exact_list(lower, build_exact) ||
         matches_prefix_list(lower, build_prefixes))) {
        snprintf(category_out, out_len, "build_process");
        return;
    }

    /* 2. Development Servers and Runtimes */
    static const char *const server_exact[] = {
        "node", "nodejs", "deno", "bun", "uvicorn", "gunicorn",
        "flask", "django", "ruby", "rails", "java", "go",
        "vite", "webpack", "next", "nuxt", "nodemon", "tsserver",
        "pytest", NULL
    };
    static const char *const server_prefixes[] = {
        "python", "node", "uvicorn", "gunicorn", "ruby", "java",
        "go", "vite", "webpack", "php", NULL
    };
    if (matches_exact_list(lower, server_exact) ||
        matches_prefix_list(lower, server_prefixes)) {
        snprintf(category_out, out_len, "development_server");
        return;
    }

    /* 3. Development Tools and Interactive Editors/Shells */
    static const char *const tool_exact[] = {
        "code", "vscode", "cursor", "clangd", "nvim", "vim", "vi",
        "emacs", "nano", "git", "gdb", "lldb", "valgrind", "strace",
        "bash", "zsh", "fish", "sh", "dash", "ash", "tmux", "screen",
        "htop", "top", NULL
    };
    static const char *const tool_prefixes[] = {
        "code", "vscode", "cursor", "copilot", "nvim", "vim",
        "emacs", "git", "gdb", "lldb", "bash", "zsh", "fish", NULL
    };
    if (matches_exact_list(lower, tool_exact) ||
        matches_prefix_list(lower, tool_prefixes)) {
        snprintf(category_out, out_len, "development_tool");
        return;
    }

    /* 4. Background and Daemon Services */
    static const char *const bg_exact[] = {
        "systemd", "init", "cron", "crond", "rsyslogd", "dbus-daemon",
        "snapd", "sshd", "pulseaudio", "pipewire", "sleep",
        "wslservice", "agetty", "unattended-upgr", "tracker-miner-f",
        "tracker-miner-fs", NULL
    };
    static const char *const bg_prefixes[] = {
        "systemd", "dbus", "rsyslog", "snapd", "pulseaudio",
        "pipewire", "wsl", "cron", NULL
    };
    if (matches_exact_list(lower, bg_exact) ||
        matches_prefix_list(lower, bg_prefixes)) {
        snprintf(category_out, out_len, "background_process");
        return;
    }

    /* 5. Default Fallback */
    snprintf(category_out, out_len, "system_or_unknown");
}

/* Helper to check if a directory entry name is purely numeric (a PID) */
static int is_pid_dir(const char *name) {
    if (!name || *name == '\0') return 0;
    for (const char *p = name; *p; p++) {
        if (!isdigit((unsigned char)*p)) return 0;
    }
    return 1;
}

/* Inspect /proc/[pid]/cmdline to disambiguate generic runtime/thread names (like Node.js MainThread for VS Code) */
static void refine_process_name(int pid, char *name_out, size_t name_len) {
    char path[MAX_PATH_LEN];
    snprintf(path, sizeof(path), "/proc/%d/cmdline", pid);

    FILE *f = fopen(path, "r");
    if (!f) return;

    char cmdline[1024];
    size_t n = fread(cmdline, 1, sizeof(cmdline) - 1, f);
    fclose(f);

    if (n == 0) return;
    cmdline[n] = '\0';

    /* Convert null delimiters to spaces */
    for (size_t i = 0; i < n; i++) {
        if (cmdline[i] == '\0') cmdline[i] = ' ';
    }

    char lower[1024];
    size_t i = 0;
    for (; cmdline[i] && i < sizeof(lower) - 1; i++) {
        lower[i] = (char)tolower((unsigned char)cmdline[i]);
    }
    lower[i] = '\0';

    /* Detect VS Code Remote Server / extensions in WSL */
    if (strstr(lower, ".vscode-server") || strstr(lower, "code-server") || strstr(lower, "ms-vscode") || strstr(lower, "vscode")) {
        if (strstr(lower, "extensionhost")) {
            snprintf(name_out, name_len, "code-ext-host");
        } else if (strstr(lower, "filewatcher")) {
            snprintf(name_out, name_len, "code-filewatch");
        } else if (strstr(lower, "agenthost")) {
            snprintf(name_out, name_len, "code-agent");
        } else if (strstr(lower, "copilot")) {
            snprintf(name_out, name_len, "copilot-agent");
        } else {
            snprintf(name_out, name_len, "code-server");
        }
        return;
    }

    /* Detect Cursor AI editor in WSL */
    if (strstr(lower, ".cursor-server") || strstr(lower, "cursor-server")) {
        snprintf(name_out, name_len, "cursor-server");
        return;
    }
}

/* Read process status via shared common/proc_util and apply monitor-specific
 * runtime disambiguation (e.g. Node.js MainThread for VS Code in WSL).
 */
static int read_proc_status(int pid, DevGovProcStatus *status_out) {
    if (devgov_read_proc_status(pid, status_out) != 0) {
        return -1;
    }

    if (strcmp(status_out->name, "MainThread") == 0 ||
        strcmp(status_out->name, "node") == 0 ||
        strcmp(status_out->name, "sh") == 0) {
        refine_process_name(pid, status_out->name, sizeof(status_out->name));
    }

    return 0;
}


/* Read CPU ticks (utime, stime), thread count, and starttime from /proc/[pid]/stat
 * Format: pid (comm) state(3) ppid(4) ... utime(14) stime(15) ...
 *         num_threads(20) itrealvalue(21) starttime(22) ...
 * Because 'comm' can contain spaces and parentheses, we locate the last ')'
 * and parse the fields after it.
 */
static int read_proc_stat_fields(int pid,
                                 unsigned long *utime_out,
                                 unsigned long *stime_out,
                                 long *num_threads_out,
                                 int *threads_avail_out,
                                 unsigned long long *starttime_out,
                                 int *starttime_avail_out) {
    char path[MAX_PATH_LEN];
    snprintf(path, sizeof(path), "/proc/%d/stat", pid);

    FILE *f = fopen(path, "r");
    if (!f) return -1;

    char buffer[2048];
    if (!fgets(buffer, sizeof(buffer), f)) {
        fclose(f);
        return -1;
    }
    fclose(f);

    /* Find closing parenthesis */
    char *closing_paren = strrchr(buffer, ')');
    if (!closing_paren) return -1;

    /* Scan fields starting right after ") " (field 3 through field 22) */
    char state_char;
    int ppid, pgrp, session, tty_nr, tpgid;
    unsigned int flags;
    unsigned long minflt, cminflt, majflt, cmajflt;
    unsigned long utime = 0, stime = 0;
    long cutime = 0, cstime = 0, priority = 0, nice = 0;
    long num_threads = 0, itrealvalue = 0;
    unsigned long long starttime = 0;

    int scanned = sscanf(closing_paren + 2,
                         "%c %d %d %d %d %d %u %lu %lu %lu %lu %lu %lu "
                         "%ld %ld %ld %ld %ld %ld %llu",
                         &state_char, &ppid, &pgrp, &session, &tty_nr, &tpgid,
                         &flags, &minflt, &cminflt, &majflt, &cmajflt,
                         &utime, &stime,
                         &cutime, &cstime, &priority, &nice,
                         &num_threads, &itrealvalue, &starttime);

    if (scanned >= 13) {
        *utime_out = utime;
        *stime_out = stime;
        if (scanned >= 18 && num_threads > 0) {
            *num_threads_out = num_threads;
            *threads_avail_out = 1;
        } else {
            *num_threads_out = 0;
            *threads_avail_out = 0;
        }
        if (scanned >= 20) {
            *starttime_out = starttime;
            *starttime_avail_out = 1;
        } else {
            *starttime_out = 0;
            *starttime_avail_out = 0;
        }
        return 0;
    }

    return -1;
}

/* Scan all processes currently running in /proc into a dynamic ProcessList */
static int scan_all_processes(ProcessList *list, int with_pss) {
    DIR *dir = opendir("/proc");
    if (!dir) {
        fprintf(stderr, "Error opening /proc: %s\n", strerror(errno));
        return -1;
    }

    list->count = 0;
    struct dirent *entry;

    while ((entry = readdir(dir)) != NULL) {
        if (!is_pid_dir(entry->d_name)) continue;

        errno = 0;
        char *endptr = NULL;
        long pid_long = strtol(entry->d_name, &endptr, 10);
        if (errno != 0 || endptr == entry->d_name || *endptr != '\0' ||
            pid_long <= 0 || pid_long > INT_MAX) {
            continue;
        }
        int pid = (int)pid_long;

        DevGovProcStatus status;

        /* 1. Read /proc/[pid]/status before reserving a slot */
        if (read_proc_status(pid, &status) != 0) {
            /* Process disappeared or inaccessible; safely skip */
            continue;
        }

        ProcessInfo *p = proc_list_push_slot(list);
        if (!p) {
            fprintf(stderr, "Warning: process buffer reached limit (%zu entries)\n",
                    list->capacity);
            break;
        }

        p->pid = pid;
        p->ppid = status.ppid;
        devgov_copy_str(p->name, sizeof(p->name), status.name);
        devgov_copy_str(p->state, sizeof(p->state), status.state);
        p->memory_mb = status.memory_mb;
        p->memory_available = status.memory_available;
        p->vol_ctxt_switches = status.voluntary_ctxt_switches;
        p->nonvol_ctxt_switches = status.nonvoluntary_ctxt_switches;
        p->vol_ctxt_available = status.vol_ctxt_available;
        p->nonvol_ctxt_available = status.nonvol_ctxt_available;

        /* 1b. Read cgroup v2 path & per-process I/O stats (gracefully optional) */
        p->cgroup_available =
            (devgov_read_proc_cgroup(pid, p->cgroup, sizeof(p->cgroup)) == 0);
        devgov_read_proc_io(pid, &p->io);

        /* 1c. Opt-in Proportional Set Size via smaps_rollup (--with-pss) */
        if (with_pss) {
            p->pss_available = (devgov_read_proc_pss_mb(pid, &p->pss_mb) == 0);
        } else {
            p->pss_available = 0;
            p->pss_mb = 0.0;
        }

        /* 2. Read Nice Value via shared helper (clears errno before getpriority) */
        int nice = 0;
        p->nice_value = (devgov_read_proc_nice(pid, &nice) == 0) ? nice : 0;

        /* 3. Read CPU ticks, thread count, and starttime (for PID-reuse guard) */
        if (read_proc_stat_fields(pid, &p->utime, &p->stime,
                                  &p->num_threads, &p->threads_available,
                                  &p->starttime, &p->starttime_available) == 0) {
            p->cpu_available = 1;
        } else {
            p->cpu_available = 0;
            p->utime = 0;
            p->stime = 0;
            p->threads_available = 0;
            p->starttime_available = 0;
        }

        /* 4. Heuristic classification */
        classify_workload(p->name, p->workload_category, sizeof(p->workload_category));

        list->count++;
    }

    closedir(dir);
    return (int)list->count;
}

/* Open-addressing hash map helper for O(1) PID -> ProcessInfo index lookup */
static inline size_t hash_pid(int pid, size_t mask) {
    uint32_t x = (uint32_t)pid * 2654435761u;
    return (size_t)x & mask;
}

/* Calculate CPU utilization across two sampling points in O(n) average time.
 * Formula:
 *   delta_ticks = (utime2 + stime2) - (utime1 + stime1)
 *   elapsed_seconds = wall-clock time difference
 *   cpu_percent = (delta_ticks / sysconf(_SC_CLK_TCK)) / elapsed_seconds * 100.0
 */
static void calculate_cpu_usage(const ProcessList *sample1,
                                ProcessList *sample2,
                                double elapsed_seconds) {
    long clk_tck = sysconf(_SC_CLK_TCK);
    if (clk_tck <= 0) clk_tck = 100; /* Standard Linux default is 100Hz */
    if (elapsed_seconds <= 0.0) elapsed_seconds = 0.001;

    /* Reset CPU availability for all entries in sample2 */
    for (size_t i = 0; i < sample2->count; i++) {
        sample2->items[i].cpu_percent = 0.0;
        sample2->items[i].cpu_available = 0;
    }

    if (sample1->count == 0 || sample2->count == 0) {
        return;
    }

    /* Build power-of-two open-addressing hash table over sample1 (load <= 0.5) */
    size_t table_cap = 16;
    while (table_cap < sample1->count * 2) {
        table_cap <<= 1;
    }
    size_t mask = table_cap - 1;

    size_t *slots = malloc(table_cap * sizeof(size_t));
    if (slots) {
        for (size_t i = 0; i < table_cap; i++) {
            slots[i] = SIZE_MAX;
        }
        for (size_t i = 0; i < sample1->count; i++) {
            size_t idx = hash_pid(sample1->items[i].pid, mask);
            while (slots[idx] != SIZE_MAX) {
                idx = (idx + 1) & mask;
            }
            slots[idx] = i;
        }
    }

    for (size_t i = 0; i < sample2->count; i++) {
        ProcessInfo *p2 = &sample2->items[i];
        const ProcessInfo *p1 = NULL;

        if (slots) {
            size_t idx = hash_pid(p2->pid, mask);
            while (slots[idx] != SIZE_MAX) {
                const ProcessInfo *cand = &sample1->items[slots[idx]];
                if (cand->pid == p2->pid) {
                    p1 = cand;
                    break;
                }
                idx = (idx + 1) & mask;
            }
        } else {
            /* Graceful O(n^2) fallback only if hash table allocation failed */
            for (size_t j = 0; j < sample1->count; j++) {
                if (sample1->items[j].pid == p2->pid) {
                    p1 = &sample1->items[j];
                    break;
                }
            }
        }

        if (!p1) continue;

        /* Guard against PID reuse between samples via starttime (stat field 22) */
        if (p1->starttime_available && p2->starttime_available &&
            p1->starttime != p2->starttime) {
            continue;
        }

        unsigned long total_ticks1 = p1->utime + p1->stime;
        unsigned long total_ticks2 = p2->utime + p2->stime;
        if (total_ticks2 >= total_ticks1) {
            unsigned long delta_ticks = total_ticks2 - total_ticks1;
            double usage = ((double)delta_ticks / (double)clk_tck) / elapsed_seconds * 100.0;
            if (usage < 0.0) usage = 0.0;
            p2->cpu_percent = usage;
            p2->cpu_available = 1;
        }
    }

    free(slots);
}

static void write_psi_metric_json(FILE *f, const DevGovPsiMetric *m) {
    if (!m->available) {
        fprintf(f, "null");
        return;
    }
    fprintf(f,
            "{\"avg10\": %.2f, \"avg60\": %.2f, \"avg300\": %.2f, \"total_us\": %llu}",
            m->avg10, m->avg60, m->avg300, m->total_us);
}

static void write_psi_resource_json(FILE *f, const char *name, const DevGovPsiResource *r, int comma) {
    if (!r->available) {
        fprintf(f, "    \"%s\": null%s\n", name, comma ? "," : "");
        return;
    }
    fprintf(f, "    \"%s\": {\"some\": ", name);
    write_psi_metric_json(f, &r->some);
    fprintf(f, ", \"full\": ");
    write_psi_metric_json(f, &r->full);
    fprintf(f, "}%s\n", comma ? "," : "");
}

/* Durably & atomically write JSON snapshot conforming to shared/schema.json.
 * Writes to <output_path>.tmp, checks ferror()/fflush()/fsync()/fclose(),
 * and only then calls POSIX rename(). On any error, removes the .tmp file.
 */
static int export_json_snapshot(const char *output_path, const ProcessList *procs,
                                double sample_interval, const DevGovPsiSnapshot *psi) {
    char tmp_path[MAX_PATH_LEN + 16];
    int path_len = snprintf(tmp_path, sizeof(tmp_path), "%s.tmp", output_path);
    if (path_len < 0 || (size_t)path_len >= sizeof(tmp_path)) {
        fprintf(stderr, "Error: output path too long: %s\n", output_path);
        return -1;
    }

    FILE *f = fopen(tmp_path, "w");
    if (!f) {
        fprintf(stderr, "Error creating output file %s: %s\n", tmp_path, strerror(errno));
        return -1;
    }

    /* Generate ISO-8601 UTC timestamp */
    char time_str[64];
    if (devgov_format_utc_iso8601(time_str, sizeof(time_str)) != 0) {
        devgov_copy_str(time_str, sizeof(time_str), "1970-01-01T00:00:00Z");
    }

    /* Write JSON header */
    fprintf(f, "{\n");
    fprintf(f, "  \"schema_version\": 1,\n");
    fprintf(f, "  \"timestamp\": \"%s\",\n", time_str);
    fprintf(f, "  \"sampling_interval_seconds\": %.2f,\n", sample_interval);
    fprintf(f, "  \"process_count\": %zu,\n", procs->count);
    if (psi && psi->available) {
        fprintf(f, "  \"pressure\": {\n");
        write_psi_resource_json(f, "cpu", &psi->cpu, 1);
        write_psi_resource_json(f, "memory", &psi->memory, 1);
        write_psi_resource_json(f, "io", &psi->io, 0);
        fprintf(f, "  },\n");
    } else {
        fprintf(f, "  \"pressure\": null,\n");
    }
    fprintf(f, "  \"processes\": [\n");

    for (size_t i = 0; i < procs->count; i++) {
        const ProcessInfo *p = &procs->items[i];

        fprintf(f, "    {\n");
        fprintf(f, "      \"pid\": %d,\n", p->pid);
        fprintf(f, "      \"ppid\": %d,\n", p->ppid);
        fprintf(f, "      \"name\": ");
        devgov_json_write_string(f, p->name);
        fprintf(f, ",\n");
        fprintf(f, "      \"state\": ");
        devgov_json_write_string(f, p->state);
        fprintf(f, ",\n");

        if (p->cpu_available) {
            fprintf(f, "      \"cpu_percent\": %.1f,\n", p->cpu_percent);
        } else {
            fprintf(f, "      \"cpu_percent\": null,\n");
        }

        if (p->memory_available) {
            fprintf(f, "      \"memory_mb\": %.1f,\n", p->memory_mb);
        } else {
            fprintf(f, "      \"memory_mb\": null,\n");
        }
        if (p->pss_available) {
            fprintf(f, "      \"pss_mb\": %.1f,\n", p->pss_mb);
        } else {
            fprintf(f, "      \"pss_mb\": null,\n");
        }

        fprintf(f, "      \"nice_value\": %d,\n", p->nice_value);
        if (p->threads_available) {
            fprintf(f, "      \"num_threads\": %ld,\n", p->num_threads);
        } else {
            fprintf(f, "      \"num_threads\": null,\n");
        }
        if (p->starttime_available) {
            fprintf(f, "      \"starttime_ticks\": %llu,\n", p->starttime);
        } else {
            fprintf(f, "      \"starttime_ticks\": null,\n");
        }
        if (p->vol_ctxt_available) {
            fprintf(f, "      \"voluntary_ctxt_switches\": %llu,\n", p->vol_ctxt_switches);
        } else {
            fprintf(f, "      \"voluntary_ctxt_switches\": null,\n");
        }
        if (p->nonvol_ctxt_available) {
            fprintf(f, "      \"nonvoluntary_ctxt_switches\": %llu,\n", p->nonvol_ctxt_switches);
        } else {
            fprintf(f, "      \"nonvoluntary_ctxt_switches\": null,\n");
        }
        if (p->cgroup_available) {
            fprintf(f, "      \"cgroup\": ");
            devgov_json_write_string(f, p->cgroup);
            fprintf(f, ",\n");
        } else {
            fprintf(f, "      \"cgroup\": null,\n");
        }
        if (p->io.available) {
            fprintf(f,
                    "      \"io\": {\"rchar\": %llu, \"wchar\": %llu, \"read_bytes\": %llu, \"write_bytes\": %llu},\n",
                    p->io.rchar, p->io.wchar, p->io.read_bytes, p->io.write_bytes);
        } else {
            fprintf(f, "      \"io\": null,\n");
        }
        fprintf(f, "      \"workload_category\": \"%s\"\n", p->workload_category);

        if (i + 1 < procs->count) {
            fprintf(f, "    },\n");
        } else {
            fprintf(f, "    }\n");
        }
    }

    fprintf(f, "  ]\n");
    fprintf(f, "}\n");

    int write_err = ferror(f);
    if (write_err) {
        fprintf(stderr, "Error writing snapshot data to %s\n", tmp_path);
        fclose(f);
        unlink(tmp_path);
        return -1;
    }

    if (fflush(f) != 0) {
        fprintf(stderr, "Error flushing %s: %s\n", tmp_path, strerror(errno));
        fclose(f);
        unlink(tmp_path);
        return -1;
    }

    if (fsync(fileno(f)) != 0 && errno != EINVAL && errno != EROFS) {
        fprintf(stderr, "Error syncing %s to disk: %s\n", tmp_path, strerror(errno));
        fclose(f);
        unlink(tmp_path);
        return -1;
    }

    if (fclose(f) != 0) {
        fprintf(stderr, "Error closing %s: %s\n", tmp_path, strerror(errno));
        unlink(tmp_path);
        return -1;
    }

    /* Atomic rename to prevent readers from seeing partial writes */
    if (rename(tmp_path, output_path) != 0) {
        fprintf(stderr, "Error renaming %s to %s: %s\n", tmp_path, output_path, strerror(errno));
        unlink(tmp_path);
        return -1;
    }

    return 0;
}

static int parse_positive_int(const char *str, int *out) {
    if (!str || *str == '\0') return -1;
    errno = 0;
    char *endptr = NULL;
    long val = strtol(str, &endptr, 10);
    if (errno != 0 || endptr == str || *endptr != '\0' || val <= 0 || val > INT_MAX) {
        return -1;
    }
    *out = (int)val;
    return 0;
}

static void print_usage(const char *prog) {
    printf("DevGovernor Process Monitor (Module 1)\n");
    printf("Usage:\n");
    printf("  %s [options]\n\n", prog);
    printf("Options:\n");
    printf("  --output <file>       Path to output JSON file (default: data/processes.json)\n");
    printf("  --interval <seconds>  Sampling interval in seconds (default: 1)\n");
    printf("  --oneshot             Take a single two-point sample, write JSON, and exit\n");
    printf("  --with-pss            Collect opt-in PSS memory via /proc/<pid>/smaps_rollup\n");
    printf("  --iterations <N>      Run exactly N sampling cycles and exit\n");
    printf("  --classify <name>     Print workload category for a process name and exit\n");
    printf("  --help                Show this help message\n");
}

int main(int argc, char *argv[]) {
    const char *output_file = "data/processes.json";
    int interval_sec = DEFAULT_INTERVAL_SEC;
    int oneshot = 0;
    int with_pss = 0;
    int max_iterations = -1;

    /* Parse command-line arguments */
    for (int i = 1; i < argc; i++) {
        if (strcmp(argv[i], "--output") == 0 && i + 1 < argc) {
            output_file = argv[++i];
        } else if (strcmp(argv[i], "--interval") == 0 && i + 1 < argc) {
            if (parse_positive_int(argv[++i], &interval_sec) != 0) {
                fprintf(stderr, "Error: --interval must be a positive integer\n");
                return 1;
            }
        } else if (strcmp(argv[i], "--oneshot") == 0) {
            oneshot = 1;
        } else if (strcmp(argv[i], "--with-pss") == 0) {
            with_pss = 1;
        } else if (strcmp(argv[i], "--iterations") == 0 && i + 1 < argc) {
            if (parse_positive_int(argv[++i], &max_iterations) != 0) {
                fprintf(stderr, "Error: --iterations must be a positive integer\n");
                return 1;
            }
        } else if (strcmp(argv[i], "--classify") == 0 && i + 1 < argc) {
            char category[32];
            classify_workload(argv[++i], category, sizeof(category));
            printf("%s\n", category);
            return 0;
        } else if (strcmp(argv[i], "--help") == 0 || strcmp(argv[i], "-h") == 0) {
            print_usage(argv[0]);
            return 0;
        } else {
            fprintf(stderr, "Unknown option: %s\n", argv[i]);
            print_usage(argv[0]);
            return 1;
        }
    }

    /* Register POSIX signal handlers for clean interruption */
    if (install_signal_handlers() != 0) {
        fprintf(stderr, "Error registering signal handlers: %s\n", strerror(errno));
        return 1;
    }

    printf("[DevGovernor Monitor] Starting process monitor...\n");
    printf("  Output target: %s\n", output_file);
    printf("  Interval:      %d second(s)\n", interval_sec);
    if (oneshot) {
        printf("  Mode:          One-shot snapshot\n");
    } else if (max_iterations > 0) {
        printf("  Mode:          Fixed %d iteration(s)\n", max_iterations);
    } else {
        printf("  Mode:          Continuous monitoring (Ctrl+C to stop)\n");
    }

    /* Initialize growable process buffers on heap */
    ProcessList sample1 = {0};
    ProcessList sample2 = {0};
    if (proc_list_init(&sample1, INITIAL_PROC_CAPACITY) != 0 ||
        proc_list_init(&sample2, INITIAL_PROC_CAPACITY) != 0) {
        fprintf(stderr, "Error allocating process memory buffers\n");
        proc_list_free(&sample1);
        proc_list_free(&sample2);
        return 1;
    }

    int iteration = 0;

    while (keep_running) {
        struct timespec t_start, t_end;
        clock_gettime(CLOCK_MONOTONIC, &t_start);

        /* First point sample (skip smaps_rollup to avoid walking page tables twice) */
        int count1 = scan_all_processes(&sample1, 0);
        if (count1 < 0) {
            fprintf(stderr, "Failed to scan /proc\n");
            break;
        }

        /* Sleep duration between two points for CPU delta */
        if (oneshot) {
            usleep(DEFAULT_SAMPLE_DELAY_MS * 1000);
        } else {
            sleep((unsigned int)interval_sec);
        }

        if (!keep_running) {
            break;
        }

        clock_gettime(CLOCK_MONOTONIC, &t_end);
        double elapsed_sec = (t_end.tv_sec - t_start.tv_sec) +
                             (t_end.tv_nsec - t_start.tv_nsec) / 1e9;

        /* Second point sample (collect PSS only here when --with-pss is enabled) */
        int count2 = scan_all_processes(&sample2, with_pss);
        if (count2 < 0) {
            fprintf(stderr, "Failed to scan /proc second time\n");
            break;
        }

        /* Compute CPU utilization across the two samples (O(n) hash lookup) */
        calculate_cpu_usage(&sample1, &sample2, elapsed_sec);

        /* Sample kernel Pressure Stall Information (gracefully null if unsupported) */
        DevGovPsiSnapshot psi;
        devgov_read_psi_snapshot(&psi);

        /* Export JSON durably & atomically */
        if (export_json_snapshot(output_file, &sample2, elapsed_sec, &psi) == 0) {
            printf("[DevGovernor Monitor] Snapshot written (%zu processes, %.2fs elapsed)\n",
                   sample2.count, elapsed_sec);
        } else {
            fprintf(stderr, "[DevGovernor Monitor] Failed to write snapshot\n");
        }

        iteration++;
        if (oneshot || (max_iterations > 0 && iteration >= max_iterations)) {
            break;
        }
    }

    printf("[DevGovernor Monitor] Stopped cleanly.\n");
    proc_list_free(&sample1);
    proc_list_free(&sample2);
    return 0;
}
