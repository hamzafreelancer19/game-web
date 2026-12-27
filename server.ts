import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { Server } from 'socket.io';
import { attachMultiplayer } from './server/multiplayerCore.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

const allowedOriginsEnv = (process.env.ALLOWED_ORIGINS || '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

async function createServer() {
  const app = express();
  app.use(express.json({ limit: '16kb' }));

  const server = http.createServer(app);
  const io = new Server(server, {
    cors: {
      origin: isProd ? (allowedOriginsEnv.length > 0 ? allowedOriginsEnv : false) : true,
      methods: ['GET', 'POST'],
    },
    maxHttpBufferSize: 16 * 1024,
    pingInterval: 10000,
    pingTimeout: 10000,
  });

  const { getStats } = attachMultiplayer(io);

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'motion-strike-multiplayer',
      ...getStats(),
    });
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`MOTION STRIKE server listening on http://0.0.0.0:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
