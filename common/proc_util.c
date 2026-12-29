/**
 * DevGovernor — Shared /proc & Time Utilities (common/proc_util.c)
 */
#define _POSIX_C_SOURCE 200809L

#include "proc_util.h"

#include <errno.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/resource.h>
#include <time.h>

void devgov_copy_str(char *dest, size_t dest_len, const char *src) {
    if (!dest || dest_len == 0) return;
    if (!src) {
        dest[0] = '\0';
        return;
    }
    size_t n = strlen(src);
    if (n >= dest_len) {
        n = dest_len - 1;
    }
    memcpy(dest, src, n);
    dest[n] = '\0';
}

int devgov_read_proc_status(int pid, DevGovProcStatus *out) {
    if (pid <= 0 || !out) return -1;

    char path[DEVGOV_MAX_PATH_LEN];
    int path_len = snprintf(path, sizeof(path), "/proc/%d/status", pid);
    if (path_len < 0 || (size_t)path_len >= sizeof(path)) {
        return -1;
    }

    FILE *f = fopen(path, "r");
    if (!f) {
        return -1;
    }

    memset(out, 0, sizeof(*out));
    char line[512];

    while (fgets(line, sizeof(line), f)) {
        if (strncmp(line, "Name:", 5) == 0) {
            char *p = line + 5;
            while (*p == ' ' || *p == '\t') p++;
            size_t len = strlen(p);
            while (len > 0 && (p[len - 1] == '\n' || p[len - 1] == '\r' || p[len - 1] == ' ')) {
                p[--len] = '\0';
            }
            devgov_copy_str(out->name, sizeof(out->name), p);
        } else if (strncmp(line, "State:", 6) == 0) {
            char *p = line + 6;
            while (*p == ' ' || *p == '\t') p++;
            if (*p != '\0') {
                out->state[0] = *p;
                out->state[1] = '\0';
            }
        } else if (strncmp(line, "PPid:", 5) == 0) {
            char *endptr = NULL;
            long ppid = strtol(line + 5, &endptr, 10);
            if (endptr != line + 5 && ppid >= 0) {
                out->ppid = (int)ppid;
            }
        } else if (strncmp(line, "VmRSS:", 6) == 0) {
            long rss_kb = 0;
            if (sscanf(line + 6, "%ld", &rss_kb) == 1 && rss_kb >= 0) {
                out->memory_mb = (double)rss_kb / 1024.0;
                out->memory_available = 1;
            }
        } else if (strncmp(line, "voluntary_ctxt_switches:", 24) == 0) {
            unsigned long long count = 0;
            if (sscanf(line + 24, "%llu", &count) == 1) {
                out->voluntary_ctxt_switches = count;
                out->vol_ctxt_available = 1;
            }
        } else if (strncmp(line, "nonvoluntary_ctxt_switches:", 27) == 0) {
            unsigned long long count = 0;
            if (sscanf(line + 27, "%llu", &count) == 1) {
                out->nonvoluntary_ctxt_switches = count;
                out->nonvol_ctxt_available = 1;
            }
        }
    }

    fclose(f);

    /* Fallback to /proc/<pid>/comm if Name was empty */
    if (out->name[0] == '\0') {
        path_len = snprintf(path, sizeof(path), "/proc/%d/comm", pid);
        if (path_len > 0 && (size_t)path_len < sizeof(path)) {
            FILE *fc = fopen(path, "r");
            if (fc) {
                if (fgets(out->name, (int)sizeof(out->name), fc)) {
                    size_t len = strlen(out->name);
                    while (len > 0 &&
                           (out->name[len - 1] == '\n' || out->name[len - 1] == '\r')) {
                        out->name[--len] = '\0';
                    }
                }
                fclose(fc);
            }
        }
    }

    if (out->state[0] == '\0') {
        devgov_copy_str(out->state, sizeof(out->state), "?");
    }

    return 0;
}

int devgov_read_proc_nice(int pid, int *nice_out) {
    if (pid <= 0 || !nice_out) {
        errno = EINVAL;
        return -1;
    }
    errno = 0;
    int val = getpriority(PRIO_PROCESS, (id_t)pid);
    if (errno != 0) {
        return -1;
    }
    *nice_out = val;
    return 0;
}

int devgov_format_utc_iso8601(char *buf, size_t buf_len) {
    if (!buf || buf_len < 21) return -1;
    time_t now = time(NULL);
    struct tm tm_utc;
    if (!gmtime_r(&now, &tm_utc)) return -1;
    return strftime(buf, buf_len, "%Y-%m-%dT%H:%M:%SZ", &tm_utc) > 0 ? 0 : -1;
}

static int parse_psi_line(const char *line, const char *kind, DevGovPsiMetric *metric_out) {
    size_t klen = strlen(kind);
    if (strncmp(line, kind, klen) != 0 || (line[klen] != ' ' && line[klen] != '\t')) {
        return 0;
    }

    double avg10 = 0.0, avg60 = 0.0, avg300 = 0.0;
    unsigned long long total = 0;
    int scanned = sscanf(line + klen,
                         " avg10=%lf avg60=%lf avg300=%lf total=%llu",
                         &avg10, &avg60, &avg300, &total);
    if (scanned == 4 && avg10 >= 0.0 && avg60 >= 0.0 && avg300 >= 0.0) {
        metric_out->avg10 = avg10;
        metric_out->avg60 = avg60;
        metric_out->avg300 = avg300;
        metric_out->total_us = total;
        metric_out->available = 1;
        return 1;
    }
    return 0;
}

