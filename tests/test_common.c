/**
 * DevGovernor — Unit Tests for Shared common/ C Library
 *
 * Compiled and executed by `make test` to verify:
 *   1. cfs_weights: exact Linux kernel weights and clamping [-20, 19]
 *   2. json_util: RFC 8259 escaping (quotes, backslashes, control chars,
 *      buffer truncation safety without partial escapes, stream writer)
 *   3. proc_util: safe string copy, /proc/self/status read, nonexistent PID,
 *      getpriority() wrapper, UTC ISO-8601 timestamp format
 */
#define _POSIX_C_SOURCE 200809L

#include <assert.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>

#include "cfs_weights.h"
#include "json_util.h"
#include "proc_util.h"

static void test_cfs_weights(void) {
    assert(devgov_nice_to_cfs_weight(-20) == 88761u);
    assert(devgov_nice_to_cfs_weight(-5)  == 3121u);
    assert(devgov_nice_to_cfs_weight(-2)  == 1586u);
    assert(devgov_nice_to_cfs_weight(0)   == 1024u);
    assert(devgov_nice_to_cfs_weight(10)  == 110u);
    assert(devgov_nice_to_cfs_weight(19)  == 15u);

    /* Out-of-range clamping */
    assert(devgov_nice_to_cfs_weight(-99) == 88761u);
    assert(devgov_nice_to_cfs_weight(99)  == 15u);

    /* Monotonic decrease as nice increases */
    for (int n = -20; n < 19; n++) {
        assert(devgov_nice_to_cfs_weight(n) > devgov_nice_to_cfs_weight(n + 1));
    }

    assert(strstr(devgov_priority_class_label(-15), "REALTIME-ADJACENT") != NULL);
    assert(strstr(devgov_priority_class_label(-2),  "HIGH") != NULL);
    assert(strstr(devgov_priority_class_label(0),   "STANDARD") != NULL);
    assert(strstr(devgov_priority_class_label(5),   "LOW") != NULL);
    assert(strstr(devgov_priority_class_label(15),  "BATCH") != NULL);
}

static void test_json_escape(void) {
    char out[128];

    size_t n = devgov_json_escape("a\"b\\c\nd\re\tf\bg\fh\x01\x1f", out, sizeof(out));
    assert(strcmp(out, "a\\\"b\\\\c\\nd\\re\\tf\\bg\\fh\\u0001\\u001f") == 0);
    assert(n == strlen(out));

    /* NULL input produces empty string */
    assert(devgov_json_escape(NULL, out, sizeof(out)) == 0);
    assert(out[0] == '\0');

    /* Truncation must never split an escape sequence */
    char tiny[5];
    n = devgov_json_escape("a\x01z", tiny, sizeof(tiny));
    assert(strcmp(tiny, "a") == 0); /* \u0001 needs 6 bytes, doesn't fit */
    assert(n == 1);

    char small[4];
    n = devgov_json_escape("a\"b", small, sizeof(small));
    assert(strcmp(small, "a\\\"") == 0); /* 3 bytes + NUL fits exactly */
    assert(n == 3);

    /* Stream writer test via tmpfile() */
    FILE *tmp = tmpfile();
    assert(tmp != NULL);
    assert(devgov_json_write_string(tmp, "proc\"\\name\n\x07") == 0);
    rewind(tmp);
    char stream_buf[64] = {0};
    assert(fgets(stream_buf, sizeof(stream_buf), tmp) != NULL);
    fclose(tmp);
    assert(strcmp(stream_buf, "\"proc\\\"\\\\name\\n\\u0007\"") == 0);
}

