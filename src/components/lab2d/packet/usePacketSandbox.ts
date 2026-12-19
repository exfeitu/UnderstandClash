import { useEffect, useMemo, useState } from 'react';
import {
  evaluateMutatedPacket,
  type EncodedPacketFrame,
  type PacketDraft,
  type TcpFlagSet,
} from '../../../simulation/packetEngine';
import type { ClashConfig, DualNicConfig, LabMode } from '../../../simulation/types';

const DEFAULT_DUAL_DRAFT: PacketDraft = {
  hasEthernet: true,
  srcMac: 'a4:83:e7:11:22:33',
  dstMac: 'c0:56:27:aa:bb:01',
  srcIp: '192.168.1.105',
  dstIp: '110.242.68.66',
  ttl: 64,
  protocol: 'TCP',
  srcPort: 52341,
  dstPort: 443,
  seqNum: 100420,
  ackNum: 88210,
  tcpFlags: { syn: false, ack: true, psh: true, fin: false, rst: false },
  l7Type: 'TLS_CLIENT_HELLO',
  domain: 'baidu.com',
  corruptChecksum: false,
  socketBoundToPhysNic: false,
};

const DEFAULT_CLASH_DRAFT: PacketDraft = {
  hasEthernet: false,
  srcMac: 'a4:83:e7:11:22:33',
  dstMac: 'c0:56:27:aa:bb:01',
  srcIp: '198.18.0.1',
  dstIp: '198.18.0.11',
  ttl: 64,
  protocol: 'TCP',
  srcPort: 53018,
  dstPort: 443,
  seqNum: 42000,
  ackNum: 1,
  tcpFlags: { syn: false, ack: true, psh: true, fin: false, rst: false },
  l7Type: 'TLS_CLIENT_HELLO',
  domain: 'google.com',
  corruptChecksum: false,
  socketBoundToPhysNic: false,
};

