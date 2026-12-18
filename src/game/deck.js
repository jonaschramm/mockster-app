import { shuffle } from './rng.js';

export const DECADES = [1950, 1960, 1970, 1980, 1990, 2000, 2010, 2020];

export const decadeOf = (year) => Math.floor(year / 10) * 10;

// Filtert die Songliste nach Jahrzehnten und Sprache.
// lang: 'all' | 'de' | 'intl'
export function filterSongs(songs, { decades = DECADES, lang = 'all' } = {}) {
  const set = new Set(decades);
  return songs.filter((s) => {
    if (!set.has(decadeOf(s.year))) return false;
    if (lang === 'de') return s.lang === 'de';
    if (lang === 'intl') return s.lang !== 'de';
    return true;
  });
}

// Mischt die IDs; kuerzlich gespielte Songs kommen ans Ende des Stapels.
export function buildDeck(songs, rng, recent = []) {
  const recentSet = new Set(recent);
  const fresh = songs.filter((s) => !recentSet.has(s.id)).map((s) => s.id);
  const old = songs.filter((s) => recentSet.has(s.id)).map((s) => s.id);
  return [...shuffle(fresh, rng), ...shuffle(old, rng)];
}
