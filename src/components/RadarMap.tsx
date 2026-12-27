import L from 'leaflet';
import {
  AlertCircle,
  Globe2,
  Layers,
  LocateFixed,
  Pause,
  Play,
  Radio,
  RefreshCw,
  Satellite,
  SkipBack,
  SkipForward,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  buildRadarTileUrl,
  buildSatelliteTileUrl,
  fetchRadarMaps,
  fetchSatelliteMaps,
  getRecommendedSatelliteProduct,
  type CityLocation,
  type RadarMapsData,
  type SatelliteFrame,
  type SatelliteMapsData,
} from '../services/weatherApi';

export interface RadarMapProps {
  location: CityLocation;
  timezone?: string;
}

type MapLayerMode = 'hybrid' | 'satellite' | 'radar';

interface TimelineFrame {
  time: number;
  type: 'past' | 'nowcast';
  radarPath?: string;
  satelliteFrame?: SatelliteFrame;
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

function findClosestSatelliteFrame(
  frames: SatelliteFrame[],
  targetUnixSeconds: number,
): SatelliteFrame | undefined {
  if (frames.length === 0) return undefined;
  let best = frames[0];
  let bestDiff = Math.abs(frames[0].time - targetUnixSeconds);

  for (let i = 1; i < frames.length; i++) {
    const diff = Math.abs(frames[i].time - targetUnixSeconds);
    if (diff < bestDiff) {
      best = frames[i];
      bestDiff = diff;
    }
  }
  return best;
}

export function RadarMap({ location, timezone }: RadarMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const radarLayerRef = useRef<L.TileLayer | null>(null);
  const satelliteLayerRef = useRef<L.TileLayer | null>(null);
  const pendingCleanupLayersRef = useRef<Set<L.TileLayer>>(new Set());

  const [radarData, setRadarData] = useState<RadarMapsData | null>(null);
  const [satelliteData, setSatelliteData] = useState<SatelliteMapsData | null>(
    null,
  );
  const [mapMode, setMapMode] = useState<MapLayerMode>('hybrid');
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoadingLayers, setIsLoadingLayers] = useState(true);
  const [layerError, setLayerError] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'regional' | 'local'>('regional');
  const [refreshTick, setRefreshTick] = useState(0);

  const satelliteProduct = getRecommendedSatelliteProduct(
    location.latitude,
    location.longitude,
  );
  const isGoes19 = satelliteProduct === 'G19-ABI-FD-BAND13-GRAD';

