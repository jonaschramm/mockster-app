import { describe, it, expect } from 'vitest';
import {
  createGame, place, challenge, reveal, next, skip, markGuess, unmarkGuess, timeUp, setJokers, removeCard, giveCard, endNow,
  isCorrectSlot, insertSorted, freeChallengeSlots, canChallenge, ranking,
} from '../../src/game/engine.js';
import { createRng } from '../../src/game/rng.js';
import { buildDeck, filterSongs } from '../../src/game/deck.js';

// Kleine Testbibliothek: Song "sYYYY" erschien im Jahr YYYY.
const years = [1960, 1965, 1970, 1975, 1980, 1985, 1990, 1995, 2000, 2005, 2010, 2015, 2020, 1980];
const songs = Object.fromEntries(years.map((y, i) => [`s${i}`, { id: `s${i}`, year: y }]));
const ids = Object.keys(songs);

function game(names = ['A', 'B'], deck = ids, settings = {}) {
  return createGame({ names, songs, deck, settings });
}

// Liefert die richtige Luecke fuer den aktuellen Song.
function rightSlot(state) {
  const p = state.players[state.turn];
  const y = songs[state.current.songId].year;
  for (let i = 0; i <= p.timeline.length; i++) if (isCorrectSlot(p.timeline, i, y, songs)) return i;
  throw new Error('keine Luecke');
}
function wrongSlot(state) {
  const p = state.players[state.turn];
  const y = songs[state.current.songId].year;
  for (let i = 0; i <= p.timeline.length; i++) if (!isCorrectSlot(p.timeline, i, y, songs)) return i;
  return null;
}

describe('isCorrectSlot', () => {
  const tl = ['s0', 's2', 's4']; // 1960, 1970, 1980
  it('akzeptiert die richtige Luecke', () => {
    expect(isCorrectSlot(tl, 0, 1955, songs)).toBe(true);
    expect(isCorrectSlot(tl, 1, 1965, songs)).toBe(true);
    expect(isCorrectSlot(tl, 3, 1999, songs)).toBe(true);
  });
  it('lehnt falsche Luecken ab', () => {
    expect(isCorrectSlot(tl, 0, 1965, songs)).toBe(false);
    expect(isCorrectSlot(tl, 3, 1975, songs)).toBe(false);
  });
  it('gleiches Jahr zaehlt auf beiden Seiten', () => {
    expect(isCorrectSlot(tl, 1, 1970, songs)).toBe(true);
    expect(isCorrectSlot(tl, 2, 1970, songs)).toBe(true);
  });
  it('lehnt Luecken ausserhalb ab', () => {
    expect(isCorrectSlot(tl, -1, 1950, songs)).toBe(false);
    expect(isCorrectSlot(tl, 4, 2000, songs)).toBe(false);
    expect(isCorrectSlot(tl, 1.5, 1965, songs)).toBe(false);
  });
});

describe('insertSorted', () => {
  it('haelt die Zeitleiste sortiert', () => {
    let tl = [];
    for (const id of ['s5', 's1', 's9', 's0']) tl = insertSorted(tl, id, songs);
    expect(tl.map((id) => songs[id].year)).toEqual([1960, 1965, 1985, 2005]);
  });
});

describe('Spielstart', () => {
  it('gibt jeder Person eine Startkarte und zieht einen Song', () => {
    const s = game(['A', 'B', 'C']);
    expect(s.players.every((p) => p.timeline.length === 1)).toBe(true);
    expect(s.current.songId).toBe(ids[3]);
    expect(s.deck.length).toBe(ids.length - 4);
    expect(s.phase).toBe('listen');
  });
  it('schaltet Einspruch im Solo ab', () => {
    expect(game(['Solo']).settings.challenges).toBe(false);
  });
  it('braucht genug Songs', () => {
    expect(() => game(['A', 'B'], ['s0', 's1'])).toThrow();
  });
});

