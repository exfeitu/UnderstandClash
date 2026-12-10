import * as THREE from 'three';
import {
  DEVICE_GLOBE_SCALE,
  getDeviceGeoCoord,
  getGlobeSurfaceFrame,
  GLOBE_RADIUS,
} from '../../simulation/globeMath';
import type { Device3DSpec } from '../../simulation/packetLifecycle3d';

type LonLatPoint = [number, number]; // [lon, lat]

/**
 * Clean recognizable world continent & archipelago polygons in [lon, lat] degrees.
 * Drawn onto a 2048x1024 equirectangular canvas aligned 1:1 with Three.js SphereGeometry UV.
 */
const WORLD_POLYGONS: LonLatPoint[][] = [
  // North America
  [
    [-168, 66], [-162, 60], [-152, 60], [-140, 60], [-131, 55], [-125, 49],
    [-124, 42], [-121, 35], [-117, 32], [-110, 24], [-105, 20], [-95, 16],
    [-85, 10], [-79, 9], [-83, 15], [-88, 21], [-97, 22], [-97, 26],
    [-90, 29], [-82, 25], [-80, 31], [-75, 36], [-70, 42], [-64, 46],
    [-55, 51], [-62, 58], [-78, 62], [-92, 63], [-105, 69], [-128, 70],
    [-156, 71], [-166, 68],
  ],
  // Greenland
  [
    [-52, 60], [-42, 60], [-22, 70], [-18, 81], [-45, 83], [-68, 76], [-56, 68],
  ],
  // South America
  [
    [-79, 9], [-72, 12], [-62, 10], [-50, 1], [-35, -6], [-38, -14],
    [-42, -23], [-53, -34], [-65, -43], [-68, -55], [-74, -52], [-73, -38],
    [-71, -18], [-81, -5], [-79, 4],
  ],
  // Europe
  [
    [-9, 37], [-9, 43], [-2, 43], [-5, 48], [2, 51], [8, 54], [10, 58],
    [5, 61], [15, 68], [28, 71], [42, 67], [58, 69], [60, 58], [48, 46],
    [38, 44], [29, 41], [23, 37], [16, 40], [12, 44], [6, 43], [0, 39],
  ],
  // UK & Ireland
  [
    [-6, 50], [1, 51], [0, 55], [-4, 58], [-7, 55],
  ],
  // Africa
  [
    [-17, 15], [-13, 28], [-6, 36], [10, 37], [15, 32], [25, 32], [33, 31],
    [43, 12], [51, 12], [41, -2], [40, -15], [33, -26], [20, -35], [14, -22],
    [12, -6], [9, 4], [-8, 5], [-16, 11],
  ],
  // Madagascar
  [
    [44, -25], [47, -25], [50, -13], [46, -15],
  ],
  // Asia Mainland (Russia, China, India, Arabia, SE Asia)
  [
    [35, 36], [42, 37], [48, 30], [58, 22], [52, 13], [44, 13], [35, 29],
    [40, 42], [52, 46], [60, 58], [60, 69], [78, 73], [105, 76], [140, 73],
    [172, 66], [168, 60], [160, 55], [150, 59], [141, 54], [135, 44],
    [129, 35], [126, 38], [122, 40], [118, 39], [122, 31], [120, 24],
    [114, 22], [108, 21], [109, 12], [103, 2], [100, 14], [95, 17],
    [89, 22], [80, 14], [77, 8], [72, 21], [67, 25], [56, 26], [48, 30],
  ],
  // Kamchatka Peninsula
  [
    [156, 51], [162, 56], [163, 60], [158, 58],
  ],
  // Japan — Honshu (detailed for Tokyo visibility!)
  [
    [131.0, 34.0], [135.5, 34.4], [139.8, 35.1], [140.9, 35.9], [141.6, 38.2],
    [141.4, 41.2], [140.2, 40.9], [139.0, 38.1], [136.8, 36.8], [133.2, 35.5],
  ],
  // Japan — Hokkaido
  [
    [140.2, 41.6], [143.2, 42.1], [145.4, 43.3], [144.2, 44.3], [141.6, 45.3], [140.0, 43.1],
  ],
  // Japan — Kyushu & Shikoku
  [
    [129.8, 31.3], [131.6, 31.5], [132.0, 33.4], [130.2, 33.8], [129.6, 32.6],
  ],
  // Taiwan
  [
    [120.2, 22.0], [121.6, 22.7], [122.0, 25.1], [120.8, 24.8],
  ],
  // Philippines
  [
    [120, 14], [122, 18], [124, 13], [126, 7], [122, 7],
  ],
  // Indonesia — Sumatra & Java & Borneo
  [
    [95, 5], [105, -6], [114, -8], [106, -7], [98, 2],
  ],
  [
    [109, 1], [118, 5], [118, -3], [111, -3],
  ],
  // New Guinea
  [
    [132, -2], [141, -3], [150, -10], [142, -8], [134, -4],
  ],
  // Australia
  [
    [114, -22], [122, -17], [131, -12], [136, -12], [142, -11], [146, -18],
    [153, -27], [150, -37], [140, -38], [130, -32], [115, -34], [113, -27],
  ],
  // New Zealand
  [
    [167, -46], [172, -43], [178, -37], [174, -35], [171, -41],
  ],
  // Antarctica
  [
    [-180, -72], [-120, -74], [-60, -65], [0, -71], [60, -68], [120, -67], [180, -72],
    [180, -90], [-180, -90],
  ],
];

