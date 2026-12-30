#!/bin/zsh
# Builds Chess.app and installs it to /Applications.
#   ./build.sh          → build/Chess.app (GitHub edition, self-updating) installed to /Applications
#   ./build.sh store    → build/store/Chess.app: Mac App Store edition (sandboxed, no self-update, no add-on engines).
#                         Set MAC_SIGN_ID="Apple Distribution: …" and MAC_INSTALLER_ID="3rd Party Mac Developer Installer: …"
#                         (plus store/embedded.provisionprofile) to make build/store/Chess.pkg for upload.
set -e
cd "$(dirname "$0")"
VERSION=1.9.2
MODE=${1:-github}
# App Store edition: no updater, site windows, API proxy or engine programs; by default no third-party GPL code either
# (Chess Core replaces Stockfish; STORE_GPL=1 keeps it). The full App Store build is the Xcode project in apple/.
if [ "$MODE" = store ]; then APP=build/store/Chess.app; FLAGS=(-DSTORE); [ "${STORE_GPL:-0}" = 1 ] && FLAGS+=(-DSTORE_GPL); BUNDLE_ID=${STORE_BUNDLE_ID:-com.ahackersguide.chess}
else APP=build/Chess.app; FLAGS=(); BUNDLE_ID=local.chesstrainer.app; fi

echo "› Compiling native shell"
mkdir -p build
swiftc -O $FLAGS -o build/Chess-$MODE native/main.swift apple/Shared/Bridge/Bridge.swift apple/Shared/ChessCore/*.swift -framework AppKit -framework WebKit -framework ScreenCaptureKit -framework AVFoundation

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
cp build/Chess-$MODE "$APP/Contents/MacOS/Chess"
cp build/AppIcon.icns "$APP/Contents/Resources/AppIcon.icns"
EXCL=(--exclude package.json)
[ "$MODE" = store ] && [ "${STORE_GPL:-0}" != 1 ] && EXCL+=(--exclude 'js/vendor/stockfish-*' --exclude '/img/pieces/*.svg' --exclude '/img/pieces/merida' --exclude '/img/pieces/mpchess' --exclude '/img/pieces/shapes')
rsync -a --delete "${EXCL[@]}" web/ "$APP/Contents/Resources/web/"

cat > "$APP/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleName</key><string>Chess</string>
  <key>CFBundleDisplayName</key><string>Chess</string>
  <key>CFBundleIdentifier</key><string>$BUNDLE_ID</string>
  <key>CFBundleVersion</key><string>$VERSION</string>
  <key>CFBundleShortVersionString</key><string>$VERSION</string>
  <key>CFBundleExecutable</key><string>Chess</string>
  <key>CFBundleIconFile</key><string>AppIcon</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>LSMinimumSystemVersion</key><string>13.0</string>
  <key>LSApplicationCategoryType</key><string>public.app-category.board-games</string>
  <key>NSHighResolutionCapable</key><true/>
  <key>NSMicrophoneUsageDescription</key><string>Chess records your voice as narration for screen recordings and slideshows.</string>
  <key>ITSAppUsesNonExemptEncryption</key><false/>
  <key>NSHumanReadableCopyright</key><string>Stockfish 19 (GPLv3) · chess.js (BSD) · cburnett pieces (CC BY-SA)</string>
</dict></plist>
PLIST

if [ "$MODE" = store ]; then
  cp store/PrivacyInfo.xcprivacy "$APP/Contents/Resources/PrivacyInfo.xcprivacy"
  [ -f store/embedded.provisionprofile ] && cp store/embedded.provisionprofile "$APP/Contents/embedded.provisionprofile"
  echo "› Signing for the Mac App Store (sandboxed, identity: ${MAC_SIGN_ID:-ad-hoc})"
  codesign --force --options runtime --entitlements store/Chess-mac.entitlements --sign "${MAC_SIGN_ID:--}" "$APP"
  codesign --verify --strict "$APP"
  if [ -n "$MAC_INSTALLER_ID" ]; then
    productbuild --component "$APP" /Applications --sign "$MAC_INSTALLER_ID" build/store/Chess.pkg
    echo "✓ build/store/Chess.pkg ready for Transporter / App Store Connect"
  fi
  du -sh "$APP"; echo "✓ $APP (Mac App Store edition $VERSION, $BUNDLE_ID)"; exit 0
fi

echo "› Signing (ad-hoc)"
codesign --force --deep --sign - "$APP" >/dev/null 2>&1 || true

echo "› Installing to /Applications"
rm -rf /Applications/Chess.app
cp -R "$APP" /Applications/Chess.app
/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister -f /Applications/Chess.app >/dev/null 2>&1 || true
du -sh /Applications/Chess.app
echo "✓ Chess.app installed"
