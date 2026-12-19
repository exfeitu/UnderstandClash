import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type PointerEvent } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play, RotateCcw } from 'lucide-react';

type Point = { x: number; y: number };

function editable(target: EventTarget) {
  return target instanceof Element && !!target.closest('input, textarea, select, [contenteditable="true"]');
}

// Windows can send contextmenu after pointerup, other platforms before it.
// Open only on release so a right drag still belongs to the 3D camera.
export function useHopMenu() {
  const press = useRef<Point | null>(null);
  const [point, setPoint] = useState<Point | null>(null);

  return {
    point,
    close: () => setPoint(null),
    handlers: {
      onPointerDownCapture(e: PointerEvent) {
        press.current = e.button === 2 && !editable(e.target) ? { x: e.clientX, y: e.clientY } : null;
      },
      onPointerMoveCapture(e: PointerEvent) {
        const start = press.current;
        if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 5) press.current = null;
      },
      onPointerCancelCapture() {
        press.current = null;
      },
      onPointerUpCapture(e: PointerEvent) {
        if (e.button === 2 && press.current) setPoint(press.current);
        press.current = null;
      },
      onContextMenuCapture(e: MouseEvent) {
        if (editable(e.target)) return;
        e.preventDefault();
        if (e.button !== 2) setPoint({ x: e.clientX, y: e.clientY });
      },
    },
  };
}

interface Props {
  point: Point;
  index: number;
  total: number;
  playing: boolean;
  onStep: (index: number) => void;
  onToggle: () => void;
  close: () => void;
}

export function HopMenu({ point, index, total, playing, onStep, onToggle, close }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const menu = ref.current!;
    menu.style.left = Math.max(6, Math.min(point.x, innerWidth - menu.offsetWidth - 6)) + 'px';
    menu.style.top = Math.max(6, Math.min(point.y, innerHeight - menu.offsetHeight - 6)) + 'px';
    menu.querySelector<HTMLButtonElement>('button:enabled')?.focus({ preventScroll: true });
  }, [point]);

  useEffect(() => {
    function outside(e: Event) {
      if (!ref.current?.contains(e.target as Node)) close();
    }
    function key(e: KeyboardEvent) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const items = Array.from(ref.current!.querySelectorAll('button:enabled'));
        const i = items.indexOf(document.activeElement!);
        (items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length] as HTMLElement).focus();
      } else if (e.key === 'Escape' || e.key === 'Tab') {
        e.stopPropagation();
        close();
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') close();
    }
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('scroll', outside, true);
    window.addEventListener('keydown', key, true);
    window.addEventListener('resize', close);
    window.addEventListener('blur', close);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('scroll', outside, true);
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('resize', close);
      window.removeEventListener('blur', close);
    };
  }, [close]);

  const items = [
    { label: '下一跳', icon: ChevronRight, key: '→', disabled: index === total - 1, run: () => onStep(index + 1) },
    { label: '上一跳', icon: ChevronLeft, key: '←', disabled: index === 0, run: () => onStep(index - 1) },
    { label: playing ? '暂停演示' : '自动演示', icon: playing ? Pause : Play, run: onToggle },
    { label: '回到起点', icon: RotateCcw, run: () => onStep(0) },
  ];
  return (
    <div ref={ref} role="menu" aria-label="逐跳控制"
      className="fixed z-[100] w-48 rounded-xl border border-slate-200 bg-white p-1.5 text-sm text-slate-800 shadow-xl">
      {items.map(({ label, icon: Icon, key, disabled, run }) => (
        <button type="button" role="menuitem" key={label} disabled={disabled}
          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 hover:bg-sky-50 focus-visible:bg-sky-100 focus-visible:outline-none disabled:opacity-40"
          onClick={() => { close(); run(); }}>
          <Icon size={16} />{label}
          {key && <span className="ml-auto text-slate-500" aria-hidden="true">{key}</span>}
        </button>
      ))}
      <div className="mt-1 border-t border-slate-100 px-3 pt-1.5 pb-1 text-xs text-slate-500">第 {index + 1} 步 / {total}</div>
    </div>
  );
}
