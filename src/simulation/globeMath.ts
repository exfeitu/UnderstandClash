import type { BuiltinDevice3DId, Device3DId, Device3DSpec } from './packetLifecycle3d';

export const GLOBE_RADIUS = 16.5;
export const DEVICE_GLOBE_SCALE = 0.46;

export type LonLatPoint = [number, number]; // [lon, lat]

/**
 * Clean recognizable world continent & archipelago polygons in [lon, lat] degrees.
 * Shared 1:1 between the Three.js Earth Globe equirectangular texture and land-placement verification.
 */
export const WORLD_POLYGONS: LonLatPoint[][] = [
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
  // Japan — Honshu (detailed for Tokyo & Chiba visibility)
  [
    [130.8, 33.9], [135.5, 34.3], [139.9, 35.0], [141.1, 35.9], [141.8, 38.3],
    [141.5, 41.3], [140.0, 41.0], [138.8, 38.2], [136.6, 36.9], [133.0, 35.7],
  ],
  // Japan — Hokkaido
  [
    [140.0, 41.6], [143.4, 42.1], [145.5, 43.3], [144.3, 44.5], [141.5, 45.4], [139.8, 43.2],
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

/**
 * Ray-casting point-in-polygon check verifying whether `(lat, lon)` sits strictly on land
 * inside the exact rendered `WORLD_POLYGONS` on the 3D Earth Globe.
 */
export function isPointOnLand(lat: number, lon: number): boolean {
  for (const poly of WORLD_POLYGONS) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i][0];
      const yi = poly[i][1];
      const xj = poly[j][0];
      const yj = poly[j][1];
      const intersect =
        yi > lat !== yj > lat &&
        lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi;
      if (intersect) inside = !inside;
    }
    if (inside) return true;
  }
  return false;
}

export interface GeoCoord {
  lat: number;
  lon: number;
}

export type Vec3Tuple = [number, number, number];

export interface SurfaceFrame {
  position: Vec3Tuple;
  east: Vec3Tuple;
  up: Vec3Tuple;
  south: Vec3Tuple;
}

/**
 * Geographic (lat, lon) placement for every built-in device on the 3D Earth Globe.
 * Coordinates are positioned across Japan (Tokyo FTTH & NTT backbone), the trans-Pacific
 * FASTER submarine cable corridor, and US West Coast (Los Angeles IXP, Proxy VPS, CDN, Origin)
 * with generous angular spacing so zero 3D hardware enclosures ever collide.
 */
export const BUILTIN_DEVICE_GEO: Record<BuiltinDevice3DId, GeoCoord> = {
  // Tokyo Home LAN + East Asia Cluster (West side of Pacific)
  'pc-host': { lat: 43, lon: 118 },
  'desk-switch': { lat: 33, lon: 114 },
  'lan-nas': { lat: 24, lon: 116 },
  'wifi-ap': { lat: 49, lon: 131 },
  'lan-switch': { lat: 34, lon: 129 },
  'home-firewall': { lat: 51, lon: 145 },
  'home-router': { lat: 38, lon: 141 },
  'fiber-ont': { lat: 25, lon: 142 },
  'olt-switch': { lat: 25, lon: 155 },
  'isp-gateway': { lat: 37, lon: 153 },
  'dns-server': { lat: 15, lon: 152 },
  'jp-ixp': { lat: 36, lon: 165 },
  // US West Coast Cluster (East side of Pacific across FASTER submarine cable)
  'us-ixp': { lat: 36, lon: -143 },
  'dc-tor-switch': { lat: 51, lon: -144 },
  'proxy-server': { lat: 49, lon: -129 },
  'cloud-firewall': { lat: 21, lon: -128 },
  'cdn-edge': { lat: 34, lon: -124 },
  'public-server': { lat: 22, lon: -111 },
};

/** Reserved open globe slots for dynamically created custom PCs, switches, firewalls, and routers */
export const CUSTOM_GLOBE_SLOTS: GeoCoord[] = [
  { lat: 58, lon: 132 },
  { lat: 14, lon: 126 },
  { lat: 53, lon: 106 },
  { lat: 23, lon: 164 },
  { lat: 56, lon: -134 },
  { lat: 19, lon: -138 },
  { lat: 46, lon: -111 },
  { lat: 12, lon: -118 },
];

const DEG2RAD = Math.PI / 180;

/**
 * Resolves the geographic (lat, lon) for any built-in or custom device.
 * If a custom device has no explicit lat/lon, maps its legacy (x, z) smoothly onto Asia-Pacific.
 */
export function getDeviceGeoCoord(
  deviceId: Device3DId,
  spec?: Pick<Device3DSpec, 'id' | 'x' | 'z' | 'lat' | 'lon'>
): GeoCoord {
  if (spec && typeof spec.lat === 'number' && typeof spec.lon === 'number') {
    return { lat: spec.lat, lon: spec.lon };
  }
  const builtin = BUILTIN_DEVICE_GEO[deviceId as BuiltinDevice3DId];
  if (builtin) return builtin;
  if (spec) {
    const lon = 140 + spec.x * 3.8;
    const lat = Math.max(-60, Math.min(68, 35 - spec.z * 3.6));
    return { lat, lon: ((lon + 540) % 360) - 180 };
  }
  return { lat: 35.7, lon: 139.7 };
}

