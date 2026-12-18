// Bestaetigt alle Songs der aktuellen Pruefliste mit ihrem Kandidatenjahr (nach manueller Sichtung!).
// Aufruf: node scripts/confirm-review.mjs "<Begruendung>"
import fs from 'node:fs';
import { norm } from './verify-songs-lib.mjs';
const why = process.argv[2] || 'manuell geprueft';
const r = JSON.parse(fs.readFileSync('.cache/verify/review.json', 'utf8')).review;
const file = 'data/overrides.json';
const o = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
for (const s of r) {
  const k = norm(s.artist) + '|' + norm(s.title);
  o[k] = { ...(o[k] || {}), confirm: true, why: `${why} (${s.cand})` };
}
fs.writeFileSync(file, JSON.stringify(o, null, 1));
console.log(r.length, 'bestaetigt');
