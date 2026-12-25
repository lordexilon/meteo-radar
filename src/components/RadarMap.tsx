import L from 'leaflet';
import {
  AlertCircle,
  Globe2,
  LocateFixed,
  Pause,
  Play,
  Radio,
  RefreshCw,
  SkipBack,
  SkipForward,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  buildRadarTileUrl,
  fetchRadarMaps,
  type CityLocation,
  type RadarMapsData,
} from '../services/weatherApi';

export interface RadarMapProps {
  location: CityLocation;
  timezone?: string;
}

const CARTO_API_KEY = import.meta.env.VITE_CARTO_API_KEY?.trim() ?? '';
const CARTO_DARK_TILES =
  'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png';
const OSM_BASEMAP_TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

const REGIONAL_ZOOM = 5;
const LOCAL_ZOOM = 7;

function formatUnixTime(unixSeconds: number, timezone?: string): string {
  const date = new Date(unixSeconds * 1000);
  try {
    return new Intl.DateTimeFormat('es-ES', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: timezone || undefined,
    }).format(date);
  } catch {
    return new Intl.DateTimeFormat('es-ES', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(date);
  }
}

function createLocationMarkerIcon(): L.DivIcon {
  return L.divIcon({
    className: 'city-marker-wrapper',
    html: '<div class="city-marker-pulse"><div class="city-marker-core"></div></div>',
    iconSize: [18, 18],
    iconAnchor: [9, 9],
  });
}

