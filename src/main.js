import './styles.css';
import classics from '../data/songs.json';
import mix from '../data/mix.json';
import xmas from '../data/xmas.json';
import genreMap from '../data/genres.json';
import * as E from './game/engine.js';
import { buildDeck, filterSongs, DECADES, GENRES } from './game/deck.js';
import { createRng } from './game/rng.js';
import { createAudio, artFor } from './audio/index.js';
import * as sp from './audio/spotify.js';
import * as store from './store.js';
import * as V from './ui/views.js';
import * as TV from './ui/table-view.js';
import { enableDrag, enableSeatDrag } from './ui/drag.js';
import { tableLayout, seatsFromLayout, validSeats, nearestEdge, seatT } from './ui/table.js';
import { toString } from './ui/dom.js';

const params = new URLSearchParams(location.search);
const TEST = params.has('test');
// Ergaenzungen: Lieblingssongs und Titel haeufiger Kuenstler (Jahre doppelt geprueft, siehe scripts/build-mix.mjs).
// Weihnachtslieder (data/xmas.json) kommen nur in den Stapel, wenn das Genre gewaehlt ist.
// Reproduzierbare Tests nutzen nur die Basisliste und die Weihnachtslieder.
const extras = TEST ? xmas : [...mix, ...xmas];
// Genres je Song stehen in data/genres.json (scripts/gemini-genres.mjs).
const SONGS = [...classics, ...extras].map((s) => (s.g || !genreMap[s.id] ? s : { ...s, g: genreMap[s.id] }));
// Grosser Bildschirm (iPad, Laptop): Zeitleiste quer, Tischmodus moeglich.
const WIDE = matchMedia('(min-width: 900px)').matches;
// Die iPad-App setzt window.mocksterNative, bevor die Seite laedt.
const NATIVE = !!window.mocksterNative;
const root = document.getElementById('app');
const songMap = Object.fromEntries(SONGS.map((s) => [s.id, s]));
const years = SONGS.map((s) => s.year);

const defaultSetup = () => ({
  teams: [{ name: 'Team 1' }, { name: 'Team 2' }],
  table: WIDE && (NATIVE || navigator.maxTouchPoints > 0),
  target: 10,
  targetTouched: false,
  lang: 'all',
  decades: DECADES.slice(),
  genres: [],
  mode: 'classic',
  startJokers: 2,
  challenges: true,
  finishRound: true,
  sound: 'preview',
  deviceId: null,
});

const ctx = {
  test: TEST,
  wide: WIDE,
  artFor,
  view: 'home',
  songMap,
  songCount: SONGS.length,
  yearRange: `${Math.min(...years)} bis ${Math.max(...years)}`,
  setup: { ...defaultSetup(), ...(store.read('setup') || {}) },
  game: null,
  saved: null,
  ui: { slot: null, challenger: null, challengeSlot: null, sheet: null, confirmQuit: false },
  profiles: store.read('profiles', []),
  history: [],
  audio: null,
  audioStatus: { playing: false, loading: false, error: null },
  spotify: { loggedIn: sp.isLoggedIn(), user: null, premium: null, devices: [], sdk: sp.sdkSupported(), browser: null, error: null },
};

// ---------- Hilfen ----------
function pool() {
  // Vorschau braucht eine bestaetigte iTunes-Vorschau; mit Spotify sind alle Songs spielbar.
  const list = ctx.setup.sound === 'preview' ? SONGS.filter((s) => s.it) : SONGS;
  return filterSongs(list, { decades: ctx.setup.decades, lang: ctx.setup.lang, genres: ctx.setup.genres || [] });
}
// Songs je Genre bei der aktuellen Auswahl von Sprache und Jahrzehnten (fuer die Genre-Knoepfe).
function genreCounts() {
  const list = ctx.setup.sound === 'preview' ? SONGS.filter((s) => s.it) : SONGS;
  const base = filterSongs(list, { decades: ctx.setup.decades, lang: ctx.setup.lang, genres: GENRES.map(([g]) => g) });
  const c = {};
  for (const s of base) for (const g of s.g || []) c[g] = (c[g] || 0) + 1;
  return c;
}

