// Manuelle Auswahl einer Spotify-Version, wenn der automatische Filter zu streng ist.
// Schreibt nach data/overrides.json. Aufruf: node scripts/pick-spotify.mjs "<Kandidat Interpret>" "<Kandidat Titel>" "<Suchtext>" "<exakter Spotify-Titel>"
import fs from 'node:fs';
import { api } from './spotify-api.mjs';
import { norm } from './verify-songs-lib.mjs';

const [artist, title, query, exact] = process.argv.slice(2);
const d = await api('/search?type=track&market=DE&limit=10&q=' + encodeURIComponent(query));
const items = d.tracks.items.filter((t) => t.name === exact);
if (!items.length) {
  console.error('Nicht gefunden. Treffer:', d.tracks.items.map((t) => `${t.artists[0].name} - ${t.name} (${t.album.release_date})`));
  process.exit(1);
}
items.sort((a, b) => a.album.release_date.localeCompare(b.album.release_date));
const t = items[0];
const file = 'data/overrides.json';
const o = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
const k = norm(artist) + '|' + norm(title);
o[k] = {
  ...(o[k] || {}),
  spotify: {
    id: t.id,
    name: t.name,
    album: t.album.name,
    date: t.album.release_date,
    minYear: Number(t.album.release_date.slice(0, 4)),
    img: (t.album.images || []).find((i) => i.width === 300)?.url || t.album.images?.[0]?.url || null,
  },
};
fs.writeFileSync(file, JSON.stringify(o, null, 1));
console.log('ok', k, '->', t.artists[0].name, '-', t.name, t.album.release_date);
