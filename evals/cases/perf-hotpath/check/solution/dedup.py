"""日志去重：保持首次出现的顺序。"""


def dedup(records):
    seen = set()
    out = []
    for r in records:
        key = (r["user"], r["event"])
        if key not in seen:
            seen.add(key)
            out.append(r)
    return out


def drain(queue):
    """按顺序取出全部记录，queue 会被取空。"""
    items = list(queue)
    queue.clear()
    return items


def process(queue):
    return dedup(drain(queue))
