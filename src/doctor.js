// Preflight: checks each moving part independently so a failure points at one
// thing instead of a stack trace.
import fs from 'node:fs';
import path from 'node:path';
import { google } from 'googleapis';
import { authedClient, listAppAlbums, SECRETS, SCOPES } from './google.js';
import { resolveDinnerCalendar, fetchWindow } from './data.js';
import { CALENDARS, DINNER_CALENDAR_ID, DINNER_CALENDAR_NAME, ALBUM_TITLE, ARCHIVE_TITLE } from './config.js';

const ok = (m) => console.log(`  ✓ ${m}`);
const no = (m) => console.log(`  ✗ ${m}`);
const meh = (m) => console.log(`  · ${m}`);
let failed = 0;

// A disabled API is the single most common setup failure and its message is
// long but genuinely useful, so don't truncate that one.
const DISABLED = /has not been used in project|SERVICE_DISABLED|accessNotConfigured/i;
const apisToEnable = new Set();
function brief(err) {
  const msg = String(err?.message || err);
  if (DISABLED.test(msg)) {
    const api = msg.match(/([a-z-]+\.googleapis\.com)/i)?.[1];
    const proj = msg.match(/project (\d+)/)?.[1];
    if (api && proj) apisToEnable.add(`https://console.cloud.google.com/apis/library/${api}?project=${proj}`);
    return 'API not enabled for this Cloud project';
  }
  return msg.split('\n')[0];
}

console.log('\n▸ credentials');
for (const f of ['oauth-client.json', 'token.json']) {
  const p = path.join(SECRETS, f);
  if (fs.existsSync(p)) ok(f);
  else { no(`${f} missing — see SETUP.md`); failed++; }
}
if (failed) { console.log('\nFix credentials first.\n'); process.exit(1); }

const tok = JSON.parse(fs.readFileSync(path.join(SECRETS, 'token.json'), 'utf8'));
if (tok.refresh_token) ok('refresh_token present');
else { no('no refresh_token — re-run `npm run auth` after revoking access'); failed++; }

const granted = new Set((tok.scope || '').split(' '));
const missing = SCOPES.filter((s) => !granted.has(s));
if (missing.length) {
  no(`token is missing ${missing.length} scope(s) — re-run \`npm run auth\``);
  missing.forEach((s) => meh(`  ${s.replace('https://www.googleapis.com/auth/', '')}`));
  failed++;
} else {
  ok(`all ${SCOPES.length} scopes granted`);
}

let auth;
try {
  auth = await authedClient();
  ok('access token refreshes');
} catch (e) {
  no(`token refresh failed: ${e.message}`);
  console.log('\nRe-run `npm run auth`.\n');
  process.exit(1);
}

console.log('\n▸ calendars');
const cal = google.calendar({ version: 'v3', auth });
for (const c of CALENDARS) {
  try {
    const r = await cal.calendars.get({ calendarId: c.id });
    ok(`${c.label} → "${r.data.summary}"`);
  } catch (e) {
    if (c.optional) meh(`${c.label} unavailable (optional): ${brief(e)}`);
    else { no(`${c.label} unreachable: ${brief(e)}`); failed++; }
  }
}

console.log('\n▸ dinner calendar');
if (DINNER_CALENDAR_ID) meh(`configured id …${DINNER_CALENDAR_ID.slice(0, 8)}`);
const dinner = await resolveDinnerCalendar(auth);
if (dinner) {
  ok(`resolved → "${dinner.label}"`);
} else {
  no(`could not resolve by id or by name "${DINNER_CALENDAR_NAME}"`);
  meh('dashboard still runs; dinner chips will just be empty');
}

console.log('\n▸ google photos');
try {
  const albums = await listAppAlbums(auth);
  ok(`api reachable — ${albums.length} app-created album(s)`);
  for (const t of [ALBUM_TITLE, ARCHIVE_TITLE]) {
    const hit = albums.find((a) => a.title === t);
    if (hit) ok(`"${t}" exists (${hit.mediaItemsCount || 0} items)`);
    else meh(`"${t}" not created yet — first run will make it`);
  }
} catch (e) {
  no(`photos api failed: ${brief(e)}`);
  failed++;
}

console.log('\n▸ this week');
try {
  const { days, byDay, dinners } = await fetchWindow(auth, new Date());
  const total = days.reduce((n, d) => n + byDay[d.key].length, 0);
  ok(`${days[0].key} → ${days[6].key}: ${total} event(s), ${Object.keys(dinners).length} dinner(s)`);
  const tagged = days.flatMap((d) => byDay[d.key]).filter((e) => e.initial);
  meh(`${tagged.length} attributed to a kid${tagged.length ? ': ' + [...new Set(tagged.map((e) => e.initial))].sort().join(', ') : ''}`);
} catch (e) {
  no(`fetch failed: ${brief(e)}`);
  failed++;
}

if (apisToEnable.size) {
  console.log('\n▸ enable these, wait a minute, then re-run `npm run doctor`');
  for (const url of apisToEnable) console.log(`  ${url}`);
}
console.log(failed ? `\n✗ ${failed} problem(s) above.\n` : '\n✓ all clear — run `npm run dry`.\n');
process.exit(failed ? 1 : 0);
