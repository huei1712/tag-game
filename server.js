const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const MAPS = require('./public/maps.js');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static('public'));

const PLAYER_W = 30;
const PLAYER_H = 42;
const MOVE_SPEED = 260;
const GRAVITY = 2000;
const JUMP_V = -700;
const MAX_FALL = 900;
const MAX_PLAYERS = 6;
const TAG_IMMUNITY_MS = 2000;
const FREEZE_MS = 1000;
const START_FREEZE_MS = 2000;
const ROUND_MS = 75000;
const COUNTDOWN_MS = 3000;
const FALL_RESPAWN_Y_MARGIN = 150;
const COLORS = ['#4fc3f7', '#ffd740', '#69f0ae', '#ba68c8', '#90a4ae', '#f06292'];
const DEFAULT_MAP = 'classic';

const rooms = new Map();

function makeRoomId() {
  let id;
  do { id = Math.random().toString(36).slice(2, 6).toUpperCase(); } while (rooms.has(id));
  return id;
}

function createRoom() {
  const id = makeRoomId();
  const room = {
    id,
    players: new Map(),
    status: 'waiting',
    mapId: DEFAULT_MAP,
    hostId: null,
    itId: null,
    countdownEndsAt: 0,
    roundEndsAt: 0,
    loop: null,
  };
  rooms.set(id, room);
  return room;
}

