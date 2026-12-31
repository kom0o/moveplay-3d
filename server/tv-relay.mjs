import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.resolve(__dirname, '..', 'dist');
const PORT = Number(process.env.PORT || 4173);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.wasm': 'application/wasm'
};

function getLocalLanIp() {
  const interfaces = os.networkInterfaces();
  for (const name of Object.keys(interfaces)) {
    for (const addr of interfaces[name] ?? []) {
      if (addr.family === 'IPv4' && !addr.internal) return addr.address;
    }
  }
  return null;
}

const server = http.createServer((req, res) => {
  const reqUrl = new URL(req.url ?? '/', `http://${req.headers.host}`);

  if (reqUrl.pathname === '/api/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, rooms: rooms.size }));
    return;
  }

  if (reqUrl.pathname === '/api/lan-info') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ lanIp: getLocalLanIp(), port: PORT }));
    return;
  }

  let filePath = path.join(DIST_DIR, reqUrl.pathname === '/' ? 'index.html' : reqUrl.pathname);
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(DIST_DIR, 'index.html');
  }

  if (!fs.existsSync(filePath)) {
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('Run "npm run build" first so dist/ exists.');
    return;
  }

  const ext = path.extname(filePath);
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
  fs.createReadStream(filePath).pipe(res);
});

const rooms = new Map();
const wss = new WebSocketServer({ server, path: '/ws-tv' });

const generateCode = () => {
  let code = '';
  do {
    code = String(Math.floor(1000 + Math.random() * 9000));
  } while (rooms.has(code));
  return code;
};

const safeSend = (ws, payload) => {
  if (ws && ws.readyState === ws.OPEN) ws.send(JSON.stringify(payload));
};

wss.on('connection', (ws) => {
  let joinedCode = null;
  let role = null;

  ws.on('message', (raw) => {
    try {
      const msg = JSON.parse(raw.toString());
      if (msg.type === 'create-room') {
        const code = generateCode();
        rooms.set(code, { code, tv: ws, controller: null });
        joinedCode = code;
        role = 'tv';
        safeSend(ws, { type: 'room-created', code });
        return;
      }
      if (msg.type === 'join-room') {
        const code = String(msg.code ?? '').trim();
        const room = rooms.get(code);
        if (!room || !room.tv) {
          safeSend(ws, { type: 'error', message: 'TV room not found. Check the 4-digit code.' });
          return;
        }
        room.controller = ws;
        joinedCode = code;
        role = 'controller';
        safeSend(ws, { type: 'joined', code });
        safeSend(room.tv, { type: 'controller-connected', code });
        return;
      }
      if (!joinedCode) return;
      const room = rooms.get(joinedCode);
      if (!room) return;
      if (role === 'controller') safeSend(room.tv, msg);
      else if (role === 'tv') safeSend(room.controller, msg);
    } catch {
      // ignore
    }
  });

  ws.on('close', () => {
    if (!joinedCode) return;
    const room = rooms.get(joinedCode);
    if (!room) return;
    if (role === 'tv' && room.tv === ws) {
      safeSend(room.controller, { type: 'tv-disconnected' });
      rooms.delete(joinedCode);
    } else if (role === 'controller' && room.controller === ws) {
      room.controller = null;
      safeSend(room.tv, { type: 'controller-disconnected' });
    }
  });
});

server.listen(PORT, '0.0.0.0', () => {
  const ip = getLocalLanIp() || 'localhost';
  console.log(`MovePlay 3D TV Server running:`);
  console.log(`  Local:   http://localhost:${PORT}`);
  console.log(`  Network: http://${ip}:${PORT}`);
  console.log(`  TV Mode: http://${ip}:${PORT}/?mode=tv`);
});
