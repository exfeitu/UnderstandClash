import { useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { byteToHex } from '../../../simulation/packetEngine';
import type { HopByteDiff } from '../../../simulation/lifecycle3d/inspection/hopByteDiff';

const labels = { initial: '初始', same: '未变', added: '新增', changed: '改写', removed: '移除' };

export function ByteChangeTip({ diff, anchor }: { diff: HopByteDiff; anchor: HTMLElement }) {
  const ref = useRef<HTMLDivElement>(null);
  const { before, after, kind, reason } = diff;
  const cell = (after ?? before)!;
  const value = (b: typeof before) => b ? `0x${byteToHex(b.value)} (${b.value})` : '无';
  useLayoutEffect(() => {
    const tip = ref.current!;
    const rect = anchor.getBoundingClientRect();
    const x = rect.left + rect.width / 2 - tip.offsetWidth / 2;
    const above = rect.top - tip.offsetHeight - 10;
    tip.style.left = Math.max(8, Math.min(x, innerWidth - tip.offsetWidth - 8)) + 'px';
    tip.style.top = (above >= 8 ? above : Math.min(rect.bottom + 10, innerHeight - tip.offsetHeight - 8)) + 'px';
  }, [anchor, diff]);

  return createPortal(
    <div role="tooltip" ref={ref}
      className="pointer-events-none fixed z-[90] w-[345px] max-w-[95vw] rounded-xl bg-slate-950 p-4 text-[13px] leading-5 text-slate-100 shadow-xl [overflow-wrap:anywhere]">
      <div className="flex items-center gap-2 font-medium">
        <span className="shrink-0 text-sky-300">{labels[kind]}</span>
        {cell.field?.name ?? cell.layer + ' 原始字节'}
        <span className="ml-auto shrink-0 font-mono text-xs text-slate-400">偏移 0x{cell.offset.toString(16).toUpperCase().padStart(2, '0')}</span>
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2 border-y border-slate-700 py-2">
        {([before, after] as const).map((b, i) => (
          <div key={i}>
            <div className="text-xs text-slate-400">{i ? '这一步' : '上一步'}</div>
            <div className="font-mono text-sm font-semibold">{value(b)}</div>
            {b?.field && <div className="mt-1 text-xs leading-5 text-slate-300">{b.field.valueDisplay}</div>}
          </div>
        ))}
      </div>
      <p className="mt-2">{reason}</p>
    </div>,
    document.body
  );
}
