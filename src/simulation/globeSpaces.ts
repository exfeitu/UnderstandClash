import type { CableMedium, CableSpec } from './networkSandbox';
import {
  getDeviceLayerLocalY,
  PC_SOFTWARE_MODULES,
  type BuiltinDevice3DId,
  type Device3DId,
  type Device3DSpec,
  type LifecycleStage3D,
} from './packetLifecycle3d';
import {
  deviceLocalToGlobeWorld,
  getGlobeSurfaceFrame,
  GLOBE_RADIUS,
  type GeoCoord,
  type Vec3Tuple,
} from './globeMath';

export type GlobeSpaceId =
  | 'tokyo-apartment'
  | 'tokyo-telecom-corridor'
  | 'chiba-cable-station'
  | 'la-ixp-hall'
  | 'us-proxy-datacenter'
  | 'us-cloud-campus';

export type BuildingArchitectureKind =
  | 'residential'
  | 'corridor'
  | 'landing'
  | 'ixp'
  | 'datacenter'
  | 'campus';

export interface GlobeSpaceSpec {
  id: GlobeSpaceId;
  name: string;
  shortLabel: string;
  spaceTypeLabel: string;
  regionLabel: string;
  description: string;
  kind: BuildingArchitectureKind;
  geo: GeoCoord;
  accentHex: string;
  accentNum: number;
  /** Architectural interior floor footprint (width X, depth Z) */
  roomWidth: number;
  roomDepth: number;
  wallHeight: number;
  /** Default camera position & look-at target when entering this room/corridor */
  interiorCamPos: Vec3Tuple;
  interiorCamTarget: Vec3Tuple;
  /** Height above globe surface where the building's packet anchor hovers */
  globePacketHeight: number;
  builtinDevices: BuiltinDevice3DId[];
}

/** Compact miniature architectural scale on the Macro Earth Globe so all buildings sit strictly on land without spilling into the ocean */
export const BUILDING_GLOBE_SCALE = 0.34;

/**
 * Six recognizable real-world architectural spaces placed strictly ON LAND on the 3D Earth Globe.
 * On the macro Earth Globe, ONLY these buildings/rooms/corridors are shown;
 * clicking into any building enters its interior room where the hosts, switches,
 * routers, and servers physically reside.
 */
