# MOTION STRIKE AR

An original browser-based **First-Person Augmented Reality (AR) Shooter** built with **React**, **Vite**, **Three.js**, **Express**, and **Socket.IO**.

## Mode Breakdown (Honest Status)

| Mode | What It Does | Requires Server? |
| --- | --- | --- |
| **Offline Practice** | Local 3-minute AR match against clearly labeled virtual training robots (`AEGIS-01`, `SENTINEL-04`, `STRIKER-07`). No bots ever pretend to be real online players. | **No** (works 100% offline) |
| **Local Two-Session Testing** | Two independent Socket.IO clients connecting to your running local server (`http://localhost:3000` or `http://localhost:3001`). Verifies room codes, ready checks, countdown, movement sync, shot deduplication, scoring, and reconnect. | **Yes** (`npm run dev` or `npm run start:mp`) |
| **Internet Two-Device Multiplayer** | Two real phones or computers on separate networks connecting over HTTPS/WSS to a deployed Node.js + Socket.IO server (`server/`). | **Yes** (deployed `server/` + `VITE_MULTIPLAYER_SERVER_URL`) |

## Key Features

- **Live First-Person Rear Camera AR**: Fullscreen rear camera (`environment` facingMode on mobile, webcam fallback on desktop) behind a transparent Three.js scene. No raw camera frames, images, or video are ever uploaded or sent to another player.
- **Upgraded First-Person Weapon Viewmodels**: Separate depth-cleared weapon scene with 3 original tactical rifles (`SR-07`, `VX-9`, `LR-4`), Sobel tangent-space PBR normal maps, gloved hands, spring recoil, ADS zoom, FOV adjustment, muzzle flashes, tracers, and GLB-ready socket loader.
- **Genuine Two-Player Online Multiplayer (`MAX_ROOM_PLAYERS = 2`, Zero Bots)**:
  - Unique 6-character private room codes with `?room=CODE` invite link prefill.
  - Dedicated Waiting Lobby showing **Host (`Vanguard`)** and **Guest (`Specter`)** slots, real `WAITING FOR PLAYER` state when alone, outfit customization, Ready toggle, Host-only Start Match button, copy/share invite, and a collapsible **Network Debug Panel** (status, socket ID, room code, connected player count, server URL, ping, last sync event).
  - Distinct human-like remote operator silhouettes (`vanguard` / `specter`) with overhead username + HP bars, smooth interpolation, out-of-order `seq` filtering, mirrored `yaw`/`pitch` aim direction, firing recoil, and muzzle flashes.
  - Modular server-authoritative backend (`server/index.js`, `server/multiplayerCore.js`, `server/rooms.js`, `server/match.js`) enforcing strict 2-player rooms, username sanitization, fire-rate cooldowns, duplicate `shotId` deduplication, authoritative hit/headshot/health/score math, movement bounds, per-socket rate limiting, 25s soft-disconnect grace window with timing-safe in-memory reconnect tokens, and abandoned room cleanup.
  - Strict **16 KB packet cap** (`maxHttpBufferSize`) prevents camera footage or images from ever transiting sockets.

## How Multiplayer AR Coordinates Work

- Each player sees only **their own device's live camera background**.
- Remote operator avatars move and shoot inside a shared virtual coordinate space (opposing duel spawns in virtual meters), **not** real-world room-anchored spatial AR across devices.

## Project Structure

- **Frontend (root)**: `src/`, `index.html`, `vite.config.ts`, `package.json`
  - Reads `VITE_MULTIPLAYER_SERVER_URL` when pointing at a separately hosted Socket.IO server. Leave blank when using the integrated `server.ts` server.
- **Modular Multiplayer Server (`server/`)**:
  - `server/index.js` — standalone Express + Socket.IO server (`PORT` default `3001`, `GET /` & `GET /api/health`)
  - `server/multiplayerCore.js` — shared Socket.IO event wiring (imported by both `server/index.js` and root `server.ts`)
  - `server/rooms.js` — 2-player room lifecycle, rate limiting, validation, reconnect tokens, cleanup
  - `server/match.js` — authoritative countdown, match loop, `seq`-guarded movement, shot dedupe & raycast combat
  - `server/package.json` — minimal runtime deps (`express`, `socket.io`) for standalone hosting

## 1. Local Two-Tab / Two-Session Testing

### Integrated server (single process, port 3000)

```bash
npm install
npm run dev
```

Open two browser tabs at `http://localhost:3000`. In Tab 1 click **Create Room**, share/copy the 6-character code, and in Tab 2 click **Join Room** (or open `http://localhost:3000/?room=CODE`).

