import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { HopByteComparison, HopByteDiff } from '../../../simulation/lifecycle3d/inspection/hopByteDiff';
import { ByteChangeTip } from './ByteChangeTip';
import { Binary } from 'lucide-react';
import { byteToAscii, byteToHex, formatByteAsCharToken } from '../../../simulation/packetEngine';
import {
  getEncapsulatedByteSlice,
  type ByteProvenanceItem,
  type LifecycleStage3D,
} from '../../../simulation/packetLifecycle3d';

const palette = {
  L2: 'bg-cyan-50 text-cyan-900 border-cyan-300',
  L3: 'bg-sky-50 text-sky-900 border-sky-300',
  L4: 'bg-indigo-50 text-indigo-900 border-indigo-300',
  L7: 'bg-emerald-50 text-emerald-900 border-emerald-300',
};

interface PacketBytesProps {
  stage: LifecycleStage3D;
  comparison: HopByteComparison;
  fields: ByteProvenanceItem[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onHover: (id: string | null) => void;
}

const columns = Array.from({ length: 16 }, (_, i) => i);
const formats = { dual: '对照', hex: 'HEX', ascii: 'ASCII' };

export function PacketBytes({ stage, comparison, fields, selectedId, onSelect, onHover }: PacketBytesProps) {
  const [format, setFormat] = useState<keyof typeof formats>('hex');
  const [tip, setTip] = useState<{ diff: HopByteDiff; anchor: HTMLElement } | null>(null);
  const [removedStage, setRemovedStage] = useState<LifecycleStage3D | null>(null);
  const { current, removed, initial } = comparison;
  const added = current.filter(c => c.kind === 'added').length;
  const changed = current.filter(c => c.kind === 'changed').length;
  const showRemoved = removedStage === stage && removed.length > 0;
  const matrix = useRef<HTMLDivElement>(null);
  const { bytes, sliceStart, presentLayers } = getEncapsulatedByteSlice(stage);
  const layers = stage.frame.layers.filter(l => presentLayers[l.id] && l.byteLength > 0);
  const names = {
    L2: '帧头',
    L3: stage.frame.draft.srcIp.includes(':') ? 'IPv6' : 'IPv4',
    L4: stage.frame.draft.protocol,
    L7: '载荷',
  };
  // Some header bytes (e.g. TCP window size) have no named provenance field.
  const cells = bytes.map((byte, i) => {
    const offset = i + sliceStart;
    const layer = layers.find(l => offset >= l.byteStart && offset < l.byteStart + l.byteLength);
    const field = fields.find(f => i >= f.byteStart && i < f.byteStart + f.byteLength);
    return { byte, i, layer, field, id: field?.id ?? 'offset-' + i };
  });
  const modified = (i: number) => current[i].kind === 'changed' || current[i].kind === 'added';
  const active = cells.find(c => c.id === selectedId)
    ?? cells.find(c => modified(c.i) && c.layer?.id === stage.activeLayer)
    ?? cells.find(c => modified(c.i))
    ?? cells.find(c => c.layer?.id === stage.activeLayer)
    ?? cells[0];
  const field = active?.field;
  const start = field?.byteStart ?? active?.i ?? 0;
  const length = field?.byteLength ?? 1;
  const selected = active?.id;

  useEffect(() => {
    if (!tip) return;
    const hide = () => { setTip(null); onHover(null); };
    window.addEventListener('scroll', hide, true);
    window.addEventListener('resize', hide);
    window.addEventListener('contextmenu', hide, true);
    window.addEventListener('blur', hide);
    return () => {
      window.removeEventListener('scroll', hide, true);
      window.removeEventListener('resize', hide);
      window.removeEventListener('contextmenu', hide, true);
      window.removeEventListener('blur', hide);
    };
  }, [tip, onHover]);

  function hover(diff: HopByteDiff, id?: string) {
    return {
      onMouseEnter: (e: React.MouseEvent<HTMLButtonElement>) => { onHover(id ?? null); setTip({ diff, anchor: e.currentTarget }); },
      onFocus: (e: React.FocusEvent<HTMLButtonElement>) => { onHover(id ?? null); setTip({ diff, anchor: e.currentTarget }); },
      onMouseLeave: () => { onHover(null); setTip(null); },
      onBlur: () => { onHover(null); setTip(null); },
    };
  }

  useLayoutEffect(() => {
    setTip(null);
  }, [stage, format, showRemoved]);

  useLayoutEffect(() => {
    const el = matrix.current;
    const cell = el?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!el || !cell) return;
    if (cell.offsetTop < el.scrollTop || cell.offsetTop + cell.offsetHeight > el.scrollTop + el.clientHeight) {
      el.scrollTop = Math.max(0, cell.offsetTop - 28);
    }
  }, [stage, selected, format]);