// Blitz: Uhr pro Karte. Laeuft neben dem Spielzustand, damit Neuzeichnen sie nicht zuruecksetzt.
let blitz = { key: null, end: 0, timer: null };
function blitzClock() {
  const g = ctx.view === 'game' ? ctx.game : null;
  const on = !!(g && g.settings.mode === 'blitz' && g.phase === 'listen' && g.current);
  const key = on ? g.current.songId : null;
  const total = (g?.settings.seconds || 30) * 1000;
  if (key !== blitz.key) {
    clearTimeout(blitz.timer);
    blitz = { key, end: on ? Date.now() + total : 0, timer: on ? setTimeout(onTimeUp, total) : null };
  }
  ctx.blitz = on ? { left: Math.max(0, blitz.end - Date.now()), total } : null;
}
function onTimeUp() {
  // Wer gerade zieht, darf die Karte noch ablegen.
  if (ctx.dragging) {
    blitz.timer = setTimeout(onTimeUp, 300);
    return;
  }
  if (ctx.view !== 'game' || ctx.game?.phase !== 'listen') return;
  apply((g) => E.timeUp(g, songMap));
  render();
}
function saveSetup() {
  store.write('setup', ctx.setup);
}
// Gespeichert wird bis zur bestaetigten Ergebnisanzeige, damit das Finale ein Neuladen ueberlebt.
function saveGame() {
  store.write('game', ctx.game && !ctx.ui.results ? ctx.game : null);
}
function resetUi() {
  ctx.ui = { slot: null, challenger: null, challengeSlot: null, sheet: null, confirmQuit: false };
}
let toastTimer;
function toast(msg) {
  document.querySelector('.toast')?.remove();
  const el = document.createElement('div');
  el.className = 'toast';
  el.setAttribute('role', 'status');
  el.textContent = msg;
  document.body.appendChild(el);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.remove(), 3500);
}

// Bildschirm waehrend des Spiels anlassen (Handy liegt in der Mitte).
let wakeLock = null;
async function keepAwake(on) {
  try {
    if (on && !wakeLock && 'wakeLock' in navigator && document.visibilityState === 'visible') {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => (wakeLock = null));
    } else if (!on && wakeLock) {
      await wakeLock.release();
      wakeLock = null;
    }
  } catch {
    wakeLock = null;
  }
}
document.addEventListener('visibilitychange', () => keepAwake(ctx.view === 'game' && ctx.game?.phase !== 'over'));

// Sperrbildschirm und Kontrollzentrum zeigen keinen Songtitel.
function hideMediaInfo() {
  if (!('mediaSession' in navigator) || typeof MediaMetadata === 'undefined') return;
  navigator.mediaSession.metadata = new MediaMetadata({ title: 'Paulali', artist: 'Song läuft', album: '' });
}

