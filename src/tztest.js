// Regression guard: the dashboard must render identically no matter what the
// host clock is set to. GitHub Actions runners are UTC; a Mac at home is
// local time. An earlier windowDays() silently started the window a day early on
// UTC hosts. Run with: npm run tztest
import { authedClient } from './google.js';
import { windowDays, dayKey, fetchWindow } from './data.js';

const auth = await authedClient();
const now = new Date();
const days = windowDays(now);
const { byDay, dinners } = await fetchWindow(auth, now);

console.log(JSON.stringify({
  hostTZ: Intl.DateTimeFormat().resolvedOptions().timeZone,
  today: dayKey(now),
  first: days[0].key,
  last: days[days.length - 1].key,
  counts: days.map((d) => (byDay[d.key] || []).length).join('/'),
  dinners: Object.keys(dinners).length,
}));
