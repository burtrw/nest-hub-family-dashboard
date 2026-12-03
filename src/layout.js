// Chooses how much to show and how large to draw it, by measuring real overflow
// in the browser rather than estimating.
//
// Nothing is ever clipped: no event cap, no line clamping. The left panel
// (today + tomorrow) and the right panel (upcoming) occupy separate regions, so
// they are fitted independently — a busy today shrinks its own type instead of
// dragging the upcoming list down with it.

export const MAX_SCALE = 2.2;   // sanity ceiling
export const MIN_SCALE = 0.4;   // below this it stops being readable anyway
export const STEP = 0.04;

// Today/tomorrow are the glanceable half, so they're drawn larger than the
// upcoming list by this factor.
export const LEFT_OVER_RIGHT = 1.3;

const SLACK = 1; // sub-pixel rounding

// Descending sizes from `top` down to MIN_SCALE. A dense ladder matters: an
// earlier version stepped from `scale x 1.0` straight to 0.94 and so skipped
// every size in between, landing the left panel far smaller than it needed.
function ladder(top) {
  const out = [];
  for (let v = Math.min(top, MAX_SCALE); v >= MIN_SCALE - 1e-9; v -= STEP) {
    out.push(Math.round(v * 100) / 100);
  }
  return out;
}

async function overflowsIn(page, selector) {
  return page.evaluate(({ sel, slack }) => {
    const root = document.querySelector(sel);
    if (!root) return false;
    const over = (el) => el.scrollHeight > el.clientHeight + slack ||
                         el.scrollWidth > el.clientWidth + slack;
    if (over(root)) return true;
    for (const el of root.querySelectorAll('.events, .ulist, .card')) {
      if (over(el)) return true;
    }
    return false;
  }, { sel: selector, slack: SLACK });
}

async function draw(page, render, params) {
  await page.setContent(render(params), { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready); // never measure a fallback face
}

/**
 * The window is fixed at 7 days and the upcoming list is never trimmed, so the
 * only lever is type size — and the two panels are sized independently because
 * they occupy separate regions.
 *
 * The LEFT is fitted first. It's the constrained one: today, tomorrow and
 * dinner have to share a single 400px quadrant, because the bottom-left belongs
 * to the Hub's own clock overlay and can't be borrowed. The right panel then
 * targets `leftScale / LEFT_OVER_RIGHT`, which keeps the glanceable half
 * visibly larger. Sizing the right first would let it balloon into its taller
 * region and end up bigger than today.
 *
 * @param page        Playwright page sized to the canvas
 * @param render      ({ count, scale, leftScale }) => html
 * @param candidates  single fixed config (kept for call-site compatibility)
 * @returns {{ count, scale, leftScale, html, fitted }}
 */
export async function fitLayout(page, render, candidates) {
  const cfg = candidates[0]; // full day count, used while sizing the left

  // 1. Largest size at which today + tomorrow fit their quadrant.
  let leftScale = MIN_SCALE;
  let leftFits = false;
  for (const v of ladder(MAX_SCALE)) {
    await draw(page, render, { ...cfg, scale: MIN_SCALE, leftScale: v });
    if (!(await overflowsIn(page, '.lt'))) { leftScale = v; leftFits = true; break; }
  }

  // 2. Right panel, capped so the left stays the larger of the two. Try the
  //    full day count at every size before considering a shorter list — losing
  //    a trailing day is a last resort, but still better than clipping.
  const target = leftScale / LEFT_OVER_RIGHT;
  let scale = MIN_SCALE;
  let chosen = candidates[candidates.length - 1];
  let rightFits = false;
  outer:
  for (const c of candidates) {
    for (const v of ladder(target)) {
      await draw(page, render, { ...c, scale: v, leftScale });
      if (!(await overflowsIn(page, '.rt'))) {
        scale = v; chosen = c; rightFits = true; break outer;
      }
    }
  }

  const params = { ...chosen, scale, leftScale };
  const html = render(params);
  await draw(page, render, params);
  return { ...params, html, fitted: leftFits && rightFits };
}
