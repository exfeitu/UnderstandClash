import type { HopByteComparison } from '../../../simulation/lifecycle3d/inspection/hopByteDiff';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Network,
  RotateCcw,
  Sliders,
} from 'lucide-react';
import {
  encodeTcpFlagsByte,
  isValidIpv4,
  type TcpFlagSet,
} from '../../../simulation/packetEngine';
import {
  getEncapsulatedByteSlice,
  type ByteProvenanceItem,
  type LifecycleStage3D,
  type PacketIntervention,
} from '../../../simulation/packetLifecycle3d';
import type { HopActionStory } from '../../../simulation/lifecycle3d/inspection/hopActionStory';
import { HostRelayFlowDiagram } from './HostRelayFlowDiagram';

const TONE_TEXT: Record<ByteProvenanceItem['stampTone'], string> = {
  emerald: 'text-emerald-700',
  violet: 'text-indigo-700',
  sky: 'text-sky-700',
  teal: 'text-cyan-700',
  amber: 'text-amber-700',
  rose: 'text-rose-700',
};

const LAYER_DOT: Record<ByteProvenanceItem['layer'], string> = {
  L2: 'bg-cyan-500',
  L3: 'bg-sky-500',
  L4: 'bg-indigo-500',
  L7: 'bg-emerald-500',
};

interface ByteProvenanceDissectorPanelProps {
  comparison: HopByteComparison;
  currentStage: LifecycleStage3D;
  allStages?: LifecycleStage3D[];
  hopStory: HopActionStory;
  stageIndex: number;
  totalStages: number;
  onStepToStage: (idx: number) => void;
  byteProvenance: ByteProvenanceItem[];
  selectedFieldId: string | null;
  onSelectField: (id: string) => void;
  intervention: PacketIntervention;
  intervened: boolean;
  onUpdateIntervention: (patch: Partial<PacketIntervention>) => void;
  onToggleTcpFlag: (flag: keyof TcpFlagSet) => void;
  onResetIntervention: () => void;
}