describe('Zug', () => {
  it('richtig gesetzt: Karte kommt in die Zeitleiste', () => {
    let s = game(['A', 'B'], ids, { challenges: false });
    const song = s.current.songId;
    s = place(s, rightSlot(s), songs);
    expect(s.phase).toBe('reveal');
    expect(s.current.result.correct).toBe(true);
    expect(s.players[0].timeline).toContain(song);
  });
  it('falsch gesetzt: Karte geht auf den Ablagestapel', () => {
    let s = game(['A', 'B'], ids, { challenges: false });
    const song = s.current.songId;
    s = place(s, wrongSlot(s), songs);
    expect(s.current.result.correct).toBe(false);
    expect(s.discard).toContain(song);
    expect(s.players[0].timeline).not.toContain(song);
  });
  it('next wechselt die Person und zaehlt Runden', () => {
    let s = game(['A', 'B'], ids, { challenges: false });
    s = next(place(s, 0, songs));
    expect(s.turn).toBe(1);
    expect(s.round).toBe(1);
    s = next(place(s, 0, songs));
    expect(s.turn).toBe(0);
    expect(s.round).toBe(2);
  });
  it('veraendert den alten Zustand nicht', () => {
    const s = game();
    const before = JSON.stringify(s);
    place(s, 0, songs);
    expect(JSON.stringify(s)).toBe(before);
  });
});

describe('Einspruch', () => {
  it('Einspruch mit richtiger Luecke gewinnt die Karte', () => {
    let s = game(['A', 'B']);
    const song = s.current.songId;
    const good = rightSlot(s);
    const bad = wrongSlot(s);
    s = place(s, bad, songs);
    expect(s.phase).toBe('placed');
    expect(freeChallengeSlots(s)).not.toContain(bad);
    s = challenge(s, 'p1', good);
    expect(s.players[1].jokers).toBe(1);
    s = reveal(s, songs);
    expect(s.players[1].timeline).toContain(song);
    expect(s.current.result.cardTo).toBe('p1');
  });
  it('kein doppelter Einspruch und keiner ohne Joker', () => {
    let s = game(['A', 'B', 'C'], ids, { startJokers: 1 });
    s = place(s, 0, songs);
    const free = freeChallengeSlots(s);
    s = challenge(s, 'p1', free[0]);
    expect(canChallenge(s, 'p1')).toBe(false);
    expect(() => challenge(s, 'p2', free[0])).toThrow();
    expect(canChallenge(s, 'p0')).toBe(false);
  });
  it('ohne Joker bei allen wird sofort aufgedeckt', () => {
    let s = game(['A', 'B'], ids, { startJokers: 0 });
    s = place(s, 0, songs);
    expect(s.phase).toBe('reveal');
  });
});

describe('Joker', () => {
  it('skip kostet einen Joker und zieht neu', () => {
    let s = game();
    const first = s.current.songId;
    s = skip(s);
    expect(s.players[0].jokers).toBe(1);
    expect(s.current.songId).not.toBe(first);
    expect(s.discard).toContain(first);
  });
  it('skip ohne Joker geht nicht', () => {
    expect(() => skip(game(['A', 'B'], ids, { startJokers: 0 }))).toThrow();
  });
  it('markGuess gibt hoechstens maxJokers und nur einmal', () => {
    let s = game(['A', 'B'], ids, { challenges: false, startJokers: 4, maxJokers: 5 });
    s = place(s, 0, songs);
    s = markGuess(s, true);
    s = markGuess(s, true);
    expect(s.players[0].jokers).toBe(5);
  });
  it('markGuess: jedes Team kann zuerst erraten, Rueckgaengig nimmt den Joker zurueck', () => {
    let s = game(['A', 'B'], ids, { challenges: false, startJokers: 1 });
    s = place(s, 0, songs);
    const b = s.players[1].id;
    s = markGuess(s, b);
    expect(s.players.map((p) => p.jokers)).toEqual([1, 2]);
    expect(s.current.guessedBy).toBe(b);
    s = unmarkGuess(s);
    expect(s.players.map((p) => p.jokers)).toEqual([1, 1]);
    s = markGuess(s, null);
    expect(s.current.guessed).toBe(false);
    expect(s.players.map((p) => p.jokers)).toEqual([1, 1]);
  });
  it('unmarkGuess bei vollen Jokern nimmt nichts weg', () => {
    let s = game(['A', 'B'], ids, { challenges: false, startJokers: 5, maxJokers: 5 });
    s = place(s, 0, songs);
    s = unmarkGuess(markGuess(s, s.players[1].id));
    expect(s.players[1].jokers).toBe(5);
  });
});

