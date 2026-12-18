"""旧版运维 CLI：按槽位列出主机。"""

import sys

from legacy.settings import parse_hosts


def main(argv):
    for slot, host in enumerate(parse_hosts(argv[1] if len(argv) > 1 else "")):
        print(f"slot{slot}: {host or '<empty>'}")


if __name__ == "__main__":
    main(sys.argv)
