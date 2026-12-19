import { BookOpen, Code2, Compass } from 'lucide-react';
import type { GuidedExperiment, KnowledgeTopicId } from '../../knowledge/networkKnowledge';
import type { LabMode } from '../../simulation/types';

interface GuidedLabBarProps {
  mode: LabMode;
  labs: GuidedExperiment[];
  activeLabId: string | null;
  onSelectLab: (lab: GuidedExperiment) => void;
  onOpenQuickGuide: (topicId: KnowledgeTopicId, tab?: 'beginner' | 'code') => void;
}

export function GuidedLabBar({
  mode,
  labs,
  activeLabId,
  onSelectLab,
  onOpenQuickGuide,
}: GuidedLabBarProps) {
  return (
    <section
      aria-label="小白引导实验快捷栏"
      className="rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900">
            <Compass className="h-4 w-4 text-sky-600" aria-hidden="true" />
            小白引导实验（点一个问题，自动配好开关并逐步演示）
          </span>
          <span className="text-xs text-slate-500">
            提示：画面中每个节点、开关、路由表行和规则行均可点击查看原理与源码
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              onOpenQuickGuide(
                mode === 'dual-nic' ? 'lpm-principle' : 'system-proxy-vs-tun',
                'beginner'
              )
            }
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-xs font-medium text-sky-700 transition-colors hover:border-sky-300 hover:bg-sky-100"
          >
            <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
            {mode === 'dual-nic' ? '核心铁律：最长前缀匹配' : '零基础看懂 TUN 与系统代理'}
          </button>

          <button
            type="button"
            onClick={() =>
              onOpenQuickGuide(
                mode === 'dual-nic' ? 'route-engine' : 'clash-rules',
                'code'
              )
            }
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-violet-200 bg-violet-50 px-2.5 py-1.5 text-xs font-medium text-violet-700 transition-colors hover:border-violet-300 hover:bg-violet-100"
          >
            <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
            {mode === 'dual-nic' ? '内核路由查找代码原理' : 'Clash Go 源码核心原理'}
          </button>
        </div>
      </div>

      <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {labs.map((lab) => {
          const isSelected = activeLabId === lab.id;
          return (
            <button
              key={lab.id}
              type="button"
              onClick={() => onSelectLab(lab)}
              className={`rounded-lg border px-3 py-2 text-left transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-sky-500 ${
                isSelected
                  ? mode === 'dual-nic'
                    ? 'border-sky-400 bg-sky-50/80 text-slate-900'
                    : 'border-violet-400 bg-violet-50/80 text-slate-900'
                  : 'border-slate-200 bg-slate-50/60 text-slate-700 hover:border-slate-300 hover:bg-white'
              }`}
            >
              <div className="text-xs font-semibold text-slate-900">{lab.shortTitle}</div>
              <div className="mt-0.5 text-[11px] leading-snug text-slate-500">{lab.question}</div>
            </button>
          );
        })}
      </div>
    </section>
  );
}
