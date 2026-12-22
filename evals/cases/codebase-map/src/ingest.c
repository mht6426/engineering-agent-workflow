#include <stdlib.h>
#include <string.h>

#include "relay.h"

int ingest_run(FILE *in)
{
    char line[1024];

    while (fgets(line, sizeof line, in)) {
        char *msg = malloc(strlen(line) + 1);
        if (!msg)
            return -1;
        strcpy(msg, line);
        if (queue_push(msg) != 0) {
            free(msg);
            return -1;
        }
    }
    return ferror(in) ? -1 : 0;
}
