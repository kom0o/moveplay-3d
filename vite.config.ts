import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import os from 'node:os';
import { WebSocketServer, type WebSocket } from 'ws';

interface Room {
  code: string;
  tv: WebSocket | null;
  controller: WebSocket | null;
  lastActivity: number;
}

function getLocalLanIp(): string | null {
  const interfaces = os.networkInterfaces();
  for (const name of Object.keys(interfaces)) {
    const addrs = interfaces[name];
    if (!addrs) continue;
    for (const addr of addrs) {
      if (addr.family === 'IPv4' && !addr.internal) {
        return addr.address;
      }
    }
  }
  return null;
}

function tvRelayPlugin(): Plugin {
  const rooms = new Map<string, Room>();

  const generateCode = () => {
    let code = '';
    do {
      code = String(Math.floor(1000 + Math.random() * 9000));
    } while (rooms.has(code));
    return code;
  };

  const safeSend = (ws: WebSocket | null, payload: unknown) => {
    if (ws && ws.readyState === ws.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  };

  return {
    name: 'moveplay-tv-relay',
    configureServer(server) {
      server.middlewares.use('/api/lan-info', (_req, res) => {
        res.setHeader('Content-Type', 'application/json');
        res.end(
          JSON.stringify({
            lanIp: getLocalLanIp(),
            port: server.config.server.port ?? 5173
          })
        );
      });

      const wss = new WebSocketServer({ noServer: true });

      server.httpServer?.on('upgrade', (request, socket, head) => {
        const url = request.url ?? '';
        if (!url.startsWith('/ws-tv')) return;
        wss.handleUpgrade(request, socket, head, (ws) => {
          wss.emit('connection', ws, request);
        });
      });

      wss.on('connection', (ws) => {
        let joinedCode: string | null = null;
        let role: 'tv' | 'controller' | null = null;

        ws.on('message', (raw) => {
          try {
            const msg = JSON.parse(raw.toString());

            if (msg.type === 'create-room') {
              const requested =
                typeof msg.code === 'string' && /^\d{4}$/.test(msg.code) ? msg.code : null;
              const code = requested && !rooms.has(requested) ? requested : generateCode();
              rooms.set(code, {
                code,
                tv: ws,
                controller: null,
                lastActivity: Date.now()
              });
              joinedCode = code;
              role = 'tv';
              safeSend(ws, { type: 'room-created', code });
              return;
            }

            if (msg.type === 'join-room') {
              const code = String(msg.code ?? '').trim();
              const room = rooms.get(code);
              if (!room || !room.tv) {
                safeSend(ws, {
                  type: 'error',
                  message: 'TV room not found. Make sure TV Mode is open and check the 4-digit code.'
                });
                return;
              }
              if (room.controller && room.controller !== ws) {
                safeSend(room.controller, { type: 'replaced' });
              }
              room.controller = ws;
              room.lastActivity = Date.now();
              joinedCode = code;
              role = 'controller';
              safeSend(ws, { type: 'joined', code });
              safeSend(room.tv, { type: 'controller-connected', code });
              return;
            }

            if (!joinedCode) return;
            const room = rooms.get(joinedCode);
            if (!room) return;
            room.lastActivity = Date.now();

            if (role === 'controller') {
              safeSend(room.tv, msg);
            } else if (role === 'tv') {
              safeSend(room.controller, msg);
            }
          } catch {
            // ignore malformed JSON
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
    }
  };
}

export default defineConfig({
  plugins: [react(), tvRelayPlugin()],
  server: {
    host: true,
    port: 5173
  }
});
