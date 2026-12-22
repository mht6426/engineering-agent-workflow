#include <fcntl.h>
#include <unistd.h>

#include "relay.h"

static int fd = -1;

static int file_write(const char *data, size_t len)
{
    while (len > 0) {
        ssize_t n = write(fd, data, len);
        if (n < 0)
            return -1;
        data += n;
        len -= (size_t)n;
    }
    return 0;
}

static void file_close(void)
{
    close(fd);
    fd = -1;
}

static const struct sink_ops file_ops = { file_write, file_close };

int sink_file_init(const char *path)
{
    fd = open(path, O_WRONLY | O_CREAT | O_APPEND, 0644);
    if (fd < 0)
        return -1;
    dispatch_register(&file_ops);
    return 0;
}
