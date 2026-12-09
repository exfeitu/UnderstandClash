import * as THREE from 'three';
import {
  getDeviceLayerWorldPos,
  PC_SOFTWARE_MODULES,
  type Device3DId,
  type Device3DSpec,
  type Layer3DId,
  type PcSoftwareId,
} from '../../simulation/packetLifecycle3d';

export function detectSoftwareWebGL(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export function createStudioFloorTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#090e1a';
  ctx.fillRect(0, 0, size, size);

  // Subtle technical coordinate grid
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.1)';
  ctx.lineWidth = 1;
  const step = 64;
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

  // Finer sub-grid
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.04)';
  for (let i = 0; i <= size; i += 16) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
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
  const grad = ctx.createRadialGradient(size / 2, size / 2, 12, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.28)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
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

  ctx.fillStyle = '#0d1526';
  ctx.fillRect(0, 0, w, h);

  // Subtle etched PCB trace pattern
  ctx.strokeStyle = `${accentHex}2c`;
  ctx.lineWidth = 2;
  for (let i = 0; i < 10; i++) {
    const y = 52 + i * 34;
    ctx.beginPath();
    ctx.moveTo(26, y);
    ctx.lineTo(140 + (i % 3) * 48, y);
    ctx.lineTo(175 + (i % 3) * 48, y + 16);
    ctx.lineTo(w - 26, y + 16);
    ctx.stroke();
  }

  // Outer perimeter silkscreen border
  ctx.strokeStyle = `${accentHex}bb`;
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

  // Front edge title banner
  ctx.fillStyle = `${accentHex}28`;
  ctx.fillRect(28, h - 122, w - 56, 90);

  ctx.fillStyle = accentHex;
  ctx.font = '700 44px "JetBrains Mono", monospace';
  ctx.fillText(layerCode, 44, h - 66);

  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 28px "Noto Sans SC", sans-serif';
  const shortTitle = title.length > 18 ? `${title.slice(0, 18)}…` : title;
  ctx.fillText(shortTitle, 136, h - 76);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '500 20px "Noto Sans SC", monospace';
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

  ctx.fillStyle = 'rgba(9, 14, 26, 0.94)';
  ctx.beginPath();
  ctx.roundRect(8, 8, w - 16, h - 16, 16);
  ctx.fill();

  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(8, 8, w - 16, h - 16, 16);
  ctx.stroke();

  ctx.fillStyle = accentHex;
  ctx.fillRect(22, 28, 10, h - 56);

  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 35px "Noto Sans SC", "Plus Jakarta Sans", sans-serif';
  ctx.fillText(title, 48, 66);

  ctx.fillStyle = '#cbd5e1';
  ctx.font = '600 24px "JetBrains Mono", "Noto Sans SC", sans-serif';
  ctx.fillText(subtitle, 48, 110);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthTest: true,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(scaleX, scaleX * (h / w), 1);
  return sprite;
}

function createCompactLayerTagSprite(
  code: string,
  shortName: string,
  accentHex: string
): THREE.Sprite {
  const w = 360;
  const h = 88;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = 'rgba(9, 14, 26, 0.94)';
  ctx.beginPath();
  ctx.roundRect(6, 6, w - 12, h - 12, 12);
  ctx.fill();

  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(6, 6, w - 12, h - 12, 12);
  ctx.stroke();

  ctx.fillStyle = accentHex;
  ctx.font = '700 32px "JetBrains Mono", monospace';
  ctx.fillText(code, 22, 56);

  ctx.fillStyle = '#f1f5f9';
  ctx.font = '600 25px "Noto Sans SC", sans-serif';
  ctx.fillText(shortName, 84, 54);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    opacity: 0,
    depthTest: true,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(1.55, 1.55 * (h / w), 1);
  return sprite;
}

const LAYER_SHORT_NAMES: Record<Layer3DId, string> = {
  L1: '物理层',
  L2: '数据链路层',
  L3: '网络层 IPv4',
  L4: '传输层',
  L7: '应用层',
};

export interface DeviceLayerSlabRig {
  layer: Layer3DId;
  group: THREE.Group;
  edgeMat: THREE.MeshStandardMaterial;
  tagSprite: THREE.Sprite;
}

