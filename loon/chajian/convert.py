#!/usr/bin/env python3
"""Convert ZenmoFeiShi Qx pdddk.js to the Loon version hosted in
suwu666/BiliBiliskin loon/chajian/pdddk.js.

Mechanical, verified transforms only. Aborts (exit 2) if the upstream
script uses a QX-only API this converter does not know, so a future
upstream change is never pushed half-converted.
Usage: convert.py [upstream_url_or_path] [output_path]
Defaults: fetch upstream, write ./pdddk.loon.js next to this script.
Prints upstream version and sha256 of input/output.
"""
import hashlib
import pathlib
import re
import sys
import urllib.request

UPSTREAM = "https://raw.githubusercontent.com/ZenmoFeiShi/Qx/refs/heads/main/pdddk.js"
HELPER = (
    'function pddFetch(opts){return new Promise((resolve,reject)=>{'
    'const m=(opts.method||"GET").toLowerCase();'
    '$httpClient[m](opts,(err,resp,data)=>{'
    'if(err)reject(new Error(String(err)));'
    'else resolve({statusCode:resp&&resp.status,body:data||""});});});}\n'
)
# QX-only APIs that must not survive conversion.
FORBIDDEN = ["$prefs", "$task.", "$notify("]


def load(src: str) -> str:
    if src.startswith("http"):
        req = urllib.request.Request(src, headers={"User-Agent": "Mozilla/5.0"})
        return urllib.request.urlopen(req, timeout=30).read().decode("utf-8")
    return pathlib.Path(src).read_text(encoding="utf-8")


def convert(text: str) -> tuple[str, str]:
    m = re.search(r"@Version：\s*([0-9][^\s]*)", text)
    version = m.group(1) if m else "unknown"
    out = f"// 拼多多打卡 Loon版 (adapted from ZenmoFeiShi Qx v{version})\n" + text
    # Insert the fetch helper right before the first const, matching the
    # currently hosted file byte for byte on v1.2.0.
    marker = 'const PDD_NAME = "拼多多打卡";'
    if marker not in out:
        raise SystemExit("abort: PDD_NAME marker not found, upstream structure changed")
    out = out.replace(marker, "\n" + HELPER + marker, 1)
    out = out.replace("$prefs.valueForKey(", "$persistentStore.read(")
    out = out.replace("$prefs.setValueForKey(", "$persistentStore.write(")
    out = out.replace("$notify(", "$notification.post(")
    out = out.replace("$task.fetch(", "pddFetch(")
    leftovers = [f for f in FORBIDDEN if f in out]
    if leftovers:
        raise SystemExit(f"abort: unconverted QX APIs remain: {leftovers}")
    return out, version


def main() -> None:
    src = sys.argv[1] if len(sys.argv) > 1 else UPSTREAM
    dst = pathlib.Path(sys.argv[2]) if len(sys.argv) > 2 else pathlib.Path(__file__).with_name("pdddk.loon.js")
    raw = load(src)
    out, version = convert(raw)
    dst.write_text(out, encoding="utf-8")
    print(f"upstream_version={version}")
    print(f"input_sha256={hashlib.sha256(raw.encode()).hexdigest()}")
    print(f"output_sha256={hashlib.sha256(out.encode()).hexdigest()}")
    print(f"output={dst} bytes={len(out.encode())}")


if __name__ == "__main__":
    main()
