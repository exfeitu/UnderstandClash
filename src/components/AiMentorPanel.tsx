import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Loader2,
  MessageSquare,
  Send,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { CURRICULUM_NODE_MAP } from '../curriculum/curriculumData';
import type { applyAssessmentResult } from '../curriculum/masteryEngine';
import type {
  CurriculumNode,
  MentorMessage,
  NodeProgressRecord,
} from '../curriculum/types';

type RawAssessmentPayload = Parameters<typeof applyAssessmentResult>[1];

interface AiMentorPanelProps {
  node: CurriculumNode;
  progress: NodeProgressRecord;
  mode: 'probe' | 'assess';
  probeMode?: 'verify' | 'remediate';
  onJumpToNode: (nodeId: string, step?: number) => void;
  onAssessmentCompleted: (rawOutcome: RawAssessmentPayload) => void;
  onGoToStep?: (step: number) => void;
}

interface ProbeApiResponse {
  reply: string;
  identifiedMisconceptions: string[];
  missingPrerequisiteIds: string[];
  followUpQuestion: string;
  readyForFinalAssessment: boolean;
  error?: string;
}

interface AssessApiResponse {
  passed: boolean;
  dimensions: {
    concept: number;
    principle: number;
    mechanism: number;
    connections: number;
    application: number;
    expression: number;
  };
  strengths: string[];
  flawedMentalModels: string[];
  weakPrerequisiteIds: string[];
  reorganizedExplanation: string;
  nextChallengeQuestion: string;
  error?: string;
}

