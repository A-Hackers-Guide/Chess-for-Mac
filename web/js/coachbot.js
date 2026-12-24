// "Play vs Coach": a Stockfish opponent that plays at your level and sometimes makes a deliberate,
// instructive mistake for you to punish — then explains what happened.
import { engine } from './engine.js';
import { store } from './util.js';
import { Chess } from './vendor/chess.js';
import { lineCp, explainMove, uciToSan, sqOf, NAME } from './analysis.js';

// Original coach characters. Strength settings are derived from the rating; each has a look (animated face) and a voice.
const SK = { pale: '#f6d7c3', light: '#eec1a0', tan: '#d9a27a', olive: '#c48a5e', brown: '#9c6644', deep: '#6b4226', dark: '#4a2c1a' };
const C = (id, name, rating, level, style, look, voice, extra = {}) => {
  const t = Math.max(0, Math.min(1, (rating - 400) / 2000));
  return { id, name, icon: '🎓', rating, level, style, look, voice, temp: Math.round(90 - t * 78), rate: +(0.65 - t * 0.3).toFixed(2), gap: Math.round(5 + t * 7), min: Math.round(300 - t * 220), max: Math.round(950 - t * 680), announce: rating < 1300, ...extra };
};
export const COACHES = [
  C('coach-1', 'Coach Ava', 600, 'Beginner', 'Gentle and patient. Leaves pieces hanging on purpose and gives plenty of hints.', { skin: SK.light, hair: 'long', hairColor: '#7a4a24', eyes: '#3c6e47', shirt: '#e56b6f', earrings: '#f1c40f' }, { prefer: ['Samantha'], pitch: 1.1, rate: 0.98 }),
  C('coach-2', 'Coach Leo', 1000, 'Improving', 'Sets up forks, pins and loose pieces for you to find.', { skin: SK.brown, hair: 'short', hairColor: '#1c1410', eyes: '#2b1a10', beard: 'stubble', shirt: '#3a86ff' }, { prefer: ['Daniel'], pitch: 1.0, rate: 1.0 }),
  C('coach-3', 'Coach Mira', 1500, 'Advanced', 'Plays solid chess with subtle mistakes. You get fewer clues.', { skin: SK.olive, hair: 'bun', hairColor: '#2a1b12', eyes: '#3d2a1a', glasses: '#333', shirt: '#6a4c93' }, { prefer: ['Moira'], pitch: 0.95, rate: 0.95 }),
  C('coach-pip', 'Pip', 400, 'First steps', 'Super friendly. Explains how every piece moves and celebrates every capture.', { skin: SK.pale, hair: 'curly', hairColor: '#e2a74a', eyes: '#4a7bd0', freckles: true, shirt: '#80ed99' }, { prefer: ['Junior'], pitch: 1.3, rate: 1.05 }),
  C('coach-rosa', 'Grandma Rosa', 500, 'First steps', 'Warm and slow. Tells you to protect your king like a grandchild.', { skin: SK.light, hair: 'bun', hairColor: '#d9d9d9', eyes: '#5b4636', glasses: '#8e6c4a', shirt: '#c9a0dc' }, { prefer: ['Grandma'], pitch: 1.0, rate: 0.85 }),
  C('coach-otto', 'Grandpa Otto', 700, 'Beginner', 'Old-school club player. Loves the Italian Game and good piece development.', { skin: SK.pale, hair: 'bald', hairColor: '#bdbdbd', eyes: '#4a5a6a', mustache: true, glasses: '#222', shirt: '#7f5539' }, { prefer: ['Grandpa'], pitch: 0.9, rate: 0.85 }),
  C('coach-kai', 'Kai', 800, 'Beginner', 'Skater energy. Plays fast, attacks early and teaches you to punish it.', { skin: SK.tan, hair: 'spiky', hairColor: '#111', eyes: '#2b1a10', hat: 'cap', hatColor: '#ff6b35', shirt: '#222' }, { prefer: ['Ralph'], pitch: 1.15, rate: 1.15 }),
  C('coach-priya', 'Priya', 900, 'Improving', 'Calm and clear. Focuses on not hanging pieces and checking every capture.', { skin: SK.brown, hair: 'braids', hairColor: '#1a1110', eyes: '#2b1a10', earrings: '#e0b84f', shirt: '#2a9d8f' }, { prefer: ['Tara', 'Kathy'], pitch: 1.05, rate: 1.0 }),
  C('coach-sam', 'Sam', 1000, 'Improving', 'Your study buddy. Talks through plans out loud and loves tactics puzzles.', { skin: SK.light, hair: 'sidepart', hairColor: '#5b3a1e', eyes: '#3c6e47', glasses: '#1d3557', shirt: '#f4a261' }, { prefer: ['Reed'], pitch: 1.05, rate: 1.05 }),
  C('coach-nia', 'Nia', 1100, 'Improving', 'Energetic. Shows you how to use open files and rooks.', { skin: SK.deep, hair: 'afro', hairColor: '#1b1210', eyes: '#2b1a10', earrings: '#ffd166', shirt: '#ef476f' }, { prefer: ['Shelley'], pitch: 1.1, rate: 1.05 }),
  C('coach-bjorn', 'Bjorn', 1200, 'Club', 'Big Viking laugh. Teaches pawn storms and king attacks.', { skin: SK.pale, hair: 'long', hairColor: '#c9822b', eyes: '#4a7bd0', beard: 'full', shirt: '#264653' }, { prefer: ['Rocko'], pitch: 0.8, rate: 0.95 }),
  C('coach-mei', 'Mei', 1250, 'Club', 'Precise and tidy. Shows how small advantages grow.', { skin: SK.light, hair: 'bob', hairColor: '#111', eyes: '#2b1a10', shirt: '#e63946' }, { prefer: ['Tingting', 'Tessa'], pitch: 1.1, rate: 0.95 }),
  C('coach-diego', 'Diego', 1300, 'Club', 'Showman. Loves gambits and sacrifices, and teaches you when they work.', { skin: SK.olive, hair: 'sidepart', hairColor: '#20140c', eyes: '#3d2a1a', mustache: true, shirt: '#f77f00' }, { prefer: ['Eddy'], pitch: 0.95, rate: 1.1 }),
  C('coach-fatima', 'Fatima', 1400, 'Club', 'Strategic thinker. Good bishops, bad bishops, weak squares.', { skin: SK.tan, hair: 'long', hairColor: '#2a1b12', eyes: '#3d2a1a', hat: 'headband', hatColor: '#457b9d', shirt: '#1d3557' }, { prefer: ['Flo'], pitch: 1.0, rate: 0.95 }),
  C('coach-arjun', 'Arjun', 1500, 'Advanced', 'Calculation coach. Makes you count every move in a sequence.', { skin: SK.brown, hair: 'short', hairColor: '#120c08', eyes: '#2b1a10', glasses: '#555', beard: 'goatee', shirt: '#588157' }, { prefer: ['Rishi'], pitch: 1.0, rate: 1.0 }),
  C('coach-claire', 'Claire', 1600, 'Advanced', 'Endgame lover. Will trade into endgames to test your technique.', { skin: SK.pale, hair: 'ponytail', hairColor: '#e9c46a', eyes: '#4a7bd0', shirt: '#9d4edd' }, { prefer: ['Karen'], pitch: 1.05, rate: 1.0 }),
  C('coach-tomas', 'Tomás', 1700, 'Advanced', 'Positional squeezer. Teaches prophylaxis and patience.', { skin: SK.olive, hair: 'short', hairColor: '#3b2a20', eyes: '#3c6e47', beard: 'full', shirt: '#6c757d' }, { prefer: ['Albert'], pitch: 0.85, rate: 0.95 }),
  C('coach-yuki', 'Yuki', 1800, 'Expert', 'Quick and sharp. Hides tactics two or three moves deep.', { skin: SK.light, hair: 'spiky', hairColor: '#5e60ce', eyes: '#2b1a10', shirt: '#111' }, { prefer: ['Kathy', 'Samantha'], pitch: 1.2, rate: 1.1 }),
  C('coach-olu', 'Olu', 1900, 'Expert', 'Deep strategist. Plays long plans and asks what yours is.', { skin: SK.dark, hair: 'short', hairColor: '#0d0907', eyes: '#2b1a10', beard: 'goatee', glasses: '#c9a227', shirt: '#2d6a4f' }, { prefer: ['Fred'], pitch: 0.85, rate: 0.95 }),
  C('coach-ingrid', 'Ingrid', 2000, 'Expert', 'Tournament veteran. Mixes openings to test your preparation.', { skin: SK.pale, hair: 'bob', hairColor: '#f1e3c6', eyes: '#4a7bd0', glasses: '#c0c0c0', shirt: '#003049' }, { prefer: ['Sandy'], pitch: 0.95, rate: 0.95 }),
  C('coach-hassan', 'Hassan', 2100, 'Master', 'Opening theory buff. Punishes small inaccuracies in the opening.', { skin: SK.tan, hair: 'sidepart', hairColor: '#1a120c', eyes: '#3d2a1a', beard: 'full', shirt: '#540b0e' }, { prefer: ['Aman'], pitch: 0.9, rate: 1.0 }),
  C('coach-zara', 'Zara', 2200, 'Master', 'Ruthless and fair. Very few clues — you have to find it yourself.', { skin: SK.deep, hair: 'braids', hairColor: '#3a1f12', eyes: '#2b1a10', hat: 'beret', hatColor: '#d00000', shirt: '#222' }, { prefer: ['Tessa'], pitch: 0.9, rate: 1.0 }),
  C('coach-felix', 'Professor Felix', 2300, 'Master', 'Explains the deep "why" behind every move, like a lecture.', { skin: SK.light, hair: 'curly', hairColor: '#9e9e9e', eyes: '#4a5a6a', glasses: '#222', mustache: true, shirt: '#5c4033' }, { prefer: ['Daniel'], pitch: 0.75, rate: 0.9 }),
  C('coach-nova', 'Nova', 2400, 'Grandmaster', 'Mysterious. Plays like a strong engine with a single trap per game.', { skin: SK.olive, hair: 'mohawk', hairColor: '#06d6a0', eyes: '#118ab2', earrings: '#06d6a0', shirt: '#073b4c' }, { prefer: ['Moira'], pitch: 1.2, rate: 0.95 }),
];
// 🎓 more original coaches, generated from a seeded mix of looks, voices and teaching styles
const MORE = [['Benny', 350], ['Lola', 450], ['Captain Max', 550], ['Daisy', 600], ['Rafi', 650], ['Uncle Joe', 700], ['Sofia', 750], ['Ty', 800], ['Hana', 850], ['Marcus', 900],
  ['Lucy', 950], ['Omar', 1000], ['Elena', 1050], ['Jamal', 1100], ['Greta', 1150], ['Kenji', 1200], ['Amara', 1250], ['Pierre', 1300], ['Rosa Lee', 1350], ['Viktor', 1400],
  ['Imani', 1450], ['Luca', 1500], ['Sunita', 1550], ['Theo', 1600], ['Noor', 1650], ['Gabe', 1700], ['Astrid', 1750], ['Mateo', 1800], ['Keiko', 1850], ['Dmitri', 1900],
  ['Ada', 1950], ['Rex', 2000], ['Lin', 2050], ['Esme', 2150], ['Bruno', 2250], ['Ophelia', 2350], ['Grandmaster Gus', 2450], ['Robo-Coach', 2550], ['The Owl', 2650], ['Sage', 2750]];