function render() {
  // Waehrend eine Karte gezogen wird, nicht neu zeichnen (sonst verschwindet sie unter dem Finger).
  if (ctx.dragging) return;
  const s = ctx.setup;
  ctx.screen = { w: window.innerWidth, h: window.innerHeight };
  ctx.poolSize = pool().length;
  if (ctx.view === 'setup') ctx.genreCount = genreCounts();
  blitzClock();
  ctx.canStart = s.teams.length >= 1 && ctx.poolSize >= s.teams.length + 1 && (TEST || s.sound === 'preview' || (ctx.spotify.loggedIn && s.deviceId && ctx.spotify.premium !== false));
  ctx.saved = ctx.view === 'home' ? store.read('game') : null;
  if (ctx.saved) {
    const ids = [...ctx.saved.deck, ...ctx.saved.players.flatMap(p => p.timeline), ctx.saved.current?.songId];
    if (ids.some(id => id && !songMap[id])) ctx.saved = null;
  }
  let view;
  let table = false;
  if (ctx.view === 'setup') {
    ctx.seatMap = WIDE && s.table && s.mode !== 'coop' ? TV.seatMap(ctx) : '';
    view = V.setup(ctx);
  } else if (ctx.view === 'game') {
    // Spielende ohne aufgedeckten Song (leerer Stapel, beendet): direkt zur Rangliste.
    if (ctx.game.phase === 'over' && !ctx.game.current?.result) ctx.ui.results = true;
    if (ctx.game.phase === 'over' && ctx.ui.results) view = V.over(ctx);
    else if (ctx.game.table && WIDE && (view = TV.tableGame(ctx))) table = true;
    else view = V.game(ctx);
  }
  else view = V.home(ctx);
  root.className = `view-${ctx.view}${table ? ' view-table' : ''}`;
  // Lage der Karten vor dem Neuzeichnen merken: verschobene Karten gleiten an den neuen Platz.
  const was = new Map();
  for (const el of root.querySelectorAll('.zone .tcard[data-id]')) was.set(el.closest('.zone').dataset.zone + ':' + el.dataset.id, parseFloat(el.style.left));
  const now = performance.now();
  const f = ctx.fx && now - ctx.fx.at < 2000 ? ctx.fx : null;
  root.dataset.fx = f ? f.names : '';
  root.style.setProperty('--fx-t', f ? `${Math.round(f.at - now)}ms` : '0ms');
  root.innerHTML = toString(view) + toString(V.sheet(ctx));
  if (!REDUCED && was.size) {
    for (const el of root.querySelectorAll('.zone .tcard[data-id]')) {
      const from = was.get(el.closest('.zone').dataset.zone + ':' + el.dataset.id);
      const to = parseFloat(el.style.left);
      if (from != null && Math.abs(from - to) > 1) el.animate([{ translate: `${from - to}px 0` }, { translate: '0 0' }], { duration: 320, easing: 'cubic-bezier(.2,.8,.2,1)' });
    }
  }
  if (f && !REDUCED) countUp();
  keepAwake(ctx.view === 'game' && ctx.game?.phase !== 'over' && !ctx.ui.results);
  if (TEST) window.__mockster = { game: ctx.game, songs: songMap, view: ctx.view, audio: ctx.audioStatus };
}

// ---------- Ton ----------
async function ensureAudio() {
  const s = ctx.setup;
  if (ctx.audio) return ctx.audio;
  let audio;
  if (TEST) audio = createAudio({ mode: 'test' });
  else if (s.sound === 'spotify' && s.deviceId === 'browser') {
    if (!ctx.spotify.browser) {
      toast('Spotify-Player startet');
      ctx.spotify.browser = await sp.createBrowserDevice((m) => toast(m));
    }
    audio = createAudio({ mode: 'spotify-browser', browserDevice: ctx.spotify.browser });
  } else if (s.sound === 'spotify') audio = createAudio({ mode: 'spotify-device', deviceId: s.deviceId });
  else audio = createAudio({ mode: 'preview' });
  audio.onChange((st) => {
    ctx.audioStatus = st;
    if (ctx.view === 'game') render();
  });
  ctx.audio = audio;
  ctx.audioStatus = audio.status;
  return audio;
}

function prepareCurrent() {
  if (ctx.game?.current && ctx.audio) ctx.audio.prepare(songMap[ctx.game.current.songId]);
}

async function refreshSpotify() {
  if (!sp.isLoggedIn()) {
    ctx.spotify.loggedIn = false;
    return;
  }
  ctx.spotify.loggedIn = true;
  ctx.spotify.error = null;
  try {
    const me = await sp.me();
    ctx.spotify.user = me.display_name || me.id;
    ctx.spotify.premium = me.product ? me.product === 'premium' : null;
    ctx.spotify.devices = await sp.devices();
    const ids = new Set(['browser', ...ctx.spotify.devices.map((d) => d.id)]);
    if (!ids.has(ctx.setup.deviceId) || (ctx.setup.deviceId === 'browser' && !ctx.spotify.sdk)) {
      ctx.setup.deviceId = ctx.spotify.sdk ? 'browser' : ctx.spotify.devices[0]?.id || null;
      saveSetup();
    }
  } catch (e) {
    ctx.spotify.error = e.message;
    if (!sp.isLoggedIn()) ctx.spotify.loggedIn = false;
  }
}

