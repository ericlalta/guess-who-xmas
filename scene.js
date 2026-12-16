const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

export function drawScene(box) {
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const tree = (x, y, s, c) => {
    let d = '';
    for (let i = 0; i < 3; i++) {
      const w = (14 + i * 8) * s, top = y - (66 - i * 18) * s, bot = top + 28 * s;
      d += `M${x} ${top}L${x + w} ${bot}Q${x} ${bot - 7 * s} ${x - w} ${bot}Z`;
    }
    return `<path d="${d}" fill="${c}"/><path d="M${x} ${y - 66 * s}l${7 * s} ${14 * s}q${-7 * s} ${-5 * s} ${-14 * s} 0z" fill="#e9f2fb" opacity=".85"/><rect x="${x - 2.5 * s}" y="${y - 3 * s}" width="${5 * s}" height="${8 * s}" fill="#2b2030"/>`;
  };
  let far = '', near = '', stars = '';
  for (let i = 0; i < 70; i++) stars += `<circle cx="${rnd() * 1600}" cy="${rnd() * 480}" r="${.6 + rnd() * 1.6}" fill="#fff" opacity="${.3 + rnd() * .6}"/>`;
  for (let i = 0; i < 24; i++) { const x = i * 70 + rnd() * 40; far += tree(x, 690 + Math.sin(x / 210) * 26, .7 + rnd() * .5, '#1a4152'); }
  for (const [x, y, s] of [[60, 840, 2.5], [180, 862, 1.7], [275, 850, 1.2], [1345, 850, 1.3], [1445, 862, 2.0], [1555, 845, 2.8]]) near += tree(x, y, s, '#15503f');
  box.innerHTML = `<svg viewBox="0 0 1600 900" preserveAspectRatio="xMidYMax slice">
    <defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#081530"/><stop offset=".55" stop-color="#173a66"/><stop offset=".8" stop-color="#4d7ba6"/></linearGradient>
    <radialGradient id="moon"><stop offset="0" stop-color="#fff6da" stop-opacity=".5"/><stop offset="1" stop-color="#fff6da" stop-opacity="0"/></radialGradient>
    <linearGradient id="hill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f6fafe"/><stop offset="1" stop-color="#b9d0e6"/></linearGradient></defs>
    <rect width="1600" height="900" fill="url(#sky)"/>${stars}
    <circle cx="1330" cy="150" r="190" fill="url(#moon)"/><circle cx="1330" cy="150" r="54" fill="#fff3cf"/>
    <path d="M0 690Q200 610 420 680T860 660T1260 690T1600 640V900H0Z" fill="#7fa3c6"/>${far}
    <path d="M0 780Q260 690 600 765T1180 755T1600 745V900H0Z" fill="#a9c4de"/>
    <g transform="translate(1110 690)"><rect x="0" y="30" width="120" height="66" fill="#6b3b2a"/><path d="M-16 36L60 -22L136 36Z" fill="#f6fafe"/><rect x="92" y="-22" width="16" height="36" fill="#54302a"/><rect x="16" y="50" width="26" height="24" fill="#ffd76a"/><rect x="78" y="50" width="26" height="24" fill="#ffd76a"/><rect x="48" y="52" width="22" height="44" fill="#3a1d1a"/><circle class="smoke" cx="100" cy="-34" r="9" fill="#dfeaf5"/></g>
    <path d="M0 850Q380 770 800 835T1600 815V900H0Z" fill="url(#hill)"/>${near}</svg>`;
}

export function startSnow(cv, n) {
  if (calm) n = Math.round(n / 4);
  const c = cv.getContext('2d'); let w, h, last = 0;
  const fit = () => { w = cv.width = innerWidth; h = cv.height = innerHeight; };
  addEventListener('resize', fit); fit();
  const flakes = Array.from({ length: n }, () => ({ x: Math.random(), y: Math.random(), z: .3 + Math.random() * .7, p: Math.random() * 7 }));
  (function frame(t) {
    const dt = Math.min(.05, (t - last) / 1000 || 0); last = t;
    c.clearRect(0, 0, w, h); c.fillStyle = '#fff';
    for (const f of flakes) {
      f.y += f.z * dt * .075; f.x += Math.sin(t / 1800 + f.p) * dt * .012;
      if (f.y > 1.02) { f.y = -.02; f.x = Math.random(); }
      c.globalAlpha = .25 + f.z * .55;
      c.beginPath(); c.arc(f.x * w, f.y * h, f.z * 3.6, 0, 7); c.fill();
    }
    requestAnimationFrame(frame);
  })(0);
}

let bits = [], running = false;
export function confetti(count = 160, rounds = 1) {
  if (calm) return;
  const cv = document.getElementById('confetti'), c = cv.getContext('2d');
  cv.width = innerWidth; cv.height = innerHeight;
  const cols = ['#d7263d', '#f6c453', '#2aa37a', '#ffffff', '#6db3ff'], u = innerWidth / 100;
  const burst = () => {
    for (const side of [0, 1]) for (let i = 0; i < count / 2; i++) {
      const a = (side ? -Math.PI * .72 : -Math.PI * .28) + (Math.random() - .5) * .8, v = (45 + Math.random() * 55) * u / 2;
      bits.push({ x: side * cv.width, y: cv.height * .8, vx: Math.cos(a) * v * 1.4, vy: Math.sin(a) * v * 1.5,
        s: u * (.5 + Math.random() * .7), r: Math.random() * 6, vr: (Math.random() - .5) * 12, c: cols[i % 5], life: 5 });
    }
  };
  for (let i = 0; i < rounds; i++) setTimeout(burst, i * 900);
  if (running) return; running = true;
  let last = performance.now(); const until = last + rounds * 900 + 200;
  (function frame(t) {
    const dt = Math.min(.05, (t - last) / 1000); last = t;
    c.clearRect(0, 0, cv.width, cv.height);
    for (const b of bits) {
      b.vy += 34 * u * dt; b.vx *= .985; b.vy = Math.min(b.vy, 18 * u);
      b.x += b.vx * dt; b.y += b.vy * dt; b.r += b.vr * dt; b.life -= dt;
      c.save(); c.translate(b.x, b.y); c.rotate(b.r); c.scale(1, Math.cos(b.r * 2)); c.fillStyle = b.c;
      c.fillRect(-b.s / 2, -b.s / 3, b.s, b.s * .66); c.restore();
    }
    bits = bits.filter(b => b.life > 0 && b.y < cv.height + 40);
    if (bits.length || t < until) requestAnimationFrame(frame);
    else { running = false; c.clearRect(0, 0, cv.width, cv.height); }
  })(last);
}
