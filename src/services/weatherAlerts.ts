import type { CityLocation, WeatherForecastData } from './weatherApi';

export interface WeatherAlert {
  id: string;
  severity: 'rain' | 'wind' | 'heat' | 'fire' | 'uv';
  title: string;
  body: string;
}

const ALERTS_ENABLED_KEY = 'meteo_radar_alerts_enabled_v1';
const COOLDOWN_PREFIX = 'meteo_radar_alert_sent_v1:';
const ALERT_COOLDOWN_MS = 60 * 60 * 1000; // 60 minutes per city + alert type

export function isNotificationSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function getNotificationPermission(): NotificationPermission | 'unsupported' {
  if (!isNotificationSupported()) return 'unsupported';
  return window.Notification.permission;
}

export function loadAlertsEnabled(): boolean {
  try {
    return (
      typeof window !== 'undefined' &&
      window.localStorage.getItem(ALERTS_ENABLED_KEY) === 'true' &&
      getNotificationPermission() === 'granted'
    );
  } catch {
    return false;
  }
}

export function saveAlertsEnabled(enabled: boolean): void {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(ALERTS_ENABLED_KEY, enabled ? 'true' : 'false');
    }
  } catch {
    // Ignore storage errors
  }
}

export function evaluateWeatherAlerts(
  city: CityLocation,
  forecast: WeatherForecastData,
): WeatherAlert | null {
  const { current, hourly48h } = forecast;
  const shortName = city.name.split('/')[0].trim();

  if (current.weatherCode >= 95) {
    const rateText =
      current.precipitationRateMmH > 0
        ? ` (~${current.precipitationRateMmH.toFixed(1)} mm/h)`
        : '';
    return {
      id: `${city.id}:storm-now`,
      severity: 'rain',
      title: `Tormenta eléctrica en ${shortName}`,
      body: `Modelo Open-Meteo reporta tormenta activa${rateText} y ${current.temperature.toFixed(1)} °C. Revisa el satélite GOES-19.`,
    };
  }

  if (current.precipitationRateMmH >= 1.0 || current.precipitation >= 0.25) {
    return {
      id: `${city.id}:rain-now`,
      severity: 'rain',
      title: `Lluvia activa en ${shortName}`,
      body: `Intensidad estimada de ${current.precipitationRateMmH.toFixed(1)} mm/h (${current.precipitation.toFixed(2)} mm/${current.precipitationIntervalMinutes} min) y ${current.temperature.toFixed(1)} °C.`,
    };
  }

  if (
    current.fireRisk.level === 'extremo' ||
    current.fireRisk.level === 'muy_alto'
  ) {
    return {
      id: `${city.id}:fire-risk`,
      severity: 'fire',
      title: `Riesgo de incendio ${current.fireRisk.label.toLowerCase()} en ${shortName}`,
      body: `Condiciones muy secas (${current.temperature.toFixed(1)} °C, ${current.humidity}% HR, ráfagas ${current.windGusts.toFixed(0)} km/h, VPD ${current.vapourPressureDeficit.toFixed(1)} kPa). Evita quemas y consulta INFONA.`,
    };
  }

  const next3h = hourly48h.slice(0, 3);
  const peakRainHour = next3h.reduce<(typeof next3h)[number] | null>(
    (best, point) =>
      !best || point.precipitationProbability > best.precipitationProbability
        ? point
        : best,
    null,
  );

  if (peakRainHour && peakRainHour.precipitationProbability >= 70) {
    return {
      id: `${city.id}:rain-soon`,
      severity: 'rain',
      title: `Probabilidad alta de lluvia en ${shortName}`,
      body: `${peakRainHour.precipitationProbability}% de probabilidad hacia las ${peakRainHour.label}. Revisa el satélite GOES-19 en vivo.`,
    };
  }

  if (current.windGusts >= 45 || current.windSpeed >= 40) {
    return {
      id: `${city.id}:wind-strong`,
      severity: 'wind',
      title: `Viento fuerte en ${shortName}`,
      body: `Viento de ${current.windSpeed.toFixed(1)} km/h con ráfagas de hasta ${current.windGusts.toFixed(0)} km/h.`,
    };
  }

  if (current.uvIndex >= 8) {
    return {
      id: `${city.id}:uv-high`,
      severity: 'uv',
      title: `Radiación UV ${current.uvIndex >= 11 ? 'extrema' : 'muy alta'} en ${shortName}`,
      body: `Índice UV actual de ${current.uvIndex.toFixed(1)} (${current.shortwaveRadiation} W/m²). Usa protección solar y evita exposición prolongada.`,
    };
  }

  if (current.temperature >= 36) {
    return {
      id: `${city.id}:heat-extreme`,
      severity: 'heat',
      title: `Calor intenso en ${shortName}`,
      body: `Temperatura actual de ${current.temperature.toFixed(1)} °C con ${current.humidity}% de humedad.`,
    };
  }

  return null;
}

function isInCooldown(alertId: string): boolean {
  try {
    const raw = window.localStorage.getItem(`${COOLDOWN_PREFIX}${alertId}`);
    if (!raw) return false;
    const sentAt = Number(raw);
    return Number.isFinite(sentAt) && Date.now() - sentAt < ALERT_COOLDOWN_MS;
  } catch {
    return false;
  }
}

function markSent(alertId: string): void {
  try {
    window.localStorage.setItem(
      `${COOLDOWN_PREFIX}${alertId}`,
      String(Date.now()),
    );
  } catch {
    // Ignore storage errors
  }
}

export async function sendBrowserNotification(
  title: string,
  body: string,
  tag: string,
): Promise<boolean> {
  if (getNotificationPermission() !== 'granted') {
    return false;
  }

  const options: NotificationOptions = {
    body,
    tag,
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
  };

  try {
    if ('serviceWorker' in navigator) {
      const registration = await navigator.serviceWorker.getRegistration();
      if (registration && 'showNotification' in registration) {
        await registration.showNotification(title, options);
        return true;
      }
    }
    new window.Notification(title, options);
    return true;
  } catch {
    return false;
  }
}

export async function notifyWeatherAlertIfNeeded(
  alert: WeatherAlert,
): Promise<boolean> {
  if (isInCooldown(alert.id)) {
    return false;
  }

  const sent = await sendBrowserNotification(alert.title, alert.body, alert.id);
  if (sent) {
    markSent(alert.id);
  }
  return sent;
}
