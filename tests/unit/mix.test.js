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