export function ByteProvenanceDissectorPanel({
  currentStage,
  comparison,
  allStages = [],
  hopStory,
  stageIndex,
  totalStages,
  onStepToStage,
  byteProvenance,
  selectedFieldId,
  onSelectField,
  intervention,
  intervened,
  onUpdateIntervention,
  onToggleTcpFlag,
  onResetIntervention,
}: ByteProvenanceDissectorPanelProps) {
  const encap = getEncapsulatedByteSlice(currentStage);
  function fieldChange(field: ByteProvenanceItem) {
    const bytes = comparison.current.slice(field.byteStart, field.byteStart + field.byteLength);
    if (bytes.some(b => b.kind === 'changed')) return '本跳改写';
    if (bytes.some(b => b.kind === 'added')) return '本跳新增';
    return null;
  }
  const activeProv =
    byteProvenance.find((p) => p.id === selectedFieldId) ??
    byteProvenance.find(fieldChange) ??
    byteProvenance[0];

  const missingLayerLabels = encap.missingOuterLayers.map((l) =>
    l === 'L2' ? 'L2 MAC' : l === 'L3' ? 'L3 IP' : 'L4 TCP/UDP'
  );
  const isHostL4Decap = currentStage.id === 'pc-clash-inbound-l4';
  const isClashConn2Start = currentStage.id === 'pc-clash-tun-core' && !encap.presentLayers.L4;
  const isDecapDelivery =
    !isClashConn2Start &&
    currentStage.index > 0 &&
    !encap.presentLayers.L2 &&
    !encap.presentLayers.L3 &&
    !encap.presentLayers.L4;

  return (
    <div className="divide-y divide-slate-100">
      {/* Section 2: Mid-Flight Packet Mutation Controls */}
      <div className="space-y-3 p-3.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
            <Sliders className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
            <span>手工改包实验</span>
          </div>
          {intervened && (
            <button
              type="button"
              onClick={onResetIntervention}
              className="inline-flex items-center gap-1 text-xs font-medium text-sky-700 hover:underline"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              <span>还原默认</span>
            </button>
          )}
        </div>

        {/* TTL Control */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-600">IPv4 TTL 生存跳数</span>
            <span className="font-mono font-semibold text-sky-700">TTL = {intervention.ttl}</span>
          </div>
          <input
            type="range"
            aria-label="IPv4 TTL"
            min={0}
            max={64}
            value={intervention.ttl}
            onChange={(e) => onUpdateIntervention({ ttl: Number(e.target.value) })}
            className="w-full accent-sky-600"
          />
          <div className="flex flex-wrap gap-1">
            {[0, 1, 2, 3, 4, 64].map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => onUpdateIntervention({ ttl: v })}
                className={`rounded border px-2 py-0.5 font-mono text-[11px] font-medium transition-colors ${
                  intervention.ttl === v
                    ? 'border-sky-600 bg-sky-600 text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {v}
              </button>
            ))}
          </div>
        </div>

        {/* Checksum & L2 Strip Toggles */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => onUpdateIntervention({ corruptChecksum: !intervention.corruptChecksum })}
            className={`flex items-center justify-between rounded-md border px-2.5 py-2 text-xs transition-colors ${
              intervention.corruptChecksum
                ? 'border-rose-300 bg-rose-50 text-rose-900 font-semibold'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <span>校验和</span>
            <span className="font-mono text-[11px]">
              {intervention.corruptChecksum ? '损坏' : '正常'}
            </span>
          </button>

          <button
            type="button"
            onClick={() =>
              onUpdateIntervention({
                hasEthernetOverride:
                  intervention.hasEthernetOverride === 'force_raw_tun' ? 'auto' : 'force_raw_tun',
              })
            }
            className={`flex items-center justify-between rounded-md border px-2.5 py-2 text-xs transition-colors ${
              intervention.hasEthernetOverride === 'force_raw_tun'
                ? 'border-indigo-300 bg-indigo-50 text-indigo-900 font-semibold'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <span>L2 外壳</span>
            <span className="font-mono text-[11px]">
              {intervention.hasEthernetOverride === 'force_raw_tun' ? '裸 L3' : '自动'}
            </span>
          </button>
        </div>

        {/* Dst IP & TCP Flags */}
        <div className="space-y-2 text-xs">
          <label className="flex items-center justify-between gap-2">
            <span className="text-slate-600">目的 IPv4</span>
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={intervention.dstIp}
                onChange={(e) => onUpdateIntervention({ dstIp: e.target.value })}
                className={`h-8 w-36 rounded-md border bg-white px-2 font-mono text-xs focus:outline-none ${
                  isValidIpv4(intervention.dstIp)
                    ? 'border-slate-200 text-slate-900 focus:border-sky-500'
                    : 'border-rose-400 text-rose-700'
                }`}
              />
              {isValidIpv4(intervention.dstIp) ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden="true" />
              ) : (
                <AlertCircle className="h-4 w-4 text-rose-500" aria-hidden="true" />
              )}
            </div>
          </label>

          {intervention.protocol === 'TCP' && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-slate-600">
                TCP 标志{' '}
                <span className="font-mono text-[11px] text-slate-500">
                  0x{encodeTcpFlagsByte(intervention.tcpFlags).toString(16).padStart(2, '0')}
                </span>
              </span>
              <div className="flex flex-wrap gap-1">
                {(['syn', 'ack', 'psh', 'fin', 'rst'] as const).map((flag) => (
                  <button
                    key={flag}
                    type="button"
                    onClick={() => onToggleTcpFlag(flag)}
                    className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase transition-colors ${
                      intervention.tcpFlags[flag]
                        ? flag === 'rst'
                          ? 'border-rose-600 bg-rose-600 text-white'
                          : 'border-indigo-600 bg-indigo-600 text-white'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {flag}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Section 0: Calm Hop Explanation + Host Dual-Connection Path */}
      <div data-testid="hop-action-story-card" className="space-y-2.5 p-4">
        <div className="flex items-baseline justify-between gap-2">
          <div className="min-w-0 text-[13px] font-semibold text-slate-900">
            第 {stageIndex + 1}/{totalStages} 跳 · {hopStory.actor}
          </div>
          <span
            className={`shrink-0 text-[11px] font-semibold ${
              hopStory.category === 'dropped'
                ? 'text-rose-700'
                : hopStory.isMajorRewrite
                  ? 'text-amber-700'
                  : 'text-slate-500'
            }`}
          >
            {hopStory.actionBadge}
          </span>
        </div>

        <p
          className={`rounded-lg px-3 py-2 text-xs leading-relaxed ${
            hopStory.category === 'dropped'
              ? 'bg-rose-50/90 text-rose-950'
              : hopStory.isMajorRewrite
                ? 'bg-amber-50/70 text-slate-800'
                : 'bg-slate-50 text-slate-700'
          }`}
        >
          {hopStory.whatHappened}
        </p>

        {hopStory.changes.length > 0 ? (
          <div className="space-y-0.5">
            {hopStory.changes.map((c) => {
              const interactive = Boolean(c.fieldId);
              return (
                <button
                  key={c.id}
                  type="button"
                  disabled={!interactive}
                  onClick={() => c.fieldId && onSelectField(c.fieldId)}
                  className={`flex w-full flex-wrap items-center gap-1.5 rounded px-1 py-0.5 text-left font-mono text-[11px] tabular-nums transition-colors ${
                    interactive ? 'cursor-pointer hover:bg-slate-50' : 'cursor-default'
                  }`}
                >
                  <span className="font-semibold text-slate-700">{c.label}</span>
                  <span className="text-slate-400 line-through">{c.before}</span>
                  <ArrowRight className="h-2.5 w-2.5 shrink-0 text-amber-600" aria-hidden="true" />
                  <span className="font-semibold text-slate-950">{c.after}</span>
                </button>
              );
            })}
          </div>
        ) : (
          hopStory.unchangedNote && (
            <p className="text-[11px] text-slate-500">{hopStory.unchangedNote}</p>
          )
        )}

        {allStages.length > 0 && currentStage.connectionLeg !== undefined && (
          <HostRelayFlowDiagram
            stages={allStages}
            currentStageIndex={stageIndex}
            onStepToStage={onStepToStage}
          />
        )}
      </div>

      {/* Section 1: Wire-Level Clickable Hex Bytes + Selected Field Attribution */}
      <div className="space-y-3 p-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
              <Network className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
              <span>
                {encap.presentLayers.L2
                  ? '原始字节帧'
                  : isDecapDelivery
                    ? '已解封 L7 载荷字节'
                    : isHostL4Decap
                      ? '已剥离 L3 · 露出 L4+L7 字节'
                      : '当前已封装字节'}
              </span>
              <span className="font-mono text-[11px] font-normal tabular-nums text-slate-500">
                {encap.bytes.length} B
              </span>
            </div>
            <div className="flex items-center gap-2 font-mono text-[10px]">
              {(['L2', 'L3', 'L4', 'L7'] as const).map((layer) => {
                const present = encap.presentLayers[layer];
                return (
                  <span
                    key={layer}
                    className={`inline-flex items-center gap-1 ${
                      present ? 'font-medium text-slate-700' : 'text-slate-300 line-through'
                    }`}
                    title={
                      present
                        ? `${layer} 已存在`
                        : isDecapDelivery || (isHostL4Decap && layer === 'L3')
                          ? `${layer} 已被拆封剥离`
                          : `${layer} 本跳尚未封装`
                    }
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${present ? LAYER_DOT[layer] : 'bg-slate-200'}`}
                      aria-hidden="true"
                    />
                    {layer}
                  </span>
                );
              })}
            </div>
          </div>

          {missingLayerLabels.length > 0 && (
            <p className="text-[11px] text-slate-500">
              {isHostL4Decap
                ? '已剥离 20B L3 首部，正在核对 L4 目的端口交付给 Clash。'
                : isClashConn2Start
                  ? `连接 ② 刚在 L7 生成新载荷，尚未封装 ${missingLayerLabels.join(' / ')}。`
                  : isDecapDelivery
                    ? '外层首部已逐层剥离，当前仅剩还原后的纯 L7 应用载荷。'
                    : `尚未封装 ${missingLayerLabels.join(' / ')} 首部，后续跳将逐层向前追加。`}
            </p>
          )}
        </div>

        {/* Active Byte Attribution Spotlight */}
        {activeProv && (
          <div className="space-y-1.5 rounded-md bg-sky-50/70 p-2.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <div className="flex items-center gap-1.5">
                <span className={`h-2 w-2 rounded-full ${LAYER_DOT[activeProv.layer]}`} />
                <span className="font-semibold text-slate-900">
                  {activeProv.layer} · {activeProv.name}
                </span>
                <span className="font-mono text-[11px] text-slate-500">
                  [{activeProv.byteStart}..{activeProv.byteStart + activeProv.byteLength - 1}]
                </span>
              </div>
              <div className="flex items-center gap-2 text-[11px]">
                <span className="font-semibold text-amber-700">{fieldChange(activeProv)}</span>
                <span className={`font-medium ${TONE_TEXT[activeProv.stampTone]}`}>
                  {activeProv.stampBadge}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap gap-x-4 gap-y-0.5 text-[11px]">
              <div>
                <span className="text-slate-500">值：</span>
                <span className="font-mono font-medium text-slate-900">
                  {activeProv.valueDisplay}
                </span>
                <span className="ml-1 font-mono text-[10px] text-slate-500">
                  ({activeProv.hexSnippet})
                </span>
              </div>
              <div>
                <span className="text-slate-500">来源：</span>
                <span className="font-medium text-slate-800">{activeProv.stampedBy}</span>
              </div>
            </div>

            <p className="text-[11px] leading-relaxed text-slate-600">{activeProv.purpose}</p>
          </div>
        )}

        {/* Provenance Field List */}
        <div className="max-h-[175px] divide-y divide-slate-100 overflow-y-auto rounded-md border border-slate-200 bg-white">
          {byteProvenance.map((p) => {
            const selected = activeProv?.id === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => onSelectField(p.id)}
                className={`flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left text-[11px] transition-colors ${
                  selected ? 'bg-sky-50/90' : 'hover:bg-slate-50'
                }`}
              >
                <div className="flex min-w-0 items-center gap-1.5">
                  <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${LAYER_DOT[p.layer]}`} />
                  <span className="font-mono text-[10px] text-slate-500">{p.layer}</span>
                  <span className="truncate font-medium text-slate-900">{p.name}</span>
                  <span className="truncate font-mono text-[10px] text-slate-500">
                    {p.valueDisplay}
                  </span>
                </div>
                <div className="flex shrink-0 items-center gap-1.5 text-[10px]">
                  <span className="font-semibold text-amber-700">{fieldChange(p)}</span>
                  <span className={`font-medium ${TONE_TEXT[p.stampTone]}`}>{p.stampBadge}</span>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
