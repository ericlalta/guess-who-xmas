import { connect, newCode, uid } from './net.js';
import { el, $, face } from './ui.js';
import { confetti } from './scene.js';
import { logo } from './logo.js';
import { initAudio, playMusic, stopMusic, setVolume, fx } from './audio.js';
import * as db from './store.js';

const app = document.getElementById('app');
let quiz = { people: [], opts: { seconds: 20, shuffle: true }, rev: 1 };
let game = null;          // see newGame()
let net = null, online = 0, timers = [], clipUrl = null, rosterAt = 0;

export async function start() {
  quiz = (await db.get('quiz')) || quiz;
  game = (await db.get('game')) || null;
  addEventListener('keydown', e => {
    if (e.code !== 'Space' && e.code !== 'ArrowRight') return;
    if (/INPUT|TEXTAREA|SELECT|IFRAME|VIDEO/.test(e.target.tagName) || !$('#next')) return;
    e.preventDefault(); if (!e.repeat) $('#next').click();
  });
  home();
}
const saveQuiz = () => { quiz.rev = Date.now(); return db.set('quiz', quiz); };
const saveGame = () => db.set('game', game);
const person = id => quiz.people.find(p => p.id === id);
const withStory = () => quiz.people.filter(p => p.name && p.story?.trim());
const players = () => Object.entries(game.players).map(([id, p]) => ({ id, ...p }));
const link = () => location.origin + location.pathname + '#' + game.code;
const later = (f, ms) => timers.push(setTimeout(f, ms));
const clearTimers = () => { timers.forEach(clearTimeout); timers = []; };
const mode = m => { document.documentElement.dataset.mode = m; };

/* ---------- home ---------- */
function home() {
  mode('stage');
  const running = game && game.stage !== 'lobby' && game.stage !== 'off';
  const n = withStory().length;
  app.replaceChildren(lights(), el('section.home', {},
    logo(), title(),
    el('div.homebtns', {},
      running && el('button.go', { onclick: () => openGame(true) }, 'Continue the game'),
      el('button' + (running ? '.ghost' : '.go'), { onclick: () => { if (!n) return setup(); if (!running || confirm('Start over? Scores of the running game are cleared.')) openGame(false); } }, running ? 'Start over' : n ? 'Open the lobby' : 'Set up the quiz'),
      n > 0 && el('button.ghost', { onclick: setup }, 'Edit stories and photos')),
    el('p.homenote', {}, n ? `${n} ${n === 1 ? 'story' : 'stories'} ready` : 'Add your team, their stories and clips first')));
}
const title = () => el('h1.title', {}, el('span', {}, 'Guess who'), el('small', {}, 'Polaris X-mas edition'));
const lights = () => el('div.lights', { 'aria-hidden': 'true' }, Array.from({ length: 21 }, (_, i) => el('i', { style: `--i:${i}` })));

