import { drawScene, startSnow } from './scene.js';
drawScene(document.getElementById('scene'));
// A game code in the link (from the QR) means: this is a player's phone.
const code = decodeURIComponent(location.hash.slice(1)).toUpperCase().replace(/[^A-Z0-9]/g, '');
const phone = code || new URLSearchParams(location.search).has('play');
document.documentElement.classList.add(phone ? 'phone' : 'host');
startSnow(document.getElementById('snow'), phone ? 35 : 130);
if (phone) (await import('./player.js')).start(code);
else (await import('./host.js')).start();
