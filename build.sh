#!/bin/zsh
# Builds Chess.app and installs it to /Applications.
set -e
cd "$(dirname "$0")"
APP=build/Chess.app
VERSION=1.9.1

echo "› Compiling native shell"
mkdir -p build
swiftc -O -o build/Chess native/main.swift -framework AppKit -framework WebKit -framework ScreenCaptureKit -framework AVFoundation

echo "› Making icon"
if [ ! -f build/AppIcon.icns ] || [ native/make_icon.swift -nt build/AppIcon.icns ]; then
  swiftc -O -o build/make_icon native/make_icon.swift -framework AppKit
  ./build/make_icon build/icon_1024.png
  rm -rf build/AppIcon.iconset && mkdir build/AppIcon.iconset
  for s in 16 32 128 256 512; do
    sips -z $s $s build/icon_1024.png --out build/AppIcon.iconset/icon_${s}x${s}.png >/dev/null
    sips -z $((s*2)) $((s*2)) build/icon_1024.png --out build/AppIcon.iconset/icon_${s}x${s}@2x.png >/dev/null
  done
  iconutil -c icns build/AppIcon.iconset -o build/AppIcon.icns
fi

echo "› Assembling bundle"
rm -rf "$APP"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"
cp build/Chess "$APP/Contents/MacOS/Chess"
cp build/AppIcon.icns "$APP/Contents/Resources/AppIcon.icns"
rsync -a --delete --exclude package.json web/ "$APP/Contents/Resources/web/"

cat > "$APP/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleName</key><string>Chess</string>
  <key>CFBundleDisplayName</key><string>Chess</string>
  <key>CFBundleIdentifier</key><string>local.chesstrainer.app</string>
  <key>CFBundleVersion</key><string>$VERSION</string>
  <key>CFBundleShortVersionString</key><string>$VERSION</string>
  <key>CFBundleExecutable</key><string>Chess</string>
  <key>CFBundleIconFile</key><string>AppIcon</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>LSMinimumSystemVersion</key><string>13.0</string>
  <key>LSApplicationCategoryType</key><string>public.app-category.board-games</string>
  <key>NSHighResolutionCapable</key><true/>
  <key>NSMicrophoneUsageDescription</key><string>Chess records your voice as narration for screen recordings and slideshows.</string>
  <key>NSHumanReadableCopyright</key><string>Stockfish 19 (GPLv3) · chess.js (BSD) · cburnett pieces (CC BY-SA)</string>
</dict></plist>
PLIST

echo "› Signing (ad-hoc)"
codesign --force --deep --sign - "$APP" >/dev/null 2>&1 || true

echo "› Installing to /Applications"
rm -rf /Applications/Chess.app
cp -R "$APP" /Applications/Chess.app
/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister -f /Applications/Chess.app >/dev/null 2>&1 || true
du -sh /Applications/Chess.app
echo "✓ Chess.app installed"
