import { CloudRain, TrendingUp } from 'lucide-react';
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { HourlyPoint } from '../services/weatherApi';

export interface TrendChartProps {
  data: HourlyPoint[];
  loading?: boolean;
  timezoneAbbreviation?: string;
}

interface CustomTooltipPayloadItem {
  dataKey?: string;
  value?: number;
  payload?: HourlyPoint;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: CustomTooltipPayloadItem[];
}

function TrendTooltip({ active, payload }: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;

  const point = payload[0]?.payload;
  if (!point) return null;

  return (
    <div className="rounded-xl border border-slate-700/80 bg-slate-950/95 px-3.5 py-2.5 shadow-2xl shadow-slate-950/80 backdrop-blur-md">
      <p className="text-xs font-medium text-slate-300 capitalize">
        {point.fullDateLabel}
      </p>
      <div className="mt-2 space-y-1.5 text-xs">
        <div className="flex items-center justify-between gap-5">
          <span className="flex items-center gap-1.5 text-slate-400">
            <span className="h-2 w-2 rounded-full bg-sky-400" />
            Temperatura
          </span>
          <span className="font-mono-nums font-semibold text-sky-300">
            {point.temperature.toFixed(1)} °C
          </span>
        </div>
        <div className="flex items-center justify-between gap-5">
          <span className="flex items-center gap-1.5 text-slate-400">
            <span className="h-2 w-2 rounded-sm bg-indigo-400" />
            Prob. lluvia
          </span>
          <span className="font-mono-nums font-semibold text-indigo-300">
            {point.precipitationProbability === null ? "N/D" : `${point.precipitationProbability}%`}
          </span>
        </div>
        <div className="flex items-center justify-between gap-5">
          <span className="flex items-center gap-1.5 text-slate-400">
            <span className="h-2 w-2 rounded-sm bg-sky-300/80" />
            Lluvia est.
          </span>
          <span className="font-mono-nums font-semibold text-slate-200">
            {point.precipitationMm.toFixed(1)} mm/h
          </span>
        </div>
      </div>
    </div>
  );
}

