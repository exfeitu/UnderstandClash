import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Circle,
  ClipboardCheck,
} from 'lucide-react';
import {
  MASTERY_LEVEL_META,
  MASTERY_STATUS_META,
  type MasteryLevel,
  type MasteryStatus,
} from '../../curriculum/types';

export const STATUS_VISUALS: Record<
  MasteryStatus,
  { text: string; border: string; bg: string; bar: string }
> = {
  not_started: {
    text: 'text-slate-500',
    border: 'border-slate-200',
    bg: 'bg-white',
    bar: 'bg-slate-300',
  },
  learning: {
    text: 'text-sky-700',
    border: 'border-sky-300',
    bg: 'bg-sky-50/75',
    bar: 'bg-sky-600',
  },
  pending_verification: {
    text: 'text-amber-800',
    border: 'border-amber-300',
    bg: 'bg-amber-50/75',
    bar: 'bg-amber-500',
  },
  mastered: {
    text: 'text-emerald-700',
    border: 'border-emerald-300',
    bg: 'bg-emerald-50/75',
    bar: 'bg-emerald-600',
  },
  needs_review: {
    text: 'text-rose-700',
    border: 'border-rose-300',
    bg: 'bg-rose-50/75',
    bar: 'bg-rose-600',
  },
};

export function MasteryStatusTag({
  status,
  compact = false,
}: {
  status: MasteryStatus;
  compact?: boolean;
}) {
  const vis = STATUS_VISUALS[status];
  const meta = MASTERY_STATUS_META[status];

  const Icon =
    status === 'mastered'
      ? CheckCircle2
      : status === 'needs_review'
        ? AlertTriangle
        : status === 'pending_verification'
          ? ClipboardCheck
          : status === 'learning'
            ? BookOpen
            : Circle;

  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1 font-medium ${vis.text} ${
        compact ? 'text-[11px]' : 'text-xs'
      }`}
    >
      <Icon className={compact ? 'h-3 w-3' : 'h-3.5 w-3.5'} aria-hidden="true" />
      <span>{compact ? meta.shortLabel : meta.label}</span>
    </span>
  );
}

export function MasteryLevelLabel({ level }: { level: MasteryLevel }) {
  const meta = MASTERY_LEVEL_META[level];
  const color =
    level === 'complete'
      ? 'text-emerald-700'
      : level === 'proficient'
        ? 'text-sky-700'
        : level === 'deep'
          ? 'text-violet-700'
          : level === 'initial'
            ? 'text-amber-700'
            : 'text-slate-500';

  return <span className={`text-xs font-semibold ${color}`}>{meta.label}</span>;
}
