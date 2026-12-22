#include <pthread.h>
#include <stdlib.h>

#include "relay.h"

static pthread_t tid;

static void *worker_main(void *arg)
{
    char *msg;

    (void)arg;
    while ((msg = queue_pop()) != NULL) {
        if (dispatch_deliver(msg) != 0)
            fprintf(stderr, "deliver failed\n");
        free(msg);
    }
    dispatch_shutdown();
    return NULL;
}

int worker_start(void)
{
    return pthread_create(&tid, NULL, worker_main, NULL);
}

void worker_stop(void)
{
    queue_finish();
    pthread_join(tid, NULL);
}
