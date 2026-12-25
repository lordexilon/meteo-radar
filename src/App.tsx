import {
  AlertTriangle,
  CloudRain,
  Compass,
  Droplets,
  MapPin,
  RefreshCw,
  Thermometer,
  Wind,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { CitySearch } from './components/CitySearch';
import { MetricCard } from './components/MetricCard';
import { RadarMap } from './components/RadarMap';
import { TrendChart } from './components/TrendChart';
import {
  DEFAULT_LOCATION,
  fetchWeatherForecast,
  type CityLocation,
  type WeatherForecastData,
} from './services/weatherApi';

function describeTemperature(temp: number): string {
  if (temp >= 33) return 'Calor intenso';
  if (temp >= 26) return 'Ambiente cálido';
  if (temp >= 18) return 'Temperatura agradable';
  if (temp >= 10) return 'Ambiente fresco';
  return 'Clima frío';
}

function describeHumidity(humidity: number): string {
  if (humidity >= 80) return 'Ambiente muy húmedo';
  if (humidity >= 60) return 'Humedad moderada';
  if (humidity >= 35) return 'Humedad confortable';
  return 'Ambiente seco';
}

function describeWind(speed: number): string {
  if (speed >= 40) return 'Viento fuerte';
  if (speed >= 20) return 'Viento moderado';
  if (speed >= 8) return 'Brisa ligera';
  return 'Viento en calma';
}

function describePrecipitation(mm: number): string {
  if (mm >= 7.5) return 'Lluvia intensa ahora';
  if (mm >= 2.5) return 'Lluvia moderada ahora';
  if (mm > 0) return 'Lluvia débil / llovizna';
  return 'Sin lluvia ahora';
}

function formatCurrentObservation(isoTime: string): string {
  const [datePart, timePart] = isoTime.split('T');
  if (!datePart || !timePart) return isoTime;
  const [, month, day] = datePart.split('-');
  return `${day}/${month} · ${timePart.slice(0, 5)}`;
}

export function App() {
  const [selectedCity, setSelectedCity] =
    useState<CityLocation>(DEFAULT_LOCATION);
  const [forecast, setForecast] = useState<WeatherForecastData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);

  const handleSelectCity = useCallback((city: CityLocation) => {
    setSelectedCity(city);
    setIsLoading(true);
    setError(null);
  }, []);

  const handleRefreshForecast = useCallback(() => {
    setIsLoading(true);
    setError(null);
    setRefreshTick((t) => t + 1);
  }, []);

  useEffect(() => {
    const controller = new AbortController();

    fetchWeatherForecast(
      selectedCity.latitude,
      selectedCity.longitude,
      controller.signal,
    )
      .then((data) => {
        setForecast(data);
        setError(null);
      })
      .catch((err: unknown) => {
        if ((err as Error).name === 'AbortError') return;
        setError(
          err instanceof Error
            ? err.message
            : 'Ocurrió un error al consultar Open-Meteo.',
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      });

    return () => controller.abort();
  }, [selectedCity, refreshTick]);

  const isDefaultCity =
    selectedCity.latitude === DEFAULT_LOCATION.latitude &&
    selectedCity.longitude === DEFAULT_LOCATION.longitude;

  const locationSubtitle = [selectedCity.admin1, selectedCity.country]
    .filter(Boolean)
    .join(', ');

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      {/* Subtle atmospheric ambient gradient */}
      <div
        className="pointer-events-none fixed inset-x-0 top-0 h-80 bg-[radial-gradient(ellipse_at_top,_rgba(14,165,233,0.10),_transparent_62%)]"
        aria-hidden="true"
      />

      <div className="relative mx-auto flex min-h-screen w-full max-w-7xl flex-col px-4 py-5 sm:px-6 sm:py-7 lg:px-8">
        {/* Header & Search */}
        <header className="flex flex-col gap-4 border-b border-slate-800/80 pb-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0 space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-medium tracking-wider text-sky-400 uppercase">
              <Compass className="h-3.5 w-3.5" aria-hidden="true" />
              <span>MeteoRadar Open Source</span>
            </div>

            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <h1 className="truncate text-xl font-semibold tracking-tight text-slate-50 sm:text-2xl">
                {selectedCity.name}
              </h1>
              {locationSubtitle && (
                <span className="text-sm text-slate-400">
                  {locationSubtitle}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400">
              <span className="font-mono-nums inline-flex items-center gap-1">
                <MapPin className="h-3.5 w-3.5 text-slate-500" />
                {selectedCity.latitude.toFixed(2)}°,{' '}
                {selectedCity.longitude.toFixed(2)}°
              </span>
              {forecast && (
                <span className="font-mono-nums text-slate-400">
                  Observación: {formatCurrentObservation(forecast.current.time)}{' '}
                  ({forecast.timezoneAbbreviation})
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center lg:w-auto lg:min-w-[420px] lg:justify-end">
            <CitySearch
              selectedCity={selectedCity}
              onSelectCity={handleSelectCity}
            />

            <div className="flex items-center gap-2">
              {!isDefaultCity && (
                <button
                  type="button"
                  id="reset-default-city-btn"
                  onClick={() => handleSelectCity(DEFAULT_LOCATION)}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900/90 px-3 py-2.5 text-xs font-medium text-slate-300 transition-colors hover:border-sky-500/40 hover:bg-slate-800 hover:text-sky-300 sm:flex-none"
                  title="Volver a Fernando de la Mora / Asunción"
                >
                  <MapPin className="h-3.5 w-3.5 text-sky-400" />
                  <span>Asunción</span>
                </button>
              )}

              <button
                type="button"
                id="refresh-weather-btn"
                onClick={handleRefreshForecast}
                disabled={isLoading}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900/90 px-3.5 py-2.5 text-xs font-medium text-slate-200 transition-colors hover:border-slate-700 hover:bg-slate-800 hover:text-sky-300 disabled:opacity-50 sm:flex-none"
                title="Actualizar datos meteorológicos"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin text-sky-400' : ''}`}
                />
                <span>Actualizar</span>
              </button>
            </div>
          </div>
        </header>

        {/* Main Content */}
        <main className="mt-5 flex flex-1 flex-col gap-5 sm:mt-6 sm:gap-6">
          {/* Error Banner */}
          {error && (
            <div
              role="alert"
              className="flex flex-col items-start justify-between gap-3 rounded-2xl border border-rose-500/30 bg-rose-950/35 px-4 py-3.5 text-sm text-rose-200 sm:flex-row sm:items-center"
            >
              <div className="flex items-center gap-2.5">
                <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
                <span>{error}</span>
              </div>
              <button
                type="button"
                id="retry-weather-btn"
                onClick={handleRefreshForecast}
                className="shrink-0 rounded-lg bg-rose-500/20 px-3 py-1.5 text-xs font-medium text-rose-100 ring-1 ring-rose-500/40 transition-colors hover:bg-rose-500/30"
              >
                Reintentar
              </button>
            </div>
          )}

          {/* Current Metrics Row */}
          <section
            aria-label="Condiciones actuales"
            className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4"
          >
            <MetricCard
              id="metric-temperature"
              label="Temperatura"
              value={
                forecast ? forecast.current.temperature.toFixed(1) : '--'
              }
              unit="°C"
              sublabel={
                forecast
                  ? describeTemperature(forecast.current.temperature)
                  : 'Consultando sensor...'
              }
              icon={Thermometer}
              accent="sky"
              loading={isLoading && !forecast}
            />

            <MetricCard
              id="metric-humidity"
              label="Humedad"
              value={forecast ? String(forecast.current.humidity) : '--'}
              unit="%"
              sublabel={
                forecast
                  ? describeHumidity(forecast.current.humidity)
                  : 'Consultando humedad...'
              }
              icon={Droplets}
              accent="indigo"
              loading={isLoading && !forecast}
            />

            <MetricCard
              id="metric-wind"
              label="Viento"
              value={forecast ? forecast.current.windSpeed.toFixed(1) : '--'}
              unit="km/h"
              sublabel={
                forecast
                  ? describeWind(forecast.current.windSpeed)
                  : 'Consultando viento...'
              }
              icon={Wind}
              accent="sky"
              loading={isLoading && !forecast}
            />

            <MetricCard
              id="metric-precipitation"
              label="Precipitación"
              value={
                forecast ? forecast.current.precipitation.toFixed(1) : '--'
              }
              unit="mm"
              sublabel={
                forecast
                  ? describePrecipitation(forecast.current.precipitation)
                  : 'Consultando lluvia...'
              }
              icon={CloudRain}
              accent="indigo"
              loading={isLoading && !forecast}
            />
          </section>

          {/* Radar & 48h Trends Grid */}
          <div className="grid grid-cols-1 gap-5 sm:gap-6 xl:grid-cols-12">
            <div className="xl:col-span-7">
              <RadarMap
                location={selectedCity}
                timezone={forecast?.timezone ?? selectedCity.timezone}
              />
            </div>

            <div className="xl:col-span-5">
              <TrendChart
                data={forecast?.hourly48h ?? []}
                loading={isLoading && !forecast}
                timezoneAbbreviation={forecast?.timezoneAbbreviation}
              />
            </div>
          </div>
        </main>

        {/* Footer */}
        <footer className="mt-8 flex flex-col items-center justify-between gap-2 border-t border-slate-800/70 pt-4 text-xs text-slate-500 sm:flex-row">
          <p>
            Datos meteorológicos por{' '}
            <a
              href="https://open-meteo.com/"
              target="_blank"
              rel="noreferrer"
              className="text-slate-400 underline-offset-2 hover:text-sky-400 hover:underline"
            >
              Open-Meteo
            </a>{' '}
            · Radar por{' '}
            <a
              href="https://www.rainviewer.com/"
              target="_blank"
              rel="noreferrer"
              className="text-slate-400 underline-offset-2 hover:text-sky-400 hover:underline"
            >
              RainViewer
            </a>{' '}
            · Mapa base{' '}
            <a
              href="https://carto.com/"
              target="_blank"
              rel="noreferrer"
              className="text-slate-400 underline-offset-2 hover:text-sky-400 hover:underline"
            >
              CARTO
            </a>{' '}
            / OSM
          </p>
          <p className="text-slate-500">100% Open Source · Sin API Key</p>
        </footer>
      </div>
    </div>
  );
}

export default App;