export function TrendChart({
  data,
  loading = false,
  timezoneAbbreviation,
}: TrendChartProps) {
  const temps = data.map((d) => d.temperature);
  const rainProbs = data.map((d) => d.precipitationProbability).filter((p): p is number => typeof p === "number");

  const minTemp = temps.length > 0 ? Math.min(...temps) : null;
  const maxTemp = temps.length > 0 ? Math.max(...temps) : null;
  const maxRain = rainProbs.length > 0 ? Math.max(...rainProbs) : null;
  const totalRain48h =
    data.length > 0
      ? data.reduce((sum, d) => sum + (d.precipitationMm ?? 0), 0)
      : null;

  return (
    <section
      id="trend-chart-section"
      aria-label="Tendencia meteorológica de 48 horas"
      className="flex flex-col rounded-2xl border border-slate-800/80 bg-slate-900/70 shadow-xl shadow-slate-950/50"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800/80 px-4 py-3 sm:px-5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-500/12 text-indigo-400 ring-1 ring-indigo-500/20">
            <TrendingUp className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-slate-100 sm:text-base">
              Tendencias · Próximas 48 horas
            </h2>
            <p className="text-xs text-slate-400">
              Temperatura (°C), prob. de lluvia (%) y mm/h · Modelo Open-Meteo
              {timezoneAbbreviation ? ` · ${timezoneAbbreviation}` : ''}
            </p>
          </div>
        </div>

        {/* Custom legend + quick 48h summary */}
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <div className="flex items-center gap-1.5 text-slate-300">
            <span className="h-0.5 w-3.5 rounded-full bg-sky-400" />
            <span>Temp. (°C)</span>
          </div>
          <div className="flex items-center gap-1.5 text-slate-300">
            <span className="h-2.5 w-2.5 rounded-xs bg-indigo-500/80" />
            <span>Lluvia (%)</span>
          </div>
        </div>
      </div>

      {/* 48h summary strip */}
      {!loading && minTemp !== null && maxTemp !== null && maxRain !== null && (
        <div className="grid grid-cols-3 divide-x divide-slate-800/70 border-b border-slate-800/60 bg-slate-950/35 text-center">
          <div className="px-2 py-2.5">
            <div className="text-[11px] text-slate-400">Mín. 48h</div>
            <div className="font-mono-nums mt-0.5 text-sm font-semibold text-sky-300">
              {minTemp.toFixed(1)}°C
            </div>
          </div>
          <div className="px-2 py-2.5">
            <div className="text-[11px] text-slate-400">Máx. 48h</div>
            <div className="font-mono-nums mt-0.5 text-sm font-semibold text-slate-100">
              {maxTemp.toFixed(1)}°C
            </div>
          </div>
          <div className="px-2 py-2.5">
            <div className="flex items-center justify-center gap-1 text-[11px] text-slate-400">
              <CloudRain className="h-3 w-3 text-indigo-400" />
              <span>Lluvia 48h</span>
            </div>
            <div className="font-mono-nums mt-0.5 text-sm font-semibold text-indigo-300">
              {maxRain}%
              {totalRain48h !== null && totalRain48h >= 0.5
                ? ` · ${totalRain48h.toFixed(0)} mm`
                : ''}
            </div>
          </div>
        </div>
      )}

      <div className="flex-1 p-3 sm:p-5">
        {loading ? (
          <div
            className="flex h-[300px] w-full flex-col justify-end gap-3 rounded-xl bg-slate-950/40 p-4 sm:h-[340px]"
            aria-busy="true"
          >
            <div className="flex h-full items-end gap-2">
              {Array.from({ length: 16 }).map((_, idx) => (
                <div
                  key={idx}
                  className="flex-1 animate-pulse rounded-t bg-slate-800/80"
                  style={{ height: `${25 + ((idx * 19) % 60)}%` }}
                />
              ))}
            </div>
            <div className="h-3 w-full animate-pulse rounded bg-slate-800/60" />
          </div>
        ) : data.length === 0 ? (
          <div className="flex h-[300px] items-center justify-center text-sm text-slate-400 sm:h-[340px]">
            Sin datos horarios disponibles para esta ubicación.
          </div>
        ) : (
          <div
            className="h-[300px] w-full sm:h-[340px] lg:h-[385px]"
            role="img"
            aria-label={
              minTemp !== null && maxTemp !== null && maxRain !== null
                ? `Gráfico de próximas 48 horas: temperatura mínima ${minTemp.toFixed(1)} grados, máxima ${maxTemp.toFixed(1)} grados, probabilidad máxima de lluvia ${maxRain} por ciento${totalRain48h !== null ? ` y acumulado estimado de ${totalRain48h.toFixed(1)} milímetros` : ''}.`
                : 'Gráfico de tendencias meteorológicas de 48 horas.'
            }
          >
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={data}
                margin={{ top: 12, right: 4, left: -14, bottom: 4 }}
              >
                <defs>
                  <linearGradient
                    id="rainProbGradient"
                    x1="0"
                    y1="0"
                    x2="0"
                    y2="1"
                  >
                    <stop offset="0%" stopColor="#6366f1" stopOpacity={0.85} />
                    <stop offset="100%" stopColor="#6366f1" stopOpacity={0.18} />
                  </linearGradient>
                </defs>

                <CartesianGrid
                  strokeDasharray="3 4"
                  stroke="#1e293b"
                  vertical={false}
                />

                <XAxis
                  dataKey="time"
                  tickFormatter={(value: string) => {
                    const hour = value.slice(11, 16);
                    if (hour === '00:00') {
                      const found = data.find((d) => d.time === value);
                      return found ? found.dayLabel : hour;
                    }
                    return hour;
                  }}
                  minTickGap={34}
                  tick={{ fill: '#94a3b8', fontSize: 11 }}
                  axisLine={{ stroke: '#334155' }}
                  tickLine={false}
                  dy={6}
                />

                <YAxis
                  yAxisId="temp"
                  orientation="left"
                  domain={[
                    (dataMin: number) => Math.floor(dataMin - 2),
                    (dataMax: number) => Math.ceil(dataMax + 2),
                  ]}
                  tickFormatter={(value: number) => `${value}°`}
                  tick={{ fill: '#38bdf8', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  width={44}
                />

                <YAxis
                  yAxisId="rain"
                  orientation="right"
                  domain={[0, 100]}
                  ticks={[0, 25, 50, 75, 100]}
                  tickFormatter={(value: number) => `${value}%`}
                  tick={{ fill: '#818cf8', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  width={40}
                />

                <Tooltip
                  content={<TrendTooltip />}
                  cursor={{
                    stroke: '#334155',
                    strokeWidth: 1,
                    strokeDasharray: '4 4',
                  }}
                />

                <Bar
                  yAxisId="rain"
                  dataKey="precipitationProbability"
                  name="Prob. lluvia"
                  fill="url(#rainProbGradient)"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={14}
                />

                <Line
                  yAxisId="temp"
                  type="monotone"
                  dataKey="temperature"
                  name="Temperatura"
                  stroke="#0ea5e9"
                  strokeWidth={2.5}
                  dot={false}
                  activeDot={{
                    r: 5,
                    fill: '#38bdf8',
                    stroke: '#020617',
                    strokeWidth: 2,
                  }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </section>
  );
}