const STYLES = ['Cheerful and encouraging — celebrates every good move.', 'Calm and precise. Explains plans, not just moves.', 'Loves tactics: forks, pins and skewers everywhere.', 'Endgame fan — trades down and shows you technique.',
  'Plays gambits and dares you to take the pawn.', 'Strict but fair: points out every loose piece.', 'Jokes around, then sets a sneaky trap.', 'Positional teacher — pawn structure and good squares.', 'Fast and practical, like a blitz player.', 'Patient storyteller who explains the ideas behind openings.'];
const HAIR = ['short', 'bob', 'long', 'curly', 'bun', 'spiky', 'bald', 'mohawk', 'ponytail', 'afro', 'sidepart', 'braids'];
const HC = ['#1c1410', '#3b2a20', '#6b4423', '#a0522d', '#d4a056', '#e8d29a', '#b5b5b5', '#f2f2f2', '#c0392b', '#5b2c6f', '#1f6feb'];
const SHIRTS = ['#e56b6f', '#3a86ff', '#2a9d8f', '#f4a261', '#8338ec', '#ff006e', '#06d6a0', '#118ab2', '#ef476f', '#ffd166', '#6d6875', '#264653'];
const EYES = ['#2b1a10', '#3d2a1a', '#3c6e47', '#2f6db5', '#6b4f2a', '#4a4a4a'];
const VOICES = ['Samantha', 'Daniel', 'Karen', 'Moira', 'Rishi', 'Tessa', 'Fred', 'Albert', 'Kathy', 'Ralph', 'Junior', 'Grandma', 'Grandpa', 'Reed', 'Rocko', 'Sandy', 'Shelley', 'Eddy', 'Flo', 'Aman', 'Tara'];
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647; const pk = a => a[Math.floor(rnd() * a.length)];
for (const [i, [name, rating]] of MORE.entries()) {
  const old = rating >= 2400 || /Uncle|Grand/.test(name); const skin = pk(Object.values(SK));
  const look = { skin, hair: name === 'Robo-Coach' ? 'bald' : old && rnd() < .5 ? 'bald' : pk(HAIR), hairColor: old ? pk(['#b5b5b5', '#f2f2f2', '#8a8a8a']) : pk(HC), eyes: pk(EYES), shirt: pk(SHIRTS) };
  if (rnd() < .3 || old) look.glasses = pk(['#222', '#8b5a2b', '#c0392b', '#2c3e50']);
  if (rnd() < .2) look.beard = pk(['stubble', 'goatee', 'full']); if (rnd() < .12) look.mustache = true; if (rnd() < .18) look.hat = pk(['cap', 'beanie', 'beret', 'headband']);
  if (rnd() < .2) look.freckles = true; if (rnd() < .2) look.earrings = pk(['#f1c40f', '#bdc3c7', '#e74c3c']);
  if (name === 'Robo-Coach') Object.assign(look, { skin: '#9aa7b8', eyes: '#00e5ff', glasses: '#00e5ff' });
  if (name === 'The Owl') Object.assign(look, { skin: '#b08960', hair: 'spiky', hairColor: '#6b4f2a', eyes: '#f4c430', glasses: '#333' });
  const level = rating < 650 ? 'First steps' : rating < 950 ? 'Beginner' : rating < 1150 ? 'Improving' : rating < 1450 ? 'Club' : rating < 1750 ? 'Advanced' : 'Expert';
  const voice = { prefer: name === 'Robo-Coach' ? ['Zarvox', 'Fred'] : old ? ['Grandpa', 'Grandma', 'Albert'] : [pk(VOICES)], pitch: +(0.75 + rnd() * 0.6).toFixed(2), rate: +(0.9 + rnd() * 0.25).toFixed(2), seed: 100 + i };
  COACHES.push(C('coach-x' + (i + 1), name.startsWith('Captain') || name.startsWith('Uncle') || name.startsWith('Grand') || name.startsWith('The') || name.startsWith('Robo') ? name : 'Coach ' + name, rating, level, pk(STYLES), look, voice));
}
COACHES.sort((a, b) => a.rating - b.rating);
COACHES.forEach((c, i) => { c.voice.seed = i; });
export const COACH_BANDS = [['First steps', 0, 650], ['Beginner', 650, 950], ['Improving', 950, 1150], ['Club', 1150, 1450], ['Advanced', 1450, 1750], ['Expert+', 1750, 9999]];
/** built-in coaches plus the ones you made in the coach maker */
export const allCoaches = () => [...COACHES, ...store.get('customCoaches', []).map((c, i) => ({ ...C(c.id, c.name, c.rating, 'Your coach', 'A coach you made.', c.look, { seed: 30 + i, ...c.voice }), custom: true, styleBot: c.styleBot, voiceMode: c.voiceMode, clipFilter: c.clipFilter }))];
export const coachById = id => allCoaches().find(c => c.id === id) || COACHES[0];

