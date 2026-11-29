const connectScreen = document.getElementById('connectScreen');
const serverUrlInput = document.getElementById('serverUrlInput');
const connectBtn = document.getElementById('connectBtn');
const connectError = document.getElementById('connectError');
const changeServerLink = document.getElementById('changeServerLink');

const lobby = document.getElementById('lobby');
const waitBox = document.getElementById('waitBox');
const errorBox = document.getElementById('error');
const shownRoom = document.getElementById('shownRoom');
const playersBox = document.getElementById('players');
const startBtn = document.getElementById('startBtn');
const joinBtn = document.getElementById('joinBtn');
const mapPicker = document.getElementById('mapPicker');
const mapReadonly = document.getElementById('mapReadonly');

const gameWrap = document.getElementById('gameWrap');
const roomCodeEl = document.getElementById('roomCode');
const statusEl = document.getElementById('status');
const timerEl = document.getElementById('timer');
const players2 = document.getElementById('players2');
const overlay = document.getElementById('overlay');
const canvas = document.getElementById('canvas');
const ctx = canvas.getContext('2d');

let selfId = null;
let latestState = null;
let inGame = false;
let sizedForMap = null;
let availableMaps = [];
let socket = null;

const isEmbeddedApp = location.protocol === 'file:' || typeof Neutralino !== 'undefined';
const DEFAULT_SERVER_URL = 'https://tag-game-a1iv.onrender.com';

function safeGet(key) { try { return localStorage.getItem(key); } catch (e) { return null; } }
function safeSet(key, val) { try { localStorage.setItem(key, val); } catch (e) {} }
function safeRemove(key) { try { localStorage.removeItem(key); } catch (e) {} }

function bindSocketEvents() {
  socket.on('joinError', (msg) => { errorBox.textContent = msg; });

  socket.on('joined', ({ roomId, selfId: id, maps }) => {
    selfId = id;
    availableMaps = maps;
    shownRoom.textContent = roomId;
    roomCodeEl.textContent = roomId;
    waitBox.style.display = 'block';
    mapPicker.innerHTML = '';
    for (const m of maps) {
      const btn = document.createElement('button');
      btn.textContent = m.name;
      btn.dataset.mapId = m.id;
      btn.className = 'mapBtn';
      btn.onclick = () => socket.emit('selectMap', m.id);
      mapPicker.appendChild(btn);
    }
  });

  socket.on('state', onState);
}

function connect(url) {
  if (socket) socket.disconnect();
  socket = url ? io(url, { transports: ['websocket', 'polling'] }) : io();
  bindSocketEvents();
  connectScreen.style.display = 'none';
  lobby.style.display = 'flex';
  changeServerLink.style.display = isEmbeddedApp ? 'block' : 'none';
}

connectBtn.onclick = () => {
  const url = serverUrlInput.value.trim().replace(/\/+$/, '');
  if (!url) { connectError.textContent = 'Nhập địa chỉ server.'; return; }
  connectError.textContent = 'Đang kết nối...';
  const testSocket = io(url, { transports: ['websocket', 'polling'], reconnection: false, timeout: 6000 });
  testSocket.on('connect', () => {
    safeSet('serverUrl', url);
    testSocket.disconnect();
    connect(url);
  });
  testSocket.on('connect_error', (err) => {
    connectError.textContent = 'Không kết nối được: ' + (err && err.message ? err.message : 'kiểm tra lại địa chỉ');
    testSocket.disconnect();
  });
};

changeServerLink.onclick = () => {
  safeRemove('serverUrl');
  if (socket) { socket.disconnect(); socket = null; }
  lobby.style.display = 'none';
  gameWrap.style.display = 'none';
  connectScreen.style.display = 'flex';
  connectError.textContent = '';
  serverUrlInput.value = '';
};

(function init() {
  if (isEmbeddedApp) {
    connect(safeGet('serverUrl') || DEFAULT_SERVER_URL);
  } else {
    connect('');
  }
})();

joinBtn.onclick = () => {
  const name = document.getElementById('nameInput').value.trim() || 'Player';
  const roomId = document.getElementById('roomInput').value.trim();
  errorBox.textContent = '';
  socket.emit('join', { roomId, name });
};

startBtn.onclick = () => socket.emit('startGame');

