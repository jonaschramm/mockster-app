// Alle Bildschirme als reine Render-Funktionen: Kontext rein, HTML raus.
import { html, raw } from './dom.js';
import { DECADES } from '../game/deck.js';
import { activePlayer, canChallenge, freeChallengeSlots, ranking, isCorrectSlot } from '../game/engine.js';

export const TEAM_COLORS = ['#1e6b4f', '#2f5d8a', '#7a3b69', '#b3261e', '#2d7a78', '#5b5b9a', '#6b6a3a', '#3a3a38', '#8a5a8f', '#4f7fa8'];
const MAX_TEAMS = 10;

const color = (i) => TEAM_COLORS[i % TEAM_COLORS.length];
const swatch = (i) => html`<span class="swatch" style="background:${color(i)}" aria-hidden="true"></span>`;
const jokers = (n, max) =>
  html`<span class="jokers" aria-label="${n} Joker">${Array.from({ length: max }, (_, i) => html`<i class="${i < n ? '' : 'off'}"></i>`)}</span>`;

function bar(right = '') {
  return html`<header class="bar">
    <div class="wordmark"><i></i>Mockster</div>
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
      <li>Joker: Jedes Team startet mit 2, höchstens 5. Titel und Interpret richtig genannt: +1 Joker. Für 1 Joker kann das Team am Zug einen Song überspringen.</li>
      <li>Gleiches Jahr zählt auf beiden Seiten als richtig.</li>
      <li>Erreicht ein Team das Ziel, wird die Runde zu Ende gespielt. Es gewinnt, wer dann die meisten Karten hat, bei Gleichstand mehr Joker.</li>
      <li>Tischmodus (iPad oder Laptop): Das Gerät liegt in der Mitte und dreht sich zum Team, das dran ist, bei einem Einspruch zum einsprechenden Team.</li>
    </ol>
  </div>`;
}

// ---------- Start ----------
export function home(ctx) {
  const saved = ctx.saved;
  return html`${bar(html`<button class="link" data-action="rules">Regeln</button>`)}
  <main class="hero">
    ${grille()}
    <h1>Mockster</h1>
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
const sideOf = (t, i) => t.side ?? i % 2;

export function setup(ctx) {
  const s = ctx.setup;
  const n = s.teams.length;
  const tableOn = ctx.wide && s.table;
  return html`${bar(html`<button class="link" data-action="home">Zurück</button>`)}
  <main class="stack" style="gap:0">
    <section class="block" style="border-top:0;padding-top:0">
      <span class="eyebrow">Teams (${n})</span>
      <div class="stack">
        ${s.teams.map(
          (t, i) => html`<div class="team-row">
            ${swatch(i)}
            <input class="field" data-input="team-name" data-i="${i}" value="${t.name}" maxlength="20" aria-label="Name Team ${i + 1}" autocomplete="off" />
            ${tableOn ? html`<button class="chip side-btn" data-action="side" data-i="${i}" aria-label="Team ${i + 1} sitzt ${sideOf(t, i) ? 'gegenüber' : 'hier'}">${sideOf(t, i) ? 'gegenüber' : 'hier'}</button>` : ''}
            <button class="icon-btn" data-action="team-remove" data-i="${i}" aria-label="Team ${i + 1} entfernen" ${n <= 1 ? 'disabled' : ''}>
              <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" stroke-width="1.5"/></svg>
            </button>
          </div>`,
        )}
        <button class="btn" data-action="team-add" ${n >= MAX_TEAMS ? 'disabled' : ''}>Team hinzufügen</button>
        ${n === 1 ? html`<p class="note">Solo: kein Einspruch, nach 3 Fehlern ist Schluss.</p>` : ''}
      </div>
    </section>

    ${ctx.wide
      ? html`<section class="block">
          <div class="row"><span class="spacer">Tischmodus</span>
            <div class="seg" style="width:180px">${[[true, 'An'], [false, 'Aus']].map(([v, l]) => html`<button data-action="table" data-v="${v}" aria-pressed="${!!s.table === v}">${l}</button>`)}</div>
          </div>
          <p class="note">${s.table
            ? 'Das Gerät liegt in der Mitte und dreht sich zum Team, das dran ist. Bei jedem Team wählen: sitzt hier (auf deiner Seite) oder gegenüber.'
            : 'Für ein Gerät, das flach in der Mitte des Tisches liegt.'}</p>
        </section>`
      : ''}

    <section class="block">
      <span class="eyebrow">Ziel: Karten pro Team</span>
      <div class="seg" role="group" aria-label="Ziel">
        ${[5, 7, 10, 15].map((v) => html`<button data-action="target" data-v="${v}" aria-pressed="${s.target === v}">${v}</button>`)}
      </div>
      <p class="note">Etwa ${estimateMinutes(n, s.target)} Minuten.</p>
    </section>

    <section class="block">
      <span class="eyebrow">Musik</span>
      <div class="seg" role="group" aria-label="Sprache">
        ${[['all', 'Alle'], ['de', 'Deutsch'], ['intl', 'International']].map(
          ([v, l]) => html`<button data-action="lang" data-v="${v}" aria-pressed="${s.lang === v}">${l}</button>`,
        )}
      </div>
      <details ${s.decades.length !== DECADES.length ? 'open' : ''}>
        <summary>Jahrzehnte</summary>
        <div class="chips">
          ${DECADES.map((d) => html`<button class="chip" data-action="decade" data-v="${d}" aria-pressed="${s.decades.includes(d)}">${String(d).slice(2)}er</button>`)}
        </div>
      </details>
      <p class="note ${ctx.poolSize < n * s.target + 10 ? 'warn' : ''}">${ctx.poolSize} Songs im Stapel${ctx.poolSize < n * s.target + 10 ? '. Das reicht evtl. nicht bis zum Ziel.' : '.'}</p>
    </section>

    ${ctx.test ? '' : soundSection(ctx)}

    <section class="block">
      <details>
        <summary>Regeln anpassen</summary>
        <div class="stack">
          <div class="row"><span class="spacer">Start-Joker</span>
            <div class="seg" style="width:180px">${[0, 1, 2, 3].map((v) => html`<button data-action="jokers" data-v="${v}" aria-pressed="${s.startJokers === v}">${v}</button>`)}</div>
          </div>
          <div class="row"><span class="spacer">Einspruch</span>
            <div class="seg" style="width:180px">${[[true, 'An'], [false, 'Aus']].map(([v, l]) => html`<button data-action="challenges" data-v="${v}" aria-pressed="${s.challenges === v}">${l}</button>`)}</div>
          </div>
          <div class="row"><span class="spacer">Runde zu Ende spielen</span>
            <div class="seg" style="width:180px">${[[true, 'An'], [false, 'Aus']].map(([v, l]) => html`<button data-action="finish" data-v="${v}" aria-pressed="${s.finishRound === v}">${l}</button>`)}</div>
          </div>
        </div>
      </details>
    </section>
  </main>
  <div class="footer-actions">
    <button class="btn primary block" data-action="start" ${ctx.canStart ? '' : 'disabled'}>Spiel starten</button>
  </div>`;
}

function estimateMinutes(teams, target) {
  // Aus der Bot-Simulation: ~1,0 Züge pro Karte und Team, ~55 s pro Zug.
  const turns = Math.max(1, teams) * target * 1.03;
  return Math.max(5, Math.round((turns * 55) / 60 / 5) * 5);
}

function soundSection(ctx) {
  const s = ctx.setup;
  const spt = ctx.spotify;
  return html`<section class="block">
    <span class="eyebrow">Ton</span>
    <div class="stack">
      <button class="option" data-action="sound" data-v="preview" aria-pressed="${s.sound === 'preview'}">
        <span class="dot"></span><span><b>Vorschau</b><span class="muted small">30 Sekunden pro Song, ohne Konto. Läuft überall.</span></span>
      </button>
      <button class="option" data-action="sound" data-v="spotify" aria-pressed="${s.sound === 'spotify'}">
        <span class="dot"></span><span><b>Spotify</b><span class="muted small">Ganze Songs. Braucht Spotify Premium.</span></span>
      </button>
      ${s.sound === 'spotify' ? spotifyBox(ctx, spt) : ''}
    </div>
  </section>`;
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
    <div class="stack">
      ${opts.map(
        (o) => html`<button class="option" data-action="device" data-v="${o.id}" aria-pressed="${s.deviceId === o.id}">
          <span class="dot"></span><span><b>${o.name}</b><span class="muted small">${o.type}</span></span>
        </button>`,
      )}
    </div>
    <div class="row" style="margin-top:10px">
      <span class="spacer note" style="margin:0">${spt.sdk ? 'Oder Spotify auf Handy oder Box öffnen.' : 'Spotify-App auf diesem oder einem anderen Gerät öffnen, dann aktualisieren.'} Handy-Apps zeigen den Titel an: Bildschirm umdrehen.</span>
      <button class="btn" data-action="devices-refresh">Aktualisieren</button>
    </div>
    ${spt.error ? html`<p class="warn">${spt.error}</p>` : ''}
  </div>`;
}

