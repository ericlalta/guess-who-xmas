import { connect, uid } from './net.js';
import { el, face } from './ui.js';
import { confetti } from './scene.js';
import { logo } from './logo.js';
const mark = logo();

const app = document.getElementById('app');
const suffix = new URLSearchParams(location.search).get('d') || '';   // lets one browser test several players
const K = 'pgw-device' + suffix;
let me; try { me = localStorage.getItem(K) || uid(); localStorage.setItem(K, me); } catch { me = uid(); }

let net, st = null, people = [], rosterRev = null, deadline = 0;
let joining = null, joined = false, mine = {}, typing = false, up = 0, lastHeard = 0, shown = '';

export async function start(code) {
  if (!code) return askCode();
  render();
  net = await connect(code, 'player', { onMessage, onStatus: n => { if (n > up) hello(); up = n; render(); } });
  setInterval(() => {
    if (!st || st.rev !== rosterRev || Date.now() - lastHeard > 8000) hello();
    if (joining && !joined) net.send({ t: 'join', id: me, ...joining });
    const a = mine[st?.round];
    if (a && st.stage === 'vote' && !st.ans.includes(me)) net.send({ t: 'ans', id: me, round: st.round, pid: a });
    if (Date.now() - lastHeard > 12000) render();
  }, 2000);
  setInterval(clock, 200);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { hello(); awake(); } });
}
const hello = () => net?.send({ t: 'hello', id: me });
async function awake() { try { await navigator.wakeLock?.request('screen'); } catch {} }

function onMessage(m) {
  lastHeard = Date.now();
  if (m.t === 'r') { people = m.people; rosterRev = m.rev; shown = ''; return render(); }
  if (m.t !== 's' || (st && m.seq <= st.seq)) return;
  const prev = st; st = m;
  if (m.stage === 'vote') deadline = Date.now() + m.rem;
  const here = m.players.some(p => p.id === me);
  if (here && !joined) { joined = true; joining = null; awake(); }
  else if (!here && joined) { joined = false; mine = {}; }
  if (prev?.game !== m.game) mine = {};
  if (prev?.stage !== m.stage && joined) {
    if (m.stage === 'vote') navigator.vibrate?.(80);
    if (m.stage === 'reveal' && m.gain?.[me] > 0) confetti(70);
    if (m.stage === 'final' && m.done && m.rank?.[me] === 1) confetti(120, 3);
  }
  if (m.stage === 'final' && m.done && !prev?.done && m.rank?.[me] === 1) confetti(120, 3);
  render();
}

function clock() {
  const bar = document.getElementById('bar'); if (!bar || st?.stage !== 'vote') return;
  const left = Math.max(0, deadline - Date.now());
  bar.style.transform = `scaleX(${left / st.dur})`;
  bar.classList.toggle('hot', left < 5000);
  document.getElementById('secs').textContent = Math.ceil(left / 1000);
  if (!left) render();
}

function answer(pid) {
  if (mine[st.round] || Date.now() > deadline) return;
  mine[st.round] = pid; navigator.vibrate?.(30);
  net.send({ t: 'ans', id: me, round: st.round, pid });
  render();
}
const person = id => people.find(p => p.id === id);
const card = (...k) => el('section.pcard', {}, ...k);
const big = (emoji, title, text) => card(el('div.emoji', {}, emoji), el('h2', {}, title), text && el('p', {}, text));
const ordinal = n => n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');

