# MOTION STRIKE AR

An original browser-based **First-Person Augmented Reality (AR) Shooter** built with **React**, **Vite**, **Three.js**, **Express**, and **Socket.IO**.

## Mode Breakdown (Honest Status)

| Mode | What It Does | Requires Server? |
| --- | --- | --- |
| **Offline Practice** | Local 3-minute AR match against clearly labeled human-proportioned virtual practice operatives (`OFFLINE BOT`: `AEGIS-01`, `NOVA-VR`, `SENTINEL-04`, `KESTREL`, `STRIKER-07`). No bots ever pretend to be real online players. | **No** (works 100% offline) |
| **Local Two-Session Testing** | Two independent Socket.IO clients connecting to your running local server (`http://localhost:3000` or `http://localhost:3001`). Verifies room codes, ready checks, countdown, movement sync, shot deduplication, scoring, and reconnect. | **Yes** (`npm run dev` or `npm run start:mp`) |
| **Internet Two-Device Multiplayer** | Two real phones or computers on separate networks connecting over HTTPS/WSS to a deployed Node.js + Socket.IO server (`server/`). | **Yes** (deployed `server/` + `VITE_MULTIPLAYER_SERVER_URL`) |

## Key Features

- **Live First-Person Rear Camera AR**: Fullscreen rear camera (`environment` facingMode on mobile, webcam fallback on desktop) behind a transparent Three.js scene with soft virtual ground shadows (`ShadowMaterial`) and subtle ambient light matching. No raw camera frames, images, or video are ever uploaded or sent to another player.
- **Upgraded First-Person Weapon Viewmodels**: Separate depth-cleared weapon scene with 5 original tactical weapons (`SR-07 Arc Rifle`, `Desert Eagle .50`, `Woodpecker MK-II`, `UMP-45 Tactical`, `M40A5 Sniper`), 7 PBR finishes, Sobel tangent-space normal maps, gloved hands, spring recoil, ADS zoom, FOV adjustment, muzzle flashes, tracers, and GLB-ready loader (`src/game/weaponLoader.ts`).
- **Genuine Two-Player Online Multiplayer (`MAX_ROOM_PLAYERS = 2`, Zero Bots)**:
  - Unique 6-character private room codes with `?room=CODE` invite link prefill.
  - Dedicated Waiting Lobby showing **Host (`Vanguard`)** and **Guest (`Specter`)** slots, real `WAITING FOR PLAYER` state when alone, outfit & avatar customization, Ready toggle, Host-only Start Match button, copy/share invite, and a collapsible **Network Debug Panel** (status, socket ID, room code, connected player count, server URL, ping, last sync event).
  - Distinct human-proportioned operator rigs (`male_vanguard` / `female_specter`) labeled **`ONLINE PLAYER`** with overhead username + HP bars, smooth interpolation, out-of-order `seq` filtering, mirrored `yaw`/`pitch` aim direction, firing recoil, and muzzle flashes.
  - Modular server-authoritative backend (`server/index.js`, `server/multiplayerCore.js`, `server/rooms.js`, `server/match.js`) enforcing strict 2-player rooms, username sanitization, fire-rate cooldowns, duplicate `shotId` deduplication, authoritative hit/headshot/health/score math, movement bounds, per-socket rate limiting, 25s soft-disconnect grace window with timing-safe in-memory reconnect tokens, and abandoned room cleanup.
  - Strict **16 KB packet cap** (`maxHttpBufferSize`) prevents camera footage or images from ever transiting sockets.

## How Multiplayer AR Coordinates Work

- Each player sees only **their own device's live camera background**.
- Remote operator avatars move and shoot inside a shared virtual coordinate space (opposing duel spawns in virtual meters), **not** real-world room-anchored spatial AR across devices.

## Project Structure

- **Frontend (root)**: `src/`, `index.html`, `vite.config.ts`, `vercel.json`, `package.json`
  - Reads `VITE_MULTIPLAYER_SERVER_URL` when pointing at a separately hosted Socket.IO server. Leave blank when using the integrated `server.ts` server.
- **Modular Multiplayer Server (`server/`)**:
  - `server/index.js` — standalone Express + Socket.IO server (`PORT` default `3001`, CORS-enabled `GET /` & `GET /api/health`)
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

## 2. Internet Two-Device Multiplayer Deployment (Vercel + Render / Railway)

Vercel serves the static Vite frontend (`dist/`) and does not host persistent stateful Socket.IO WebSockets. Deploy the `server/` directory on a Node.js host with WebSocket support (Render, Railway, Fly.io, or Koyeb), then connect your Vercel project to that backend URL:

### Step A — Deploy `server/` (Render / Railway / Fly.io)

1. Connect your GitHub repository to Render/Railway and create a **Web Service**.
2. Set **Root Directory** to `server`.
3. Set **Build Command** to `npm install`.
4. Set **Start Command** to `npm start`.
5. Configure environment variables on the backend service:
   - `NODE_ENV=production`
   - `ALLOWED_ORIGINS=https://game-web-xi-blond.vercel.app` *(add any custom frontend domain comma-separated without trailing slash)*
6. Deploy and verify `https://<your-deployed-backend>/api/health` returns `{"ok":true,"service":"motion-strike-multiplayer",...}`.

### Step B — Configure Vercel Frontend (`https://game-web-xi-blond.vercel.app/`)

1. Keep `vercel.json` at the repo root (**Build Command**: `npm run build`, **Output Directory**: `dist`).
2. In **Vercel Project Settings -> Environment Variables**, add:
   - Name: `VITE_MULTIPLAYER_SERVER_URL`
   - Value: `https://<your-deployed-backend>` *(exact Render/Railway HTTPS URL, no trailing slash)*
3. Trigger a **Redeploy** on Vercel so Vite bakes `VITE_MULTIPLAYER_SERVER_URL` into the static production bundle.

### Alternative: Single-Service Deployment

If deploying the whole app to a persistent Node.js host (Render / Railway / Koyeb):

- **Build Command**: `npm install && npm run build`
- **Start Command**: `NODE_ENV=production npx tsx server.ts`
- Leave `VITE_MULTIPLAYER_SERVER_URL` unset.

## 3. Verification & Asset Status

- Automated two-client Socket.IO verification tests room creation, 2-player cap, avatar/weapon sync, match start, movement sync, shot deduplication, hit/health/score updates, temporary disconnect + reconnect token restore, and room cleanup locally.
- **External internet deployment** across two physical mobile devices on separate networks must be verified after deploying `server/` and redeploying Vercel with `VITE_MULTIPLAYER_SERVER_URL`.
- **Optional Studio GLB Assets (Currently Missing)**: No `.glb` files are bundled under `public/models/` (`public/models/avatars/*.glb`, `public/models/weapons/*.glb`, `public/models/env/hangar.glb`). Procedural human-proportioned operators and procedural PBR weapons run automatically with hot-swap GLB/DRACO/KTX2 loaders ready in `src/game/avatarLoader.ts` and `src/game/weaponLoader.ts`.

