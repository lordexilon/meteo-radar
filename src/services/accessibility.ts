import type { CityLocation, WeatherForecastData } from './weatherApi';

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
): string {
  const { current } = forecast;
  const cityName = city.name.replace('/', ' y ');
  const temp = Math.round(current.temperature);
  const rainPart =
    current.precipitationRateMmH > 0
      ? `${rainDescription}, con una intensidad estimada de ${current.precipitationRateMmH.toFixed(1)} milímetros por hora.`
      : 'Sin lluvias registradas por el modelo en este momento.';
  const uvPart = `Radiación solar con índice UV ${current.uvIndex.toFixed(1)}, nivel ${describeUvSpoken(current.uvIndex)}.`;
  const firePart = `Riesgo meteorológico de incendio: ${current.fireRisk.label}.`;

  const isParaguay =
    city.countryCode?.toUpperCase() === 'PY' ||
    city.country.toLowerCase().includes('paraguay');
  const emergencyPart = isParaguay
    ? 'Recuerde que esta aplicación es solo de referencia. Ante una emergencia en Paraguay, llame al 132 para bomberos, 911 para policía o 141 para ambulancias.'
    : 'Recuerde que esta aplicación es solo de referencia. Ante cualquier emergencia, comuníquese con los servicios locales.';

  return `Resumen del clima en ${cityName}. Temperatura actual: ${temp} grados, humedad del ${current.humidity} por ciento y viento de ${Math.round(current.windSpeed)} kilómetros por hora. ${rainPart} ${uvPart} ${firePart} ${emergencyPart}`;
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
