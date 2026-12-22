CC ?= cc
CFLAGS ?= -Wall -Wextra -O2 -g
OBJS = src/main.o src/ingest.o src/queue.o src/worker.o src/dispatch.o src/sink_file.o

relay: $(OBJS)
	$(CC) $(CFLAGS) -pthread -o $@ $(OBJS)

clean:
	rm -f relay $(OBJS)

.PHONY: clean