export function AiMentorPanel({
  node,
  progress,
  mode,
  probeMode = 'verify',
  onJumpToNode,
  onAssessmentCompleted,
  onGoToStep,
}: AiMentorPanelProps) {
  const [messages, setMessages] = useState<MentorMessage[]>([]);
  const [probeInput, setProbeInput] = useState('');
  const [readyForAssess, setReadyForAssess] = useState(false);

  const [explanationInput, setExplanationInput] = useState('');
  const [diagramInput, setDiagramInput] = useState('');

  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setMessages([]);
    setProbeInput('');
    setReadyForAssess(false);
    setExplanationInput('');
    setDiagramInput('');
    setErrorMsg(null);
  }, [node.id, mode, probeMode]);

  const prerequisiteSummaryList = node.prerequisites.map((id) => {
    const p = CURRICULUM_NODE_MAP[id];
    return p ? `${p.id}: ${p.title}` : id;
  });

  const handleSubmitProbe = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = probeInput.trim();
    if (!trimmed || isLoading) return;

    setErrorMsg(null);
    setIsLoading(true);

    const userMsg: MentorMessage = {
      role: 'learner',
      content: trimmed,
      timestamp: new Date().toISOString(),
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setProbeInput('');

    try {
      const res = await fetch('/api/mentor/probe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nodeId: node.id,
          nodeTitle: node.title,
          nodeSummary: `${node.conceptSummary}\n关键机制：${node.mechanismSteps.join(' ')}`,
          prerequisites: prerequisiteSummaryList,
          probingQuestions: node.probingQuestions,
          mode: probeMode,
          history: messages.slice(-6).map((m) => ({
            role: m.role,
            content: m.content,
          })),
          userMessage: trimmed,
        }),
      });

      const data = (await res.json()) as ProbeApiResponse;
      if (!res.ok) {
        setErrorMsg(data.error || `请求失败（HTTP ${res.status}）`);
        return;
      }

      const mentorMsg: MentorMessage = {
        role: 'mentor',
        content: data.reply,
        misconceptions: Array.isArray(data.identifiedMisconceptions)
          ? data.identifiedMisconceptions
          : [],
        missingPrerequisiteIds: Array.isArray(data.missingPrerequisiteIds)
          ? data.missingPrerequisiteIds.filter((id) => Boolean(CURRICULUM_NODE_MAP[id]))
          : [],
        followUpQuestion: data.followUpQuestion,
        timestamp: new Date().toISOString(),
      };
      setMessages([...nextHistory, mentorMsg]);
      if (data.readyForFinalAssessment) {
        setReadyForAssess(true);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? `无法连接 AI 导师接口：${err.message}`
          : '无法连接 AI 导师接口，请检查网络或服务状态。'
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleSubmitAssessment = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedExplanation = explanationInput.trim();
    if (trimmedExplanation.length < 20) {
      setErrorMsg('请至少输入 20 字以上的独立原理解释，不能用简短敷衍回答蒙混过关。');
      return;
    }
    if (isLoading) return;

    setErrorMsg(null);
    setIsLoading(true);

    try {
      const res = await fetch('/api/mentor/assess', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nodeId: node.id,
          nodeTitle: node.title,
          assessmentTask: node.assessmentTask,
          diagramOrTracePrompt: node.diagramOrTracePrompt,
          mechanismSummary: `${node.conceptSummary}\n关键机制：\n${node.mechanismSteps.join('\n')}`,
          prerequisites: prerequisiteSummaryList,
          learnerExplanation: trimmedExplanation,
          learnerDiagram: diagramInput.trim(),
        }),
      });

      const data = (await res.json()) as AssessApiResponse;
      if (!res.ok) {
        setErrorMsg(data.error || `考核请求失败（HTTP ${res.status}）`);
        return;
      }

      onAssessmentCompleted({
        passed: Boolean(data.passed),
        dimensions: data.dimensions,
        strengths: Array.isArray(data.strengths) ? data.strengths : [],
        flawedMentalModels: Array.isArray(data.flawedMentalModels)
          ? data.flawedMentalModels
          : [],
        weakPrerequisiteIds: Array.isArray(data.weakPrerequisiteIds)
          ? data.weakPrerequisiteIds.filter((id) => Boolean(CURRICULUM_NODE_MAP[id]))
          : [],
        reorganizedExplanation: data.reorganizedExplanation ?? '',
        nextChallengeQuestion: data.nextChallengeQuestion ?? '',
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? `无法连接 AI 综合考核服务：${err.message}`
          : '无法连接 AI 综合考核服务，请稍后重试。'
      );
    } finally {
      setIsLoading(false);
    }
  };

  if (mode === 'probe') {
    const isRemediate = probeMode === 'remediate';

    return (
      <div className="space-y-4">
        <div className="rounded-lg border border-slate-800/90 bg-[#0E1525] p-3.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-sky-300">
            <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {isRemediate
                ? '严格导师重构讲解 · 针对暴露出的漏洞换新视角追问'
                : '严格导师苏格拉底追问清单（点击任意问题作为作答起点）'}
            </span>
          </div>
          <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
            导师不会因为你背出定义就判你掌握，而是会通过反问、边界条件和调用链排查你的真实心智模型。
          </p>
          <div className="mt-2.5 space-y-1.5">
            {node.probingQuestions.map((q, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => setProbeInput(`针对问题「${q}」，我的理解是：`)}
                className="flex w-full items-start gap-2 rounded-md border border-slate-800 bg-[#0B111E] px-3 py-2 text-left text-xs text-slate-200 transition-colors hover:border-sky-500/50 hover:text-sky-100"
              >
                <span className="mt-0.5 shrink-0 font-mono text-[11px] text-sky-400">
                  Q{idx + 1}
                </span>
                <span className="leading-relaxed">{q}</span>
              </button>
            ))}
          </div>
        </div>

        {messages.length > 0 && (
          <div className="space-y-3 rounded-lg border border-slate-800/90 bg-[#080D18] p-3.5">
            {messages.map((msg, idx) => (
              <div
                key={idx}
                className={`rounded-lg border p-3 text-xs leading-relaxed ${
                  msg.role === 'learner'
                    ? 'border-sky-500/35 bg-[#0E1D31] text-slate-100'
                    : 'border-slate-700/80 bg-[#0F172A] text-slate-200'
                }`}
              >
                <p className="mb-1 text-[11px] font-semibold text-slate-400">
                  {msg.role === 'learner' ? '你的回答' : '严格技术导师诊断'}
                </p>
                <p className="whitespace-pre-wrap">{msg.content}</p>

                {msg.misconceptions && msg.misconceptions.length > 0 && (
                  <div className="mt-2.5 rounded border border-rose-500/35 bg-[#201118] p-2.5">
                    <p className="flex items-center gap-1.5 text-[11px] font-semibold text-rose-300">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      识别到的心智模型漏洞 / 遗漏细节
                    </p>
                    <ul className="mt-1 list-disc space-y-1 pl-4 text-[11px] text-rose-100/90">
                      {msg.misconceptions.map((m, i) => (
                        <li key={i}>{m}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {msg.missingPrerequisiteIds && msg.missingPrerequisiteIds.length > 0 && (
                  <div className="mt-2.5 rounded border border-amber-500/35 bg-[#1D150B] p-2.5">
                    <p className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-300">
                      <ShieldAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      建议立刻回溯以下前置基础
                    </p>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {msg.missingPrerequisiteIds.map((pid) => {
                        const pNode = CURRICULUM_NODE_MAP[pid];
                        if (!pNode) return null;
                        return (
                          <button
                            key={pid}
                            type="button"
                            onClick={() => onJumpToNode(pid, 3)}
                            className="rounded border border-amber-400/50 bg-[#0B111E] px-2 py-1 text-[11px] font-medium text-amber-200 hover:bg-amber-500/20"
                          >
                            回到：{pNode.shortTitle}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {msg.followUpQuestion && (
                  <div className="mt-2.5 rounded border border-sky-500/35 bg-[#0C1A2C] p-2.5">
                    <p className="text-[11px] font-semibold text-sky-300">下一层深度追问</p>
                    <p className="mt-1 text-xs text-slate-100">{msg.followUpQuestion}</p>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {readyForAssess && onGoToStep && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-500/40 bg-[#0C1D1A] px-3.5 py-2.5">
            <div className="flex items-center gap-2 text-xs text-emerald-200">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
              <span>导师认为你对细节的追问回答已较为扎实，可以进入综合考核验证掌握度。</span>
            </div>
            <button
              type="button"
              onClick={() => onGoToStep(9)}
              className="inline-flex items-center gap-1 rounded-md border border-emerald-400/50 bg-emerald-500/20 px-3 py-1.5 text-xs font-semibold text-emerald-100 hover:bg-emerald-500/30"
            >
              前往步骤 9 综合考核
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-rose-500/45 bg-[#231018] px-3.5 py-2.5 text-xs text-rose-200"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
            <span>{errorMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmitProbe} className="space-y-2.5">
          <label
            htmlFor={`mentor-probe-${node.id}-${probeMode}`}
            className="block text-xs font-medium text-slate-300"
          >
            {isRemediate
              ? '写出你仍然困惑的机制，或尝试用新角度复述刚才卡壳的环节'
              : '用你自己的语言回答导师追问（避免照抄教材原文）'}
          </label>
          <textarea
            id={`mentor-probe-${node.id}-${probeMode}`}
            rows={4}
            value={probeInput}
            onChange={(e) => setProbeInput(e.target.value)}
            placeholder="例如：把你理解的完整数据包流向、内存数据结构和异常分支讲出来，导师会逐层追问并检验是否存在漏洞……"
            className="w-full rounded-lg border border-slate-700/90 bg-[#080D18] px-3 py-2.5 text-xs leading-relaxed text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] text-slate-500">
              由服务器端严格技术导师模型实时分析，不会在错误时伪造结果
            </span>
            <button
              type="submit"
              disabled={isLoading || probeInput.trim().length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg border border-sky-400/60 bg-sky-500/20 px-4 py-2 text-xs font-semibold text-sky-100 transition-colors hover:bg-sky-500/30 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isLoading ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  导师严格审阅中...
                </>
              ) : (
                <>
                  <Send className="h-3.5 w-3.5" aria-hidden="true" />
                  提交给严格导师诊断
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-violet-500/40 bg-[#151226] p-4">
        <div className="flex items-center gap-2 text-xs font-semibold text-violet-300">
          <Sparkles className="h-4 w-4" aria-hidden="true" />
          <span>步骤 9 · 独立原理阐述与综合掌握度考核（唯一升级为「已掌握」的入口）</span>
        </div>
        <p className="mt-2 text-xs font-semibold text-slate-100">{node.assessmentTask}</p>
        <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
          <strong className="text-violet-200">流程图 / 调用链要求：</strong>
          {node.diagramOrTracePrompt}
        </p>
        <p className="mt-2 border-t border-violet-500/20 pt-2 text-[11px] text-slate-400">
          通过标准：概念理解、原理理解、工作机制、技术联系、实际应用、独立表达六大维度均分 ≥ 2.5 且单项不低于 2.0（达到「深入理解」及以上），且无致命心智模型错误。未通过时将自动跳转至「步骤 8 补充学习」并由导师换角度重构讲解。
        </p>
      </div>

      <form onSubmit={handleSubmitAssessment} className="space-y-3.5">
        <div>
          <div className="mb-1 flex items-center justify-between text-xs">
            <label htmlFor={`assess-explain-${node.id}`} className="font-semibold text-slate-200">
              1. 独立原理解释（必填 · 至少 20 字）
            </label>
            <span className="font-mono text-[11px] text-slate-400 tabular-nums">
              已输入 {explanationInput.trim().length} 字
            </span>
          </div>
          <textarea
            id={`assess-explain-${node.id}`}
            rows={6}
            value={explanationInput}
            onChange={(e) => setExplanationInput(e.target.value)}
            placeholder="请脱离教材，完整讲清核心概念、设计原因、底层运行机制、与其他模块的联系，以及在真实网络故障中的排查思路……"
            className="w-full rounded-lg border border-slate-700/90 bg-[#080D18] px-3 py-2.5 text-xs leading-relaxed text-slate-100 placeholder:text-slate-500 focus:border-violet-400 focus:outline-none"
          />
        </div>

        <div>
          <label
            htmlFor={`assess-diagram-${node.id}`}
            className="mb-1 block text-xs font-semibold text-slate-200"
          >
            2. 流程图 / 网络拓扑 / Go 调用链或抓包验证步骤（强烈建议填写，显著提升机制与应用评分）
          </label>
          <textarea
            id={`assess-diagram-${node.id}`}
            rows={4}
            value={diagramInput}
            onChange={(e) => setDiagramInput(e.target.value)}
            placeholder="例如：App -> DNS(198.18.0.x) -> OS Route(0.0.0.0/1) -> TUN -> gVisor -> FindHostByIP -> Tunnel.handleTCPConn -> Match Rules -> Proxy Adapter..."
            className="w-full rounded-lg border border-slate-700/90 bg-[#080D18] px-3 py-2.5 font-mono text-xs leading-relaxed text-slate-100 placeholder:text-slate-500 focus:border-violet-400 focus:outline-none"
          />
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-rose-500/45 bg-[#231018] px-3.5 py-2.5 text-xs text-rose-200"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-[11px] text-slate-400">
            历史已考核次数：<strong className="font-mono text-slate-200">{progress.verificationCount}</strong> 次
          </span>
          <button
            type="submit"
            disabled={isLoading || explanationInput.trim().length < 20}
            className="inline-flex items-center gap-1.5 rounded-lg border border-violet-400/60 bg-violet-500/25 px-4 py-2.5 text-xs font-semibold text-violet-100 transition-colors hover:bg-violet-500/35 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isLoading ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                正在进行六维严格评估...
              </>
            ) : (
              <>
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                提交综合考核并评估掌握度
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
}
