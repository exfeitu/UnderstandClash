import * as THREE from 'three';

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