function view() {
  if (!up || !st) return big('🛷', 'Connecting', 'Getting you into the game. If this takes long, check that the quiz master has opened the lobby.');
  if (!joined) return joinView();
  if (Date.now() - lastHeard > 12000) return big('📡', 'Reconnecting', 'Keep this page open.');
  const g = st.gain?.[me], rank = st.rank?.[me], pick = mine[st.round];
  switch (st.stage) {
    case 'lobby': return big('🎅', 'You are in!', 'Keep this page open and watch the Zoom screen.');
    case 'story': return big('📖', `Story ${st.n} of ${st.total}`, 'Listen closely. Voting opens after the story. Is it yours? Then keep a straight face.');
    case 'vote':
      if (pick) return big('🤞', `You picked ${person(pick)?.name || '?'}`, 'Locked in. Is it your own story? You earn points for everyone you fooled.');
      if (Date.now() >= deadline) return big('⏰', 'Time is up', 'Watch the screen.');
      return el('section.votebox', {},
        el('div.vtop', {}, el('h2', {}, 'Whose story is it?'), el('b', { id: 'secs' }, '')),
        el('div.track', {}, el('i', { id: 'bar' })),
        el('div.opts', {}, st.opts.map(id => el('button.opt', { onclick: () => answer(id) }, face(person(id), person(id)?.img), el('span', {}, person(id)?.name || '?')))));
    case 'drum': return big('🥁', 'Drum roll', 'Watch the screen.');
    case 'reveal': case 'clip': case 'board': {
      const o = person(st.owner)?.name || '';
      if (st.mine?.includes(me)) return big('🎭', `+${g || 0}`, g ? 'Points for everyone you fooled with your story. Now tell us more!' : 'Nobody was fooled. Now tell us more!');
      if (g > 0) return big('🎉', `+${g}`, `Yes, it was ${o}!`);
      return big('❄️', pick ? 'Not this time' : 'No vote', `It was ${o}.`);
    }
    case 'final':
      if (!rank) return big('🏆', 'The final ranking', 'Counting up to first place. Watch the screen.');
      return big(rank === 1 ? '👑' : rank <= 3 ? '🏅' : '🎄', rank === 1 ? 'You won!' : `${ordinal(rank)} place`, `${st.score?.[me] ?? 0} points`);
  }
  return big('🎄', 'One moment', '');
}

function joinView() {
  if (joining) return big('🎿', 'Joining', '');
  const taken = new Set(st.players.map(p => p.pid).filter(Boolean));
  if (typing) {
    const input = el('input', { maxLength: 18, placeholder: 'Your name', 'aria-label': 'Your name' });
    const go = e => { e.preventDefault(); const name = input.value.trim(); if (name) join({ name }); };
    return card(el('h2', {}, 'Your name'), el('form', { onsubmit: go }, input, el('button.go', {}, 'Join')),
      el('button.link', { onclick: () => { typing = false; shown = ''; render(); } }, 'Back to the list'));
  }
  if (!people.length) return big('🛷', 'Loading the team', '');
  return el('section.votebox', {}, el('h2', {}, 'Who are you?'),
    el('div.opts', {}, people.map(p => el('button.opt', { disabled: taken.has(p.id), onclick: () => join({ name: p.name, pid: p.id }) },
      face(p, p.img), el('span', {}, p.name)))),
    el('button.link', { onclick: () => { typing = true; shown = ''; render(); } }, 'I am not in the list'));
}
function join(j) { joining = j; typing = false; net.send({ t: 'join', id: me, ...j }); render(); }

function askCode() {
  const input = el('input', { maxLength: 8, placeholder: 'Game code', 'aria-label': 'Game code', autocapitalize: 'characters' });
  app.replaceChildren(mark, el('h1.ptitle', {}, 'Guess who'), card(el('h2', {}, 'Enter the game code'),
    el('form', { onsubmit: e => { e.preventDefault(); const c = input.value.trim().toUpperCase(); if (c) { location.hash = c; location.reload(); } } }, input, el('button.go', {}, 'Join'))));
}

function render() {
  // Only rebuild when something this phone shows has changed, so taps are never lost.
  const key = JSON.stringify([!!up, joined, joining, typing, st && [st.stage, st.round, st.done, st.rank?.[me], st.gain?.[me], st.game], mine[st?.round],
    !joined && st?.players.map(p => p.pid), rosterRev, st?.stage === 'vote' && Date.now() >= deadline, Date.now() - lastHeard > 12000]);
  if (key === shown) return; shown = key;
  const p = st?.players.find(x => x.id === me);
  app.replaceChildren(mark, el('h1.ptitle', {}, 'Guess who', el('small', {}, 'Polaris X-mas edition')), view(), p ? el('footer.who', {}, p.name) : '');
  clock();
}
