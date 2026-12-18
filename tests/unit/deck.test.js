import { describe, it, expect } from 'vitest';
import { filterSongs } from '../../src/game/deck.js';

describe('Genres', () => {
  const list = [
    { id: 'p', year: 1985, lang: 'intl', g: ['pop'] },
    { id: 'r', year: 1975, lang: 'de', g: ['rock', 'pop'] },
    { id: 'x', year: 1942, lang: 'intl', g: ['xmas'] },
    { id: 'n', year: 1999, lang: 'intl' },
  ];
  const ids = (o) => filterSongs(list, o).map((s) => s.id);
  it('ohne Auswahl alles ausser Weihnachten', () => expect(ids({})).toEqual(['p', 'r', 'n']));
  it('nur gewaehlte Genres', () => expect(ids({ genres: ['rock'] })).toEqual(['r']));
  it('nur Weihnachten, auch vor 1950', () => expect(ids({ genres: ['xmas'] })).toEqual(['x']));
  it('Weihnachten plus Pop', () => expect(ids({ genres: ['xmas', 'pop'] })).toEqual(['p', 'r', 'x']));
});
