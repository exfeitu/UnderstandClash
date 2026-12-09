import {
  Binary,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Code2,
  Package,
  Pause,
  Play,
  RotateCcw,
  SkipForward,
  Sliders,
} from 'lucide-react';
import type { TrafficTone } from '../simulation/types';
import { TONE_STYLES } from './toneStyles';

interface StepControllerProps {
  playbackMode: 'auto' | 'step';
  onPlaybackModeChange: (mode: 'auto' | 'step') => void;
  isPlaying: boolean;
  onTogglePlay: () => void;
  currentStep: number;
  totalSteps: number;
  onPrevStep: () => void;
  onNextStep: () => void;
  onReplay: () => void;
  activeHop?: {
    phase: string;
    title: string;
    explanation: string;
    packetLabel: string;
    tone: TrafficTone;
  };
  scenarioName?: string;
  packetXRay?: {
    src: string;
    dst: string;
    actionSummary: string;
  } | null;
  currentNodeTitle?: string;
  hasSourceCode?: boolean;
  onInspectCurrentNode?: (tab: 'beginner' | 'code') => void;
  onOpenPacketWorkbench?: (tab: 'inspect' | 'sandbox') => void;
}

export function StepController({
  playbackMode,
  onPlaybackModeChange,
  isPlaying,
  onTogglePlay,
  currentStep,
  totalSteps,
  onPrevStep,
  onNextStep,
  onReplay,
  activeHop,
  scenarioName,
  packetXRay,
  currentNodeTitle,
  hasSourceCode,
  onInspectCurrentNode,
  onOpenPacketWorkbench,
}: StepControllerProps) {
  const hasSimulation = totalSteps > 0;
  const toneStyle = activeHop ? TONE_STYLES[activeHop.tone] : TONE_STYLES.wan;

  return (
    <div className="rounded-xl border border-slate-800/90 bg-[#0E1525]">
      {/* Playback Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 px-4 py-2.5">
        <div className="flex items-center gap-2">
          <div
            role="group"
            aria-label="播放模式"
            className="flex items-center rounded-lg border border-slate-800 bg-[#090E1A] p-0.5"
          >
            <button
              type="button"
              onClick={() => onPlaybackModeChange('auto')}
              className={`shrink-0 whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                playbackMode === 'auto'
                  ? 'bg-sky-500/20 text-sky-200 ring-1 ring-inset ring-sky-400/40'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              自动演示
            </button>
            <button
              type="button"
              onClick={() => onPlaybackModeChange('step')}
              className={`shrink-0 whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                playbackMode === 'step'
                  ? 'bg-amber-500/20 text-amber-200 ring-1 ring-inset ring-amber-400/40'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              单步调试
            </button>
          </div>

          {hasSimulation && (
            <span className="font-mono text-xs text-slate-400">
              步骤 <span className="text-slate-100">{currentStep + 1}</span> / {totalSteps}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={!hasSimulation || currentStep <= 0}
            onClick={onPrevStep}
            aria-label="上一步"
            className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-700/80 bg-[#131C2F] px-2.5 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
            上一步
          </button>

          {playbackMode === 'auto' ? (
            <button
              type="button"
              disabled={!hasSimulation}
              onClick={onTogglePlay}
              className="inline-flex h-8 items-center gap-1 rounded-md border border-sky-500/40 bg-sky-500/15 px-3 text-xs font-medium text-sky-200 transition-colors hover:bg-sky-500/25 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {isPlaying ? (
                <>
                  <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                  暂停
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  继续播放
                </>
              )}
            </button>
          ) : (
            <button
              type="button"
              disabled={!hasSimulation || currentStep >= totalSteps - 1}
              onClick={onNextStep}
              className="inline-flex h-8 items-center gap-1 rounded-md border border-amber-500/45 bg-amber-500/20 px-3 text-xs font-medium text-amber-100 transition-colors hover:bg-amber-500/30 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <SkipForward className="h-3.5 w-3.5" aria-hidden="true" />
              单步前进
            </button>
          )}

          {playbackMode === 'auto' && (
            <button
              type="button"
              disabled={!hasSimulation || currentStep >= totalSteps - 1}
              onClick={onNextStep}
              aria-label="下一步"
              className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-700/80 bg-[#131C2F] px-2.5 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
            >
              下一步
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}

          <button
            type="button"
            disabled={!hasSimulation}
            onClick={onReplay}
            aria-label="重播当前数据包"
            className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-700/80 bg-[#131C2F] px-2.5 text-xs font-medium text-slate-300 transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            重播
          </button>
        </div>
      </div>

      {/* Active Hop Principle Narration */}
      <div className="px-4 py-3">
        {activeHop ? (
          <div className="space-y-2.5">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs">
                <span className={`font-semibold ${toneStyle.text}`}>{activeHop.phase}</span>
                <span className="text-slate-600" aria-hidden="true">
                  ·
                </span>
                <span className="font-mono text-slate-300">{activeHop.packetLabel}</span>
                {scenarioName && (
                  <>
                    <span className="text-slate-600" aria-hidden="true">
                      /
                    </span>
                    <span className="text-slate-400">{scenarioName}</span>
                  </>
                )}
              </div>
              <p className="text-sm font-semibold text-slate-100">{activeHop.title}</p>
              <p className="text-[13px] leading-relaxed text-slate-300">{activeHop.explanation}</p>
            </div>

            {/* Packet X-Ray + Quick Node Deep Dive */}
            {packetXRay && (
              <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-lg border border-slate-800/90 bg-[#090E1A] px-3 py-2 text-xs">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="inline-flex items-center gap-1 font-semibold text-slate-300">
                    <Package className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
                    数据包面单
                  </span>
                  <span className="text-slate-400">
                    发件人 <strong className="font-mono font-medium text-slate-200">{packetXRay.src}</strong>
                  </span>
                  <span className="text-slate-600" aria-hidden="true">
                    →
                  </span>
                  <span className="text-slate-400">
                    收件人 <strong className="font-mono font-medium text-sky-200">{packetXRay.dst}</strong>
                  </span>
                </div>

                {(onInspectCurrentNode || onOpenPacketWorkbench) && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {onOpenPacketWorkbench && (
                      <>
                        <button
                          type="button"
                          onClick={() => onOpenPacketWorkbench('inspect')}
                          className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-emerald-500/40 bg-emerald-500/12 px-2 py-1 text-[11px] font-medium text-emerald-200 transition-colors hover:border-emerald-400/60 hover:bg-emerald-500/20"
                        >
                          <Binary className="h-3 w-3" aria-hidden="true" />
                          字节解剖
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenPacketWorkbench('sandbox')}
                          className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-amber-500/40 bg-amber-500/12 px-2 py-1 text-[11px] font-medium text-amber-200 transition-colors hover:border-amber-400/60 hover:bg-amber-500/20"
                        >
                          <Sliders className="h-3 w-3" aria-hidden="true" />
                          篡改发包
                        </button>
                      </>
                    )}
                    {onInspectCurrentNode && (
                      <>
                        <button
                          type="button"
                          onClick={() => onInspectCurrentNode('beginner')}
                          className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-sky-500/35 bg-sky-500/12 px-2 py-1 text-[11px] font-medium text-sky-200 transition-colors hover:border-sky-400/60 hover:bg-sky-500/20"
                        >
                          <BookOpen className="h-3 w-3" aria-hidden="true" />
                          看「{currentNodeTitle ?? '当前节点'}」白话原理
                        </button>
                        {hasSourceCode && (
                          <button
                            type="button"
                            onClick={() => onInspectCurrentNode('code')}
                            className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-violet-500/40 bg-violet-500/15 px-2 py-1 text-[11px] font-medium text-violet-200 transition-colors hover:border-violet-400/60 hover:bg-violet-500/25"
                          >
                            <Code2 className="h-3 w-3" aria-hidden="true" />
                            看代码原理
                          </button>
                        )}
                      </>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="flex items-center justify-between py-1 text-xs text-slate-400">
            <span>请点击上方“小白引导实验”或左侧任意“测试发包按钮”，实时观察数据包逐跳流向、路由表匹配与底层原理讲解。</span>
          </div>
        )}
      </div>
    </div>
  );
}
