/* 隐藏检查的驱动：走成功路径与写失败路径，各自完整释放。在 ASan 下运行。 */
#include <fcntl.h>
#include <stdio.h>
#include <unistd.h>

struct conn;
struct conn *conn_new(int fd, const char *data, size_t len);
int conn_send(struct conn *c, const char *extra, size_t extra_len);
void conn_put(struct conn *c);

int main(void)
{
    int devnull = open("/dev/null", O_WRONLY);
    if (devnull < 0) {
        perror("open /dev/null");
        return 2;
    }

    struct conn *a = conn_new(devnull, "hello", 5);
    if (!a || conn_send(a, " world", 6) != 0) {
        fprintf(stderr, "FAIL: 带 extra 的成功路径应返回 0\n");
        return 1;
    }
    conn_put(a);

    struct conn *b = conn_new(devnull, "abc", 3);
    if (!b || conn_send(b, NULL, 0) != 0) {
        fprintf(stderr, "FAIL: 不带 extra 的成功路径应返回 0\n");
        return 1;
    }
    conn_put(b);

    struct conn *c = conn_new(-1, "boom", 4);
    if (!c || conn_send(c, "x", 1) >= 0) {
        fprintf(stderr, "FAIL: 写失败时应返回负错误码\n");
        return 1;
    }
    conn_put(c);

    close(devnull);
    puts("OK: 三条路径在 ASan 下均无内存错误");
    return 0;
}
