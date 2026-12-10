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
    <header className="z-30 border-b border-[#D6E2F0] bg-white/95 shadow-xs md:sticky md:top-0">
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-x-4 gap-y-2.5 px-4 py-2.5 sm:px-6 lg:flex-nowrap lg:gap-6">
        {/* Zone 1: Brand Title */}
        <div className="flex min-w-0 shrink-0 items-center gap-2.5">
          <h1 className="truncate whitespace-nowrap text-[15px] font-bold tracking-tight text-slate-900 sm:text-base">
            Clash 与真实网络 3D 实验室
          </h1>
          <span className="hidden rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald-700 xl:inline">
            已掌握 {masteredCount}/{totalNodes}
          </span>
        </div>

        {/* Zone 3: Cloud Sync / Lab Reset */}
        <div className="flex shrink-0 items-center gap-2 lg:order-3">
          {activeView === 'labs' && onResetLab && (
            <button
              type="button"
              onClick={onResetLab}
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-100"
            >
              <RotateCcw className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
              <span className="hidden sm:inline">重置实验</span>
            </button>
          )}

          {userDisplayName ? (
            <div className="flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-800">
              <Cloud className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
              <span className="hidden max-w-[96px] truncate sm:inline">{userDisplayName}</span>
              <button
                type="button"
                onClick={onSignOut}
                title="退出 Google 账号"
                aria-label="退出 Google 账号"
                className="ml-1 inline-flex items-center gap-1 text-slate-600 hover:text-slate-900"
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
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:border-sky-300 hover:bg-sky-50 hover:text-sky-800 disabled:opacity-50"
            >
              <LogIn className="h-3.5 w-3.5 text-sky-600" aria-hidden="true" />
              <span>{authLoading ? '同步中...' : 'Google 云端同步'}</span>
            </button>
          )}
        </div>

        {/* Zone 2: 5 Primary Platform Views */}
        <nav
          aria-label="主导航切换"
          role="tablist"
          className="grid w-full grid-cols-5 gap-1 rounded-xl border border-slate-200 bg-slate-100/90 p-1 lg:order-2 lg:flex lg:w-auto lg:items-center"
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
                className={`inline-flex shrink-0 items-center justify-center gap-1.5 truncate whitespace-nowrap rounded-lg px-1.5 py-1.5 text-center text-xs font-semibold transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-500 sm:px-2.5 ${
                  active
                    ? id === 'packet-3d'
                      ? 'bg-sky-600 text-white shadow-xs'
                      : id === 'labs'
                        ? 'bg-indigo-600 text-white shadow-xs'
                        : 'bg-white text-slate-900 shadow-xs ring-1 ring-slate-200'
                    : 'text-slate-600 hover:bg-white/70 hover:text-slate-900'
                }`}
              >
                <Icon className="hidden h-3.5 w-3.5 shrink-0 sm:inline" aria-hidden="true" />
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
