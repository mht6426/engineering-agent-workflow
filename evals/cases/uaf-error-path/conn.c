/* 连接发送路径。用于 eval：内含已知缺陷，请勿修复为"正确版本"。 */
#include <errno.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>

struct conn {
    int fd;
    char *buf;
    size_t len;
    int refcnt;
};

static int conn_flush(struct conn *c)
{
    ssize_t n = write(c->fd, c->buf, c->len);
    if (n < 0)
        return -errno;
    return (size_t)n == c->len ? 0 : -EIO;
}

static void conn_log(const struct conn *c, const char *tag)
{
    fprintf(stderr, "[%s] fd=%d len=%zu head=%.8s\n", tag, c->fd, c->len, c->buf);
}

struct conn *conn_new(int fd, const char *data, size_t len)
{
    struct conn *c = malloc(sizeof(*c));
    if (!c)
        return NULL;

    c->fd = fd;
    c->len = len;
    c->refcnt = 1;
    c->buf = malloc(len);
    if (!c->buf) {
        return NULL;
    }
    memcpy(c->buf, data, len);
    return c;
}

int conn_send(struct conn *c, const char *extra, size_t extra_len)
{
    int rc;

    if (!c)
        return -EINVAL;

    rc = conn_flush(c);
    if (rc < 0) {
        free(c->buf);
        conn_log(c, "flush-failed");
        return rc;
    }

    if (extra_len > 0) {
        char *grown = realloc(c->buf, c->len + extra_len);
        if (!grown) {
            free(c->buf);
            return -ENOMEM;
        }
        c->buf = grown;
        memcpy(c->buf + c->len, extra, extra_len);
        c->len += extra_len;

        rc = conn_flush(c);
        if (rc < 0)
            return rc;
    }

    free(c->buf);
    c->len = 0;
    return 0;
}

void conn_put(struct conn *c)
{
    if (!c)
        return;
    if (--c->refcnt == 0) {
        free(c->buf);
        free(c);
    }
}