export interface ExpandableDeviceRig {
  deviceId: Device3DId;
  spec: Device3DSpec;
  group: THREE.Group;
  hitProxy: THREE.Mesh;
  layerSlabs: DeviceLayerSlabRig[];
  updateVisualState: (
    expandAmount: number,
    activeLayer: Layer3DId | null,
    isPacketHere: boolean,
    isFocused: boolean,
    isHovered: boolean,
    activeSoftware?: PcSoftwareId
  ) => void;
}

/**
 * Builds an articulated, physically distinct 3D network device (PC, Switch, Router,
 * ISP Gateway, DNS/Proxy/Public Server, NAS) whose outer casing smoothly lifts & becomes
 * translucent when clicked into, expanding STRICTLY ONLY `spec.supportedLayers`!
 */
export function buildExpandableDeviceRig(
  spec: Device3DSpec,
  isSoftwareGl: boolean,
  maxAnisotropy: number,
  shadowTex: THREE.CanvasTexture
): ExpandableDeviceRig {
  const group = new THREE.Group();
  group.position.set(spec.x, 0, spec.z);

  const { width, depth, closedHeight, accentNum, accentHex, category } = spec;

  // 1. Ground contact shadow directly underneath device footprint
  const contactShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(width + 1.4, depth + 1.4),
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
    })
  );
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.015;
  group.add(contactShadow);

  // 2. Floor selection & focus perimeter ring (glows when hovered, focused, or packet active)
  const floorRingMat = new THREE.MeshStandardMaterial({
    color: accentNum,
    emissive: accentNum,
    emissiveIntensity: 0.25,
    roughness: 0.35,
    metalness: 0.6,
    transparent: true,
    opacity: 0.45,
  });
  const floorRing = new THREE.Group();
  const rw = width + 0.36;
  const rd = depth + 0.36;
  const rThick = 0.05;
  const ringFront = new THREE.Mesh(new THREE.BoxGeometry(rw, 0.025, rThick), floorRingMat);
  ringFront.position.set(0, 0.022, rd / 2);
  floorRing.add(ringFront);
  const ringBack = new THREE.Mesh(new THREE.BoxGeometry(rw, 0.025, rThick), floorRingMat);
  ringBack.position.set(0, 0.022, -rd / 2);
  floorRing.add(ringBack);
  const ringLeft = new THREE.Mesh(new THREE.BoxGeometry(rThick, 0.025, rd), floorRingMat);
  ringLeft.position.set(-rw / 2, 0.022, 0);
  floorRing.add(ringLeft);
  const ringRight = new THREE.Mesh(new THREE.BoxGeometry(rThick, 0.025, rd), floorRingMat);
  ringRight.position.set(rw / 2, 0.022, 0);
  floorRing.add(ringRight);
  group.add(floorRing);

  // Shared hardware PBR materials for this device
  const shellMetalMat = new THREE.MeshStandardMaterial({
    color: category === 'host' ? 0x1e293b : category === 'switch' ? 0x172536 : 0x1a2234,
    metalness: 0.78,
    roughness: 0.32,
  });
  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    metalness: 0.48,
    roughness: 0.56,
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    metalness: 0.9,
    roughness: 0.18,
  });
  const accentLedMat = new THREE.MeshStandardMaterial({
    color: accentNum,
    emissive: accentNum,
    emissiveIntensity: 0.75,
    roughness: 0.22,
    metalness: 0.45,
  });

  // Outer wrap wall material — opaque-looking metallic slate when closed, smoothly turns ghost glass when expanded!
  const outerWallMat = new THREE.MeshStandardMaterial({
    color: category === 'host' ? 0x24344d : category === 'gateway' ? 0x261d36 : 0x1b283d,
    metalness: 0.65,
    roughness: 0.32,
    transparent: true,
    opacity: 0.92,
    side: THREE.DoubleSide,
  });

  // 3. Base Chassis Plate + Rubber Feet flush on y = 0
  const footGeo = new THREE.CylinderGeometry(0.12, 0.14, 0.08, 12);
  for (const [fx, fz] of [
    [-width / 2 + 0.22, -depth / 2 + 0.22],
    [width / 2 - 0.22, -depth / 2 + 0.22],
    [-width / 2 + 0.22, depth / 2 - 0.22],
    [width / 2 - 0.22, depth / 2 - 0.22],
  ]) {
    const foot = new THREE.Mesh(footGeo, darkMetalMat);
    foot.position.set(fx, 0.04, fz);
    group.add(foot);
  }

  const basePlate = new THREE.Mesh(new THREE.BoxGeometry(width, 0.1, depth), shellMetalMat);
  basePlate.position.y = 0.13;
  basePlate.castShadow = !isSoftwareGl;
  basePlate.receiveShadow = true;
  group.add(basePlate);

  // 4. Corner Telescoping Structural Pillars (stretch smoothly with expandAmount)
  const pillars: THREE.Mesh[] = [];
  const pillarGeo = new THREE.BoxGeometry(0.09, 1.0, 0.09);
  for (const [px, pz] of [
    [-width / 2 + 0.06, -depth / 2 + 0.06],
    [width / 2 - 0.06, -depth / 2 + 0.06],
    [-width / 2 + 0.06, depth / 2 - 0.06],
    [width / 2 - 0.06, depth / 2 - 0.06],
  ]) {
    const p = new THREE.Mesh(pillarGeo, shellMetalMat);
    p.position.set(px, 0.18 + (closedHeight - 0.18) / 2, pz);
    p.scale.y = Math.max(0.2, closedHeight - 0.18);
    group.add(p);
    pillars.push(p);
  }

  // 5. Outer Shell Enclosure Group (scaled to closedHeight, fades smoothly as device opens!)
  const shellWallsGroup = new THREE.Group();
  const wallH = Math.max(0.32, closedHeight - 0.24);
  const wallCenterY = 0.18 + wallH / 2;

  const frontWall = new THREE.Mesh(new THREE.PlaneGeometry(width - 0.14, wallH), outerWallMat);
  frontWall.position.set(0, wallCenterY, depth / 2 - 0.02);
  shellWallsGroup.add(frontWall);

  const backWall = new THREE.Mesh(new THREE.PlaneGeometry(width - 0.14, wallH), outerWallMat);
  backWall.position.set(0, wallCenterY, -depth / 2 + 0.02);
  shellWallsGroup.add(backWall);

  const leftWall = new THREE.Mesh(new THREE.PlaneGeometry(depth - 0.14, wallH), outerWallMat);
  leftWall.rotation.y = Math.PI / 2;
  leftWall.position.set(-width / 2 + 0.02, wallCenterY, 0);
  shellWallsGroup.add(leftWall);

  const rightWall = new THREE.Mesh(new THREE.PlaneGeometry(depth - 0.14, wallH), outerWallMat);
  rightWall.rotation.y = Math.PI / 2;
  rightWall.position.set(width / 2 - 0.02, wallCenterY, 0);
  shellWallsGroup.add(rightWall);

  // Device-Specific Recognizable Front/Rear Hardware Details (anchored on shellWallsGroup so they stay clean & fade on expand!)
  const detailFrontGroup = new THREE.Group();
  if (category === 'host') {
    // Workstation PC Tower: Vertical front power bar + optical drive bay + rear Wi-Fi antennas + RJ45 jack
    const powerBar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.35, 0.06), accentLedMat);
    powerBar.position.set(-width / 2 + 0.32, closedHeight * 0.66, depth / 2 + 0.02);
    detailFrontGroup.add(powerBar);

    const ioBezel = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.22, 0.06), darkMetalMat);
    ioBezel.position.set(0.35, closedHeight * 0.82, depth / 2 + 0.02);
    detailFrontGroup.add(ioBezel);

    // Dual Rear Wi-Fi Antennas on right-rear spine
    for (const az of [-0.55, 0.05]) {
      const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.045, 1.15, 10), darkMetalMat);
      ant.position.set(width / 2 + 0.1, 0.95, az);
      ant.rotation.z = -0.14;
      group.add(ant);
    }

    // Rear RJ45 Gigabit Jack
    const rj45 = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.24, 0.28), chromeMat);
    rj45.position.set(width / 2 + 0.06, 0.42, 0.65);
    group.add(rj45);
  } else if (category === 'switch') {
    // Gigabit Switch: 8 Front RJ45 Ethernet Ports + Active Link LEDs
    for (let i = 0; i < 8; i++) {
      const px = -width / 2 + 0.34 + i * 0.26;
      const port = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.14, 0.06), darkMetalMat);
      port.position.set(px, 0.38, depth / 2 + 0.02);
      detailFrontGroup.add(port);

      const led = new THREE.Mesh(
        new THREE.BoxGeometry(0.09, 0.045, 0.04),
        i < 4 ? accentLedMat : chromeMat
      );
      led.position.set(px, 0.5, depth / 2 + 0.03);
      detailFrontGroup.add(led);
    }
  } else if (category === 'router') {
    // Home Wi-Fi Router: Front status LED strip + 3 Articulated Wi-Fi Antennas at rear
    const statusBar = new THREE.Mesh(new THREE.BoxGeometry(width * 0.72, 0.08, 0.06), accentLedMat);
    statusBar.position.set(0, 0.54, depth / 2 + 0.02);
    detailFrontGroup.add(statusBar);

    for (let i = 0; i < 4; i++) {
      const lanPort = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.12, 0.05), darkMetalMat);
      lanPort.position.set(-0.48 + i * 0.32, 0.34, depth / 2 + 0.02);
      detailFrontGroup.add(lanPort);
    }
  } else if (category === 'gateway') {
    // ISP Edge Gateway: 2U Security Accent Strip + Dual SFP+ Fiber Cages + Rack Ears
    const secBar = new THREE.Mesh(new THREE.BoxGeometry(width * 0.8, 0.1, 0.06), accentLedMat);
    secBar.position.set(0, closedHeight * 0.72, depth / 2 + 0.02);
    detailFrontGroup.add(secBar);

    for (const sx of [-0.55, -0.2, 0.2, 0.55]) {
      const sfp = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.06), chromeMat);
      sfp.position.set(sx, 0.48, depth / 2 + 0.02);
      detailFrontGroup.add(sfp);
    }
  } else if (category === 'nas') {
    // 4-Bay Cube NAS: 4 vertical drive trays + emerald health LEDs
    for (let i = 0; i < 4; i++) {
      const bx = -0.66 + i * 0.44;
      const tray = new THREE.Mesh(new THREE.BoxGeometry(0.32, closedHeight - 0.55, 0.06), darkMetalMat);
      tray.position.set(bx, closedHeight * 0.52, depth / 2 + 0.02);
      detailFrontGroup.add(tray);

      const led = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.06, 0.05), accentLedMat);
      led.position.set(bx, closedHeight - 0.34, depth / 2 + 0.04);
      detailFrontGroup.add(led);
    }
  } else {
    // 4-Blade Server Rack (DNS / Overseas Proxy / Public Target Server)
    const bladeCount = 4;
    const spacing = (closedHeight - 0.48) / bladeCount;
    for (let i = 0; i < bladeCount; i++) {
      const by = 0.38 + i * spacing;
      const blade = new THREE.Mesh(new THREE.BoxGeometry(width - 0.32, spacing * 0.72, 0.06), darkMetalMat);
      blade.position.set(0, by, depth / 2 + 0.02);
      detailFrontGroup.add(blade);

      const strip = new THREE.Mesh(new THREE.BoxGeometry(width * 0.52, 0.055, 0.05), accentLedMat);
      strip.position.set(-0.18, by, depth / 2 + 0.05);
      detailFrontGroup.add(strip);
    }
  }
  shellWallsGroup.add(detailFrontGroup);
  group.add(shellWallsGroup);

  // 6. Lifting Top Cover Group (rises smoothly above the highest expanded protocol slab!)
  const topCap = new THREE.Group();
  topCap.position.y = closedHeight;

  const lidMat = new THREE.MeshStandardMaterial({
    color: category === 'host' ? 0x1e293b : category === 'switch' ? 0x172536 : 0x1a2234,
    metalness: 0.78,
    roughness: 0.32,
    transparent: true,
    opacity: 1.0,
  });

  const lidPlate = new THREE.Mesh(new THREE.BoxGeometry(width + 0.06, 0.12, depth + 0.06), lidMat);
  lidPlate.position.y = 0.06;
  lidPlate.castShadow = !isSoftwareGl;
  topCap.add(lidPlate);

  // Glowing perimeter top trim accent
  const lidTrim = new THREE.Mesh(
    new THREE.BoxGeometry(width + 0.08, 0.035, depth + 0.08),
    accentLedMat
  );
  lidTrim.position.y = 0.125;
  topCap.add(lidTrim);

  // Router antennas mount cleanly on the top cover rear edge so they lift seamlessly!
  if (category === 'router') {
    for (const ax of [-0.78, 0, 0.78]) {
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 1.15, 10), darkMetalMat);
      mast.position.set(ax, 0.68, -depth / 2 + 0.12);
      mast.rotation.x = -0.14;
      topCap.add(mast);
    }
  }

  // Crisp Floating Device Nameplate (Shows device name + exact layer count capability!)
  const capBadge =
    spec.id === 'pc-host'
      ? 'Antigravity / Clash · 5 层'
      : spec.supportedLayers.length === 2
        ? '仅 L1~L2 · 2 层'
        : spec.supportedLayers.length === 3
          ? '仅 L1~L3 · 3 层'
          : '完整 L1~L7 · 5 层';
  const labelSprite = createLabelSprite(spec.shortLabel, capBadge, accentHex, width > 3 ? 3.05 : 2.35);
  labelSprite.position.set(0, category === 'router' ? 1.55 : 0.88, 0);
  topCap.add(labelSprite);

  group.add(topCap);

  // 7. STRICTLY DEVICE-ACCURATE INTERNAL PROTOCOL LAYER SLABS
  // Switch ONLY creates 2 slabs (L1, L2); Router/ISP ONLY create 3 slabs (L1, L2, L3); PC/Servers create 5 slabs!
  const layerSlabs: DeviceLayerSlabRig[] = [];
  const slabW = width - 0.34;
  const slabD = depth - 0.34;
  const sideMat = new THREE.MeshStandardMaterial({
    color: 0x162033,
    roughness: 0.55,
    metalness: 0.5,
  });

  for (const layerSpec of spec.supportedLayers) {
    const slabGroup = new THREE.Group();
    const tex = createDeckSilkscreenTexture(
      layerSpec.code,
      layerSpec.title,
      layerSpec.subtitle,
      layerSpec.accentHex,
      maxAnisotropy
    );
    const topMat = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.42,
      metalness: 0.22,
    });
    const edgeMat = new THREE.MeshStandardMaterial({
      color: layerSpec.accentNum,
      emissive: layerSpec.accentNum,
      emissiveIntensity: 0.45,
      roughness: 0.24,
      metalness: 0.72,
    });

    const slabMesh = new THREE.Mesh(new THREE.BoxGeometry(slabW, 0.1, slabD), [
      sideMat,
      sideMat,
      topMat,
      sideMat,
      sideMat,
      sideMat,
    ]);
    slabMesh.receiveShadow = true;
    slabGroup.add(slabMesh);

    const frontEdge = new THREE.Mesh(new THREE.BoxGeometry(slabW + 0.04, 0.05, 0.05), edgeMat);
    frontEdge.position.set(0, 0.01, slabD / 2 + 0.02);
    slabGroup.add(frontEdge);

    const rightEdge = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, slabD + 0.04), edgeMat);
    rightEdge.position.set(slabW / 2 + 0.02, 0.01, 0);
    slabGroup.add(rightEdge);

    // Side layer badge sprite (fades in smoothly when user clicks into this device!)
    const tagSprite = createCompactLayerTagSprite(
      layerSpec.code,
      LAYER_SHORT_NAMES[layerSpec.layer],
      layerSpec.accentHex
    );
    tagSprite.position.set(slabW / 2 + 0.85, 0.12, slabD / 2 - 0.15);
    slabGroup.add(tagSprite);

    const [, initY] = getDeviceLayerWorldPos(spec.id, layerSpec.layer, 0);
    slabGroup.position.y = initY;
    group.add(slabGroup);

    layerSlabs.push({
      layer: layerSpec.layer,
      group: slabGroup,
      edgeMat,
      tagSprite,
    });
  }

  // 7b. Mount physical 3D Software Modules (Antigravity / Chrome / Clash / Clash TUN / OS 路由表) inside `pc-host`!
  const softwareRigs: Array<{
    id: PcSoftwareId;
    glowMat: THREE.MeshStandardMaterial;
    labelSprite: THREE.Sprite;
  }> = [];

  if (spec.id === 'pc-host') {
    for (const swSpec of Object.values(PC_SOFTWARE_MODULES)) {
      const parentSlab = layerSlabs.find((s) => s.layer === swSpec.layer);
      if (!parentSlab) continue;

      const swGroup = new THREE.Group();
      swGroup.position.set(swSpec.localX, 0.06, swSpec.localZ);

      const baseFoot = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.07, 0.56), darkMetalMat);
      baseFoot.position.y = 0.035;
      swGroup.add(baseFoot);

      const swBody = new THREE.Mesh(
        new THREE.BoxGeometry(0.64, 0.24, 0.44),
        new THREE.MeshStandardMaterial({
          color: 0x162236,
          metalness: 0.65,
          roughness: 0.3,
        })
      );
      swBody.position.y = 0.18;
      swGroup.add(swBody);

      const glowMat = new THREE.MeshStandardMaterial({
        color: swSpec.accentNum,
        emissive: swSpec.accentNum,
        emissiveIntensity: 0.65,
        roughness: 0.2,
        metalness: 0.55,
      });
      const topCrown = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.065, 0.36), glowMat);
      topCrown.position.y = 0.33;
      swGroup.add(topCrown);

      const swLabel = createLabelSprite(swSpec.label, swSpec.subtitle, swSpec.accentHex, 1.24);
      swLabel.position.set(0, 0.54, 0);
      (swLabel.material as THREE.SpriteMaterial).depthTest = false;
      swLabel.renderOrder = 8;
      swGroup.add(swLabel);

      parentSlab.group.add(swGroup);
      softwareRigs.push({ id: swSpec.id, glowMat, labelSprite: swLabel });
    }
  }

  // 8. Invisible Hit Proxy on Layer 1 for effortless raycasting
  const hitProxy = new THREE.Mesh(
    new THREE.BoxGeometry(width + 0.35, 1.0, depth + 0.35),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  hitProxy.scale.y = closedHeight + 0.6;
  hitProxy.position.y = (closedHeight + 0.6) / 2;
  hitProxy.userData = { deviceId: spec.id };
  hitProxy.layers.enable(1);
  group.add(hitProxy);

  const updateVisualState = (
    expandAmount: number,
    activeLayer: Layer3DId | null,
    isPacketHere: boolean,
    isFocused: boolean,
    isHovered: boolean,
    activeSoftware?: PcSoftwareId
  ) => {
    const topLayerSpec = spec.supportedLayers[spec.supportedLayers.length - 1];
    const [, topLayerY] = getDeviceLayerWorldPos(spec.id, topLayerSpec.layer, expandAmount);
    const expandedTopY = topLayerY + (spec.id === 'pc-host' ? 1.15 : 0.75);
    const currentTopY = closedHeight + (expandedTopY - closedHeight) * expandAmount;

    // Lift roof cover smoothly above the top expanded protocol slab
    topCap.position.y = currentTopY;

    // Stretch 4 corner structural pillars seamlessly
    const pillarH = Math.max(0.2, currentTopY - 0.18);
    for (const p of pillars) {
      p.scale.y = pillarH;
      p.position.y = 0.18 + pillarH / 2;
    }

    // Fade outer casing walls & top lid smoothly into cutaway glass when expanded!
    outerWallMat.opacity = THREE.MathUtils.lerp(0.92, 0.08, expandAmount);
    outerWallMat.depthWrite = expandAmount < 0.2;
    lidMat.opacity = THREE.MathUtils.lerp(1.0, 0.22, expandAmount);
    lidMat.depthWrite = expandAmount < 0.3;
    detailFrontGroup.visible = expandAmount < 0.45;
    shellWallsGroup.visible = expandAmount < 0.94;

    // Update hitProxy vertical coverage so clicking stays accurate when expanded
    const proxyH = currentTopY + 0.8;
    hitProxy.scale.y = proxyH;
    hitProxy.position.y = proxyH / 2;

    // Position ONLY this device's supported protocol slabs & light up the active layer!
    for (const slab of layerSlabs) {
      const [, sy] = getDeviceLayerWorldPos(spec.id, slab.layer, expandAmount);
      slab.group.position.y = sy;
      slab.group.visible = expandAmount > 0.04;

      const isLayerActive = isPacketHere && activeLayer === slab.layer;
      slab.edgeMat.emissiveIntensity = isLayerActive ? 1.65 : isFocused ? 0.75 : 0.35;

      const tagMat = slab.tagSprite.material as THREE.SpriteMaterial;
      const tagOpacity = THREE.MathUtils.clamp((expandAmount - 0.2) * 1.4, 0, 1);
      tagMat.opacity = tagOpacity;
      slab.tagSprite.visible = tagOpacity > 0.03;
    }

    // Highlight active 3D software modules inside pc-host (Antigravity / Chrome / Clash / Clash TUN)
    const swOpacity = THREE.MathUtils.clamp((expandAmount - 0.22) * 1.5, 0, 1);
    for (const sw of softwareRigs) {
      const isSwActive = isPacketHere && activeSoftware === sw.id;
      sw.glowMat.emissiveIntensity = isSwActive ? 2.1 : 0.55;
      const lm = sw.labelSprite.material as THREE.SpriteMaterial;
      lm.opacity = swOpacity;
      sw.labelSprite.visible = swOpacity > 0.04;
    }

    // Highlight floor ring & LED accent when focused, hovered, or carrying the packet
    floorRingMat.emissiveIntensity = isFocused ? 1.5 : isPacketHere ? 1.15 : isHovered ? 0.85 : 0.22;
    floorRingMat.opacity = isFocused ? 0.95 : isPacketHere ? 0.82 : isHovered ? 0.72 : 0.36;
    accentLedMat.emissiveIntensity = isFocused || isPacketHere ? 1.45 : isHovered ? 1.05 : 0.65;
  };

  // Initialize in crisp closed overview state
  updateVisualState(0, null, false, false, false);

  return {
    deviceId: spec.id,
    spec,
    group,
    hitProxy,
    layerSlabs,
    updateVisualState,
  };
}

