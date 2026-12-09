import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Code2,
  ExternalLink,
  FlaskConical,
  RefreshCw,
  Save,
  ShieldAlert,
} from 'lucide-react';
import {
  CURRICULUM_NODE_MAP,
  CURRICULUM_NODES,
  CURRICULUM_STAGES,
} from '../curriculum/curriculumData';
import {
  type applyAssessmentResult,
  getDimensionAverage,
  getDownstreamDependents,
  getNodeProgress,
  getUnmetPrerequisites,
} from '../curriculum/masteryEngine';
import {
  DIMENSION_META,
  MASTERY_LEVEL_META,
  type CurriculumNode,
  type NodeProgressRecord,
  type ProgressMap,
} from '../curriculum/types';
import type { KnowledgeTopicId } from '../knowledge/networkKnowledge';
import { AiMentorPanel } from './AiMentorPanel';
import { MasteryLevelLabel, MasteryStatusTag } from './MasteryStatusBadge';

type RawAssessmentPayload = Parameters<typeof applyAssessmentResult>[1];

const STUDY_STEPS = [
  { step: 1, title: '学习目标' },
  { step: 2, title: '前置知识' },
  { step: 3, title: '概念讲解' },
  { step: 4, title: '技术原理' },
  { step: 5, title: '技术文档' },
  { step: 6, title: '案例分析' },
  { step: 7, title: '知识验证' },
  { step: 8, title: '补充学习' },
  { step: 9, title: '综合考核' },
  { step: 10, title: '掌握确认' },
] as const;

interface NodeStudyWorkspaceProps {
  node: CurriculumNode;
  progress: NodeProgressRecord;
  progressMap: ProgressMap;
  onSelectNode: (nodeId: string, step?: number) => void;
  onUpdateActivity: (
    nodeId: string,
    patch: Partial<
      Pick<
        NodeProgressRecord,
        'readingCompleted' | 'notesCompleted' | 'labCompleted' | 'studyNotes' | 'activeStep'
      >
    >
  ) => void;
  onAssessmentResult: (nodeId: string, rawOutcome: RawAssessmentPayload) => void;
  onMarkNeedsReview: (nodeId: string) => void;
  onOpenInteractiveLab: (lab: NonNullable<CurriculumNode['interactiveLab']>) => void;
  onOpenKnowledgeTopic: (topicId: KnowledgeTopicId, tab?: 'beginner' | 'code') => void;
  onBackToDashboard: () => void;
}

