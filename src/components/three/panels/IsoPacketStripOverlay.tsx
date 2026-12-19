import { useState } from 'react';
import { ChevronDown, ChevronUp, HelpCircle, Lock, ShieldAlert } from 'lucide-react';
import type {
  IsoLayerCode,
  IsoPacketSnapshot,
  IsoWireSegment,
} from '../../../simulation/lifecycle3d/inspection/isoLayerView';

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
  onSelectLayer,
  spatialHint,
}: IsoPacketStripOverlayProps) {
  const [collapsed, setCollapsed] = useState(false);

  if (collapsed) {
    return (
      <div className="pointer-events-none absolute bottom-3 left-1/2 z-10 -translate-x-1/2">
        <button
          type="button"
          onClick={() => setCollapsed(false)}
          className="pointer-events-auto inline-flex items-center gap-2 rounded-full border border-slate-200/90 bg-white/90 px-3.5 py-1.5 text-xs font-medium text-slate-700 shadow-sm backdrop-blur-md transition-colors hover:bg-white hover:text-slate-950"
        >
          <span>
            {snapshot.deviceName} · {snapshot.activeIsoCode} · {snapshot.totalWireBytes} B
          </span>
          <ChevronUp className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
        </button>
      </div>
    );
  }

  const isDecap = snapshot.flowDirection === 'decapsulate' && snapshot.stageIndex > 0;

  return (
    <div
      data-testid="iso-viewport-strip"
      className="pointer-events-none absolute inset-x-3 bottom-3 z-10 flex justify-center"
    >
      <div className="pointer-events-auto flex w-full max-w-[740px] flex-col gap-1.5 rounded-xl border border-slate-200/80 bg-white/92 px-3 py-2 shadow-sm backdrop-blur-md">
        {/* Quiet 1-line summary: Device · Layer · Size + Help tooltip + Collapse */}
        <div className="flex items-center justify-between gap-2 text-xs">
          <div className="flex min-w-0 items-center gap-1.5">
            {snapshot.isDropped && (
              <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-rose-600" aria-hidden="true" />
            )}
            <span className="truncate font-semibold text-slate-900">{snapshot.deviceName}</span>
            <span className="text-slate-300" aria-hidden="true">
              ·
            </span>
            <span className="truncate text-slate-600">{snapshot.activePduHeadline}</span>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <span className="font-mono text-[11px] font-medium tabular-nums text-slate-500">
              {snapshot.totalWireBytes} B
            </span>
            <span
              title={spatialHint}
              aria-label={spatialHint}
              className="hidden h-5 w-5 cursor-help items-center justify-center rounded text-slate-400 hover:bg-slate-100 hover:text-slate-600 sm:inline-flex"
            >
              <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <button
              type="button"
              onClick={() => setCollapsed(true)}
              title="收起底部封装条"
              aria-label="收起底部封装条"
              className="inline-flex h-5 w-5 items-center justify-center rounded text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
            >
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Slim single-row clickable OSI segments */}
        <div className="grid grid-cols-5 gap-1 sm:flex sm:items-stretch">
          {snapshot.wireSegments.map((seg) => {
            const isSelected = selectedIsoLayer === seg.targetIsoCode;
            const statusText = segmentStatusText(seg, isDecap);
            return (
              <button
                key={seg.id}
                type="button"
                onClick={() => onSelectLayer(seg.targetIsoCode)}
                title={`${seg.label} (${seg.pdu}) · ${seg.headline}`}
                className={`relative flex min-w-0 flex-1 items-center justify-between gap-1 overflow-hidden rounded-md border px-2 py-1 text-left transition-colors ${
                  seg.isDropped
                    ? 'border-rose-300 bg-rose-50/90 text-rose-950'
                    : seg.isActive
                      ? 'border-sky-400 bg-sky-50/90 text-slate-950'
                      : seg.isChanged
                        ? 'border-amber-300 bg-amber-50/80 text-slate-950'
                        : seg.isNew
                          ? 'border-emerald-300 bg-emerald-50/80 text-slate-950'
                          : !seg.present
                            ? 'border-dashed border-slate-200 bg-slate-50/60 text-slate-400'
                            : 'border-slate-200/80 bg-white/90 text-slate-700 hover:border-slate-300'
                } ${isSelected ? 'ring-1 ring-slate-900' : ''} ${
                  seg.id === 'FCS' ? 'hidden sm:flex sm:max-w-[72px] sm:flex-none' : ''
                }`}
              >
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 top-0 h-[2px]"
                  style={{
                    backgroundColor: seg.isDropped
                      ? '#e11d48'
                      : !seg.present && !seg.isTunSkip
                        ? 'transparent'
                        : seg.accentHex,
                  }}
                />
                <span className="truncate font-mono text-[10px] font-semibold">
                  {seg.shortLabel}
                </span>
                <span className="inline-flex shrink-0 items-center gap-0.5 font-mono text-[10px] opacity-75">
                  {seg.isSealed && <Lock className="h-2.5 w-2.5" aria-hidden="true" />}
                  <span className="hidden sm:inline">{statusText}</span>
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
