import {
  BookOpenCheck,
  Box,
  Cloud,
  Compass,
  FlaskConical,
  GitBranch,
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
  icon: typeof Compass;
}> = [
  { id: 'packet-3d', label: '3D 数据包透视', shortLabel: '3D透视', icon: Box },
  { id: 'labs', label: '2D 拓扑与抓包台', shortLabel: '抓包台', icon: FlaskConical },
  { id: 'dashboard', label: '掌握度总览', shortLabel: '总览', icon: Compass },
  { id: 'graph', label: '知识依赖图谱', shortLabel: '图谱', icon: GitBranch },
  { id: 'study', label: '10 步深度学习', shortLabel: '学习', icon: BookOpenCheck },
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
    <header className="z-30 border-b border-slate-800/90 bg-[#080C14] md:sticky md:top-0">
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-x-4 gap-y-2.5 px-4 py-3 sm:px-6 lg:flex-nowrap lg:gap-6">
        {/* Zone 1: Brand Title */}
        <div className="flex min-w-0 shrink-0 items-center gap-2.5">
          <h1 className="truncate whitespace-nowrap text-[15px] font-semibold tracking-tight text-slate-100 sm:text-base">
            Clash 深度学习与原理实验室
          </h1>
          <span className="hidden font-mono text-[11px] text-emerald-300 xl:inline">
            已掌握 {masteredCount}/{totalNodes}
          </span>
        </div>

        {/* Zone 3: Cloud Sync / Lab Reset */}
        <div className="flex shrink-0 items-center gap-2 lg:order-3">
          {activeView === 'labs' && onResetLab && (
            <button
              type="button"
              onClick={onResetLab}
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-700/80 bg-[#121A2B] px-2.5 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-slate-600 hover:bg-slate-800"
            >
              <RotateCcw className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              <span className="hidden sm:inline">重置实验</span>
            </button>
          )}

          {userDisplayName ? (
            <div className="flex items-center gap-1.5 rounded-lg border border-emerald-500/35 bg-[#0C1D1A] px-2.5 py-1.5 text-xs text-emerald-200">
              <Cloud className="h-3.5 w-3.5 shrink-0 text-emerald-400" aria-hidden="true" />
              <span className="max-w-[96px] truncate hidden sm:inline">{userDisplayName}</span>
              <button
                type="button"
                onClick={onSignOut}
                title="退出 Google 账号"
                aria-label="退出 Google 账号"
                className="ml-1 inline-flex items-center gap-1 text-slate-300 hover:text-white"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="text-[11px]">退出</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={authLoading}
              onClick={onSignIn}
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-700/90 bg-[#121A2B] px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-sky-400/60 hover:text-sky-100 disabled:opacity-50"
            >
              <LogIn className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
              <span>{authLoading ? '同步中...' : 'Google 云端同步'}</span>
            </button>
          )}
        </div>

        {/* Zone 2: 5 Primary Platform Views */}
        <nav
          aria-label="主导航切换"
          role="tablist"
          className="grid w-full grid-cols-5 gap-1 rounded-lg border border-slate-800 bg-[#0F1624] p-1 lg:order-2 lg:flex lg:w-auto lg:items-center"
        >
          {NAV_ITEMS.map(({ id, label, shortLabel, icon: Icon }) => {
            const active = activeView === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onViewChange(id)}
                className={`inline-flex shrink-0 items-center justify-center gap-1.5 truncate whitespace-nowrap rounded-md px-1.5 py-1.5 text-center text-xs font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400 sm:px-2.5 ${
                  active
                    ? id === 'packet-3d'
                      ? 'bg-emerald-500/20 text-emerald-200 ring-1 ring-inset ring-emerald-400/40'
                      : id === 'labs'
                        ? 'bg-violet-500/20 text-violet-200 ring-1 ring-inset ring-violet-400/40'
                        : 'bg-sky-500/20 text-sky-200 ring-1 ring-inset ring-sky-400/40'
                    : 'text-slate-400 hover:bg-slate-800/70 hover:text-slate-200'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0 hidden sm:inline" aria-hidden="true" />
                <span className="sm:hidden">{shortLabel}</span>
                <span className="hidden sm:inline">{label}</span>
              </button>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
