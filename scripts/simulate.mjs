// Bot-Simulation: spielt viele Partien mit der echten Spiellogik und prueft
// Invarianten (sortierte Zeitleisten, keine Karte verloren oder doppelt).
// Aufruf: node scripts/simulate.mjs [--games 5000] [--players 4] [--target 10] [--songs data/songs.json]
import fs from 'node:fs';
import {
  createGame, place, challenge, reveal, next, skip, markGuess,
  canChallenge, freeChallengeSlots, isCorrectSlot,
} from '../src/game/engine.js';
import { createRng, shuffle } from '../src/game/rng.js';
import { buildDeck } from '../src/game/deck.js';

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, a, i, all) => (a.startsWith('--') ? [...acc, [a.slice(2), all[i + 1]]] : acc), []),
);
const GAMES = Number(args.games ?? 3000);
const PLAYERS = Number(args.players ?? 4);
const TARGET = Number(args.target ?? 10);
const SECONDS_PER_TURN = Number(args.spt ?? 55); // Hoeren, Diskutieren, Aufdecken
const SKILLS = (args.skills ?? 'avg').split(',');
const QUIET = args.quiet === '1';

// Wissen der Bots: Standardabweichung ihrer Jahresschaetzung.
const SIGMA = { expert: 3, avg: 7, novice: 12 };
const GUESS = { expert: 0.6, avg: 0.35, novice: 0.15 };

let songList;
if (args.songs) {
  songList = JSON.parse(fs.readFileSync(args.songs, 'utf8'));
} else {
  const r = createRng(42);
  songList = Array.from({ length: 400 }, (_, i) => ({ id: 'x' + i, year: 1955 + Math.floor(r() * 71) }));
}
const songs = Object.fromEntries(songList.map((s) => [s.id, s]));

function gauss(rng) {
  const u = 1 - rng();
  const v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

function slotFor(timeline, est) {
  let i = 0;
  while (i < timeline.length && songs[timeline[i]].year <= est) i++;
  return i;
}

function check(state, total) {
  for (const p of state.players) {
    for (let i = 1; i < p.timeline.length; i++) {
      if (songs[p.timeline[i - 1]].year > songs[p.timeline[i]].year) throw new Error('Zeitleiste unsortiert');
    }
  }
  const all = [
    ...state.players.flatMap((p) => p.timeline),
    ...state.discard,
    ...state.deck,
    ...(state.current && state.phase !== 'reveal' && state.phase !== 'over' ? [state.current.songId] : []),
  ];
  if (new Set(all).size !== all.length) throw new Error('Karte doppelt');
  if (all.length !== total) throw new Error(`Karten verloren: ${all.length} statt ${total}`);
  for (const p of state.players) {
    if (p.jokers < 0 || p.jokers > state.settings.maxJokers) throw new Error('Joker ausserhalb');
  }
}

function playGame(seed) {
  const rng = createRng(seed);
  const names = Array.from({ length: PLAYERS }, (_, i) => 'Bot' + (i + 1));
  const skill = names.map((_, i) => SKILLS[i % SKILLS.length]);
  const deck = buildDeck(songList, rng);
  let s = createGame({ names, songs, deck, settings: { target: TARGET, lives: PLAYERS === 1 ? 3 : null } });
  const total = deck.length;
  const stats = { skips: 0, challenges: 0, steals: 0, correct: 0, placed: 0 };
  let guard = 0;
  while (s.phase !== 'over') {
    if (++guard > 5000) throw new Error('Endlosschleife');
    const t = s.turn;
    const me = s.players[t];
    const year = songs[s.current.songId].year;
    const est = Math.round(year + gauss(rng) * SIGMA[skill[t]]);
    let slot = slotFor(me.timeline, est);
    // Unsicher (Schaetzung nah an einer Grenze) und genug Joker -> ueberspringen.
    const left = slot > 0 ? songs[me.timeline[slot - 1]].year : -Infinity;
    const right = slot < me.timeline.length ? songs[me.timeline[slot]].year : Infinity;
    const margin = Math.min(est - left, right - est);
    if (me.jokers >= 3 && margin < 2 && rng() < 0.5) {
      s = skip(s);
      stats.skips++;
      check(s, total);
      continue;
    }
    s = place(s, slot, songs);
    stats.placed++;
    if (s.phase === 'placed') {
      // Einspruch-Reihenfolge zufaellig, wie beim echten gleichzeitigen Tippen.
      for (const other of shuffle(s.players, rng)) {
        if (!canChallenge(s, other.id)) continue;
        const oi = s.players.indexOf(other);
        const oest = Math.round(year + gauss(rng) * SIGMA[skill[oi]]);
        const oslot = slotFor(me.timeline, oest);
        if (oslot !== s.current.slot && freeChallengeSlots(s).includes(oslot) && other.jokers >= 2 && rng() < 0.6) {
          s = challenge(s, other.id, oslot);
          stats.challenges++;
        }
      }
      s = reveal(s, songs);
    }
    if (s.current.result.correct) stats.correct++;
    else if (s.current.result.cardTo) stats.steals++;
    s = markGuess(s, rng() < GUESS[skill[t]]);
    check(s, total);
    if (s.phase === 'reveal') s = next(s);
    check(s, total);
  }
  const winners = s.winner.ids.map((id) => Number(id.slice(1)));
  return { turns: s.turns, rounds: s.round, winners, reason: s.winner.reason, skill, stats };
}

const res = [];
const t0 = Date.now();
for (let g = 0; g < GAMES; g++) res.push(playGame(1000 + g));
const avg = (f) => res.reduce((a, r) => a + f(r), 0) / res.length;
const pct = (n) => (100 * n).toFixed(1) + ' %';
const seatWins = Array(PLAYERS).fill(0);
for (const r of res) for (const w of r.winners) seatWins[w] += 1 / r.winners.length;
const turnsSorted = res.map((r) => r.turns).sort((a, b) => a - b);
const q = (p) => turnsSorted[Math.floor(p * (turnsSorted.length - 1))];
const sum = (k) => res.reduce((a, r) => a + r.stats[k], 0);

const report = {
  games: GAMES,
  players: PLAYERS,
  target: TARGET,
  skills: SKILLS.join(','),
  songs: songList.length,
  avgTurns: +avg((r) => r.turns).toFixed(1),
  medianMinutes: +((q(0.5) * SECONDS_PER_TURN) / 60).toFixed(0),
  p90Minutes: +((q(0.9) * SECONDS_PER_TURN) / 60).toFixed(0),
  avgRounds: +avg((r) => r.rounds).toFixed(1),
  hitRate: pct(sum('correct') / sum('placed')),
  stealRate: pct(sum('steals') / sum('placed')),
  skipsPerGame: +(sum('skips') / GAMES).toFixed(2),
  challengesPerGame: +(sum('challenges') / GAMES).toFixed(2),
  deckRunOut: pct(res.filter((r) => r.reason === 'deck').length / GAMES),
  seatWinShare: seatWins.map((w) => pct(w / GAMES)).join(' | '),
  ms: Date.now() - t0,
};
if (!QUIET) console.log(JSON.stringify(report, null, 2));
else console.log(Object.values(report).join('\t'));
