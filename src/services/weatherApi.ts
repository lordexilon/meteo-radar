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

export async function fetchWeatherForecast(
  lat: number,
  lon: number,
  signal?: AbortSignal,
): Promise<WeatherForecastData> {
  const url =
    `https://api.open-meteo.com/v1/forecast` +
    `?latitude=${encodeURIComponent(lat.toFixed(4))}` +
    `&longitude=${encodeURIComponent(lon.toFixed(4))}` +
    `&current=temperature_2m,relative_humidity_2m,wind_speed_10m,precipitation` +
    `&hourly=temperature_2m,precipitation_probability` +
    `&timezone=auto&forecast_days=3`;

  const response = await fetch(url, { signal });
  if (!response.ok) {
    throw new Error(
      `No se pudo obtener el pronóstico meteorológico (HTTP ${response.status}).`,
    );
  }

  const data = (await response.json()) as OpenMeteoForecastResponse;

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

  return {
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
}

export async function searchCities(
  query: string,
  signal?: AbortSignal,
): Promise<CityLocation[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) {
    return [];
  }

  const url =
    `https://geocoding-api.open-meteo.com/v1/search` +
    `?name=${encodeURIComponent(trimmed)}&count=5&language=es`;

  const response = await fetch(url, { signal });
  if (!response.ok) {
    throw new Error(`Error buscando ciudades (HTTP ${response.status}).`);
  }

  const data = (await response.json()) as OpenMeteoGeocodingResponse;
  if (!data.results || data.results.length === 0) {
    return [];
  }

  return data.results.map((item) => ({
    id: item.id,
    name: item.name,
    admin1: item.admin1,
    country: item.country ?? 'Desconocido',
    countryCode: item.country_code,
    latitude: item.latitude,
    longitude: item.longitude,
    timezone: item.timezone,
  }));
}

export async function fetchRadarMaps(
  signal?: AbortSignal,
): Promise<RadarMapsData> {
  const response = await fetch(
    'https://api.rainviewer.com/public/weather-maps.json',
    { signal },
  );
  if (!response.ok) {
    throw new Error(
      `No se pudieron cargar los frames del radar (HTTP ${response.status}).`,
    );
  }

  const data = (await response.json()) as RainViewerApiResponse;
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

  return {
    host: data.host || 'https://tilecache.rainviewer.com',
    generated: data.generated,
    frames,
    lastPastIndex: Math.max(0, pastFrames.length - 1),
  };
}

export function buildRadarTileUrl(host: string, path: string): string {
  // Color scheme 2 (Universal Blue), smooth=1, snow=1
  return `${host}${path}/256/{z}/{x}/{y}/2/1_1.png`;
}
