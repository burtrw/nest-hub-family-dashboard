// Diagnostic only: fills the frame album with N distinct renders.
//
// Google Photos deduplicates byte-identical uploads, and consecutive renders in
// the same minute ARE identical (the footer stamp is minute-granular). So each
// copy is rendered with `now` shifted back by a minute — same 10 days, same
// events, only the "updated" line differs.
//
// Used to test whether the Nest Hub ignores an album with too few photos.
//   node src/seed.js [count]
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { authedClient, ensureAlbum, uploadPhoto, listAlbumItems, addToAlbum, OUT } from './google.js';
import { fetchWindow } from './data.js';
import { shape, candidates } from './shape.js';
import { buildHtml } from './render.js';
import { fitLayout } from './layout.js';
import { CANVAS, ALBUM_TITLE, ARCHIVE_TITLE, MAX_DAYS, IMAGE } from './config.js';
import { capture, ext, mimeType } from './photo.js';

const want = Number(process.argv[2] || 5);
const auth = await authedClient();
const now = new Date();

const { days, byDay, dinners } = await fetchWindow(auth, now);
const { today, tomorrow, upcoming } = shape({ days, byDay });
const frame = await ensureAlbum(auth, ALBUM_TITLE, 'albumId');
const archive = await ensureAlbum(auth, ARCHIVE_TITLE, 'archiveId');
const have = (await listAlbumItems(auth, frame.id)).length;
const need = Math.max(0, want - have);

console.log(`frame album has ${have}, seeding ${need} more to reach ${want}`);
if (!need) process.exit(0);

fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: CANVAS, deviceScaleFactor: IMAGE.scale });

for (let i = 0; i < need; i++) {
  // Space stamps well apart: a 1-minute step can land exactly on an image
  // already in the album, and Photos then dedupes it away silently.
  const stampedNow = new Date(now.getTime() - (have + i + 1) * 11 * 60_000);
  const fit = await fitLayout(
    page,
    ({ count, scale, leftScale }) =>
      buildHtml({ today, tomorrow, upcoming: upcoming.slice(0, count), dinners, now: stampedNow, scale, leftScale }),
    candidates(upcoming),
  );
  const file = path.join(OUT, `seed-${i}.${ext()}`);
  await capture(page, file, stampedNow);

  const item = await uploadPhoto(auth, file, {
    albumId: frame.id,
    description: `Family dashboard seed ${i + 1}/${need}`,
    fileName: `PXL_${stampedNow.toISOString().slice(0,10).replace(/-/g,'')}_${stampedNow.toISOString().slice(11,19).replace(/:/g,'')}.${ext()}`,
    mimeType: mimeType(),
  });
  if (item?.id) await addToAlbum(auth, archive.id, [item.id]).catch(() => {});
  console.log(`  ${i + 1}/${need}  ${fit.count} upcoming @${Math.round(fit.scale * 100)}%  ${item?.id ? 'ok' : 'FAILED'}`);
  fs.unlinkSync(file);
  // Photos dislikes back-to-back creates; pace them.
  if (i < need - 1) await new Promise((r) => setTimeout(r, 2500));
}

await browser.close();
const final = await listAlbumItems(auth, frame.id);
console.log(`\n✓ frame album now holds ${final.length} image(s)`);
