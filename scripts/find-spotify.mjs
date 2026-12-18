// Spotify-Suche anzeigen, um Versionen von Hand zu waehlen: node scripts/find-spotify.mjs "<Suche>" ...
import { api } from './spotify-api.mjs';
for (const q of process.argv.slice(2)) {
  const d = await api('/search?type=track&market=DE&limit=10&q=' + encodeURIComponent(q));
  console.log('## ' + q);
  for (const t of d.tracks.items) console.log(`  ${t.album.release_date} | ${t.artists.map((a) => a.name).join(', ')} - ${t.name} | ${t.album.name} (${t.album.album_type})`);
}
