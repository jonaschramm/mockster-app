// Prueft, ob alle Songs abspielbar sind: iTunes-Vorschau vorhanden, Spotify-Track in DE abspielbar.
import fs from 'node:fs';
import { api } from './spotify-api.mjs';
const songs = JSON.parse(fs.readFileSync('data/songs.json', 'utf8'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const withIt = songs.filter((s) => s.it);
const noPreview = [];
for (let i = 0; i < withIt.length; i += 150) {
  const chunk = withIt.slice(i, i + 150);
  const r = await fetch('https://itunes.apple.com/lookup?country=DE&id=' + chunk.map((s) => s.it).join(','));
  const d = await r.json();
  const ok = new Set(d.results.filter((x) => x.previewUrl).map((x) => x.trackId));
  for (const s of chunk) if (!ok.has(s.it)) noPreview.push(s.id);
  await sleep(3000);
}
console.log('iTunes: ohne Vorschau', noPreview.length, noPreview.join(', '));

const notPlayable = [];
for (const s of songs) {
  const t = await api(`/tracks/${s.sp}?market=DE`).catch((e) => ({ error: e.message }));
  if (t.error || t.is_playable === false) notPlayable.push(`${s.id} (${t.error || 'nicht abspielbar'})`);
  await sleep(120);
}
console.log('Spotify: nicht abspielbar', notPlayable.length, notPlayable.join(', '));
