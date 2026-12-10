// G2G is a WYSIWYG editor (Question2Answer), so a post has to be pasted as formatted text, not as Markdown symbols. The
// templates write a small Markdown-like source: "## " headings, "![alt](address)" pictures, paragraphs, "* " bullets, and
// [text](address) links. This turns the source into HTML (for the clipboard), plain text (the fallback), and page elements
// (the preview). Adapted from the Challenge Kit's richtext.js (robinson27225/challenge-kit). No innerHTML is used for the preview.

const LINK = /\[([^\]]+)\]\(([^)\s]+)\)/g;
const BARE_URL = /https?:\/\/[^\s<>]+/g;
const IMAGE = /^!\[([^\]]*)\]\(([^)\s]+)\)$/;
// A picture at the start of a paragraph, floated to the right of it: "![description](address){right} The paragraph's words."
const FLOAT_IMAGE = /^!\[([^\]]*)\]\(([^)\s]+)\)\{right\}\s*(.*)$/;
/** The width, in pixels, of a picture that sits beside a paragraph. */
export const FLOAT_WIDTH = 250;

function autolink(text) {
  const parts = [];
  let last = 0;
  for (const m of text.matchAll(BARE_URL)) {
    const url = m[0].replace(/[.,;:!?)]+$/, '');
    if (m.index > last) parts.push({ text: text.slice(last, m.index) });
    parts.push({ text: url, href: url });
    last = m.index + url.length;
  }
  if (last < text.length) parts.push({ text: text.slice(last) });
  return parts;
}

/** "text with [a link](https://x.y) in it" -> parts. Bare web addresses become links too. */
export function inline(source) {
  const parts = [];
  let last = 0;
  for (const m of source.matchAll(LINK)) {
    if (m.index > last) parts.push(...autolink(source.slice(last, m.index)));
    parts.push({ text: m[1], href: m[2] });
    last = m.index + m[0].length;
  }
  if (last < source.length) parts.push(...autolink(source.slice(last)));
  return parts;
}

/** Source -> blocks: { type: 'h', level, parts }, { type: 'img', alt, src }, { type: 'p', parts, float? }, { type: 'ul', items: [{ parts }] }. A paragraph's `float` is a picture to the right of its words. */
export function parse(source) {
  const blocks = [];
  let list = null;
  for (const raw of String(source).replace(/\r\n/g, '\n').split('\n')) {
    const line = raw.replace(/\s+$/, '');
    if (!line.trim()) { list = null; continue; }
    const heading = line.match(/^(#{2,3}) (.*)$/);
    const image = line.trim().match(IMAGE);
    const floated = line.trim().match(FLOAT_IMAGE);
    const bullet = line.match(/^[*•] (.*)$/);
    if (heading) { list = null; blocks.push({ type: 'h', level: heading[1].length, parts: inline(heading[2].trim()) }); }
    else if (image) { list = null; blocks.push({ type: 'img', alt: image[1], src: image[2] }); }
    else if (floated) { list = null; blocks.push({ type: 'p', parts: inline(floated[3].trim()), float: { alt: floated[1], src: floated[2] } }); }
    else if (bullet) {
      if (!list) { list = { type: 'ul', items: [] }; blocks.push(list); }
      list.items.push({ parts: inline(bullet[1].trim()) });
    } else { list = null; blocks.push({ type: 'p', parts: inline(line.trim()) }); }
  }
  return blocks;
}

const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const partsHtml = (parts) => parts.map((p) => (p.href ? `<a href="${esc(p.href)}">${esc(p.text)}</a>` : esc(p.text))).join('');
// G2G's own posts center their headings and picture, so the pasted HTML does too.
const CENTER = ' style="text-align:center"';

export function toHtml(source) {
  return parse(source).map((b) => {
    if (b.type === 'h') return `<h${b.level}${CENTER}>${partsHtml(b.parts)}</h${b.level}>`;
    if (b.type === 'img') return `<p${CENTER}><img src="${esc(b.src)}" alt="${esc(b.alt)}"></p>`;
    if (b.type === 'ul') return `<ul>${b.items.map((i) => `<li>${partsHtml(i.parts)}</li>`).join('')}</ul>`;
    if (b.float) return `<p><img src="${esc(b.float.src)}" alt="${esc(b.float.alt)}" align="right" width="${FLOAT_WIDTH}" style="float:right;width:${FLOAT_WIDTH}px;height:auto;margin:0 0 8px 16px">${partsHtml(b.parts)}</p>`;
    return `<p>${partsHtml(b.parts)}</p>`;
  }).join('\n');
}

/** Plain-text fallback: links become "text (address)", a picture becomes its description and address. */
export function toPlain(source) {
  const plain = (parts) => parts.map((p) => (p.href ? `${p.text} (${p.href})` : p.text)).join('');
  return parse(source).map((b) => {
    if (b.type === 'h') return plain(b.parts);
    if (b.type === 'img') return `[Picture: ${b.alt}] ${b.src}`;
    if (b.type === 'ul') return b.items.map((i) => `* ${plain(i.parts)}`).join('\n');
    if (b.float) return `[Picture: ${b.float.alt}] ${b.float.src}\n\n${plain(b.parts)}`;
    return plain(b.parts);
  }).join('\n\n');
}

/** The same blocks as page elements, for the preview. */
export function toElements(source, doc = document) {
  const el = (tag, props = {}) => Object.assign(doc.createElement(tag), props);
  const fill = (node, parts) => {
    for (const p of parts) {
      if (p.href) node.append(el('a', { href: p.href, textContent: p.text, target: '_blank', rel: 'noopener' }));
      else node.append(doc.createTextNode(p.text));
    }
  };
  return parse(source).map((b) => {
    if (b.type === 'h') { const h = el(`h${b.level}`, { className: 'text-center' }); fill(h, b.parts); return h; }
    if (b.type === 'img') { const p = el('p', { className: 'text-center' }); p.append(el('img', { src: b.src, alt: b.alt, className: 'img-fluid', style: 'max-height:320px' })); return p; }
    if (b.type === 'ul') { const ul = el('ul'); for (const i of b.items) { const li = el('li'); fill(li, i.parts); ul.append(li); } return ul; }
    const p = el('p');
    if (b.float) p.append(el('img', { src: b.float.src, alt: b.float.alt, className: 'img-fluid', style: `float:right;width:${FLOAT_WIDTH}px;height:auto;margin:0 0 8px 16px` }));
    fill(p, b.parts);
    return p;
  });
}
