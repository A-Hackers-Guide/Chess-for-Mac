#!/usr/bin/env python3
"""Writes altstore.json — an AltStore / SideStore source for the iPhone/iPad app.
Add it in AltStore or SideStore (Sources › +) with:
  https://raw.githubusercontent.com/A-Hackers-Guide/Chess-for-Mac/main/altstore.json
Usage: altstore-source.py <version> <ipa path> <release notes>"""
import datetime, json, os, sys
version, ipa, notes = sys.argv[1], sys.argv[2], sys.argv[3] if len(sys.argv) > 3 else ''
repo = 'A-Hackers-Guide/Chess-for-Mac'
raw = f'https://raw.githubusercontent.com/{repo}/main'
dl = f'https://github.com/{repo}/releases/download/v{version}/Chess.ipa'
size = os.path.getsize(ipa)
date = datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
desc = 'A chess trainer: play bots and coaches, puzzles, lessons, openings, endgames, game review and trainers — all offline with Stockfish.'
app = {
    'name': 'Chess', 'bundleIdentifier': 'local.chesstrainer.ios', 'developerName': 'A-Hackers-Guide',
    'subtitle': 'Play, review and train offline', 'localizedDescription': desc,
    'iconURL': f'{raw}/altstore/icon.png', 'tintColor': '81b64c', 'category': 'games', 'screenshots': [],
    'versions': [{'version': version, 'buildVersion': version, 'date': date, 'localizedDescription': notes,
                  'downloadURL': dl, 'size': size, 'minOSVersion': '17.0'}],
    'appPermissions': {'entitlements': [], 'privacy': {}},
    # older AltStore clients read these top-level fields
    'version': version, 'versionDate': date, 'versionDescription': notes, 'downloadURL': dl, 'size': size,
}
src = {'name': 'Chess', 'identifier': 'local.chesstrainer.source', 'subtitle': 'Chess trainer for iPhone & iPad',
       'description': desc, 'iconURL': f'{raw}/altstore/icon.png', 'tintColor': '81b64c',
       'website': f'https://github.com/{repo}', 'apps': [app], 'news': []}
json.dump(src, open('altstore.json', 'w'), indent=2)
print('✓ altstore.json', version)
