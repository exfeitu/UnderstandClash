import type {
  EncodedPacketFrame,
  MutatedPacketVerdict,
  TcpFlagSet,
} from '../packetEngine';
import type { CustomTopologyState, PcClashRuleItem } from '../networkSandbox';

export type Scenario3DId =
  | 'jp_us_gemini_tun'
  | 'multi_overlay_all_on'
  | 'tailscale_mesh_p2p'
  | 'ngrok_reverse_tunnel'
  | 'ipv6_direct_global'
  | 'nat_cgnat_pat'
  | 'nat_traversal_frp'
  | 'dual_nas_lan'
  | 'dual_baidu_wifi'
  | 'dns_query_flow'
  | 'clash_bili_direct';

export type MultiOverlayTarget = 'lan-nas' | 'tailscale' | 'public-gemini' | 'ngrok';

export type Layer3DId = 'L7' | 'L4' | 'L3' | 'L2' | 'L1';

export type PcSoftwareId =
  | 'antigravity'
  | 'chrome'
  | 'clash'
  | 'ngrok'
  | 'clash-tun'
  | 'tailscale-nic'
  | 'os-kernel';

export interface PcSoftwareModuleSpec {
  id: PcSoftwareId;
  label: string;
  subtitle: string;
  layer: 'L7' | 'L3';
  localX: number;
  localZ: number;
  accentHex: string;
  accentNum: number;
}

export type BuiltinDevice3DId =
  | 'pc-host'
  | 'desk-switch'
  | 'wifi-ap'
  | 'lan-switch'
  | 'lan-nas'
  | 'home-firewall'
  | 'home-router'
  | 'fiber-ont'
  | 'olt-switch'
  | 'isp-gateway'
  | 'dns-server'
  | 'jp-ixp'
  | 'us-ixp'
  | 'dc-tor-switch'
  | 'proxy-server'
  | 'cloud-firewall'
  | 'cdn-edge'
  | 'public-server';

export type Device3DId = BuiltinDevice3DId | (string & {});

export interface DeviceLayerSpec {
  layer: Layer3DId;
  code: string;
  title: string;
  subtitle: string;
  roleInDevice: string;
  packetAction: string;
  accentHex: string;
  accentNum: number;
}

export interface Device3DSpec {
  id: Device3DId;
  name: string;
  shortLabel: string;
  category: 'host' | 'switch' | 'firewall' | 'router' | 'gateway' | 'server' | 'nas';
  ipLabel: string;
  maxLayer: Layer3DId;
  layerCapabilityBadge: string;
  /** Exact TCP/IP layers physically implemented by this device, ordered bottom-to-top */
  supportedLayers: DeviceLayerSpec[];
  /** Explicit explanation of why higher layers are NOT unpacked on this device */
  unpackedBoundaryNote: string;
  /** World X/Z legacy footprint coordinates */
  x: number;
  z: number;
  /** Optional explicit geographic latitude/longitude on the 3D Earth globe */
  lat?: number;
  lon?: number;
  /** Dimensions of the device enclosure */
  width: number;
  depth: number;
  closedHeight: number;
  accentHex: string;
  accentNum: number;
  /** Camera position + target when the user clicks INTO this device */
  focusCamPos: [number, number, number];
  focusCamTarget: [number, number, number];
}

export interface PacketShellVisibility {
  l7: boolean;
  l4: boolean;
  l3: boolean;
  l2: boolean;
}

export interface LifecycleStage3D {
  id: string;
  index: number;
  deviceId: Device3DId;
  /** Which layer inside `deviceId` is currently processing the packet */
  activeLayer: Layer3DId;
  /** Which concrete software/kernel module inside `pc-host` currently holds the packet */
  activeSoftware?: PcSoftwareId;
  /** Optional host-internal dual-connection leg marker (1 = App->Proxy local leg, 2 = Proxy->Remote outbound leg) */
  connectionLeg?: 1 | 2;
  /** Spatial column hint inside an expanded host PC so down/up/down relay paths never overlap in 3D */
  hostRelaySide?: 'inbound_down' | 'inbound_up' | 'outbound_down';
  phaseLabel: string;
  title: string;
  detail: string;
  /** Real-time 3-part spatial/operational telemetry shown simultaneously in 3D & layer hierarchy */
  whereNow: string;
  operator: string;
  nextDestination: string;
  encapsulationAction: string;
  shells: PacketShellVisibility;
  frame: EncodedPacketFrame;
  tone: 'emerald' | 'violet' | 'sky' | 'teal' | 'amber' | 'rose';
  dropped?: boolean;
  dropReason?: string;
}

export interface ByteProvenanceItem {
  id: string;
  layer: 'L2' | 'L3' | 'L4' | 'L7';
  name: string;
  valueDisplay: string;
  byteStart: number;
  byteLength: number;
  hexSnippet: string;
  /** Exact software / OS module / hardware device that created or last rewrote these bytes */
  stampedBy: string;
  stampBadge: string;
  stampTone: 'emerald' | 'violet' | 'sky' | 'teal' | 'amber' | 'rose';
  /** Clear explanation of what these bytes do in the network */
  purpose: string;
  /** True when this exact hop/stage just added or rewrote this byte range */
  changedAtThisHop: boolean;
}

export interface PacketIntervention {
  sourceApp: 'antigravity' | 'chrome';
  srcIp: string;
  dstIp: string;
  ttl: number;
  protocol: 'TCP' | 'UDP';
  srcPort: number;
  dstPort: number;
  tcpFlags: TcpFlagSet;
  domain: string;
  hasEthernetOverride: 'auto' | 'force_eth' | 'force_raw_tun';
  corruptChecksum: boolean;
  socketBoundToPhysNic: boolean;
}

export interface Scenario3DMeta {
  id: Scenario3DId;
  name: string;
  shortName: string;
  subtitle: string;
  mode: 'clash' | 'dual-nic';
  defaultIntervention: PacketIntervention;
}

export interface LifecycleSandboxContext {
  topology?: CustomTopologyState;
  clashRules?: PcClashRuleItem[];
  sourceDeviceId?: Device3DId;
  cdnCacheHit?: boolean;
  tunEnabled?: boolean;
  fakeIpEnabled?: boolean;
  /** When true, Tailscale encounters Symmetric NAT and falls back to DERP HTTPS/443 relay instead of STUN P2P */
  tailscaleDerpFallback?: boolean;
  /** When true (recommended), Clash bypasses Tailscale 100.64.0.0/10 & ngrok control traffic; when false, demonstrates TUN double-encapsulation conflict */
  clashBypassOverlays?: boolean;
  /** Destination target selector for the All-On Multi-Overlay Conflict Lab */
  multiOverlayTarget?: MultiOverlayTarget;
}

export interface Lifecycle3DPlan {
  scenario: Scenario3DMeta;
  stages: LifecycleStage3D[];
  verdict: MutatedPacketVerdict;
  activeLinks: Array<{ from: Device3DId; to: Device3DId; tone: LifecycleStage3D['tone'] }>;
  intervened: boolean;
}
