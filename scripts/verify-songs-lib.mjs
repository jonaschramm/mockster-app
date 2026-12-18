// Gemeinsame Normalisierung fuer Titel und Interpreten.
export function norm(s) {
  return String(s)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ß/g, 'ss')
    .replace(/\s*[-–]\s*(\d{4}\s*)?(remaster(ed)?|digital(ly)? remaster(ed)?|mono|stereo|single version|radio edit|original mix|edit)[^]*$/i, '')
    .replace(/\s*[([](feat\.?|ft\.?|with|remaster(ed)?|\d{4} remaster|single version|radio edit|mono|stereo|from)[^)\]]*[)\]]/gi, '')
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}
