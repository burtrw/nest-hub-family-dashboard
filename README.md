# Family Dashboard → Nest Hub Max

![Sample dashboard: today and tomorrow with dinner on the left, the next five days on the right. Fake family.](docs/example-dashboard.png)

Renders your family week as a 1280×800 image and pushes it into a Google Photos
album that the Nest Hub Max shows in ambient Photo Frame mode. It's a Skylight
substitute for hardware you already own.

The story behind it: [The Google Nest Hub beats the Skylight](https://ronnieburt.com/the-google-nest-hub-beats-the-skylight/).

**Setting it up with an AI agent?** Give Claude Code, Codex, or any coding agent
this repo's link and ask it to set up your family calendar. It'll follow
[AGENTS.md](AGENTS.md) and walk you through the rest.

The Hub can't run apps, so this is a slideshow, not a UI — no tapping, and the
picture is as fresh as the last run.

## Layout

The panel is split to work *with* the Hub's own ambient overlay rather than
under it:

    ┌───────────────────────┬───────────────────────┐
    │ TODAY      + dinner   │  UPCOMING             │
    │                       │  the next 5 days      │
    │ TOMORROW   + dinner   │  (empty days skipped, │
    │                       │   no dinner)          │
    ├───────────────────────┤                       │
    │ reserved — clock/temp │                       │
    └───────────────────────┴───────────────────────┘

The window is **7 days total**: today and tomorrow on the left, the following
five on the right. Longer lists were more than anyone reads at a glance.

The reserved strip is the **bottom third** (272px), not the bottom half —
measured against where the Hub actually paints its clock.

Nothing is drawn in the bottom-left quadrant (`RESERVED` in
[src/config.js](src/config.js)). Dinner appears only on today and tomorrow —
it's an actionable-today thing, not a forward-planning one. The upcoming list
omits any day with nothing on it, so a quiet fortnight doesn't render as rows
of blank dates.

### Nothing is ever cut off

No event cap, no line clamping, no "+3 more". [src/layout.js](src/layout.js)
renders a candidate, asks the browser whether anything overflows its box, and
steps down until it doesn't.

**The two panels are fitted independently**, since they occupy separate regions.
A busy today shrinks its own type rather than dragging the upcoming list down
with it.

**The left panel is fitted first**, because it's the constrained one — today,
tomorrow and dinner share a single region above the reserved strip. The largest
size at which it fits wins.

The right panel is then capped at `leftScale / LEFT_OVER_RIGHT` (1.3), keeping
the glanceable half visibly larger. Sizing the right first would let it balloon
into its taller region and end up bigger than today, which is backwards.

The day count is fixed at five; a dense list is fine and type shrinks instead.
Dropping a trailing day happens only if even the smallest readable size
overflows — still better than clipping.

Sizes step in increments of 0.04 rather than a handful of fixed multipliers. An
earlier version jumped from `scale x 1.0` straight to 0.94 and skipped every
size between, landing the left panel far smaller than it needed to be.

Each run logs what it chose — e.g. `today + tomorrow at 208%, 5 upcoming
day(s) at 160%`.

Verify under load with `npm run preview -- --busy`.

### Icons

Events tied to a person get their initial badge. Everything else gets a category
icon in an identically sized circle, coloured by its calendar — chosen by the
first matching rule in `ICONS` in [src/config.js](src/config.js). Order matters:
first match wins, and the trailing `null` rule is the fallback (📅).

Glyphs are **monochrome** Noto Emoji, not colour. Three reasons: they sit inside
a coloured circle exactly like the initials, colour emoji would fight the badge
palette, and CI runners ship no colour-emoji font at all — colour emoji would
render as tofu boxes in production while looking fine on a Mac.

`assets/noto-emoji.woff2` is subsetted to just the 22 glyphs `ICONS` uses —
17KB, down from the 2MB full font. **Adding an emoji to `ICONS` means
re-subsetting**, or it renders as tofu:

    python3 -m venv /tmp/fontenv && /tmp/fontenv/bin/pip install fonttools brotli
    curl -sL -o /tmp/NotoEmoji.ttf \
      'https://github.com/google/fonts/raw/main/ofl/notoemoji/NotoEmoji%5Bwght%5D.ttf'
    # codepoints must cover every glyph in ICONS, plus U+FE0F
    /tmp/fontenv/bin/pyftsubset /tmp/NotoEmoji.ttf --unicodes='U+1F331,...' \
      --flavor=woff2 --layout-features='' --no-hinting \
      --output-file=assets/noto-emoji.woff2

### Type

Roboto, embedded as a ~37KB variable woff2 in `assets/` and inlined as a data
URI. Embedded rather than linked because a network fetch at render time can lose
the race with the screenshot and yield an unstyled image — which matters most in
CI, where nobody is watching.

Google Sans, which the Hub itself uses, is proprietary and not redistributable.
Roboto is Google's own open system font and the closest licensed match.

## Who an event belongs to

Events on the **Family** calendar are attributed to a person three ways. With
the example config (`A` = Alex, `B` = Blake, `C` = Casey, `P` = Parker):

| Pattern | Example | Renders as |
|---|---|---|
| Bare initial | `A Band Camp` | **A** Band Camp |
| Typo alias | `0 XC Meet` (digit zero, if `O` has alias `"0"`) | **O** XC Meet |
| Possessive | `B's Locker Night` | **B** Locker Night |
| Full first name | `Casey Haircut` | **C** Haircut |

The prefix is stripped from the displayed title, so the badge carries the name
and the text stays short. A bare initial only counts when followed by a
capitalised word — `A day at the lake` stays untagged rather than becoming
Alex's. Untagged Family events keep the amber dot.

Add or rename people under `people` in `family.json`; the matching rules derive
from that list.

## Your config: `family.json`

Everything personal — names, colours, calendar IDs, timezone — lives in
`family.json`, which is **gitignored**. Start from the example:

    cp family.example.json family.json

| Key | What |
|---|---|
| `timezone` | IANA zone the dashboard is computed in, e.g. `America/Chicago` |
| `people` | `{ initial, name, color, aliases? }` for each person |
| `calendars` | `{ id, label, color, weight, allDayOnly?, optional? }`. A calendar labelled `Family` gets per-person attribution; `allDayOnly` is handy for a work calendar. |
| `dinnerCalendarId` | Optional. The Dinner calendar is found by name otherwise. |

With no `family.json`, the example is used, so `npm run preview` works on a
fresh clone.

## Dinner plan

Dinners live on their own **Dinner** calendar, shared with the family so anyone
can set one from their phone. The event title is just the meal:

    Sheet-pan chicken

Make it an all-day event. The calendar is resolved **by name at runtime**, so
there's no ID to configure (set `dinnerCalendarId` in `family.json` if you
want to pin it) — create it in Google Calendar and the next run
picks it up. Rename it in `src/config.js` (`DINNER_CALENDAR_NAME`) if you'd
rather call it something else.

