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
} from '../curriculum/types';

export const STATUS_VISUALS: Record<
  MasteryStatus,
  { text: string; border: string; bg: string; bar: string }
> = {
  not_started: {
    text: 'text-slate-400',
    border: 'border-slate-700/80',
    bg: 'bg-[#101829]',
    bar: 'bg-slate-600',
  },
  learning: {
    text: 'text-sky-300',
    border: 'border-sky-500/45',
    bg: 'bg-[#0E1E34]',
    bar: 'bg-sky-400',
  },
  pending_verification: {
    text: 'text-amber-300',
    border: 'border-amber-500/45',
    bg: 'bg-[#261B0D]',
    bar: 'bg-amber-400',
  },
  mastered: {
    text: 'text-emerald-300',
    border: 'border-emerald-500/50',
    bg: 'bg-[#0C211C]',
    bar: 'bg-emerald-400',
  },
  needs_review: {
    text: 'text-rose-300',
    border: 'border-rose-500/50',
    bg: 'bg-[#28111B]',
    bar: 'bg-rose-400',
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
      ? 'text-emerald-300'
      : level === 'proficient'
        ? 'text-sky-300'
        : level === 'deep'
          ? 'text-violet-300'
          : level === 'initial'
            ? 'text-amber-300'
            : 'text-slate-500';

  return <span className={`text-xs font-semibold ${color}`}>{meta.label}</span>;
}
