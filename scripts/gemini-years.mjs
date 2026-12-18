// Blindpruefung der Jahre offener Lieblingssongs mit Gemini (agy). Ergebnis: .cache/fav-gemini.json
// Gemini bekommt nur Kuenstler und Titel, nicht das Spotify-Datum.
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { cleanTitle, odd } from './build-favorites.mjs';

const out = fs.existsSync('.cache/fav-gemini.json') ? JSON.parse(fs.readFileSync('.cache/fav-gemini.json', 'utf8')) : {};
const todo = JSON.parse(fs.readFileSync('.cache/fav-check.json', 'utf8')).filter((t) => !odd(t.title) && !(t.sp in out));
console.log('offen', todo.length);
const SIZE = 100;
for (let i = 0; i < todo.length; i += SIZE) {
  const batch = todo.slice(i, i + SIZE);
  const lines = batch.map((t, k) => `${k}|${t.artist}|${cleanTitle(t.title)}`).join('\n');
  const prompt = `Keine Werkzeuge, keinen Vault, keine Dateien. Antworte nur mit JSON.
Für jeden Song (Format: Nummer|Künstler|Titel): Jahr der ERSTveröffentlichung dieses Songs (erste Single oder erstes Album,
nicht Remaster, Neuauflage, Compilation oder Live). Wenn du nicht sicher bist: null. Außerdem lang: "de", wenn überwiegend
auf Deutsch gesungen oder gerappt, sonst "intl".
Antwortformat: [{"n":0,"year":1984,"lang":"intl"}, ...] für alle Nummern.

${lines}`;
  let text = '';
  try {
    const raw = execFileSync('agy', ['-p', prompt, '--output-format', 'json', '--print-timeout', '300s'], { encoding: 'utf8', maxBuffer: 1 << 24, stdio: ['ignore', 'pipe', 'pipe'] });
    try {
      const j = JSON.parse(raw);
      text = j.response ?? j.result ?? j.text ?? raw;
    } catch {
      text = raw;
    }
    const arr = JSON.parse(text.slice(text.indexOf('['), text.lastIndexOf(']') + 1));
    for (const r of arr) {
      const t = batch[r.n];
      if (t) out[t.sp] = { year: Number.isInteger(r.year) ? r.year : null, lang: r.lang === 'de' ? 'de' : r.lang === 'intl' ? 'intl' : null };
    }
    fs.writeFileSync('.cache/fav-gemini.json', JSON.stringify(out, null, 1));
    console.log('Stapel', i / SIZE + 1, 'ok', arr.length);
  } catch (e) {
    console.log('Stapel', i / SIZE + 1, 'Fehler', String(e.message).slice(0, 200), text.slice(0, 200));
  }
}
console.log('fertig', Object.keys(out).length);
