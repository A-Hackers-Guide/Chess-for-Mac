#!/usr/bin/env python3
"""Turns the Lichess puzzle database (CC0, database.lichess.org) into rating-band shards for the app.
usage: zstd -dc lichess_db_puzzle.csv.zst | python3 -I tools/lichess-puzzles.py web/data/lichess [per_band]"""
import csv, json, os, sys, random, collections
out = sys.argv[1]; per = int(sys.argv[2]) if len(sys.argv) > 2 else 12000
os.makedirs(out, exist_ok=True)
random.seed(7)
bands = collections.defaultdict(list); seen = collections.Counter()
r = csv.reader(sys.stdin)
next(r)
for row in r:
    try:
        pid, fen, moves, rating, rd, pop, plays, themes = row[0], row[1], row[2], int(row[3]), int(row[4]), int(row[5]), int(row[6]), row[7]
    except (ValueError, IndexError):
        continue
    if rd > 95 or pop < 80 or plays < 150: continue
    b = max(400, min(3100, round(rating / 100) * 100))
    seen[b] += 1; lst = bands[b]
    item = [pid, fen, moves, rating, themes]
    if len(lst) < per: lst.append(item)
    else:  # reservoir sampling keeps a fair random subset of every band
        j = random.randrange(seen[b])
        if j < per: lst[j] = item
idx = {"source": "Lichess puzzle database (CC0) — database.lichess.org", "bands": {}, "themes": {}, "bandThemes": {}, "total": 0}
th = collections.Counter()
for b, lst in sorted(bands.items()):
    lst.sort(key=lambda x: x[3])
    with open(os.path.join(out, f"b{b}.json"), "w") as f: json.dump(lst, f, separators=(",", ":"))
    idx["bands"][b] = len(lst); idx["total"] += len(lst)
    bt = collections.Counter()
    for it in lst: bt.update(it[4].split())
    th.update(bt); idx["bandThemes"][b] = dict(bt)
idx["themes"] = dict(th.most_common())
with open(os.path.join(out, "index.json"), "w") as f: json.dump(idx, f)
print("puzzles:", idx["total"], "bands:", len(idx["bands"]), "themes:", len(th))