static void test_proc_util(void) {
    char copy[5];
    devgov_copy_str(copy, sizeof(copy), "abcdefgh");
    assert(strcmp(copy, "abcd") == 0);

    devgov_copy_str(copy, sizeof(copy), NULL);
    assert(copy[0] == '\0');

    /* Self PID status must succeed */
    DevGovProcStatus st;
    int self_pid = (int)getpid();
    assert(devgov_read_proc_status(self_pid, &st) == 0);
    assert(st.name[0] != '\0');
    assert(st.state[0] != '\0');
    assert(st.ppid >= 0);

    /* Non-existent PID must fail cleanly */
    assert(devgov_read_proc_status(999999, &st) == -1);
    assert(devgov_read_proc_status(-1, &st) == -1);

    /* Self nice query must succeed and be in valid POSIX range */
    int nice = 0;
    assert(devgov_read_proc_nice(self_pid, &nice) == 0);
    assert(nice >= -20 && nice <= 19);

    /* Timestamp format: YYYY-MM-DDTHH:MM:SSZ (20 chars) */
    char ts[32];
    assert(devgov_format_utc_iso8601(ts, sizeof(ts)) == 0);
    assert(strlen(ts) == 20);
    assert(ts[4] == '-' && ts[7] == '-' && ts[10] == 'T' && ts[19] == 'Z');
    assert(devgov_format_utc_iso8601(ts, 10) == -1);
}

static void write_temp_text(const char *path, const char *content) {
    FILE *f = fopen(path, "w");
    assert(f != NULL);
    assert(fputs(content, f) != EOF);
    assert(fclose(f) == 0);
}

static void test_psi_parser(void) {
    char full_path[] = "/tmp/devgov_psi_full_XXXXXX";
    int fd1 = mkstemp(full_path);
    assert(fd1 >= 0);
    close(fd1);
    write_temp_text(full_path,
                    "some avg10=1.25 avg60=0.50 avg300=0.10 total=123456\n"
                    "full avg10=0.75 avg60=0.25 avg300=0.05 total=654321\n");

    DevGovPsiResource res;
    assert(devgov_read_psi_file(full_path, &res) == 0);
    assert(res.available == 1);
    assert(res.some.available == 1 && res.full.available == 1);
    assert(res.some.avg10 > 1.24 && res.some.avg10 < 1.26);
    assert(res.some.avg60 > 0.49 && res.some.avg60 < 0.51);
    assert(res.some.avg300 > 0.09 && res.some.avg300 < 0.11);
    assert(res.some.total_us == 123456ULL);
    assert(res.full.total_us == 654321ULL);
    unlink(full_path);

    /* cpu-style some-only file */
    char some_path[] = "/tmp/devgov_psi_some_XXXXXX";
    int fd2 = mkstemp(some_path);
    assert(fd2 >= 0);
    close(fd2);
    write_temp_text(some_path, "some avg10=2.00 avg60=1.00 avg300=0.50 total=999\n");
    assert(devgov_read_psi_file(some_path, &res) == 0);
    assert(res.some.available == 1 && res.full.available == 0);
    assert(res.some.total_us == 999ULL);
    unlink(some_path);

    /* Malformed file returns -1 */
    char bad_path[] = "/tmp/devgov_psi_bad_XXXXXX";
    int fd3 = mkstemp(bad_path);
    assert(fd3 >= 0);
    close(fd3);
    write_temp_text(bad_path, "garbage data without psi fields\n");
    assert(devgov_read_psi_file(bad_path, &res) == -1);
    assert(res.available == 0);
    unlink(bad_path);

    /* Nonexistent file returns -1 */
    assert(devgov_read_psi_file("/tmp/devgov_psi_does_not_exist", &res) == -1);
    assert(res.available == 0);
}

