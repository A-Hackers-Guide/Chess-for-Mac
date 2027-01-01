#!/bin/zsh
# App Store screenshots for one platform, with demo data and a clean status bar.
# Usage (one platform per locked turn on a shared Mac):  apple/store-shots.sh iphone|ipad|tv|watch|vision|mac
# Output: store/screenshots/<platform>/NN-<screen>.png
# Uses only the shared simulators; boots, installs, shoots, then clears the status bar, uninstalls and shuts down.
cd "$(dirname "$0")/.."
P=build/dd/Build/Products
# Optional: name screens after the platform to retake only those (same file names), e.g. apple/store-shots.sh iphone daily
PLAT=$1; shift; ONLY=($@); OUT=store/screenshots/$PLAT; mkdir -p "$OUT"
# App Store Connect rejects PNGs with an alpha channel: re-encode opaque (JPEG at full quality, back to PNG).
flat() { sips -s format jpeg -s formatOptions 100 "$1" --out "$1.jpg" >/dev/null && sips -s format png "$1.jpg" --out "$1" >/dev/null; rm -f "$1.jpg"; }
want() { [ ${#ONLY} = 0 ] || (( ${ONLY[(Ie)$1]} )); }
BID=com.ahackersguide.chess
case $PLAT in
  iphone) DEV=7965CD49-8F4D-4426-B653-D5BBF87BA779; APP=$P/Debug-iphonesimulator/Chess.app; SCREENS=(home daily play learn awards recap); FIRST=45; NEXT=25 ;;
  ipad)   DEV=37A21EB3-5B4A-4BF3-B871-91102B760F31; APP=$P/Debug-iphonesimulator/Chess.app; SCREENS=(home play daily awards); FIRST=45; NEXT=25 ;;
  tv)     DEV=F645C49F-BC0D-4705-8AED-62F5A2909594; APP=$P/Debug-appletvsimulator/Chess.app; SCREENS=(home game daily replay progress); FIRST=25; NEXT=25 ;;
  watch)  DEV=08835DF7-C87E-43FC-9ECB-F137BF594181; APP=$P/Debug-watchsimulator/Chess.app; BID=com.ahackersguide.chess.watchkitapp; SCREENS=(home daily stats); FIRST=25; NEXT=35 ;;
  vision) DEV=24D11057-77B8-48F0-95AB-7643FDA619CE; APP=$P/Debug-xrsimulator/Chess.app; SCREENS=(home daily play); FIRST=150; NEXT=150 ;;
  mac)    APP=$P/Debug/Chess.app; SCREENS=(home play daily learn awards) ;;
  *) echo "usage: $0 iphone|ipad|tv|watch|vision|mac"; exit 2 ;;
esac

if [ $PLAT = mac ]; then
  n=0
  for s in $SCREENS; do
    n=$((n+1)); want $s || continue; pkill -f "$APP/Contents/MacOS" 2>/dev/null; sleep 1
    open -n "$APP" --args -demoData -demo $s; sleep 30
    WID=$(swift -e 'import CoreGraphics; let l = CGWindowListCopyWindowInfo([.optionOnScreenOnly], kCGNullWindowID) as! [[String: Any]]; if let w = l.first(where: { ($0[kCGWindowOwnerName as String] as? String) == "Chess" && ($0[kCGWindowLayer as String] as? Int) == 0 }) { print(w[kCGWindowNumber as String]!) }' 2>/dev/null)
    F=$OUT/0$n-$s.png
    # the app opens a 16:10 window in -demoData mode, so this is an exact resize
    [ -n "$WID" ] && screencapture -x -o -l $WID "$F" && sips -z 1800 2880 "$F" >/dev/null && flat "$F" && echo "shot $F $(sips -g pixelWidth -g pixelHeight "$F" | awk '/pixel/{printf $2" "}')"
  done
  pkill -f "$APP/Contents/MacOS"
  exit 0
fi

cleanup() { xcrun simctl status_bar $DEV clear 2>/dev/null; xcrun simctl uninstall $DEV $BID 2>/dev/null; xcrun simctl shutdown $DEV 2>/dev/null; }
trap cleanup EXIT
xcrun simctl boot $DEV 2>/dev/null; xcrun simctl bootstatus $DEV -b >/dev/null
xcrun simctl status_bar $DEV override --time 9:41 --batteryState charged --batteryLevel 100 --cellularBars 4 --wifiBars 3 2>/dev/null
xcrun simctl install $DEV "$APP" || exit 1
n=0
for s in $SCREENS; do
  n=$((n+1)); want $s || continue
  xcrun simctl terminate $DEV $BID 2>/dev/null; sleep 3   # (deep links ask "Open in Chess?" on Vision, so relaunch instead)
  if [ $s = home ]; then xcrun simctl launch $DEV $BID -demoData >/dev/null; else xcrun simctl launch $DEV $BID -demoData -demo $s >/dev/null; fi
  sleep $([ $n = 1 ] && echo $FIRST || echo $NEXT)
  F=$OUT/0$n-$s.png
  for try in 1 2 3; do   # a blank (still loading) screen compresses to a small file: wait and take it again
    xcrun simctl io $DEV screenshot "$F" >/dev/null 2>&1
    [ $PLAT = watch ] || [ $(stat -f %z "$F") -gt 250000 ] && break
    echo "  $s looks blank, waiting"; sleep 20
  done
  flat "$F" && echo "shot $F"
done