### Separate standalone server (port 3001 + Vite on 5173)

Terminal 1:

```bash
npm run start:mp
# or inside server/: npm install && PORT=3001 ALLOWED_ORIGINS=http://localhost:5173 npm start
```

Terminal 2:

```bash
VITE_MULTIPLAYER_SERVER_URL=http://localhost:3001 npx vite --port 5173 --host 0.0.0.0
```

## 2. Actual Internet Two-Device Multiplayer Deployment

Mobile browsers require **HTTPS** for camera and motion sensors, and static frontend hosts do not keep stateful Socket.IO WebSockets alive. Use split hosting:

### Step A — Deploy `server/` (Render / Railway / Fly.io / Koyeb)

1. Push the repository to GitHub and create a **New Web Service**.
2. Set **Root Directory** to `server`.
3. Set **Build Command** to `npm install`.
4. Set **Start Command** to `npm start`.
5. Configure environment variables:
   - `NODE_ENV=production`
   - `ALLOWED_ORIGINS=https://your-frontend.pages.dev` *(exact origin(s), comma-separated; wildcard `*` is disabled in production)*
6. Verify `https://your-server.onrender.com/api/health` returns `{"ok":true,...}`.

### Step B — Deploy Frontend (`dist/`) (Cloudflare Pages / Netlify / Vercel)

1. Set **Build Command** to `npm run build` and **Output Directory** to `dist`.
2. Set environment variable:
   - `VITE_MULTIPLAYER_SERVER_URL=https://your-server.onrender.com` *(no trailing slash)*
3. Deploy, confirm the final HTTPS URL matches `ALLOWED_ORIGINS` on your server, and restart the server if needed.

### Alternative: Single-Service Deployment

If your host supports persistent Node.js WebSockets (Render / Railway / Koyeb), run both together:

- **Build Command**: `npm install && npm run build`
- **Start Command**: `NODE_ENV=production npx tsx server.ts`
- Leave `VITE_MULTIPLAYER_SERVER_URL` empty.

## 3. Untested Deployment Notes

- Local two-client Socket.IO verification (room creation, 2-player cap, countdown cancel on disconnect, reconnect token restore, `seq` filtering, duplicate `shotId` deduplication, fire-rate limiting, health/score sync, and clean room disposal) can be run directly against `http://127.0.0.1:3000`.
- **External internet deployment** across two physical mobile devices on separate cellular/Wi-Fi networks (including reverse-proxy WebSocket upgrades, TLS termination, and Render cold-start wake latency) has **not** been executed in this environment and must be verified after deploying to your hosting providers.

## Privacy & Security

- Camera video stays strictly on each player's device; stopping/exiting gameplay immediately stops all camera tracks.
- Usernames are sanitized and validated server-side; room membership, ready checks, match start, firing rate, duplicate shot IDs, movement bounds, hit detection, headshots, health, and scores are validated server-side.
- Reconnect tokens use `crypto.randomBytes`, are verified with `crypto.timingSafeEqual`, remain strictly in JS memory (never `localStorage`), and are stripped from all broadcasts.
- Production CORS enforces an explicit `ALLOWED_ORIGINS` allowlist and Socket.IO caps payloads at `16 KB`.

## Adding Custom Studio-Rigged GLB Character Avatars

No photorealistic `.glb` human character files are currently bundled inside this repository. Out of the box, remote connected players render using the upgraded human-proportioned procedural operator rigs (`male_vanguard` / **Kai Mercer** and `female_specter` / **Lyra Vance**) with ripstop woven fabric PBR maps, sculpted face/hair, dark tactical apparel, and full state-driven animations (`idle`, `move`, `aim`, `hit`, `eliminate`, `respawn`).

To drop in original or properly licensed mobile-optimized skeletal `.glb` character models later:

1. Place your files under:
   - `public/models/avatars/vanguard_male.glb`
   - `public/models/avatars/specter_female.glb`
2. Register their paths in `AVATAR_GLB_URLS` inside `src/game/avatarLoader.ts`.
3. Recommended skeletal animation clip names (auto-detected & cross-faded):
   - `Idle`, `Move` (or `Run`/`Walk`), `Aim`, `Hit`, `Eliminate` (or `Death`), `Respawn`
4. Optional named sockets inside each GLB:
   - `Muzzle`, `Head`, `RightHand`

Missing or failed GLB files fall back cleanly to the procedural operator rigs with zero broken gameplay.
