import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CANVAS, TZ, RESERVED, LEFT_HEIGHT } from './config.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Embedded rather than linked: a network fetch at render time can lose the race
// with the screenshot and produce an unstyled image. Roboto is Google's own
// open system font — Google Sans, which the Hub actually uses, is proprietary
// and not redistributable, and Roboto is the closest licensed match.
const FONT = fs.readFileSync(path.join(ROOT, 'assets', 'roboto-variable.woff2')).toString('base64');
// Monochrome Noto Emoji, subsetted to just the glyphs ICONS uses (17KB vs 2MB).
// Monochrome deliberately: it sits in a coloured circle exactly like the person
// initials, and colour emoji would clash with the badge palette. It also avoids
// tofu on CI runners, which ship no colour-emoji font at all.
const EMOJI = fs.readFileSync(path.join(ROOT, 'assets', 'noto-emoji.woff2')).toString('base64');

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// Day anchors from windowDays() are UTC-midnight stand-ins for a calendar date;
// `now` is a real instant. Reading either in the wrong zone slides it a day.
const fmtDay = (d, o) => new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', ...o }).format(d);
const fmtNow = (d, o) => new Intl.DateTimeFormat('en-US', { timeZone: TZ, ...o }).format(d);

const eventRow = (e) => {
  const marker = e.initial
    ? `<span class="badge" style="background:${e.color}">${esc(e.initial)}</span>`
    : e.icon
      ? `<span class="badge icon" style="background:${e.color}">${esc(e.icon)}</span>`
      : `<span class="dot" style="background:${e.color}"></span>`;
  return `<li class="ev${e.muted ? ' muted' : ''}">${marker}<span class="txt">${
    e.time ? `<b>${esc(e.time)}</b> ` : ''}${esc(e.title)}</span></li>`;
};

// No date here: the Hub paints the current date in the bottom-left quadrant,
// and "Today"/"Tomorrow" carry the meaning on their own.
const dayCard = (day, label, dinner) => `
  <section class="card">
    <header class="chead">
      <span class="clabel">${label}</span>
    </header>
    ${day.events.length
      ? `<ul class="events">${day.events.map(eventRow).join('')}</ul>`
      : '<p class="clear">Nothing scheduled</p>'}
    ${dinner ? `<div class="dinner"><span class="dlabel">DINNER</span><span class="dtxt">${esc(dinner)}</span></div>` : ''}
  </section>`;

/**
 * Left half, top quadrant: today and tomorrow, with dinner.
 * Left half, bottom quadrant: deliberately empty — the Hub paints its clock,
 *   temperature and date there.
 * Right half: upcoming days, skipping any day with nothing on it, no dinner.
 */