export const GLOBE_SPACES: Record<GlobeSpaceId, GlobeSpaceSpec> = {
  'tokyo-apartment': {
    id: 'tokyo-apartment',
    name: '东京家庭房间（客厅 · 书房 · 弱电箱）',
    shortLabel: '东京家庭房间',
    spaceTypeLabel: '住宅房间',
    regionLabel: '日本 · 本州西中',
    description: '用户日常使用的书房与客厅空间，内含工作站电脑、书房 2.5G 交换机、客厅 Wi-Fi 6 AP、弱电箱核心交换机、家庭边界防火墙、NAS、主路由器与入户光猫。',
    kind: 'residential',
    geo: { lat: 34.9, lon: 133.4 },
    accentHex: '#0284c7',
    accentNum: 0x0284c7,
    roomWidth: 18.8,
    roomDepth: 12.6,
    wallHeight: 4.4,
    interiorCamPos: [0.4, 16.4, 22.4],
    interiorCamTarget: [0.0, 1.3, 0.2],
    globePacketHeight: 1.24,
    builtinDevices: [
      'pc-host',
      'desk-switch',
      'wifi-ap',
      'lan-switch',
      'lan-nas',
      'home-firewall',
      'home-router',
      'fiber-ont',
    ],
  },
  'tokyo-telecom-corridor': {
    id: 'tokyo-telecom-corridor',
    name: '东京 NTT 接入楼道与城域机房',
    shortLabel: 'NTT 接入楼道',
    spaceTypeLabel: '运营商楼道',
    regionLabel: '日本 · 北部局端',
    description: '居民小区光纤汇聚进入的运营商弱电走廊与城域机房，部署着 10G OLT 光汇聚交换机、NTT 宽带汇聚网关 (BNG) 与上游公共 DNS 服务器。',
    kind: 'corridor',
    geo: { lat: 43.2, lon: 142.6 },
    accentHex: '#e11d48',
    accentNum: 0xe11d48,
    roomWidth: 15.4,
    roomDepth: 9.0,
    wallHeight: 4.2,
    interiorCamPos: [0.4, 12.2, 16.4],
    interiorCamTarget: [0.0, 1.1, 0.1],
    globePacketHeight: 1.3,
    builtinDevices: ['olt-switch', 'isp-gateway', 'dns-server'],
  },
  'chiba-cable-station': {
    id: 'chiba-cable-station',
    name: '千叶跨洋海缆登陆站大厅',
    shortLabel: '千叶海缆登陆站',
    spaceTypeLabel: '海缆机房',
    regionLabel: '日本 · 关东千叶',
    description: '太平洋西岸的海底光缆登陆站，负责将东京城域流量注入 9,000 公里长的 FASTER 跨太平洋海底光缆。',
    kind: 'landing',
    geo: { lat: 36.5, lon: 140.4 },
    accentHex: '#0066ff',
    accentNum: 0x0066ff,
    roomWidth: 11.4,
    roomDepth: 8.2,
    wallHeight: 4.2,
    interiorCamPos: [0.0, 10.2, 13.8],
    interiorCamTarget: [0.0, 1.1, 0.0],
    globePacketHeight: 1.28,
    builtinDevices: ['jp-ixp'],
  },
  'la-ixp-hall': {
    id: 'la-ixp-hall',
    name: '洛杉矶 One Wilshire 互联走廊',
    shortLabel: '洛杉矶互联走廊',
    spaceTypeLabel: '交叉互联楼道',
    regionLabel: '美国 · 南加州洛杉矶',
    description: '北美西海岸核心 Meet-Me Room 交叉互联走廊，海底光缆在此登陆并通过光纤桥架交接给美西机房运营商。',
    kind: 'ixp',
    geo: { lat: 33.4, lon: -115.4 },
    accentHex: '#6366f1',
    accentNum: 0x6366f1,
    roomWidth: 11.6,
    roomDepth: 8.2,
    wallHeight: 4.4,
    interiorCamPos: [0.0, 10.4, 14.0],
    interiorCamTarget: [0.0, 1.1, 0.0],
    globePacketHeight: 1.42,
    builtinDevices: ['us-ixp'],
  },
  'us-proxy-datacenter': {
    id: 'us-proxy-datacenter',
    name: '美西代理 VPS 数据中心机房',
    shortLabel: '美西代理机房',
    spaceTypeLabel: '数据中心机房',
    regionLabel: '美国 · 西北俄勒冈',
    description: '部署 100G 架顶 Leaf 交换机 (ToR) 与美国代理出口节点 (45.77.120.88) 的冷通道机房，高速接入并解密来自东京的 Clash 隧道。',
    kind: 'datacenter',
    geo: { lat: 46.5, lon: -119.0 },
    accentHex: '#7c3aed',
    accentNum: 0x7c3aed,
    roomWidth: 14.2,
    roomDepth: 8.6,
    wallHeight: 4.4,
    interiorCamPos: [0.0, 11.4, 15.4],
    interiorCamTarget: [0.0, 1.1, 0.0],
    globePacketHeight: 1.26,
    builtinDevices: ['dc-tor-switch', 'proxy-server'],
  },
  'us-cloud-campus': {
    id: 'us-cloud-campus',
    name: '硅谷云园区与 CDN 边缘机房',
    shortLabel: '硅谷云与 CDN 园区',
    spaceTypeLabel: '云数据中心园区',
    regionLabel: '美国 · 北加州硅谷',
    description: '由云园区边界防火墙 (NGFW)、Anycast CDN 边缘加速大厅与 Google Gemini 核心推理机房组成的云园区，全程实时状态检测与 DDoS 防护。',
    kind: 'campus',
    geo: { lat: 39.2, lon: -119.5 },
    accentHex: '#059669',
    accentNum: 0x059669,
    roomWidth: 17.2,
    roomDepth: 9.0,
    wallHeight: 4.5,
    interiorCamPos: [0.0, 13.6, 18.8],
    interiorCamTarget: [0.0, 1.15, 0.0],
    globePacketHeight: 1.28,
    builtinDevices: ['cloud-firewall', 'cdn-edge', 'public-server'],
  },
};

export const GLOBE_SPACE_LIST: GlobeSpaceSpec[] = [
  GLOBE_SPACES['tokyo-apartment'],
  GLOBE_SPACES['tokyo-telecom-corridor'],
  GLOBE_SPACES['chiba-cable-station'],
  GLOBE_SPACES['la-ixp-hall'],
  GLOBE_SPACES['us-proxy-datacenter'],
  GLOBE_SPACES['us-cloud-campus'],
];

