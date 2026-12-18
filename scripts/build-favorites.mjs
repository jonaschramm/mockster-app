// Lieblingssongs aus Spotify als Spielsongs vorbereiten. Alles Zwischenergebnis bleibt in .cache/.
//   node scripts/build-favorites.mjs collect  -> .cache/fav-candidates.json
//   node scripts/build-favorites.mjs mb       -> .cache/fav-mb.json (MusicBrainz, 1 Anfrage pro Sekunde)
//   node scripts/build-favorites.mjs itunes   -> .cache/fav-it.json (nur manuell zugeordnete Titel)
//   node scripts/build-favorites.mjs decide   -> .cache/fav-decided.json + .cache/fav-check.json
import fs from 'node:fs';
import { api } from './spotify-api.mjs';

const read = (f, d) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : d);
const write = (f, d) => fs.writeFileSync(f, JSON.stringify(d, null, 1));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Titel fuer die Karte: Zusaetze wie Remaster, Radio Edit, feat. entfernen.
export function cleanTitle(t) {
  return t
    .replace(/\s*[-–]\s*(\d{4}\s+)?(digital(ly)?\s+)?remaster(ed)?(\s+\d{4})?(\s+version)?.*$/i, '')
    .replace(/\s*\((\d{4}\s+)?(digital(ly)?\s+)?remaster(ed)?(\s+\d{4})?(\s+version)?\)/i, '')
    .replace(/\s*[-–]\s*(radio edit|single version|single edit|edit|mono|stereo|original mix|from .*|bonus track)$/i, '')
    .replace(/\s*\((radio edit|single version|single edit|original mix|bonus track)\)/i, '')
    .replace(/\s*[([](feat\.?|ft\.?|featuring|with)\s[^)\]]*[)\]]/gi, '')
    .replace(/\s*[-–]\s*(feat\.?|ft\.?)\s.*$/i, '')
    .trim();
}
// Versionen, deren Jahr nicht eindeutig ist, lassen wir weg.
export const odd = (t) => /\b(live|remix|rmx|rework|bootleg|sped up|slowed|nightcore|acoustic|akustik|instrumental|karaoke|demo|unplugged|session|cover|mashup|flip|vip)\b/i.test(t);
export const norm = (s) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\$/g, 's')
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

async function collect() {
  const f = read('.cache/favorites.json');
  const seen = new Map();
  const add = (t, src) => {
    if (!t.sp || seen.has(t.sp)) return;
    seen.set(t.sp, { ...t, src });
  };
  f.liked.forEach((t) => add(t, 'liked'));
  Object.values(f.top).flat().forEach((t) => add(t, 'top'));

  // Kuenstler, die oft vorkommen: deren bekannteste Titel ueber die Suche (Top-Tracks ist fuer die App gesperrt).
  const count = {};
  for (const t of f.liked) count[t.artistIds[0]] = (count[t.artistIds[0]] || 0) + 1;
  const names = Object.fromEntries(f.liked.map((t) => [t.artistIds[0], t.artists[0]]));
  const often = Object.entries(count).filter(([, n]) => n >= 4).map(([id]) => id);
  for (const id of often) {
    const name = names[id];
    const d = await api(`/search?type=track&limit=10&market=DE&q=${encodeURIComponent(`artist:"${name}"`)}`);
    let added = 0;
    for (const t of d.tracks.items) {
      if (added >= 6) break;
      if (t.artists[0]?.id !== id || seen.has(t.id) || odd(t.name)) continue;
      const key = norm(cleanTitle(t.name));
      if ([...seen.values()].some((x) => x.artistIds[0] === id && norm(cleanTitle(x.title)) === key)) continue;
      add(
        {
          sp: t.id,
          title: t.name,
          artists: t.artists.map((a) => a.name),
          artistIds: t.artists.map((a) => a.id),
          album: t.album?.name,
          albumType: t.album?.album_type,
          release: t.album?.release_date,
          img: t.album?.images?.find((i) => i.width === 300)?.url || t.album?.images?.[0]?.url,
        },
        'artist',
      );
      added++;
    }
  }
  // ISRC-Abfrage mit mehreren IDs ist fuer die App gesperrt (403); MusicBrainz sucht ueber Titel und Kuenstler.
  const all = [...seen.values()];
  write('.cache/fav-candidates.json', all);
  console.log('Kandidaten', all.length, 'davon Kuenstler-Titel', all.filter((t) => t.src === 'artist').length, 'haeufige Kuenstler', often.length);
}

