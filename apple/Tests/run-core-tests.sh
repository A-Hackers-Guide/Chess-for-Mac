#!/bin/bash
# Builds and runs the ChessCore tests with swiftc only (no Xcode project needed).
# Usage: apple/Tests/run-core-tests.sh [extra swiftc flags, e.g. -swift-version 6]
set -euo pipefail
cd "$(dirname "$0")/../.."
OUT=build/coretests
mkdir -p "$OUT"
echo "Compiling ChessCore + tests (swiftc -O)..."
xcrun swiftc -O -whole-module-optimization -swift-version 5 "$@" \
    apple/Shared/ChessCore/*.swift apple/Tests/CoreTests/main.swift \
    -module-name ChessCoreTests -o "$OUT/coretests"
echo "Running..."
"$OUT/coretests"
