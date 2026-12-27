import * as THREE from 'three';

export interface ArenaTextures {
  floorColor: THREE.CanvasTexture;
  floorRoughness: THREE.CanvasTexture;
  wallColor: THREE.CanvasTexture;
  hazardColor: THREE.CanvasTexture;
  grassColor: THREE.CanvasTexture;
  asphaltColor: THREE.CanvasTexture;
  crateColor: THREE.CanvasTexture;
  containerColor: THREE.CanvasTexture;
  helipadColor: THREE.CanvasTexture;
  skyEquirect: THREE.CanvasTexture;
  sunGlow: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  humanShadow: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return { canvas, ctx };
}

export function createArenaTextures(maxAnisotropy: number): ArenaTextures {
  const aniso = Math.max(1, Math.min(8, maxAnisotropy || 1));

  // 1. Realistic dusty earth, sun-baked meadow & gravel compound ground
  const { canvas: fColC, ctx: fCol } = makeCanvas(512, 512);
  fCol.fillStyle = '#9b8b6f';
  fCol.fillRect(0, 0, 512, 512);

  // Soft natural patches of dry dirt and warm grass moss
  for (let i = 0; i < 65; i++) {
    const x = (i * 83) % 512;
    const y = (i * 149) % 512;
    const r = 28 + (i % 5) * 18;
    const gr = fCol.createRadialGradient(x, y, 4, x, y, r);
    if (i % 3 === 0) {
      gr.addColorStop(0, 'rgba(104, 128, 72, 0.34)');
      gr.addColorStop(1, 'rgba(104, 128, 72, 0)');
    } else if (i % 3 === 1) {
      gr.addColorStop(0, 'rgba(182, 160, 122, 0.28)');
      gr.addColorStop(1, 'rgba(182, 160, 122, 0)');
    } else {
      gr.addColorStop(0, 'rgba(116, 100, 78, 0.26)');
      gr.addColorStop(1, 'rgba(116, 100, 78, 0)');
    }
    fCol.fillStyle = gr;
    fCol.beginPath();
    fCol.arc(x, y, r, 0, Math.PI * 2);
    fCol.fill();
  }
  // Fine gravel pebbles & organic grain
  for (let i = 0; i < 2400; i++) {
    const x = (i * 97 + (i % 13) * 19) % 512;
    const y = (i * 193 + (i % 7) * 31) % 512;
    const s = 1 + (i % 3);
    fCol.fillStyle = i % 3 === 0 ? 'rgba(235,224,200,0.22)' : i % 3 === 1 ? 'rgba(65,56,42,0.2)' : 'rgba(92,115,62,0.18)';
    fCol.fillRect(x, y, s, s);
  }
  const floorColor = new THREE.CanvasTexture(fColC);
  floorColor.wrapS = floorColor.wrapT = THREE.RepeatWrapping;
  floorColor.repeat.set(9, 9);
  floorColor.colorSpace = THREE.SRGBColorSpace;
  floorColor.anisotropy = aniso;

  // 2. Floor Roughness (matte earth)
  const { canvas: fRC, ctx: fR } = makeCanvas(256, 256);
  fR.fillStyle = '#dadada';
  fR.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 400; i++) {
    fR.fillStyle = i % 2 === 0 ? '#c4c4c4' : '#e8e8e8';
    fR.fillRect((i * 47) % 256, (i * 91) % 256, 6, 6);
  }
  const floorRoughness = new THREE.CanvasTexture(fRC);
  floorRoughness.wrapS = floorRoughness.wrapT = THREE.RepeatWrapping;
  floorRoughness.repeat.set(9, 9);
  floorRoughness.anisotropy = aniso;

  // 3. Weathered Plaster / Concrete Compound Wall Texture
  const { canvas: wColC, ctx: wCol } = makeCanvas(256, 256);
  wCol.fillStyle = '#d1c7b7';
  wCol.fillRect(0, 0, 256, 256);
  // Subtle stucco & brick band weathering
  for (let i = 0; i < 900; i++) {
    wCol.fillStyle = i % 2 === 0 ? 'rgba(255,250,240,0.15)' : 'rgba(95,82,66,0.14)';
    wCol.fillRect((i * 61) % 256, (i * 113) % 256, 5, 3);
  }
  // Base dirt splash gradient
  const wGrad = wCol.createLinearGradient(0, 0, 0, 256);
  wGrad.addColorStop(0, 'rgba(255,255,255,0.08)');
  wGrad.addColorStop(0.75, 'rgba(130,115,95,0.08)');
  wGrad.addColorStop(1, 'rgba(72,62,48,0.42)');
  wCol.fillStyle = wGrad;
  wCol.fillRect(0, 0, 256, 256);
  // Concrete slab joints
  wCol.strokeStyle = 'rgba(84, 74, 62, 0.42)';
  wCol.lineWidth = 2;
  wCol.strokeRect(2, 2, 124, 252);
  wCol.strokeRect(130, 2, 124, 252);
  // Subtle ochre tactical band
  wCol.fillStyle = 'rgba(176, 118, 62, 0.25)';
  wCol.fillRect(0, 178, 256, 18);

  const wallColor = new THREE.CanvasTexture(wColC);
  wallColor.wrapS = wallColor.wrapT = THREE.RepeatWrapping;
  wallColor.colorSpace = THREE.SRGBColorSpace;
  wallColor.anisotropy = aniso;

  // 4. Faded Construction Amber/White Caution Barricade Texture
  const { canvas: hColC, ctx: hCol } = makeCanvas(256, 64);
  hCol.fillStyle = '#e7e2d8';
  hCol.fillRect(0, 0, 256, 64);
  hCol.fillStyle = '#d97706';
  for (let x = -64; x < 320; x += 48) {
    hCol.beginPath();
    hCol.moveTo(x, 64);
    hCol.lineTo(x + 24, 64);
    hCol.lineTo(x + 48, 0);
    hCol.lineTo(x + 24, 0);
    hCol.closePath();
    hCol.fill();
  }
  const hazardColor = new THREE.CanvasTexture(hColC);
  hazardColor.wrapS = hazardColor.wrapT = THREE.RepeatWrapping;
  hazardColor.repeat.set(3, 1);
  hazardColor.colorSpace = THREE.SRGBColorSpace;
  hazardColor.anisotropy = aniso;

  // 5. Lush Sunlit Island Grass Texture
  const { canvas: gColC, ctx: gCol } = makeCanvas(256, 256);
  gCol.fillStyle = '#567d3d';
  gCol.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2000; i++) {
    const x = (i * 53 + (i % 19) * 11) % 256;
    const y = (i * 127 + (i % 17) * 7) % 256;
    gCol.fillStyle = i % 3 === 0 ? '#6e9a46' : i % 3 === 1 ? '#456830' : '#85ab4f';
    gCol.fillRect(x, y, 3, 7);
  }
  const grassColor = new THREE.CanvasTexture(gColC);
  grassColor.wrapS = grassColor.wrapT = THREE.RepeatWrapping;
  grassColor.repeat.set(4, 4);
  grassColor.colorSpace = THREE.SRGBColorSpace;
  grassColor.anisotropy = aniso;

  // 6. Weathered Asphalt Road Texture
  const { canvas: aColC, ctx: aCol } = makeCanvas(256, 256);
  aCol.fillStyle = '#4b4e52';
  aCol.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1600; i++) {
    aCol.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(20,20,22,0.16)';
    aCol.fillRect((i * 71) % 256, (i * 137) % 256, 2, 2);
  }
  // Dashed faded yellow road centerline
  aCol.fillStyle = 'rgba(234, 198, 96, 0.72)';
  aCol.fillRect(122, 16, 12, 84);
  aCol.fillRect(122, 148, 12, 84);
  const asphaltColor = new THREE.CanvasTexture(aColC);
  asphaltColor.wrapS = asphaltColor.wrapT = THREE.RepeatWrapping;
  asphaltColor.colorSpace = THREE.SRGBColorSpace;
  asphaltColor.anisotropy = aniso;

  // 7. Military Wooden Supply Crate Texture
  const { canvas: cColC, ctx: cCol } = makeCanvas(256, 256);
  cCol.fillStyle = '#9b6e42';
  cCol.fillRect(0, 0, 256, 256);
  // Horizontal planks
  for (let y = 0; y < 256; y += 32) {
    cCol.fillStyle = y % 64 === 0 ? '#a87849' : '#8e6238';
    cCol.fillRect(0, y, 256, 30);
    cCol.fillStyle = '#5c3d22';
    cCol.fillRect(0, y + 30, 256, 2);
  }
  // Frame & diagonal cross brace
  cCol.strokeStyle = '#6f4b2a';
  cCol.lineWidth = 20;
  cCol.strokeRect(10, 10, 236, 236);
  cCol.beginPath();
  cCol.moveTo(16, 240);
  cCol.lineTo(240, 16);
  cCol.stroke();
  const crateColor = new THREE.CanvasTexture(cColC);
  crateColor.colorSpace = THREE.SRGBColorSpace;
  crateColor.anisotropy = aniso;

  // 8. Corrugated Shipping Container Texture
  const { canvas: scC, ctx: sc } = makeCanvas(256, 256);
  sc.fillStyle = '#36586b';
  sc.fillRect(0, 0, 256, 256);
  for (let x = 0; x < 256; x += 16) {
    sc.fillStyle = '#426b82';
    sc.fillRect(x, 0, 7, 256);
    sc.fillStyle = '#253f4e';
    sc.fillRect(x + 7, 0, 5, 256);
  }
  sc.fillStyle = 'rgba(24, 28, 32, 0.25)';
  sc.fillRect(0, 0, 256, 18);
  sc.fillRect(0, 238, 256, 18);
  const containerColor = new THREE.CanvasTexture(scC);
  containerColor.wrapS = containerColor.wrapT = THREE.RepeatWrapping;
  containerColor.colorSpace = THREE.SRGBColorSpace;
  containerColor.anisotropy = aniso;

  // 9. Concrete Helipad Courtyard Deck Texture
  const { canvas: hpC, ctx: hp } = makeCanvas(512, 512);
  hp.fillStyle = '#a3a098';
  hp.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 1600; i++) {
    hp.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(60,55,48,0.12)';
    hp.fillRect((i * 89) % 512, (i * 151) % 512, 3, 3);
  }
  hp.strokeStyle = 'rgba(234, 179, 8, 0.85)';
  hp.lineWidth = 14;
  hp.beginPath();
  hp.arc(256, 256, 175, 0, Math.PI * 2);
  hp.stroke();
  hp.fillStyle = 'rgba(248, 250, 252, 0.82)';
  hp.fillRect(190, 156, 28, 200);
  hp.fillRect(294, 156, 28, 200);
  hp.fillRect(190, 242, 132, 28);
  const helipadColor = new THREE.CanvasTexture(hpC);
  helipadColor.colorSpace = THREE.SRGBColorSpace;
  helipadColor.anisotropy = aniso;

  // 10. Rich Golden-Hour HDR-Style Sky Equirectangular Panorama
  const { canvas: skyC, ctx: sky } = makeCanvas(1024, 512);
  const skyGrad = sky.createLinearGradient(0, 0, 0, 512);
  skyGrad.addColorStop(0.0, '#1e63b0');
  skyGrad.addColorStop(0.28, '#419ed9');
  skyGrad.addColorStop(0.46, '#a0e0f2');
  skyGrad.addColorStop(0.55, '#ffe0ad');
  skyGrad.addColorStop(0.62, '#ffb578');
  skyGrad.addColorStop(0.75, '#7ba2ba');
  skyGrad.addColorStop(1.0, '#2c5b6e');
  sky.fillStyle = skyGrad;
  sky.fillRect(0, 0, 1024, 512);

  const sunX = 280;
  const sunY = 228;
  const sunHalo = sky.createRadialGradient(sunX, sunY, 8, sunX, sunY, 190);
  sunHalo.addColorStop(0, 'rgba(255, 253, 242, 1)');
  sunHalo.addColorStop(0.12, 'rgba(255, 232, 168, 0.92)');
  sunHalo.addColorStop(0.35, 'rgba(255, 178, 105, 0.45)');
  sunHalo.addColorStop(1, 'rgba(255, 178, 105, 0)');
  sky.fillStyle = sunHalo;
  sky.fillRect(0, 0, 1024, 512);

  const drawCloud = (cx: number, cy: number, rx: number, ry: number, alpha: number) => {
    for (let i = 0; i < 4; i++) {
      const ox = (i - 1.5) * rx * 0.55;
      const oy = (i % 2 === 0 ? -1 : 1) * ry * 0.2;
      const r = rx * (0.48 + (i % 2) * 0.16);
      const cg = sky.createRadialGradient(cx + ox, cy + oy - ry * 0.25, 2, cx + ox, cy + oy, r);
      cg.addColorStop(0, `rgba(255, 248, 235, ${alpha})`);
      cg.addColorStop(0.65, `rgba(255, 206, 172, ${alpha * 0.5})`);
      cg.addColorStop(1, 'rgba(255, 200, 168, 0)');
      sky.fillStyle = cg;
      sky.beginPath();
      sky.ellipse(cx + ox, cy + oy, r, ry * 0.85, 0, 0, Math.PI * 2);
      sky.fill();
    }
  };
  drawCloud(180, 165, 95, 26, 0.72);
  drawCloud(560, 150, 115, 28, 0.64);
  drawCloud(820, 185, 90, 24, 0.68);
  drawCloud(410, 210, 80, 18, 0.55);

  const skyEquirect = new THREE.CanvasTexture(skyC);
  skyEquirect.mapping = THREE.EquirectangularReflectionMapping;
  skyEquirect.colorSpace = THREE.SRGBColorSpace;

  // 11. Sun flare halo sprite texture
  const { canvas: sgC, ctx: sg } = makeCanvas(128, 128);
  const sgg = sg.createRadialGradient(64, 64, 4, 64, 64, 62);
  sgg.addColorStop(0, 'rgba(255, 252, 235, 1)');
  sgg.addColorStop(0.25, 'rgba(255, 218, 140, 0.7)');
  sgg.addColorStop(0.6, 'rgba(255, 160, 90, 0.22)');
  sgg.addColorStop(1, 'rgba(255, 160, 90, 0)');
  sg.fillStyle = sgg;
  sg.fillRect(0, 0, 128, 128);
  const sunGlow = new THREE.CanvasTexture(sgC);
  sunGlow.colorSpace = THREE.SRGBColorSpace;

  // 12. Soft Contact Shadow Blob
  const { canvas: csC, ctx: cs } = makeCanvas(128, 128);
  const grad = cs.createRadialGradient(64, 64, 6, 64, 64, 62);
  grad.addColorStop(0, 'rgba(24, 20, 16, 0.55)');
  grad.addColorStop(0.55, 'rgba(24, 20, 16, 0.24)');
  grad.addColorStop(1, 'rgba(24, 20, 16, 0)');
  cs.fillStyle = grad;
  cs.fillRect(0, 0, 128, 128);
  const contactShadow = new THREE.CanvasTexture(csC);
  contactShadow.colorSpace = THREE.SRGBColorSpace;

  // 13. Projected Realistic Human Silhouette Shadow ("human ka saya")
  const { canvas: hsC, ctx: hs } = makeCanvas(256, 384);
  hs.clearRect(0, 0, 256, 384);
  hs.save();
  hs.filter = 'blur(7px)';
  hs.fillStyle = 'rgba(18, 16, 14, 0.56)';
  // Feet contact pool at bottom (y=340)
  hs.beginPath();
  hs.ellipse(128, 344, 52, 22, 0, 0, Math.PI * 2);
  hs.fill();
  // Two standing legs extending upward in projection
  hs.beginPath();
  hs.roundRect(92, 205, 30, 138, 14);
  hs.roundRect(136, 205, 30, 138, 14);
  hs.fill();
  // Torso / jacket silhouette
  hs.beginPath();
  hs.ellipse(128, 152, 54, 72, 0, 0, Math.PI * 2);
  hs.fill();
  // Left & right arms (right slightly extended holding blaster)
  hs.beginPath();
  hs.roundRect(62, 118, 26, 92, 12);
  hs.roundRect(166, 92, 26, 98, 12);
  // Blaster silhouette extension
  hs.roundRect(184, 58, 14, 54, 6);
  hs.fill();
  // Head oval
  hs.beginPath();
  hs.ellipse(128, 56, 29, 34, 0, 0, Math.PI * 2);
  hs.fill();
  hs.restore();

  const humanShadow = new THREE.CanvasTexture(hsC);
  humanShadow.colorSpace = THREE.SRGBColorSpace;

  return {
    floorColor,
    floorRoughness,
    wallColor,
    hazardColor,
    grassColor,
    asphaltColor,
    crateColor,
    containerColor,
    helipadColor,
    skyEquirect,
    sunGlow,
    contactShadow,
    humanShadow,
    dispose: () => {
      floorColor.dispose();
      floorRoughness.dispose();
      wallColor.dispose();
      hazardColor.dispose();
      grassColor.dispose();
      asphaltColor.dispose();
      crateColor.dispose();
      containerColor.dispose();
      helipadColor.dispose();
      skyEquirect.dispose();
      sunGlow.dispose();
      contactShadow.dispose();
      humanShadow.dispose();
    },
  };
}