export function NodeStudyWorkspace({
  node,
  progress,
  progressMap,
  onSelectNode,
  onUpdateActivity,
  onAssessmentResult,
  onMarkNeedsReview,
  onOpenInteractiveLab,
  onOpenKnowledgeTopic,
  onBackToDashboard,
}: NodeStudyWorkspaceProps) {
  const [notesDraft, setNotesDraft] = useState(progress.studyNotes);
  const [notesSavedFlash, setNotesSavedFlash] = useState(false);

  useEffect(() => {
    setNotesDraft(progress.studyNotes);
    setNotesSavedFlash(false);
  }, [node.id, progress.studyNotes]);

  const activeStep = Math.max(1, Math.min(10, progress.activeStep || 1));
  const stage = CURRICULUM_STAGES.find((s) => s.id === node.stageId);

  const unmet = useMemo(
    () => getUnmetPrerequisites(node.id, CURRICULUM_NODES, progressMap),
    [node.id, progressMap]
  );

  const dependents = useMemo(
    () => getDownstreamDependents(node.id, CURRICULUM_NODES),
    [node.id]
  );

  const avgScore = getDimensionAverage(progress.dimensions);

  const handleStepChange = (step: number) => {
    const clamped = Math.max(1, Math.min(10, step));
    onUpdateActivity(node.id, { activeStep: clamped });
  };

  const handleSaveNotes = () => {
    onUpdateActivity(node.id, {
      studyNotes: notesDraft,
      notesCompleted: notesDraft.trim().length > 0 ? true : progress.notesCompleted,
    });
    setNotesSavedFlash(true);
    window.setTimeout(() => setNotesSavedFlash(false), 2000);
  };

  return (
    <div className="space-y-4">
      <section className="rounded-xl border border-slate-800/90 bg-[#0B111E] p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <button
                type="button"
                onClick={onBackToDashboard}
                className="inline-flex items-center gap-1 text-slate-400 transition-colors hover:text-sky-300"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                返回掌握总览
              </button>
              <span className="text-slate-600">/</span>
              <span className="font-mono text-sky-300">{stage?.title}</span>
            </div>
            <h2 className="text-base font-semibold tracking-tight text-slate-100 sm:text-lg">
              {node.title}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 rounded-lg border border-slate-800 bg-[#0E1525] px-3 py-1.5">
              <MasteryStatusTag status={progress.status} />
              <span className="text-slate-700">|</span>
              <MasteryLevelLabel level={progress.masteryLevel} />
            </div>

            <label className="sr-only" htmlFor="node-switcher-select">
              切换知识点
            </label>
            <select
              id="node-switcher-select"
              value={node.id}
              onChange={(e) => onSelectNode(e.target.value)}
              className="max-w-[220px] rounded-lg border border-slate-700/90 bg-[#0E1525] px-2.5 py-1.5 text-xs text-slate-200 focus:border-sky-400 focus:outline-none"
            >
              {CURRICULUM_STAGES.map((st) => (
                <optgroup key={st.id} label={st.title}>
                  {CURRICULUM_NODES.filter((n) => n.stageId === st.id).map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.shortTitle}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </div>
        </div>

        {unmet.direct.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/40 bg-[#1D150B] px-3.5 py-2.5 text-xs">
            <div className="flex items-center gap-2 text-amber-200">
              <ShieldAlert className="h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
              <span>
                前置知识尚未全部掌握（允许提前浏览，但深入学习前建议补齐）：
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {unmet.direct.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onSelectNode(p.id, 1)}
                  className="rounded border border-amber-400/50 bg-[#0B111E] px-2 py-0.5 text-[11px] font-medium text-amber-200 hover:bg-amber-500/20"
                >
                  去掌握：{p.shortTitle}
                </button>
              ))}
            </div>
          </div>
        )}

        <nav
          aria-label="10 步动态学习流程"
          className="mt-3.5 grid grid-cols-2 gap-1.5 sm:grid-cols-5 lg:grid-cols-10"
        >
          {STUDY_STEPS.map(({ step, title }) => {
            const isCurrent = activeStep === step;
            const isAssessmentStep = step === 9;
            return (
              <button
                key={step}
                type="button"
                onClick={() => handleStepChange(step)}
                aria-current={isCurrent ? 'step' : undefined}
                className={`flex items-center justify-center gap-1 rounded-lg border px-2 py-2 text-xs font-medium transition-colors ${
                  isCurrent
                    ? isAssessmentStep
                      ? 'border-violet-400/70 bg-violet-500/20 text-violet-100'
                      : 'border-sky-400/70 bg-sky-500/20 text-sky-100'
                    : 'border-slate-800/90 bg-[#0E1525] text-slate-400 hover:border-slate-700 hover:text-slate-200'
                }`}
              >
                <span className="font-mono text-[10px] opacity-80">{step}.</span>
                <span className="truncate">{title}</span>
              </button>
            );
          })}
        </nav>
      </section>

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-12">
        <section className="space-y-4 rounded-xl border border-slate-800/90 bg-[#0B111E] p-4 sm:p-5 lg:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-3">
            <h3 className="text-sm font-semibold text-slate-100">
              步骤 {activeStep} / 10：{STUDY_STEPS[activeStep - 1].title}
            </h3>
            <span className="font-mono text-[11px] text-slate-400">
              动态非线性学习 · 按理解深度推进
            </span>
          </div>

          {activeStep === 1 && (
            <div className="space-y-4">
              <p className="text-xs leading-relaxed text-slate-300">
                在进入概念与源码之前，请先明确本节最终必须独立讲清楚的硬性目标。读完资料不等于掌握——你需要在步骤 9 脱离教材完成这些目标的验证。
              </p>
              <ul className="space-y-2">
                {node.learningGoals.map((goal, idx) => (
                  <li
                    key={idx}
                    className="flex items-start gap-2.5 rounded-lg border border-slate-800/90 bg-[#0E1525] px-3.5 py-2.5 text-xs leading-relaxed text-slate-100"
                  >
                    <span className="mt-0.5 font-mono text-[11px] font-semibold text-sky-400">
                      0{idx + 1}
                    </span>
                    <span>{goal}</span>
                  </li>
                ))}
              </ul>
              <div className="rounded-lg border border-slate-800 bg-[#0E1525] p-3.5 text-xs text-slate-300">
                <p className="font-semibold text-slate-100">本节考核预告（步骤 9）</p>
                <p className="mt-1 leading-relaxed text-slate-400">{node.assessmentTask}</p>
              </div>
            </div>
          )}

          {activeStep === 2 && (
            <div className="space-y-4">
              <div>
                <h4 className="text-xs font-semibold text-slate-200">
                  直接前置知识 ({node.prerequisites.length})
                </h4>
                {node.prerequisites.length === 0 ? (
                  <p className="mt-2 rounded-lg border border-emerald-500/35 bg-[#0C1D1A] px-3.5 py-3 text-xs text-emerald-200">
                    本知识点为零前置地基节点，可直接从头建立正确心智模型。
                  </p>
                ) : (
                  <div className="mt-2 space-y-2">
                    {node.prerequisites.map((pid) => {
                      const pNode = CURRICULUM_NODE_MAP[pid];
                      if (!pNode) return null;
                      const pRec = getNodeProgress(progressMap, pid);
                      return (
                        <div
                          key={pid}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800/90 bg-[#0E1525] px-3.5 py-2.5"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-slate-100">{pNode.title}</p>
                            <p className="mt-0.5 text-[11px] text-slate-400">
                              {pNode.conceptSummary.slice(0, 88)}...
                            </p>
                          </div>
                          <div className="flex items-center gap-2.5">
                            <MasteryStatusTag status={pRec.status} compact />
                            <button
                              type="button"
                              onClick={() => onSelectNode(pid, pRec.activeStep)}
                              className="rounded border border-slate-700 bg-[#0B111E] px-2.5 py-1 text-[11px] font-medium text-sky-200 hover:border-sky-400/60"
                            >
                              进入学习
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {unmet.transitive.length > unmet.direct.length && (
                <div className="rounded-lg border border-amber-500/35 bg-[#1D150B] p-3.5 text-xs">
                  <p className="font-semibold text-amber-300">
                    更上游尚未掌握的间接基础 ({unmet.transitive.length - unmet.direct.length})
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {unmet.transitive
                      .filter((t) => !unmet.direct.some((d) => d.id === t.id))
                      .map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => onSelectNode(t.id, 1)}
                          className="rounded border border-amber-400/40 bg-[#0B111E] px-2 py-1 text-[11px] text-amber-200 hover:bg-amber-500/20"
                        >
                          {t.shortTitle}
                        </button>
                      ))}
                  </div>
                </div>
              )}

              {dependents.length > 0 && (
                <div>
                  <h4 className="text-xs font-semibold text-slate-300">
                    掌握本节后，将直接支撑以下后续内容 ({dependents.length})
                  </h4>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {dependents.map((d) => (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => onSelectNode(d.id, 1)}
                        className="rounded-md border border-slate-800 bg-[#0E1525] px-2.5 py-1.5 text-xs text-sky-200 hover:border-sky-400/60"
                      >
                        {d.title}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {activeStep === 3 && (
            <div className="space-y-4">
              <div className="rounded-lg border border-slate-800/90 bg-[#0E1525] p-4">
                <p className="text-xs font-semibold text-sky-300">核心知识模型</p>
                <p className="mt-2 text-sm leading-relaxed text-slate-100">
                  {node.conceptSummary}
                </p>
              </div>
              <div className="rounded-lg border border-sky-500/30 bg-[#0C192A] p-4">
                <p className="text-xs font-semibold text-sky-200">直观工程类比（建立心智模型）</p>
                <p className="mt-2 text-xs leading-relaxed text-slate-200">{node.analogy}</p>
              </div>
            </div>
          )}

          {activeStep === 4 && (
            <div className="space-y-4">
              <ol className="space-y-2.5">
                {node.mechanismSteps.map((mech, idx) => (
                  <li
                    key={idx}
                    className="flex items-start gap-3 rounded-lg border border-slate-800/90 bg-[#0E1525] p-3.5 text-xs leading-relaxed text-slate-200"
                  >
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-sky-500/20 font-mono text-[11px] font-semibold text-sky-300">
                      {idx + 1}
                    </span>
                    <span>{mech}</span>
                  </li>
                ))}
              </ol>

              {node.sourceCodeSnippet && (
                <div className="rounded-lg border border-slate-800 bg-[#080D18] p-3.5">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-violet-300">
                      <Code2 className="h-4 w-4" aria-hidden="true" />
                      核心源码结构：{node.sourceCodeModule ?? 'Mihomo / Go Core'}
                    </span>
                    {node.interactiveLab?.knowledgeTopicId && (
                      <button
                        type="button"
                        onClick={() =>
                          onOpenKnowledgeTopic(node.interactiveLab!.knowledgeTopicId!, 'code')
                        }
                        className="rounded border border-violet-400/50 bg-violet-500/15 px-2.5 py-1 text-[11px] font-medium text-violet-200 hover:bg-violet-500/25"
                      >
                        打开完整 Go 源码抽屉
                      </button>
                    )}
                  </div>
                  <pre className="overflow-x-auto rounded border border-slate-800/90 bg-[#050811] p-3 font-mono text-[11px] leading-relaxed text-slate-200">
                    <code>{node.sourceCodeSnippet}</code>
                  </pre>
                </div>
              )}
            </div>
          )}

          {activeStep === 5 && (
            <div className="space-y-3">
              <p className="text-xs text-slate-400">
                以下是本知识点对应的真实 RFC 标准、Go 官方文档、Linux 内核文档或 Mihomo 仓库源码。请带着步骤 1 的目标去查证底层细节。
              </p>
              {node.docs.map((docItem, idx) => (
                <a
                  key={idx}
                  href={docItem.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block rounded-lg border border-slate-800/90 bg-[#0E1525] p-3.5 transition-colors hover:border-sky-400/60"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs font-semibold text-sky-200">{docItem.title}</p>
                      <p className="mt-0.5 font-mono text-[11px] text-slate-400">
                        来源：{docItem.source}
                      </p>
                    </div>
                    <ExternalLink className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-slate-300">
                    为什么读这篇：{docItem.whyRead}
                  </p>
                </a>
              ))}
            </div>
          )}

          {activeStep === 6 && (
            <div className="space-y-4">
              <div className="space-y-3 rounded-lg border border-slate-800/90 bg-[#0E1525] p-4">
                <h4 className="text-sm font-semibold text-amber-200">{node.caseTitle}</h4>
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                    故障 / 工程场景
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-200">
                    {node.caseScenario}
                  </p>
                </div>
                <div className="border-t border-slate-800 pt-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-400">
                    根因分析与验证方案
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-200">
                    {node.caseResolution}
                  </p>
                </div>
              </div>

              {node.interactiveLab && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-sky-500/40 bg-[#0C1A2C] p-4">
                  <div className="space-y-1">
                    <p className="flex items-center gap-1.5 text-xs font-semibold text-sky-200">
                      <FlaskConical className="h-4 w-4 text-sky-400" aria-hidden="true" />
                      配套交互式原理实验室（动手验证）
                    </p>
                    <p className="text-xs text-slate-300">
                      直接进入实验室亲手触发数据包流转、观察路由表 / Fake-IP 表 / 规则栈变化。
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenInteractiveLab(node.interactiveLab!)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-sky-400/60 bg-sky-500/25 px-3.5 py-2 text-xs font-semibold text-sky-100 hover:bg-sky-500/35"
                  >
                    {node.interactiveLab.label}
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              )}
            </div>
          )}

          {activeStep === 7 && (
            <AiMentorPanel
              node={node}
              progress={progress}
              mode="probe"
              probeMode="verify"
              onJumpToNode={onSelectNode}
              onAssessmentCompleted={(raw) => onAssessmentResult(node.id, raw)}
              onGoToStep={handleStepChange}
            />
          )}

          {activeStep === 8 && (
            <div className="space-y-4">
              {progress.lastAssessment && !progress.lastAssessment.passed && (
                <div className="space-y-3 rounded-lg border border-rose-500/45 bg-[#201118] p-4">
                  <div className="flex items-center gap-2 text-xs font-semibold text-rose-300">
                    <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                    <span>上一次考核未通过 · 导师针对你的错误重新组织的讲解</span>
                  </div>
                  <p className="whitespace-pre-wrap text-xs leading-relaxed text-slate-100">
                    {progress.lastAssessment.reorganizedExplanation}
                  </p>
                  {progress.lastAssessment.flawedMentalModels.length > 0 && (
                    <div>
                      <p className="text-[11px] font-semibold text-rose-300">暴露的错误心智模型：</p>
                      <ul className="mt-1 list-disc space-y-1 pl-4 text-xs text-rose-100/90">
                        {progress.lastAssessment.flawedMentalModels.map((item, i) => (
                          <li key={i}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {progress.lastAssessment.weakPrerequisiteIds.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      <span className="text-[11px] font-semibold text-amber-300">
                        需回去补强的前置知识：
                      </span>
                      {progress.lastAssessment.weakPrerequisiteIds.map((pid) => {
                        const p = CURRICULUM_NODE_MAP[pid];
                        if (!p) return null;
                        return (
                          <button
                            key={pid}
                            type="button"
                            onClick={() => onSelectNode(pid, 3)}
                            className="rounded border border-amber-400/50 bg-[#0B111E] px-2 py-0.5 text-[11px] text-amber-200 hover:bg-amber-500/20"
                          >
                            {p.shortTitle}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              <div className="space-y-2.5">
                <h4 className="text-xs font-semibold text-slate-200">
                  高频错误心智模型纠偏（务必逐条对照自查）
                </h4>
                {node.commonMisconceptions.map((item, idx) => (
                  <div
                    key={idx}
                    className="space-y-1.5 rounded-lg border border-slate-800/90 bg-[#0E1525] p-3.5 text-xs"
                  >
                    <p className="text-rose-300">
                      <span className="font-semibold">常见误区：</span>
                      {item.misconception}
                    </p>
                    <p className="leading-relaxed text-emerald-200">
                      <span className="font-semibold">正确机制：</span>
                      {item.correction}
                    </p>
                  </div>
                ))}
              </div>

              <AiMentorPanel
                node={node}
                progress={progress}
                mode="probe"
                probeMode="remediate"
                onJumpToNode={onSelectNode}
                onAssessmentCompleted={(raw) => onAssessmentResult(node.id, raw)}
                onGoToStep={handleStepChange}
              />
            </div>
          )}

          {activeStep === 9 && (
            <AiMentorPanel
              node={node}
              progress={progress}
              mode="assess"
              onJumpToNode={onSelectNode}
              onAssessmentCompleted={(raw) => onAssessmentResult(node.id, raw)}
              onGoToStep={handleStepChange}
            />
          )}

          {activeStep === 10 && (
            <div className="space-y-4">
              <div
                className={`rounded-lg border p-4 ${
                  progress.status === 'mastered'
                    ? 'border-emerald-500/45 bg-[#0C1D1A]'
                    : 'border-slate-800 bg-[#0E1525]'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {progress.status === 'mastered' ? (
                      <CheckCircle2 className="h-5 w-5 text-emerald-400" aria-hidden="true" />
                    ) : (
                      <BookOpen className="h-5 w-5 text-slate-400" aria-hidden="true" />
                    )}
                    <div>
                      <p className="text-sm font-semibold text-slate-100">
                        当前状态：<MasteryStatusTag status={progress.status} /> · 等级：
                        <MasteryLevelLabel level={progress.masteryLevel} />
                      </p>
                      <p className="mt-0.5 text-xs text-slate-400">
                        {MASTERY_LEVEL_META[progress.masteryLevel].criteria}
                      </p>
                    </div>
                  </div>
                  <span className="font-mono text-sm font-semibold text-slate-100 tabular-nums">
                    六维均分 {avgScore.toFixed(1)} / 4.0
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {DIMENSION_META.map((dim) => {
                  const score = progress.dimensions[dim.key];
                  const pct = Math.round((score / 4) * 100);
                  return (
                    <div
                      key={dim.key}
                      className="rounded-lg border border-slate-800/90 bg-[#0E1525] p-3"
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-200">{dim.label}</span>
                        <span className="font-mono font-semibold text-sky-300 tabular-nums">
                          {score} / 4
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-400">{dim.question}</p>
                      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                        <div
                          className={`h-full rounded-full ${
                            score >= 3
                              ? 'bg-emerald-400'
                              : score >= 2
                                ? 'bg-sky-400'
                                : 'bg-amber-400'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              {progress.lastAssessment && (
                <div className="space-y-2.5 rounded-lg border border-slate-800/90 bg-[#0E1525] p-4 text-xs">
                  <p className="font-semibold text-slate-100">最近一次严格考核反馈</p>
                  {progress.lastAssessment.strengths.length > 0 && (
                    <div>
                      <p className="text-[11px] font-semibold text-emerald-300">已验证亮点：</p>
                      <ul className="mt-1 list-disc space-y-0.5 pl-4 text-slate-300">
                        {progress.lastAssessment.strengths.map((s, i) => (
                          <li key={i}>{s}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {progress.lastAssessment.reorganizedExplanation && (
                    <p className="whitespace-pre-wrap leading-relaxed text-slate-300">
                      {progress.lastAssessment.reorganizedExplanation}
                    </p>
                  )}
                  {progress.lastAssessment.nextChallengeQuestion && (
                    <div className="rounded border border-sky-500/35 bg-[#0C192A] p-2.5">
                      <p className="text-[11px] font-semibold text-sky-300">进阶源码/架构挑战：</p>
                      <p className="mt-0.5 text-slate-100">
                        {progress.lastAssessment.nextChallengeQuestion}
                      </p>
                    </div>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-3">
                <button
                  type="button"
                  onClick={() => handleStepChange(9)}
                  className="rounded-lg border border-violet-400/50 bg-violet-500/20 px-3.5 py-2 text-xs font-semibold text-violet-100 hover:bg-violet-500/30"
                >
                  重新参加综合考核（冲击更高掌握等级）
                </button>
                <button
                  type="button"
                  onClick={() => onMarkNeedsReview(node.id)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/45 bg-[#201118] px-3.5 py-2 text-xs font-medium text-rose-200 hover:bg-rose-500/20"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  发现遗忘 · 主动标记为「需要复习」
                </button>
              </div>
            </div>
          )}

          <div className="flex items-center justify-between border-t border-slate-800/80 pt-3.5">
            <button
              type="button"
              disabled={activeStep <= 1}
              onClick={() => handleStepChange(activeStep - 1)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700/90 bg-[#0E1525] px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-slate-600 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              上一步
            </button>
            <button
              type="button"
              disabled={activeStep >= 10}
              onClick={() => handleStepChange(activeStep + 1)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-sky-400/50 bg-sky-500/20 px-3.5 py-1.5 text-xs font-semibold text-sky-100 transition-colors hover:bg-sky-500/30 disabled:cursor-not-allowed disabled:opacity-40"
            >
              下一步：{activeStep < 10 ? STUDY_STEPS[activeStep].title : '已完成'}
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </section>

        <aside
          aria-label="学习活动与个人笔记"
          className="space-y-4 rounded-xl border border-slate-800/90 bg-[#0B111E] p-4 lg:col-span-4"
        >
          <div>
            <h3 className="text-xs font-semibold text-slate-100">
              学习活动记录（阅读 / 笔记 / 实验 ≠ 掌握）
            </h3>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
              勾选下方活动仅记录学习轨迹，最多进入「待验证」状态；只有通过步骤 9 综合考核才能升级为「已掌握」。
            </p>
            <div className="mt-3 space-y-2">
              <label className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-800/90 bg-[#0E1525] px-3 py-2 text-xs">
                <span className="text-slate-200">阅读完成（概念 / 原理 / 文档）</span>
                <input
                  type="checkbox"
                  checked={progress.readingCompleted}
                  onChange={(e) =>
                    onUpdateActivity(node.id, { readingCompleted: e.target.checked })
                  }
                  className="h-4 w-4 accent-sky-400"
                />
              </label>
              <label className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-800/90 bg-[#0E1525] px-3 py-2 text-xs">
                <span className="text-slate-200">笔记完成（用自己的话归纳要点）</span>
                <input
                  type="checkbox"
                  checked={progress.notesCompleted}
                  onChange={(e) =>
                    onUpdateActivity(node.id, { notesCompleted: e.target.checked })
                  }
                  className="h-4 w-4 accent-sky-400"
                />
              </label>
              <label className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-800/90 bg-[#0E1525] px-3 py-2 text-xs">
                <span className="text-slate-200">实验完成（实验室复现 / 抓包源码验证）</span>
                <input
                  type="checkbox"
                  checked={progress.labCompleted}
                  onChange={(e) =>
                    onUpdateActivity(node.id, { labCompleted: e.target.checked })
                  }
                  className="h-4 w-4 accent-sky-400"
                />
              </label>
            </div>
          </div>

          <div className="border-t border-slate-800/80 pt-3.5">
            <div className="mb-1.5 flex items-center justify-between">
              <label htmlFor={`notes-${node.id}`} className="text-xs font-semibold text-slate-200">
                个人原理解构笔记
              </label>
              {notesSavedFlash && (
                <span className="text-[11px] font-medium text-emerald-300">已保存</span>
              )}
            </div>
            <textarea
              id={`notes-${node.id}`}
              rows={6}
              value={notesDraft}
              onChange={(e) => setNotesDraft(e.target.value)}
              placeholder="记录你的核心疑问、调用链草图、抓包命令或纠偏要点……"
              className="w-full rounded-lg border border-slate-700/90 bg-[#080D18] px-3 py-2 text-xs leading-relaxed text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
            />
            <button
              type="button"
              onClick={handleSaveNotes}
              className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-700/90 bg-[#121A2B] px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:border-sky-400/50 hover:text-sky-100"
            >
              <Save className="h-3.5 w-3.5" aria-hidden="true" />
              保存笔记
            </button>
          </div>

          <div className="border-t border-slate-800/80 pt-3.5">
            <button
              type="button"
              onClick={() => handleStepChange(9)}
              className="w-full rounded-lg border border-violet-400/55 bg-violet-500/20 px-3.5 py-2.5 text-xs font-semibold text-violet-100 transition-colors hover:bg-violet-500/30"
            >
              直接进入步骤 9 综合掌握考核
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
}