const DEVICE_TO_SPACE: Record<BuiltinDevice3DId, GlobeSpaceId> = {
  'pc-host': 'tokyo-apartment',
  'desk-switch': 'tokyo-apartment',
  'wifi-ap': 'tokyo-apartment',
  'lan-switch': 'tokyo-apartment',
  'lan-nas': 'tokyo-apartment',
  'home-firewall': 'tokyo-apartment',
  'home-router': 'tokyo-apartment',
  'fiber-ont': 'tokyo-apartment',
  'olt-switch': 'tokyo-telecom-corridor',
  'isp-gateway': 'tokyo-telecom-corridor',
  'dns-server': 'tokyo-telecom-corridor',
  'jp-ixp': 'chiba-cable-station',
  'us-ixp': 'la-ixp-hall',
  'dc-tor-switch': 'us-proxy-datacenter',
  'proxy-server': 'us-proxy-datacenter',
  'cloud-firewall': 'us-cloud-campus',
  'cdn-edge': 'us-cloud-campus',
  'public-server': 'us-cloud-campus',
};

/**
 * Clean, generous interior floor coordinates `(x, z)` for every built-in device
 * inside its assigned room/corridor so hardware enclosures never overlap and cables read cleanly.
 */
export const INTERIOR_DEVICE_POS: Record<BuiltinDevice3DId, [number, number]> = {
  // Tokyo Apartment (18.8 x 12.6): 8 devices with >= 3.31 pairwise floor clearance
  'pc-host': [-6.6, 1.4],
  'desk-switch': [-3.2, 3.6],
  'lan-nas': [-6.2, -3.4],
  'wifi-ap': [-2.2, -3.4],
  'lan-switch': [-0.6, 0.8],
  'home-firewall': [2.4, 2.2],
  'home-router': [3.2, -2.2],
  'fiber-ont': [6.6, 0.8],
  // Tokyo Telecom Corridor (15.4 x 9.0)
  'olt-switch': [-4.4, 0.2],
  'isp-gateway': [0.2, -0.4],
  'dns-server': [4.6, 0.8],
  // Chiba Cable Landing Station (11.4 x 8.2)
  'jp-ixp': [0.0, 0.0],
  // LA One Wilshire IXP Corridor (11.6 x 8.2)
  'us-ixp': [0.0, 0.0],
  // US-West Proxy Data Center (14.2 x 8.6)
  'dc-tor-switch': [-3.0, 0.2],
  'proxy-server': [2.8, -0.2],
  // Silicon Valley Cloud & CDN Campus (17.2 x 9.0)
  'cloud-firewall': [-5.2, 0.2],
  'cdn-edge': [0.0, -0.4],
  'public-server': [5.2, 0.2],
};

/** Reserved open floor slots inside Tokyo Apartment for user-created custom PCs, switches, firewalls, and routers */
const CUSTOM_INTERIOR_SLOTS: Array<[number, number]> = [
  [-3.4, -0.4],
  [6.2, -3.4],
  [6.0, 4.0],
  [0.0, 4.2],
  [0.2, -4.0],
  [-6.4, 4.4],
];

/**
 * Resolves which architectural building/room on the Earth Globe contains a given device.
 * All custom user-added devices are placed inside the Tokyo Apartment room.
 */
export function getDeviceSpaceId(deviceId: Device3DId): GlobeSpaceId {
  return DEVICE_TO_SPACE[deviceId as BuiltinDevice3DId] ?? 'tokyo-apartment';
}

/**
 * Returns all devices currently residing inside a given room/corridor.
 */
export function getDevicesInSpace(
  spaceId: GlobeSpaceId,
  allDevices: Record<string, Device3DSpec>
): Device3DSpec[] {
  return Object.values(allDevices).filter((d) => getDeviceSpaceId(d.id) === spaceId);
}

/**
 * Returns the clean interior floor `(x, z)` coordinates of a device inside its room/corridor.
 */
export function getDeviceInteriorPos(
  deviceId: Device3DId,
  allDevices?: Record<string, Device3DSpec>
): [number, number] {
  const builtin = INTERIOR_DEVICE_POS[deviceId as BuiltinDevice3DId];
  if (builtin) return builtin;

  const customIds = allDevices
    ? Object.keys(allDevices).filter((id) => !(id in INTERIOR_DEVICE_POS)).sort()
    : [deviceId];
  const idx = Math.max(0, customIds.indexOf(deviceId));
  return CUSTOM_INTERIOR_SLOTS[idx % CUSTOM_INTERIOR_SLOTS.length];
}

