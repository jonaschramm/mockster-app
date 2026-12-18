// Spiellogik ohne Oberflaeche. Jede Aktion bekommt einen Zustand und liefert
// einen neuen zurueck; der alte bleibt unveraendert (gut fuer Tests und Speichern).
//
// Ablauf eines Zugs:
//   listen  -> aktive Person hoert den Song und waehlt eine Luecke (place)
//   placed  -> andere duerfen fuer 1 Joker Einspruch mit einer anderen Luecke einlegen
//   reveal  -> Jahr wird aufgedeckt, Karte wandert in eine Zeitleiste oder auf den Ablagestapel
//   over    -> jemand hat das Ziel erreicht oder der Stapel ist leer

export const DEFAULTS = Object.freeze({
  target: 10, // Karten zum Sieg
  startJokers: 2,
  maxJokers: 5,
  challenges: true, // Einspruch erlaubt
  lives: null, // nur Solo: Fehler bis Spielende
  finishRound: true, // Runde zu Ende spielen, damit alle gleich viele Zuege haben
  guessAll: true, // alle duerfen raten, wer Titel und Interpret zuerst nennt, bekommt den Joker
  // Spielmodus: classic | pro (Karte zaehlt nur mit Titel und Interpret) | coop (alle an einer Reihe, mit Leben)
  // | blitz (begrenzte Zeit pro Karte, die Uhr laeuft in der Oberflaeche und ruft timeUp auf)
  mode: 'classic',
  seconds: 30, // Blitz: Zeit pro Karte
});

const clone = (x) => structuredClone(x);

function yearOf(songs, id) {
  const s = songs[id];
  if (!s) throw new Error('Unbekannter Song: ' + id);
  return s.year;
}

// Luecke i liegt vor timeline[i]; i === length heisst "ganz rechts".
export function isCorrectSlot(timeline, slot, year, songs) {
  if (!Number.isInteger(slot) || slot < 0 || slot > timeline.length) return false;
  const left = slot > 0 ? yearOf(songs, timeline[slot - 1]) : -Infinity;
  const right = slot < timeline.length ? yearOf(songs, timeline[slot]) : Infinity;
  return left <= year && year <= right;
}

// Sortiert einfuegen; gleiche Jahre bleiben stabil hinten.
export function insertSorted(timeline, id, songs) {
  const year = yearOf(songs, id);
  let i = 0;
  while (i < timeline.length && yearOf(songs, timeline[i]) <= year) i++;
  const t = timeline.slice();
  t.splice(i, 0, id);
  return t;
}

export function activePlayer(state) {
  return state.players[state.turn];
}

function draw(state) {
  const id = state.deck.shift();
  state.current = id ? { songId: id, slot: null, challenges: [], result: null, guessed: null } : null;
  return id;
}

export function createGame({ names, songs, deck, settings = {} }) {
  if (!names?.length) throw new Error('Mindestens eine Person');
  const cfg = { ...DEFAULTS, ...settings };
  if (names.length === 1) cfg.challenges = false;
  if (cfg.mode === 'pro') cfg.guessAll = false; // im Profi-Modus nennt das Team am Zug selbst
  if (deck.length < names.length + 1) throw new Error('Zu wenige Songs für diese Runde');
  const state = {
    v: 1,
    settings: cfg,
    players: names.map((name, i) => ({
      id: 'p' + i,
      name,
      timeline: [],
      jokers: cfg.startJokers,
      lives: cfg.lives,
    })),
    deck: deck.slice(),
    discard: [],
    turn: 0,
    round: 1,
    phase: 'listen',
    current: null,
    winner: null,
    finalRound: false,
    turns: 0,
  };
  // Jede Person startet mit einer offenen Karte.
  for (const p of state.players) {
    const id = state.deck.shift();
    p.timeline = insertSorted(p.timeline, id, songs);
  }
  draw(state);
  return state;
}

export function place(prev, slot, songs) {
  if (prev.phase !== 'listen') throw new Error('Gerade nicht möglich: place');
  const p = activePlayer(prev);
  if (!Number.isInteger(slot) || slot < 0 || slot > p.timeline.length) throw new Error('Ungültige Lücke');
  const state = clone(prev);
  state.current.slot = slot;
  state.phase = 'placed';
  if (!state.settings.challenges || !canAnyoneChallenge(state)) return reveal(state, songs);
  return state;
}

// Lücke zurücknehmen, solange noch niemand Einspruch eingelegt hat.
export function unplace(prev) {
  if (prev.phase !== 'placed' || prev.current.challenges.length) throw new Error('Gerade nicht möglich: unplace');
  const state = clone(prev);
  state.current.slot = null;
  state.phase = 'listen';
  return state;
}

export function canChallenge(state, playerId) {
  if (state.phase !== 'placed' || !state.settings.challenges || !freeChallengeSlots(state).length) return false;
  const p = state.players.find((x) => x.id === playerId);
  if (!p || p.id === activePlayer(state).id || p.jokers < 1) return false;
  return !state.current.challenges.some((c) => c.playerId === playerId);
}

