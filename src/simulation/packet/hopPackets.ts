import type {
  ClashConfig,
  ClashHop,
  ClashScenarioId,
  DualNicConfig,
  DualNicHop,
  DualNicScenarioId,
} from '../types';
import { type TcpFlagSet, type EncodedPacketFrame } from './types';
import { encodePacketFrame } from './frame';

const MAC = {
  WIFI_LAPTOP: 'a4:83:e7:11:22:33',
  WIFI_ROUTER: 'c0:56:27:aa:bb:01',
  ETH_LAPTOP: '00:e0:4c:50:10:00',
  NAS_HOST: '52:54:00:50:00:10',
  LAN_ROUTER: '00:11:22:50:00:01',
  SUBNET_SRV: '52:54:00:0a:00:05',
  LAN_PHONE: 'b8:27:eb:50:00:25',
};

/**
 * Generates the exact wire-level packet frame for any Dual-NIC simulation hop.
 */
export function buildDualNicHopPacket(
  scenarioId: DualNicScenarioId,
  hop: DualNicHop,
  config: DualNicConfig
): EncodedPacketFrame {
  const baseFlags: TcpFlagSet = { syn: false, ack: true, psh: true, fin: false, rst: false };
  const synFlags: TcpFlagSet = { syn: true, ack: false, psh: false, fin: false, rst: false };

  if (scenarioId === 'baidu') {
    const leaked = hop.nodeId === 'nic-eth' || hop.nodeId === 'switch' || hop.nodeId === 'router';
    const hasL2 = hop.nodeId !== 'app' && hop.nodeId !== 'route-engine';
    return encodePacketFrame({
      hasEthernet: hasL2,
      srcMac: leaked ? MAC.ETH_LAPTOP : MAC.WIFI_LAPTOP,
      dstMac: leaked ? MAC.LAN_ROUTER : MAC.WIFI_ROUTER,
      srcIp: leaked ? '192.168.50.100' : config.wifiEnabled ? '192.168.1.105' : '0.0.0.0',
      dstIp: '110.242.68.66',
      ttl: hop.nodeId === 'internet' || hop.nodeId === 'router' ? 63 : 64,
      protocol: 'TCP',
      srcPort: 52341,
      dstPort: 443,
      seqNum: 100420,
      ackNum: hop.stepIndex === 0 ? 0 : 88210,
      tcpFlags: hop.stepIndex === 0 ? synFlags : baseFlags,
      l7Type: 'TLS_CLIENT_HELLO',
      domain: 'baidu.com',
      kernelNote: hop.lpmDetail,
    });
  }

  if (scenarioId === 'nas') {
    const hasL2 = hop.nodeId !== 'app' && hop.nodeId !== 'route-engine';
    return encodePacketFrame({
      hasEthernet: hasL2,
      srcMac: MAC.ETH_LAPTOP,
      dstMac: MAC.NAS_HOST,
      srcIp: '192.168.50.100',
      dstIp: '192.168.50.10',
      ttl: 64, // Same L2 broadcast domain (On-link): TTL does NOT decrement!
      protocol: 'TCP',
      srcPort: 54102,
      dstPort: 445,
      seqNum: 204800,
      ackNum: 1024,
      tcpFlags: baseFlags,
      l7Type: 'TLS_CLIENT_HELLO',
      domain: 'nas.home.lan',
      kernelNote: 'On-link 二层直连：不经过路由器，TTL 保持 64 不减 1，目的 MAC 直接为 NAS 网卡。',
    });
  }

  if (scenarioId === 'subnet') {
    const wentWifi = hop.nodeId === 'nic-wifi' || hop.nodeId === 'internet';
    const passedRouter = hop.nodeId === 'router' || hop.nodeId === 'subnet';
    const hasL2 = hop.nodeId !== 'app' && hop.nodeId !== 'route-engine';
    return encodePacketFrame({
      hasEthernet: hasL2,
      srcMac: wentWifi ? MAC.WIFI_LAPTOP : passedRouter ? MAC.LAN_ROUTER : MAC.ETH_LAPTOP,
      dstMac: wentWifi ? MAC.WIFI_ROUTER : passedRouter ? MAC.SUBNET_SRV : MAC.LAN_ROUTER,
      srcIp: wentWifi ? '192.168.1.105' : '192.168.50.100',
      dstIp: '10.0.0.5',
      ttl: passedRouter || hop.nodeId === 'internet' ? 63 : 64,
      protocol: 'TCP',
      srcPort: 55218,
      dstPort: 22,
      seqNum: 330100,
      ackNum: 0,
      tcpFlags: synFlags,
      l7Type: 'TLS_CLIENT_HELLO',
      domain: 'lab-srv.10net.internal',
    });
  }

  // Scenario 4: nas_to_internet (Reverse flow + NAT/ICS rewrite!)
  const afterNat = hop.nodeId === 'nic-wifi' || hop.nodeId === 'internet';
  const hasL2 = hop.nodeId !== 'route-engine';
  return encodePacketFrame({
    hasEthernet: hasL2,
    srcMac: afterNat ? MAC.WIFI_LAPTOP : MAC.NAS_HOST,
    dstMac: afterNat ? MAC.WIFI_ROUTER : MAC.ETH_LAPTOP,
    srcIp: afterNat ? '192.168.1.105' : '192.168.50.10',
    dstIp: '110.242.68.66',
    ttl: afterNat ? 63 : 64,
    protocol: 'TCP',
    srcPort: afterNat ? 41205 : 54321,
    dstPort: 443,
    seqNum: 774100,
    ackNum: 0,
    tcpFlags: synFlags,
    l7Type: 'TLS_CLIENT_HELLO',
    domain: 'baidu.com',
    kernelNote: afterNat
      ? 'ICS/NAT 已将源 IP 从 192.168.50.10 伪装为 Wi-Fi 出口 192.168.1.105，TTL 减 1 并重算 IPv4 校验和！'
      : undefined,
  });
}

