#!/bin/zsh
# Archive and upload Chess to App Store Connect, one platform at a time.
#
#   tools/upload.sh --check              checks only: versions, encryption keys, icons (no build, no upload)
#   UNSIGNED=1 tools/upload.sh ...       unsigned archives (*-unsigned.xcarchive) when Xcode has no account; never uploaded
#   ARCHIVE_ONLY=1 tools/upload.sh ...  archive and check only, keep the archives in build/archives (no upload)
#   tools/upload.sh [ios mac tv vision]  archive + upload the named platforms (default: all four, in that order)
#
# ios = the iPhone/iPad app with the Apple Watch app and both widget extensions inside it.
# Needs: team 356BJ4JVMN signed in in Xcode, and the app record in App Store Connect. Run only when the user has said to upload.
# On a shared Mac set TURN to the build-lock wrapper: every xcodebuild then runs inside it (it also refuses when the disk is nearly full).
# Archives go to build/archives and are deleted once their upload succeeds.
setopt pipefail
cd "$(dirname "$0")/.."
ROOT=$PWD
TEAM=356BJ4JVMN
TURN=${TURN:-}                       # path to a build-lock wrapper on a shared Mac (each xcodebuild runs inside it); empty = no lock
[ -z "$TURN" ] || [ -x "$TURN" ] || { echo "✗ TURN=$TURN is not executable"; exit 1; }
BUILD=${BUILD:-$(date +%Y%m%d%H%M)}
ARCH=$ROOT/build/archives; EXP=$ROOT/build/export; DD=$ROOT/build/dd
OPTS=$ROOT/tools/ExportOptions.plist
typeset -A SCHEME DEST
SCHEME=(ios Chess-iOS mac Chess-macOS tv Chess-tvOS vision Chess-visionOS)
DEST=(ios 'generic/platform=iOS' mac 'generic/platform=macOS' tv 'generic/platform=tvOS' vision 'generic/platform=visionOS')
fail() { echo "✗ $*"; exit 1; }