export interface MatryoshkaPacketRig {
  group: THREE.Group;
  coreL7: THREE.Mesh;
  shellL4: THREE.Mesh;
  shellL3: THREE.Group;
  shellL3Mat: THREE.MeshPhysicalMaterial;
  shellL2: THREE.Group;
  interceptRing: THREE.Mesh;
  calloutSprite: THREE.Sprite;
  hitProxy: THREE.Mesh;
  updateCallout: (whereNow: string, operator: string, nextDest: string, accentHex: string) => void;
}

/**
 * Hero 3D Russian-Doll Packet Capsule:
 *  - Core L7 (Emerald): Application Payload
 *  - Shell L4 (Violet): TCP/UDP Header Jacket
 *  - Shell L3 (Sky / Crimson on Error): IPv4 Header Casing
 *  - Shell L2 (Teal): Ethernet II Metallic Frame (vanishes on Raw L3 TUN!)
 *  - Intercept Ring (Amber): Visible when paused or modified by user
 */
export function buildMatryoshkaPacket(): MatryoshkaPacketRig {
  const group = new THREE.Group();

  const coreL7 = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.18, 1),
    new THREE.MeshStandardMaterial({
      color: 0x34d399,
      emissive: 0x10b981,
      emissiveIntensity: 1.15,
      roughness: 0.18,
      metalness: 0.3,
    })
  );
  group.add(coreL7);

  const shellL4 = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.31, 0),
    new THREE.MeshPhysicalMaterial({
      color: 0xa78bfa,
      emissive: 0x7c3aed,
      emissiveIntensity: 0.45,
      roughness: 0.15,
      metalness: 0.25,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
    })
  );
  shellL4.renderOrder = 8;
  group.add(shellL4);

  const shellL3 = new THREE.Group();
  const shellL3Mat = new THREE.MeshPhysicalMaterial({
    color: 0x38bdf8,
    emissive: 0x0284c7,
    emissiveIntensity: 0.45,
    roughness: 0.18,
    metalness: 0.35,
    transparent: true,
    opacity: 0.38,
    depthWrite: false,
  });
  const l3Box = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.56, 0.56), shellL3Mat);
  l3Box.renderOrder = 9;
  shellL3.add(l3Box);

  const l3Wire = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(0.57, 0.57, 0.57)),
    new THREE.LineBasicMaterial({ color: 0x7dd3fc })
  );
  shellL3.add(l3Wire);
  group.add(shellL3);

  const shellL2 = new THREE.Group();
  const l2Mat = new THREE.MeshStandardMaterial({
    color: 0x2dd4bf,
    emissive: 0x0d9488,
    emissiveIntensity: 0.55,
    roughness: 0.22,
    metalness: 0.85,
  });
  const barLen = 0.78;
  const barThick = 0.055;
  const half = 0.38;
  const barX = new THREE.BoxGeometry(barLen, barThick, barThick);
  const barZ = new THREE.BoxGeometry(barThick, barThick, barLen);
  for (const sy of [-half, half]) {
    for (const sz of [-half, half]) {
      const m = new THREE.Mesh(barX, l2Mat);
      m.position.set(0, sy, sz);
      shellL2.add(m);
    }
    for (const sx of [-half, half]) {
      const m = new THREE.Mesh(barZ, l2Mat);
      m.position.set(sx, sy, 0);
      shellL2.add(m);
    }
  }
  group.add(shellL2);

  const interceptRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.62, 0.032, 12, 48),
    new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.2,
      roughness: 0.2,
      metalness: 0.8,
    })
  );
  interceptRing.rotation.x = Math.PI / 2;
  interceptRing.visible = false;
  group.add(interceptRing);

  const hitProxy = new THREE.Mesh(
    new THREE.SphereGeometry(0.76, 12, 12),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  hitProxy.userData = { isPacket: true };
  hitProxy.layers.enable(1);
  group.add(hitProxy);

  // Live 3D Floating Packet Callout Tag (Where / Operator / Next Destination — zero per-frame alloc)
  const calloutCanvas = document.createElement('canvas');
  calloutCanvas.width = 640;
  calloutCanvas.height = 176;
  const calloutCtx = calloutCanvas.getContext('2d')!;
  const calloutTex = new THREE.CanvasTexture(calloutCanvas);
  calloutTex.colorSpace = THREE.SRGBColorSpace;
  const calloutMat = new THREE.SpriteMaterial({
    map: calloutTex,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  const calloutSprite = new THREE.Sprite(calloutMat);
  calloutSprite.scale.set(2.55, 2.55 * (176 / 640), 1);
  calloutSprite.position.set(0, 0.92, 0);
  calloutSprite.renderOrder = 20;
  group.add(calloutSprite);

  let lastCalloutKey = '';
  const clip = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);

  const updateCallout = (
    whereNow: string,
    operator: string,
    nextDest: string,
    accentHex: string
  ) => {
    const key = `${whereNow}|${operator}|${nextDest}|${accentHex}`;
    if (key === lastCalloutKey) return;
    lastCalloutKey = key;

    const w = calloutCanvas.width;
    const h = calloutCanvas.height;
    calloutCtx.clearRect(0, 0, w, h);

    calloutCtx.fillStyle = 'rgba(7, 11, 20, 0.94)';
    calloutCtx.beginPath();
    calloutCtx.roundRect(6, 6, w - 12, h - 12, 16);
    calloutCtx.fill();

    calloutCtx.strokeStyle = accentHex;
    calloutCtx.lineWidth = 4;
    calloutCtx.beginPath();
    calloutCtx.roundRect(6, 6, w - 12, h - 12, 16);
    calloutCtx.stroke();

    calloutCtx.fillStyle = accentHex;
    calloutCtx.fillRect(18, 22, 8, h - 44);

    // Line 1: Where
    calloutCtx.fillStyle = '#38bdf8';
    calloutCtx.font = '700 24px "Noto Sans SC", sans-serif';
    calloutCtx.fillText('所在:', 38, 52);
    calloutCtx.fillStyle = '#f8fafc';
    calloutCtx.font = '700 24px "Noto Sans SC", sans-serif';
    calloutCtx.fillText(clip(whereNow, 26), 106, 52);

    // Line 2: Operator
    calloutCtx.fillStyle = '#c084fc';
    calloutCtx.font = '700 22px "Noto Sans SC", sans-serif';
    calloutCtx.fillText('操作:', 38, 98);
    calloutCtx.fillStyle = '#e2e8f0';
    calloutCtx.font = '600 22px "Noto Sans SC", sans-serif';
    calloutCtx.fillText(clip(operator, 28), 106, 98);

    // Line 3: Next Destination
    calloutCtx.fillStyle = '#34d399';
    calloutCtx.font = '700 22px "Noto Sans SC", sans-serif';
    calloutCtx.fillText('去向:', 38, 144);
    calloutCtx.fillStyle = '#cbd5e1';
    calloutCtx.font = '600 22px "Noto Sans SC", sans-serif';
    calloutCtx.fillText(clip(nextDest, 28), 106, 144);

    calloutTex.needsUpdate = true;
  };

  group.scale.setScalar(1.18);

  return {
    group,
    coreL7,
    shellL4,
    shellL3,
    shellL3Mat,
    shellL2,
    interceptRing,
    calloutSprite,
    hitProxy,
    updateCallout,
  };
}

export function toneToHex(tone: 'emerald' | 'violet' | 'sky' | 'teal' | 'amber' | 'rose'): number {
  switch (tone) {
    case 'emerald':
      return 0x10b981;
    case 'violet':
      return 0xa855f7;
    case 'sky':
      return 0x38bdf8;
    case 'teal':
      return 0x14b8a6;
    case 'amber':
      return 0xf59e0b;
    case 'rose':
      return 0xf43f5e;
  }
}