/**
 * Generates the exact wire-level packet frame for any Clash (Mihomo) simulation hop.
 */
export function buildClashHopPacket(
  scenarioId: ClashScenarioId,
  hop: ClashHop,
  config: ClashConfig
): EncodedPacketFrame {
  const isTun = config.inboundMode === 'tun';
  const isFakeIp = config.dnsMode === 'fake_ip';
  const pshAck: TcpFlagSet = { syn: false, ack: true, psh: true, fin: false, rst: false };
  const rstAck: TcpFlagSet = { syn: false, ack: true, psh: false, fin: false, rst: true };

  // DNS Leak or Upstream DNS hop (UDP/53)
  if (hop.nodeId === 'upstream-dns') {
    const domain = scenarioId === 'chrome_bilibili' ? 'bilibili.com' : 'google.com';
    const isLeak = Boolean(hop.isDnsLeakEdge);
    return encodePacketFrame({
      hasEthernet: true,
      srcMac: MAC.WIFI_LAPTOP,
      dstMac: MAC.WIFI_ROUTER,
      srcIp: '192.168.1.105',
      dstIp: '223.5.5.5',
      ttl: 64,
      protocol: 'UDP',
      srcPort: 53812,
      dstPort: 53,
      seqNum: 0,
      ackNum: 0,
      tcpFlags: { syn: false, ack: false, psh: false, fin: false, rst: false },
      l7Type: isLeak ? 'DNS_QUERY' : 'DNS_REALIP_REPLY',
      domain,
      dnsAnswerIp: scenarioId === 'chrome_bilibili' ? '119.3.70.188' : '142.250.190.46',
      dnsTtl: 120,
    });
  }

  // Clash Local DNS (Fake-IP 0ms reply)
  if (hop.nodeId === 'clash-dns') {
    const domain = scenarioId === 'chrome_bilibili' ? 'bilibili.com' : 'google.com';
    const fakeIp = scenarioId === 'chrome_bilibili' ? '198.18.0.12' : '198.18.0.11';
    const realIp = scenarioId === 'chrome_bilibili' ? '119.3.70.188' : '142.250.190.46';
    return encodePacketFrame({
      hasEthernet: false,
      srcMac: MAC.WIFI_LAPTOP,
      dstMac: MAC.WIFI_ROUTER,
      srcIp: '198.18.0.2',
      dstIp: '198.18.0.1',
      ttl: 64,
      protocol: 'UDP',
      srcPort: 53,
      dstPort: 56102,
      seqNum: 0,
      ackNum: 0,
      tcpFlags: { syn: false, ack: false, psh: false, fin: false, rst: false },
      l7Type: isFakeIp ? 'DNS_FAKEIP_REPLY' : 'DNS_REALIP_REPLY',
      domain,
      dnsAnswerIp: isFakeIp ? fakeIp : realIp,
      dnsTtl: isFakeIp ? 1 : 120,
    });
  }

  // LAN device Allow LAN scenario
  if (scenarioId === 'lan_device') {
    if (hop.nodeId === 'clash-inbound' && !config.allowLan) {
      return encodePacketFrame({
        hasEthernet: true,
        srcMac: MAC.ETH_LAPTOP,
        dstMac: MAC.LAN_PHONE,
        srcIp: '192.168.50.100',
        dstIp: '192.168.50.25',
        ttl: 64,
        protocol: 'TCP',
        srcPort: 7890,
        dstPort: 51904,
        seqNum: 0,
        ackNum: 9001,
        tcpFlags: rstAck,
        l7Type: 'TCP_CONTROL_ONLY',
        domain: 'github.com',
      });
    }
    if (hop.nodeId === 'phys-nic' && hop.isAntiLoopEdge) {
      return encodePacketFrame({
        hasEthernet: true,
        srcMac: MAC.WIFI_LAPTOP,
        dstMac: MAC.WIFI_ROUTER,
        srcIp: '192.168.1.105',
        dstIp: '203.0.113.88',
        ttl: 64,
        protocol: 'TCP',
        srcPort: 48220,
        dstPort: 443,
        seqNum: 550200,
        ackNum: 1200,
        tcpFlags: pshAck,
        l7Type: 'PROXY_ENCRYPTED',
        domain: 'github.com',
        socketBoundToPhysNic: true,
      });
    }
    if (hop.nodeId === 'proxy-server') {
      return encodePacketFrame({
        hasEthernet: true,
        srcMac: MAC.WIFI_ROUTER,
        dstMac: '00:90:fb:cc:dd:ee',
        srcIp: '192.168.1.105',
        dstIp: '203.0.113.88',
        ttl: 63,
        protocol: 'TCP',
        srcPort: 48220,
        dstPort: 443,
        seqNum: 550200,
        ackNum: 1200,
        tcpFlags: pshAck,
        l7Type: 'PROXY_ENCRYPTED',
        domain: 'github.com',
        socketBoundToPhysNic: true,
      });
    }
    return encodePacketFrame({
      hasEthernet: true,
      srcMac: MAC.LAN_PHONE,
      dstMac: MAC.ETH_LAPTOP,
      srcIp: '192.168.50.25',
      dstIp: '192.168.50.100',
      ttl: 64,
      protocol: 'TCP',
      srcPort: 51904,
      dstPort: 7890,
      seqNum: 9000,
      ackNum: 1,
      tcpFlags: pshAck,
      l7Type: 'HTTP_CONNECT',
      domain: 'github.com',
    });
  }

  // Game.exe -> 8.8.8.8
  if (scenarioId === 'game_8888') {
    if (hop.isAntiLoopEdge || hop.nodeId === 'proxy-server') {
      return encodePacketFrame({
        hasEthernet: true,
        srcMac: MAC.WIFI_LAPTOP,
        dstMac: MAC.WIFI_ROUTER,
        srcIp: '192.168.1.105',
        dstIp: '203.0.113.88',
        ttl: hop.nodeId === 'proxy-server' ? 63 : 64,
        protocol: 'TCP',
        srcPort: 49112,
        dstPort: 443,
        seqNum: 612000,
        ackNum: 4200,
        tcpFlags: pshAck,
        l7Type: 'PROXY_ENCRYPTED',
        domain: '8.8.8.8',
        socketBoundToPhysNic: true,
      });
    }
    const viaTun = isTun && (hop.nodeId === 'os-stack' || hop.nodeId === 'tun-nic' || hop.nodeId === 'clash-inbound' || hop.nodeId === 'clash-rules');
    return encodePacketFrame({
      hasEthernet: !viaTun && hop.nodeId !== 'game',
      srcMac: MAC.WIFI_LAPTOP,
      dstMac: MAC.WIFI_ROUTER,
      srcIp: viaTun ? '198.18.0.1' : '192.168.1.105',
      dstIp: '8.8.8.8',
      ttl: hop.nodeId === 'direct-target' ? 63 : 64,
      protocol: 'UDP',
      srcPort: 60120,
      dstPort: 443,
      seqNum: 0,
      ackNum: 0,
      tcpFlags: { syn: false, ack: false, psh: false, fin: false, rst: false },
      l7Type: 'RAW_GAME_DATA',
      domain: '8.8.8.8',
    });
  }

  // Chrome -> google.com / bilibili.com
  const isBili = scenarioId === 'chrome_bilibili';
  const domain = isBili ? 'bilibili.com' : 'google.com';
  const fakeIp = isBili ? '198.18.0.12' : '198.18.0.11';
  const realIp = isBili ? '119.3.70.188' : '142.250.190.46';

  // Anti-loop outbound or remote target
  if (hop.nodeId === 'phys-nic' || hop.nodeId === 'proxy-server' || hop.nodeId === 'direct-target') {
    const isDirect = isBili;
    return encodePacketFrame({
      hasEthernet: true,
      srcMac: MAC.WIFI_LAPTOP,
      dstMac: MAC.WIFI_ROUTER,
      srcIp: '192.168.1.105',
      dstIp: isDirect ? realIp : '203.0.113.88',
      ttl: hop.nodeId === 'proxy-server' || hop.nodeId === 'direct-target' ? 63 : 64,
      protocol: 'TCP',
      srcPort: 47890,
      dstPort: 443,
      seqNum: 801000,
      ackNum: 1200,
      tcpFlags: pshAck,
      l7Type: isDirect ? 'TLS_CLIENT_HELLO' : 'PROXY_ENCRYPTED',
      domain,
      socketBoundToPhysNic: true,
    });
  }

  // System Proxy HTTP CONNECT -> 127.0.0.1:7890 (including Chrome origin hop!)
  if (!isTun && (hop.nodeId === 'chrome' || hop.nodeId === 'clash-inbound' || hop.nodeId === 'clash-rules')) {
    return encodePacketFrame({
      hasEthernet: false,
      srcMac: MAC.WIFI_LAPTOP,
      dstMac: MAC.WIFI_LAPTOP,
      srcIp: '127.0.0.1',
      dstIp: '127.0.0.1',
      ttl: 64,
      protocol: 'TCP',
      srcPort: 53018,
      dstPort: 7890,
      seqNum: 42000,
      ackNum: 1,
      tcpFlags: pshAck,
      l7Type: 'HTTP_CONNECT',
      domain,
    });
  }

  // TUN Mode Raw L3 IPv4 packet (No Ethernet header!)
  return encodePacketFrame({
    hasEthernet: false,
    srcMac: MAC.WIFI_LAPTOP,
    dstMac: MAC.WIFI_ROUTER,
    srcIp: isTun ? '198.18.0.1' : '192.168.1.105',
    dstIp: isFakeIp ? fakeIp : realIp,
    ttl: 64,
    protocol: 'TCP',
    srcPort: 53018,
    dstPort: 443,
    seqNum: 42000,
    ackNum: 1,
    tcpFlags: pshAck,
    l7Type: 'TLS_CLIENT_HELLO',
    domain,
  });
}
