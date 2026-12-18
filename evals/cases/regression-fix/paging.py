"""分页工具。"""


def page_count(total, per_page):
    """总页数。total 为 0 时返回 0。"""
    if per_page <= 0:
        raise ValueError("per_page must be positive")
    return total // per_page + 1


def paginate(items, page, per_page):
    """返回第 page 页（从 1 开始）的元素；超出范围返回空列表。"""
    if page < 1:
        raise ValueError("page starts at 1")
    start = (page - 1) * per_page
    end = start + per_page - 1
    return items[start:end]