/* ---------- setup ---------- */
function setup() {
  mode('setup');
  const rows = el('div.rows');
  const draw = () => rows.replaceChildren(...quiz.people.map(row));
  const pick = (accept, multiple, f) => { const i = el('input', { type: 'file', accept, multiple }); i.onchange = () => i.files.length && f([...i.files]); i.click(); };
  const status = el('span.status', { role: 'status' });
  const say = t => { status.textContent = t; };
  const changed = () => { saveQuiz().then(() => say('Saved on this computer'), () => say('Could not save: this browser is out of space')); };

  async function addPhotos(files) {
    for (const f of files) {
      const raw = f.name.replace(/\.[^.]+$/, '');
      const guess = /^(image|img|dsc|pxl|photo|whatsapp)[ _-]?\d*/i.test(raw) ? '' : raw.replace(/\b(photo|foto|picture|pic)\b/ig, '').replace(/[_-]+/g, ' ').trim();
      const words = raw.toLowerCase().split(/[^\p{L}]+/u);
      let p = quiz.people.find(x => x.name && words.includes(x.name.toLowerCase()));
      try {
        const photo = await db.squarePhoto(f, 560), thumb = await db.squarePhoto(f, 110);
        if (!p) quiz.people.push(p = blank(guess && guess[0].toUpperCase() + guess.slice(1)));
        Object.assign(p, { photo, thumb });
      } catch { alert(`${f.name} could not be read as a photo. Save it as JPG or PNG and try again.`); }
    }
    draw(); changed();
  }
  const blank = (name = '') => ({ id: uid().slice(0, 6), name, photo: null, thumb: null, story: '', clip: null });

  function row(p) {
    const clip = el('div.clip');
    const drawClip = () => clip.replaceChildren(...[
      p.clip ? el('span.clipname', {}, p.clip.type === 'file' ? `Clip: ${p.clip.name}` : 'YouTube clip') : el('span.muted', {}, 'Clip after the reveal (optional)'),
      p.clip?.type === 'yt' && el('label', {}, 'from', el('input.num', { type: 'number', min: 0, value: p.clip.start || 0, onchange: e => { p.clip.start = +e.target.value; changed(); } }), 'sec'),
      p.clip?.type === 'yt' && el('label', {}, 'to', el('input.num', { type: 'number', min: 0, value: p.clip.end || '', onchange: e => { p.clip.end = +e.target.value; changed(); } }), 'sec'),
      el('button', { onclick: () => pick('video/*,image/*', false, async ([f]) => { await db.set('clip:' + p.id, f); p.clip = { type: 'file', name: f.name, mime: f.type }; drawClip(); changed(); }) }, 'Choose file'),
      el('button', { onclick: () => { const u = prompt('Paste the YouTube link'); if (!u) return; const id = ytId(u); if (!id) return alert('That does not look like a YouTube link.'); p.clip = { type: 'yt', id, start: 0, end: 0 }; drawClip(); changed(); } }, 'YouTube link'),
      p.clip && el('button', { onclick: () => { db.del('clip:' + p.id); p.clip = null; drawClip(); changed(); } }, 'Remove clip')].filter(Boolean));
    drawClip();
    return el('article.row', {},
      el('button.photo', { title: 'Change photo', onclick: () => pick('image/*', false, async ([f]) => { p.photo = await db.squarePhoto(f, 560); p.thumb = await db.squarePhoto(f, 110); draw(); changed(); }) }, face(p, p.photo), el('span', {}, p.photo ? 'Change' : 'Add photo')),
      el('div.fields', {},
        el('div.nameline', {}, el('input.name', { value: p.name, placeholder: 'Who is this?', 'aria-label': 'Name', maxLength: 18, oninput: e => { p.name = e.target.value.trim(); changed(); } }),
          el('button.remove', { onclick: () => { if (!confirm(`Remove ${p.name || 'this person'}${p.story ? ' and their story' : ''} from the quiz?`)) return; quiz.people = quiz.people.filter(x => x !== p); db.del('clip:' + p.id); draw(); changed(); } }, 'Remove')),
        el('textarea', { value: p.story, rows: 3, placeholder: 'Their story. Leave empty if they only appear as an answer.', 'aria-label': `Story of ${p.name || 'this person'}`, oninput: e => { p.story = e.target.value; changed(); } }),
        clip));
  }

  app.replaceChildren(el('section.setup', {},
    el('header', {}, el('div', {}, el('h1', {}, 'Set up the quiz'), el('p', {}, 'The answers are on this page, so do this before you share your screen. Everything stays in this browser on this computer.')),
      el('button.go', { onclick: home }, 'Done')),
    el('div.tools', {},
      el('button', { onclick: () => pick('image/*', true, addPhotos) }, 'Add photos'),
      el('button', { onclick: () => { quiz.people.push(blank()); draw(); changed(); rows.lastChild.querySelector('.name').focus(); } }, 'Add person'),
      el('button', { onclick: () => pick('.json,application/json', false, async ([f]) => { if (quiz.people.length && !confirm('Opening a quiz file replaces what is on this page. Continue?')) return; try { await importQuiz(f); draw(); say('Quiz file opened'); } catch { alert('This is not a quiz file from this game.'); } }) }, 'Open quiz file'),
      el('button', { onclick: exportQuiz }, 'Save quiz file'),
      el('label', {}, 'Voting time', el('select', { onchange: e => { quiz.opts.seconds = +e.target.value; changed(); } }, [10, 15, 20, 30, 45].map(s => el('option', { value: s, selected: s === quiz.opts.seconds }, `${s} sec`)))),
      el('label', {}, el('input', { type: 'checkbox', checked: quiz.opts.shuffle, onchange: e => { quiz.opts.shuffle = e.target.checked; changed(); } }), 'Shuffle the stories'),
      status),
    rows));
  draw();
}
const ytId = u => (/(?:youtu\.be\/|v=|shorts\/|embed\/)([\w-]{11})/.exec(u) || [])[1];
async function exportQuiz() {
  const clips = {};
  for (const p of quiz.people) if (p.clip?.type === 'file') { const b = await db.get('clip:' + p.id); if (b) clips[p.id] = await db.toDataURL(b); }
  const a = el('a', { href: URL.createObjectURL(new Blob([JSON.stringify({ app: 'polaris-guess-who', quiz, clips })], { type: 'application/json' })), download: 'polaris-quiz.json' });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
async function importQuiz(f) {
  const d = JSON.parse(await f.text());
  if (d.app !== 'polaris-guess-who') throw 0;
  for (const [id, u] of Object.entries(d.clips || {})) await db.set('clip:' + id, await (await fetch(u)).blob());
  quiz = d.quiz; await saveQuiz();
}

/* ---------- game ---------- */
async function openGame(resume) {
  initAudio();
  if (!resume) {
    // Keep the same code, so a link already posted in the Zoom chat keeps working.
    game = { id: uid(), code: game?.code || newCode(), stage: 'lobby', players: game?.players || {}, order: [], q: 0, answers: {}, gain: {}, shown: 0 };
    for (const p of Object.values(game.players)) Object.assign(p, { score: 0, ms: 0 });
    saveGame();
  }
  show();
  if (!net) {
    net = await connect(game.code, 'host', { onMessage, onStatus: n => { online = n; $('#net')?.replaceWith(netDot()); broadcast(); } });
    setInterval(broadcast, 3000);
  }
}
const netDot = () => el('span', { id: 'net', className: 'net ' + (online ? 'ok' : 'bad') }, online ? 'Phones can connect' : 'Connecting to the internet');
const round = () => game.id + ':' + game.q;
const owner = () => game.order[game.q];
const ranking = () => players().sort((a, b) => b.score - a.score || a.ms - b.ms || a.name.localeCompare(b.name));

function broadcast() {
  if (!net || !game) return;
  const after = ['reveal', 'clip', 'board'].includes(game.stage);
  const m = { t: 's', seq: Date.now() + Math.random(), game: game.id, rev: quiz.rev, stage: game.stage, round: round(), n: game.q + 1, total: game.order.length,
    players: players().map(({ id, name, pid }) => ({ id, name, pid })), ans: Object.keys(game.answers) };
  if (game.stage === 'vote') Object.assign(m, { rem: Math.max(0, game.endsAt - Date.now()), dur: game.dur, opts: quiz.people.filter(p => p.name).map(p => p.id) });
  if (after) Object.assign(m, { owner: owner(), gain: game.gain, mine: players().filter(p => p.pid === owner()).map(p => p.id) });
  if (game.stage === 'final') {
    const r = ranking(); m.rank = {}; m.score = {}; m.done = game.shown >= r.length;
    r.forEach((p, i) => { if (i >= r.length - game.shown) { m.rank[p.id] = i + 1; m.score[p.id] = p.score; } });
  }
  net.send(m);
}
function sendRoster() {
  if (Date.now() - rosterAt < 900) return; rosterAt = Date.now();
  net.send({ t: 'r', rev: quiz.rev, people: quiz.people.filter(p => p.name).map(p => ({ id: p.id, name: p.name, img: p.thumb })) });
}

function onMessage(m) {
  if (typeof m.id !== 'string') return;
  if (m.t === 'hello') { broadcast(); sendRoster(); }
  if (m.t === 'join' && !game.players[m.id]) {
    const p = m.pid && person(m.pid);
    if (p && players().some(x => x.pid === p.id)) return broadcast();
    if (players().length >= 60) return;
    game.players[m.id] = { name: p ? p.name : String(m.name || 'Guest').slice(0, 18), pid: p ? p.id : null, score: 0, ms: 0 };
    fx.join(); saveGame(); if (game.stage === 'lobby') drawPlayers(); broadcast();
  } else if (m.t === 'join') broadcast();
  if (m.t === 'ans' && game.stage === 'vote' && m.round === round() && game.players[m.id] && !game.answers[m.id] && person(m.pid)) {
    const left = game.endsAt - Date.now();
    if (left < -900) return;                                    // small grace for slow phones
    const l = Math.max(0, left);
    game.answers[m.id] = { pid: m.pid, ms: game.dur - l, frac: l / game.dur };
    fx.vote(); saveGame(); drawVotes(); broadcast();
    if (Object.keys(game.answers).length >= players().length) later(closeVote, 700);
  }
}

function go(stage, patch = {}) {
  clearTimers(); Object.assign(game, patch, { stage }); saveGame(); show(); broadcast();
}
function startQuiz() {
  const ids = withStory().map(p => p.id);
  if (quiz.opts.shuffle) for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]]; }
  for (const p of Object.values(game.players)) Object.assign(p, { score: 0, ms: 0 });
  go('story', { id: uid(), order: ids, q: 0, answers: {}, gain: {}, shown: 0 });
}
function openVote() { const dur = quiz.opts.seconds * 1000; go('vote', { answers: {}, dur, endsAt: Date.now() + dur }); }
function closeVote() {
  if (game.stage !== 'vote') return;
  const o = owner(), gain = {}; let right = 0, wrong = 0;
  for (const [id, p] of Object.entries(game.players)) {
    const a = game.answers[id]; if (p.pid === o || !a) continue;
    if (a.pid === o) { right++; gain[id] = 500 + Math.round(a.frac * 50) * 10; } else wrong++;
    p.ms += a.ms;
  }
  // The person whose story it is cannot guess it, so they score by fooling the others.
  for (const [id, p] of Object.entries(game.players)) if (p.pid === o && wrong) gain[id] = Math.round(100 * wrong / (right + wrong)) * 10;
  for (const p of Object.values(game.players)) p.before = p.score;
  for (const id in gain) game.players[id].score += gain[id];
  fx.timeUp();
  go('drum', { gain });
}
const last = () => game.q >= game.order.length - 1;
function afterReveal() { last() ? go('final', { shown: 0 }) : go('board'); }

