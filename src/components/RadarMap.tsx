import L from 'leaflet';
import {
  AlertCircle,
  CloudLightning,
  Flame,
  Globe2,
  LocateFixed,
  Pause,
  Play,
  RefreshCw,
  Satellite,
  SkipBack,
  SkipForward,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  buildSatelliteTileUrl,
  fetchSatelliteMaps,
  getRecommendedSatelliteProduct,
  isWithinGoesEastCoverage,
  type CityLocation,
  type SatelliteMapsData,
} from '../services/weatherApi';

export interface RadarMapProps {
  location: CityLocation;
  timezone?: string;
  onFrameTime?: (time: number | null) => void;
}

type SatelliteMode = 'storms' | 'fire';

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

export function RadarMap({ location, timezone, onFrameTime }: RadarMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const satelliteLayerRef = useRef<L.TileLayer | null>(null);
  const pendingCleanupLayersRef = useRef<Set<L.TileLayer>>(new Set());

  const [satelliteData, setSatelliteData] = useState<SatelliteMapsData | null>(
    null,
  );
  const [satelliteMode, setSatelliteMode] = useState<SatelliteMode>('storms');
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoadingLayer, setIsLoadingLayer] = useState(true);
  const [layerError, setLayerError] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'regional' | 'local'>('regional');
  const [refreshTick, setRefreshTick] = useState(0);

  const inGoesEast = isWithinGoesEastCoverage(
    location.latitude,
    location.longitude,
  );
  const effectiveMode: SatelliteMode =
    satelliteMode === 'fire' && !inGoesEast ? 'storms' : satelliteMode;
  const satelliteProduct = getRecommendedSatelliteProduct(
    location.latitude,
    location.longitude,
    effectiveMode,
  );

  const handleRefreshLayer = useCallback(() => {
    setIsLoadingLayer(true);
    setLayerError(null);
    setRefreshTick((tick) => tick + 1);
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
    const satellitePane = map.createPane('satelliteOverlayPane');
    satellitePane.style.zIndex = '340';
    satellitePane.style.pointerEvents = 'none';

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

      if (satelliteLayerRef.current) {
        satelliteLayerRef.current.remove();
        satelliteLayerRef.current = null;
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

  // Fetch NOAA GOES-19 / Global IR satellite frames (cached; bypass on manual refresh)
  useEffect(() => {
    const controller = new AbortController();
    setIsLoadingLayer(true);

    fetchSatelliteMaps(satelliteProduct, controller.signal, {
      bypassCache: refreshTick > 0,
    })
      .then((data) => {
        setSatelliteData(data);
        setActiveIndex(Math.max(0, data.frames.length - 1));
        setLayerError(null);
      })
      .catch((err: unknown) => {
        if ((err as Error).name === 'AbortError') return;
        setLayerError(
          err instanceof Error
            ? err.message
            : 'No se pudo cargar el satélite GOES-19.',
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoadingLayer(false);
        }
      });

    return () => controller.abort();
  }, [refreshTick, satelliteProduct]);

  const frames = satelliteData?.frames ?? [];
  const safeIndex =
    frames.length > 0 ? Math.min(activeIndex, frames.length - 1) : 0;
  const currentFrame = frames[safeIndex] ?? null;
  useEffect(() => { onFrameTime?.(layerError ? null : currentFrame?.time ?? null); }, [onFrameTime, currentFrame?.time, layerError]);

  // Swap active GOES-19 / Global IR satellite tile layer without flicker
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !satelliteData || !currentFrame) return;

    const previousLayer = satelliteLayerRef.current;
    const isFireLayer =
      satelliteData.product === 'G19-ABI-FD-fire-temperature-awips';

    const nextLayer = L.tileLayer(
      buildSatelliteTileUrl(
        satelliteData.host,
        satelliteData.product,
        currentFrame.datePart,
        currentFrame.timePart,
      ),
      {
        pane: 'satelliteOverlayPane',
        tileSize: 256,
        opacity: isFireLayer ? 0.72 : 0.66,
        maxNativeZoom: satelliteData.product === 'globalir' ? 6 : 7,
        maxZoom: 14,
        crossOrigin: true,
        attribution:
          satelliteData.product === 'globalir'
            ? '<a href="https://realearth.ssec.wisc.edu/" target="_blank" rel="noreferrer">SSEC RealEarth IR Global</a>'
            : '<a href="https://realearth.ssec.wisc.edu/" target="_blank" rel="noreferrer">NOAA GOES-19 / SSEC RealEarth</a>',
      },
    );

    nextLayer.addTo(map);
    satelliteLayerRef.current = nextLayer;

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
  }, [satelliteData, currentFrame]);

  // Play / Pause animation timer
  useEffect(() => {
    if (!isPlaying || frames.length <= 1) return;

    const intervalId = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % frames.length);
    }, 800);

    return () => window.clearInterval(intervalId);
  }, [isPlaying, frames.length]);

  const totalFrames = frames.length;
  const sliderProgress =
    totalFrames > 1 ? (safeIndex / (totalFrames - 1)) * 100 : 0;
  const isLatestObserved = totalFrames > 0 && safeIndex === totalFrames - 1;

  const isFireView = effectiveMode === 'fire';
  const sourceSubtitle = inGoesEast
    ? isFireView
      ? 'GOES-19 Fuego RGB · NOAA / SSEC RealEarth'
      : 'GOES-19 Tormentas IR · NOAA / SSEC RealEarth'
    : 'Satélite IR Global · SSEC RealEarth';

  return (
    <section
      id="radar-map-section"
      aria-label="Mapa satelital GOES-19 en vivo"
      className="flex flex-col overflow-hidden rounded-2xl border border-slate-800/80 bg-slate-900/70 shadow-xl shadow-slate-950/50"
    >
      <div className="flex flex-col gap-2.5 border-b border-slate-800/80 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
        <div className="flex min-w-0 items-center gap-2.5">
          <div
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ring-1 ${
              isFireView
                ? 'bg-amber-500/12 text-amber-400 ring-amber-500/25'
                : 'bg-sky-500/12 text-sky-400 ring-sky-500/20'
            }`}
          >
            {isFireView ? (
              <Flame className="h-4 w-4" />
            ) : (
              <Satellite className="h-4 w-4" />
            )}
          </div>
          <div className="min-w-0">
            <h2 className="truncate text-sm font-semibold text-slate-100 sm:text-base">
              Satélite en Vivo (GOES-19)
            </h2>
            <p className="truncate text-xs text-slate-400" title={sourceSubtitle}>
              {sourceSubtitle}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-1.5 sm:shrink-0 sm:justify-end sm:gap-2">
          {/* GOES-19 Product Switcher: Storms IR vs Fire Temperature RGB */}
          {inGoesEast && (
            <div
              className="inline-flex rounded-lg border border-slate-800 bg-slate-950/75 p-0.5 text-[11px]"
              role="group"
              aria-label="Capa satelital GOES-19"
            >
              <button
                type="button"
                id="sat-mode-storms-btn"
                onClick={() => {
                  setIsPlaying(false);
                  setSatelliteMode('storms');
                }}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium transition-colors ${
                  !isFireView
                    ? 'bg-sky-500/20 text-sky-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
                title="Infrarrojo Banda 13: nubes de lluvia y núcleos de tormenta cada 10 min"
              >
                <CloudLightning className="h-3 w-3" />
                <span>Tormentas</span>
              </button>
              <button
                type="button"
                id="sat-mode-fire-btn"
                onClick={() => {
                  setIsPlaying(false);
                  setSatelliteMode('fire');
                }}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium transition-colors ${
                  isFireView
                    ? 'bg-amber-500/20 text-amber-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
                title="Temperatura de Fuego RGB (GOES-19): resalta focos intensos de calor"
              >
                <Flame className="h-3 w-3" />
                <span>Fuego</span>
              </button>
            </div>
          )}

          <div className="flex items-center gap-1.5">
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
                title="Vista regional"
              >
                <Globe2 className="h-3 w-3" />
                <span className="hidden sm:inline">Región</span>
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
                <span className="hidden sm:inline">Ciudad</span>
              </button>
            </div>

            <button
              type="button"
              id="radar-refresh-btn"
              onClick={handleRefreshLayer}
              disabled={isLoadingLayer}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-950/70 px-2 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:border-slate-700 hover:bg-slate-800 hover:text-sky-300 disabled:opacity-50"
              title="Actualizar frames del satélite GOES-19"
              aria-label="Actualizar frames del satélite GOES-19"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isLoadingLayer ? 'animate-spin text-sky-400' : ''}`}
              />
            </button>
          </div>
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
                isLatestObserved
                  ? isFireView
                    ? 'bg-amber-400'
                    : 'bg-sky-400'
                  : 'bg-slate-400'
              }`}
            />
            <span className="truncate font-medium">{location.name}</span>
          </div>

          {/* Dynamic GOES-19 intensity legend */}
          {isFireView ? (
            <div
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800/80 bg-slate-950/78 px-2.5 py-1 text-[10px] text-slate-300 backdrop-blur-md"
              title="GOES-19 Fire Temperature RGB: tonos rojo, naranja y amarillo brillante indican focos de calor intensos"
            >
              <span className="text-slate-400">Calor RGB:</span>
              <span>Moderado</span>
              <span className="h-1.5 w-16 rounded-full bg-gradient-to-r from-rose-600 via-amber-400 to-yellow-100" />
              <span>Foco intenso</span>
            </div>
          ) : (
            <div
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800/80 bg-slate-950/78 px-2.5 py-1 text-[10px] text-slate-300 backdrop-blur-md"
              title="Temperatura de topes nubosos GOES-19 Banda 13: azul/verde indica nubes de lluvia, amarillo/rojo tormentas intensas"
            >
              <span className="text-slate-400">
                {inGoesEast ? 'GOES-19:' : 'IR Global:'}
              </span>
              <span>Nube</span>
              <span className="h-1.5 w-16 rounded-full bg-gradient-to-r from-sky-500 via-emerald-400 via-yellow-400 to-rose-500" />
              <span>Tormenta</span>
            </div>
          )}
        </div>

        {/* Floating satellite playback dock (positioned safely above Leaflet attribution) */}
        <div className="pointer-events-none absolute inset-x-2.5 bottom-7 z-[400] sm:inset-x-4 sm:bottom-6">
          <div className="pointer-events-auto mx-auto max-w-2xl rounded-2xl border border-slate-700/75 bg-slate-950/88 px-3 py-2.5 shadow-2xl shadow-slate-950/80 backdrop-blur-md sm:px-4 sm:py-3">
            {layerError ? (
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-rose-300">
                <div className="flex min-w-0 items-center gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
                  <span className="truncate">{layerError}</span>
                </div>
                <button
                  type="button"
                  onClick={handleRefreshLayer}
                  className="shrink-0 rounded-lg bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-100 hover:bg-slate-700"
                >
                  Reintentar
                </button>
              </div>
            ) : (
              <div className="flex flex-col gap-2.5">
                {/* Row 1: playback buttons + current frame timestamp + badge */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      id="radar-play-pause-btn"
                      disabled={totalFrames <= 1}
                      onClick={() => setIsPlaying((prev) => !prev)}
                      className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-950 shadow-md transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                        isFireView
                          ? 'bg-amber-400 shadow-amber-500/25 hover:bg-amber-300'
                          : 'bg-sky-500 shadow-sky-500/25 hover:bg-sky-400'
                      }`}
                      aria-label={
                        isPlaying
                          ? 'Pausar animación satelital'
                          : 'Reproducir animación satelital'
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
                      className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-800 bg-slate-900/90 text-slate-200 transition-colors hover:border-slate-700 hover:text-slate-100 disabled:opacity-40"
                      aria-label="Cuadro satelital anterior"
                    >
                      <SkipBack className="h-4 w-4" />
                    </button>

                    <button
                      type="button"
                      id="radar-next-frame-btn"
                      disabled={totalFrames <= 1}
                      onClick={() => {
                        setIsPlaying(false);
                        setActiveIndex((prev) => (prev + 1) % totalFrames);
                      }}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-800 bg-slate-900/90 text-slate-200 transition-colors hover:border-slate-700 hover:text-slate-100 disabled:opacity-40"
                      aria-label="Cuadro satelital siguiente"
                    >
                      <SkipForward className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="flex min-w-0 items-center gap-2">
                    {currentFrame ? (
                      <>
                        <span
                          className={`shrink-0 rounded-md px-2 py-0.5 text-xs font-medium ${
                            isLatestObserved
                              ? isFireView
                                ? 'bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/30'
                                : 'bg-sky-500/20 text-sky-300 ring-1 ring-sky-500/30'
                              : 'bg-slate-800 text-slate-200'
                          }`}
                        >
                          {isLatestObserved ? 'Reciente' : 'Pasado'}
                        </span>
                        <span
                          id="radar-frame-time"
                          className="font-mono-nums text-sm font-semibold text-slate-100"
                        >
                          {formatUnixTime(currentFrame.time, timezone)}
                        </span>
                      </>
                    ) : (
                      <span className="text-xs text-slate-300">
                        Cargando satélite GOES-19...
                      </span>
                    )}
                  </div>
                </div>

                {/* Row 2: timeline range slider */}
                <div className="flex items-center gap-2.5">
                  <span className="font-mono-nums hidden text-xs text-slate-400 sm:inline">
                    {frames[0]
                      ? formatUnixTime(frames[0].time, timezone)
                      : '--:--'}
                  </span>
                  <input
                    id="radar-timeline-slider"
                    type="range"
                    min={0}
                    max={Math.max(0, totalFrames - 1)}
                    step={1}
                    value={safeIndex}
                    disabled={totalFrames <= 1}
                    onChange={(e) => {
                      setIsPlaying(false);
                      setActiveIndex(Number(e.target.value));
                    }}
                    aria-label="Línea de tiempo satelital GOES-19"
                    aria-valuetext={
                      currentFrame
                        ? `Hora ${formatUnixTime(currentFrame.time, timezone)}, cuadro ${safeIndex + 1} de ${totalFrames}`
                        : 'Cargando'
                    }
                    className="radar-slider h-6 w-full min-w-0 flex-1"
                    style={{
                      background: `linear-gradient(to right, ${isFireView ? '#f59e0b' : '#0ea5e9'} 0%, ${isFireView ? '#f59e0b' : '#0ea5e9'} ${sliderProgress}%, rgba(51, 65, 85, 0.85) ${sliderProgress}%, rgba(51, 65, 85, 0.85) 100%)`,
                      borderRadius: '9999px',
                      height: '8px',
                    }}
                  />
                  <span className="font-mono-nums shrink-0 text-xs text-slate-300">
                    {totalFrames > 0
                      ? `${safeIndex + 1}/${totalFrames}`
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
