import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import {
  authedClient, ensureAlbum, uploadPhoto, listAlbumItems,
  addToAlbum, removeFromAlbum, OUT,
} from './google.js';
import { fetchWindow } from './data.js';
import { shape, candidates, fingerprint } from './shape.js';
import { buildHtml } from './render.js';
import { CANVAS, ALBUM_TITLE, ARCHIVE_TITLE, MAX_DAYS, FRAME_COPIES, IMAGE } from './config.js';
import { capture, ext, mimeType, stampExif } from './photo.js';
import { fitLayout } from './layout.js';

const DRY = process.argv.includes('--dry');
// --force uploads even when nothing changed, e.g. after a layout tweak.
const FORCE = process.argv.includes('--force');
const now = new Date();

console.log(`\n▸ family-dashboard  ${now.toISOString()}${DRY ? '  (dry run)' : ''}`);

const auth = await authedClient();

console.log('· fetching calendars');
const { days, byDay, dinners } = await fetchWindow(auth, now);
console.log(`  events/day: ${days.map((d) => byDay[d.key].length).join('/')}   dinners: ${Object.keys(dinners).length}`);

console.log('· rendering');
fs.mkdirSync(OUT, { recursive: true });
const imgPath = path.join(OUT, `dashboard.${ext()}`);

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: CANVAS, deviceScaleFactor: IMAGE.scale });

// Today and tomorrow always render in full; the upcoming list gives ground
// first, then type size grows into whatever space is left.
const { today, tomorrow, upcoming } = shape({ days, byDay });

const fit = await fitLayout(
  page,
  ({ count, scale, leftScale }) =>
    buildHtml({ today, tomorrow, upcoming: upcoming.slice(0, count), dinners, now, scale, leftScale }),
  candidates(upcoming),
);

const dropped = upcoming.length - fit.count;
console.log(`  today + tomorrow at ${Math.round(fit.leftScale * 100)}%, ${fit.count} upcoming day(s)` +
  (fit.scale !== 1 ? ` at ${Math.round(fit.scale * 100)}%` : '') +
  (dropped > 0 ? `  (${dropped} more dropped so nothing is cut off)` : ''));
if (!fit.fitted) console.warn('  ! content overflows even at the smallest size');

fs.writeFileSync(path.join(OUT, 'dashboard.html'), fit.html);
await capture(page, imgPath, now);
await browser.close();
console.log(`  ${imgPath}  ${CANVAS.width * IMAGE.scale}x${CANVAS.height * IMAGE.scale} ` +
  `${IMAGE.format}  (${(fs.statSync(imgPath).size / 1024).toFixed(0)} KB)`);

if (DRY) {
  console.log(`\n✓ dry run — nothing uploaded. Open ${imgPath} to review.\n`);
  process.exit(0);
}

console.log('· checking what the Hub already shows');
const frame = await ensureAlbum(auth, ALBUM_TITLE, 'albumId');
const archive = await ensureAlbum(auth, ARCHIVE_TITLE, 'archiveId');
const stale = await listAlbumItems(auth, frame.id);

// Skip the upload when the dashboard would say exactly what it already says.
// The fingerprint of the live render is stored in each media item's description.
const fp = fingerprint({ today, tomorrow, upcoming, dinners });
const liveFp = stale.length
  ? (stale[0].description || '').match(/fp:([0-9a-f]+)/)?.[1]
  : null;

if (!FORCE && liveFp === fp) {
  console.log(`· unchanged (fp ${fp.slice(0, 8)}) — nothing uploaded\n`);
  process.exit(0);
}
console.log(`· uploading  (fp ${liveFp ? liveFp.slice(0, 8) : 'none'} -> ${fp.slice(0, 8)})`);


// Upload FRAME_COPIES copies of this render. They differ only in EXIF
// timestamp — Photos rejects byte-identical uploads as duplicates, and the Hub
// needs more than one image in the album to stay on it.
const uploaded = [];
for (let i = 0; i < FRAME_COPIES; i++) {
  stampExif(imgPath, new Date(now.getTime() - i * 1000));
  const item = await uploadPhoto(auth, imgPath, {
    albumId: frame.id,
    description: `Family dashboard fp:${fp} — ${now.toISOString()}`,
    fileName: `PXL_${now.toISOString().slice(0, 10).replace(/-/g, '')}_${
      now.toISOString().slice(11, 19).replace(/:/g, '')}_${i}.${ext()}`,
    mimeType: mimeType(),
  });
  if (item?.id) uploaded.push(item.id);
  if (i < FRAME_COPIES - 1) await new Promise((r) => setTimeout(r, 1200)); // Photos dislikes rapid creates
}
console.log(`  → "${frame.title}"  ${uploaded.length}/${FRAME_COPIES} copies`);

if (uploaded.length) {
  try {
    await addToAlbum(auth, archive.id, uploaded);
    console.log(`  → "${archive.title}"`);
  } catch (e) {
    console.warn(`  ! archive copy failed: ${e.message.split('\n')[0]}`);
  }
}

// Everything that was in the frame album before this run is a previous render,
// so it all goes — leaving only copies of the current one.
if (stale.length) {
  try {
    await removeFromAlbum(auth, frame.id, stale.map((i) => i.id));
    console.log(`  cleared ${stale.length} image(s) from the previous render`);
  } catch (e) {
    const scopeIssue = /ACCESS_TOKEN_SCOPE_INSUFFICIENT|insufficient authentication scopes/.test(e.message);
    console.warn(`  ! could not clear the frame album — it now holds ${stale.length + uploaded.length} images`);
    console.warn(scopeIssue
      ? '    missing the photoslibrary.edit.appcreateddata scope; re-run `npm run auth`'
      : `    ${e.message.split('\n')[0]}`);
  }
}

console.log('\n✓ done\n');