function canAnyoneChallenge(state) {
  return state.players.some((p) => canChallenge(state, p.id));
}

// Freie Luecken fuer einen Einspruch: nicht die der aktiven Person, nicht doppelt.
export function freeChallengeSlots(state) {
  const n = activePlayer(state).timeline.length;
  const taken = new Set([state.current.slot, ...state.current.challenges.map((c) => c.slot)]);
  const out = [];
  for (let i = 0; i <= n; i++) if (!taken.has(i)) out.push(i);
  return out;
}

export function challenge(prev, playerId, slot) {
  if (!canChallenge(prev, playerId)) throw new Error('Einspruch nicht möglich');
  if (!freeChallengeSlots(prev).includes(slot)) throw new Error('Lücke schon belegt');
  const state = clone(prev);
  state.players.find((x) => x.id === playerId).jokers -= 1;
  state.current.challenges.push({ playerId, slot });
  return state;
}

export function reveal(prev, songs) {
  if (prev.phase !== 'placed') throw new Error('Gerade nicht möglich: reveal');
  const state = clone(prev);
  const cur = state.current;
  const p = activePlayer(state);
  const year = yearOf(songs, cur.songId);
  const correct = isCorrectSlot(p.timeline, cur.slot, year, songs);
  let winnerId = null;
  if (correct) {
    p.timeline = insertSorted(p.timeline, cur.songId, songs);
    winnerId = p.id;
  } else {
    const thief = cur.challenges.find((c) => isCorrectSlot(p.timeline, c.slot, year, songs));
    if (thief) {
      const t = state.players.find((x) => x.id === thief.playerId);
      t.timeline = insertSorted(t.timeline, cur.songId, songs);
      winnerId = t.id;
    } else {
      state.discard.push(cur.songId);
    }
    if (p.lives != null) p.lives -= 1;
  }
  cur.result = { correct, cardTo: winnerId, year };
  // Profi: richtig eingeordnet, aber die Karte zaehlt erst, wenn das Team Titel und Interpret genannt hat.
  if (correct && state.settings.mode === 'pro') cur.result.pending = true;
  state.phase = 'reveal';
  state.turns += 1;
  if (!cur.result.pending) checkEnd(state);
  return state;
}

// Blitz: Zeit abgelaufen, bevor die Karte lag. Zaehlt wie falsch eingeordnet.
export function timeUp(prev, songs) {
  if (prev.phase !== 'listen') throw new Error('Gerade nicht möglich: timeUp');
  const state = clone(prev);
  const cur = state.current;
  const p = activePlayer(state);
  state.discard.push(cur.songId);
  if (p.lives != null) p.lives -= 1;
  cur.result = { correct: false, cardTo: null, year: yearOf(songs, cur.songId), timeout: true };
  state.phase = 'reveal';
  state.turns += 1;
  checkEnd(state);
  return state;
}

// Profi: Karte ohne Titel und Interpret wieder aus der Reihe nehmen.
function dropCard(state) {
  const cur = state.current;
  const p = activePlayer(state);
  p.timeline = p.timeline.filter((id) => id !== cur.songId);
  state.discard.push(cur.songId);
  cur.result.pending = false;
  cur.result.cardTo = null;
  cur.result.lost = true;
}

// Nach dem Aufdecken: Titel und Interpret richtig genannt -> +1 Joker.
// Wer hat Titel und Interpret zuerst genannt? who: Spieler-ID, true (Team am Zug) oder false/null (niemand).
// Der Joker geht an dieses Team (hoechstens maxJokers).
export function markGuess(prev, who) {
  if (prev.phase !== 'reveal' && prev.phase !== 'over') throw new Error('Gerade nicht möglich: markGuess');
  if (prev.current?.guessed !== null && prev.current?.guessed !== undefined) return prev;
  const state = clone(prev);
  const cur = state.current;
  cur.before = clone(prev); // fuer Rueckgaengig
  const id = who === true ? activePlayer(state).id : who || null;
  const p = id ? state.players.find((x) => x.id === id) : null;
  cur.guessed = !!p;
  cur.guessedBy = p ? p.id : null;
  cur.guessJoker = false;
  if (p && p.jokers < state.settings.maxJokers) {
    p.jokers++;
    cur.guessJoker = true;
  }
  if (cur.result?.pending) {
    cur.result.pending = false;
    if (p && p.id === activePlayer(state).id) checkEnd(state);
    else dropCard(state);
  }
  // Spiel gerade beendet: der neue Joker zaehlt fuer den Gleichstand mit.
  if (state.phase === 'over' && state.winner?.reason === 'target' && state.players.length > 1) endByRanking(state, 'target');
  return state;
}

// Falsch angetippt: Auswahl zuruecknehmen.
export function unmarkGuess(prev) {
  const cur0 = prev.current;
  if (!cur0 || cur0.guessed === null || cur0.guessed === undefined) return prev;
  if (cur0.before) return clone(cur0.before);
  const state = clone(prev);
  const cur = state.current;
  if (cur.guessJoker) {
    const p = state.players.find((x) => x.id === cur.guessedBy);
    if (p) p.jokers--;
  }
  cur.guessed = null;
  cur.guessedBy = null;
  cur.guessJoker = false;
  if (state.phase === 'over' && state.winner?.reason === 'target' && state.players.length > 1) endByRanking(state, 'target');
  return state;
}

