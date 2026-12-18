// Alle Bildschirme als reine Render-Funktionen: Kontext rein, HTML raus.
import { html, raw } from './dom.js';
import { DECADES, GENRES } from '../game/deck.js';
import { activePlayer, canChallenge, freeChallengeSlots, ranking, isCorrectSlot } from '../game/engine.js';

export const TEAM_COLORS = ['#1e6b4f', '#2f5d8a', '#7a3b69', '#b3261e', '#2d7a78', '#5b5b9a', '#345365', '#3a3a38', '#8a5a8f', '#4f7fa8'];
const MAX_TEAMS = 10;

export const color = (i) => TEAM_COLORS[i % TEAM_COLORS.length];
// Profilbild oder, ohne Foto, ein Personen-Symbol in der Teamfarbe. cls "on": leuchtet (Team am Zug).
const PERSON = raw('<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8.5" r="4.2" fill="currentColor"/><path d="M3.8 21.5c1.1-4.6 4.4-7.2 8.2-7.2s7.1 2.6 8.2 7.2z" fill="currentColor"/></svg>');
export const photoOf = (ctx, id) => (id && ctx.profiles?.find((p) => p.id === id)?.photo) || null;
export const avatar = (i, photo, cls = '') =>
  photo
    ? html`<span class="avatar ${cls}" style="--team:${color(i)}"><img src="${photo}" alt="" draggable="false" /></span>`
    : html`<span class="avatar icon ${cls}" style="--team:${color(i)}" aria-hidden="true">${PERSON}</span>`;
const CAMERA = raw('<span class="cam" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M4 8h3l1.6-2h6.8L17 8h3v11H4z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><circle cx="12" cy="13" r="3.2" fill="none" stroke="currentColor" stroke-width="2"/></svg></span>');
export const swatch = (i) => html`<span class="swatch" style="background:${color(i)}" aria-hidden="true"></span>`;
// gain: dieser Joker ist gerade dazugekommen (fuer die Animation)
export const jokers = (n, max, gain = false) =>
  html`<span class="jokers ${gain ? 'gain' : ''}" aria-label="${n} Joker">${Array.from({ length: max }, (_, i) => html`<i class="${i < n ? (gain && i === n - 1 ? 'new' : '') : 'off'}"></i>`)}</span>`;
// Gerade erratener Joker dieses Teams?
export const gained = (g, p) => !!(g.current?.guessJoker && g.current.guessedBy === p.id);

function bar(right = '') {
  return html`<header class="bar">
    <div class="wordmark"><i></i>Paulali</div>
    <div class="row">${right}</div>
  </header>`;
}

function grille() {
  // 3 x 9 Punkte, ein paar in Akzentfarbe: das Erkennungszeichen auf der Startseite.
  const on = new Set([4, 12, 13, 14, 20, 22, 24]);
  return html`<div class="grille" aria-hidden="true">${Array.from({ length: 27 }, (_, i) => html`<span class="${on.has(i) ? 'on' : ''}"></span>`)}</div>`;
}

export function rulesBody() {
  return html`<div class="rules">
    <ol>
      <li>Jedes Team startet mit einer offenen Karte: Song und Jahr sind sichtbar.</li>
      <li>Ein Song läuft. Das Team am Zug ordnet ihn in seine eigene Zeitleiste ein: davor, dazwischen oder danach.</li>
      <li>Richtig eingeordnet: Die Karte bleibt. Falsch: Die Karte ist weg.</li>
      <li>Einspruch: Andere Teams können für 1 Joker eine andere Lücke wählen. Liegt das Team am Zug falsch und der Einspruch richtig, bekommt das einsprechende Team die Karte.</li>
      <li>Joker: Jedes Team startet mit 2, höchstens 5. Alle dürfen raten: Wer Titel und Interpret zuerst richtig nennt, tippt in seiner Reihe auf „Erraten“ und bekommt 1 Joker (einstellbar: nur das Team am Zug). Für 1 Joker kann das Team am Zug einen Song überspringen.</li>
      <li>Gleiches Jahr zählt auf beiden Seiten als richtig.</li>
      <li>Erreicht ein Team das Ziel, wird die Runde zu Ende gespielt. Es gewinnt, wer dann die meisten Karten hat, bei Gleichstand mehr Joker.</li>
      <li>Spielmodi: Klassisch wie oben. Profi: Die Karte zählt nur, wenn das Team am Zug auch Titel und Interpret nennt. Gemeinsam: Alle spielen zusammen an einer Reihe, nach 3 Fehlern ist Schluss. Blitz: 30 Sekunden pro Karte, danach ist sie weg.</li>
      <li>Genres: In der Einrichtung lassen sich Genres wählen, dann kommen nur diese Songs in den Stapel. Weihnachtslieder gibt es nur, wenn „Weihnachten“ gewählt ist.</li>
      <li>Tischmodus (iPad): Das Gerät liegt in der Mitte, jedes Team hat seine Reihe an seiner Kante. Das Team am Zug zieht die verdeckte Karte aus der Mitte in seine Reihe, Loslassen legt sie fest. Einspruch tippt man in der eigenen Reihe an. Jede Reihe lässt sich an ihrer Kopfzeile an eine andere Kante ziehen, damit alle ihre Karten vor sich haben.</li>
    </ol>
  </div>`;
}

