// Tischmodus: Kartenreihen an den Kanten, verdeckte Karte in der Mitte.
import { html, raw } from './dom.js';
import { activePlayer, canChallenge, freeChallengeSlots, isCorrectSlot } from '../game/engine.js';
import { tableLayout, rowLayout, gapCenters } from './table.js';
import { color, swatch, jokers, dial } from './views.js';

export const HEAD = 40; // Kopfzeile einer Reihe (Name, Punkte, Einspruch)
export const PAD = 10;

export function cardSize(z) {
  const ch = Math.min(210, z.h - HEAD - 2 * PAD);
  return { ch, cw: Math.round(ch * 0.68) };
}

// Aufgedeckte Karte: Jahr gross, darunter Titel und Interpret.
function front(song, { cls = '', left = null, k = '' } = {}) {
  return html`<div class="tcard ${cls}" style="${left === null ? '' : `left:${left}px`}" data-k="${k}">
    <span class="y">${song.year}</span><span class="t">${song.title}</span><span class="r">${song.artist}</span>
  </div>`;
}

// Verdeckte Karte: keine Jahreszahl, kein Titel.
function back({ cls = '', left = null, k = '', drag = false, deg = 0 } = {}) {
  return html`<div class="tcard back ${cls}" style="${left === null ? '' : `left:${left}px`}" data-k="${k}" data-deg="${deg}" ${drag ? raw('data-drag="mystery" aria-label="Verdeckte Karte, in die eigene Reihe ziehen"') : ''}><i></i></div>`;
}

function zoneView(ctx, z, i) {
  const g = ctx.game;
  const S = ctx.songMap;
  const ui = ctx.ui;
  const p = g.players[i];
  const cur = g.current;
  const isTurn = i === g.turn;
  const { cw, ch } = cardSize(z);
  const rowW = z.w - 2 * PAD;
  const tl = p.timeline;
  const revealed = g.phase === 'reveal' || (g.phase === 'over' && cur?.result);

  // Karten der Reihe
  let items = tl.map((id) => ({ song: S[id], cls: revealed && id === cur?.songId ? 'new' : '' }));
  if (isTurn && g.phase === 'placed') items.splice(cur.slot, 0, { back: true, cls: 'placed' });
  if (isTurn && revealed && !cur.result.correct) {
    const song = S[cur.songId];
    let pos = tl.length;
    for (let k = 0; k <= tl.length; k++) if (isCorrectSlot(tl, k, song.year, S)) { pos = k; break; }
    items.splice(pos, 0, { song, cls: 'ghost' });
  }
  const lefts = rowLayout(items.length, rowW, cw);
  const centers = gapCenters(lefts, cw, rowW);
  const stacked = items.length > 1 && lefts[1] - lefts[0] < cw;
  const cards = items.map((it, k) => (it.back ? back({ cls: it.cls, left: lefts[k], k }) : front(it.song, { cls: it.cls, left: lefts[k], k })));

  // Luecken: zum Antippen (Einordnen oder Einspruch) und Markierungen fuer Einsprueche
  let extra = [];
  let target = '';
  if (isTurn && g.phase === 'listen') {
    extra = centers.map((x, k) => html`<button class="gap" data-action="slot" data-i="${k}" style="left:${x}px" aria-label="Lücke ${k + 1}"></button>`);
    target = JSON.stringify({ a: z.a, w: z.w, h: z.h, pad: PAD, rowW, cw, n: tl.length, lefts });
  } else if (isTurn && g.phase === 'placed') {
    // Luecke s der Zeitleiste -> Position in der Reihe mit der gesetzten Karte
    const at = (s) => (s < cur.slot ? centers[s] : centers[s + 1]);
    extra = cur.challenges.map((c) => {
      const ci = g.players.findIndex((x) => x.id === c.playerId);
      return html`<div class="cmark" style="left:${at(c.slot)}px;--c:${color(ci)}"><span>${g.players[ci].name}</span></div>`;
    });
    if (ui.challenger) {
      const ci = g.players.findIndex((x) => x.id === ui.challenger);
      extra = extra.concat(freeChallengeSlots(g).map((s) => html`<button class="gap pick" data-action="cslot" data-i="${s}" style="left:${at(s)}px;--c:${color(ci)}" aria-label="Lücke ${s + 1}"></button>`));
    }
  }

  // Kopfzeile
  let act = '';
  if (g.phase === 'placed' && !isTurn) {
    if (ui.challenger === p.id) act = html`<span class="small">Lücke bei ${activePlayer(g).name} antippen</span><button class="chip" data-action="challenge-cancel">Abbrechen</button>`;
    else if (!ui.challenger && canChallenge(g, p.id)) act = html`<button class="chip" data-action="challenge" data-p="${p.id}">Einspruch</button>`;
  }
  const lives = p.lives != null ? html`<span class="small muted">${p.lives} Leben</span>` : '';
  return html`<section class="zone ${isTurn ? 'turn' : ''}" data-zone="${i}" data-target="${target}"
      style="left:${z.x}px;top:${z.y}px;width:${z.w}px;height:${z.h}px;--a:${z.deg}deg;--team:${color(i)};--cw:${cw}px;--ch:${ch}px">
    <div class="zone-head">${swatch(i)}<b>${p.name}</b><span class="num muted">${tl.length}/${g.settings.target}</span>${jokers(p.jokers, g.settings.maxJokers)}${lives}<span class="spacer"></span>${act}</div>
    <div class="row ${stacked ? 'stacked' : ''}">${cards}${extra}</div>
  </section>`;
}