// Song ueberspringen kostet 1 Joker.
export function skip(prev) {
  if (prev.phase !== 'listen') throw new Error('Gerade nicht möglich: skip');
  const p = activePlayer(prev);
  if (p.jokers < 1) throw new Error('Kein Joker');
  const state = clone(prev);
  activePlayer(state).jokers -= 1;
  state.discard.push(state.current.songId);
  if (!draw(state)) endByRanking(state, 'deck');
  return state;
}

export function next(prev) {
  if (prev.phase !== 'reveal') throw new Error('Gerade nicht möglich: next');
  const state = clone(prev);
  if (state.current?.result?.pending) dropCard(state); // Profi: nichts genannt
  state.turn = (state.turn + 1) % state.players.length;
  if (state.turn === 0) {
    if (state.finalRound) {
      endByRanking(state, 'target');
      return state;
    }
    state.round += 1;
  }
  state.phase = 'listen';
  if (!draw(state)) endByRanking(state, 'deck');
  return state;
}

function checkEnd(state) {
  const { target, finishRound } = state.settings;
  const done = state.players.find((p) => p.timeline.length >= target);
  if (done) {
    const lastSeat = state.turn === state.players.length - 1;
    if (finishRound && !lastSeat) {
      state.finalRound = true;
      return;
    }
    endByRanking(state, 'target');
    return;
  }
  const solo = state.players.length === 1 && state.players[0];
  if (solo && solo.lives != null && solo.lives <= 0) {
    state.phase = 'over';
    state.winner = { ids: [solo.id], reason: 'lives' };
  }
}

// Ende nach Rangliste: meiste Karten, dann meiste Joker; Gleichstand = gemeinsamer Sieg.
function endByRanking(state, reason) {
  state.phase = 'over';
  if (reason === 'deck' || reason === 'quit') state.current = null;
  const best = Math.max(...state.players.map((p) => p.timeline.length));
  const top = state.players.filter((p) => p.timeline.length === best);
  const bestJ = Math.max(...top.map((p) => p.jokers));
  state.winner = { ids: top.filter((p) => p.jokers === bestJ).map((p) => p.id), reason };
}

// Spiel vorzeitig beenden (Menue): gleiche Wertung wie am Ende.
export function endNow(prev) {
  const state = clone(prev);
  endByRanking(state, 'quit');
  return state;
}

// Rangliste fuer den Endbildschirm.
export function ranking(state) {
  return state.players
    .slice()
    .sort((a, b) => b.timeline.length - a.timeline.length || b.jokers - a.jokers);
}

// ---------- Korrekturen (Menue "Korrigieren") ----------
// Von Hand richtigstellen, wenn sich jemand vertippt hat. Das Spiel endet dadurch nicht von selbst;
// ist es schon vorbei, wird die Rangliste neu berechnet.
function afterFix(state) {
  if (state.phase === 'over' && state.players.length > 1) endByRanking(state, state.winner?.reason || 'quit');
  return state;
}
const playerOf = (state, id) => {
  const p = state.players.find((x) => x.id === id);
  if (!p) throw new Error('Unbekanntes Team');
  return p;
};

export function setJokers(prev, playerId, n) {
  const state = clone(prev);
  playerOf(state, playerId).jokers = Math.max(0, Math.min(state.settings.maxJokers, n));
  return afterFix(state);
}

export function setLives(prev, playerId, n) {
  const state = clone(prev);
  const p = playerOf(state, playerId);
  if (p.lives == null) return prev;
  p.lives = Math.max(1, Math.min(9, n));
  return state;
}

// Karte aus einer Reihe nehmen (auf den Ablagestapel).
export function removeCard(prev, playerId, songId) {
  const state = clone(prev);
  const p = playerOf(state, playerId);
  if (!p.timeline.includes(songId)) return prev;
  p.timeline = p.timeline.filter((id) => id !== songId);
  state.discard.push(songId);
  if (state.current?.songId === songId && state.current.result) Object.assign(state.current.result, { cardTo: null, fixed: true });
  return afterFix(state);
}

// Karte einem Team geben: aus einer anderen Reihe oder vom Ablagestapel (z. B. die gerade aufgedeckte).
export function giveCard(prev, playerId, songId, songs) {
  const state = clone(prev);
  const to = playerOf(state, playerId);
  if (to.timeline.includes(songId)) return prev;
  for (const p of state.players) p.timeline = p.timeline.filter((id) => id !== songId);
  state.discard = state.discard.filter((id) => id !== songId);
  to.timeline = insertSorted(to.timeline, songId, songs);
  if (state.current?.songId === songId && state.current.result) Object.assign(state.current.result, { cardTo: to.id, pending: false, lost: false, fixed: true });
  return afterFix(state);
}