  const handleRefreshLayers = useCallback(() => {
    setIsLoadingLayers(true);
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

    // Dedicated panes: basemap (200) < satellite (320) < radar (350) < markers (600)
    const satellitePane = map.createPane('satelliteOverlayPane');
    satellitePane.style.zIndex = '320';
    satellitePane.style.pointerEvents = 'none';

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

  // Fetch RainViewer radar + NOAA/SSEC GOES-19 satellite frames in parallel
  useEffect(() => {
    const controller = new AbortController();
    const bypassCache = refreshTick > 0;

    Promise.allSettled([
      fetchRadarMaps(controller.signal, { bypassCache }),
      fetchSatelliteMaps(satelliteProduct, controller.signal, { bypassCache }),
    ])
      .then(([radarResult, satResult]) => {
        if (controller.signal.aborted) return;

        let nextRadar: RadarMapsData | null = null;
        let nextSat: SatelliteMapsData | null = null;
        let radarErrMsg: string | null = null;
        let satErrMsg: string | null = null;

        if (radarResult.status === 'fulfilled') {
          nextRadar = radarResult.value;
          setRadarData(nextRadar);
        } else if ((radarResult.reason as Error)?.name !== 'AbortError') {
          radarErrMsg =
            radarResult.reason instanceof Error
              ? radarResult.reason.message
              : 'No se pudo cargar el radar RainViewer.';
        }

        if (satResult.status === 'fulfilled') {
          nextSat = satResult.value;
          setSatelliteData(nextSat);
        } else if ((satResult.reason as Error)?.name !== 'AbortError') {
          satErrMsg =
            satResult.reason instanceof Error
              ? satResult.reason.message
              : 'No se pudo cargar el satélite GOES-19.';
        }

        if (!nextRadar && !nextSat) {
          setLayerError(
            satErrMsg ??
              radarErrMsg ??
              'No se pudieron cargar las capas de satélite ni radar.',
          );
        } else {
          setLayerError(null);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoadingLayers(false);
        }
      });

    return () => controller.abort();
  }, [refreshTick, satelliteProduct]);

  // Build unified timeline according to active layer mode
  const timeline = useMemo<{
    frames: TimelineFrame[];
    latestObservedIndex: number;
  }>(() => {
    const satFrames = satelliteData?.frames ?? [];
    const radFrames = radarData?.frames ?? [];

    if (mapMode === 'satellite') {
      const frames: TimelineFrame[] = satFrames.map((sf) => ({
        time: sf.time,
        type: 'past',
        satelliteFrame: sf,
      }));
      return {
        frames,
        latestObservedIndex: Math.max(0, frames.length - 1),
      };
    }

    if (mapMode === 'radar') {
      const frames: TimelineFrame[] = radFrames.map((rf) => ({
        time: rf.time,
        type: rf.type,
        radarPath: rf.path,
      }));
      return {
        frames,
        latestObservedIndex: radarData?.lastPastIndex ?? Math.max(0, frames.length - 1),
      };
    }

    // Hybrid mode: use satellite as primary timeline if radar is unavailable, otherwise align both
    if (radFrames.length > 0) {
      const frames: TimelineFrame[] = radFrames.map((rf) => ({
        time: rf.time,
        type: rf.type,
        radarPath: rf.path,
        satelliteFrame: findClosestSatelliteFrame(satFrames, rf.time),
      }));
      return {
        frames,
        latestObservedIndex: radarData?.lastPastIndex ?? Math.max(0, frames.length - 1),
      };
    }

    const frames: TimelineFrame[] = satFrames.map((sf) => ({
      time: sf.time,
      type: 'past',
      satelliteFrame: sf,
    }));
    return {
      frames,
      latestObservedIndex: Math.max(0, frames.length - 1),
    };
  }, [mapMode, radarData, satelliteData]);

  // Reset to latest observed frame whenever timeline source/mode refreshes
  useEffect(() => {
    if (timeline.frames.length > 0) {
      setActiveIndex(timeline.latestObservedIndex);
    } else {
      setActiveIndex(0);
    }
  }, [timeline.frames.length, timeline.latestObservedIndex, mapMode]);

  const safeIndex =
    timeline.frames.length > 0
      ? Math.min(activeIndex, timeline.frames.length - 1)
      : 0;
  const currentFrame = timeline.frames[safeIndex] ?? null;

  // Helper to swap a tile layer cleanly without flicker
  const swapOverlayLayer = useCallback(
    (
      map: L.Map,
      layerRef: React.MutableRefObject<L.TileLayer | null>,
      nextLayer: L.TileLayer | null,
    ) => {
      const previousLayer = layerRef.current;

      if (!nextLayer) {
        if (previousLayer) {
          previousLayer.remove();
          layerRef.current = null;
        }
        return undefined;
      }

      nextLayer.addTo(map);
      layerRef.current = nextLayer;

      if (!previousLayer) return undefined;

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
    },
    [],
  );

  // Sync GOES-19 / Global IR satellite tile layer
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const showSatellite = mapMode === 'hybrid' || mapMode === 'satellite';
    const satFrame = currentFrame?.satelliteFrame;

    if (!showSatellite || !satelliteData || !satFrame) {
      return swapOverlayLayer(map, satelliteLayerRef, null);
    }

    const nextSatLayer = L.tileLayer(
      buildSatelliteTileUrl(
        satelliteData.host,
        satelliteData.product,
        satFrame.datePart,
        satFrame.timePart,
      ),
      {
        pane: 'satelliteOverlayPane',
        tileSize: 256,
        opacity: mapMode === 'satellite' ? 0.72 : 0.56,
        maxNativeZoom: isGoes19 ? 7 : 6,
        maxZoom: 14,
        crossOrigin: true,
        attribution: isGoes19
          ? '<a href="https://realearth.ssec.wisc.edu/" target="_blank" rel="noreferrer">NOAA GOES-19 / SSEC RealEarth</a>'
          : '<a href="https://realearth.ssec.wisc.edu/" target="_blank" rel="noreferrer">SSEC RealEarth IR Global</a>',
      },
    );

    return swapOverlayLayer(map, satelliteLayerRef, nextSatLayer);
  }, [mapMode, satelliteData, currentFrame?.satelliteFrame, isGoes19, swapOverlayLayer]);