Fallback: an event titled `Dinner: Tacos` on any tracked calendar still works,
for when someone adds one out of habit. The dedicated calendar wins on conflict.

## Commands

    npm run preview          # sample data → out/preview.png, watermarked, no auth
    npm run preview -- --busy # stress the layout fitter with a heavy week
    npm run auth      # one-time OAuth (see SETUP.md)
    npm run doctor    # preflight: credentials, calendars, photos, this week
    npm run dry       # render real calendar data, upload nothing
    npm run refresh   # render + upload to Google Photos
    npm run spike     # upload a test card, to prove album selectability

## One picture, several copies

A Nest Hub handed a single-photo album shows it for a few minutes and then
falls back to its art gallery — the Photo Frame setting still reads correctly,
but the display reverts. It appears to need more content than one image to stay
put.

So each refresh uploads `FRAME_COPIES` (default 5) copies of the **same**
render. They differ only in EXIF timestamp — decoded pixels are byte-identical,
verified — so the Hub cycles between them and the picture never visibly
changes. The distinct timestamps are necessary because Google Photos silently
deduplicates byte-identical uploads.

These are copies of the *current* render, not the last N renders. Keeping a
history would make the Hub cycle through yesterday's dashboard, which is worse
than the problem being solved. Everything from the previous run is cleared
after the new copies land.

Cost: `FRAME_COPIES` library images per refresh — 30/day at 5 copies and 6
refreshes. Lower it if the Hub tolerates fewer.

For this to actually be a single static image on the device, select **only**
`Family Dashboard` in Photo Frame settings. If any other album or "Live Album"
is also ticked, Google rotates between them and the dashboard becomes one slide
in a carousel.

| Album | Purpose |
|---|---|
| `Family Dashboard` | Point Photo Frame here. Exactly one image, always current. |
| `Family Dashboard (archive)` | Every render ever. Never shown on the Hub — cleanup only. |

**Why an archive at all:** the Google Photos API has no delete endpoint. Every
refresh permanently adds an image to your *library* — removing it from the
frame album doesn't delete it. At 4 refreshes/day that's ~120 images a month
sitting in your timeline. The archive album is just a handle for cleanup: open
it in Google Photos every few months, select all, delete. Without it you'd be
picking them out of your main timeline one at a time.

It has no effect on what the Hub displays. Delete `ARCHIVE_TITLE` handling from
`src/index.js` if you'd rather not have it — you'll just lose the easy cleanup.

If the library clutter bothers you more than staleness does, cut the cron to
once each morning.

## Deploying to GitHub Actions