// ---------- Spielaktionen ----------
function startGame() {
  const s = ctx.setup;
  // Gemeinsam: alle spielen an einer Reihe.
  const coop = s.mode === 'coop';
  const names = coop ? ['Alle zusammen'] : s.teams.map((t, i) => t.name.trim() || `Team ${i + 1}`);
  const seed = TEST && params.get('seed') ? Number(params.get('seed')) : Date.now();
  const deck = buildDeck(pool(), createRng(seed), TEST ? [] : store.read('recent', []));
  ctx.game = E.createGame({
    names,
    songs: songMap,
    deck,
    settings: {
      target: s.target,
      startJokers: s.startJokers,
      challenges: s.challenges,
      finishRound: s.finishRound,
      guessAll: s.guessAll !== false,
      lives: names.length === 1 ? 3 : null,
      mode: s.mode || 'classic',
      ...(TEST && params.get('secs') ? { seconds: Number(params.get('secs')) } : {}),
    },
  });
  ctx.history = [];
  ctx.game.table = !!(s.table && WIDE);
  ctx.game.seats = !coop && validSeats(s.seats, names.length) ? s.seats : null;
  ctx.game.avatars = coop ? [null] : s.teams.map((t) => (ctx.profiles.some((p) => p.id === t.profileId) ? t.profileId : null));
  resetUi();
  ctx.ui.results = false;
  ctx.view = 'game';
  saveGame();
  prepareCurrent();
}

// Einmalige Animationen nach einem Spielschritt: Namen und Startzeit.
// render() setzt sie als data-fx an #app; --fx-t laesst sie nach einem Neuzeichnen weiterlaufen statt neu zu starten.
// Tests laufen ohne Bewegung, damit Texte und Positionen sofort stimmen.
const REDUCED = TEST || matchMedia('(prefers-reduced-motion: reduce)').matches;
function effects(a, b) {
  const fx = [];
  if (!a || !b) return fx;
  if (a.phase === 'listen' && b.phase === 'placed') fx.push('place');
  if (b.current?.result && !a.current?.result) fx.push('flip', b.current.result.correct && !b.current.result.pending ? 'ok' : b.current.result.correct ? 'wait' : 'bad');
  if (b.phase === 'listen' && b.current && b.current.songId !== a.current?.songId) fx.push('deal');
  if (b.current?.guessJoker && !a.current?.guessJoker) fx.push('joker');
  if (a.current?.result?.pending && b.current?.result && !b.current.result.pending) fx.push(b.current.result.lost ? 'lost' : 'keep');
  if ((b.current?.challenges?.length || 0) > (a.current?.challenges?.length || 0)) fx.push('challenge');
  return fx;
}
function fx(names) {
  if (names.length && !REDUCED) ctx.fx = { names: names.join(' '), at: performance.now() };
}
// Jahreszahl beim Aufdecken hochzaehlen
let counting = false;
function countUp() {
  const f = ctx.fx;
  if (!f || !/\bflip\b/.test(f.names) || counting) return;
  counting = true;
  requestAnimationFrame(step);
}
function step() {
  const f = ctx.fx;
  const t = f && /\bflip\b/.test(f.names) ? Math.min(1, (performance.now() - f.at - 250) / 650) : 1;
  const e = 1 - Math.pow(1 - Math.max(0, t), 3);
  for (const el of root.querySelectorAll('[data-count]')) el.textContent = Math.round(Number(el.dataset.count) - 40 * (1 - e));
  if (t < 1) requestAnimationFrame(step);
  else counting = false;
}

function apply(fn) {
  try {
    const before = ctx.game;
    ctx.game = fn(ctx.game);
    // Verlauf fuer "Letzten Schritt zuruecknehmen" (nur im Speicher, die letzten 30 Schritte)
    if (before && ctx.game !== before) {
      ctx.history.push(before);
      if (ctx.history.length > 30) ctx.history.shift();
    }
    fx(effects(before, ctx.game));
    if (ctx.game.phase === 'reveal' || (ctx.game.phase === 'over' && before.phase !== 'over' && ctx.game.current)) {
      if (!TEST) store.pushRecent(ctx.game.current.songId);
    }
    saveGame();
  } catch (e) {
    toast(e.message);
  }
}

