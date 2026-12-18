// Ergaenzungen (Lieblingssongs und Titel haeufiger Kuenstler) zu data/mix.json zusammenfuehren.
// Ein Jahr wird nur uebernommen, wenn zwei Quellen uebereinstimmen (Spotify-Datum und Gemini-Blindpruefung)
// oder bei neuen Songs (ab 2018, kein Sampler), wenn keine Quelle widerspricht.
import fs from 'node:fs';
import { cleanTitle, odd, norm } from './build-favorites.mjs';

const read = (f, d) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : d);
const base = read('data/songs.json');
const cands = Object.fromEntries(read('.cache/fav-candidates.json').map((t) => [t.sp, t]));
const gem = read('.cache/fav-gemini.json', {});
const apple = read('.cache/fav-it.json', {});
// Keine Emojis in Titeln
const plain = (x) => x.replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, '').replace(/\s+/g, ' ').trim();
const key = (a, t) => norm(a) + '|' + norm(cleanTitle(t));
const seen = new Set(base.flatMap((s) => [s.sp, key(s.artist, s.title)]));
const out = [];
const add = (s) => {
  const k = key(s.artist, s.title);
  if (seen.has(s.sp) || seen.has(k)) return;
  seen.add(s.sp);
  seen.add(k);
  out.push(s);
};
for (const s of read('.cache/fav-decided.json', [])) add({ ...s, title: plain(s.title) });
const stats = { gleich: 0, neu: 0, widerspruch: 0, unklar: 0 };
for (const c of read('.cache/fav-check.json', [])) {
  const t = cands[c.sp];
  // Sonderfassungen (Mix, Version, Edit, Jahreszahl im Titel) haben oft ein anderes Jahr als das Original: weglassen.
  if (!t || odd(t.title) || /\s[-–]\s.*\b(mix|version|edit|remaster)|['’]\d\d\b|\(.*\b(mix|version|edit)\b.*\)/i.test(cleanTitle(t.title))) continue;
  const S = Number(String(t.release).slice(0, 4));
  const G = gem[c.sp] || {};
  const M = c.mbYear || null;
  const I = apple[c.sp]?.year || null;
  let year = null;
  if (G.year === S && (!M || M === S)) {
    year = S;
    stats.gleich++;
  } else if (G.year == null && S >= 2018 && t.albumType !== 'compilation' && (!M || M === S) && (!I || I === S)) {
    year = S;
    stats.neu++;
  } else {
    stats[G.year == null ? 'unklar' : 'widerspruch']++;
    continue;
  }
  if (!G.lang) continue;
  const it = apple[c.sp]?.it && apple[c.sp]?.year === year ? apple[c.sp].it : undefined;
  add({ id: 'sp-' + c.sp, title: plain(cleanTitle(t.title)), artist: t.artists[0], year, lang: G.lang, sp: c.sp, ...(it ? { it } : {}), img: t.img });
}
out.sort((a, b) => a.year - b.year || a.artist.localeCompare(b.artist));
fs.writeFileSync('data/mix.json', JSON.stringify(out, null, 1) + '\n');
console.log('data/mix.json', out.length, 'Songs', stats, 'mit Vorschau', out.filter((s) => s.it).length);