  // Sync RainViewer Doppler radar tile layer
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const showRadar = mapMode === 'hybrid' || mapMode === 'radar';
    const radarPath = currentFrame?.radarPath;

    if (!showRadar || !radarData || !radarPath) {
      return swapOverlayLayer(map, radarLayerRef, null);
    }

    const nextRadarLayer = L.tileLayer(
      buildRadarTileUrl(radarData.host, radarPath),
      {
        pane: 'radarOverlayPane',
        tileSize: 256,
        opacity: 0.85,
        maxNativeZoom: 7,
        maxZoom: 14,
        crossOrigin: true,
        attribution:
          '<a href="https://www.rainviewer.com/api.html" target="_blank" rel="noreferrer">RainViewer</a>',
      },
    );

    return swapOverlayLayer(map, radarLayerRef, nextRadarLayer);
  }, [mapMode, radarData, currentFrame?.radarPath, swapOverlayLayer]);

  // Play / Pause animation timer
  useEffect(() => {
    if (!isPlaying || timeline.frames.length <= 1) return;

    const intervalId = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % timeline.frames.length);
    }, 800);

    return () => window.clearInterval(intervalId);
  }, [isPlaying, timeline.frames.length]);

  const totalFrames = timeline.frames.length;
  const sliderProgress =
    totalFrames > 1 ? (safeIndex / (totalFrames - 1)) * 100 : 0;

  const isNowcast = currentFrame?.type === 'nowcast';
  const isLatestObserved =
    totalFrames > 0 && safeIndex === timeline.latestObservedIndex;

  const satelliteSourceLabel = isGoes19
    ? 'GOES-19 (NOAA/SSEC)'
    : 'IR Global (SSEC)';
  const sourceSubtitle =
    mapMode === 'hybrid'
      ? `${satelliteSourceLabel} + RainViewer`
      : mapMode === 'satellite'
        ? `Satélite ${satelliteSourceLabel}`
        : 'Radar Doppler · RainViewer';

  return (
    <section
      id="radar-map-section"
      aria-label="Mapa satelital y radar de lluvia interactivo"
      className="flex flex-col overflow-hidden rounded-2xl border border-slate-800/80 bg-slate-900/70 shadow-xl shadow-slate-950/50"
    >
      <div className="flex flex-col gap-2.5 border-b border-slate-800/80 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-sky-500/12 text-sky-400 ring-1 ring-sky-500/20">
            {mapMode === 'satellite' ? (
              <Satellite className="h-4 w-4" />
            ) : mapMode === 'hybrid' ? (
              <Layers className="h-4 w-4" />
            ) : (
              <Radio className="h-4 w-4" />
            )}
          </div>
          <div className="min-w-0">
            <h2 className="truncate text-sm font-semibold text-slate-100 sm:text-base">
              Satélite y Radar de Lluvia
            </h2>
            <p className="truncate text-xs text-slate-400" title={sourceSubtitle}>
              {sourceSubtitle}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-1.5 sm:shrink-0 sm:justify-end sm:gap-2">
          {/* Layer Source Switcher: Hybrid (GOES-19 + Radar) / Satellite / Radar */}
          <div
            className="inline-flex rounded-lg border border-slate-800 bg-slate-950/75 p-0.5 text-[11px]"
            role="group"
            aria-label="Capa meteorológica del mapa"
          >
            <button
              type="button"
              id="map-layer-hybrid-btn"
              onClick={() => setMapMode('hybrid')}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium transition-colors ${
                mapMode === 'hybrid'
                  ? 'bg-sky-500/20 text-sky-300'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
              title="Combina satélite infrarrojo GOES-19 (cobertura total) con radar Doppler RainViewer"
            >
              <Layers className="h-3 w-3" />
              <span>Híbrido</span>
            </button>
            <button
              type="button"
              id="map-layer-satellite-btn"
              onClick={() => setMapMode('satellite')}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium transition-colors ${
                mapMode === 'satellite'
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
              title="Solo satélite infrarrojo GOES-19 (ideal cuando el radar local no tiene cobertura)"
            >
              <Satellite className="h-3 w-3" />
              <span>Satélite</span>
            </button>
            <button
              type="button"
              id="map-layer-radar-btn"
              onClick={() => setMapMode('radar')}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium transition-colors ${
                mapMode === 'radar'
                  ? 'bg-indigo-500/20 text-indigo-300'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
              title="Solo radar Doppler RainViewer"
            >
              <Radio className="h-3 w-3" />
              <span>Radar</span>
            </button>
          </div>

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
                title="Vista regional de precipitaciones"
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
              onClick={handleRefreshLayers}
              disabled={isLoadingLayers}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-950/70 px-2 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:border-slate-700 hover:bg-slate-800 hover:text-sky-300 disabled:opacity-50"
              title="Actualizar frames de satélite y radar"
              aria-label="Actualizar frames de satélite y radar"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isLoadingLayers ? 'animate-spin text-sky-400' : ''}`}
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
                isNowcast
                  ? 'bg-indigo-400'
                  : isLatestObserved
                    ? 'bg-sky-400'
                    : 'bg-slate-400'
              }`}
            />
            <span className="truncate font-medium">{location.name}</span>
          </div>

          {/* Dynamic precipitation / cloud-top intensity legends */}
          {(mapMode === 'hybrid' || mapMode === 'satellite') && (
            <div
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800/80 bg-slate-950/78 px-2.5 py-1 text-[10px] text-slate-300 backdrop-blur-md"
              title="Temperatura de topes nubosos GOES-19 Banda 13: azul/verde indica nubes de lluvia, amarillo/rojo tormentas intensas"
            >
              <span className="text-slate-400">
                {isGoes19 ? 'GOES-19:' : 'Sat IR:'}
              </span>
              <span>Nube</span>
              <span className="h-1.5 w-16 rounded-full bg-gradient-to-r from-sky-500 via-emerald-400 via-yellow-400 to-rose-500" />
              <span>Tormenta</span>
            </div>
          )}

          {(mapMode === 'hybrid' || mapMode === 'radar') && (
            <div
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800/80 bg-slate-950/78 px-2.5 py-1 text-[10px] text-slate-300 backdrop-blur-md"
              title="Escala de reflectividad del radar Doppler RainViewer"
            >
              <span className="text-slate-400">Radar:</span>
              <span>Débil</span>
              <span className="h-1.5 w-14 rounded-full bg-gradient-to-r from-sky-400 via-amber-400 to-rose-500" />
              <span>Intensa</span>
            </div>
          )}
        </div>

        {/* Floating radar/satellite playback dock (positioned safely above Leaflet attribution) */}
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
                  onClick={handleRefreshLayers}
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
                          ? 'Pausar animación del mapa'
                          : 'Reproducir animación del mapa'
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
                              ? 'Reciente'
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
                        Cargando satélite y radar...
                      </span>
                    )}
                  </div>
                </div>

                {/* Row 2: timeline range slider */}
                <div className="flex items-center gap-2.5">
                  <span className="font-mono-nums hidden text-[11px] text-slate-500 sm:inline">
                    {timeline.frames[0]
                      ? formatUnixTime(timeline.frames[0].time, timezone)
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
                    aria-label="Línea de tiempo del satélite y radar"
                    className="radar-slider h-5 w-full min-w-0 flex-1"
                    style={{
                      background: `linear-gradient(to right, ${isNowcast ? '#6366f1' : '#0ea5e9'} 0%, ${isNowcast ? '#6366f1' : '#0ea5e9'} ${sliderProgress}%, rgba(51, 65, 85, 0.85) ${sliderProgress}%, rgba(51, 65, 85, 0.85) 100%)`,
                      borderRadius: '9999px',
                      height: '6px',
                    }}
                  />
                  <span className="font-mono-nums shrink-0 text-[11px] text-slate-400">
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
