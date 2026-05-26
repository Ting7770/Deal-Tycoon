// ============================================================================
//  DEAL TYCOON — server.  npm install && npm start
//  Board (AirPlay to TV): http://localhost:3000   ·   Phones: http://<lan>:3000/play
// ============================================================================
const express = require('express');
const http = require('http');
const os = require('os');
const path = require('path');
const QRCode = require('qrcode');
const { Server } = require('socket.io');
const { Game } = require('./deal');
const { botStep, nextBotActor, botNameFor } = require('./bot');

const BOT_DELAY = +process.env.BOT_DELAY || 950;           // ms between bot actions (watchable pacing)

const PORT = process.env.PORT || 3000;
const app = express();
app.set('trust proxy', true);
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static(path.join(__dirname, 'public')));
app.get('/', (_q, r) => r.sendFile(path.join(__dirname, 'public', 'board.html')));
app.get('/play', (_q, r) => r.sendFile(path.join(__dirname, 'public', 'controller.html')));

function lanIP() {
  const ifs = os.networkInterfaces();
  for (const n of Object.keys(ifs)) for (const net of ifs[n]) if (net.family === 'IPv4' && !net.internal) return net.address;
  return 'localhost';
}
const IP = lanIP();
const LAN_URL = `http://${IP}:${PORT}/play`;

// Resolve the join URL for a given connection:
//  - PUBLIC_URL env wins (set this on a cloud host if you want to force it)
//  - else use the request's own host when it's a real public domain (cloud)
//  - else fall back to the LAN IP (playing at home with the laptop as the server)
function joinUrlFor(socket) {
  if (process.env.PUBLIC_URL) return process.env.PUBLIC_URL.replace(/\/+$/, '') + '/play';
  const h = (socket.handshake.headers.host || '').trim();
  const host = h.split(':')[0];
  const privateish = !host || host === 'localhost' || /^127\./.test(host) || /^10\./.test(host) ||
    /^192\.168\./.test(host) || /^172\.(1[6-9]|2\d|3[01])\./.test(host) || host.endsWith('.local');
  if (h && !privateish) {
    const proto = socket.handshake.headers['x-forwarded-proto'] || 'https';
    return `${proto}://${h}/play`;
  }
  return LAN_URL;
}
const qrCache = new Map();
async function qrFor(url) {
  if (qrCache.has(url)) return qrCache.get(url);
  const data = await QRCode.toDataURL(url, { margin: 1, width: 320, color: { dark: '#13202b', light: '#f3ecdc' } }).catch(() => '');
  qrCache.set(url, data);
  return data;
}

const game = new Game();

function broadcast() { for (const [, s] of io.of('/').sockets) s.emit('state', game.stateFor(s.data.pid || null)); }

// ---- bot driver: one step at a time, paced for watchability ----
let botTimer = null;
function scheduleBots() {
  if (botTimer) return;                       // already pending
  if (!nextBotActor(game)) return;            // no bot needs to act
  botTimer = setTimeout(() => {
    botTimer = null;
    const did = botStep(game);
    if (did) broadcast();
    scheduleBots();                           // chain to next bot action (or stop)
  }, BOT_DELAY);
}
function stopBots() { if (botTimer) { clearTimeout(botTimer); botTimer = null; } }

io.on('connection', (socket) => {
  const url = joinUrlFor(socket);
  qrFor(url).then(qr => socket.emit('joininfo', { url, qr, ip: IP, port: PORT }));
  socket.emit('state', game.stateFor(null));
  let pid = null;
  const ok = (fn) => { const r = fn(); if (r && r.error) socket.emit('actionError', r.error); broadcast(); scheduleBots(); };

  socket.on('addBot', () => {
    const r = game.addPlayer(botNameFor(game));
    if (r.error) { socket.emit('actionError', r.error); return; }
    const b = game.byId(r.id); if (b) b.isBot = true;
    broadcast();
  });
  socket.on('removeBot', (id) => {
    const b = game.byId(id);
    if (b && b.isBot && game.phase === 'lobby') { game.removePlayerInLobby(id); broadcast(); }
  });
  socket.on('setBotLevel', (lvl) => { if (['chill', 'sharp'].includes(lvl)) { game.botLevel = lvl; broadcast(); } });

  socket.on('player:join', (name, cb) => {
    const r = game.addPlayer(name);
    if (r.error) { cb && cb({ error: r.error }); socket.emit('actionError', r.error); return; }
    pid = r.id; socket.data.pid = r.id; cb && cb({ id: r.id }); broadcast();
  });
  socket.on('player:resume', (id, cb) => {
    if (game.byId(id)) { pid = id; socket.data.pid = id; cb && cb({ ok: true }); }
    else cb && cb({ error: 'No such player.' });
    socket.emit('state', game.stateFor(pid));
  });

  socket.on('game:start', () => ok(() => game.start()));
  socket.on('game:reset', () => { stopBots(); game.reset(); broadcast(); });

  socket.on('playToBank', (cardId) => ok(() => game.playToBank(pid, cardId)));
  socket.on('playProperty', (a) => ok(() => game.playProperty(pid, a.cardId, a.color)));
  socket.on('moveWild', (a) => ok(() => game.moveWild(pid, a.color, a.cardId, a.toColor)));
  socket.on('playAction', (a) => ok(() => game.playAction(pid, a.cardId, a.opts || {})));
  socket.on('playRent', (a) => ok(() => game.playRent(pid, a.cardId, a.opts || {})));
  socket.on('payCharge', (sel) => ok(() => game.payCharge(pid, sel || {})));
  socket.on('justSayNo', () => ok(() => game.justSayNo(pid)));
  socket.on('jsnRespond', (fight) => ok(() => game.jsnRespond(pid, !!fight)));
  socket.on('resolveSteal', () => ok(() => game.resolveSteal(pid)));
  socket.on('endTurn', () => ok(() => game.endTurn(pid)));
  socket.on('discardCards', (ids) => ok(() => game.discardCards(pid, ids || [])));

  socket.on('disconnect', () => { if (pid && game.phase === 'lobby') { game.removePlayerInLobby(pid); broadcast(); } });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log('\n  ╔══════════════════════════════════════════════╗');
  console.log('  ║             DEAL TYCOON  is live               ║');
  console.log('  ╚══════════════════════════════════════════════╝\n');
  if (process.env.PUBLIC_URL) {
    console.log(`  🌍  Public game link:  ${process.env.PUBLIC_URL.replace(/\/+$/, '')}/play\n`);
  } else {
    console.log(`  📺  Board (on this computer):  http://localhost:${PORT}`);
    console.log(`  📱  Phones on the same Wi-Fi:  ${LAN_URL}\n`);
    console.log(`  (Hosting in the cloud? Open the public URL — the join link adapts automatically.)\n`);
  }
});
