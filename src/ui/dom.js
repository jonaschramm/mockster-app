// Kleine Helfer fuer HTML-Strings mit sicherem Escaping.
const MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => MAP[c]);

// Tagged Template: Werte werden escaped, ausser sie sind mit raw() markiert oder Arrays davon.
const RAW = Symbol('raw');
export const raw = (s) => ({ [RAW]: true, s: String(s) });

export function html(strings, ...values) {
  let out = '';
  strings.forEach((str, i) => {
    out += str;
    if (i < values.length) out += fmt(values[i]);
  });
  return raw(out);
}

function fmt(v) {
  if (v === null || v === undefined || v === false) return '';
  if (Array.isArray(v)) return v.map(fmt).join('');
  if (typeof v === 'object' && v[RAW]) return v.s;
  return esc(v);
}

export const toString = (h) => (h && h[RAW] ? h.s : esc(h));
