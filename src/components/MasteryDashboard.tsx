import {
  AlertTriangle,
  ArrowRight,
  Award,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Compass,
  GitBranch,
  History,
  Layers,
  ShieldAlert,
} from 'lucide-react';
import {
  CURRICULUM_NODE_MAP,
  CURRICULUM_NODES,
} from '../curriculum/curriculumData';
import { getNodeProgress } from '../curriculum/masteryEngine';
import type {
  DashboardSummary,
  GraduationReadiness,
  ProgressMap,
} from '../curriculum/types';
import { MasteryLevelLabel, MasteryStatusTag, STATUS_VISUALS } from './MasteryStatusBadge';

interface MasteryDashboardProps {
  summary: DashboardSummary;
  graduation: GraduationReadiness;
  progressMap: ProgressMap;
  onOpenNode: (nodeId: string, step?: number) => void;
  onOpenGraph: () => void;
  onOpenLabs: () => void;
}

export function MasteryDashboard({
  summary,
  graduation,
  progressMap,
  onOpenNode,
  onOpenGraph,
  onOpenLabs,
}: MasteryDashboardProps) {
  const masteredPct =
    summary.totalNodes > 0
      ? Math.round((summary.masteredNodes.length / summary.totalNodes) * 100)
      : 0;

  return (
    <div className="space-y-5">
      {/* Core Mastery Principle Banner (Zero schedules, zero deadlines) */}
      <section className="rounded-xl border border-slate-800/90 bg-[#0B111E] p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-sky-300">
              <Compass className="h-4 w-4" aria-hidden="true" />
              <span>以知识掌握度为驱动 · 取消固定周次与截止日期</span>
            </div>
            <h2 className="text-lg font-semibold tracking-tight text-slate-100">
              Clash / Mihomo 深度原理与内核开发掌握度总览
            </h2>
            <p className="text-xs leading-relaxed text-slate-400">
              核心原则：<strong className="text-slate-200">没有真正理解的知识，不允许仅因阅读过资料或做完笔记就被视为已掌握。</strong>
              请按自己的理解节奏推进，通过六维独立考核解锁后续知识依赖图谱。
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onOpenGraph}
              className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/45 bg-sky-500/15 px-3.5 py-2 text-xs font-semibold text-sky-200 transition-colors hover:bg-sky-500/25"
            >
              <GitBranch className="h-3.5 w-3.5" aria-hidden="true" />
              浏览知识依赖图谱
            </button>
            <button
              type="button"
              onClick={onOpenLabs}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700/90 bg-[#121A2B] px-3.5 py-2 text-xs font-medium text-slate-200 transition-colors hover:border-slate-600 hover:bg-slate-800"
            >
              进入交互式拓扑实验室
            </button>
          </div>
        </div>

        {/* 5 Mastery Metrics Grid (No calendar/date/week metrics!) */}
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          <MetricCard
            label="已验证掌握"
            value={`${summary.masteredNodes.length} / ${summary.totalNodes}`}
            sub={`掌握度占比 ${masteredPct}%`}
            accent="text-emerald-300"
          />
          <MetricCard
            label="待验证考核"
            value={String(summary.pendingNodes.length)}
            sub="已初学，待独立证明理解"
            accent="text-amber-300"
          />
          <MetricCard
            label="正在学习"
            value={String(summary.learningNodes.length)}
            sub="阅读 / 笔记 / 实操进行中"
            accent="text-sky-300"
          />
          <MetricCard
            label="需要复习 / 薄弱"
            value={String(summary.weakNodes.length)}
            sub="复测暴露漏洞或需巩固"
            accent={summary.weakNodes.length > 0 ? 'text-rose-300' : 'text-slate-300'}
          />
          <MetricCard
            label="六维评估均分"
            value={summary.averageMasteryScore > 0 ? `${summary.averageMasteryScore} / 4` : '未评估'}
            sub="仅统计通过考核记录"
            accent="text-violet-300"
          />
        </div>
      </section>

      {/* Recommended Next Study Actions (Dependency & Weakness Driven) */}
      <section
        aria-label="推荐的下一项学习内容"
        className="rounded-xl border border-slate-800/90 bg-[#0B111E] p-4 sm:p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-100">
              推荐的下一项学习内容（基于前置依赖与薄弱诊断自动计算）
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              优先补齐阻塞当前学习的未掌握前置知识，其次修复薄弱点与完成待验证考核，最后解锁已就绪的新主干。
            </p>
          </div>
        </div>

        <div className="mt-3.5 grid grid-cols-1 gap-3 md:grid-cols-2">
          {summary.recommendations.map((rec, index) => {
            const nodeProgress = getNodeProgress(progressMap, rec.node.id);
            const priorityMeta =
              rec.priority === 'remediate_prereq'
                ? { label: '优先补齐前置基础', tone: 'text-rose-300 border-rose-500/40 bg-[#1F1219]' }
                : rec.priority === 'review_weak'
                  ? { label: '巩固薄弱理解', tone: 'text-rose-300 border-rose-500/35 bg-[#1B1218]' }
                  : rec.priority === 'verify_pending'
                    ? { label: '进入严格考核验证', tone: 'text-amber-300 border-amber-500/40 bg-[#1E170D]' }
                    : rec.priority === 'continue_learning'
                      ? { label: '继续当前深度学习', tone: 'text-sky-300 border-sky-500/40 bg-[#0F1B2E]' }
                      : { label: '前置已就绪 · 可解锁', tone: 'text-emerald-300 border-emerald-500/35 bg-[#0C1D1A]' };

            const targetStep =
              rec.priority === 'verify_pending'
                ? 7
                : rec.priority === 'review_weak'
                  ? 8
                  : nodeProgress.activeStep;

            return (
              <div
                key={rec.node.id}
                className={`flex flex-col justify-between rounded-xl border p-4 ${priorityMeta.tone}`}
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold">
                      #{index + 1} · {priorityMeta.label}
                    </span>
                    <MasteryStatusTag status={nodeProgress.status} compact />
                  </div>
                  <h4 className="mt-1.5 text-sm font-semibold text-slate-100">
                    {rec.node.title}
                  </h4>
                  <p className="mt-1 text-xs leading-relaxed text-slate-300">{rec.reason}</p>
                </div>

                <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/70 pt-3">
                  <span className="font-mono text-[11px] text-slate-400">
                    阶段 {rec.node.stageId} · 前置依赖 {rec.node.prerequisites.length} 项
                  </span>
                  <button
                    type="button"
                    onClick={() => onOpenNode(rec.node.id, targetStep)}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-700/90 bg-[#0B111E] px-3 py-1.5 text-xs font-semibold text-slate-100 transition-colors hover:border-sky-400/60 hover:text-sky-200"
                  >
                    {rec.priority === 'verify_pending' ? '立即开始验证考核' : '进入 10 步深度学习'}
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Main Diagnostic Grid: Left (Missing Prereqs, Weak Nodes, Recent Reviews) + Right (9 Stages + Graduation) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Left 5 cols: Gaps, Weak Points, Active Lists & Recent Reviews */}
        <div className="space-y-4 lg:col-span-5">
          {/* Missing Prerequisites */}
          <section className="rounded-xl border border-slate-800/90 bg-[#0B111E] p-4">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-amber-400" aria-hidden="true" />
              <h3 className="text-sm font-semibold text-slate-100">
                尚未掌握的前置知识 ({summary.missingPrerequisites.length})
              </h3>
            </div>
            <p className="mt-1 text-xs text-slate-400">
              以下基础知识正支撑你当前正在学习或待验证的高阶内容，建议先夯实。
            </p>
            {summary.missingPrerequisites.length > 0 ? (
              <div className="mt-3 space-y-2">
                {summary.missingPrerequisites.map(({ prereq, requiredBy }) => (
                  <button
                    key={prereq.id}
                    type="button"
                    onClick={() => onOpenNode(prereq.id)}
                    className="flex w-full items-center justify-between gap-3 rounded-lg border border-amber-500/30 bg-[#1B150C] px-3 py-2.5 text-left transition-colors hover:border-amber-400/60"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-amber-200">{prereq.title}</p>
                      <p className="mt-0.5 text-[11px] text-slate-400">
                        阻塞：{requiredBy.map((n) => n.shortTitle).join('、')}
                      </p>
                    </div>
                    <ArrowRight className="h-3.5 w-3.5 shrink-0 text-amber-300" aria-hidden="true" />
                  </button>
                ))}
              </div>
            ) : (
              <p className="mt-3 rounded-lg border border-slate-800/80 bg-[#0E1525] px-3 py-2.5 text-xs text-slate-400">
                当前没有被未掌握前置知识阻塞的学习项。提前浏览高阶内容时，系统会自动在此提示缺少的地基。
              </p>
            )}
          </section>

          {/* Weak & Needs Review Nodes */}
          <section className="rounded-xl border border-slate-800/90 bg-[#0B111E] p-4">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-rose-400" aria-hidden="true" />
              <h3 className="text-sm font-semibold text-slate-100">
                薄弱与需复习知识点 ({summary.weakNodes.length})
              </h3>
            </div>
            {summary.weakNodes.length > 0 ? (
              <div className="mt-3 space-y-2">
                {summary.weakNodes.map(({ node, reason, weakestDimension }) => (
                  <button
                    key={node.id}
                    type="button"
                    onClick={() => onOpenNode(node.id, 8)}
                    className="flex w-full items-center justify-between gap-3 rounded-lg border border-rose-500/35 bg-[#201118] px-3 py-2.5 text-left transition-colors hover:border-rose-400/60"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-rose-200">{node.title}</p>
                      <p className="mt-0.5 text-[11px] text-slate-400">
                        短板维度：<span className="font-mono text-rose-300">{weakestDimension}</span> · {reason}
                      </p>
                    </div>
                    <ArrowRight className="h-3.5 w-3.5 shrink-0 text-rose-300" aria-hidden="true" />
                  </button>
                ))}
              </div>
            ) : (
              <p className="mt-3 rounded-lg border border-slate-800/80 bg-[#0E1525] px-3 py-2.5 text-xs text-slate-400">
                目前没有暴露出考核漏洞的薄弱知识点。如果后续复测发现概念模糊，会自动归入此处优先重学。
              </p>
            )}
          </section>

          {/* Active Learning & Pending Verification Quick List */}
          <section className="rounded-xl border border-slate-800/90 bg-[#0B111E] p-4">
            <div className="flex items-center gap-2">
              <ClipboardCheck className="h-4 w-4 text-sky-400" aria-hidden="true" />
              <h3 className="text-sm font-semibold text-slate-100">
                学习中 ({summary.learningNodes.length}) 与待验证 ({summary.pendingNodes.length})
              </h3>
            </div>
            {summary.learningNodes.length + summary.pendingNodes.length > 0 ? (
              <div className="mt-3 space-y-1.5">
                {[...summary.pendingNodes, ...summary.learningNodes].map((node) => {
                  const rec = getNodeProgress(progressMap, node.id);
                  return (
                    <button
                      key={node.id}
                      type="button"
                      onClick={() => onOpenNode(node.id, rec.activeStep)}
                      className="flex w-full items-center justify-between gap-2 rounded-lg border border-slate-800/90 bg-[#0E1525] px-3 py-2 text-left text-xs transition-colors hover:border-slate-600"
                    >
                      <span className="truncate font-medium text-slate-200">{node.title}</span>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className="font-mono text-[11px] text-slate-500">
                          步骤 {rec.activeStep}/10
                        </span>
                        <MasteryStatusTag status={rec.status} compact />
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="mt-3 rounded-lg border border-slate-800/80 bg-[#0E1525] px-3 py-2.5 text-xs text-slate-400">
                尚无进行中的知识点。点击上方推荐项或任意阶段节点开始你的第一步深度学习。
              </p>
            )}
          </section>

          {/* Recently Reviewed / Assessed */}
          <section className="rounded-xl border border-slate-800/90 bg-[#0B111E] p-4">
            <div className="flex items-center gap-2">
              <History className="h-4 w-4 text-violet-400" aria-hidden="true" />
              <h3 className="text-sm font-semibold text-slate-100">最近验证与复习记录</h3>
            </div>
            {summary.recentlyReviewed.length > 0 ? (
              <div className="mt-3 space-y-2">
                {summary.recentlyReviewed.map(({ node, record }) => (
                  <button
                    key={node.id}
                    type="button"
                    onClick={() => onOpenNode(node.id, 10)}
                    className="flex w-full items-center justify-between gap-2 rounded-lg border border-slate-800/80 bg-[#0E1525] px-3 py-2 text-left text-xs transition-colors hover:border-slate-600"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium text-slate-200">{node.title}</p>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        已验证 {record.verificationCount} 次 ·{' '}
                        <MasteryLevelLabel level={record.masteryLevel} />
                      </p>
                    </div>
                    <MasteryStatusTag status={record.status} compact />
                  </button>
                ))}
              </div>
            ) : (
              <p className="mt-3 rounded-lg border border-slate-800/80 bg-[#0E1525] px-3 py-2.5 text-xs text-slate-400">
                尚未产生考核或复习记录。完成任意知识点的“步骤 9 综合考核”后将在此记录。
              </p>
            )}
          </section>
        </div>

        {/* Right 7 cols: 9-Stage Knowledge Mastery Map + Final Graduation Standard */}
        <div className="space-y-4 lg:col-span-7">
          {/* 9 Core Stages */}
          <section className="rounded-xl border border-slate-800/90 bg-[#0B111E] p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Layers className="h-4 w-4 text-sky-400" aria-hidden="true" />
                <h3 className="text-sm font-semibold text-slate-100">
                  九大知识阶段掌握全景（仅统计已验证掌握）
                </h3>
              </div>
              <span className="font-mono text-xs text-slate-400">
                共 {CURRICULUM_NODES.length} 个核心技术知识点
              </span>
            </div>

            <div className="mt-4 space-y-3">
              {summary.stageSummaries.map(({ stage, totalNodes, masteredCount }) => {
                const stageNodes = CURRICULUM_NODES.filter((n) => n.stageId === stage.id);
                const pct = totalNodes > 0 ? Math.round((masteredCount / totalNodes) * 100) : 0;

                return (
                  <div
                    key={stage.id}
                    className="rounded-lg border border-slate-800/90 bg-[#0E1525] p-3.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h4 className="text-xs font-semibold text-slate-100">{stage.title}</h4>
                        <p className="text-[11px] text-slate-400">{stage.subtitle}</p>
                      </div>
                      <span className="font-mono text-xs text-slate-300 tabular-nums">
                        已掌握 <strong className="text-emerald-300">{masteredCount}</strong> /{' '}
                        {totalNodes}
                      </span>
                    </div>

                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                      <div
                        className="h-full rounded-full bg-emerald-400 transition-all duration-300"
                        style={{ width: `${pct}%` }}
                      />
                    </div>

                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {stageNodes.map((node) => {
                        const rec = getNodeProgress(progressMap, node.id);
                        const vis = STATUS_VISUALS[rec.status];
                        return (
                          <button
                            key={node.id}
                            type="button"
                            onClick={() => onOpenNode(node.id, rec.activeStep)}
                            className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs transition-colors hover:border-sky-400/70 ${vis.border} ${vis.bg}`}
                          >
                            <span className="font-medium text-slate-100">{node.shortTitle}</span>
                            <MasteryStatusTag status={rec.status} compact />
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Final Graduation Standard */}
          <section className="rounded-xl border border-slate-800/90 bg-[#0B111E] p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Award className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                <h3 className="text-sm font-semibold text-slate-100">
                  最终毕业标准（掌握度达成追踪）
                </h3>
              </div>
              <span className="font-mono text-xs text-slate-400">
                {graduation.overallReady ? '已达成全部毕业标准' : `已掌握 ${graduation.masteredNodeCount}/${graduation.totalNodeCount} 项`}
              </span>
            </div>

            <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {graduation.pillars.map((pillar) => (
                <div
                  key={pillar.id}
                  className={`rounded-lg border p-3 ${
                    pillar.ready
                      ? 'border-emerald-500/45 bg-[#0C1D1A]'
                      : 'border-slate-800/90 bg-[#0E1525]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-100">{pillar.title}</span>
                    {pillar.ready ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
                    ) : (
                      <span className="shrink-0 font-mono text-[11px] text-slate-400 tabular-nums">
                        {pillar.masteredCount}/{pillar.requiredNodeIds.length}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
                    {pillar.description}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1">
                    {pillar.requiredNodeIds.map((nid) => {
                      const n = CURRICULUM_NODE_MAP[nid];
                      if (!n) return null;
                      const isDone = getNodeProgress(progressMap, nid).status === 'mastered';
                      return (
                        <button
                          key={nid}
                          type="button"
                          onClick={() => onOpenNode(nid)}
                          className={`rounded border px-1.5 py-0.5 text-[10px] font-medium transition-colors ${
                            isDone
                              ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200'
                              : 'border-slate-700/80 bg-[#0B111E] text-slate-400 hover:border-slate-500 hover:text-slate-200'
                          }`}
                        >
                          {n.shortTitle}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

function MetricCard({
  label,
  value,
  sub,
  accent,
}: {
  label: string;
  value: string;
  sub: string;
  accent: string;
}) {
  return (
    <div className="rounded-lg border border-slate-800/90 bg-[#0E1525] px-3.5 py-3">
      <p className="text-[11px] font-medium text-slate-400">{label}</p>
      <p className={`mt-1 font-mono text-xl font-semibold tabular-nums ${accent}`}>{value}</p>
      <p className="mt-0.5 text-[11px] text-slate-500">{sub}</p>
    </div>
  );
}
