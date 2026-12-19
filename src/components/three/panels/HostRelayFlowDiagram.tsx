import { ArrowDown, ArrowRight, ArrowUp, CornerUpRight } from 'lucide-react';
import { getEncapsulatedByteSlice } from '../../../simulation/lifecycle3d/inspection/byteProvenance';
import type { LifecycleStage3D } from '../../../simulation/lifecycle3d/types';

interface HostRelayFlowDiagramProps {
  stages: LifecycleStage3D[];
  currentStageIndex: number;
  onStepToStage: (idx: number) => void;
}

function getShortStepLabel(stage: LifecycleStage3D): {
  title: string;
  sub: string;
} {
  const bytesLen = getEncapsulatedByteSlice(stage).bytes.length;
  switch (stage.id) {
    case 'pc-l7-birth':
      return { title: 'L7 发请求', sub: `${bytesLen}B` };
    case 'pc-l4-encap':
      return { title: 'L4 封TCP', sub: `${bytesLen}B` };
    case 'pc-l3-route':
      return {
        title: stage.frame.draft.dstIp === '127.0.0.1' ? 'L3 lo0折返' : 'L3 TUN截获',
        sub: `${bytesLen}B`,
      };
    case 'pc-clash-inbound-l4':
      return { title: 'L4 拆IP', sub: `${bytesLen}B` };
    case 'pc-clash-inbound-l7':
      return { title: 'L7 Clash收信', sub: `${bytesLen}B` };
    case 'pc-clash-tun-core':
      return {
        title: stage.dropped
          ? 'L7 拦截'
          : stage.frame.draft.l7Type === 'PROXY_ENCRYPTED'
            ? 'L7 加密打包'
            : 'L7 直连重发',
        sub: `${bytesLen}B`,
      };
    case 'pc-clash-out-l4':
      return { title: 'L4 新TCP', sub: `${bytesLen}B` };
    case 'pc-clash-out-l3':
      return { title: 'L3 新IP', sub: `${bytesLen}B` };
    case 'pc-l2-wifi':
      return { title: 'L2 出网卡', sub: `${bytesLen}B` };
    default:
      return { title: stage.activeLayer, sub: `${bytesLen}B` };
  }
}

export function HostRelayFlowDiagram({
  stages,
  currentStageIndex,
  onStepToStage,
}: HostRelayFlowDiagramProps) {
  const leg1 = stages.filter((s) => s.connectionLeg === 1);
  const leg2 = stages.filter((s) => s.connectionLeg === 2);

  if (leg1.length === 0 || leg2.length === 0) return null;

  const isLoopback = leg1.some((s) => s.frame.draft.dstIp === '127.0.0.1');
  const leg1Caption = isLoopback ? '连接 ① · 本机回环 lo0' : '连接 ① · 本机 TUN 截获';
  const outboundTarget = leg2.find((s) => s.id === 'pc-clash-out-l3' || s.id === 'pc-l2-wifi')
    ?.frame.draft.dstIp;
  const leg2Caption = outboundTarget
    ? `连接 ② · Clash 新建出站 → ${outboundTarget}`
    : '连接 ② · Clash 新建出站';

  return (
    <div data-testid="host-relay-flow-diagram" className="space-y-2">
      {/* Row 1: Connection 1 */}
      <div className="space-y-1.5 rounded-lg bg-sky-50/60 px-2.5 py-2">
        <div className="flex items-center justify-between text-[11px]">
          <span className="font-semibold text-sky-900">{leg1Caption}</span>
          <span className="font-mono text-[10px] text-sky-700/80">L7↓L4↓L3 ⤴ L4↑L7</span>
        </div>
        <div className="flex flex-wrap items-center gap-1">
          {leg1.map((st, idx) => {
            const active = st.index === currentStageIndex;
            const meta = getShortStepLabel(st);
            const showTurnArrow = st.id === 'pc-l3-route' && idx < leg1.length - 1;
            return (
              <div key={st.id} className="inline-flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => onStepToStage(st.index)}
                  className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-mono text-[10px] transition-colors ${
                    active
                      ? 'bg-sky-600 font-semibold text-white'
                      : 'bg-white/90 text-slate-700 hover:bg-white hover:text-slate-950'
                  }`}
                >
                  <span className="opacity-70">{st.index + 1}.</span>
                  <span>{meta.title}</span>
                  <span className={active ? 'text-sky-100' : 'text-slate-400'}>{meta.sub}</span>
                </button>
                {idx < leg1.length - 1 &&
                  (showTurnArrow ? (
                    <span
                      className="inline-flex items-center gap-0.5 px-1 text-[10px] font-semibold text-amber-700"
                      title="命中本机回环/TUN，不走物理网卡而是原地调头向上拆包"
                    >
                      <CornerUpRight className="h-3 w-3" aria-hidden="true" />
                      折返
                    </span>
                  ) : st.hostRelaySide === 'inbound_up' ? (
                    <ArrowUp className="h-2.5 w-2.5 text-sky-400" aria-hidden="true" />
                  ) : (
                    <ArrowDown className="h-2.5 w-2.5 text-sky-400" aria-hidden="true" />
                  ))}
              </div>
            );
          })}
        </div>
      </div>

      {/* Row 2: Connection 2 */}
      <div className="space-y-1.5 rounded-lg bg-violet-50/60 px-2.5 py-2">
        <div className="flex items-center justify-between text-[11px]">
          <span className="font-semibold text-violet-900">{leg2Caption}</span>
          <span className="font-mono text-[10px] text-violet-700/80">L7↓L4↓L3↓L2</span>
        </div>
        <div className="flex flex-wrap items-center gap-1">
          {leg2.map((st, idx) => {
            const active = st.index === currentStageIndex;
            const meta = getShortStepLabel(st);
            return (
              <div key={st.id} className="inline-flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => onStepToStage(st.index)}
                  className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-mono text-[10px] transition-colors ${
                    active
                      ? 'bg-violet-600 font-semibold text-white'
                      : 'bg-white/90 text-slate-700 hover:bg-white hover:text-slate-950'
                  }`}
                >
                  <span className="opacity-70">{st.index + 1}.</span>
                  <span>{meta.title}</span>
                  <span className={active ? 'text-violet-100' : 'text-slate-400'}>{meta.sub}</span>
                </button>
                {idx < leg2.length - 1 && (
                  <ArrowRight className="h-2.5 w-2.5 text-violet-400" aria-hidden="true" />
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
