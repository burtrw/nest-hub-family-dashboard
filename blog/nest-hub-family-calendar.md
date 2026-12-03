# I almost bought a $630 family calendar. Then I used the thing already on my counter.

We came close to buying a Skylight.

If you haven't seen one, it's a big touchscreen calendar that hangs in your kitchen and shows everyone's schedule. Our house needs one. Cross country practice at 6:40am, three kids at three different schools, back-to-school nights stacked two deep. My wife and I kept double-booking each other.

The Skylight Calendar Max is $630, plus $79 a year for the good features.

Meanwhile there's a Nest Hub Max sitting on our kitchen counter that we use for timers and not much else.

So I spent a Sunday afternoon with Claude Code trying to make the Nest Hub do the job instead. It works. It's been up on the counter for a few hours now and the family hasn't complained yet, which for my house counts as a win.

## How it works

You can't build apps for a Nest Hub. Google shut that door years ago and hasn't updated the hardware since 2019. But the photo frame will cheerfully display any Google Photos album you point it at.

So that's the trick. A script pulls our Google Calendars, renders a dashboard as an image, and uploads it to a Google Photos album the Hub is showing in ambient mode. It runs on GitHub Actions every four hours, which means my laptop doesn't have to be on.

Left half is today and tomorrow, big, with what's for dinner. Right half is the next five days, skipping any day with nothing on it. Events that start with a kid's initial get their color — "O XC Practice" shows up in that kid's green. Everything else gets a little icon guessed from the title, so lawn service gets a plant and the dentist gets a stethoscope.

It is not interactive. Nobody checks off chores on it. It's a picture that happens to be useful.

## What you need

- A Nest Hub or Nest Hub Max
- Google Calendar, ideally a shared family one
- A free Google Cloud project
- A free GitHub account
- An LLM that can write and run code on your machine (I used Claude Code)

No server, no subscription, no new hardware.

## The prompt

Paste this into your coding assistant and go from there. It won't one-shot it, but it gets you most of the way and it knows where the landmines are.

> Build me a family calendar dashboard that displays on a Google Nest Hub via its Photo Frame.
>
> Approach: a Node script that reads my Google Calendars, renders an HTML dashboard, screenshots it at 1280x800 with Playwright, and uploads it to a Google Photos album that the Hub displays in ambient mode. Schedule it on GitHub Actions so my computer doesn't need to be on.
>
> Requirements:
> - OAuth scopes: calendar.readonly, photoslibrary.appendonly, photoslibrary.readonly.appcreateddata, and photoslibrary.edit.appcreateddata. That last one is required to remove photos from an album — appendonly does not cover it.
> - Publish the OAuth consent screen to Production. In Testing mode Google expires the refresh token after 7 days and the job dies every week for no visible reason.
> - Fix the window at 7 days: today and tomorrow on the left, the next 5 on the right. Skip days with nothing on them.
> - Never truncate. No "+3 more", no clamped text. Measure real overflow in the browser and shrink the type to fit rather than hiding anything.
> - The Hub paints its own clock, temperature and date over the bottom-left of the screen — measure it on your own device, mine turned out to be roughly the bottom third, not the bottom half. Keep that strip empty.
> - Compute everything in my timezone explicitly. GitHub runners are UTC and a naive date calculation will silently show yesterday.
> - Size the two halves independently, and fit the left one FIRST — it's the constrained one, and if you size the right first it balloons into its taller region and ends up bigger than today. Cap the right at about 1/1.3 of the left.
> - Step type sizes in small increments. I first used a handful of fixed multipliers and it skipped from 100% straight to 94%, missing every size between and landing the important half far smaller than it needed to be.
> - Embed fonts as data URIs rather than linking them, so the screenshot can't race a network fetch.
> - Upload several copies of the same image, differing only in EXIF timestamp. A Nest Hub given a one-photo album reverts to its art gallery after a few minutes. Google Photos silently deduplicates byte-identical uploads, so the copies have to differ somehow.
> - Each run, clear the previous render's copies out of the album.
>
> Ask me for my calendar IDs and my family's name-to-color mapping before you start.

## Two things that will eat your afternoon

**The Hub ignored my album for hours.** I picked it in the Home app, it showed as selected and active, and the screen kept showing Google's stock art. The fix is buried: Photo Frame settings, Personal photo curation, switch it to **Live albums only**. I was fully convinced Google had blocked API-uploaded photos and was about to give up and buy a cheap tablet.

**A one-photo album doesn't stick.** Once it finally worked, the Hub would display the dashboard for a few minutes and then quietly revert to the art gallery. The setting still read correctly. It just seems to need more than one image to stay put, so now it uploads five identical copies and cycles between pictures you can't tell apart.

One real downside, and it's worth knowing before you start: the Google Photos API has no delete. Every refresh permanently adds an image to your library and no code can remove it. Mine dumps them into a second album so I can select-all and delete them by hand every few months. That's the only cleanup path there is.

Total cost: nothing, plus an afternoon.

Anyone else doing something like this with a Hub or an Echo Show? I'm curious whether the photo frame trick still works on Amazon's side, and whether anyone's found a less silly workaround for the one-photo thing than uploading five of the same picture.
