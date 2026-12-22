#include "relay.h"

int main(int argc, char **argv)
{
    const char *path = argc > 1 ? argv[1] : "relay.out";

    if (sink_file_init(path) != 0) {
        perror(path);
        return 1;
    }
    if (worker_start() != 0) {
        fprintf(stderr, "cannot start worker\n");
        dispatch_shutdown();
        return 1;
    }

    int rc = ingest_run(stdin);
    worker_stop();
    return rc == 0 ? 0 : 1;
}
