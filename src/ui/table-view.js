// Tischmodus: Kartenreihen an den Kanten, verdeckte Karte in der Mitte.
import { html, raw } from './dom.js';
import { activePlayer, canChallenge, freeChallengeSlots, isCorrectSlot } from '../game/engine.js';
import { tableLayout, rowLayout, gapCenters } from './table.js';
import { color, jokers, gained, avatar, photoOf, clock } from './views.js';

export const HEAD = 40; // Kopfzeile einer Reihe (Name, Punkte, Einspruch)
export const PAD = 10;

// Kartengroesse: so breit, wie die Reihe es erlaubt (mindestens fuer 5 Karten gerechnet),
// zwischen 0,7 und 1,0 der Kartenhoehe. count = Karten in der Reihe einschliesslich der naechsten.
export function cardSize(z, count = 0) {
  const ch = Math.min(230, z.h - HEAD - 2 * PAD);
  const k = Math.max(count, 5);
  const fit = Math.floor((z.w - 2 * PAD - 2 * 26 - (k - 1) * 10) / k);
  return { ch, cw: Math.round(Math.max(ch * 0.7, Math.min(ch, fit))) };
}

// Aufgedeckte Karte wie eine Spielkarte: Cover, Jahr gross, Titel, Interpret.
function front(song, art, { cls = '', left = null, k = '' } = {}) {
  const fresh = /\b(new|ghost)\b/.test(cls);
  return html`<div class="tcard ${cls}" style="${left === null ? '' : `left:${left}px`}" data-k="${k}" data-id="${song.id}">
    ${art ? html`<img class="cv" src="${art}" alt="" loading="lazy" draggable="false" />` : html`<span class="cv none"></span>`}<span class="y" ${fresh ? raw(`data-count="${song.year}"`) : ''}>${song.year}</span><span class="t">${song.title}</span><span class="r">${song.artist}</span>
  </div>`;
}

// Verdeckte Karte: keine Jahreszahl, kein Titel. In der Mitte: antippen = Musik, ziehen = einordnen.
function back({ cls = '', left = null, k = '', drag = false, deg = 0, state = '' } = {}) {
  const attrs = drag ? raw(`data-drag="mystery" data-action="play" role="button" aria-label="${state === 'playing' ? 'Pause' : 'Abspielen'}. Zum Einordnen in die eigene Reihe ziehen."`) : '';
  return html`<div class="tcard back ${cls} ${state}" style="${left === null ? '' : `left:${left}px;`}--deg:${deg}deg" data-k="${k}" data-deg="${deg}" ${cls === 'placed' ? raw('data-id="placed"') : ''} ${attrs}><i></i></div>`;
}

// Joker fuers Raten in der Kopfzeile: alle tippen selbst auf „Erraten“ (wer zuerst war), sonst nur das Team am Zug.
function guessAct(g, p, isTurn) {
  const cur = g.current;
  const full = p.jokers >= g.settings.maxJokers;
  if (cur.guessed !== null && cur.guessed !== undefined) {
    if (cur.guessedBy === p.id) return html`<span class="small strong">${cur.guessJoker ? '+1 Joker' : 'Erraten, Joker voll'}</span><button class="chip" data-action="guess-undo">Rückgängig</button>`;
    return isTurn && !cur.guessedBy ? html`<span class="small muted">${cur.result?.lost ? 'Karte weg' : 'Kein Joker'}</span><button class="chip" data-action="guess-undo">Rückgängig</button>` : '';
  }
  if (g.settings.guessAll !== false && g.players.length > 1) {
    return html`<span class="lbl small">Titel und Interpret zuerst genannt?</span><button class="chip" data-action="guess" data-p="${p.id}">Erraten${full ? '' : ', +1'}</button>`;
  }
  if (!isTurn) return '';
  return html`<span class="lbl small">${cur.result?.pending ? 'Titel und Interpret genannt? Sonst ist die Karte weg.' : 'Titel und Interpret genannt?'}</span><button class="chip" data-action="guess" data-v="no">Nein</button><button class="chip" data-action="guess" data-v="yes">Ja${full ? '' : ', +1'}</button>`;
}

