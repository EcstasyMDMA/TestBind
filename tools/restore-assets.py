#!/usr/bin/env python3
"""Restore pinned vendor files from the upstream release archives."""
import argparse
import gzip
import hashlib
import io
import json
import tarfile
from pathlib import Path
from urllib.request import Request, urlopen
import zipfile

root = Path(__file__).resolve().parent.parent
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("target", choices=("all", "android", "firefox", "chromium"), nargs="?", default="all")
args = parser.parse_args()
prefix = {"android": "android/", "firefox": "browser/firefox/", "chromium": "browser/chromium/"}.get(args.target, "")
lock = json.loads((root / "asset-lock.json").read_text(encoding="utf-8"))
archive_cache = {}
total = 0
for name, spec in lock.items():
    if not name.startswith(prefix):
        continue
    target = (root / name).resolve()
    if not target.is_relative_to(root):
        raise SystemExit(f"Invalid destination: {name}")
    def verified(data):
        return hashlib.sha256(data).hexdigest() == spec["sha256"]
    if target.is_file() and verified(target.read_bytes()):
        total += 1
        continue
    url = spec["url"]
    if url not in archive_cache:
        with urlopen(Request(url, headers={"User-Agent": "TestBind asset restore"}), timeout=45) as response:
            data = response.read(48 * 1024 * 1024 + 1)
        if len(data) > 48 * 1024 * 1024:
            raise SystemExit(f"Archive too large: {url}")
        archive_cache[url] = zipfile.ZipFile(io.BytesIO(data)) if spec["kind"] == "zip" else tarfile.open(fileobj=io.BytesIO(data), mode="r:gz")
    archive = archive_cache[url]
    member = spec["member"]
    if spec["kind"] == "zip":
        data = archive.read(member)
    else:
        file = archive.extractfile(member)
        if file is None:
            raise SystemExit(f"Missing upstream asset: {member}")
        with file:
            data = file.read()
        if spec["kind"] == "tgz+gzip":
            data = gzip.decompress(data)
    if not verified(data):
        raise SystemExit(f"Checksum mismatch: {name}")
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(data)
    total += 1
print(f"TestBind: {total} pinned assets verified.")
