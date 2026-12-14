import * as THREE from 'three';
import {
  getDeviceLayerLocalY,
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

  ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
  ctx.beginPath();
  ctx.roundRect(6, 6, w - 12, h - 12, 12);
  ctx.fill();

  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.roundRect(6, 6, w - 12, h - 12, 12);
  ctx.stroke();

  ctx.fillStyle = accentHex;
  ctx.font = '700 32px "JetBrains Mono", monospace';
  ctx.fillText(code, 22, 56);

  ctx.fillStyle = '#0f172a';
  ctx.font = '700 25px "Noto Sans SC", sans-serif';
  ctx.fillText(shortName, 84, 54);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    opacity: 0,
    depthTest: true,
    depthWrite: false,
    fog: false,
    toneMapped: false,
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
    activeSoftware?: PcSoftwareId,
    suppressLabel?: boolean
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

  // Shared precision ceramic-white & anodized-aluminum hardware PBR materials
  const shellMetalMat = new THREE.MeshStandardMaterial({
    color:
      category === 'host'
        ? 0xeef3f9
        : category === 'switch'
          ? 0xe5edf7
          : category === 'firewall'
            ? 0xdfe6f0
            : 0xf2f6fc,
    metalness: category === 'firewall' ? 0.46 : 0.36,
    roughness: category === 'firewall' ? 0.24 : 0.26,
  });
  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    metalness: 0.52,
    roughness: 0.38,
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    metalness: 0.86,
    roughness: 0.18,
  });
  const accentLedMat = new THREE.MeshStandardMaterial({
    color: accentNum,
    emissive: accentNum,
    emissiveIntensity: 0.65,
    roughness: 0.2,
    metalness: 0.35,
  });

  // Outer wrap wall material — sleek ceramic-white anodized chassis when closed, smoothly turns crystal glass when expanded!
  const outerWallMat = new THREE.MeshStandardMaterial({
    color:
      category === 'host'
        ? 0xf8fafc
        : category === 'firewall'
          ? 0xfdf2f4
          : category === 'gateway'
            ? 0xf1f5fb
            : 0xf4f8fd,
    metalness: 0.24,
    roughness: 0.24,
    transparent: true,
    opacity: 0.94,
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
    const isOpticalSwitch = spec.id === 'olt-switch' || spec.id === 'dc-tor-switch';
    const portCount = isOpticalSwitch ? 6 : 8;
    const step = (width - 0.52) / Math.max(1, portCount - 1);
    for (let i = 0; i < portCount; i++) {
      const px = -width / 2 + 0.26 + i * step;
      const port = new THREE.Mesh(
        new THREE.BoxGeometry(isOpticalSwitch ? 0.22 : 0.16, isOpticalSwitch ? 0.16 : 0.14, 0.06),
        isOpticalSwitch ? chromeMat : darkMetalMat
      );
      port.position.set(px, 0.38, depth / 2 + 0.02);
      detailFrontGroup.add(port);

      const led = new THREE.Mesh(
        new THREE.BoxGeometry(0.09, 0.045, 0.04),
        i < (isOpticalSwitch ? 5 : 4) ? accentLedMat : chromeMat
      );
      led.position.set(px, 0.51, depth / 2 + 0.03);
      detailFrontGroup.add(led);
    }
    if (isOpticalSwitch) {
      const uplnkBar = new THREE.Mesh(new THREE.BoxGeometry(width * 0.74, 0.05, 0.04), accentLedMat);
      uplnkBar.position.set(0, closedHeight - 0.14, depth / 2 + 0.025);
      detailFrontGroup.add(uplnkBar);
    }
  } else if (category === 'firewall') {
    // Hardware Stateful Firewall (NGFW): Dual crimson SPI scan bars + Trust RJ45 / Untrust SFP+ zone ports + center armor plate
    const upperScanBar = new THREE.Mesh(new THREE.BoxGeometry(width * 0.82, 0.07, 0.06), accentLedMat);
    upperScanBar.position.set(0, closedHeight * 0.78, depth / 2 + 0.025);
    detailFrontGroup.add(upperScanBar);

    const lowerScanBar = new THREE.Mesh(new THREE.BoxGeometry(width * 0.82, 0.045, 0.05), darkMetalMat);
    lowerScanBar.position.set(0, closedHeight * 0.64, depth / 2 + 0.02);
    detailFrontGroup.add(lowerScanBar);

    // Center dark steel emblem housing
    const centerBadge = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.32, 0.07), darkMetalMat);
    centerBadge.position.set(0, 0.42, depth / 2 + 0.03);
    detailFrontGroup.add(centerBadge);
    const centerCore = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.18, 0.04), accentLedMat);
    centerCore.position.set(0, 0.42, depth / 2 + 0.06);
    detailFrontGroup.add(centerCore);

    // Left Trust zone RJ45 ports
    for (const lx of [-0.76, -0.5]) {
      const port = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.15, 0.06), darkMetalMat);
      port.position.set(lx, 0.38, depth / 2 + 0.02);
      detailFrontGroup.add(port);
    }
    // Right Untrust zone SFP+ optical cages
    for (const rx of [0.5, 0.76]) {
      const cage = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.16, 0.06), chromeMat);
      cage.position.set(rx, 0.38, depth / 2 + 0.02);
      detailFrontGroup.add(cage);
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
    color: category === 'host' ? 0xf8fafc : category === 'switch' ? 0xe9f0f9 : 0xf3f7fc,
    metalness: 0.32,
    roughness: 0.24,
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

  // Firewall 3D sculpted crimson shield crest mounted on the top cover so it lifts seamlessly on expand!
  if (category === 'firewall') {
    const shieldBase = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.1, 0.24), darkMetalMat);
    shieldBase.position.set(0, 0.18, -0.05);
    topCap.add(shieldBase);

    const shieldShape = new THREE.Shape();
    shieldShape.moveTo(0, 0.58);
    shieldShape.lineTo(0.32, 0.44);
    shieldShape.lineTo(0.28, 0.06);
    shieldShape.lineTo(0, -0.18);
    shieldShape.lineTo(-0.28, 0.06);
    shieldShape.lineTo(-0.32, 0.44);
    shieldShape.closePath();

    const shieldGeo = new THREE.ExtrudeGeometry(shieldShape, {
      depth: 0.09,
      bevelEnabled: true,
      bevelThickness: 0.025,
      bevelSize: 0.025,
      bevelSegments: 2,
    });
    shieldGeo.center();
    const shieldMesh = new THREE.Mesh(shieldGeo, accentLedMat);
    shieldMesh.position.set(0, 0.56, -0.05);
    topCap.add(shieldMesh);

    // Crisp front-mounted silver lock core cleanly offset in front of the shield face (zero clipping)
    const lockBody = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.03), chromeMat);
    lockBody.position.set(0, 0.52, 0.025);
    topCap.add(lockBody);
    const lockShackle = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.016, 8, 16, Math.PI), chromeMat);
    lockShackle.position.set(0, 0.59, 0.025);
    topCap.add(lockShackle);
  }

  // Crisp Floating Device Nameplate (Shows device name + exact layer count capability!)
  const capBadge =
    spec.category === 'host'
      ? '主板/硬件 · Antigravity / Clash · 5层'
      : spec.category === 'firewall'
        ? '状态防火墙 · L1~L4'
        : spec.id === 'cdn-edge'
          ? 'CDN 边缘缓存 · L1~L7'
          : spec.supportedLayers.length === 2
            ? '仅 L1~L2 · 2 层'
            : spec.supportedLayers.length === 3
              ? '仅 L1~L3 · 3 层'
              : spec.supportedLayers.length === 4
                ? '仅 L1~L4 · 4 层'
                : '完整 L1~L7 · 5 层';
  const labelSprite = createLabelSprite(spec.shortLabel, capBadge, accentHex, width > 2.8 ? 3.25 : 2.78);
  labelSprite.position.set(0, category === 'router' ? 1.55 : category === 'firewall' ? 1.46 : 0.96, 0);
  topCap.add(labelSprite);

  group.add(topCap);

  // 7. STRICTLY DEVICE-ACCURATE INTERNAL PROTOCOL LAYER SLABS
  // Switch ONLY creates 2 slabs (L1, L2); Router/ISP ONLY create 3 slabs (L1, L2, L3); PC/Servers create 5 slabs!
  const layerSlabs: DeviceLayerSlabRig[] = [];
  const slabW = width - 0.34;
  const slabD = depth - 0.34;
  const sideMat = new THREE.MeshStandardMaterial({
    color: 0xdbe6f4,
    roughness: 0.32,
    metalness: 0.35,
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

    const localDeviceMap = { [spec.id]: spec };
    const initY = getDeviceLayerLocalY(spec.id, layerSpec.layer, 0, localDeviceMap);
    slabGroup.position.y = initY;
    group.add(slabGroup);

    layerSlabs.push({
      layer: layerSpec.layer,
      group: slabGroup,
      edgeMat,
      tagSprite,
    });
  }

  // 7a. Mount REALISTIC 3D ATX MOTHERBOARD & PC HARDWARE COMPONENTS inside ALL PCs (`category === 'host'`)!
  // Mounted on L1 hardware slab so expanding any PC reveals ATX Motherboard, CPU + Copper Cooler,
  // Dual DDR5 RAM Sticks, Dual-Fan PCIe GPU, M.2 NVMe SSD, and PCIe Gigabit + Wi-Fi 6E NIC!
  const pcHardwareLabels: THREE.Sprite[] = [];
  if (spec.category === 'host') {
    const l1Slab = layerSlabs.find((s) => s.layer === 'L1');
    if (l1Slab) {
      const hwGroup = new THREE.Group();
      hwGroup.position.set(0, 0.055, 0);

      // ATX Motherboard Multi-Layer Dark-Teal/Slate PCB Substrate
      const moboMat = new THREE.MeshStandardMaterial({
        color: 0x1e293b,
        metalness: 0.35,
        roughness: 0.48,
      });
      const moboW = slabW * 0.92;
      const moboD = slabD * 0.88;
      const moboPlate = new THREE.Mesh(new THREE.BoxGeometry(moboW, 0.04, moboD), moboMat);
      moboPlate.position.y = 0.02;
      hwGroup.add(moboPlate);

      // Brushed Aluminum VRM Heatsinks (top + left of CPU socket)
      const heatsinkMat = new THREE.MeshStandardMaterial({
        color: 0xcbd5e1,
        metalness: 0.85,
        roughness: 0.22,
      });
      const vrmTop = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.16, 0.16), heatsinkMat);
      vrmTop.position.set(-0.42, 0.11, -0.58);
      hwGroup.add(vrmTop);
      const vrmLeft = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.56), heatsinkMat);
      vrmLeft.position.set(-0.88, 0.11, -0.22);
      hwGroup.add(vrmLeft);

      // CPU Socket + Copper-Base Tower Cooler Block + Glowing Ring
      const cpuBase = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.06, 0.42), chromeMat);
      cpuBase.position.set(-0.42, 0.06, -0.22);
      hwGroup.add(cpuBase);

      const copperMat = new THREE.MeshStandardMaterial({
        color: 0xd97706,
        metalness: 0.88,
        roughness: 0.24,
      });
      const cpuCooler = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.28, 0.38), heatsinkMat);
      cpuCooler.position.set(-0.42, 0.22, -0.22);
      hwGroup.add(cpuCooler);

      // Copper heatpipes peeking through cooler top
      for (const hx of [-0.52, -0.42, -0.32]) {
        const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.34, 8), copperMat);
        pipe.position.set(hx, 0.23, -0.22);
        hwGroup.add(pipe);
      }

      const cpuLed = new THREE.Mesh(
        new THREE.BoxGeometry(0.24, 0.025, 0.24),
        new THREE.MeshStandardMaterial({
          color: 0x0284c7,
          emissive: 0x38bdf8,
          emissiveIntensity: 0.9,
          roughness: 0.2,
        })
      );
      cpuLed.position.set(-0.42, 0.37, -0.22);
      hwGroup.add(cpuLed);

      // Dual-Channel DDR5 RAM Sticks (Vertical DIMM modules beside CPU)
      const ramBodyMat = new THREE.MeshStandardMaterial({
        color: 0x334155,
        metalness: 0.65,
        roughness: 0.26,
      });
      const ramLightMat = new THREE.MeshStandardMaterial({
        color: 0x06b6d4,
        emissive: 0x06b6d4,
        emissiveIntensity: 0.75,
        roughness: 0.2,
      });
      for (const rx of [0.06, 0.22]) {
        const stick = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.28, 0.68), ramBodyMat);
        stick.position.set(rx, 0.17, -0.24);
        hwGroup.add(stick);
        const bar = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.035, 0.66), ramLightMat);
        bar.position.set(rx, 0.32, -0.24);
        hwGroup.add(bar);
      }

      // M.2 NVMe SSD + Anodized Shield between CPU and GPU
      const ssd = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.045, 0.14), copperMat);
      ssd.position.set(-0.36, 0.065, 0.18);
      hwGroup.add(ssd);

      // Dual-Fan Dedicated GPU (PCIe x16 Slot across lower motherboard)
      const gpuShroud = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.2, 0.34), heatsinkMat);
      gpuShroud.position.set(-0.18, 0.14, 0.48);
      hwGroup.add(gpuShroud);
      const gpuStripe = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.035, 0.04), accentLedMat);
      gpuStripe.position.set(-0.18, 0.23, 0.65);
      hwGroup.add(gpuStripe);
      for (const fx of [-0.52, 0.14]) {
        const fan = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.03, 16), darkMetalMat);
        fan.position.set(fx, 0.25, 0.48);
        hwGroup.add(fan);
      }

      // PCIe Gigabit Wired NIC + Wi-Fi 6E Wireless Card (right edge)
      const nicCard = new THREE.Mesh(
        new THREE.BoxGeometry(0.42, 0.14, 0.56),
        new THREE.MeshStandardMaterial({
          color: 0x059669,
          metalness: 0.45,
          roughness: 0.35,
        })
      );
      nicCard.position.set(0.84, 0.11, 0.22);
      hwGroup.add(nicCard);

      const nicChip = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.04, 0.16), darkMetalMat);
      nicChip.position.set(0.84, 0.19, 0.22);
      hwGroup.add(nicChip);

      // Chipset (PCH) Aluminum Block
      const pch = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.09, 0.32), heatsinkMat);
      pch.position.set(0.76, 0.085, -0.34);
      hwGroup.add(pch);

      // Compact hardware callout tags visible when PC is expanded
      const hwTagSpecs: Array<[string, string, string, number, number, number]> = [
        ['CPU + 散热器', '多核处理器', '#0284c7', -0.42, 0.58, -0.22],
        ['DDR5 内存', '双通道高速缓存', '#0891b2', 0.16, 0.54, -0.46],
        ['独立显卡 GPU', 'PCIe x16', '#6366f1', -0.22, 0.46, 0.58],
        ['PCIe 双网卡', '千兆/Wi-Fi 6E', '#059669', 0.84, 0.46, 0.24],
      ];
      for (const [title, sub, hex, lx, ly, lz] of hwTagSpecs) {
        const sp = createLabelSprite(title, sub, hex, 0.96);
        sp.position.set(lx, ly, lz);
        (sp.material as THREE.SpriteMaterial).opacity = 0;
        (sp.material as THREE.SpriteMaterial).depthTest = false;
        sp.renderOrder = 7;
        hwGroup.add(sp);
        pcHardwareLabels.push(sp);
      }

      l1Slab.group.add(hwGroup);
    }
  }

  // 7b. Mount physical 3D Software Modules (Antigravity / Chrome / Clash / Clash TUN / OS 路由表) inside ALL host PCs!
  const softwareRigs: Array<{
    id: PcSoftwareId;
    glowMat: THREE.MeshStandardMaterial;
    labelSprite: THREE.Sprite;
  }> = [];

  if (spec.category === 'host') {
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
          color: 0xe6eef8,
          metalness: 0.58,
          roughness: 0.22,
        })
      );
      swBody.position.y = 0.18;
      swGroup.add(swBody);

      const glowMat = new THREE.MeshStandardMaterial({
        color: swSpec.accentNum,
        emissive: swSpec.accentNum,
        emissiveIntensity: 0.6,
        roughness: 0.18,
        metalness: 0.42,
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

  const localDeviceMap = { [spec.id]: spec };

  const updateVisualState = (
    expandAmount: number,
    activeLayer: Layer3DId | null,
    isPacketHere: boolean,
    isFocused: boolean,
    isHovered: boolean,
    activeSoftware?: PcSoftwareId,
    suppressLabel = false
  ) => {
    labelSprite.visible = !suppressLabel;
    const topLayerSpec = spec.supportedLayers[spec.supportedLayers.length - 1];
    const topLayerY = getDeviceLayerLocalY(
      spec.id,
      topLayerSpec.layer,
      expandAmount,
      localDeviceMap
    );
    const expandedTopY = topLayerY + (spec.category === 'host' ? 1.15 : 0.75);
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
      const sy = getDeviceLayerLocalY(spec.id, slab.layer, expandAmount, localDeviceMap);
      slab.group.position.y = sy;
      slab.group.visible = expandAmount > 0.04;

      const isLayerActive = isPacketHere && activeLayer === slab.layer;
      slab.edgeMat.emissiveIntensity = isLayerActive ? 1.65 : isFocused ? 0.75 : 0.35;

      const tagMat = slab.tagSprite.material as THREE.SpriteMaterial;
      const tagOpacity = THREE.MathUtils.clamp((expandAmount - 0.2) * 1.4, 0, 1);
      tagMat.opacity = tagOpacity;
      slab.tagSprite.visible = tagOpacity > 0.03;
    }

    // Show PC internal hardware component labels (CPU/DDR5/GPU/NIC) when expanded
    const hwLabelOpacity = THREE.MathUtils.clamp((expandAmount - 0.32) * 1.6, 0, 1);
    for (const sp of pcHardwareLabels) {
      (sp.material as THREE.SpriteMaterial).opacity = hwLabelOpacity;
      sp.visible = hwLabelOpacity > 0.04;
    }

    // Highlight active 3D software modules inside host PCs (Antigravity / Chrome / Clash / Clash TUN)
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

export interface IsoCalloutBadgeItem {
  shortLabel: string;
  state: 'active' | 'changed' | 'present' | 'sealed' | 'absent' | 'dropped' | 'tunSkip';
  accentHex: string;
}

export interface MatryoshkaPacketRig {
  group: THREE.Group;
  coreL7: THREE.Mesh;
  shellL4: THREE.Mesh;
  shellL3: THREE.Group;
  shellL3Mat: THREE.MeshPhysicalMaterial;
  shellL2: THREE.Group;
  shellL1: THREE.Group;
  interceptRing: THREE.Mesh;
  calloutSprite: THREE.Sprite;
  hitProxy: THREE.Mesh;
  updateCallout: (
    pduHeadline: string,
    subDetail: string,
    badges: IsoCalloutBadgeItem[],
    accentHex: string
  ) => void;
}

/**
 * Hero 3D Russian-Doll Packet Capsule:
 *  - Core L7 (Emerald): Application / Presentation / Session Payload
 *  - Shell L4 (Violet): TCP/UDP Transport Header Jacket
 *  - Shell L3 (Sky / Crimson on Error): IPv4/IPv6 Network Header Casing
 *  - Shell L2 (Teal): Ethernet II Metallic Frame (vanishes on Raw L3 TUN!)
 *  - Shell L1 (Amber Orbit): Physical Bit-Stream Carrier Ring on Wire/Radio/Fiber
 *  - Intercept Ring (Amber): Visible when paused or modified by user
 */
export function buildMatryoshkaPacket(): MatryoshkaPacketRig {
  const group = new THREE.Group();

  const coreL7 = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.18, 1),
    new THREE.MeshStandardMaterial({
      color: 0x059669,
      emissive: 0x10b981,
      emissiveIntensity: 0.85,
      roughness: 0.16,
      metalness: 0.28,
    })
  );
  group.add(coreL7);

  const shellL4 = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.31, 0),
    new THREE.MeshPhysicalMaterial({
      color: 0x6366f1,
      emissive: 0x4f46e5,
      emissiveIntensity: 0.34,
      roughness: 0.14,
      metalness: 0.2,
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
    })
  );
  shellL4.renderOrder = 8;
  group.add(shellL4);

  const shellL3 = new THREE.Group();
  const shellL3Mat = new THREE.MeshPhysicalMaterial({
    color: 0x0284c7,
    emissive: 0x0066ff,
    emissiveIntensity: 0.34,
    roughness: 0.16,
    metalness: 0.28,
    transparent: true,
    opacity: 0.32,
    depthWrite: false,
  });
  const l3Box = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.56, 0.56), shellL3Mat);
  l3Box.renderOrder = 9;
  shellL3.add(l3Box);

  const l3Wire = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(0.57, 0.57, 0.57)),
    new THREE.LineBasicMaterial({ color: 0x0284c7 })
  );
  shellL3.add(l3Wire);
  group.add(shellL3);

  const shellL2 = new THREE.Group();
  const l2Mat = new THREE.MeshStandardMaterial({
    color: 0x0891b2,
    emissive: 0x06b6d4,
    emissiveIntensity: 0.38,
    roughness: 0.22,
    metalness: 0.78,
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

  // L1 Physical Layer Bit-Stream Carrier Ring (12 discrete 0/1 modulation pulses orbiting outer frame)
  const shellL1 = new THREE.Group();
  const l1RingTrack = new THREE.Mesh(
    new THREE.TorusGeometry(0.56, 0.012, 8, 48),
    new THREE.MeshBasicMaterial({
      color: 0xd97706,
      transparent: true,
      opacity: 0.45,
    })
  );
  l1RingTrack.rotation.x = Math.PI / 2;
  shellL1.add(l1RingTrack);

  const bitGeoHigh = new THREE.BoxGeometry(0.055, 0.09, 0.032);
  const bitGeoLow = new THREE.BoxGeometry(0.04, 0.04, 0.032);
  const bitMatHigh = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xd97706,
    emissiveIntensity: 0.95,
    roughness: 0.2,
  });
  const bitMatLow = new THREE.MeshStandardMaterial({
    color: 0x0ea5e9,
    emissive: 0x0284c7,
    emissiveIntensity: 0.7,
    roughness: 0.25,
  });
  for (let i = 0; i < 12; i++) {
    const angle = (i / 12) * Math.PI * 2;
    const isOne = i % 3 !== 1;
    const bit = new THREE.Mesh(isOne ? bitGeoHigh : bitGeoLow, isOne ? bitMatHigh : bitMatLow);
    bit.position.set(Math.cos(angle) * 0.56, 0, Math.sin(angle) * 0.56);
    bit.rotation.y = -angle;
    shellL1.add(bit);
  }
  shellL1.visible = false;
  group.add(shellL1);

  const interceptRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.65, 0.026, 12, 48),
    new THREE.MeshStandardMaterial({
      color: 0xd97706,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.85,
      roughness: 0.2,
      metalness: 0.7,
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

  // Compact Live 3D Floating ISO PDU Card (shown inside architectural rooms right above packet)
  const calloutCanvas = document.createElement('canvas');
  calloutCanvas.width = 560;
  calloutCanvas.height = 136;
  const calloutCtx = calloutCanvas.getContext('2d')!;
  const calloutTex = new THREE.CanvasTexture(calloutCanvas);
  calloutTex.colorSpace = THREE.SRGBColorSpace;
  const calloutMat = new THREE.SpriteMaterial({
    map: calloutTex,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    fog: false,
    toneMapped: false,
  });
  const calloutSprite = new THREE.Sprite(calloutMat);
  calloutSprite.scale.set(2.35, 2.35 * (136 / 560), 1);
  calloutSprite.position.set(0, 0.98, 0);
  calloutSprite.renderOrder = 22;
  calloutSprite.visible = false;
  group.add(calloutSprite);

  let lastCalloutKey = '';
  const clip = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);

  const updateCallout = (
    pduHeadline: string,
    subDetail: string,
    badges: IsoCalloutBadgeItem[],
    accentHex: string
  ) => {
    const key = `${pduHeadline}|${subDetail}|${badges
      .map((b) => `${b.shortLabel}:${b.state}`)
      .join(',')}|${accentHex}`;
    if (key === lastCalloutKey) return;
    lastCalloutKey = key;

    const w = calloutCanvas.width;
    const h = calloutCanvas.height;
    calloutCtx.clearRect(0, 0, w, h);

    // Crisp pearl-white optical card
    calloutCtx.shadowColor = 'rgba(15, 23, 42, 0.16)';
    calloutCtx.shadowBlur = 12;
    calloutCtx.shadowOffsetY = 3;
    calloutCtx.fillStyle = 'rgba(255, 255, 255, 0.97)';
    calloutCtx.beginPath();
    calloutCtx.roundRect(8, 8, w - 16, h - 16, 12);
    calloutCtx.fill();
    calloutCtx.shadowColor = 'transparent';

    calloutCtx.strokeStyle = '#cbd5e1';
    calloutCtx.lineWidth = 2.5;
    calloutCtx.beginPath();
    calloutCtx.roundRect(8, 8, w - 16, h - 16, 12);
    calloutCtx.stroke();

    // Thin top accent line
    calloutCtx.fillStyle = accentHex;
    calloutCtx.beginPath();
    calloutCtx.roundRect(10, 8, w - 20, 6, [10, 10, 0, 0]);
    calloutCtx.fill();

    // Row 1: Active ISO PDU Headline
    calloutCtx.fillStyle = '#0f172a';
    calloutCtx.font = '700 23px "Noto Sans SC", sans-serif';
    calloutCtx.fillText(clip(pduHeadline, 28), 24, 44);

    // Row 2: Live Sub Detail (e.g. byte count or mutation)
    calloutCtx.fillStyle = '#475569';
    calloutCtx.font = '600 18px "JetBrains Mono", monospace';
    calloutCtx.fillText(clip(subDetail, 42), 24, 73);

    // Row 3: 5 Segmented ISO Layer Blocks ([L1] [L2] [L3] [L4] [L5-7])
    const count = Math.max(1, badges.length);
    const gap = 8;
    const totalW = w - 48;
    const boxW = (totalW - gap * (count - 1)) / count;
    const boxY = 86;
    const boxH = 30;

    badges.forEach((b, idx) => {
      const x = 24 + idx * (boxW + gap);
      let bg = '#ffffff';
      let border = '#cbd5e1';
      let fg = '#334155';

      if (b.state === 'dropped') {
        bg = '#e11d48';
        border = '#be123c';
        fg = '#ffffff';
      } else if (b.state === 'active') {
        bg = b.accentHex;
        border = b.accentHex;
        fg = '#ffffff';
      } else if (b.state === 'changed') {
        bg = '#fef3c7';
        border = '#d97706';
        fg = '#92400e';
      } else if (b.state === 'tunSkip') {
        bg = '#eef2ff';
        border = '#6366f1';
        fg = '#3730a3';
      } else if (b.state === 'sealed') {
        bg = '#f1f5f9';
        border = '#cbd5e1';
        fg = '#64748b';
      } else if (b.state === 'absent') {
        bg = '#f8fafc';
        border = '#e2e8f0';
        fg = '#94a3b8';
      } else {
        bg = '#f8fafc';
        border = b.accentHex;
        fg = '#0f172a';
      }

      calloutCtx.fillStyle = bg;
      calloutCtx.strokeStyle = border;
      calloutCtx.lineWidth = b.state === 'active' || b.state === 'changed' ? 2.5 : 1.5;
      calloutCtx.beginPath();
      calloutCtx.roundRect(x, boxY, boxW, boxH, 6);
      calloutCtx.fill();
      calloutCtx.stroke();

      calloutCtx.fillStyle = fg;
      calloutCtx.font = '700 16px "JetBrains Mono", "Noto Sans SC", sans-serif';
      calloutCtx.textAlign = 'center';
      calloutCtx.fillText(b.shortLabel, x + boxW / 2, boxY + 21);
      calloutCtx.textAlign = 'left';
    });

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
    shellL1,
    interceptRing,
    calloutSprite,
    hitProxy,
    updateCallout,
  };
}

export function toneToHex(tone: 'emerald' | 'violet' | 'sky' | 'teal' | 'amber' | 'rose'): number {
  switch (tone) {
    case 'emerald':
      return 0x059669;
    case 'violet':
      return 0x6366f1;
    case 'sky':
      return 0x0066ff;
    case 'teal':
      return 0x0891b2;
    case 'amber':
      return 0xd97706;
    case 'rose':
      return 0xe11d48;
  }
}
