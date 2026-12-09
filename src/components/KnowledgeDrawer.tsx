import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Code2,
  Lightbulb,
  Play,
  Sparkles,
  X,
} from 'lucide-react';
import { SOURCE_CODE_DEEP_DIVES } from '../knowledge/clashSourceCode';
import {
  ALL_GUIDED_LABS,
  KNOWLEDGE_BASE,
  type GuidedExperiment,
  type KnowledgeArticle,
  type KnowledgeTopicId,
} from '../knowledge/networkKnowledge';

interface KnowledgeDrawerProps {
  article: KnowledgeArticle | null;
  liveStatusNote?: string;
  onClose: () => void;
  onSelectTopic: (topicId: KnowledgeTopicId) => void;
  onRunExperiment: (lab: GuidedExperiment) => void;
  initialTab?: 'beginner' | 'code';
}

export function KnowledgeDrawer({
  article,
  liveStatusNote,
  onClose,
  onSelectTopic,
  onRunExperiment,
  initialTab = 'beginner',
}: KnowledgeDrawerProps) {
  const [viewTab, setViewTab] = useState<'beginner' | 'code'>(initialTab);

  // Reset tab cleanly when article or initialTab changes
  useEffect(() => {
    const hasCode = article ? Boolean(SOURCE_CODE_DEEP_DIVES[article.id]) : false;
    if (initialTab === 'code' && hasCode) {
      setViewTab('code');
    } else {
      setViewTab('beginner');
    }
  }, [article?.id, initialTab]);

  // Escape key to close drawer
  useEffect(() => {
    if (!article) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [article, onClose]);

  if (!article) return null;

  const sourceCode = SOURCE_CODE_DEEP_DIVES[article.id];
  const linkedDemo = article.demoExperimentId
    ? ALL_GUIDED_LABS.find((l) => l.id === article.demoExperimentId)
    : undefined;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="knowledge-drawer-title"
        onClick={(e) => e.stopPropagation()}
        className="flex h-full w-full max-w-[540px] flex-col border-l border-slate-800 bg-[#0B111E] shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-800/90 px-5 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-400">
              <span>{article.category}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-sky-300">{article.layerTag}</span>
            </div>
            <h2
              id="knowledge-drawer-title"
              className="mt-1 text-base font-semibold leading-snug text-slate-100"
            >
              {article.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭原理解析面板"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-700/80 bg-[#121A2B] text-slate-400 transition-colors hover:border-slate-600 hover:text-slate-100 focus-visible:outline-2 focus-visible:outline-sky-400"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Beginner vs Source Code Mode Switcher */}
        {sourceCode && (
          <div className="border-b border-slate-800/80 bg-[#0E1525] px-5 py-2.5">
            <div
              role="tablist"
              aria-label="讲解深度切换"
              className="grid grid-cols-2 gap-1 rounded-lg border border-slate-800 bg-[#080D18] p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={viewTab === 'beginner'}
                onClick={() => setViewTab('beginner')}
                className={`inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  viewTab === 'beginner'
                    ? 'bg-sky-500/20 text-sky-200 ring-1 ring-inset ring-sky-400/40'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                小白大白话原理
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={viewTab === 'code'}
                onClick={() => setViewTab('code')}
                className={`inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  viewTab === 'code'
                    ? 'bg-violet-500/25 text-violet-200 ring-1 ring-inset ring-violet-400/50'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
                源码与代码原理
              </button>
            </div>
          </div>
        )}

        {/* Scrollable Content */}
        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
          {/* Live State Snapshot if available */}
          {liveStatusNote && (
            <div className="rounded-lg border border-sky-500/35 bg-[#0F1B2E] px-3.5 py-2.5 text-xs text-sky-100">
              <span className="font-semibold text-sky-300">当前实时状态：</span>
              <span className="font-mono">{liveStatusNote}</span>
            </div>
          )}

          {viewTab === 'beginner' || !sourceCode ? (
            <>
              {/* 1. Real-life Analogy */}
              <section className="rounded-lg border border-emerald-500/30 bg-[#0C1D1A] p-4">
                <div className="flex items-center gap-2 text-xs font-semibold text-emerald-300">
                  <Lightbulb className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>大白话生活类比</span>
                </div>
                <p className="mt-1.5 text-sm font-semibold text-slate-100">
                  {article.analogyTitle}
                </p>
                <p className="mt-1.5 whitespace-pre-line text-[13px] leading-relaxed text-slate-200/90">
                  {article.analogy}
                </p>
              </section>

              {/* 2. Step-by-step Mechanism */}
              <section className="space-y-2.5">
                <h3 className="text-xs font-semibold text-slate-200">
                  它到底在干什么？（一步步拆解）
                </h3>
                <ol className="space-y-2">
                  {article.howItWorks.map((step, idx) => (
                    <li
                      key={idx}
                      className="flex gap-2.5 rounded-lg border border-slate-800/90 bg-[#0E1525] px-3.5 py-2.5 text-[13px] leading-relaxed text-slate-300"
                    >
                      <span className="mt-0.5 shrink-0 font-mono text-xs font-semibold text-sky-400">
                        {String(idx + 1).padStart(2, '0')}.
                      </span>
                      <span>{step}</span>
                    </li>
                  ))}
                </ol>
              </section>

              {/* 3. Real Config / Command Reference */}
              {article.codeSnippet && (
                <section className="space-y-1.5">
                  <h3 className="text-xs font-semibold text-slate-200">
                    {article.codeLabel ?? '真实系统命令 / 配置对照'}
                  </h3>
                  <pre className="overflow-x-auto rounded-lg border border-slate-800 bg-[#070B12] p-3.5 font-mono text-xs leading-relaxed text-sky-200">
                    <code>{article.codeSnippet}</code>
                  </pre>
                </section>
              )}

              {/* 4. Beginner Pitfalls */}
              <section className="space-y-2.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-300">
                  <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>小白常见误区 vs 真相</span>
                </div>
                <div className="space-y-2">
                  {article.pitfalls.map((item, idx) => (
                    <div
                      key={idx}
                      className="rounded-lg border border-amber-500/25 bg-[#1B160D] p-3.5 text-xs leading-relaxed"
                    >
                      <p className="font-medium text-rose-300">误区：{item.myth}</p>
                      <p className="mt-1.5 text-slate-200">真相：{item.truth}</p>
                    </div>
                  ))}
                </div>
              </section>
            </>
          ) : (
            /* SOURCE CODE DEEP DIVE TAB */
            <>
              <section className="rounded-lg border border-violet-500/35 bg-[#161129] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-violet-300">{sourceCode.language}</span>
                  <span className="font-mono text-[11px] text-slate-300">
                    {sourceCode.modulePath}
                  </span>
                </div>
                <p className="mt-2 text-[13px] leading-relaxed text-slate-200">
                  {sourceCode.summary}
                </p>
              </section>

              {/* Call Chain */}
              <section className="space-y-2">
                <h3 className="text-xs font-semibold text-slate-200">核心函数调用链路</h3>
                <div className="space-y-1.5 rounded-lg border border-slate-800/90 bg-[#0E1525] p-3.5">
                  {sourceCode.callChain.map((step, idx) => (
                    <div key={idx} className="flex items-start gap-2 font-mono text-xs">
                      <span className="shrink-0 text-violet-400">
                        {idx === 0 ? '▸' : '↳'}
                      </span>
                      <span className="text-slate-200">{step}</span>
                    </div>
                  ))}
                </div>
              </section>

              {/* Annotated Go / Kernel Code */}
              <section className="space-y-1.5">
                <h3 className="text-xs font-semibold text-slate-200">核心实现代码拆解（带中文逐行注释）</h3>
                <pre className="overflow-x-auto rounded-lg border border-slate-800 bg-[#060910] p-3.5 font-mono text-[11.5px] leading-relaxed text-emerald-200">
                  <code>{sourceCode.code}</code>
                </pre>
              </section>

              {/* Key Engineering Takeaways */}
              <section className="space-y-2">
                <h3 className="text-xs font-semibold text-slate-200">看懂这段代码后的关键结论</h3>
                <ul className="space-y-2">
                  {sourceCode.keyTakeaways.map((note, idx) => (
                    <li
                      key={idx}
                      className="rounded-lg border border-slate-800/80 bg-[#0E1525] px-3.5 py-2.5 text-xs leading-relaxed text-slate-300"
                    >
                      {note}
                    </li>
                  ))}
                </ul>
              </section>
            </>
          )}

          {/* 5. One-click Interactive Demo */}
          {linkedDemo && (
            <section className="rounded-lg border border-sky-500/35 bg-[#0E1A2E] p-4">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-sky-300">
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                <span>光看文字不过瘾？一键跑一遍实验！</span>
              </div>
              <p className="mt-1 text-xs font-medium text-slate-100">{linkedDemo.question}</p>
              <p className="mt-1 text-xs leading-relaxed text-slate-400">{linkedDemo.summary}</p>
              <button
                type="button"
                onClick={() => {
                  onRunExperiment(linkedDemo);
                  onClose();
                }}
                className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-sky-400/50 bg-sky-500/20 px-3.5 py-2 text-xs font-semibold text-sky-100 transition-colors hover:bg-sky-500/30 focus-visible:outline-2 focus-visible:outline-sky-400"
              >
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                一键配置并演示：{linkedDemo.shortTitle}
              </button>
            </section>
          )}

          {/* 6. Related Topics Jump Links */}
          {article.relatedTopics.length > 0 && (
            <section className="space-y-2 border-t border-slate-800/80 pt-4">
              <h3 className="text-xs font-semibold text-slate-400">继续顺藤摸瓜了解相关原理</h3>
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                {article.relatedTopics.map((relId) => {
                  const rel = KNOWLEDGE_BASE[relId];
                  if (!rel) return null;
                  return (
                    <button
                      key={relId}
                      type="button"
                      onClick={() => onSelectTopic(relId)}
                      className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-[#0E1525] px-3 py-2 text-left text-xs text-slate-200 transition-colors hover:border-slate-600 hover:bg-[#131D33]"
                    >
                      <span className="truncate font-medium">{rel.title.split(' (')[0]}</span>
                      <ArrowRight className="h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden="true" />
                    </button>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