// ---------- Start ----------
export function home(ctx) {
  const saved = ctx.saved;
  return html`${bar(html`<button class="link" data-action="rules">Regeln</button>`)}
  <main class="hero">
    ${grille()}
    <h1>Paulali</h1>
    <p>Songs hören, Jahre schätzen, Zeitleiste bauen. Für 1 bis 10 Teams, ohne Karten.</p>
    <div class="stack">
      ${saved
        ? html`<button class="btn primary block" data-action="resume">Weiterspielen</button>
            <button class="btn block" data-action="new">Neues Spiel</button>
            <p class="note">Gespeichert: ${saved.players.map((p) => p.name).join(', ')}, Runde ${saved.round}</p>`
        : html`<button class="btn primary block" data-action="new">Neues Spiel</button>`}
    </div>
  </main>
  <p class="note">${ctx.songCount} geprüfte Songs von ${ctx.yearRange}. Ton: ${soundLabel(ctx)}</p>`;
}

function soundLabel(ctx) {
  if (ctx.test) return 'Testmodus (stumm)';
  if (ctx.setup.sound === 'spotify' && ctx.spotify.loggedIn) return 'Spotify' + (ctx.spotify.user ? ` (${ctx.spotify.user})` : '');
  return 'Vorschau, 30 Sekunden';
}

// ---------- Einrichtung ----------
// Blitz-Uhr um die Scheibe: laeuft per CSS ab, Neuzeichnen setzt sie an die richtige Stelle.
export const clock = (b) =>
  b ? raw(`<svg class="clock" viewBox="0 0 100 100" aria-hidden="true" style="animation-delay:${Math.max(0, b.left - 5000)}ms"><circle cx="50" cy="50" r="47" pathLength="100" style="animation-duration:${b.total}ms;animation-delay:-${b.total - b.left}ms"/></svg>`) : '';

// Spielmodi: Schluessel, Name, Erklaerung
export const MODES = [
  ['classic', 'Klassisch', 'Karte richtig einordnen, dann gehört sie euch.'],
  ['pro', 'Profi', 'Die Karte zählt nur, wenn ihr dazu Titel und Interpret nennt.'],
  ['coop', 'Gemeinsam', 'Alle zusammen an einer Reihe. Nach 3 Fehlern ist Schluss.'],
  ['blitz', 'Blitz', '30 Sekunden pro Karte. Wer zu lange braucht, verliert sie.'],
];

