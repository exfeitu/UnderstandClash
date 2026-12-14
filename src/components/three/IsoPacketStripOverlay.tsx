import { useState } from 'react';
import { ChevronDown, ChevronUp, Layers, Lock, ShieldAlert } from 'lucide-react';
import type {
  IsoLayerCode,
  IsoPacketSnapshot,
  IsoWireSegment,
} from '../../simulation/lifecycle3d/isoLayerView';

interface IsoPacketStripOverlayProps {
  snapshot: IsoPacketSnapshot;
  selectedIsoLayer: IsoLayerCode | null;
  isoPanelOpen: boolean;
  onSelectLayer: (code: IsoLayerCode) => void;
  onOpenIsoPanel: () => void;
  spatialHint: string;
}

function segmentStatusText(seg: IsoWireSegment, isDecap: boolean): string {
  if (seg.isDropped) return '拦截';
  if (seg.isTunSkip) return '无L2';
  if (!seg.present) return isDecap ? '已拆' : '未封';
  if (seg.isSealed) return '密封';
  if (seg.isChanged) return '改写';
  if (seg.isNew) return '新增';
  if (seg.isActive) return '当前';
  return '已封';
}

export function IsoPacketStripOverlay({
  snapshot,
  selectedIsoLayer,
  isoPanelOpen,
  onSelectLayer,
  onOpenIsoPanel,
  spatialHint,
}: IsoPacketStripOverlayProps) {
  const [collapsed, setCollapsed] = useState(false);

  if (collapsed) {
    return (
      <div className="pointer-events-none absolute inset-x-3 bottom-2.5 z-10 flex items-end justify-between gap-2">
        <div className="hidden text-[11px] text-slate-500 sm:block">{spatialHint}</div>
        <button
          type="button"
          onClick={() => setCollapsed(false)}
          className="pointer-events-auto inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white/95 px-2.5 py-1.5 text-xs font-medium text-slate-800 shadow-xs transition-colors hover:bg-slate-50"
        >
          <Layers className="h-3.5 w-3.5 text-sky-600" aria-hidden="true" />
          <span>ISO 封装条 · {snapshot.activeIsoCode}</span>
          <ChevronUp className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
        </button>
      </div>
    );
  }

  const topDiff = snapshot.diffsFromPrev[0];

  return (
    <div
      data-testid="iso-viewport-strip"
      className="pointer-events-none absolute inset-x-2.5 bottom-2.5 z-10 flex flex-col gap-1"
    >
      <div className="pointer-events-auto rounded-lg border border-slate-200/95 bg-white/95 px-3 py-2 shadow-sm">
        {/* Strictly Single-Line Header Row: Active PDU + Compact Mutation + Byte Total + Collapse */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2 text-xs">
            <span className="inline-flex shrink-0 items-center gap-1.5 font-semibold text-slate-900">
              {snapshot.isDropped ? (
                <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-rose-600" aria-hidden="true" />
              ) : (
                <Layers className="h-3.5 w-3.5 shrink-0 text-sky-600" aria-hidden="true" />
              )}
              <span>{snapshot.activePduHeadline}</span>
            </span>
            <span className="hidden shrink-0 text-slate-300 sm:inline">|</span>
            {topDiff ? (
              <span className="hidden min-w-0 truncate font-mono text-[11px] font-medium text-amber-800 sm:inline tabular-nums">
                {topDiff.layer} {topDiff.fieldLabel}: {topDiff.before} → {topDiff.after}
              </span>
            ) : (
              <span className="hidden min-w-0 truncate text-[11px] text-slate-600 sm:inline">
                {snapshot.flowDirectionLabel}
              </span>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <span className="hidden font-mono text-[11px] font-medium text-slate-600 sm:inline tabular-nums">
              {snapshot.totalWireBytes} B ({snapshot.totalWireBits} bits)
            </span>
            {!isoPanelOpen && (
              <button
                type="button"
                onClick={onOpenIsoPanel}
                className="rounded border border-sky-200 bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-sky-800 transition-colors hover:bg-sky-100"
              >
                ISO 7层详解
              </button>
            )}
            <button
              type="button"
              onClick={() => setCollapsed(true)}
              title="收起底部 ISO 封装条"
              aria-label="收起底部 ISO 封装条"
              className="inline-flex h-6 w-6 items-center justify-center rounded text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
            >
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Live Nested Wire-Frame Anatomy Bar (Outer L1/L2 -> Inner L3 -> L4 -> L5-L7 -> FCS) */}
        <div className="mt-1.5 grid grid-cols-5 gap-1 sm:flex sm:items-stretch">
          {snapshot.wireSegments.map((seg) => {
            const isSelected = selectedIsoLayer === seg.targetIsoCode;
            const statusText = segmentStatusText(
              seg,
              snapshot.flowDirection === 'decapsulate' && snapshot.stageIndex > 0,
            );
            return (
              <button
                key={seg.id}
                type="button"
                onClick={() => onSelectLayer(seg.targetIsoCode)}
                title={`${seg.label} (${seg.pdu}) · ${seg.headline} · 点击展开该 ISO 层`}
                className={`group relative flex min-w-0 flex-1 flex-col justify-between overflow-hidden rounded border px-2 py-1 text-left transition-colors ${
                  seg.isDropped
                    ? 'border-rose-400 bg-rose-50 text-rose-950'
                    : seg.isActive
                      ? 'border-sky-500 bg-sky-50/90 text-slate-950 ring-1 ring-sky-400/50'
                      : seg.isChanged
                        ? 'border-amber-400 bg-amber-50/80 text-slate-950'
                        : seg.isNew
                          ? 'border-emerald-400 bg-emerald-50/80 text-slate-950'
                          : seg.isTunSkip
                            ? 'border-dashed border-indigo-300 bg-indigo-50/50 text-indigo-900'
                            : !seg.present
                              ? 'border-dashed border-slate-200 bg-slate-50/80 text-slate-400'
                              : seg.isSealed
                                ? 'border-slate-200 bg-slate-100/70 text-slate-600'
                                : 'border-slate-200 bg-white text-slate-800 hover:border-slate-300 hover:bg-slate-50'
                } ${isSelected ? 'ring-2 ring-slate-900' : ''} ${
                  seg.id === 'FCS' ? 'hidden sm:flex sm:max-w-[78px] sm:flex-none' : ''
                }`}
              >
                {/* Thin 2px top accent rule (no thick left border) */}
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 top-0 h-[2px]"
                  style={{
                    backgroundColor: seg.isDropped
                      ? '#e11d48'
                      : !seg.present && !seg.isTunSkip
                        ? '#cbd5e1'
                        : seg.accentHex,
                  }}
                />
                <div className="flex items-center justify-between gap-1 pt-0.5">
                  <span className="truncate font-mono text-[10px] font-bold">
                    {seg.shortLabel}
                  </span>
                  <span
                    className={`inline-flex shrink-0 items-center gap-0.5 text-[10px] font-semibold ${
                      seg.isDropped
                        ? 'text-rose-700'
                        : seg.isActive
                          ? 'text-sky-700'
                          : seg.isChanged
                            ? 'text-amber-700'
                            : seg.isNew
                              ? 'text-emerald-700'
                              : seg.isTunSkip
                                ? 'text-indigo-700'
                                : seg.isSealed
                                  ? 'text-slate-500'
                                  : 'text-slate-400'
                    }`}
                  >
                    {seg.isSealed && <Lock className="h-2.5 w-2.5" aria-hidden="true" />}
                    <span>{statusText}</span>
                  </span>
                </div>
                <div className="truncate font-mono text-[10px] tabular-nums opacity-85">
                  {seg.headline}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Subtle Spatial Controls Hint below the bar on larger screens */}
      <div className="hidden px-1 text-[10px] text-slate-500 xl:block">{spatialHint}</div>
    </div>
  );
}
