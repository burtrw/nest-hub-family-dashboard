import crypto from 'node:crypto';
import { windowDays } from './data.js';

/**
 * Splits a fetched window into the three regions the renderer draws: today,
 * tomorrow, and the following 5 days. Days with nothing on them are omitted
 * from the upcoming list rather than rendered as blank rows.
 */
export function shape({ days, byDay }) {
  const withEvents = (d) => ({ ...d, events: byDay[d.key] || [] });
  const today = withEvents(days[0]);
  const tomorrow = withEvents(days[1]);
  const upcoming = days.slice(2).map(withEvents).filter((d) => d.events.length > 0);
  return { today, tomorrow, upcoming };
}

/**
 * Full five days first — a dense list is fine and the fitter shrinks type
 * rather than hiding days. Shorter counts exist only as a last resort, for a
 * week so packed that even the smallest readable type overflows; dropping a
 * trailing day still beats clipping events off the bottom.
 */
export function candidates(upcoming) {
  const out = [];
  for (let n = upcoming.length; n >= 1; n--) out.push({ count: n });
  return out.length ? out : [{ count: 0 }];
}

export { windowDays };

/**
 * A stable fingerprint of what the dashboard *says* — the days it covers and
 * the events and dinners on them. Deliberately excludes the "updated" stamp and
 * any layout/scale decision, so an unchanged calendar produces an unchanged
 * fingerprint no matter when it's rendered.
 *
 * This is what lets the job run on a sloppy schedule: every firing renders, but
 * only a genuine change uploads. It also makes the DST problem vanish — of the
 * two candidate firings around local midnight, whichever one lands after the
 * rollover sees new content and uploads; the other is a no-op.
 */
export function fingerprint({ today, tomorrow, upcoming, dinners }) {
  const day = (d) => ({
    key: d.key,
    events: d.events.map((e) => [e.time || '', e.title, e.initial || '', e.icon || '', e.color]),
  });
  const canonical = JSON.stringify({
    today: day(today),
    tomorrow: day(tomorrow),
    upcoming: upcoming.map(day),
    dinners,
  });
  return crypto.createHash('sha256').update(canonical).digest('hex').slice(0, 32);
}
