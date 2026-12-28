import { getCached, setCached } from './cache';
import { accumulatedPast24Hours } from './precipitationHistory';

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

export type FireRiskLevel =
  | 'bajo'
  | 'moderado'
  | 'alto'
  | 'muy_alto'
  | 'extremo';

export interface FireRiskEstimate {
  /** Normalized 0-100 meteorological fire weather score (Chandler Burning Index + wind/VPD/rain damping). */
  score: number;
  level: FireRiskLevel;
  label: string;
  /** True when classic 30-30-30 dry/hot/windy rule is active (T>=30°C, RH<=30%, gusts>=30 km/h). */
  rule303030Active: boolean;
}

export interface CurrentWeather {
  time: string;
  temperature: number;
  humidity: number;
  windSpeed: number;
  windGusts: number;
  /** Raw precipitation in mm during Open-Meteo's current interval (typically 15 minutes). */
  precipitation: number;
  /** Duration in minutes of Open-Meteo's current interval (defaults to 15). */
  precipitationIntervalMinutes: number;
  /** Normalized precipitation intensity in mm/h derived from interval precipitation. */
  precipitationRateMmH: number;
  /** WMO weather interpretation code (0-99). */
  weatherCode: number;
  /** Model-estimated precipitation over the last 24 completed hourly intervals. */
  past24hPrecipitation: {amount:number;through:string} | null;
  /** Current UV index (WHO scale). */
  uvIndex: number;
  /** Today's peak UV index. */
  uvIndexMax: number | null;
  /** Current global horizontal shortwave solar radiation in W/m². */
  shortwaveRadiation: number;
  /** Estimated sunshine hours for today. */
  sunshineHours: number | null;
  /** Vapour Pressure Deficit in kPa (atmospheric dryness driver for fire weather). */
  vapourPressureDeficit: number;
  /** Surface soil moisture (0-1 cm) in m³/m³, if available. */
  soilMoistureSurface: number | null;
  /** Meteorological fire risk index derived from Open-Meteo variables. */
  fireRisk: FireRiskEstimate;
}

export interface HourlyPoint {
  time: string;
  label: string;
  dayLabel: string;
  fullDateLabel: string;
  temperature: number;
  precipitationProbability: number | null;
  weatherCode: number | null;
  windGusts: number | null;
  /** Model-estimated precipitation amount for this hour in mm/h. */
  precipitationMm: number;
}

export interface WeatherForecastData {
  latitude: number;
  longitude: number;
  timezone: string;
  timezoneAbbreviation: string;
  current: CurrentWeather;
  hourly48h: HourlyPoint[];
}

export type SatelliteProduct =
  | 'G19-ABI-FD-BAND13-GRAD'
  | 'G19-ABI-FD-fire-temperature-awips'
  | 'globalir';

export interface SatelliteFrame {
  time: number;
  datePart: string;
  timePart: string;
}

export interface SatelliteMapsData {
  product: SatelliteProduct;
  host: string;
  generated: number;
  frames: SatelliteFrame[];
}

