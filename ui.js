export function el(tag, props = {}, ...kids) {
  const [name, ...cls] = tag.split('.');
  const n = document.createElement(name || 'div');
  if (cls.length) n.className = cls.join(' ');
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (k === 'style') n.style.cssText = v;
    else if (k in n && k !== 'list') n[k] = v;
    else n.setAttribute(k, v);
  }
  n.append(...kids.flat(9).filter(x => x != null && x !== false));
  return n;
}
export const $ = (s, r = document) => r.querySelector(s);
const HUES = ['#d7263d', '#1f7a5c', '#c98a12', '#3d6fb4', '#8a3ea8', '#c4552d'];
// Photo, or a coloured initial when there is no photo yet.
export function face(p, src) {
  if (src) return el('img.face', { src, alt: '' });
  const name = p?.name || '?';
  const c = HUES[[...name].reduce((a, x) => a + x.charCodeAt(0), 0) % HUES.length];
  return el('div.face.initial', { style: `background:${c}` }, name[0].toUpperCase());
}
