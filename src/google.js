import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { google } from 'googleapis';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const SECRETS = path.join(ROOT, 'secrets');
export const OUT = path.join(ROOT, 'out');
const CLIENT_FILE = path.join(SECRETS, 'oauth-client.json');
const TOKEN_FILE = path.join(SECRETS, 'token.json');
const STATE_FILE = path.join(SECRETS, 'state.json');

export const SCOPES = [
  'https://www.googleapis.com/auth/photoslibrary.appendonly',
  'https://www.googleapis.com/auth/photoslibrary.readonly.appcreateddata',
  // Required to remove items from an album. appendonly does NOT cover it, and
  // without this the frame album grows forever instead of holding one image.
  'https://www.googleapis.com/auth/photoslibrary.edit.appcreateddata',
  'https://www.googleapis.com/auth/calendar.readonly',
  'https://www.googleapis.com/auth/tasks.readonly',
];

export const REDIRECT = 'http://localhost:4477/callback';

export function loadClient() {
  if (!fs.existsSync(CLIENT_FILE)) {
    throw new Error(`Missing ${CLIENT_FILE}. Download your OAuth client JSON from Google Cloud Console and save it there.`);
  }
  const raw = JSON.parse(fs.readFileSync(CLIENT_FILE, 'utf8'));
  const cfg = raw.installed || raw.web;
  if (!cfg) throw new Error('oauth-client.json does not look like a Desktop/Web OAuth client file.');
  return new google.auth.OAuth2(cfg.client_id, cfg.client_secret, REDIRECT);
}

export function saveToken(tokens) {
  fs.mkdirSync(SECRETS, { recursive: true });
  fs.writeFileSync(TOKEN_FILE, JSON.stringify(tokens, null, 2));
  fs.chmodSync(TOKEN_FILE, 0o600);
}

export async function authedClient() {
  const client = loadClient();
  if (!fs.existsSync(TOKEN_FILE)) throw new Error('No token yet. Run: npm run auth');
  client.setCredentials(JSON.parse(fs.readFileSync(TOKEN_FILE, 'utf8')));
  client.on('tokens', (t) => {
    const cur = JSON.parse(fs.readFileSync(TOKEN_FILE, 'utf8'));
    saveToken({ ...cur, ...t });
  });
  await client.getAccessToken();
  return client;
}

// --- tiny local state (album id cache) ---
export function readState() {
  return fs.existsSync(STATE_FILE) ? JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')) : {};
}
export function writeState(patch) {
  const next = { ...readState(), ...patch };
  fs.mkdirSync(SECRETS, { recursive: true });
  fs.writeFileSync(STATE_FILE, JSON.stringify(next, null, 2));
  return next;
}

// --- Google Photos REST helpers (no official node client) ---
async function token(client) {
  const { token } = await client.getAccessToken();
  return token;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Photos returns 409 ABORTED when creates land too close together, and the
// usual 429/5xx transients. Retry with exponential backoff + jitter; a cron
// run that dies on a transient is a dashboard frozen until the next one.
const RETRYABLE = new Set([409, 429, 500, 502, 503, 504]);
const MAX_ATTEMPTS = 5;

async function photosFetch(client, url, init = {}) {
  let lastErr;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const res = await fetch(url, {
      ...init,
      headers: { Authorization: `Bearer ${await token(client)}`, ...(init.headers || {}) },
    });
    const body = await res.text();
    if (res.ok) return body ? JSON.parse(body) : {};

    lastErr = new Error(`${init.method || 'GET'} ${url} -> ${res.status}\n${body}`);
    if (!RETRYABLE.has(res.status) || attempt === MAX_ATTEMPTS) throw lastErr;

    const wait = Math.round(2 ** (attempt - 1) * 1000 * (1 + Math.random() * 0.3));
    console.warn(`  · ${res.status} from Photos, retry ${attempt}/${MAX_ATTEMPTS - 1} in ${wait}ms`);
    await sleep(wait);
  }
  throw lastErr;
}

export async function listAppAlbums(client) {
  const albums = [];
  let pageToken;
  do {
    const qs = new URLSearchParams({ pageSize: '50', ...(pageToken ? { pageToken } : {}) });
    const page = await photosFetch(client, `https://photoslibrary.googleapis.com/v1/albums?${qs}`);
    albums.push(...(page.albums || []));
    pageToken = page.nextPageToken;
  } while (pageToken);
  return albums;
}

// Resolution order: local cache -> lookup by title -> create.
// The title lookup is what makes this safe on stateless CI runners; without it
// every run would mint a brand new album.
export async function ensureAlbum(client, title, slot = 'albumId') {
  const state = readState();
  if (state[slot]) {
    try {
      return await photosFetch(client, `https://photoslibrary.googleapis.com/v1/albums/${state[slot]}`);
    } catch {
      // deleted on the Photos side, or cache is from another account
    }
  }

  const existing = (await listAppAlbums(client)).find((a) => a.title === title);
  if (existing) {
    writeState({ [slot]: existing.id });
    return existing;
  }

  const album = await photosFetch(client, 'https://photoslibrary.googleapis.com/v1/albums', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ album: { title } }),
  });
  writeState({ [slot]: album.id });
  return album;
}

export async function addToAlbum(client, albumId, mediaItemIds) {
  return photosFetch(client, `https://photoslibrary.googleapis.com/v1/albums/${albumId}:batchAddMediaItems`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mediaItemIds }),
  });
}

export async function removeFromAlbum(client, albumId, mediaItemIds) {
  return photosFetch(client, `https://photoslibrary.googleapis.com/v1/albums/${albumId}:batchRemoveMediaItems`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mediaItemIds }),
  });
}

export async function uploadPhoto(client, filePath, { albumId, description, fileName, mimeType = 'image/png' }) {
  const bytes = fs.readFileSync(filePath);
  const res = await fetch('https://photoslibrary.googleapis.com/v1/uploads', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${await token(client)}`,
      'Content-Type': 'application/octet-stream',
      'X-Goog-Upload-Content-Type': mimeType,
      'X-Goog-Upload-Protocol': 'raw',
    },
    body: bytes,
  });
  const uploadToken = await res.text();
  if (!res.ok) throw new Error(`upload failed ${res.status}: ${uploadToken}`);

  const created = await photosFetch(client, 'https://photoslibrary.googleapis.com/v1/mediaItems:batchCreate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      albumId,
      newMediaItems: [{
        description,
        simpleMediaItem: { fileName: fileName || path.basename(filePath), uploadToken },
      }],
    }),
  });
  const result = created.newMediaItemResults?.[0];
  if (result?.status?.message && result.status.message !== 'Success' && result.status.message !== 'OK') {
    throw new Error(`batchCreate: ${JSON.stringify(result.status)}`);
  }
  return result?.mediaItem;
}

export async function listAlbumItems(client, albumId, pageSize = 100) {
  const items = [];
  let pageToken;
  do {
    const page = await photosFetch(client, 'https://photoslibrary.googleapis.com/v1/mediaItems:search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ albumId, pageSize, pageToken }),
    });
    items.push(...(page.mediaItems || []));
    pageToken = page.nextPageToken;
  } while (pageToken);
  return items;
}