/**
 * Exact Three.js SphereGeometry UV-aligned outward unit normal for (lat, lon).
 * Matches canvas equirectangular projection where lon=-180° is u=0, lon=0° is u=0.5, lat=+90° is v=0.
 */
export function latLonToNormal(lat: number, lon: number): Vec3Tuple {
  const latRad = lat * DEG2RAD;
  const phi = (lon + 180) * DEG2RAD;
  const cosLat = Math.cos(latRad);
  return [-Math.cos(phi) * cosLat, Math.sin(latRad), Math.sin(phi) * cosLat];
}

/**
 * Right-handed orthonormal surface frame `(east, up, south)` at `(lat, lon)` on the globe.
 *  - local +X = east (along increasing longitude)
 *  - local +Y = up (radial outward surface normal)
 *  - local +Z = south (front face of devices oriented cleanly toward viewer)
 */
export function getGlobeSurfaceFrame(
  lat: number,
  lon: number,
  radius: number = GLOBE_RADIUS
): SurfaceFrame {
  const up = latLonToNormal(lat, lon);
  const phi = (lon + 180) * DEG2RAD;
  const east: Vec3Tuple = [Math.sin(phi), 0, Math.cos(phi)];
  // south = east × up (guarantees det([east, up, south]) = +1)
  const south: Vec3Tuple = [
    east[1] * up[2] - east[2] * up[1],
    east[2] * up[0] - east[0] * up[2],
    east[0] * up[1] - east[1] * up[0],
  ];
  const position: Vec3Tuple = [up[0] * radius, up[1] * radius, up[2] * radius];
  return { position, east, up, south };
}

/**
 * Transforms a device-local 3D offset `(lx, ly, lz)` (in unscaled device coordinates)
 * into 3D world space on the globe surface.
 */
export function deviceLocalToGlobeWorld(
  lat: number,
  lon: number,
  localX: number,
  localY: number,
  localZ: number,
  scale: number = DEVICE_GLOBE_SCALE,
  radius: number = GLOBE_RADIUS
): Vec3Tuple {
  const { position, east, up, south } = getGlobeSurfaceFrame(lat, lon, radius);
  const sx = localX * scale;
  const sy = localY * scale;
  const sz = localZ * scale;
  return [
    position[0] + east[0] * sx + up[0] * sy + south[0] * sz,
    position[1] + east[1] * sx + up[1] * sy + south[1] * sz,
    position[2] + east[2] * sx + up[2] * sy + south[2] * sz,
  ];
}

/**
 * Computes an ideal camera position and look-at target for inspecting a specific device on the globe.
 */
export function getDeviceGlobeFocusCamera(
  spec: Device3DSpec
): { pos: Vec3Tuple; target: Vec3Tuple } {
  const geo = getDeviceGeoCoord(spec.id, spec);
  const isTall = spec.supportedLayers.length >= 4;
  const targetLift = isTall ? 2.6 : 1.0;
  const camUp = isTall ? 6.2 : 4.2;
  const camSouth = isTall ? 15.2 : 10.6;
  const camEast = isTall ? 1.8 : 1.2;

  return {
    target: deviceLocalToGlobeWorld(geo.lat, geo.lon, 0, targetLift, 0),
    pos: deviceLocalToGlobeWorld(geo.lat, geo.lon, camEast, camUp, camSouth),
  };
}

/**
 * Samples an elevated spherical great-circle arc between two 3D world points `a` and `b`
 * so cables and flying packets curve cleanly OVER the Earth's surface without ever intersecting it.
 */
export function sampleGlobeArcPoint(
  a: Vec3Tuple,
  b: Vec3Tuple,
  t: number,
  arcLift: number
): Vec3Tuple {
  const lenA = Math.hypot(a[0], a[1], a[2]) || GLOBE_RADIUS;
  const lenB = Math.hypot(b[0], b[1], b[2]) || GLOBE_RADIUS;
  const na: Vec3Tuple = [a[0] / lenA, a[1] / lenA, a[2] / lenA];
  const nb: Vec3Tuple = [b[0] / lenB, b[1] / lenB, b[2] / lenB];

  const dot = Math.max(-1, Math.min(1, na[0] * nb[0] + na[1] * nb[1] + na[2] * nb[2]));
  const omega = Math.acos(dot);

  let dirX: number;
  let dirY: number;
  let dirZ: number;
  if (omega < 1e-4) {
    dirX = na[0] + (nb[0] - na[0]) * t;
    dirY = na[1] + (nb[1] - na[1]) * t;
    dirZ = na[2] + (nb[2] - na[2]) * t;
  } else {
    const sinOmega = Math.sin(omega);
    const wA = Math.sin((1 - t) * omega) / sinOmega;
    const wB = Math.sin(t * omega) / sinOmega;
    dirX = na[0] * wA + nb[0] * wB;
    dirY = na[1] * wA + nb[1] * wB;
    dirZ = na[2] * wA + nb[2] * wB;
  }

  const dirLen = Math.hypot(dirX, dirY, dirZ) || 1;
  const baseRadius = lenA + (lenB - lenA) * t;
  const lift = arcLift * 4 * t * (1 - t);
  const r = baseRadius + lift;
  return [(dirX / dirLen) * r, (dirY / dirLen) * r, (dirZ / dirLen) * r];
}
