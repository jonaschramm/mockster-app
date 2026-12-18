// Liest Lieblingssongs aus Spotify: gespeicherte Songs, meistgehoerte Titel und Kuenstler.
// Ergebnis nur lokal in .cache/favorites.json (nicht im Repo).
import fs from 'node:fs';
import { api } from './spotify-api.mjs';

async function all(path, max = 5000) {
  const out = [];
  let url = path;
  while (url && out.length < max) {
    const d = await api(url.replace('https://api.spotify.com/v1', ''));
    out.push(...d.items);
    url = d.next;
  }
  return out;
}

const track = (t, extra = {}) => ({
  sp: t.id,
  title: t.name,
  artists: t.artists.map((a) => a.name),
  artistIds: t.artists.map((a) => a.id),
  album: t.album?.name,
  albumType: t.album?.album_type,
  release: t.album?.release_date,
  pop: t.popularity,
  img: t.album?.images?.find((i) => i.width === 300)?.url || t.album?.images?.[0]?.url,
  ...extra,
});

const liked = (await all('/me/tracks?limit=50&market=DE')).filter((x) => x.track?.id).map((x) => track(x.track, { added: x.added_at }));
const top = {};
for (const range of ['short_term', 'medium_term', 'long_term']) {
  top[range] = (await all(`/me/top/tracks?limit=50&time_range=${range}`, 50)).map((t) => track(t));
}
const topArtists = {};
for (const range of ['short_term', 'medium_term', 'long_term']) {
  topArtists[range] = (await all(`/me/top/artists?limit=50&time_range=${range}`, 50)).map((a) => ({ id: a.id, name: a.name, genres: a.genres }));
}
const playlists = (await all('/me/playlists?limit=50', 500)).map((p) => ({ id: p.id, name: p.name, tracks: p.tracks?.total, own: p.owner?.id }));
fs.mkdirSync('.cache', { recursive: true });
fs.writeFileSync('.cache/favorites.json', JSON.stringify({ liked, top, topArtists, playlists }, null, 1));
console.log('gespeichert:', liked.length, 'gespeichert,', Object.values(top).map((x) => x.length).join('/'), 'Top-Titel,', playlists.length, 'Playlists');