/* ---------- stage screens ---------- */
function show() {
  mode('stage'); clearTimers();
  if (clipUrl) { URL.revokeObjectURL(clipUrl); clipUrl = null; }
  ({ lobby, story, vote, drum, reveal, clip, board, final })[game.stage]();
}
function stage(cls, next, ...kids) {
  const vol = el('input', { type: 'range', min: 0, max: 1, step: .05, value: volume, 'aria-label': 'Volume', oninput: e => { volume = +e.target.value; setVolume(volume); } });
  app.replaceChildren(el('section.stage.' + cls, {}, ...kids), el('nav.bar', {},
    el('button.quiet', { onclick: () => { stopMusic(); clearTimers(); home(); } }, 'Home'), netDot(), el('label.vol', {}, 'Sound', vol), game.stage !== 'lobby' && logo('mini'),
    next && el('button.go', { id: 'next', onclick: e => { e.currentTarget.blur(); next[1](); } }, next[0], el('kbd', {}, 'Space'))));
}
let volume = .8;
const tag = () => el('div.tag', {}, `Story ${game.q + 1} of ${game.order.length}`);

function lobby() {
  playMusic('jingle', 'wish', 'deck');
  const qr = qrcode(0, 'M'); qr.addData(link()); qr.make();
  const copy = el('button.ghost', { onclick: async () => { await navigator.clipboard.writeText(link()); copy.textContent = 'Link copied'; setTimeout(() => copy.textContent = 'Copy link for the Zoom chat', 2000); } }, 'Copy link for the Zoom chat');
  stage('lobby', ['Start the quiz', () => { if (players().length || confirm('Nobody has joined yet. Start anyway?')) startQuiz(); }],
    lights(), el('div.lobbygrid', {},
      el('div.qrcard', {}, el('div.qr', { innerHTML: qr.createSvgTag({ scalable: true, margin: 1 }) }), el('b', {}, 'Scan to join'), copy),
      el('div', {}, el('div.brand', {}, logo(), title()), el('p.count', { id: 'count' }), el('div.chips', { id: 'chips' }))));
  drawPlayers();
}
function drawPlayers() {
  const l = players();
  $('#count').textContent = l.length ? `${l.length} ${l.length === 1 ? 'player is' : 'players are'} in` : 'Waiting for the first player';
  const box = $('#chips'), have = new Set([...box.children].map(c => c.dataset.id));
  for (const c of [...box.children]) if (!game.players[c.dataset.id]) c.remove();
  for (const p of l) if (!have.has(p.id)) {
    const c = el('button.chip', { title: 'Click to remove this player', onclick: () => { if (confirm(`Remove ${p.name} from the game?`)) { delete game.players[p.id]; saveGame(); drawPlayers(); broadcast(); } } }, face(p, person(p.pid)?.photo), el('span', {}, p.name));
    c.dataset.id = p.id; box.append(c);
  }
}

