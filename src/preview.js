// Renders the dashboard with SAMPLE data — no Google auth needed.
// `--busy` piles on events to exercise the adaptive layout fitter.
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { windowDays, attribute } from './data.js';
import { buildHtml } from './render.js';
import { fitLayout } from './layout.js';
import { shape, candidates } from './shape.js';
import { CANVAS, MAX_DAYS, PEOPLE } from './config.js';
import { OUT } from './google.js';

const BUSY = process.argv.includes('--busy');
const now = new Date();
const days = windowDays(now, MAX_DAYS);
const k = days.map((d) => d.key);

const CAL = { family: '#f4b942', me: '#cc6b1f', work: '#64748b', holiday: '#4fa8a5', bday: '#e07fb8' };
const LABEL = { family: 'Family', me: 'Me', work: 'Work', holiday: 'Holidays', bday: 'Birthdays' };

// Sample titles use whoever is in PEOPLE, so attribution shows off whatever
// family.json (or family.example.json) defines.
const who = (i) => PEOPLE[i % PEOPLE.length];
const ini = (i) => who(i).initial;

const raw = {
  0: [[`${ini(0)} Soccer Practice`, '6:30am', 'family'], [`${ini(3)} Dentist`, '1pm', 'family'], ['Grocery pickup', '3pm', 'family']],
  1: [['First day of school', null, 'family'], [`${ini(1)}'s Locker Night`, '4:15pm', 'family'], ['Band Parent Meeting', '5:30pm', 'family']],
  2: [[`${ini(0)} Soccer Practice`, '6:30am', 'family'], [`${ini(2)} Meet The Teacher`, '5pm', 'family']],
  3: [['School Picture Day', null, 'family'], [`${who(4).name} out of town`, null, 'family']],
  4: [[`${ini(3)} Annual Checkup`, '9am', 'family'], ["Grandma's birthday", null, 'bday']],
  5: [['Soccer Tournament', '9am', 'family'], [`${ini(0)}'s Back-to-School Night`, '5pm', 'family']],
  6: [['Labor Day', null, 'holiday'], [`${ini(4)} Flight home`, '11:45am', 'family']],
};
if (BUSY) {
  for (let i = 0; i < MAX_DAYS; i++) {
    raw[i] = [...(raw[i] || []),
      [`${ini(2)} Piano lesson`, '4pm', 'family'], [`${ini(1)} Swim practice with the north squad`, '5:30pm', 'family'],
      ['Standup', '9am', 'work'], [`${ini(0)} Orthodontist follow-up appointment`, '11am', 'family'],
      ['Neighborhood association meeting', '7pm', 'family']];
  }
}

const byDay = Object.fromEntries(k.map((key) => [key, []]));
for (const [idx, list] of Object.entries(raw)) {
  if (!k[idx]) continue; // sample day beyond the window
  for (const [title, time, cal] of list) {
    const { person, title: clean } = cal === 'family' ? attribute(title) : { person: null, title };
    byDay[k[idx]].push({
      title: clean, time, allDay: !time, sortAt: time ? Math.random() * 1e3 : -1,
      color: person ? person.color : CAL[cal],
      initial: person ? person.initial : null,
      cal: LABEL[cal], muted: cal === 'work',
    });
  }
}

const dinners = { [k[0]]: 'Tacos', [k[1]]: 'Sheet-pan chicken', [k[3]]: 'Spaghetti' };

const { today, tomorrow, upcoming } = shape({ days, byDay });
fs.mkdirSync(OUT, { recursive: true });
const out = path.join(OUT, BUSY ? 'preview-busy.png' : 'preview.png');
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: CANVAS, deviceScaleFactor: 1 });

const fit = await fitLayout(
  page,
  ({ count, scale, leftScale }) =>
    buildHtml({ today, tomorrow, upcoming: upcoming.slice(0, count), dinners, now, scale, leftScale }),
  candidates(upcoming),
);

await page.screenshot({ path: out });
await browser.close();
console.log(`✓ ${out}  —  ${fit.count}/${upcoming.length} upcoming, type ${Math.round(fit.scale * 100)}%` +
  (fit.fitted ? '' : '  (!! overflowed)'));
