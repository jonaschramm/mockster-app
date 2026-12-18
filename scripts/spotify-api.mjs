// Kleiner Spotify-Client fuer Node-Skripte: liest .secrets/spotify.json,
// erneuert den Token bei Bedarf und behandelt 429 (Retry-After).
import fs from 'node:fs';
import path from 'node:path';
import { CLIENT_ID } from './spotify-config.mjs';

const FILE = path.resolve('.secrets/spotify.json');

function load() {
  if (!fs.existsSync(FILE)) throw new Error('Kein Token. Erst: node scripts/spotify-auth.mjs');
  return JSON.parse(fs.readFileSync(FILE, 'utf8'));
}

async function refresh(tok) {
  const body = new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: tok.refresh_token,
    client_id: CLIENT_ID,
  });
  const r = await fetch('https://accounts.spotify.com/api/token', { method: 'POST', body });
  const t = await r.json();
  if (!r.ok) throw new Error('Refresh fehlgeschlagen: ' + JSON.stringify(t));
  const merged = { ...tok, ...t, expires_at: Date.now() + t.expires_in * 1000 };
  fs.writeFileSync(FILE, JSON.stringify(merged, null, 2), { mode: 0o600 });
  return merged;
}

let cached;
export async function token() {
  cached ??= load();
  if (Date.now() > cached.expires_at - 60_000) cached = await refresh(cached);
  return cached.access_token;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function api(pathAndQuery, opts = {}) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const r = await fetch('https://api.spotify.com/v1' + pathAndQuery, {
      ...opts,
      headers: { Authorization: 'Bearer ' + (await token()), ...(opts.headers || {}) },
    });
    if (r.status === 429) {
      const wait = Number(r.headers.get('retry-after') || 2) * 1000;
      if (wait > 60_000) throw new Error(`Spotify 429: erst in ${Math.ceil(wait / 60_000)} Minuten erneut versuchen`);
      await sleep(wait);
      continue;
    }
    if (r.status === 204) return null;
    const text = await r.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = { raw: text }; // Player-Endpunkte antworten teils mit reinem Text
    }
    if (!r.ok) throw new Error(`${r.status} ${pathAndQuery}: ${text.slice(0, 200)}`);
    return data;
  }
  throw new Error('Zu viele 429 fuer ' + pathAndQuery);
}
