"""旧版运维 CLI 的配置解析。"""


def parse_hosts(value):
    """逗号分隔的主机列表。

    保留空项：legacy/cli.py 按位置编号输出槽位，下游脚本依赖编号稳定。
    """
    return value.split(",")
