/**
 * DevGovernor — RFC 8259 JSON String Escaping Utilities (common/json_util.h)
 *
 * Ensures all dynamic strings emitted by C modules (process names, states,
 * messages, audit fields) produce valid JSON without injection or breakage.
 */
#ifndef DEVGOV_JSON_UTIL_H
#define DEVGOV_JSON_UTIL_H

#include <stddef.h>
#include <stdio.h>

/**
 * Escape src into dest according to RFC 8259 (does NOT add surrounding quotes).
 * Handles '"', '\\', '\b', '\f', '\n', '\r', '\t', and control bytes < 0x20
 * encoded as \u00XX. Never emits a partial escape sequence on truncation.
 * Returns the number of bytes written (excluding trailing NUL).
 */
size_t devgov_json_escape(const char *src, char *dest, size_t dest_len);

/**
 * Write src as a quoted, RFC 8259-escaped JSON string directly to stream f
 * (no fixed intermediate buffer limit). Returns 0 on success, -1 on I/O error.
 */
int devgov_json_write_string(FILE *f, const char *src);

#endif /* DEVGOV_JSON_UTIL_H */
