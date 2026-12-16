// All music is generated here from public-domain carols. No audio files, no licences.
let ctx, master, musicBus, fxBus, loop = null, vol = 0.8;
const SEMI = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const freq = n => {
  const m = /^([A-G])([#b]?)(\d)$/.exec(n);
  const midi = 12 * (+m[3] + 1) + SEMI[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
  return 440 * 2 ** ((midi - 69) / 12);
};
const parse = s => s.trim().split(/\s+/).map(t => { const [n, b] = t.split(':'); return [n, +b]; });

const SONGS = {
  jingle: { bpm: 184, bar: 4, mel: parse(`B4:1 B4:1 B4:2 B4:1 B4:1 B4:2 B4:1 D5:1 G4:1.5 A4:.5 B4:4
    C5:1 C5:1 C5:1.5 C5:.5 C5:1 B4:1 B4:1 B4:.5 B4:.5 B4:1 A4:1 A4:1 B4:1 A4:2 D5:2
    B4:1 B4:1 B4:2 B4:1 B4:1 B4:2 B4:1 D5:1 G4:1.5 A4:.5 B4:4
    C5:1 C5:1 C5:1.5 C5:.5 C5:1 B4:1 B4:1 B4:.5 B4:.5 D5:1 D5:1 C5:1 A4:1 G4:4`),
    ch: 'G G G G C G A D G G G G C G D G' },
  wish: { bpm: 168, bar: 3, pickup: 1, mel: parse(`D4:1 G4:1 G4:.5 A4:.5 G4:.5 F#4:.5 E4:1 E4:1 E4:1
    A4:1 A4:.5 B4:.5 A4:.5 G4:.5 F#4:1 D4:1 D4:1 B4:1 B4:.5 C5:.5 B4:.5 A4:.5 G4:1 E4:1 D4:.5 D4:.5
    E4:1 A4:1 F#4:1 G4:3 R:2`), ch: 'G C A D B E C G' },
  deck: { bpm: 176, bar: 4, mel: parse(`C5:1.5 Bb4:.5 A4:1 G4:1 F4:1 G4:1 A4:1 F4:1 G4:.5 A4:.5 Bb4:.5 G4:.5 A4:1.5 G4:.5 F4:1 E4:1 F4:2
    C5:1.5 Bb4:.5 A4:1 G4:1 F4:1 G4:1 A4:1 F4:1 G4:.5 A4:.5 Bb4:.5 G4:.5 A4:1.5 G4:.5 F4:1 E4:1 F4:2
    G4:1.5 A4:.5 Bb4:1 G4:1 A4:1.5 Bb4:.5 C5:1 G4:1 A4:.5 B4:.5 C5:1 D5:.5 E5:.5 F5:1 E5:1 D5:1 C5:2
    C5:1.5 Bb4:.5 A4:1 G4:1 F4:1 G4:1 A4:1 F4:1 D5:.5 D5:.5 D5:.5 D5:.5 C5:1.5 Bb4:.5 A4:1 G4:1 F4:2`),
    ch: 'F F C F F F C F C F F C F F Bb F' },
  // Shchedryk (Carol of the Bells): the voting clock
  bells: { bpm: 150, bar: 3, tense: true, mel: parse('Bb4:1 A4:.5 Bb4:.5 G4:1 Bb4:1 A4:.5 Bb4:.5 G4:1 Bb4:1 A4:.5 Bb4:.5 G4:1 Bb4:1 A4:.5 Bb4:.5 G4:1'),
    ch: 'Gm F Eb D' },
};
const TRIADS = { G: 'G B D', C: 'C E G', A: 'A C# E', D: 'D F# A', B: 'B D# F#', E: 'E G B', F: 'F A C', Bb: 'Bb D F', Gm: 'G Bb D', Eb: 'Eb G Bb' };

export function initAudio() {
  if (ctx) { ctx.resume(); return; }
  ctx = new (window.AudioContext || window.webkitAudioContext)();
  master = ctx.createGain(); master.gain.value = vol;
  const comp = ctx.createDynamicsCompressor();
  master.connect(comp).connect(ctx.destination);
  musicBus = ctx.createGain(); musicBus.gain.value = 0.5; musicBus.connect(master);
  fxBus = ctx.createGain(); fxBus.gain.value = 0.8; fxBus.connect(master);
}
export function setVolume(v) { vol = v; if (master) master.gain.setTargetAtTime(v, ctx.currentTime, 0.05); }

function bell(f, t, d, g, bus) {
  for (const [mul, amp, len] of [[1, 1, 1], [2.01, .45, .7], [3.02, .2, .4], [5.1, .08, .2]]) {
    const o = ctx.createOscillator(), a = ctx.createGain();
    o.frequency.value = f * mul; o.type = 'sine';
    a.gain.setValueAtTime(0, t);
    a.gain.linearRampToValueAtTime(g * amp, t + .006);
    a.gain.exponentialRampToValueAtTime(.0001, t + (d + .7) * len);
    o.connect(a).connect(bus); o.start(t); o.stop(t + (d + .75) * len);
  }
}
function pluck(f, t, d, g, bus, type = 'triangle') {
  const o = ctx.createOscillator(), a = ctx.createGain();
  o.type = type; o.frequency.value = f;
  a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(g, t + .01);
  a.gain.exponentialRampToValueAtTime(.0001, t + d);
  o.connect(a).connect(bus); o.start(t); o.stop(t + d + .05);
}
let noiseBuf;
function noise(t, d, g, hp, bus) {
  if (!noiseBuf) {
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const ch = noiseBuf.getChannelData(0);
    for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1;
  }
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), a = ctx.createGain();
  s.buffer = noiseBuf; s.loop = true; f.type = 'highpass'; f.frequency.value = hp;
  a.gain.setValueAtTime(g, t); a.gain.exponentialRampToValueAtTime(.0001, t + d);
  s.connect(f).connect(a).connect(bus); s.start(t, Math.random() * .5); s.stop(t + d + .02);
}

function scheduleSong(song, t0, bus) {
  const b = 60 / song.bpm; let t = t0;
  for (const [n, beats] of song.mel) {
    if (n !== 'R') bell(freq(n), t, beats * b, song.tense ? .2 : .24, bus);
    t += beats * b;
  }
  const start = t0 + (song.pickup || 0) * b, bar = song.bar * b;
  song.ch.split(' ').forEach((c, i) => {
    const notes = TRIADS[c].split(' '), bt = start + i * bar;
    pluck(freq(notes[0] + '2'), bt, song.tense ? bar : b * 1.6, .42, bus);
    if (song.bar === 4) pluck(freq(notes[2] + '2'), bt + 2 * b, b * 1.5, .3, bus);
    for (let k = 1; k < song.bar; k += song.bar === 4 ? 2 : 1)
      for (const x of notes) pluck(freq(x + '3'), bt + k * b, .22, .09, bus);
    for (let k = 0; k < song.bar; k++) {
      noise(bt + k * b, .07, .07, 7500, bus);                       // sleigh bells
      if (!song.tense) noise(bt + (k + .5) * b, .05, .035, 8500, bus);
    }
  });
  return t - t0;
}

export function playMusic(...names) {
  stopMusic(.25);
  if (!ctx) return;
  const bus = ctx.createGain(); bus.connect(musicBus);
  let next = ctx.currentTime + .15, i = 0;
  const tick = () => {
    // Schedule well ahead: browsers slow timers down when the tab is covered by Zoom.
    while (next < ctx.currentTime + 4) { next += scheduleSong(SONGS[names[i++ % names.length]], next, bus); }
  };
  tick();
  loop = { bus, timer: setInterval(tick, 700), key: names.join() };
}
export function stopMusic(fade = .6) {
  if (!loop) return;
  const l = loop; loop = null;
  clearInterval(l.timer);
  l.bus.gain.setTargetAtTime(0, ctx.currentTime, fade / 3);
  setTimeout(() => l.bus.disconnect(), fade * 1000 + 400);
}

export const fx = {
  join() { if (!ctx) return; const t = ctx.currentTime; bell(freq('E5'), t, .1, .25, fxBus); bell(freq('B5'), t + .09, .2, .25, fxBus); },
  vote() { if (!ctx) return; pluck(freq('G5'), ctx.currentTime, .16, .22, fxBus); },
  tick(hot) { if (!ctx) return; pluck(hot ? 1320 : 880, ctx.currentTime, .08, .3, fxBus, 'square'); },
  timeUp() { if (!ctx) return; const t = ctx.currentTime; ['G4', 'Eb4', 'C4'].forEach((n, i) => bell(freq(n), t + i * .16, .4, .4, fxBus)); },
  drum(sec) { if (!ctx) return; const t = ctx.currentTime, n = Math.floor(sec * 22);
    for (let i = 0; i < n; i++) noise(t + i / 22, .07, .05 + .25 * (i / n), 900, fxBus); },
  tada() { if (!ctx) return; const t = ctx.currentTime;
    ['C4', 'E4', 'G4', 'C5'].forEach((n, i) => bell(freq(n), t + i * .07, .5, .3, fxBus));
    ['C4', 'E4', 'G4', 'C5', 'E5', 'G5'].forEach(n => bell(freq(n), t + .34, 1.4, .22, fxBus));
    noise(t + .34, 1.2, .25, 5000, fxBus); },
  step() { if (!ctx) return; const t = ctx.currentTime; bell(freq('G4'), t, .3, .35, fxBus); bell(freq('D5'), t + .1, .4, .3, fxBus); },
};