function aabbOverlap(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function randomSpawn(map) {
  const s = map.spawns[Math.floor(Math.random() * map.spawns.length)];
  return { x: s.x, y: s.y };
}

function publicState(room) {
  return {
    id: room.id,
    status: room.status,
    mapId: room.mapId,
    hostId: room.hostId,
    itId: room.itId,
    countdownEndsAt: room.countdownEndsAt,
    roundEndsAt: room.roundEndsAt,
    players: [...room.players.values()].map(p => ({
      id: p.id, name: p.name, color: p.color,
      x: p.x, y: p.y, isIt: p.id === room.itId,
      frozen: Date.now() < p.frozenUntil,
    })),
  };
}

function broadcast(room) {
  io.to(room.id).emit('state', publicState(room));
}

function reassignHost(room) {
  const ids = [...room.players.keys()];
  room.hostId = ids.length ? ids[0] : null;
}

function startCountdown(room) {
  room.status = 'countdown';
  room.countdownEndsAt = Date.now() + COUNTDOWN_MS;
  broadcast(room);
  setTimeout(() => {
    if (room.status !== 'countdown') return;
    beginRound(room);
  }, COUNTDOWN_MS);
}

function beginRound(room) {
  const ids = [...room.players.keys()];
  if (ids.length < 2) { room.status = 'waiting'; broadcast(room); return; }
  const map = MAPS[room.mapId] || MAPS[DEFAULT_MAP];
  room.itId = ids[Math.floor(Math.random() * ids.length)];
  room.status = 'playing';
  room.roundEndsAt = Date.now() + ROUND_MS;
  for (const p of room.players.values()) {
    const spawn = randomSpawn(map);
    p.x = spawn.x; p.y = spawn.y;
    p.vx = 0; p.vy = 0; p.onGround = false;
    p.input = { left: false, right: false, jump: false };
    p.immuneUntil = 0;
    p.frozenUntil = p.id === room.itId ? Date.now() + START_FREEZE_MS : 0;
  }

  let last = Date.now();
  room.loop = setInterval(() => {
    const now = Date.now();
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const platforms = map.platforms;

    for (const p of room.players.values()) {
      const frozen = now < p.frozenUntil;
      p.vx = frozen ? 0 : ((p.input.right ? 1 : 0) - (p.input.left ? 1 : 0)) * MOVE_SPEED;

      p.x += p.vx * dt;
      for (const pl of platforms) {
        const box = { x: p.x, y: p.y, w: PLAYER_W, h: PLAYER_H };
        if (aabbOverlap(box, pl)) {
          if (p.vx > 0) p.x = pl.x - PLAYER_W;
          else if (p.vx < 0) p.x = pl.x + pl.w;
        }
      }
      p.x = Math.max(0, Math.min(map.w - PLAYER_W, p.x));

      p.vy = Math.min(MAX_FALL, p.vy + GRAVITY * dt);
      if (!frozen && p.input.jump && p.onGround) { p.vy = JUMP_V; p.onGround = false; }

      p.y += p.vy * dt;
      p.onGround = false;
      for (const pl of platforms) {
        const box = { x: p.x, y: p.y, w: PLAYER_W, h: PLAYER_H };
        if (aabbOverlap(box, pl)) {
          if (p.vy > 0) { p.y = pl.y - PLAYER_H; p.vy = 0; p.onGround = true; }
          else if (p.vy < 0) { p.y = pl.y + pl.h; p.vy = 0; }
        }
      }

      if (p.y > map.h + FALL_RESPAWN_Y_MARGIN) {
        const spawn = randomSpawn(map);
        p.x = spawn.x; p.y = spawn.y; p.vx = 0; p.vy = 0;
        p.immuneUntil = now + TAG_IMMUNITY_MS;
      }
    }

    const itP = room.players.get(room.itId);
    if (itP && now >= itP.frozenUntil) {
      const itBox = { x: itP.x, y: itP.y, w: PLAYER_W, h: PLAYER_H };
      for (const p of room.players.values()) {
        if (p.id === room.itId) continue;
        if (now < p.immuneUntil) continue;
        const pBox = { x: p.x, y: p.y, w: PLAYER_W, h: PLAYER_H };
        if (aabbOverlap(itBox, pBox)) {
          itP.immuneUntil = now + TAG_IMMUNITY_MS;
          p.frozenUntil = now + FREEZE_MS;
          room.itId = p.id;
          break;
        }
      }
    }

    if (now >= room.roundEndsAt) { endRound(room); return; }
    broadcast(room);
  }, 1000 / 60);
}

function endRound(room) {
  clearInterval(room.loop);
  room.loop = null;
  room.status = 'ended';
  broadcast(room);
  setTimeout(() => {
    if (room.players.size === 0) { rooms.delete(room.id); return; }
    room.status = 'waiting';
    room.itId = null;
    broadcast(room);
  }, 5000);
}

io.on('connection', (socket) => {
  let joinedRoomId = null;

  socket.on('join', ({ roomId, name }) => {
    let room;
    if (roomId) {
      room = rooms.get(roomId.toUpperCase());
      if (!room) { socket.emit('joinError', 'Không tìm thấy phòng.'); return; }
    } else {
      room = createRoom();
    }
    if (room.players.size >= MAX_PLAYERS) { socket.emit('joinError', 'Phòng đã đầy (tối đa 6 người).'); return; }
    if (room.status === 'playing' || room.status === 'countdown') { socket.emit('joinError', 'Trận đang diễn ra, hãy đợi lượt sau.'); return; }

    const color = COLORS[room.players.size % COLORS.length];
    const map = MAPS[room.mapId] || MAPS[DEFAULT_MAP];
    const spawn = randomSpawn(map);
    const player = {
      id: socket.id, name: (name || 'Player').slice(0, 16), color,
      x: spawn.x, y: spawn.y, vx: 0, vy: 0, onGround: false,
      input: { left: false, right: false, jump: false },
      immuneUntil: 0, frozenUntil: 0,
    };
    room.players.set(socket.id, player);
    if (!room.hostId) room.hostId = socket.id;
    joinedRoomId = room.id;
    socket.join(room.id);
    socket.emit('joined', { roomId: room.id, selfId: socket.id, maps: Object.values(MAPS).map(m => ({ id: m.id, name: m.name })) });
    broadcast(room);
  });

  socket.on('input', ({ left, right, jump }) => {
    if (!joinedRoomId) return;
    const room = rooms.get(joinedRoomId);
    const p = room && room.players.get(socket.id);
    if (!p) return;
    p.input = { left: !!left, right: !!right, jump: !!jump };
  });

  socket.on('selectMap', (mapId) => {
    if (!joinedRoomId) return;
    const room = rooms.get(joinedRoomId);
    if (!room || room.status !== 'waiting') return;
    if (room.hostId !== socket.id) return;
    if (!MAPS[mapId]) return;
    room.mapId = mapId;
    broadcast(room);
  });

  socket.on('startGame', () => {
    if (!joinedRoomId) return;
    const room = rooms.get(joinedRoomId);
    if (!room || room.status !== 'waiting') return;
    if (room.hostId !== socket.id) return;
    if (room.players.size < 2) return;
    startCountdown(room);
  });

  socket.on('disconnect', () => {
    if (!joinedRoomId) return;
    const room = rooms.get(joinedRoomId);
    if (!room) return;
    room.players.delete(socket.id);
    if (room.players.size === 0) {
      if (room.loop) clearInterval(room.loop);
      rooms.delete(room.id);
      return;
    }
    if (room.hostId === socket.id) reassignHost(room);
    if (room.itId === socket.id) {
      const ids = [...room.players.keys()];
      room.itId = ids[Math.floor(Math.random() * ids.length)];
      room.players.get(room.itId).frozenUntil = Date.now() + FREEZE_MS;
    }
    broadcast(room);
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`Tag game server on :${PORT}`));
