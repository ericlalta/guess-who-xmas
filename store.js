// Everything the quiz master enters stays in this browser (IndexedDB). Nothing is uploaded.
const open = new Promise((ok, no) => {
  const r = indexedDB.open('polaris-guess-who', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('kv');
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
const run = async (mode, f) => { const d = await open; return new Promise((ok, no) => {
  const tx = d.transaction('kv', mode), q = f(tx.objectStore('kv'));
  tx.oncomplete = () => ok(q.result); tx.onerror = () => no(tx.error); }); };
export const get = k => run('readonly', s => s.get(k));
export const set = (k, v) => run('readwrite', s => s.put(v, k));
export const del = k => run('readwrite', s => s.delete(k));

export const toDataURL = b => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(b); });
export async function squarePhoto(file, size) {
  const bmp = await createImageBitmap(file), s = Math.min(bmp.width, bmp.height);
  const c = document.createElement('canvas'); c.width = c.height = size;
  // Portrait photos: keep the top part, where the face usually is.
  const y = bmp.height > bmp.width ? (bmp.height - s) * .25 : 0;
  c.getContext('2d').drawImage(bmp, (bmp.width - s) / 2, y, s, s, 0, 0, size, size);
  return c.toDataURL('image/jpeg', size > 200 ? .86 : .7);
}
