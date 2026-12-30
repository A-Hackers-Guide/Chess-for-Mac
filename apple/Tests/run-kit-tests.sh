#!/bin/bash
# Builds and runs the native kit tests (move validation, PGN import, puzzles, bundled data) with swiftc only.
# Usage: apple/Tests/run-kit-tests.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
OUT=build/kittests
mkdir -p "$OUT"
xcrun swiftc -O -swift-version 5 apple/Shared/ChessCore/*.swift apple/Shared/Kit/Puzzles.swift apple/Shared/Kit/Classics.swift \
    apple/Tests/KitTests/main.swift -module-name ChessKitTests -o "$OUT/kittests"
"$OUT/kittests" apple/Shared/Resources
