#!/bin/zsh
# Builds the App Store project for the simulators (unsigned), one scheme after another.
#   apple/build-sims.sh [iOS|visionOS|macOS|tvOS|watchOS ...]     (default: all)
# On the shared Mac run it through the lock: ~/Library/Caches/AppLaunch/turn.sh apple/build-sims.sh
FAILED=()
cd "$(dirname "$0")"
[ -d Chess.xcodeproj ] && [ Chess.xcodeproj -nt project.yml ] || /opt/homebrew/bin/xcodegen -q
DD=../build/dd
typeset -A DEST
DEST=(iOS 'generic/platform=iOS Simulator' visionOS 'generic/platform=visionOS Simulator' macOS 'platform=macOS' tvOS 'generic/platform=tvOS Simulator' watchOS 'generic/platform=watchOS Simulator')
for p in ${@:-iOS visionOS macOS tvOS watchOS}; do
  echo "› Chess-$p"
  xcodebuild -project Chess.xcodeproj -scheme Chess-$p -configuration Debug -destination "${DEST[$p]}" -derivedDataPath $DD \
    CODE_SIGNING_ALLOWED=NO CODE_SIGN_IDENTITY="" -quiet build 2>&1 | grep -E "^/.*: error:|BUILD FAILED|^error:" | head -60
  if [ ${pipestatus[1]} = 0 ]; then echo "✓ Chess-$p"; else echo "✗ Chess-$p failed"; FAILED+=($p); fi
done
du -sh $DD 2>/dev/null
[ ${#FAILED} = 0 ] || { echo "failed: $FAILED"; exit 1; }
