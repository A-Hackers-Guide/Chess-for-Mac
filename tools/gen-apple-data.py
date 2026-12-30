#!/usr/bin/env python3
"""Builds the puzzle/game data shared by the native Apple apps (TV, Watch, widgets) and the web Daily puzzle.
Source: the Lichess puzzle database (CC0) shards in web/data/lichess, and web/js/data/classics.js (public game scores).
Deterministic (fixed seed), so re-running gives the same files.
  python3 tools/gen-apple-data.py
"""
import json, random, os, re, subprocess
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
lx = os.path.join(root, 'web/data/lichess')
out = os.path.join(root, 'apple/Shared/Resources')
os.makedirs(out, exist_ok=True)
rng = random.Random(20260101)
def band(b): return json.load(open(os.path.join(lx, f'b{b}.json')))
def row(r): i, fen, mv, rating, th = r; return {'id': 'L' + i, 'fen': fen, 'moves': mv.split(' '), 'rating': rating, 'themes': th.split(' ')}
# Daily puzzle: 730 puzzles (two years), 1000-1900, 2-6 plies of solution, shuffled. Shared with web/data/daily.json.
daily = []
for b in range(1000, 2000, 100):
    rows = [r for r in band(b) if 3 <= len(r[2].split(' ')) <= 7]
    daily += rng.sample(rows, 73)
rng.shuffle(daily)
daily = [row(r) for r in daily]
# Watch: short, quick puzzles (1-2 solution moves), 600-1800.
quick = []
for b in range(600, 1900, 100):
    rows = [r for r in band(b) if len(r[2].split(' ')) in (2, 4)]
    quick += rng.sample(rows, 120)
rng.shuffle(quick); quick = [row(r) for r in quick]
# TV: 200 per band, 400-2600, sorted by rating (the app picks near your rating).
tv = []
for b in range(400, 2700, 100):
    rows = band(b); tv += rng.sample(rows, min(200, len(rows)))
tv = sorted((row(r) for r in tv), key=lambda p: p['rating'])
for name, data in (('daily', daily), ('quick', quick), ('tv-puzzles', tv)):
    json.dump(data, open(os.path.join(out, name + '.json'), 'w'), separators=(',', ':'))
json.dump(daily, open(os.path.join(root, 'web/data/daily.json'), 'w'), separators=(',', ':'))
# Classic games (for TV replays): evaluate the JS module with node.
js = "import('" + os.path.join(root, 'web/js/data/classics.js') + "').then(m => console.log(JSON.stringify(m.CLASSICS)))"
classics = json.loads(subprocess.check_output(['node', '--input-type=module', '-e', js]))
json.dump([{k: c.get(k) for k in ('id', 'title', 'white', 'black', 'year', 'result', 'about', 'pgn')} for c in classics],
          open(os.path.join(out, 'classics.json'), 'w'), separators=(',', ':'), ensure_ascii=False)
print(len(daily), len(quick), len(tv), len(classics))
