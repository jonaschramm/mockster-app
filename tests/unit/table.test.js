import { describe, it, expect } from 'vitest';
import { tableLayout, corners, dirs, rowLayout, gapCenters, insertIndex, minRow } from '../../src/ui/table.js';

// Trennen sich zwei gedrehte Rechtecke? (Trennachsen-Test)
function separated(A, B) {
  const ca = corners(A), cb = corners(B);
  const axes = [dirs(A.a).u, dirs(A.a).v, dirs(B.a).u, dirs(B.a).v];
  return axes.some(([x, y]) => {
    const pa = ca.map(([p, q]) => p * x + q * y), pb = cb.map(([p, q]) => p * x + q * y);
    return Math.max(...pa) <= Math.min(...pb) + 0.5 || Math.max(...pb) <= Math.min(...pa) + 0.5;
  });
}
const square = (c, a) => ({ x: c.x, y: c.y, w: c.size, h: c.size, a });

const SCREENS = [[1376, 1032], [1194, 834], [1180, 820], [1024, 768], [1280, 800], [1366, 1024]];

describe('Tischanordnung', () => {
  for (const [W, H] of SCREENS) {
    for (let n = 1; n <= 10; n++) {
      it(`${n} Teams auf ${W}x${H}`, () => {
        const L = tableLayout(n, W, H);
        expect(L).not.toBeNull();
        const { zones, center } = L;
        expect(zones).toHaveLength(n);
        for (const z of zones) {
          expect(z.w).toBeGreaterThanOrEqual(minRow(n));
          for (const [x, y] of corners(z)) {
            expect(x).toBeGreaterThanOrEqual(13);
            expect(x).toBeLessThanOrEqual(W - 13);
            expect(y).toBeGreaterThanOrEqual(13);
            expect(y).toBeLessThanOrEqual(H - 13);
          }
          // Mittelfeld beruehrt keine Reihe, egal zu welchem Team es zeigt
          for (const t of zones) expect(separated(z, square(center, t.a))).toBe(true);
        }
        for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) expect(separated(zones[i], zones[j])).toBe(true);
      });
    }
  }

  it('2 Teams liegen gegenueber, 3 als Dreieck, 4 an allen Kanten', () => {
    expect(tableLayout(2, 1376, 1032).zones.map((z) => z.deg)).toEqual([0, 180]);
    expect(tableLayout(3, 1376, 1032).zones.map((z) => z.deg)).toEqual([0, 120, 240]);
    const four = tableLayout(4, 1376, 1032).zones;
    expect(four.map((z) => z.deg)).toEqual([0, 90, 180, 270]);
    expect(four[1].x).toBeLessThan(400); // Team 2 links, im Uhrzeigersinn
  });

  it('ab 5 Teams reihum an den Kanten, Reihen breiter als im Kreis', () => {
    const six = tableLayout(6, 1376, 1032).zones;
    expect(six.map((z) => z.deg)).toEqual([0, 0, 90, 180, 180, 270]);
    expect(six[0].x).toBeGreaterThan(six[1].x); // unten von rechts nach links
    expect(Math.min(...six.map((z) => z.w))).toBeGreaterThan(400);
    expect(Math.min(...tableLayout(10, 1376, 1032).zones.map((z) => z.w))).toBeGreaterThan(280);
  });
});

describe('Kartenreihe', () => {
  it('nebeneinander, wenn Platz ist, sonst ueberlappend innerhalb der Reihe', () => {
    const a = rowLayout(3, 600, 100);
    expect(a[1] - a[0]).toBe(110);
    const b = rowLayout(12, 600, 100);
    expect(b[0]).toBe(26);
    expect(b[11] + 100).toBeCloseTo(574);
  });
  it('Luecken und Einfuegestelle passen zusammen', () => {
    const l = rowLayout(4, 800, 100);
    const g = gapCenters(l, 100, 800);
    expect(g).toHaveLength(5);
    g.forEach((x, i) => expect(insertIndex(l, 100, x)).toBe(i));
  });
});