/** pick the coach's move. returns {uci, trap?} where trap describes the mistake the user should punish */
export async function coachMove(fen, coach, ply, lastTrapPly) {
  const e = engine('bot');
  const legal = new Chess(fen).moves().length;
  const r = await e.analyse(fen, { depth: 10, multipv: Math.min(10, legal) });
  const lines = [...r.lines].sort((a, b) => lineCp(b) - lineCp(a));
  if (!lines.length) return { uci: r.bestmove };
  const best = lineCp(lines[0]);
  // a teaching mistake?
  if (ply >= 8 && ply - lastTrapPly >= coach.gap && Math.random() < coach.rate && Math.abs(best) < 1500) {
    const all = (await e.analyse(fen, { depth: 8, multipv: Math.min(legal, 40) })).lines;
    const top = Math.max(...all.map(lineCp));
    const cands = all.filter(l => { const d = top - lineCp(l); return l.mate == null && d >= coach.min && d <= coach.max; })
      .sort((a, b) => Math.abs((top - lineCp(a)) - (coach.min + coach.max) / 2) - Math.abs((top - lineCp(b)) - (coach.min + coach.max) / 2));
    for (const c of cands.slice(0, 4)) {
      const after = new Chess(fen); after.move(sqOf(c.pv[0])); const af = after.fen();
      if (after.isGameOver()) continue;
      const a = await e.analyse(af, { depth: 12, multipv: 2 });
      if (!a.lines.length) continue;
      const u0 = lineCp(a.lines[0]), u1 = a.lines[1] ? lineCp(a.lines[1]) : -99999;
      if (u0 >= 80 && u0 - u1 >= 80) {
        const bestUci = a.lines[0].pv[0];
        return { uci: c.pv[0], trap: { fen: af, bestUci, bestSan: uciToSan(af, bestUci), bestLine: a.lines[0], myUci: c.pv[0], mySan: uciToSan(fen, c.pv[0]), reasons: explainMove(af, bestUci, a.lines[0], a.lines[0]) } };
      }
    }
  }
  // normal move: soft choice weighted by evaluation
  const w = lines.map(l => Math.exp(-(best - Math.max(best - 2000, lineCp(l))) / coach.temp));
  let x = Math.random() * w.reduce((s, v) => s + v, 0);
  for (let i = 0; i < lines.length; i++) { x -= w[i]; if (x <= 0) return { uci: lines[i].pv[0] }; }
  return { uci: lines[0].pv[0] };
}