int devgov_read_psi_file(const char *path, DevGovPsiResource *out) {
    if (!path || !out) return -1;
    memset(out, 0, sizeof(*out));

    FILE *f = fopen(path, "r");
    if (!f) {
        return -1;
    }

    char line[256];
    while (fgets(line, sizeof(line), f)) {
        if (parse_psi_line(line, "some", &out->some)) {
            out->available = 1;
        } else if (parse_psi_line(line, "full", &out->full)) {
            out->available = 1;
        }
    }

    fclose(f);
    return out->available ? 0 : -1;
}

int devgov_read_psi_snapshot(DevGovPsiSnapshot *out) {
    if (!out) return -1;
    memset(out, 0, sizeof(*out));

    if (devgov_read_psi_file("/proc/pressure/cpu", &out->cpu) == 0) {
        out->available = 1;
    }
    if (devgov_read_psi_file("/proc/pressure/memory", &out->memory) == 0) {
        out->available = 1;
    }
    if (devgov_read_psi_file("/proc/pressure/io", &out->io) == 0) {
        out->available = 1;
    }

    return out->available ? 0 : -1;
}

static void strip_trailing_eol(char *s) {
    size_t len = strlen(s);
    while (len > 0 && (s[len - 1] == '\n' || s[len - 1] == '\r')) {
        s[--len] = '\0';
    }
}

int devgov_parse_cgroup_file(const char *path, char *out, size_t out_len) {
    if (!path || !out || out_len == 0) return -1;
    out[0] = '\0';

    FILE *f = fopen(path, "r");
    if (!f) {
        return -1;
    }

    char line[DEVGOV_MAX_PATH_LEN];
    char fallback[DEVGOV_MAX_CGROUP_LEN] = {0};
    int found_v2 = 0;

    while (fgets(line, sizeof(line), f)) {
        strip_trailing_eol(line);
        if (strncmp(line, "0::", 3) == 0) {
            devgov_copy_str(out, out_len, line + 3);
            found_v2 = 1;
            break;
        }
        if (fallback[0] == '\0') {
            const char *c1 = strchr(line, ':');
            const char *c2 = c1 ? strchr(c1 + 1, ':') : NULL;
            if (c2 && c2[1] != '\0') {
                devgov_copy_str(fallback, sizeof(fallback), c2 + 1);
            }
        }
    }

    fclose(f);

    if (found_v2 && out[0] != '\0') {
        return 0;
    }
    if (fallback[0] != '\0') {
        devgov_copy_str(out, out_len, fallback);
        return 0;
    }
    return -1;
}

int devgov_read_proc_cgroup(int pid, char *out, size_t out_len) {
    if (pid <= 0 || !out || out_len == 0) return -1;
    char path[DEVGOV_MAX_PATH_LEN];
    int path_len = snprintf(path, sizeof(path), "/proc/%d/cgroup", pid);
    if (path_len < 0 || (size_t)path_len >= sizeof(path)) {
        return -1;
    }
    return devgov_parse_cgroup_file(path, out, out_len);
}

int devgov_parse_io_file(const char *path, DevGovProcIo *out) {
    if (!path || !out) return -1;
    memset(out, 0, sizeof(*out));

    FILE *f = fopen(path, "r");
    if (!f) {
        return -1;
    }

    char line[256];
    int parsed_any = 0;
    while (fgets(line, sizeof(line), f)) {
        unsigned long long val = 0;
        if (strncmp(line, "rchar:", 6) == 0 && sscanf(line + 6, "%llu", &val) == 1) {
            out->rchar = val;
            parsed_any = 1;
        } else if (strncmp(line, "wchar:", 6) == 0 && sscanf(line + 6, "%llu", &val) == 1) {
            out->wchar = val;
            parsed_any = 1;
        } else if (strncmp(line, "read_bytes:", 11) == 0 && sscanf(line + 11, "%llu", &val) == 1) {
            out->read_bytes = val;
            parsed_any = 1;
        } else if (strncmp(line, "write_bytes:", 12) == 0 && sscanf(line + 12, "%llu", &val) == 1) {
            out->write_bytes = val;
            parsed_any = 1;
        }
    }

    fclose(f);
    out->available = parsed_any;
    return parsed_any ? 0 : -1;
}

int devgov_read_proc_io(int pid, DevGovProcIo *out) {
    if (pid <= 0 || !out) return -1;
    memset(out, 0, sizeof(*out));
    char path[DEVGOV_MAX_PATH_LEN];
    int path_len = snprintf(path, sizeof(path), "/proc/%d/io", pid);
    if (path_len < 0 || (size_t)path_len >= sizeof(path)) {
        return -1;
    }
    return devgov_parse_io_file(path, out);
}

int devgov_parse_pss_file(const char *path, double *pss_mb_out) {
    if (!path || !pss_mb_out) return -1;
    *pss_mb_out = 0.0;

    FILE *f = fopen(path, "r");
    if (!f) {
        return -1;
    }

    char line[256];
    int found = 0;
    while (fgets(line, sizeof(line), f)) {
        if (strncmp(line, "Pss:", 4) == 0) {
            long pss_kb = 0;
            if (sscanf(line + 4, "%ld", &pss_kb) == 1 && pss_kb >= 0) {
                *pss_mb_out = (double)pss_kb / 1024.0;
                found = 1;
                break;
            }
        }
    }

    fclose(f);
    return found ? 0 : -1;
}

int devgov_read_proc_pss_mb(int pid, double *pss_mb_out) {
    if (pid <= 0 || !pss_mb_out) return -1;
    *pss_mb_out = 0.0;
    char path[DEVGOV_MAX_PATH_LEN];
    int path_len = snprintf(path, sizeof(path), "/proc/%d/smaps_rollup", pid);
    if (path_len < 0 || (size_t)path_len >= sizeof(path)) {
        return -1;
    }
    return devgov_parse_pss_file(path, pss_mb_out);
}