// A short first line is the title of the story.
function letter(small) {
  const s = person(owner()).story.trim(), cut = s.indexOf('\n');
  const head = cut > 0 && cut <= 70 ? s.slice(0, cut).trim() : '', body = head ? s.slice(cut).trim() : s;
  const n = el('blockquote.letter' + (small ? '.small' : ''), {}, head && !small && el('strong', {}, head), body);
  const fit = () => { for (let f = small ? 1 : Math.min(1, Math.sqrt(190 / Math.max(body.length, 1)) + .1); f >= .4; f -= .02) { n.style.setProperty('--fit', f); if (n.scrollHeight <= n.clientHeight) break; } };
  requestAnimationFrame(fit); document.fonts?.ready.then(fit); setTimeout(fit, 60);
  return n;
}

function story() {
  playMusic('wish');
  setTimeout(() => game.stage === 'story' && stopMusic(2.5), 2500);      // quiet while the story is read aloud
  stage('story', ['Open the voting', openVote], tag(), el('h2', {}, 'Whose story is this?'), letter());
}

function vote() {
  playMusic('bells');
  const C = 2 * Math.PI * 45;
  stage('vote', ['Close the voting', closeVote],
    el('div.votetop', {}, el('div', {}, tag(), letter(true)),
      el('div.clock', { innerHTML: `<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="45"/><circle id="ring" cx="50" cy="50" r="45" stroke-dasharray="${C}"/></svg><b id="left"></b>` })),
    el('div.faces', {}, quiz.people.filter(p => p.name).map((p, i) => el('div.pick', { style: `--i:${i}` }, face(p, p.photo), el('span', {}, p.name)))),
    el('p.voted', { id: 'voted' }));
  drawVotes();
  let lastSec = null;
  const t = setInterval(() => {
    if (game.stage !== 'vote' || !$('#ring')) return clearInterval(t);
    const left = Math.max(0, game.endsAt - Date.now()), s = Math.ceil(left / 1000);
    $('#ring').style.strokeDashoffset = C * (1 - left / game.dur);
    if (s !== lastSec) { $('#left').textContent = s; $('.clock').classList.toggle('hot', s <= 5); if (lastSec !== null && s <= 5 && s > 0) fx.tick(s <= 3); lastSec = s; }
    if (game.endsAt + 900 < Date.now()) { clearInterval(t); closeVote(); }
  }, 100);
}
function drawVotes() { const v = $('#voted'); if (v) v.textContent = `${Object.keys(game.answers).length} of ${players().length} voted`; }

