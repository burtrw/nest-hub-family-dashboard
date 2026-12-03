# Family Dashboard — one-time Google setup

Everything here happens in your browser, under your own account. Do it once.

## 1. Create a project
<https://console.cloud.google.com/projectcreate> → name it **Family Dashboard** → Create.
Make sure it's the selected project in the top bar for every step below.

## 2. Enable three APIs — the easiest step to skip
Search each in the console and click **Enable**:
- Photos Library API
- Google Calendar API
- Google Tasks API

Enabling an API is separate from granting OAuth scopes. If you skip this, the
consent flow still succeeds and everything *looks* fine right up until the first
API call fails with `SERVICE_DISABLED`. `npm run doctor` detects this and prints
the exact enable links for your project.

## 3. Configure the OAuth consent screen
**APIs & Services → OAuth consent screen**
- User type: **External** → Create
- App name: `Family Dashboard`, support email + developer email: your own
- Scopes: skip (the script requests them at runtime)
- Test users: skip

## 4. PUBLISH IT — do not skip this
On the OAuth consent screen / Audience page, click **Publish app** → confirm.

Why: while the app sits in **Testing**, Google expires the refresh token after
**7 days**, and the cron job would silently die every week. Published (even
unverified) apps get a non-expiring refresh token. You'll see an
"Google hasn't verified this app" warning once during step 6 — click
**Advanced → Go to Family Dashboard (unsafe)**. That warning is expected: the
"developer" is you, and the app never leaves your machine.

## 5. Create the OAuth client
**APIs & Services → Credentials → Create credentials → OAuth client ID**
- Application type: **Desktop app**
- Name: `family-dashboard-local`
- Create → **Download JSON**

Save the downloaded file as:

    ~/Projects/family-dashboard/secrets/oauth-client.json

(`secrets/` is gitignored.)

## 6. Authorize
    cd ~/Projects/family-dashboard && npm run auth

A browser tab opens. Approve the scopes (accept the unverified-app warning from
step 4). The authorization code goes straight from Google to a local server on
port 4477 — it never passes through a chat window or the clipboard. On success
you'll see `✓ Token saved` and `refresh_token present: true`.

## 7. Run the spike
    npm run spike

Renders a test card, creates a **Family Dashboard** album, uploads to it. Then
check: Google Home app → Nest Hub Max → Settings → Photo Frame → Google Photos.
If "Family Dashboard" is listed and selectable, the whole approach is green.

Select *only* that album, or the dashboard becomes one slide in a rotation.

## 8. Create the Dinner calendar

<https://calendar.google.com> → left sidebar → **Other calendars** → **+** →
**Create new calendar**

- Name: **Dinner** (exactly — the code matches on this name)
- Time zone: America/Chicago → **Create**

Then share it so the whole family can set dinner from their phones:
Settings for that calendar → **Share with specific people** → add your family →
permission **Make changes to events**.

Add meals as **all-day events** titled just the meal — `Tacos`, not
`Dinner: Tacos`. The dashboard finds the calendar by name, so there's nothing
to copy into the config.

## 8b. If scopes ever change
Adding a scope to `SCOPES` in `src/google.js` does **not** update an existing
token. Re-run `npm run auth` — `npm run doctor` reports exactly which scopes a
token is missing.

## 8c. Fill in family.json
    cp family.example.json family.json

Put in your people, calendar IDs and timezone (see README). Find a calendar's
ID in Google Calendar → its Settings → **Integrate calendar**. `npm run doctor`
checks every one is reachable.

## 9. Go live
    npm run dry       # real calendar data, uploads nothing — review out/dashboard.png
    npm run refresh   # the real thing

Then see README.md for putting it on GitHub Actions.

---

**Note on scopes:** the auth flow also requests Google Tasks read access even
though the current dashboard doesn't show tasks. It's there so adding task
lists later doesn't force everyone through re-authorization.