function lonLatToCanvas(lon: number, lat: number, w: number, h: number): [number, number] {
  const x = ((lon + 180) / 360) * w;
  const y = ((90 - lat) / 180) * h;
  return [x, y];
}

function createEarthTextures(maxAnisotropy: number): {
  colorMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const w = 2048;
  const h = 1024;

  // 1. Albedo Color Map (Luminous High-Key Optical Lab Globe)
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = w;
  colorCanvas.height = h;
  const ctx = colorCanvas.getContext('2d')!;

  // Rich luminous sapphire-cerulean ocean gradient so porcelain continents pop clearly
  const oceanGrad = ctx.createLinearGradient(0, 0, 0, h);
  oceanGrad.addColorStop(0.0, '#bae6fd');
  oceanGrad.addColorStop(0.18, '#7dd3fc');
  oceanGrad.addColorStop(0.5, '#60a5fa');
  oceanGrad.addColorStop(0.82, '#7dd3fc');
  oceanGrad.addColorStop(1.0, '#bae6fd');
  ctx.fillStyle = oceanGrad;
  ctx.fillRect(0, 0, w, h);

  // Subtle bathymetric radial highlights across the Pacific & Atlantic
  const drawOceanGlow = (lon: number, lat: number, radPx: number, color: string) => {
    const [gx, gy] = lonLatToCanvas(lon, lat, w, h);
    const rg = ctx.createRadialGradient(gx, gy, 10, gx, gy, radPx);
    rg.addColorStop(0, color);
    rg.addColorStop(1, 'rgba(147, 197, 253, 0)');
    ctx.fillStyle = rg;
    ctx.fillRect(gx - radPx, gy - radPx, radPx * 2, radPx * 2);
  };
  drawOceanGlow(175, 25, 360, 'rgba(56, 189, 248, 0.24)');
  drawOceanGlow(-155, 28, 320, 'rgba(14, 165, 233, 0.20)');
  drawOceanGlow(-35, 20, 260, 'rgba(56, 189, 248, 0.16)');

  // Fine precision latitude & longitude graticule (every 15 deg)
  ctx.lineWidth = 1.25;
  for (let lon = -180; lon <= 180; lon += 15) {
    const [x] = lonLatToCanvas(lon, 0, w, h);
    ctx.strokeStyle =
      lon === 0 || Math.abs(lon) === 180
        ? 'rgba(2, 132, 199, 0.36)'
        : 'rgba(255, 255, 255, 0.35)';
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }
  for (let lat = -75; lat <= 75; lat += 15) {
    const [, y] = lonLatToCanvas(0, lat, w, h);
    ctx.strokeStyle =
      lat === 0 ? 'rgba(2, 132, 199, 0.42)' : 'rgba(255, 255, 255, 0.34)';
    ctx.lineWidth = lat === 0 ? 2.2 : 1.25;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }

  // 2. Roughness Map (Smooth glossy oceans = 0.24, matte porcelain continents = 0.80)
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = w;
  roughCanvas.height = h;
  const rctx = roughCanvas.getContext('2d')!;
  rctx.fillStyle = 'rgb(68, 68, 68)'; // glossy ocean
  rctx.fillRect(0, 0, w, h);

  // Draw continents on BOTH color and roughness maps
  for (const poly of WORLD_POLYGONS) {
    if (poly.length < 3) continue;

    const tracePath = (targetCtx: CanvasRenderingContext2D) => {
      targetCtx.beginPath();
      poly.forEach(([lon, lat], idx) => {
        const [px, py] = lonLatToCanvas(lon, lat, w, h);
        if (idx === 0) targetCtx.moveTo(px, py);
        else targetCtx.lineTo(px, py);
      });
      targetCtx.closePath();
    };

    // Soft coastal continental shelf halo on albedo
    ctx.save();
    tracePath(ctx);
    ctx.shadowColor = 'rgba(2, 132, 199, 0.32)';
    ctx.shadowBlur = 12;
    ctx.fillStyle = '#f4faf7';
    ctx.fill();
    ctx.restore();

    // Crisp luminous landmass interior + architectural teal-blue coastline
    tracePath(ctx);
    const isAntarctica = poly[0][1] < -60;
    ctx.fillStyle = isAntarctica ? '#f8fbff' : '#f1f8f5';
    ctx.fill();
    ctx.strokeStyle = '#0284c7';
    ctx.lineWidth = 2.2;
    ctx.lineJoin = 'round';
    ctx.stroke();

    // Matte roughness on continents
    tracePath(rctx);
    rctx.fillStyle = 'rgb(208, 208, 208)';
    rctx.fill();
  }

  // Subtle etched submarine corridor trace on Pacific ocean floor
  ctx.save();
  ctx.strokeStyle = 'rgba(29, 78, 216, 0.32)';
  ctx.lineWidth = 3;
  ctx.setLineDash([10, 8]);
  // East half of Pacific (Tokyo -> 180 deg)
  const [jpX, jpY] = lonLatToCanvas(141, 36, w, h);
  const [dlEastX, dlY] = lonLatToCanvas(180, 38, w, h);
  ctx.beginPath();
  ctx.moveTo(jpX, jpY);
  ctx.quadraticCurveTo((jpX + dlEastX) / 2, dlY - 12, dlEastX, dlY);
  ctx.stroke();
  // West half of Pacific (-180 deg -> Los Angeles)
  const [dlWestX] = lonLatToCanvas(-180, 38, w, h);
  const [laX, laY] = lonLatToCanvas(-118, 34, w, h);
  ctx.beginPath();
  ctx.moveTo(dlWestX, dlY);
  ctx.quadraticCurveTo((dlWestX + laX) / 2, dlY - 12, laX, laY);
  ctx.stroke();
  ctx.restore();

  // Concentric glowing hub rings for Tokyo & Los Angeles
  const drawCityRing = (lon: number, lat: number, color: string) => {
    const [cx, cy] = lonLatToCanvas(lon, lat, w, h);
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(cx, cy, 10, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(cx, cy, 4, 0, Math.PI * 2);
    ctx.fill();
  };
  drawCityRing(139.7, 35.7, '#0284c7');
  drawCityRing(-118.2, 34.0, '#7c3aed');

  // Subtle geographic region watermark typography (kept cleanly away from lon=+-180 seam!)
  ctx.font = '700 22px "Plus Jakarta Sans", "Noto Sans SC", sans-serif';
  ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
  ctx.textAlign = 'center';
  const drawLabel = (text: string, lon: number, lat: number) => {
    const [lx, ly] = lonLatToCanvas(lon, lat, w, h);
    ctx.fillText(text, lx, ly);
    ctx.fillText(text, lx - w, ly);
    ctx.fillText(text, lx + w, ly);
  };
  drawLabel('PACIFIC OCEAN · 太平洋', -172, 14);
  drawLabel('FASTER SUBMARINE CABLE', -168, 44);
  ctx.fillStyle = 'rgba(3, 105, 161, 0.65)';
  drawLabel('EAST ASIA · 东京', 114, 34);
  drawLabel('NORTH AMERICA · 美西', -104, 41);

  const colorMap = new THREE.CanvasTexture(colorCanvas);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.anisotropy = maxAnisotropy;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.anisotropy = maxAnisotropy;

  return { colorMap, roughnessMap };
}

export interface EarthGlobeRig {
  group: THREE.Group;
  dispose: () => void;
}

/**
 * Builds the hero 3D Luminous Tech Earth Globe centered at (0, 0, 0) with:
 *  1. High-resolution procedural continent/ocean sphere + specular roughness differentiation
 *  2. Soft sky-cyan atmosphere rim halo
 *  3. Machined anodized-silver meridian gimbal & equatorial degree ring + polar axis pins
 */
export function buildEarthGlobeRig(maxAnisotropy: number): EarthGlobeRig {
  const group = new THREE.Group();
  const { colorMap, roughnessMap } = createEarthTextures(maxAnisotropy);

  // 1. Earth Sphere
  const earthGeo = new THREE.SphereGeometry(GLOBE_RADIUS, 64, 48);
  const earthMat = new THREE.MeshStandardMaterial({
    map: colorMap,
    roughnessMap,
    roughness: 1.0,
    metalness: 0.08,
  });
  const earthMesh = new THREE.Mesh(earthGeo, earthMat);
  earthMesh.receiveShadow = true;
  group.add(earthMesh);

  // 2. Soft Luminous Atmospheric Rim Shell
  const atmoGeo = new THREE.SphereGeometry(GLOBE_RADIUS * 1.032, 48, 36);
  const atmoMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.16,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const atmoMesh = new THREE.Mesh(atmoGeo, atmoMat);
  group.add(atmoMesh);

  // 3. Precision Brushed-Titanium Globe Meridian Gimbal Ring & Equatorial Compass Ring
  const gimbalMetalMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    metalness: 0.82,
    roughness: 0.22,
  });
  const meridianRing = new THREE.Mesh(
    new THREE.TorusGeometry(GLOBE_RADIUS + 0.65, 0.09, 12, 128),
    gimbalMetalMat
  );
  meridianRing.rotation.y = Math.PI / 2;
  group.add(meridianRing);

  const equatorRing = new THREE.Mesh(
    new THREE.TorusGeometry(GLOBE_RADIUS + 0.34, 0.045, 10, 128),
    new THREE.MeshStandardMaterial({
      color: 0x0284c7,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.25,
      metalness: 0.55,
      roughness: 0.3,
      transparent: true,
      opacity: 0.68,
    })
  );
  equatorRing.rotation.x = Math.PI / 2;
  group.add(equatorRing);

  // 4. North & South Polar Axis Finials connecting the sphere to the meridian gimbal
  const pinGeo = new THREE.CylinderGeometry(0.16, 0.16, 0.95, 16);
  const northPin = new THREE.Mesh(pinGeo, gimbalMetalMat);
  northPin.position.set(0, GLOBE_RADIUS + 0.28, 0);
  group.add(northPin);

  const southPin = new THREE.Mesh(pinGeo, gimbalMetalMat);
  southPin.position.set(0, -(GLOBE_RADIUS + 0.28), 0);
  group.add(southPin);

  const dispose = () => {
    colorMap.dispose();
    roughnessMap.dispose();
    group.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      const mat = m.material;
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
      else if (mat) mat.dispose();
    });
  };

  return { group, dispose };
}

const _basisMat = new THREE.Matrix4();
const _vEast = new THREE.Vector3();
const _vUp = new THREE.Vector3();
const _vSouth = new THREE.Vector3();

/**
 * Mounts any `ExpandableDeviceRig` group flush & upright on the 3D Earth Globe surface
 * at the device's geographic (lat, lon) using the right-handed orthonormal frame `(east, up, south)`.
 */
export function mountDeviceRigOnGlobe(group: THREE.Group, spec: Device3DSpec): void {
  const geo = getDeviceGeoCoord(spec.id, spec);
  const frame = getGlobeSurfaceFrame(geo.lat, geo.lon, GLOBE_RADIUS - 0.04);

  group.position.set(frame.position[0], frame.position[1], frame.position[2]);
  _vEast.set(frame.east[0], frame.east[1], frame.east[2]);
  _vUp.set(frame.up[0], frame.up[1], frame.up[2]);
  _vSouth.set(frame.south[0], frame.south[1], frame.south[2]);
  _basisMat.makeBasis(_vEast, _vUp, _vSouth);
  group.quaternion.setFromRotationMatrix(_basisMat);
  group.scale.setScalar(DEVICE_GLOBE_SCALE);
}
