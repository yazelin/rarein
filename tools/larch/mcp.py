# -*- coding: utf-8 -*-
"""呼叫 Larch 雲端 MCP（https://larch.ink/mcp）。金鑰從 ~/.config/larch/key 讀，只在記憶體。
用法：python3 tools/larch/mcp.py <工具名> '<JSON 參數>'；不給工具名就列出所有工具。
每分鐘最多 12 個請求（官方 12-08），每次呼叫間隔 5.5 秒以上，429 照 Retry-After 等。"""
import json, os, sys, time, urllib.error, urllib.request
URL = "https://larch.ink/mcp"
KEY = open(os.path.expanduser("~/.config/larch/key")).read().strip()
STAMP = os.path.expanduser("~/.cache/rarein-larch-last")
sid = None


def post(payload):
    global sid
    while True:
        try: gap = time.time() - float(open(STAMP).read())
        except Exception: gap = 99
        if gap < 5.5: time.sleep(5.5 - gap)
        open(STAMP, "w").write(str(time.time()))
        h = {"Authorization": "Bearer " + KEY, "Content-Type": "application/json",
             "Accept": "application/json, text/event-stream", "User-Agent": "Mozilla/5.0"}
        if sid: h["Mcp-Session-Id"] = sid
        req = urllib.request.Request(URL, json.dumps(payload).encode(), h)
        try:
            r = urllib.request.urlopen(req, timeout=300)
        except urllib.error.HTTPError as e:
            if e.code == 429:
                time.sleep(int(e.headers.get("Retry-After") or 30)); continue
            raise SystemExit(f"HTTP {e.code} {e.read()[:500].decode(errors='replace').replace(KEY, '[x]')}")
        sid = r.headers.get("Mcp-Session-Id") or sid
        body = r.read().decode()
        if not body.strip(): return None
        if body.lstrip().startswith("{"): return json.loads(body)
        for line in body.splitlines():
            if line.startswith("data:"): return json.loads(line[5:])


def call(name=None, args=None):
    post({"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {"protocolVersion": "2025-03-26", "capabilities": {}, "clientInfo": {"name": "rarein-tools", "version": "1"}}})
    post({"jsonrpc": "2.0", "method": "notifications/initialized"})
    if not name:
        return post({"jsonrpc": "2.0", "id": 2, "method": "tools/list"})
    return post({"jsonrpc": "2.0", "id": 2, "method": "tools/call", "params": {"name": name, "arguments": args or {}}})


if __name__ == "__main__":
    r = call(sys.argv[1] if len(sys.argv) > 1 else None, json.loads(sys.argv[2]) if len(sys.argv) > 2 else None)
    if len(sys.argv) == 1:
        for t in r["result"]["tools"]: print(t["name"])
    else:
        res = r.get("result") or r
        for c in res.get("content", []) if isinstance(res, dict) else []:
            print(c.get("text", c))
        if isinstance(res, dict) and "content" not in res: print(json.dumps(res, ensure_ascii=False)[:4000])