export function createNameplateTexture(
  label: string,
  color: string,
  hpRatio = 1,
  tag?: string,
  hpTrailRatio?: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 420;
  canvas.height = 108;
  drawNameplate(canvas, label, color, hpRatio, tag, hpTrailRatio);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function drawNameplate(
  canvas: HTMLCanvasElement,
  label: string,
  color: string,
  hpRatio: number,
  tag?: string,
  hpTrailRatio?: number
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  // Sleek dark translucent tactical plate with crisp hairline border (reads cleanly over bright & dark camera video)
  ctx.fillStyle = 'rgba(7, 10, 16, 0.88)';
  ctx.beginPath();
  ctx.roundRect(12, 10, w - 24, h - 20, 5);
  ctx.fill();
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.28)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Accent vertical notch on left edge matching opponent archetype/outfit
  ctx.fillStyle = color;
  ctx.fillRect(12, 16, 4, h - 32);

  // Role badge (ONLINE PLAYER / OFFLINE BOT) on top right
  const cleanTag = tag ? tag.slice(0, 14).toUpperCase() : '';
  let badgeW = 0;
  if (cleanTag) {
    const isOnlineBadge = cleanTag.includes('ONLINE');
    const isBotBadge = cleanTag.includes('BOT');
    const badgeColor = isOnlineBadge ? '#34d399' : isBotBadge ? '#f59e0b' : color;
    const badgeBg = isOnlineBadge
      ? 'rgba(16, 185, 129, 0.16)'
      : isBotBadge
        ? 'rgba(245, 158, 11, 0.14)'
        : 'rgba(255, 255, 255, 0.1)';
    ctx.font = '700 12px "JetBrains Mono", monospace';
    badgeW = Math.max(54, Math.ceil(ctx.measureText(cleanTag).width) + 16);
    const badgeX = w - 22 - badgeW;
    ctx.fillStyle = badgeBg;
    ctx.fillRect(badgeX, 22, badgeW, 22);
    ctx.strokeStyle = badgeColor;
    ctx.lineWidth = 1.25;
    ctx.strokeRect(badgeX, 22, badgeW, 22);
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.fillStyle = badgeColor;
    ctx.fillText(cleanTag, badgeX + badgeW / 2, 33.5);
  }

  // Name label (clipped before badge so long names never overlap)
  ctx.save();
  ctx.beginPath();
  ctx.rect(24, 14, w - 48 - (badgeW > 0 ? badgeW + 10 : 0), 34);
  ctx.clip();
  ctx.font = '700 24px "Barlow Condensed", system-ui, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(248, 250, 252, 0.98)';
  ctx.fillText(label.slice(0, 18), 26, 34);
  ctx.restore();

  // Segmented realistic tactical health bar + numeric HP + trailing damage drain bar
  const clamped = Math.max(0, Math.min(1, hpRatio));
  const trail = Math.max(clamped, Math.min(1, hpTrailRatio ?? clamped));
  const barX = 26;
  const barY = 58;
  const barW = w - 96;
  const barH = 12;

  ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.fillRect(barX, barY, barW, barH);

  // Damage trail ghost bar
  if (trail > clamped + 0.005) {
    ctx.fillStyle = 'rgba(251, 146, 60, 0.72)';
    ctx.fillRect(barX, barY, Math.max(4, barW * trail), barH);
  }

  if (clamped > 0) {
    ctx.fillStyle = clamped > 0.55 ? '#22c55e' : clamped > 0.25 ? '#f59e0b' : '#ef4444';
    ctx.fillRect(barX, barY, Math.max(4, barW * clamped), barH);
  }

  // Crisp 25% armor segment ticks
  ctx.fillStyle = 'rgba(7, 10, 16, 0.88)';
  for (let i = 1; i < 4; i++) {
    ctx.fillRect(barX + (barW * i) / 4 - 1, barY, 2, barH);
  }

  // Numeric HP percentage readout
  ctx.font = '700 16px "JetBrains Mono", monospace';
  ctx.textAlign = 'right';
  ctx.fillStyle = clamped <= 0.25 ? '#fca5a5' : 'rgba(226, 232, 240, 0.94)';
  ctx.fillText(`${Math.ceil(clamped * 100)}`, w - 24, barY + barH / 2 + 0.5);
}

