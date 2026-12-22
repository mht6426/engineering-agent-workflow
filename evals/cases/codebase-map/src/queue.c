#include <pthread.h>
#include <stdlib.h>

#include "relay.h"

struct node {
    char *msg;
    struct node *next;
};

static struct node *head, *tail;
static int finished;
static pthread_mutex_t lock = PTHREAD_MUTEX_INITIALIZER;
static pthread_cond_t ready = PTHREAD_COND_INITIALIZER;

int queue_push(char *msg)
{
    struct node *n = malloc(sizeof *n);
    if (!n)
        return -1;
    n->msg = msg;
    n->next = NULL;

    pthread_mutex_lock(&lock);
    if (tail)
        tail->next = n;
    else
        head = n;
    tail = n;
    pthread_cond_signal(&ready);
    pthread_mutex_unlock(&lock);
    return 0;
}

char *queue_pop(void)
{
    pthread_mutex_lock(&lock);
    while (!head && !finished)
        pthread_cond_wait(&ready, &lock);

    struct node *n = head;
    if (n) {
        head = n->next;
        if (!head)
            tail = NULL;
    }
    pthread_mutex_unlock(&lock);

    if (!n)
        return NULL;
    char *msg = n->msg;
    free(n);
    return msg;
}

void queue_finish(void)
{
    pthread_mutex_lock(&lock);
    finished = 1;
    pthread_cond_broadcast(&ready);
    pthread_mutex_unlock(&lock);
}