function centerView(ctx, L) {
  const g = ctx.game;
  const ui = ctx.ui;
  const S = ctx.songMap;
  const p = activePlayer(g);
  const cur = g.current;
  const C = L.center.size;
  // Die Mitte zeigt zum Team am Zug, bei einem Einspruch zum einsprechenden Team.
  const ci = ui.challenger ? g.players.findIndex((x) => x.id === ui.challenger) : g.turn;
  const deg = L.zones[ci].deg;
  const menu = html`<button class="link" data-action="menu">Menü</button>`;
  const ch = Math.round(C * 0.42);
  const sizes = `--c:${C}px;--cw:${Math.round(ch * 0.68)}px;--ch:${ch}px`;
  let body;

  if (g.phase === 'listen') {
    body = html`
      <div class="c-head">${swatch(g.turn)}<b>${p.name}</b><span class="muted">ist dran</span><span class="spacer"></span>${menu}</div>
      ${g.finalRound ? html`<div class="c-note">Letzte Runde</div>` : ''}
      <div class="c-main">${back({ cls: 'mystery', drag: true, deg })}${dial(ctx)}</div>
      <p class="c-hint">Hören, dann die Karte in deine Reihe ziehen.</p>
      ${p.jokers > 0 ? html`<button class="link" data-action="skip">Song überspringen (1 Joker)</button>` : ''}`;
  } else if (g.phase === 'placed') {
    const chal = ui.challenger ? g.players.find((x) => x.id === ui.challenger) : null;
    const anyone = g.players.some((x) => canChallenge(g, x.id));
    body = html`
      <div class="c-head">${swatch(g.turn)}<b>${p.name}</b><span class="muted">hat gesetzt</span><span class="spacer"></span>${menu}</div>
      <div class="c-main">${dial(ctx)}
        <p class="c-text">${chal
          ? html`<b>${chal.name}</b>: Lücke in der Reihe von ${p.name} antippen.`
          : anyone
            ? 'Einspruch? Andere Teams tippen in ihrer Reihe auf „Einspruch“. Kostet 1 Joker.'
            : 'Kein Team kann Einspruch einlegen.'}</p>
      </div>
      <div class="c-actions">${chal
        ? html`<button class="btn block" data-action="challenge-cancel">Abbrechen</button>`
        : html`<button class="btn primary block" data-action="reveal">Aufdecken</button>
            ${cur.challenges.length ? '' : html`<button class="link" data-action="unplace">Karte zurücknehmen</button>`}`}</div>`;
  } else {
    const song = S[cur.songId];
    const res = cur.result;
    const to = res.cardTo ? g.players.find((x) => x.id === res.cardTo) : null;
    const verdict = res.correct
      ? html`<p class="verdict ok">Richtig.</p>`
      : to
        ? html`<p class="verdict bad">Falsch. ${to.name} holt die Karte.</p>`
        : html`<p class="verdict bad">Falsch. Die Karte ist weg.</p>`;
    const art = song.img || ctx.artFor(song.id);
    const guess =
      cur.guessed === null || cur.guessed === undefined
        ? html`<p class="small">Hat ${p.name} Titel und Interpret genannt?</p>
            <div class="c-two"><button class="btn" data-action="guess" data-v="no">Nein</button><button class="btn" data-action="guess" data-v="yes">Ja, +1 Joker</button></div>`
        : html`<p class="small muted">${cur.guessed ? `${p.name} bekommt einen Joker.` : 'Kein Joker.'}</p>`;
    const isOver = g.phase === 'over';
    body = html`
      <div class="c-head">${swatch(g.turn)}<b>${p.name}</b><span class="spacer"></span>${menu}</div>
      <div class="c-reveal">
        <div class="tcard big">${art ? html`<img src="${art}" alt="" />` : html`<div class="noart"></div>`}<span class="y">${song.year}</span><span class="t">${song.title}</span><span class="r">${song.artist}</span></div>
        <div class="c-side">${verdict}${guess}</div>
      </div>
      <div class="c-actions">${isOver
        ? html`<button class="btn primary block" data-action="results">Ergebnis</button>`
        : html`<button class="btn primary block" data-action="next">Weiter: ${g.players[(g.turn + 1) % g.players.length].name}</button>`}</div>`;
  }
  return html`<div class="center" style="left:${L.center.x}px;top:${L.center.y}px;width:${C}px;height:${C}px;--a:${deg}deg;${sizes}">${body}</div>`;
}

