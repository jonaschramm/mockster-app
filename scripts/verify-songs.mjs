// Prueft Songkandidaten gegen MusicBrainz, Spotify und iTunes und baut data/songs.json.
// Stufen (einzeln aufrufbar, Ergebnisse werden in .cache/verify/ zwischengespeichert):
//   node scripts/verify-songs.mjs mbrg      MusicBrainz-Singles/Alben, nur fuer Zweifelsfaelle aus merge
//   node scripts/verify-songs.mjs spotify   Track-ID, Albumdatum, Cover (braucht Login-Token)
//   node scripts/verify-songs.mjs itunes    Vorschau-ID fuer Spielen ohne Konto (~20 Anfragen/min)
//   node scripts/verify-songs.mjs merge     Jahre abgleichen, data/songs.json + Pruefbericht schreiben
import fs from 'node:fs';
import path from 'node:path';

const STAGE = process.argv[2];
const IN = 'data/candidates.json';
const CACHE_DIR = '.cache/verify';
const UA = 'Mockster/2.0 (music year game; github.com/jonaschramm/Mockster)';
fs.mkdirSync(CACHE_DIR, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const candidates = JSON.parse(fs.readFileSync(IN, 'utf8'));
const overrides = fs.existsSync('data/overrides.json') ? JSON.parse(fs.readFileSync('data/overrides.json', 'utf8')) : {};

import { norm } from './verify-songs-lib.mjs';
export { norm };

const key = (c) => norm(c.artist) + '|' + norm(c.title);

const BAD = /\b(live|karaoke|instrumental|acoustic|unplugged|demo|remix|re-?recorded|cover|tribute|version|mix|rehearsal|session)\b/i;

function cacheFile(stage) {
  return path.join(CACHE_DIR, stage + '.json');
}
function loadCache(stage) {
  return fs.existsSync(cacheFile(stage)) ? JSON.parse(fs.readFileSync(cacheFile(stage), 'utf8')) : {};
}
function saveCache(stage, data) {
  fs.writeFileSync(cacheFile(stage), JSON.stringify(data, null, 1));
}

function titleMatches(candTitle, foundTitle) {
  const a = norm(candTitle);
  const b = norm(foundTitle);
  if (a === b) return true;
  // "Seemann (Deine Heimat ist das Meer)" vs "Seemann"
  const a0 = norm(candTitle.replace(/\(.*?\)/g, ''));
  const b0 = norm(foundTitle.replace(/\(.*?\)/g, ''));
  return a0 && a0 === b0;
}
function artistMatches(candArtist, names) {
  const a = norm(candArtist);
  return names.some((n) => {
    const b = norm(n);
    return b === a || b.startsWith(a + ' ') || a.startsWith(b + ' ') || b.replace(/^the /, '') === a.replace(/^the /, '');
  });
}

async function stageMb() {
  const cache = loadCache('mb');
  let n = 0;
  for (const c of candidates) {
    const k = key(c);
    if (cache[k]) continue;
    const q = `recording:"${c.title.replace(/"/g, '')}" AND artist:"${c.artist.replace(/"/g, '')}"`;
    const url = 'https://musicbrainz.org/ws/2/recording?fmt=json&limit=40&query=' + encodeURIComponent(q);
    let data;
    for (let i = 0; i < 4; i++) {
      const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' } });
      if (r.status === 503 || r.status === 429) {
        await sleep(3000);
        continue;
      }
      data = await r.json();
      break;
    }
    const recs = (data?.recordings || []).filter(
      (r) =>
        titleMatches(c.title, r.title) &&
        artistMatches(c.artist, (r['artist-credit'] || []).map((a) => a.name)) &&
        !BAD.test(r.disambiguation || '') &&
        r['first-release-date'],
    );
    const years = recs.map((r) => Number(r['first-release-date'].slice(0, 4))).filter((y) => y > 1900);
    // Robust: das fruehe Jahr, das mindestens zwei Aufnahmen teilen, sonst das frueheste.
    const counts = {};
    for (const y of years) counts[y] = (counts[y] || 0) + 1;
    const sorted = Object.keys(counts).map(Number).sort((a, b) => a - b);
    const robust = sorted.find((y) => counts[y] >= 2) ?? sorted[0] ?? null;
    cache[k] = { min: sorted[0] ?? null, robust, n: recs.length, years: sorted.slice(0, 6) };
    if (++n % 10 === 0) saveCache('mb', cache);
    process.stdout.write(`mb ${n} ${c.artist} - ${c.title}: ${cache[k].min}/${cache[k].robust}\n`);
    await sleep(1100);
  }
  saveCache('mb', cache);
}

// Nur fuer Zweifelsfaelle: frueheste Single/Album-Veroeffentlichung (Release-Group) laut MusicBrainz.
async function stageMbrg() {
  const cache = loadCache('mbrg');
  const review = JSON.parse(fs.readFileSync(path.join(CACHE_DIR, 'review.json'), 'utf8')).review;
  let n = 0;
  for (const c of review) {
    const k = key(c);
    if (cache[k]) continue;
    const q = `releasegroup:"${c.title.replace(/"/g, '')}" AND artist:"${c.artist.replace(/"/g, '')}"`;
    const url = 'https://musicbrainz.org/ws/2/release-group?fmt=json&limit=25&query=' + encodeURIComponent(q);
    let data = null;
    for (let i = 0; i < 6 && !data; i++) {
      const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' } });
      if (r.status === 503 || r.status === 429) {
        await sleep(4000 * (i + 1));
        continue;
      }
      data = await r.json();
    }
    const groups = (data?.['release-groups'] || []).filter(
      (g) =>
        titleMatches(c.title, g.title) &&
        artistMatches(c.artist, (g['artist-credit'] || []).map((a) => a.name)) &&
        g['first-release-date'] &&
        !(g['secondary-types'] || []).some((t) => /live|compilation|remix|soundtrack/i.test(t)),
    );
    const years = groups.map((g) => Number(g['first-release-date'].slice(0, 4))).filter((y) => y > 1900).sort((a, b) => a - b);
    cache[k] = { min: years[0] ?? null, years: [...new Set(years)].slice(0, 5) };
    saveCache('mbrg', cache);
    process.stdout.write(`rg ${++n}/${review.length} ${c.artist} - ${c.title}: ${cache[k].min}\n`);
    await sleep(1500);
  }
}

async function stageSpotify() {
  const { api } = await import('./spotify-api.mjs');
  const cache = loadCache('spotify');
  let n = 0;
  for (const c of candidates) {
    const k = key(c);
    if (cache[k]) continue;
    const attempts = [
      `track:"${c.title}" artist:"${c.artist}"`,
      `${c.title} ${c.artist}`,
    ];
    let pick = null;
    let all = [];
    for (const q of attempts) {
      const data = await api('/search?type=track&market=DE&limit=10&q=' + encodeURIComponent(q));
      const items = (data?.tracks?.items || []).filter(Boolean);
      all = items;
      const ok = items.filter(
        (t) =>
          titleMatches(c.title, t.name) &&
          artistMatches(c.artist, t.artists.map((a) => a.name)) &&
          !(BAD.test(t.name) && !BAD.test(c.title)) &&
          !/karaoke|tribute|made famous/i.test(t.album?.name || ''),
      );
      if (ok.length) {
        const score = (t) => {
          const y = Number((t.album.release_date || '9999').slice(0, 4));
          const compilation = t.album.album_type === 'compilation' ? 1 : 0;
          return y * 10 + compilation * 5;
        };
        ok.sort((a, b) => score(a) - score(b));
        pick = ok[0];
        cache[k] = {
          id: pick.id,
          name: pick.name,
          artists: pick.artists.map((a) => a.name),
          album: pick.album.name,
          albumType: pick.album.album_type,
          date: pick.album.release_date,
          minYear: Math.min(...ok.map((t) => Number(t.album.release_date.slice(0, 4)))),
          img: (pick.album.images || []).find((i) => i.width === 300)?.url || pick.album.images?.[0]?.url || null,
          ms: pick.duration_ms,
          explicit: pick.explicit,
        };
        break;
      }
    }
    if (!pick) cache[k] = { id: null, seen: all.slice(0, 3).map((t) => `${t.artists[0]?.name} - ${t.name}`) };
    if (++n % 10 === 0) saveCache('spotify', cache);
    process.stdout.write(`sp ${n} ${c.artist} - ${c.title}: ${cache[k].id ? cache[k].date : 'KEIN TREFFER'}\n`);
    await sleep(250);
  }
  saveCache('spotify', cache);
}

async function stageItunes() {
  const cache = loadCache('itunes');
  let n = 0;
  for (const c of candidates) {
    const k = key(c);
    if (cache[k]) continue;
    const url =
      'https://itunes.apple.com/search?entity=song&country=DE&limit=15&term=' + encodeURIComponent(`${c.artist} ${c.title}`);
    let data = null;
    for (let i = 0; i < 5; i++) {
      const r = await fetch(url, { headers: { 'User-Agent': UA } });
      if (r.status === 403 || r.status === 429) {
        await sleep(20000);
        continue;
      }
      data = await r.json().catch(() => null);
      break;
    }
    const ok = (data?.results || []).filter(
      (t) =>
        t.previewUrl &&
        titleMatches(c.title, t.trackName) &&
        artistMatches(c.artist, [t.artistName]) &&
        !(BAD.test(t.trackName) && !BAD.test(c.title)) &&
        !/karaoke|tribute|made famous/i.test(t.collectionName || ''),
    );
    ok.sort((a, b) => (a.releaseDate || '').localeCompare(b.releaseDate || ''));
    cache[k] = ok[0]
      ? { id: ok[0].trackId, date: ok[0].releaseDate?.slice(0, 10), minYear: Number(ok[0].releaseDate?.slice(0, 4)) }
      : { id: null };
    if (++n % 10 === 0) saveCache('itunes', cache);
    process.stdout.write(`it ${n} ${c.artist} - ${c.title}: ${cache[k].id ? cache[k].date : 'KEIN TREFFER'}\n`);
    await sleep(3200);
  }
  saveCache('itunes', cache);
}

function slug(c) {
  return (norm(c.artist).split(' ').slice(0, 3).join('-') + '--' + norm(c.title).split(' ').slice(0, 5).join('-')).slice(0, 60);
}

function stageMerge() {
  const mbrg = loadCache('mbrg');
  const sp = loadCache('spotify');
  const it = loadCache('itunes');
  const songs = [];
  const review = [];
  const dropped = [];
  for (const c of candidates) {
    const k = key(c);
    const o = overrides[k] || {};
    if (o.drop) {
      dropped.push({ ...c, why: o.why || 'override' });
      continue;
    }
    const s = { ...sp[k], ...(o.spotify || {}) };
    if (!s.id) {
      dropped.push({ ...c, why: 'kein Spotify-Treffer', seen: sp[k]?.seen });
      continue;
    }
    const rg = mbrg[k] || {};
    const yC = c.year;
    const yS = s.minYear ?? null;
    const yI = it[k]?.minYear || null;
    const yR = rg.min ?? null;
    // Katalogdaten (Label-Metadaten) sind in beide Richtungen fehleranfaellig, auch wenn sie
    // uebereinstimmen. Darum nie automatisch korrigieren: bestaetigt, wenn ein Katalog das
    // Jahr nennt und keiner frueher liegt; sonst Pruefliste (Entscheid in data/overrides.json).
    let year = yC;
    let status = 'ok';
    if (o.year) {
      year = o.year;
      status = 'override';
    } else if (o.confirm) {
      status = 'override';
    } else {
      const named = yS === yC || yI === yC || yR === yC;
      const earlier = [yS, yI, yR].some((y) => y && y < yC);
      if (!named || earlier) status = 'pruefen';
    }
    const entry = {
      id: slug(c),
      title: c.title,
      artist: c.artist,
      year,
      lang: c.lang,
      sp: s.id,
      it: o.it !== undefined ? o.it : it[k]?.id || null,
      img: s.img || null,
    };
    if (status === 'pruefen') review.push({ ...entry, cand: yC, spotify: s.date, spMin: yS, itunes: yI, mbrg: rg.years, album: s.album });
    else songs.push({ ...entry, ...(status === 'korrigiert' ? { fixedFrom: yC } : {}) });
  }
  const ids = new Set();
  for (const s of songs) {
    while (ids.has(s.id)) s.id += '-2';
    ids.add(s.id);
  }
  songs.sort((a, b) => a.year - b.year || a.artist.localeCompare(b.artist));
  fs.writeFileSync('data/songs.json', JSON.stringify(songs.map(({ fixedFrom, ...x }) => x), null, 1));
  fs.writeFileSync(path.join(CACHE_DIR, 'review.json'), JSON.stringify({ review, dropped, fixed: songs.filter((s) => s.fixedFrom) }, null, 1));
  console.log(`songs.json: ${songs.length} Songs | pruefen: ${review.length} | verworfen: ${dropped.length} | korrigiert: ${songs.filter((s) => s.fixedFrom).length}`);
}

const stages = { mb: stageMb, mbrg: stageMbrg, spotify: stageSpotify, itunes: stageItunes, merge: stageMerge };
if (!stages[STAGE]) {
  console.error('Stufe angeben: mb | spotify | itunes | merge');
  process.exit(1);
}
await stages[STAGE]();
