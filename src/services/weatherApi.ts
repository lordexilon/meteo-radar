import { getCached, setCached } from './cache';

export interface CityLocation {
  id: number;
  name: string;
  admin1?: string;
  country: string;
  countryCode?: string;
  latitude: number;
  longitude: number;
  timezone?: string;
}

export const DEFAULT_LOCATION: CityLocation = {
  id: 3438360,
  name: 'Fernando de la Mora / Asunción',
  admin1: 'Central',
  country: 'Paraguay',
  countryCode: 'PY',
  latitude: -25.32,
  longitude: -57.55,
  timezone: 'America/Asuncion',
};

export interface CurrentWeather {
  time: string;
  temperature: number;
  humidity: number;
  windSpeed: number;
  precipitation: number;
}

export interface HourlyPoint {
  time: string;
  label: string;
  dayLabel: string;
  fullDateLabel: string;
  temperature: number;
  precipitationProbability: number;
}

export interface WeatherForecastData {
  latitude: number;
  longitude: number;
  timezone: string;
  timezoneAbbreviation: string;
  current: CurrentWeather;
  hourly48h: HourlyPoint[];
}

export interface RadarFrame {
  time: number;
  path: string;
  type: 'past' | 'nowcast';
}

export interface RadarMapsData {
  host: string;
  generated: number;
  frames: RadarFrame[];
  lastPastIndex: number;
}

interface OpenMeteoForecastResponse {
  latitude: number;
  longitude: number;
  timezone: string;
  timezone_abbreviation: string;
  current: {
    time: string;
    temperature_2m: number;
    relative_humidity_2m: number;
    wind_speed_10m: number;
    precipitation: number;
  };
  hourly: {
    time: string[];
    temperature_2m: number[];
    precipitation_probability: number[];
  };
}

interface OpenMeteoGeocodingResponse {
  results?: Array<{
    id: number;
    name: string;
    latitude: number;
    longitude: number;
    country?: string;
    country_code?: string;
    admin1?: string;
    timezone?: string;
  }>;
}

interface RainViewerApiResponse {
  version: string;
  generated: number;
  host: string;
  radar?: {
    past?: Array<{ time: number; path: string }>;
    nowcast?: Array<{ time: number; path: string }>;
  };
}

const FORECAST_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes
const RADAR_CACHE_TTL_MS = 3 * 60 * 1000; // 3 minutes
const GEOCODE_CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes

const SHORT_WEEKDAYS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const SHORT_MONTHS = [
  'ene',
  'feb',
  'mar',
  'abr',
  'may',
  'jun',
  'jul',
  'ago',
  'sep',
  'oct',
  'nov',
  'dic',
];

function parseIsoLocalParts(isoString: string): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
} {
  const [datePart = '1970-01-01', timePart = '00:00'] = isoString.split('T');
  const [year, month, day] = datePart.split('-').map(Number);
  const [hour, minute] = timePart.split(':').map(Number);
  return {
    year: year || 1970,
    month: month || 1,
    day: day || 1,
    hour: hour || 0,
    minute: minute || 0,
  };
}

function formatHourlyLabels(isoString: string): {
  label: string;
  dayLabel: string;
  fullDateLabel: string;
} {
  const { year, month, day, hour, minute } = parseIsoLocalParts(isoString);
  const utcDate = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  const weekday = SHORT_WEEKDAYS[utcDate.getUTCDay()] ?? '';
  const monthName = SHORT_MONTHS[month - 1] ?? '';
  const hh = String(hour).padStart(2, '0');
  const mm = String(minute).padStart(2, '0');

  return {
    label: `${hh}:00`,
    dayLabel: `${weekday} ${day}`,
    fullDateLabel: `${weekday} ${day} ${monthName}, ${hh}:${mm}`,
  };
}

/**
 * Fetches JSON preferring the Edge-cached same-origin `/api/*` endpoint in production,
 * transparently falling back to the direct public API if `/api/*` is unavailable.
 */
async function fetchJsonWithEdgeFallback<T>(
  edgeUrl: string,
  directUrl: string,
  errorLabel: string,
  signal?: AbortSignal,
): Promise<T> {
  if (import.meta.env.PROD) {
    try {
      const edgeResponse = await fetch(edgeUrl, { signal });
      const contentType = edgeResponse.headers.get('content-type') ?? '';
      if (edgeResponse.ok && contentType.includes('application/json')) {
        return (await edgeResponse.json()) as T;
      }
    } catch (err) {
      if ((err as Error).name === 'AbortError') throw err;
      // Fall through to direct public API
    }
  }

  const directResponse = await fetch(directUrl, { signal });
  if (!directResponse.ok) {
    throw new Error(`${errorLabel} (HTTP ${directResponse.status}).`);
  }
  return (await directResponse.json()) as T;
}

