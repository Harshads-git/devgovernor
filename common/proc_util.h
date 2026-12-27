/**
 * DevGovernor — Shared /proc & Time Utilities (common/proc_util.h)
 *
 * Single source of truth for reading basic Linux /proc process metadata,
 * querying POSIX nice values safely (errno cleared before getpriority),
 * and formatting UTC ISO-8601 timestamps.
 */
#ifndef DEVGOV_PROC_UTIL_H
#define DEVGOV_PROC_UTIL_H

#include <stddef.h>

#define DEVGOV_MAX_NAME_LEN 256
#define DEVGOV_MAX_PATH_LEN 512

typedef struct {
    char name[DEVGOV_MAX_NAME_LEN];
    char state[16];
    int ppid;
    double memory_mb;
    int memory_available; /* 1 if VmRSS was present and parsed, 0 otherwise */
} DevGovProcStatus;

/**
 * Copy a NUL-terminated string safely into dest (always NUL-terminated
 * when dest_len > 0) without triggering -Wformat-truncation.
 */
void devgov_copy_str(char *dest, size_t dest_len, const char *src);

/**
 * Read Name, State, PPid, and VmRSS from /proc/<pid>/status (falling back
 * to /proc/<pid>/comm if Name is empty).
 * Returns 0 on success, -1 if /proc/<pid>/status cannot be opened.
 */
int devgov_read_proc_status(int pid, DevGovProcStatus *out);

/**
 * Safely query a process's nice value via getpriority(PRIO_PROCESS, pid).
 * Clears errno before the call so a valid nice value of -1 is not confused
 * with an error return.
 * Returns 0 on success, -1 on error (errno preserved).
 */
int devgov_read_proc_nice(int pid, int *nice_out);

/**
 * Format the current UTC wall-clock time as ISO-8601 (YYYY-MM-DDTHH:MM:SSZ).
 * Returns 0 on success, -1 if buf_len is insufficient.
 */
int devgov_format_utc_iso8601(char *buf, size_t buf_len);

/* Linux Pressure Stall Information (PSI) metrics from /proc/pressure/{cpu,memory,io} */
typedef struct {
    double avg10;
    double avg60;
    double avg300;
    unsigned long long total_us;
    int available; /* 1 if this stall line (some/full) was parsed */
} DevGovPsiMetric;

typedef struct {
    DevGovPsiMetric some;
    DevGovPsiMetric full; /* Unavailable on /proc/pressure/cpu on many kernels */
    int available;        /* 1 if at least one metric line was parsed */
} DevGovPsiResource;

typedef struct {
    DevGovPsiResource cpu;
    DevGovPsiResource memory;
    DevGovPsiResource io;
    int available; /* 1 if at least one PSI file was readable */
} DevGovPsiSnapshot;

/**
 * Parse a single Linux PSI file (e.g. /proc/pressure/memory).
 * Returns 0 if at least one valid "some"/"full" line was parsed, -1 otherwise.
 */
int devgov_read_psi_file(const char *path, DevGovPsiResource *out);

/**
 * Read system-wide CPU, memory, and I/O PSI metrics from /proc/pressure/.
 * Returns 0 if at least one resource file was readable, -1 if PSI is unavailable.
 */
int devgov_read_psi_snapshot(DevGovPsiSnapshot *out);

#endif /* DEVGOV_PROC_UTIL_H */
