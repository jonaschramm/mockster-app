export const DECADES = [1950, 1960, 1970, 1980, 1990, 2000, 2010, 2020];

export const decadeOf = (year) => Math.floor(year / 10) * 10;
// Songs vor 1950 (z. B. Weihnachtsklassiker) zaehlen zu den 50ern.
export const bucketOf = (year) => Math.max(DECADES[0], decadeOf(year));

// Genres zum Auswaehlen. Weihnachtslieder kommen nur in den Stapel, wenn "Weihnachten" gewaehlt ist.
export const GENRES = [
  ['pop', 'Pop'],
  ['rock', 'Rock'],
  ['hiphop', 'Hip-Hop'],
  ['dance', 'Dance'],
  ['rnb', 'R&B'],
  ['indie', 'Indie'],
  ['schlager', 'Schlager'],
  ['ndw', 'NDW'],
  ['disco', 'Disco'],
  ['metal', 'Metal'],
  ['country', 'Country'],
  ['latin', 'Latin'],
  ['film', 'Film'],
  ['xmas', 'Weihnachten'],
];

// Filtert die Songliste nach Jahrzehnten, Sprache und Genres.
// lang: 'all' | 'de' | 'intl'; genres: [] = alle (ohne Weihnachten), sonst Songs mit mindestens einem dieser Genres.
export function filterSongs(songs, { decades = DECADES, lang = 'all', genres = [] } = {}) {
  const set = new Set(decades);
  const want = new Set(genres);
  return songs.filter((s) => {
    if (!set.has(bucketOf(s.year))) return false;
    if (lang === 'de' && s.lang !== 'de') return false;
    if (lang === 'intl' && s.lang === 'de') return false;
    const g = s.g || [];
    if (g.includes('xmas') && !want.has('xmas')) return false;
    if (want.size && !g.some((x) => want.has(x))) return false;
    return true;
  });
}

// Mischt die IDs; kuerzlich gespielte Songs kommen ans Ende des Stapels.
// Jahrzehnte werden ausgeglichen: Ein Song zieht mit Gewicht 1/Wurzel(Songs in seinem Jahrzehnt),
// damit eine grosse Gruppe (z. B. viele neue Lieblingssongs) den Stapel nicht beherrscht.
export function buildDeck(songs, rng, recent = []) {
  const recentSet = new Set(recent);
  const count = {};
  for (const s of songs) count[bucketOf(s.year)] = (count[bucketOf(s.year)] || 0) + 1;
  const order = (list) =>
    list
      .map((s) => ({ id: s.id, k: Math.pow(rng(), Math.sqrt(count[bucketOf(s.year)])) }))
      .sort((a, b) => b.k - a.k)
      .map((x) => x.id);
  return [...order(songs.filter((s) => !recentSet.has(s.id))), ...order(songs.filter((s) => recentSet.has(s.id)))];
}
