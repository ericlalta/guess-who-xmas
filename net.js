// Live connection between the host screen and the phones.
// Messages travel over two free public relays at once (if one is down, the other carries on)
// and are encrypted with a key made from the game code, so the relays only see noise.
const RELAYS = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
];
const enc = new TextEncoder(), dec = new TextDecoder();
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');

export const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export function newCode(n = 6) {
  const r = crypto.getRandomValues(new Uint32Array(n));
  return [...r].map(x => CODE_CHARS[x % CODE_CHARS.length]).join('');
}
export const uid = () => hex(crypto.getRandomValues(new Uint8Array(8)));

export async function connect(code, role, { onMessage, onStatus }) {
  const base = await crypto.subtle.importKey('raw', enc.encode(code), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode('polaris-guess-who-2026'), iterations: 150000 }, base, 384);
  const key = await crypto.subtle.importKey('raw', bits.slice(0, 32), 'AES-GCM', false, ['encrypt', 'decrypt']);
  const root = 'pgw26/' + hex(bits.slice(32));
  const sendTo = root + (role === 'host' ? '/h' : '/p');
  const listenTo = root + (role === 'host' ? '/p' : '/h');
  const seen = new Set();
  const up = new Set();

  const clients = RELAYS.map(url => {
    const c = globalThis.mqtt.connect(url, {
      clientId: 'pgw' + uid(), clean: true, keepalive: 20, reconnectPeriod: 2000, connectTimeout: 8000,
    });
    c.on('connect', () => c.subscribe(listenTo, err => {
      if (err) return;
      up.add(url); onStatus?.(up.size);
    }));
    c.on('close', () => { if (up.delete(url)) onStatus?.(up.size); });
    c.on('error', () => {});
    c.on('message', async (_t, payload) => {
      try {
        const bytes = new Uint8Array(payload);
        const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(0, 12) }, key, bytes.slice(12));
        const m = JSON.parse(dec.decode(plain));
        if (seen.has(m._)) return;
        seen.add(m._);
        if (seen.size > 4000) seen.clear();
        onMessage(m);
      } catch { /* not ours */ }
    });
    return c;
  });

  return {
    async send(msg) {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key,
        enc.encode(JSON.stringify({ ...msg, _: uid() }))));
      const out = new Uint8Array(12 + ct.length);
      out.set(iv); out.set(ct, 12);
      const payload = globalThis.Buffer ? globalThis.Buffer.from(out) : out;
      for (const c of clients) if (c.connected) c.publish(sendTo, payload, { qos: 0 });
    },
    close() { clients.forEach(c => c.end(true)); },
  };
}