# ---------- checks on the sources ----------
check_sources() {
  local ok=1 y=apple/project.yml
  local ver=$(awk -F'"' '/MARKETING_VERSION:/{print $2; exit}' $y)
  [[ $ver =~ '^[0-9]+\.[0-9]+(\.[0-9]+)?$' ]] && echo "✓ version $ver, build $BUILD" || { echo "✗ MARKETING_VERSION '$ver'"; ok=0; }
  local targets=$(grep -cE '^  (Chess|ChessWidgets)-[A-Za-z]+:$' $y) keys=$(grep -c 'ITSAppUsesNonExemptEncryption: false' $y)
  [ "$keys" -ge "$targets" ] && echo "✓ ITSAppUsesNonExemptEncryption = NO in all $targets targets" || { echo "✗ encryption key in $keys of $targets targets"; ok=0; }
  # App Store icons must be opaque on iPhone/iPad and Watch; TV/Vision back layers too (front parallax layers may be transparent).
  local bad=0
  for f in apple/iOS/**/AppIcon.appiconset/*.png(N) apple/Watch/**/AppIcon.appiconset/*.png(N) apple/TV/**/Back.imagestacklayer/**/*.png(N) apple/Vision/**/Back.solidimagestacklayer/**/*.png(N); do
    sips -g hasAlpha "$f" | grep -q 'hasAlpha: yes' && { echo "✗ icon has alpha: $f"; bad=1; }
  done
  [ $bad = 0 ] && echo "✓ icons opaque (iOS, Watch, TV/Vision back layers)" || ok=0
  local big=$(ls apple/iOS/**/AppIcon.appiconset/*.png(N) | xargs -I{} sips -g pixelWidth {} | awk '/pixelWidth/{print $2}' | sort -n | tail -1)
  [ "$big" = 1024 ] && echo "✓ 1024-px marketing icon" || { echo "✗ largest iOS icon is ${big}px"; ok=0; }
  [ $ok = 1 ]
}

# ---------- checks on a finished archive ----------
check_archive() { # $1 = .xcarchive
  local ok=1 n=0 p v b e
  for p in "$1"/Products/**/Info.plist(N); do
    [[ $p == */Frameworks/* || $p == */Resources/* && $p != */Contents/Info.plist ]] && continue
    /usr/libexec/PlistBuddy -c 'Print :CFBundlePackageType' "$p" 2>/dev/null | grep -qE 'APPL|XPC!' || continue
    n=$((n+1))
    v=$(/usr/libexec/PlistBuddy -c 'Print :CFBundleShortVersionString' "$p"); b=$(/usr/libexec/PlistBuddy -c 'Print :CFBundleVersion' "$p")
    e=$(/usr/libexec/PlistBuddy -c 'Print :ITSAppUsesNonExemptEncryption' "$p" 2>/dev/null)
    [ "$b" = "$BUILD" ] || { echo "✗ build $b in $p"; ok=0; }
    [[ $p == *.appex/* ]] || [ "$e" = false ] || { echo "✗ ITSAppUsesNonExemptEncryption '$e' in $p"; ok=0; }
  done
  # Game Center must be in the signed entitlements of the main app (App Store Connect has Game Center on every platform)
  local app=$(ls -d "$1"/Products/Applications/*.app(N) | head -1)
  if [ -n "$UNSIGNED" ]; then grep -q game-center apple/*/Chess-*.entitlements && echo "✓ unsigned: Game Center is in the target entitlements (applied when signed)"
  else
  codesign -d --entitlements - --xml "$app" 2>/dev/null | grep -q 'com.apple.developer.game-center' && echo "✓ Game Center entitlement in $(basename $app)" || { echo "✗ no Game Center entitlement in $app"; ok=0; }
  fi
  [ $n -gt 0 ] && [ $ok = 1 ] && echo "✓ $n bundles: version $v, build $BUILD, encryption NO"
}

check_sources || fail "fix the checks above first"
[ "$1" = --check ] && exit 0

/opt/homebrew/bin/xcodegen -q --spec apple/project.yml --project apple || fail "xcodegen"
mkdir -p "$ARCH"
for plat in ${@:-ios mac tv vision}; do
  s=${SCHEME[$plat]}; [ -n "$s" ] || fail "unknown platform $plat (ios mac tv vision)"
  A=$ARCH/$s-$BUILD.xcarchive
  SIGN=(-allowProvisioningUpdates DEVELOPMENT_TEAM=$TEAM)
  if [ -n "$UNSIGNED" ]; then   # no Xcode account: package unsigned, never upload
    A=$ARCH/$s-$BUILD-unsigned.xcarchive; SIGN=(CODE_SIGNING_ALLOWED=NO CODE_SIGN_IDENTITY= DEVELOPMENT_TEAM=$TEAM); ARCHIVE_ONLY=1
  fi
  # an archive kept from a failed upload is uploaded again as it is (same build number)
  kept=()
  kept=($ARCH/$s-<->.xcarchive(N)); OLD=${kept[-1]:-}   # signed archives only (not *-unsigned)
  if [ -n "$OLD" ]; then A=$OLD; BUILD=${${OLD:t:r}#$s-}; echo "› reuse $A:t (build $BUILD)"
  else
  echo "› archive $s (build $BUILD)"
  TURN_LIMIT=1500 $TURN xcodebuild archive -project apple/Chess.xcodeproj -scheme $s -configuration Release \
    -destination "${DEST[$plat]}" -archivePath "$A" -derivedDataPath "$DD" $SIGN \
    CURRENT_PROJECT_VERSION=$BUILD -quiet 2>&1 | grep -E 'error:|ARCHIVE FAILED|STOP' | head -40
  fi
  [ -d "$A" ] || fail "archive $s failed"
  check_archive "$A" || fail "archive $s failed its checks (kept at $A)"
  if [ -n "$ARCHIVE_ONLY" ]; then echo "✓ packaged $A:t (not uploaded)"; rm -rf "$DD/Build/Intermediates.noindex"; continue; fi
  echo "› upload $s"
  rm -rf "$EXP"
  TURN_LIMIT=1500 $TURN xcodebuild -exportArchive -archivePath "$A" -exportOptionsPlist "$OPTS" -exportPath "$EXP" \
    -allowProvisioningUpdates 2>&1 | grep -vE '^\s*$' | tail -15
  if [ ${pipestatus[1]} = 0 ]; then
    echo "✓ uploaded $s build $BUILD"; rm -rf "$A" "$EXP"
  else
    fail "upload $s failed (archive kept at $A)"
  fi
  rm -rf "$DD/Build/Intermediates.noindex"
done
rm -rf "$DD"
[ -n "$ARCHIVE_ONLY" ] && echo "Done. Archives are in build/archives (nothing uploaded)." || echo "Done. Builds appear in App Store Connect › TestFlight after processing (about 10–30 minutes)."
