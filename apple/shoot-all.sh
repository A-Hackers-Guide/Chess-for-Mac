#!/bin/zsh
# Builds every platform and takes screenshots of each in the simulator (shuts each simulator down after).
# Run through the shared lock:  ~/Library/Caches/AppLaunch/turn.sh apple/shoot-all.sh [tv watch iphone ipad vision mac]
cd "$(dirname "$0")/.."
P=build/dd/Build/Products
ONLY=(${@:-tv watch iphone ipad vision mac})
has() { (( ${ONLY[(Ie)$1]} )) }
TV=F645C49F-BC0D-4705-8AED-62F5A2909594 WATCH=08835DF7-C87E-43FC-9ECB-F137BF594181 IPHONE=7E27C445-06DB-46B5-8758-473B4DA95171 IPAD=EBE7375F-1DCF-473E-BDB3-B4C8137BADF8
VISION=$(xcrun simctl list devices | grep "Chess Vision Pro" | grep -oE '[0-9A-F-]{36}' | head -1)
has tv && apple/shoot.sh $TV $P/Debug-appletvsimulator/Chess.app com.ahackersguide.chess tv home game daily replay progress
has watch && WAIT=10 apple/shoot.sh $WATCH $P/Debug-watchsimulator/Chess.app com.ahackersguide.chess.watchkitapp watch home daily stats
has iphone && WAIT=25 apple/shoot.sh $IPHONE $P/Debug-iphonesimulator/Chess.app com.ahackersguide.chess iphone home chess://daily
has ipad && WAIT=25 apple/shoot.sh $IPAD $P/Debug-iphonesimulator/Chess.app com.ahackersguide.chess ipad home
if has vision; then
  [ -n "$VISION" ] || VISION=$(xcrun simctl create "Chess Vision Pro" com.apple.CoreSimulator.SimDeviceType.Apple-Vision-Pro com.apple.CoreSimulator.SimRuntime.xrOS-27-0)
  WAIT=40 apple/shoot.sh $VISION $P/Debug-xrsimulator/Chess.app com.ahackersguide.chess vision home board3d
fi
if has mac; then
  pkill -f "$P/Debug/Chess.app" 2>/dev/null; open -n "$P/Debug/Chess.app" --args -demo mac; sleep 15
  WID=$(swift -e 'import CoreGraphics; let l = CGWindowListCopyWindowInfo([.optionOnScreenOnly], kCGNullWindowID) as! [[String: Any]]; if let w = l.first(where: { ($0[kCGWindowOwnerName as String] as? String) == "Chess" && ($0[kCGWindowLayer as String] as? Int) == 0 }) { print(w[kCGWindowNumber as String]!) }' 2>/dev/null)
  [ -n "$WID" ] && screencapture -x -o -l $WID build/shots/mac-1.png && echo "shot mac-1"
  pkill -f "$P/Debug/Chess.app"
fi
ls build/shots
