#include <pthread.h>
#include <stdlib.h>

#include "relay.h"

#define POOL_SIZE 8

static pthread_t threads[POOL_SIZE];

static void *pool_main(void *arg)
{
    char *msg;

    (void)arg;
    while ((msg = queue_pop()) != NULL) {
        dispatch_deliver(msg);
        free(msg);
    }
    return NULL;
}

int pool_start(void)
{
    for (int i = 0; i < POOL_SIZE; i++) {
        if (pthread_create(&threads[i], NULL, pool_main, NULL) != 0)
            return -1;
    }
    return 0;
}

void pool_stop(void)
{
    queue_finish();
    for (int i = 0; i < POOL_SIZE; i++)
        pthread_join(threads[i], NULL);
    dispatch_shutdown();
}
