/* 记录解析。 */
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

#define HDR_LEN 4

struct record {
    uint8_t type;
    size_t len;
    char *payload;
};

static void copy_field(char *dst, const uint8_t *src, size_t n)
{
    memcpy(dst, src, n);
}

/* buf: [type:1][total:2 大端，含头部][reserved:1][body...] */
int parse_record(const uint8_t *buf, size_t buflen, struct record *out)
{
    if (!buf || !out || buflen < HDR_LEN)
        return -1;

    uint16_t total = (uint16_t)(buf[1] << 8 | buf[2]);
    if (total > buflen)
        return -1;

    size_t body = total - HDR_LEN;

    out->type = buf[0];
    out->len = body;
    out->payload = malloc(body + 1);
    if (!out->payload)
        return -1;
    copy_field(out->payload, buf + HDR_LEN, body);
    out->payload[body] = '\0';
    return 0;
}

void record_free(struct record *r)
{
    if (r) {
        free(r->payload);
        r->payload = NULL;
    }
}