// MusicBrainz: fruehestes Veroeffentlichungsjahr aller passenden Aufnahmen.
async function mb() {
  const cands = read('.cache/fav-candidates.json');
  const cache = read('.cache/fav-mb.json', {});
  const todo = cands.filter((t) => !odd(t.title) && !(t.sp in cache));
  console.log('MusicBrainz offen', todo.length);
  let n = 0;
  for (const t of todo) {
    const title = cleanTitle(t.title);
    const artist = t.artists[0];
    const q = `recording:"${title.replace(/"/g, '')}" AND artist:"${artist.replace(/"/g, '')}"`;
    let years;
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        const r = await fetch(`https://musicbrainz.org/ws/2/recording?fmt=json&limit=40&query=${encodeURIComponent(q)}`, {
          headers: { 'User-Agent': 'MocksterSongCheck/1.0 ( https://github.com/jonaschramm/mockster-app )', Accept: 'application/json' },
        });
        if (r.status === 503 || r.status === 429) {
          await sleep(3000);
          continue;
        }
        if (!r.ok) throw new Error(String(r.status));
        const d = await r.json();
        const want = norm(title);
        const wantA = norm(artist);
        years = (d.recordings || [])
          .filter((x) => x.score >= 85 && norm(x.title) === want)
          .filter((x) => (x['artist-credit'] || []).some((c) => norm(c.name || c.artist?.name || '') === wantA))
          .filter((x) => !odd(`${x.title} ${x.disambiguation || ''}`))
          .map((x) => Number((x['first-release-date'] || '').slice(0, 4)))
          .filter((y) => y > 1900);
        break;
      } catch {
        await sleep(3000);
      }
    }
    if (!years) { write('.cache/fav-mb.json', cache); throw new Error('MusicBrainz nicht erreichbar, erneut mit mb fortsetzen'); }
    cache[t.sp] = years.length ? Math.min(...years) : null;
    if (++n % 25 === 0) {
      write('.cache/fav-mb.json', cache);
      console.log(n, '/', todo.length);
    }
    await sleep(1100);
  }
  write('.cache/fav-mb.json', cache);
  console.log('fertig', Object.keys(cache).length);
}

// Nur exakte Treffer mit Vorschau. Die Katalogjahre sind Gegenproben.
async function itunes() {
  const manual = read('.cache/fav-overrides.json', {});
  const cache = read('.cache/fav-it.json', {});
  for (const t of read('.cache/fav-candidates.json')) {
    if (!manual[t.sp] || t.sp in cache) continue;
    const title = cleanTitle(t.title);
    const term = encodeURIComponent(t.artists[0] + ' ' + title);
    const r = await fetch('https://itunes.apple.com/search?entity=song&country=DE&limit=10&term=' + term);
    if (!r.ok) throw new Error('iTunes: HTTP ' + r.status);
    const hit = (await r.json()).results.find(x => x.previewUrl &&
      norm(cleanTitle(x.trackName)) === norm(title) && norm(x.artistName) === norm(t.artists[0]));
    cache[t.sp] = hit ? { it: hit.trackId, year: Number(hit.releaseDate.slice(0, 4)) } : null;
    write('.cache/fav-it.json', cache);
    await sleep(3100);
  }
}

function decide() {
  const base = read('data/songs.json');
  const manual = read('.cache/fav-overrides.json', {});
  const apple = read('.cache/fav-it.json', {});
  const brainz = read('.cache/fav-mb.json', {});
  const key = (artist, title) => norm(artist) + '|' + norm(cleanTitle(title));
  const seen = new Set(base.flatMap(s => [s.sp, key(s.artist, s.title), s.it]));
  const songs = [];
  const review = [];
  for (const t of read('.cache/fav-candidates.json')) {
    const { sp } = t;
    const title = cleanTitle(t.title);
    const artist = t.artists[0];
    const id = key(artist, title);
    const { it, year: itYear } = apple[sp] || {};
    if (seen.has(sp) || seen.has(id) || (it && seen.has(it))) continue;
    const { year, lang } = manual[sp] || {};
    const mbYear = brainz[sp];
    if (!it || !Number.isInteger(year) || year < 1950 || year > new Date().getFullYear() ||
        !['de', 'intl'].includes(lang) || odd(t.title) || itYear !== year || (mbYear && mbYear !== year)) {
      review.push({ sp, artist, title: t.title, release: t.release, mbYear, itYear, year });
      continue;
    }
    songs.push({ id: 'sp-' + sp, title, artist, year, lang, sp, it, img: t.img });
    seen.add(id);
    seen.add(it);
  }
  write('.cache/fav-decided.json', songs);
  write('.cache/fav-check.json', review);
  console.log('Zusätzlich spielbar', songs.length, 'offen', review.length);
}

const step = process.argv[2];
if (step === 'collect') await collect();
else if (step === 'mb') await mb();
else if (step === 'itunes') await itunes();
else if (step === 'decide') decide();
else if (step) console.error('Unbekannter Schritt', step);