const actions = {
  // Start
  new() {
    ctx.view = 'setup';
    if (ctx.setup.sound === 'spotify') refreshSpotify().then(render);
  },
  async resume() {
    ctx.game = store.read('game');
    if (!ctx.game) return;
    ctx.history = [];
    resetUi();
    ctx.ui.results = false;
    ctx.view = 'game';
    if (ctx.setup.sound === 'spotify' && !TEST) await refreshSpotify();
    ensureAudio().then(prepareCurrent, (e) => toast(e.message));
  },
  home() {
    ctx.audio?.stop();
    ctx.view = 'home';
    resetUi();
  },
  rules() {
    ctx.ui.sheet = 'rules';
  },
  sheet(el) {
    ctx.ui.sheet = el.dataset.v;
  },
  'close-sheet'() {
    ctx.ui.sheet = null;
    ctx.ui.confirmQuit = false;
  },

  // Profile (Name und Foto, auf diesem Geraet gespeichert)
  profiles(el) {
    ctx.ui.sheet = 'profiles';
    ctx.ui.profileFor = Number(el.dataset.i);
    ctx.ui.newPhoto = null;
    ctx.ui.newName = '';
    ctx.ui.confirmDelete = null;
  },
  // Gespeichertes Profil als neues Team dazunehmen
  'profile-add'(el) {
    const p = ctx.profiles.find((x) => x.id === el.dataset.id);
    const t = ctx.setup.teams;
    if (!p || t.length >= 10) return;
    t.push({ name: p.name, profileId: p.id });
    autoTarget();
    saveSetup();
  },
  'profile-use'(el) {
    useProfile(el.dataset.id);
  },
  'profile-save'() {
    const i = ctx.ui.profileFor;
    const name = (ctx.ui.newName || '').trim() || ctx.setup.teams[i]?.name || `Team ${i + 1}`;
    const p = { id: 'p' + Date.now().toString(36), name, photo: ctx.ui.newPhoto || null };
    ctx.profiles.push(p);
    saveProfiles();
    useProfile(p.id);
  },
  'profile-delete-ask'(el) {
    ctx.ui.confirmDelete = el.dataset.id;
  },
  'profile-delete'(el) {
    const id = el.dataset.id;
    ctx.profiles = ctx.profiles.filter((p) => p.id !== id);
    for (const t of ctx.setup.teams) if (t.profileId === id) delete t.profileId;
    ctx.ui.confirmDelete = null;
    saveProfiles();
    saveSetup();
  },
  'profile-clear'() {
    delete ctx.setup.teams[ctx.ui.profileFor].profileId;
    saveSetup();
    ctx.ui.sheet = null;
  },

  // Einrichtung
  'team-add'() {
    const t = ctx.setup.teams;
    if (t.length >= 10) return;
    t.push({ name: `Team ${t.length + 1}` });
    autoTarget();
    saveSetup();
  },
  'team-remove'(el) {
    const t = ctx.setup.teams;
    if (t.length <= 1) return;
    t.splice(Number(el.dataset.i), 1);
    autoTarget();
    saveSetup();
  },
  target(el) {
    ctx.setup.target = Number(el.dataset.v);
    ctx.setup.targetTouched = true;
    saveSetup();
  },
  lang(el) {
    ctx.setup.lang = el.dataset.v;
    saveSetup();
  },
  mode(el) {
    ctx.setup.mode = el.dataset.v;
    saveSetup();
  },
  genre(el) {
    const set = new Set(ctx.setup.genres || []);
    const g = el.dataset.v;
    if (set.has(g)) set.delete(g);
    else set.add(g);
    ctx.setup.genres = GENRES.map(([x]) => x).filter((x) => set.has(x));
    saveSetup();
  },
  'genre-all'() {
    ctx.setup.genres = [];
    saveSetup();
  },
  decade(el) {
    const d = Number(el.dataset.v);
    const set = new Set(ctx.setup.decades);
    if (set.has(d)) {
      if (set.size > 1) set.delete(d);
    } else set.add(d);
    ctx.setup.decades = DECADES.filter((x) => set.has(x));
    saveSetup();
  },
  jokers(el) {
    ctx.setup.startJokers = Number(el.dataset.v);
    saveSetup();
  },
  table(el) {
    ctx.setup.table = el.dataset.v === 'true';
    saveSetup();
  },
  challenges(el) {
    ctx.setup.challenges = el.dataset.v === 'true';
    saveSetup();
  },
  'seats-auto'() {
    ctx.setup.seats = null;
    if (ctx.game) ctx.game.seats = null;
    saveSetup();
    if (ctx.game) saveGame();
    ctx.ui.sheet = null;
  },
  'guess-all'(el) {
    ctx.setup.guessAll = el.dataset.v === 'true';
    saveSetup();
  },
  finish(el) {
    ctx.setup.finishRound = el.dataset.v === 'true';
    saveSetup();
  },
  sound(el) {
    ctx.setup.sound = el.dataset.v;
    ctx.audio = null;
    saveSetup();
    if (el.dataset.v === 'spotify') {
      ctx.ui.sheet = 'spotify';
      refreshSpotify().then(render);
    }
  },
  'sp-login'() {
    saveSetup();
    store.write('resumeSetup', true);
    sp.login();
  },
  'sp-logout'() {
    sp.logout();
    ctx.spotify = { ...ctx.spotify, loggedIn: false, user: null, devices: [], premium: null };
    ctx.setup.deviceId = null;
    saveSetup();
  },
  device(el) {
    ctx.setup.deviceId = el.dataset.v;
    ctx.audio = null;
    saveSetup();
  },
  'devices-refresh'() {
    refreshSpotify().then(render);
  },
  async start() {
    if (!ctx.canStart) return;
    ctx.audio?.stop();
    ctx.audio = null;
    try {
      await ensureAudio();
    } catch (e) {
      toast(e.message);
      return;
    }
    startGame();
  },

  // Zug
  play() {
    const cur = ctx.game?.current;
    if (!cur) return;
    const audio = ctx.audio;
    if (!audio) {
      ensureAudio().then((a) => a.play(songMap[cur.songId]).then(hideMediaInfo), (e) => toast(e.message));
      return;
    }
    audio.toggle(songMap[cur.songId]);
    hideMediaInfo();
  },
  slot(el) {
    const i = Number(el.dataset.i);
    if (ctx.game.table) {
      apply((g) => E.place(g, i, songMap));
      ctx.ui.slot = null;
      return;
    }
    ctx.ui.slot = ctx.ui.slot === i ? null : i;
  },
  place() {
    if (ctx.ui.slot === null) return;
    apply((g) => E.place(g, ctx.ui.slot, songMap));
    ctx.ui.slot = null;
  },
  skip() {
    ctx.audio?.stop();
    apply((g) => E.skip(g));
    ctx.ui.slot = null;
    prepareCurrent();
  },
  challenge(el) {
    ctx.ui.challenger = el.dataset.p;
    ctx.ui.challengeSlot = null;
  },
  cslot(el) {
    if (!ctx.ui.challenger) return;
    const i = Number(el.dataset.i);
    ctx.ui.challengeSlot = ctx.ui.challengeSlot === i ? null : i;
    if (ctx.game.table && ctx.ui.challengeSlot !== null) actions['challenge-confirm']();
  },
  'challenge-confirm'() {
    const { challenger, challengeSlot } = ctx.ui;
    if (!challenger || challengeSlot === null) return;
    apply((g) => E.challenge(g, challenger, challengeSlot));
    ctx.ui.challenger = null;
    ctx.ui.challengeSlot = null;
  },
  'challenge-cancel'() {
    ctx.ui.challenger = null;
    ctx.ui.challengeSlot = null;
  },
  reveal() {
    apply((g) => E.reveal(g, songMap));
  },
  unplace() {
    const slot = ctx.game.current.slot;
    apply((g) => E.unplace(g));
    ctx.ui.slot = slot;
  },
  guess(el) {
    apply((g) => E.markGuess(g, el.dataset.p || el.dataset.v === 'yes'));
  },
  'guess-undo'() {
    apply((g) => E.unmarkGuess(g));
  },
  next() {
    ctx.audio?.stop();
    apply((g) => E.next(g));
    resetUi();
    prepareCurrent();
    window.scrollTo(0, 0);
    // Tischmodus: der Tipp auf die Mitte startet gleich den naechsten Song.
    if (ctx.game.table && ctx.game.phase === 'listen') actions.play();
  },
  results() {
    ctx.audio?.stop();
    ctx.ui.results = true;
    store.write('game', null);
    store.write('setup', ctx.setup);
  },
  menu() {
    ctx.ui.sheet = 'menu';
  },
  // ---------- Korrigieren ----------
  undo() {
    const prev = ctx.history.pop();
    if (!prev) return;
    const song = ctx.game?.current?.songId;
    ctx.game = prev;
    ctx.fx = null;
    resetUi();
    ctx.ui.results = false;
    saveGame();
    if (ctx.game.current?.songId !== song) prepareCurrent();
    toast('Letzter Schritt zurückgenommen');
  },
  fix() {
    ctx.ui.sheet = 'fix';
    ctx.ui.fixCard = null;
  },
  'fix-jokers'(el) {
    const p = ctx.game.players.find((x) => x.id === el.dataset.p);
    apply((g) => E.setJokers(g, p.id, p.jokers + Number(el.dataset.d)));
  },
  'fix-lives'(el) {
    const p = ctx.game.players.find((x) => x.id === el.dataset.p);
    apply((g) => E.setLives(g, p.id, p.lives + Number(el.dataset.d)));
  },
  'fix-card'(el) {
    const same = ctx.ui.fixCard?.id === el.dataset.id;
    ctx.ui.fixCard = same ? null : { p: el.dataset.p, id: el.dataset.id };
  },
  'fix-remove'(el) {
    apply((g) => E.removeCard(g, el.dataset.p, el.dataset.id));
    ctx.ui.fixCard = null;
  },
  'fix-give'(el) {
    apply((g) => E.giveCard(g, el.dataset.to, el.dataset.id, songMap));
    ctx.ui.fixCard = null;
  },
  'quit-ask'() {
    ctx.ui.confirmQuit = true;
  },
  quit() {
    ctx.audio?.stop();
    ctx.game = E.endNow(ctx.game);
    ctx.ui.sheet = null;
    ctx.ui.results = true;
    store.write('game', null);
  },
  again() {
    startGame();
  },
};

