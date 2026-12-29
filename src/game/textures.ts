import * as THREE from 'three';

export interface BuildingTextureSet {
  glassMap: THREE.CanvasTexture;
  glassEmissive: THREE.CanvasTexture;
  concreteMap: THREE.CanvasTexture;
  concreteEmissive: THREE.CanvasTexture;
  streetMap: THREE.CanvasTexture;
  mistMap: THREE.CanvasTexture;
  billboardMaps: THREE.CanvasTexture[];
  brushedMetalMap: THREE.CanvasTexture;
  carbonBumpMap: THREE.CanvasTexture;
  glowSpriteMap: THREE.CanvasTexture;
  dispose: () => void;
}

export function createProceduralCityTextures(maxAnisotropy: number): BuildingTextureSet {
  // 1. High-resolution modern glass curtain skyscraper facade (512x1024)
  const gCanvas = document.createElement('canvas');
  gCanvas.width = 512;
  gCanvas.height = 1024;
  const gCtx = gCanvas.getContext('2d')!;

  const geCanvas = document.createElement('canvas');
  geCanvas.width = 512;
  geCanvas.height = 1024;
  const geCtx = geCanvas.getContext('2d')!;

  const gGrad = gCtx.createLinearGradient(0, 0, 512, 1024);
  gGrad.addColorStop(0, '#1e2c40');
  gGrad.addColorStop(0.5, '#131d2c');
  gGrad.addColorStop(1, '#0e1622');
  gCtx.fillStyle = gGrad;
  gCtx.fillRect(0, 0, 512, 1024);
  geCtx.fillStyle = '#000000';
  geCtx.fillRect(0, 0, 512, 1024);

  // Subtle architectural glass sheen bands
  gCtx.fillStyle = 'rgba(200, 225, 255, 0.05)';
  gCtx.beginPath();
  gCtx.moveTo(0, 240);
  gCtx.lineTo(512, 40);
  gCtx.lineTo(512, 200);
  gCtx.lineTo(0, 400);
  gCtx.closePath();
  gCtx.fill();

  for (let y = 0; y < 1024; y += 32) {
    // Slab divider + mechanical floor stripe every 12 floors
    const isMech = (y / 32) % 12 === 0;
    gCtx.fillStyle = isMech ? '#0a0f18' : '#0f1724';
    gCtx.fillRect(0, y, 512, isMech ? 14 : 6);
    if (isMech) continue;

    const floorLit = Math.random() > 0.62;
    for (let x = 6; x < 512; x += 42) {
      gCtx.fillStyle = '#0c131e';
      gCtx.fillRect(x - 6, y, 6, 32);

      const litChance = floorLit ? 0.68 : 0.25;
      if (Math.random() < litChance) {
        const warm = Math.random() > 0.34;
        const winGrad = gCtx.createLinearGradient(0, y + 6, 0, y + 28);
        if (warm) {
          winGrad.addColorStop(0, '#ffe4b5');
          winGrad.addColorStop(0.65, '#d49a5c');
          winGrad.addColorStop(1, '#5e4328');
        } else {
          winGrad.addColorStop(0, '#bae6fd');
          winGrad.addColorStop(0.65, '#68a6cc');
          winGrad.addColorStop(1, '#264459');
        }
        gCtx.fillStyle = winGrad;
        gCtx.fillRect(x, y + 7, 34, 21);

        // Interior room silhouette (subtle horizontal blind or desk block)
        if (Math.random() > 0.5) {
          gCtx.fillStyle = 'rgba(10,14,22,0.45)';
          gCtx.fillRect(x, y + 18 + Math.random() * 6, 34, 10);
        }

        geCtx.fillStyle = warm ? '#ffd48a' : '#8fd3ff';
        geCtx.globalAlpha = 0.45 + Math.random() * 0.52;
        geCtx.fillRect(x + 2, y + 8, 30, 18);
        geCtx.globalAlpha = 1;
      } else {
        gCtx.fillStyle = '#1b283b';
        gCtx.fillRect(x, y + 7, 34, 21);
        gCtx.fillStyle = 'rgba(255,255,255,0.04)';
        gCtx.fillRect(x + 2, y + 8, 12, 18);
      }
    }
  }

  // 2. High-res Art Deco / Brutalist masonry facade (512x1024)
  const cCanvas = document.createElement('canvas');
  cCanvas.width = 512;
  cCanvas.height = 1024;
  const cCtx = cCanvas.getContext('2d')!;

  const ceCanvas = document.createElement('canvas');
  ceCanvas.width = 512;
  ceCanvas.height = 1024;
  const ceCtx = ceCanvas.getContext('2d')!;

  cCtx.fillStyle = '#252b38';
  cCtx.fillRect(0, 0, 512, 1024);
  ceCtx.fillStyle = '#000000';
  ceCtx.fillRect(0, 0, 512, 1024);

  for (let x = 0; x < 512; x += 64) {
    cCtx.fillStyle = '#31394a';
    cCtx.fillRect(x, 0, 14, 1024);
    cCtx.fillStyle = '#161b24';
    cCtx.fillRect(x + 14, 0, 3, 1024);
  }
  for (let y = 0; y < 1024; y += 36) {
    cCtx.fillStyle = '#1c212c';
    cCtx.fillRect(0, y, 512, 5);
    for (let x = 22; x < 512; x += 64) {
      for (const ox of [0, 20]) {
        if (Math.random() > 0.52) {
          const warm = Math.random() > 0.25;
          cCtx.fillStyle = warm ? '#9c7344' : '#4a6e8c';
          cCtx.fillRect(x + ox, y + 8, 14, 21);
          ceCtx.fillStyle = warm ? '#ffd085' : '#9ad5ff';
          ceCtx.globalAlpha = 0.5 + Math.random() * 0.45;
          ceCtx.fillRect(x + ox, y + 8, 14, 21);
          ceCtx.globalAlpha = 1;
        } else {
          cCtx.fillStyle = '#111621';
          cCtx.fillRect(x + ox, y + 8, 14, 21);
        }
      }
    }
  }

  // 3. Canyon avenue asphalt + crisp lane markings + reflected street glow
  const sCanvas = document.createElement('canvas');
  sCanvas.width = 512;
  sCanvas.height = 512;
  const sCtx = sCanvas.getContext('2d')!;
  sCtx.fillStyle = '#090d16';
  sCtx.fillRect(0, 0, 512, 512);

  // Subtle sidewalks flanking the avenue
  sCtx.fillStyle = '#141b29';
  sCtx.fillRect(0, 0, 54, 512);
  sCtx.fillRect(458, 0, 54, 512);

  // Golden streetlight pools on sidewalks
  for (let y = 32; y < 512; y += 96) {
    for (const sx of [52, 460]) {
      const pool = sCtx.createRadialGradient(sx, y, 2, sx, y, 42);
      pool.addColorStop(0, 'rgba(255, 214, 138, 0.55)');
      pool.addColorStop(1, 'rgba(255, 214, 138, 0)');
      sCtx.fillStyle = pool;
      sCtx.beginPath();
      sCtx.arc(sx, y, 42, 0, Math.PI * 2);
      sCtx.fill();
    }
  }

  // Crisp double yellow center divider & dashed lanes
  sCtx.fillStyle = 'rgba(245, 194, 66, 0.45)';
  sCtx.fillRect(250, 0, 4, 512);
  sCtx.fillRect(258, 0, 4, 512);

  sCtx.strokeStyle = 'rgba(203, 213, 225, 0.25)';
  sCtx.lineWidth = 3;
  sCtx.setLineDash([32, 32]);
  for (const lx of [152, 360]) {
    sCtx.beginPath();
    sCtx.moveTo(lx, 0);
    sCtx.lineTo(lx, 512);
    sCtx.stroke();
  }

  // 4. Soft volumetric mist/cloud puff texture
  const mCanvas = document.createElement('canvas');
  mCanvas.width = 256;
  mCanvas.height = 256;
  const mCtx = mCanvas.getContext('2d')!;
  const mGrad = mCtx.createRadialGradient(128, 128, 10, 128, 128, 120);
  mGrad.addColorStop(0, 'rgba(255,255,255,0.5)');
  mGrad.addColorStop(0.55, 'rgba(255,255,255,0.18)');
  mGrad.addColorStop(1, 'rgba(255,255,255,0)');
  mCtx.fillStyle = mGrad;
  mCtx.fillRect(0, 0, 256, 256);

  // 5. Sleek geometric futuristic architectural billboards (3 variants)
  const billboardColors = [
    ['#0ea5e9', '#38bdf8', '#082f49'],
    ['#f43f5e', '#fb7185', '#4c0519'],
    ['#f59e0b', '#fde047', '#451a03'],
  ];
  const billboardCanvases = billboardColors.map(([c1, c2, bg]) => {
    const b = document.createElement('canvas');
    b.width = 256;
    b.height = 128;
    const ctx = b.getContext('2d')!;
    const bgGrad = ctx.createLinearGradient(0, 0, 256, 128);
    bgGrad.addColorStop(0, bg);
    bgGrad.addColorStop(1, c1);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, 256, 128);
    // Abstract architectural wave bars
    ctx.fillStyle = c2;
    ctx.globalAlpha = 0.75;
    ctx.beginPath();
    ctx.moveTo(0, 96);
    ctx.lineTo(140, 22);
    ctx.lineTo(188, 22);
    ctx.lineTo(64, 128);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 0.4;
    ctx.fillRect(198, 28, 36, 12);
    ctx.fillRect(198, 48, 24, 8);
    ctx.fillRect(198, 64, 30, 8);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = c2;
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, 250, 122);
    return b;
  });

  const configure = (canvas: HTMLCanvasElement, isColor: boolean, repX = 1, repY = 1) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repX, repY);
    tex.anisotropy = Math.min(8, maxAnisotropy);
    if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  };

  const glassMap = configure(gCanvas, true, 1, 2);
  const glassEmissive = configure(geCanvas, true, 1, 2);
  const concreteMap = configure(cCanvas, true, 1, 2);
  const concreteEmissive = configure(ceCanvas, true, 1, 2);
  const streetMap = configure(sCanvas, true, 1, 14);
  const mistMap = configure(mCanvas, true, 1, 1);
  mistMap.wrapS = THREE.ClampToEdgeWrapping;
  mistMap.wrapT = THREE.ClampToEdgeWrapping;
  const billboardMaps = billboardCanvases.map((c) => {
    const t = configure(c, true, 1, 1);
    t.wrapS = THREE.ClampToEdgeWrapping;
    t.wrapT = THREE.ClampToEdgeWrapping;
    return t;
  });

  // 6. Brushed aerospace titanium / steel grain map (256x256)
  const bmCanvas = document.createElement('canvas');
  bmCanvas.width = 256;
  bmCanvas.height = 256;
  const bmCtx = bmCanvas.getContext('2d')!;
  bmCtx.fillStyle = '#4f5866';
  bmCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 1) {
    const shade = 70 + Math.floor(Math.random() * 26);
    bmCtx.fillStyle = `rgb(${shade},${shade + 4},${shade + 10})`;
    bmCtx.globalAlpha = 0.35;
    bmCtx.fillRect(0, y, 256, 1);
  }
  bmCtx.globalAlpha = 1;
  // Subtle panel seam lines & rivet dots
  bmCtx.strokeStyle = 'rgba(15, 20, 30, 0.55)';
  bmCtx.lineWidth = 2;
  bmCtx.strokeRect(1, 1, 254, 126);
  bmCtx.strokeRect(1, 128, 254, 126);
  bmCtx.fillStyle = 'rgba(180, 195, 215, 0.35)';
  for (let x = 14; x < 256; x += 38) {
    bmCtx.beginPath();
    bmCtx.arc(x, 12, 1.5, 0, Math.PI * 2);
    bmCtx.arc(x, 118, 1.5, 0, Math.PI * 2);
    bmCtx.arc(x, 140, 1.5, 0, Math.PI * 2);
    bmCtx.arc(x, 244, 1.5, 0, Math.PI * 2);
    bmCtx.fill();
  }

  // 7. Carbon-fiber diagonal weave bump texture (128x128)
  const cfCanvas = document.createElement('canvas');
  cfCanvas.width = 128;
  cfCanvas.height = 128;
  const cfCtx = cfCanvas.getContext('2d')!;
  cfCtx.fillStyle = '#303030';
  cfCtx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 8) {
    for (let x = 0; x < 128; x += 8) {
      const bright = ((x + y) / 8) % 2 === 0;
      cfCtx.fillStyle = bright ? '#969696' : '#424242';
      cfCtx.fillRect(x, y, 7, 3);
      cfCtx.fillStyle = bright ? '#565656' : '#808080';
      cfCtx.fillRect(x, y + 4, 7, 3);
    }
  }

  // 8. Soft multi-stage luminous radial corona sprite (for cores, beacons, starlights)
  const glCanvas = document.createElement('canvas');
  glCanvas.width = 128;
  glCanvas.height = 128;
  const glCtx = glCanvas.getContext('2d')!;
  const glGrad = glCtx.createRadialGradient(64, 64, 2, 64, 64, 62);
  glGrad.addColorStop(0, 'rgba(255,255,255,1.0)');
  glGrad.addColorStop(0.18, 'rgba(255,255,255,0.68)');
  glGrad.addColorStop(0.5, 'rgba(255,255,255,0.18)');
  glGrad.addColorStop(1, 'rgba(255,255,255,0.0)');
  glCtx.fillStyle = glGrad;
  glCtx.fillRect(0, 0, 128, 128);

  const brushedMetalMap = configure(bmCanvas, true, 2, 2);
  const carbonBumpMap = configure(cfCanvas, false, 4, 4);
  const glowSpriteMap = configure(glCanvas, true, 1, 1);
  glowSpriteMap.wrapS = THREE.ClampToEdgeWrapping;
  glowSpriteMap.wrapT = THREE.ClampToEdgeWrapping;

  return {
    glassMap,
    glassEmissive,
    concreteMap,
    concreteEmissive,
    streetMap,
    mistMap,
    billboardMaps,
    brushedMetalMap,
    carbonBumpMap,
    glowSpriteMap,
    dispose: () => {
      glassMap.dispose();
      glassEmissive.dispose();
      concreteMap.dispose();
      concreteEmissive.dispose();
      streetMap.dispose();
      mistMap.dispose();
      billboardMaps.forEach((b) => b.dispose());
      brushedMetalMap.dispose();
      carbonBumpMap.dispose();
      glowSpriteMap.dispose();
    },
  };
}