const gift = () => el('div.gift', { innerHTML: '<svg viewBox="0 0 200 200"><g class="box"><rect x="30" y="85" width="140" height="100" rx="6" fill="#d7263d"/><rect x="88" y="85" width="24" height="100" fill="#f6c453"/></g><g class="lid"><rect x="20" y="62" width="160" height="32" rx="6" fill="#ee3b52"/><rect x="88" y="62" width="24" height="32" fill="#ffd978"/><path d="M100 62C70 60 50 40 62 26S96 34 100 62C104 34 126 12 138 26S130 60 100 62Z" fill="none" stroke="#f6c453" stroke-width="11"/></g></svg>' });

function drum() {
  stopMusic(.2);
  stage('drum', null, el('h2', {}, 'This story belongs to'), gift());
  later(() => fx.drum(2.3), 500);
  later(() => go('reveal'), 2900);
}

function reveal() {
  const o = person(owner()), votes = {};
  for (const [id, a] of Object.entries(game.answers)) if (game.players[id] && game.players[id].pid !== o.id) (votes[a.pid] ||= []).push(game.players[id].name);
  const list = Object.entries(votes).sort((a, b) => (b[0] === o.id) - (a[0] === o.id) || b[1].length - a[1].length), max = Math.max(1, ...list.map(x => x[1].length));
  const right = votes[o.id]?.length || 0, all = list.reduce((n, x) => n + x[1].length, 0);
  fx.tada(); later(() => confetti(right ? 180 : 70), 150);
  stage('reveal', o.clip ? ['Show the clip', () => go('clip')] : [last() ? 'Announce the winner' : 'Show the scores', afterReveal],
    el('div.hero', {}, gift(), el('div.portrait', {}, face(o, o.photo))),
    el('div.side', {}, el('h2', {}, `It's ${o.name}!`),
      el('p.sub', {}, !all ? 'Nobody voted this time.' : right === all ? 'Everybody guessed it.' : right ? `${right} of ${all} guessed it.` : 'Everybody was fooled.'),
      el('div.bars' + (list.length > 4 ? '.many' : ''), {}, list.map(([pid, names], i) => el('div.vbar' + (pid === o.id ? '.ok' : ''), { style: `--w:${names.length / max};--i:${i}` }, face(person(pid), person(pid)?.photo), el('div', {}, el('b', {}, person(pid)?.name), el('i'), el('small', {}, names.join(', ')))))),
      el('p.floor', {}, `${o.name}, tell us more!`)));
}

