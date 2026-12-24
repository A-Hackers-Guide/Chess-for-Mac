#!/bin/bash
# Builds open-source chess engines from their official repos into ~/Library/Application Support/Chess/engines/<id>/
# Usage: ./build-engines.sh [group...]   groups: stockfish fairy classical lc0 maia rodent retro
set -u
OUT="$HOME/Library/Application Support/Chess/engines"; SRC="$HOME/Documents/GitHub/Chess/engines/src"; J=6
mkdir -p "$OUT" "$SRC"
log() { echo "[$(date +%H:%M:%S)] $*"; }
install_exe() { # id exe-path name [extra files...]
  local id=$1 exe=$2 name=$3; shift 3; mkdir -p "$OUT/$id"; cp "$exe" "$OUT/$id/$id" && chmod +x "$OUT/$id/$id"
  for f in "$@"; do cp "$f" "$OUT/$id/"; done
  printf '{"name":"%s"}\n' "$name" > "$OUT/$id/engine.json"
  if printf 'uci\nquit\n' | (cd "$OUT/$id" && perl -e "alarm 20; exec @ARGV" "./$id") 2>/dev/null | grep -q uciok; then log "OK  $id"; else log "WARN $id built but did not answer uci"; fi
}
clone() { # repo tag dir
  rm -rf "$SRC/$3"; git clone -q --depth 1 ${2:+--branch "$2"} "https://github.com/$1.git" "$SRC/$3" 2>&1 | tail -2
}
sf() { # tag id name
  local tag=$1 id=$2 name=$3
  [ -x "$OUT/$id/$id" ] && { log "skip $id (installed)"; return; }
  log "== $name"; clone official-stockfish/Stockfish "$tag" "$id" || return
  cd "$SRC/$id/src" || return
  sed -i "" -e "s/-fexperimental-new-pass-manager//g" -e "s/-Werror//g" -e "s/-arch \$(arch)//g" -e "s/-mmacosx-version-min=10\.[0-9]*/-mmacosx-version-min=11.0/g" Makefile
  local ok=
  for arch in apple-silicon armv8 general-64; do
    make -s clean >/dev/null 2>&1
    if grep -q "^net:" Makefile && ! grep -q "build: net" Makefile && ! grep -q "build: .*net" Makefile; then make -s net >/dev/null 2>&1; fi
    if make -s -j$J build ARCH=$arch COMP=clang >/tmp/sfbuild.log 2>&1; then ok=$arch; break; fi
    if make -s -j$J build ARCH=$arch COMP=clang EXTRACXXFLAGS="-Wno-register -std=c++17" >/tmp/sfbuild.log 2>&1; then ok=$arch; break; fi
  done
  if [ -z "$ok" ]; then log "FAIL $id"; tail -5 /tmp/sfbuild.log; cd; return; fi
  local nets=(); for n in *.nnue; do [ -f "$n" ] && nets+=("$n"); done
  install_exe "$id" stockfish "$name" ${nets[@]+"${nets[@]}"}
  cd; rm -rf "$SRC/$id"
}
group_stockfish() {
  sf sf_19 stockfish-19 "Stockfish 19"; sf sf_18 stockfish-18 "Stockfish 18"; sf sf_17.1 stockfish-17 "Stockfish 17.1"; sf sf_16.1 stockfish-16 "Stockfish 16.1"
  sf sf_15.1 stockfish-15 "Stockfish 15.1"; sf sf_14.1 stockfish-14 "Stockfish 14.1"; sf sf_13 stockfish-13 "Stockfish 13"; sf sf_12 stockfish-12 "Stockfish 12"
  sf sf_11 stockfish-11 "Stockfish 11"; sf sf_10 stockfish-10 "Stockfish 10"; sf sf_9 stockfish-9 "Stockfish 9"; sf sf_8 stockfish-8 "Stockfish 8"; sf sf_7 stockfish-7 "Stockfish 7"
}
group_fairy() {
  [ -x "$OUT/fairy-stockfish/fairy-stockfish" ] && return
  log "== Fairy-Stockfish"; clone fairy-stockfish/Fairy-Stockfish "" fairy || return; cd "$SRC/fairy/src" || return
  if make -s -j$J build ARCH=apple-silicon COMP=clang largeboards=yes all=yes >/tmp/fsf.log 2>&1 || make -s -j$J build ARCH=armv8 COMP=clang largeboards=yes all=yes >/tmp/fsf.log 2>&1; then install_exe fairy-stockfish stockfish "Fairy-Stockfish"; else log "FAIL fairy"; tail -5 /tmp/fsf.log; fi
  cd; rm -rf "$SRC/fairy"
}
simple() { # repo tag id name subdir makeargs exe
  local repo=$1 tag=$2 id=$3 name=$4 sub=$5 margs=$6 exe=$7
  [ -x "$OUT/$id/$id" ] && { log "skip $id"; return; }
  log "== $name"; clone "$repo" "$tag" "$id" || return; cd "$SRC/$id/$sub" || { log "FAIL $id (no $sub)"; return; }
  sed -i "" "s/-Werror//g" makefile Makefile 2>/dev/null
  if make -j$J $margs >/tmp/b-$id.log 2>&1; then
    local e=$(ls -t $exe 2>/dev/null | head -1); [ -n "$e" ] && install_exe "$id" "$e" "$name" || { log "FAIL $id (no exe)"; ls; }
  else log "FAIL $id"; tail -6 /tmp/b-$id.log; fi
  cd; rm -rf "$SRC/$id"
}
group_classical() {
  simple AndyGrant/Ethereal "" ethereal "Ethereal 14" src "basic CC=clang EXE=ethereal" "ethereal"
  simple jhonnold/berserk "" berserk "Berserk" src "build ARCH=arm64 CC=clang EXE=berserk" "berserk"
  simple Luecx/Koivisto v9.0 koivisto "Koivisto 9" src_files "CC=clang++ EXE=koivisto" "koivisto* ../bin/* Koivisto*"
  simple TerjeKir/weiss "" weiss "Weiss" src "CC=clang EXE=weiss CFLAGS+=-Wno-error" "weiss"
  simple mhouppin/stash-bot "" stash "Stash" src "CC=clang EXE=stash" "stash"
  simple Matthies/RubiChess "" rubichess "RubiChess" src "COMP=clang EXE=rubichess" "rubichess* RubiChess*"
}
group_lc0() {
  [ -x "$OUT/lc0/lc0" ] && { log "skip lc0"; return; }
  command -v meson >/dev/null || brew install -q meson ninja
  log "== Lc0"; clone LeelaChessZero/lc0 v0.32.1 lc0 || return; cd "$SRC/lc0" || return
  if ./build.sh -Dgtest=false >/tmp/lc0.log 2>&1; then mkdir -p "$OUT/lc0"; cp build/release/lc0 "$OUT/lc0/lc0"; curl -fsSL -o "$OUT/lc0/t1-256x10.pb.gz" https://storage.lczero.org/files/networks-contrib/t1-256x10-distilled-swa-2432500.pb.gz && printf '{"name":"Leela Chess Zero","args":["--weights=t1-256x10.pb.gz"]}\n' > "$OUT/lc0/engine.json"; log "OK  lc0 binary + net"; else log "FAIL lc0"; tail -8 /tmp/lc0.log; fi
  cd; rm -rf "$SRC/lc0"
}
group_maia() {
  [ -x "$OUT/lc0/lc0" ] || { log "maia needs lc0"; return; }
  for r in 1100 1200 1300 1400 1500 1600 1700 1800 1900; do
    local d="$OUT/maia-$r"; [ -f "$d/maia-$r.pb.gz" ] && continue; mkdir -p "$d"
    curl -fsSL -o "$d/maia-$r.pb.gz" "https://github.com/CSSLab/maia-chess/releases/download/v1.0/maia-$r.pb.gz" || curl -fsSL -o "$d/maia-$r.pb.gz" "https://raw.githubusercontent.com/CSSLab/maia-chess/master/maia_weights/maia-$r.pb.gz" || { log "FAIL maia-$r download"; continue; }
    printf '{"name":"Maia %s","exe":"../lc0/lc0","args":["--weights=maia-%s.pb.gz"]}\n' $r $r > "$d/engine.json"; log "OK  maia-$r ($(du -h "$d/maia-$r.pb.gz" | cut -f1))"
  done
}
group_rodent() {
  [ -x "$OUT/rodent/rodent" ] && { log "skip rodent"; return; }
  log "== Rodent IV"; clone nescitus/rodent-iv "" rodent || return; cd "$SRC/rodent/sources" || return
  if clang++ -O3 -std=c++14 -w -DNDEBUG -fno-rtti src/*.cpp -o rodent >/tmp/rodent.log 2>&1; then
    mkdir -p "$OUT/rodent"; cp -R ../personalities ../books "$OUT/rodent/"; install_exe rodent rodent "Rodent IV"
  else log "FAIL rodent"; tail -5 /tmp/rodent.log; fi
  cd; rm -rf "$SRC/rodent"
}
group_retro() {
  if [ ! -f "$OUT/sunfish/sunfish.py" ]; then log "== Sunfish"; clone thomasahle/sunfish "" sunfish && mkdir -p "$OUT/sunfish" && cp "$SRC/sunfish/sunfish.py" "$OUT/sunfish/" && cp -R "$SRC/sunfish/sunfish_ui" "$SRC/sunfish/nnue_4k" "$OUT/sunfish/" 2>/dev/null
    printf '#!/bin/sh\ncd "$(dirname "$0")"\nexec /opt/homebrew/bin/python3 -E -s sunfish.py\n' > "$OUT/sunfish/sunfish"; chmod +x "$OUT/sunfish/sunfish"; printf '{"name":"Sunfish"}\n' > "$OUT/sunfish/engine.json"; rm -rf "$SRC/sunfish"; log "OK  sunfish"; fi
  simple bluefeversoft/vice "" vice "VICE" Vice11/src "CC=clang" "vice* Vice*"
  if [ ! -x "$OUT/gnuchess/gnuchess" ]; then log "== GNU Chess"; mkdir -p "$SRC/gnuchess" && cd "$SRC/gnuchess" && curl -fsSL -o g.tar.gz https://ftp.gnu.org/gnu/chess/gnuchess-6.2.9.tar.gz && tar xzf g.tar.gz && cd gnuchess-6.2.9 && ./configure -q >/dev/null 2>&1 && make -s -j$J >/tmp/gnu.log 2>&1 \
      && { install_exe gnuchess src/gnuchess "GNU Chess" src/smallbook.bin 2>/dev/null || install_exe gnuchess src/gnuchess "GNU Chess"; printf '{"name":"GNU Chess","args":["--uci"]}\n' > "$OUT/gnuchess/engine.json"; } || { log "FAIL gnuchess"; tail -5 /tmp/gnu.log; }; cd; rm -rf "$SRC/gnuchess"; fi
}
groups=${@:-stockfish fairy classical lc0 maia}
for g in $groups; do group_$g; done
log "DONE"; du -sh "$OUT"