export function setup(ctx) {
  const s = ctx.setup;
  const n = s.teams.length;
  const mode = MODES.find(([v]) => v === (s.mode || 'classic'));
  const coop = s.mode === 'coop';
  const short = ctx.poolSize < (coop ? 1 : n) * s.target + 10;
  const free = (ctx.profiles || []).filter((p) => !s.teams.some((t) => t.profileId === p.id));
  const decades = s.decades.length === DECADES.length ? 'alle' : s.decades.map((d) => (d === DECADES[0] ? 'bis 50er' : String(d).slice(2) + 'er')).join(', ');
  const pane = (title, side, body, cls = '') =>
    html`<section class="pane ${cls}"><header class="pane-h"><h2>${title}</h2>${side}</header>${body}</section>`;

  const teams = pane(
    'Teams',
    html`<span class="muted small">${n} · Kreis antippen: Profil mit Foto</span>`,
    html`<div class="stack team-list ${n > 5 ? 'two' : ''}">
        ${s.teams.map(
          (t, i) => html`<div class="team-row">
            <button class="avatar-btn" data-action="profiles" data-i="${i}" aria-label="Profil mit Foto für Team ${i + 1}">${avatar(i, photoOf(ctx, t.profileId))}${photoOf(ctx, t.profileId) ? '' : CAMERA}</button>
            <input class="field" data-input="team-name" data-i="${i}" value="${t.name}" maxlength="20" aria-label="Name Team ${i + 1}" autocomplete="off" />
            <button class="icon-btn" data-action="team-remove" data-i="${i}" aria-label="Team ${i + 1} entfernen" ${n <= 1 ? 'disabled' : ''}>
              <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" stroke-width="1.5"/></svg>
            </button>
          </div>`,
        )}
      </div>
      <button class="btn block add-team" data-action="team-add" ${n >= MAX_TEAMS ? 'disabled' : ''}>Team hinzufügen</button>
      ${free.length && n < MAX_TEAMS
        ? html`<div class="chips saved-profiles"><span class="small muted">Dazunehmen:</span>${free.map(
            (p) => html`<button class="chip with-avatar" data-action="profile-add" data-id="${p.id}">${avatar(n, p.photo)}${p.name}</button>`,
          )}</div>`
        : ''}
      ${coop ? html`<p class="note">Gemeinsam: alle spielen zusammen an einer Reihe.</p>` : n === 1 ? html`<p class="note">Solo: kein Einspruch, nach 3 Fehlern ist Schluss.</p>` : ''}`,
    'pane-teams',
  );

  const table = ctx.wide
    ? pane(
        'Tisch',
        html`<div class="seg small-seg" role="group" aria-label="Tischmodus">${[[true, 'An'], [false, 'Aus']].map(([v, l]) => html`<button data-action="table" data-v="${v}" aria-pressed="${!!s.table === v}">${l}</button>`)}</div>`,
        s.table
          ? html`<p class="note first">${s.seats ? 'Eigene Sitzordnung.' : 'Team 1 unten, dann im Uhrzeigersinn.'} Im Spiel jede Reihe an ihrer Kopfzeile verschieben.</p>${ctx.seatMap}
              ${s.seats ? html`<button class="link" data-action="seats-auto">Sitzordnung automatisch</button>` : ''}`
          : html`<p class="note first">Für ein Gerät, das flach in der Mitte des Tisches liegt.</p>`,
        'pane-table',
      )
    : '';

  const game = pane(
    'Spiel',
    '',
    html`<div class="seg" role="group" aria-label="Spielmodus">
        ${MODES.map(([v, l]) => html`<button data-action="mode" data-v="${v}" aria-pressed="${mode[0] === v}">${l}</button>`)}
      </div>
      <p class="note">${mode[2]}</p>
      <div class="pane-line">
        <span>Ziel<span class="muted small sub">Karten ${coop ? 'gemeinsam' : 'pro Team'}, etwa ${estimateMinutes(coop ? 1 : n, s.target)} Min.</span></span>
        <div class="seg target" role="group" aria-label="Ziel">
          ${[5, 7, 10, 15].map((v) => html`<button data-action="target" data-v="${v}" aria-pressed="${s.target === v}">${v}</button>`)}
        </div>
      </div>`,
    'pane-game',
  );

  const music = pane(
    'Musik',
    html`<span class="small ${short ? 'warn-ink' : 'muted'}">${ctx.poolSize} Songs${short ? ', evtl. zu wenige' : ''}</span>`,
    html`<div class="seg" role="group" aria-label="Sprache">
        ${[['all', 'Alle'], ['de', 'Deutsch'], ['intl', 'International']].map(
          ([v, l]) => html`<button data-action="lang" data-v="${v}" aria-pressed="${s.lang === v}">${l}</button>`,
        )}
      </div>
      <div class="chips genres" role="group" aria-label="Genres">
        <button class="chip" data-action="genre-all" aria-pressed="${!(s.genres || []).length}">Alle</button>
        ${GENRES.map(([g, l]) => {
          const c = ctx.genreCount?.[g] || 0;
          const on = (s.genres || []).includes(g);
          return html`<button class="chip" data-action="genre" data-v="${g}" aria-pressed="${on}" ${!c && !on ? 'disabled' : ''}>${l} <span class="cnt">${c}</span></button>`;
        })}
      </div>
      <div class="more">
        <button class="link" data-action="sheet" data-v="decades">Jahrzehnte: ${decades}</button>
        <button class="link" data-action="sheet" data-v="settings">Regeln anpassen</button>
      </div>`,
    'pane-music',
  );

  const summary = [coop ? 'Alle zusammen' : `${n} ${n === 1 ? 'Team' : 'Teams'}`, mode[1], `Ziel ${s.target}`, `${ctx.poolSize} Songs`].join(' · ');

  return html`${bar(html`<button class="link" data-action="home">Zurück</button>`)}
  <main class="setup-cols">
    <div class="col">${teams}${table}</div>
    <div class="col">${game}${music}</div>
  </main>
  <footer class="setup-foot">
    ${ctx.test
      ? ''
      : html`<div class="seg sound" role="group" aria-label="Ton">
          ${[['preview', 'Vorschau'], ['spotify', 'Spotify']].map(([v, l]) => html`<button data-action="sound" data-v="${v}" aria-pressed="${s.sound === v}">${l}</button>`)}
        </div>`}
    ${!ctx.test && s.sound === 'spotify'
      ? html`<button class="link" data-action="sheet" data-v="spotify">${ctx.canStart ? 'Spotify verbunden' : 'Spotify einrichten'}</button>`
      : ''}
    <span class="summary small muted">${summary}</span>
    <button class="btn primary" data-action="start" ${ctx.canStart ? '' : 'disabled'}>Spiel starten</button>
  </footer>`;
}

function estimateMinutes(teams, target) {
  // Aus der Bot-Simulation: ~1,0 Züge pro Karte und Team, ~55 s pro Zug.
  const turns = Math.max(1, teams) * target * 1.03;
  return Math.max(5, Math.round((turns * 55) / 60 / 5) * 5);
}

