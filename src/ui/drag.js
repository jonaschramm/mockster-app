// Tischmodus: verdeckte Karte aus der Mitte in die eigene Reihe ziehen. Loslassen legt sie fest.
import { rowLayout, insertIndex } from './table.js';

export function enableDrag(root, { start, release, drop }) {
  root.addEventListener('pointerdown', (ev) => {
    const card = ev.target.closest('[data-drag="mystery"]');
    if (!card || !ev.isPrimary || (ev.pointerType === 'mouse' && ev.button !== 0)) return;
    const zone = root.querySelector('.zone[data-target^="{"]');
    if (!zone) return;
    ev.preventDefault();
    start();
    // Erst ab 8 px Bewegung ist es ein Ziehen, sonst ein Antippen (Klick: Musik an/aus).
    const sx = ev.clientX;
    const sy = ev.clientY;
    const wait = (e) => {
      if (e.pointerId !== ev.pointerId || Math.hypot(e.clientX - sx, e.clientY - sy) < 8) return;
      stopWait();
      begin(e);
    };
    const stopWait = (e) => {
      if (e && e.pointerId !== ev.pointerId) return;
      window.removeEventListener('pointermove', wait);
      window.removeEventListener('pointerup', stopWait);
      window.removeEventListener('pointercancel', stopWait);
      if (e) release();
    };
    window.addEventListener('pointermove', wait);
    window.addEventListener('pointerup', stopWait);
    window.addEventListener('pointercancel', stopWait);

    const begin = (e0) => {
      const info = JSON.parse(zone.dataset.target);
      const row = zone.querySelector('.row');
      const els = [...row.querySelectorAll('.tcard[data-k]')];
      const r = zone.getBoundingClientRect();
      const zx = r.left + r.width / 2;
      const zy = r.top + r.height / 2;
      const u = [-Math.sin(info.a), Math.cos(info.a)];
      const v = [Math.cos(info.a), Math.sin(info.a)];
      const wider = rowLayout(info.n + 1, info.rowW, info.cw, info.dense ? { pad: 12, gap: 0 } : {});
      const deg = Number(card.dataset.deg || 0);
      const w = card.offsetWidth;
      const h = card.offsetHeight;

      // Schwebende Kopie folgt dem Finger, die Lücke öffnet sich in der Reihe.
      const fl = card.cloneNode(true);
      fl.removeAttribute('data-drag');
      fl.classList.add('floating');
      fl.style.width = `${w}px`;
      fl.style.height = `${h}px`;
      document.body.appendChild(fl);
      card.classList.add('lifted');
      const ghost = document.createElement('div');
      ghost.className = 'tcard slot-ghost';

      let idx = null;
      const move = (x, y) => {
        fl.style.transform = `translate(${x - w / 2}px, ${y - h / 2}px) rotate(${deg}deg) scale(1.06)`;
        const dx = x - zx;
        const dy = y - zy;
        const lx = dx * v[0] + dy * v[1] + info.w / 2 - info.pad;
        const ly = dx * u[0] + dy * u[1] + info.h / 2;
        const inside = lx >= -info.pad && lx <= info.rowW + info.pad && ly >= 0 && ly <= info.h;
        const next = inside ? insertIndex(info.lefts, info.cw, lx) : null;
        if (next === idx) return;
        idx = next;
        zone.classList.toggle('dropping', idx !== null);
        if (idx === null) {
          ghost.remove();
          els.forEach((el, k) => (el.style.left = `${info.lefts[k]}px`));
          return;
        }
        els.forEach((el, k) => (el.style.left = `${wider[k < idx ? k : k + 1]}px`));
        ghost.style.left = `${wider[idx]}px`;
        if (!ghost.parentNode) row.appendChild(ghost);
      };

      const onMove = (e) => {
        if (e.pointerId === ev.pointerId) move(e.clientX, e.clientY);
      };
      const onUp = (e) => {
        if (e.pointerId !== ev.pointerId) return;
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        if (e.type === 'pointerup') move(e.clientX, e.clientY);
        fl.remove();
        ghost.remove();
        card.classList.remove('lifted');
        zone.classList.remove('dropping');
        // Nur den vom Ziehen erzeugten Klick abfangen, nie die nächste Berührung.
        if (e.type === 'pointerup') {
          const guard = new AbortController();
          const opts = { capture: true, signal: guard.signal };
          window.addEventListener('pointerdown', () => guard.abort(), opts);
          window.addEventListener('click', (click) => {
            click.stopPropagation();
            click.preventDefault();
            guard.abort();
          }, opts);
          setTimeout(() => guard.abort(), 400);
        }
        drop(e.type === 'pointerup' ? idx : null);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
      move(e0.clientX, e0.clientY);
    };
  });
}

// Sitzordnung: eine Reihe an ihrer Kopfzeile an eine andere Kante oder Stelle ziehen.
// Knoepfe in der Kopfzeile bleiben Knoepfe; erst ab 12 px Bewegung wird verschoben.
export function enableSeatDrag(root, { start, drop }) {
  root.addEventListener('pointerdown', (ev) => {
    const head = ev.target.closest('.zone-head');
    if (!head || ev.target.closest('button') || (ev.pointerType === 'mouse' && ev.button !== 0)) return;
    const zone = head.closest('.zone');
    const i = Number(zone.dataset.zone);
    const sx = ev.clientX;
    const sy = ev.clientY;
    let moving = false;
    const onMove = (e) => {
      if (e.pointerId !== ev.pointerId) return;
      const dx = e.clientX - sx;
      const dy = e.clientY - sy;
      if (!moving) {
        if (Math.hypot(dx, dy) < 12) return;
        moving = true;
        start();
        zone.classList.add('moving');
      }
      zone.style.translate = `${dx}px ${dy}px`;
    };
    const onUp = (e) => {
      if (e.pointerId !== ev.pointerId) return;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      if (!moving) return;
      zone.classList.remove('moving');
      zone.style.translate = '';
      const swallow = (c) => {
        c.stopPropagation();
        c.preventDefault();
      };
      window.addEventListener('click', swallow, { capture: true, once: true });
      setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 400);
      drop(e.type === 'pointerup' ? { i, x: e.clientX, y: e.clientY } : null);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  });
}
