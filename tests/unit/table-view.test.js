import { expect, it } from 'vitest';
import { createGame, place, challenge, reveal } from '../../src/game/engine.js';
import { tableGame } from '../../src/ui/table-view.js';
import { insertIndex } from '../../src/ui/table.js';

function context(n) {
  const songs = Array.from({ length: 30 }, (_, i) => ({ id: 's' + i, year: 1960 + i, title: 'Titel-' + i, artist: 'Band-' + i }));
  const songMap = Object.fromEntries(songs.map(s => [s.id, s]));
  const game = createGame({ names: Array.from({ length: n }, (_, i) => 'Team ' + i), songs: songMap, deck: Object.keys(songMap) });
  return { game, songMap, ui: {}, screen: { w: 1024, h: 768 }, audioStatus: {}, artFor: () => null };
}

it('hält die Lösung auch während und nach dem Einspruch verdeckt', () => {
  const ctx = context(3);
  const render = () => tableGame(ctx).s;
  ctx.game = place(ctx.game, 0, ctx.songMap);
  ctx.ui.challenger = 'p1';
  expect(render()).toContain('aria-label="Aufdecken" disabled');
  expect(render()).not.toMatch(/1963|Titel-3|Band-3/);
  ctx.game = challenge(ctx.game, 'p1', 1);
  ctx.ui.challenger = null;
  expect(render()).not.toMatch(/1963|Titel-3|Band-3|data-action="challenge"/);
  ctx.game = reveal(ctx.game, ctx.songMap);
  expect(render()).toContain('1963');
  expect(render()).toContain('Titel-3');
  expect(render()).toContain('Band-3');
  expect(ctx.game.players[1].timeline).toContain('s3');
});

for (const n of [1, 2, 3, 4, 6, 10]) {
  it(`erreichbare Lücken bei 14 Karten an allen Plätzen mit ${n} Teams`, () => {
    const ctx = context(n);
    for (let i = 0; i < n; i++) {
      ctx.game.turn = i;
      const player = ctx.game.players[i];
      player.timeline.push(...ctx.game.deck.slice(0, 13));
      const html = tableGame(ctx).s;
      const target = JSON.parse(html.match(/data-target="({[^"]+})"/)[1].replaceAll('&quot;', '"'));
      const gaps = [...html.matchAll(/data-action="slot" data-i="\d+" style="left:([\d.]+)px/g)];
      expect(gaps).toHaveLength(15);
      gaps.forEach(([, x], k) => expect(insertIndex(target.lefts, target.cw, Number(x))).toBe(k));
    }
  });
}
