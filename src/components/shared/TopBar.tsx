import {
  Layers,
  Cloud,
  LogIn,
  LogOut,
  RotateCcw,
} from 'lucide-react';

export type AppView = 'packet-3d' | 'dashboard' | 'graph' | 'study' | 'labs';

interface TopBarProps {
  activeView: AppView;
  onViewChange: (view: AppView) => void;
  masteredCount: number;
  totalNodes: number;
  userDisplayName: string | null;
  authLoading: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
  onResetLab?: () => void;
}

const NAV_ITEMS: Array<{
  id: AppView;
  label: string;
  shortLabel: string;
}> = [
  { id: 'packet-3d', label: '逐跳工作台', shortLabel: '3D' },
  { id: 'labs', label: '2D 抓包台', shortLabel: '抓包' },
  { id: 'dashboard', label: '掌握总览', shortLabel: '总览' },
  { id: 'graph', label: '知识图谱', shortLabel: '图谱' },
  { id: 'study', label: '深度学习', shortLabel: '学习' },
];

export function TopBar({
  activeView,
  onViewChange,
  masteredCount,
  totalNodes,
  userDisplayName,
  authLoading,
  onSignIn,
  onSignOut,
  onResetLab,
}: TopBarProps) {
  const showMastery = activeView === 'dashboard' || activeView === 'graph' || activeView === 'study';

  return (
    <header className="z-30 border-b border-slate-200/90 bg-white md:sticky md:top-0">
      <div className="flex flex-wrap items-center justify-between gap-x-6 px-3 sm:px-5 lg:h-11 lg:flex-nowrap">
        {/* Zone 1: Quiet Brand Wordmark */}
        <div className="flex h-11 min-w-0 shrink-0 items-center">
          <h1 className="flex items-center gap-2 whitespace-nowrap text-[17px] font-semibold tracking-tight text-slate-900">
            <Layers className="text-blue-700" size={22} strokeWidth={2.4} /> UnderstandClash
          </h1>
        </div>

        {/* Zone 3: Quiet Sync Action */}
        <div className="flex h-11 shrink-0 items-center gap-3 lg:order-3">
          {showMastery && (
            <span
              className="hidden font-mono text-[11px] tabular-nums text-slate-500 xl:inline"
              title="当前知识节点掌握进度"
            >
              掌握 {masteredCount}/{totalNodes}
            </span>
          )}

          {activeView === 'labs' && onResetLab && (
            <button
              type="button"
              onClick={onResetLab}
              className="inline-flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-2 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
            >
              <RotateCcw className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
              <span className="hidden sm:inline">重置</span>
            </button>
          )}

          {userDisplayName ? (
            <div className="flex items-center gap-2 text-xs text-slate-700">
              <Cloud className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
              <span className="hidden max-w-[96px] truncate font-medium sm:inline">
                {userDisplayName}
              </span>
              <button
                type="button"
                onClick={onSignOut}
                title="退出 Google 账号"
                aria-label="退出 Google 账号"
                className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span>退出</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={authLoading}
              onClick={onSignIn}
              className="inline-flex h-7 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50"
            >
              <LogIn className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
              <span>{authLoading ? '同步中...' : '云端同步'}</span>
            </button>
          )}
        </div>

        {/* Zone 2: Minimalist Hairline Nav */}
        <nav
          aria-label="主导航切换"
          role="tablist"
          className="flex w-full items-stretch justify-between border-t border-slate-100 lg:order-2 lg:h-11 lg:w-auto lg:justify-start lg:gap-1 lg:border-t-0"
        >
          {NAV_ITEMS.map(({ id, label, shortLabel }) => {
            const active = activeView === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onViewChange(id)}
                className={`relative inline-flex h-10 flex-1 items-center justify-center whitespace-nowrap px-2.5 text-xs transition-colors sm:px-3.5 lg:h-11 lg:flex-none ${
                  active
                    ? 'font-semibold text-slate-950'
                    : 'font-medium text-slate-500 hover:text-slate-900'
                }`}
              >
                <span className="sm:hidden">{shortLabel}</span>
                <span className="hidden sm:inline">{label}</span>
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-3 bottom-0 h-[2px] rounded-full bg-blue-700"
                  />
                )}
              </button>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