function spotifyBox(ctx, spt) {
  if (!spt.loggedIn) {
    return html`<div class="panel">
      <button class="btn primary block" data-action="sp-login">Mit Spotify verbinden</button>
      <p class="note">Nur die Person mit dem Spotify-Konto meldet sich an. Alle spielen auf diesem Gerät.</p>
    </div>`;
  }
  const s = ctx.setup;
  const opts = [];
  if (spt.sdk) opts.push({ id: 'browser', name: 'Dieser Browser', type: 'Hier abspielen' });
  for (const d of spt.devices) opts.push({ id: d.id, name: d.name, type: d.type });
  return html`<div class="panel">
    <div class="row" style="margin-bottom:10px">
      <span class="spacer small">Angemeldet${spt.user ? ' als ' : ''}${spt.user || ''}${spt.premium === false ? ' (kein Premium)' : ''}</span>
      <button class="link" data-action="sp-logout">Abmelden</button>
    </div>
    ${spt.premium === false ? html`<p class="warn">Ganze Songs brauchen Premium. Nimm Vorschau.</p>` : ''}
    <div class="chips" role="group" aria-label="Abspielgerät">
      ${opts.map((o) => html`<button class="chip" data-action="device" data-v="${o.id}" aria-pressed="${s.deviceId === o.id}" title="${o.type}">${o.name}</button>`)}
    </div>
    <div class="row" style="margin-top:10px">
      <span class="spacer note" style="margin:0">${spt.sdk ? 'Oder Spotify auf Handy oder Box öffnen.' : 'Spotify-App auf diesem oder einem anderen Gerät öffnen, dann aktualisieren.'} Handy-Apps zeigen den Titel an: Bildschirm umdrehen.</span>
      <button class="btn" data-action="devices-refresh">Aktualisieren</button>
    </div>
    ${spt.error ? html`<p class="warn">${spt.error}</p>` : ''}
  </div>`;
}

// Joker fuers Raten: alle duerfen raten (Einstellung guessAll) oder nur das Team am Zug.
function guessPanel(g, p) {
  const cur = g.current;
  if (cur.guessed !== null && cur.guessed !== undefined) {
    const who = g.players.find((x) => x.id === cur.guessedBy);
    return html`<p class="note">${who ? (cur.guessJoker ? `${who.name} bekommt einen Joker.` : `${who.name} hat erraten, Joker sind voll.`) : cur.result?.lost ? 'Die Karte ist weg.' : 'Kein Joker.'}
      <button class="link" data-action="guess-undo">Ändern</button></p>`;
  }
  if (g.settings.guessAll !== false && g.players.length > 1) {
    return html`<div class="panel">
      <p class="small" style="margin:0 0 8px">Wer hat Titel und Interpret zuerst genannt? Bekommt 1 Joker.</p>
      <div class="chips">${g.players.map((x) => html`<button class="chip" data-action="guess" data-p="${x.id}">${x.name}</button>`)}<button class="chip" data-action="guess" data-v="no">Niemand</button></div>
    </div>`;
  }
  return html`<div class="panel guess">
    <p>Hat ${p.name} Titel und Interpret genannt?${cur.result?.pending ? ' Sonst ist die Karte weg.' : ''} Die anderen Teams entscheiden.</p>
    <button class="btn" data-action="guess" data-v="no">Nein</button>
    <button class="btn" data-action="guess" data-v="yes">Ja, +1 Joker</button>
  </div>`;
}

// ---------- Spiel ----------
function scores(ctx) {
  const game = ctx.game;
  const many = game.players.length > 4;
  return html`<div class="scores ${many ? 'many' : ''}" role="list">
    ${game.players.map(
      (p, i) => html`<div class="score ${i === game.turn && game.phase !== 'over' ? 'active' : ''}" role="listitem" aria-label="${p.name}: ${p.timeline.length} Karten, ${p.jokers} Joker">
        <div class="name">${avatar(i, photoOf(ctx, game.avatars?.[i]), i === game.turn && game.phase !== 'over' ? 'on' : '')}<span>${p.name}</span></div>
        <div class="row" style="gap:5px"><span class="count num">${p.timeline.length}</span><span class="muted small of">/ ${game.settings.target}</span>
        <span class="spacer"></span>${jokers(p.jokers, game.settings.maxJokers, gained(game, p))}</div>
        ${p.lives != null ? html`<div class="muted small">${p.lives} Leben</div>` : ''}
      </div>`,
    )}
  </div>`;
}

function cardRow(song, extra = '') {
  return html`<div class="card ${extra}">
    <div class="year">${song.year}</div>
    <div class="meta"><div class="t">${song.title}</div><div class="muted">${song.artist}</div></div>
  </div>`;
}

