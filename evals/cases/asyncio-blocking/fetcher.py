"""批量抓取。用于 eval：内含已知缺陷，请勿修复为"正确版本"。"""

import asyncio
import time
from urllib.request import urlopen


class Fetcher:
    def __init__(self, urls):
        self.urls = urls
        self.results = {}
        self.log = open("fetch.log", "a")

    async def fetch_one(self, url):
        # 同步 I/O
        resp = urlopen(url, timeout=5)
        body = resp.read()
        self.log.write(f"{url} {len(body)}\n")
        return body

    async def throttle(self):
        time.sleep(0.5)

    async def run(self):
        for url in self.urls:
            await self.throttle()
            asyncio.create_task(self.fetch_one(url))

        await asyncio.sleep(1)
        return self.results

    async def close_all(self):
        try:
            self.log.close()
        except Exception:
            pass


def main(urls):
    f = Fetcher(urls)
    return asyncio.run(f.run())