/** progressive hints for a trap, without giving the move away at first */
export function trapHints(trap) {
  const c = new Chess(trap.fen); const m = c.move(sqOf(trap.bestUci));
  const h = [];
  h.push(m?.captured ? 'One of my pieces isn\'t safe right now. Which of them is undefended?' : 'There\'s a tactic here. Check every check, capture and threat.');
  if (m?.captured) h.push(`Look at my ${NAME[m.captured]} on ${m.to}. What's defending it?`);
  else if (c.inCheck()) h.push('Look for a check — checks are forcing!');
  else h.push(`Look at what your ${NAME[m?.piece] || 'pieces'} can attack.`);
  h.push(`Try moving the ${NAME[m?.piece] || 'piece'} on ${trap.bestUci.slice(0, 2)}.`);
  return h;
}

const pick = a => a[Math.floor(Math.random() * a.length)];
export const COACH_LINES = {
  hello: c => `Hi, I'm ${c.name}! We'll play a real game, but I'll sometimes slip up on purpose. Spot my mistakes and punish them — I'll explain everything as we go.`,
  trap: () => pick(['Hmm… I\'m not sure that last move of mine was good. 🤔 Can you take advantage?', 'Oops, I think I just made a mistake. Can you find the best way to punish it?', 'Did I just leave something loose? Look carefully!']),
  praiseTrap: () => pick(['Yes! That\'s exactly it.', 'Excellent — you spotted it!', 'Perfect punishment!']),
  good: () => pick(['Nice move.', 'Good thinking.', 'That\'s a solid move.', 'Well played.']),
};
