#include <netdb.h>
#include <string.h>
#include <sys/socket.h>
#include <unistd.h>

#include "relay.h"

static int sock = -1;

static int net_write(const char *data, size_t len)
{
    while (len > 0) {
        ssize_t n = send(sock, data, len, 0);
        if (n < 0)
            return -1;
        data += n;
        len -= (size_t)n;
    }
    return 0;
}

static void net_close(void)
{
    close(sock);
    sock = -1;
}

static const struct sink_ops net_ops = { net_write, net_close };

int sink_net_init(const char *host, const char *port)
{
    struct addrinfo hints, *res;

    memset(&hints, 0, sizeof hints);
    hints.ai_socktype = SOCK_STREAM;
    if (getaddrinfo(host, port, &hints, &res) != 0)
        return -1;
    sock = socket(res->ai_family, res->ai_socktype, res->ai_protocol);
    if (sock < 0 || connect(sock, res->ai_addr, res->ai_addrlen) != 0) {
        if (sock >= 0)
            close(sock);
        freeaddrinfo(res);
        return -1;
    }
    freeaddrinfo(res);
    dispatch_register(&net_ops);
    return 0;
}
