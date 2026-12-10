import { HelpCircle } from 'lucide-react';

interface ToggleSwitchProps {
  id: string;
  label: string;
  description: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  onExplain?: () => void;
  onText?: string;
  offText?: string;
  dangerWhenChecked?: boolean;
  disabled?: boolean;
}

export function ToggleSwitch({
  id,
  label,
  description,
  checked,
  onChange,
  onExplain,
  onText = '已开启',
  offText = '已关闭',
  dangerWhenChecked = false,
  disabled = false,
}: ToggleSwitchProps) {
  const activeTrack = dangerWhenChecked
    ? 'bg-rose-600 ring-1 ring-rose-500/40'
    : 'bg-sky-600 ring-1 ring-sky-500/40';

  const statusColor = checked
    ? dangerWhenChecked
      ? 'text-rose-700'
      : 'text-sky-700'
    : 'text-slate-500';

  return (
    <div
      className={`flex items-start justify-between gap-3 rounded-lg border px-3.5 py-2.5 transition-colors duration-150 ${
        disabled
          ? 'border-slate-200 bg-slate-50 opacity-55'
          : checked && dangerWhenChecked
            ? 'border-rose-200 bg-rose-50/70'
            : 'border-slate-200 bg-slate-50/60 hover:border-slate-300 hover:bg-white'
      }`}
    >
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <label
            htmlFor={id}
            className="cursor-pointer text-[13px] font-medium leading-snug text-slate-900"
          >
            {label}
          </label>
          <span className="text-slate-300" aria-hidden="true">
            ·
          </span>
          <span className={`font-mono text-[11px] font-medium ${statusColor}`}>
            {checked ? onText : offText}
          </span>
          {onExplain && (
            <button
              type="button"
              onClick={onExplain}
              aria-label={`查看“${label}”原理`}
              className="inline-flex items-center gap-0.5 text-[11px] font-medium text-sky-600 transition-colors hover:text-sky-800 focus-visible:outline-2 focus-visible:outline-sky-500"
            >
              <HelpCircle className="h-3 w-3" aria-hidden="true" />
              原理
            </button>
          )}
        </div>
        <p className="mt-1 text-xs leading-relaxed text-slate-500">{description}</p>
      </div>

      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative mt-0.5 inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-500 disabled:cursor-not-allowed ${
          checked ? activeTrack : 'bg-slate-200 ring-1 ring-slate-300/80'
        }`}
      >
        <span
          className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform duration-150 ${
            checked ? 'translate-x-6' : 'translate-x-1'
          }`}
        />
      </button>
    </div>
  );
}
