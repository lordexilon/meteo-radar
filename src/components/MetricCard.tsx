import type { LucideIcon } from 'lucide-react';

export type MetricAccent = 'sky' | 'indigo' | 'amber' | 'rose' | 'emerald';

export interface MetricCardProps {
  id: string;
  label: string;
  value: string;
  unit: string;
  sublabel: string;
  secondaryLabel?: string;
  icon: LucideIcon;
  accent?: MetricAccent;
  loading?: boolean;
}

const ACCENT_STYLES: Record<MetricAccent, { icon: string; unit: string }> = {
  sky: {
    icon: 'bg-sky-500/12 text-sky-400 ring-1 ring-sky-500/20',
    unit: 'text-sky-400/90',
  },
  indigo: {
    icon: 'bg-indigo-500/12 text-indigo-400 ring-1 ring-indigo-500/20',
    unit: 'text-indigo-400/90',
  },
  amber: {
    icon: 'bg-amber-500/12 text-amber-400 ring-1 ring-amber-500/25',
    unit: 'text-amber-400/90',
  },
  rose: {
    icon: 'bg-rose-500/12 text-rose-400 ring-1 ring-rose-500/25',
    unit: 'text-rose-400/90',
  },
  emerald: {
    icon: 'bg-emerald-500/12 text-emerald-400 ring-1 ring-emerald-500/25',
    unit: 'text-emerald-400/90',
  },
};

export function MetricCard({
  id,
  label,
  value,
  unit,
  sublabel,
  secondaryLabel,
  icon: Icon,
  accent = 'sky',
  loading = false,
}: MetricCardProps) {
  const styles = ACCENT_STYLES[accent];

  return (
    <article
      id={id}
      aria-label={
        loading ? `${label}: cargando` : `${label}: ${value} ${unit}. ${sublabel}. ${secondaryLabel ?? ''}`
      }
      className="group relative flex flex-col justify-between rounded-2xl border border-slate-800/80 bg-slate-900/75 p-4 shadow-lg shadow-slate-950/40 backdrop-blur-sm transition-colors duration-200 hover:border-slate-700/90 hover:bg-slate-900/90 sm:p-5"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-xs font-semibold tracking-wide text-slate-300 uppercase">
          {label}
        </span>
        <div
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl transition-transform duration-200 group-hover:scale-105 ${styles.icon}`}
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
            <span className="font-mono-nums truncate text-2xl font-semibold tracking-tight text-slate-50 sm:text-3xl">
              {value}
            </span>
            {unit && (
              <span className={`shrink-0 text-sm font-medium ${styles.unit}`}>
                {unit}
              </span>
            )}
          </div>
          <p
            className="a11y-sublabel mt-1.5 truncate text-xs text-slate-300/90"
            title={sublabel}
          >
            {sublabel}
          </p>
          {secondaryLabel && <p className="mt-1.5 text-xs leading-snug text-slate-200">{secondaryLabel}</p>}
        </div>
      )}
    </article>
  );
}
