// 🔔 Reminders: daily-puzzle and streak notifications, plus an app-icon badge while today's puzzle is waiting.
// Scheduled a week ahead as one-off local notifications, and rescheduled whenever you play — so a reminder
// for something you've already done today is removed instead of nagging you.
import { store, native, isNative } from './util.js';
import { streakDays, today } from './history.js';

const DEF = { daily: true, dailyTime: '18:00', streak: true, streakTime: '20:30', badge: true };
export const notifyPrefs = () => ({ ...DEF, ...(store.get('notify', {}) || {}) });
export const notifyOn = () => store.get('notifyEnabled', false) === true;
export function setNotifyPref(k, v) { store.set('notify', { ...notifyPrefs(), [k]: v }); reschedule(); }
const dayKey = (d = new Date()) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');

export async function enableNotifications(on) {
  if (!isNative) return false;
  if (on) { const ok = await native('notifyAuth').catch(() => false); store.set('notifyEnabled', !!ok); }
  else store.set('notifyEnabled', false);
  await reschedule(); return notifyOn();
}

let t = null;
export function reschedule() { clearTimeout(t); return new Promise(res => { t = setTimeout(() => doSchedule().then(res, res), 400); }); }
async function doSchedule() {
  if (!isNative) return;
  const p = notifyPrefs(), on = notifyOn(), now = new Date();
  const dailyDone = !!store.get('daily', {})[dayKey()], played = Object.keys(today()).length > 0, streak = streakDays();
  const items = [];
  if (on) for (let d = 0; d < 7; d++) {
    const at = hm => { const [h, m] = hm.split(':').map(Number); const x = new Date(); x.setDate(x.getDate() + d); x.setHours(h || 0, m || 0, 0, 0); return x; };
    if (p.daily) { const w = at(p.dailyTime); if (w > now && !(d === 0 && dailyDone)) items.push({ id: 'daily-' + dayKey(w), at: +w, title: '☀️ Daily puzzle', body: d === 0 ? "Today's puzzle is waiting. Can you find the best move?" : 'A new daily puzzle is ready for you.', view: 'puzzles', mode: 'daily' }); }
    if (p.streak && (d > 0 || streak > 0)) { const w = at(p.streakTime); if (w > now && !(d === 0 && played)) items.push({ id: 'streak-' + dayKey(w), at: +w, title: '🔥 Keep your streak going', body: d === 0 ? `You're on a ${streak}-day streak. One puzzle or game keeps it alive!` : 'One puzzle or game today keeps your streak going.', view: 'home' }); }
  }
  await native('notifySchedule', { items }).catch(() => {});
  await native('badge', { count: on && p.badge && !dailyDone ? 1 : 0 }).catch(() => {});
}
// Keep reminders current: on open and when returning to the app.
if (isNative) { setTimeout(reschedule, 2500); document.addEventListener('visibilitychange', () => { if (!document.hidden) reschedule(); }); }
