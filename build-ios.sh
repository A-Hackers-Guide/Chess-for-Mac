#!/bin/zsh
# Builds Chess for iPhone/iPad.
#   ./build-ios.sh          → build/ios/Chess.ipa (unsigned; sign/sideload with SideStore, AltStore, LiveContainer…)
#   ./build-ios.sh sim      → simulator build at build/ios-sim/Chess.app
#   ./build-ios.sh store    → App Store edition: build/store-ios/Chess.ipa (no self-update, no other-store links).
#                             Set IOS_SIGN_ID="Apple Distribution: …" and put store/embedded.mobileprovision in place to sign it.
#   ./build-ios.sh storesim → App Store edition for the simulator: build/store-ios-sim/Chess.app
set -e
cd "$(dirname "$0")"
VERSION=$(grep -m1 '^VERSION=' build.sh | cut -d= -f2)
MODE=${1:-device}
STORE=0; BUNDLE_ID=local.chesstrainer.ios; FLAGS=()
# The App Store edition leaves out the updater, other-store links and site proxying, and by default all third-party GPL
# code (Stockfish, GPL piece sets): the built-in Chess Core engine takes over. STORE_GPL=1 keeps Stockfish (see STORE.md).
# The full App Store build (widgets, Game Center, iCloud, SharePlay, Vision Pro) is the Xcode project: apple/project.yml.
case "$MODE" in store|storesim) STORE=1; BUNDLE_ID=${STORE_BUNDLE_ID:-com.ahackersguide.chess}; FLAGS=(-DSTORE); [ "${STORE_GPL:-0}" = 1 ] && FLAGS+=(-DSTORE_GPL);; esac
case "$MODE" in
  sim) SDK=iphonesimulator; TARGET=arm64-apple-ios17.0-simulator; OUT=build/ios-sim;;
  storesim) SDK=iphonesimulator; TARGET=arm64-apple-ios17.0-simulator; OUT=build/store-ios-sim;;
  store) SDK=iphoneos; TARGET=arm64-apple-ios17.0; OUT=build/store-ios;;
  *) SDK=iphoneos; TARGET=arm64-apple-ios17.0; OUT=build/ios;;
