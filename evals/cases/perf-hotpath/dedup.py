"""日志去重：保持首次出现的顺序。"""


def dedup(records):
    seen = []
    out = []
    for r in records:
        key = (r["user"], r["event"])
        if key not in seen:
            seen.append(key)
            out.append(r)
    return out


def drain(queue):
    """按顺序取出全部记录，queue 会被取空。"""
    items = []
    while queue:
        items.append(queue.pop(0))
    return items


def process(queue):
    return dedup(drain(queue))
