import type { CityLocation, WeatherForecastData } from './weatherApi';
import { localDateTime, portalCoverage, portalRecent, type NationalWeather } from './paraguayWeather';
import { spokenRainOutlook } from './rainSummary';

export type TextScaleMode = 'normal' | 'large';
export type ThemeMode = 'dark' | 'light';

const TEXT_SCALE_KEY = 'meteo_radar_text_scale_v1';
const THEME_MODE_KEY = 'meteo_radar_theme_v1';

export function loadTextScale(): TextScaleMode {
  try {
    if (typeof window === 'undefined') return 'normal';
    const saved = window.localStorage.getItem(TEXT_SCALE_KEY);
    if (saved === 'large' || saved === 'normal') return saved;
  } catch {
    // Ignore storage errors
  }
  return 'normal';
}

export function saveTextScale(scale: TextScaleMode): void {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(TEXT_SCALE_KEY, scale);
    }
  } catch {
    // Ignore storage errors
  }
}

export function applyTextScale(scale: TextScaleMode): void {
  if (typeof document === 'undefined') return;
  if (scale === 'large') {
    document.documentElement.setAttribute('data-text-scale', 'large');
  } else {
    document.documentElement.removeAttribute('data-text-scale');
  }
}

export function loadThemeMode(): ThemeMode {
  try {
    if (typeof window === 'undefined') return 'dark';
    const saved = window.localStorage.getItem(THEME_MODE_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // Ignore storage errors
  }
  return 'dark';
}

export function saveThemeMode(theme: ThemeMode): void {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(THEME_MODE_KEY, theme);
    }
  } catch {
    // Ignore storage errors
  }
}

export function applyThemeMode(theme: ThemeMode): void {
  if (typeof document === 'undefined') return;
  if (theme === 'light') {
    document.documentElement.setAttribute('data-theme', 'light');
    document.documentElement.classList.remove('dark');
  } else {
    document.documentElement.removeAttribute('data-theme');
    document.documentElement.classList.add('dark');
  }

  const themeMeta = document.querySelector('meta[name="theme-color"]');
  if (themeMeta) {
    themeMeta.setAttribute(
      'content',
      theme === 'light' ? '#f1f5f9' : '#020617',
    );
  }
}

export function isSpeechSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof window.SpeechSynthesisUtterance !== 'undefined'
  );
}

export function stopSpeaking(): void {
  if (!isSpeechSupported()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // Ignore browser speech errors
  }
}

function describeUvSpoken(uv: number): string {
  if (uv >= 11) return 'extremo';
  if (uv >= 8) return 'muy alto';
  if (uv >= 6) return 'alto';
  if (uv >= 3) return 'moderado';
  return 'bajo';
}

