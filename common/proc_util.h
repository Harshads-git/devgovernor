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
#define DEVGOV_MAX_CGROUP_LEN 256

typedef struct {
    char name[DEVGOV_MAX_NAME_LEN];
    char state[16];
    int ppid;
    double memory_mb;
    int memory_available; /* 1 if VmRSS was present and parsed, 0 otherwise */
    unsigned long long voluntary_ctxt_switches;
    unsigned long long nonvoluntary_ctxt_switches;
    int vol_ctxt_available;    /* 1 if voluntary_ctxt_switches was parsed */
    int nonvol_ctxt_available; /* 1 if nonvoluntary_ctxt_switches was parsed */
} DevGovProcStatus;

/* Per-process I/O counters from /proc/<pid>/io (may require ownership/root) */
typedef struct {
    unsigned long long rchar;       /* logical bytes read (includes page cache) */
    unsigned long long wchar;       /* logical bytes written (includes page cache) */
    unsigned long long read_bytes;  /* storage-layer bytes read */
    unsigned long long write_bytes; /* storage-layer bytes written */
    int available;                  /* 1 if /proc/<pid>/io was readable and parsed */
} DevGovProcIo;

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

/**
 * Parse a cgroup file (prefers cgroup v2 unified hierarchy "0::<path>",
 * falls back to first line path after second ':').
 * Returns 0 on success, -1 if unreadable or empty.
 */
int devgov_parse_cgroup_file(const char *path, char *out, size_t out_len);

/** Read /proc/<pid>/cgroup via devgov_parse_cgroup_file(). */
int devgov_read_proc_cgroup(int pid, char *out, size_t out_len);

/**
 * Parse a /proc/<pid>/io-formatted file into DevGovProcIo.
 * Returns 0 if at least one counter was parsed, -1 otherwise (e.g. EACCES).
 */
int devgov_parse_io_file(const char *path, DevGovProcIo *out);

/** Read /proc/<pid>/io gracefully (returns -1 on EACCES/ENOENT). */
int devgov_read_proc_io(int pid, DevGovProcIo *out);

/**
 * Parse Proportional Set Size (Pss:) in kB from a smaps_rollup-formatted file
 * and return it converted to MB. Returns 0 on success, -1 if unavailable.
 */
int devgov_parse_pss_file(const char *path, double *pss_mb_out);

/** Read /proc/<pid>/smaps_rollup gracefully (returns -1 on EACCES/ENOENT). */
int devgov_read_proc_pss_mb(int pid, double *pss_mb_out);

#endif /* DEVGOV_PROC_UTIL_H */
