import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Binary,
  CheckCircle2,
  Cpu,
  Edit3,
  Layers,
  Play,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  XCircle,
} from 'lucide-react';
import {
  byteToAscii,
  byteToHex,
  computePacketDiff,
  encodeTcpFlagsByte,
  evaluateMutatedPacket,
  formatTcpFlags,
  ipToBinaryDotted,
  isValidIpv4,
  type EncodedPacketFrame,
  type PacketDraft,
  type PacketField,
  type PacketLayerId,
  type TcpFlagSet,
} from '../simulation/packetEngine';
import type { ClashConfig, DualNicConfig, LabMode } from '../simulation/types';

export type PacketWorkbenchTab = 'inspect' | 'sandbox';

interface PacketLabInspectorProps {
  mode: LabMode;
  currentFrame: EncodedPacketFrame | null;
  prevFrame: EncodedPacketFrame | null;
  dualConfig: DualNicConfig;
  clashConfig: ClashConfig;
  activeTab: PacketWorkbenchTab;
  onTabChange: (tab: PacketWorkbenchTab) => void;
  onLaunchDefaultPacket?: () => void;
}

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

const LAYER_THEME: Record<
  PacketLayerId,
  {
    label: string;
    barBg: string;
    text: string;
    byteBg: string;
    byteActive: string;
    border: string;
  }
> = {
  L2: {
    label: 'L2 以太网帧',
    barBg: 'bg-teal-500/25 border-teal-400/40 text-teal-200',
    text: 'text-teal-300',
    byteBg: 'bg-teal-500/10 text-teal-200/85 hover:bg-teal-500/25',
    byteActive: 'bg-teal-400 text-slate-950 font-bold ring-1 ring-teal-200',
    border: 'border-teal-500/35',
  },
  L3: {
    label: 'L3 IPv4 网络层',
    barBg: 'bg-sky-500/25 border-sky-400/40 text-sky-200',
    text: 'text-sky-300',
    byteBg: 'bg-sky-500/10 text-sky-200/85 hover:bg-sky-500/25',
    byteActive: 'bg-sky-400 text-slate-950 font-bold ring-1 ring-sky-200',
    border: 'border-sky-500/35',
  },
  L4: {
    label: 'L4 传输层',
    barBg: 'bg-violet-500/25 border-violet-400/40 text-violet-200',
    text: 'text-violet-300',
    byteBg: 'bg-violet-500/10 text-violet-200/85 hover:bg-violet-500/25',
    byteActive: 'bg-violet-400 text-slate-950 font-bold ring-1 ring-violet-200',
    border: 'border-violet-500/35',
  },
  L7: {
    label: 'L7 应用载荷',
    barBg: 'bg-emerald-500/25 border-emerald-400/40 text-emerald-200',
    text: 'text-emerald-300',
    byteBg: 'bg-emerald-500/10 text-emerald-200/85 hover:bg-emerald-500/25',
    byteActive: 'bg-emerald-400 text-slate-950 font-bold ring-1 ring-emerald-200',
    border: 'border-emerald-500/35',
  },
};

function findLayerForByte(frame: EncodedPacketFrame, byteIndex: number): PacketLayerId {
  for (const layer of frame.layers) {
    if (byteIndex >= layer.byteStart && byteIndex < layer.byteStart + layer.byteLength) {
      return layer.id;
    }
  }
  return 'L7';
}

function findFieldForByte(frame: EncodedPacketFrame, byteIndex: number): PacketField | null {
  for (const field of frame.fields) {
    if (byteIndex >= field.byteStart && byteIndex < field.byteStart + field.byteLength) {
      return field;
    }
  }
  return null;
}

function formatBinaryByte(b: number): string {
  const raw = (b & 0xff).toString(2).padStart(8, '0');
  return `${raw.slice(0, 4)} ${raw.slice(4)}`;
}

/**
 * Renders a 32-bit dotted IPv4 binary string with the first `prefixLength` bits highlighted
 * so learners can literally SEE Longest Prefix Match at the bit level.
 */
function BinaryPrefixHighlight({
  binaryDotted,
  prefixLength,
  matched,
}: {
  binaryDotted: string;
  prefixLength: number;
  matched: boolean;
}) {
  if (binaryDotted === '无效 IPv4') {
    return <span className="font-mono text-[11px] text-rose-400">{binaryDotted}</span>;
  }

  let bitCount = 0;
  const parts = binaryDotted.split('');
  return (
    <span className="font-mono text-[11px] tracking-tight tabular-nums">
      {parts.map((ch, idx) => {
        if (ch === '.') {
          return (
            <span key={idx} className="text-slate-600">
              .
            </span>
          );
        }
        const inPrefix = bitCount < prefixLength;
        bitCount += 1;
        return (
          <span
            key={idx}
            className={
              inPrefix
                ? matched
                  ? 'font-semibold text-emerald-300'
                  : 'font-semibold text-amber-300'
                : 'text-slate-500'
            }
          >
            {ch}
          </span>
        );
      })}
    </span>
  );
}

interface HexWireViewerProps {
  frame: EncodedPacketFrame;
  activeFieldId: string | null;
  selectedByteIndex: number | null;
  onHoverField: (fieldId: string | null) => void;
  onSelectByte: (byteIndex: number, owningField: PacketField | null) => void;
  compact?: boolean;
}