export function dial(ctx) {
  const st = ctx.audioStatus;
  const label = st.loading ? 'Lädt' : st.playing ? 'Pause' : 'Abspielen';
  const holes = Array.from({ length: 49 }, (_, i) => {
    const x = (i % 7) - 3;
    const y = Math.floor(i / 7) - 3;
    if (x * x + y * y > 10) return html`<span style="visibility:hidden"></span>`;
    return html`<span style="--d:${(x * x + y * y) % 7}"></span>`;
  });
  return html`<div class="player">
    <button class="dial ${st.playing ? 'playing' : ''}" data-action="play" aria-label="${label}">
      <span class="holes" aria-hidden="true">${holes}</span>
      <span class="state">${label}</span>
    </button>
  </div>
  ${st.error ? html`<p class="warn" style="text-align:center">${st.error}</p>` : ''}`;
}

export function game(ctx) {
  const g = ctx.game;
  const ui = ctx.ui;
  const p = activePlayer(g);
  const ti = g.turn;
  const S = ctx.songMap;
  const menu = html`<span class="muted small num">Runde ${g.round}</span><button class="link" data-action="menu">Menü</button>`;

  let body;
  if (g.phase === 'listen') {
    body = html`<div class="side">
        <div class="turn-head"><h2>${p.name}</h2><span class="muted small">ist dran</span></div>
        ${ctx.blitz ? html`<div class="blitz-bar" aria-label="Zeit"><i style="animation-duration:${ctx.blitz.total}ms;animation-delay:-${ctx.blitz.total - ctx.blitz.left}ms"></i></div>` : ''}
        ${dial(ctx)}
        <div class="footer-actions stack">
          <button class="btn primary block" data-action="place" ${ui.slot === null ? 'disabled' : ''}>Einordnen</button>
          ${p.jokers > 0 ? html`<button class="link" data-action="skip">Song überspringen (1 Joker)</button>` : ''}
        </div>
      </div>
      <div class="board">
        <div class="eyebrow">Wo gehört der Song hin?</div>
        ${timelineSelect(p.timeline, S, ui.slot, (i) => html`<button class="slot ${ui.slot === i ? 'chosen' : ''}" data-action="slot" data-i="${i}" aria-label="${slotName(p.timeline, S, i)}">${ui.slot === i ? 'hier einordnen' : slotName(p.timeline, S, i)}</button>`)}
      </div>`;
  } else if (g.phase === 'placed') {
    const cands = g.players.map((x, i) => ({ x, i })).filter(({ x }) => canChallenge(g, x.id));
    const free = new Set(freeChallengeSlots(g));
    const labelFor = (i) => {
      if (g.current.slot === i) return { cls: 'taken', text: p.name, color: color(ti) };
      const c = g.current.challenges.find((c) => c.slot === i);
      if (c) {
        const ci = g.players.findIndex((x) => x.id === c.playerId);
        return { cls: 'taken', text: g.players[ci].name, color: color(ci) };
      }
      if (ui.challenger && ui.challengeSlot === i) return { cls: 'chosen', text: 'hier' };
      return null;
    };
    body = html`<div class="side">
      <div class="turn-head"><h2>Einspruch?</h2><span class="muted small">${p.name} hat gesetzt</span></div>
      ${dial(ctx)}
      ${ui.challenger
        ? html`<div class="panel"><b>${g.players.find((x) => x.id === ui.challenger).name}</b>: andere Lücke wählen.</div>`
        : cands.length
          ? html`<div style="margin-bottom:12px">
              <p class="note" style="margin:0 0 8px">Wer widerspricht? Kostet 1 Joker.</p>
              <div class="chips">${cands.map(({ x, i }) => html`<button class="chip" data-action="challenge" data-p="${x.id}">${swatch(i)} ${x.name}</button>`)}</div>
            </div>`
          : html`<p class="note">Kein weiteres Team kann Einspruch einlegen.</p>`}
      <div class="footer-actions stack">
        ${ui.challenger
          ? html`<button class="btn primary block" data-action="challenge-confirm" ${ui.challengeSlot === null ? 'disabled' : ''}>Einspruch einlegen</button>
              <button class="link" data-action="challenge-cancel">Abbrechen</button>`
          : html`<button class="btn primary block" data-action="reveal">Aufdecken</button>
              ${g.current.challenges.length ? '' : html`<button class="link" data-action="unplace">Lücke ändern</button>`}`}
      </div>
      </div>
      <div class="board">
      <div class="eyebrow">Zeitleiste ${p.name}</div>
      ${timelineSelect(p.timeline, S, null, (i) => {
        const l = labelFor(i);
        if (l) return html`<button class="slot ${l.cls}" style="${l.color ? `--team:${l.color}` : ''}" ${ui.challenger && l.cls === 'chosen' ? '' : 'disabled'} data-action="cslot" data-i="${i}">${l.text}</button>`;
        const selectable = ui.challenger && free.has(i);
        return html`<button class="slot" data-action="cslot" data-i="${i}" ${selectable ? '' : 'disabled'} aria-label="${slotName(p.timeline, S, i)}">${selectable ? slotName(p.timeline, S, i) : ''}</button>`;
      })}
      </div>`;
  } else {
    body = revealView(ctx);
  }

  return html`${bar(menu)}
    ${g.finalRound && g.phase !== 'over' ? html`<div class="banner">Letzte Runde. Ein Team hat das Ziel erreicht.</div>` : ''}
    ${scores(ctx)}
    <main class="play">${body}</main>`;
}