// Ganze Tischansicht; null, wenn der Bildschirm zu klein ist (dann normale Ansicht).
export function tableGame(ctx) {
  const L = tableLayout(ctx.game.players.length, ctx.screen.w, ctx.screen.h);
  if (!L) return null;
  return html`<div class="stage">${ctx.game.players.map((_, i) => zoneView(ctx, L.zones[i], i))}${centerView(ctx, L)}</div>`;
}

// Sitzplan fuer die Einrichtung: wer an welcher Kante sitzt.
export function seatMap(ctx) {
  const n = ctx.setup.teams.length;
  const W = ctx.screen.w;
  const H = ctx.screen.h;
  const L = tableLayout(n, W, H);
  if (!L) return '';
  return html`<svg class="seatmap" viewBox="0 0 ${W} ${H}" role="img" aria-label="Sitzplan">
    <rect x="4" y="4" width="${W - 8}" height="${H - 8}" rx="48" fill="none" stroke="currentColor" stroke-width="6" opacity=".35" />
    <rect x="${W / 2 - L.center.size / 2}" y="${H / 2 - L.center.size / 2}" width="${L.center.size}" height="${L.center.size}" rx="28" fill="currentColor" opacity=".08" />
    ${L.zones.map(
      (z, i) => html`<g transform="translate(${z.x} ${z.y}) rotate(${z.deg})">
        <rect x="${-z.w / 2}" y="${-z.h / 2}" width="${z.w}" height="${z.h}" rx="22" fill="${color(i)}" />
        <text y="${z.h * 0.14}" text-anchor="middle" font-size="${Math.min(70, z.h * 0.32)}" font-weight="600" fill="#fff">${(ctx.setup.teams[i].name || `Team ${i + 1}`).slice(0, 12)}</text>
      </g>`,
    )}
  </svg>`;
}