function HexWireViewer({
  frame,
  activeFieldId,
  selectedByteIndex,
  onHoverField,
  onSelectByte,
  compact = false,
}: HexWireViewerProps) {
  const activeField = useMemo(
    () => frame.fields.find((f) => f.id === activeFieldId) ?? null,
    [frame.fields, activeFieldId]
  );

  const rowCount = Math.ceil(frame.bytes.length / 16);
  const inspectedByteIndex =
    selectedByteIndex !== null && selectedByteIndex < frame.bytes.length
      ? selectedByteIndex
      : activeField
        ? activeField.byteStart
        : 0;
  const inspectedByte = frame.bytes[inspectedByteIndex] ?? 0;

  return (
    <div className="rounded-lg border border-slate-800/90 bg-[#070B14]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 px-3 py-2 text-[11px]">
        <div className="flex items-center gap-2 font-medium text-slate-300">
          <Binary className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
          <span>原始线缆字节流 (Hex + ASCII · {frame.bytes.length} Bytes)</span>
        </div>
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-slate-400">
          {frame.layers.map((layer) => (
            <span key={layer.id} className={`inline-flex items-center gap-1 ${LAYER_THEME[layer.id].text}`}>
              <span className="font-mono font-semibold">{layer.id}</span>
              <span className="text-slate-500">{layer.byteLength}B</span>
            </span>
          ))}
        </div>
      </div>

      {/* Synchronized 16-Byte Hex + ASCII Dump */}
      <div className={`overflow-x-auto px-2.5 py-2 font-mono tabular-nums ${compact ? 'text-[11px]' : 'text-xs'}`}>
        <div className="min-w-[540px] space-y-0.5">
          {/* Column Header */}
          <div className="flex items-center gap-2 border-b border-slate-800/70 pb-1 text-[10px] text-slate-500">
            <span className="w-10 shrink-0">偏移</span>
            <div className="grid flex-1 grid-cols-[repeat(8,minmax(0,1fr))_8px_repeat(8,minmax(0,1fr))] gap-0.5 text-center">
              {Array.from({ length: 8 }, (_, i) => (
                <span key={`h1-${i}`}>{byteToHex(i)}</span>
              ))}
              <span aria-hidden="true" />
              {Array.from({ length: 8 }, (_, i) => (
                <span key={`h2-${i}`}>{byteToHex(i + 8)}</span>
              ))}
            </div>
            <span className="w-[128px] shrink-0 pl-2 text-left">ASCII 文本</span>
          </div>

          {Array.from({ length: rowCount }, (_, rowIdx) => {
            const base = rowIdx * 16;
            const rowBytes = frame.bytes.slice(base, base + 16);
            return (
              <div key={base} className="flex items-center gap-2 py-0.5">
                <span className="w-10 shrink-0 select-none text-[11px] text-slate-500">
                  {base.toString(16).toUpperCase().padStart(4, '0')}
                </span>

                {/* 16 Hex Bytes (8 + gap + 8) */}
                <div className="grid flex-1 grid-cols-[repeat(8,minmax(0,1fr))_8px_repeat(8,minmax(0,1fr))] gap-0.5">
                  {Array.from({ length: 16 }, (_, colIdx) => {
                    const idx = base + colIdx;
                    const exists = colIdx < rowBytes.length;
                    const spacer = colIdx === 8 ? <span key={`sp-${base}`} aria-hidden="true" /> : null;

                    if (!exists) {
                      return (
                        <span key={`empty-${idx}`} className="contents">
                          {spacer}
                          <span className="h-5" />
                        </span>
                      );
                    }

                    const b = rowBytes[colIdx];
                    const layerId = findLayerForByte(frame, idx);
                    const owningField = findFieldForByte(frame, idx);
                    const isHighlighted =
                      Boolean(
                        activeField &&
                          idx >= activeField.byteStart &&
                          idx < activeField.byteStart + activeField.byteLength
                      ) || selectedByteIndex === idx;

                    return (
                      <span key={`byte-${idx}`} className="contents">
                        {spacer}
                        <button
                          type="button"
                          onMouseEnter={() => onHoverField(owningField?.id ?? null)}
                          onMouseLeave={() => onHoverField(null)}
                          onClick={() => onSelectByte(idx, owningField)}
                          title={
                            owningField
                              ? `Offset 0x${byteToHex(idx)} · ${owningField.name}: ${owningField.valueDisplay}`
                              : `Offset 0x${byteToHex(idx)} · 0x${byteToHex(b)}`
                          }
                          className={`flex h-5 items-center justify-center rounded-[3px] transition-colors ${
                            isHighlighted
                              ? LAYER_THEME[layerId].byteActive
                              : LAYER_THEME[layerId].byteBg
                          }`}
                        >
                          {byteToHex(b)}
                        </button>
                      </span>
                    );
                  })}
                </div>

                {/* 16 ASCII Chars */}
                <div className="flex w-[128px] shrink-0 items-center border-l border-slate-800/80 pl-2">
                  {rowBytes.map((b, colIdx) => {
                    const idx = base + colIdx;
                    const layerId = findLayerForByte(frame, idx);
                    const owningField = findFieldForByte(frame, idx);
                    const isHighlighted =
                      Boolean(
                        activeField &&
                          idx >= activeField.byteStart &&
                          idx < activeField.byteStart + activeField.byteLength
                      ) || selectedByteIndex === idx;

                    return (
                      <button
                        key={`asc-${idx}`}
                        type="button"
                        onMouseEnter={() => onHoverField(owningField?.id ?? null)}
                        onMouseLeave={() => onHoverField(null)}
                        onClick={() => onSelectByte(idx, owningField)}
                        className={`w-[7.5px] text-center leading-5 transition-colors ${
                          isHighlighted
                            ? `${LAYER_THEME[layerId].byteActive} rounded-[2px]`
                            : b >= 0x20 && b <= 0x7e
                              ? 'text-slate-200 hover:text-sky-300'
                              : 'text-slate-600'
                        }`}
                      >
                        {byteToAscii(b)}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Live Single-Byte Bit Decoder Readout */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 bg-[#0B111E] px-3 py-1.5 font-mono text-[11px] tabular-nums text-slate-300">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
          <span className="text-slate-400">
            选中字节偏移 <strong className="text-slate-100">0x{inspectedByteIndex.toString(16).toUpperCase().padStart(2, '0')}</strong> ({inspectedByteIndex})
          </span>
          <span className="text-slate-600" aria-hidden="true">·</span>
          <span>
            Hex <strong className="text-sky-300">0x{byteToHex(inspectedByte)}</strong>
          </span>
          <span className="text-slate-600" aria-hidden="true">·</span>
          <span>
            Dec <strong className="text-slate-100">{inspectedByte}</strong>
          </span>
          <span className="text-slate-600" aria-hidden="true">·</span>
          <span>
            Bin <strong className="text-emerald-300">{formatBinaryByte(inspectedByte)}</strong>
          </span>
          <span className="text-slate-600" aria-hidden="true">·</span>
          <span>
            ASCII <strong className="text-amber-300">{byteToAscii(inspectedByte)}</strong>
          </span>
        </div>
        <span className="font-sans text-[11px] text-slate-400">
          点击任意字节或左侧字段即可双向高亮定位
        </span>
      </div>
    </div>
  );
}

export function PacketLabInspector({
  mode,
  currentFrame,
  prevFrame,
  dualConfig,
  clashConfig,
  activeTab,
  onTabChange,
  onLaunchDefaultPacket,
}: PacketLabInspectorProps) {
  // Dissector selection state
  const [selectedFieldId, setSelectedFieldId] = useState<string | null>('l3.dstIp');
  const [hoveredFieldId, setHoveredFieldId] = useState<string | null>(null);
  const [selectedByteIndex, setSelectedByteIndex] = useState<number | null>(null);
  const [layerFilter, setLayerFilter] = useState<PacketLayerId | 'ALL'>('ALL');

  // Sandbox crafting state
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

  // Sync default sandbox draft when switching lab modes if user hasn't explicitly crafted yet
  useEffect(() => {
    if (currentFrame?.draft) {
      setSandboxDraft({ ...currentFrame.draft, tcpFlags: { ...currentFrame.draft.tcpFlags } });
    } else {
      const base = mode === 'clash' ? DEFAULT_CLASH_DRAFT : DEFAULT_DUAL_DRAFT;
      setSandboxDraft({ ...base, tcpFlags: { ...base.tcpFlags } });
    }
  }, [mode]);

  // Reset byte selection when frame length changes dramatically
  useEffect(() => {
    if (currentFrame && selectedFieldId && !currentFrame.fields.some((f) => f.id === selectedFieldId)) {
      setSelectedFieldId(currentFrame.fields[0]?.id ?? null);
    }
    setSelectedByteIndex(null);
  }, [currentFrame, selectedFieldId]);

  const diffs = useMemo(
    () => (currentFrame ? computePacketDiff(prevFrame, currentFrame) : []),
    [prevFrame, currentFrame]
  );

  const diffFieldIds = useMemo(() => new Set(diffs.map((d) => d.fieldId)), [diffs]);

  const effectiveInspectFieldId = hoveredFieldId ?? selectedFieldId;
  const inspectedField = useMemo(() => {
    if (!currentFrame) return null;
    return (
      currentFrame.fields.find((f) => f.id === effectiveInspectFieldId) ??
      currentFrame.fields[0] ??
      null
    );
  }, [currentFrame, effectiveInspectFieldId]);

  const sandboxVerdict = useMemo(
    () => evaluateMutatedPacket(mode, sandboxDraft, dualConfig, clashConfig),
    [mode, sandboxDraft, dualConfig, clashConfig]
  );

  const importCurrentHopToSandbox = (focusKey?: string) => {
    const source = currentFrame?.draft ?? (mode === 'clash' ? DEFAULT_CLASH_DRAFT : DEFAULT_DUAL_DRAFT);
    setSandboxDraft({ ...source, tcpFlags: { ...source.tcpFlags } });
    onTabChange('sandbox');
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

  const visibleFields = useMemo(() => {
    if (!currentFrame) return [];
    if (layerFilter === 'ALL') return currentFrame.fields;
    return currentFrame.fields.filter((f) => f.layer === layerFilter);
  }, [currentFrame, layerFilter]);

  const verdictStyle =
    sandboxVerdict.severity === 'danger'
      ? {
          wrap: 'border-rose-500/45 bg-rose-950/35 text-rose-100',
          icon: <ShieldAlert className="h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />,
          label: '内核/安全拦截',
          labelClass: 'text-rose-300',
        }
      : sandboxVerdict.severity === 'warn'
        ? {
            wrap: 'border-amber-500/45 bg-amber-950/30 text-amber-100',
            icon: <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />,
            label: '异常警告',
            labelClass: 'text-amber-300',
          }
        : sandboxVerdict.severity === 'proxy'
          ? {
              wrap: 'border-violet-500/45 bg-violet-950/35 text-violet-100',
              icon: <ShieldCheck className="h-4 w-4 shrink-0 text-violet-300" aria-hidden="true" />,
              label: 'Clash 代理接管',
              labelClass: 'text-violet-300',
            }
          : {
              wrap: 'border-emerald-500/45 bg-emerald-950/30 text-emerald-100',
              icon: <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />,
              label: '路由放行正常',
              labelClass: 'text-emerald-300',
            };

  const tcpFlagsByte = encodeTcpFlagsByte(sandboxDraft.tcpFlags);

  return (
    <section
      aria-label="数据包层级交互解剖与发包沙盒"
      className="rounded-xl border border-slate-800/90 bg-[#0E1525]"
    >
      {/* Top Workbench Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 px-4 py-3">
        <div className="space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <Layers className="h-4 w-4 text-sky-400" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-slate-100">
              数据包字节级解剖台与交互式篡改沙盒
            </h3>
            <span className="text-xs text-slate-500" aria-hidden="true">·</span>
            <span className="font-mono text-xs text-slate-400">
              L2 Ethernet / L3 IPv4 (RFC 1071) / L4 TCP·UDP / L7 SNI·DNS
            </span>
          </div>
          {currentFrame && activeTab === 'inspect' && (
            <p className="font-mono text-[11px] text-slate-400 tabular-nums">
              {currentFrame.summary} · IPv4 校验和{' '}
              <span className={currentFrame.ipv4ChecksumValid ? 'text-emerald-300' : 'text-rose-400'}>
                {currentFrame.ipv4ChecksumHex} {currentFrame.ipv4ChecksumValid ? '✓ 有效' : '✗ 错误'}
              </span>
            </p>
          )}
        </div>

        {/* Mode Tabs: Dissector vs Interactive Mutation Sandbox */}
        <div
          role="tablist"
          aria-label="数据包工作台切换"
          className="flex items-center rounded-lg border border-slate-800 bg-[#090E1A] p-0.5"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'inspect'}
            onClick={() => onTabChange('inspect')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              activeTab === 'inspect'
                ? 'bg-sky-500/20 text-sky-200 ring-1 ring-inset ring-sky-400/40'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Binary className="h-3.5 w-3.5" aria-hidden="true" />
            逐跳抓包解剖
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'sandbox'}
            onClick={() => onTabChange('sandbox')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              activeTab === 'sandbox'
                ? 'bg-amber-500/20 text-amber-200 ring-1 ring-inset ring-amber-400/40'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Sliders className="h-3.5 w-3.5" aria-hidden="true" />
            自由篡改发包沙盒
          </button>
        </div>
      </div>

      {/* TAB 1: WIRE-LEVEL HOP PACKET DISSECTOR */}
      {activeTab === 'inspect' && (
        <div className="p-4">
          {!currentFrame ? (
            <div className="flex flex-col items-start justify-between gap-3 rounded-lg border border-slate-800 bg-[#090E1A] p-4 sm:flex-row sm:items-center">
              <div className="space-y-1">
                <p className="text-sm font-medium text-slate-200">
                  当前尚未捕获数据包帧
                </p>
                <p className="text-xs text-slate-400">
                  点击上方任意场景发射测试数据包，即可逐跳查看完整以太网帧、IPv4 头部、RFC 1071 校验和与 16 进制线缆字节；或直接进入沙盒手动构造数据包。
                </p>
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-2">
                {onLaunchDefaultPacket && (
                  <button
                    type="button"
                    onClick={onLaunchDefaultPacket}
                    className="inline-flex items-center gap-1.5 rounded-md border border-sky-500/45 bg-sky-500/15 px-3 py-1.5 text-xs font-medium text-sky-200 transition-colors hover:bg-sky-500/25"
                  >
                    <Play className="h-3.5 w-3.5" aria-hidden="true" />
                    立即发射示例包抓包
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onTabChange('sandbox')}
                  className="inline-flex items-center gap-1.5 rounded-md border border-amber-500/45 bg-amber-500/15 px-3 py-1.5 text-xs font-medium text-amber-200 transition-colors hover:bg-amber-500/25"
                >
                  <Sliders className="h-3.5 w-3.5" aria-hidden="true" />
                  直接打开篡改沙盒
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3.5">
              {/* Hop-to-Hop Mutation Diff Strip */}
              {diffs.length > 0 && (
                <div className="rounded-lg border border-amber-500/35 bg-[#19150C] px-3.5 py-2.5">
                  <div className="mb-1.5 flex items-center justify-between gap-2 text-xs">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-amber-200">
                      <AlertTriangle className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                      本跳相比上一跳发生了 {diffs.length} 处协议字段改写（点击定位字节）
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {diffs.map((d) => (
                      <button
                        key={`${d.fieldId}-${d.after}`}
                        type="button"
                        onClick={() => {
                          setLayerFilter('ALL');
                          setSelectedFieldId(d.fieldId);
                        }}
                        title={d.reason}
                        className="inline-flex items-center gap-1.5 rounded-md border border-amber-500/35 bg-[#0E1117] px-2.5 py-1 text-left text-[11px] text-slate-200 transition-colors hover:border-amber-400/70 hover:bg-amber-500/15"
                      >
                        <span className={`font-semibold ${LAYER_THEME[d.layer].text}`}>{d.fieldName}</span>
                        <span className="font-mono text-slate-400 line-through">{d.before}</span>
                        <ArrowRight className="h-3 w-3 text-amber-400" aria-hidden="true" />
                        <span className="font-mono font-semibold text-amber-200">{d.after}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Proportional Protocol Layer Stack Bar */}
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-slate-400">
                    协议分层封装结构（点击分层筛选字段 · TUN 模式下无 L2 以太网帧头，首字节直接为 0x45）
                  </span>
                  {layerFilter !== 'ALL' && (
                    <button
                      type="button"
                      onClick={() => setLayerFilter('ALL')}
                      className="text-[11px] text-sky-300 hover:underline"
                    >
                      显示全部层级
                    </button>
                  )}
                </div>

                <div className="flex w-full gap-1 overflow-x-auto pb-0.5">
                  {currentFrame.layers.map((layer) => {
                    const pct = Math.max(14, Math.round((layer.byteLength / currentFrame.bytes.length) * 100));
                    const isFocused = layerFilter === layer.id;
                    return (
                      <button
                        key={layer.id}
                        type="button"
                        onClick={() =>
                          setLayerFilter((prev) => (prev === layer.id ? 'ALL' : layer.id))
                        }
                        style={{ flexGrow: pct }}
                        className={`min-w-[112px] rounded-md border px-2.5 py-1.5 text-left transition-all ${
                          LAYER_THEME[layer.id].barBg
                        } ${isFocused ? 'ring-2 ring-slate-100/80' : 'opacity-90 hover:opacity-100'}`}
                      >
                        <div className="flex items-center justify-between gap-1 text-[11px] font-semibold">
                          <span>{LAYER_THEME[layer.id].label}</span>
                          <span className="font-mono tabular-nums">{layer.byteLength}B</span>
                        </div>
                        <p className="truncate text-[10px] opacity-80">{layer.title}</p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 2-Column Synchronized Dissector + Hex Dump */}
              <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-12">
                {/* Left: Interactive Protocol Field Tree */}
                <div className="space-y-2.5 lg:col-span-6">
                  <div className="max-h-[340px] divide-y divide-slate-800/70 overflow-y-auto rounded-lg border border-slate-800/90 bg-[#090E1A]">
                    {visibleFields.map((field) => {
                      const isActive = effectiveInspectFieldId === field.id;
                      const isMutated = diffFieldIds.has(field.id);
                      const byteEnd = field.byteStart + field.byteLength - 1;
                      return (
                        <button
                          key={field.id}
                          type="button"
                          onMouseEnter={() => setHoveredFieldId(field.id)}
                          onMouseLeave={() => setHoveredFieldId(null)}
                          onClick={() => {
                            setSelectedFieldId(field.id);
                            setSelectedByteIndex(field.byteStart);
                          }}
                          className={`flex w-full items-start justify-between gap-3 px-3 py-2 text-left transition-colors ${
                            isActive ? 'bg-slate-800/85' : 'hover:bg-slate-900/80'
                          }`}
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                              <span className={`font-mono text-[11px] font-semibold ${LAYER_THEME[field.layer].text}`}>
                                {field.layer}
                              </span>
                              <span className="font-medium text-slate-100">{field.name}</span>
                              {isMutated && (
                                <span className="text-[11px] font-semibold text-amber-300">
                                  · 本跳已改写
                                </span>
                              )}
                            </div>
                            <p className="truncate font-mono text-xs text-slate-300 tabular-nums">
                              {field.valueDisplay}
                            </p>
                          </div>
                          <span className="shrink-0 font-mono text-[11px] text-slate-500 tabular-nums">
                            [{field.byteStart}..{byteEnd}]
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Active Field Bit-Level Deep Dive Card */}
                  {inspectedField && (
                    <div className={`rounded-lg border ${LAYER_THEME[inspectedField.layer].border} bg-[#0B111E] p-3`}>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs">
                          <span className={`font-mono font-semibold ${LAYER_THEME[inspectedField.layer].text}`}>
                            {inspectedField.layer}
                          </span>
                          <span className="font-semibold text-slate-100">{inspectedField.name}</span>
                          <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                            偏移 {inspectedField.byteStart} · 长度 {inspectedField.byteLength}B
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => importCurrentHopToSandbox(inspectedField.editableKey)}
                          className="inline-flex items-center gap-1 rounded-md border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 text-[11px] font-medium text-amber-200 transition-colors hover:bg-amber-500/25"
                        >
                          <Edit3 className="h-3 w-3" aria-hidden="true" />
                          带入沙盒修改此包
                        </button>
                      </div>

                      {inspectedField.bitDetail && (
                        <p className="mt-1.5 overflow-x-auto rounded bg-[#070B14] px-2.5 py-1 font-mono text-[11px] text-emerald-300 tabular-nums">
                          {inspectedField.bitDetail}
                        </p>
                      )}

                      <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                        {inspectedField.explanation}
                      </p>

                      {currentFrame.draft.kernelNote && (
                        <p className="mt-1.5 border-t border-slate-800/80 pt-1.5 text-[11px] text-sky-300">
                          内核批注：{currentFrame.draft.kernelNote}
                        </p>
                      )}
                    </div>
                  )}
                </div>

                {/* Right: Synchronized Hex + ASCII Wire Stream */}
                <div className="lg:col-span-6">
                  <HexWireViewer
                    frame={currentFrame}
                    activeFieldId={effectiveInspectFieldId}
                    selectedByteIndex={selectedByteIndex}
                    onHoverField={setHoveredFieldId}
                    onSelectByte={(idx, owningField) => {
                      setSelectedByteIndex(idx);
                      if (owningField) {
                        setSelectedFieldId(owningField.id);
                      }
                    }}
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: INTERACTIVE PACKET MUTATION & CRAFTING SANDBOX */}
      {activeTab === 'sandbox' && (
        <div className="space-y-4 p-4">
          {/* Quick Experiment Presets */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800/90 bg-[#090E1A] px-3 py-2">
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="mr-1 font-medium text-slate-400">一键构造实验包：</span>
              {currentFrame && (
                <button
                  type="button"
                  onClick={() => applySandboxPreset('from-hop')}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-[#131C2F] px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-800"
                >
                  <RotateCcw className="h-3 w-3" aria-hidden="true" />
                  同步当前跳
                </button>
              )}
              <button
                type="button"
                onClick={() => applySandboxPreset('ttl-zero')}
                className="rounded-md border border-rose-500/40 bg-rose-500/12 px-2.5 py-1 text-[11px] font-medium text-rose-200 hover:bg-rose-500/20"
              >
                TTL=0 超时丢包
              </button>
              <button
                type="button"
                onClick={() => applySandboxPreset('bad-checksum')}
                className="rounded-md border border-rose-500/40 bg-rose-500/12 px-2.5 py-1 text-[11px] font-medium text-rose-200 hover:bg-rose-500/20"
              >
                破坏 IPv4 校验和
              </button>
              <button
                type="button"
                onClick={() => applySandboxPreset('tcp-rst')}
                className="rounded-md border border-amber-500/40 bg-amber-500/12 px-2.5 py-1 text-[11px] font-medium text-amber-200 hover:bg-amber-500/20"
              >
                TCP RST 复位包
              </button>
              {mode === 'clash' ? (
                <>
                  <button
                    type="button"
                    onClick={() => applySandboxPreset('fakeip')}
                    className="rounded-md border border-violet-500/40 bg-violet-500/12 px-2.5 py-1 text-[11px] font-medium text-violet-200 hover:bg-violet-500/20"
                  >
                    Fake-IP 198.18.0.11
                  </button>
                  <button
                    type="button"
                    onClick={() => applySandboxPreset('anti-loop')}
                    className="rounded-md border border-emerald-500/40 bg-emerald-500/12 px-2.5 py-1 text-[11px] font-medium text-emerald-200 hover:bg-emerald-500/20"
                  >
                    防环路 Socket 出站
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => applySandboxPreset('subnet-10')}
                  className="rounded-md border border-sky-500/40 bg-sky-500/12 px-2.5 py-1 text-[11px] font-medium text-sky-200 hover:bg-sky-500/20"
                >
                  私网 10.0.0.5 静态路由
                </button>
              )}
            </div>
            <span className="text-[11px] text-slate-400">
              实时联动当前{mode === 'clash' ? '模式二 Clash 配置' : '模式一双网卡路由配置'}
            </span>
          </div>

          <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-12">
            {/* Left 5 Cols: Interactive Field Crafter */}
            <div className="space-y-3 rounded-lg border border-slate-800/90 bg-[#090E1A] p-3.5 lg:col-span-5">
              {/* L2 Encapsulation Toggle */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-teal-300">L2 链路层封装</span>
                  <span className="font-mono text-[11px] text-slate-400">
                    {sandboxDraft.hasEthernet ? '首字节为 Dst MAC (14B)' : '首字节 0x45 (纯 L3 TUN)'}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      updateDraft({ hasEthernet: true });
                      setSandboxFieldId('l2.dstMac');
                    }}
                    className={`rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                      sandboxDraft.hasEthernet
                        ? 'border-teal-400/50 bg-teal-500/20 text-teal-100'
                        : 'border-slate-800 bg-[#0E1525] text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Ethernet II (+14B)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      updateDraft({ hasEthernet: false });
                      setSandboxFieldId('l3.verIhl');
                    }}
                    className={`rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                      !sandboxDraft.hasEthernet
                        ? 'border-sky-400/50 bg-sky-500/20 text-sky-100'
                        : 'border-slate-800 bg-[#0E1525] text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Raw TUN L3 (0B L2)
                  </button>
                </div>
              </div>

              {/* L3 Src IP & Dst IP */}
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-sky-300">L3 源 IP (Src IP)</span>
                  <input
                    type="text"
                    value={sandboxDraft.srcIp}
                    onFocus={() => setSandboxFieldId('l3.srcIp')}
                    onChange={(e) => updateDraft({ srcIp: e.target.value })}
                    className={`w-full rounded-md border bg-[#0E1525] px-2.5 py-1.5 font-mono text-xs text-slate-100 focus:outline-none ${
                      isValidIpv4(sandboxDraft.srcIp)
                        ? 'border-slate-700 focus:border-sky-400'
                        : 'border-rose-500 text-rose-200'
                    }`}
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-medium text-sky-300">L3 目的 IP (Dst IP · LPM 依据)</span>
                  <input
                    type="text"
                    value={sandboxDraft.dstIp}
                    onFocus={() => setSandboxFieldId('l3.dstIp')}
                    onChange={(e) => updateDraft({ dstIp: e.target.value })}
                    className={`w-full rounded-md border bg-[#0E1525] px-2.5 py-1.5 font-mono text-xs text-slate-100 focus:outline-none ${
                      highlightedControl === 'dstIp'
                        ? 'border-amber-400 ring-1 ring-amber-400/50'
                        : isValidIpv4(sandboxDraft.dstIp)
                          ? 'border-slate-700 focus:border-sky-400'
                          : 'border-rose-500 text-rose-200'
                    }`}
                  />
                </label>
              </div>

              {/* Quick Dst IP Selector */}
              <div className="flex flex-wrap items-center gap-1 text-[11px]">
                <span className="text-slate-500">常用目的 IP：</span>
                {['110.242.68.66', '192.168.50.10', '10.0.0.5', '198.18.0.11', '8.8.8.8', '127.0.0.1'].map(
                  (ip) => (
                    <button
                      key={ip}
                      type="button"
                      onClick={() => {
                        updateDraft({ dstIp: ip });
                        setSandboxFieldId('l3.dstIp');
                      }}
                      className={`rounded border px-1.5 py-0.5 font-mono transition-colors ${
                        sandboxDraft.dstIp === ip
                          ? 'border-sky-400/60 bg-sky-500/20 text-sky-200'
                          : 'border-slate-800 bg-[#0E1525] text-slate-400 hover:border-slate-600 hover:text-slate-200'
                      }`}
                    >
                      {ip}
                    </button>
                  )
                )}
              </div>

              {/* L3 TTL Slider with live numeric + unit label */}
              <div
                className={`space-y-1.5 rounded-md border p-2.5 ${
                  highlightedControl === 'ttl'
                    ? 'border-amber-400/70 bg-amber-500/10'
                    : 'border-slate-800/80 bg-[#0D1322]'
                }`}
              >
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="sandbox-ttl-slider" className="font-medium text-sky-300">
                    IPv4 生存时间 (TTL)
                  </label>
                  <div className="flex items-center gap-2">
                    <span
                      className={`font-mono font-semibold tabular-nums ${
                        sandboxDraft.ttl === 0
                          ? 'text-rose-400'
                          : sandboxDraft.ttl === 1
                            ? 'text-amber-300'
                            : 'text-emerald-300'
                      }`}
                    >
                      TTL: {sandboxDraft.ttl} hops
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        updateDraft({ ttl: 0 });
                        setSandboxFieldId('l3.ttl');
                      }}
                      className="rounded border border-slate-700 px-1.5 py-0.5 font-mono text-[10px] text-slate-300 hover:border-rose-400/60 hover:text-rose-200"
                    >
                      0
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        updateDraft({ ttl: 1 });
                        setSandboxFieldId('l3.ttl');
                      }}
                      className="rounded border border-slate-700 px-1.5 py-0.5 font-mono text-[10px] text-slate-300 hover:border-amber-400/60 hover:text-amber-200"
                    >
                      1
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        updateDraft({ ttl: 64 });
                        setSandboxFieldId('l3.ttl');
                      }}
                      className="rounded border border-slate-700 px-1.5 py-0.5 font-mono text-[10px] text-slate-300 hover:border-emerald-400/60 hover:text-emerald-200"
                    >
                      64
                    </button>
                  </div>
                </div>
                <input
                  id="sandbox-ttl-slider"
                  type="range"
                  min={0}
                  max={128}
                  step={1}
                  value={sandboxDraft.ttl}
                  onChange={(e) => {
                    updateDraft({ ttl: Number(e.target.value) });
                    setSandboxFieldId('l3.ttl');
                  }}
                  className="h-1.5 w-full cursor-pointer accent-sky-400"
                />
              </div>

              {/* L4 Protocol & Ports */}
              <div className="grid grid-cols-3 gap-2">
                <div className="space-y-1">
                  <span className="text-xs font-medium text-violet-300">L4 协议</span>
                  <div className="grid grid-cols-2 gap-1">
                    {(['TCP', 'UDP'] as const).map((proto) => (
                      <button
                        key={proto}
                        type="button"
                        onClick={() => {
                          updateDraft({ protocol: proto });
                          setSandboxFieldId('l3.protocol');
                        }}
                        className={`rounded-md border py-1.5 font-mono text-xs font-medium transition-colors ${
                          sandboxDraft.protocol === proto
                            ? 'border-violet-400/50 bg-violet-500/20 text-violet-100'
                            : 'border-slate-800 bg-[#0E1525] text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {proto}
                      </button>
                    ))}
                  </div>
                </div>

                <label className="space-y-1">
                  <span className="text-xs font-medium text-violet-300">源端口</span>
                  <input
                    type="number"
                    min={1}
                    max={65535}
                    value={sandboxDraft.srcPort}
                    onFocus={() => setSandboxFieldId('l4.srcPort')}
                    onChange={(e) => updateDraft({ srcPort: Number(e.target.value) || 1 })}
                    className="w-full rounded-md border border-slate-700 bg-[#0E1525] px-2 py-1.5 font-mono text-xs text-slate-100 tabular-nums focus:border-violet-400 focus:outline-none"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-xs font-medium text-violet-300">目的端口</span>
                  <input
                    type="number"
                    min={1}
                    max={65535}
                    value={sandboxDraft.dstPort}
                    onFocus={() => setSandboxFieldId('l4.dstPort')}
                    onChange={(e) => updateDraft({ dstPort: Number(e.target.value) || 1 })}
                    className="w-full rounded-md border border-slate-700 bg-[#0E1525] px-2 py-1.5 font-mono text-xs text-slate-100 tabular-nums focus:border-violet-400 focus:outline-none"
                  />
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-1 text-[11px]">
                <span className="text-slate-500">常用目的端口：</span>
                {[
                  { port: 443, label: '443 HTTPS' },
                  { port: 7890, label: '7890 Clash' },
                  { port: 53, label: '53 DNS' },
                  { port: 22, label: '22 SSH' },
                ].map((item) => (
                  <button
                    key={item.port}
                    type="button"
                    onClick={() => {
                      updateDraft({ dstPort: item.port });
                      setSandboxFieldId('l4.dstPort');
                    }}
                    className={`rounded border px-1.5 py-0.5 font-mono transition-colors ${
                      sandboxDraft.dstPort === item.port
                        ? 'border-violet-400/60 bg-violet-500/20 text-violet-200'
                        : 'border-slate-800 bg-[#0E1525] text-slate-400 hover:border-slate-600'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              {/* TCP Flag Bit Toggles */}
              {sandboxDraft.protocol === 'TCP' && (
                <div className="space-y-1.5 rounded-md border border-slate-800/80 bg-[#0D1322] p-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-1 text-xs">
                    <span className="font-medium text-violet-300">TCP 控制标志位寄存器 (Offset +13)</span>
                    <span className="font-mono text-[11px] text-emerald-300 tabular-nums">
                      0b{tcpFlagsByte.toString(2).padStart(8, '0')} = 0x{byteToHex(tcpFlagsByte)}
                    </span>
                  </div>
                  <div className="grid grid-cols-5 gap-1">
                    {(
                      [
                        { key: 'syn', label: 'SYN', bit: '0x02' },
                        { key: 'ack', label: 'ACK', bit: '0x10' },
                        { key: 'psh', label: 'PSH', bit: '0x08' },
                        { key: 'fin', label: 'FIN', bit: '0x01' },
                        { key: 'rst', label: 'RST', bit: '0x04' },
                      ] as const
                    ).map((f) => {
                      const active = sandboxDraft.tcpFlags[f.key];
                      return (
                        <button
                          key={f.key}
                          type="button"
                          onClick={() => toggleTcpFlag(f.key)}
                          className={`rounded border py-1 text-center font-mono text-[11px] font-semibold transition-colors ${
                            active
                              ? f.key === 'rst'
                                ? 'border-rose-400/70 bg-rose-500/25 text-rose-100'
                                : 'border-violet-400/70 bg-violet-500/25 text-violet-100'
                              : 'border-slate-800 bg-[#090E1A] text-slate-500 hover:text-slate-300'
                          }`}
                        >
                          {f.label}
                        </button>
                      );
                    })}
                  </div>
                  <p className="font-mono text-[10px] text-slate-400">
                    当前组合：{formatTcpFlags(sandboxDraft.tcpFlags)}
                  </p>
                </div>
              )}

              {/* L7 Payload Type & Domain / SNI */}
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <label className="space-y-1">
                  <span className="text-xs font-medium text-emerald-300">L7 载荷类型</span>
                  <select
                    value={sandboxDraft.l7Type}
                    onChange={(e) => {
                      updateDraft({ l7Type: e.target.value as PacketDraft['l7Type'] });
                      setSandboxFieldId('l7.domain');
                    }}
                    className="w-full rounded-md border border-slate-700 bg-[#0E1525] px-2 py-1.5 text-xs text-slate-100 focus:border-emerald-400 focus:outline-none"
                  >
                    <option value="TLS_CLIENT_HELLO">TLS ClientHello (明文 SNI)</option>
                    <option value="HTTP_CONNECT">HTTP CONNECT (:7890)</option>
                    <option value="DNS_QUERY">DNS 明文查询 (UDP/53)</option>
                    <option value="DNS_FAKEIP_REPLY">DNS Fake-IP 响应</option>
                    <option value="PROXY_ENCRYPTED">AEAD 加密代理隧道</option>
                    <option value="RAW_GAME_DATA">游戏二进制裸包 (无域名)</option>
                    <option value="TCP_CONTROL_ONLY">无载荷（纯 TCP 控制帧）</option>
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="text-xs font-medium text-emerald-300">域名 / SNI / QNAME</span>
                  <input
                    type="text"
                    value={sandboxDraft.domain}
                    onFocus={() => setSandboxFieldId('l7.domain')}
                    onChange={(e) => updateDraft({ domain: e.target.value })}
                    placeholder="google.com"
                    className="w-full rounded-md border border-slate-700 bg-[#0E1525] px-2.5 py-1.5 font-mono text-xs text-slate-100 focus:border-emerald-400 focus:outline-none"
                  />
                </label>
              </div>

              {/* Fault Injection & Anti-Loop Flags */}
              <div className="space-y-2 border-t border-slate-800/80 pt-2.5 text-xs">
                <label className="flex cursor-pointer items-start gap-2 text-slate-200">
                  <input
                    type="checkbox"
                    checked={Boolean(sandboxDraft.corruptChecksum)}
                    onChange={(e) => {
                      updateDraft({ corruptChecksum: e.target.checked });
                      setSandboxFieldId('l3.checksum');
                    }}
                    className="mt-0.5 h-3.5 w-3.5 accent-rose-500"
                  />
                  <span>
                    故意破坏 IPv4 首部校验和（异或翻转低 8 位，验证 RFC 1071 硬件静默丢包）
                  </span>
                </label>

                {mode === 'clash' && (
                  <label className="flex cursor-pointer items-start gap-2 text-slate-200">
                    <input
                      type="checkbox"
                      checked={Boolean(sandboxDraft.socketBoundToPhysNic)}
                      onChange={(e) => updateDraft({ socketBoundToPhysNic: e.target.checked })}
                      className="mt-0.5 h-3.5 w-3.5 accent-emerald-500"
                    />
                    <span>
                      Socket 绑定物理网卡（<code className="font-mono text-emerald-300">SO_BINDTODEVICE</code> 防环路跳过 TUN 路由）
                    </span>
                  </label>
                )}
              </div>
            </div>

            {/* Right 7 Cols: Live Kernel Verdict + 32-Bit Binary LPM + Clash Rules + Live Hex */}
            <div className="space-y-3.5 lg:col-span-7">
              {/* Live Kernel & Clash Verdict Card */}
              <div className={`rounded-lg border p-3.5 ${verdictStyle.wrap}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {verdictStyle.icon}
                    <span className={`text-xs font-semibold ${verdictStyle.labelClass}`}>
                      {verdictStyle.label}
                    </span>
                    <span className="text-slate-600" aria-hidden="true">·</span>
                    <span className="font-mono text-xs tabular-nums">
                      RFC 1071 Checksum: {sandboxVerdict.frame.ipv4ChecksumHex}{' '}
                      {sandboxVerdict.frame.ipv4ChecksumValid ? '✓ 校验通过' : '✗ 损坏'}
                    </span>
                  </div>
                  <span className="font-mono text-[11px] opacity-80 tabular-nums">
                    帧长 {sandboxVerdict.frame.bytes.length} Bytes
                  </span>
                </div>
                <p className="mt-1.5 text-sm font-semibold">{sandboxVerdict.headline}</p>
                <p className="mt-1 text-xs leading-relaxed opacity-90">{sandboxVerdict.detail}</p>
              </div>

              {/* 32-Bit Binary Longest Prefix Match (LPM) Table */}
              <div className="rounded-lg border border-slate-800/90 bg-[#090E1A]">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 px-3 py-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-slate-200">
                    <Cpu className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
                    内核 32 位二进制最长前缀匹配 (LPM) 实时演算
                  </span>
                  <span className="font-mono text-[11px] text-sky-300 tabular-nums">
                    Dst: {sandboxDraft.dstIp} = {isValidIpv4(sandboxDraft.dstIp) ? ipToBinaryDotted(sandboxDraft.dstIp) : '无效'}
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[540px] text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-800/80 text-[11px] text-slate-400">
                        <th className="px-3 py-1.5 font-medium">路由前缀 / 接口</th>
                        <th className="px-3 py-1.5 font-medium">32 位二进制掩码比对（彩色位=需匹配的掩码前缀）</th>
                        <th className="px-3 py-1.5 font-medium">Metric</th>
                        <th className="px-3 py-1.5 font-medium">判定结果</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60">
                      {sandboxVerdict.routeEvaluations.map((ev) => (
                        <tr
                          key={ev.route.id}
                          className={
                            ev.isWinner
                              ? 'bg-emerald-500/10'
                              : ev.matched
                                ? 'bg-slate-800/35'
                                : 'opacity-70'
                          }
                        >
                          <td className="px-3 py-2 align-top">
                            <div className="font-mono text-[11px] font-semibold text-slate-100 tabular-nums">
                              {ev.route.destination}/{ev.route.prefixLength}
                            </div>
                            <div className="text-[11px] text-slate-400">{ev.route.interfaceLabel}</div>
                          </td>
                          <td className="px-3 py-2 align-top">
                            <div>
                              <BinaryPrefixHighlight
                                binaryDotted={ev.routeBinary}
                                prefixLength={ev.route.prefixLength}
                                matched={ev.matched}
                              />
                            </div>
                            <div className="mt-0.5 text-[11px] text-slate-400">{ev.reason}</div>
                          </td>
                          <td className="px-3 py-2 align-top font-mono text-[11px] text-slate-300 tabular-nums">
                            {ev.route.metric}
                          </td>
                          <td className="px-3 py-2 align-top whitespace-nowrap text-[11px] font-semibold">
                            {ev.isWinner ? (
                              <span className="inline-flex items-center gap-1 text-emerald-300">
                                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                                LPM 胜出
                              </span>
                            ) : ev.matched ? (
                              <span className="text-slate-300">匹配但落败</span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-slate-500">
                                <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                                不匹配/跳过
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Live Clash Rule Waterfall (Mode 2 when packet enters Clash) */}
              {sandboxVerdict.clashRuleOutcome && (
                <div className="rounded-lg border border-violet-500/35 bg-[#0D1020] p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-violet-200">
                      Clash 规则瀑布流实时逐行求值
                    </span>
                    <span className="font-mono text-[11px] text-slate-300">
                      最终命中 {sandboxVerdict.clashRuleOutcome.matchedRule} →{' '}
                      <strong className="text-violet-300">{sandboxVerdict.clashRuleOutcome.policy}</strong>
                    </span>
                  </div>
                  {sandboxVerdict.clashRuleOutcome.fakeIpRestoredDomain && (
                    <p className="mt-1 text-[11px] text-emerald-300">
                      Fake-IP 内存映射反查成功：{sandboxDraft.dstIp} → {sandboxVerdict.clashRuleOutcome.fakeIpRestoredDomain}
                    </p>
                  )}
                  <div className="mt-2 space-y-1">
                    {sandboxVerdict.clashRuleOutcome.steps.map((st, idx) => (
                      <div
                        key={`${st.rule}-${idx}`}
                        className={`flex flex-wrap items-center justify-between gap-2 rounded border px-2.5 py-1 text-[11px] ${
                          st.status === 'matched'
                            ? 'border-emerald-500/45 bg-emerald-500/12 text-emerald-100'
                            : st.status === 'paused_dns'
                              ? 'border-rose-500/50 bg-rose-500/15 text-rose-100'
                              : 'border-slate-800/80 bg-[#090E1A] text-slate-400'
                        }`}
                      >
                        <span className="font-mono font-semibold">{st.rule}</span>
                        <span>{st.note}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Live Recalculated Hex + ASCII Wire Dump */}
              <HexWireViewer
                frame={sandboxVerdict.frame}
                activeFieldId={sandboxHoverFieldId ?? sandboxFieldId}
                selectedByteIndex={sandboxByteIndex}
                onHoverField={setSandboxHoverFieldId}
                onSelectByte={(idx, owningField) => {
                  setSandboxByteIndex(idx);
                  if (owningField) {
                    setSandboxFieldId(owningField.id);
                  }
                }}
                compact
              />
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
