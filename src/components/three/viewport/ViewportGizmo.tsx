import { useCallback, useEffect, useImperativeHandle, useRef, useState, forwardRef } from 'react';
import { Hand, MoveVertical, Rotate3d, RotateCcw, ZoomIn } from 'lucide-react';
import {
  clampPointerDelta,
  projectAxesToGizmo2D,
  shouldTriggerEdgePointerLock,
  wrapCursorPosition,
  type GizmoAxisId,
  type ProjectedGizmoAxis,
} from '../../../simulation/viewportGizmoMath';

export interface ViewportGizmoHandle {
  syncCameraQuaternion: (qx: number, qy: number, qz: number, qw: number) => void;
}

interface ViewportGizmoProps {
  onSnapAxis: (axisDir: [number, number, number], axisId: GizmoAxisId) => void;
  onOrbitDrag: (dx: number, dy: number) => void;
  onPanDrag: (dx: number, dy: number) => void;
  onZoomDrag: (dy: number) => void;
  onResetView: () => void;
}

type DragTool = 'none' | 'orbit' | 'pan' | 'zoom';

const CANVAS_SIZE = 92;
const CENTER = CANVAS_SIZE / 2;
const AXIS_RADIUS = 31;
const POS_DOT_R = 9.5;
const NEG_DOT_R = 6.5;

function safeExitPointerLock(el?: HTMLElement | null) {
  if (typeof document === 'undefined' || typeof document.exitPointerLock !== 'function') return;
  if (!el || document.pointerLockElement === el) {
    try {
      const maybePromise = document.exitPointerLock() as unknown as Promise<void> | undefined;
      if (maybePromise && typeof maybePromise.catch === 'function') {
        maybePromise.catch(() => {});
      }
    } catch {
      // Ignore if already unlocked
    }
  }
}

function safeRequestPointerLock(el: HTMLElement | null, isStale: () => boolean) {
  if (!el || typeof el.requestPointerLock !== 'function' || isStale()) return;
  try {
    const maybePromise = el.requestPointerLock() as unknown as Promise<void> | undefined;
    if (maybePromise && typeof maybePromise.then === 'function') {
      maybePromise
        .then(() => {
          // Guard against async Pointer Lock resolving AFTER mouse button was already released
          if (isStale()) {
            safeExitPointerLock(el);
          }
        })
        .catch(() => {
          // Gracefully fall back to standard pointer capture drag if blocked
        });
    }
  } catch {
    // Gracefully ignore in environments where Pointer Lock is disallowed
  }
}

/**
 * Blender-inspired top-right 3D Viewport Navigation Gizmo:
 * - Interactive XYZ Orientation Gizmo (click any axis to snap view; drag to tumble/orbit freely)
 * - Hold-and-drag Hand button to pan canvas directly
 * - Hold-and-drag Magnifier button to zoom smoothly
 * - One-click Reset View button
 * - Edge-Triggered Blender "Continuous Grab": normal mid-screen drags NEVER trigger browser
 *   Pointer Lock banners; pushing into any screen edge engages Pointer Lock + toroidal virtual
 *   cursor wrapping out the opposite edge, with race-safe auto-release on pointerup!
 */
