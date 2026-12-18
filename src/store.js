// Speichern im Browser (localStorage), robust gegen kaputte Daten.
const PREFIX = 'mockster.';

export function read(key, fallback = null) {
  try {
    const v = localStorage.getItem(PREFIX + key);
    return v === null ? fallback : JSON.parse(v);
  } catch {
    return fallback;
  }
}

export function write(key, value) {
  try {
    if (value === null || value === undefined) localStorage.removeItem(PREFIX + key);
    else localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    /* Speicher voll oder privat: Spiel laeuft trotzdem */
  }
}

export function pushRecent(id, max = 250) {
  const list = read('recent', []).filter((x) => x !== id);
  list.push(id);
  write('recent', list.slice(-max));
}
