// Reads CSV text. No imports: the picker page, the G2G page, and WikiTree+ lookups all use it.

/** CSV text: ";" between values by default (WikiTree+), or any separator; quoted values may hold line breaks. Returns rows of text. */
export function parseCsv(text, sep = ';') {
  const rows = [];
  let row = [];
  let cur = '';
  let quoted = false;
  const src = String(text || '');
  for (let i = 0; i < src.length; i += 1) {
    const c = src[i];
    if (quoted) {
      if (c === '"') {
        if (src[i + 1] === '"') { cur += '"'; i += 1; } else quoted = false;
      } else cur += c;
    } else if (c === '"') quoted = true;
    else if (c === sep) { row.push(cur); cur = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i += 1;
      row.push(cur);
      rows.push(row);
      row = [];
      cur = '';
    } else cur += c;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows;
}
