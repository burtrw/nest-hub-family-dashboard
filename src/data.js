import { google } from 'googleapis';
import { CALENDARS, TZ, DINNER_PREFIX, DINNER_CALENDAR_NAME, DINNER_CALENDAR_ID, PEOPLE, MAX_DAYS, ICONS } from './config.js';

// Initials plus any aliases, so "0 XC Meet" reads as the person whose initial is O.
const INITIALS = PEOPLE.flatMap((p) => [p.initial, ...(p.aliases || [])]).join('');
const byInitial = (ch) => PEOPLE.find(
  (p) => p.initial === ch.toUpperCase() || (p.aliases || []).includes(ch),
);
// "O Band Camp" / "O's Locker Night" — bare initial needs a capitalised word
// after it so ordinary titles like "A day at the lake" aren't misread as whoever has initial A.
const RE_POSSESSIVE = new RegExp(`^([${INITIALS}])'s\\s+`);
const RE_INITIAL    = new RegExp(`^([${INITIALS}])\\s+(?=[A-Z0-9])`);
const RE_FULLNAME   = new RegExp(`\\b(${PEOPLE.map((p) => p.name).join('|')})\\b`, 'i');

const capitalise = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// First matching rule wins; the trailing null rule is the fallback.
export function iconFor(title) {
  for (const [pattern, glyph] of ICONS) {
    if (pattern === null || pattern.test(title)) return glyph;
  }
  return null;
}

// Returns { person, title } — person is null when nothing matches.
export function attribute(rawTitle) {
  const title = rawTitle.trim();

  for (const re of [RE_POSSESSIVE, RE_INITIAL]) {
    const m = title.match(re);
    if (m) {
      const person = byInitial(m[1]);
      if (person) return { person, title: capitalise(title.slice(m[0].length).trim()) };
    }
  }

  const m = title.match(RE_FULLNAME);
  if (m) {
    const person = PEOPLE.find((p) => p.name.toLowerCase() === m[1].toLowerCase());
    if (person) {
      // Strip the leading name and capitalise what's left, so the badge carries
      // the identity and the text stays short:
      //   "Alex Haircut"      -> A | Haircut
      //   "Jordan in Denver"  -> J | In Denver
      const stripped = title.replace(new RegExp(`^${person.name}\\s+`, 'i'), '').trim();
      return { person, title: stripped ? capitalise(stripped) : title };
    }
  }

  return { person: null, title };
}

// Local (TZ-aware) YYYY-MM-DD for a Date.
export function dayKey(d) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(d);
}

// Rolling window of `count` days starting today in TZ.
//
// The `date` values are UTC-midnight anchors standing for a calendar date, NOT
// instants — format them with timeZone:'UTC' (see src/render.js). Deriving them
// by arithmetic on the TZ-formatted date keeps this correct no matter what the
// host clock is set to; GitHub Actions runners are UTC and an earlier version
// of this silently started the window a day early there.
export function windowDays(now = new Date(), count = MAX_DAYS) {
  const [y, m, d] = dayKey(now).split('-').map(Number);
  return Array.from({ length: count }, (_, i) => {
    const date = new Date(Date.UTC(y, m - 1, d + i));
    return { key: date.toISOString().slice(0, 10), date };
  });
}

function fmtTime(iso) {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: TZ, hour: 'numeric', minute: '2-digit',
  }).format(new Date(iso)).replace(':00', '').toLowerCase().replace(' ', '');
}

// Prefer the configured ID; fall back to a name lookup so a recreated calendar
// still resolves. Returns null if neither works, leaving only the "Dinner: x"
// prefix fallback.
export async function resolveDinnerCalendar(auth) {
  const cal = google.calendar({ version: 'v3', auth });

  if (DINNER_CALENDAR_ID) {
    try {
      const res = await cal.calendars.get({ calendarId: DINNER_CALENDAR_ID });
      return { id: res.data.id, label: res.data.summary || DINNER_CALENDAR_NAME };
    } catch (err) {
      console.warn(`  ! DINNER_CALENDAR_ID unreachable (${err.message}); trying by name`);
    }
  }

  try {
    const res = await cal.calendarList.list({ maxResults: 250 });
    const match = (res.data.items || []).find(
      (c) => (c.summaryOverride || c.summary || '').trim().toLowerCase() === DINNER_CALENDAR_NAME.toLowerCase(),
    );
    return match ? { id: match.id, label: match.summaryOverride || match.summary } : null;
  } catch (err) {
    console.warn(`  ! could not list calendars: ${err.message}`);
    return null;
  }
}

