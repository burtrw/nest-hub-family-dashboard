import http from 'node:http';
import { URL } from 'node:url';
import { exec } from 'node:child_process';
import { loadClient, saveToken, SCOPES, REDIRECT } from './google.js';

const client = loadClient();
const authUrl = client.generateAuthUrl({
  access_type: 'offline',
  prompt: 'consent',            // force a refresh_token every time
  scope: SCOPES,
});

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, REDIRECT);
  if (url.pathname !== '/callback') { res.writeHead(404).end(); return; }

  const err = url.searchParams.get('error');
  const code = url.searchParams.get('code');

  if (err || !code) {
    res.writeHead(400, { 'Content-Type': 'text/html' })
       .end(`<h1>Auth failed</h1><p>${err || 'no code returned'}</p>`);
    console.error('\n✗ Authorization failed:', err || 'no code returned');
    server.close();
    process.exit(1);
  }

  try {
    const { tokens } = await client.getToken(code);
    saveToken(tokens);
    res.writeHead(200, { 'Content-Type': 'text/html' })
       .end('<h1>Connected.</h1><p>You can close this tab and return to the terminal.</p>');
    console.log('\n✓ Token saved to secrets/token.json');
    console.log('  refresh_token present:', Boolean(tokens.refresh_token));
    if (!tokens.refresh_token) {
      console.log('  ! No refresh token. Revoke access at https://myaccount.google.com/permissions and re-run.');
    }
  } catch (e) {
    res.writeHead(500, { 'Content-Type': 'text/html' }).end('<h1>Token exchange failed</h1>');
    console.error('\n✗ Token exchange failed:', e.message);
    server.close();
    process.exit(1);
  }
  server.close();
  process.exit(0);
});

server.listen(4477, () => {
  console.log('\nOpen this URL in your browser and grant access:\n');
  console.log(authUrl + '\n');
  console.log('Waiting on http://localhost:4477/callback ...');
  exec(`open "${authUrl.replace(/"/g, '%22')}"`);
});