Runs in GitHub's cloud on a schedule — **your Mac does not need to be on**.

1. Fork or push this directory to a repo of your own.
2. Add three repository secrets (Settings → Secrets and variables → Actions):
   - `GOOGLE_OAUTH_CLIENT` — contents of `secrets/oauth-client.json`
   - `GOOGLE_TOKEN` — contents of `secrets/token.json`
   - `FAMILY_CONFIG` — contents of your `family.json`

   Or from a terminal:

       gh secret set GOOGLE_OAUTH_CLIENT < secrets/oauth-client.json
       gh secret set GOOGLE_TOKEN < secrets/token.json
       gh secret set FAMILY_CONFIG < family.json
3. Actions tab → **Refresh family dashboard** → **Run workflow** to test.

The repo can be public: the credentials and your family config live only in
Actions secrets, which GitHub never exposes to forks or pull requests. Two
things to know if it is public:

- **Run logs are public too.** The script deliberately logs only counts
  (`events/day: 2/0/4/…`), never event titles. Keep it that way if you add
  logging.
- Those secrets are read access to your calendars and write access to your
  Photos library, so don't add workflows that run on `pull_request_target`.

### Schedule: no clock gate, content fingerprint instead

Fires roughly every two hours. Every firing renders; only a genuine change
uploads.

`src/shape.js` computes a `fingerprint()` over what the dashboard *says* — the
days it covers and the events and dinners on them — deliberately excluding the
"updated" stamp and any layout decision. That fingerprint is stored in each
uploaded media item's description. On the next run the live one is read back
and compared; identical means nothing is uploaded.

**This replaced a clock-based gate that failed in production.** The original
fired at both DST-candidate UTC hours and used a gate job to drop whichever
wasn't local-correct, by checking the hour *at runtime*. GitHub delays scheduled
workflows — routinely tens of minutes, observed here at 2.5 hours — so delayed
runs landed in a different hour than they were scheduled for and were discarded
as the "DST twin". Two days of firings were silently thrown away while every run
reported success, and the Hub quietly went stale.

The fingerprint approach is immune to that: a late run is just a run. It also
dissolves the DST problem without any timezone logic — of the two firings around
local midnight, whichever lands after the rollover sees changed content and
uploads, and the other is a no-op.

Force an upload regardless (e.g. after a layout change):

    npm run refresh -- --force

### On-demand refresh

The schedule can't be replaced by calendar webhooks — see below — but you can
force a run any time. Handy right after adding an event when you want to see it
on the Hub now rather than within four hours.

From a terminal:

    gh workflow run "Refresh family dashboard"

From a phone (iOS Shortcut → Get Contents of URL, or any HTTP client), using a
fine-grained PAT with **Actions: read and write** on this repo only:

    POST https://api.github.com/repos/<owner>/<repo>/dispatches
    Authorization: Bearer <token>
    Accept: application/vnd.github+json
    Body: {"event_type":"refresh"}

Both bypass the DST gate and run immediately.

### Why not trigger on calendar changes?

Tempting, but it doesn't remove the need for a schedule:

- **The dashboard is time-dependent, not just data-dependent.** Today/Tomorrow
  roll over at midnight and past days leave the upcoming list, whether or not
  anyone edited a calendar. A midnight run is required regardless.
- **Watch channels expire and don't auto-renew.** Google: *"there's no automatic
  way to renew a notification channel"* — you must call `watch` again with a new
  channel id before it lapses. That renewal needs its own scheduled job, so you
  trade one cron for another plus more parts.
- **`events.watch` needs a public HTTPS endpoint** with a valid CA-signed cert.
  Actions has no inbound endpoint, so it would take a Cloudflare Worker (or
  similar) forwarding to `repository_dispatch`.

All that to turn a 4-hour worst case into a 1-minute one. The on-demand trigger
above covers the impatient case for none of the cost.

### Two caveats

**Scheduled runs are not punctual.** GitHub queues cron jobs; delays of tens of
minutes are routine and 2.5 hours has been observed here. Nothing in the
scheduling may assume a run starts in the hour it was scheduled for. If you need
the day to roll over on the minute, run this from a real cron on an always-on
machine instead.

**GitHub disables schedules on repos with 60 days of no activity.** A commit or
a manual run resets the clock.

## Known limits

- **Not interactive.** Chores can't be checked off. That's the Hub's ceiling.
- **Refresh lag.** An event added at 9:05 won't show until the next run.
- **Photo Frame cycles.** If you leave other albums selected, the dashboard is
  one slide in a rotation. Select only `Family Dashboard` to pin it.
- **No delete endpoint.** Renders accumulate in your Photos library forever;
  cleanup is manual via the archive album.
- **Overnight dimming.** The Hub dims the screen in the dark; that's a device
  setting, not something this can control.