export function RadarMap({ location, timezone }: RadarMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const radarLayerRef = useRef<L.TileLayer | null>(null);
  const pendingCleanupLayersRef = useRef<Set<L.TileLayer>>(new Set());

  const [radarData, setRadarData] = useState<RadarMapsData | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoadingRadar, setIsLoadingRadar] = useState(true);
  const [radarError, setRadarError] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'regional' | 'local'>('regional');
  const [radarRefreshTick, setRadarRefreshTick] = useState(0);

  const handleRefreshRadar = useCallback(() => {
    setIsLoadingRadar(true);
    setRadarError(null);
    setRadarRefreshTick((tick) => tick + 1);
  }, []);

  const handleSetViewMode = useCallback(
    (mode: 'regional' | 'local') => {
      setViewMode(mode);
      const map = mapRef.current;
      if (!map) return;
      map.setView(
        [location.latitude, location.longitude],
        mode === 'regional' ? REGIONAL_ZOOM : LOCAL_ZOOM,
        { animate: true },
      );
    },
    [location.latitude, location.longitude],
  );

  // Initialize Leaflet map safely under React StrictMode
  useEffect(() => {
    const container = containerRef.current;
    if (!container || mapRef.current) return;

    const map = L.map(container, {
      center: [location.latitude, location.longitude],
      zoom: REGIONAL_ZOOM,
      minZoom: 3,
      maxZoom: 14,
      zoomControl: false,
      attributionControl: true,
    });

    // Dedicated pane above basemap tiles (200) and below markers (600)
    const radarPane = map.createPane('radarOverlayPane');
    radarPane.style.zIndex = '350';
    radarPane.style.pointerEvents = 'none';

    L.control.zoom({ position: 'topright' }).addTo(map);

    if (CARTO_API_KEY) {
      L.tileLayer(
        `${CARTO_DARK_TILES}?key=${encodeURIComponent(CARTO_API_KEY)}`,
        {
          subdomains: 'abcd',
          maxZoom: 19,
          attribution:
            '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OSM</a> &copy; <a href="https://carto.com/attributions" target="_blank" rel="noreferrer">CARTO</a>',
        },
      ).addTo(map);
    } else {
      // CARTO dark_all began requiring an API key in Aug 2026; default to 100% keyless OSM in dark mode
      L.tileLayer(OSM_BASEMAP_TILES, {
        maxZoom: 19,
        className: 'dark-basemap-tiles',
        attribution:
          '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>',
      }).addTo(map);
    }

    const marker = L.marker([location.latitude, location.longitude], {
      icon: createLocationMarkerIcon(),
      keyboard: false,
    }).addTo(map);
    marker.bindTooltip(location.name, {
      direction: 'top',
      offset: [0, -10],
      opacity: 0.92,
    });

    map.on('zoomend', () => {
      setViewMode(map.getZoom() >= LOCAL_ZOOM ? 'local' : 'regional');
    });

    mapRef.current = map;
    markerRef.current = marker;

    // Ensure tiles fill the canvas cleanly after mobile/responsive layout changes
    const resizeObserver = new ResizeObserver(() => {
      map.invalidateSize({ animate: false });
    });
    resizeObserver.observe(container);

    const pendingCleanup = pendingCleanupLayersRef.current;

    return () => {
      resizeObserver.disconnect();
      for (const layer of pendingCleanup) {
        layer.remove();
      }
      pendingCleanup.clear();

      if (radarLayerRef.current) {
        radarLayerRef.current.remove();
        radarLayerRef.current = null;
      }
      marker.remove();
      markerRef.current = null;
      map.remove();
      mapRef.current = null;
    };
    // Initial center comes from the first render; subsequent location changes use setView below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Recenter map and update marker when city changes
  useEffect(() => {
    const map = mapRef.current;
    const marker = markerRef.current;
    if (!map) return;

    map.setView([location.latitude, location.longitude], map.getZoom(), {
      animate: true,
    });

    if (marker) {
      marker.setLatLng([location.latitude, location.longitude]);
      marker.setTooltipContent(location.name);
    }
  }, [location.latitude, location.longitude, location.name]);

  // Fetch RainViewer frames on mount (cached) and manual refresh (bypass cache)
  useEffect(() => {
    const controller = new AbortController();

    fetchRadarMaps(controller.signal, {
      bypassCache: radarRefreshTick > 0,
    })
      .then((data) => {
        setRadarData(data);
        setActiveIndex(data.lastPastIndex);
        setRadarError(null);
      })
      .catch((err: unknown) => {
        if ((err as Error).name === 'AbortError') return;
        setRadarError(
          err instanceof Error
            ? err.message
            : 'No se pudo cargar el radar de lluvia.',
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoadingRadar(false);
        }
      });

    return () => controller.abort();
  }, [radarRefreshTick]);

  // Swap active RainViewer tile layer via ref without flicker
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !radarData || radarData.frames.length === 0) return;

    const frame = radarData.frames[activeIndex];
    if (!frame) return;

    const previousLayer = radarLayerRef.current;
    const nextLayer = L.tileLayer(buildRadarTileUrl(radarData.host, frame.path), {
      pane: 'radarOverlayPane',
      tileSize: 256,
      opacity: 0.85,
      maxNativeZoom: 7,
      maxZoom: 14,
      crossOrigin: true,
      attribution:
        '<a href="https://www.rainviewer.com/api.html" target="_blank" rel="noreferrer">RainViewer</a>',
    });

    nextLayer.addTo(map);
    radarLayerRef.current = nextLayer;

    if (!previousLayer) return;

    const pendingCleanup = pendingCleanupLayersRef.current;
    pendingCleanup.add(previousLayer);

    let removed = false;
    const removePrevious = () => {
      if (removed) return;
      removed = true;
      previousLayer.remove();
      pendingCleanup.delete(previousLayer);
    };

    nextLayer.once('load', removePrevious);
    const fallbackTimer = window.setTimeout(removePrevious, 1200);

    return () => {
      window.clearTimeout(fallbackTimer);
      nextLayer.off('load', removePrevious);
      removePrevious();
    };
  }, [radarData, activeIndex]);

  // Play / Pause animation timer
  useEffect(() => {
    if (!isPlaying || !radarData || radarData.frames.length <= 1) return;

    const intervalId = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % radarData.frames.length);
    }, 750);

    return () => window.clearInterval(intervalId);
  }, [isPlaying, radarData]);

  const totalFrames = radarData?.frames.length ?? 0;
  const currentFrame = radarData?.frames[activeIndex] ?? null;
  const sliderProgress =
    totalFrames > 1 ? (activeIndex / (totalFrames - 1)) * 100 : 0;

  const isNowcast = currentFrame?.type === 'nowcast';
  const isLatestObserved =
    radarData !== null && activeIndex === radarData.lastPastIndex;

  return (
    <section
      id="radar-map-section"
      aria-label="Radar de lluvia interactivo"
      className="flex flex-col overflow-hidden rounded-2xl border border-slate-800/80 bg-slate-900/70 shadow-xl shadow-slate-950/50"
    >
      <div className="flex items-center justify-between gap-2.5 border-b border-slate-800/80 px-4 py-3 sm:px-5">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-sky-500/12 text-sky-400 ring-1 ring-sky-500/20">
            <Radio className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <h2 className="truncate text-sm font-semibold text-slate-100 sm:text-base">
              Radar de Lluvia
            </h2>
            <p className="truncate text-xs text-slate-400">
              {CARTO_API_KEY ? 'CARTO Dark' : 'OSM Oscuro'} · RainViewer
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          {/* Quick Regional vs Local Zoom Switcher */}
          <div
            className="inline-flex rounded-lg border border-slate-800 bg-slate-950/75 p-0.5 text-[11px]"
            role="group"
            aria-label="Escala del mapa"
          >
            <button
              type="button"
              id="radar-zoom-regional-btn"
              onClick={() => handleSetViewMode('regional')}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium transition-colors ${
                viewMode === 'regional'
                  ? 'bg-sky-500/20 text-sky-300'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
              title="Vista regional de precipitaciones"
            >
              <Globe2 className="h-3 w-3" />
              <span>Región</span>
            </button>
            <button
              type="button"
              id="radar-zoom-local-btn"
              onClick={() => handleSetViewMode('local')}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium transition-colors ${
                viewMode === 'local'
                  ? 'bg-sky-500/20 text-sky-300'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
              title="Vista cercana a la ciudad"
            >
              <LocateFixed className="h-3 w-3" />
              <span className="hidden xs:inline sm:inline">Ciudad</span>
            </button>
          </div>

          <button
            type="button"
            id="radar-refresh-btn"
            onClick={handleRefreshRadar}
            disabled={isLoadingRadar}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-950/70 px-2.5 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:border-slate-700 hover:bg-slate-800 hover:text-sky-300 disabled:opacity-50"
            title="Actualizar frames de radar"
            aria-label="Actualizar frames de radar"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isLoadingRadar ? 'animate-spin text-sky-400' : ''}`}
            />
            <span className="hidden md:inline">Actualizar</span>
          </button>
        </div>
      </div>

      {/* Interactive map canvas + floating controls */}
      <div className="relative h-[390px] w-full sm:h-[440px] lg:h-[480px]">
        <div
          ref={containerRef}
          id="leaflet-radar-canvas"
          className="h-full w-full"
        />

        {/* Top-left compact floating indicator (leaves right clear for Leaflet zoom) */}
        <div className="pointer-events-none absolute top-3 left-3 z-[400] flex max-w-[calc(100%-64px)] flex-col items-start gap-1.5">
          <div className="inline-flex max-w-full items-center gap-2 rounded-xl border border-slate-700/70 bg-slate-950/82 px-3 py-1.5 text-xs text-slate-200 shadow-lg backdrop-blur-md">
            <span
              className={`h-2 w-2 shrink-0 rounded-full ${
                isNowcast
                  ? 'bg-indigo-400'
                  : isLatestObserved
                    ? 'bg-sky-400'
                    : 'bg-slate-400'
              }`}
            />
            <span className="truncate font-medium">{location.name}</span>
          </div>

          {/* Compact precipitation intensity legend */}
          <div
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800/80 bg-slate-950/78 px-2.5 py-1 text-[10px] text-slate-300 backdrop-blur-md"
            title="Escala de intensidad de lluvia RainViewer"
          >
            <span>Débil</span>
            <span className="h-1.5 w-16 rounded-full bg-gradient-to-r from-sky-400 via-amber-400 to-rose-500" />
            <span>Intensa</span>
          </div>
        </div>

        {/* Floating radar playback dock (positioned safely above Leaflet attribution) */}
        <div className="pointer-events-none absolute inset-x-2.5 bottom-7 z-[400] sm:inset-x-4 sm:bottom-6">
          <div className="pointer-events-auto mx-auto max-w-2xl rounded-2xl border border-slate-700/75 bg-slate-950/88 px-3 py-2.5 shadow-2xl shadow-slate-950/80 backdrop-blur-md sm:px-4 sm:py-3">
            {radarError ? (
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-rose-300">
                <div className="flex min-w-0 items-center gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
                  <span className="truncate">{radarError}</span>
                </div>
                <button
                  type="button"
                  onClick={handleRefreshRadar}
                  className="shrink-0 rounded-lg bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-100 hover:bg-slate-700"
                >
                  Reintentar
                </button>
              </div>
            ) : (
              <div className="flex flex-col gap-2.5">
                {/* Row 1: playback buttons + current frame timestamp + type badge */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      id="radar-play-pause-btn"
                      disabled={totalFrames <= 1}
                      onClick={() => setIsPlaying((prev) => !prev)}
                      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-sky-500 text-slate-950 shadow-md shadow-sky-500/25 transition-colors hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-40 sm:h-9 sm:w-9"
                      aria-label={
                        isPlaying
                          ? 'Pausar animación del radar'
                          : 'Reproducir animación del radar'
                      }
                    >
                      {isPlaying ? (
                        <Pause className="h-4 w-4 fill-current" />
                      ) : (
                        <Play className="ml-0.5 h-4 w-4 fill-current" />
                      )}
                    </button>

                    <button
                      type="button"
                      id="radar-prev-frame-btn"
                      disabled={totalFrames <= 1}
                      onClick={() => {
                        setIsPlaying(false);
                        setActiveIndex(
                          (prev) => (prev - 1 + totalFrames) % totalFrames,
                        );
                      }}
                      className="hidden h-8 w-8 items-center justify-center rounded-lg border border-slate-800 bg-slate-900/90 text-slate-300 transition-colors hover:border-slate-700 hover:text-slate-100 disabled:opacity-40 sm:inline-flex"
                      aria-label="Frame anterior"
                    >
                      <SkipBack className="h-3.5 w-3.5" />
                    </button>

                    <button
                      type="button"
                      id="radar-next-frame-btn"
                      disabled={totalFrames <= 1}
                      onClick={() => {
                        setIsPlaying(false);
                        setActiveIndex((prev) => (prev + 1) % totalFrames);
                      }}
                      className="hidden h-8 w-8 items-center justify-center rounded-lg border border-slate-800 bg-slate-900/90 text-slate-300 transition-colors hover:border-slate-700 hover:text-slate-100 disabled:opacity-40 sm:inline-flex"
                      aria-label="Frame siguiente"
                    >
                      <SkipForward className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="flex min-w-0 items-center gap-2">
                    {currentFrame ? (
                      <>
                        <span
                          className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] font-medium ${
                            isNowcast
                              ? 'bg-indigo-500/20 text-indigo-300 ring-1 ring-indigo-500/30'
                              : isLatestObserved
                                ? 'bg-sky-500/20 text-sky-300 ring-1 ring-sky-500/30'
                                : 'bg-slate-800 text-slate-300'
                          }`}
                        >
                          {isNowcast
                            ? 'Pronóstico'
                            : isLatestObserved
                              ? 'Actual'
                              : 'Pasado'}
                        </span>
                        <span
                          id="radar-frame-time"
                          className="font-mono-nums text-sm font-semibold text-slate-100"
                        >
                          {formatUnixTime(currentFrame.time, timezone)}
                        </span>
                      </>
                    ) : (
                      <span className="text-xs text-slate-400">
                        Cargando radar...
                      </span>
                    )}
                  </div>
                </div>

                {/* Row 2: timeline range slider */}
                <div className="flex items-center gap-2.5">
                  <span className="font-mono-nums hidden text-[11px] text-slate-500 sm:inline">
                    {radarData?.frames[0]
                      ? formatUnixTime(radarData.frames[0].time, timezone)
                      : '--:--'}
                  </span>
                  <input
                    id="radar-timeline-slider"
                    type="range"
                    min={0}
                    max={Math.max(0, totalFrames - 1)}
                    step={1}
                    value={activeIndex}
                    disabled={totalFrames <= 1}
                    onChange={(e) => {
                      setIsPlaying(false);
                      setActiveIndex(Number(e.target.value));
                    }}
                    aria-label="Línea de tiempo del radar de lluvia"
                    className="radar-slider h-5 w-full min-w-0 flex-1"
                    style={{
                      background: `linear-gradient(to right, ${isNowcast ? '#6366f1' : '#0ea5e9'} 0%, ${isNowcast ? '#6366f1' : '#0ea5e9'} ${sliderProgress}%, rgba(51, 65, 85, 0.85) ${sliderProgress}%, rgba(51, 65, 85, 0.85) 100%)`,
                      borderRadius: '9999px',
                      height: '6px',
                    }}
                  />
                  <span className="font-mono-nums shrink-0 text-[11px] text-slate-400">
                    {totalFrames > 0
                      ? `${activeIndex + 1}/${totalFrames}`
                      : '0/0'}
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
