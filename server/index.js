import express from 'express';
import http from 'http';
import { Server } from 'socket.io';
import { attachMultiplayer } from './multiplayerCore.js';

const PORT = Number(process.env.PORT) || 3001;
const isProd = process.env.NODE_ENV === 'production';

// Configure allowed frontend origins via comma-separated ALLOWED_ORIGINS env var in production
const allowedOriginsEnv = (process.env.ALLOWED_ORIGINS || '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

const corsOrigin = isProd
  ? allowedOriginsEnv.length > 0
    ? allowedOriginsEnv
    : false
  : true;

const app = express();
app.use((req, res, next) => {
  const reqOrigin = req.headers.origin;
  if (reqOrigin) {
    const allowed =
      corsOrigin === true ||
      (Array.isArray(corsOrigin) && corsOrigin.includes(reqOrigin));
    if (allowed) {
      res.setHeader('Access-Control-Allow-Origin', reqOrigin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    }
  }
  if (req.method === 'OPTIONS') {
    res.sendStatus(204);
    return;
  }
  next();
});
app.use(express.json({ limit: '16kb' }));

const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: corsOrigin,
    methods: ['GET', 'POST'],
  },
  transports: ['websocket', 'polling'],
  // Strict 16 KB packet cap guarantees raw camera footage or images cannot be transmitted
  maxHttpBufferSize: 16 * 1024,
  pingInterval: 10000,
  pingTimeout: 10000,
});

const { getStats } = attachMultiplayer(io);

app.get('/', (_req, res) => {
  res.json({
    ok: true,
    service: 'motion-strike-multiplayer',
    mode: 'two-device-authoritative-socketio',
    message: 'Socket.IO multiplayer backend running. Connect via Socket.IO client.',
    ...getStats(),
  });
});

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'motion-strike-multiplayer',
    timestamp: Date.now(),
    allowedOriginsConfigured: allowedOriginsEnv.length,
    ...getStats(),
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`MOTION STRIKE multiplayer server listening on http://0.0.0.0:${PORT}`);
});