interface OpenMeteoForecastResponse {
  latitude: number;
  longitude: number;
  timezone: string;
  timezone_abbreviation: string;
  current: {
    time: string;
    interval?: number;
    temperature_2m: number;
    relative_humidity_2m: number;
    wind_speed_10m: number;
    wind_gusts_10m?: number;
    precipitation: number;
    weather_code?: number;
    uv_index?: number;
    shortwave_radiation?: number;
    vapour_pressure_deficit?: number;
    soil_moisture_0_to_1cm?: number;
  };
  hourly: {
    time: string[];
    temperature_2m: number[];
    precipitation_probability?: (number | null)[];
    weather_code?: (number | null)[];
    wind_gusts_10m?: (number | null)[];
    precipitation?: (number | null)[];
  };
  daily?: {
    time?: string[];
    precipitation_sum?: number[];
    uv_index_max?: number[];
    sunshine_duration?: number[];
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

type SatelliteApiResponse = SatelliteMapsData | Record<string, string[]>;

const FORECAST_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes
const SATELLITE_CACHE_TTL_MS = 3 * 60 * 1000; // 3 minutes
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
 * Computes a meteorological fire-weather danger estimate (0-100) from Open-Meteo model variables
 * using the Chandler Burning Index (CBI) adjusted for wind gusts, vapour pressure deficit (VPD),
 * and active/recent precipitation damping.
 */
export function computeFireRiskEstimate(params: {
  temperature: number;
  humidity: number;
  windGusts: number;
  vapourPressureDeficit: number;
  precipitationRateMmH: number;
  past24hPrecipitationSum: number | null;
}): FireRiskEstimate {
  const {
    temperature,
    humidity,
    windGusts,
    vapourPressureDeficit,
    precipitationRateMmH,
    past24hPrecipitationSum,
  } = params;

  const rh = Math.max(5, Math.min(100, humidity));
  const cbiRaw =
    (((110 - 1.373 * rh) - 0.54 * (10.2 - temperature)) *
      (124 * Math.pow(10, -0.0142 * rh))) /
    60;

  let score = Math.max(0, cbiRaw);

  const isDryConditions = rh < 50 && precipitationRateMmH < 0.2;
  if (isDryConditions) {
    // Wind-driven spread boost when vegetation air is dry
    if (windGusts >= 25) {
      score += Math.min(18, (windGusts - 25) * 0.45);
    }
    // Atmospheric dryness boost (VPD > 2.2 kPa strongly dries fine fuels)
    if (vapourPressureDeficit >= 2.2) {
      score += Math.min(12, (vapourPressureDeficit - 2.2) * 5);
    }
  }

  // Wet fuels sharply reduce immediate ignition potential
  if (precipitationRateMmH >= 0.5) {
    score *= 0.2;
  } else if (past24hPrecipitationSum !== null && past24hPrecipitationSum >= 8) {
    score *= 0.45;
  } else if (past24hPrecipitationSum !== null && past24hPrecipitationSum >= 3) {
    score *= 0.7;
  }

  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  const rule303030Active =
    temperature >= 30 &&
    rh <= 30 &&
    windGusts >= 30 &&
    precipitationRateMmH < 0.2;

  let level: FireRiskLevel;
  let label: string;
  if (clamped >= 95) {
    level = 'extremo';
    label = 'Extremo';
  } else if (clamped >= 85) {
    level = 'muy_alto';
    label = 'Muy alto';
  } else if (clamped >= 70) {
    level = 'alto';
    label = 'Alto';
  } else if (clamped >= 45) {
    level = 'moderado';
    label = 'Moderado';
  } else {
    level = 'bajo';
    label = 'Bajo';
  }

  return {
    score: clamped,
    level,
    label,
    rule303030Active,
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
  const cacheKey = `forecast:v6:${roundedLat},${roundedLon}`;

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
    `&current=temperature_2m,relative_humidity_2m,wind_speed_10m,wind_gusts_10m,precipitation,weather_code,uv_index,shortwave_radiation,vapour_pressure_deficit,soil_moisture_0_to_1cm` +
    `&hourly=temperature_2m,precipitation_probability,precipitation,weather_code,wind_gusts_10m` +
    `&daily=precipitation_sum,uv_index_max,sunshine_duration` +
    `&timezone=auto&past_days=2&forecast_days=3`;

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
    const rainProb = data.hourly.precipitation_probability?.[i];
    const rainMm = data.hourly.precipitation?.[i];
    const { label, dayLabel, fullDateLabel } = formatHourlyLabels(isoTime);

    hourly48h.push({
      time: isoTime,
      label,
      dayLabel,
      fullDateLabel,
      temperature: Number.isFinite(temp) ? Number(temp.toFixed(1)) : 0,
      precipitationProbability: typeof rainProb === "number" && Number.isFinite(rainProb)
        ? Math.max(0, Math.min(100, Math.round(rainProb)))
        : null,
      weatherCode: data.hourly.weather_code?.[i] ?? null,
      windGusts: data.hourly.wind_gusts_10m?.[i] ?? null,
      precipitationMm: Number.isFinite(rainMm)
        ? Math.max(0, Number(Number(rainMm).toFixed(1)))
        : 0,
    });
  }

  const todayIso = data.current.time.slice(0, 10);
  const dailyIndex = Math.max(
    0,
    data.daily?.time?.findIndex((d) => d === todayIso) ?? 0,
  );

  const rawIntervalSeconds = Number(data.current.interval);
  const intervalSeconds =
    Number.isFinite(rawIntervalSeconds) && rawIntervalSeconds > 0
      ? rawIntervalSeconds
      : 900; // Open-Meteo current observations default to 15-minute intervals
  const precipitationIntervalMinutes = Math.max(
    1,
    Math.round(intervalSeconds / 60),
  );
  const rawPrecip = Number.isFinite(data.current.precipitation)
    ? Math.max(0, data.current.precipitation)
    : 0;
  const precipitationRateMmH = Number(
    (rawPrecip * (3600 / intervalSeconds)).toFixed(1),
  );

  const past24hPrecipitation = accumulatedPast24Hours(data.hourly.time, data.hourly.precipitation, data.current.time);

  const rawUvMax = data.daily?.uv_index_max?.[dailyIndex];
  const uvIndexMax = Number.isFinite(rawUvMax)
    ? Number(Number(rawUvMax).toFixed(1))
    : null;

  const rawSunshineSec = data.daily?.sunshine_duration?.[dailyIndex];
  const sunshineHours = Number.isFinite(rawSunshineSec)
    ? Number((Number(rawSunshineSec) / 3600).toFixed(1))
    : null;

  const rawWeatherCode = Number(data.current.weather_code);
  const weatherCode = Number.isFinite(rawWeatherCode) ? rawWeatherCode : 0;

  const temperature = Number(data.current.temperature_2m.toFixed(1));
  const humidity = Math.round(data.current.relative_humidity_2m);
  const windSpeed = Number(data.current.wind_speed_10m.toFixed(1));
  const windGusts = Number.isFinite(data.current.wind_gusts_10m)
    ? Number(Number(data.current.wind_gusts_10m).toFixed(1))
    : windSpeed;
  const uvIndex = Number.isFinite(data.current.uv_index)
    ? Math.max(0, Number(Number(data.current.uv_index).toFixed(1)))
    : 0;
  const shortwaveRadiation = Number.isFinite(data.current.shortwave_radiation)
    ? Math.max(0, Math.round(Number(data.current.shortwave_radiation)))
    : 0;
  const vapourPressureDeficit = Number.isFinite(
    data.current.vapour_pressure_deficit,
  )
    ? Math.max(0, Number(Number(data.current.vapour_pressure_deficit).toFixed(2)))
    : 0;
  const soilMoistureSurface = Number.isFinite(
    data.current.soil_moisture_0_to_1cm,
  )
    ? Number(Number(data.current.soil_moisture_0_to_1cm).toFixed(3))
    : null;

  const fireRisk = computeFireRiskEstimate({
    temperature,
    humidity,
    windGusts,
    vapourPressureDeficit,
    precipitationRateMmH,
    past24hPrecipitationSum: past24hPrecipitation?.amount ?? null,
  });

  const result: WeatherForecastData = {
    latitude: data.latitude,
    longitude: data.longitude,
    timezone: data.timezone,
    timezoneAbbreviation: data.timezone_abbreviation,
    current: {
      time: data.current.time,
      temperature,
      humidity,
      windSpeed,
      windGusts,
      precipitation: Number(rawPrecip.toFixed(2)),
      precipitationIntervalMinutes,
      precipitationRateMmH,
      weatherCode,
      past24hPrecipitation,
      uvIndex,
      uvIndexMax,
      shortwaveRadiation,
      sunshineHours,
      vapourPressureDeficit,
      soilMoistureSurface,
      fireRisk,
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

const REALEARTH_HOST = 'https://realearth.ssec.wisc.edu';
const SATELLITE_MAX_FRAMES = 13;

function parseRealEarthTimestamp(raw: string): SatelliteFrame | null {
  const match = /^(\d{4})(\d{2})(\d{2})\.(\d{2})(\d{2})(\d{2})$/.exec(raw);
  if (!match) return null;

  const [, y, m, d, hh, mm, ss] = match;
  const unixMs = Date.UTC(
    Number(y),
    Number(m) - 1,
    Number(d),
    Number(hh),
    Number(mm),
    Number(ss),
  );
  if (!Number.isFinite(unixMs)) return null;

  return {
    time: Math.floor(unixMs / 1000),
    datePart: `${y}${m}${d}`,
    timePart: `${hh}${mm}${ss}`,
  };
}

/**
 * Checks whether coordinates fall inside NOAA GOES-19 (GOES-East) Full Disk coverage across the Americas.
 */
export function isWithinGoesEastCoverage(lat: number, lon: number): boolean {
  return lon >= -145 && lon <= -10 && lat >= -70 && lat <= 70;
}

/**
 * Selects GOES-19 ABI Full Disk Band 13 enhanced IR across the Americas (10-minute cadence),
 * falling back to SSEC Global IR mosaic for locations outside GOES-East disk coverage.
 */
export function getRecommendedSatelliteProduct(
  lat: number,
  lon: number,
  mode: 'storms' | 'fire' = 'storms',
): SatelliteProduct {
  if (isWithinGoesEastCoverage(lat, lon)) {
    return mode === 'fire'
      ? 'G19-ABI-FD-fire-temperature-awips'
      : 'G19-ABI-FD-BAND13-GRAD';
  }
  return 'globalir';
}

export async function fetchSatelliteMaps(
  product: SatelliteProduct,
  signal?: AbortSignal,
  options?: { bypassCache?: boolean },
): Promise<SatelliteMapsData> {
  const cacheKey = `satellite:${product}`;

  if (!options?.bypassCache) {
    const cached = getCached<SatelliteMapsData>(cacheKey);
    if (cached) {
      return cached.value;
    }
  }

  const refreshParam = options?.bypassCache ? '&refresh=1' : '';
  const edgeUrl = `/api/satellite?product=${encodeURIComponent(product)}${refreshParam}`;
  const directUrl = `${REALEARTH_HOST}/api/times?products=${encodeURIComponent(product)}`;

  const data = await fetchJsonWithEdgeFallback<SatelliteApiResponse>(
    edgeUrl,
    directUrl,
    'No se pudieron cargar las imágenes satelitales GOES-19',
    signal,
  );

  let result: SatelliteMapsData;
  if (
    'frames' in data &&
    Array.isArray(data.frames) &&
    typeof data.host === 'string'
  ) {
    result = data as SatelliteMapsData;
  } else {
    const rawList = Array.isArray((data as Record<string, string[]>)[product])
      ? (data as Record<string, string[]>)[product]
      : [];
    const frames = rawList
      .slice(-SATELLITE_MAX_FRAMES)
      .map(parseRealEarthTimestamp)
      .filter((f): f is SatelliteFrame => f !== null);

    if (frames.length === 0) {
      throw new Error(
        'SSEC RealEarth no devolvió frames satelitales disponibles.',
      );
    }

    result = {
      product,
      host: REALEARTH_HOST,
      generated: Math.floor(Date.now() / 1000),
      frames,
    };
  }

  setCached(cacheKey, result, SATELLITE_CACHE_TTL_MS);
  return result;
}

export function buildSatelliteTileUrl(
  host: string,
  product: SatelliteProduct,
  datePart: string,
  timePart: string,
): string {
  return `${host}/tiles/${product}/${datePart}/${timePart}/{z}/{x}/{y}.png`;
}
