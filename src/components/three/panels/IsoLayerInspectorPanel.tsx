import { useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Binary,
  ChevronLeft,
  ChevronRight,
  Lock,
  Radio,
  ShieldAlert,
} from 'lucide-react';
import { formatByteAsCharToken } from '../../../simulation/packetEngine';
import type {
  IsoLayerCode,
  IsoLayerRow,
  IsoPacketSnapshot,
} from '../../../simulation/lifecycle3d/inspection/isoLayerView';
import type { HopActionStory } from '../../../simulation/lifecycle3d/inspection/hopActionStory';
import type { LifecycleStage3D } from '../../../simulation/lifecycle3d/types';
import { HostRelayFlowDiagram } from './HostRelayFlowDiagram';

interface IsoLayerInspectorPanelProps {
  snapshot: IsoPacketSnapshot;
  allStages?: LifecycleStage3D[];
  hopStory: HopActionStory;
  selectedLayer: IsoLayerCode | null;
  onSelectLayer: (code: IsoLayerCode) => void;
  stageIndex: number;
  totalStages: number;
  onStepToStage: (idx: number) => void;
  onOpenBytesTab: () => void;
}

function statusTextClass(row: IsoLayerRow): string {
  switch (row.status) {
    case 'dropped':
      return 'text-rose-700 font-semibold';
    case 'modified':
      return 'text-amber-700 font-semibold';
    case 'encapsulating':
      return 'text-emerald-700 font-semibold';
    case 'decapsulating':
      return 'text-sky-700 font-semibold';
    case 'inspected':
      return 'text-slate-700 font-medium';
    case 'sealed':
      return 'text-slate-400 font-medium';
    case 'absent':
      return row.isTunRawL3Skip ? 'text-indigo-600 font-medium' : 'text-slate-400';
  }
}

