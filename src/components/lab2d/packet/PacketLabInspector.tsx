import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Binary,
  Edit3,
  Layers,
  Play,
  RotateCcw,
  Sliders,
} from 'lucide-react';
import { computePacketDiff, type EncodedPacketFrame, type PacketLayerId } from '../../../simulation/packetEngine';
import type { ClashConfig, DualNicConfig, LabMode } from '../../../simulation/types';
import { HexWireViewer, LAYER_THEME } from './HexWireViewer';
import { usePacketSandbox } from './usePacketSandbox';
import { PacketEditor } from './PacketEditor';
import { PacketVerdict } from './PacketVerdict';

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
  const [selectedFieldId, setSelectedFieldId] = useState<string | null>('l3.dstIp');
  const [hoveredFieldId, setHoveredFieldId] = useState<string | null>(null);
  const [selectedByteIndex, setSelectedByteIndex] = useState<number | null>(null);
  const [layerFilter, setLayerFilter] = useState<PacketLayerId | 'ALL'>('ALL');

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

  const sandbox = usePacketSandbox(mode, currentFrame, dualConfig, clashConfig);
  const { applySandboxPreset } = sandbox;
  const importCurrentHopToSandbox = (focusKey?: string) => {
    sandbox.importCurrentHopToSandbox(focusKey);
    onTabChange('sandbox');
  };

  const visibleFields = useMemo(() => {
    if (!currentFrame) return [];
    if (layerFilter === 'ALL') return currentFrame.fields;
    return currentFrame.fields.filter((f) => f.layer === layerFilter);
  }, [currentFrame, layerFilter]);

  return (
    <section
      aria-label="数据包层级交互解剖与发包沙盒"
      className="rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
    >
      {/* Top Workbench Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
        <div className="space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <Layers className="h-4 w-4 text-sky-600" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-slate-900">
              数据包字节级解剖台与交互式篡改沙盒
            </h3>
            <span className="text-xs text-slate-300" aria-hidden="true">·</span>
            <span className="font-mono text-xs text-slate-500">
              L2 Ethernet / L3 IPv4 (RFC 1071) / L4 TCP·UDP / L7 SNI·DNS
            </span>
          </div>
          {currentFrame && activeTab === 'inspect' && (
            <p className="font-mono text-[11px] tabular-nums text-slate-500">
              {currentFrame.summary} · IPv4 校验和{' '}
              <span className={currentFrame.ipv4ChecksumValid ? 'font-medium text-emerald-700' : 'font-medium text-rose-700'}>
                {currentFrame.ipv4ChecksumHex} {currentFrame.ipv4ChecksumValid ? '✓ 有效' : '✗ 错误'}
              </span>
            </p>
          )}
        </div>

        {/* Mode Tabs: Dissector vs Interactive Mutation Sandbox */}
        <div
          role="tablist"
          aria-label="数据包工作台切换"
          className="flex items-center rounded-lg border border-slate-200 bg-slate-100/80 p-0.5"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'inspect'}
            onClick={() => onTabChange('inspect')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              activeTab === 'inspect'
                ? 'bg-white text-sky-700 shadow-xs ring-1 ring-slate-200'
                : 'text-slate-600 hover:text-slate-900'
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
                ? 'bg-white text-amber-800 shadow-xs ring-1 ring-slate-200'
                : 'text-slate-600 hover:text-slate-900'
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
            <div className="flex flex-col items-start justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 sm:flex-row sm:items-center">
              <div className="space-y-1">
                <p className="text-sm font-medium text-slate-900">
                  当前尚未捕获数据包帧
                </p>
                <p className="text-xs text-slate-600">
                  点击上方任意场景发射测试数据包，即可逐跳查看完整以太网帧、IPv4 头部、RFC 1071 校验和与 16 进制线缆字节；或直接进入沙盒手动构造数据包。
                </p>
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-2">
                {onLaunchDefaultPacket && (
                  <button
                    type="button"
                    onClick={onLaunchDefaultPacket}
                    className="inline-flex items-center gap-1.5 rounded-md border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs font-medium text-sky-700 transition-colors hover:bg-sky-100"
                  >
                    <Play className="h-3.5 w-3.5" aria-hidden="true" />
                    立即发射示例包抓包
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onTabChange('sandbox')}
                  className="inline-flex items-center gap-1.5 rounded-md border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-800 transition-colors hover:bg-amber-100"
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
                <div className="rounded-lg border border-amber-200 bg-amber-50/75 px-3.5 py-2.5">
                  <div className="mb-1.5 flex items-center justify-between gap-2 text-xs">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-amber-900">
                      <AlertTriangle className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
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
                        className="inline-flex items-center gap-1.5 rounded-md border border-amber-200 bg-white px-2.5 py-1 text-left text-[11px] text-slate-800 transition-colors hover:border-amber-400 hover:bg-amber-50"
                      >
                        <span className={`font-semibold ${LAYER_THEME[d.layer].text}`}>{d.fieldName}</span>
                        <span className="font-mono text-slate-400 line-through">{d.before}</span>
                        <ArrowRight className="h-3 w-3 text-amber-600" aria-hidden="true" />
                        <span className="font-mono font-semibold text-amber-800">{d.after}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Proportional Protocol Layer Stack Bar */}
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-slate-500">
                    {currentFrame.draft.hasEthernet
                      ? '协议分层封装结构（点击分层筛选字段 · 完整 14B 以太网 L2 帧头 + L3 + L4 + L7）'
                      : currentFrame.draft.srcIp === '127.0.0.1' || currentFrame.draft.dstIp === '127.0.0.1'
                        ? '协议分层封装结构（点击分层筛选字段 · 本机回环 lo0 内存直交，无 L2 帧头，首字节为 0x45）'
                        : mode === 'clash' && clashConfig.inboundMode === 'tun'
                          ? '协议分层封装结构（点击分层筛选字段 · TUN 模式下无 L2 以太网帧头，首字节直接为 0x45）'
                          : '协议分层封装结构（点击分层筛选字段 · 主机协议栈内尚未封装 L2 MAC 帧头，首字节为 0x45）'}
                  </span>
                  {layerFilter !== 'ALL' && (
                    <button
                      type="button"
                      onClick={() => setLayerFilter('ALL')}
                      className="text-[11px] font-medium text-sky-700 hover:underline"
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
                        } ${isFocused ? 'ring-2 ring-slate-900/20' : 'opacity-90 hover:opacity-100'}`}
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
                  <div className="max-h-[340px] divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200 bg-white">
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
                            isActive ? 'bg-sky-50/85' : 'hover:bg-slate-50'
                          }`}
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                              <span className={`font-mono text-[11px] font-semibold ${LAYER_THEME[field.layer].text}`}>
                                {field.layer}
                              </span>
                              <span className="font-medium text-slate-900">{field.name}</span>
                              {isMutated && (
                                <span className="text-[11px] font-semibold text-amber-700">
                                  · 本跳已改写
                                </span>
                              )}
                            </div>
                            <p className="truncate font-mono text-xs tabular-nums text-slate-600">
                              {field.valueDisplay}
                            </p>
                          </div>
                          <span className="shrink-0 font-mono text-[11px] tabular-nums text-slate-400">
                            [{field.byteStart}..{byteEnd}]
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Active Field Bit-Level Deep Dive Card */}
                  {inspectedField && (
                    <div className={`rounded-lg border ${LAYER_THEME[inspectedField.layer].border} bg-slate-50/75 p-3`}>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs">
                          <span className={`font-mono font-semibold ${LAYER_THEME[inspectedField.layer].text}`}>
                            {inspectedField.layer}
                          </span>
                          <span className="font-semibold text-slate-900">{inspectedField.name}</span>
                          <span className="font-mono text-[11px] tabular-nums text-slate-500">
                            偏移 {inspectedField.byteStart} · 长度 {inspectedField.byteLength}B
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => importCurrentHopToSandbox(inspectedField.editableKey)}
                          className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-medium text-amber-800 transition-colors hover:bg-amber-100"
                        >
                          <Edit3 className="h-3 w-3" aria-hidden="true" />
                          带入沙盒修改此包
                        </button>
                      </div>

                      {inspectedField.bitDetail && (
                        <p className="mt-1.5 overflow-x-auto rounded border border-slate-200 bg-white px-2.5 py-1 font-mono text-[11px] tabular-nums text-emerald-700">
                          {inspectedField.bitDetail}
                        </p>
                      )}

                      <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                        {inspectedField.explanation}
                      </p>

                      {currentFrame.draft.kernelNote && (
                        <p className="mt-1.5 border-t border-slate-200 pt-1.5 text-[11px] text-sky-700">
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
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="mr-1 font-medium text-slate-600">一键构造实验包：</span>
              {currentFrame && (
                <button
                  type="button"
                  onClick={() => applySandboxPreset('from-hop')}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                >
                  <RotateCcw className="h-3 w-3" aria-hidden="true" />
                  同步当前跳
                </button>
              )}
              <button
                type="button"
                onClick={() => applySandboxPreset('ttl-zero')}
                className="rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-100"
              >
                TTL=0 超时丢包
              </button>
              <button
                type="button"
                onClick={() => applySandboxPreset('bad-checksum')}
                className="rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-100"
              >
                破坏 IPv4 校验和
              </button>
              <button
                type="button"
                onClick={() => applySandboxPreset('tcp-rst')}
                className="rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-medium text-amber-800 hover:bg-amber-100"
              >
                TCP RST 复位包
              </button>
              {mode === 'clash' ? (
                <>
                  <button
                    type="button"
                    onClick={() => applySandboxPreset('fakeip')}
                    className="rounded-md border border-violet-200 bg-violet-50 px-2.5 py-1 text-[11px] font-medium text-violet-700 hover:bg-violet-100"
                  >
                    Fake-IP 198.18.0.11
                  </button>
                  <button
                    type="button"
                    onClick={() => applySandboxPreset('anti-loop')}
                    className="rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-700 hover:bg-emerald-100"
                  >
                    防环路 Socket 出站
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => applySandboxPreset('subnet-10')}
                  className="rounded-md border border-sky-200 bg-sky-50 px-2.5 py-1 text-[11px] font-medium text-sky-700 hover:bg-sky-100"
                >
                  私网 10.0.0.5 静态路由
                </button>
              )}
            </div>
            <span className="text-[11px] text-slate-500">
              实时联动当前{mode === 'clash' ? '模式二 Clash 配置' : '模式一双网卡路由配置'}
            </span>
          </div>

          <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-12">
            <PacketEditor sandbox={sandbox} />
            <PacketVerdict sandbox={sandbox} />
          </div>
        </div>
      )}
    </section>
  );
}