export function buildHtml({ today, tomorrow, upcoming, dinners, now, scale = 1, leftScale = scale }) {
  const stamp = fmtNow(now, { hour: 'numeric', minute: '2-digit' });

  const upcomingHtml = upcoming.length
    ? upcoming.map((d) => `
        <li class="uday">
          <div class="udate">
            <span class="uwd">${fmtDay(d.date, { weekday: 'short' })}</span>
            <span class="unum">${fmtDay(d.date, { day: 'numeric' })}</span>
          </div>
          <ul class="events">${d.events.map(eventRow).join('')}</ul>
        </li>`).join('')
    : '<li class="uempty">Nothing on the calendar</li>';

  return `<!doctype html><meta charset="utf-8">
<style>
  @font-face{font-family:'Roboto';font-style:normal;font-weight:100 900;
    src:url(data:font/woff2;base64,${FONT}) format('woff2')}
  @font-face{font-family:'DashIcons';font-style:normal;font-weight:400;
    src:url(data:font/woff2;base64,${EMOJI}) format('woff2')}

  :root{--s:${scale};--ls:${leftScale};--ink:#f2f5f8;--dim:#98a4b3;--faint:#5d6875;
        --bg:#0d1013;--line:#1f2630;--accent:#8ab4f8}
  *{box-sizing:border-box;margin:0;padding:0;min-width:0}
  html,body{width:${CANVAS.width}px;height:${CANVAS.height}px;overflow:hidden}
  body{background:var(--bg);color:var(--ink);
       font:400 calc(20px*var(--s))/1.35 'Roboto',-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;
       -webkit-font-smoothing:antialiased;letter-spacing:.1px}

  .stage{display:grid;grid-template-columns:640px 640px;
         grid-template-rows:${LEFT_HEIGHT}px ${RESERVED.height}px;
         width:${CANVAS.width}px;height:${CANVAS.height}px}
  /* Today/tomorrow run larger than the upcoming list. Rebinding --s for this
     subtree rescales every calc() inside it without duplicating a rule. */
  .lt{--s:var(--ls);grid-area:1/1;padding:34px 26px 10px 44px;
      display:flex;flex-direction:column;gap:calc(16px*var(--s));overflow:hidden}
  /* Bottom-left quadrant stays empty: the Hub's own clock/temp/date sits here. */
  .lb{grid-area:2/1}
  .rt{grid-area:1/2/span 2/span 1;padding:34px 44px 34px 26px;display:flex;flex-direction:column;overflow:hidden;
      border-left:1px solid var(--line)}

  .card{display:flex;flex-direction:column;flex:0 0 auto;min-height:0}
  .chead{display:flex;align-items:baseline;gap:calc(12px*var(--s));margin-bottom:calc(9px*var(--s));flex:0 0 auto}
  .clabel{font-size:calc(15px*var(--s));font-weight:500;letter-spacing:2px;text-transform:uppercase;color:var(--accent)}
  .card+.card .clabel{color:var(--dim)}

  .events{list-style:none;display:flex;flex-direction:column;gap:calc(7px*var(--s));min-height:0}
  .ev{display:flex;gap:calc(9px*var(--s));align-items:flex-start;font-size:calc(20px*var(--s));
      font-weight:300;line-height:1.3}
  .ev b{font-weight:500;color:#fff}
  .ev.muted{color:var(--dim);font-weight:300}
  .ev.muted b{color:var(--dim)}
  .dot{width:calc(8px*var(--s));height:calc(8px*var(--s));border-radius:50%;
       margin-top:calc(9px*var(--s));flex:0 0 calc(8px*var(--s))}
  .badge{width:calc(22px*var(--s));height:calc(22px*var(--s));border-radius:50%;flex:0 0 calc(22px*var(--s));
         margin-top:calc(2px*var(--s));display:flex;align-items:center;justify-content:center;
         font-size:calc(13px*var(--s));font-weight:500;color:#0d1013}
  /* Same circle as an initial badge, glyph instead of a letter. */
  .badge.icon{font-family:'DashIcons';font-size:calc(12px*var(--s));line-height:1;
              padding-bottom:calc(1px*var(--s))}
  .clear{font-size:calc(19px*var(--s));font-weight:300;color:var(--faint)}

  .dinner{margin-top:calc(10px*var(--s));display:flex;align-items:baseline;gap:calc(11px*var(--s));flex:0 0 auto}
  .dlabel{font-size:calc(11px*var(--s));font-weight:500;letter-spacing:1.8px;color:#8a7442}
  .dtxt{font-size:calc(19px*var(--s));font-weight:300;color:#e8d1a0}

  .rlabel{font-size:calc(13px*var(--s));font-weight:500;letter-spacing:2.4px;text-transform:uppercase;
          color:var(--faint);margin-bottom:calc(16px*var(--s));flex:0 0 auto}
  .ulist{list-style:none;display:flex;flex-direction:column;gap:calc(15px*var(--s));min-height:0}
  .uday{display:flex;gap:calc(16px*var(--s));align-items:flex-start}
  .udate{flex:0 0 calc(74px*var(--s));display:flex;align-items:baseline;gap:calc(7px*var(--s));
         padding-top:calc(1px*var(--s))}
  .uwd{font-size:calc(14px*var(--s));font-weight:500;letter-spacing:1.2px;text-transform:uppercase;color:var(--faint)}
  .unum{font-size:calc(21px*var(--s));font-weight:300;color:var(--dim)}
  .uday .events{flex:1;gap:calc(5px*var(--s))}
  .uday .ev{font-size:calc(19px*var(--s))}
  .uempty{font-size:calc(19px*var(--s));font-weight:300;color:var(--faint)}

  .stampline{margin-top:auto;padding-top:calc(14px*var(--s));font-size:calc(13px*var(--s));
             font-weight:300;color:#3f4854;text-align:right;flex:0 0 auto}
</style>
<div class="stage">
  <div class="lt">
    ${dayCard(today, 'Today', dinners[today.key])}
    ${dayCard(tomorrow, 'Tomorrow', dinners[tomorrow.key])}
  </div>
  <div class="lb"></div>
  <div class="rt">
    <div class="rlabel">Upcoming</div>
    <ul class="ulist">${upcomingHtml}</ul>
    <div class="stampline">updated ${esc(stamp)}</div>
  </div>
</div>`;
}
