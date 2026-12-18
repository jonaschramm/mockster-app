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
// Jahrzehnte werden ausgeglichen: Ein Song zieht mit Gewicht 1/Wurzel(Songs in seinem Jahrzehnt),
// damit eine grosse Gruppe (z. B. viele neue Lieblingssongs) den Stapel nicht beherrscht.
export function buildDeck(songs, rng, recent = []) {
  const recentSet = new Set(recent);
  const count = {};
  for (const s of songs) count[decadeOf(s.year)] = (count[decadeOf(s.year)] || 0) + 1;
  const order = (list) =>
    list
      .map((s) => ({ id: s.id, k: Math.pow(rng(), Math.sqrt(count[decadeOf(s.year)])) }))
      .sort((a, b) => b.k - a.k)
      .map((x) => x.id);
  return [...order(songs.filter((s) => !recentSet.has(s.id))), ...order(songs.filter((s) => recentSet.has(s.id)))];
}