async function fetchDinners(auth, calendarId, timeMin, timeMax, valid) {
  const cal = google.calendar({ version: 'v3', auth });
  const out = {};
  try {
    const res = await cal.events.list({
      calendarId,
      timeMin: timeMin.toISOString(),
      timeMax: timeMax.toISOString(),
      singleEvents: true,
      orderBy: 'startTime',
      maxResults: 100,
    });
    for (const e of res.data.items || []) {
      const startIso = e.start?.dateTime || e.start?.date;
      if (!startIso) continue;
      const key = e.start?.date ? e.start.date : dayKey(new Date(startIso));
      if (!valid.has(key)) continue;
      // Strip the prefix too, so "Dinner: Tacos" on the Dinner calendar reads right.
      out[key] = (e.summary || '').replace(DINNER_PREFIX, '').trim();
    }
  } catch (err) {
    console.warn(`  ! dinner calendar failed: ${err.message}`);
  }
  return out;
}

export async function fetchWindow(auth, now = new Date()) {
  const cal = google.calendar({ version: 'v3', auth });
  const days = windowDays(now);
  // Over-fetch a day on each side rather than computing exact TZ offsets — the
  // per-event dayKey() bucketing below discards anything outside the window.
  const timeMin = new Date(days[0].date.getTime() - 864e5);
  const timeMax = new Date(days[days.length - 1].date.getTime() + 2 * 864e5);

  const perCal = await Promise.all(CALENDARS.map(async (c) => {
    try {
      const res = await cal.events.list({
        calendarId: c.id,
        timeMin: timeMin.toISOString(),
        timeMax: timeMax.toISOString(),
        singleEvents: true,
        orderBy: 'startTime',
        maxResults: 250,
      });
      return (res.data.items || []).map((e) => ({ ...e, _cal: c }));
    } catch (err) {
      if (!c.optional) console.warn(`  ! calendar "${c.label}" failed: ${err.message}`);
      return [];
    }
  }));

  const events = perCal.flat();
  const byDay = Object.fromEntries(days.map((d) => [d.key, []]));
  const dinners = {};
  const validKeys = new Set(days.map((d) => d.key));

  for (const e of events) {
    const allDay = Boolean(e.start?.date);
    const startIso = e.start?.dateTime || e.start?.date;
    if (!startIso) continue;
    if (e._cal.allDayOnly && !allDay) continue;
    const key = allDay ? e.start.date : dayKey(new Date(startIso));
    if (!(key in byDay)) continue;

    const raw = (e.summary || '(busy)').trim();

    if (DINNER_PREFIX.test(raw)) {
      dinners[key] = raw.replace(DINNER_PREFIX, '').trim();
      continue;
    }

    // Only the shared Family calendar carries kid prefixes.
    const { person, title } = e._cal.weight === 'primary' && e._cal.label === 'Family'
      ? attribute(raw)
      : { person: null, title: raw };

    byDay[key].push({
      title,
      allDay,
      time: allDay ? null : fmtTime(startIso),
      sortAt: allDay ? -1 : new Date(startIso).getTime(),
      color: person ? person.color : e._cal.color,
      initial: person ? person.initial : null,
      // Anything not tied to a person gets a category icon instead of a dot.
      icon: person ? null : iconFor(title),
      cal: e._cal.label,
      muted: e._cal.weight === 'muted',
    });
  }

  for (const key of Object.keys(byDay)) byDay[key].sort((a, b) => a.sortAt - b.sortAt);

  // The dedicated Dinner calendar wins over any prefix-matched fallback.
  const dinnerCal = await resolveDinnerCalendar(auth);
  if (dinnerCal) {
    Object.assign(dinners, await fetchDinners(auth, dinnerCal.id, timeMin, timeMax, validKeys));
  } else {
    console.warn(`  ! no calendar named "${DINNER_CALENDAR_NAME}" — using "Dinner: x" fallback only`);
  }

  return { days, byDay, dinners, dinnerCalendar: dinnerCal };
}