export function IsoLayerInspectorPanel({
  snapshot,
  allStages = [],
  hopStory,
  selectedLayer,
  onSelectLayer,
  stageIndex,
  totalStages,
  onStepToStage,
  onOpenBytesTab,
}: IsoLayerInspectorPanelProps) {
  const [byteDisplayMode, setByteDisplayMode] = useState<'dual' | 'hex' | 'ascii'>('dual');
  const effectiveSelected: IsoLayerCode = selectedLayer ?? snapshot.activeIsoCode;
  const currentStage = allStages[stageIndex];

  return (
    <div data-testid="iso-layer-inspector" className="divide-y divide-slate-100">
      {/* Section 1: Calm Hop Summary + Story + Host Relay Path */}
      <div className="space-y-3 p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[13px] font-semibold text-slate-900">
              {snapshot.flowDirection === 'encapsulate' && (
                <ArrowDown className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
              )}
              {snapshot.flowDirection === 'decapsulate' && (
                <ArrowUp className="h-3.5 w-3.5 shrink-0 text-sky-600" aria-hidden="true" />
              )}
              {snapshot.flowDirection === 'dropped' && (
                <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-rose-600" aria-hidden="true" />
              )}
              <span className="truncate">
                第 {stageIndex + 1}/{totalStages} 跳 · {snapshot.deviceName}
              </span>
            </div>
            <p className="mt-0.5 text-[11px] text-slate-500">
              {hopStory.actor} · {hopStory.actionBadge}
            </p>
          </div>
          <div className="shrink-0 text-right font-mono tabular-nums">
            <div className="text-xs font-semibold text-slate-900">{snapshot.totalWireBytes} B</div>
            <div className="text-[10px] text-slate-400">{snapshot.totalWireBits} bits</div>
          </div>
        </div>

        {/* Clean unboxed narrative explaining what happened at this hop */}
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

        {allStages.length > 0 && currentStage?.connectionLeg !== undefined && (
          <HostRelayFlowDiagram
            stages={allStages}
            currentStageIndex={stageIndex}
            onStepToStage={onStepToStage}
          />
        )}

        {/* Quiet inline field diffs vs previous hop */}
        {snapshot.diffsFromPrev.length > 0 && (
          <div className="space-y-1 pt-0.5">
            <div className="text-[11px] font-medium text-slate-500">对比上一跳改动</div>
            <div className="space-y-0.5">
              {snapshot.diffsFromPrev.map((d, i) => (
                <div
                  key={`${d.layer}-${d.fieldLabel}-${i}`}
                  className="flex flex-wrap items-center gap-1.5 font-mono text-[11px] tabular-nums"
                >
                  <span className="font-semibold text-slate-700">
                    {d.layer} {d.fieldLabel}
                  </span>
                  <span className="text-slate-400 line-through">{d.before}</span>
                  <ArrowRight className="h-3 w-3 shrink-0 text-amber-600" aria-hidden="true" />
                  <span className="font-semibold text-slate-950">{d.after}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Section 2: Clean ISO/OSI 7-Layer Stack (L7 -> L1) */}
      <div className="space-y-2.5 p-4">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold text-slate-900">OSI 七层协议栈</h3>
          <span className="text-[11px] text-slate-400">点击任意层展开详情</span>
        </div>

        <div className="space-y-1.5">
          {snapshot.layers.map((row) => {
            const isSelected = effectiveSelected === row.code;
            const showBoundaryAboveThisRow =
              snapshot.deviceMaxIsoRank < 7 && row.number === snapshot.deviceMaxIsoRank;

            return (
              <div key={row.code}>
                {showBoundaryAboveThisRow && (
                  <div
                    data-testid="iso-device-boundary"
                    className="my-2 flex items-center gap-2 text-[10px] font-medium text-amber-800"
                  >
                    <span className="h-px flex-1 border-t border-dashed border-amber-300" />
                    <span className="shrink-0">
                      L{snapshot.deviceMaxIsoRank + 1}~L7 密封透传 · L1~L{snapshot.deviceMaxIsoRank} 拆封处理
                    </span>
                    <span className="h-px flex-1 border-t border-dashed border-amber-300" />
                  </div>
                )}

                <div
                  data-testid={`iso-layer-row-${row.code}`}
                  className={`overflow-hidden rounded-lg border transition-colors ${
                    row.status === 'dropped'
                      ? 'border-rose-300 bg-rose-50/60'
                      : isSelected
                        ? 'border-slate-300 bg-white shadow-2xs'
                        : row.isActiveNow
                          ? 'border-sky-200 bg-sky-50/40'
                          : !row.present && !row.isTunRawL3Skip
                            ? 'border-slate-100 bg-slate-50/40'
                            : 'border-slate-200/70 bg-white hover:border-slate-300'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectLayer(row.code)}
                    className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <div
                        className="flex h-6 w-7 shrink-0 items-center justify-center rounded font-mono text-[11px] font-bold text-white"
                        style={{
                          backgroundColor:
                            row.status === 'dropped'
                              ? '#e11d48'
                              : !row.present && !row.isTunRawL3Skip
                                ? '#cbd5e1'
                                : row.accentHex,
                        }}
                      >
                        {row.code}
                      </div>

                      <div className="min-w-0">
                        <div className="flex items-baseline gap-1.5">
                          <span
                            className={`text-xs font-semibold ${
                              !row.present && !row.isTunRawL3Skip ? 'text-slate-400' : 'text-slate-900'
                            }`}
                          >
                            {row.nameZh}
                          </span>
                          {row.present && row.byteLength > 0 && row.code !== 'L1' && (
                            <span className="font-mono text-[10px] tabular-nums text-slate-400">
                              {row.byteLength}B
                            </span>
                          )}
                        </div>
                        <div
                          className={`truncate font-mono text-[11px] tabular-nums ${
                            row.status === 'sealed'
                              ? 'text-slate-400'
                              : !row.present && !row.isTunRawL3Skip
                                ? 'text-slate-400'
                                : 'text-slate-600'
                          }`}
                        >
                          {row.summary}
                        </div>
                      </div>
                    </div>

                    <span
                      className={`inline-flex shrink-0 items-center gap-1 text-[11px] ${statusTextClass(
                        row
                      )}`}
                    >
                      {row.status === 'sealed' && (
                        <Lock className="h-3 w-3" aria-hidden="true" />
                      )}
                      <span>{row.statusLabel}</span>
                    </span>
                  </button>

                  {/* Expanded Layer Anatomy: Live Fields, Diffs, L1 Bits, and Hex Slice */}
                  {isSelected && (
                    <div className="space-y-2.5 border-t border-slate-100 bg-slate-50/60 px-3 py-2.5 text-[11px]">
                      <div className="flex flex-wrap items-center justify-between gap-1 text-[10px] text-slate-500">
                        <span>
                          ISO {row.code} {row.nameEn} · 对应 TCP/IP {row.tcpIpLayer}
                        </span>
                        <span className="font-mono">
                          {row.deviceCanOpen
                            ? `${snapshot.deviceName} 可读写此层`
                            : `${snapshot.deviceName} 盲视透传`}
                        </span>
                      </div>

                      <p className="leading-relaxed text-slate-700">{row.deviceActionNote}</p>

                      {/* Real Header Fields for this ISO Layer */}
                      {row.fields.length > 0 && (
                        <div className="divide-y divide-slate-200/70 rounded border border-slate-200 bg-white">
                          {row.fields.map((f) => (
                            <div
                              key={f.id}
                              className={`flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 ${
                                f.changed ? 'bg-amber-50/70' : ''
                              }`}
                            >
                              <span className="text-slate-600">{f.label}</span>
                              <div className="flex items-center gap-1.5 font-mono text-[11px] tabular-nums">
                                {f.prevValue && (
                                  <>
                                    <span className="text-slate-400 line-through">
                                      {f.prevValue}
                                    </span>
                                    <ArrowRight
                                      className="h-3 w-3 text-amber-600"
                                      aria-hidden="true"
                                    />
                                  </>
                                )}
                                <span
                                  className={
                                    f.changed
                                      ? 'font-semibold text-amber-900'
                                      : 'font-medium text-slate-900'
                                  }
                                >
                                  {f.value}
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* L1 Physical Layer Real Binary Bitstream Preview */}
                      {row.code === 'L1' && row.l1BitsPreview && (
                        <div className="space-y-1 rounded border border-amber-200 bg-amber-50/50 p-2">
                          <div className="flex items-center gap-1.5 text-[10px] font-semibold text-amber-900">
                            <Radio className="h-3 w-3 text-amber-700" aria-hidden="true" />
                            <span>物理层比特流前导 (前 6 字节二进制 0/1 序列)</span>
                          </div>
                          <div className="break-all font-mono text-[10px] leading-relaxed text-slate-800 tabular-nums">
                            {row.l1BitsPreview} …
                          </div>
                        </div>
                      )}

                      {/* Hex / ASCII Byte Preview for L2..L7 */}
                      {row.code !== 'L1' && row.hexBytes.length > 0 && (
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center justify-between gap-1.5 text-[10px] text-slate-500">
                            <span>
                              本层原始字节 (偏移 [{row.byteStart}..{row.byteStart + row.byteLength - 1}])
                            </span>
                            <div className="flex items-center gap-2">
                              <div
                                role="group"
                                aria-label="本层字节显示格式"
                                className="inline-flex items-center rounded border border-slate-200 bg-slate-100 p-0.5 text-[10px]"
                              >
                                {(
                                  [
                                    { id: 'dual', label: '对照' },
                                    { id: 'hex', label: 'Hex' },
                                    { id: 'ascii', label: '字符' },
                                  ] as const
                                ).map((opt) => (
                                  <button
                                    key={opt.id}
                                    type="button"
                                    aria-pressed={byteDisplayMode === opt.id}
                                    onClick={() => setByteDisplayMode(opt.id)}
                                    className={`rounded px-1.5 py-0.5 font-medium transition-colors ${
                                      byteDisplayMode === opt.id
                                        ? 'bg-white text-slate-900 shadow-2xs'
                                        : 'text-slate-500 hover:text-slate-800'
                                    }`}
                                  >
                                    {opt.label}
                                  </button>
                                ))}
                              </div>
                              <button
                                type="button"
                                onClick={onOpenBytesTab}
                                className="inline-flex items-center gap-1 font-medium text-sky-700 hover:underline"
                              >
                                <Binary className="h-3 w-3" aria-hidden="true" />
                                <span>完整字节与改包</span>
                              </button>
                            </div>
                          </div>
                          <div className="flex flex-wrap gap-1 rounded border border-slate-200 bg-white p-1.5 font-mono text-[10px] text-slate-700 tabular-nums">
                            {row.hexBytes.map((hex, i) => {
                              const token = formatByteAsCharToken(parseInt(hex, 16));
                              const toneCls =
                                byteDisplayMode !== 'hex'
                                  ? token.kind === 'binary'
                                    ? 'text-slate-400'
                                    : token.kind === 'control'
                                      ? 'text-amber-700'
                                      : token.kind === 'space'
                                        ? 'text-slate-400'
                                        : 'text-slate-900 font-semibold'
                                  : '';
                              return (
                                <span
                                  key={`${row.code}-hex-${i}`}
                                  title={`0x${hex} · ${token.description}`}
                                  className={`rounded bg-slate-100 text-center ${
                                    byteDisplayMode === 'dual'
                                      ? 'inline-flex min-w-[24px] flex-col items-center px-1 py-0.5 leading-tight'
                                      : `min-w-[22px] px-1 py-0.5 ${toneCls}`
                                  }`}
                                >
                                  {byteDisplayMode === 'hex' ? (
                                    hex
                                  ) : byteDisplayMode === 'ascii' ? (
                                    token.label
                                  ) : (
                                    <>
                                      <span className="text-[8px] font-normal text-slate-500">
                                        {hex}
                                      </span>
                                      <span className={`text-[10px] ${toneCls}`}>
                                        {token.label}
                                      </span>
                                    </>
                                  )}
                                </span>
                              );
                            })}
                            {row.byteLength > row.hexBytes.length && (
                              <span className="px-1 py-0.5 text-slate-400">
                                +{row.byteLength - row.hexBytes.length}B
                              </span>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Section 3: Quick Step Controls inside ISO Panel so user can watch layers morph hop-by-hop */}
      <div className="flex items-center justify-between gap-2 bg-slate-50/70 p-3">
        <button
          type="button"
          disabled={stageIndex <= 0}
          onClick={() => onStepToStage(Math.max(0, stageIndex - 1))}
          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45"
        >
          <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>上一跳</span>
        </button>
        <span className="font-mono text-[11px] text-slate-600 tabular-nums">
          Hop {stageIndex + 1} / {totalStages}
        </span>
        <button
          type="button"
          disabled={stageIndex >= totalStages - 1}
          onClick={() => onStepToStage(Math.min(totalStages - 1, stageIndex + 1))}
          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45"
        >
          <span>下一跳</span>
          <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
