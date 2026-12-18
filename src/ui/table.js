// Tischmodus: Das Geraet liegt in der Mitte, jedes Team hat seine Kartenreihe an seiner Kante.
// Winkel a: 0 = untere Kante, dann im Uhrzeigersinn (2 Teams gegenueber, 3 als Dreieck, ...).
// Eine Reihe ist ein Rechteck w x h, um a gedreht, ihre Unterkante zeigt zum Team.

// u: von der Mitte nach aussen (lokal "unten"), v: lokal "rechts" aus Sicht des Teams.
export const dirs = (a) => ({ u: [-Math.sin(a), Math.cos(a)], v: [Math.cos(a), Math.sin(a)] });

// Ecken eines gedrehten Rechtecks (Mitte x, y).
export function corners({ x, y, w, h, a }) {
  const { u, v } = dirs(a);
  const out = [];
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) out.push([x + (sx * w * v[0]) / 2 + (sy * h * u[0]) / 2, y + (sx * w * v[1]) / 2 + (sy * h * u[1]) / 2]);
  return out;
}

// Groesster Abstand d der Reihenmitte von der Bildschirmmitte entlang u, bei dem die Reihe
// noch ganz auf den Bildschirm passt (Rand m). -Infinity, wenn sie nirgends passt.
export function maxOut(a, w, h, W, H, m) {
  const { u, v } = dirs(a);
  let lo = -Infinity;
  let hi = Infinity;
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      const off = [(sx * w * v[0]) / 2 + (sy * h * u[0]) / 2, (sx * w * v[1]) / 2 + (sy * h * u[1]) / 2];
      for (const k of [0, 1]) {
        const L = k === 0 ? W : H;
        const base = L / 2 + off[k];
        if (Math.abs(u[k]) < 1e-9) {
          if (base < m - 1e-6 || base > L - m + 1e-6) return -Infinity;
          continue;
        }
        const d1 = (m - base) / u[k];
        const d2 = (L - m - base) / u[k];
        lo = Math.max(lo, Math.min(d1, d2));
        hi = Math.min(hi, Math.max(d1, d2));
      }
    }
  }
  return hi >= lo ? hi : -Infinity;
}

// Wie weit ragt das quadratische Mittelfeld (Seite C) in Richtung dir, egal zu welchem Team es zeigt?
function centerReach(dir, C, angles) {
  let s = 0;
  for (const b of angles) {
    const { u, v } = dirs(b);
    s = Math.max(s, (C / 2) * (Math.abs(dir[0] * u[0] + dir[1] * u[1]) + Math.abs(dir[0] * v[0] + dir[1] * v[1])));
  }
  return s;
}

// Mindestbreite einer Reihe: bei vielen Teams etwas schmaler.
export const minRow = (n) => (n >= 7 ? 150 : 180);

// Ab 5 Teams: Plaetze reihum an den Kanten (unten, links, oben, rechts = im Uhrzeigersinn),
// verteilt nach Kantenlaenge. Das gibt breitere Reihen als ein Kreis.
function edgeLayout(n, W, H, margin, gap) {
  const short = Math.min(W, H);
  for (let h = Math.round(short * (n <= 6 ? 0.2 : 0.17)); h >= 100; h -= 10) {
    const lenH = W - 2 * (margin + h + gap);
    const lenV = H - 2 * (margin + h + gap);
    const C = Math.min(400, lenH - 2 * gap, lenV - 2 * gap);
    if (C < 210) continue;
    const counts = [1, 1, 1, 1];
    const len = [lenH, lenV, lenH, lenV];
    for (let k = 4; k < n; k++) {
      let best = 0;
      for (let e = 1; e < 4; e++) if (len[e] / (counts[e] + 1) > len[best] / (counts[best] + 1)) best = e;
      counts[best]++;
    }
    const zones = [];
    for (let e = 0; e < 4; e++) {
      const a = (e * Math.PI) / 2;
      const seg = len[e] / counts[e];
      for (let j = 0; j < counts[e]; j++) {
        // Position entlang der Kante im Uhrzeigersinn: unten rechts->links, links unten->oben, ...
        const t = -len[e] / 2 + seg * (j + 0.5);
        const off = margin + h / 2;
        const [x, y] =
          e === 0 ? [W / 2 - t, H - off] : e === 1 ? [off, H / 2 - t] : e === 2 ? [W / 2 + t, off] : [W - off, H / 2 + t];
        zones.push({ a, deg: e * 90, w: Math.floor(seg - gap), h, x, y });
      }
    }
    if (zones.every((z) => z.w >= minRow(n))) return { zones, center: { x: W / 2, y: H / 2, size: C }, depth: h };
  }
  return null;
}

