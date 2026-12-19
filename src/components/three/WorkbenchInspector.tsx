import { PanelRightClose, Pin, PinOff } from 'lucide-react';
import type { ReactNode } from 'react';
import { exploreTabs, labTabs, WORKBENCH_TABS, type DockTab } from './workbenchConfig';

interface Props {
  lab: boolean;
  tab: DockTab;
  onTab: (tab: DockTab) => void;
  pinned: boolean;
  onPin: () => void;
  onClose: () => void;
  children: ReactNode;
}

export function WorkbenchInspector({ lab, tab, onTab, pinned, onPin, onClose, children }: Props) {
  return <aside className={'journey-inspector ' + (lab ? 'lab' : pinned ? 'pinned' : 'floating')}>
    <div className="flex shrink-0 items-center border-b border-slate-200 px-3">
      <div className="flex flex-1" role="tablist" aria-label={lab ? '实验工具' : '探索工具'}>
        {(lab ? labTabs : exploreTabs).map(id => {
          const { icon: Icon, label } = WORKBENCH_TABS.find(t => t.id === id)!;
          return <button key={id} role="tab" aria-selected={id === tab} onClick={() => onTab(id)}
            className="flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap border-b-2 border-transparent py-3 text-[13px] text-slate-600 hover:text-blue-700 aria-selected:border-blue-600 aria-selected:font-semibold aria-selected:text-blue-700">
            <Icon size={15}/>{label}
          </button>;
        })}
      </div>
      {!lab && <div className="ml-2 flex gap-2 text-slate-500">
        <button onClick={onPin} aria-label={pinned ? '取消固定右侧面板' : '固定右侧面板'}>{pinned ? <Pin size={15}/> : <PinOff size={15}/>}</button>
        <button onClick={onClose} aria-label="收起检查器"><PanelRightClose size={16}/></button>
      </div>}
    </div>
    <div key={tab} className="min-h-0 flex-1 overflow-y-auto" role="tabpanel">{children}</div>
  </aside>;
}
