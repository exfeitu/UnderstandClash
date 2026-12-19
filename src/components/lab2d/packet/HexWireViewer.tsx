import { useMemo } from 'react';
import { Binary } from 'lucide-react';
import {
  byteToAscii,
  byteToHex,
  type EncodedPacketFrame,
  type PacketField,
  type PacketLayerId,
} from '../../../simulation/packetEngine';

export const LAYER_THEME: Record<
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
    barBg: 'bg-teal-50 border-teal-200 text-teal-800',
    text: 'text-teal-700',
    byteBg: 'bg-teal-50 text-teal-800 hover:bg-teal-100',
    byteActive: 'bg-teal-600 text-white font-bold ring-1 ring-teal-300',
    border: 'border-teal-200',
  },
  L3: {
    label: 'L3 IPv4 网络层',
    barBg: 'bg-sky-50 border-sky-200 text-sky-800',
    text: 'text-sky-700',
    byteBg: 'bg-sky-50 text-sky-800 hover:bg-sky-100',
    byteActive: 'bg-sky-600 text-white font-bold ring-1 ring-sky-300',
    border: 'border-sky-200',
  },
  L4: {
    label: 'L4 传输层',
    barBg: 'bg-violet-50 border-violet-200 text-violet-800',
    text: 'text-violet-700',
    byteBg: 'bg-violet-50 text-violet-800 hover:bg-violet-100',
    byteActive: 'bg-violet-600 text-white font-bold ring-1 ring-violet-300',
    border: 'border-violet-200',
  },
  L7: {
    label: 'L7 应用载荷',
    barBg: 'bg-emerald-50 border-emerald-200 text-emerald-800',
    text: 'text-emerald-700',
    byteBg: 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100',
    byteActive: 'bg-emerald-600 text-white font-bold ring-1 ring-emerald-300',
    border: 'border-emerald-200',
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

interface HexWireViewerProps {
  frame: EncodedPacketFrame;
  activeFieldId: string | null;
  selectedByteIndex: number | null;
  onHoverField: (fieldId: string | null) => void;
  onSelectByte: (byteIndex: number, owningField: PacketField | null) => void;
  compact?: boolean;
}

export function HexWireViewer({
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
    <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2 text-[11px]">
        <div className="flex items-center gap-2 font-medium text-slate-800">
          <Binary className="h-3.5 w-3.5 text-sky-600" aria-hidden="true" />
          <span>原始线缆字节流 (Hex + ASCII · {frame.bytes.length} Bytes)</span>
        </div>
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-slate-500">
          {frame.layers.map((layer) => (
            <span key={layer.id} className={`inline-flex items-center gap-1 ${LAYER_THEME[layer.id].text}`}>
              <span className="font-mono font-semibold">{layer.id}</span>
              <span className="text-slate-500">{layer.byteLength}B</span>
            </span>
          ))}
        </div>
      </div>

      {/* Synchronized 16-Byte Hex + ASCII Dump */}
      <div className={`overflow-x-auto bg-[#FAFCFF] px-2.5 py-2 font-mono tabular-nums ${compact ? 'text-[11px]' : 'text-xs'}`}>
        <div className="min-w-[540px] space-y-0.5">
          {/* Column Header */}
          <div className="flex items-center gap-2 border-b border-slate-200 pb-1 text-[10px] text-slate-500">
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
                <span className="w-10 shrink-0 select-none text-[11px] text-slate-400">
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
                <div className="flex w-[128px] shrink-0 items-center border-l border-slate-200 pl-2">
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
                              ? 'text-slate-800 hover:text-sky-700'
                              : 'text-slate-300'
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
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-[11px] tabular-nums text-slate-600">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
          <span className="text-slate-500">
            选中字节偏移 <strong className="text-slate-900">0x{inspectedByteIndex.toString(16).toUpperCase().padStart(2, '0')}</strong> ({inspectedByteIndex})
          </span>
          <span className="text-slate-300" aria-hidden="true">·</span>
          <span>
            Hex <strong className="text-sky-700">0x{byteToHex(inspectedByte)}</strong>
          </span>
          <span className="text-slate-300" aria-hidden="true">·</span>
          <span>
            Dec <strong className="text-slate-900">{inspectedByte}</strong>
          </span>
          <span className="text-slate-300" aria-hidden="true">·</span>
          <span>
            Bin <strong className="text-emerald-700">{formatBinaryByte(inspectedByte)}</strong>
          </span>
          <span className="text-slate-300" aria-hidden="true">·</span>
          <span>
            ASCII <strong className="text-amber-700">{byteToAscii(inspectedByte)}</strong>
          </span>
        </div>
        <span className="font-sans text-[11px] text-slate-500">
          点击任意字节或左侧字段即可双向高亮定位
        </span>
      </div>
    </div>
  );
}
