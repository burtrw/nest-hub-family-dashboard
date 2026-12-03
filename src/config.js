import fs from 'node:fs';

// Everything personal — names, calendar IDs, timezone — lives in family.json,
// which is gitignored. Copy family.example.json to family.json and edit it.
// In GitHub Actions it's restored from the FAMILY_CONFIG secret.
// Without one, the example is used so `npm run preview` works out of the box.
const FAMILY_FILE = ['family.json', 'family.example.json']
  .map((f) => new URL(`../${f}`, import.meta.url))
  .find((u) => fs.existsSync(u));
const FAMILY = JSON.parse(fs.readFileSync(FAMILY_FILE, 'utf8'));

export const TZ = FAMILY.timezone || 'America/Chicago';

// Nest Hub Max panel is 1280x800 — this is the CSS layout size and must not
// change; IMAGE.scale controls output resolution only.
export const CANVAS = { width: 1280, height: 800 };

// The Hub paints its own clock, temperature and date over the bottom-left of
// the screen — measured on the device, that's roughly the bottom third, not the
// bottom half. Today/tomorrow get everything above it; the upcoming list takes
// the full right half.
export const RESERVED = { width: 640, height: 272 };
export const LEFT_HEIGHT = 800 - RESERVED.height;

// Nest Hub's Photo Frame has a "filter out screenshots and low-quality images"
// behaviour, and a bare 1280x800 PNG with no EXIF looks exactly like a
// screenshot. So the upload is encoded to resemble a phone photo: a large JPEG
// carrying plausible camera metadata.
export const IMAGE = {
  format: 'jpeg',     // 'jpeg' | 'png'
  quality: 85,
  scale: 2,           // 1280x800 CSS -> 2560x1600 output
  exif: {
    make: 'Google',
    model: 'Pixel 9 Pro',
    lens: 'Pixel 9 Pro back camera',
    software: 'HDR+ 1.0.P',
  },
};

// How far ahead to fetch. How much is *shown* is decided at render time by
// measuring overflow — nothing is ever truncated, so a busy stretch lists fewer
// upcoming days rather than clipping events. See src/layout.js.
// Fetch well ahead: the upcoming list skips empty days, so a three-week window
// still only surfaces days that actually have something on them.
// Total window: today + tomorrow on the left, the following 5 days on the
// right. A longer list turned out to be more than anyone reads at a glance.
export const MAX_DAYS = 7;

// Dinners come from their own calendar. The ID is authoritative; the name is a
// fallback so the dashboard still works if the calendar is ever recreated.
// Event titles are just the meal ("Tacos") — no prefix needed.
export const DINNER_CALENDAR_ID = FAMILY.dinnerCalendarId || null;
export const DINNER_CALENDAR_NAME = 'Dinner';

// Fallback: a "Dinner: Tacos" event on any tracked calendar still works, for
// when someone adds one out of habit before the Dinner calendar exists.
export const DINNER_PREFIX = /^dinner\s*:\s*/i;

// Events on the Family calendar are attributed to a person three ways:
//   "A Band Camp"        bare initial
//   "B's Locker Night"   possessive
//   "Alex Haircut"       full first name
// A tagged event takes the person's colour and an initial badge; the prefix is
// stripped from the displayed title.
// `aliases` catch predictable typos — a digit 0 for the letter O is easy to hit
// on a phone keyboard and looks identical in most fonts.
// Defined in family.json → people.
export const PEOPLE = FAMILY.people;

// Events not tied to a person get a small icon instead of a plain dot, chosen
// by the first rule whose pattern matches the title. Order matters — the first
// match wins, so put specific rules above general ones. `null` at the end is
// the fallback.
//
// Glyphs come from a subsetted monochrome Noto Emoji (assets/noto-emoji.woff2).
// Adding a new emoji here means re-running the subset — see README.
export const ICONS = [
  [/\b(xc|cross.?country|running|5k|10k|marathon|track meet)\b/i, '🏃'],
  [/\b(soccer|futbol)\b/i,                                        '⚽'],
  [/\b(swim|pool|dive)\b/i,                                       '🏊'],
  [/\b(longhorns|football|basketball|baseball|\bvs\.?\b|tournament)\b/i, '🏈'],
  [/\b(band|orchestra|choir|concert|recital|marching)\b/i,         '🎺'],
  [/\b(piano|guitar|violin|music lesson)\b/i,                      '🎹'],
  [/\b(back.?to.?school|picture day|meet the teacher|locker|classes|orientation|pta|school night|first day)\b/i, '🎓'],
  [/\b(haircut|barber|salon|hair)\b/i,                             '✂'],
  [/\b(birthday|bday)\b/i,                                         '🎂'],
  [/\b(dr\.|doctor|dentist|orthodont\w*|appt|appointment|annual|imaging|clinic|physical|checkup|vaccine|cholesterol)\b/i, '🩺'],
  [/\b(flight|airport|depart|arrival|boarding)\b/i,                '✈'],
  [/\b(trip|vacation|hotel|travel)\b/i,                            '🧳'],
  [/\b(grocer\w*|curbside|heb|costco|target run|shopping)\b/i,        '🛒'],
  [/\b(cleaning|laundry|chores?|tidy)\b/i,                         '🧹'],
  [/\b(lawn|yard|garden|mow|landscap\w*)\b/i,                         '🌱'],
  [/\b(car|oil change|mechanic|dmv|inspection|tire)\b/i,           '🚗'],
  [/\b(vet|dog|cat|puppy|pet)\b/i,                                 '🐾'],
  [/\b(church|mass|service|worship)\b/i,                           '⛪'],
  [/\b(party|celebration|anniversary|graduation)\b/i,              '🎉'],
  [/\b(meeting|sync|standup|1:1|review|town hall|call|interview)\b/i, '💼'],
  [/\b(holiday|christmas|thanksgiving|halloween|new year|labor day|memorial day|easter)\b/i, '⭐'],
  [null,                                                            '📅'],
];

// Defined in family.json → calendars. Per entry:
//   label       "Family" enables per-person attribution on that calendar
//   weight      'primary' | 'muted'
//   allDayOnly  true drops timed events — useful for a work calendar, keeping
//               travel/OOO/all-day blocks and dropping recurring meetings
//   optional    true reports a fetch failure quietly
export const CALENDARS = FAMILY.calendars;

// The album you point Photo Frame at. Held to exactly one current image.
export const ALBUM_TITLE = 'Family Dashboard';

// How many copies of the CURRENT render to keep in the frame album.
//
// One image is what we actually want on screen, but a Nest Hub given a
// single-photo album displays it briefly and then falls back to its art
// gallery — it seems to need more content than that to stay put.
//
// So each refresh uploads this many copies of the same render, distinguished
// only by their EXIF timestamp: identical pixels, distinct media items (Google
// Photos deduplicates byte-identical uploads, so they must differ somehow).
// The Hub cycles between them and the picture never visibly changes.
//
// Crucially these are copies of the *current* render, not a history — keeping
// the last N renders instead would make the Hub cycle through yesterday's
// dashboard.
//
// Cost: this many library images per refresh. At 5 copies x 6 refreshes that's
// 30/day. Lower it if the Hub tolerates fewer.
export const FRAME_COPIES = 5;

// Every render also lands here. The Photos API cannot delete media items, so
// this album exists purely so you can select-all + delete in the Photos app
// every few months instead of hunting them out of your timeline.
export const ARCHIVE_TITLE = 'Family Dashboard (archive)';
