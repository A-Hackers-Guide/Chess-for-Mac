// 🏆 Achievements: badges unlocked from your progress (checked automatically after games, puzzles, lessons…)
import { store, toast } from './util.js';
import { games, rating, streakDays } from './history.js';
import { perfectStreak } from './challenges.js';
const sprintBest = () => Math.max(rating('rush') || 0, store.get('best', {}).rush || 0);

const total = kind => Object.values(store.get('activity', {})).reduce((n, d) => n + (d[kind] || 0), 0);
const wins = () => games().filter(g => g.userColor && g.result && g.result !== '1/2-1/2' && (g.result === '1-0') === (g.userColor === 'w')).length;
const beatBot = r => games().some(g => g.mode === 'bot' && (g.oppRating || 0) >= r && g.result && g.result !== '1/2-1/2' && (g.result === '1-0') === (g.userColor === 'w'));

/** [id, icon, name, how, group, test?] — badges without a test are unlocked from code with unlock(id) */
export const ACHIEVEMENTS = [
  ['first-game', '♟', 'First Moves', 'Finish your first game', 'Play', () => games().length >= 1],
  ['first-win', '🥇', 'First Victory', 'Win a game', 'Play', () => wins() >= 1],
  ['wins10', '🏅', 'On a Roll', 'Win 10 games', 'Play', () => wins() >= 10],
  ['wins50', '🏆', 'Champion', 'Win 50 games', 'Play', () => wins() >= 50],
  ['games100', '💯', 'Centurion', 'Play 100 games', 'Play', () => games().length >= 100],
  ['beat800', '🌱', 'Sprouting', 'Beat a bot rated 800+', 'Play', () => beatBot(800)],
  ['beat1000', '🌿', 'Four Digits', 'Beat a bot rated 1000+', 'Play', () => beatBot(1000)],
  ['beat1200', '🌲', 'Club Player', 'Beat a bot rated 1200+', 'Play', () => beatBot(1200)],
  ['beat1500', '🗻', 'Mountain Climber', 'Beat a bot rated 1500+', 'Play', () => beatBot(1500)],
  ['beat2000', '🛡️', 'Expert Slayer', 'Beat a bot rated 2000+', 'Play', () => beatBot(2000)],
  ['rating1000', '📈', 'Breaking 1000', 'Reach a 1000 bot rating', 'Rating', () => rating('bots') >= 1000],
  ['rating1200', '🚀', 'Climbing', 'Reach a 1200 bot rating', 'Rating', () => rating('bots') >= 1200],
  ['rating1500', '⭐', 'Rising Star', 'Reach a 1500 bot rating', 'Rating', () => rating('bots') >= 1500],
  ['puzzles10', '🧩', 'Puzzler', 'Solve 10 puzzles', 'Puzzles', () => total('puzzles') >= 10],
  ['puzzles100', '🧠', 'Tactician', 'Solve 100 puzzles', 'Puzzles', () => total('puzzles') >= 100],
  ['puzzles500', '🦉', 'Puzzle Master', 'Solve 500 puzzles', 'Puzzles', () => total('puzzles') >= 500],
  ['prating1300', '🎯', 'Sharp Eye', 'Reach a 1300 puzzle rating', 'Puzzles', () => rating('puzzles') >= 1300],
  ['prating1600', '🔭', 'Eagle Eye', 'Reach a 1600 puzzle rating', 'Puzzles', () => rating('puzzles') >= 1600],
  ['daily1', '☀️', 'Good Morning', 'Solve a daily puzzle', 'Puzzles'],
  ['daily7', '🌅', 'Daily Ritual', 'Solve the daily puzzle 7 days in a row', 'Puzzles'],
  ['battle', '⚔️', 'Duelist', 'Win a Puzzle Duel', 'Puzzles'],
  ['dragon', '🐉', 'Dragon Slayer', 'Beat the Dragon in a Puzzle Duel', 'Puzzles'],
  ['rush15', '🔥', 'Speed Demon', 'Score 15+ in Puzzle Sprint', 'Puzzles', () => sprintBest() >= 15],
  ['rush30', '⚡', 'Lightning', 'Score 30+ in Puzzle Sprint', 'Puzzles', () => sprintBest() >= 30],
  ['lessons5', '🎓', 'Student', 'Finish 5 lessons', 'Learn', () => total('lessons') >= 5],
  ['lessons25', '📚', 'Scholar', 'Finish 25 lessons', 'Learn', () => total('lessons') >= 25],
  ['openings10', '📖', 'Book Worm', 'Practise openings 10 times', 'Learn', () => total('openings') >= 10],
  ['endgames5', '♔', 'Endgame Tech', 'Complete 5 endgame drills', 'Learn', () => total('endgames') >= 5],
  ['streak3', '📅', 'Habit', 'Train 3 days in a row', 'Streak', () => streakDays() >= 3],
  ['streak7', '🗓️', 'Dedicated', 'Train 7 days in a row', 'Streak', () => streakDays() >= 7],
  ['streak30', '👑', 'Unstoppable', 'Train 30 days in a row', 'Streak', () => streakDays() >= 30],
  ['vision10', '👁', 'Board Sight', 'Find 10 squares in Vision', 'Trainers'],
  ['vision20', '🦅', 'Hawk Eye', 'Find 20 squares in Vision', 'Trainers'],
  ['guess1', '🔮', 'Time Traveller', 'Finish a Guess the Move game', 'Trainers'],
  ['guess70', '🧙', 'Think Like a Master', 'Score 70%+ in Guess the Move', 'Trainers'],
  ['blind', '🙈', 'Mind\'s Eye', 'Win a blindfold game', 'Special'],
  ['knight', '♞', 'Knight Rider', 'Finish 10 Knight Moves routes', 'Trainers'],
  ['mates', '♚', 'Mate Master', 'Master every checkmate pattern', 'Trainers'],
  ['brilliant', '💎', 'Brilliant!', 'Play a brilliant move', 'Special'],
  ['coach', '🎨', 'Coach Maker', 'Create your own coach', 'Special', () => store.get('customCoaches', []).length >= 1],
  ['legend', '🏛️', 'History Lesson', 'Play a Legends bot', 'Special', () => games().some(g => String(g.botId || '').startsWith('legend-'))],
  ['challenge1', '🎯', 'Challenger', 'Complete a daily challenge', 'Challenges', () => Object.values(store.get('challengeDone', {})).some(l => l.length)],
  ['perfect1', '🌟', 'Perfect Day', 'Finish all three daily challenges in one day', 'Challenges', () => store.get('perfectDays', []).length >= 1],
  ['perfect7', '🌈', 'Perfect Week', 'Have 7 perfect days in a row', 'Challenges', () => perfectStreak() >= 7],
  ['night', '🌙', 'Night Owl', 'Play a game after midnight', 'Special', () => games().some(g => { const h = new Date(g.date).getHours(); return h >= 0 && h < 4; })],
];

export const unlocked = () => store.get('achievements', {});
export function unlock(id) {
  const a = ACHIEVEMENTS.find(x => x[0] === id); if (!a || unlocked()[id]) return false;
  store.update('achievements', {}, m => { m[id] = Date.now(); });
  toast(`${a[1]} Achievement unlocked: ${a[2]}`, 'good');
  import('./fx.js').then(fx => { fx.confetti(60); }).catch(() => {});
  import('./sound.js').then(s => s.play('win')).catch(() => {});
  import('./progress.js').then(m => m.progressChanged()).catch(() => {});
  return true;
}
let t;
/** re-check every badge that has a test (debounced) */
export function checkAll() { clearTimeout(t); t = setTimeout(() => { for (const a of ACHIEVEMENTS) if (a[5] && !unlocked()[a[0]]) { try { if (a[5]()) unlock(a[0]); } catch { /* */ } } }, 600); }
