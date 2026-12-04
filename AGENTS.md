# AGENTS.md — setting this up for someone

You're a coding agent, and the person you're working with wants this family
calendar on their Google Nest Hub. They probably handed you this repo's link and
said "set it up." Most of them aren't developers. Your job is to get them from
nothing to a dashboard on their Hub that refreshes itself on GitHub Actions.

Read [README.md](README.md) for how it works and [SETUP.md](SETUP.md) for the
Google Cloud steps. This file covers the order to do things in, what to ask, and
what will trip you up.

## How to work with them

- **One step at a time, in plain language.** Say what the step is for in a
  sentence, tell them exactly what to click, and wait for them to confirm before
  you move on. Don't paste the whole checklist at once.
- **They do the browser parts, you do the terminal parts.** Google Cloud
  Console, the OAuth sign-in, Google Calendar, and the Google Home app are
  theirs. Cloning, installing, editing `family.json`, running the scripts, and
  pushing to GitHub are yours.
- **Never ask them to paste credentials, tokens, or auth codes into the chat.**
  The OAuth client file goes straight into `secrets/`. The sign-in code goes from
  Google to a local server on port 4477, not through you.
- **Show them pictures.** After `npm run preview` and `npm run dry`, open the
  PNG (or tell them where it is) so they can see what they're getting.

## The order

### 1. Get the code and prove it renders

Check for Node 20+ (Node 24 is what CI uses) and git. Install Node if it's
missing.

    git clone https://github.com/burtrw/nest-hub-family-dashboard.git family-dashboard
    cd family-dashboard
    npm install
    npx playwright install chromium
    npm run preview        # → out/preview.png, sample data, no Google account needed

Show them `out/preview.png`. It's fake data, but it's what the Hub will show.

### 2. Ask about their family, then write `family.json`

    cp family.example.json family.json

Ask for:

- **Timezone.** Their city is enough; you convert it to an IANA zone such as
  `America/Chicago`.
- **Each person:** first name, the initial to show, and a color. Suggest colors
  if they don't care. Initials must be unique; use `aliases` for common typos.
- **Which calendars to show.** Usually a shared family calendar, each parent's
  own, maybe a work calendar (`allDayOnly: true` keeps meetings out), and
  holidays. A calendar labelled `Family` gets per-person initials from event
  titles (see README, "Who an event belongs to").

They'll need each calendar's ID: Google Calendar → the calendar's Settings →
**Integrate calendar** → Calendar ID. A person's main calendar ID is their Gmail
address. You can leave IDs as placeholders until after step 4 and let
`npm run doctor` tell you which ones don't resolve.

`family.json` is gitignored. Keep it that way. It has their kids' names in it.

### 3. Google Cloud setup (the fiddly part)

Walk them through [SETUP.md](SETUP.md) steps 1–5, one at a time:

1. Create a Google Cloud project.
2. Enable **Photos Library API**, **Google Calendar API**, and **Google Tasks
   API**. This is the most commonly skipped step, and nothing fails until the
   first API call.
3. Configure the OAuth consent screen (External, their own email).
4. **Publish the app** to Production. If it stays in Testing, the refresh token
   dies after 7 days and the dashboard quietly stops updating. They'll see an
   "unverified app" warning at sign-in. That's expected, because they're the
   developer.
5. Create an OAuth client of type **Desktop app** and download the JSON.

Have them save the downloaded file as `secrets/oauth-client.json` **inside the
folder you cloned into**. SETUP.md says `~/Projects/family-dashboard`; use the
real path. Create `secrets/` first if it isn't there. If they downloaded it to
`~/Downloads`, offer to move it for them with `mv`, but don't `cat` it.

### 4. Sign in and run the preflight

    npm run auth      # opens a browser; they approve, including the unverified-app warning
    npm run doctor    # checks credentials, every calendar, the Dinner calendar, Photos

Fix whatever `doctor` flags. If it prints "enable these" links, an API from
step 3.2 is off: have them open each link, click Enable, wait a minute, and
re-run.

### 5. Dinner calendar (optional, but people love it)

Ask if they want dinner on the dashboard. If yes, have them create a Google
Calendar named exactly **Dinner** and share it with the family (SETUP.md step 8).
Meals go in as all-day events titled with just the meal. No config needed: it's
found by name.

### 6. Point the Hub at the album

    npm run spike     # uploads a test card into a "Family Dashboard" album

Then, in the **Google Home app** → their Nest Hub → Settings → **Photo Frame**:

1. Choose **Google Photos** and select **only** the `Family Dashboard` album.
   Any other album or "Live album" ticked turns the dashboard into one slide in
   a slideshow.
2. Find **Personal photo curation** and set it to **Live albums only**. If you
   skip this, the Hub ignores the album. It's the step people lose hours to, so
   say so up front.

Ask them to confirm the test card is showing on the Hub before going further.

### 7. Real data

    npm run dry       # real calendars → out/dashboard.png, uploads nothing
    npm run refresh   # render and upload for real

Show them `out/dashboard.png` first. Adjust colors, people, or calendars in
`family.json` and re-run `dry` until they're happy.

### 8. Make it run by itself on GitHub Actions

They need a free GitHub account. Use the `gh` CLI if it's installed
(`gh auth login` if needed); otherwise guide them through the web UI.

- **Create a new private repo of their own and push to it.** Don't fork: forks
  of a public repo can't be private, and GitHub turns off scheduled workflows on
  forks by default.

      gh repo create family-dashboard --private --source=. --remote=mine --push

- Add the three secrets (README, "Deploying to GitHub Actions"):

      gh secret set GOOGLE_OAUTH_CLIENT --repo <owner>/family-dashboard < secrets/oauth-client.json
      gh secret set GOOGLE_TOKEN        --repo <owner>/family-dashboard < secrets/token.json
      gh secret set FAMILY_CONFIG       --repo <owner>/family-dashboard < family.json

- Kick off a first run and watch it:

      gh workflow run "Refresh family dashboard" --repo <owner>/family-dashboard
      gh run watch --repo <owner>/family-dashboard

After that it runs roughly every two hours and uploads only when the calendar
actually changed. Their computer doesn't need to be on.

### 9. Before you finish, tell them

- Phone refresh: `gh workflow run "Refresh family dashboard"`, or the
  `repository_dispatch` recipe in the README for an iOS Shortcut.
- Google Photos has no delete API. Every few months, open the
  `Family Dashboard (archive)` album, select all, and delete.
- GitHub pauses scheduled workflows after 60 days with no repo activity. A
  manual run resets the clock.
- Adding an emoji to `ICONS` in `src/config.js` means re-subsetting the font
  (README, "Icons"), or it shows as a box.

## Don'ts

- Don't commit `secrets/`, `family.json`, or `out/`. They're gitignored; don't
  force-add them.
- Don't print the contents of `secrets/*.json` or the token anywhere, including
  workflow logs.
- Don't add logging of event titles. If the repo is public, Actions logs are
  too, and the script deliberately logs only counts.
- Don't add workflows triggered by `pull_request_target`. The secrets are
  calendar read access and Photos write access.
- Don't swap the content fingerprint for a clock-based schedule gate. README,
  "Schedule", explains why that failed.
