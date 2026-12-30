#!/bin/zsh
# Installs a simulator build, opens screens, takes screenshots, then uninstalls the app and shuts the simulator down.
#   apple/shoot.sh <device-udid> <app-path> <bundle-id> <name> [demo-screen|url ...]
# Each extra argument is either `-demo <screen>`-style (plain word → relaunch with -demo word) or a chess:// URL.
# Screenshots go to build/shots/<name>-<n>.png. Run it through the shared lock (turn.sh).
set -e
DEV=$1 APP=$2 BID=$3 NAME=$4; shift 4
mkdir -p build/shots
state=$(xcrun simctl list devices | grep "$DEV" | grep -o "(Booted)" || true)
[ -n "$state" ] || xcrun simctl boot "$DEV"
xcrun simctl bootstatus "$DEV" -b >/dev/null
# Always leave the shared simulator clean: uninstall the app and shut down, even if a step fails.
cleanup() { [ "${KEEP:-0}" = 1 ] && return; xcrun simctl uninstall "$DEV" "$BID" 2>/dev/null; xcrun simctl shutdown "$DEV" 2>/dev/null; }
trap cleanup EXIT
xcrun simctl install "$DEV" "$APP"
n=0
for step in ${@:-home}; do
  n=$((n+1))
  xcrun simctl terminate "$DEV" "$BID" 2>/dev/null || true
  if [[ $step == chess://* ]]; then xcrun simctl launch "$DEV" "$BID" >/dev/null; sleep ${WAIT:-12}; xcrun simctl openurl "$DEV" "$step"; sleep 5
  elif [ "$step" = home ]; then xcrun simctl launch "$DEV" "$BID" >/dev/null; sleep ${WAIT:-12}
  else xcrun simctl launch "$DEV" "$BID" -demo "$step" >/dev/null; sleep ${WAIT:-12}; fi
  xcrun simctl io "$DEV" screenshot "build/shots/$NAME-$n-${step//[:\/]/_}.png" >/dev/null 2>&1 && echo "shot $NAME-$n ($step)"
done