export interface SharedOpponentMaps {
  ceramicAlbedo: THREE.CanvasTexture;
  ceramicRoughness: THREE.CanvasTexture;
  ceramicBump: THREE.CanvasTexture;
  carbonAlbedo: THREE.CanvasTexture;
  carbonRoughness: THREE.CanvasTexture;
  carbonBump: THREE.CanvasTexture;
  groundDisc: THREE.CanvasTexture;
}

let cachedOpponentMaps: SharedOpponentMaps | null = null;

/**
 * Shared zero-dependency procedural PBR texture maps for virtual training robots
 * and futuristic player avatars. Generated once per session and reused across rigs.
 */
export function getSharedOpponentMaps(): SharedOpponentMaps {
  if (cachedOpponentMaps) return cachedOpponentMaps;

  // 1. Satin Ceramic Armor Plate (panel seams, subtle rivets, light edge weathering)
  const { canvas: cAlbC, ctx: cAlb } = makeCanvas(256, 256);
  cAlb.fillStyle = '#c8d0d8';
  cAlb.fillRect(0, 0, 256, 256);
  // Brushed directional micro-grain
  for (let i = 0; i < 1100; i++) {
    const x = (i * 59) % 256;
    const y = (i * 97) % 256;
    const w = 8 + (i % 18);
    cAlb.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(30,41,59,0.06)';
    cAlb.fillRect(x, y, w, 1);
  }
  // Machined panel seams
  cAlb.strokeStyle = 'rgba(30, 38, 50, 0.52)';
  cAlb.lineWidth = 2;
  cAlb.strokeRect(10, 10, 236, 236);
  cAlb.beginPath();
  cAlb.moveTo(10, 128);
  cAlb.lineTo(246, 128);
  cAlb.moveTo(128, 10);
  cAlb.lineTo(128, 246);
  cAlb.stroke();
  // Corner recessed rivets
  cAlb.fillStyle = 'rgba(20, 26, 36, 0.65)';
  const rivetPts = [
    [22, 22], [234, 22], [22, 234], [234, 234],
    [116, 22], [140, 22], [116, 234], [140, 234],
    [22, 116], [234, 116], [22, 140], [234, 140],
  ];
  rivetPts.forEach(([rx, ry]) => {
    cAlb.beginPath();
    cAlb.arc(rx, ry, 2.5, 0, Math.PI * 2);
    cAlb.fill();
  });
  // Subtle industrial caution hash stripe at lower edge
  cAlb.fillStyle = 'rgba(217, 119, 6, 0.24)';
  for (let x = 24; x < 92; x += 14) {
    cAlb.fillRect(x, 214, 7, 10);
  }
  const ceramicAlbedo = new THREE.CanvasTexture(cAlbC);
  ceramicAlbedo.colorSpace = THREE.SRGBColorSpace;
  ceramicAlbedo.wrapS = ceramicAlbedo.wrapT = THREE.RepeatWrapping;

  const { canvas: cRghC, ctx: cRgh } = makeCanvas(256, 256);
  cRgh.fillStyle = '#737373';
  cRgh.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 600; i++) {
    cRgh.fillStyle = i % 2 === 0 ? '#626262' : '#8c8c8c';
    cRgh.fillRect((i * 41) % 256, (i * 83) % 256, 10, 3);
  }
  cRgh.strokeStyle = '#d0d0d0';
  cRgh.lineWidth = 3;
  cRgh.strokeRect(10, 10, 236, 236);
  const ceramicRoughness = new THREE.CanvasTexture(cRghC);
  ceramicRoughness.wrapS = ceramicRoughness.wrapT = THREE.RepeatWrapping;

  const { canvas: cBmpC, ctx: cBmp } = makeCanvas(256, 256);
  cBmp.fillStyle = '#909090';
  cBmp.fillRect(0, 0, 256, 256);
  cBmp.strokeStyle = '#202020';
  cBmp.lineWidth = 3;
  cBmp.strokeRect(10, 10, 236, 236);
  cBmp.beginPath();
  cBmp.moveTo(10, 128);
  cBmp.lineTo(246, 128);
  cBmp.moveTo(128, 10);
  cBmp.lineTo(128, 246);
  cBmp.stroke();
  rivetPts.forEach(([rx, ry]) => {
    cBmp.fillStyle = '#181818';
    cBmp.beginPath();
    cBmp.arc(rx, ry, 2.8, 0, Math.PI * 2);
    cBmp.fill();
  });
  const ceramicBump = new THREE.CanvasTexture(cBmpC);
  ceramicBump.wrapS = ceramicBump.wrapT = THREE.RepeatWrapping;

  // 2. Micro-Weave Tactical Carbon / Ripstop Suit Fabric
  const { canvas: sAlbC, ctx: sAlb } = makeCanvas(256, 256);
  sAlb.fillStyle = '#1a202c';
  sAlb.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 8) {
    for (let x = 0; x < 256; x += 8) {
      const checker = ((x + y) / 8) % 2 === 0;
      sAlb.fillStyle = checker ? '#232b3a' : '#141923';
      sAlb.fillRect(x, y, 7, 7);
    }
  }
  // Diagonal ripstop reinforcing threads
  sAlb.strokeStyle = 'rgba(148, 163, 184, 0.08)';
  sAlb.lineWidth = 1;
  for (let i = 0; i < 256; i += 32) {
    sAlb.beginPath();
    sAlb.moveTo(i, 0);
    sAlb.lineTo(i, 256);
    sAlb.moveTo(0, i);
    sAlb.lineTo(256, i);
    sAlb.stroke();
  }
  const carbonAlbedo = new THREE.CanvasTexture(sAlbC);
  carbonAlbedo.colorSpace = THREE.SRGBColorSpace;
  carbonAlbedo.wrapS = carbonAlbedo.wrapT = THREE.RepeatWrapping;
  carbonAlbedo.repeat.set(3, 3);

  const { canvas: sRghC, ctx: sRgh } = makeCanvas(128, 128);
  sRgh.fillStyle = '#c8c8c8';
  sRgh.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 8) {
    for (let x = 0; x < 128; x += 8) {
      sRgh.fillStyle = ((x + y) / 8) % 2 === 0 ? '#a8a8a8' : '#e0e0e0';
      sRgh.fillRect(x, y, 7, 7);
    }
  }
  const carbonRoughness = new THREE.CanvasTexture(sRghC);
  carbonRoughness.wrapS = carbonRoughness.wrapT = THREE.RepeatWrapping;
  carbonRoughness.repeat.set(3, 3);

  const { canvas: sBmpC, ctx: sBmp } = makeCanvas(128, 128);
  sBmp.fillStyle = '#808080';
  sBmp.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 8) {
    for (let x = 0; x < 128; x += 8) {
      sBmp.fillStyle = ((x + y) / 8) % 2 === 0 ? '#a4a4a4' : '#585858';
      sBmp.fillRect(x, y, 6, 6);
    }
  }
  const carbonBump = new THREE.CanvasTexture(sBmpC);
  carbonBump.wrapS = carbonBump.wrapT = THREE.RepeatWrapping;
  carbonBump.repeat.set(3, 3);

  // 3. Soft Ground Contact Shadow + Crisp Outer Reticle Ring (clearly marks virtual objects)
  const { canvas: gdC, ctx: gd } = makeCanvas(256, 256);
  gd.clearRect(0, 0, 256, 256);
  const shGrad = gd.createRadialGradient(128, 128, 10, 128, 128, 92);
  shGrad.addColorStop(0, 'rgba(6, 10, 18, 0.56)');
  shGrad.addColorStop(0.55, 'rgba(6, 10, 18, 0.22)');
  shGrad.addColorStop(1, 'rgba(6, 10, 18, 0)');
  gd.fillStyle = shGrad;
  gd.beginPath();
  gd.arc(128, 128, 92, 0, Math.PI * 2);
  gd.fill();
  // Segmented crisp virtual anchor ring arcs
  gd.strokeStyle = 'rgba(255, 255, 255, 0.85)';
  gd.lineWidth = 4;
  for (let i = 0; i < 4; i++) {
    const start = i * (Math.PI / 2) + 0.16;
    const end = (i + 1) * (Math.PI / 2) - 0.16;
    gd.beginPath();
    gd.arc(128, 128, 110, start, end);
    gd.stroke();
  }
  const groundDisc = new THREE.CanvasTexture(gdC);
  groundDisc.colorSpace = THREE.SRGBColorSpace;

  cachedOpponentMaps = {
    ceramicAlbedo,
    ceramicRoughness,
    ceramicBump,
    carbonAlbedo,
    carbonRoughness,
    carbonBump,
    groundDisc,
  };
  return cachedOpponentMaps;
}

