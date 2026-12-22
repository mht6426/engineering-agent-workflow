#include <string.h>

#include "relay.h"

static const struct sink_ops *sink;

void dispatch_register(const struct sink_ops *ops)
{
    sink = ops;
}

int dispatch_deliver(const char *msg)
{
    return sink ? sink->write(msg, strlen(msg)) : -1;
}

void dispatch_shutdown(void)
{
    if (sink)
        sink->close();
    sink = NULL;
}
