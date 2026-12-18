import { describe, it, expect } from 'vitest';
import classics from '../../data/songs.json';
import mix from '../../data/mix.json';

describe('Ergänzungen data/mix.json', () => {
  it('haben alle Felder und plausible Jahre', () => {
    for (const s of mix) {
      expect(s.id && s.title && s.artist && s.sp, JSON.stringify(s)).toBeTruthy();
      expect(Number.isInteger(s.year) && s.year >= 1950 && s.year <= new Date().getFullYear(), s.id).toBe(true);
      expect(['de', 'intl']).toContain(s.lang);
    }
  });
  it('doppeln keine Klassiker und keine IDs', () => {
    const ids = new Set(classics.map((s) => s.id));
    const sps = new Set(classics.map((s) => s.sp));
    for (const s of mix) {
      expect(ids.has(s.id), s.id).toBe(false);
      expect(sps.has(s.sp), s.id).toBe(false);
      ids.add(s.id);
      sps.add(s.sp);
    }
  });
});

describe('Weihnachtslieder und Genres', async () => {
  const xmas = (await import('../../data/xmas.json')).default;
  const genres = (await import('../../data/genres.json')).default;
  const { GENRES } = await import('../../src/game/deck.js');
  it('Weihnachtslieder haben alle Felder und das Genre xmas', () => {
    expect(xmas.length).toBeGreaterThan(40);
    for (const s of xmas) {
      expect(s.id && s.title && s.artist && s.sp && s.img, JSON.stringify(s)).toBeTruthy();
      expect(s.year >= 1940 && s.year <= new Date().getFullYear(), s.id).toBe(true);
      expect(s.g).toContain('xmas');
    }
  });
  it('keine doppelten IDs ueber alle Listen', () => {
    const all = [...classics, ...mix, ...xmas];
    expect(new Set(all.map((s) => s.id)).size).toBe(all.length);
    expect(new Set(all.map((s) => s.sp)).size).toBe(all.length);
  });
  it('Genres nur aus der festen Liste', () => {
    const ok = new Set(GENRES.map(([g]) => g));
    for (const [id, g] of Object.entries(genres)) for (const x of g) expect(ok.has(x), id + ' ' + x).toBe(true);
  });
});