export function buildSpokenWeatherSummary(
  city: CityLocation,
  forecast: WeatherForecastData,
  rainDescription: string,
  national?: NationalWeather | null,
  satelliteTime?: number | null,
): string {
  const { current } = forecast;
  const cityName = city.name.replace('/', ' y ');
  const temp = Math.round(current.temperature);
  const rainPart =
    current.precipitationRateMmH > 0
      ? `${rainDescription}, con una intensidad estimada de ${current.precipitationRateMmH.toFixed(1)} milímetros por hora.`
      : 'El modelo no estima precipitación en este momento.';
  const historyPart = current.past24hPrecipitation ? `En las últimas veinticuatro horas completas, hasta las ${current.past24hPrecipitation.through.slice(11,16)}, el modelo estima ${current.past24hPrecipitation.amount.toFixed(1)} milímetros acumulados.` : 'No hay datos completos de lluvia acumulada de las últimas veinticuatro horas.';
  const uvPart = `Radiación solar con índice UV ${current.uvIndex.toFixed(1)}, nivel ${describeUvSpoken(current.uvIndex)}.`;
  const firePart = `Riesgo meteorológico de incendio: ${current.fireRisk.label}.`;

  const isParaguay =
    city.countryCode?.toUpperCase() === 'PY' ||
    city.country.toLowerCase().includes('paraguay');
  const emergencyPart = isParaguay
    ? 'Recuerde que esta aplicación es solo de referencia. Ante una emergencia en Paraguay, llame al 132 para bomberos, 911 para policía o 141 para ambulancias.'
    : 'Recuerde que esta aplicación es solo de referencia. Ante cualquier emergencia, comuníquese con los servicios locales.';

  const recent = national && Date.now()-Date.parse(national.checkedAt)<=10*60000 ? national : null;
  const validAlerts=recent?.alerts.filter(a=>Date.parse(a.expires)>Date.now()) ?? [];
  const portal=recent?.portal;
  const portalPart = portal ? `Último aviso del portal oficial de Meteorología Paraguay, emitido el ${localDateTime(portal.issuedAt)}. ${portal.headline}. Departamentos afectados: ${portal.departments}. ${portalCoverage(portal,city)==='listed'?'Su departamento figura en el aviso; consulte la zona específica.':portalCoverage(portal,city)==='not-listed'?'Su departamento no figura en este aviso; esto no excluye riesgo local.':'No se pudo confirmar la zona de su ubicación.'} ${portalRecent(portal)?'':'Se trata de una publicación anterior; confirme vigencia. '}Consulte el portal oficial para actualizaciones.` : '';
  const officialPart = isParaguay ? portalPart || (validAlerts.length
    ? validAlerts.map(a=>`Aviso de la Dirección de Meteorología publicado en el canal CAP el ${localDateTime(a.sent)}: ${a.headline}. ${a.description} Vigente hasta ${localDateTime(a.expires)}.`).join(' ') + ' El canal puede tener demoras. Consulte los avisos oficiales para confirmar actualizaciones.'
    : 'No se pudo confirmar un aviso oficial vigente para su ubicación. Consulte Meteorología Paraguay; esto no significa ausencia de riesgo.') : '';
  const station=recent?.station;
  const obsPart=station && Date.now()-Date.parse(station.observedAt)<=60*60000
    ? `Estación oficial cercana en ${station.city}, a ${Math.round(station.distanceKm)} kilómetros. Observación de las ${localDateTime(station.observedAt)}.${station.rain!==null?` Precipitación registrada: ${station.rain} milímetros en la estación.`:''}` : isParaguay?'Sin una observación reciente de estación oficial cercana.':'';
  const mapPart=satelliteTime
    ? `Imagen satelital del mapa: ${localDateTime(new Date(satelliteTime*1000).toISOString(),forecast.timezone)}. ${Date.now()-satelliteTime*1000>30*60000?'La imagen tiene más de treinta minutos. ':''}Muestra nubes observadas, no un pronóstico de lluvia.`
    : 'La hora de la imagen satelital no está disponible.';
  return `Resumen del clima en ${cityName}. ${officialPart} Temperatura estimada por el modelo: ${temp} grados, humedad del ${current.humidity} por ciento y viento de ${Math.round(current.windSpeed)} kilómetros por hora. ${rainPart} ${historyPart} ${spokenRainOutlook(forecast)} ${obsPart} ${mapPart} ${uvPart} ${firePart} ${emergencyPart}`;
}

export function speakWeatherSummary(
  text: string,
  onEnd: () => void,
): boolean {
  if (!isSpeechSupported()) return false;

  try {
    window.speechSynthesis.cancel();
    const utterance = new window.SpeechSynthesisUtterance(text);
    utterance.lang = 'es-ES';
    utterance.rate = 0.94; // Calm, clear pace for older adults
    utterance.pitch = 1;

    const voices = window.speechSynthesis.getVoices();
    const preferredVoice =
      voices.find((v) => /^es-(PY|AR|UY|419)/i.test(v.lang)) ??
      voices.find((v) => v.lang.toLowerCase().startsWith('es'));
    if (preferredVoice) {
      utterance.voice = preferredVoice;
      utterance.lang = preferredVoice.lang;
    }

    utterance.onend = onEnd;
    utterance.onerror = onEnd;
    window.speechSynthesis.speak(utterance);
    return true;
  } catch {
    onEnd();
    return false;
  }
}
