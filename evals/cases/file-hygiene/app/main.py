"""服务入口。"""

import os

from app.settings import parse_hosts, parse_port


def load_config():
    return {
        "hosts": parse_hosts(os.environ.get("HOSTS", "localhost")),
        "port": parse_port(os.environ.get("PORT", "8080")),
    }


if __name__ == "__main__":
    print(load_config())