function onState(state) {
  latestState = state;
  const isHost = state.hostId === selfId;

  if (state.status === 'waiting') {
    lobby.style.display = 'flex';
    gameWrap.style.display = 'none';
    overlay.style.display = 'none';
    inGame = false;
    sizedForMap = null;
    renderLobbyPlayers(state);

    mapPicker.style.display = isHost ? 'flex' : 'none';
    mapReadonly.style.display = isHost ? 'none' : 'block';
    const mapName = (availableMaps.find(m => m.id === state.mapId) || {}).name || state.mapId;
    mapReadonly.textContent = 'Bản đồ: ' + mapName + ' (do chủ phòng chọn)';
    [...mapPicker.children].forEach(b => b.classList.toggle('active', b.dataset.mapId === state.mapId));
    startBtn.style.display = isHost ? 'block' : 'none';
    startBtn.disabled = state.players.length < 2;
    if (!isHost) {
      const info = document.getElementById('nonHostInfo');
      info.style.display = 'block';
      info.textContent = state.players.length < 2 ? 'Đang chờ thêm người chơi...' : 'Đang chờ chủ phòng bắt đầu...';
    } else {
      document.getElementById('nonHostInfo').style.display = 'none';
    }
  } else {
    lobby.style.display = 'none';
    gameWrap.style.display = 'flex';
    inGame = true;
    ensureCanvasSize(state.mapId);
    renderGamePlayers(state);
    if (state.status === 'countdown') {
      overlay.style.display = 'flex';
      const left = Math.max(0, Math.ceil((state.countdownEndsAt - Date.now()) / 1000));
      overlay.textContent = left > 0 ? left : 'Bắt đầu!';
      statusEl.textContent = 'Sắp bắt đầu...';
    } else if (state.status === 'playing') {
      overlay.style.display = 'none';
      const me = state.players.find(p => p.id === selfId);
      if (me && me.isIt) {
        statusEl.textContent = me.frozen ? 'Bạn bị DÍNH! Chờ chút rồi đuổi...' : 'Bạn đang bị DÍNH — chạm người khác để thoát!';
      } else {
        statusEl.textContent = 'Chạy đi! Đừng để người màu đỏ chạm vào';
      }
    } else if (state.status === 'ended') {
      overlay.style.display = 'flex';
      const loser = state.players.find(p => p.isIt);
      const box = document.createElement('div');
      box.style.cssText = 'text-align:center;font-size:24px;white-space:pre-line';
      if (!loser) box.textContent = 'Kết thúc!';
      else if (loser.id === selfId) box.textContent = 'Hết giờ!\n💀 Bạn đang bị dính — THUA!';
      else box.textContent = `Hết giờ!\n💀 ${loser.name} thua\n🏆 Bạn thắng!`;
      overlay.replaceChildren(box);
      statusEl.textContent = 'Về sảnh sau 5s...';
    }
  }
}

function ensureCanvasSize(mapId) {
  if (sizedForMap === mapId) return;
  const map = MAPS[mapId];
  if (!map) return;
  canvas.width = map.w;
  canvas.height = map.h;
  sizedForMap = mapId;
}

function renderLobbyPlayers(state) {
  playersBox.innerHTML = '';
  for (const p of state.players) {
    const el = document.createElement('span');
    el.className = 'tag';
    el.style.borderLeft = `4px solid ${p.color}`;
    el.textContent = p.name + (p.id === selfId ? ' (bạn)' : '') + (p.id === state.hostId ? ' 👑' : '');
    playersBox.appendChild(el);
  }
}

function renderGamePlayers(state) {
  players2.innerHTML = '';
  for (const p of state.players) {
    const el = document.createElement('span');
    el.className = 'tag';
    el.style.borderLeft = `4px solid ${p.color}`;
    el.textContent = p.name + (p.id === selfId ? ' (bạn)' : '') + (p.isIt ? ' 🔥 đang bị dính' : '');
    players2.appendChild(el);
  }
}

function draw() {
  requestAnimationFrame(draw);
  if (!latestState) return;
  const map = MAPS[latestState.mapId] || MAPS.classic;

  ctx.fillStyle = map.bg || '#1b1e24';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  for (const pl of map.platforms) {
    ctx.fillStyle = '#4e3b2b';
    ctx.fillRect(pl.x, pl.y, pl.w, pl.h);
    ctx.fillStyle = '#6fbf73';
    ctx.fillRect(pl.x, pl.y, pl.w, 6);
  }

  if (latestState.status === 'playing') {
    const left = Math.max(0, Math.ceil((latestState.roundEndsAt - Date.now()) / 1000));
    timerEl.textContent = `⏱ ${left}s`;
  } else {
    timerEl.textContent = '';
  }

  const PW = 30, PH = 42;
  for (const p of latestState.players) {
    ctx.globalAlpha = p.frozen ? 0.45 : 1;
    ctx.fillStyle = p.isIt ? '#ff1744' : p.color;
    roundRect(p.x, p.y, PW, PH, 8);
    ctx.fill();
    if (p.isIt || p.id === selfId) {
      ctx.lineWidth = p.isIt ? 3 : 2;
      ctx.strokeStyle = p.isIt ? '#ffccbc' : '#fff';
      roundRect(p.x, p.y, PW, PH, 8);
      ctx.stroke();
    }
    ctx.fillStyle = '#fff';
    ctx.font = '12px system-ui';
    ctx.textAlign = 'center';
    ctx.fillText(p.name, p.x + PW / 2, p.y - 8);
  }
  ctx.globalAlpha = 1;
}
function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
draw();

const keys = { left: false, right: false, jump: false };
function sendInput() { if (socket) socket.emit('input', keys); }
window.addEventListener('keydown', (e) => {
  if (!inGame) return;
  if (['ArrowLeft', 'a', 'A'].includes(e.key)) keys.left = true;
  if (['ArrowRight', 'd', 'D'].includes(e.key)) keys.right = true;
  if (['ArrowUp', 'w', 'W', ' '].includes(e.key)) { keys.jump = true; e.preventDefault(); }
  sendInput();
});
window.addEventListener('keyup', (e) => {
  if (['ArrowLeft', 'a', 'A'].includes(e.key)) keys.left = false;
  if (['ArrowRight', 'd', 'D'].includes(e.key)) keys.right = false;
  if (['ArrowUp', 'w', 'W', ' '].includes(e.key)) keys.jump = false;
  sendInput();
});