function saveProfiles() {
  store.write('profiles', ctx.profiles);
}
// Profil einem Team geben (ein Profil gehoert immer nur zu einem Team).
function useProfile(id) {
  const p = ctx.profiles.find((x) => x.id === id);
  const team = ctx.setup.teams[ctx.ui.profileFor];
  if (!p || !team) return;
  for (const t of ctx.setup.teams) if (t.profileId === id) delete t.profileId;
  team.profileId = id;
  team.name = p.name;
  saveSetup();
  ctx.ui.sheet = null;
}
// Foto quadratisch zuschneiden und verkleinern (192 px, JPEG), damit es klein gespeichert wird.
function readPhoto(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const S = 192;
      const c = document.createElement('canvas');
      c.width = S;
      c.height = S;
      const k = Math.min(img.naturalWidth, img.naturalHeight);
      c.getContext('2d').drawImage(img, (img.naturalWidth - k) / 2, (img.naturalHeight - k) / 2, k, k, 0, 0, S, S);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/jpeg', 0.82));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Foto lässt sich nicht lesen'));
    };
    img.src = url;
  });
}

function autoTarget() {
  if (!ctx.setup.targetTouched) ctx.setup.target = ctx.setup.teams.length >= 5 ? 7 : 10;
}

// ---------- Ereignisse ----------
root.addEventListener('click', async (ev) => {
  const el = ev.target.closest('[data-action]');
  if (!el || el.disabled || ctx.dragging) return;
  // Klick in das Blatt selbst schliesst es nicht.
  if (el.dataset.action === 'close-sheet' && ev.target.closest('[data-stop]') && !ev.target.closest('button')) return;
  const fn = actions[el.dataset.action];
  if (!fn) return;
  await fn(el);
  render();
});