async function clip() {
  stopMusic(.2);
  const o = person(owner()), c = o.clip, box = el('div.screen');
  stage('clip', [last() ? 'Announce the winner' : 'Show the scores', afterReveal], el('h2', {}, o.name), box);
  if (!c) return;
  if (c.type === 'yt') {
    box.append(el('iframe', { src: `https://www.youtube-nocookie.com/embed/${c.id}?autoplay=1&rel=0&start=${c.start || 0}${c.end ? '&end=' + c.end : ''}`, allow: 'autoplay; encrypted-media; fullscreen', referrerPolicy: 'strict-origin-when-cross-origin', title: 'Clip' }));
  } else {
    const b = await db.get('clip:' + o.id);
    if (!b) return box.append(el('p', {}, 'This clip is not on this computer. Add it again in the setup.'));
    clipUrl = URL.createObjectURL(b);
    if (b.type.startsWith('image/')) box.append(el('img', { src: clipUrl, alt: '' }));
    else { const v = el('video', { src: clipUrl, controls: true }); box.append(v); v.play().catch(() => {}); }
  }
}

function board() {
  playMusic('deck');
  const now = ranking(), was = [...now].sort((a, b) => (b.before || 0) - (a.before || 0)), h = Math.min(6.4, 37.5 / Math.max(now.length, 1));
  const rows = now.map((p, i) => { const r = el('div.lrow', { style: `--h:${h}rem;transform:translateY(${was.indexOf(p) * h}rem)` }, el('b.pos', {}, was.indexOf(p) + 1), face(p, person(p.pid)?.photo), el('span', {}, p.name), el('em', {}, game.gain[p.id] ? `+${game.gain[p.id]}` : ''), el('b.pts', {}, p.before || 0)); return { r, p, i }; });
  stage('board', ['Next story', () => go('story', { q: game.q + 1, answers: {}, gain: {} })], el('h2', {}, 'Leaderboard'), el('div.list', { style: `height:${h * now.length}rem` }, rows.map(x => x.r)));
  later(() => { for (const { r, p, i } of rows) { r.style.transform = `translateY(${i * h}rem)`; r.classList.add('moved'); $('.pos', r).textContent = i + 1; countUp($('.pts', r), p.before || 0, p.score); } }, 1100);
}
function countUp(n, a, b) { const t0 = Date.now(), t = setInterval(() => { const k = Math.min(1, (Date.now() - t0) / 900); n.textContent = Math.round(a + (b - a) * k); if (k === 1) clearInterval(t); }, 40); }

