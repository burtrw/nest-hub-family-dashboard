// Spike: prove that an app-created album is (a) writable and (b) selectable
// as a Nest Hub Photo Frame source in the Google Home app.
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { authedClient, ensureAlbum, uploadPhoto, listAlbumItems, OUT } from './google.js';

const ALBUM_TITLE = 'Family Dashboard';
const STAMP = new Date().toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' });

const html = `<!doctype html><meta charset="utf-8">
<style>
  html,body{margin:0;height:100%}
  body{width:1280px;height:800px;background:#101418;color:#f4f6f8;
       font:400 28px/1.4 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;
       display:flex;flex-direction:column;align-items:center;justify-content:center;gap:24px}
  .big{font-size:92px;font-weight:600;letter-spacing:-2px}
  .sub{color:#8b98a5}
  .badge{margin-top:16px;padding:14px 28px;border:2px solid #3b82f6;border-radius:999px;color:#93c5fd;font-size:24px}
</style>
<div class="big">Photo Frame Spike</div>
<div class="sub">If you can read this on the Nest Hub, the pipeline works.</div>
<div class="badge">${STAMP}</div>`;

const file = path.join(OUT, 'spike.png');
fs.mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
await page.setContent(html, { waitUntil: 'load' });
await page.screenshot({ path: file });
await browser.close();
console.log('✓ rendered', file);

const client = await authedClient();
const album = await ensureAlbum(client, ALBUM_TITLE);
console.log('✓ album:', album.title, `(id ${album.id.slice(0, 12)}…)`);

const item = await uploadPhoto(client, file, {
  albumId: album.id,
  description: `Family dashboard spike — ${STAMP}`,
  fileName: `dashboard-${Date.now()}.png`,
});
console.log('✓ uploaded media item:', item?.id?.slice(0, 12) + '…');

const items = await listAlbumItems(client, album.id);
console.log(`✓ album now holds ${items.length} item(s)`);
console.log('\nNext: Google Home app → Nest Hub Max → Settings → Photo Frame → Google Photos');
console.log(`      Look for an album called "${ALBUM_TITLE}". Report back whether it appears.`);