function zoneView(ctx, z, i) {
  const g = ctx.game;
  const S = ctx.songMap;
  const ui = ctx.ui;
  const p = g.players[i];
  const cur = g.current;
  const isTurn = i === g.turn;
  const rowW = z.w - 2 * PAD;
  const tl = p.timeline;
  const revealed = g.phase === 'reveal' || (g.phase === 'over' && cur?.result);

  // Karten der Reihe
  let items = tl.map((id) => ({ song: S[id], cls: revealed && id === cur?.songId ? (cur.result?.pending ? 'new pending' : 'new') : '' }));
  if (isTurn && g.phase === 'placed') items.splice(cur.slot, 0, { back: true, cls: 'placed' });
  if (isTurn && revealed && !cur.result.correct) {
    const song = S[cur.songId];
    let pos = tl.length;
    for (let k = 0; k <= tl.length; k++) if (isCorrectSlot(tl, k, song.year, S)) { pos = k; break; }
    items.splice(pos, 0, { song, cls: 'ghost' });
  }
  // Bei langen Reihen gleich breite Jahresstreifen mit getrennten Trefferflächen.
  const count = items.length + Number(isTurn && g.phase === 'listen');
  const { cw: width, ch } = cardSize(z, count);
  const step = (rowW - 24) / count;
  const dense = count > 1 && step < width * .8;
  const cw = dense ? step : width;
  const pad = dense ? 12 : 26;
  const lefts = rowLayout(items.length, rowW, cw, { pad, gap: dense ? 0 : 10 });
  const centers = gapCenters(lefts, cw, rowW, { pad, gap: dense ? 0 : 10 });
  const stacked = !dense && items.length > 1 && lefts[1] - lefts[0] < cw;
  const cards = items.map((it, k) => (it.back ? back({ cls: it.cls, left: lefts[k], k }) : front(it.song, it.song.img || ctx.artFor(it.song.id), { cls: it.cls, left: lefts[k], k })));

  // Luecken: zum Antippen (Einordnen oder Einspruch) und Markierungen fuer Einsprueche
  let extra = [];
  let target = '';
  if (isTurn && g.phase === 'listen') {
    extra = centers.map((x, k) => html`<button class="gap" data-action="slot" data-i="${k}" style="left:${x}px" aria-label="Lücke ${k + 1}"></button>`);
    target = JSON.stringify({ a: z.a, w: z.w, h: z.h, pad: PAD, rowW, cw, dense, n: tl.length, lefts });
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

  // Kopfzeile: was dieses Team gerade tun kann (zeigt zum Team, also immer lesbar)
  let act = '';
  if (isTurn && g.phase === 'listen') {
    act = html`<span class="lbl small">Karte aus der Mitte hierher ziehen</span>${p.jokers > 0 ? html`<button class="chip" data-action="skip" title="Kostet 1 Joker">Überspringen</button>` : ''}`;
  } else if (isTurn && g.phase === 'placed' && !cur.challenges.length && !ui.challenger) {
    act = html`<button class="chip" data-action="unplace">Zurücknehmen</button>`;
  } else if (g.phase === 'placed' && !isTurn) {
    if (ui.challenger === p.id) act = html`<span class="lbl small">Lücke bei ${activePlayer(g).name} antippen</span><button class="chip" data-action="challenge-cancel">Abbrechen</button>`;
    else if (!ui.challenger && canChallenge(g, p.id)) act = html`<button class="chip" data-action="challenge" data-p="${p.id}" title="Kostet 1 Joker">Einspruch</button>`;
  } else if (revealed) {
    act = guessAct(g, p, isTurn);
  }
  const lives = p.lives != null ? html`<span class="small muted">${p.lives} Leben</span>` : '';
  return html`<section class="zone ${isTurn ? 'turn' : ''}" data-zone="${i}" data-target="${target}"
      style="left:${z.x}px;top:${z.y}px;width:${z.w}px;height:${z.h}px;--a:${z.deg}deg;--team:${color(i)};--cw:${cw}px;--ch:${ch}px;--hit:${Math.min(44, lefts.length > 1 ? lefts[1] - lefts[0] : cw)}px">
    <div class="zone-head">${avatar(i, photoOf(ctx, g.avatars?.[i]), isTurn && g.phase !== 'over' ? 'on' : '')}<b>${p.name}</b><span class="num muted">${tl.length}/${g.settings.target}</span>${jokers(p.jokers, g.settings.maxJokers, gained(g, p))}${lives}<span class="spacer"></span>${act}</div>
    <div class="row ${dense ? 'dense' : ''} ${stacked ? 'stacked' : ''}">${cards}${extra}</div>
  </section>`;
}

// Mitte: runde Scheibe. Der Text steht an jeder belegten Seite einmal, zum Team dort gedreht,
// damit alle ihn lesen koennen. Die Scheibe selbst ist der Knopf fuer den naechsten Schritt.
function centerView(ctx, L) {
  const g = ctx.game;
  const ui = ctx.ui;
  const S = ctx.songMap;
  const p = activePlayer(g);
  const cur = g.current;
  const C = L.center.size;
  const st = ctx.audioStatus;
  const ch = Math.round(C * 0.42);
  const sides = [...new Set(L.zones.map((z) => z.deg))];
  let main;
  let line1;
  let line2;
  let cls = '';

  if (g.phase === 'listen') {
    const state = st.loading ? 'loading' : st.playing ? 'playing' : 'paused';
    main = html`${back({ cls: 'mystery', drag: true, deg: L.zones[g.turn].deg, state })}${clock(ctx.blitz)}`;
    line1 = `${p.name} ist dran${g.finalRound ? ' · letzte Runde' : ''}${ctx.blitz ? ` · ${Math.round(ctx.blitz.total / 1000)} Sekunden` : ''}`;
    line2 = st.error ? 'Ton fehlt · erneut antippen' : st.loading ? 'Song lädt …' : st.playing ? 'In eigene Reihe ziehen' : 'Karte antippen: abspielen';
    if (st.playing) cls = 'playing';
  } else if (g.phase === 'placed') {
    const chal = ui.challenger ? g.players.find((x) => x.id === ui.challenger) : null;
    const anyone = g.players.some((x) => canChallenge(g, x.id));
    main = html`<button class="disc-btn" data-action="reveal" aria-label="Aufdecken" ${chal ? raw('disabled') : ''}>${eye}</button>`;
    line1 = chal ? `${chal.name} wählt eine Lücke` : `${p.name} hat gesetzt`;
    line2 = chal ? `in der Reihe von ${p.name}` : anyone ? 'Einspruch oder aufdecken' : 'Mitte antippen: aufdecken';
  } else {
    const song = S[cur.songId];
    const res = cur.result;
    const to = res.cardTo ? g.players.find((x) => x.id === res.cardTo) : null;
    const art = song.img || ctx.artFor(song.id);
    const isOver = g.phase === 'over';
    main = html`<button class="disc-btn art" data-action="${isOver ? 'results' : 'next'}" aria-label="${isOver ? 'Ergebnis' : 'Weiter'}">${art ? html`<img src="${art}" alt="" />` : ''}<span class="track" style="--deg:${L.zones[g.turn].deg}deg"><strong>${song.title}</strong><span>${song.artist}</span></span></button>`;
    line1 = res.timeout
      ? `Zeit um · ${song.year}`
      : res.pending
        ? `Richtig · ${song.year} · Titel und Interpret?`
        : res.lost
          ? `${song.year} · ohne Titel und Interpret weg`
          : res.correct
            ? `Richtig · ${song.year}`
            : to
              ? `${song.year} · ${to.name} holt die Karte`
              : `Falsch · ${song.year}`;
    line2 = isOver ? 'Ergebnis anzeigen' : `Weiter zu ${g.players[(g.turn + 1) % g.players.length].name}`;
    if (cur.guessed == null && L.zones[g.turn].w <= 562) line2 = 'Titel und Interpret? · ' + (isOver ? 'Ergebnis' : 'Weiter');
    cls = res.pending ? '' : res.correct && !res.lost ? 'ok' : 'bad';
  }
  const labels = sides.map((d) => html`<div class="c-label" style="--s:${d}deg"><b>${line1}</b><span>${line2}</span></div>`);
  return html`<div class="center ${cls}" style="left:${L.center.x}px;top:${L.center.y}px;--c:${C}px;--cw:${Math.round(ch * 0.68)}px;--ch:${ch}px">
    <div class="disc">${main}</div>${labels}
    <button class="c-menu" data-action="menu" aria-label="Menü"><i></i><i></i><i></i></button>
  </div>`;
}

const eye = raw('<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M4 24c5-9 12-14 20-14s15 5 20 14c-5 9-12 14-20 14S9 33 4 24z" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linejoin="round"/><circle cx="24" cy="24" r="6.5" fill="currentColor"/></svg>');

// Ganze Tischansicht; null, wenn der Bildschirm zu klein ist (dann normale Ansicht).
export function tableGame(ctx) {
  const L = tableLayout(ctx.game.players.length, ctx.screen.w, ctx.screen.h, { seats: ctx.game.seats });
  if (!L) return null;
  return html`<div class="stage">${ctx.game.players.map((_, i) => zoneView(ctx, L.zones[i], i))}${centerView(ctx, L)}</div>`;
}

// Sitzplan fuer die Einrichtung: wer an welcher Kante sitzt.
export function seatMap(ctx) {
  const n = ctx.setup.teams.length;
  const W = ctx.screen.w;
  const H = ctx.screen.h;
  const L = tableLayout(n, W, H, { seats: ctx.setup.seats });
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
