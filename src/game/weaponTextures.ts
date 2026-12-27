import * as THREE from 'three';
import type { GraphicsQuality } from '../types.ts';

export interface WeaponTextureSet {
  metalColor: THREE.CanvasTexture;
  metalRoughness: THREE.CanvasTexture;
  metalMetalness: THREE.CanvasTexture;
  metalNormal: THREE.CanvasTexture;
  polymerColor: THREE.CanvasTexture;
  polymerRoughness: THREE.CanvasTexture;
  polymerNormal: THREE.CanvasTexture;
  carbonColor: THREE.CanvasTexture;
  carbonNormal: THREE.CanvasTexture;
  gloveColor: THREE.CanvasTexture;
  gloveRoughness: THREE.CanvasTexture;
  gloveNormal: THREE.CanvasTexture;
  leatherColor: THREE.CanvasTexture;
  leatherRoughness: THREE.CanvasTexture;
  leatherNormal: THREE.CanvasTexture;
  watchDialTex: THREE.CanvasTexture;
  reticleTex: THREE.CanvasTexture;
  flashTex: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return { canvas, ctx };
}

// Deterministic pseudo-random helper so procedural wear looks sharp and consistent
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Converts a grayscale heightfield canvas into a seamless tileable tangent-space
 * normal map (linear NoColorSpace) using a 3x3 Sobel gradient filter.
 */