// From last place up to the winner.
function final() {
  stopMusic(.3);
  const r = ranking(), rest = el('div.rest'), pod = el('div.podium', {}, [1, 0, 2].map(i => el('div.step.p' + (i + 1), { id: 'p' + i })));
  const head = el('h2', {}, 'The final ranking');
  stage('final', null, head, pod, rest);
  const place = i => {
    const p = r[i], pic = face(p, person(p.pid)?.photo);
    if (i > 2) rest.prepend(el('div.restrow', {}, el('b', {}, i + 1), pic, el('span', {}, p.name), el('em', {}, p.score)));
    else { const s = $('#p' + i); s.classList.add('in'); s.append(el('div.who', {}, i === 0 && el('div.crown', {}, '👑'), pic, el('span', {}, p.name), el('em', {}, `${p.score} points`)), el('div.block', {}, i + 1)); }
  };
  const finish = () => {
    const w = r[0];
    head.textContent = w ? `${w.name} wins!` : 'Merry Christmas!';
    head.classList.add('won'); fx.tada(); confetti(220, 6); playMusic('jingle', 'deck', 'wish');
    later(() => stageEnd(), 2500);
  };
  const stageEnd = () => $('.bar').append(el('button.go', { onclick: () => { game.stage = 'off'; openGame(false); } }, 'Play again'));
  for (let k = 0; k < game.shown; k++) place(r.length - 1 - k);
  const step = () => {
    if (game.shown >= r.length) return finish();
    const i = r.length - 1 - game.shown, wait = i > 2 ? 900 : i === 0 ? 4200 : 2800;
    if (i <= 2) { head.textContent = ['And the winner is', 'In second place', 'In third place'][i]; later(() => fx.drum((wait - 500) / 1000), 300); }
    later(() => { place(i); game.shown++; saveGame(); broadcast(); if (i > 0) { fx.step(); later(step, i > 2 ? 900 : 1500); } else step(); }, wait);
  };
  later(step, 900);
}
