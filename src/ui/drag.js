// Tischmodus: verdeckte Karte aus der Mitte in die eigene Reihe ziehen. Loslassen legt sie fest.
import { rowLayout, insertIndex } from './table.js';

export function enableDrag(root, { start, drop }) {
  root.addEventListener('pointerdown', (ev) => {
    const card = ev.target.closest('[data-drag="mystery"]');
    if (!card || (ev.pointerType === 'mouse' && ev.button !== 0)) return;
    const zone = root.querySelector('.zone[data-target^="{"]');
    if (!zone) return;
    ev.preventDefault();
    start();

    const info = JSON.parse(zone.dataset.target);
    const row = zone.querySelector('.row');
    const els = [...row.querySelectorAll('.tcard[data-k]')];
    const r = zone.getBoundingClientRect();
    const zx = r.left + r.width / 2;
    const zy = r.top + r.height / 2;
    const u = [-Math.sin(info.a), Math.cos(info.a)];
    const v = [Math.cos(info.a), Math.sin(info.a)];
    const wider = rowLayout(info.n + 1, info.rowW, info.cw);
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
      const inside = lx > -90 && lx < info.rowW + 90 && ly > -110 && ly < info.h + 70;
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
    move(ev.clientX, ev.clientY);

    const onMove = (e) => {
      if (e.pointerId === ev.pointerId) move(e.clientX, e.clientY);
    };
    const onUp = (e) => {
      if (e.pointerId !== ev.pointerId) return;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      fl.remove();
      ghost.remove();
      card.classList.remove('lifted');
      zone.classList.remove('dropping');
      drop(e.type === 'pointerup' ? idx : null);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  });
}