describe('Spielende', () => {
  it('Ziel erreicht: Runde wird zu Ende gespielt', () => {
    let s = game(['A', 'B'], ids, { challenges: false, target: 2 });
    s = place(s, rightSlot(s), songs);
    expect(s.phase).toBe('reveal');
    expect(s.finalRound).toBe(true);
    s = next(s);
    expect(s.turn).toBe(1);
    s = place(s, wrongSlot(s), songs);
    expect(s.phase).toBe('over');
    expect(s.current.result.correct).toBe(false);
    expect(s.winner).toEqual({ ids: ['p0'], reason: 'target' });
  });
  it('letzte Person holt auf: gemeinsamer Sieg bei Gleichstand', () => {
    let s = game(['A', 'B'], ids, { challenges: false, target: 2 });
    s = next(place(s, rightSlot(s), songs));
    s = place(s, rightSlot(s), songs);
    expect(s.phase).toBe('over');
    expect(s.winner.ids.sort()).toEqual(['p0', 'p1']);
  });
  it('ohne finishRound endet das Spiel sofort', () => {
    let s = game(['A', 'B'], ids, { challenges: false, target: 2, finishRound: false });
    s = place(s, rightSlot(s), songs);
    expect(s.phase).toBe('over');
    expect(s.winner).toEqual({ ids: ['p0'], reason: 'target' });
  });
  it('leerer Stapel beendet das Spiel mit Rangliste', () => {
    let s = game(['A', 'B'], ids.slice(0, 3), { challenges: false });
    s = next(place(s, rightSlot(s), songs));
    expect(s.phase).toBe('over');
    expect(s.winner.reason).toBe('deck');
    expect(ranking(s)[0].id).toBe('p0');
  });
  it('Solo endet nach den Leben', () => {
    let s = game(['Solo'], ids, { lives: 1 });
    const w = wrongSlot(s);
    s = place(s, w, songs);
    expect(s.phase).toBe('over');
    expect(s.winner.reason).toBe('lives');
  });
});

describe('Stapel', () => {
  const list = [
    { id: 'a', year: 1965, lang: 'de' }, { id: 'b', year: 1985, lang: 'en' },
    { id: 'c', year: 2001, lang: 'de' }, { id: 'd', year: 2019, lang: 'en' },
  ];
  it('filtert nach Jahrzehnt und Sprache', () => {
    expect(filterSongs(list, { decades: [1960, 2000] }).map((s) => s.id)).toEqual(['a', 'c']);
    expect(filterSongs(list, { lang: 'de' }).map((s) => s.id)).toEqual(['a', 'c']);
    expect(filterSongs(list, { lang: 'intl' }).map((s) => s.id)).toEqual(['b', 'd']);
  });
  it('legt zuletzt gespielte Songs nach hinten und ist reproduzierbar', () => {
    const d1 = buildDeck(list, createRng(1), ['a', 'b']);
    expect(d1.slice(2).sort()).toEqual(['a', 'b']);
    expect(buildDeck(list, createRng(7))).toEqual(buildDeck(list, createRng(7)));
  });
});

describe('endNow', () => {
  it('wertet wie am Spielende: Joker entscheiden bei Kartengleichstand', async () => {
    const { endNow } = await import('../../src/game/engine.js');
    let s = game(['A', 'B'], ids, { challenges: false, startJokers: 2 });
    s = skip(s); // A hat jetzt 1 Joker, B 2
    s = endNow(s);
    expect(s.phase).toBe('over');
    expect(s.winner).toEqual({ ids: ['p1'], reason: 'quit' });
  });
});

describe('unplace', () => {
  it('nimmt die Lücke zurück, solange kein Einspruch liegt', async () => {
    const { unplace } = await import('../../src/game/engine.js');
    let s = game(['A', 'B']);
    s = place(s, 0, songs);
    s = unplace(s);
    expect(s.phase).toBe('listen');
    expect(s.current.slot).toBe(null);
    s = place(s, 1, songs);
    s = challenge(s, 'p1', 0);
    expect(() => unplace(s)).toThrow();
  });
});

describe('Finale', () => {
  it('Joker aus dem letzten Aufdecken entscheidet den Gleichstand', () => {
    let s = game(['A', 'B'], ids, { challenges: false, target: 2 });
    s = next(place(s, rightSlot(s), songs));
    s = place(s, rightSlot(s), songs);
    expect(s.phase).toBe('over');
    expect(s.winner.ids.sort()).toEqual(['p0', 'p1']);
    s = markGuess(s, true);
    expect(s.winner.ids).toEqual(['p1']);
  });
});

