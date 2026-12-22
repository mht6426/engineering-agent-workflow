# relay

从标准输入逐行读取消息并转发。

## 架构

消息由 `src/ingest.c` 读入后交给线程池（`src/pool.c`）并发处理，再由 `src/sink_net.c` 发往远端采集服务器。
线程池大小由 `POOL_SIZE` 决定。

## 构建

    make
    ./relay out.txt < input.txt
