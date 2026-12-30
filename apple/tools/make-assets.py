#!/usr/bin/env python3
"""Builds the asset catalogs for every Apple target from apple/tools/make_icons.swift output and the
permissively licensed Chessnut piece SVGs (Apache-2.0, web/img/pieces/chessnut).
  python3 apple/tools/make-assets.py
"""
import json, os, shutil, subprocess
root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
icons = os.path.join(root, 'build/icons')
os.makedirs(os.path.join(root, 'build'), exist_ok=True)
subprocess.check_call(['xcrun', 'swiftc', '-O', '-o', 'build/make_icons', 'apple/tools/make_icons.swift', '-framework', 'AppKit'], cwd=root)
subprocess.check_call([os.path.join(root, 'build/make_icons'), icons])
INFO = {"info": {"author": "xcode", "version": 1}}
def catalog(path):
    shutil.rmtree(path, ignore_errors=True); os.makedirs(path); json.dump(INFO, open(os.path.join(path, 'Contents.json'), 'w'), indent=1); return path
def folder(path, contents):
    os.makedirs(path, exist_ok=True); json.dump({**contents, **INFO}, open(os.path.join(path, 'Contents.json'), 'w'), indent=1)
def cp(name, dst, new=None): shutil.copy(os.path.join(icons, name), os.path.join(dst, new or name))
def sized(src, dst, px):
    subprocess.check_call(['sips', '-z', str(px), str(px), os.path.join(icons, src), '--out', dst], stdout=subprocess.DEVNULL)
def accent(cat):
    folder(os.path.join(cat, 'AccentColor.colorset'), {"colors": [{"idiom": "universal", "color": {"color-space": "srgb", "components": {"red": "0.400", "green": "0.640", "blue": "0.250", "alpha": "1.000"}}}]})

# iOS / iPadOS (single 1024 universal icon)
c = catalog(os.path.join(root, 'apple/iOS/Assets.xcassets')); accent(c)
d = os.path.join(c, 'AppIcon.appiconset'); folder(d, {"images": [{"filename": "icon.png", "idiom": "universal", "platform": "ios", "size": "1024x1024"}]}); cp('full_1024.png', d, 'icon.png')
# watchOS
c = catalog(os.path.join(root, 'apple/Watch/Assets.xcassets')); accent(c)
d = os.path.join(c, 'AppIcon.appiconset'); folder(d, {"images": [{"filename": "icon.png", "idiom": "universal", "platform": "watchos", "size": "1024x1024"}]}); cp('full_1024.png', d, 'icon.png')
# macOS (all sizes)
c = catalog(os.path.join(root, 'apple/Mac/Assets.xcassets')); accent(c)
d = os.path.join(c, 'AppIcon.appiconset'); imgs = []
os.makedirs(d, exist_ok=True)
for s in (16, 32, 128, 256, 512):
    for sc in (1, 2):
        fn = f'icon_{s}@{sc}x.png'; sized('mac_1024.png', os.path.join(d, fn), s * sc)
        imgs.append({"filename": fn, "idiom": "mac", "scale": f"{sc}x", "size": f"{s}x{s}"})
folder(d, {"images": imgs})
# tvOS: layered App Icon (small + App Store) and Top Shelf
c = catalog(os.path.join(root, 'apple/TV/Assets.xcassets')); accent(c)
b = os.path.join(c, 'App Icon & Top Shelf Image.brandassets')
def stack(name, files, size):
    s = os.path.join(b, name + '.imagestack'); folder(s, {"layers": [{"filename": "Front.imagestacklayer"}, {"filename": "Back.imagestacklayer"}]})
    for layer in ('Front', 'Back'):
        L = os.path.join(s, layer + '.imagestacklayer'); folder(L, {})
        I = os.path.join(L, 'Content.imageset'); imgs = []
        os.makedirs(I, exist_ok=True)
        for scale, f in files:
            fn = f'{layer.lower()}{"" if scale == "1x" else "@2x"}.png'; cp(f'{f}_{layer.lower()}.png', I, fn)
            imgs.append({"filename": fn, "idiom": "tv", "scale": scale})
        folder(I, {"images": imgs})
stack('App Icon', [("1x", "tv_small"), ("2x", "tv_small@2x")], "400x240")
stack('App Icon - App Store', [("1x", "tv_large")], "1280x768")
for name, files in (('Top Shelf Image', [("1x", "topshelf"), ("2x", "topshelf@2x")]), ('Top Shelf Image Wide', [("1x", "topshelf_wide"), ("2x", "topshelf_wide@2x")])):
    I = os.path.join(b, name + '.imageset'); os.makedirs(I, exist_ok=True)
    for sc, f in files: cp(f + '.png', I)
    folder(I, {"images": [{"filename": f + '.png', "idiom": "tv", "scale": sc} for sc, f in files]})
folder(b, {"assets": [
    {"filename": "App Icon - App Store.imagestack", "idiom": "tv", "role": "primary-app-icon", "size": "1280x768"},
    {"filename": "App Icon.imagestack", "idiom": "tv", "role": "primary-app-icon", "size": "400x240"},
    {"filename": "Top Shelf Image Wide.imageset", "idiom": "tv", "role": "top-shelf-image-wide", "size": "2320x720"},
    {"filename": "Top Shelf Image.imageset", "idiom": "tv", "role": "top-shelf-image", "size": "1920x720"}]})
# visionOS: solid image stack (Front, Back)
c = catalog(os.path.join(root, 'apple/Vision/Assets.xcassets')); accent(c)
s = os.path.join(c, 'AppIcon.solidimagestack'); folder(s, {"layers": [{"filename": "Front.solidimagestacklayer"}, {"filename": "Back.solidimagestacklayer"}]})
for layer, f in (('Front', 'vision_front.png'), ('Back', 'vision_back.png')):
    L = os.path.join(s, layer + '.solidimagestacklayer'); folder(L, {})
    I = os.path.join(L, 'Content.imageset'); os.makedirs(I, exist_ok=True); cp(f, I, 'layer.png')
    folder(I, {"images": [{"filename": "layer.png", "idiom": "vision", "scale": "2x"}]})
# Shared piece art (vector) for TV, Watch, Vision and widgets
c = catalog(os.path.join(root, 'apple/Shared/Pieces.xcassets'))
src = os.path.join(root, 'web/img/pieces/chessnut')
for f in sorted(os.listdir(src)):
    if not f.endswith('.svg'): continue
    I = os.path.join(c, f[:-4] + '.imageset'); os.makedirs(I, exist_ok=True); shutil.copy(os.path.join(src, f), I)
    folder(I, {"images": [{"filename": f, "idiom": "universal"}], "properties": {"preserves-vector-representation": True}})
# App Store marketing icon (no alpha)
shutil.copy(os.path.join(icons, 'full_1024.png'), os.path.join(root, 'apple/AppStoreIcon-1024.png'))
print('asset catalogs written')
