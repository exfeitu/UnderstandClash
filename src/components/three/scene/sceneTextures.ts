import * as THREE from 'three';

export function createStudioFloorTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Luminous cool alabaster studio cyclorama floor
  ctx.fillStyle = '#f2f6fc';
  ctx.fillRect(0, 0, size, size);

  // Fine architectural sub-grid
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
  ctx.lineWidth = 1;
  for (let i = 0; i <= size; i += 32) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }

  // Primary sapphire-silver technical grid
  ctx.strokeStyle = 'rgba(2, 132, 199, 0.18)';
  ctx.lineWidth = 1.5;
  const step = 128;
  for (let i = 0; i <= size; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }

  // Precision intersection fiducials
  ctx.fillStyle = 'rgba(37, 99, 235, 0.28)';
  for (let x = 0; x <= size; x += step) {
    for (let y = 0; y <= size; y += step) {
      ctx.fillRect(x - 2, y - 2, 4, 4);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(7, 7);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 14, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(15, 23, 42, 0.26)');
  grad.addColorStop(0.55, 'rgba(30, 58, 138, 0.09)');
  grad.addColorStop(1, 'rgba(15, 23, 42, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createDeckSilkscreenTexture(
  layerCode: string,
  title: string,
  subtitle: string,
  accentHex: string,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const w = 768;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Frosted luminous optical glass PCB deck
  ctx.fillStyle = '#f8fbff';
  ctx.fillRect(0, 0, w, h);

  // Subtle etched optical circuit traces
  ctx.strokeStyle = `${accentHex}34`;
  ctx.lineWidth = 2.5;
  for (let i = 0; i < 10; i++) {
    const y = 52 + i * 34;
    ctx.beginPath();
    ctx.moveTo(26, y);
    ctx.lineTo(140 + (i % 3) * 48, y);
    ctx.lineTo(175 + (i % 3) * 48, y + 16);
    ctx.lineTo(w - 26, y + 16);
    ctx.stroke();
  }

  // Outer perimeter precision silkscreen border
  ctx.strokeStyle = `${accentHex}cc`;
  ctx.lineWidth = 6;
  ctx.strokeRect(14, 14, w - 28, h - 28);

  // Corner fiducial pads
  ctx.fillStyle = accentHex;
  for (const [cx, cy] of [
    [34, 34],
    [w - 34, 34],
    [34, h - 34],
    [w - 34, h - 34],
  ]) {
    ctx.beginPath();
    ctx.arc(cx, cy, 7, 0, Math.PI * 2);
    ctx.fill();
  }

  // Front edge title banner (crisp luminous tint + ink-navy text)
  ctx.fillStyle = `${accentHex}18`;
  ctx.fillRect(28, h - 122, w - 56, 90);

  ctx.fillStyle = accentHex;
  ctx.font = '700 44px "JetBrains Mono", monospace';
  ctx.fillText(layerCode, 44, h - 66);

  ctx.fillStyle = '#0f172a';
  ctx.font = '700 28px "Noto Sans SC", sans-serif';
  const shortTitle = title.length > 18 ? `${title.slice(0, 18)}…` : title;
  ctx.fillText(shortTitle, 136, h - 76);

  ctx.fillStyle = '#475569';
  ctx.font = '600 20px "Noto Sans SC", monospace';
  const shortSub = subtitle.length > 26 ? `${subtitle.slice(0, 26)}…` : subtitle;
  ctx.fillText(shortSub, 136, h - 46);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createLabelSprite(
  title: string,
  subtitle: string,
  accentHex: string,
  scaleX = 2.4
): THREE.Sprite {
  const w = 512;
  const h = 152;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Crisp luminous pearl-white floating nameplate with subtle drop shadow
  ctx.shadowColor = 'rgba(15, 23, 42, 0.14)';
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 4;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
  ctx.beginPath();
  ctx.roundRect(10, 10, w - 20, h - 20, 18);
  ctx.fill();
  ctx.shadowColor = 'transparent';

  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.roundRect(10, 10, w - 20, h - 20, 18);
  ctx.stroke();

  // Crisp top/left precision accent bar
  ctx.fillStyle = accentHex;
  ctx.beginPath();
  ctx.roundRect(24, 28, 10, h - 56, 5);
  ctx.fill();

  ctx.fillStyle = '#0f172a';
  ctx.font = '700 35px "Noto Sans SC", "Plus Jakarta Sans", sans-serif';
  ctx.fillText(title, 50, 68);

  ctx.fillStyle = '#334155';
  ctx.font = '600 24px "JetBrains Mono", "Noto Sans SC", sans-serif';
  ctx.fillText(subtitle, 50, 112);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthTest: true,
    depthWrite: false,
    fog: false,
    toneMapped: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(scaleX, scaleX * (h / w), 1);
  return sprite;
}
