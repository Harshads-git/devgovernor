/**
 * DevGovernor — RFC 8259 JSON String Escaping Utilities (common/json_util.c)
 */
#include "json_util.h"

static size_t format_escape(unsigned char c, char out[6]) {
    switch (c) {
        case '"':  out[0] = '\\'; out[1] = '"';  return 2;
        case '\\': out[0] = '\\'; out[1] = '\\'; return 2;
        case '\b': out[0] = '\\'; out[1] = 'b';  return 2;
        case '\f': out[0] = '\\'; out[1] = 'f';  return 2;
        case '\n': out[0] = '\\'; out[1] = 'n';  return 2;
        case '\r': out[0] = '\\'; out[1] = 'r';  return 2;
        case '\t': out[0] = '\\'; out[1] = 't';  return 2;
        default:
            if (c < 0x20) {
                static const char hex[] = "0123456789abcdef";
                out[0] = '\\';
                out[1] = 'u';
                out[2] = '0';
                out[3] = '0';
                out[4] = hex[(c >> 4) & 0x0f];
                out[5] = hex[c & 0x0f];
                return 6;
            }
            out[0] = (char)c;
            return 1;
    }
}

size_t devgov_json_escape(const char *src, char *dest, size_t dest_len) {
    if (!dest || dest_len == 0) return 0;
    if (!src) {
        dest[0] = '\0';
        return 0;
    }

    size_t j = 0;
    for (size_t i = 0; src[i] != '\0'; i++) {
        char seq[6];
        size_t n = format_escape((unsigned char)src[i], seq);
        if (j + n >= dest_len) {
            break; /* Stop cleanly before partial escape sequence */
        }
        for (size_t k = 0; k < n; k++) {
            dest[j++] = seq[k];
        }
    }
    dest[j] = '\0';
    return j;
}

int devgov_json_write_string(FILE *f, const char *src) {
    if (!f) return -1;
    if (fputc('"', f) == EOF) return -1;
    if (src) {
        for (size_t i = 0; src[i] != '\0'; i++) {
            char seq[6];
            size_t n = format_escape((unsigned char)src[i], seq);
            if (fwrite(seq, 1, n, f) != n) return -1;
        }
    }
    if (fputc('"', f) == EOF) return -1;
    return 0;
}