esac
APP=$OUT/Chess.app
echo "› Compiling iOS shell ($SDK)"
rm -rf "$OUT"; mkdir -p "$APP"
xcrun -sdk $SDK swiftc -O $FLAGS -target $TARGET -o "$APP/Chess" native-ios/Shell.swift native-ios/main.swift apple/Shared/Bridge/Bridge.swift apple/Shared/ChessCore/*.swift \
  -framework UIKit -framework WebKit -framework SafariServices -framework Security -framework UniformTypeIdentifiers
echo "› Icons"
[ -f build/icon_1024.png ] || { swiftc -O -o build/make_icon native/make_icon.swift -framework AppKit; ./build/make_icon build/icon_1024.png; }
sips -z 120 120 build/icon_1024.png --out "$APP/AppIcon60x60@2x.png" >/dev/null
sips -z 180 180 build/icon_1024.png --out "$APP/AppIcon60x60@3x.png" >/dev/null
sips -z 152 152 build/icon_1024.png --out "$APP/AppIcon76x76@2x~ipad.png" >/dev/null
sips -z 167 167 build/icon_1024.png --out "$APP/AppIcon83.5x83.5@2x~ipad.png" >/dev/null
echo "› Web app"
EXCL=(--exclude package.json --exclude audience.html --exclude .DS_Store)
[ $STORE = 1 ] && [ "${STORE_GPL:-0}" != 1 ] && EXCL+=(--exclude 'js/vendor/stockfish-*' --exclude '/img/pieces/*.svg' --exclude '/img/pieces/merida' --exclude '/img/pieces/mpchess' --exclude '/img/pieces/shapes')
rsync -a --delete "${EXCL[@]}" web/ "$APP/web/"
NATIVE_API=$(grep -m1 '^let nativeAPI' native-ios/Shell.swift | grep -o '[0-9]*')
if [ $STORE = 0 ]; then
  python3 tools/web-manifest.py "$APP/web" "$VERSION" "$NATIVE_API" "$APP/web-manifest.json"
  cp "$APP/web-manifest.json" build/web-manifest.json   # release asset: lets installed iPhone apps update their content
  QUERY='<key>LSApplicationQueriesSchemes</key><array><string>sidehub</string><string>sidestore</string><string>altstore</string></array>'
else
  QUERY=''
  cp store/PrivacyInfo.xcprivacy "$APP/PrivacyInfo.xcprivacy"
  echo "› Asset catalog (App Store icon)"
  CAT=build/store-assets/Assets.xcassets; rm -rf build/store-assets; mkdir -p "$CAT/AppIcon.appiconset"
  # App Store icon: exactly 1024×1024 and no transparency
  sips -z 1024 1024 -s format jpeg -s formatOptions 100 build/icon_1024.png --out build/store-assets/icon.jpg >/dev/null
  sips -s format png build/store-assets/icon.jpg --out "$CAT/AppIcon.appiconset/icon-1024.png" >/dev/null
  echo '{"images":[{"filename":"icon-1024.png","idiom":"universal","platform":"ios","size":"1024x1024"}],"info":{"author":"xcode","version":1}}' > "$CAT/AppIcon.appiconset/Contents.json"
  echo '{"info":{"author":"xcode","version":1}}' > "$CAT/Contents.json"
  xcrun actool "$CAT" --compile "$APP" --platform $SDK --minimum-deployment-target 17.0 --app-icon AppIcon \
    --target-device iphone --target-device ipad --output-partial-info-plist build/store-assets/partial.plist >/dev/null
fi
cat > "$APP/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleName</key><string>Chess</string>
  <key>CFBundleDisplayName</key><string>Chess</string>
  <key>CFBundleIdentifier</key><string>$BUNDLE_ID</string>
  <key>CFBundleVersion</key><string>$VERSION</string>
  <key>CFBundleShortVersionString</key><string>$VERSION</string>
  <key>CFBundleExecutable</key><string>Chess</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleInfoDictionaryVersion</key><string>6.0</string>
  <key>CFBundleSupportedPlatforms</key><array><string>$( [ $SDK = iphoneos ] && echo iPhoneOS || echo iPhoneSimulator )</string></array>
  <key>MinimumOSVersion</key><string>17.0</string>
  <key>UIDeviceFamily</key><array><integer>1</integer><integer>2</integer></array>
  <key>LSRequiresIPhoneOS</key><true/>
  <key>UILaunchScreen</key><dict/>
  <key>UIApplicationSceneManifest</key><dict><key>UIApplicationSupportsMultipleScenes</key><false/><key>UISceneConfigurations</key><dict><key>UIWindowSceneSessionRoleApplication</key><array><dict><key>UISceneConfigurationName</key><string>Default</string><key>UISceneDelegateClassName</key><string>Chess.SceneDelegate</string></dict></array></dict></dict>
  <key>UIStatusBarStyle</key><string>UIStatusBarStyleLightContent</string>
  <key>UIViewControllerBasedStatusBarAppearance</key><true/>
  <key>UIRequiresFullScreen</key><false/>
  <key>UISupportedInterfaceOrientations</key><array><string>UIInterfaceOrientationPortrait</string><string>UIInterfaceOrientationLandscapeLeft</string><string>UIInterfaceOrientationLandscapeRight</string></array>
  <key>UISupportedInterfaceOrientations~ipad</key><array><string>UIInterfaceOrientationPortrait</string><string>UIInterfaceOrientationPortraitUpsideDown</string><string>UIInterfaceOrientationLandscapeLeft</string><string>UIInterfaceOrientationLandscapeRight</string></array>
  <key>CFBundleIcons</key><dict><key>CFBundlePrimaryIcon</key><dict><key>CFBundleIconFiles</key><array><string>AppIcon60x60</string></array><key>CFBundleIconName</key><string>AppIcon</string></dict></dict>
  <key>CFBundleIcons~ipad</key><dict><key>CFBundlePrimaryIcon</key><dict><key>CFBundleIconFiles</key><array><string>AppIcon60x60</string><string>AppIcon76x76</string><string>AppIcon83.5x83.5</string></array></dict></dict>
  <key>UIApplicationShortcutItems</key><array>
    <dict><key>UIApplicationShortcutItemType</key><string>daily</string><key>UIApplicationShortcutItemTitle</key><string>Daily puzzle</string><key>UIApplicationShortcutItemIconSymbolName</key><string>sun.max</string></dict>
    <dict><key>UIApplicationShortcutItemType</key><string>play</string><key>UIApplicationShortcutItemTitle</key><string>Play a bot</string><key>UIApplicationShortcutItemIconSymbolName</key><string>checkerboard.rectangle</string></dict>
    <dict><key>UIApplicationShortcutItemType</key><string>rush</string><key>UIApplicationShortcutItemTitle</key><string>Puzzle Rush</string><key>UIApplicationShortcutItemIconSymbolName</key><string>flame</string></dict>
  </array>
  $QUERY
  <key>ITSAppUsesNonExemptEncryption</key><false/>
</dict></plist>
PLIST
printf 'APPL????' > "$APP/PkgInfo"
if [ $SDK = iphonesimulator ]; then codesign -s - --force "$APP" >/dev/null 2>&1; echo "✓ $APP"; exit 0; fi
if [ $STORE = 1 ] && [ -n "$IOS_SIGN_ID" ]; then
  echo "› Signing for the App Store ($IOS_SIGN_ID)"
  cp store/embedded.mobileprovision "$APP/embedded.mobileprovision"
  security cms -D -i store/embedded.mobileprovision > build/store-assets/profile.plist
  /usr/libexec/PlistBuddy -x -c 'Print :Entitlements' build/store-assets/profile.plist > build/store-assets/ios.entitlements
  codesign --force --sign "$IOS_SIGN_ID" --entitlements build/store-assets/ios.entitlements "$APP"
fi
echo "› Packaging IPA"
rm -rf "$OUT/Payload"; mkdir -p "$OUT/Payload"; cp -R "$APP" "$OUT/Payload/"
(cd "$OUT" && rm -f Chess.ipa && zip -qry Chess.ipa Payload && rm -rf Payload)
ls -lh "$OUT/Chess.ipa" | awk '{print "✓ " $9 " (" $5 ")"}'