/**
 * Returns the 3D world position of a building/room on the Macro Earth Globe surface,
 * with optional radial altitude lift `liftOutward` (e.g. for cable attach points or hovering packet).
 */
export function getSpaceGlobeWorldPos(
  spaceId: GlobeSpaceId,
  liftOutward = 0.24
): Vec3Tuple {
  const space = GLOBE_SPACES[spaceId];
  return deviceLocalToGlobeWorld(space.geo.lat, space.geo.lon, 0, liftOutward, 0, 1.0, GLOBE_RADIUS);
}

/**
 * Computes an ideal macro camera framing focusing on a specific building on the Earth Globe.
 */
export function getSpaceGlobeFocusCamera(spaceId: GlobeSpaceId): {
  pos: Vec3Tuple;
  target: Vec3Tuple;
} {
  const space = GLOBE_SPACES[spaceId];
  return {
    target: deviceLocalToGlobeWorld(space.geo.lat, space.geo.lon, 0, 1.0, 0, 1.0, GLOBE_RADIUS),
    pos: deviceLocalToGlobeWorld(space.geo.lat, space.geo.lon, 2.2, 8.8, 12.5, 1.0, GLOBE_RADIUS),
  };
}

/**
 * Computes the wall portal anchor position inside a room where an external cable leaves/enters
 * toward another building on the Earth Globe.
 */
export function getRoomWallPortalPos(
  spaceId: GlobeSpaceId,
  neighborSpaceId: GlobeSpaceId,
  slotIndex = 0
): { pos: Vec3Tuple; wallSide: 'left' | 'right' | 'back' } {
  const space = GLOBE_SPACES[spaceId];
  const halfW = space.roomWidth / 2 - 0.35;
  const halfD = space.roomDepth / 2 - 0.35;

  const order: GlobeSpaceId[] = [
    'tokyo-apartment',
    'tokyo-telecom-corridor',
    'chiba-cable-station',
    'la-ixp-hall',
    'us-proxy-datacenter',
    'us-cloud-campus',
  ];
  const myIdx = order.indexOf(spaceId);
  const otherIdx = order.indexOf(neighborSpaceId);
  const zOffset = (slotIndex % 3 - (slotIndex > 0 ? 0.5 : 0)) * 2.1;

  if (otherIdx < myIdx) {
    return {
      wallSide: 'left',
      pos: [-halfW, 1.15, Math.max(-halfD + 1.4, Math.min(halfD - 1.4, -1.8 + zOffset))],
    };
  }
  if (otherIdx > myIdx) {
    return {
      wallSide: 'right',
      pos: [halfW, 1.15, Math.max(-halfD + 1.4, Math.min(halfD - 1.4, -2.0 + zOffset))],
    };
  }
  return {
    wallSide: 'back',
    pos: [0, 1.15, -halfD],
  };
}

export interface InterSpaceLink {
  id: string;
  fromSpace: GlobeSpaceId;
  toSpace: GlobeSpaceId;
  medium: CableMedium;
  cableCount: number;
  activeTone?: LifecycleStage3D['tone'];
}

const MEDIUM_PRIORITY: Record<CableMedium, number> = {
  submarine: 4,
  fiber: 3,
  ethernet: 2,
  wifi: 1,
};

/**
 * Aggregates physical device-level cables into inter-building links displayed on the Macro Earth Globe.
 * If all physical cables connecting two buildings are unplugged by the user, the globe link vanishes!
 */
export function getInterSpaceLinks(
  cables: CableSpec[],
  activeLinks: Array<{ from: Device3DId; to: Device3DId; tone: LifecycleStage3D['tone'] }>
): InterSpaceLink[] {
  const activeToneBySpacePair = new Map<string, LifecycleStage3D['tone']>();
  for (const al of activeLinks) {
    const sA = getDeviceSpaceId(al.from);
    const sB = getDeviceSpaceId(al.to);
    if (sA === sB) continue;
    const key = sA < sB ? `${sA}|${sB}` : `${sB}|${sA}`;
    activeToneBySpacePair.set(key, al.tone);
  }

  const byPair = new Map<string, InterSpaceLink>();
  for (const c of cables) {
    const sA = getDeviceSpaceId(c.from);
    const sB = getDeviceSpaceId(c.to);
    if (sA === sB) continue;
    const [first, second] = sA < sB ? [sA, sB] : [sB, sA];
    const key = `${first}|${second}`;
    const existing = byPair.get(key);
    if (!existing) {
      byPair.set(key, {
        id: `space-link-${first}-${second}`,
        fromSpace: first,
        toSpace: second,
        medium: c.medium,
        cableCount: 1,
        activeTone: activeToneBySpacePair.get(key),
      });
    } else {
      existing.cableCount += 1;
      if (MEDIUM_PRIORITY[c.medium] > MEDIUM_PRIORITY[existing.medium]) {
        existing.medium = c.medium;
      }
    }
  }
  return Array.from(byPair.values());
}