// Beschriftung einer Lücke: früher als, zwischen, später als.
function slotName(timeline, S, i) {
  const left = i > 0 ? S[timeline[i - 1]].year : null;
  const right = i < timeline.length ? S[timeline[i]].year : null;
  if (left === null) return `vor ${right}`;
  if (right === null) return `nach ${left}`;
  return `zwischen ${left} und ${right}`;
}

function timelineSelect(timeline, S, chosen, slotFn) {
  const parts = [];
  for (let i = 0; i <= timeline.length; i++) {
    parts.push(slotFn(i));
    if (i < timeline.length) parts.push(cardRow(S[timeline[i]]));
  }
  return html`<div class="timeline">${parts}</div>`;
}

function revealView(ctx) {
  const g = ctx.game;
  const S = ctx.songMap;
  const p = activePlayer(g);
  const cur = g.current;
  const song = S[cur.songId];
  const res = cur.result;
  const to = res.cardTo ? g.players.find((x) => x.id === res.cardTo) : null;
  let verdict;
  if (res.timeout) verdict = html`<p class="verdict bad">Zeit um. Die Karte ist weg.</p>`;
  else if (res.pending) verdict = html`<p class="verdict">Richtig eingeordnet. Die Karte zählt, wenn ${p.name} Titel und Interpret genannt hat.</p>`;
  else if (res.lost) verdict = html`<p class="verdict bad">Richtig eingeordnet, aber ohne Titel und Interpret. Die Karte ist weg.</p>`;
  else if (res.correct) verdict = html`<p class="verdict ok">Richtig. Die Karte bleibt bei ${p.name}.</p>`;
  else if (to) verdict = html`<p class="verdict bad">Falsch. ${to.name} holt die Karte per Einspruch.</p>`;
  else verdict = html`<p class="verdict bad">Falsch. Die Karte ist weg.</p>`;

  // Zeitleiste des Teams am Zug: neue Karte markiert oder als Hinweis, wo sie hingehört haette.
  let tl;
  if (res.correct) {
    tl = p.timeline.map((id) => cardRow(S[id], id === cur.songId ? 'new' : ''));
  } else {
    const rows = [];
    let placedGhost = false;
    const ghost = html`<div class="card" style="border-style:dashed;opacity:.8"><div class="year">${song.year}</div><div class="meta"><div class="t">gehört hierhin</div><div class="muted">${song.title}</div></div></div>`;
    p.timeline.forEach((id, i) => {
      if (!placedGhost && isCorrectSlot(p.timeline, i, song.year, S)) {
        rows.push(ghost);
        placedGhost = true;
      }
      rows.push(cardRow(S[id]));
    });
    if (!placedGhost) rows.push(ghost);
    tl = rows;
  }

  const guessed = cur.guessed;
  const isOver = g.phase === 'over';
  const nextName = isOver ? null : g.players[(g.turn + 1) % g.players.length].name;
  return html`<div class="side">
    <div class="reveal">
      ${song.img || ctx.artFor(song.id) ? html`<img src="${song.img || ctx.artFor(song.id)}" alt="" />` : html`<div class="noart"></div>`}
      <div>
        <div class="big" data-count="${song.year}">${song.year}</div>
        <div class="t">${song.title}</div>
        <div class="muted">${song.artist}</div>
      </div>
    </div>
    ${verdict}
    ${guessPanel(g, p)}
    <div class="footer-actions">
      ${isOver
        ? html`<button class="btn primary block" data-action="results">Ergebnis</button>`
        : html`<button class="btn primary block" data-action="next">Weiter: ${nextName}</button>`}
    </div>
    </div>
    <div class="board">
      <div class="eyebrow" style="margin-top:6px">Zeitleiste ${p.name}</div>
      <div class="timeline cards">${tl}</div>
    </div>`;
}

// ---------- Ende ----------
const listNames = (n) => (n.length < 2 ? n.join('') : `${n.slice(0, -1).join(', ')} und ${n[n.length - 1]}`);

