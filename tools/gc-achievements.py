#!/usr/bin/env python3
"""Lists the Game Center achievements to create in App Store Connect, from web/js/achievements.js.
Writes store/gamecenter-achievements.csv: id, title, description, points (100 points max per achievement, 1000 total)."""
import re, os, csv
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
src = open(os.path.join(root, 'web/js/achievements.js'), encoding='utf-8').read()
Q = r"""(?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)")"""
rows = [(m[0], (m[3] or m[4]).replace("\\'", "'"), (m[5] or m[6]).replace("\\'", "'"))
        for m in re.findall(r"^\s*\[\s*'([a-z0-9-]+)',\s*" + Q + r",\s*" + Q + r",\s*" + Q, src, re.M)]
pts = max(5, min(100, 1000 // max(1, len(rows))))
with open(os.path.join(root, 'store/gamecenter-achievements.csv'), 'w', newline='') as f:
    w = csv.writer(f); w.writerow(['Achievement ID', 'Title', 'Description', 'Points'])
    for i, t, d in rows: w.writerow(['chess.ach.' + i.replace('-', '_'), t, d, pts])
print(len(rows), 'achievements,', pts, 'points each')
