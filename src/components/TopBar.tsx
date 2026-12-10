import {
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
  { id: 'packet-3d', label: '3D 地球仪透视', shortLabel: '3D透视' },
  { id: 'labs', label: '2D 抓包台', shortLabel: '抓包台' },
  { id: 'dashboard', label: '掌握度总览', shortLabel: '总览' },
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
  return (
    <header className="z-30 border-b border-slate-200 bg-white md:sticky md:top-0">
      <div className="flex flex-wrap items-center justify-between gap-x-4 px-3 sm:px-5 lg:h-12 lg:flex-nowrap">
        {/* Zone 1: Quiet Brand Wordmark (single line, zero attached badge pills) */}
        <div className="flex h-11 min-w-0 shrink-0 items-center lg:h-12">
          <h1 className="truncate whitespace-nowrap text-[14px] font-semibold tracking-tight text-slate-900 sm:text-[15px]">
            Clash 与真实网络 3D 实验室
          </h1>
        </div>

        {/* Zone 3: Inline Mastery Fraction + Quiet Sync Action */}
        <div className="flex h-11 shrink-0 items-center gap-3 lg:order-3 lg:h-12">
          <span
            className="hidden font-mono text-[11px] text-slate-500 xl:inline"
            title="当前知识节点掌握进度"
          >
            掌握 {masteredCount}/{totalNodes}
          </span>

          {activeView === 'labs' && onResetLab && (
            <button
              type="button"
              onClick={onResetLab}
              className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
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
                className="inline-flex h-8 items-center gap-1 rounded-md px-2 text-xs text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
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
              className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 disabled:opacity-50"
            >
              <LogIn className="h-3.5 w-3.5 text-sky-600" aria-hidden="true" />
              <span>{authLoading ? '同步中...' : '云端同步'}</span>
            </button>
          )}
        </div>

        {/* Zone 2: Minimalist Hairline Tab Strip (zero pill islands, clear bottom indicator) */}
        <nav
          aria-label="主导航切换"
          role="tablist"
          className="flex w-full items-stretch justify-between border-t border-slate-100 lg:order-2 lg:h-12 lg:w-auto lg:justify-start lg:gap-1 lg:border-t-0"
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
                className={`relative inline-flex h-10 flex-1 items-center justify-center whitespace-nowrap px-2 text-xs font-medium transition-colors sm:px-3 lg:h-12 lg:flex-none ${
                  active
                    ? 'text-slate-950 font-semibold'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                <span className="sm:hidden">{shortLabel}</span>
                <span className="hidden sm:inline">{label}</span>
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-2 bottom-0 h-[2px] rounded-full bg-sky-600"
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