// Keep the draft mounted across tab switches. Advancing a hop must not overwrite edits.
export function usePacketSandbox(
  mode: LabMode,
  currentFrame: EncodedPacketFrame | null,
  dualConfig: DualNicConfig,
  clashConfig: ClashConfig
) {
  const [sandboxDraft, setSandboxDraft] = useState<PacketDraft>(() =>
    currentFrame?.draft
      ? { ...currentFrame.draft, tcpFlags: { ...currentFrame.draft.tcpFlags } }
      : mode === 'clash'
        ? { ...DEFAULT_CLASH_DRAFT, tcpFlags: { ...DEFAULT_CLASH_DRAFT.tcpFlags } }
        : { ...DEFAULT_DUAL_DRAFT, tcpFlags: { ...DEFAULT_DUAL_DRAFT.tcpFlags } }
  );
  const [sandboxFieldId, setSandboxFieldId] = useState<string | null>('l3.dstIp');
  const [sandboxHoverFieldId, setSandboxHoverFieldId] = useState<string | null>(null);
  const [sandboxByteIndex, setSandboxByteIndex] = useState<number | null>(null);
  const [highlightedControl, setHighlightedControl] = useState<string | null>(null);

  useEffect(() => {
    if (currentFrame?.draft) {
      setSandboxDraft({ ...currentFrame.draft, tcpFlags: { ...currentFrame.draft.tcpFlags } });
    } else {
      const base = mode === 'clash' ? DEFAULT_CLASH_DRAFT : DEFAULT_DUAL_DRAFT;
      setSandboxDraft({ ...base, tcpFlags: { ...base.tcpFlags } });
    }
  }, [mode]);

  const sandboxVerdict = useMemo(
    () => evaluateMutatedPacket(mode, sandboxDraft, dualConfig, clashConfig),
    [mode, sandboxDraft, dualConfig, clashConfig]
  );

  const importCurrentHopToSandbox = (focusKey?: string) => {
    const source = currentFrame?.draft ?? (mode === 'clash' ? DEFAULT_CLASH_DRAFT : DEFAULT_DUAL_DRAFT);
    setSandboxDraft({ ...source, tcpFlags: { ...source.tcpFlags } });
    if (focusKey) {
      setHighlightedControl(focusKey);
      window.setTimeout(() => setHighlightedControl(null), 1800);
    }
  };

  const updateDraft = (patch: Partial<PacketDraft>) => {
    setSandboxDraft((prev) => ({ ...prev, ...patch }));
  };

  const toggleTcpFlag = (flag: keyof TcpFlagSet) => {
    setSandboxDraft((prev) => ({
      ...prev,
      tcpFlags: { ...prev.tcpFlags, [flag]: !prev.tcpFlags[flag] },
    }));
    setSandboxFieldId('l4.flags');
  };

  const applySandboxPreset = (presetId: string) => {
    const base =
      currentFrame?.draft ?? (mode === 'clash' ? DEFAULT_CLASH_DRAFT : DEFAULT_DUAL_DRAFT);
    if (presetId === 'from-hop') {
      setSandboxDraft({ ...base, tcpFlags: { ...base.tcpFlags } });
      setSandboxFieldId('l3.dstIp');
      return;
    }
    if (presetId === 'ttl-zero') {
      setSandboxDraft({
        ...base,
        ttl: 0,
        corruptChecksum: false,
        tcpFlags: { ...base.tcpFlags },
      });
      setSandboxFieldId('l3.ttl');
      return;
    }
    if (presetId === 'bad-checksum') {
      setSandboxDraft({
        ...base,
        ttl: 64,
        corruptChecksum: true,
        tcpFlags: { ...base.tcpFlags },
      });
      setSandboxFieldId('l3.checksum');
      return;
    }
    if (presetId === 'tcp-rst') {
      setSandboxDraft({
        ...base,
        protocol: 'TCP',
        ttl: 64,
        corruptChecksum: false,
        l7Type: 'TCP_CONTROL_ONLY',
        tcpFlags: { syn: false, ack: true, psh: false, fin: false, rst: true },
      });
      setSandboxFieldId('l4.flags');
      return;
    }
    if (presetId === 'fakeip') {
      setSandboxDraft({
        ...DEFAULT_CLASH_DRAFT,
        hasEthernet: false,
        srcIp: '198.18.0.1',
        dstIp: '198.18.0.11',
        ttl: 64,
        protocol: 'TCP',
        dstPort: 443,
        l7Type: 'TLS_CLIENT_HELLO',
        domain: 'google.com',
        corruptChecksum: false,
        socketBoundToPhysNic: false,
        tcpFlags: { syn: false, ack: true, psh: true, fin: false, rst: false },
      });
      setSandboxFieldId('l3.dstIp');
      return;
    }
    if (presetId === 'anti-loop') {
      setSandboxDraft({
        ...DEFAULT_CLASH_DRAFT,
        hasEthernet: true,
        srcIp: '192.168.1.105',
        dstIp: '203.0.113.88',
        ttl: 64,
        protocol: 'TCP',
        dstPort: 443,
        l7Type: 'PROXY_ENCRYPTED',
        domain: 'google.com',
        corruptChecksum: false,
        socketBoundToPhysNic: true,
        tcpFlags: { syn: false, ack: true, psh: true, fin: false, rst: false },
      });
      setSandboxFieldId('l3.dstIp');
      return;
    }
    if (presetId === 'subnet-10') {
      setSandboxDraft({
        ...DEFAULT_DUAL_DRAFT,
        hasEthernet: true,
        srcIp: '192.168.50.100',
        dstIp: '10.0.0.5',
        ttl: 64,
        protocol: 'TCP',
        dstPort: 22,
        domain: 'lab-srv.10net.internal',
        corruptChecksum: false,
        tcpFlags: { syn: true, ack: false, psh: false, fin: false, rst: false },
      });
      setSandboxFieldId('l3.dstIp');
    }
  };

  return {
    mode,
    currentFrame,
    sandboxDraft,
    sandboxFieldId,
    setSandboxFieldId,
    sandboxHoverFieldId,
    setSandboxHoverFieldId,
    sandboxByteIndex,
    setSandboxByteIndex,
    highlightedControl,
    sandboxVerdict,
    updateDraft,
    toggleTcpFlag,
    applySandboxPreset,
    importCurrentHopToSandbox,
  };
}

export type PacketSandbox = ReturnType<typeof usePacketSandbox>;