/**
 * Returns the exact 3D position of the packet INSIDE an architectural room/corridor.
 */
export function getInteriorStageWorldPos(
  stage: Pick<LifecycleStage3D, 'deviceId' | 'activeLayer' | 'activeSoftware' | 'hostRelaySide'>,
  deviceExpandAmount: number,
  allDevices: Record<string, Device3DSpec>
): Vec3Tuple {
  const dev = allDevices[stage.deviceId];
  if (!dev) return [0, 1.2, 0];
  const [ix, iz] = getDeviceInteriorPos(stage.deviceId, allDevices);

  const localY =
    deviceExpandAmount < 0.15
      ? dev.closedHeight + 0.72
      : getDeviceLayerLocalY(stage.deviceId, stage.activeLayer, deviceExpandAmount, allDevices);

  let lx = ix;
  let ly = localY;
  let lz = iz;

  if (dev.category === 'host' && deviceExpandAmount > 0.15) {
    if (stage.hostRelaySide === 'inbound_down') {
      if (stage.activeLayer === 'L4') {
        lx -= 0.56 * deviceExpandAmount;
        lz -= 0.16 * deviceExpandAmount;
        return [lx, ly, lz];
      }
    } else if (stage.hostRelaySide === 'inbound_up') {
      if (stage.activeLayer === 'L4') {
        lx += 0.14 * deviceExpandAmount;
        lz += 0.24 * deviceExpandAmount;
        return [lx, ly, lz];
      }
      if (stage.activeLayer === 'L7') {
        lx += 0.52 * deviceExpandAmount;
        ly += 0.24 * deviceExpandAmount;
        lz += 0.06 * deviceExpandAmount;
        return [lx, ly, lz];
      }
    } else if (stage.hostRelaySide === 'outbound_down') {
      if (stage.activeLayer === 'L4') {
        lx += 0.92 * deviceExpandAmount;
        lz += 0.25 * deviceExpandAmount;
        return [lx, ly, lz];
      }
      if (stage.activeLayer === 'L3') {
        lx += 0.74 * deviceExpandAmount;
        lz += 0.38 * deviceExpandAmount;
        return [lx, ly, lz];
      }
      if (stage.activeLayer === 'L2') {
        lx += 0.36 * deviceExpandAmount;
        lz += 0.2 * deviceExpandAmount;
        return [lx, ly, lz];
      }
    }

    if (stage.activeSoftware) {
      const mod = PC_SOFTWARE_MODULES[stage.activeSoftware];
      if (mod && mod.layer === stage.activeLayer) {
        lx += mod.localX * deviceExpandAmount;
        ly += 0.24 * deviceExpandAmount;
        lz += mod.localZ * deviceExpandAmount;
      }
    }
  }
  return [lx, ly, lz];
}

/**
 * Computes an ideal camera position + look-at target when zooming into a specific device
 * INSIDE its architectural room/corridor.
 */
export function getInteriorDeviceFocusCamera(
  spec: Device3DSpec,
  allDevices: Record<string, Device3DSpec>
): { pos: Vec3Tuple; target: Vec3Tuple } {
  const [ix, iz] = getDeviceInteriorPos(spec.id, allDevices);
  const isTall = spec.supportedLayers.length >= 4;
  return {
    target: [ix, isTall ? 2.85 : 1.05, iz],
    pos: [ix + (isTall ? 2.0 : 1.2), isTall ? 7.2 : 4.8, iz + (isTall ? 12.2 : 7.6)],
  };
}

/**
 * Convenience helper exposing surface frame for globe building orientation.
 */
export function getSpaceSurfaceFrame(spaceId: GlobeSpaceId) {
  const space = GLOBE_SPACES[spaceId];
  return getGlobeSurfaceFrame(space.geo.lat, space.geo.lon, GLOBE_RADIUS - 0.05);
}
