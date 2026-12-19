import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  GitBranch,
  Layers,
} from 'lucide-react';
import {
  CURRICULUM_NODE_MAP,
  CURRICULUM_NODES,
  CURRICULUM_STAGES,
} from '../../curriculum/curriculumData';
import {
  getDownstreamDependents,
  getNodeProgress,
  getUnmetPrerequisites,
} from '../../curriculum/masteryEngine';
import {
  DIMENSION_META,
  MASTERY_STATUS_META,
  type MasteryStatus,
  type ProgressMap,
} from '../../curriculum/types';
import { MasteryLevelLabel, MasteryStatusTag, STATUS_VISUALS } from './MasteryStatusBadge';

interface DependencyGraphViewProps {
  progressMap: ProgressMap;
  selectedNodeId: string;
  onSelectNode: (nodeId: string) => void;
  onOpenStudyNode: (nodeId: string, step?: number) => void;
}

const NODE_W = 164;
const NODE_H = 56;
const COL_GAP = 204;
const ROW_GAP = 86;
const PAD_X = 26;
const PAD_Y = 26;

function nodeCenter(col: number, row: number) {
  return {
    x: PAD_X + col * COL_GAP + NODE_W / 2,
    y: PAD_Y + row * ROW_GAP + NODE_H / 2,
  };
}

