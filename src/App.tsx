import {
  AlertTriangle,
  Bell,
  BellOff,
  BellRing,
  CloudRain,
  Compass,
  Download,
  Droplets,
  ExternalLink,
  Flame,
  HeartHandshake,
  LayoutGrid,
  MapPin,
  Moon,
  PhoneCall,
  RefreshCw,
  Share,
  Sun,
  Thermometer,
  Type,
  Volume2,
  VolumeX,
  Wind,
  X,
  Zap,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { CitySearch } from './components/CitySearch';
import { EmergencyAssistPanel } from './components/EmergencyAssistPanel';
import { MetricCard, type MetricAccent } from './components/MetricCard';
import { RadarMap } from './components/RadarMap';
import { DMH_URL, fetchNationalWeather, isParaguay, localDateTime, portalCoverage, portalRecent, type NationalWeather } from './services/paraguayWeather';
import { rainOutlook } from './services/rainSummary';
import { TrendChart } from './components/TrendChart';
import { usePwaInstall } from './hooks/usePwaInstall';
import {
  applyTextScale,
  applyThemeMode,
  buildSpokenWeatherSummary,
  isSpeechSupported,
  loadTextScale,
  loadThemeMode,
  saveTextScale,
  saveThemeMode,
  speakWeatherSummary,
  stopSpeaking,
  type TextScaleMode,
  type ThemeMode,
} from './services/accessibility';
import {
  evaluateWeatherAlerts,
  getNotificationPermission,
  isNotificationSupported,
  loadAlertsEnabled,
  notifyWeatherAlertIfNeeded,
  saveAlertsEnabled,
  sendBrowserNotification,
} from './services/weatherAlerts';
import {
  DEFAULT_LOCATION,
  fetchWeatherForecast,
  type CityLocation,
  type CurrentWeather,
  type FireRiskLevel,
  type WeatherForecastData,
} from './services/weatherApi';

const APPLICANDOLA_URL = 'https://applicandola.com/';
const ACTIVE_MONITOR_INTERVAL_MS = 10 * 60 * 1000; // 10 minutes while app is open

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

function describeWind(speed: number, gusts: number): string {
  const base =
    speed >= 40
      ? 'Viento fuerte'
      : speed >= 20
        ? 'Viento moderado'
        : speed >= 8
          ? 'Brisa ligera'
          : 'Viento en calma';
  if (gusts >= speed + 10) {
    return `${base} · Ráf. ${Math.round(gusts)} km/h`;
  }
  return base;
}

function describeWmoPrecipitation(weatherCode: number): string | null {
  if (weatherCode >= 95) return 'Tormenta eléctrica';
  if (weatherCode === 82) return 'Chaparrón intenso';
  if (weatherCode === 81) return 'Chaparrón moderado';
  if (weatherCode === 80) return 'Chaparrón ligero';
  if (weatherCode === 65) return 'Lluvia intensa';
  if (weatherCode === 63) return 'Lluvia moderada';
  if (weatherCode === 61) return 'Lluvia ligera';
  if (weatherCode === 55) return 'Llovizna densa';
  if (weatherCode === 53) return 'Llovizna moderada';
  if (weatherCode === 51) return 'Llovizna ligera';
  return null;
}

function describePrecipitation(
  rateMmH: number,
  weatherCode: number,
): string {
  const wmoLabel = describeWmoPrecipitation(weatherCode);
  let status: string;

  if (wmoLabel) {
    status = wmoLabel;
  } else if (rateMmH >= 7.5) {
    status = 'Lluvia intensa';
  } else if (rateMmH >= 2.5) {
    status = 'Lluvia moderada';
  } else if (rateMmH > 0) {
    status = 'Lluvia ligera';
  } else {
    status = 'Sin lluvia ahora';
  }

  return status;
}

function describeUvLevel(uv: number): string {
  if (uv >= 11) return 'Extremo';
  if (uv >= 8) return 'Muy alto';
  if (uv >= 6) return 'Alto';
  if (uv >= 3) return 'Moderado';
  return 'Bajo';
}

function getUvAccent(uv: number): MetricAccent {
  if (uv >= 8) return 'rose';
  if (uv >= 3) return 'amber';
  return 'sky';
}

function describeSolarRadiation(current: CurrentWeather): string {
  const level = describeUvLevel(current.uvIndex);
  const parts = [`${level} · ${current.shortwaveRadiation} W/m²`];
  if (current.uvIndexMax !== null && current.uvIndexMax > 0) {
    parts.push(`Máx ${current.uvIndexMax.toFixed(1)}`);
  }
  return parts.join(' · ');
}

function getFireAccent(level: FireRiskLevel): MetricAccent {
  if (level === 'extremo' || level === 'muy_alto') return 'rose';
  if (level === 'alto' || level === 'moderado') return 'amber';
  return 'emerald';
}

function describeFireRisk(current: CurrentWeather): string {
  if (current.fireRisk.rule303030Active) {
    return `Regla 30-30-30 · VPD ${current.vapourPressureDeficit.toFixed(1)} kPa`;
  }
  return `Índice ${current.fireRisk.score}/100 · VPD ${current.vapourPressureDeficit.toFixed(1)} kPa`;
}

function formatCurrentObservation(isoTime: string): string {
  const [datePart, timePart] = isoTime.split('T');
  if (!datePart || !timePart) return isoTime;
  const [, month, day] = datePart.split('-');
  return `${day}/${month} · ${timePart.slice(0, 5)}`;
}

const UI_MODE_STORAGE_KEY = 'meteo_radar_ui_mode_v1';

type UiMode = 'simple' | 'full';

function loadUiMode(): UiMode {
  try {
    if (typeof window === 'undefined') return 'full';
    const saved = window.localStorage.getItem(UI_MODE_STORAGE_KEY);
    if (saved === 'simple' || saved === 'full') return saved;
  } catch {
    // Ignore storage errors
  }
  return 'full';
}

export function App() {
  const [selectedCity, setSelectedCity] =
    useState<CityLocation>(DEFAULT_LOCATION);
  const [forecast, setForecast] = useState<WeatherForecastData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [fetchRequest, setFetchRequest] = useState({
    tick: 0,
    bypassCache: false,
  });

  const [alertsEnabled, setAlertsEnabled] = useState<boolean>(loadAlertsEnabled);
  const [alertNotice, setAlertNotice] = useState<string | null>(null);
  const [uiMode, setUiMode] = useState<UiMode>(loadUiMode);
  const [textScale, setTextScale] = useState<TextScaleMode>(loadTextScale);
  const [themeMode, setThemeMode] = useState<ThemeMode>(loadThemeMode);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [national, setNational] = useState<NationalWeather | null>(null);
  const [nationalLoading,setNationalLoading]=useState(false);
  const [satelliteTime,setSatelliteTime]=useState<number|null>(null);

  const speechAvailable = isSpeechSupported();

  useEffect(() => {
    applyTextScale(textScale);
  }, [textScale]);

  useEffect(() => {
    applyThemeMode(themeMode);
  }, [themeMode]);

  useEffect(() => {
    return () => stopSpeaking();
  }, []);

  const handleToggleTextScale = useCallback(() => {
    setTextScale((prev) => {
      const next: TextScaleMode = prev === 'large' ? 'normal' : 'large';
      saveTextScale(next);
      return next;
    });
  }, []);

  const handleToggleThemeMode = useCallback(() => {
    setThemeMode((prev) => {
      const next: ThemeMode = prev === 'light' ? 'dark' : 'light';
      saveThemeMode(next);
      return next;
    });
  }, []);

  const handleToggleSpeech = useCallback(() => {
    if (isSpeaking) {
      stopSpeaking();
      setIsSpeaking(false);
      return;
    }
    if (!forecast) return;

    const rainDesc = describePrecipitation(
      forecast.current.precipitationRateMmH,
      forecast.current.weatherCode,
    );
    const summary = buildSpokenWeatherSummary(selectedCity, forecast, rainDesc, national, satelliteTime);
    setIsSpeaking(true);
    const started = speakWeatherSummary(summary, () => setIsSpeaking(false));
    if (!started) {
      setIsSpeaking(false);
    }
  }, [isSpeaking, forecast, selectedCity, national, satelliteTime]);

  const handleSetUiMode = useCallback((mode: UiMode) => {
    setUiMode(mode);
    try {
      window.localStorage.setItem(UI_MODE_STORAGE_KEY, mode);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const handleJumpToEmergency = useCallback(() => {
    const el = document.getElementById('official-emergency-panel');
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, []);

  const {
    canInstall,
    showIosGuide,
    setShowIosGuide,
    promptInstall,
  } = usePwaInstall();

  const handleSelectCity = useCallback((city: CityLocation) => {
    stopSpeaking();
    setIsSpeaking(false);
    setNational(null);
    setSatelliteTime(null);
    setForecast(null);
    setSelectedCity(city);
    setIsLoading(true);
    setError(null);
    setFetchRequest((prev) => ({ tick: prev.tick + 1, bypassCache: false }));
  }, []);

  const handleRefreshForecast = useCallback(() => {
    setIsLoading(true);
    setError(null);
    setFetchRequest((prev) => ({ tick: prev.tick + 1, bypassCache: true }));
  }, []);

  const handleToggleAlerts = useCallback(async () => {
    setAlertNotice(null);

    if (alertsEnabled) {
      setAlertsEnabled(false);
      saveAlertsEnabled(false);
      return;
    }

    if (!isNotificationSupported()) {
      setAlertNotice(
        'En iPhone/iPad, primero agrega MeteoRadar a tu pantalla de inicio (Compartir → Agregar a pantalla de inicio) para habilitar alertas.',
      );
      return;
    }

    let permission = getNotificationPermission();
    if (permission === 'default') {
      permission = await window.Notification.requestPermission();
    }

    if (permission === 'granted') {
      setAlertsEnabled(true);
      saveAlertsEnabled(true);
      await sendBrowserNotification(
        'Alertas activadas · MeteoRadar',
        `Te avisaremos gratis mientras la app esté abierta ante tormentas, lluvia fuerte, riesgo de incendio, radiación UV alta o viento intenso en ${selectedCity.name.split('/')[0].trim()}.`,
        'meteo-radar-alerts-enabled',
      );
    } else {
      setAlertsEnabled(false);
      saveAlertsEnabled(false);
      setAlertNotice(
        'Las notificaciones están bloqueadas en tu navegador. Habilítalas en los permisos del sitio para activar alertas.',
      );
    }
  }, [alertsEnabled, selectedCity.name]);

  // Load forecast on city change or manual refresh
  useEffect(() => {
    const controller = new AbortController();

    fetchWeatherForecast(
      selectedCity.latitude,
      selectedCity.longitude,
      controller.signal,
      { bypassCache: fetchRequest.bypassCache },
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
  }, [selectedCity, fetchRequest]);

  useEffect(() => {
    if(!isParaguay(selectedCity)) { setNational(null); setNationalLoading(false); return; }
    const controller = new AbortController();
    setNational(null); setNationalLoading(true);
    fetchNationalWeather(selectedCity,controller.signal)
      .then(data=>{if(!controller.signal.aborted)setNational(data);})
      .catch(()=>{if(!controller.signal.aborted)setNational(null);})
      .finally(()=>{if(!controller.signal.aborted)setNationalLoading(false);});
    return ()=>controller.abort();
  },[selectedCity,fetchRequest]);

  // Periodic background-tab monitoring while app is open when alerts are enabled
  useEffect(() => {
    if (!alertsEnabled && !isParaguay(selectedCity)) return;

    const intervalId = window.setInterval(() => {
      setFetchRequest((prev) => ({ tick: prev.tick + 1, bypassCache: false }));
    }, ACTIVE_MONITOR_INTERVAL_MS);

    return () => window.clearInterval(intervalId);
  }, [alertsEnabled,selectedCity]);

  // Evaluate all active weather alerts (storms/rain, fire risk, strong UV, wind, heat)
  const activeAlerts =
    forecast !== null ? evaluateWeatherAlerts(selectedCity, forecast) : [];

  useEffect(() => {
    const portal=national?.portal;
    if (!alertsEnabled || !portal || !portalRecent(portal) ||
        Date.now()-Date.parse(national.checkedAt)>10*60000 ||
        portalCoverage(portal,selectedCity)!=='listed') return;
    void notifyWeatherAlertIfNeeded({
      id:`dmh-portal:${selectedCity.id}:${portal.issuedAt}`,
      severity:'rain',
      title:'Aviso oficial · Meteorología Paraguay',
      body:`${portal.headline} Tu departamento figura en el aviso. Verificá la zona y el horario en meteorologia.gov.py/avisos/.`,
    });
  },[alertsEnabled,national,selectedCity]);
  useEffect(() => {
    if (!alertsEnabled || activeAlerts.length === 0) return;
    for (const alert of activeAlerts) {
      void notifyWeatherAlertIfNeeded(alert);
    }
  }, [alertsEnabled, activeAlerts]);

  const isDefaultCity =
    selectedCity.latitude === DEFAULT_LOCATION.latitude &&
    selectedCity.longitude === DEFAULT_LOCATION.longitude;

  const outlook=forecast ? rainOutlook(forecast) : null;
  const nationalFresh=national&&Date.now()-Date.parse(national.checkedAt)<=10*60000?national:null;
  const validNationalAlerts=nationalFresh?.alerts.filter(a=>Date.parse(a.expires)>Date.now())??[];
  const portalNotice=nationalFresh?.portal??null;
  const portalMatch=portalNotice?portalCoverage(portalNotice,selectedCity):'unknown';
  const portalIsRecent=portalNotice?portalRecent(portalNotice):false;
  const locationSubtitle = [selectedCity.admin1, selectedCity.country]
    .filter(Boolean)
    .join(', ');

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <a href="#main-content" className="skip-to-content">
        Ir al contenido principal
      </a>

      {/* Subtle atmospheric ambient gradient */}
      <div
        className="pointer-events-none fixed inset-x-0 top-0 h-80 bg-[radial-gradient(ellipse_at_top,_rgba(14,165,233,0.10),_transparent_62%)]"
        aria-hidden="true"
      />

      <div className="relative mx-auto flex min-h-screen w-full max-w-7xl flex-col px-4 py-4 sm:px-6 sm:py-6 lg:px-8">
        {/* Accessibility quick-controls bar (older adults, low vision & outdoor reading) */}
        <nav
          aria-label="Opciones de accesibilidad y lectura"
          className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800/80 bg-slate-900/75 px-3 py-2 text-xs"
        >
          <span className="font-medium text-slate-300">
            Accesibilidad y lectura:
          </span>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              id="a11y-text-scale-btn"
              onClick={handleToggleTextScale}
              aria-pressed={textScale === 'large'}
              className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-medium transition-colors ${
                textScale === 'large'
                  ? 'border-sky-500/60 bg-sky-500/20 text-sky-300'
                  : 'border-slate-800 bg-slate-950/75 text-slate-200 hover:border-slate-700 hover:bg-slate-800'
              }`}
              title="Aumentar tamaño de letra y contraste para lectura más cómoda"
            >
              <Type className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{textScale === 'large' ? 'Texto grande ON' : 'A+ Texto grande'}</span>
            </button>

            <button
              type="button"
              id="a11y-theme-toggle-btn"
              onClick={handleToggleThemeMode}
              aria-pressed={themeMode === 'light'}
              className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-medium transition-colors ${
                themeMode === 'light'
                  ? 'border-amber-500/60 bg-amber-500/20 text-amber-300'
                  : 'border-slate-800 bg-slate-950/75 text-slate-200 hover:border-slate-700 hover:bg-slate-800'
              }`}
              title="Cambiar entre modo claro (alto contraste bajo el sol) y modo oscuro"
            >
              {themeMode === 'light' ? (
                <Moon className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Sun className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{themeMode === 'light' ? 'Modo oscuro' : 'Modo claro'}</span>
            </button>

            {speechAvailable && (
              <button
                type="button"
                id="a11y-read-aloud-btn"
                onClick={handleToggleSpeech}
                disabled={!forecast}
                aria-pressed={isSpeaking}
                className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-medium transition-colors disabled:opacity-45 ${
                  isSpeaking
                    ? 'border-emerald-500/60 bg-emerald-500/20 text-emerald-300'
                    : 'border-slate-800 bg-slate-950/75 text-slate-200 hover:border-slate-700 hover:bg-slate-800'
                }`}
                title="Escuchar condiciones, pronóstico, avisos oficiales y hora del satélite"
              >
                {isSpeaking ? (
                  <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>{isSpeaking ? 'Detener voz' : 'Escuchar resumen'}</span>
              </button>
            )}
          </div>
        </nav>

        {/* Header & Search */}
        <header className="flex flex-col gap-4 border-b border-slate-800/80 pb-5 xl:flex-row xl:items-center xl:justify-between">
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium tracking-wider uppercase">
              <span className="inline-flex items-center gap-1.5 text-sky-400">
                <Compass className="h-3.5 w-3.5" aria-hidden="true" />
                <span>MeteoRadar</span>
              </span>
              <span className="text-slate-700" aria-hidden="true">
                ·
              </span>
              <a
                href={APPLICANDOLA_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="text-slate-400 normal-case tracking-normal transition-colors hover:text-sky-300"
              >
                Gentileza de{' '}
                <span className="font-semibold text-slate-200">
                  ApplicandoLA
                </span>
              </a>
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
                  Modelo Open-Meteo:{' '}
                  {formatCurrentObservation(forecast.current.time)} (
                  {forecast.timezoneAbbreviation})
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center lg:w-auto lg:min-w-[460px] lg:justify-end">
            <CitySearch
              selectedCity={selectedCity}
              onSelectCity={handleSelectCity}
            />

            <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
              {/* Simple vs Complete UI Switcher */}
              <div
                className="inline-flex rounded-xl border border-slate-800 bg-slate-900/90 p-0.5 text-xs"
                role="group"
                aria-label="Modo de vista"
              >
                <button
                  type="button"
                  id="ui-mode-simple-btn"
                  onClick={() => handleSetUiMode('simple')}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-2 font-medium transition-colors ${
                    uiMode === 'simple'
                      ? 'bg-sky-500/20 text-sky-300'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                  title="Vista rápida y simple: datos clave, emergencias en 1 toque y satélite"
                >
                  <Zap className="h-3.5 w-3.5" />
                  <span>Simple</span>
                </button>
                <button
                  type="button"
                  id="ui-mode-full-btn"
                  onClick={() => handleSetUiMode('full')}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-2 font-medium transition-colors ${
                    uiMode === 'full'
                      ? 'bg-sky-500/20 text-sky-300'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                  title="Vista completa: 6 métricas, satélite GOES-19, gráfico 48h y canales oficiales"
                >
                  <LayoutGrid className="h-3.5 w-3.5" />
                  <span>Completa</span>
                </button>
              </div>

              <button
                type="button"
                id="header-sos-btn"
                onClick={handleJumpToEmergency}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-2.5 text-xs font-semibold text-rose-200 transition-colors hover:border-rose-400/60 hover:bg-rose-500/25"
                title="Ir directo a teléfonos de emergencia y canales oficiales"
              >
                <PhoneCall className="h-3.5 w-3.5 text-rose-400" />
                <span>Ayuda</span>
              </button>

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
                id="toggle-alerts-btn"
                onClick={() => void handleToggleAlerts()}
                className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-medium transition-colors sm:flex-none ${
                  alertsEnabled
                    ? 'border-sky-500/45 bg-sky-500/15 text-sky-300 hover:bg-sky-500/20'
                    : 'border-slate-800 bg-slate-900/90 text-slate-300 hover:border-slate-700 hover:bg-slate-800 hover:text-sky-300'
                }`}
                title={
                  alertsEnabled
                    ? 'Alertas activas (clic para desactivar)'
                    : 'Activar alertas meteorológicas gratuitas mientras la app está abierta'
                }
                aria-pressed={alertsEnabled}
              >
                {alertsEnabled ? (
                  <BellRing className="h-3.5 w-3.5 text-sky-400" />
                ) : (
                  <Bell className="h-3.5 w-3.5" />
                )}
                <span>{alertsEnabled ? 'Alertas ON' : 'Alertas'}</span>
              </button>

              {canInstall && (
                <button
                  type="button"
                  id="install-pwa-btn"
                  onClick={() => void promptInstall()}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-indigo-500/40 bg-indigo-500/15 px-3 py-2.5 text-xs font-medium text-indigo-200 transition-colors hover:bg-indigo-500/25 sm:flex-none"
                  title="Instalar MeteoRadar como aplicación en tu dispositivo"
                >
                  <Download className="h-3.5 w-3.5 text-indigo-300" />
                  <span>Instalar</span>
                </button>
              )}

              <button
                type="button"
                id="refresh-weather-btn"
                onClick={handleRefreshForecast}
                disabled={isLoading}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900/90 px-3 py-2.5 text-xs font-medium text-slate-200 transition-colors hover:border-slate-700 hover:bg-slate-800 hover:text-sky-300 disabled:opacity-50"
                title="Actualizar datos meteorológicos en vivo"
                aria-label="Actualizar datos meteorológicos"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin text-sky-400' : ''}`}
                />
                <span className="sr-only sm:not-sr-only">Actualizar</span>
              </button>
            </div>
          </div>
        </header>

        {/* Main Content */}
        <main
          id="main-content"
          tabIndex={-1}
          className="mt-5 flex flex-1 flex-col gap-5 focus:outline-none sm:mt-6 sm:gap-6"
        >
          <p className="sr-only" aria-live="polite">
            {isLoading
              ? `Cargando clima para ${selectedCity.name}.`
              : forecast
                ? `Mostrando clima para ${selectedCity.name}: ${forecast.current.temperature.toFixed(1)} grados.`
                : ''}
          </p>
          {/* iOS Safari Install Instructions Banner */}
          {showIosGuide && (
            <div
              role="status"
              className="flex items-start justify-between gap-3 rounded-2xl border border-indigo-500/30 bg-indigo-950/35 px-4 py-3 text-xs text-indigo-100 sm:text-sm"
            >
              <div className="flex items-start gap-2.5">
                <Share className="mt-0.5 h-4 w-4 shrink-0 text-indigo-400" />
                <p>
                  Para instalar en iPhone/iPad: toca el botón{' '}
                  <strong className="font-semibold text-white">Compartir</strong>{' '}
                  en Safari y luego selecciona{' '}
                  <strong className="font-semibold text-white">
                    Agregar a pantalla de inicio
                  </strong>
                  .
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowIosGuide(false)}
                className="rounded-lg p-1 text-indigo-300 hover:bg-indigo-500/20 hover:text-white"
                aria-label="Cerrar instrucciones de instalación"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {/* Notification Permission / Guidance Notice */}
          {alertNotice && (
            <div
              role="status"
              className="flex items-start justify-between gap-3 rounded-2xl border border-slate-700/80 bg-slate-900/85 px-4 py-3 text-xs text-slate-200 sm:text-sm"
            >
              <div className="flex items-start gap-2.5">
                <BellOff className="mt-0.5 h-4 w-4 shrink-0 text-sky-400" />
                <p>{alertNotice}</p>
              </div>
              <button
                type="button"
                onClick={() => setAlertNotice(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
                aria-label="Cerrar aviso de alertas"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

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

          {isParaguay(selectedCity) && (
            <section className="space-y-2 rounded-2xl border border-slate-700 bg-slate-900/80 p-4" id="national-weather">
              <div className="flex flex-wrap justify-between gap-2"><h2 className="font-semibold text-slate-100">Meteorología Paraguay · DMH/DINAC</h2><a href={DMH_URL} target="_blank" rel="noreferrer" className="text-sm text-sky-400 underline">Ver avisos oficiales</a></div>
              {portalNotice ? (
                <div id="dmh-portal-alert" role="status" className={`rounded-xl border p-3 text-sm space-y-1.5 ${portalIsRecent?'border-amber-500/60 bg-amber-950/40':'border-slate-600 bg-slate-800/60'}`}>
                  <div className="flex items-center gap-2"><AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" aria-hidden="true"/><strong>Último aviso oficial · Portal DMH/DINAC</strong></div>
                  <p className="font-semibold">{portalNotice.headline}</p>
                  <p className="text-xs text-slate-300">Emitido {localDateTime(portalNotice.issuedAt)} · Hora paraguaya{!portalIsRecent?' · Confirmá vigencia: publicación anterior.':''}</p>
                  <p>{portalNotice.description}</p>
                  <p><strong>Zona:</strong> {portalNotice.coverage}</p>
                  <p><strong>Departamentos afectados:</strong> {portalNotice.departments}</p>
                  <p className="text-xs text-slate-300">{portalMatch==='listed'?'Tu departamento figura en el aviso; revisá la zona específica.':portalMatch==='not-listed'?'Tu departamento no figura en este aviso. Esto no descarta riesgo local.':'No se pudo determinar si tu localidad está dentro del aviso.'}</p>
                  <a href={DMH_URL} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sky-300 underline">Fuente: Meteorología Paraguay <ExternalLink className="h-3 w-3" aria-hidden="true"/></a>
                </div>
              ) : !nationalLoading && <p className="text-sm text-slate-300">No se pudo confirmar el último aviso del portal. Consultá el enlace oficial.</p>}
              {validNationalAlerts.map(a=><div key={a.id+':'+a.area} role="alert" className="rounded-lg border border-amber-500/60 bg-amber-950/40 p-3 text-sm"><strong>Boletín complementario · CAP · {a.headline}</strong><p className="whitespace-pre-line">{a.description}</p><p className="text-xs text-slate-300">Emitido {localDateTime(a.sent)} · Desde {localDateTime(a.onset)} hasta {localDateTime(a.expires)} · {a.area}</p></div>)}
              {!portalNotice&&!validNationalAlerts.length&&<p className="text-sm text-slate-300">{nationalLoading?'Consultando fuentes nacionales…':'No se pudo confirmar un aviso vigente para esta ubicación. Verificá el sitio oficial; no implica ausencia de riesgo.'}</p>}
              {nationalFresh?.feedPublished&&<p className="text-xs text-slate-400">Última publicación del canal CAP: {localDateTime(nationalFresh.feedPublished)}. {nationalFresh.alertsAvailable?'El canal puede tener demoras.':'Consulta parcial.'}</p>}
              {nationalFresh?.station&&Date.now()-Date.parse(nationalFresh.station.observedAt)<=60*60000 ? <p className="text-sm text-slate-300">Estación {nationalFresh.station.city} · {Math.round(nationalFresh.station.distanceKm)} km · {localDateTime(nationalFresh.station.observedAt)}{nationalFresh.station.temperature!==null?` · ${nationalFresh.station.temperature} °C`:''}{nationalFresh.station.humidity!==null?` · Humedad ${nationalFresh.station.humidity}%`:''}{nationalFresh.station.windKmh!==null?` · Viento ${nationalFresh.station.windKmh} km/h`:''}{nationalFresh.station.rain!==null?` · Precipitación registrada ${nationalFresh.station.rain} mm`:''}. Observación de la estación, no de tu ubicación exacta.</p> : <p className="text-xs text-slate-400">Sin observación reciente de una estación oficial cercana.</p>}
            </section>
          )}
          {outlook && <section id="rain-outlook" className="rounded-2xl border border-indigo-500/30 bg-slate-900/80 p-4 text-sm space-y-1"><h2 className="font-semibold text-slate-100">Próximas 6 horas · Open-Meteo</h2><p>{outlook.peak?`Probabilidad máxima de lluvia: ${outlook.peak.precipitationProbability}% · ${outlook.peak.fullDateLabel} (hora final del intervalo)`:'Probabilidad de lluvia no disponible.'}</p>{outlook.strongest&&<p>Mayor acumulado estimado: {outlook.strongest.precipitationMm.toFixed(1)} mm · {outlook.strongest.fullDateLabel}</p>}<p className="text-slate-300">{outlook.storm?`Posibles tormentas: ${outlook.storm.fullDateLabel}. Porcentaje específico no disponible.`:outlook.stormDataAvailable?'El modelo no indica tormentas en este período; no descarta tormentas locales.':'Pronóstico de tormentas no disponible.'}{outlook.wind!==null?` Ráfagas hasta ${Math.round(outlook.wind)} km/h.`:''}</p></section>}
          {/* Active Weather Advisory Banners (simultaneous rain/storm, fire, UV, wind, heat) */}
          {activeAlerts.length > 0 && !error && (
            <div className="flex flex-col gap-2.5" id="active-weather-alerts">
              {activeAlerts.map((alert) => (
                <div
                  key={alert.id}
                  role="status"
                  className={`flex flex-col justify-between gap-2.5 rounded-2xl border px-4 py-3 text-xs sm:flex-row sm:items-center sm:text-sm ${
                    alert.severity === 'fire'
                      ? 'border-rose-500/40 bg-rose-950/35 text-rose-100'
                      : alert.severity === 'rain'
                        ? 'border-indigo-500/35 bg-indigo-950/35 text-indigo-100'
                        : alert.severity === 'heat' || alert.severity === 'uv'
                          ? 'border-amber-500/35 bg-amber-950/30 text-amber-100'
                          : 'border-sky-500/35 bg-sky-950/35 text-sky-100'
                  }`}
                >
                  <div className="flex min-w-0 items-start gap-3 sm:items-center">
                    <AlertTriangle
                      className={`mt-0.5 h-4 w-4 shrink-0 sm:mt-0 ${
                        alert.severity === 'fire'
                          ? 'text-rose-400'
                          : alert.severity === 'rain'
                            ? 'text-indigo-400'
                            : alert.severity === 'heat' ||
                                alert.severity === 'uv'
                              ? 'text-amber-400'
                              : 'text-sky-400'
                      }`}
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <span className="font-semibold">{alert.title}: </span>
                      <span className="text-slate-200/90">{alert.body}</span>
                    </div>
                  </div>

                  {(alert.severity === 'fire' ||
                    alert.severity === 'rain' ||
                    alert.severity === 'wind') && (
                    <button
                      type="button"
                      onClick={handleJumpToEmergency}
                      className="inline-flex shrink-0 items-center justify-center gap-1.5 self-start rounded-lg border border-current/25 bg-slate-950/40 px-2.5 py-1.5 text-xs font-semibold transition-colors hover:bg-slate-900/70 sm:self-center"
                    >
                      <PhoneCall className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Ver ayuda</span>
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Current Metrics Grid (Simple: 4 essential cards | Full: 6 cards in 3x2) */}
          <section
            aria-label="Condiciones actuales"
            className={`grid grid-cols-2 gap-3 sm:gap-4 ${
              uiMode === 'simple' ? 'lg:grid-cols-4' : 'md:grid-cols-3'
            }`}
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
                  : 'Consultando modelo...'
              }
              icon={Thermometer}
              accent="sky"
              loading={isLoading && !forecast}
            />

            {uiMode === 'full' && (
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
            )}

            {uiMode === 'full' && (
              <MetricCard
                id="metric-wind"
                label="Viento"
                value={forecast ? forecast.current.windSpeed.toFixed(1) : '--'}
                unit="km/h"
                sublabel={
                  forecast
                    ? describeWind(
                        forecast.current.windSpeed,
                        forecast.current.windGusts,
                      )
                    : 'Consultando viento...'
                }
                icon={Wind}
                accent="sky"
                loading={isLoading && !forecast}
              />
            )}

            <MetricCard
              id="metric-precipitation"
              label="Precipitación"
              value={
                forecast
                  ? forecast.current.precipitationRateMmH.toFixed(1)
                  : '--'
              }
              unit="mm/h"
              sublabel={
                forecast
                  ? 'Ahora · ' + describePrecipitation(
                      forecast.current.precipitationRateMmH,
                      forecast.current.weatherCode,
                    )
                  : 'Consultando lluvia...'
              }
              secondaryLabel={forecast ? forecast.current.past24hPrecipitation ? `Últimas 24 h: ${forecast.current.past24hPrecipitation.amount.toFixed(1)} mm est. (hasta ${forecast.current.past24hPrecipitation.through.slice(11,16)})` : 'Últimas 24 h: sin datos completos' : undefined}
              icon={CloudRain}
              accent="indigo"
              loading={isLoading && !forecast}
            />

            <MetricCard
              id="metric-solar-uv"
              label="Radiación / UV"
              value={forecast ? forecast.current.uvIndex.toFixed(1) : '--'}
              unit="UV"
              sublabel={
                forecast
                  ? describeSolarRadiation(forecast.current)
                  : 'Consultando radiación...'
              }
              icon={Sun}
              accent={
                forecast ? getUvAccent(forecast.current.uvIndex) : 'amber'
              }
              loading={isLoading && !forecast}
            />

            <MetricCard
              id="metric-fire-risk"
              label="Riesgo Incendio"
              value={forecast ? forecast.current.fireRisk.label : '--'}
              unit=""
              sublabel={
                forecast
                  ? describeFireRisk(forecast.current)
                  : 'Evaluando sequedad...'
              }
              icon={Flame}
              accent={
                forecast
                  ? getFireAccent(forecast.current.fireRisk.level)
                  : 'emerald'
              }
              loading={isLoading && !forecast}
            />
          </section>

          {uiMode === 'simple' ? (
            <>
              {/* In Simple mode, surface Emergency & Official Channels immediately for urgent phone access */}
              <EmergencyAssistPanel location={selectedCity} />

              <RadarMap
                location={selectedCity}
                timezone={forecast?.timezone ?? selectedCity.timezone}
                onFrameTime={setSatelliteTime}
              />

              <div className="flex justify-center">
                <button
                  type="button"
                  onClick={() => handleSetUiMode('full')}
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-900/80 px-4 py-2.5 text-xs font-medium text-slate-300 transition-colors hover:border-sky-500/40 hover:bg-slate-800 hover:text-sky-300"
                >
                  <LayoutGrid className="h-3.5 w-3.5 text-sky-400" />
                  <span>
                    Ver panel completo (Humedad, Viento y gráfico de 48 horas)
                  </span>
                </button>
              </div>
            </>
          ) : (
            <>
              {/* GOES-19 Satellite & 48h Trends Grid */}
              <div className="grid grid-cols-1 gap-5 sm:gap-6 xl:grid-cols-12">
                <div className="xl:col-span-7">
                  <RadarMap
                    location={selectedCity}
                    timezone={forecast?.timezone ?? selectedCity.timezone}
                onFrameTime={setSatelliteTime}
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

              {/* Official State Channels & Emergency Assistance Module */}
              <EmergencyAssistPanel location={selectedCity} />
            </>
          )}
        </main>

        {/* Footer: Social Responsibility Card + Open Data Attribution */}
        <footer className="mt-8 space-y-4">
          <div
            id="csr-applicandola-banner"
            className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-800/80 bg-slate-900/65 p-4 shadow-lg shadow-slate-950/40 sm:flex-row sm:items-center sm:p-5"
          >
            <div className="flex items-start gap-3">
              <div
                className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-500/12 text-sky-400 ring-1 ring-sky-500/20"
                aria-hidden="true"
              >
                <HeartHandshake className="h-4 w-4" />
              </div>
              <div className="space-y-1">
                <p className="text-xs font-semibold tracking-wide text-sky-400 uppercase">
                  Responsabilidad Social · Servicio Abierto a la Comunidad
                </p>
                <p className="text-xs leading-relaxed text-slate-300 sm:text-sm">
                  Herramienta meteorológica gratuita y sin anuncios, ofrecida
                  como gentileza de{' '}
                  <a
                    href={APPLICANDOLA_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-semibold text-slate-100 underline decoration-sky-500/50 underline-offset-2 transition-colors hover:text-sky-300"
                  >
                    ApplicandoLA
                  </a>{' '}
                  (Software, Automatización e IA · Paraguay) para facilitar el
                  acceso rápido al clima, radiación UV, satélite GOES-19 y
                  canales oficiales de emergencia.
                </p>
              </div>
            </div>

            <a
              id="applicandola-website-link"
              href={APPLICANDOLA_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl border border-slate-700/80 bg-slate-950/75 px-4 py-2 text-xs font-medium text-slate-200 transition-colors hover:border-sky-500/50 hover:bg-slate-800 hover:text-sky-300"
            >
              <span>Visitar ApplicandoLA</span>
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          </div>

          <div className="flex flex-col items-center justify-between gap-2 border-t border-slate-800/70 pt-4 text-xs text-slate-500 sm:flex-row">
            <p className="text-center sm:text-left">
              Clima, UV e índices (modelo) por{' '}
              <a
                href="https://open-meteo.com/"
                target="_blank"
                rel="noreferrer"
                className="text-slate-400 underline-offset-2 hover:text-sky-400 hover:underline"
              >
                Open-Meteo
              </a>{' '}
              · Satélite GOES-19 (Tormentas IR y Fuego RGB) por{' '}
              <a
                href="https://realearth.ssec.wisc.edu/"
                target="_blank"
                rel="noreferrer"
                className="text-slate-400 underline-offset-2 hover:text-sky-400 hover:underline"
              >
                NOAA / SSEC RealEarth
              </a>{' '}
              · Mapa base{' '}
              <a
                href="https://www.openstreetmap.org/copyright"
                target="_blank"
                rel="noreferrer"
                className="text-slate-400 underline-offset-2 hover:text-sky-400 hover:underline"
              >
                OpenStreetMap
              </a>
            </p>
            <p className="text-slate-500">
              © 2026{' '}
              <a
                href={APPLICANDOLA_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="text-slate-400 hover:text-sky-400"
              >
                ApplicandoLA
              </a>{' '}
              · 100% Open Source
            </p>
          </div>
        </footer>
      </div>
    </div>
  );
}

export default App;