// Anordnung fuer n Teams auf einem Bildschirm W x H. Liefert Reihen und Mittelfeld oder null.
// Bis 4 Teams gleichmaessig im Kreis (gegenueber, Dreieck, alle Kanten), ab 5 reihum an den Kanten.
export function tableLayout(n, W, H, { margin = 14, gap = 14 } = {}) {
  if (n >= 5) return edgeLayout(n, W, H, margin, gap);
  const angles = Array.from({ length: n }, (_, i) => (i * 2 * Math.PI) / n);
  const short = Math.min(W, H);
  const step = (2 * Math.PI) / n;
  const depth0 = Math.round(short * (n <= 2 ? 0.27 : n <= 4 ? 0.23 : n <= 6 ? 0.2 : 0.17));
  const MIN_ROW = minRow(n);
  for (let h = depth0; h >= 100; h -= 10) {
    for (let C = Math.min(400, Math.round(short * 0.4)); C >= 210; C -= 10) {
      const zones = [];
      for (const a of angles) {
        const { u } = dirs(a);
        const reach = centerReach(u, C, angles) + gap;
        const fits = (w) => {
          const d = maxOut(a, w, h, W, H, margin);
          if (!(d > -Infinity) || d - h / 2 < reach) return null;
          if (n >= 3 && w / 2 > (d - h / 2) * Math.tan(step / 2) - gap / 2) return null;
          return d;
        };
        if (fits(MIN_ROW) === null) break;
        let lo = MIN_ROW;
        let hi = Math.max(W, H);
        while (hi - lo > 0.5) {
          const mid = (lo + hi) / 2;
          if (fits(mid) === null) hi = mid;
          else lo = mid;
        }
        const w = Math.floor(lo);
        const d = fits(w);
        zones.push({ a, deg: Math.round((a * 180) / Math.PI * 1000) / 1000, w, h, x: W / 2 + d * u[0], y: H / 2 + d * u[1] });
      }
      if (zones.length === n) return { zones, center: { x: W / 2, y: H / 2, size: C }, depth: h };
    }
  }
  return null;
}

// Linke Kanten von count Karten (Breite cw) in einer Reihe der Breite rowW.
// Passt es nicht nebeneinander, ueberlappen die Karten; die Jahreszahl oben links bleibt sichtbar.
export function rowLayout(count, rowW, cw, { gap = 10, pad = 26 } = {}) {
  if (count <= 0) return [];
  const inner = rowW - 2 * pad;
  const natural = count * cw + (count - 1) * gap;
  if (natural <= inner) {
    const start = pad + (inner - natural) / 2;
    return Array.from({ length: count }, (_, i) => start + i * (cw + gap));
  }
  const stepX = count > 1 ? (inner - cw) / (count - 1) : 0;
  return Array.from({ length: count }, (_, i) => pad + i * stepX);
}

// Mitte der Luecken 0..count (vor, zwischen, nach den Karten).
export function gapCenters(lefts, cw, rowW, { gap = 10, pad = 26 } = {}) {
  const n = lefts.length;
  if (!n) return [rowW / 2];
  const out = [];
  for (let i = 0; i <= n; i++) {
    if (i === 0) out.push(Math.max(pad / 2, lefts[0] - gap / 2 - 6));
    else if (i === n) out.push(Math.min(rowW - pad / 2, lefts[n - 1] + cw + gap / 2 + 6));
    else out.push((lefts[i - 1] + cw + lefts[i]) / 2);
  }
  return out;
}

// Einfuegestelle fuer eine Position x (lokal in der Reihe): Anzahl Karten links davon.
export function insertIndex(lefts, cw, x) {
  let i = 0;
  while (i < lefts.length && lefts[i] + cw / 2 < x) i++;
  return i;
}