export function over(ctx) {
  const g = ctx.game;
  const S = ctx.songMap;
  const winners = g.players.filter((p) => g.winner.ids.includes(p.id));
  const title =
    g.players.length === 1
      ? `${g.players[0].timeline.length} Karten`
      : winners.length > 1
        ? `Gleichstand: ${listNames(winners.map((w) => w.name))}`
        : `${winners[0].name} gewinnt`;
  const reason = { target: 'Ziel erreicht.', deck: 'Der Stapel ist leer.', lives: 'Keine Leben mehr.', quit: 'Spiel beendet.' }[g.winner.reason] || '';
  return html`${bar('')}
  <main>
    <div class="eyebrow">${reason}</div>
    <h1 style="font-size:36px;margin:6px 0 18px;letter-spacing:-0.03em">${title}</h1>
    <div>
      ${ranking(g).map((p, i) => {
        const idx = g.players.indexOf(p);
        return html`<details class="rank-wrap" style="--i:${i}">
          <summary style="list-style:none;padding:0;color:inherit">
            <div class="rank"><span class="pos">${i + 1}</span><span class="row" style="gap:8px">${swatch(idx)}${p.name} ${jokers(p.jokers, g.settings.maxJokers)}</span><span class="count">${p.timeline.length}</span></div>
          </summary>
          <div class="timeline" style="gap:6px">${p.timeline.map((id) => cardRow(S[id]))}</div>
        </details>`;
      })}
    </div>
    <p class="note">${g.turns} Züge, ${g.round} Runden. Antippen zeigt die Zeitleiste.</p>
  </main>
  <div class="footer-actions stack">
    <button class="btn primary block" data-action="again">Nochmal mit denselben Teams</button>
    <button class="btn block" data-action="home">Startseite</button>
    <div class="row" style="justify-content:center;gap:22px">
      <button class="link" data-action="fix">Korrigieren</button>
      ${ctx.history?.length ? html`<button class="link" data-action="undo">Letzten Schritt zurücknehmen</button>` : ''}
    </div>
  </div>`;
}

// ---------- Overlays ----------
// Korrigieren: Joker, Leben und Karten von Hand richtigstellen
function fixSheet(ctx) {
  const g = ctx.game;
  const S = ctx.songMap;
  const sel = ctx.ui.fixCard;
  const cur = g.current;
  const lost = cur?.result && !g.players.some((p) => p.timeline.includes(cur.songId));
  const step = (action, p, value, min, max) => html`<span class="stepper">
      <button class="icon-btn" data-action="${action}" data-p="${p.id}" data-d="-1" aria-label="weniger" ${value <= min ? 'disabled' : ''}>−</button>
      <span class="num">${value}</span>
      <button class="icon-btn" data-action="${action}" data-p="${p.id}" data-d="1" aria-label="mehr" ${value >= max ? 'disabled' : ''}>+</button>
    </span>`;
  return html`<h2 style="margin-bottom:6px">Korrigieren</h2>
    <p class="note first">Falls sich jemand vertippt hat. Karte antippen, dann entfernen oder einem anderen Team geben.</p>
    ${ctx.history?.length ? html`<button class="btn block" style="margin-top:10px" data-action="undo">Letzten Schritt zurücknehmen</button>` : ''}
    <div class="fix-list">
      ${lost
        ? html`<div class="fix-team">
            <div class="row"><b class="spacer">Aufgedeckt: ${S[cur.songId].year} · ${S[cur.songId].title}</b></div>
            <div class="chips">${g.players.map((p) => html`<button class="chip" data-action="fix-give" data-to="${p.id}" data-id="${cur.songId}">${p.name} bekommt sie</button>`)}</div>
          </div>`
        : ''}
      ${g.players.map(
        (p, i) => html`<div class="fix-team">
          <div class="row">${avatar(i, photoOf(ctx, g.avatars?.[i]))}<b class="spacer">${p.name}</b>
            <span class="small muted">Joker</span>${step('fix-jokers', p, p.jokers, 0, g.settings.maxJokers)}
            ${p.lives != null ? html`<span class="small muted">Leben</span>${step('fix-lives', p, p.lives, 1, 9)}` : ''}
          </div>
          <div class="chips fix-cards">
            ${p.timeline.map((id) => html`<button class="chip" data-action="fix-card" data-p="${p.id}" data-id="${id}" aria-pressed="${sel?.id === id}">${S[id].year} · ${S[id].title}</button>`)}
          </div>
          ${sel && sel.p === p.id
            ? html`<div class="chips fix-act">
                <button class="chip" data-action="fix-remove" data-p="${p.id}" data-id="${sel.id}">Entfernen</button>
                ${g.players.filter((x) => x.id !== p.id).map((x) => html`<button class="chip" data-action="fix-give" data-to="${x.id}" data-id="${sel.id}">Zu ${x.name}</button>`)}
              </div>`
            : ''}
        </div>`,
      )}
    </div>`;
}