root.addEventListener('input', (ev) => {
  const el = ev.target;
  if (el.dataset.input === 'team-name') {
    const t = ctx.setup.teams[Number(el.dataset.i)];
    t.name = el.value;
    saveSetup();
  }
  if (el.dataset.input === 'profile-name') ctx.ui.newName = el.value;
});

root.addEventListener('change', (ev) => {
  const el = ev.target;
  if (el.dataset.input !== 'photo' || !el.files?.[0]) return;
  readPhoto(el.files[0]).then(
    (url) => {
      ctx.ui.newPhoto = url;
      render();
    },
    (e) => toast(e.message),
  );
});

document.addEventListener('keydown', (ev) => {
  if (ctx.view !== 'game' || ev.target.matches('input')) return;
  if (ev.code === 'Space') {
    ev.preventDefault();
    actions.play();
    render();
  }
});

// ---------- Start ----------
async function boot() {
  const res = await sp.handleRedirect().catch((e) => ({ error: e.message }));
  if (res?.error) toast('Spotify-Anmeldung fehlgeschlagen: ' + res.error);
  if (store.read('resumeSetup')) {
    store.write('resumeSetup', null);
    ctx.view = 'setup';
    ctx.setup.sound = 'spotify';
  }
  if (TEST) {
    ctx.setup.sound = 'preview';
    if (params.get('teams')) ctx.setup.teams = params.get('teams').split(',').map((name) => ({ name }));
  }
  render();
  if (ctx.view === 'setup' && ctx.setup.sound === 'spotify') {
    await refreshSpotify();
    render();
  }
}

