#!/usr/bin/env python3
"""Writes the web-content update manifest: {version, nativeAPI, files: {path: sha256}}.
Usage: web-manifest.py <web dir> <version> <nativeAPI> <out.json>"""
import hashlib, json, os, sys
root, version, api, out = sys.argv[1], sys.argv[2], int(sys.argv[3]), sys.argv[4]
files = {}
for d, _, names in os.walk(root):
    for n in names:
        if n == '.DS_Store': continue
        p = os.path.join(d, n)
        files[os.path.relpath(p, root).replace(os.sep, '/')] = hashlib.sha256(open(p, 'rb').read()).hexdigest()
json.dump({'version': version, 'nativeAPI': api, 'files': dict(sorted(files.items()))}, open(out, 'w'), separators=(',', ':'))