export const ViewportGizmo = forwardRef<ViewportGizmoHandle, ViewportGizmoProps>(
  function ViewportGizmo({ onSnapAxis, onOrbitDrag, onPanDrag, onZoomDrag, onResetView }, ref) {
    const rootRef = useRef<HTMLDivElement | null>(null);
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const cursorOverlayRef = useRef<HTMLDivElement | null>(null);
    const quatRef = useRef<[number, number, number, number]>([0, 0, 0, 1]);
    const projectedRef = useRef<ProjectedGizmoAxis[]>([]);
    const hoveredAxisRef = useRef<GizmoAxisId | null>(null);
    const gizmoHoveredRef = useRef(false);
    const isDragActiveRef = useRef(false);
    const cleanupDragRef = useRef<(() => void) | null>(null);

    const [activeDragTool, setActiveDragTool] = useState<DragTool>('none');
    const [virtualCursorVisible, setVirtualCursorVisible] = useState(false);

    const drawGizmo = useCallback(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetPx = Math.round(CANVAS_SIZE * dpr);
      if (canvas.width !== targetPx || canvas.height !== targetPx) {
        canvas.width = targetPx;
        canvas.height = targetPx;
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);

      ctx.beginPath();
      ctx.arc(CENTER, CENTER, CANVAS_SIZE / 2 - 2, 0, Math.PI * 2);
      ctx.fillStyle = gizmoHoveredRef.current
        ? 'rgba(255, 255, 255, 0.92)'
        : 'rgba(255, 255, 255, 0.72)';
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = gizmoHoveredRef.current
        ? 'rgba(148, 163, 184, 0.65)'
        : 'rgba(203, 213, 225, 0.75)';
      ctx.stroke();

      const axes = projectAxesToGizmo2D(quatRef.current, AXIS_RADIUS, CENTER);
      projectedRef.current = axes;

      for (const axis of axes) {
        const isHovered = hoveredAxisRef.current === axis.id;
        const depthAlpha = axis.depth < -0.15 ? 0.56 : 1;

        if (axis.isPositive) {
          ctx.beginPath();
          ctx.moveTo(CENTER, CENTER);
          ctx.lineTo(axis.screenX, axis.screenY);
          ctx.strokeStyle = axis.color;
          ctx.globalAlpha = depthAlpha * 0.9;
          ctx.lineWidth = isHovered ? 2.8 : 2.1;
          ctx.lineCap = 'round';
          ctx.stroke();
          ctx.globalAlpha = 1;
        }

        const r = (axis.isPositive ? POS_DOT_R : NEG_DOT_R) + (isHovered ? 1.4 : 0);

        ctx.beginPath();
        ctx.arc(axis.screenX, axis.screenY, r, 0, Math.PI * 2);

        if (axis.isPositive) {
          ctx.fillStyle = axis.color;
          ctx.globalAlpha = depthAlpha;
          ctx.fill();
          if (isHovered) {
            ctx.lineWidth = 1.8;
            ctx.strokeStyle = '#0f172a';
            ctx.stroke();
          }
          ctx.globalAlpha = 1;

          ctx.fillStyle = '#ffffff';
          ctx.font = '700 10.5px ui-sans-serif, system-ui, -apple-system, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(axis.label, axis.screenX, axis.screenY + 0.5);
        } else {
          ctx.fillStyle = isHovered ? axis.color : 'rgba(255, 255, 255, 0.88)';
          ctx.globalAlpha = isHovered ? 0.96 : depthAlpha * 0.88;
          ctx.fill();
          ctx.lineWidth = isHovered ? 1.8 : 1.5;
          ctx.strokeStyle = axis.color;
          ctx.stroke();
          ctx.globalAlpha = 1;

          if (isHovered || gizmoHoveredRef.current) {
            ctx.fillStyle = isHovered ? '#ffffff' : axis.color;
            ctx.font = '700 7.5px ui-sans-serif, system-ui, -apple-system, sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(axis.label, axis.screenX, axis.screenY + 0.4);
          }
        }
      }

      ctx.beginPath();
      ctx.arc(CENTER, CENTER, 2.2, 0, Math.PI * 2);
      ctx.fillStyle = '#64748b';
      ctx.fill();

      ctx.restore();
    }, []);

    useImperativeHandle(
      ref,
      () => ({
        syncCameraQuaternion: (qx: number, qy: number, qz: number, qw: number) => {
          const prev = quatRef.current;
          if (
            Math.abs(prev[0] - qx) < 1e-4 &&
            Math.abs(prev[1] - qy) < 1e-4 &&
            Math.abs(prev[2] - qz) < 1e-4 &&
            Math.abs(prev[3] - qw) < 1e-4
          ) {
            return;
          }
          quatRef.current = [qx, qy, qz, qw];
          drawGizmo();
        },
      }),
      [drawGizmo]
    );

    // Component-level race-condition guard: if Pointer Lock settles asynchronously AFTER drag ended, exit immediately
    useEffect(() => {
      drawGizmo();
      const onGlobalPointerLockChange = () => {
        const lockedEl = document.pointerLockElement;
        if (
          !isDragActiveRef.current &&
          lockedEl &&
          rootRef.current &&
          rootRef.current.contains(lockedEl)
        ) {
          safeExitPointerLock(lockedEl as HTMLElement);
          setVirtualCursorVisible(false);
        }
      };
      document.addEventListener('pointerlockchange', onGlobalPointerLockChange);
      return () => {
        document.removeEventListener('pointerlockchange', onGlobalPointerLockChange);
        cleanupDragRef.current?.();
      };
    }, [drawGizmo]);

    const hitTestAxis = (clientX: number, clientY: number): ProjectedGizmoAxis | null => {
      const canvas = canvasRef.current;
      if (!canvas) return null;
      const rect = canvas.getBoundingClientRect();
      const x = clientX - rect.left;
      const y = clientY - rect.top;

      const list = projectedRef.current;
      for (let i = list.length - 1; i >= 0; i--) {
        const axis = list[i];
        const hitR = (axis.isPositive ? POS_DOT_R : NEG_DOT_R) + 4;
        if (Math.hypot(x - axis.screenX, y - axis.screenY) <= hitR) {
          return axis;
        }
      }
      return null;
    };

    /**
     * Edge-Triggered Blender Continuous Grab controller:
     * - Normal mid-screen dragging uses standard pointer capture (ZERO browser security banner!)
     * - Pushing into any viewport edge (<= 14px) engages Pointer Lock + toroidal virtual cursor
     *   wrapping out the opposite screen edge so dragging can continue indefinitely
     * - Triple-guarded against async release race conditions (promise check, global guard, ev.buttons === 0)
     */
    const startContinuousDrag = useCallback(
      (
        e: React.PointerEvent<HTMLElement>,
        tool: Exclude<DragTool, 'none'>,
        options: {
          onDelta: (dx: number, dy: number) => void;
          onClick?: () => void;
        }
      ) => {
        cleanupDragRef.current?.();

        const lockTarget = e.currentTarget;
        const pointerId = e.pointerId;
        const startX = e.clientX;
        const startY = e.clientY;
        let lastX = startX;
        let lastY = startY;
        let virtX = startX;
        let virtY = startY;
        let dragged = tool === 'pan';
        let lockRequested = false;
        let isLocked = false;
        let skipNextLockSpike = false;
        let finished = false;

        isDragActiveRef.current = true;

        try {
          lockTarget.setPointerCapture?.(pointerId);
        } catch {
          // Ignore synthetic pointerId
        }

        const positionVirtualCursor = (x: number, y: number) => {
          const el = cursorOverlayRef.current;
          if (el) {
            el.style.transform = `translate3d(${x}px, ${y}px, 0)`;
          }
        };

        setActiveDragTool(tool);
        positionVirtualCursor(virtX, virtY);

        const requestEdgeLockOnce = () => {
          if (lockRequested || finished) return;
          lockRequested = true;
          safeRequestPointerLock(lockTarget, () => finished || !isDragActiveRef.current);
        };

        const finish = (triggerClick: boolean) => {
          if (finished) return;
          finished = true;
          isDragActiveRef.current = false;
          cleanupDragRef.current = null;
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);
          window.removeEventListener('mouseup', onUp);
          window.removeEventListener('pointercancel', onCancel);
          window.removeEventListener('blur', onCancel);
          document.removeEventListener('pointerlockchange', onPointerLockChange);
          try {
            if (lockTarget.hasPointerCapture?.(pointerId)) {
              lockTarget.releasePointerCapture(pointerId);
            }
          } catch {
            // Ignore
          }
          safeExitPointerLock(lockTarget);
          setVirtualCursorVisible(false);
          setActiveDragTool('none');
          if (triggerClick && !dragged && options.onClick) {
            options.onClick();
          }
        };

        const onPointerLockChange = () => {
          const nowLocked = document.pointerLockElement === lockTarget;
          if (nowLocked && finished) {
            safeExitPointerLock(lockTarget);
            return;
          }
          if (nowLocked && !isLocked) {
            isLocked = true;
            skipNextLockSpike = true;
            setVirtualCursorVisible(true);
            positionVirtualCursor(virtX, virtY);
          } else if (!nowLocked && isLocked) {
            isLocked = false;
            setVirtualCursorVisible(false);
          }
        };

        const onMove = (ev: PointerEvent) => {
          if (finished) return;

          // Safety guard: if mouse button was already released (e.g. outside window), end drag immediately
          if (ev.pointerType === 'mouse' && ev.buttons === 0) {
            finish(false);
            return;
          }

          let dx = 0;
          let dy = 0;

          if (isLocked) {
            const rawDx = ev.movementX || 0;
            const rawDy = ev.movementY || 0;
            if (skipNextLockSpike && Math.hypot(rawDx, rawDy) > 120) {
              skipNextLockSpike = false;
              return;
            }
            skipNextLockSpike = false;
            dx = clampPointerDelta(rawDx);
            dy = clampPointerDelta(rawDy);

            const wrapped = wrapCursorPosition(
              virtX,
              virtY,
              dx,
              dy,
              window.innerWidth,
              window.innerHeight
            );
            virtX = wrapped.x;
            virtY = wrapped.y;
            positionVirtualCursor(virtX, virtY);

            if (!dragged && (Math.abs(dx) > 0 || Math.abs(dy) > 0)) {
              dragged = true;
            }
          } else {
            dx = ev.clientX - lastX;
            dy = ev.clientY - lastY;
            lastX = ev.clientX;
            lastY = ev.clientY;
            virtX = ev.clientX;
            virtY = ev.clientY;

            if (!dragged && Math.hypot(ev.clientX - startX, ev.clientY - startY) > 4) {
              dragged = true;
            }

            // ONLY trigger Pointer Lock when pushing against a screen edge (zero banner on normal mid-screen drags!)
            if (
              dragged &&
              e.pointerType === 'mouse' &&
              shouldTriggerEdgePointerLock(
                ev.clientX,
                ev.clientY,
                dx,
                dy,
                window.innerWidth,
                window.innerHeight,
                14
              )
            ) {
              requestEdgeLockOnce();
            }
          }

          if (dragged && (dx !== 0 || dy !== 0)) {
            options.onDelta(dx, dy);
          }
        };

        const onUp = () => finish(true);
        const onCancel = () => finish(false);

        cleanupDragRef.current = () => finish(false);
        document.addEventListener('pointerlockchange', onPointerLockChange);
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
        window.addEventListener('mouseup', onUp);
        window.addEventListener('pointercancel', onCancel);
        window.addEventListener('blur', onCancel);
      },
      []
    );

    const handleGizmoPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (activeDragTool === 'orbit') return;
      const hit = hitTestAxis(e.clientX, e.clientY);
      const nextId = hit ? hit.id : null;
      if (hoveredAxisRef.current !== nextId) {
        hoveredAxisRef.current = nextId;
        drawGizmo();
      }
    };

    const handleGizmoPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (e.button !== 0 && e.button !== 1) return;
      e.preventDefault();
      e.stopPropagation();

      const initialHit = hitTestAxis(e.clientX, e.clientY);
      startContinuousDrag(e, 'orbit', {
        onDelta: (dx, dy) => onOrbitDrag(dx, dy),
        onClick: initialHit ? () => onSnapAxis(initialHit.axisDir, initialHit.id) : undefined,
      });
    };

    const handlePanButtonDown = (e: React.PointerEvent<HTMLButtonElement>) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();

      startContinuousDrag(e, 'pan', {
        onDelta: (dx, dy) => onPanDrag(dx, dy),
      });
    };

    const handleZoomButtonDown = (e: React.PointerEvent<HTMLButtonElement>) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();

      startContinuousDrag(e, 'zoom', {
        onDelta: (_dx, dy) => onZoomDrag(dy),
        onClick: () => onZoomDrag(-28),
      });
    };

    return (
      <>
        <div
          ref={rootRef}
          className="pointer-events-auto absolute right-3 top-3 z-20 flex origin-top-right flex-col items-center gap-1.5 select-none max-sm:scale-75"
          aria-label="3D 视角导航控件"
        >
          {/* Blender-style Interactive XYZ Orientation Gizmo */}
          <canvas
            ref={canvasRef}
            width={CANVAS_SIZE}
            height={CANVAS_SIZE}
            style={{ width: CANVAS_SIZE, height: CANVAS_SIZE }}
            role="img"
            aria-label="XYZ 3D 坐标系导航球：点击轴向切换视角，按住拖动 360° 自由旋转"
            title="点击 X/Y/Z 切换正交视角 · 按住拖动 360° 自由旋转（推到屏幕边缘可穿出续拖）"
            onPointerEnter={() => {
              gizmoHoveredRef.current = true;
              drawGizmo();
            }}
            onPointerLeave={() => {
              gizmoHoveredRef.current = false;
              hoveredAxisRef.current = null;
              drawGizmo();
            }}
            onPointerMove={handleGizmoPointerMove}
            onPointerDown={handleGizmoPointerDown}
            className={`touch-none rounded-full transition-transform ${
              activeDragTool === 'orbit' ? 'cursor-grabbing scale-[1.03]' : 'cursor-grab'
            }`}
          />

          {/* Blender-style Vertical Viewport Action Buttons: Hold-to-Pan Hand, Hold-to-Zoom, Reset */}
          <div className="flex flex-col items-center gap-1.5">
            <button
              type="button"
              onPointerDown={handlePanButtonDown}
              aria-label="按住拖动移动画布"
              title="按住并拖动：平移 3D 画布（推到屏幕边缘可穿出续拖）"
              className={`flex h-8 w-8 touch-none items-center justify-center rounded-full border shadow-xs transition-colors ${
                activeDragTool === 'pan'
                  ? 'cursor-grabbing border-sky-600 bg-sky-600 text-white'
                  : 'cursor-grab border-slate-200/90 bg-white/90 text-slate-700 hover:border-slate-300 hover:bg-white hover:text-slate-950'
              }`}
            >
              <Hand className="h-4 w-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              onPointerDown={handleZoomButtonDown}
              aria-label="按住上下拖动缩放画布"
              title="按住上下拖动：缩放视角（推到边缘可穿出 · 单击放大）"
              className={`flex h-8 w-8 touch-none items-center justify-center rounded-full border shadow-xs transition-colors ${
                activeDragTool === 'zoom'
                  ? 'cursor-ns-resize border-sky-600 bg-sky-600 text-white'
                  : 'cursor-ns-resize border-slate-200/90 bg-white/90 text-slate-700 hover:border-slate-300 hover:bg-white hover:text-slate-950'
              }`}
            >
              <ZoomIn className="h-4 w-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={onResetView}
              aria-label="重置当前默认视角"
              title="重置当前默认视角"
              className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-200/90 bg-white/90 text-slate-700 shadow-xs transition-colors hover:border-slate-300 hover:bg-white hover:text-slate-950"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Edge-Triggered Continuous Grab Virtual Wrapping Cursor */}
        <div
          ref={cursorOverlayRef}
          aria-hidden="true"
          className={`pointer-events-none fixed left-0 top-0 z-50 will-change-transform ${
            virtualCursorVisible && activeDragTool !== 'none' ? 'opacity-100' : 'opacity-0'
          }`}
        >
          <div className="-translate-x-1/2 -translate-y-1/2 flex h-7 w-7 items-center justify-center rounded-full border border-slate-900/80 bg-white/95 text-slate-900 shadow-md">
            {activeDragTool === 'pan' ? (
              <Hand className="h-3.5 w-3.5" />
            ) : activeDragTool === 'zoom' ? (
              <MoveVertical className="h-3.5 w-3.5" />
            ) : (
              <Rotate3d className="h-3.5 w-3.5" />
            )}
          </div>
        </div>
      </>
    );
  }
);