static void test_cgroup_io_and_ctxt(void) {
    /* Self status context switches should be readable on Linux */
    DevGovProcStatus st;
    assert(devgov_read_proc_status((int)getpid(), &st) == 0);
    assert(st.vol_ctxt_available == 1);
    assert(st.nonvol_ctxt_available == 1);

    /* cgroup v2 preferred over v1 lines */
    char cg_v2[] = "/tmp/devgov_cg_v2_XXXXXX";
    int fd1 = mkstemp(cg_v2);
    assert(fd1 >= 0);
    close(fd1);
    write_temp_text(cg_v2,
                    "1:name=systemd:/legacy.slice\n"
                    "0::/user.slice/user-1000.slice/session-1.scope\n");
    char cg_buf[DEVGOV_MAX_CGROUP_LEN];
    assert(devgov_parse_cgroup_file(cg_v2, cg_buf, sizeof(cg_buf)) == 0);
    assert(strcmp(cg_buf, "/user.slice/user-1000.slice/session-1.scope") == 0);
    unlink(cg_v2);

    /* cgroup v1 fallback */
    char cg_v1[] = "/tmp/devgov_cg_v1_XXXXXX";
    int fd2 = mkstemp(cg_v1);
    assert(fd2 >= 0);
    close(fd2);
    write_temp_text(cg_v1, "12:pids:/docker/abc123\n");
    assert(devgov_parse_cgroup_file(cg_v1, cg_buf, sizeof(cg_buf)) == 0);
    assert(strcmp(cg_buf, "/docker/abc123") == 0);
    unlink(cg_v1);

    /* Missing cgroup file */
    assert(devgov_parse_cgroup_file("/tmp/devgov_cg_missing", cg_buf, sizeof(cg_buf)) == -1);

    /* Valid /proc/<pid>/io file */
    char io_file[] = "/tmp/devgov_io_XXXXXX";
    int fd3 = mkstemp(io_file);
    assert(fd3 >= 0);
    close(fd3);
    write_temp_text(io_file,
                    "rchar: 1024\n"
                    "wchar: 2048\n"
                    "read_bytes: 4096\n"
                    "write_bytes: 8192\n");
    DevGovProcIo io;
    assert(devgov_parse_io_file(io_file, &io) == 0);
    assert(io.available == 1);
    assert(io.rchar == 1024ULL);
    assert(io.wchar == 2048ULL);
    assert(io.read_bytes == 4096ULL);
    assert(io.write_bytes == 8192ULL);
    unlink(io_file);

    /* Malformed I/O file */
    char io_bad[] = "/tmp/devgov_io_bad_XXXXXX";
    int fd4 = mkstemp(io_bad);
    assert(fd4 >= 0);
    close(fd4);
    write_temp_text(io_bad, "not valid io data\n");
    assert(devgov_parse_io_file(io_bad, &io) == -1);
    assert(io.available == 0);
    unlink(io_bad);
}

static void test_pss_parser(void) {
    char pss_file[] = "/tmp/devgov_pss_XXXXXX";
    int fd1 = mkstemp(pss_file);
    assert(fd1 >= 0);
    close(fd1);
    write_temp_text(pss_file,
                    "5582e9c00000-7fffe1234000 ---p 00000000 00:00 0 [rollup]\n"
                    "Rss:                4096 kB\n"
                    "Pss:                1536 kB\n"
                    "Shared_Clean:       2560 kB\n");
    double pss_mb = 0.0;
    assert(devgov_parse_pss_file(pss_file, &pss_mb) == 0);
    assert(pss_mb > 1.49 && pss_mb < 1.51);
    unlink(pss_file);

    char pss_bad[] = "/tmp/devgov_pss_bad_XXXXXX";
    int fd2 = mkstemp(pss_bad);
    assert(fd2 >= 0);
    close(fd2);
    write_temp_text(pss_bad, "Rss: 1024 kB\n");
    assert(devgov_parse_pss_file(pss_bad, &pss_mb) == -1);
    unlink(pss_bad);

    assert(devgov_parse_pss_file("/tmp/devgov_pss_missing", &pss_mb) == -1);
}

int main(void) {
    test_cfs_weights();
    test_json_escape();
    test_proc_util();
    test_psi_parser();
    test_cgroup_io_and_ctxt();
    test_pss_parser();
    printf("[test_common] All common/ C unit tests passed.\n");
    return 0;
}