// ---------- Spiel ----------
function scores(game) {
  const many = game.players.length > 4;
  return html`<div class="scores ${many ? 'many' : ''}" role="list">
    ${game.players.map(
      (p, i) => html`<div class="score ${i === game.turn && game.phase !== 'over' ? 'active' : ''}" role="listitem" aria-label="${p.name}: ${p.timeline.length} Karten, ${p.jokers} Joker">
        <div class="name">${swatch(i)}<span>${p.name}</span></div>
        <div class="row" style="gap:5px"><span class="count num">${p.timeline.length}</span><span class="muted small of">/ ${game.settings.target}</span>
        <span class="spacer"></span>${jokers(p.jokers, game.settings.maxJokers)}</div>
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

function dial(ctx) {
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
    ${scores(g)}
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
  if (res.correct) verdict = html`<p class="verdict ok">Richtig. Die Karte bleibt bei ${p.name}.</p>`;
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
        <div class="big">${song.year}</div>
        <div class="t">${song.title}</div>
        <div class="muted">${song.artist}</div>
      </div>
    </div>
    ${verdict}
    ${guessed === null || guessed === undefined
      ? html`<div class="panel guess">
          <p>Hat ${p.name} Titel und Interpret genannt? Die anderen Teams entscheiden.</p>
          <button class="btn" data-action="guess" data-v="no">Nein</button>
          <button class="btn" data-action="guess" data-v="yes">Ja, +1 Joker</button>
        </div>`
      : html`<p class="note">${guessed ? `${p.name} bekommt einen Joker.` : 'Kein Joker.'}</p>`}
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
        return html`<details class="rank-wrap">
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
  </div>`;
}

// ---------- Overlays ----------
export function sheet(ctx) {
  if (!ctx.ui.sheet) return '';
  let inner;
  if (ctx.ui.sheet === 'rules') {
    inner = html`<h2 style="margin-bottom:12px">Regeln</h2>${rulesBody()}`;
  } else if (ctx.ui.sheet === 'menu') {
    inner = html`<h2 style="margin-bottom:12px">Menü</h2>
      <div class="stack">
        <button class="btn block" data-action="rules">Regeln</button>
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