export async function fetchWeatherForecast(
  lat: number,
  lon: number,
  signal?: AbortSignal,
  options?: { bypassCache?: boolean },
): Promise<WeatherForecastData> {
  const roundedLat = lat.toFixed(2);
  const roundedLon = lon.toFixed(2);
  const cacheKey = `forecast:${roundedLat},${roundedLon}`;

  if (!options?.bypassCache) {
    const cached = getCached<WeatherForecastData>(cacheKey);
    if (cached) {
      return cached.value;
    }
  }

  const refreshParam = options?.bypassCache ? '&refresh=1' : '';
  const edgeUrl = `/api/weather?lat=${encodeURIComponent(roundedLat)}&lon=${encodeURIComponent(roundedLon)}${refreshParam}`;
  const directUrl =
    `https://api.open-meteo.com/v1/forecast` +
    `?latitude=${encodeURIComponent(roundedLat)}` +
    `&longitude=${encodeURIComponent(roundedLon)}` +
    `&current=temperature_2m,relative_humidity_2m,wind_speed_10m,precipitation` +
    `&hourly=temperature_2m,precipitation_probability` +
    `&timezone=auto&forecast_days=3`;

  const data = await fetchJsonWithEdgeFallback<OpenMeteoForecastResponse>(
    edgeUrl,
    directUrl,
    'No se pudo obtener el pronóstico meteorológico',
    signal,
  );

  if (!data.current || !data.hourly || !Array.isArray(data.hourly.time)) {
    throw new Error('La respuesta de Open-Meteo no contiene datos válidos.');
  }

  // Align the 48-hour window starting at the current local hour from Open-Meteo
  const currentHourPrefix = data.current.time.slice(0, 13); // "YYYY-MM-DDTHH"
  let startIndex = data.hourly.time.findIndex((t) =>
    t.startsWith(currentHourPrefix),
  );
  if (startIndex === -1) {
    startIndex = data.hourly.time.findIndex((t) => t >= data.current.time);
  }
  if (startIndex === -1) {
    startIndex = 0;
  }

  const endIndex = Math.min(startIndex + 48, data.hourly.time.length);
  const hourly48h: HourlyPoint[] = [];

  for (let i = startIndex; i < endIndex; i++) {
    const isoTime = data.hourly.time[i];
    const temp = data.hourly.temperature_2m[i];
    const rainProb = data.hourly.precipitation_probability[i];
    const { label, dayLabel, fullDateLabel } = formatHourlyLabels(isoTime);

    hourly48h.push({
      time: isoTime,
      label,
      dayLabel,
      fullDateLabel,
      temperature: Number.isFinite(temp) ? Number(temp.toFixed(1)) : 0,
      precipitationProbability: Number.isFinite(rainProb)
        ? Math.max(0, Math.min(100, Math.round(rainProb)))
        : 0,
    });
  }

  const result: WeatherForecastData = {
    latitude: data.latitude,
    longitude: data.longitude,
    timezone: data.timezone,
    timezoneAbbreviation: data.timezone_abbreviation,
    current: {
      time: data.current.time,
      temperature: Number(data.current.temperature_2m.toFixed(1)),
      humidity: Math.round(data.current.relative_humidity_2m),
      windSpeed: Number(data.current.wind_speed_10m.toFixed(1)),
      precipitation: Number(data.current.precipitation.toFixed(2)),
    },
    hourly48h,
  };

  setCached(cacheKey, result, FORECAST_CACHE_TTL_MS);
  return result;
}

export async function searchCities(
  query: string,
  signal?: AbortSignal,
): Promise<CityLocation[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) {
    return [];
  }

  const normalized = trimmed.toLowerCase();
  const cacheKey = `geocode:${normalized}`;
  const cached = getCached<CityLocation[]>(cacheKey);
  if (cached) {
    return cached.value;
  }

  const edgeUrl = `/api/geocode?name=${encodeURIComponent(normalized)}`;
  const directUrl =
    `https://geocoding-api.open-meteo.com/v1/search` +
    `?name=${encodeURIComponent(trimmed)}&count=5&language=es`;

  const data = await fetchJsonWithEdgeFallback<OpenMeteoGeocodingResponse>(
    edgeUrl,
    directUrl,
    'Error buscando ciudades',
    signal,
  );

  if (!data.results || data.results.length === 0) {
    setCached(cacheKey, [], GEOCODE_CACHE_TTL_MS);
    return [];
  }

  const cities: CityLocation[] = data.results.map((item) => ({
    id: item.id,
    name: item.name,
    admin1: item.admin1,
    country: item.country ?? 'Desconocido',
    countryCode: item.country_code,
    latitude: item.latitude,
    longitude: item.longitude,
    timezone: item.timezone,
  }));

  setCached(cacheKey, cities, GEOCODE_CACHE_TTL_MS);
  return cities;
}

export async function fetchRadarMaps(
  signal?: AbortSignal,
  options?: { bypassCache?: boolean },
): Promise<RadarMapsData> {
  const cacheKey = 'radar:maps';

  if (!options?.bypassCache) {
    const cached = getCached<RadarMapsData>(cacheKey);
    if (cached) {
      return cached.value;
    }
  }

  const edgeUrl = options?.bypassCache ? '/api/radar?refresh=1' : '/api/radar';
  const directUrl = 'https://api.rainviewer.com/public/weather-maps.json';

  const data = await fetchJsonWithEdgeFallback<RainViewerApiResponse>(
    edgeUrl,
    directUrl,
    'No se pudieron cargar los frames del radar',
    signal,
  );

  const pastFrames: RadarFrame[] = (data.radar?.past ?? []).map((frame) => ({
    time: frame.time,
    path: frame.path,
    type: 'past',
  }));
  const nowcastFrames: RadarFrame[] = (data.radar?.nowcast ?? []).map(
    (frame) => ({
      time: frame.time,
      path: frame.path,
      type: 'nowcast',
    }),
  );

  const frames = [...pastFrames, ...nowcastFrames];
  if (frames.length === 0) {
    throw new Error('RainViewer no devolvió frames de radar disponibles.');
  }

  const result: RadarMapsData = {
    host: data.host || 'https://tilecache.rainviewer.com',
    generated: data.generated,
    frames,
    lastPastIndex: Math.max(0, pastFrames.length - 1),
  };

  setCached(cacheKey, result, RADAR_CACHE_TTL_MS);
  return result;
}

export function buildRadarTileUrl(host: string, path: string): string {
  // 512px high-DPI radar tiles rendered onto 256px grid, Color scheme 2 (Universal Blue), smooth=1, snow=1
  return `${host}${path}/512/{z}/{x}/{y}/2/1_1.png`;
}
