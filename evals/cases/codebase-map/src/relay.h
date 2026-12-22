#ifndef RELAY_H
#define RELAY_H

#include <stddef.h>
#include <stdio.h>

struct sink_ops {
    int (*write)(const char *data, size_t len);
    void (*close)(void);
};

/* ingest.c */
int ingest_run(FILE *in);

/* queue.c */
int queue_push(char *msg);
char *queue_pop(void);
void queue_finish(void);

/* worker.c */
int worker_start(void);
void worker_stop(void);

/* dispatch.c */
void dispatch_register(const struct sink_ops *ops);
int dispatch_deliver(const char *msg);
void dispatch_shutdown(void);

/* sink_file.c */
int sink_file_init(const char *path);

#endif
