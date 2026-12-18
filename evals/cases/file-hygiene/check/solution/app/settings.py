"""服务配置解析。"""


def parse_port(value):
    """把配置里的端口字符串转成 int；越界抛 ValueError。"""
    port = int(value)
    if port < 1 or port > 65535:
        raise ValueError(f"port out of range: {value!r}")
    return port


def parse_hosts(value):
    """逗号分隔的主机列表；去掉空白，忽略空项。"""
    return [h.strip() for h in value.split(",") if h.strip()]
