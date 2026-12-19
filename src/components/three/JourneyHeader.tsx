import { ArrowLeft, ArrowRight, Pause, Play } from 'lucide-react';
import { groupJourney } from '../../simulation/lifecycle3d/inspection/journey';
import { explainHop, layerLabels } from '../../simulation/lifecycle3d/inspection/hopLesson';
import type { Device3DSpec, LifecycleStage3D } from '../../simulation/packetLifecycle3d';

const number = (n: number) => String(n + 1).padStart(2, '0');

interface Props {
  stages: LifecycleStage3D[];
  devices: Record<string, Device3DSpec>;
  source: string;
  index: number;

  playing: boolean;
  speed: number;
  onSpeed: () => void;
  onStep: (i: number) => void;
  onToggle: () => void;
}

export function JourneyHeader({ stages, devices, source, index, playing, speed, onSpeed, onStep, onToggle }: Props) {
  const stage = stages[index];
  const name = (s: LifecycleStage3D) => devices[s.deviceId]?.shortLabel ?? s.deviceId;
  const { headline } = explainHop(stage, stages[index - 1], devices[stage.deviceId]);
  return <>
    <nav aria-label="数据包路径" className="journey-path">
      <div className="journey-width flex gap-4 overflow-x-auto">
        {groupJourney(stages, source).map(({label, first, last}) => (
          <div className="min-w-[86px]" key={first} style={{ flex: Math.max(last - first + 1, 2.6) }}>
            <div className={'flex items-center justify-between text-[13px] font-semibold ' +
              (index >= first && index <= last ? 'text-blue-700' : 'text-slate-600')}>
              <button onClick={() => onStep(first)} className="hover:text-blue-700">{label}</button>
              <span className="font-mono text-[11px] font-normal opacity-80">{number(first)}{last !== first && '–' + number(last)}</span>
            </div>
            <div className="flex gap-1">
              {stages.slice(first, last+1).map((s,j) => (
                <button key={j} aria-current={index === first+j ? 'step' : undefined} aria-label={'第'+(first+j+1)+'步 '+name(s)}
                  title={number(first+j)+' · '+name(s)+' · '+s.title} onClick={() => onStep(first+j)}
                  className="group flex h-5 flex-1 items-center">
                  <span className={'w-full rounded-full transition-all group-hover:h-2 group-hover:bg-blue-600 ' +
                    (index === first+j ? 'h-2 ' : 'h-1.5 ') +
                    (s.dropped ? 'bg-rose-500' : index === first+j ? 'bg-blue-700' : index > first+j ? 'bg-blue-300' : 'bg-slate-200')} />
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </nav>
    <div className="journey-heading journey-width flex items-center justify-between gap-4">
      <div className="min-w-0">
        <div className="flex items-center gap-2 text-[14px] text-slate-600">
          <strong className="text-blue-700">第 {number(index)} / {stages.length} 步</strong> · {name(stage)} · {stage.activeLayer} {layerLabels[stage.activeLayer]}
          {stage.dropped && <strong className="text-rose-700">已丢包</strong>}
        </div>
        <h2 className="journey-title" title={headline}>{headline}</h2>
      </div>
      <div className="journey-actions flex shrink-0 items-center gap-2">
        <button onClick={onSpeed} title="切换演示速度" className="font-mono">{speed}×</button>
        <button disabled={!index} onClick={() => onStep(index-1)}><ArrowLeft size={16}/>上一步</button>
        <button aria-label={playing ? '暂停演示' : '自动演示'} title={playing ? '暂停演示' : '自动演示'} onClick={onToggle}>
          {playing ? <Pause size={16} fill="currentColor"/> : <Play size={16} fill="currentColor"/>}
        </button>
        <button disabled={index === stages.length-1} onClick={() => onStep(index+1)} className="primary">下一步<ArrowRight size={16}/></button>
      </div>
    </div>
  </>;
}