  return (
    <section data-testid="packet-bytes" className="journey-packet" onMouseLeave={() => onHover(null)}>
      {tip && <ByteChangeTip {...tip} />}
      <div className="flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 font-semibold text-slate-950">
          <Binary size={18} className="text-sky-700" />当前数据包
          <span className="font-mono text-sm text-slate-600">{bytes.length} B</span>
        </h2>
        <div className="flex rounded-lg bg-slate-100 p-0.5 text-xs" role="group" aria-label="字节显示">
          {(Object.keys(formats) as (keyof typeof formats)[]).map(key => (
            <button type="button" key={key} onClick={() => setFormat(key)} aria-pressed={format === key}
              className={`rounded-md px-3 py-1.5 font-medium ${format === key ? 'bg-white text-sky-800 shadow-sm' : 'text-slate-600 hover:text-slate-950'}`}>
              {formats[key]}
            </button>
          ))}
        </div>
      </div>

      <div className="flex gap-1.5" aria-label="当前已封装的层">
        {layers.map(l => {
          const first = cells[l.byteStart - sliceStart];
          return (
            <button key={l.id} type="button" onClick={() => first && onSelect(first.id)}
              style={{ flex: l.byteLength }}
              className={`min-w-fit whitespace-nowrap border-t-4 bg-transparent! py-1 text-left text-xs font-medium hover:text-blue-700 ${palette[l.id]} ${active?.layer?.id === l.id ? 'font-bold!' : ''}`}>
              {l.id} {names[l.id]} <span className="font-mono text-xs">{l.byteLength}B</span>
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600" data-testid="byte-summary">
        {initial ? '初始报文' : !added && !changed && !removed.length ? '与上一步逐字节相同' : (
          <>
            {added > 0 && <span className="rounded bg-teal-200 px-1.5 py-0.5 font-medium text-teal-900">新增 +{added} B</span>}
            {changed > 0 && <span className="rounded bg-amber-200 px-1.5 py-0.5 font-medium text-amber-950">改写 {changed} B</span>}
            {removed.length > 0 && (
              <button type="button" aria-expanded={showRemoved} onClick={() => {
                if (matrix.current) matrix.current.scrollTop = 0;
                setRemovedStage(showRemoved ? null : stage);
              }}
                className="rounded bg-rose-100 px-1.5 py-0.5 font-medium text-rose-800 hover:bg-rose-200">
                已移除 −{removed.length} B {showRemoved ? '▴' : '▾'}
              </button>
            )}
          </>
        )}
        <span className="ml-auto">悬停看变化 · 点击固定字段</span>
      </div>
      <div ref={matrix} data-testid="byte-matrix-grid" className="relative min-h-24 overflow-auto font-mono text-sm tabular-nums">
        {showRemoved && (
          <div className="mb-2 rounded-md bg-rose-50 p-2 text-rose-900">
            <p className="mb-1 font-sans text-xs">本步移除的字节 · 不计入当前包长</p>
            <div className="flex flex-wrap gap-1">
              {removed.map(diff => (
                <button key={diff.before!.offset} type="button" {...hover(diff)} data-change="removed"
                  className="rounded bg-rose-100 px-1.5 py-1 hover:bg-rose-200">
                  {byteToHex(diff.before!.value)}
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="grid min-w-[420px] items-center gap-y-1 text-center"
          style={{gridTemplateColumns: '44px repeat(16, minmax(0, 1fr))'}}>
          <span className="py-1 text-left text-xs text-slate-500" title="行列偏移均为十六进制，字段范围使用十进制">偏移</span>
          {columns.map(n => <span key={n} className="text-xs text-slate-400">{byteToHex(n)}</span>)}
          {Array.from({length: Math.ceil(bytes.length / 16)}, (_, row) => (
            <div key={row} className="contents">
              <span className="text-left text-xs text-slate-500">{(16 * row).toString(16).toUpperCase().padStart(4, '0')}</span>
              {cells.slice(row * 16, row * 16 + 16).map(({byte, i, id, layer}) => {
                const token = formatByteAsCharToken(byte);
                const diff = current[i];
                const color = diff.kind === 'changed' ? 'bg-amber-200 font-bold text-amber-950'
                  : diff.kind === 'added' ? 'bg-teal-200 font-semibold text-teal-950'
                  : 'bg-slate-100 text-slate-600';
                return (
                  <button type="button" key={i} onClick={() => onSelect(id)} aria-pressed={id === selected}
                    data-change={diff.kind} data-offset={i} {...hover(diff, id)}
                    aria-label={`偏移 ${i} · 0x${byteToHex(byte)} · ${diff.after?.field?.name ?? layer?.id ?? ''}`}
                    className={`mx-[2px] flex flex-col items-center justify-center rounded-[5px] py-2 leading-4 hover:outline-2 hover:outline-sky-600 ${color} ${id === selected && selectedId === id ? 'ring-[1.5px] ring-inset ring-blue-600 text-blue-800!' : ''}`}>
                    {format !== 'ascii' && <span>{byteToHex(byte)}</span>}
                    {format !== 'hex' && <span className={format === 'dual' ? 'text-xs opacity-80' : ''}>{token.label}</span>}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </div>
      {active && <div className="rounded-xl bg-blue-50 px-4 py-3 text-[14px] leading-6 text-blue-950 [overflow-wrap:anywhere]">
        <div className="flex flex-wrap items-baseline gap-2">
          <strong>{field?.name ?? '原始字节'}</strong>
          <span className="shrink-0 font-mono text-xs text-blue-800">0x{start.toString(16).toUpperCase().padStart(2,'0')}{length > 1 && ' – 0x'+(start+length-1).toString(16).toUpperCase().padStart(2,'0')}</span>
          <span className="ml-auto font-mono text-[13px] font-semibold text-blue-800">{field?.valueDisplay ?? '0x'+byteToHex(active.byte)+' · '+byteToAscii(active.byte)}</span>
        </div>
        <div className="mt-1">{current.slice(start, start + length).find(c => c.kind === 'changed' || c.kind === 'added')?.reason
          ?? field?.purpose ?? formatByteAsCharToken(active.byte).description}</div>
      </div>}
    </section>
  );
}
