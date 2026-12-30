#!/bin/zsh
# Takes screenshots of each platform on the shared simulators (shoot.sh uninstalls the app and shuts each one down after).
# Only the shared simulators listed here: never create new ones. Run one platform per locked turn.
# Usage: apple/shoot-all.sh [tv watch iphone ipad vision mac]  (wrap it in your build lock on a shared machine)
cd "$(dirname "$0")/.."
P=build/dd/Build/Products
ONLY=(${@:-tv watch iphone ipad vision mac})
has() { (( ${ONLY[(Ie)$1]} )) }
TV=F645C49F-BC0D-4705-8AED-62F5A2909594 WATCH=08835DF7-C87E-43FC-9ECB-F137BF594181 IPHONE=7E27C445-06DB-46B5-8758-473B4DA95171 IPAD=37A21EB3-5B4A-4BF3-B871-91102B760F31
VISION=24D11057-77B8-48F0-95AB-7643FDA619CE
has tv && WAIT=20 apple/shoot.sh $TV $P/Debug-appletvsimulator/Chess.app com.ahackersguide.chess tv home game daily replay progress
has watch && WAIT=10 apple/shoot.sh $WATCH $P/Debug-watchsimulator/Chess.app com.ahackersguide.chess.watchkitapp watch home daily stats
has iphone && WAIT=45 apple/shoot.sh $IPHONE $P/Debug-iphonesimulator/Chess.app com.ahackersguide.chess iphone home chess://daily
has ipad && WAIT=45 apple/shoot.sh $IPAD $P/Debug-iphonesimulator/Chess.app com.ahackersguide.chess ipad home
has vision && WAIT=40 apple/shoot.sh $VISION $P/Debug-xrsimulator/Chess.app com.ahackersguide.chess vision home board3d
if has mac; then
  pkill -f "$P/Debug/Chess.app" 2>/dev/null; open -n "$P/Debug/Chess.app" --args -demo mac; sleep 15
  WID=$(swift -e 'import CoreGraphics; let l = CGWindowListCopyWindowInfo([.optionOnScreenOnly], kCGNullWindowID) as! [[String: Any]]; if let w = l.first(where: { ($0[kCGWindowOwnerName as String] as? String) == "Chess" && ($0[kCGWindowLayer as String] as? Int) == 0 }) { print(w[kCGWindowNumber as String]!) }' 2>/dev/null)
  [ -n "$WID" ] && screencapture -x -o -l $WID build/shots/mac-1.png && echo "shot mac-1"
  pkill -f "$P/Debug/Chess.app"
fi
ls build/shots
