// Node helper: promise-based Stockfish for build-time tools (verification, puzzle generation).
const path = require("path");
const make = require(path.join(__dirname, "../node_modules/stockfish"));
function createEngine() {
  let listener = null, ready;
  const sf = make("lite-single", line => listener && listener(line));
  const send = c => sf.processCommand(c);
  ready = new Promise(res => { listener = l => { if (l === "uciok") res(); }; send("uci"); });
  async function analyse(fen, { depth = 14, multipv = 1, movetime } = {}) {
    await ready;
    return new Promise(res => {
      const lines = {};
      listener = l => {
        if (l.startsWith("info") && l.includes(" pv ")) {
          const mp = +(/ multipv (\d+)/.exec(l)?.[1] || 1);
          const cp = / score cp (-?\d+)/.exec(l), mate = / score mate (-?\d+)/.exec(l);
          lines[mp] = { cp: cp ? +cp[1] : null, mate: mate ? +mate[1] : null, pv: l.split(" pv ")[1].split(" "), depth: +/ depth (\d+)/.exec(l)[1] };
        } else if (l.startsWith("bestmove")) { listener = null; res(Object.keys(lines).sort((a,b)=>a-b).map(k => lines[k])); }
      };
      send("setoption name MultiPV value " + multipv);
      send("position fen " + fen);
      send(movetime ? "go movetime " + movetime : "go depth " + depth);
    });
  }
  return { analyse, quit: () => sf.terminate && sf.terminate() };
}
module.exports = { createEngine };
