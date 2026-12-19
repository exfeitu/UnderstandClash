import { ArrowRight, Cpu, FlaskConical } from 'lucide-react';
import type { Device3DSpec, LifecycleStage3D } from '../../../simulation/packetLifecycle3d';
import type { HopByteComparison } from '../../../simulation/lifecycle3d/inspection/hopByteDiff';
import { compareHopBytes, explainHop } from '../../../simulation/lifecycle3d/inspection/hopLesson';
import { describeLayers, handoff, unchangedReason } from '../../../simulation/lifecycle3d/inspection/hopWalkthrough';
import { changedFields } from '../../../simulation/lifecycle3d/inspection/journey';

interface Props {
  stages: LifecycleStage3D[];
  index: number;
  devices: Record<string, Device3DSpec>;
  comparison: HopByteComparison;
  selected: string | null;
  onHover: (id: string | null) => void;
  onSelect: (id: string) => void;
  onStep: (index: number) => void;
  onLocate: () => void;
  onExperiment: () => void;
}

export function HopGuide({ stages, index, devices, comparison, selected, onHover, onSelect, onStep, onLocate, onExperiment }: Props) {
  const stage = stages[index];
  const previous = stages[index - 1];
  const next = stages[index + 1];
  const device = devices[stage.deviceId];
  const lesson = explainHop(stage, previous, device);
  const destination = handoff(stage, next, next && devices[next.deviceId]);
  const { size, delta, unchanged } = compareHopBytes(stage, previous);
  const rows = changedFields(comparison);
  const notes = describeLayers(stage, previous, comparison);

  function fieldEvents(id: string) {
    return {
      'aria-pressed': selected === id,
      onClick: () => onSelect(id),
      onMouseEnter: () => onHover(id),
      onMouseLeave: () => onHover(null),
      onFocus: () => onHover(id),
      onBlur: () => onHover(null),
    };
  }

  return <aside data-testid="hop-guide" className="journey-guide">
    <div className="mb-2 flex items-baseline gap-2 text-[13px] leading-5 text-slate-600">
      <strong className="shrink-0 text-blue-700">处理方</strong><span>{stage.operator}</span>
    </div>
    <h3>{lesson.question}</h3>
    <p>{lesson.answer}</p>

    {destination.kind === 'next' ? (
      <button className="handoff" data-testid="next-handoff" onClick={() => onStep(index + 1)}>
        <span>下一步</span>
        <div><strong>{destination.title}</strong><div>{destination.detail}</div></div>
        <ArrowRight size={17} className="ml-auto shrink-0"/>
      </button>
    ) : (
      <div className="handoff" data-testid="path-result" data-kind={destination.kind}>
        <span>{destination.title}</span><div>{destination.detail}</div>
      </div>
    )}

    <div className="mt-4 flex items-center justify-between">
      <h3>{previous ? '哪些字节变了？' : '报文里写了什么？'}</h3>
      <span className="text-[13px] text-slate-500">{!previous ? size + ' B' : delta ? (size-delta)+' B → '+size+' B' : '包长不变'}</span>
    </div>
    {unchanged && <p>与上一步逐字节相同。{unchangedReason(stage, device)}</p>}
    {notes.map(({ label, reason, id }) => (
      <div key={label} className="layer-note">
        {id ? <button {...fieldEvents(id)}>{label}</button> : <strong>{label}</strong>}
        <span>{reason}</span>
      </div>
    ))}
    {!!rows.length && <div className="mt-1">
      <div className="change-row text-xs text-slate-500"><span>字段</span><span>上一步</span><span/><span>这一步</span></div>
      {rows.map(row => <button key={row.id} className="change-row" data-field={row.id} {...fieldEvents(row.id)}>
        <span>{row.label}</span><code>{row.before}</code><ArrowRight size={15}/><code>{row.after}</code>
        <span className="change-reason">{row.reason}</span>
      </button>)}
    </div>}
    <details className="mt-4 text-sm leading-7 text-slate-600">
      <summary className="cursor-pointer font-medium text-slate-700">查看处理位置与模拟细节</summary>
      <div>{stage.whereNow}</div>
      {stage.detail !== lesson.answer && <div>{stage.detail}</div>}
    </details>
    <div className="mt-3 flex gap-6 text-[13px] font-medium text-blue-700">
      <button onClick={onLocate} className="flex items-center gap-1.5"><Cpu size={15}/>探索当前设备</button>
      <button onClick={onExperiment} className="flex items-center gap-1.5"><FlaskConical size={15}/>尝试改包</button>
    </div>
  </aside>;
}