export function DependencyGraphView({
  progressMap,
  selectedNodeId,
  onSelectNode,
  onOpenStudyNode,
}: DependencyGraphViewProps) {
  const [statusFilter, setStatusFilter] = useState<MasteryStatus | 'all'>('all');

  const selectedNode = CURRICULUM_NODE_MAP[selectedNodeId] ?? CURRICULUM_NODES[0];
  const selectedProgress = getNodeProgress(progressMap, selectedNode.id);

  const unmet = useMemo(
    () => getUnmetPrerequisites(selectedNode.id, CURRICULUM_NODES, progressMap),
    [selectedNode.id, progressMap]
  );

  const dependents = useMemo(
    () => getDownstreamDependents(selectedNode.id, CURRICULUM_NODES),
    [selectedNode.id]
  );

  const directPrereqIds = new Set(selectedNode.prerequisites);
  const directDepIds = new Set(dependents.map((d) => d.id));

  const svgWidth = PAD_X * 2 + 4 * COL_GAP + NODE_W;
  const svgHeight = PAD_Y * 2 + 8 * ROW_GAP + NODE_H;

  const edges = useMemo(() => {
    const list: Array<{ from: string; to: string }> = [];
    for (const node of CURRICULUM_NODES) {
      for (const prereqId of node.prerequisites) {
        list.push({ from: prereqId, to: node.id });
      }
    }
    return list;
  }, []);

  return (
    <div className="space-y-4">
      {/* Header & Filter Bar */}
      <section className="rounded-xl border border-slate-200 bg-white px-4 py-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <GitBranch className="h-4 w-4 text-sky-600" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-slate-900">
                知识依赖图谱（DAG · 非线性前置依赖驱动）
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              点击任意节点可高亮其直接前置基础与后续解锁链路。可自由浏览任意节点，但深入学习前会明确标出尚未掌握的前置依赖。
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="按掌握状态筛选">
            {(['all', 'mastered', 'pending_verification', 'learning', 'needs_review', 'not_started'] as const).map(
              (st) => {
                const active = statusFilter === st;
                const label = st === 'all' ? '全部状态' : MASTERY_STATUS_META[st].label;
                return (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                      active
                        ? 'border-sky-300 bg-sky-50 text-sky-700'
                        : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900'
                    }`}
                  >
                    {label}
                  </button>
                );
              }
            )}
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-12">
        {/* Left 8 cols: Interactive SVG + Node DAG Canvas */}
        <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-[0_1px_2px_rgba(15,23,42,0.03)] lg:col-span-8">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] text-slate-500">
            <span>主干链路：TCP/IP → TCP → SOCKS5 → Mihomo 入站 → Tunnel → Proxy Adapter · IP 路由 → TUN → TUN 入站 · DNS → Fake-IP → 域名恢复 → 规则匹配</span>
            <span className="font-mono text-slate-400">横向可滚动查看完整图谱</span>
          </div>

          <div
            className="overflow-x-auto rounded-lg border border-slate-200 bg-[#F8FAFC]"
            style={{
              backgroundImage:
                'radial-gradient(rgba(148, 163, 184, 0.3) 1px, transparent 1px)',
              backgroundSize: '20px 20px',
            }}
          >
            <div
              className="relative"
              style={{ width: `${svgWidth}px`, height: `${svgHeight}px` }}
            >
              {/* Dependency Edges SVG */}
              <svg
                width={svgWidth}
                height={svgHeight}
                viewBox={`0 0 ${svgWidth} ${svgHeight}`}
                className="pointer-events-none absolute inset-0"
                aria-hidden="true"
              >
                <defs>
                  <marker
                    id="dep-arrow-default"
                    viewBox="0 0 10 10"
                    refX="8"
                    refY="5"
                    markerWidth="6"
                    markerHeight="6"
                    orient="auto"
                  >
                    <path d="M 0 1 L 10 5 L 0 9 z" fill="#94A3B8" />
                  </marker>
                  <marker
                    id="dep-arrow-prereq"
                    viewBox="0 0 10 10"
                    refX="8"
                    refY="5"
                    markerWidth="6"
                    markerHeight="6"
                    orient="auto"
                  >
                    <path d="M 0 1 L 10 5 L 0 9 z" fill="#D97706" />
                  </marker>
                  <marker
                    id="dep-arrow-mastered"
                    viewBox="0 0 10 10"
                    refX="8"
                    refY="5"
                    markerWidth="6"
                    markerHeight="6"
                    orient="auto"
                  >
                    <path d="M 0 1 L 10 5 L 0 9 z" fill="#059669" />
                  </marker>
                  <marker
                    id="dep-arrow-dep"
                    viewBox="0 0 10 10"
                    refX="8"
                    refY="5"
                    markerWidth="6"
                    markerHeight="6"
                    orient="auto"
                  >
                    <path d="M 0 1 L 10 5 L 0 9 z" fill="#0284C7" />
                  </marker>
                </defs>

                {edges.map(({ from, to }) => {
                  const a = CURRICULUM_NODE_MAP[from];
                  const b = CURRICULUM_NODE_MAP[to];
                  if (!a || !b) return null;
                  const start = nodeCenter(a.graphCol, a.graphRow);
                  const end = nodeCenter(b.graphCol, b.graphRow);

                  const x1 = start.x;
                  const y1 = a.graphRow === b.graphRow ? start.y : start.y + NODE_H / 2;
                  const x2 = end.x;
                  const y2 = a.graphRow === b.graphRow ? end.y : end.y - NODE_H / 2 - 4;
                  const midY = (y1 + y2) / 2;
                  const pathD =
                    a.graphRow === b.graphRow
                      ? `M ${x1} ${y1} L ${x2} ${y2}`
                      : `M ${x1} ${y1} C ${x1} ${midY}, ${x2} ${midY}, ${x2} ${y2}`;

                  const isIncomingToSelected = to === selectedNode.id;
                  const isOutgoingFromSelected = from === selectedNode.id;
                  const prereqMastered = getNodeProgress(progressMap, from).status === 'mastered';

                  let stroke = '#CBD5E1';
                  let strokeWidth = 1.5;
                  let marker = 'url(#dep-arrow-default)';

                  if (isIncomingToSelected) {
                    stroke = prereqMastered ? '#059669' : '#D97706';
                    strokeWidth = 2.4;
                    marker = prereqMastered
                      ? 'url(#dep-arrow-mastered)'
                      : 'url(#dep-arrow-prereq)';
                  } else if (isOutgoingFromSelected) {
                    stroke = '#0284C7';
                    strokeWidth = 2.2;
                    marker = 'url(#dep-arrow-dep)';
                  }

                  return (
                    <path
                      key={`${from}->${to}`}
                      d={pathD}
                      fill="none"
                      stroke={stroke}
                      strokeWidth={strokeWidth}
                      markerEnd={marker}
                    />
                  );
                })}
              </svg>

              {/* Clickable Knowledge Node Cards */}
              {CURRICULUM_NODES.map((node) => {
                const rec = getNodeProgress(progressMap, node.id);
                const vis = STATUS_VISUALS[rec.status];
                const isSelected = node.id === selectedNode.id;
                const isPrereq = directPrereqIds.has(node.id);
                const isDep = directDepIds.has(node.id);
                const dimmed = statusFilter !== 'all' && rec.status !== statusFilter;

                const left = PAD_X + node.graphCol * COL_GAP;
                const top = PAD_Y + node.graphRow * ROW_GAP;

                return (
                  <button
                    key={node.id}
                    type="button"
                    onClick={() => onSelectNode(node.id)}
                    aria-label={`知识节点 ${node.shortTitle}，阶段 ${node.stageId}，状态 ${MASTERY_STATUS_META[rec.status].label}`}
                    style={{
                      left: `${left}px`,
                      top: `${top}px`,
                      width: `${NODE_W}px`,
                      height: `${NODE_H}px`,
                    }}
                    className={`absolute flex flex-col justify-between rounded-lg border px-2.5 py-1.5 text-left shadow-[0_1px_2px_rgba(15,23,42,0.05)] transition-all duration-150 focus-visible:outline-2 focus-visible:outline-sky-500 ${
                      vis.bg
                    } ${
                      isSelected
                        ? 'z-20 border-sky-500 ring-2 ring-sky-500/30 shadow-md'
                        : isPrereq
                          ? 'z-10 border-amber-400'
                          : isDep
                            ? 'z-10 border-sky-400'
                            : vis.border
                    } ${dimmed ? 'opacity-30' : 'opacity-100 hover:border-slate-400'}`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-mono text-[10px] text-slate-500">
                        S{node.stageId}
                      </span>
                      <MasteryStatusTag status={rec.status} compact />
                    </div>
                    <p className="truncate text-xs font-semibold text-slate-900">
                      {node.shortTitle}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right 4 cols: Selected Node Dependency & Mastery Inspector */}
        <aside
          aria-label="选中节点依赖与掌握详情"
          className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] lg:col-span-4"
        >
          <div>
            <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
              <span className="inline-flex items-center gap-1 font-mono text-sky-700">
                <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                {CURRICULUM_STAGES.find((s) => s.id === selectedNode.stageId)?.title}
              </span>
              <MasteryStatusTag status={selectedProgress.status} />
            </div>
            <h3 className="mt-1.5 text-base font-semibold text-slate-900">
              {selectedNode.title}
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
              {selectedNode.conceptSummary}
            </p>
          </div>

          {/* Prerequisite Readiness Warning */}
          {unmet.direct.length > 0 ? (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-800">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>前置知识尚未全部掌握（允许提前浏览）</span>
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-amber-900/80">
                深入理解本节前，建议先攻克以下直接前置基础：
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {unmet.direct.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onSelectNode(p.id)}
                    className="rounded border border-amber-300 bg-white px-2 py-1 text-[11px] font-medium text-amber-800 hover:bg-amber-100"
                  >
                    先看：{p.shortTitle}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
              <span>所有前置依赖已满足，具备深入学习条件</span>
            </div>
          )}

          {/* Distinct Activity vs Mastery Status */}
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-800">掌握等级</span>
              <MasteryLevelLabel level={selectedProgress.masteryLevel} />
            </div>
            <div className="mt-2 grid grid-cols-3 gap-1.5 border-t border-slate-200 pt-2 text-center text-[11px]">
              <div className={selectedProgress.readingCompleted ? 'font-medium text-sky-700' : 'text-slate-400'}>
                阅读：{selectedProgress.readingCompleted ? '已读' : '未读'}
              </div>
              <div className={selectedProgress.notesCompleted ? 'font-medium text-sky-700' : 'text-slate-400'}>
                笔记：{selectedProgress.notesCompleted ? '已记' : '未记'}
              </div>
              <div className={selectedProgress.labCompleted ? 'font-medium text-sky-700' : 'text-slate-400'}>
                实验：{selectedProgress.labCompleted ? '已做' : '未做'}
              </div>
            </div>
          </div>

          {/* 6-Dimension Compact Scores */}
          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-slate-700">六维掌握度评估 (0~4)</p>
            <div className="grid grid-cols-2 gap-1.5">
              {DIMENSION_META.map((dim) => {
                const score = selectedProgress.dimensions[dim.key];
                return (
                  <div
                    key={dim.key}
                    className="flex items-center justify-between rounded border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 text-[11px]"
                  >
                    <span className="text-slate-600">{dim.label}</span>
                    <span className="font-mono font-semibold tabular-nums text-slate-900">
                      {score}/4
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Downstream Dependents */}
          {dependents.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-slate-500">
                掌握本节后将直接支撑 ({dependents.length})
              </p>
              <div className="flex flex-wrap gap-1.5">
                {dependents.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => onSelectNode(d.id)}
                    className="rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-sky-700 hover:border-sky-300 hover:bg-sky-50"
                  >
                    {d.shortTitle}
                  </button>
                ))}
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={() => onOpenStudyNode(selectedNode.id, selectedProgress.activeStep)}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-sky-600 px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-sky-700"
          >
            进入「{selectedNode.shortTitle}」10 步深度学习工作台
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </aside>
      </div>
    </div>
  );
}
