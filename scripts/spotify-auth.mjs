// Einmaliger Spotify-Login (PKCE) fuer die Pruefskripte.
// Startet einen Server auf 127.0.0.1:8888, gibt die Login-URL aus und
// speichert Access- und Refresh-Token in .secrets/spotify.json (gitignored).
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { CLIENT_ID } from './spotify-config.mjs';

const PORT = 8888;
const REDIRECT_URI = `http://127.0.0.1:${PORT}/`;
const SCOPES = 'user-read-private user-read-playback-state user-modify-playback-state streaming user-library-read user-top-read playlist-read-private';
const OUT = path.resolve('.secrets/spotify.json');

const b64url = (buf) => buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const verifier = b64url(crypto.randomBytes(48));
const challenge = b64url(crypto.createHash('sha256').update(verifier).digest());
const state = b64url(crypto.randomBytes(12));

const url = new URL('https://accounts.spotify.com/authorize');
url.search = new URLSearchParams({
  client_id: CLIENT_ID,
  response_type: 'code',
  redirect_uri: REDIRECT_URI,
  code_challenge_method: 'S256',
  code_challenge: challenge,
  scope: SCOPES,
  state,
});

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, REDIRECT_URI);
  if (u.pathname !== '/' || !u.searchParams.has('code') && !u.searchParams.has('error')) {
    res.writeHead(404).end();
    return;
  }
  if (u.searchParams.get('state') !== state || u.searchParams.has('error')) {
    res.writeHead(400).end('Login fehlgeschlagen: ' + (u.searchParams.get('error') || 'state'));
    console.error('Login fehlgeschlagen');
    process.exit(1);
  }
  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    code: u.searchParams.get('code'),
    redirect_uri: REDIRECT_URI,
    client_id: CLIENT_ID,
    code_verifier: verifier,
  });
  const r = await fetch('https://accounts.spotify.com/api/token', { method: 'POST', body });
  const tok = await r.json();
  if (!r.ok) {
    res.writeHead(500).end('Token-Tausch fehlgeschlagen');
    console.error(tok);
    process.exit(1);
  }
  tok.expires_at = Date.now() + tok.expires_in * 1000;
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(tok, null, 2), { mode: 0o600 });
  res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' }).end('Mockster: Login gespeichert. Tab kann zu.');
  console.log('Token gespeichert in', OUT);
  server.close();
});

server.listen(PORT, '127.0.0.1', () => {
  console.log('AUTH_URL ' + url.toString());
});