boot();

if (TEST) document.body.classList.add('no-anim');

// Tischmodus: Karte ziehen, Loslassen legt fest.
enableDrag(root, {
  start() {
    ctx.dragging = true;
  },
  release() {
    ctx.dragging = false;
  },
  drop(slot) {
    ctx.dragging = false;
    if (slot !== null && ctx.game?.phase === 'listen') apply((g) => E.place(g, slot, songMap));
    render();
  },
});
// Sitzordnung: Reihe an der Kopfzeile an eine andere Kante ziehen. Gilt auch fuers naechste Spiel.
enableSeatDrag(root, {
  start() {
    ctx.dragging = true;
  },
  drop(d) {
    ctx.dragging = false;
    const g = ctx.game;
    if (d && g?.table) {
      const W = window.innerWidth;
      const H = window.innerHeight;
      const n = g.players.length;
      const seats = validSeats(g.seats, n) ? g.seats.map((x) => ({ ...x })) : seatsFromLayout(tableLayout(n, W, H, { seats: g.seats }), W, H);
      const e = nearestEdge(d.x, d.y, W, H);
      seats[d.i] = { e, t: seatT(e, d.x, d.y, W, H) };
      g.seats = seats;
      ctx.setup.seats = seats;
      fx(['seat']);
      saveSetup();
      saveGame();
    }
    render();
  },
});
// Drehen oder Groesse aendern: Tisch neu anordnen.
window.addEventListener('resize', () => {
  if (ctx.view === 'game' && ctx.game?.table) render();
});
// Fuer Tests der iPad-App und im Browser: Spielt der Ton wirklich?
window.mocksterDebug = () => {
  const el = ctx.audio?.element;
  return { status: ctx.audioStatus, view: ctx.view, phase: ctx.game?.phase || null, time: el ? el.currentTime : null, paused: el ? el.paused : null };
};
if ('serviceWorker' in navigator && import.meta.env.PROD && !TEST && !NATIVE) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
