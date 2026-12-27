import type { LucideIcon } from 'lucide-react';

export interface MetricCardProps {
  id: string;
  label: string;
  value: string;
  unit: string;
  sublabel: string;
  icon: LucideIcon;
  accent?: 'sky' | 'indigo';
  loading?: boolean;
}

export function MetricCard({
  id,
  label,
  value,
  unit,
  sublabel,
  icon: Icon,
  accent = 'sky',
  loading = false,
}: MetricCardProps) {
  const iconToneClass =
    accent === 'indigo'
      ? 'bg-indigo-500/12 text-indigo-400 ring-1 ring-indigo-500/20'
      : 'bg-sky-500/12 text-sky-400 ring-1 ring-sky-500/20';

  const unitToneClass =
    accent === 'indigo' ? 'text-indigo-400/90' : 'text-sky-400/90';

  return (
    <article
      id={id}
      className="group relative flex flex-col justify-between rounded-2xl border border-slate-800/80 bg-slate-900/75 p-4 shadow-lg shadow-slate-950/40 backdrop-blur-sm transition-colors duration-200 hover:border-slate-700/90 hover:bg-slate-900/90 sm:p-5"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium tracking-wide text-slate-400 uppercase">
          {label}
        </span>
        <div
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl transition-transform duration-200 group-hover:scale-105 ${iconToneClass}`}
          aria-hidden="true"
        >
          <Icon className="h-4 w-4" />
        </div>
      </div>

      {loading ? (
        <div className="mt-4 space-y-2.5" aria-busy="true">
          <div className="h-8 w-24 animate-pulse rounded-lg bg-slate-800/90" />
          <div className="h-3.5 w-32 animate-pulse rounded bg-slate-800/60" />
        </div>
      ) : (
        <div className="mt-3">
          <div className="flex items-baseline gap-1.5">
            <span className="font-mono-nums text-2xl font-semibold tracking-tight text-slate-50 sm:text-3xl">
              {value}
            </span>
            <span className={`text-sm font-medium ${unitToneClass}`}>
              {unit}
            </span>
          </div>
          <p className="mt-1.5 truncate text-xs text-slate-400" title={sublabel}>
            {sublabel}
          </p>
        </div>
      )}
    </article>
  );
}