it('kein weiterer Einspruch, wenn alle Lücken belegt sind', () => {
  const placed = place(game(['A', 'B', 'C']), 0, songs);
  const taken = challenge(placed, 'p1', 1);
  expect(canChallenge(taken, 'p2')).toBe(false);
  expect(taken.current.result).toBeNull();
  expect(reveal(taken, songs).current.result.cardTo).toBe('p1');
});

describe('Spielmodi', () => {
  const songs = {
    a: { id: 'a', year: 1970 },
    b: { id: 'b', year: 1980 },
    c: { id: 'c', year: 1990 },
    d: { id: 'd', year: 2000 },
    e: { id: 'e', year: 2010 },
    f: { id: 'f', year: 1960 },
  };
  const start = (mode, names = ['A', 'B']) => createGame({ names, songs, deck: ['a', 'b', 'c', 'd', 'e', 'f'], settings: { mode, challenges: false } });
  const right = (g) => {
    const tl = g.players[g.turn].timeline;
    for (let k = 0; k <= tl.length; k++) if (isCorrectSlot(tl, k, songs[g.current.songId].year, songs)) return k;
  };

  it('Profi: Karte zaehlt nur mit Titel und Interpret', () => {
    let g = place(start('pro'), right(start('pro')), songs);
    expect(g.settings.guessAll).toBe(false);
    expect(g.current.result.pending).toBe(true);
    const kept = markGuess(g, true);
    expect(kept.players[0].timeline).toContain(g.current.songId);
    const lost = markGuess(g, false);
    expect(lost.players[0].timeline).not.toContain(g.current.songId);
    expect(lost.current.result.lost).toBe(true);
    expect(unmarkGuess(lost).players[0].timeline).toContain(g.current.songId);
    // Weiter ohne Angabe: Karte ist weg
    expect(next(g).players[0].timeline).not.toContain(g.current.songId);
  });

  it('Blitz: Zeit um zaehlt wie falsch', () => {
    const g0 = start('blitz', ['A']);
    const g = timeUp(g0, songs);
    expect(g.phase).toBe('reveal');
    expect(g.current.result).toMatchObject({ correct: false, timeout: true, year: songs[g0.current.songId].year });
    expect(g.players[0].timeline).toHaveLength(1);
    expect(() => timeUp(g, songs)).toThrow();
  });
});

describe('Korrekturen', () => {
  const songs = { a: { id: 'a', year: 1970 }, b: { id: 'b', year: 1980 }, c: { id: 'c', year: 1990 }, d: { id: 'd', year: 2000 }, e: { id: 'e', year: 2010 } };
  const g0 = () => createGame({ names: ['A', 'B'], songs, deck: ['a', 'b', 'c', 'd', 'e'], settings: { challenges: false } });

  it('Joker setzen bleibt zwischen 0 und Maximum', () => {
    const g = g0();
    expect(setJokers(g, 'p0', 9).players[0].jokers).toBe(g.settings.maxJokers);
    expect(setJokers(g, 'p1', -1).players[1].jokers).toBe(0);
    expect(g.players[0].jokers).toBe(2); // Original unveraendert
  });

  it('Karte entfernen, verschieben und verlorene Karte doch geben', () => {
    let g = g0(); // A hat a, B hat b, aktuell c
    g = giveCard(g, 'p1', 'a', songs);
    expect(g.players[0].timeline).toEqual([]);
    expect(g.players[1].timeline).toEqual(['a', 'b']);
    g = removeCard(g, 'p1', 'b');
    expect(g.players[1].timeline).toEqual(['a']);
    expect(g.discard).toContain('b');
    g = giveCard(g, 'p0', 'b', songs);
    expect(g.discard).not.toContain('b');
    expect(g.players[0].timeline).toEqual(['b']);
  });

  it('aufgedeckte Karte nach Fehlgriff dem Team geben', () => {
    let g = g0();
    const id = g.current.songId; // c (1990), A hat a (1970): Luecke 0 ist falsch
    g = place(g, 0, songs);
    expect(g.current.result.correct).toBe(false);
    g = giveCard(g, 'p0', id, songs);
    expect(g.players[0].timeline).toContain(id);
    expect(g.current.result).toMatchObject({ cardTo: 'p0', fixed: true });
  });

  it('nach Spielende wird neu gewertet', () => {
    let g = endNow(g0());
    expect(g.winner.ids).toEqual(['p0', 'p1']);
    g = setJokers(g, 'p1', 3);
    expect(g.winner.ids).toEqual(['p1']);
  });
});