export function sheet(ctx) {
  if (!ctx.ui.sheet) return '';
  let inner;
  const s = ctx.setup;
  if (ctx.ui.sheet === 'rules') {
    inner = html`<h2 style="margin-bottom:12px">Regeln</h2>${rulesBody()}`;
  } else if (ctx.ui.sheet === 'spotify') {
    inner = html`<h2 style="margin-bottom:12px">Spotify</h2>
      <p class="note first">Ganze Songs statt 30 Sekunden. Braucht Spotify Premium.</p>
      ${spotifyBox(ctx, ctx.spotify)}`;
  } else if (ctx.ui.sheet === 'decades') {
    inner = html`<h2 style="margin-bottom:12px">Jahrzehnte</h2>
      <div class="chips">
          ${DECADES.map((d) => html`<button class="chip" data-action="decade" data-v="${d}" aria-pressed="${s.decades.includes(d)}">${d === DECADES[0] ? 'bis 50er' : String(d).slice(2) + 'er'}</button>`)}
        </div>
      <p class="note">${ctx.poolSize} Songs im Stapel.</p>`;
  } else if (ctx.ui.sheet === 'settings') {
    inner = html`<h2 style="margin-bottom:12px">Regeln anpassen</h2>
        <div class="stack">
          <div class="row"><span class="spacer">Start-Joker</span>
            <div class="seg" style="width:180px">${[0, 1, 2, 3].map((v) => html`<button data-action="jokers" data-v="${v}" aria-pressed="${s.startJokers === v}">${v}</button>`)}</div>
          </div>
          <div class="row"><span class="spacer">Einspruch</span>
            <div class="seg" style="width:180px">${[[true, 'An'], [false, 'Aus']].map(([v, l]) => html`<button data-action="challenges" data-v="${v}" aria-pressed="${s.challenges === v}">${l}</button>`)}</div>
          </div>
          ${s.mode === 'pro' ? '' : html`<div class="row"><span class="spacer">Joker fürs Raten</span>
            <div class="seg" style="width:240px">${[[true, 'Alle raten'], [false, 'Team am Zug']].map(([v, l]) => html`<button data-action="guess-all" data-v="${v}" aria-pressed="${(s.guessAll !== false) === v}">${l}</button>`)}</div>
          </div>`}
          <div class="row"><span class="spacer">Runde zu Ende spielen</span>
            <div class="seg" style="width:180px">${[[true, 'An'], [false, 'Aus']].map(([v, l]) => html`<button data-action="finish" data-v="${v}" aria-pressed="${s.finishRound === v}">${l}</button>`)}</div>
          </div>
        </div>`;
  } else if (ctx.ui.sheet === 'profiles') {
    const i = ctx.ui.profileFor;
    const team = ctx.setup.teams[i];
    const list = ctx.profiles || [];
    inner = html`<h2 style="margin-bottom:12px">Profil für ${team?.name || `Team ${i + 1}`}</h2>
      <div class="stack">
        ${list.length
          ? list.map(
              (p) => html`<div class="profile-row">
                ${avatar(i, p.photo)}<b class="spacer">${p.name}</b>
                ${ctx.ui.confirmDelete === p.id
                  ? html`<button class="chip" data-action="profile-delete" data-id="${p.id}">Wirklich löschen</button>`
                  : html`<button class="chip" data-action="profile-delete-ask" data-id="${p.id}">Löschen</button>`}
                <button class="chip" data-action="profile-use" data-id="${p.id}" aria-pressed="${team?.profileId === p.id}">Wählen</button>
              </div>`,
            )
          : html`<p class="note" style="margin:0">Noch keine Profile. Profile bleiben auf diesem Gerät gespeichert.</p>`}
        <div class="panel" style="margin:6px 0 0">
          <span class="eyebrow">Neues Profil</span>
          <div class="profile-row" style="margin-top:10px">
            <label class="avatar-btn photo-pick" aria-label="Foto wählen">${avatar(i, ctx.ui.newPhoto, 'big')}<input type="file" accept="image/*" data-input="photo" hidden /></label>
            <input class="field" data-input="profile-name" placeholder="Name" maxlength="20" value="${ctx.ui.newName || ''}" autocomplete="off" />
          </div>
          <p class="note">Auf den Kreis tippen, um ein Foto zu wählen oder aufzunehmen.</p>
          <button class="btn primary block" data-action="profile-save">Speichern und wählen</button>
        </div>
        ${team?.profileId ? html`<button class="btn block" data-action="profile-clear">Ohne Profil</button>` : ''}
      </div>`;
  } else if (ctx.ui.sheet === 'fix' && ctx.game) {
    inner = fixSheet(ctx);
  } else if (ctx.ui.sheet === 'menu') {
    inner = html`<h2 style="margin-bottom:12px">Menü</h2>
      <div class="stack">
        <button class="btn block" data-action="fix">Korrigieren: Joker und Karten</button>
        ${ctx.history?.length ? html`<button class="btn block" data-action="undo">Letzten Schritt zurücknehmen</button>` : ''}
        <button class="btn block" data-action="rules">Regeln</button>
        ${ctx.game?.table ? html`<p class="note" style="margin:0">Sitzordnung: Reihe an ihrer Kopfzeile an die Kante ziehen, an der das Team sitzt.</p>` : ''}
        ${ctx.game?.seats ? html`<button class="btn block" data-action="seats-auto">Sitzordnung automatisch</button>` : ''}
        ${ctx.ui.confirmQuit
          ? html`<button class="btn primary block" data-action="quit">Wirklich beenden</button>`
          : html`<button class="btn block" data-action="quit-ask">Spiel beenden</button>`}
      </div>`;
  }
  return html`<div class="overlay" data-action="close-sheet">
    <div class="sheet" role="dialog" aria-modal="true" data-stop="1">
      ${inner}
      <button class="btn block" style="margin-top:14px" data-action="close-sheet">Schließen</button>
    </div>
  </div>`;
}

export { raw };
