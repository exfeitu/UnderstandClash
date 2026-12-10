import type { BuiltinDevice3DId, Device3DId, Device3DSpec } from './packetLifecycle3d';

export const GLOBE_RADIUS = 16.5;
export const DEVICE_GLOBE_SCALE = 0.46;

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
  'lan-nas': { lat: 24, lon: 116 },
  'wifi-ap': { lat: 49, lon: 131 },
  'lan-switch': { lat: 34, lon: 129 },
  'home-router': { lat: 38, lon: 141 },
  'fiber-ont': { lat: 25, lon: 142 },
  'isp-gateway': { lat: 37, lon: 153 },
  'dns-server': { lat: 15, lon: 152 },
  'jp-ixp': { lat: 36, lon: 165 },
  // US West Coast Cluster (East side of Pacific across FASTER submarine cable)
  'us-ixp': { lat: 36, lon: -143 },
  'proxy-server': { lat: 49, lon: -129 },
  'cdn-edge': { lat: 34, lon: -124 },
  'public-server': { lat: 22, lon: -111 },
};

/** Reserved open globe slots for dynamically created custom PCs, switches, and routers */
export const CUSTOM_GLOBE_SLOTS: GeoCoord[] = [
  { lat: 54, lon: 146 },
  { lat: 14, lon: 126 },
  { lat: 53, lon: 106 },
  { lat: 23, lon: 160 },
  { lat: 49, lon: -146 },
  { lat: 19, lon: -135 },
  { lat: 46, lon: -111 },
  { lat: 12, lon: -120 },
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