function createNormalMapFromHeightCanvas(
  heightCanvas: HTMLCanvasElement,
  strength: number,
  aniso: number,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const srcCtx = heightCanvas.getContext('2d')!;
  const src = srcCtx.getImageData(0, 0, w, h).data;

  const { canvas: dstCanvas, ctx: dstCtx } = makeCanvas(w, h);
  const dstImg = dstCtx.createImageData(w, h);
  const dst = dstImg.data;

  const sample = (x: number, y: number): number => {
    const wx = (x + w) % w;
    const wy = (y + h) % h;
    return src[(wy * w + wx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dX = tr + 2 * r + br - (tl + 2 * l + bl);
      const dY = bl + 2 * b + br - (tl + 2 * t + tr);

      let nx = -dX * strength;
      let ny = -dY * strength;
      let nz = 1.0;
      const invLen = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;

      const idx = (y * w + x) * 4;
      dst[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      dst[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      dst[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      dst[idx + 3] = 255;
    }
  }

  dstCtx.putImageData(dstImg, 0, 0);
  const tex = new THREE.CanvasTexture(dstCanvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = aniso;
  return tex;
}

/**
 * Generates zero-404 procedural PBR texture sets including genuine Sobel
 * tangent-space normal maps for brushed anodized gunmetal (albedo + roughness +
 * metalness + normal), micro-stippled matte polymer, diagonal carbon weave,
 * ripstop Kevlar fabric, pebbled tactical glove leather, tactical wristwatch dial,
 * holographic optic reticle, and directional muzzle flash.
 */
export function createWeaponTextures(
  maxAnisotropy: number,
  quality: GraphicsQuality = 'HIGH'
): WeaponTextureSet {
  const anisoCap = quality === 'LOW' ? 2 : quality === 'MEDIUM' ? 4 : 8;
  const aniso = Math.max(1, Math.min(anisoCap, maxAnisotropy || 1));
  const metalSize = quality === 'LOW' ? 256 : 512;
  const polySize = quality === 'LOW' ? 128 : 256;
  const carbonSize = quality === 'LOW' ? 64 : 128;
  const gloveSize = quality === 'LOW' ? 128 : 256;
  const mScale = metalSize / 512;
  const pScale = polySize / 256;
  const gScale = gloveSize / 256;

  const rand = mulberry32(4207);

  // -------------------------------------------------------------------------
  // 1. Brushed Anodized Gunmetal (Albedo + Roughness + Metalness + Normal)
  // -------------------------------------------------------------------------
  const { canvas: mcC, ctx: mc } = makeCanvas(metalSize, metalSize);
  const { canvas: mrC, ctx: mr } = makeCanvas(metalSize, metalSize);
  const { canvas: mmC, ctx: mm } = makeCanvas(metalSize, metalSize);
  const { canvas: mhC, ctx: mh } = makeCanvas(metalSize, metalSize);

  mc.fillStyle = '#242930';
  mc.fillRect(0, 0, metalSize, metalSize);
  mr.fillStyle = '#626262'; // ~0.38 anodized steel base roughness
  mr.fillRect(0, 0, metalSize, metalSize);
  mm.fillStyle = '#d6d6d6'; // ~0.84 anodized alloy base metalness
  mm.fillRect(0, 0, metalSize, metalSize);
  mh.fillStyle = '#808080';
  mh.fillRect(0, 0, metalSize, metalSize);

  // Multi-frequency horizontal brushed-metal CNC grain
  for (let y = 0; y < metalSize; y++) {
    const streak =
      Math.sin((y / mScale) * 0.21) * 4.5 +
      Math.sin((y / mScale) * 0.78) * 1.9 +
      (rand() - 0.5) * 16;
    const tone = Math.round(36 + streak * 0.48);
    mc.fillStyle = `rgb(${tone}, ${tone + 3}, ${tone + 8})`;
    mc.fillRect(0, y, metalSize, 1);

    const rTone = Math.round(96 + (rand() - 0.5) * 34 + Math.sin((y / mScale) * 0.35) * 12);
    mr.fillStyle = `rgb(${rTone}, ${rTone}, ${rTone})`;
    mr.fillRect(0, y, metalSize, 1);

    const mTone = Math.round(214 + (rand() - 0.5) * 18);
    mm.fillStyle = `rgb(${mTone}, ${mTone}, ${mTone})`;
    mm.fillRect(0, y, metalSize, 1);

    const hTone = Math.round(128 + (rand() - 0.5) * 28 + Math.sin((y / mScale) * 0.65) * 8);
    mh.fillStyle = `rgb(${hTone}, ${hTone}, ${hTone})`;
    mh.fillRect(0, y, metalSize, 1);
  }

  // Subtle oil patina & handling wear patches
  const patchCount = quality === 'LOW' ? 24 : 58;
  for (let i = 0; i < patchCount; i++) {
    const x = rand() * metalSize;
    const y = rand() * metalSize;
    const rad = (16 + rand() * 70) * mScale;
    const bright = rand() > 0.46;

    const grad = mc.createRadialGradient(x, y, 2, x, y, rad);
    grad.addColorStop(0, bright ? 'rgba(104,118,136,0.10)' : 'rgba(10,13,18,0.17)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    mc.fillStyle = grad;
    mc.beginPath();
    mc.arc(x, y, rad, 0, Math.PI * 2);
    mc.fill();

    const rGrad = mr.createRadialGradient(x, y, 2, x, y, rad);
    rGrad.addColorStop(0, bright ? 'rgba(38,38,38,0.42)' : 'rgba(174,174,174,0.30)');
    rGrad.addColorStop(1, 'rgba(0,0,0,0)');
    mr.fillStyle = rGrad;
    mr.beginPath();
    mr.arc(x, y, rad, 0, Math.PI * 2);
    mr.fill();
  }

  // Machined seam grooves + bare-metal edge highlight bevels
  const seamYs = [0.25, 0.5, 0.75].map((f) => Math.round(metalSize * f));
  seamYs.forEach((py) => {
    mc.strokeStyle = 'rgba(8, 10, 14, 0.78)';
    mc.lineWidth = Math.max(1, 2 * mScale);
    mc.beginPath();
    mc.moveTo(0, py);
    mc.lineTo(metalSize, py);
    mc.stroke();

    mh.strokeStyle = 'rgba(20, 20, 20, 0.92)';
    mh.lineWidth = Math.max(1, 2.2 * mScale);
    mh.beginPath();
    mh.moveTo(0, py);
    mh.lineTo(metalSize, py);
    mh.stroke();

    mm.strokeStyle = 'rgba(165, 165, 165, 0.85)';
    mm.lineWidth = Math.max(1, 2 * mScale);
    mm.beginPath();
    mm.moveTo(0, py);
    mm.lineTo(metalSize, py);
    mm.stroke();

    // Fine raised machined lip next to seam (catches specular rim highlight)
    const lipY = py + Math.max(1, Math.round(2 * mScale));
    mc.strokeStyle = 'rgba(186, 198, 214, 0.34)';
    mc.lineWidth = Math.max(1, 1.15 * mScale);
    mc.beginPath();
    mc.moveTo(0, lipY);
    mc.lineTo(metalSize, lipY);
    mc.stroke();

    mh.strokeStyle = 'rgba(224, 224, 224, 0.82)';
    mh.beginPath();
    mh.moveTo(0, lipY);
    mh.lineTo(metalSize, lipY);
    mh.stroke();

    mr.strokeStyle = 'rgba(30, 30, 30, 0.78)';
    mr.lineWidth = Math.max(1, 2 * mScale);
    mr.beginPath();
    mr.moveTo(0, lipY);
    mr.lineTo(metalSize, lipY);
    mr.stroke();

    mm.strokeStyle = 'rgba(246, 246, 246, 0.85)';
    mm.lineWidth = Math.max(1, 1.5 * mScale);
    mm.beginPath();
    mm.moveTo(0, lipY);
    mm.lineTo(metalSize, lipY);
    mm.stroke();
  });

  // Realistic edge micro-scratches & faint cerakote wear marks
  const scratchCount = quality === 'LOW' ? 54 : 130;
  for (let i = 0; i < scratchCount; i++) {
    const sx = rand() * metalSize;
    const sy = rand() * metalSize;
    const len = (6 + rand() * 54) * mScale;
    const ang = (rand() - 0.5) * 0.65 + (i % 7 === 0 ? Math.PI * 0.5 : 0);
    const ex = sx + Math.cos(ang) * len;
    const ey = sy + Math.sin(ang) * len;
    const alpha = 0.08 + rand() * 0.25;

    mc.strokeStyle = `rgba(202, 212, 224, ${alpha.toFixed(2)})`;
    mc.lineWidth = (rand() > 0.86 ? 1.35 : 0.75) * Math.max(0.7, mScale);
    mc.beginPath();
    mc.moveTo(sx, sy);
    mc.lineTo(ex, ey);
    mc.stroke();

    mr.strokeStyle = `rgba(26, 26, 26, ${(alpha * 1.8).toFixed(2)})`;
    mr.lineWidth = Math.max(0.8, mScale);
    mr.beginPath();
    mr.moveTo(sx, sy);
    mr.lineTo(ex, ey);
    mr.stroke();

    mm.strokeStyle = `rgba(248, 248, 248, ${(alpha * 1.6).toFixed(2)})`;
    mm.lineWidth = Math.max(0.8, mScale);
    mm.beginPath();
    mm.moveTo(sx, sy);
    mm.lineTo(ex, ey);
    mm.stroke();

    mh.strokeStyle = `rgba(40, 40, 40, ${(alpha * 1.7).toFixed(2)})`;
    mh.lineWidth = Math.max(0.8, mScale);
    mh.beginPath();
    mh.moveTo(sx, sy);
    mh.lineTo(ex, ey);
    mh.stroke();
  }

  // Subtle recessed machined designation stencil (neutral across all weapon classes)
  mc.fillStyle = 'rgba(202, 212, 224, 0.25)';
  mc.font = `700 ${Math.round(12 * mScale)}px monospace`;
  mc.fillText('MS-TAC  REV.04', Math.round(28 * mScale), Math.round(114 * mScale));
  mc.font = `600 ${Math.round(9 * mScale)}px monospace`;
  mc.fillText('CAL 5.5MM   SN 0491-B', Math.round(28 * mScale), Math.round(242 * mScale));

  const metalRepeat = 3;
  const metalColor = new THREE.CanvasTexture(mcC);
  metalColor.wrapS = metalColor.wrapT = THREE.RepeatWrapping;
  metalColor.repeat.set(metalRepeat, metalRepeat);
  metalColor.colorSpace = THREE.SRGBColorSpace;
  metalColor.anisotropy = aniso;

  const metalRoughness = new THREE.CanvasTexture(mrC);
  metalRoughness.wrapS = metalRoughness.wrapT = THREE.RepeatWrapping;
  metalRoughness.repeat.set(metalRepeat, metalRepeat);
  metalRoughness.colorSpace = THREE.NoColorSpace;
  metalRoughness.anisotropy = aniso;

  const metalMetalness = new THREE.CanvasTexture(mmC);
  metalMetalness.wrapS = metalMetalness.wrapT = THREE.RepeatWrapping;
  metalMetalness.repeat.set(metalRepeat, metalRepeat);
  metalMetalness.colorSpace = THREE.NoColorSpace;
  metalMetalness.anisotropy = aniso;

  const metalNormal = createNormalMapFromHeightCanvas(mhC, 2.35, aniso, metalRepeat, metalRepeat);

  // -------------------------------------------------------------------------
  // 2. Stippled Matte Tactical Polymer (Grip, Lower Receiver, Stock)
  // -------------------------------------------------------------------------
  const { canvas: pcC, ctx: pc } = makeCanvas(polySize, polySize);
  const { canvas: phC, ctx: ph } = makeCanvas(polySize, polySize);
  const { canvas: prC, ctx: pr } = makeCanvas(polySize, polySize);

  pc.fillStyle = '#181c22';
  pc.fillRect(0, 0, polySize, polySize);
  ph.fillStyle = '#787878';
  ph.fillRect(0, 0, polySize, polySize);
  pr.fillStyle = '#d2d2d2'; // matte ~0.82 polymer
  pr.fillRect(0, 0, polySize, polySize);

  const step = Math.max(2, Math.round(3.6 * pScale));
  const dotRad = Math.max(0.75, 1.12 * pScale);
  for (let y = 0; y < polySize; y += step) {
    for (let x = 0; x < polySize; x += step) {
      const ox = ((y / step) % 2 === 0 ? 0 : step * 0.5) + (rand() - 0.5) * pScale;
      const oy = (rand() - 0.5) * pScale;
      const dim = rand() > 0.44;
      pc.fillStyle = dim ? 'rgba(9,11,14,0.52)' : 'rgba(56,62,70,0.34)';
      pc.beginPath();
      pc.arc(x + ox, y + oy, dotRad, 0, Math.PI * 2);
      pc.fill();

      ph.fillStyle = dim ? '#303030' : '#d6d6d6';
      ph.beginPath();
      ph.arc(x + ox, y + oy, dotRad * 1.05, 0, Math.PI * 2);
      ph.fill();

      pr.fillStyle = dim ? '#eaeaea' : '#a4a4a4';
      pr.fillRect(x, y, Math.max(1, step * 0.5), Math.max(1, step * 0.5));
    }
  }

  for (let i = 0; i < 36; i++) {
    const sx = rand() * polySize;
    const sy = rand() * polySize;
    const len = (10 + rand() * 24) * pScale;
    const a = rand() * Math.PI * 2;
    pc.strokeStyle = 'rgba(82, 88, 96, 0.24)';
    pc.lineWidth = Math.max(0.7, pScale);
    pc.beginPath();
    pc.moveTo(sx, sy);
    pc.lineTo(sx + Math.cos(a) * len, sy + Math.sin(a) * len);
    pc.stroke();
    pr.strokeStyle = 'rgba(112, 112, 112, 0.44)';
    pr.beginPath();
    pr.moveTo(sx, sy);
    pr.lineTo(sx + Math.cos(a) * len, sy + Math.sin(a) * len);
    pr.stroke();
  }

  const polyRepeat = 3;
  const polymerColor = new THREE.CanvasTexture(pcC);
  polymerColor.wrapS = polymerColor.wrapT = THREE.RepeatWrapping;
  polymerColor.repeat.set(polyRepeat, polyRepeat);
  polymerColor.colorSpace = THREE.SRGBColorSpace;
  polymerColor.anisotropy = aniso;

  const polymerRoughness = new THREE.CanvasTexture(prC);
  polymerRoughness.wrapS = polymerRoughness.wrapT = THREE.RepeatWrapping;
  polymerRoughness.repeat.set(polyRepeat, polyRepeat);
  polymerRoughness.colorSpace = THREE.NoColorSpace;
  polymerRoughness.anisotropy = aniso;

  const polymerNormal = createNormalMapFromHeightCanvas(phC, 2.15, aniso, polyRepeat, polyRepeat);

  // -------------------------------------------------------------------------
  // 3. Carbon Fiber Diagonal Twill Weave (Handguard inlays & knuckle plates)
  // -------------------------------------------------------------------------
  const { canvas: ccC, ctx: cc } = makeCanvas(carbonSize, carbonSize);
  const { canvas: chC, ctx: ch } = makeCanvas(carbonSize, carbonSize);
  cc.fillStyle = '#14171c';
  cc.fillRect(0, 0, carbonSize, carbonSize);
  ch.fillStyle = '#484848';
  ch.fillRect(0, 0, carbonSize, carbonSize);

  const cell = Math.max(4, Math.round(carbonSize / 16));
  for (let y = 0; y < carbonSize; y += cell) {
    for (let x = 0; x < carbonSize; x += cell) {
      const diag = ((x + y) / cell) % 2 === 0;
      const g = cc.createLinearGradient(x, y, x + cell, y + cell);
      if (diag) {
        g.addColorStop(0, '#161a20');
        g.addColorStop(0.5, '#3b4350');
        g.addColorStop(1, '#111419');
      } else {
        g.addColorStop(0, '#2c333f');
        g.addColorStop(0.5, '#161a20');
        g.addColorStop(1, '#333a47');
      }
      cc.fillStyle = g;
      cc.fillRect(x, y, cell, cell);

      const hg = ch.createLinearGradient(x, y, x + cell, y + cell);
      hg.addColorStop(0, '#3a3a3a');
      hg.addColorStop(0.5, diag ? '#ececec' : '#a8a8a8');
      hg.addColorStop(1, '#3a3a3a');
      ch.fillStyle = hg;
      ch.fillRect(x, y, cell, cell);
    }
  }

  const carbonColor = new THREE.CanvasTexture(ccC);
  carbonColor.wrapS = carbonColor.wrapT = THREE.RepeatWrapping;
  carbonColor.repeat.set(5, 5);
  carbonColor.colorSpace = THREE.SRGBColorSpace;
  carbonColor.anisotropy = aniso;

  const carbonNormal = createNormalMapFromHeightCanvas(chC, 1.95, aniso, 5, 5);

  // -------------------------------------------------------------------------
  // 4. Tactical Ripstop Kevlar Glove Fabric + Roughness + Normal Map
  // -------------------------------------------------------------------------
  const { canvas: gcC, ctx: gc } = makeCanvas(gloveSize, gloveSize);
  const { canvas: grC, ctx: gr } = makeCanvas(gloveSize, gloveSize);
  const { canvas: ghC, ctx: gh } = makeCanvas(gloveSize, gloveSize);

  gc.fillStyle = '#1b1f25';
  gc.fillRect(0, 0, gloveSize, gloveSize);
  gr.fillStyle = '#d8d8d8';
  gr.fillRect(0, 0, gloveSize, gloveSize);
  gh.fillStyle = '#7c7c7c';
  gh.fillRect(0, 0, gloveSize, gloveSize);

  const weaveStep = Math.max(2, Math.round(3 * gScale));
  for (let y = 0; y < gloveSize; y += weaveStep) {
    const even = (y / weaveStep) % 2 === 0;
    gc.fillStyle = even ? 'rgba(48,54,62,0.46)' : 'rgba(11,13,16,0.48)';
    gc.fillRect(0, y, gloveSize, Math.max(1, weaveStep * 0.5));
    gh.fillStyle = even ? '#c4c4c4' : '#4a4a4a';
    gh.fillRect(0, y, gloveSize, Math.max(1, weaveStep * 0.5));
  }
  for (let x = 0; x < gloveSize; x += weaveStep) {
    const even = (x / weaveStep) % 2 === 0;
    gc.fillStyle = even ? 'rgba(50,56,66,0.36)' : 'rgba(10,12,15,0.34)';
    gc.fillRect(x, 0, Math.max(1, weaveStep * 0.5), gloveSize);
    gr.fillStyle = even ? 'rgba(195,195,195,0.5)' : 'rgba(232,232,232,0.5)';
    gr.fillRect(x, 0, Math.max(1, weaveStep * 0.5), gloveSize);
  }

  const gridStep = Math.max(16, Math.round(32 * gScale));
  gc.strokeStyle = 'rgba(9, 11, 14, 0.72)';
  gc.lineWidth = Math.max(1, 1.2 * gScale);
  gh.strokeStyle = '#e8e8e8';
  gh.lineWidth = Math.max(1, 1.4 * gScale);
  gr.strokeStyle = '#b4b4b4';
  gr.lineWidth = Math.max(1, 1.2 * gScale);
  for (let i = 0; i < gloveSize; i += gridStep) {
    gc.beginPath();
    gc.moveTo(i, 0);
    gc.lineTo(i, gloveSize);
    gc.moveTo(0, i);
    gc.lineTo(gloveSize, i);
    gc.stroke();

    gh.beginPath();
    gh.moveTo(i, 0);
    gh.lineTo(i, gloveSize);
    gh.moveTo(0, i);
    gh.lineTo(gloveSize, i);
    gh.stroke();

    gr.beginPath();
    gr.moveTo(i, 0);
    gr.lineTo(i, gloveSize);
    gr.moveTo(0, i);
    gr.lineTo(gloveSize, i);
    gr.stroke();
  }

  const gloveColor = new THREE.CanvasTexture(gcC);
  gloveColor.wrapS = gloveColor.wrapT = THREE.RepeatWrapping;
  gloveColor.repeat.set(3, 3);
  gloveColor.colorSpace = THREE.SRGBColorSpace;
  gloveColor.anisotropy = aniso;

  const gloveRoughness = new THREE.CanvasTexture(grC);
  gloveRoughness.wrapS = gloveRoughness.wrapT = THREE.RepeatWrapping;
  gloveRoughness.repeat.set(3, 3);
  gloveRoughness.colorSpace = THREE.NoColorSpace;
  gloveRoughness.anisotropy = aniso;

  const gloveNormal = createNormalMapFromHeightCanvas(ghC, 2.0, aniso, 3, 3);

  // -------------------------------------------------------------------------
  // 5. Pebbled Tactical Leather (Glove palms, fingertip pads, thumb saddle)
  // -------------------------------------------------------------------------
  const { canvas: lcC, ctx: lc } = makeCanvas(gloveSize, gloveSize);
  const { canvas: lrC, ctx: lr } = makeCanvas(gloveSize, gloveSize);
  const { canvas: lhC, ctx: lh } = makeCanvas(gloveSize, gloveSize);

  lc.fillStyle = '#17191d';
  lc.fillRect(0, 0, gloveSize, gloveSize);
  lr.fillStyle = '#929292'; // ~0.57 supple worn leather
  lr.fillRect(0, 0, gloveSize, gloveSize);
  lh.fillStyle = '#7e7e7e';
  lh.fillRect(0, 0, gloveSize, gloveSize);

  const cellStep = Math.max(4, Math.round(7 * gScale));
  for (let y = 0; y < gloveSize; y += cellStep) {
    for (let x = 0; x < gloveSize; x += cellStep) {
      const px = x + ((y / cellStep) % 2) * cellStep * 0.5 + (rand() - 0.5) * cellStep * 0.45;
      const py = y + (rand() - 0.5) * cellStep * 0.45;
      const rad = Math.max(1.5, cellStep * (0.34 + rand() * 0.16));
      const warm = rand() > 0.5;
      lc.fillStyle = warm ? 'rgba(42,40,42,0.45)' : 'rgba(13,14,17,0.45)';
      lc.beginPath();
      lc.arc(px, py, rad, 0, Math.PI * 2);
      lc.fill();

      lh.fillStyle = warm ? '#b4b4b4' : '#585858';
      lh.beginPath();
      lh.arc(px, py, rad, 0, Math.PI * 2);
      lh.fill();

      lr.fillStyle = warm ? '#787878' : '#b2b2b2';
      lr.beginPath();
      lr.arc(px, py, rad, 0, Math.PI * 2);
      lr.fill();
    }
  }

  // Subtle stitched seam groove across leather swatch
  const stitchY = Math.round(gloveSize * 0.5);
  lc.strokeStyle = 'rgba(8, 9, 12, 0.78)';
  lc.lineWidth = Math.max(1, 1.5 * gScale);
  lc.beginPath();
  lc.moveTo(0, stitchY);
  lc.lineTo(gloveSize, stitchY);
  lc.stroke();
  lh.strokeStyle = '#202020';
  lh.lineWidth = Math.max(1, 2 * gScale);
  lh.beginPath();
  lh.moveTo(0, stitchY);
  lh.lineTo(gloveSize, stitchY);
  lh.stroke();

  const leatherColor = new THREE.CanvasTexture(lcC);
  leatherColor.wrapS = leatherColor.wrapT = THREE.RepeatWrapping;
  leatherColor.repeat.set(3, 3);
  leatherColor.colorSpace = THREE.SRGBColorSpace;
  leatherColor.anisotropy = aniso;

  const leatherRoughness = new THREE.CanvasTexture(lrC);
  leatherRoughness.wrapS = leatherRoughness.wrapT = THREE.RepeatWrapping;
  leatherRoughness.repeat.set(3, 3);
  leatherRoughness.colorSpace = THREE.NoColorSpace;
  leatherRoughness.anisotropy = aniso;

  const leatherNormal = createNormalMapFromHeightCanvas(lhC, 1.75, aniso, 3, 3);

  // -------------------------------------------------------------------------
  // 6. Matte Tactical Chronograph Watch Dial (Left Wrist)
  // -------------------------------------------------------------------------
  const { canvas: wdC, ctx: wd } = makeCanvas(128, 128);
  wd.fillStyle = '#090e14';
  wd.fillRect(0, 0, 128, 128);
  wd.strokeStyle = '#27313d';
  wd.lineWidth = 5;
  wd.beginPath();
  wd.arc(64, 64, 58, 0, Math.PI * 2);
  wd.stroke();
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6 - Math.PI / 2;
    const r0 = i % 3 === 0 ? 44 : 49;
    const r1 = 55;
    wd.strokeStyle = i === 0 ? '#f97316' : 'rgba(203, 213, 225, 0.72)';
    wd.lineWidth = i % 3 === 0 ? 3 : 1.6;
    wd.beginPath();
    wd.moveTo(64 + Math.cos(a) * r0, 64 + Math.sin(a) * r0);
    wd.lineTo(64 + Math.cos(a) * r1, 64 + Math.sin(a) * r1);
    wd.stroke();
  }
  wd.strokeStyle = '#e2e8f0';
  wd.lineWidth = 3;
  wd.beginPath();
  wd.moveTo(64, 64);
  wd.lineTo(64 + Math.cos(-2.1) * 32, 64 + Math.sin(-2.1) * 32);
  wd.moveTo(64, 64);
  wd.lineTo(64 + Math.cos(-0.6) * 44, 64 + Math.sin(-0.6) * 44);
  wd.stroke();
  wd.strokeStyle = '#f97316';
  wd.lineWidth = 1.6;
  wd.beginPath();
  wd.moveTo(64, 64);
  wd.lineTo(64 + Math.cos(0.95) * 46, 64 + Math.sin(0.95) * 46);
  wd.stroke();
  wd.fillStyle = '#cbd5e1';
  wd.beginPath();
  wd.arc(64, 64, 4, 0, Math.PI * 2);
  wd.fill();

  const watchDialTex = new THREE.CanvasTexture(wdC);
  watchDialTex.colorSpace = THREE.SRGBColorSpace;
  watchDialTex.anisotropy = aniso;

  // -------------------------------------------------------------------------
  // 7. Crisp Holographic Optic Reticle (subtle amber-white dot & brackets)
  // -------------------------------------------------------------------------
  const { canvas: rtC, ctx: rt } = makeCanvas(256, 256);
  rt.clearRect(0, 0, 256, 256);
  rt.strokeStyle = 'rgba(226, 238, 250, 0.85)';
  rt.lineWidth = 4;
  rt.beginPath();
  rt.arc(128, 128, 58, Math.PI * 0.2, Math.PI * 0.8);
  rt.stroke();
  rt.beginPath();
  rt.arc(128, 128, 58, Math.PI * 1.2, Math.PI * 1.8);
  rt.stroke();
  rt.lineWidth = 3.5;
  rt.beginPath();
  rt.moveTo(46, 128);
  rt.lineTo(86, 128);
  rt.moveTo(170, 128);
  rt.lineTo(210, 128);
  rt.stroke();
  rt.fillStyle = '#fb923c';
  rt.beginPath();
  rt.arc(128, 128, 6, 0, Math.PI * 2);
  rt.fill();

  const reticleTex = new THREE.CanvasTexture(rtC);
  reticleTex.colorSpace = THREE.SRGBColorSpace;
  reticleTex.anisotropy = aniso;

  // -------------------------------------------------------------------------
  // 8. Realistic Directional Muzzle Flash Plume
  // -------------------------------------------------------------------------
  const { canvas: flC, ctx: fl } = makeCanvas(256, 256);
  fl.clearRect(0, 0, 256, 256);
  const core = fl.createRadialGradient(128, 128, 2, 128, 128, 112);
  core.addColorStop(0.0, 'rgba(255, 252, 242, 1)');
  core.addColorStop(0.16, 'rgba(255, 230, 192, 0.92)');
  core.addColorStop(0.42, 'rgba(130, 196, 242, 0.34)');
  core.addColorStop(1.0, 'rgba(0, 0, 0, 0)');
  fl.fillStyle = core;
  fl.fillRect(0, 0, 256, 256);

  fl.fillStyle = 'rgba(255, 246, 232, 0.88)';
  for (let i = 0; i < 4; i++) {
    fl.save();
    fl.translate(128, 128);
    fl.rotate((i * Math.PI) / 2);
    fl.beginPath();
    fl.moveTo(0, -8);
    fl.lineTo(116, 0);
    fl.lineTo(0, 8);
    fl.closePath();
    fl.fill();
    fl.restore();
  }
  const flashTex = new THREE.CanvasTexture(flC);
  flashTex.colorSpace = THREE.SRGBColorSpace;

  return {
    metalColor,
    metalRoughness,
    metalMetalness,
    metalNormal,
    polymerColor,
    polymerRoughness,
    polymerNormal,
    carbonColor,
    carbonNormal,
    gloveColor,
    gloveRoughness,
    gloveNormal,
    leatherColor,
    leatherRoughness,
    leatherNormal,
    watchDialTex,
    reticleTex,
    flashTex,
    dispose: () => {
      metalColor.dispose();
      metalRoughness.dispose();
      metalMetalness.dispose();
      metalNormal.dispose();
      polymerColor.dispose();
      polymerRoughness.dispose();
      polymerNormal.dispose();
      carbonColor.dispose();
      carbonNormal.dispose();
      gloveColor.dispose();
      gloveRoughness.dispose();
      gloveNormal.dispose();
      leatherColor.dispose();
      leatherRoughness.dispose();
      leatherNormal.dispose();
      watchDialTex.dispose();
      reticleTex.dispose();
      flashTex.dispose();
    },
  };
}
