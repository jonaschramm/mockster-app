// Genres fuer alle Songs mit Gemini (agy) bestimmen. Ergebnis: data/genres.json { id: [genre, ...] }.
// Nur Kuenstler und Titel werden gesendet. Laeuft weiter, wo es aufgehoert hat.
import fs from 'node:fs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

export const GENRES = ['pop', 'rock', 'hiphop', 'dance', 'rnb', 'schlager', 'indie', 'disco', 'metal', 'country', 'latin', 'ndw', 'film', 'xmas'];
const run = promisify(execFile);
const FILE = 'data/genres.json';
const files = ['data/songs.json', 'data/mix.json', 'data/xmas.json'].filter((f) => fs.existsSync(f));
const songs = files.flatMap((f) => JSON.parse(fs.readFileSync(f, 'utf8')));
const out = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, 'utf8')) : {};
const todo = songs.filter((s) => !out[s.id]?.length);
console.log('offen', todo.length);

async function batch(list) {
  const lines = list.map((s, k) => `${k}|${s.artist}|${s.title}|${s.year}`).join('\n');
  const prompt = `Keine Werkzeuge, keinen Vault, keine Dateien. Antworte nur mit JSON.
Ordne jedem Song (Nummer|Künstler|Titel|Jahr) 1 bis 2 Genres zu, nur aus diesen Schlüsseln:
pop (Pop), rock (Rock), hiphop (Hip-Hop und Rap, auch Deutschrap), dance (Dance, Elektro, House, Techno, EDM),
rnb (R&B und Soul), schlager (Schlager, Volksmusik, Party-Schlager), indie (Indie und Alternative),
disco (Disco und Funk), metal (Metal, Hardrock, Punk), country (Country und Folk), latin (Latin und Reggae),
ndw (Neue Deutsche Welle), film (Filmmusik und Musical), xmas (Weihnachtslied).
Das erste Genre ist das wichtigste. Weihnachtslieder bekommen immer xmas.
Format: [{"n":0,"g":["pop","dance"]}, ...] für alle Nummern.

${lines}`;
  const { stdout } = await run('agy', ['-p', prompt, '--output-format', 'json', '--print-timeout', '300s'], { maxBuffer: 1 << 24 });
  let text = stdout;
  try {
    const j = JSON.parse(stdout);
    text = j.response ?? j.result ?? j.text ?? stdout;
  } catch {}
  const arr = JSON.parse(text.slice(text.indexOf('['), text.lastIndexOf(']') + 1));
  for (const r of arr) {
    const s = list[r.n];
    const g = (r.g || []).filter((x) => GENRES.includes(x)).slice(0, 2);
    if (s && g.length) out[s.id] = g;
  }
}

const SIZE = 120;
const chunks = [];
for (let i = 0; i < todo.length; i += SIZE) chunks.push(todo.slice(i, i + SIZE));
let next = 0;
async function worker() {
  while (next < chunks.length) {
    const k = next++;
    try {
      await batch(chunks[k]);
      console.log('Stapel', k + 1, '/', chunks.length, 'ok');
    } catch (e) {
      console.log('Stapel', k + 1, 'Fehler', String(e.message).slice(0, 160));
    }
    const sorted = Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b)));
    fs.writeFileSync(FILE, JSON.stringify(sorted, null, 0).replace(/\],"/g, '],\n"') + '\n');
  }
}
if (process.argv[1].endsWith('gemini-genres.mjs')) {
  await Promise.all([worker(), worker(), worker()]);
  console.log('fertig', Object.keys(out).length, 'von', songs.length);
}
